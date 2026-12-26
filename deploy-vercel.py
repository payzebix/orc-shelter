import sys, json, urllib.request, urllib.error, time, os, base64
import http.client, ssl
sys.path.insert(0, '/opt/muse/skills/custom-connector-setup/bin')
from dynamic_credentials import (add_surrogate_to_request,
    read_json_response, DynamicCredentialError)
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args): raise RuntimeError('redirect refused')
def api(method, path, body=None, soft=False):
    # soft=True solo para sondeos GET de estado: un fallo
    # transitorio devuelve (None, {}) y el sondeo sigue, en
    # vez de abortar un despliegue que puede ir bien.
    req = urllib.request.Request('https://api.vercel.com' + path,
        data=json.dumps(body).encode() if body is not None else None, method=method)
    req.add_header('Content-Type', 'application/json')
    add_surrogate_to_request(req, 'custom.vercel-payzery', allowed_hosts=['api.vercel.com'])
    # Ronda 14 (1): no solo URLError/timeout. Un cuerpo
    # truncado (http.client.IncompleteRead y demas
    # HTTPException), un ssl.SSLError (OSError, no
    # ConnectionError), un cuerpo no-UTF8
    # (UnicodeDecodeError), un JSON invalido (ValueError /
    # JSONDecodeError) o el DynamicCredentialError que
    # read_json_response lanza ante JSON invalido escapaban
    # como traceback: en el POST de despliegue sin nombrar el
    # resultado desconocido, y en un sondeo soft abortando el
    # despliegue. Tambien el cuerpo de un HTTPError puede
    # venir truncado o ser HTML de un proxy (no JSON): se
    # parsea dentro del mismo try y, si no parsea, cae en el
    # mismo manejo (soft -> (None, {}); POST -> desconocido)
    # en vez de reventar. Un HTTPError con JSON legible sigue
    # devolviendo (codigo, cuerpo): el servidor respondio y
    # el llamante decide con ese codigo.
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=120) as r:
            return r.status, read_json_response(r)
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode() or '{}')
        except (http.client.HTTPException, ssl.SSLError,
                UnicodeDecodeError, ValueError,
                DynamicCredentialError, urllib.error.URLError,
                TimeoutError, ConnectionError) as e2:
            return _api_failure(method, path, soft, e2)
    except (http.client.HTTPException, ssl.SSLError,
            UnicodeDecodeError, ValueError,
            DynamicCredentialError, urllib.error.URLError,
            TimeoutError, ConnectionError) as e:
        return _api_failure(method, path, soft, e)

def _api_failure(method, path, soft, e):
    # soft: sondeo sin respuesta legible; se sigue sondeando.
    if soft:
        print(f'sondeo {method} {path} sin respuesta '
              f'({type(e).__name__}); se sigue sondeando')
        return None, {}
    # Ronda 13 (6) + ronda 14 (1): un fallo tras enviar NO es
    # un fallo confirmado. En el POST de despliegue la
    # peticion puede haber llegado y el despliegue puede
    # pasar a produccion aunque aqui no se vea respuesta ni
    # id (timeout, red, SSL, cuerpo truncado o ilegible):
    # reportar "fallo" invitaba a re-desplegar a ciegas
    # encima. Se sale nombrando el resultado DESCONOCIDO y
    # que hay que verificar (alias de produccion, version
    # servida y despliegues recientes) antes de reintentar.
    if method == 'POST' and path.startswith('/v13/deployments'):
        raise SystemExit(
            'RESULTADO DESCONOCIDO: fallo tras enviar el POST de '
            f'despliegue ({type(e).__name__}); el id del '
            'despliegue es desconocido y PUEDE haber pasado '
            'a produccion. NO re-despliegues sin verificar '
            'antes el alias orc-shelter.vercel.app, su '
            '/version.json y los despliegues recientes del '
            'proyecto; si ese despliegue existe, verifica '
            'su alias/version por su id.')
    raise SystemExit(
        f'RESULTADO DESCONOCIDO: fallo en {method} '
        f'{path} ({type(e).__name__}); la operacion puede '
        'haberse aplicado. Verifica el estado antes de '
        'reintentar, no asumas que fallo.')

def check(cond, msg):
    # Nunca assert: con python -O los assert se eliminan y el
    # despliegue seguiria con la verificacion saltada.
    if not cond:
        raise SystemExit(msg)

# Ronda 11 (medio): el deploy toma el MISMO lock que los
# builds (build_lock.py, formato v1 compartido con
# build-lock.ts) antes de leer web/ y lo suelta al salir
# (atexit cubre SystemExit; un kill deja lock huerfano
# recuperable por pid muerto). Antes leia web/ sin lock: un
# build simultaneo podia intercambiar web/ a mitad de lectura
# y desplegarse una mezcla de hashes viejos y nuevos. Si hay
# un build vivo, acquire sale con mensaje sin tocar nada.
import atexit
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_lock import acquire_build_lock, release_build_lock
acquire_build_lock('deploy-vercel')
atexit.register(release_build_lock)

# v0.288: proyecto fijado por nombre exacto, sin crear otro si
# la lectura falla (evita desplegar a un proyecto nuevo vacío).
s, proj = api('GET', '/v9/projects/orc-shelter')
check(s == 200 and proj.get('name') == 'orc-shelter', f'proyecto orc-shelter no legible: {s}')
print('project exists', proj.get('id'))
pid = proj['id']

# Preflight ANTES de crear el despliegue (v0.593 auditoria):
# 1) ssoProtection estandar verificado ya, y solo se hace PATCH
#    si difiere (antes se parcheaba despues de desplegar, en
#    cada despliegue, dejando una ventana con la proteccion
#    anterior y mutando el proyecto aunque ya estuviera bien).
# 2) Nombres de variables de entorno de produccion presentes
#    (los valores se leen para verificarlos, nunca se
#    imprimen; las de tipo sensitive se aceptan por presencia
#    sin leer su valor, que Vercel no devuelve). Sin ellas
#    las funciones fallan cerradas en produccion.
# 3) Ronda 20: SESSION_ALLOW_LOCALHOST no activa en
#    produccion (ver el chequeo tras las requeridas).
# 4) Ronda 21: SESSION_DOMAINS sin dominios loopback en
#    produccion (idem; antes era solo aviso si faltaba y
#    nunca se leia su valor).
_sso_want = 'prod_deployment_urls_and_all_previews'
_sso_now = (proj.get('ssoProtection') or {}).get('deploymentType')
if _sso_now != _sso_want:
    s, _ = api('PATCH', f'/v9/projects/{pid}',
               {'ssoProtection': {'deploymentType': _sso_want}})
    check(s == 200, f'no se pudo fijar ssoProtection estandar: {s}')
    s, _proj2 = api('GET', '/v9/projects/orc-shelter')
    check(s == 200 and (_proj2.get('ssoProtection') or {}).get(
        'deploymentType') == _sso_want,
        'ssoProtection no quedo estandar tras el PATCH')
    print('ssoProtection corregida a estandar antes de desplegar')
else:
    print('ssoProtection ya estandar (sin PATCH)')
_env_required = ('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY',
                 'GHORZUN_OPERATOR_PRIVATE_KEY',
                 'GHORZUN_SUPABASE_MIGRATED')
_env_optional = ('GHORZUN_SESSION_SECRET', 'SESSION_DOMAINS')
s, _env = api('GET', f'/v9/projects/{pid}/env')
check(s == 200 and isinstance(_env.get('envs'), list),
      f'variables del proyecto no legibles: {s}')
_env_prod = set()
_env_entries = {}
for _e in _env['envs']:
    _t = _e.get('target') or []
    if isinstance(_t, str):
        _t = [_t]
    # gitBranch: variable de una rama concreta; aunque su
    # target diga production, NO cuenta como la de produccion
    # general que servira el alias.
    if _e.get('gitBranch'):
        continue
    if 'production' in _t and _e.get('key'):
        _env_prod.add(_e['key'])
        _env_entries.setdefault(_e['key'], []).append(_e)
_env_missing = [k for k in _env_required if k not in _env_prod]
check(not _env_missing,
      'faltan variables de produccion en el proyecto: ' +
      ', '.join(_env_missing))
# Valores no vacios (y MIGRATED != 0) SIN imprimir secretos:
# solo se nombra la clave que falla. Si el listado no trae
# el valor, se pide esa variable concreta con decrypt; si
# aun asi no hay valor legible, se falla cerrado en vez de
# desplegar sin verificar. Excepcion: una requerida de tipo
# sensitive (p. ej. GHORZUN_OPERATOR_PRIVATE_KEY) se acepta
# por presencia en produccion SIN leer su valor ni pedir
# decrypt: Vercel no devuelve el valor de una sensitive, y
# exigirlo bloqueaba el despliegue con la variable puesta.
# No aplica a GHORZUN_SUPABASE_MIGRATED (es un flag: hay que
# verificar que no vale 0, asi que debe ser legible) ni a
# SESSION_ALLOW_LOCALHOST/SESSION_DOMAINS de abajo (ahi el
# contenido es el chequeo de seguridad y siguen fail-closed
# si no son verificables).
def _env_value(_entry):
    _v = _entry.get('value')
    if isinstance(_v, str) and _v.strip():
        return _v
    _eid = _entry.get('id')
    if _eid:
        _s, _one = api('GET', f'/v9/projects/{pid}/env/{_eid}?decrypt=true')
        if _s == 200 and isinstance(_one.get('value'), str):
            return _one['value']
    # Ronda 20: si el listado no trae valor legible (vacio o
    # ausente, p. ej. tipo sensitive) y el decrypt no lo da,
    # se devuelve None (no verificable) en vez del "" del
    # listado: ese "" podria enmascarar un valor real (un
    # SESSION_ALLOW_LOCALHOST sensitive activo pasaria el
    # preflight si el decrypt fallara). Las requeridas ya
    # fallaban cerrado con "" igual que con None.
    return None
_env_sensitive_ok = []
for _k in _env_required:
    for _entry in _env_entries.get(_k, []):
        if (_entry.get('type') == 'sensitive'
                and _k != 'GHORZUN_SUPABASE_MIGRATED'):
            # Presente en produccion general (sin gitBranch,
            # ya filtrado arriba): basta la presencia, no se
            # lee el valor ni se pide decrypt.
            _env_sensitive_ok.append(_k)
            continue
        _v = _env_value(_entry)
        check(isinstance(_v, str) and _v.strip() != '',
              f'variable de produccion vacia o no verificable: {_k}'
              + (' (es sensitive y su valor no se puede leer: '
                 'ponla como variable normal con valor 1)'
                 if _k == 'GHORZUN_SUPABASE_MIGRATED'
                 and _entry.get('type') == 'sensitive' else ''))
        if _k == 'GHORZUN_SUPABASE_MIGRATED':
            check(_v.strip() not in ('0', 'false', 'False'),
                  'GHORZUN_SUPABASE_MIGRATED vale 0 en produccion: '
                  'la migracion a Supabase no esta activada')
if _env_sensitive_ok:
    print('preflight env sensitive presentes '
          '(valor no leido):', ', '.join(_env_sensitive_ok))
print('preflight env valores OK (sin imprimirlos):',
      ', '.join(_env_required))
# Ronda 20 (bajo): SESSION_ALLOW_LOCALHOST prohibida activa
# en produccion. Las 4 APIs (referrals/gold/social/save)
# anaden localhost/127.0.0.1 a la allowlist de sesion solo
# si el valor es exactamente "1" (=== "1", sin trim: "true",
# " 1" u "01" NO activan nada; verificado en api/*.js, no
# tocarlas aqui). Si quedo activa en produccion, un token de
# sesion firmado para localhost (TTL 24 h) seria aceptado:
# impersonacion. Se lee el valor sin imprimirlo y se aborta
# si es el activo; si la variable existe en produccion pero
# su valor no es legible (sensitive sin decrypt), se falla
# cerrado igual que con las requeridas en vez de desplegar
# sin verificar. Sin la variable, o con cualquier otro
# valor ("0", ""...), el despliegue sigue normal. Solo
# cuentan entradas de produccion general (sin gitBranch),
# como en el resto del preflight: preview/development no
# afectan al alias de produccion.
for _entry in _env_entries.get('SESSION_ALLOW_LOCALHOST', []):
    _v = _env_value(_entry)
    check(isinstance(_v, str),
          'SESSION_ALLOW_LOCALHOST presente en produccion pero '
          'su valor no es verificable: quitala de produccion '
          '(solo desarrollo/tests) antes de desplegar')
    check(_v != '1',
          'SESSION_ALLOW_LOCALHOST activa en produccion: las '
          'APIs aceptarian sesiones firmadas para localhost. '
          'Quitala de produccion (o ponla a 0) antes de '
          'desplegar')
print('preflight SESSION_ALLOW_LOCALHOST OK '
      '(ausente o no activa en produccion)')
# Ronda 21 (bajo): SESSION_DOMAINS reintroducia localhost en
# produccion sin que el preflight lo mirara: era opcional
# (solo aviso si faltaba) y nunca se leia su valor, asi que
# SESSION_DOMAINS=localhost,127.0.0.1 pasaba y las 4 APIs
# aceptaban sesiones firmadas para localhost (TTL 24 h),
# el mismo agujero que la ronda 20 cerro para
# SESSION_ALLOW_LOCALHOST. Ahora cada entrada de produccion
# general se lee con _env_value (fail-closed si no es
# verificable, p. ej. sensitive sin decrypt) y se aborta si
# algun dominio es loopback. El valor nunca se imprime.
# Normalizacion identica a las APIs (verificado en
# api/referrals.js, gold.js, social.js y save.js):
# split(',') + trim() + toLowerCase() + filter(Boolean);
# el dominio del token ademas debe casar ^[a-z0-9.-]+$ sin
# '..', asi que solo entradas de esa forma pueden casar.
# El trim de JS quita tambien U+FEFF y espacios Unicode que
# el strip() de Python no quita (y viceversa con \x1c-\x1f):
# se usa el conjunto exacto de JS para no dejar pasar un
# "\ufefflocalhost" que las APIs si normalizan a localhost.
_JS_TRIM = ('\t\n\v\f\r \u00a0\u1680'
            '\u2000\u2001\u2002\u2003\u2004\u2005\u2006'
            '\u2007\u2008\u2009\u200a\u2028\u2029\u202f'
            '\u205f\u3000\ufeff')
