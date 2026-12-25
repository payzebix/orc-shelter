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
check(json.loads(version_json).get('version') == '0.603', f'version.json no es 0.603: {version_json}')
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
              {'file': 'vercel.json', 'data': vercel_json}] + room_entries + app_entries + token_entries,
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