def _session_domain_loopback(_d):
    # _d ya normalizado como en las APIs. True si denota
    # loopback: localhost y *.localhost (RFC 6761 resuelven
    # a loopback), con punto final FQDN o puntos sobrantes,
    # 127.0.0.0/8 y 0.0.0.0/8 en cualquier forma numerica
    # que inet_aton/navegadores acepten (127.1, 127.0.1,
    # 0177.0.0.1 octal, 0x7f.0.0.1 hex, 2130706433 entero,
    # 0 a secas) y ::1. Puerto/corchetes ("localhost:3000",
    # "[::1]") nunca casarian con el dominio del token
    # (el ':' no pasa su regex), pero son la misma mala
    # configuracion y se abortan igual. No se bloquean
    # dominios alternos legitimos: localhost.example.com,
    # example.localhost.com, notlocalhost.com ni IPs
    # publicas (128.0.0.1, 0127.0.0.1 = 87.0.0.1 en octal)
    # pasan; solo el sufijo .localhost y los rangos
    # loopback numericos cuentan.
    _h = _d
    if _h.startswith('[') and ']' in _h:
        _h = _h[1:_h.index(']')]
    if ':' in _h:
        # IPv6 literal (::1, ::, ::ffff:127.0.0.1 mapeada):
        # ipaddress lo decide; si no parsea es host:puerto y
        # se sigue con el host.
        import ipaddress
        try:
            _ip = ipaddress.ip_address(_h)
        except ValueError:
            _h = _h.split(':', 1)[0]
        else:
            _mapped = getattr(_ip, 'ipv4_mapped', None)
            return bool(_ip.is_loopback or _ip.is_unspecified
                        or (_mapped is not None and
                            (_mapped.is_loopback or
                             _mapped.is_unspecified)))
    _h = _h.strip('.')
    if _h == 'localhost' or _h.endswith('.localhost'):
        return True
    _parts = _h.split('.')
    if not 1 <= len(_parts) <= 4:
        return False
    _nums = []
    for _p in _parts:
        try:
            if _p.startswith('0x') and len(_p) > 2:
                _nums.append(int(_p[2:], 16))
            elif len(_p) > 1 and _p[0] == '0' and \
                    all(_c in '01234567' for _c in _p):
                _nums.append(int(_p, 8))
            elif _p.isdigit():
                # Decimal; incluye formas con cero inicial y
                # 8/9 ("08") que algunos resolvedores leen en
                # decimal: si denotan loopback, fuera.
                _nums.append(int(_p, 10))
            else:
                return False
        except ValueError:
            return False
    # Reglas inet_aton: las partes salvo la ultima son un
    # octeto cada una y la ultima ocupa los octetos que
    # quedan; fuera de rango no es una IP (es un nombre) y
    # no denota loopback.
    if any(_n > 255 for _n in _nums[:-1]):
        return False
    if _nums[-1] >= 256 ** (5 - len(_nums)):
        return False
    _addr = _nums[-1]
    for _i, _n in enumerate(_nums[:-1]):
        _addr += _n << (24 - 8 * _i)
    return _addr >> 24 in (0, 127)
for _entry in _env_entries.get('SESSION_DOMAINS', []):
    _v = _env_value(_entry)
    check(isinstance(_v, str),
          'SESSION_DOMAINS presente en produccion pero su '
          'valor no es verificable: quitala de produccion o '
          'hazla legible antes de desplegar')
    check(not any(_session_domain_loopback(_d)
                  for _d in (_x.strip(_JS_TRIM).lower()
                             for _x in _v.split(','))
                  if _d),
          'SESSION_DOMAINS contiene un dominio loopback '
          '(localhost/127.0.0.0/8/::1 o variante) en '
          'produccion: las APIs aceptarian sesiones firmadas '
          'para localhost. Quitalo de SESSION_DOMAINS de '
          'produccion antes de desplegar')
print('preflight SESSION_DOMAINS OK '
      '(ausente o sin loopback en produccion)')
_env_warn = [k for k in _env_optional if k not in _env_prod]
if _env_warn:
    print('aviso: variables opcionales ausentes:', ', '.join(_env_warn))
print('preflight env OK:', ', '.join(_env_required))

html = open(os.path.expanduser('~/workspace/orc-shelter/web/index.html'), encoding='utf-8').read()
docs = open(os.path.expanduser('~/workspace/orc-shelter/web/docs.html'), encoding='utf-8').read()
migration = open(os.path.expanduser('~/workspace/orc-shelter/web/migration.html'), encoding='utf-8').read()
statistics = open(os.path.expanduser('~/workspace/orc-shelter/web/statistics.html'), encoding='utf-8').read()
# v0.582: demostracion de movimientos /demo (demo.html).
demo = open(os.path.expanduser('~/workspace/orc-shelter/web/demo.html'), encoding='utf-8').read()
# Version desplegada para el banner de actualizacion del juego
# (generada por build-web.ts desde GAME_VERSION; sin cache).
version_json = open(os.path.expanduser('~/workspace/orc-shelter/web/version.json'), encoding='utf-8').read()
# v0.301 documentacion GitBook: /docs con menu lateral,
# buscador y paginas cortas con imagenes; el JS de la guia va
# externo en /docs.js (la CSP script-src 'self' bloqueaba el
# script inline anterior). El principal redespliega y sube a
# GitHub.
# v0.311 (auditoría run-5): críticos/altos/medios corregidos.
# RE-PEGAR supabase-referrals.sql entero en Supabase tras
# desplegar (ahora idempotente: drop constraint if exists).
# v0.312 (rendimiento): tick sin clon, lienzo 30 fps en
# tactil, guardado en idle y RPC del Banco por lotes.
# v0.313 (oro sin perdidas): saldo unico completo (el oro
# ganado acreditado en fracciones ya no baja solo), historial
# con movimientos fuera de cadena y upkeep en el log.
# v0.314 (menos consumo): guardado 1/min, sync oro 2/5 min,
# referidos 5/15 min, firma cacheada, gate cacheado, RPC por
# lotes; sin SQL nuevo ni variables nuevas.
# v0.315 (ataques offline): enemigos cada 3-7 min sin
# conexion con resumen al volver; caja de bienvenida con
# imagen y rareza del item; vender oro ganado exige nivel 15
# (el comprado, a cualquier nivel). Sin SQL nuevo.
# v0.316 (aceleracion): intenciones quemadas/abandonadas ya
# no reservan el saldo del Banco ni bloquean acelerar con
# saldo suficiente; ningun saldo negativo visible. Sin SQL.
# v0.326 (auditoria run-6, altos y medios): contratos
# sucesores, servidor y cliente corregidos con tests por
# exploit. OJO: supabase-referrals.sql cambia, RE-PEGAR EL
# ARCHIVO ENTERO en Supabase tras desplegar. Lo on-chain que
# exige firma queda en contracts/RUN6-ONCHAIN-PLAN.md sin
# firmar (pausar legacy, minter V5, BankV2).
# v0.336 (bajos run-6 + /migration + BankV3 sin desplegar):
# RE-PEGAR supabase-referrals.sql entero tras desplegar.
# v0.337 (niveles): cada nivel de refugio cuesta x5 XP
# (2=60, 10=100, 15=125, 28=190), nadie baja de nivel
# (credito de migracion). Sin SQL nuevo.
# v0.338 (orcos): cada nivel de orco cuesta x3 XP
# (120 x nivel^1,2; nivel 50 ~972 h trabajando), nadie baja
# del nivel ya ganado. Sin SQL nuevo.
# v0.349 (salas nuevas): premium hierro+oro, pisos de 9 salas
# con rotura a pico, salas de clanes/expedicion/mercado,
# enemigo destruye sala si caen los orcos, vigias vuelven a
# su puesto. Sin SQL nuevo.
# v0.350 (historial): diario de oro con concepto al momento,
# neteo gasto/ganado sin acreditar, precio premium aceptado,
# sesion caducada y guardado corregidos. Sin SQL nuevo.
# v0.360 (USDC): BankV4 compilado/testeado SIN desplegar;
# cliente/servidor dormidos (bankV4Active=false), UI muestra
# USDC proximo. Sin SQL nuevo.
# v0.370 (token nuevo): Ghorzun Gold (GGOLD) con logo +
# BankV5 (token + USDC, precio base 0,005 USDC/oro con curva
# flotante, pools separados ETH/USDC) compilados/testeados
# SIN desplegar ni firmar; cliente/servidor dormidos
# (bankV5Active=false) hasta que el principal despliegue,
# siembre ambos pools, registre la migracion y pegue las
# direcciones. Sube tambien /token/ggold-logo.png y
# /token/ggold.json (logoURI/contractURI). Sin SQL nuevo.
# v0.371 (guardado): la rejilla es de 216 celdas desde
# v0.349 pero api/save.js (y build-web/Space) solo aceptaba
# 21/24/63/210: todo autoguardado se rechazaba 400 y el
# aviso quedaba pegado en el telefono. 216 valido en todos
# los validadores + descriptores de quema celdas 210-215 en
# api/gold.js. Sin SQL nuevo.
# v0.372 (mantenimiento): orden del usuario «pon en
# mantenimiento el juego»: pantalla de mantenimiento al
# entrar, sin jugar, hasta nuevo aviso (MAINTENANCE_MODE
# en App.tsx). Sin SQL nuevo.
# v0.373 (visual): orden del usuario «hay una neblina como
# amarilla quitala que se ve mal»: fuera el halo de luz
# calida por sala (ROOM_LIGHT en Shelter.tsx) que se
# derramaba sobre las celdas vecinas. Sin SQL nuevo.
# v0.374 (imagenes): orden del usuario «todo lo que este en
# jpg ponlo en formato avif»: no habia JPG servidos; los 28
# fondos de sala pasan de WebP a AVIF (mitad de peso). Logo
# GGOLD y sprites de docs siguen en PNG. Sin SQL nuevo.
# v0.384 (hospital y cargos): pisos por nivel (oro desde el
# 5), hospital premium con rescate, taberna, limites/cargos,
# salas unicas, compras solo USDC y mantenimiento quitado.
# api/gold.js acepta hospital y descriptor floorBreak.
# v0.394 (Banco nuevo): GGOLD + BankV5 desplegados y
# activados (bankV5Active en cliente y api/gold.js), compras
# en USDC y boton de migrar oro contra BankV5.
# v0.395 (precio): el Banco mostraba 0,00 USDC por oro y
# paquetes a 0,000001 USDC (reserva BankV5 desplegada en
# escala 6 decimales); el cliente recalcula spot/paquetes/
# venta desde la curva: base 0,005 USDC por oro.
# v0.396 (Banco redesplegado): BankV5 con reserva correcta
# (500 ether): GGOLD 0xA6F8Be53b30D83fFf263be9782e9de22Cf7a1300
# y BankV5 0x476fFB664780549412f525806568C9f3365EA43F, spot
# 5000 (0,005 USDC), pool 10.000 USDC y despausado; cliente
# y api/gold.js apuntan a estas direcciones.
# v0.397 (gastos): romper piso firmaba categoria 1 y
# verifyEconomyTx esperaba 2; se cobraba sin entregar.
# floorBreak espera categoria 1 y duplicado bloqueado.
# v0.398 (piso): orcos picando el piso visibles (lienzo sin
# respaldo floorBreakFloor y amontonados en la 1a celda);
# repartidos por las 9 celdas con grietas/polvo/barra y la
# entrega ya pagada se completa al tocar romper (api/gold
# enlaza la quema huerfana con su intencion). Sin SQL nuevo.
# v0.399 (piso pagado): el enlace de quema huerfana de
# v0.398 era inalcanzable (chequeo previo de tx registrada
# lanzaba mismatch); piso pagado se rompe sin volver a
# cobrar. Sin SQL nuevo.
# v0.400 (jefe sin tiempo): al jefe de piso que se le acaba
# el tiempo se retira para siempre y libera la celda (sala
# pagada construida, piso abierto, sin botin); antes volvia
# en bucle cada 10 min bloqueando la celda. Partidas ya
# bloqueadas se liberan al cargar. Sin SQL nuevo.
# v0.410 (skills gamedev, grande +0,01): calidad adaptativa
# que mide el coste de dibujo y se recupera, foco en
# paneles, libro que descarta entradas corruptas, sacudida
# con trauma, vigias mas cercanos (max 3, todos vs jefe),
# ducking de audio en batalla y efectos con variacion/tope,
# playtest en tests/engine-0.410.test.ts. Sin SQL nuevo.
# v0.420 (pixelfx, grande +0,01): nucleo minimo y efectos
# collect-burst/torch de patch-gg/pixelfx (MIT) en el cliente;
# estallidos construir/mejorar/demoler, antorchas en salas
# calientes, curacion periodica y golpe en combate. Sin SQL.
# v0.430 (combate, grande +0,01): animaciones de ataque de
# orcos e items (anticipacion/tajo/recuperacion anclados al
# impacto real, item en mano con estela por rareza, retroceso
# del enemigo, items flotando en paneles). Sin SQL nuevo.
# v0.440 (avisos y orden, grande +0,01): prision/entrenamiento/
# biblioteca avisan, anuncios arriba en el centro, retroceso
# entre ventanas, 2 paquetes de oro mas con bonus reducido
# (configurar los 5 en el contrato Banco), historial de
# hierro, nada desaparece al deslizar, sin ambiente, doble
# proposito pregunta, ataques escalonados, ropa de vigia y
# bata de paciente, burbuja de peligro, excavacion
# Generales/Premium, filtro de tribu y animacion de trabajo
# por sala. Sin SQL nuevo.
# v0.441 (normal +0,001): Banco redesplegado con los 5
# paquetes desde el constructor (20/110/240/500/1.200,
# bonus 0/5/10/15/20%) y gestionables sin timelock
# (agregar/cambiar/eliminar al momento). El principal
# despliega token + Banco, siembra 10.000 USDC, activa,
# pega direcciones y redespliega. Sin SQL nuevo.
# v0.442 (normal +0,001): Banco redesplegado con 5
# paquetes sin timelock: GGOLD
# 0xa355BF5488C1a671896E5E1903362f6C10b81A30 (bloque
# 75681555) y Banco
# 0x14063007aAa16a3090aBb8c3701a89A0081ABbB1 (bloque
# 75681565), spot 5000, pool 10.000 USDC y despausado;
# cliente (gold-config.ts) y servidor (api/gold.js)
# apuntan a estas direcciones. Sin SQL nuevo.
# v0.443 (normal +0,001): etiquetas corregidas (saldo USDC
# tras comprar, distintivo HOSPITAL, precio actual releido
# de cadena) y tope de 3 pacientes por hospital (de camino
# y rescates asignados cuentan). Sin SQL nuevo.
# v0.450 (Banco limpio, grande +0,01): confirmacion de compra
# centrada en pantalla (portal + px-rise sin transform
# retenido), festin comprable en tribus grandes (precio
# exacto servidor 4+1/8 orcos), SIN ENTRENAR/SIN ESTUDIAR
# solo orcos de esa sala, tarjeta GGOLD solo precio actual
# + ultima actualizacion + boton wallet, paquetes sin
# precio por oro y liquidar funcionando (refId unico,
# trozos de 1.000, tope diario 2.000 con parcial). Sin SQL.
# v0.460 (Auditoria run-7, grande +0,01): 102 hallazgos
# corregidos en codigo (contratos, servidor, SQL, cliente);
# lo on-chain queda en contracts/RUN7-ONCHAIN-PLAN.md sin
# firmar. OBLIGATORIO tras desplegar: volver a pegar
# supabase-referrals.sql ENTERO en Supabase y poner
# GHORZUN_SUPABASE_MIGRATED=1 en Vercel (config parcial de
# Supabase falla cerrado). Anuncio 24 h exacto
# v0.460 Auditoria / Hallazgos corregidos.
# v0.470 (Mayordomo, grande +0,01): sala premium unica,
# construir 1.000 hierro + 50 oro, activo 1 oro/dia.
# Auto-asigna por habilidad, cuida comida/sueno/salud,
# defiende/huye segun vida, prioridades del jugador.
# Anuncio 24 h exacto v0.470 Mayordomo / Nueva sala premium.
# v0.471 (Historial, normal +0,001): historial de hierro
# completo (cada movimiento asentado con su motivo,
# produccion/consumo brutos, red de seguridad, prisionero
# vendido suma) + reclamo de Fundicion: el Banco activo
# quedo con sellPaused=true al activarse y creditSmeltery
# exige !sellPaused (revertia todo reclamo); el servidor lee
# la pausa antes de firmar y responde en lenguaje simple.
# PENDIENTE owner: setSellPaused(false) en el Banco activo
# 0x14062907aAa16a3090aBb8c3701a89A0081ABbB1 para que el
# reclamo minte. Anuncio 24 h exacto v0.471 Historial /
# Historial de hierro completo.
# v0.472 (Fundicion, normal +0,001): reclamo completo de
# lo acumulado valido. Fuera el tope graduado de 3/dia la
# primera semana tras verificar y la allowance de tiempo
# ya no parte el reclamo verificado (capturas: reclamo
# 3,00, quedaron 8,16 y el segundo reclamo decia que los
# topes no cubrian 1 oro); manda el tope diario por nivel
# (nv5 = 12) y el global 240/dia, con el tope en cadena al
# mintear. Sin verificar sigue 1/dia con allowance y
# subtope global. Sin SQL nuevo. Anuncio 24 h exacto
# v0.472 Fundicion / Reclamo completo.
# v0.473 (Tienda, normal +0,001): capturas 2026-12-24.
# Reclamo: reclamados 8,17 quedaban 2,86 sin cubrir el
# minimo de 1 de creditSmeltery (tope Fundicion 12/dia con
# 11,17 ya minteados); la verificada acepta todo lo
# acumulado y el resto mintea por creditEarned (15/dia,
# 500 global). Compra 5 Botas del vacio por 475 rechazada
# con comision -- en wallet: spendGold topa 1.000/firma y
# 2.000/dia y ya llevaba ~1.758 hoy; el servidor simula el
# allowance que queda, firma solo eso y el resto queda
# diferido respaldado por el saldo del Banco; el cliente
# estima gas antes de abrir la wallet y muestra el resto
# pendiente en la confirmacion. Biblioteca: SIN ESTUDIAR
# ya no cuenta a quien esta estudiando y panel recortado.
# Guardado SOLO Supabase (orden del usuario): fuera el
# respaldo anterior de save/gold/social/referrals; sin
# SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY o sin las filas
# gold/social en ghorzun_docs se falla cerrado. Antes de
# redesplegar: verificar variables y tablas/filas en el
# proyecto Supabase correcto. Anuncio 24 h exacto
# v0.473 Tienda / Compras y reclamo corregidos.
# v0.483 (Mejoras, grande +0,01): orden del usuario
# 2026-12-24. JEFE NV3 ataca conjunto fijo de salas y se
# mueve a la de menos vida; magia/grito pegan desde otra
# sala atacada, puno/hacha/patada corren a su sala. El
# Mayordomo dice su orden en la burbuja. Expedicion: fuera
# de asignacion, disponibles primero con vida/equipo/
# habilidades. Excavacion: unica construida al fondo.
# Vigias protegen salas de menos de 4 orcos y paso directo
# a sala pegada. Ajustes 1 solo clic: el operador existente
# (0x0e9BE1FF04437c9E4413453c9B3658c0aD8176Cb, fondeado
# ~0,05 ETH Base Sepolia verificado en cadena) confirma
# gastos de oro sin firma cada vez; el oro queda reservado
# en el Banco y se liquida onchain con una firma (spendGold
# del Banco actual es solo msg.sender, el operador no puede
# debitar al jugador). Cada item/mejora guarda su ID exacto
# en BD (subjectId + purchaseLedger en el doc gold de
# Supabase, sin SQL nuevo). Anuncio 24 h exacto
# v0.483 Mejoras / Combate, expedicion y 1 clic.
# v0.484 (Banco, normal +0,001): captura del usuario
# 2026-12-24, el historial mostraba el ID y las
# transacciones no se realizaban onchain. El ID exacto
# queda solo en BD y el historial muestra el nombre
# legible; fuera la reserva de 1 solo clic (el Banco
# actual no deja al operador debitar al jugador), cada
# gasto de oro firma spendGold onchain al momento.
# Anuncio 24 h exacto v0.484 Banco / Historial limpio.
# v0.494 (Banco nuevo con operador, grande +0,01): orden del
# usuario 2026-12-24. GhorzunBankV6 = BankV5 +
# setSpendAllowance (autorizacion onchain del jugador) y
# spendGoldFor (el operador firma los gastos, 1 solo clic).
# Contrato/tests/script/migracion preparados
# (contracts/BANK-V6-OPERATOR.md); cliente y servidor
# cableados e inactivos hasta que el principal despliegue
# con firma del owner y pegue la direccion. Ajustes:
# interruptor 1 solo clic.
# Anuncio 24 h exacto v0.494 Banco / 1 solo clic onchain.
# v0.495 (Banco, normal +0,001): BankV6 desplegado
# 0x8d0150e668E6e9F2722BdF9859287C4AB72D4186 (spot 5000,
# 5 paquetes, 10.000 USDC sembrados, despausado) y
# bankV6Active=true en cliente y servidor. Minter propuesto
# con timelock de 7 dias: hasta ejecutarlo la economia
# respalda en BankV5 y cada gasto lo firma el jugador; la
# autorizacion de 1 solo clic ya vive en BankV6.
# Anuncio 24 h exacto v0.495 Banco / Banco nuevo activo.
# v0.505 (Banco, grande +0,01): orden del usuario «activalo
# de una vez». GGOLD nuevo + BankV6 fresco en un despliegue
# sin timelocks (minter inmediato, snapshot de BankV5 en el
# constructor), economia completa en BankV6 y 1 solo clic
# activo; historial optimizado (cache + delta + progresivo).
# ANTES de redesplegar: el principal despliega con firma del
# owner (contracts/BANK-V6-OPERATOR.md), pega token/bank/
# bloques en gold-config.ts y api/gold.js y regenera la web.
# Anuncio 24 h exacto v0.505 Banco / 1 solo clic activo.
# v0.506 (Banco, normal +0,001): captura del usuario con
# 1 SOLO CLIC ON y 2.000 de oro autorizados y la wallet
# pidiendo firma por gasto. Causa: el servidor leia
# sellPaused() (internal, sin getter en BankV5/BankV6) al
# preparar toda tx del operador y operatorBurnIntent
# revertia antes de firmar; el cliente tragaba el fallo y
# firmaba con la wallet. Fuera esa lectura, sin fallback a
# la wallet con 1 solo clic y comercio por operador.
# Anuncio 24 h exacto v0.506 Banco / 1 clic sin firmas.
# v0.507 (Tienda, normal +0,001): capturas del usuario,
# compro 1 Hacha de la montana por 95 de oro y ya no dejo
# comprar mas. Verificado en cadena: tope diario de gasto
# (2.000/dia) en 7 de oro; la segunda compra debia firmar
# 7 y diferir 88, pero la simulacion del allowance probaba
# los 3 RPC en cada paso (>17 s, a veces null) y la
# intencion nacia por los 95 enteros sin 1 solo clic,
# revirtiendo CapExceeded con error generico. Simulacion
# por endpoint definitivo, lecturas en paralelo,
# autorizacion contra lo firmado y errores claros.
# Anuncio 24 h exacto v0.507 Tienda / Compras seguidas
# corregidas.
# v0.509 (Tienda, normal +0,001): capturas del usuario,
# «todavia no se puede» comprando Hacha de guerra 18 con
# error generico. Compra real simulada onchain (solo
# lectura): Banco 6.115,5, autorizado 1.067, tope diario
# restante 7, spendGoldFor 7 OK / 18 CapExceeded,
# intencion 7+11 diferidos 1 solo clic preparada sin
# emitir. Fallo de estado del servidor: intenciones
# viejas bloqueando por limite generico, mutaciones sobre
# copia cacheada rechazando intenciones de otra instancia,
# quorum RPC en lectura de pausa y nonce atascado; todo
# corregido + errores claros + ventana honesta
# spendGoldFor. Orden del usuario: al llegar al tope de
# la autorizacion se pide firma para aumentarlo (2.000)
# y la compra sigue sola con 1 solo clic.
# Anuncio 24 h exacto v0.509 Tienda / Compra corregida.
# v0.519 (Banco, grande +0,01): orden del usuario «Si, tope
# diario 10k». BankV7 desplegado por el principal: GGOLD
# 0x7e78cca04e792F537B30eCFA5BA610Bb46546355 bloque
# 76029447, BankV7 0xD074446874146ab88d76C69d7F1132600Fb1ea8e
# bloque 76029473, minter = BankV7, spot 5000, pool 10.000
# USDC, despausado, migracion 7308,5. Tope diario de gasto
# 10.000 (BankV6 2.000 dejaba diferidos sin txid), todo
# firmado al momento. Al activar 1 solo clic se elige tope
# entre 1.000, 2.000, 5.000 y 10.000 (BankV7 solo acepta
# esos importes onchain). Cliente y servidor activos
# (bankV7Active=true); BankV6 queda legacy.
# Anuncio 24 h exacto v0.519 Banco / Tope diario 10.000.
# v0.529 (Estadisticas, grande +0,01): orden del usuario
# «crear /statistics ... se actualiza cada 10 min». Nueva
# pagina /statistics (statistics.html) + funcion
# /api/statistics (agregado publico con cache de 600 s:
# contadores/eventos de los 4 Bancos on-chain + partidas de
# Supabase; usuarios, oro comprado/vendido/gastado/quemado,
# items mas comprados, salas mas construidas, supply).
# Sin SQL nuevo ni variables nuevas (usa SUPABASE_URL +
# SUPABASE_SERVICE_ROLE_KEY ya puestas). Web regenerada
# version.json 0.529.
# Anuncio 24 h exacto v0.529 Estadisticas / Nueva pagina
# /statistics.
# v0.530 (Estadisticas corregidas, normal +0,001): orden del
# usuario «hay algunas estadisticas que no son correctas».
# Auditoria de /api/statistics contra cadena y BD: se suman
# las dos BankV5 anteriores, las economias V5/V6/V7 y las
# tiendas legacy (comprado/vendido/gastado/quemado de toda
# la historia), la migracion deja de sumar generaciones,
# nivel real como el HUD, historicos con suelo en lo actual
# y hierro con Tesoreria. Web regenerada version.json 0.530.
# Anuncio 24 h exacto v0.530 Estadisticas / Datos corregidos.
# v0.531 (Hongos y cadenas nuevos, normal +0,001): orden del
# usuario con captura «esos hongos y esas cadenas no tienen el
# diseno correcto». Hongos de la roca sin excavar redisenados
# en pixel art (racimo con sombrero abovedado, laminas, tallo
# sombreado, crias y resplandor suave) y cadenas de eslabones
# gruesos de hierro alternos con placa remachada, oxido y
# gancho, tambien en el fondo procedural de las salas. Web
# regenerada version.json 0.531.
# Anuncio 24 h exacto v0.531 Cueva / Hongos y cadenas nuevos.
# v0.541 (Logs de uso por sala, grande +0,01): orden del
# usuario «deberia haber logs de cada sala para saber
# realmente si los orcos la usan o no». Cada sala
# individual (celda y piso, no solo el tipo)
# registra entradas, minutos-orco dentro, desglose por
# actividad (trabajando, descanso, durmiendo, taberna,
# templo, paciente, embarazo, encuentro, entrenamiento,
# patrulla, defensa) y hechos puntuales (borracheras,
# encuentros, embarazos, partos, confesiones/pedir/misa,
# sesiones, recuperados, candidatos, charlas, fabricados,
# pociones), ultimas 300 entradas. Se ve en el panel de
# cada sala y en Ajustes > Logs de salas (sin uso marcadas).
# Arranca en cero sin inventar uso pasado; offline suma los
# minutos simulados (tope 3 h). Web regenerada
# version.json 0.541.
# Anuncio 24 h exacto v0.541 Salas / Logs de uso por sala.
# v0.551 (Orcos usando salas, grande +0,01): orden del usuario
# con captura del log (Dormitorio, Entrenamiento, Prision,
# Sala de clanes, Sala de estar y Taberna SIN USO). IA
# corregida: break a cansancio 48-68 (+0,35/min) y sueno a
# 70-85 por orco (+0,45/min) en vez de >6 h/4 h sin descansar;
# descanso repartido por ocupacion entre dormitorios, salas
# de estar y taberna (antes primera sala y taberna solo si
# estar llena); IA de orcos sin sala cada 15 s: ocupan
# tabernero/Heraldo/policias libres, se apuntan solos a
# Entrenamiento si sobra hierro (reserva 500, coste x4
# cubierto, max. 220, 1 sesion automatica por orco/6 h) y
# van de break o a dormir; Mayordomo con cuidados antes,
# puestos de servicio aunque falte energia, entrenamiento
# sin exigir prioridad si sobra hierro y sin histeresis hacia
# salas vacias de servicio/entrenamiento; el unico
# tabernero/Heraldo/policia no abandona su puesto hasta estar
# al limite. Sin SQL nuevo ni variables nuevas. Web
# regenerada version.json 0.551.
# Anuncio 24 h exacto v0.551 Salas / Orcos usando salas.
# v0.561 (Mercado con funcion, grande +0,01): orden del
# usuario «se venda parte de los recursos cuando este a buen
# precio segun el nivel; al lado de subida y bajada el % que
# cambio». Los mercaderes presentes venden solos parte del
# excedente a buen precio segun nivel del Mercado (umbral
# +25/+20/+15/+10/+5% sobre precio base y parte
# 10/15/20/25/30% del excedente nv1-5, x1,5 con 2
# mercaderes tope 45%, una vez por recurso y hora, sin tocar
# la reserva ni vender neto negativo; offline a mitad de
# parte con resumen). Panel: % junto a subiendo/bajando,
# marca buen precio con % sobre base y ultima venta
# automatica. Sin SQL nuevo ni variables nuevas. Web
# regenerada version.json 0.561.
# Anuncio 24 h exacto v0.561 Mercado / Venta automatica de recursos.
# v0.571 (Cargos con funcion real, grande +0,01): orden del
# usuario «hazlo» tras validar que Ninera, Padre, Policia,
# Heraldo y Guia solo ocupaban el puesto. Presentes en su
# sala: Ninera embarazo 18%+6% por ninera, gestacion y
# crianza -15%/-30% y bebe +1 en 2 habilidades por ninera;
# Padre bendicion +20+4/nivel, visitas x0,6 y +4 felicidad;
# Policia captura +8% y venta +15% por policia y fugas
# 3%/1%/0% por hora segun policias (solo en linea); Heraldo
# defensa aliada +2%/nivel sobre el tope +10% del clan y
# mision semanal +10%/nivel de hierro al reclamarla; Guia
# fijado al salir, +10%/nivel de botin y -10%/nivel de
# heridos. Paneles con estado de cada cargo; boton de
# vender prisionero corregido al precio real del motor.
# Sin SQL nuevo ni variables nuevas. Web regenerada
# version.json 0.571.
# Anuncio 24 h exacto v0.571 Salas / Cargos con funcion real.
# v0.581 (Salas ajustadas, grande +0,01): orden del usuario
# «hazlo pero armeria y laboratorio que en tiempo base nivel
# 1 sea cada 24h y nivel 5 cada 6». Radio x1,4 de senal por
# nivel (CAR 5: ~20 min nv1, ~5 min nv5); Armeria y
# Laboratorio base 24/18/12/9/6 h nv1-5 con 1 trabajador,
# cada trabajador presente acelera segun su habilidad y sin
# personal el avance se pausa sin perderse (offline con el
# personal de al salir, tope 3 h al 50%); Enfermeria y
# Hospital sin personal presente curan 0; el CAR del vigia
# mejora probabilidad/botin de patrulla y frecuencia de
# rondas; el Dormitorio no tiene puestos (asignar manda a
# dormir). Sin SQL nuevo ni variables nuevas. Web
# regenerada version.json 0.581.
# Anuncio 24 h exacto v0.581 Salas / Salas ajustadas.
# v0.582 (Demo, normal +0,001): orden del usuario «hazlo y con
# varios escenarios y nombre, ms y direccion de cada uno».
# Nueva pagina /demo (demo.html): 7 escenarios animados de
# movimientos de orcos y enemigos con nombre, ms en vivo y
# direccion, tiempos reales del motor (travelMs,
# enemyArriveMs). Sin SQL nuevo ni variables nuevas. Web
# regenerada version.json 0.582.
# Anuncio 24 h exacto v0.582 Demo / Movimientos con demostracion.
# v0.583 (Combate, normal +0,001): orden del usuario con
# capturas «el ataque de botas esta mal debe hacerse
# animaciones con patadas del orco» + «habian orcos
# disponibles para luchar y el mayordomo no los envio».
# Causa: los defensores ocupaban cupo de trabajador y el
# recorte de ensureState los expulsaba de salas de cupo 1-2
# dejandolos defending sin sala, lo que bloqueaba a vigias
# y Mayordomo. Ahora no ocupan cupo, la defensa llama a toda
# la tribu despertando break/sueno/patrulla y el Mayordomo
# se despierta en ataque. Patada: pose kick del sprite
# (guardia, rodilla, extension con bota al pie, bajada).
# Sin SQL nuevo ni variables nuevas. Web regenerada
# version.json 0.583.
# Anuncio 24 h exacto v0.583 Combate / Patadas y defensores.
# v0.593 (Auditoria, GRANDE +0,01): orden del usuario
# «Corrige todo» sobre la auditoria run-8 (105 hallazgos:
# 6 altos, 37 medios, 62 bajos). Fundicion capada tambien
# verificada, resto diferido registrado en servidor,
# doble credito de migracion cerrado en Banks V1-V7,
# sesiones con sign-by 10 min, save/statistics/social/
# referrals endurecidos, contratos sucesores bajo
# EIP-170 (sin desplegar: plan on-chain pendiente de
# firma). SQL: re-pegar supabase-referrals.sql ENTERO
# (indice window_start, poda amortizada, fusion de
# claims con id nuevo). Web regenerada version.json
# 0.593. Anuncio 24 h exacto v0.593 Auditoria /
# Hallazgos corregidos.
# v0.603 (Auditoria, GRANDE +0,01): bucle de auditorias
# ordenado por el usuario hasta bajar del 10% de
# hallazgos: 105 -> 10 en tres rondas seguidas en 10,
# corregidos en codigo local (web-src + api + SQL).
# SQL nuevo aplicado por el usuario en Supabase el
# 2026-12-25. Cliente sincronizado de web-src al Space;
# parches de App en build-web.ts condicionales para no
# pisar las correcciones. Web regenerada version.json
# 0.603. Anuncio 24 h exacto v0.603 Auditoria /
# Hallazgos bajo el 10%.
# v0.604 (Guardado, normal +0,001): capturas del usuario en
# telefono y laptop, «No se pudo guardar» y la laptop con
# partida vieja. Causa real: counters.goldEarned es HIERRO
# ganado (addEarnedIron, nombre historico), pero el
# validador de /api/save le daba presupuesto de oro
# [100, 100/dia]; una partida avanzada gana miles de hierro
# por hora y todo guardado caia con «salto de contador
# goldEarned», asi que Supabase quedaba vieja y cada
# dispositivo cargaba su copia local. Ahora presupuesto de
# hierro [100k, 500k/dia], el renombre de fila checksum a
# minusculas va en el mismo PATCH (la constraint nueva lo
# exige) y el banner muestra el error del servidor. Sin SQL
# nuevo ni variables nuevas. Web regenerada version.json
# 0.604. Anuncio 24 h exacto v0.604 Guardado / Partida
# sincronizada.
# v0.605 (Guardado, normal +0,001): «incident subcampos»
# con JEFE NV3 (vecindad con 9 columnas en vez de
# GRID_COLS=7) y «misiones reclamada sin progreso»
# (tombstone entre dispositivos). Auditoria del resto de
# rechazos contra partida real y simulacion 24 h:
# areaDamage/roomDamage al tope real, orcHitAt/trainPaid
# escalan con la tribu, labNextAt derivado, holgura de
# goldGeneratedTotal con misiones y felicidad instantanea
# (nivel/charla/borrachera). Sesion unica entre
# dispositivos: al abrir en otro, el anterior guarda y se
# cierra con aviso; loading al buscar la ultima guardada;
# splash al arrancar. Sin SQL nuevo ni variables nuevas.
# Web regenerada version.json 0.605. Anuncio 24 h exacto
# v0.605 Guardado / Partida sincronizada.
# v0.606 (Guardado, normal +0,001): textos largos fuera de
# los paneles (wallet/correo, mantenimiento nv5,
# defensa/vigias, pocion/equipo al azar, embarazo/nineras,
# tabernero, padre/confesiones; queda el boton de
# informacion) y «quemado en el Banco» fuera del cambio de
# nombre. «orco xp»: el claim de sesion unica refrescaba
# updated_at y borraba la evidencia del tiempo cerrado;
# la XP offline superaba el tope y todo guardado caia.
# Ahora la escritura de sesion conserva updated_at y el
# validador usa el minimo entre updated_at y el lastSeen
# previo (repara filas ya tocadas y el resto de rechazos
# por esa marca). Sin SQL nuevo ni variables nuevas. Web
# regenerada version.json 0.606. Anuncio 24 h exacto
# v0.606 Guardado / Textos limpios.
# v0.607 (Banco, normal +0,001): historial suma 8 y el
# saldo muestra 0 en cuenta nueva. Causa: acelerar
# excavacion pago con el credito inicial (la intencion lo
# consume al reclamar) y la sync aplicaba el gasto
# reportado con un tope que ya no incluia ese credito:
# appliedSpent 0 y la deuda fantasma de 10 se comia el
# oro ganado despues. Ahora credito de gasto ya pagado
# en servidor (paidSpendCredit) que limpia el reporte sin
# volver a debitar, con semilla de reparacion para
# cuentas ya atascadas. Sin SQL nuevo ni variables
# nuevas. Web regenerada version.json 0.607. Anuncio 24 h
# exacto v0.607 Banco / Saldo corregido.
# v0.608 (Guardado, normal +0,001): «colas de oro bajan
# sin debito» legitimo (guardado durante la sync ya
# avanzo la marca y saldo el escrow, quema neteada o
# debitada como consumo, quema en cadena de la
# pendiente, excavacion solapada devuelve el coste
# entero) y «nextIncidentAt sin respiro» legitimo (el
# respiro corre desde la resolucion, no desde el
# guardado). Ahora bajada efectiva de cola, cola ya
# saldada sin escrow reconocida (repara atascadas),
# neteo/consumo liquidado como evidencia con marca y
# respiro desde lastIncidentAt. Sin SQL nuevo ni
# variables nuevas. Web regenerada version.json 0.608.
# Anuncio 24 h exacto v0.608 Guardado / Colas corregidas.
# v0.609 (Guardado, normal +0,001): «salto de equipo
# total» legitimo al comprar equipo en bloque quemando
# en cadena (1 solo clic o firma): el escrow de cola se
# acotaba al saldo restante, que ya bajo con la quema, y
# totalSpent aun no subia hasta la sync, asi que el
# valor del equipo se cobraba del presupuesto
# equipoTotal. Ahora burnedOnChain autoritativo entra
# como evidencia con marca en _srvBudget (delta una
# sola vez, semilla acotada a la subida de cola para
# filas atascadas) y el presupuesto de equipo renace
# en la base una vez (v3). Sin SQL nuevo ni variables
# nuevas. Web regenerada version.json 0.609.
# Anuncio 24 h exacto v0.609 Guardado / Equipo corregido.
# v0.610 (Guardado, normal +0,001): «salto de equipo
# total» seguia en la 0.609: la fila atascada ya tenia
# la cola limpia por la sync (paidSpendCredit) sin que
# subiera totalSpent, la semilla de quema nacia en 0 en
# cada reintento y el equipo pagado por cobertura
# (intentCoverageConsumed) o neteado (nettedBurn) no
# dejaba evidencia. Ahora neteo/cobertura con marca en
# _srvBudget, intenciones nuevas en
# appliedBurnIntentIds acreditan su importe del
# documento gold y el presupuesto de equipo renace
# (v4). Sin SQL nuevo ni variables nuevas. Web
# regenerada version.json 0.610.
# Anuncio 24 h exacto v0.610 Guardado / Equipo corregido.
# v0.611 (Guardado, normal +0,001): «misiones baseline
# retroactiva» legitimo: la meta de vendido creada con
# almacen grande (>1.200/6.000) se subia sin recortar y
# el saneado la bajaba al clamp en el guardado siguiente;
# con progreso ya guardado caia como baseline retroactiva
# (la exencion 0.608 solo cubria el precio de re-tirada).
# Ahora el saneado no ventajoso y el clamp no son
# re-tirada ni baseline retroactiva, y el motor sanea
# tras topUp/re-tirada. Mas «429 rate_limited»: buckets
# separados para heartbeat, 429 con Retry-After y
# cliente que respeta esa marca en todo reintento. Sin
# SQL nuevo ni variables nuevas. Web regenerada
# version.json 0.611.
# Anuncio 24 h exacto v0.611 Guardado / Misiones corregidas.
# v0.612 (Guardado, normal +0,001): «misiones baseline
# retroactiva» seguia en la 0.611: la exencion solo
# cubria el clamp de vendido (1.200/6.000), pero el
# saneado baja la meta de cualquier entrada hasta su
# tope de formula (missionTarget con fortaleza techo),
# que en vendido puede quedar bajo el clamp y en el
# resto no tenia exencion; una semanal de formula
# anterior con progreso quedaba atascada. Ahora el
# validador reproduce ese tope y bajar hasta el, subir
# la baseline y redondear no son re-tirada ni baseline
# retroactiva. Sin SQL nuevo ni variables nuevas. Web
# regenerada version.json 0.612.
# Anuncio 24 h exacto v0.612 Guardado / Misiones corregidas.
# v0.613 (Desplazamiento, normal +0,001): arrastrar con
# click derecho presionado desliza la cueva en PC y la
# cueva muestra barra de desplazamiento pixel. Mas
# «no se puede acelerar»: el servidor exigia el precio
# exacto de su copia guardada atrasada y rechazaba el
# precio vivo al cruzar un 10% de excavacion; ahora
# acepta entre el precio guardado y el del avance maximo
# desde lastSeen, el cliente guarda antes de acelerar y
# «ya pagado» exige prueba de pago. Sin SQL nuevo ni
# variables nuevas. Web regenerada version.json 0.613.
# Anuncio 24 h exacto v0.613 Desplazamiento / Arrastra con click derecho.
# v0.614 (PC, normal +0,001): arrastre con click izquierdo
# (umbral 6 px), vista PC de 6 en 6, barra superior sin
# informacion de misiones, barra de desplazamiento propia
# siempre visible con raton y flechas instantaneas. Mas
# guardado: el primer guardado de una cuenta nueva ya jugada
# caia como misiones baseline retroactiva sin fila previa.
# Favicon/metadatos/OG del sitio y Fase Beta en ajustes y
# conectar wallet. Sin SQL nuevo ni variables nuevas. Web
# regenerada version.json 0.614.
# Anuncio 24 h exacto v0.614 PC / Arrastra con click izquierdo.
# v0.615 (Ventanas, normal +0,001): las ventanas emergentes
# se desplazan con teclas y arrastrando con click izquierdo.
# Mas acelerar: una intencion sin pagar y sin tx ya no
# bloquea la celda 30 min (cliente la cancela al reintentar
# y el servidor la borra pasado 1 min). Sin SQL nuevo ni
# variables nuevas. Web regenerada version.json 0.615.
# Anuncio 24 h exacto v0.615 Ventanas / Desplaza con teclas y click.
# v0.618 (Guardado, normal +0,001): «orco revive sin
# pocion» — el validador solo veia la bajada neta de
# inventario; pocion comprada+usada o usada+repuesta
# (cofre/laboratorio/comercio) entre guardados no
# dejaba evidencia. Ahora consumo evidenciado por
# conservacion con el ledger autoritativo (compras/
# comercio netas de ventas, cofre_guerra +1 mayor,
# caja_sorpresa acotada, laboratorio solo si falta en
# mochila, revive con oro del ledger) en salud/revive
# y familia consumible; forjado sin evidencia sigue
# rechazado. Mas registro de errores de guardado en
# segundo plano (wallet/version/error/hora/nivel/
# orcos/tiempo sin guardar, sin secretos): tabla
# ghorzun_error_log si se pega supabase-error-log.sql
# (OPCIONAL) y si no _srvErrors en la fila (dedupe,
# tope 20/wallet); consulta POST /api/save action
# "errors" solo wallet duena. Sin variables nuevas.
# Web regenerada version.json 0.618.
# Anuncio 24 h exacto v0.618 Guardado / Pocion corregida.
# v0.619 (Enemigos, normal +0,001): orden del usuario
# «coloca que aparezcan enemigo entre 4 a 8 por dia en
# horas distintas». Antes uno cada 3-7 min (~10/h,
# tambien offline); ahora el siguiente se programa entre
# 3 y 6 h tras resolver el anterior (en linea, offline
# y al demoler la sala atacada): 4-8 por dia natural y
# nunca dos en la misma hora. El primero de una partida
# nueva llega en 20-40 min; el jefe de piso sigue al
# excavar su piso. Al cargar una partida anterior el
# siguiente se empuja a ultimo+3 h. Misiones de
# enemigos/elites ajustadas (diaria 2-4 y 1-2). El
# validador acepta el nuevo ritmo sin rechazar partidas
# reales: tope de nextIncidentAt de 12 min a 6 h+margen
# en baseline y delta, aplazamiento de migracion anclado
# a lastIncidentAt+6 h y formula de metas sincronizada;
# presupuestos de ritmo sin apretar para que un intervalo
# sin guardar con el ritmo viejo (o un cliente 0.618) no
# caiga con implausible_save. Sin SQL nuevo ni variables
# nuevas. Web regenerada version.json 0.619.
# Anuncio 24 h exacto v0.619 Enemigos / De 4 a 8 por dia.
# v0.620 (Guardado, normal +0,001): «misiones claimed
# retrocede» (fila principal diarias 2026-12-23 y
# semanales 2026-12-21 reclamadas, telefono dos dias
# despues con diarias rotadas; la rotacion ya guardaba,
# el atasco era la entrada del periodo vigente sin
# reclamar en una rama), «salto de equipo total»
# (0xf418 nivel 1->2, 2.795 de equipo en bloque,
# totalSpent 2.901 ya sincronizado) y «revive sin
# pocion» repetido en el registro. El servidor impone
# el libro de misiones vigente previo y claimed=false
# en el mismo periodo solo pasa con su tombstone (sin
# reclamos dobles); lector de entregas robusto
# (descriptor/subjectId) e intenciones pagadas ya
# aplicadas acreditan equipo/pocion/revive aunque el
# claim/ledger aun no conste; caja sorpresa con resto
# visible acredita 2 consumos de mayor por caja. Sin
# SQL nuevo ni variables nuevas. Web regenerada
# version.json 0.620.
# Anuncio 24 h exacto v0.620 Ítems / Cada equipo con su ID.
# v0.621 (IDs, normal +0,001): «misiones claimed
# retrocede» y «salto de equipo total» seguian en la
# 0.620 (registro _srvErrors count 2 en ambas). Mision
# ya reclamada que sigue reclamada acepta el saneado
# de meta/recompensa/baseline (cadencia 0.619 bajo
# metas enemigos/elite; no paga otra vez) y
# sanitizeCapTarget sincronizado; equipo duplicado de
# migracion mochila+puesto no cuenta dos veces con
# itemPieces exactas y storeSave normaliza la mochila;
# lector de entregas cuenta pieceIds y db.itemPieces
# propio; registro de errores con detalle numerico
# acotado sin secretos. IDs a todo: misiones, salas y
# orcos con ID unico B + codigo de tipo + aleatorio
# comprobado en servidor (db.entityIds via sync),
# reclamo de mision atado al ID exacto, uid de sala
# persiste en mejoras y se retira al demoler, uid de
# orco ademas del numero interno; migracion sin
# rechazar guardados que aun migran; ID interno, no
# paneles. Sin SQL nuevo ni variables nuevas. Web
# regenerada version.json 0.621.
# Anuncio 24 h exacto v0.621 IDs / Misiones, salas y orcos.
# v0.622 (Guardado, normal +0,001): «emergencySalvage sin
# ruina» real (wallet principal nivel 31/100 orcos/42
# salas, fila previa nivel 30/96 orcos sin guardar desde
# 2026-12-25T14:20:29Z, emergencySalvageAt ausente en la
# previa y 2 salas en ruina dormitorio/almacen nv5,
# registro _srvErrors count 2 en 0.621 y antes en 0.620).
# ensureState materializaba el campo ausente a now y el
# validador lo trataba como reclamo nuevo exigiendo ruina
# a quien no reclamo nada. Primera aparicion del campo
# (previo ausente/invalido) es migracion, no reclamo, sin
# acreditar paquete (la ganancia sigue por conservacion;
# tras guardarla borrar/bajar el campo se rechaza) y el
# cliente ancla la migracion a lastSeen, no a now. Con el
# campo ya conocido (incluido 0 de newGame) reclamo sin
# ruina y salto de cooldown siguen fuera. Familia:
# lastIncidentAt ausente anclado igual y su primera
# aparicion no es aplazamiento; playerNameChangedAt
# reconstruido del diario rename ya presente en el previo
# no es cambio nuevo; nextIncidentAt/nextRomanceAt ya
# nacian acotados; cupos diarios materializados nunca
# bajan del contador previo. Sin SQL nuevo ni variables
# nuevas. Web regenerada version.json 0.622.
# Anuncio 24 h exacto v0.622 Guardado / Salvamento corregido.
# v0.623 (Guardado, normal +0,001): «salto de equipo
# total» seguia en la 0.622 (registro _srvErrors wallet
# 0xf418fedf: equipoTotal originalGain 5853, prevValue
# 0, nextValue 5853, paidCredit 2891, deliveredMissing
# 2795, craftChestCredit 0, gain tras credito 2962,
# available 1292.01, nivel 2, 8 orcos, 7 salas, fila
# previa nivel 1, 6 orcos, sin equipo, sin guardar
# desde 2026-12-25T14:57:38Z; ledger entrego 2795 en
# 35 piezas). La mochila trae el total entregado y el
# subconjunto puesto aparte; la normalizacion 0.621
# solo recortaba si las piezas exactas venian marcadas
# puestas (orcId). Una pieza cuenta una vez este en
# mochila o puesta, por su ID exacto: cliente
# (reconcileItemPieces no acuna duplicadas, mochila en
# piezas - puesto) y servidor (metrica y
# normalizeDuplicateEquipment con piezas exactas y
# entregas autoritativas, retirando sobrantes y
# conservando primero los IDs registrados). Equipo
# forjado/duplicado real sin entrega sigue fuera;
# cuenta principal (nivel 31, 100 orcos, guardo en
# 0.622) intacta. Sin SQL nuevo ni variables nuevas.
# Web regenerada version.json 0.623.
# Anuncio 24 h exacto v0.623 Guardado / Equipo sin duplicar.
# v0.624 (Banco, normal +0,001): «compré 1200 y no
# están» (wallet principal, compra +1200 tx 0xe4d3...275e
# acreditada, Banco 7255,5 -> 8455,5). La sync de las
# 22:09 UTC la debito entera por escrow de cola
# (appliedSaveEscrowSpent 1199,99) y la de las 22:08 ya
# se habia comido 1771,79 por el mismo escrow, con
# 2224,12 aun debiendo; lo visible (67,78) era oro
# ganado pendiente (68). La cola ya se habia liquidado
# en cadena el 25 dic 14:23 UTC (8 quemas burnUpgrade
# de 1000 con queueCleared), tras el ultimo guardado
# bueno (14:20) y mientras el guardado fallaba; al
# guardar, el escrow heredado resucito la cola y la
# sync la cobro otra vez. Deuda fantasma: todo el oro
# invertido en salas suma 973 y no habia diferido vivo
# que respaldara una cola de 8455,79. La sync devuelve
# lo debitado por escrow hasta lo limpiado en cadena
# antes del debito y hasta la cola sin respaldo
# (2971,78 en la cuenta principal), retira esa parte
# de la cola pendiente, perdona el resto de esa misma
# cola (misma firma), baja totalSpent y lo registra
# como movimiento «Oro restaurado» en el historial.
# Idempotente, sin duplicar credito; escrow legitimo
# con diferido vivo intacto. Regresion
# api/banco-0.624.test.js. Sin SQL nuevo ni variables
# nuevas. Web regenerada version.json 0.624.
# Anuncio 24 h exacto v0.624 Banco / Compra acreditada.
# v0.625 (Fundicion, normal +0,001): «SIN CONEXION CON EL
# SERVIDOR O LA RED» al reclamar (acumulado 22,58, hoy
# 12,00/12, claim 057302af total 12 fallido sin hash ni
# consumo de tope). Causa verificada en cadena: los
# contadores diarios del Banco (smeltery/earned/consumed
# On/GlobalOn) son mappings internos desde BankV4, sin
# getter: leerlos revertia en los 3 RPC contra BankV7
# (totalSmelteryCredited seguia en 0) y el reclamo moria
# antes de firmar como mint_rpc generico. Lo que cabe hoy
# se simula con eth_call desde el operator + biseccion a
# centimos si revierte CapExceeded (reclamo, oro ganado
# y consumo); acumulado/topes intactos, sin doble mint
# (reserva devuelta si no se emite, claimId idempotente).
# Error en pantalla con la causa real (red, pausa, tope,
# deuda, gas, operator) y detalle en el registro de
# errores de fondo (ghorzun_error_log) y en el claim.
# Regresion api/fundicion-0.625.test.js. Sin SQL nuevo ni
# variables nuevas. Web regenerada version.json 0.625.
# Anuncio 24 h exacto v0.625 Fundicion / Reclamo corregido.
# v0.626 (Banco, normal +0,001): «se volvio a perder
# oro» (captura 18:34: ORO RESTAURADO +3718,97,
# FUNDICION +12, INTERES +1, Saldo del Banco 782,46;
# gold doc v3418: balance 713,46, totalSpent 20751,05,
# pendingBurnUpgrade 7731,53 vivo, escrowRepairV624
# total 3718,97 crecido desde 2971,78 y dos firmas
# perdonadas). El perdon de la 0.624 era por firma
# exacta y la firma cambia en cuanto un importe se
# mueve (upkeep, fundicion, interes): cada sync volvia
# a debitar la cola fantasma (747,19 mas), la siguiente
# la restauraba y debitaba otra, y la cola pendiente
# se rellenaba con el reporte del cliente escalado a
# ese debito. Ahora, con el fantasma probado, el
# perdon es por exceso fantasma (quema reportada/
# guardada muy por encima de gasto + consumo +
# diferido vivo), sin depender de la firma; la cola
# pendiente del servidor se corta una sola vez a lo
# respaldado, el cliente adopta esa cola autoritativa
# sin regenerarla y se devuelve todo lo debitado por
# esa cola aun sin restaurar: historial y saldo
# cuadran y varias sync seguidas mantienen el saldo.
# save.js reconoce la bajada de cola via
# phantomKilledTotalV626 sin re-sembrar escrow. Gasto
# legitimo y deuda diferida legitima respaldada
# intactos. Regresion api/banco-0.626.test.js. Sin SQL
# nuevo ni variables nuevas. Web regenerada
# version.json 0.626.
# Anuncio 24 h exacto v0.626 Banco / Saldo protegido.
# v0.627 (Guardado, normal +0,001): «salto de equipo
# total» seguia en la 0.626 (registro _srvErrors wallet
# 0xf418fedf: equipoTotal nextValue 5188, prevValue 0,
# deliveredMissing 2795, paidCredit 2891, gain 2297,
# available 1325.24, nivel 2, 8 orcos, 7 salas, sin
# guardar desde 2026-12-25T14:57:38Z; antes 5853).
# La mochila trae el total entregado (35 piezas) y el
# puesto aparte supera lo entregado de varios tipos
# o la mochila viene bajo el total de piezas exactas:
# la normalizacion 0.623 exigia puesto <= techo y
# mochila >= techo y el doble conteo no se eliminaba
# en el payload real. Cada pieza cuenta una vez por
# su ID exacto en cliente y servidor (mochila a
# max(0, piezas/techo - puesto), sin piezas manda el
# techo de entregas, ganancias nuevas acunan su
# pieza al entrar); puesto de mas cuenta entero:
# forjado sin pago/entrega y duplicado real siguen
# fuera. Ademas la principal registro en 0.626
# «colas de oro bajan sin debito» count 1 tras el
# corte fantasma: el corte iba en la marca
# goldAuthBurnSettled y un guardado con la cola alta
# la avanzaba; ahora es evidencia propia
# (goldAuthPhantomKilled) con marca que solo avanza
# por la bajada guardada, una sola vez, sin
# re-sembrar escrow. Regresion api/save-0.627.test.js.
# Sin SQL nuevo ni variables nuevas. Web regenerada
# version.json 0.627.
# Anuncio 24 h exacto v0.627 Guardado / Equipo y colas.
# v0.628 (Guardado, normal +0,001): «salto de equipo
# total» seguia en la 0.627 (registro _srvErrors wallet
# 0xf418fedf: equipoTotal nextValue 4293,
# deliveredMissing 2795, paidCredit 2891, gain 1402,
# available 1331.45, nivel 2, 8 orcos, 7 salas, sin
# guardar desde 2026-12-25T14:57:38Z; el contado bajo
# 5853 -> 5188 -> 4293 pero sigue 1498 por encima de
# lo entregado). La normalizacion parcial exigia
# mochila >= techo o mochila + puesto > piezas y el
# payload real ya trae la mochila bajo el techo con
# piezas acunadas para el total duplicado. El techo
# autoritativo de entregas del ledger es el limite de
# conservacion cuando todo el equipo presente es de
# tipos entregados (o ya estaba en el previo): el
# exceso duplicado por tipo se normaliza a
# max(entregado, previo) en vez de rechazar (mochila
# primero, desequipando el puesto sobrante y
# retirando piezas sobrantes con los IDs registrados
# primero; el exceso desaparece, no se acredita).
# Forjado de tipos no entregados apaga el techo y
# sigue rechazado. El detalle del error registra el
# desglose mochila/puesto/piezas/entregado por tipo,
# antes y despues de normalizar. Regresion
# api/save-0.628.test.js. Sin SQL nuevo ni variables
# nuevas. Web regenerada version.json 0.628.
# Anuncio 24 h exacto v0.628 Guardado / Equipo al
# techo real.
# v0.638 (Reinicio, grande +0,01, orden del usuario
# 2026-12-25 «reinicia todas las cuentas, migra los
# contratos y dale a cada uno de los afectados 10k
# hierro, 500 oro para que empiecen todo de 0 y borra
# sus BD, el oro que ya compro y no ha gastado lo
# migras a su banco», alcance confirmado «Si, reinicia
# todo asi»): respaldo completo local en backups/
# (NO publicar: partidas y emails); Banco anterior
# 0xD074446874146ab88d76C69d7F1132600Fb1ea8e pausado
# (compra+venta) legacy; GGOLD nuevo
# 0x5B2AA8ca1cD0a9534c05cf7CbE01C8b44e7c7fb0 y BankV7
# nuevo 0x4EDB9A8201128dEc23f041551c5b150165E06d04,
# ambos bloque 76597117, minter = Banco nuevo, spot
# 9773 (reservas replicadas), pool 10.125,521963 USDC
# + 0,01 ETH, despausado, migracion registrada
# 11.989,63 oro = saldo comprado sin gastar al pausar
# (0x8981 758,75; 0xf418 711,43; 0xcfdb 8.018,25;
# 0xd3a5 0; 0xf7ce 1,2) + paquete 500 a cada una;
# fundador puede operar como jugador (parche minimo,
# sin cambiar su wallet del 10%); atestador ninguno,
# como estaba. BD: partidas/cajas/reclamos borrados,
# contadores de referidos a cero (identidades y
# codigos conservados), docs epoca 638 sembrados con
# 10.000 hierro + saldo migrado + 500 visibles como
# «Saldo migrado»/«Paquete inicial»; cliente viejo sin
# epoca no guarda ni resucita partidas. Cada afectada
# reclama su migracion en el Banco y reautoriza el
# 1 clic. Regresion api/reset-0.638.test.js +
# tests/engine-0.638.test.ts + forge Reset638Test.
# Sin SQL nuevo ni variables nuevas. Web regenerada
# version.json 0.638.
# Anuncio 24 h exacto v0.638 Reinicio / Todos desde
# cero.
# v0.639 (Reinicio, normal +0,001, capturas del usuario
# tras el reinicio: «las salas items siguen no se
# reinicio nada»): una cuenta seguia con la partida
# vieja nivel 31 y «400 reset_epoch_required» y la otra
# nacio nueva con 368 de hierro sin el paquete de
# 10.000. Causa: la BD se borro pero la cache local del
# navegador conservo la partida anterior a la epoca y el
# cliente no la descartaba al cargar/fusionar ni al
# recibir el error, y la partida nueva no recibia el
# paquete sembrado. La cache anterior a la epoca se
# purga de los dos libros al cargar, al fusionar y al
# guardar; una copia sin epoca nunca se vincula ni se
# sube; al detectar la epoca (o el error del servidor)
# la wallet se re-vincula a la partida fresca con
# 10.000 de hierro y el saldo migrado + 500 sembrados,
# sin salas ni items viejos, y guarda sin error; a una
# afectada con partida de la epoca sin paquete se le
# completa el hierro que falta una sola vez. Regresion
# tests/engine-0.639.test.ts (cache vieja nivel 31
# simulada + partida nueva). Sin SQL nuevo ni variables
# nuevas. Web regenerada version.json 0.639.
# Anuncio 24 h exacto v0.639 Reinicio / Cache nueva.
# v0.640 (Reinicio, normal +0,001, captura del usuario:
# historial de hierro con paquete +10.000 y ajuste del
# tope -8.828, saldo 1.172): el tope de hierro de la
# sync (snapshot anterior bajo + allowance consumido)
# recorto el paquete sembrado al guardar. El servidor
# exime el paquete de las afectadas hasta aceptarlo una
# vez (suelo 10.000 en api/gold.js, sin consumir
# allowance), el cliente devuelve lo recortado segun el
# historial (Hierro restaurado, una vez, sin pasar de
# 10.000) y el guardado del Space aplica el mismo
# suelo. Regresion tests/engine-0.640.test.ts +
# api/reset-0.640.test.js (caso exacto 368+804=1.172 y
# saldo mantenido tras guardar). Sin SQL nuevo ni
# variables nuevas. Web regenerada version.json 0.640.
# Anuncio 24 h exacto v0.640 Reinicio / Hierro completo.
# v0.641 (Banco, normal +0,001, error del usuario tras el
# reinicio: «No se pudieron leer los paquetes del
# contrato…»): causa verificada en cadena, el Banco nuevo
# 0x4EDB9A8201128dEc23f041551c5b150165E06d04 se desplego
# desde la fuente donde packageCount()/spotPriceUsd()/
# unclaimedMigration() son internal (EIP-170) y esos
# selectores revierten, aunque packages(0..4) da los 5
# paquetes activos 20/110/240/500/1.200 y las cotizaciones
# responden (el Banco anterior si exponia packageCount=5).
# La tienda ya no depende de packageCount (sondea
# packages(i) por lotes hasta el primer indice fuera de
# rango, sin cobrar precios locales), el precio sale de
# spotPriceUsdc() publico con lecturas independientes y
# la cotizacion de venta USDC ya no mete
# unclaimedMigration() en el lote (reserva 18 decimales:
# manda la cotizacion exacta del contrato). El fallo
# nombra etapa y causa real en lenguaje simple y el
# detalle exacto va al registro de errores de fondo
# (api/save action client_error, sesion firmada, detalle
# saneado). Regresion tests/banco-0.641.test.ts +
# api/banco-0.641.test.js; verificado en cadena con el
# cliente real: 5 paquetes con precio USDC exacto del
# contrato (20=0,195537 ... 1.200=9,960143), spot
# 0,009773 y venta 20 oro neto 0,068395 USDC. Sin SQL
# nuevo ni variables nuevas. Web regenerada version.json
# 0.641. Anuncio 24 h exacto v0.641 Banco / Paquetes
# corregidos.
# v0.642 (Orcos, normal +0,001, orden del usuario: 20
# nombres mas de orcos y luego 20 mas): 40 nombres
# nuevos en ORC_NAMES (20 masculinos y 20 femeninos),
# en el estilo de los 48 existentes, sin repetir
# ninguno anterior ni entre ellos (88 en total,
# verificado por script). Entran en randomOrc, la
# unica fuente de nombres: candidatos de radio,
# re-tirada, bebes de guarderia y prisioneros
# convertidos. Sin SQL nuevo ni variables nuevas. Web
# regenerada version.json 0.642. Anuncio 24 h exacto
# v0.642 Orcos / 40 nombres nuevos.
# v0.643 (Orcos, normal +0,001, orden del usuario: que
# sean 120 en total): 32 nombres mas en ORC_NAMES (16
# masculinos y 16 femeninos), en el estilo de los 88
# existentes, sin repetir ninguno anterior ni entre
# ellos (120 en total, verificado por script). Entran
# en randomOrc, la unica fuente de nombres: candidatos
# de radio, re-tirada, bebes de guarderia y prisioneros
# convertidos. Sin SQL nuevo ni variables nuevas. Web
# regenerada version.json 0.643. Anuncio 24 h exacto
# v0.643 Orcos / 120 nombres.
# v0.644 (Produccion, normal +0,001, capturas del usuario
# 26 dic 06:53 cuenta 0xf418 nivel 2 forja +4,69/min:
# fuera desde 25 dic 22:09 y al volver solo +5,49 en
# curso): la produccion offline no pagaba porque el tick
# recortaba dt a 10 s y avanzaba lastSeen a ahora; cada
# despertar raro con la pestana oculta/congelada borraba
# el hueco y applyOffline nunca veia la ausencia. Ahora
# en segundo plano lastSeen no avanza y al volver
# advanceClock liquida el hueco (>=2 min offline 50%
# tope 3 h con resumen; <2 min tick entero); la pausa
# congela el reloj. Regresion tests/engine-0.644. Sin SQL
# nuevo ni variables nuevas. Web regenerada version.json
# 0.644. Anuncio 24 h exacto v0.644 Produccion / Offline
# corregido.
# v0.645 (Misiones, normal +0,001, orden del usuario con
# captura del panel): misiones y objetivos ordenados por
# estado en diarias, semanales y unicas: primero las
# disponibles para reclamar, luego las casi cumplidas
# (mayor progreso primero), luego las que aun no se han
# realizado y de ultimo las ya realizadas/reclamadas.
# sortQuestsByStatus solo ordena la vista, no muta la
# partida. Regresion tests/engine-0.645. Sin SQL nuevo ni
# variables nuevas. Web regenerada version.json 0.645.
# Anuncio 24 h exacto v0.645 Misiones / Ordenadas por
# estado.
# v0.646 (Banco, normal +0,001, captura del usuario
# 26 dic 11:15 cuenta 0xf418 saldo visible 38,25: se
# debito 2 veces): historial con cada gasto dos veces
# y el mismo tx (libro con nombre + evento generico);
# verificado en cadena una sola tx por gasto y
# goldBalanceOf 1.074,13: en cadena debito una vez,
# el visible bajo de mas por gasto pendiente ya pagado
# atascado. La tx ya representada en el libro no se
# repite y la sync restaura lo atascado sin respaldo,
# acotado a lo pagado reclamado menos lo restaurado,
# sin subir totalSpent, con movimiento Oro restaurado.
# Regresion tests/engine-0.646 + api/banco-0.646. Sin
# SQL nuevo ni variables nuevas. Web regenerada
# version.json 0.646. Anuncio 24 h exacto v0.646 Banco
# / Debito corregido.
# v0.647 (Banco, orden del usuario: cada jugador con su
# wallet de contrato; diseno confirmado "Si, despliega
# BankV8 asi"): BankV8
# 0x16C4AaDBD5cf564e40Ab6496dce62c78b9bC9C55 + GGOLD
# nuevo 0xa8D3dCf64E643CF05A7C6BaaEA304e4fC9e8335f +
# factory CREATE2 0xdF5be3b65325a20f749B83BE3341be0dad5D9adc
# en Base Sepolia bloque 76892441, solo USDC. El oro
# vive en la wallet de contrato de cada jugador; el
# operador solo gasta dentro de la autorizacion 1-clic
# de esa wallet, sin backdoor del owner, guardian
# opcional 7 dias. BankV7 pausado del todo; saldos
# migrados como entitlement reclamable (4.383,48).
# Tests contrato 18/18. Regresion tests/banco-0.647 +
# api/banco-0.647. Sin SQL nuevo ni variables nuevas.
# Web regenerada version.json 0.647. Anuncio 24 h
# exacto v0.647 Banco / Tu oro en tu wallet.
# v0.648 (Banco, normal +0,001, capturas del usuario
# 26 dic 12:06 cuenta 0xf418 saldo visible 0: ya no
# aparece el oro): compro +1200 (tx 0x11d8, 12,757635
# USDC), mensaje +1200 acreditado, wallet de contrato
# 0xc063 creada con guardian, HUD y Saldo del Banco en
# 0. Verificado en cadena: la wallet de contrato guarda
# 1.200 GGOLD (balanceOf y goldBalance 1.200) y BankV8
# goldBalanceOf da 1.200; el visible no lo leia/sumaba.
# Cliente y servidor leen el GGOLD directo de la wallet
# de contrato y manda el mayor con goldBalanceOf en HUD,
# Banco, estado de cadena y migracion; el visible solo
# resta colas con respaldo real (fuera de cadena,
# diferido o consumo), nunca 0 teniendo oro; al
# acreditar una compra se relee el saldo al momento.
# Regresion tests/banco-0.648 + api/banco-0.648. Sin
# SQL nuevo ni variables nuevas. Web regenerada
# version.json 0.648. Anuncio 24 h exacto v0.648 Banco
# / Saldo corregido.
# v0.649 (Banco, normal +0,001, captura del usuario
# 26 dic 12:13 cuenta 0xf418 saldo 1.199,84 tras
# comprar 1.200: por que dice menos y donde esta el
# oro anterior): verificado en cadena wallet de
# contrato con exactamente 1.200 GGOLD, BankV8
# goldBalanceOf 1.200, entitlement migracion 0; el
# oro anterior se gasto entero en mejoras el mismo
# dia (-1.000 y -74,13 = 1.074,13; BankV7 en 0). Los
# 0,16 son deuda diferida anterior a BankV8 intacta
# en el libro: con saldo 0 el visible la absorbia y
# al comprar reaparecio restando sin entrada. La
# sync restaura solo ese caso acotado (diferido
# previo a BankV8 + entitlement BankV8 en 0), limpia
# deuda y cola con movimiento Oro restaurado y el
# historial reconcilia. Regresion tests/banco-0.649
# + api/banco-0.649. Sin SQL nuevo ni variables
# nuevas. Web regenerada version.json 0.649. Anuncio
# 24 h exacto v0.649 Banco / Saldo reconciliado.
# v0.650 (Guardado, normal +0,001, error del usuario
# 26 dic 12:21 v0.649 cuenta 0xf418: 400
# implausible_save salto de oro tras comprar 1.200
# en BankV8 y la restauracion de 0,16): registro
# _srvErrors gain 1.161,57 contra available 829,21;
# fila con oro 0, libro en 0 (invariante de sync:
# Banco + ganado - cola de quema 1.499,17 ya quemada
# en cadena) y lastBankBalance 1.200; en cadena la
# wallet de contrato guarda 1.200 GGOLD. El techo
# de oro del intervalo en el validador solo usaba
# el libro y el visible legitimo 1.199,84 caia como
# salto forjado. Ahora techo = mayor(libro, saldo
# del Banco verificado en cadena) + ganado +
# restitucion, como la baseline v0.615; gastar
# sigue exigiendo escrow/debito real. Regresion
# api/guardado-0.650. Sin SQL nuevo ni variables
# nuevas. Web regenerada version.json 0.650.
# Anuncio 24 h exacto v0.650 Guardado / Oro
# corregido.
# v0.651 (Banco, normal +0,001, capturas del usuario
# 26 dic 12:33 v0.650 cuenta 0xf418 saldo 562,48):
# 1) Almacen reforzado 60 1-clic rechazado: semilla 0
# de mejora creciente verificada en partida se
# rechazaba si ya habia comprado otra cosa en tienda;
# solo se rechaza la no verificada. 2) Liquidar
# mejoras 0,87 = 0,43 mejoras + 0,44 mantenimiento de
# salas (nombrado en panel); firmar con wallet fallo
# sin tx en cadena: con 1 clic liquida el operador
# (settlePendingBurn, vuelo persistido, cola
# revalidada, sin doble liquidacion). 3) Vendibles
# 525,08 = todo su oro comprado restante (2.400
# comprados, 1.874,92 gastados; resto visible ganado
# pendiente bloqueado nivel 15, explicado en panel);
# venta capada a 60/dia por jugador como el contrato
# (240 global), antes 240 revertia. Regresion
# api/banco-0.651. Sin SQL nuevo ni variables nuevas.
# Web regenerada version.json 0.651. Anuncio 24 h
# exacto v0.651 Banco / Compras corregidas.
# v0.652 (Tienda, normal +0,001, orden del usuario
# 26 dic 12:48 con captura de Almacen reforzado:
# precio creciente debe salir comprar 1 en 1): las
# mejoras con precio creciente ya no muestran el
# selector de cantidad 1-5 en la tienda y se compran
# de 1 en 1; el motor capa la cantidad a 1 en
# shopPriceTotal y buyItem. Sin SQL nuevo ni
# variables nuevas. Web regenerada version.json
# 0.652. Anuncio 24 h exacto v0.652 Tienda / Precio
# creciente 1 en 1.
# v0.653 (Tesoreria, normal +0,001, orden del usuario
# 26 dic: mantenimiento cada 24 h pagado por adelantado,
# sin cobro fraccionado, aviso de cuota vencida y oro
# depositado en Tesoreria para cobrar de ahi; precios
# diarios aprobados Forja/Taller/Hospital 0,5, Radio
# 0,4, Enfermeria 0,25, Mayordomo 0,5, total 2,65/dia
# con todo nivel 5): cuota diaria por sala, Tesoreria
# con deuda diaria, desglose, deposito, dias cubiertos
# y botones +1/+7/+30 dias; servidor deriva la cuota
# pagada una vez y no debita la vencida sin pagar. Sin
# SQL nuevo ni variables nuevas. Web regenerada
# version.json 0.653. Anuncio 24 h exacto v0.653
# Tesoreria / Mantenimiento diario.
# v0.654 (Tesoreria nivel 5, normal +0,001, orden del
# usuario 26 dic: todo el que tenga nivel 5 sin
# Tesoreria baja a nivel 4 y recibe 30k de hierro y 200
# de oro; la Tesoreria es requerida para nivel 5):
# migracion unica al entrar por cuenta existente con
# aviso claro (compensacion por cuenta, no por sala),
# marca permanente verificada en api/save.js contra la
# partida anterior, los 200 de oro acreditados una vez
# sin topes en api/gold.js solo con la marca en la
# partida del servidor, y subida a nivel 5 bloqueada
# sin Tesoreria construida en motor, boton y validador
# (la propia Tesoreria si puede subir a 5). Sin SQL
# nuevo ni variables nuevas. Web regenerada
# version.json 0.654. Anuncio 24 h exacto v0.654
# Tesoreria / Requerida para nivel 5.
# v0.655 (Tesoreria hierro completo, normal +0,001,
# captura del usuario 26 dic 13:24 v0.654: la
# compensacion de +30.000 de hierro recortada por el
# tope del servidor -15.435,6): la compensacion de
# 30k queda exenta del tope de hierro como el paquete
# inicial (api/gold.js, una vez con la marca v0.654
# verificada; si ya hubo recorte la exencion cubre lo
# recortado) y el cliente devuelve lo recortado a las
# afectadas una sola vez al entrar. En la misma ronda
# la barra superior abrevia los numeros grandes con
# K, M, B y un decimal (12.719 -> 12,7K). Sin SQL
# nuevo ni variables nuevas. Web regenerada
# version.json 0.655. Anuncio 24 h exacto v0.655
# Tesoreria / Hierro completo.
# v0.656 (Comercio vender tras equipar, normal +0,001,
# captura del usuario 26 dic 15:51: vender Manto del Rey
# Orco x5 salia aun se esta sincronizando): techo de
# decremento viejo {bag:0,total:8} de equipar el ultimo
# manto nunca limpio tras comprar 5 mas; el cliente
# capaba con el marcador crudo y rechazaba pre-sync sin
# llegar al servidor. Arreglo solo cliente: techo elevado
# con ganancia propia neta posterior, vender sincroniza
# antes de rechazar (max 2 syncs), reparacion de techos
# viejos por exceso en copia BD. Sin cambios servidor,
# sin SQL ni variables nuevas. Web regenerada
# version.json 0.656. Anuncio 24 h exacto aprobado
# v0.656 Comercio / Vender items tras equipar.
# v0.657 (Comercio venta segura, normal +0,001, aprobada
# 26 dic 16:41): vender decrementaba sin retirar la pieza
# y cada reintento destruia una copia; venta atomica con
# pieza exacta, reparacion de mochila desde servidor en
# sync, techo/limpieza del registro de piezas y dedupe
# clientListId. Sin SQL ni variables nuevas. Web
# regenerada version.json 0.657. Anuncio 24 h exacto
# aprobado v0.657 Comercio / Venta segura y mochila
# restaurada.
# v0.658 (Guardado cola pagada, normal +0,001, aprobada
# 26 dic 16:55): compra pagada con marcas avanzadas y
# cola aun alta rechazaba al limpiarse; suelo autoritativo
# pendingBurn consumible en save.js y sync de inventario/
# reparacion al entrar (timer cancelado por renderTick).
# Sin SQL ni variables nuevas. Web regenerada
# version.json 0.658. Anuncio 24 h exacto aprobado
# v0.658 Guardado / Cola pagada y mochila al entrar.
# v0.659 (Comercio sincroniza y vende, normal +0,001,
# aprobada 26 dic 17:31): puerta pre-fetch de sync
# frenaba por techo de Botas con compra solo en journal
# de copia guardada; ganancia maxima memoria/guardada,
# espera persistencia BD antes de diferir y pendiente
# coincidente como prueba de pieza al vender en
# social.js. Sin SQL ni variables nuevas. Web
# regenerada version.json 0.659. Anuncio 24 h exacto
# aprobado v0.659 Comercio / Sincroniza y vende.
check(json.loads(version_json).get('version') == '0.659', f'version.json no es 0.659: {version_json}')
# Verificación previa (v0.311): web/api/*.js idénticos byte a
# byte a api/*.js (la fuente), y assets referenciados existen.
import hashlib, re as _re
for _fn in ('referrals', 'gold', 'social', 'save', 'statistics'):
    _src = open(os.path.expanduser(f'~/workspace/orc-shelter/api/{_fn}.js'), 'rb').read()
    _web = open(os.path.expanduser(f'~/workspace/orc-shelter/web/api/{_fn}.js'), 'rb').read()
    check(hashlib.sha256(_src).digest() == hashlib.sha256(_web).digest(),
          f'web/api/{_fn}.js difiere de api/{_fn}.js: regenera con bun build-web.ts')
_web_dir = os.path.expanduser('~/workspace/orc-shelter/web')
# Ronda 14 (2): rooms con '_' o mayuscula en el nombre
# (rooms/Sala_Nueva.png) no casaban [a-z0-9-]: no entraban en
# _refs, no se comprobaba su existencia ni se subian, y el
# chequeo de rooms referenciados pasaba en falso (404 en
# produccion). Misma clase [A-Za-z0-9_-]+ que en
# make-itch-zip.py (allowlist, rewrite y refs).
_ref_re = _re.compile(
    r'(?:app-[a-z0-9]+\.(?:js|css)|rooms/[A-Za-z0-9_-]+\.(?:avif|png))')
_pages = {'index.html': html, 'docs.html': docs,
          'migration.html': migration, 'statistics.html': statistics,
          'demo.html': demo}
_bundle_files = sorted(
    f for f in os.listdir(_web_dir)
    if _re.fullmatch(r'app-[a-z0-9]+\.(?:js|css)', f))
check(len(_bundle_files) == 2,
      f'se esperaban app-*.js + app-*.css en web/, hay {_bundle_files}')
for _bf in _bundle_files:
    _pages[_bf] = open(os.path.join(_web_dir, _bf),
                       encoding='utf-8').read()
_refs = {}
for _page, _text in _pages.items():
    for _asset in sorted(set(_ref_re.findall(_text))):
        _refs.setdefault(_asset, []).append(_page)
        check(os.path.isfile(os.path.join(_web_dir, _asset)),
              f'asset referenciado ausente en web/: {_asset} '
              f'(referenciado por {_page})')
# Las 4 paginas del juego deben cargar exactamente el bundle
# presente; si una apunta a un hash viejo, el despliegue
# serviria JS/CSS que no se suben.
for _page in ('index.html', 'migration.html', 'statistics.html',
              'demo.html'):
    _page_app = sorted(set(_re.findall(
        r'app-[a-z0-9]+\.(?:js|css)', _pages[_page])))
    check(_page_app == _bundle_files,
          f'{_page} referencia {_page_app}, bundle en web/ '
          f'es {_bundle_files}: regenera con bun build-web.ts')
print('refs OK:', len(_refs), 'assets en 5 HTML + bundle')
for _fn in ('referrals', 'gold', 'social', 'save', 'statistics'):
    _src = open(os.path.expanduser(f'~/workspace/orc-shelter/api/{_fn}.js'), encoding='utf-8').read()
    check('BLOB_READ_WRITE_TOKEN' not in _src and 'vercel-storage' not in _src,
          f'api/{_fn}.js aun referencia el respaldo anterior (v0.473: solo Supabase)')
print('verificacion previa OK: api identicos, assets presentes, solo Supabase')
docs_js = open(os.path.expanduser('~/workspace/orc-shelter/web/docs.js'), encoding='utf-8').read()
check('currentId' in docs_js, 'docs.js no parece el JS de la guia: regenera con bun build-web.ts')
# Backend de referidos: función serverless /api/referrals (fuente en
# ~/workspace/orc-shelter/api/referrals.js; build-web.ts la copia a
# web/api/). v0.473: solo Supabase (SUPABASE_URL +
# SUPABASE_SERVICE_ROLE_KEY); ya no necesita store de respaldo.
referrals_fn = open(os.path.expanduser('~/workspace/orc-shelter/web/api/referrals.js'), encoding='utf-8').read()
# Backend de compra de oro: /api/gold verifica on-chain el evento
# PackagePurchased de la economía V6 activa sobre el token GGOLD
# nuevo (Base Sepolia, v0.208, Banco abierto, mint + reparto
# 60/30/10, retiro 30% a tesorería) antes de acreditar; también
# registra quema/mint/migración (319,1) de la economía
# (fuente en api/gold.js; build-web.ts la copia a web/api/).
# Solo Supabase (v0.473). v0.210: al reclamar en la Fundición
# firma mintSmeltery con la clave del operator de la variable de
# entorno GHORZUN_OPERATOR_PRIVATE_KEY (puesta en Vercel por el
# agente principal, nunca en código) y espera confirmación antes
# de acreditar; sin la variable el claim responde
# mint_not_configured sin acreditar.
# v0.220 (auditoría Cloudflare): sesiones con challenge del
# servidor y dominio allow-list (SESSION_DOMAINS solo si se
# sirve desde otro hostname; localhost solo con
# SESSION_ALLOW_LOCALHOST=1, nunca en producción). Antes o
# justo al desplegar hay que RE-PEGAR supabase-referrals.sql
# entero en Supabase (migración legacy atómica + locks
# welcome); sin eso la migración legacy falla cerrada.
# v0.221 (V7 activo con token nuevo): sube la web regenerada
# (index, docs, version.json 0.221, api/gold.js con economía
# V7 activa y migración entregando el legacy); sin cambios de
# rutas ni variables nuevas.
# v0.222 (Banco más claro): desglose oro en juego vs GGOLD en
# wallet y retirar limitado al GGOLD en wallet.
# v0.223 (contrato Banco listo, SIN DESPLEGAR): sube la web
# regenerada (index, docs, version.json 0.223, api/gold.js
# con GhorzunBank dormido: bankStatus/verifyBankTx falla
# cerrado); pestañas COMPRAR/VENDER/HISTORIAL sobre la V7
# hasta la activación 0.232 confirmada por el dueño. Sin
# cambios de rutas ni variables nuevas.
gold_fn = open(os.path.expanduser('~/workspace/orc-shelter/web/api/gold.js'), encoding='utf-8').read()
# v0.242: backend social /api/social (comercio + clanes, sesion
# firmada por wallet, solo Supabase desde v0.473; build-web.ts lo
# copia a web/api/). Web regenerada version.json 0.242.
social_fn = open(os.path.expanduser('~/workspace/orc-shelter/web/api/social.js'), encoding='utf-8').read()
# v0.243: partidas por wallet /api/save (Supabase ghorzun_saves;
# gold/referrals/social en Supabase ghorzun_docs; desde v0.473
# Supabase es la unica fuente, sin respaldo).
# Requiere pegar el bloque v0.243 de supabase-referrals.sql.
save_fn = open(os.path.expanduser('~/workspace/orc-shelter/web/api/save.js'), encoding='utf-8').read()
# v0.529: estadisticas publicas /api/statistics (cache 600 s;
# fuente en api/statistics.js, build-web.ts la copia a web/api/).
statistics_fn = open(os.path.expanduser('~/workspace/orc-shelter/web/api/statistics.js'), encoding='utf-8').read()
# Sin SDK de terceros (v0.146): la wallet es la extensión del
# navegador (EIP-1193, sin WalletConnect); no hay bundle que
# subir ni páginas de callback.
import glob
# cleanUrls: /docs sirve docs.html y / sirve index.html.
# Fondos de sala (AVIF con hash en el nombre, generados por
# build-web.ts en web/rooms/): binarios en base64 con caché
# inmutable; el juego los descarga solo para las salas presentes.
room_files = sorted(glob.glob(os.path.expanduser('~/workspace/orc-shelter/web/rooms/*.avif')))
# v0.370: el logo GGOLD sale del bundle como rooms/*.png con
# hash (lo importa App.tsx) y ademas en /token/ estable.
logo_files = sorted(glob.glob(os.path.expanduser('~/workspace/orc-shelter/web/rooms/ggold-logo-*.png')))
check(len(logo_files) == 1, f'logo GGOLD del bundle ausente o duplicado: {logo_files}: regenera con bun build-web.ts')
# v0.258: sin Ascensor, 25 fondos (24 salas + roca); web
# regenerada con version.json 0.258.
check(len(room_files) == 30, f'faltan fondos de sala en web/rooms/ ({len(room_files)}): regenera con bun build-web.ts')
# Ronda 13 (5): un rooms/*.png referenciado que no fuera el
# logo pasaba la verificacion de refs (existe en web/) pero
# NO se subia (solo AVIF + logo): 404 en produccion. Se
# suben TODOS los rooms/* referenciados por las paginas o
# el bundle, sea cual sea su extension, ademas de los AVIF
# y el logo de siempre.
_referenced_rooms = sorted(
    a for a in _refs if a.startswith('rooms/'))
_upload_rooms = sorted(set(
    [os.path.basename(f) for f in room_files + logo_files]
    + [os.path.basename(a) for a in _referenced_rooms]))
room_entries = [{
    'file': 'rooms/' + name,
    'data': base64.b64encode(
        open(os.path.join(_web_dir, 'rooms', name), 'rb').read()).decode(),
    'encoding': 'base64',
} for name in _upload_rooms]
check({e['file'] for e in room_entries} >= set(_referenced_rooms),
      'rooms referenciados no incluidos en la subida: '
      f'{sorted(set(_referenced_rooms) - {e["file"] for e in room_entries})}')
# Token GGOLD (v0.370): logo y metadatos con URL estable.
token_logo = open(os.path.expanduser('~/workspace/orc-shelter/web/token/ggold-logo.png'), 'rb').read()
token_json = open(os.path.expanduser('~/workspace/orc-shelter/web/token/ggold.json'), encoding='utf-8').read()
check(json.loads(token_json).get('symbol') == 'GGOLD', 'ggold.json sin simbolo GGOLD')
token_entries = [
    {'file': 'token/ggold-logo.png',
     'data': base64.b64encode(token_logo).decode(),
     'encoding': 'base64'},
    {'file': 'token/ggold.json', 'data': token_json},
]
# Favicon e informacion del sitio (v0.614): iconos, OG,
# manifest, robots y sitemap en la raiz.
_site_names = ['favicon.svg', 'favicon.ico', 'favicon-32.png',
               'apple-touch-icon.png', 'icon-192.png',
               'icon-512.png', 'og-image.png']
site_entries = [{
    'file': name,
    'data': base64.b64encode(
        open(os.path.join(_web_dir, name), 'rb').read()).decode(),
    'encoding': 'base64',
} for name in _site_names] + [
    {'file': name,
     'data': open(os.path.join(_web_dir, name), encoding='utf-8').read()}
    for name in ('site.webmanifest', 'robots.txt', 'sitemap.xml')]
print('site assets', [e['file'] for e in site_entries])
print('token GGOLD', len(token_logo), 'bytes logo')
print('room assets', len(room_entries),
      '(AVIF + logo + rooms referenciados),',
      sum(len(e['data']) for e in room_entries) * 3 // 4, 'bytes')
# JS/CSS del juego en archivos con hash (v0.134, peso de carga):
# el index ya no los lleva embebidos; caché inmutable por nombre.
app_files = sorted(glob.glob(os.path.expanduser('~/workspace/orc-shelter/web/app-*.js')) +
                   glob.glob(os.path.expanduser('~/workspace/orc-shelter/web/app-*.css')))
check(len(app_files) == 2, f'faltan app-*.js/css en web/ ({app_files}): regenera con bun build-web.ts')
app_entries = [{
    'file': os.path.basename(f),
    'data': open(f, encoding='utf-8').read(),
} for f in app_files]
print('app assets', [(e['file'], len(e['data'])) for e in app_entries])
vercel_json = json.dumps({'cleanUrls': True, 'headers': [{
    'source': '/version.json',
    'headers': [
        {'key': 'Cache-Control', 'value': 'no-store, no-cache, must-revalidate'},
    ]}, {
    'source': '/(.*)',
    'headers': [
        {'key': 'X-Content-Type-Options', 'value': 'nosniff'},
        {'key': 'Referrer-Policy', 'value': 'strict-origin-when-cross-origin'},
        {'key': 'X-Frame-Options', 'value': 'SAMEORIGIN'},
        {'key': 'Content-Security-Policy', 'value': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://base-sepolia-rpc.publicnode.com https://base-sepolia.drpc.org https://sepolia.base.org; font-src 'self' data:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'"},
    ]}, {
    'source': '/',
    'headers': [
        {'key': 'Cache-Control', 'value': 'no-cache'},
    ]}, {
    'source': '/docs',
    'headers': [
        {'key': 'Cache-Control', 'value': 'no-cache'},
    ]}, {
    'source': '/migration',
    'headers': [
        {'key': 'Cache-Control', 'value': 'no-cache'},
    ]}, {
    'source': '/statistics',
    'headers': [
        {'key': 'Cache-Control', 'value': 'no-cache'},
    ]}, {
    'source': '/demo',
    'headers': [
        {'key': 'Cache-Control', 'value': 'no-cache'},
    ]}, {
    'source': '/docs.js',
    'headers': [
        {'key': 'Cache-Control', 'value': 'no-cache'},
    ]}, {
    'source': '/rooms/(.*)',
    'headers': [
        {'key': 'Cache-Control', 'value': 'public, max-age=31536000, immutable'},
    ]}, {
    'source': '/app-(.*)',
    'headers': [
        {'key': 'Cache-Control', 'value': 'public, max-age=31536000, immutable'},
    ]}, {
    'source': '/token/(.*)',
    'headers': [
        {'key': 'Cache-Control', 'value': 'public, max-age=86400'},
    ]}, {
    'source': '/(favicon\\.svg|favicon\\.ico|favicon-32\\.png|apple-touch-icon\\.png|icon-192\\.png|icon-512\\.png|og-image\\.png)',
    'headers': [
        {'key': 'Cache-Control', 'value': 'public, max-age=86400'},
    ]}, {
    'source': '/(site\\.webmanifest|robots\\.txt|sitemap\\.xml)',
    'headers': [
        {'key': 'Cache-Control', 'value': 'public, max-age=3600'},
    ]}]})
s, out = api('POST', '/v13/deployments', {
    'name': 'orc-shelter', 'project': pid, 'target': 'production',
    'files': [{'file': 'index.html', 'data': html},
              {'file': 'docs.html', 'data': docs},
              {'file': 'migration.html', 'data': migration},
              {'file': 'statistics.html', 'data': statistics},
              {'file': 'demo.html', 'data': demo},
              {'file': 'docs.js', 'data': docs_js},
              {'file': 'version.json', 'data': version_json},
              {'file': 'api/referrals.js', 'data': referrals_fn},
              {'file': 'api/gold.js', 'data': gold_fn},
              {'file': 'api/social.js', 'data': social_fn},
              {'file': 'api/save.js', 'data': save_fn},
              {'file': 'api/statistics.js', 'data': statistics_fn},
              {'file': 'vercel.json', 'data': vercel_json}] + room_entries + app_entries + token_entries + site_entries,
    'projectSettings': {'framework': None, 'buildCommand': None, 'installCommand': None, 'outputDirectory': None}})
print('create deployment', s, out.get('id'), out.get('readyState'), out.get('error', ''))
check(s in (200, 201) and out.get('id'), f'despliegue rechazado: {s} {out.get("error", "")}')
dep = out['id']
# Ronda 13 (6): sondeo amplio (120 x 5 s = 10 min, antes
# 40 x 3 s) y tolerante a timeouts transitorios del GET.
# Si aun asi no hay estado final, NO es un fallo: el
# despliegue puede llegar a READY y pasar a produccion
# despues; se sale con su id para verificar alias/version
# de ESE id antes de re-desplegar.
d = {}
for i in range(120):
    s, d_new = api('GET', '/v13/deployments/' + dep, soft=True)
    if d_new:
        d = d_new
    print(i, d.get('readyState'), d.get('url'))
    if d.get('readyState') in ('READY', 'ERROR', 'CANCELED'):
        print('FINAL', json.dumps({'id': d.get('id'), 'readyState': d.get('readyState'), 'alias': d.get('alias')}, indent=1))
        break
    time.sleep(5)
else:
    raise SystemExit(
        f'RESULTADO DESCONOCIDO: despliegue {dep} sin estado '
        f'final tras 120 sondeos (ultimo estado '
        f'{d.get("readyState")!r}); puede pasar a produccion '
        'todavia. NO re-despliegues sin verificar antes el '
        f'alias/version de ESE id ({dep}) y el alias '
        'orc-shelter.vercel.app.')
check(d.get('readyState') == 'READY',
      f"despliegue {dep} no READY: {d.get('readyState')}")
check(d.get('target') in (None, 'production'),
      f"despliegue {dep} no es de produccion: {d.get('target')}")
# El alias de produccion debe apuntar a ESTE despliegue: un
# READY sin alias deja sirviendo la version anterior. Se
# sondea con reintentos (la asignacion puede tardar).
_prod_alias = 'orc-shelter.vercel.app'
for _i in range(40):
    s, d_new = api('GET', '/v13/deployments/' + dep, soft=True)
    if d_new:
        d = d_new
    _alias = d.get('alias') or []
    if _prod_alias in _alias:
        break
    print('esperando alias', _i, _alias)
    time.sleep(3)
check(_prod_alias in (d.get('alias') or []),
      f'RESULTADO DESCONOCIDO: el alias {_prod_alias} aun no '
      f'apunta al despliegue {dep}: {d.get("alias")}; puede '
      'asignarse despues. NO re-despliegues sin verificar '
      f'antes el alias/version de ESE id ({dep}).')
print('alias de produccion apunta al despliegue nuevo:', _prod_alias)
# Y lo servido en el alias debe ser la version esperada:
# fetch de /version.json con reintentos (propagacion/CDN),
# sin seguir redirects a otro host.
_expected_version = json.loads(version_json).get('version')
_served_version = None
for _i in range(15):
    try:
        _req = urllib.request.Request(
            f'https://{_prod_alias}/version.json?deployment={dep}',
            headers={'Cache-Control': 'no-cache'})
        with urllib.request.build_opener(NoRedirect()).open(
                _req, timeout=10) as _r:
            _served_version = json.loads(
                _r.read().decode()).get('version')
    except Exception as _err:
        print('version servida aun no legible', _i, type(_err).__name__)
        _served_version = None
    if _served_version == _expected_version:
        break
    time.sleep(2)
check(_served_version == _expected_version,
      f'RESULTADO DESCONOCIDO: /version.json servido '
      f'{_served_version!r} != esperado {_expected_version!r} '
      f'tras reintentos, pero el despliegue {dep} ya tiene '
      'el alias y puede propagarse despues. NO '
      're-despliegues sin verificar antes el alias/version '
      f'de ESE id ({dep}).')
print('version servida verificada:', _served_version)
# v0.460 (run-7 #73) + preflight: la proteccion estandar
# (dominio de produccion publico, previews y URLs generadas
# protegidas) se verifica ANTES de desplegar y solo se
# parchea si difiere; aqui ya no se muta el proyecto.
print('ssoProtection estandar verificada en preflight')
