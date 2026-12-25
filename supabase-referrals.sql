-- Ghorzun — referidos en Supabase (pegar entero en el SQL Editor
-- del dashboard de Supabase y ejecutar; es idempotente, se puede
-- pegar más de una vez sin miedo).
--
-- Qué crea:
--   ghorzun_users    una fila por wallet (código único de 6
--                    caracteres, referido por, saldo reclamable,
--                    totales y base del reporte de hierro generado)
--   ghorzun_welcome  caja de bienvenida (una por wallet)
--   ghorzun_claims   registro de reclamos de oro de referidos
--   ghorzun_referral_action(...)  función que aplica cada acción
--                    del panel de forma atómica (bloqueo de filas),
--                    así dos peticiones a la vez no se pisan y no
--                    hay blob_conflict.
--
-- v0.134 (auditoría v0.124, alto 3, anti-alt): máximo 3 cajas
-- de bienvenida por referidor y día UTC (diferida si se supera),
-- caja liberada por tramos según progreso real (20% al instante,
-- +40% a las 24 h con 500 de hierro generado acreditado, resto
-- a las 72 h con 2000) y 5% con tope de 2000 de hierro generado
-- acreditado por referido y día (máx. 100/día por referido) y
-- 500 + 1000/h por reporte. Saldos ya ganados intactos. La vía
-- Blob (api/referrals.js) ya lo aplica; re-pegar este archivo
-- actualiza la vía Supabase igual.
--
-- Corrección 2026-12-21 (auditoría): la caja de bienvenida es
-- solo para wallets recién registradas (gracia de 1 h desde el
-- alta; wallet vieja con código válido = ref_existing_account,
-- sin caja) y el email no se acepta del body ni se devuelve (el
-- panel muestra nombre o wallet abreviada).
-- v0.146 (2026-12-21): fuera el login por correo; user_id es la
-- dirección de la wallet de extensión del navegador (0x… en
-- minúsculas), verificada por su firma en api/referrals.js. La
-- fila de la cuenta anterior se renombra a la wallet desde esa
-- misma capa, sin re-pegar SQL. Re-pegar este archivo es
-- OPCIONAL: solo actualiza comentarios y el nombre enmascarado.
--
-- v0.183 (auditoría 2026-12-21, A4/A6/C2): reporte con
-- allowance acumulativo prorrateado, tope global por referidor
-- (10000 de hierro generado/día entre todos sus referidos) y
-- tope global de bienvenidas (50/día).
-- v0.206 (segunda auditoría): allowance 7000/h, banco máx.
-- 14000, acorde a producción+botín tardíos; entrega
-- idempotente: bienvenida y reclamos se reentregan con el
-- mismo id hasta que el cliente confirma
-- (welcomeClaimed/claimApplied), sin marcar entregado antes
-- de responder. Un solo backend: si Supabase está configurado
-- y faltan tablas, api/referrals.js falla cerrado en vez de
-- caer al Blob. Re-pegar este archivo (idempotente) actualiza
-- la vía Supabase; la vía Blob ya lo aplica sin re-pegar.
--
-- v0.326 (2026-12-23, auditoría run-6, medios 11/34/35):
-- RE-PEGAR ESTE ARCHIVO ENTERO ES OBLIGATORIO tras desplegar.
-- Sin allowance inicial de hierro generado (el primer reporte
-- fija la base y acumula desde ahí), lista de referidos
-- acotada a 100 + total, claims acotados a 50, tope de
-- referidos por referidor y de cuentas totales.
--
-- v0.220 (2026-12-22, auditoría Cloudflare): RE-PEGAR ESTE
-- ARCHIVO ENTERO ES OBLIGATORIO. Topes welcome con advisory
-- locks (concurrencia ya no salta 3/referidor ni 50/global) y
-- migración legacy atómica/idempotente al final del archivo;
-- api/referrals.js falla cerrado si faltan esas funciones.
--
-- v0.460 (auditoría run-7, #23/#38/#40/#74/#75):
-- RE-PEGAR ESTE ARCHIVO ENTERO ES OBLIGATORIO tras desplegar.
-- Ligadura legacy (bound) separada de migración (migrated),
-- allowance de reporte bancado sin perder accrual, merge sin
-- auto-referido y poda con tombstone sin borrar referidores.
--
-- Seguridad: RLS activado en las tres tablas y SIN políticas
-- públicas: nadie puede leer ni escribir con la clave anon. Solo
-- el servidor (función /api/referrals de Vercel) accede, con la
-- service role key guardada en variables de entorno de Vercel
-- (SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY), nunca en el cliente.
-- La identidad del jugador la verifica el servidor contra la
-- firma de su wallet antes de llamar a la función.

-- =====================================================================
-- Auditoría run-8 (M1/M2/B1-B5): RE-PEGAR ESTE ARCHIVO ENTERO
-- ES OBLIGATORIO tras desplegar. No pegar fragmentos.
-- M2: todo el archivo va en UNA transacción (create index sin
-- CONCURRENTLY es compatible con transacción; no hay ninguna
-- sentencia que exija salir de ella), con lock_timeout acotado:
-- si el pegado se interrumpe o algo falla, se revierte entero y
-- el esquema anterior queda intacto. Además, cada tabla activa
-- RLS y revoca privilegios nada más crearse, cada función se
-- revoca nada más crearse, y una verificación final de grants
-- aborta (rollback) si public/anon/authenticated conservara
-- algún acceso. Si el editor deja la transacción abierta tras
-- un pegado parcial, idle_in_transaction_session_timeout la
-- revierte sola; aun así, re-pegar el archivo entero.
-- M1: ciclos de referidos rechazados (ancestros, prof. máx. 64)
-- en registro, import y migración. B1: topes legacy. B2:
-- índices welcome(created_at) y users(credited_global_day) y
-- orden de locks consistente. B3: claims sin duplicar (exceso
-- a pending). B4: constraints NOT VALID -> update -> validate.
-- B5: casts con guarda regex y acción desconocida rechazada
-- sin crear cuenta.
-- =====================================================================
-- =====================================================================
-- Auditoría ronda 10 (2026-12-24): RE-PEGAR ESTE ARCHIVO ENTERO
-- ES OBLIGATORIO tras desplegar. No pegar fragmentos.
-- 1. Rate-limit: la poda respeta la ventana de cada clave
--    (window_secs guardado; solo se borra si
--    window_start + window_secs < now()).
-- 2. Report: gold_reported es monotónico (un delta negativo no
--    baja la base; la base solo se fija la primera vez).
-- 3. Migración/import: welcome o claims perdidos por conflicto
--    compensan pending; el exceso de claims descuenta
--    total_claimed completo, no solo lo devuelto a pending.
-- 4. Fusión: credited_day/global y la pareja
--    gold_reported/gold_reported_at quedan coherentes (también
--    en la fusión Blob, que antes no fusionaba la base).
-- 5. Limpieza: ciclos existentes de cualquier longitud se
--    rompen de forma determinista (menor user_id de cada ciclo).
-- 6. Poda de usuarios: también mira earned_for_referrer,
--    credited de hoy/global, gold_reported, allowance y
--    welcome_deferred.
-- 7. Verificación final: grants de columna (attacl) y
--    definición/validez de los índices, no solo su existencia.
-- =====================================================================
-- =====================================================================
-- Auditoría ronda 11 (bajo): RE-PEGAR ESTE ARCHIVO ENTERO ES
-- OBLIGATORIO tras desplegar. La migración legacy, al repuntar
-- los referidos del legacy al destino, no aplicaba el tope de
-- 1000 referidos por referidor (las demás rutas sí): un legacy
-- con muchos referidos dejaba al destino por encima del tope.
-- Ahora se cuentan los referidos que el destino ya tiene y
-- solo se repuntan hasta completar 1000; el exceso queda sin
-- referidor, igual que en el caso de ciclo.
-- =====================================================================
-- =====================================================================
-- Auditoría ronda 12: RE-PEGAR ESTE ARCHIVO ENTERO ES
-- OBLIGATORIO tras desplegar. No pegar fragmentos.
-- 1. (medio) Saldos de referidos exactos: el reporte ya no
--    redondea pending/total_earned/generated_credited/
--    earned_for_referrer a céntimos en cada reporte (con
--    incrementos de 0,1 de hierro, earn=0,005 redondeaba a
--    0,01 y el 5% se duplicaba hasta el cap). Se redondea
--    solo al mostrar (ghorzun_referral_state) y al reclamar,
--    con suelo a céntimos: el resto sub-céntimo se queda en
--    pending en vez de perderse con pending=0. Las
--    compensaciones de migración/import tampoco redondean
--    saldos internos exactos.
-- 3. (bajo) Fusión legacy: los contadores diarios
--    credited_today/credited_global_today se SUMAN (con su
--    cap) en vez de quedarse con el mayor de las dos filas,
--    que dejaba gastar el cap diario dos veces.
-- 5. (bajo) Poda por inactividad real: nueva columna
--    last_seen_at, actualizada en cada acción de
--    ghorzun_referral_action (me/report/claim/...) y en las
--    fusiones legacy; la poda exige además 7 días sin
--    actividad, así una cuenta vacía pero activa ya no se
--    borra ni rota su código de invitación. Al pegar, las
--    filas existentes reciben last_seen_at=now() (gracia de
--    7 días desde el pegado).
-- =====================================================================
-- =====================================================================
-- Auditoría ronda 13 (bajo): RE-PEGAR ESTE ARCHIVO ENTERO ES
-- OBLIGATORIO tras desplegar. No pegar fragmentos.
-- 1. Poda: candidatos bloqueados FOR UPDATE SKIP LOCKED y
--    predicados reevaluados en el DELETE (un me concurrente
--    que actualiza last_seen_at ya no pierde su cuenta ni
--    rota su código).
-- 2. Limpieza de ciclos: poda por grado de entrada (las ramas
--    que alimentan un ciclo salen; quedan solo nodos de
--    ciclo) y se rompe el menor de cada ciclo, sin tocar
--    ramas del árbol de referidos.
-- 3. Claims legacy: la suma saneada nunca supera
--    totalClaimed tras el ajuste del exceso (antes 50 claims
--    de 1000000 eran importables con totalClaimed=0).
-- 4. Welcome en conflicto: siempre se compensa a pending el
--    resto exacto (gold - released); ya no se difiere una
--    caja nueva entera aunque la perdida estuviera reclamada.
-- =====================================================================
-- =====================================================================
-- Auditoría ronda 14 (bajo): RE-PEGAR ESTE ARCHIVO ENTERO ES
-- OBLIGATORIO tras desplegar. No pegar fragmentos.
-- 3. Compensación welcome en conflicto (import, migración
--    legacy y migración Blob): el resto gold-released de una
--    caja con tranches ya NO entra entero e inmediato en
--    pending (saltaba el bloqueo por tramos: hasta 2500 al
--    instante sin cumplir 24 h/500 ni 72 h/2000). Queda en
--    welcome_comp_locked con su gold/released/fecha de
--    origen y se libera a pending por los MISMOS tramos
--    (20% / 60% a 24 h+500 / 100% a 72 h+2000, mínimo 100 en
--    la primera liberación) en cada acción del panel y al
--    terminar import/migración. Sin tranches, la compensación
--    sigue inmediata (esa caja ya era liberable entera).
-- 4. Limpieza de ciclos al pegar: el advisory lock del
--    grafo (orden B2, nivel 1) se toma al inicio del pegado
--    (y se re-toma, no-op, al inicio del bloque) ANTES de la
--    foto en tabla temporal y cada update va condicionado
--    al referred_by de la foto; si aun así cambió
--    (escritura fuera del lock), se repite la foto en vez
--    de anular un enlace
--    legítimo concurrente. Antes foto->update sin lock
--    podía borrar el enlace nuevo de la víctima.
-- 6. Report (verificado, sin cambio de semántica): la RPC ya
--    es high-water — delta = total - gold_reported y la base
--    solo sube (greatest), un total menor no la baja ni
--    re-acredita al volver a subir; el allowance es
--    persistente (generated_allowance bancado, +7000/h,
--    tope 14000, inicial 0) y NO hay ningún +25 fijo por
--    reporte en la RPC (el cap 25+7000h vive en la capa JS
--    que acota el total enviado; el crédito en SQL sigue
--    limitado por el allowance bancado, así que repetir
--    reportes no renueva +25 de crédito).
-- =====================================================================
-- =====================================================================
-- Auditoría ronda 15 (bajo): RE-PEGAR ESTE ARCHIVO ENTERO ES
-- OBLIGATORIO tras desplegar. No pegar fragmentos.
-- 1. Compensación welcome agregada: al mezclar dos
--    compensaciones, since=least y la fracción sobre el gold
--    agregado liberaban antes los tranches de la más joven
--    (edad y mínimo 100 de la vieja aplicados al total).
--    Ahora cada compensación vive en su fila de
--    ghorzun_welcome_comp con su gold/released/locked/since
--    y se libera por separado; las columnas welcome_comp_*
--    de ghorzun_users quedan como suma derivada (estado y
--    poda sin cambio). Al pegar, el agregado existente sin
--    filas se migra a una fila normalizada (sin perder
--    locked y sin regalar el mínimo 100 si el agregado era
--    inconsistente); re-pegar no duplica (solo migra si no
--    hay filas). En la fusión legacy las filas se mueven al
--    destino, no se suman entre sí.
-- 2. Verificación final de grants: ya no mira solo ACL
--    directos (relacl/attacl/proacl). Comprueba privilegios
--    EFECTIVOS de anon/authenticated con
--    has_table_privilege/has_column_privilege/
--    has_function_privilege expandiendo herencia y
--    membresía de roles (incluido SET ROLE y PUBLIC), y
--    barre acceso indirecto preexistente: políticas RLS
--    aplicables a public/anon/authenticated en tablas
--    ghorzun_*, vistas/matviews/foreign tables ghorzun_* o
--    que dependan (transitivamente) de las tablas del juego
--    accesibles por anon/authenticated (salvo vistas
--    security_invoker, que usan privilegios del invocante),
--    tablas ghorzun_* desconocidas accesibles y funciones
--    SECURITY DEFINER ghorzun_* ejecutables por
--    anon/authenticated. Si algo da acceso indirecto, la
--    verificación aborta y toda la transacción se revierte
--    (hay que retirar ese acceso a mano y re-pegar).
-- 3. pruneClaims (revisado, sin cambio): en SQL no hay
--    fusión de claims con id nuevo duplicable. El exceso
--    sobre 50 vuelve a pending descontando total_claimed
--    (saneamiento/import/migración, con marcador único) y
--    el claim nuevo de la acción claim descuenta pending
--    en la misma transacción y se reentrega con el mismo
--    id hasta claimApplied; los aplicados solo se borran
--    tras confirmación del cliente (o poda >30 días).
-- =====================================================================
-- =====================================================================
-- Auditoría ronda 16 (bajo): RE-PEGAR ESTE ARCHIVO ENTERO ES
-- OBLIGATORIO tras desplegar. No pegar fragmentos.
-- 1. Barrido SECURITY DEFINER amplio: la ronda 15 solo miraba
--    funciones ghorzun_* en public. Una función con otro
--    nombre o en otro schema, ejecutable por
--    anon/authenticated y cuyo owner puede tocar las tablas
--    del juego, una vista que llega al juego a través de una
--    función, un trigger (pg_trigger) o event trigger, una
--    tabla ghorzun_* fuera de public o una secuencia del
--    juego accesible daban acceso indirecto sin abortar.
--    Ahora la verificación final calcula el cierre transitivo
--    de objetos que tocan el juego (dependencias pg_depend +
--    referencias en el cuerpo/vista, incluidas llamadas sin
--    cualificar en el mismo schema o vía search_path de la
--    función) y aborta si anon/authenticated puede ejecutarlo
--    o alcanzarlo: función SECURITY DEFINER con cualquier
--    nombre/schema, vista/matview/foreign table/tabla
--    desconocida/secuencia en cualquier schema, trigger sobre
--    tabla del juego o disparable por el cliente (incluido
--    vía auth/storage/realtime), event trigger, regla,
--    política, expresión (default/check/índice), agregado,
--    operador, cast o tipo que invoque una función que toca
--    el juego, y foreign table que apunte a él por opciones.
--    También aborta la función
--    SECURITY DEFINER ejecutable, con owner capaz de tocar el
--    juego y cuerpo opaco (SQL dinámico EXECUTE, DDL/GRANT,
--    SET ROLE, dblink, nextval/setval con argumento no
--    literal, lenguaje no analizable sql/plpgsql), porque su
--    destino no se puede probar estáticamente.
--    Allowlist documentada SOLO para ese tier opaco (nunca
--    exime una referencia explícita al juego ni un trigger
--    sobre tabla del juego): funciones miembro de una
--    extensión instalada (pg_depend deptype 'e': pgcrypto,
--    pg_net, pg_cron, pgmq, vault, pg_graphql, etc.) y las
--    funciones de sistema Supabase conocidas listadas por
--    schema+nombre+owner en la verificación final (auth.*,
--    storage.*, realtime.*, supabase_functions.http_request,
--    graphql_public.graphql, vault.*, pgbouncer.get_auth y
--    public.pgrst_ddl_watch/pgrst_drop_watch/
--    rls_auto_enable). Sin cambios de esquema ni de datos:
--    sigue siendo una sola transacción idempotente y, si el
--    barrido encuentra acceso indirecto, todo se revierte.
-- =====================================================================
-- =====================================================================
-- Auditoría ronda 17 (bajo): RE-PEGAR ESTE ARCHIVO ENTERO ES
-- OBLIGATORIO tras desplegar. No pegar fragmentos.
-- El barrido ronda 16 miraba cada objeto por separado y la
-- composición se le escapaba: una función inocua ejecutable
-- por el cliente que escribe una tabla inocua cuyo trigger
-- llama a una SECURITY DEFINER que toca el juego; una función
-- ejecutable que llama a otra opaca/tainted NO ejecutable por
-- anon/authenticated; y default/check/regla/política evaluados
-- vía ese escritor definer, no vía privilegio directo del
-- cliente sobre la tabla inocua. Además: los privilegios de
-- COLUMNA del owner no contaban para v_privileged_roles; una
-- partición hija (pg_depend deptype 'P'/'S', pg_inherits) no
-- heredaba el taint de su padre ni al revés; las referencias
-- plpgsql sin cualificar se resolvían solo contra el
-- search_path fijado de la función, no contra el del llamante
-- (sin SET search_path, el cliente elige el schema), y un
-- nombre quoted con mayúsculas, guión o unicode nunca casaba
-- con el regex de identificador simple; y el cierre transitivo
-- tenía un tope arbitrario de 32 iteraciones que una cadena
-- más larga saltaba.
-- Ahora la verificación final, tras el cierre de taint (sin
-- tope: hasta punto fijo, los conjuntos solo crecen dentro
-- del catálogo finito), calcula además el cierre de
-- ALCANZABILIDAD desde el cliente, también hasta punto fijo
-- y sin tope: funciones ejecutables por anon/authenticated
-- (y funciones invocables vía operador/cast/tipo sin EXECUTE
-- directo) y relaciones legibles/escribibles por el cliente
-- (más auth/storage/realtime, disparables por signup/subida/
-- mensaje), expandiendo transitivamente llamadas
-- (pg_depend, cuerpo sql/plpgsql con nombres quoted/unicode/
-- guión escapados y search_path del llamante conservador),
-- escrituras a relaciones, triggers, reglas, políticas y
-- expresiones default/check/generated/índice de cada relación
-- alcanzable, vistas y familia partición/herencia, con el
-- contexto privilegiado propagado (definer con owner capaz de
-- tocar el juego, incluidos privilegios de columna y
-- particiones; invoker hereda el contexto del llamante/
-- escritor). Si lo alcanzable incluye una función conocida,
-- tainted u opaca en contexto privilegiado (o definer con
-- owner privilegiado) que el cliente no puede ejecutar
-- directamente, o una relación tainted alcanzable en contexto
-- privilegiado, aborta y toda la transacción se revierte.
-- La allowlist sigue siendo SOLO para el tier opaco: nunca
-- exime una referencia explícita al juego, un trigger sobre
-- la familia del juego ni una composición que llegue a una
-- función tainted/conocida. Sin cambios de esquema ni de
-- datos: una sola transacción idempotente, como antes.
-- =====================================================================
-- Corrección 2026-12-25 (errores al re-pegar, auditoría ejecutando
-- el archivo ENTERO contra Postgres real 15.8 y 17.6, no solo
-- parser): (1) 42703 record "pol" has no field "polrelid" no era
-- la columna —pg_policy sí tiene polrelid—: la variable record
-- `pol` tapaba el alias pg_policy pol; igual la variable `t`
-- contra alias pg_type/pg_trigger `t` y el alias `v` contra el
-- record `v` (renombrados v_tbl/gpol/vals). (2) 2201B regex
-- opaca: un ')' de más en la alternativa nextval cerraba el
-- grupo exterior. (3) 42725 text || "char" al acumular avisos
-- con relkind/tgenabled (ahora ::text). (4) 42702 en
-- welcomeClaimed: alias `u` contra la variable %rowtype `u`
-- (ahora gu). Verificado pegando y re-pegando en limpio, sobre
-- datos legacy did:privy: con constraint estricta NOT VALID y
-- ciclo de referidos, con objetos tipo Supabase
-- (auth/storage/realtime/vault/graphql, políticas, triggers,
-- event trigger, vista/matview/secuencia/agregado/operador/
-- cast/tipo/partición/herencia), 20 objetos hostiles que deben
-- abortar con «Verificación final falló» y smoke tests de todas
-- las funciones RPC, en PG15 y PG17. Sin cambios de esquema ni
-- de datos: re-pegar el archivo entero.
-- Corrección 2026-12-25 (42P01 relation "pg_temp.r19_norm_fn"
-- does not exist al pegar en Supabase): el editor SQL ejecuta
-- cada sentencia top-level en sesión/transacción separada, así
-- que la función y las tablas temporales r19 creadas como
-- sentencias sueltas (on commit drop) ya no existían al correr
-- el DO de verificación. Ahora todo lo pg_temp de la
-- verificación nace y muere dentro de ese único DO. Verificado
-- simulando sesiones separadas (una conexión por sentencia,
-- pegado y re-pegado) además del pegado en una sola sesión.
-- =====================================================================
begin;
set local lock_timeout = '10s';
set local statement_timeout = '5min';
set local idle_in_transaction_session_timeout = '120s';
-- Ronda 14 (4): lock del grafo (orden B2, nivel 1) desde el
-- inicio del pegado, antes de cualquier alter table: la
-- limpieza de ciclos (foto temporal -> update) y el resto
-- de mutaciones del grafo del archivo quedan serializadas
-- frente a registro/import/migración/poda concurrentes, sin
-- el deadlock de pedirlo a mitad (con el ACCESS EXCLUSIVE
-- de los alter ya tomado, una acción con el lock de grafo
-- esperaría la tabla y el pegado esperaría el grafo). Las
-- acciones del grafo que lleguen durante el pegado esperan
-- al commit y ya ven el esquema nuevo entero.
do $$
begin
  perform pg_advisory_xact_lock(hashtext('ghorzun-referral-graph'));
end $$;

-- Corrección 2026-12-25 (23514 al re-pegar): las constraints
-- de formato wallet se sueltan AQUÍ, al principio y antes de
-- cualquier UPDATE del archivo. La versión anterior de la
-- constraint solo aceptaba 0x… y las filas legacy did:privy:
-- la violan desde antes de que existiera (NOT VALID no las
-- revisó al crearla, pero sí se exige en cualquier UPDATE que
-- toque la fila): el update de last_seen_at de más abajo
-- tocaba una fila did:privy: y el pegado abortaba antes de
-- llegar al DROP que vivía en el bloque de constraints
-- (línea ~2644). La constraint nueva (0x… o did:privy:) se
-- re-crea en ese bloque, tras los UPDATE de limpieza, igual
-- que antes. Guarda to_regclass: en una BD nueva las tablas
-- aún no existen en este punto. Va tras el advisory lock del
-- grafo (orden de locks B2, ver arriba) y dentro de la misma
-- transacción: si el pegado falla después, el DROP se
-- revierte con todo lo demás.
do $$
begin
  if to_regclass('public.ghorzun_users') is not null then
    alter table public.ghorzun_users
      drop constraint if exists ghorzun_users_wallet_format;
  end if;
  if to_regclass('public.ghorzun_saves') is not null then
    alter table public.ghorzun_saves
      drop constraint if exists ghorzun_saves_wallet_format;
  end if;
end $$;

create table if not exists public.ghorzun_users (
  user_id text primary key,               -- dirección 0x… de la wallet
  code text not null unique,              -- código de invitación (6)
  email text not null default '',
  name text not null default '',
  created_at timestamptz not null default now(),
  referred_by text,                       -- user_id de quien lo refirió
  pending numeric not null default 0,     -- saldo reclamable (5%)
  total_earned numeric not null default 0,
  total_claimed numeric not null default 0,
  gold_reported numeric,                  -- base del contador reportado
  gold_reported_at timestamptz,
  generated_credited numeric not null default 0,
  earned_for_referrer numeric not null default 0
);
-- M2: RLS + revoke inmediatos al crear la tabla.
alter table public.ghorzun_users enable row level security;
revoke all on table public.ghorzun_users
  from public, anon, authenticated;
grant all on table public.ghorzun_users to service_role;
create index if not exists ghorzun_users_referred_by_idx
  on public.ghorzun_users (referred_by);

create table if not exists public.ghorzun_welcome (
  user_id text primary key references public.ghorzun_users(user_id),
  id uuid not null unique,
  gold integer not null,
  item_id text not null,
  claimed boolean not null default false,
  created_at timestamptz not null default now(),
  released integer not null default 0,
  tranches boolean not null default false
);
-- M2: RLS + revoke inmediatos al crear la tabla.
alter table public.ghorzun_welcome enable row level security;
revoke all on table public.ghorzun_welcome
  from public, anon, authenticated;
grant all on table public.ghorzun_welcome to service_role;
-- Columnas v0.134 en tablas ya creadas (idempotente).
alter table public.ghorzun_welcome
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists released integer not null default 0,
  add column if not exists tranches boolean not null default false;
alter table public.ghorzun_users
  add column if not exists credited_day date,
  add column if not exists credited_today numeric not null default 0,
  add column if not exists welcome_deferred boolean not null default false,
  add column if not exists generated_allowance numeric,
  add column if not exists credited_global_day date,
  add column if not exists credited_global_today numeric not null default 0;
-- Ronda 12 (5): última actividad real de la cuenta, para que
-- la poda no borre cuentas vacías activas. Default now() en
-- altas nuevas (import/migración incluidos: sus insert no
-- nombran la columna) y gracia al pegar: las filas que aún
-- no la tienen cuentan como activas desde el pegado, no
-- desde su created_at viejo. En re-pegados el update no
-- toca ninguna fila (ya ninguna es null).
alter table public.ghorzun_users
  add column if not exists last_seen_at timestamptz;
alter table public.ghorzun_users
  alter column last_seen_at set default now();
update public.ghorzun_users
  set last_seen_at = now() where last_seen_at is null;

-- Ronda 14 (3): compensación welcome bloqueada por tramos.
-- welcome_comp_locked = resto aún no liberable (no está en
-- pending, no se puede reclamar); welcome_comp_gold/released
-- = gold total y ya liberado (original + liberado a pending)
-- de la(s) caja(s) compensada(s), para aplicar las mismas
-- fracciones 20/60/100; welcome_comp_since = created_at de
-- la cuenta de origen (la edad de los tramos se mide desde
-- ahí, no desde la fusión). Idempotente.
alter table public.ghorzun_users
  add column if not exists welcome_comp_locked numeric
    not null default 0,
  add column if not exists welcome_comp_gold numeric
    not null default 0,
  add column if not exists welcome_comp_released numeric
    not null default 0,
  add column if not exists welcome_comp_since timestamptz;

-- Ronda 15 (1): cada compensación welcome bloqueada en su
-- fila, con su propio gold/released/locked/since. Antes todo
-- se sumaba en las columnas welcome_comp_* con
-- since=least(...): al mezclar una compensación vieja con
-- una joven, la fracción 20/60/100 (y el mínimo 100) se
-- aplicaba sobre el gold agregado con la edad de la vieja,
-- liberando tranches de la joven antes de cumplir su
-- 24 h/500 o 72 h/2000. Las columnas de ghorzun_users se
-- conservan como suma derivada de estas filas (las lee el
-- estado welcomeCompLocked y la poda); la liberación
-- recalcula la suma desde las filas. La migración del
-- agregado ya existente va tras definir
-- ghorzun_welcome_comp_ensure (abajo), en esta misma
-- transacción y bajo el lock de grafo del pegado.
create table if not exists public.ghorzun_welcome_comp (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.ghorzun_users(user_id),
  gold numeric not null,
  released numeric not null default 0,
  locked numeric not null,
  since timestamptz,
  created_at timestamptz not null default now(),
  check (gold >= 0 and released >= 0 and released <= gold
    and locked >= 0 and locked <= gold)
);
-- M2: RLS + revoke inmediatos al crear la tabla.
alter table public.ghorzun_welcome_comp enable row level security;
revoke all on table public.ghorzun_welcome_comp
  from public, anon, authenticated;
grant all on table public.ghorzun_welcome_comp to service_role;
create index if not exists ghorzun_welcome_comp_user_idx
  on public.ghorzun_welcome_comp (user_id, since);

-- B2: conteos welcome del día y suma global acreditada del día.
create index if not exists ghorzun_welcome_created_at_idx
  on public.ghorzun_welcome (created_at);
create index if not exists ghorzun_users_credited_global_day_idx
  on public.ghorzun_users (credited_global_day, credited_global_today);

create table if not exists public.ghorzun_claims (
  id uuid primary key,
  user_id text not null references public.ghorzun_users(user_id),
  amount numeric not null,
  applied boolean not null default false,
  created_at timestamptz not null default now()
);
-- M2: RLS + revoke inmediatos al crear la tabla. Sin políticas
-- a propósito en ninguna: solo la service role (servidor) entra.
alter table public.ghorzun_claims enable row level security;
revoke all on table public.ghorzun_claims
  from public, anon, authenticated;
grant all on table public.ghorzun_claims to service_role;
create index if not exists ghorzun_claims_user_idx
  on public.ghorzun_claims (user_id, created_at desc);

-- =====================================================================
-- Helpers internos (auditoría run-8, M1/B1/B5). SECURITY DEFINER
-- solo para leer ghorzun_users bajo RLS; revoke INMEDIATO tras
-- cada create y SIN grant: solo los ejecuta el owner al ser
-- llamados desde las funciones SECURITY DEFINER de abajo. Un
-- pegado parcial nunca los deja ejecutables por anon/authenticated.
-- =====================================================================
create or replace function public.ghorzun_is_uuid(p_text text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select coalesce(p_text ~
    '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
    false)
$$;
revoke all on function public.ghorzun_is_uuid(text)
  from public, anon, authenticated;

-- Número JSON seguro: solo number/string con formato decimal
-- acotado; cualquier otra cosa (texto, exponente gigante, null,
-- objeto) devuelve null en vez de explotar en un cast.
create or replace function public.ghorzun_json_numeric(p_value jsonb)
returns numeric
language plpgsql
immutable
set search_path = public
as $$
declare t text;
begin
  if p_value is null
     or jsonb_typeof(p_value) not in ('number', 'string') then
    return null;
  end if;
  t := p_value #>> '{}';
  if length(t) > 24
     or t !~ '^-?[0-9]{1,18}(\.[0-9]{1,6})?$' then
    return null;
  end if;
  return t::numeric;
end;
$$;
revoke all on function public.ghorzun_json_numeric(jsonb)
  from public, anon, authenticated;

create or replace function public.ghorzun_json_bool(p_value jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select coalesce(p_value = 'true'::jsonb, false)
$$;
revoke all on function public.ghorzun_json_bool(jsonb)
  from public, anon, authenticated;

create or replace function public.ghorzun_json_text(
  p_value jsonb, p_max integer)
returns text
language sql
immutable
set search_path = public
as $$
  select case when jsonb_typeof(p_value) = 'string'
    then left(p_value #>> '{}', greatest(0, p_max)) else '' end
$$;
revoke all on function public.ghorzun_json_text(jsonb, integer)
  from public, anon, authenticated;

-- Epoch en ms seguro y acotado a [2020-01-01, now()]: valores en
-- segundos, negativos o absurdos devuelven null (el llamador usa
-- now()); una fecha futura se recorta a now() y una anterior a
-- 2020 al suelo, nunca se acepta tal cual.
create or replace function public.ghorzun_json_epoch_ms(p_value jsonb)
returns timestamptz
language plpgsql
stable
set search_path = public
as $$
declare n numeric;
begin
  n := public.ghorzun_json_numeric(p_value);
  if n is null or n < 1000000000000 then
    return null;
  end if;
  return least(now(), greatest(
    timestamptz '2020-01-01 00:00:00+00',
    to_timestamp(least(n, 4102444800000) / 1000.0)));
end;
$$;
revoke all on function public.ghorzun_json_epoch_ms(jsonb)
  from public, anon, authenticated;

-- M1: ¿poner referred_by = p_referrer en p_user_id cerraría un
-- ciclo? Recorre los ancestros del referidor (incluido un
-- referred_by colgante que apunte a p_user_id aunque su fila aún
-- no exista: el caso A->B colgante y B se registra con A) con
-- profundidad máxima 64; si la cadena sigue más allá o ya es
-- cíclica, devuelve true (se rechaza el enlace, no se adivina).
create or replace function public.ghorzun_referral_would_cycle(
  p_user_id text, p_referrer_id text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare result boolean;
begin
  if p_referrer_id is null then
    return false;
  end if;
  if p_referrer_id = p_user_id then
    return true;
  end if;
  with recursive chain(id, depth) as (
    select p_referrer_id, 0
    union all
    select u.referred_by, c.depth + 1
    from chain c
    join public.ghorzun_users u on u.user_id = c.id
    where u.referred_by is not null and c.depth < 64
  )
  select coalesce(bool_or(c.id = p_user_id), false)
      or coalesce(bool_or(c.depth >= 64 and exists (
           select 1 from public.ghorzun_users u
           where u.user_id = c.id and u.referred_by is not null)),
         false)
    into result
  from chain c;
  return coalesce(result, true);
end;
$$;
revoke all on function public.ghorzun_referral_would_cycle(text, text)
  from public, anon, authenticated;

-- Código único nuevo. Los llamadores lo usan bajo el advisory
-- lock del grafo de referidos, así la comprobación de unicidad
-- no compite con otra alta/importación/migración simultánea.
create or replace function public.ghorzun_new_referral_code()
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  candidate text;
  i integer;
begin
  loop
    candidate := '';
    for i in 1..6 loop
      candidate := candidate
        || substr(alphabet, 1 + floor(random() * 32)::integer, 1);
    end loop;
    exit when not exists (
      select 1 from public.ghorzun_users where code = candidate);
  end loop;
  return candidate;
end;
$$;
revoke all on function public.ghorzun_new_referral_code()
  from public, anon, authenticated;

-- Ronda 15 (1): materializa el agregado welcome_comp_* de
-- una cuenta como fila de ghorzun_welcome_comp si aún no
-- tiene filas (datos anteriores a la ronda 15, o agregado
-- sin filas por cualquier divergencia). Idempotente: con
-- filas ya creadas o sin locked no hace nada, así re-pegar
-- el archivo no duplica la compensación. Normalización
-- conservadora: locked se conserva exacto; gold sube a
-- released+locked si el agregado era inconsistente y
-- released se deriva como gold-locked (un resto final con
-- released corrupto a 0 no se libera en el primer tramo),
-- y si hubo inconsistencia no se regala el mínimo 100 de
-- primera liberación. El llamador ya tiene la fila del
-- usuario bloqueada (o el lock de grafo del pegado con las
-- filas bloqueadas FOR UPDATE en la migración de abajo).
create or replace function public.ghorzun_welcome_comp_ensure(
  p_user_id text)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  u public.ghorzun_users%rowtype;
  v_locked numeric;
  v_gold0 numeric;
  v_rel0 numeric;
  v_gold numeric;
  v_released numeric;
begin
  select * into u from public.ghorzun_users where user_id = p_user_id;
  if not found or coalesce(u.welcome_comp_locked, 0) <= 0 then
    return;
  end if;
  if exists (select 1 from public.ghorzun_welcome_comp
             where user_id = p_user_id) then
    return;
  end if;
  v_locked := greatest(0, u.welcome_comp_locked);
  v_gold0 := greatest(0, coalesce(u.welcome_comp_gold, 0));
  v_rel0 := greatest(0, coalesce(u.welcome_comp_released, 0));
  v_gold := greatest(v_gold0, v_rel0 + v_locked);
  v_released := v_gold - v_locked;
  if v_gold0 < v_rel0 + v_locked then
    v_released := greatest(v_released, least(100, v_gold));
    v_gold := v_released + v_locked;
  end if;
  insert into public.ghorzun_welcome_comp
    (user_id, gold, released, locked, since)
  values (p_user_id, v_gold, v_released, v_locked,
    coalesce(u.welcome_comp_since, u.created_at));
end;
$$;
revoke all on function public.ghorzun_welcome_comp_ensure(text)
  from public, anon, authenticated;

-- Ronda 15 (1): migración de datos existentes al pegar. El
-- lock de grafo ya está tomado desde el inicio del archivo
-- y cada fila migrada se bloquea FOR UPDATE hasta el
-- commit, así una liberación concurrente de la versión
-- anterior espera y ya ve las funciones nuevas. Solo se
-- migra quien tiene locked agregado y ninguna fila:
-- re-pegar es no-op.
do $$
declare uid text;
begin
  for uid in
    select u.user_id from public.ghorzun_users u
    where u.welcome_comp_locked > 0
      and not exists (select 1 from public.ghorzun_welcome_comp c
                      where c.user_id = u.user_id)
    order by u.user_id
    for update of u
  loop
    perform public.ghorzun_welcome_comp_ensure(uid);
  end loop;
end $$;

-- Ronda 14 (3) + ronda 15 (1): compensación de una caja
-- welcome perdida por conflicto (import / migración legacy
-- / migración Blob). Sin tranches la caja ya era liberable
-- entera: pending inmediato, como antes. Con tranches el
-- resto NO entra en pending: queda bloqueado en su propia
-- fila de ghorzun_welcome_comp (gold/released/locked/since
-- de ESA caja, sin mezclar con compensaciones anteriores)
-- y ghorzun_release_welcome_comp lo pasa a pending por los
-- mismos tramos de la caja. Las columnas welcome_comp_* de
-- ghorzun_users se mantienen como suma derivada. En ambos
-- casos total_earned suma el resto al compensar (como
-- antes), así pending+claimed+locked <= earned se mantiene
-- y la poda ve el saldo. Los llamadores ya tienen la fila
-- del destino bloqueada (o acaban de insertarla) bajo los
-- locks B2.
create or replace function public.ghorzun_compensate_welcome(
  p_user_id text, p_gold numeric, p_released numeric,
  p_tranches boolean, p_since timestamptz)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_gold numeric := least(2500, greatest(0, coalesce(p_gold, 0)));
  v_released numeric := least(
    least(2500, greatest(0, coalesce(p_gold, 0))),
    greatest(0, coalesce(p_released, 0)));
  v_comp numeric;
  v_created timestamptz;
begin
  v_comp := greatest(0, v_gold - v_released);
  if v_comp <= 0 then return; end if;
  select created_at into v_created from public.ghorzun_users
    where user_id = p_user_id;
  if not found then return; end if;
  if coalesce(p_tranches, false) then
    -- Si quedaba agregado sin filas, materializarlo antes
    -- de añadir la fila nueva: si no, la suma derivada de
    -- la liberación perdería ese locked anterior.
    perform public.ghorzun_welcome_comp_ensure(p_user_id);
    insert into public.ghorzun_welcome_comp
      (user_id, gold, released, locked, since)
    values (p_user_id, v_gold, v_released, v_comp,
      coalesce(p_since, v_created));
    update public.ghorzun_users set
      welcome_comp_locked = welcome_comp_locked + v_comp,
      welcome_comp_gold = welcome_comp_gold + v_gold,
      welcome_comp_released = welcome_comp_released + v_released,
      welcome_comp_since = least(
        coalesce(welcome_comp_since, p_since, created_at),
        coalesce(p_since, created_at)),
      total_earned = least(10000000, total_earned + v_comp)
      where user_id = p_user_id;
  else
    update public.ghorzun_users set
      pending = least(10000000, pending + v_comp),
      total_earned = least(10000000, total_earned + v_comp)
      where user_id = p_user_id;
  end if;
end;
$$;
revoke all on function public.ghorzun_compensate_welcome(
  text, numeric, numeric, boolean, timestamptz)
  from public, anon, authenticated;

-- Ronda 14 (3) + ronda 15 (1): libera a pending, fila a
-- fila, la parte de cada compensación bloqueada cuyo tramo
-- ya se cumplió, con las MISMAS reglas que la caja
-- (ghorzun_referral_state/welcomeClaimed): 20% al instante,
-- 60% con 24 h de edad + 500 de hierro generado acreditado,
-- 100% con 72 h + 2000, y mínimo 100 en la primera
-- liberación de ESA compensación si aún no se liberó nada
-- de ella. La edad se mide desde el since de cada fila
-- (cuenta de origen de esa caja), no desde el mínimo
-- agregado: una compensación joven no hereda la edad ni la
-- fracción de una vieja. Solo pasa a pending lo que cabe
-- bajo el tope de pending (las más viejas primero); el
-- resto sigue bloqueado en vez de perderse por truncado.
-- Las filas vaciadas se borran y las columnas welcome_comp_*
-- se recalculan como suma de las filas restantes.
-- Idempotente: sin tramo nuevo cumplido no mueve nada.
create or replace function public.ghorzun_release_welcome_comp(
  p_user_id text)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  u public.ghorzun_users%rowtype;
  r public.ghorzun_welcome_comp%rowtype;
  v_frac numeric;
  v_since timestamptz;
  v_releasable numeric;
  v_headroom numeric;
  v_moved numeric := 0;
  v_sum_locked numeric;
  v_sum_gold numeric;
  v_sum_released numeric;
  v_min_since timestamptz;
begin
  select * into u from public.ghorzun_users
    where user_id = p_user_id for update;
  if not found then return; end if;
  perform public.ghorzun_welcome_comp_ensure(p_user_id);
  v_headroom := greatest(0, 10000000 - greatest(0, u.pending));
  for r in
    select * from public.ghorzun_welcome_comp
    where user_id = p_user_id
    order by since asc nulls first, created_at, id
    for update
  loop
    v_since := coalesce(r.since, u.created_at);
    v_frac := 0.2;
    if v_since < now() - interval '24 hours'
       and u.generated_credited >= 500 then v_frac := 0.6; end if;
    if v_since < now() - interval '72 hours'
       and u.generated_credited >= 2000 then v_frac := 1; end if;
    v_releasable := least(r.locked, greatest(0,
      greatest(floor(r.gold * v_frac),
               case when r.released = 0
                 then least(100, r.gold) else 0 end)
      - r.released));
    v_releasable := least(v_releasable, v_headroom);
    if r.locked <= 0 then
      delete from public.ghorzun_welcome_comp where id = r.id;
    elsif v_releasable > 0 then
      v_moved := v_moved + v_releasable;
      v_headroom := v_headroom - v_releasable;
      if r.locked - v_releasable <= 0 then
        delete from public.ghorzun_welcome_comp where id = r.id;
      else
        update public.ghorzun_welcome_comp set
          locked = locked - v_releasable,
          released = released + v_releasable
          where id = r.id;
      end if;
    end if;
  end loop;
  select coalesce(sum(locked), 0), coalesce(sum(gold), 0),
         coalesce(sum(released), 0), min(since)
    into v_sum_locked, v_sum_gold, v_sum_released, v_min_since
    from public.ghorzun_welcome_comp where user_id = p_user_id;
  if v_moved > 0
     or v_sum_locked is distinct from u.welcome_comp_locked
     or v_sum_gold is distinct from u.welcome_comp_gold
     or v_sum_released is distinct from u.welcome_comp_released
     or v_min_since is distinct from u.welcome_comp_since then
    update public.ghorzun_users set
      pending = pending + v_moved,
      welcome_comp_locked = v_sum_locked,
      welcome_comp_gold = v_sum_gold,
      welcome_comp_released = v_sum_released,
      welcome_comp_since = v_min_since
      where user_id = p_user_id;
  end if;
end;
$$;
revoke all on function public.ghorzun_release_welcome_comp(text)
  from public, anon, authenticated;

-- B1/B5: sanea un registro legacy (import desde Blob y
-- migración legacy-Blob comparten topes). Nunca lanza por un
-- cast: cada campo se valida por regex/tipo y se recorta a un
-- tope generoso pero finito. Devuelve jsonb normalizado:
--   code        válido y libre, o null (el llamador genera uno)
--   referredBy  existe, sin ciclo (M1) y bajo el tope de 1000
--               referidos, o null
--   createdAtMs / goldReportedAtMs / welcome.createdAtMs /
--   claims[].createdAtMs   epoch ms ya acotado
--   welcome     null o {id,gold<=2500,itemId de la lista,
--               claimed,released<=gold,tranches,createdAtMs}
--   claims      máx. 50 sin aplicar, ids uuid únicos, amount
--               en (0, 1000000]; el exceso sobre 50 vuelve a
--               pending (B3: delta a pending, no se fusiona
--               sobre un claim ya entregado ni se pierde) y
--               totalClaimed se descuenta el exceso completo.
--               Ronda 13 (3): tras ese ajuste, la suma de los
--               claims conservados se recorta a totalClaimed
--               (un claim sin aplicar ya salió de pending y
--               entró en totalClaimed al crearse; una suma
--               mayor es oro inventado y se descarta).
-- Topes: pending 1000000, totalEarned/totalClaimed/
-- generatedCredited 10000000, earnedForReferrer 1000000 (y
-- <= 5% de generatedCredited), goldReported 100000000,
-- generatedAllowance 14000, creditedToday 2000,
-- creditedGlobalToday 10000 (solo si su dayKey es hoy UTC).
create or replace function public.ghorzun_sanitize_legacy(
  p_user_id text, p_record jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  rec jsonb := case when jsonb_typeof(p_record) = 'object'
    then p_record else '{}'::jsonb end;
  v_code text;
  v_referred text;
  v_created timestamptz;
  v_pending numeric;
  v_earned numeric;
  v_claimed_total numeric;
  v_generated numeric;
  v_earned_ref numeric;
  v_gold_reported numeric;
  v_gold_reported_at timestamptz;
  v_allowance numeric;
  v_credited_today numeric := 0;
  v_credited_global numeric := 0;
  v_today text := to_char(now() at time zone 'utc', 'YYYY-MM-DD');
  w jsonb;
  v_welcome jsonb := null;
  v_welcome_gold integer;
  v_welcome_released integer;
  src jsonb;
  claim jsonb;
  claim_id text;
  claim_amount numeric;
  seen text[] := '{}';
  claims_out jsonb := '[]'::jsonb;
  claims_trimmed jsonb;
  claims_budget numeric;
  excess numeric := 0;
  returned numeric;
begin
  v_code := upper(public.ghorzun_json_text(rec->'code', 6));
  if v_code !~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$'
     or exists (select 1 from public.ghorzun_users
                where code = v_code and user_id <> p_user_id) then
    v_code := null;
  end if;

  v_created := coalesce(
    public.ghorzun_json_epoch_ms(rec->'createdAt'), now());

  v_referred := public.ghorzun_json_text(rec->'referredBy', 254);
  if v_referred = '' or v_referred = p_user_id
     or not exists (select 1 from public.ghorzun_users
                    where user_id = v_referred)
     or public.ghorzun_referral_would_cycle(p_user_id, v_referred)
     or (select count(*) from public.ghorzun_users
         where referred_by = v_referred) >= 1000 then
    v_referred := null;
  end if;

  v_pending := round(least(1000000, greatest(0,
    coalesce(public.ghorzun_json_numeric(rec->'pending'), 0))), 2);
  v_claimed_total := round(least(10000000, greatest(0,
    coalesce(public.ghorzun_json_numeric(rec->'totalClaimed'), 0))), 2);
  v_earned := round(least(10000000, greatest(0,
    coalesce(public.ghorzun_json_numeric(rec->'totalEarned'), 0))), 2);
  v_generated := round(least(10000000, greatest(0,
    coalesce(public.ghorzun_json_numeric(rec->'generatedCredited'), 0))), 2);
  v_earned_ref := round(least(1000000,
    round(v_generated * 0.05, 2), greatest(0,
    coalesce(public.ghorzun_json_numeric(rec->'earnedForReferrer'), 0))), 2);
  v_gold_reported := public.ghorzun_json_numeric(rec->'goldReported');
  if v_gold_reported is not null and v_gold_reported >= 0 then
    -- Pareja coherente: base sin fecha = fecha de ahora (sin
    -- accrual retroactivo); base negativa corrupta = sin base
    -- (el primer report la fija, no se inventa un 0).
    v_gold_reported := least(100000000, v_gold_reported);
    v_gold_reported_at := coalesce(
      public.ghorzun_json_epoch_ms(rec->'goldReportedAt'), now());
  else
    v_gold_reported := null;
    v_gold_reported_at := null;
  end if;
  v_allowance := public.ghorzun_json_numeric(rec->'generatedAllowance');
  if v_allowance is not null then
    v_allowance := least(14000, greatest(0, v_allowance));
  end if;
  if public.ghorzun_json_text(rec->'creditedDayKey', 10) = v_today then
    v_credited_today := least(2000, greatest(0,
      coalesce(public.ghorzun_json_numeric(rec->'creditedToday'), 0)));
  end if;
  if public.ghorzun_json_text(rec->'creditedGlobalDayKey', 10) = v_today then
    v_credited_global := least(10000, greatest(0,
      coalesce(public.ghorzun_json_numeric(rec->'creditedGlobalToday'), 0)));
  end if;

  w := rec->'welcome';
  if jsonb_typeof(w) = 'object'
     and public.ghorzun_is_uuid(w->>'id') then
    v_welcome_gold := least(2500, greatest(0, floor(coalesce(
      public.ghorzun_json_numeric(w->'gold'), 0))::integer));
    if v_welcome_gold > 0 then
      v_welcome_released := least(v_welcome_gold, greatest(0,
        floor(coalesce(
          public.ghorzun_json_numeric(w->'released'), 0))::integer));
      if public.ghorzun_json_bool(w->'claimed') then
        v_welcome_released := v_welcome_gold;
      end if;
      v_welcome := jsonb_build_object(
        'id', lower(w->>'id'),
        'gold', v_welcome_gold,
        'itemId', case
          when public.ghorzun_json_text(w->'itemId', 32) in
            ('hacha_hierro', 'amuleto_chaman', 'botas_rapidas',
             'collar_jefe')
          then public.ghorzun_json_text(w->'itemId', 32) else '' end,
        'claimed', v_welcome_released >= v_welcome_gold,
        'released', v_welcome_released,
        'tranches', public.ghorzun_json_bool(w->'tranches'),
        'createdAtMs', extract(epoch from greatest(v_created,
          coalesce(public.ghorzun_json_epoch_ms(w->'createdAt'),
                   v_created))) * 1000);
    end if;
  end if;

  src := case when jsonb_typeof(rec->'claims') = 'array'
    then rec->'claims' else '[]'::jsonb end;
  if jsonb_typeof(rec->'lastClaim') = 'object' then
    src := src || jsonb_build_array(rec->'lastClaim');
  end if;
  for claim in select value from jsonb_array_elements(src)
  loop
    claim_id := lower(coalesce(claim->>'id', ''));
    claim_amount := round(least(1000000, greatest(0,
      coalesce(public.ghorzun_json_numeric(claim->'amount'), 0))), 2);
    -- Aplicados no se reimportan (ya entregados: reinsertarlos
    -- solo arriesga duplicar); inválidos/duplicados/cero fuera.
    if jsonb_typeof(claim) <> 'object'
       or not public.ghorzun_is_uuid(claim_id)
       or claim_id = any (seen)
       or public.ghorzun_json_bool(claim->'applied')
       or claim_amount <= 0 then
      continue;
    end if;
    seen := seen || claim_id;
    if jsonb_array_length(claims_out) < 50 then
      claims_out := claims_out || jsonb_build_array(jsonb_build_object(
        'id', claim_id,
        'amount', claim_amount,
        'createdAtMs', extract(epoch from greatest(v_created,
          coalesce(public.ghorzun_json_epoch_ms(claim->'createdAt'),
                   v_created))) * 1000));
    else
      excess := excess + claim_amount;
    end if;
  end loop;
  if excess > 0 then
    returned := least(excess, greatest(0, 1000000 - v_pending));
    v_pending := round(v_pending + returned, 2);
    -- Ronda 10 (3): totalClaimed se descuenta el exceso
    -- COMPLETO aunque pending esté en su tope y no quepa todo
    -- lo devuelto: esos claims ya no existen como reclamados.
    v_claimed_total := round(greatest(0, v_claimed_total - excess), 2);
  end if;
  -- Ronda 13 (3): acotar la suma conservada a v_claimed_total
  -- YA ajustado. Antes cada claim valía hasta 1000000 y con
  -- 50 se importaban 50000000 reclamables aunque
  -- totalClaimed/totalEarned fueran 0. Se recorta en orden:
  -- el claim que cruza el presupuesto queda parcial y los
  -- siguientes fuera; lo recortado no vuelve a pending (nunca
  -- estuvo en totalClaimed, devolverlo crearía saldo).
  claims_budget := v_claimed_total;
  claims_trimmed := '[]'::jsonb;
  for claim in select value from jsonb_array_elements(claims_out)
  loop
    exit when claims_budget <= 0;
    claim_amount := least((claim->>'amount')::numeric, claims_budget);
    if claim_amount > 0 then
      claims_trimmed := claims_trimmed || jsonb_build_array(
        jsonb_set(claim, '{amount}', to_jsonb(claim_amount)));
      claims_budget := round(claims_budget - claim_amount, 2);
    end if;
  end loop;
  claims_out := claims_trimmed;
  v_earned := least(10000000,
    greatest(v_earned, round(v_pending + v_claimed_total, 2)));

  return jsonb_build_object(
    'code', v_code,
    'name', public.ghorzun_json_text(rec->'name', 24),
    'createdAtMs', extract(epoch from v_created) * 1000,
    'referredBy', v_referred,
    'pending', v_pending,
    'totalEarned', v_earned,
    'totalClaimed', v_claimed_total,
    'goldReported', v_gold_reported,
    'goldReportedAtMs', case when v_gold_reported_at is null then null
      else extract(epoch from v_gold_reported_at) * 1000 end,
    'generatedCredited', v_generated,
    'earnedForReferrer', v_earned_ref,
    'generatedAllowance', v_allowance,
    'creditedToday', v_credited_today,
    'creditedGlobalToday', v_credited_global,
    'welcomeDeferred', public.ghorzun_json_bool(rec->'welcomeDeferred')
      and v_referred is not null and v_welcome is null,
    'welcome', v_welcome,
    'claims', claims_out);
end;
$$;
revoke all on function public.ghorzun_sanitize_legacy(text, jsonb)
  from public, anon, authenticated;


-- Estado público que consume el panel INVITAR.
create or replace function public.ghorzun_referral_state(p_user_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  u public.ghorzun_users%rowtype;
  w public.ghorzun_welcome%rowtype;
  c public.ghorzun_claims%rowtype;
  ref_code text;
  w_frac numeric := 1;
  w_available integer := 0;
begin
  select * into u from public.ghorzun_users where user_id = p_user_id;
  if not found then return null; end if;
  select * into w from public.ghorzun_welcome where user_id = p_user_id;
  -- El reclamo sin aplicar MÁS VIEJO (antes el más nuevo): el
  -- cliente los aplica en orden y ninguno queda tapado.
  select * into c from public.ghorzun_claims
    where user_id = p_user_id and not applied
    order by created_at asc limit 1;
  select code into ref_code from public.ghorzun_users
    where user_id = u.referred_by;
  -- Tramo disponible de la caja (v0.134): fracción por edad de
  -- registro + hierro generado acreditado, menos lo ya entregado.
  if w.user_id is not null and not w.claimed then
      if w.tranches then
        w_frac := 0.2;
        if u.created_at < now() - interval '24 hours'
           and u.generated_credited >= 500 then w_frac := 0.6; end if;
        if u.created_at < now() - interval '72 hours'
           and u.generated_credited >= 2000 then w_frac := 1; end if;
      end if;
      w_available := greatest(0, least(
        w.gold - w.released,
        greatest(floor(w.gold * w_frac)::integer,
                 case when w.released = 0 then least(100, w.gold) else 0 end)
        - w.released));
  end if;
  return jsonb_build_object(
    'code', u.code,
    'inviteUrl', 'https://orc-shelter.vercel.app/?ref=' || u.code,
    'referredByCode', ref_code,
    'welcome', case when w_available > 0
      then jsonb_build_object(
        'id', w.id, 'gold', w_available,
        'itemId', case when w.released = 0 then w.item_id else '' end,
        'firstRelease', w.released = 0,
        'released', w.released,
        'locked', greatest(0, w.gold - w.released - w_available))
      else null end,
    'welcomeClaimed', coalesce(w.claimed, false),
    'referrals', coalesce((
      select jsonb_agg(x.obj order by x.created_at) from (
        select jsonb_build_object(
          'name', case when r.name <> '' then r.name
            else case when r.user_id like '0x%'
              then left(r.user_id, 6) || '…' || right(r.user_id, 4)
              else 'orco·' || right(r.user_id, 6) end end,
          'registeredAt', extract(epoch from r.created_at) * 1000,
          'generated', round(r.generated_credited, 2),
          'earned', round(r.earned_for_referrer, 2)
        ) as obj, r.created_at
        from public.ghorzun_users r where r.referred_by = p_user_id
        order by r.created_at desc limit 100
      ) x
    ), '[]'::jsonb),
    'referralsTotal', (select count(*) from public.ghorzun_users r
      where r.referred_by = p_user_id),
    'pending', round(u.pending, 2),
    -- Ronda 14 (3): compensación welcome aún bloqueada por
    -- tramos (no reclamable; pasa a pending al cumplirse).
    'welcomeCompLocked', round(coalesce(u.welcome_comp_locked, 0), 2),
    'totalEarned', round(u.total_earned, 2),
    'totalClaimed', round(u.total_claimed, 2),
    'claims', coalesce((
      select jsonb_agg(x.obj order by x.created_at) from (
        select jsonb_build_object(
          'id', cl.id, 'amount', round(cl.amount, 2)
        ) as obj, cl.created_at
        from public.ghorzun_claims cl
        where cl.user_id = p_user_id and not cl.applied
        order by cl.created_at asc limit 50
      ) x
    ), '[]'::jsonb),
    'lastClaim', case when c.id is not null
      then jsonb_build_object('id', c.id, 'amount', round(c.amount, 2))
      else null end
  );
end;
$$;

-- M2: revoke/grant INMEDIATOS tras crear la función.
revoke all on function public.ghorzun_referral_state(text)
  from public, anon, authenticated;
grant execute on function public.ghorzun_referral_state(text)
  to service_role;

-- Aplica una acción del panel de forma atómica y devuelve el
-- estado. p_action: me | report | claim | welcomeClaimed |
-- claimApplied | import (migración única desde Vercel Blob).
--
-- Orden de locks (B2, consistente en todas las funciones):
--   1. advisory 'ghorzun-referral-graph'  (cambios del grafo
--      referred_by, altas, import/migración, poda de usuarios)
--   2. advisory 'ghorzun-welcome-global' (me) o
--      'ghorzun-referral-credited-global' (report)
--   3. advisory 'ghorzun-migrate:<legacy>' (solo migración)
--   4. advisory 'ghorzun-user:<wallet>'   (una acción por wallet)
--   5. filas: ghorzun_users, después welcome/claims
-- Ningún camino adquiere un lock de nivel superior teniendo uno
-- inferior. El lock global de welcome hace innecesario el lock
-- por referidor (los conteos 3/día y 50/día ya van serializados).
create or replace function public.ghorzun_referral_action(
  p_user_id text,
  p_action text,
  p_body jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  u public.ghorzun_users%rowtype;
  body jsonb := coalesce(p_body, '{}'::jsonb);
  ref_error text := null;
  referrer_id text;
  v_name text;
  v_ref_code text;
  v_total numeric;
  v_welcome_id text;
  v_claim_id text;
  delta numeric;
  hours numeric;
  credited numeric;
  earn numeric;
  claim_amount numeric;
  credited_global_all numeric;
  v_credited_today numeric;
  v_allowance numeric;
  v_global_day date;
  v_global_today numeric;
  pre_exists boolean;
  pre_deferred boolean;
  welcome_lock_held boolean := false;
  claim_deferred boolean := false;
  san jsonb;
  claim jsonb;
  claim_ord bigint;
  inserted integer;
  v_comp numeric;
begin
  -- B5: validar ANTES de crear cuenta o tomar locks. Acción
  -- desconocida, wallet mal formada o casts imposibles se
  -- rechazan sin crear la cuenta.
  if p_user_id is null or p_user_id !~ '^0x[0-9a-f]{40}$' then
    return jsonb_build_object('error', 'bad_user');
  end if;
  if p_action is null or p_action not in
       ('me', 'report', 'claim', 'welcomeClaimed', 'claimApplied',
        'import') then
    return jsonb_build_object('error', 'unknown_action');
  end if;
  if jsonb_typeof(body) <> 'object' then
    return jsonb_build_object('error', 'bad_body');
  end if;
  v_name := public.ghorzun_json_text(body->'name', 24);
  if p_action = 'report' then
    v_total := public.ghorzun_json_numeric(body->'goldGeneratedTotal');
    if v_total is null or v_total < 0 or v_total > 100000000 then
      return jsonb_build_object('error', 'bad_total');
    end if;
  elsif p_action = 'welcomeClaimed' then
    v_welcome_id := lower(coalesce(body->>'welcomeId', ''));
    if not public.ghorzun_is_uuid(v_welcome_id) then
      return jsonb_build_object('error', 'bad_welcome_id');
    end if;
  elsif p_action = 'claimApplied' then
    v_claim_id := lower(coalesce(body->>'claimId', ''));
    if not public.ghorzun_is_uuid(v_claim_id) then
      return jsonb_build_object('error', 'bad_claim_id');
    end if;
  elsif p_action = 'claim' and body ? 'appliedClaimIds' then
    if jsonb_typeof(body->'appliedClaimIds') <> 'array'
       or jsonb_array_length(body->'appliedClaimIds') > 50 then
      return jsonb_build_object('error', 'bad_claim_ids');
    end if;
  end if;
  v_ref_code := upper(trim(
    public.ghorzun_json_text(body->'refCode', 32)));

  -- Lectura previa sin lock solo para decidir qué advisory
  -- locks hacen falta; todo se revalida tras bloquear.
  select exists (select 1 from public.ghorzun_users
                 where user_id = p_user_id),
         coalesce((select welcome_deferred from public.ghorzun_users
                   where user_id = p_user_id), false)
    into pre_exists, pre_deferred;
  if p_action in ('report', 'import') or not pre_exists
     or (p_action = 'me' and v_ref_code <> '') then
    perform pg_advisory_xact_lock(hashtext('ghorzun-referral-graph'));
  end if;
  if p_action = 'me' and (v_ref_code <> '' or pre_deferred) then
    perform pg_advisory_xact_lock(hashtext('ghorzun-welcome-global'));
    welcome_lock_held := true;
  end if;
  if p_action = 'report' then
    perform pg_advisory_xact_lock(
      hashtext('ghorzun-referral-credited-global'));
  end if;
  perform pg_advisory_xact_lock(hashtext('ghorzun-user:' || p_user_id));

  -- Importación única desde el respaldo en Vercel Blob: solo si
  -- la wallet aún no existe en Supabase. B1: el registro pasa
  -- por ghorzun_sanitize_legacy (topes, código, createdAt,
  -- referredBy existente sin ciclo, welcome y claims<=50).
  if p_action = 'import' then
    if exists (select 1 from public.ghorzun_users
               where user_id = p_user_id) then
      -- Ronda 12 (5): también es actividad real.
      update public.ghorzun_users set last_seen_at = now()
        where user_id = p_user_id;
      return public.ghorzun_referral_state(p_user_id);
    end if;
    if (select count(*) from public.ghorzun_users) >= 500000 then
      return jsonb_build_object('error', 'account_cap');
    end if;
    san := public.ghorzun_sanitize_legacy(p_user_id, body);
    loop
      begin
        insert into public.ghorzun_users (
          user_id, code, name, created_at, referred_by, pending,
          total_earned, total_claimed, gold_reported,
          gold_reported_at, generated_credited,
          earned_for_referrer, credited_day, credited_today,
          welcome_deferred, generated_allowance,
          credited_global_day, credited_global_today)
        values (
          p_user_id,
          coalesce(san->>'code', public.ghorzun_new_referral_code()),
          san->>'name',
          to_timestamp((san->>'createdAtMs')::numeric / 1000.0),
          san->>'referredBy',
          (san->>'pending')::numeric,
          (san->>'totalEarned')::numeric,
          (san->>'totalClaimed')::numeric,
          (san->>'goldReported')::numeric,
          case when san->'goldReportedAtMs' = 'null'::jsonb then null
            else to_timestamp(
              (san->>'goldReportedAtMs')::numeric / 1000.0) end,
          (san->>'generatedCredited')::numeric,
          (san->>'earnedForReferrer')::numeric,
          case when (san->>'creditedToday')::numeric > 0
            then (now() at time zone 'utc')::date end,
          (san->>'creditedToday')::numeric,
          public.ghorzun_json_bool(san->'welcomeDeferred'),
          (san->>'generatedAllowance')::numeric,
          case when (san->>'creditedGlobalToday')::numeric > 0
            then (now() at time zone 'utc')::date end,
          (san->>'creditedGlobalToday')::numeric);
        exit;
      exception when unique_violation then
        -- Código legacy tomado entre el saneamiento y el insert
        -- (alta sin lock de grafo): generar otro y reintentar.
        if exists (select 1 from public.ghorzun_users
                   where user_id = p_user_id) then
          return public.ghorzun_referral_state(p_user_id);
        end if;
        san := jsonb_set(san, '{code}', 'null'::jsonb);
      end;
    end loop;
    if san->'welcome' <> 'null'::jsonb then
      insert into public.ghorzun_welcome
        (user_id, id, gold, item_id, claimed, released, tranches,
         created_at)
      values (p_user_id, (san->'welcome'->>'id')::uuid,
        (san->'welcome'->>'gold')::integer,
        san->'welcome'->>'itemId',
        public.ghorzun_json_bool(san->'welcome'->'claimed'),
        (san->'welcome'->>'released')::integer,
        public.ghorzun_json_bool(san->'welcome'->'tranches'),
        to_timestamp(
          (san->'welcome'->>'createdAtMs')::numeric / 1000.0))
      on conflict do nothing;
      get diagnostics inserted = row_count;
      if inserted = 0 then
        -- Ronda 13 (4): id de welcome ya usado por otra wallet.
        -- Siempre se compensa el resto exacto no liberado (y
        -- total_earned), haya referidor o no; antes, con
        -- referidor, se difería una caja NUEVA entera
        -- (100-2500) aunque la perdida ya estuviera
        -- reclamada/liberada: oro duplicado.
        -- Ronda 14 (3): si la caja era por tramos, el resto
        -- queda bloqueado y se libera por los mismos tramos
        -- (no entero e inmediato en pending). La edad sale
        -- del createdAt saneado de la cuenta importada.
        perform public.ghorzun_compensate_welcome(
          p_user_id,
          (san->'welcome'->>'gold')::numeric,
          (san->'welcome'->>'released')::numeric,
          public.ghorzun_json_bool(san->'welcome'->'tranches'),
          to_timestamp((san->>'createdAtMs')::numeric / 1000.0));
      end if;
    end if;
    for claim, claim_ord in
      select value, ordinality
      from jsonb_array_elements(san->'claims') with ordinality
    loop
      insert into public.ghorzun_claims
        (id, user_id, amount, applied, created_at)
      values ((claim->>'id')::uuid, p_user_id,
        (claim->>'amount')::numeric, false,
        least(now(),
          to_timestamp((claim->>'createdAtMs')::numeric / 1000.0)
            + (claim_ord - 1) * interval '1 millisecond'))
      on conflict (id) do nothing;
      get diagnostics inserted = row_count;
      if inserted = 0 then
        -- Ronda 10 (3): el id ya es de otra wallet (esta acaba
        -- de crearse, no puede ser suyo): el claim perdido
        -- compensa pending y sale de total_claimed completo.
        update public.ghorzun_users set
          pending = least(10000000,
            pending + (claim->>'amount')::numeric),
          total_claimed = greatest(0,
            total_claimed - (claim->>'amount')::numeric)
          where user_id = p_user_id;
      end if;
    end loop;
    -- Ronda 14 (3): liberar ya el tramo cumplido de una
    -- compensación bloqueada (p. ej. el 20% inicial).
    perform public.ghorzun_release_welcome_comp(p_user_id);
    return public.ghorzun_referral_state(p_user_id);
  end if;

  -- Alta de la wallet si es nueva (con código único), o refresco
  -- del nombre visible. El email no se acepta del body. La fila
  -- queda bloqueada para esta acción.
  select * into u from public.ghorzun_users
    where user_id = p_user_id for update;
  if not found then
    -- Tope total de cuentas (v0.326, medio 34).
    if (select count(*) from public.ghorzun_users) >= 500000 then
      return jsonb_build_object('error', 'account_cap');
    end if;
    loop
      begin
        insert into public.ghorzun_users
          (user_id, code, name, created_at)
        values (p_user_id, public.ghorzun_new_referral_code(),
          v_name,
          coalesce((select created_at
                    from public.ghorzun_pruned_users
                    where user_id = p_user_id), now()));
        exit;
      exception when unique_violation then
        select * into u from public.ghorzun_users
          where user_id = p_user_id for update;
        exit when found;
        -- Colisión de código con un alta concurrente: reintentar
        -- con otro código en vez de fallar el registro.
      end;
    end loop;
    select * into u from public.ghorzun_users
      where user_id = p_user_id for update;
  else
    -- Ronda 12 (5): last_seen_at en el mismo update que ya
    -- hacía cada acción (me/report/claim/welcomeClaimed/
    -- claimApplied): actividad real sin escritura extra.
    update public.ghorzun_users set
      email = '',
      name = case when v_name <> '' then v_name else name end,
      last_seen_at = now()
    where user_id = p_user_id;
  end if;

  -- Ronda 14 (3): antes de despachar (claim incluido, para
  -- que lo ya liberable se reclame en esta misma acción),
  -- pasar a pending el tramo cumplido de la compensación
  -- welcome bloqueada y refrescar la fila.
  perform public.ghorzun_release_welcome_comp(p_user_id);
  select * into u from public.ghorzun_users
    where user_id = p_user_id for update;

  if p_action = 'me' then
    -- Bienvenida diferida por el tope diario: se crea en cuanto
    -- haya hueco otro día. Solo con el lock global de welcome
    -- tomado (conteos serializados); si el diferido apareció
    -- tras la lectura previa, se crea en el siguiente 'me'.
    if welcome_lock_held and u.welcome_deferred
       and u.referred_by is not null
       and not exists (select 1 from public.ghorzun_welcome
                       where user_id = p_user_id)
       and (select count(*) from public.ghorzun_users r
            join public.ghorzun_welcome rw on rw.user_id = r.user_id
            where r.referred_by = u.referred_by
              and rw.created_at >=
                date_trunc('day', now() at time zone 'utc')
                  at time zone 'utc') < 3
       and (select count(*) from public.ghorzun_welcome
            where created_at >=
              date_trunc('day', now() at time zone 'utc')
                at time zone 'utc') < 50 then
      insert into public.ghorzun_welcome
        (user_id, id, gold, item_id, tranches)
      values (p_user_id, gen_random_uuid(),
        100 + floor(random() * 2401)::integer,
        (array['hacha_hierro','amuleto_chaman','botas_rapidas',
               'collar_jefe'])[1 + floor(random() * 4)::integer],
        true);
      update public.ghorzun_users set welcome_deferred = false
        where user_id = p_user_id;
    end if;
    if v_ref_code <> ''
       and u.referred_by is null
       and not exists (select 1 from public.ghorzun_welcome
                       where user_id = p_user_id) then
      select user_id into referrer_id from public.ghorzun_users
        where code = v_ref_code;
      if referrer_id is null then
        ref_error := 'ref_not_found';
      elsif referrer_id = p_user_id then
        ref_error := 'ref_self';
      elsif public.ghorzun_referral_would_cycle(
              p_user_id, referrer_id) then
        -- M1: el referidor es descendiente del que se registra
        -- (A<->B y ciclos más largos) o su cadena ya es cíclica
        -- / supera la profundidad máxima.
        ref_error := 'ref_cycle';
      elsif u.created_at < now() - interval '1 hour' then
        -- Wallet vieja: la caja es solo para wallets recién
        -- creadas que fijan el código al registrarse.
        ref_error := 'ref_existing_account';
      elsif (select count(*) from public.ghorzun_users r
             where r.referred_by = referrer_id) >= 1000 then
        -- Tope de referidos por referidor (v0.326, medio 34).
        ref_error := 'ref_cap';
      else
        update public.ghorzun_users set referred_by = referrer_id
          where user_id = p_user_id;
        if (select count(*) from public.ghorzun_users r
            join public.ghorzun_welcome rw on rw.user_id = r.user_id
            where r.referred_by = referrer_id
              and rw.created_at >=
                date_trunc('day', now() at time zone 'utc')
                  at time zone 'utc') >= 3
           or (select count(*) from public.ghorzun_welcome
               where created_at >=
                 date_trunc('day', now() at time zone 'utc')
                   at time zone 'utc') >= 50 then
          update public.ghorzun_users set welcome_deferred = true
            where user_id = p_user_id;
          ref_error := 'ref_daily_cap';
        else
          insert into public.ghorzun_welcome
            (user_id, id, gold, item_id, tranches)
          values (p_user_id, gen_random_uuid(),
            100 + floor(random() * 2401)::integer,
            (array['hacha_hierro','amuleto_chaman','botas_rapidas',
                   'collar_jefe'])[1 + floor(random() * 4)::integer],
            true);
        end if;
      end if;
    end if;

  elsif p_action = 'report' then
    if u.gold_reported is null then
      update public.ghorzun_users
        set gold_reported = v_total, gold_reported_at = now(),
            generated_allowance = 0
        where user_id = p_user_id;
    else
      delta := v_total - u.gold_reported;
      hours := greatest(0,
        extract(epoch from
          (now() - coalesce(u.gold_reported_at, now()))) / 3600.0);
      -- v0.460 (run-7 #74): el allowance se banca en el mismo
      -- update que avanza el reloj; reportar sin acreditar ya
      -- no descarta el accrual acumulado.
      -- Ronda 10 (2): la base es monotónica. Un total menor
      -- (partida reiniciada, delta negativo) NO baja
      -- gold_reported: si bajara, al volver a subir se
      -- acreditaría dos veces el mismo hierro. La base solo
      -- se fija la primera vez (rama gold_reported is null).
      -- Ronda 14 (6, verificado): high-water completo y sin
      -- +25 fijo en la RPC: el allowance es el bancado en
      -- generated_allowance (+7000/h, tope 14000, inicial 0
      -- en el primer reporte) y credited nunca lo supera,
      -- así que el cap 25+7000h de la capa JS sobre el total
      -- enviado no renueva crédito por reporte.
      update public.ghorzun_users
        set gold_reported = greatest(u.gold_reported, v_total),
            gold_reported_at = now(),
            generated_allowance = least(14000,
              coalesce(generated_allowance, 0) + 7000 * hours)
        where user_id = p_user_id;
      -- v0.336 (bajo 107): referidor colgante/propio no consume
      -- allowance ni caps. El lock de grafo (tomado arriba)
      -- impide que referred_by cambie o el referidor desaparezca
      -- a mitad del reporte.
      if delta > 0 and u.referred_by is not null
         and u.referred_by <> p_user_id
         and exists (select 1 from public.ghorzun_users
                     where user_id = u.referred_by) then
        v_credited_today := u.credited_today;
        if u.credited_day is distinct from
             (now() at time zone 'utc')::date then
          update public.ghorzun_users
            set credited_day = (now() at time zone 'utc')::date,
                credited_today = 0
            where user_id = p_user_id;
          v_credited_today := 0;
        end if;
        v_allowance := least(14000,
          coalesce(u.generated_allowance, 0) + 7000 * hours);
        select credited_global_day, credited_global_today
          into v_global_day, v_global_today
          from public.ghorzun_users
          where user_id = u.referred_by for update;
        if v_global_day is distinct from
             (now() at time zone 'utc')::date then
          v_global_today := 0;
        end if;
        -- Techo global de TODOS los referidores (50000/día); el
        -- lock 'ghorzun-referral-credited-global' ya va tomado
        -- desde el inicio (orden de locks B2).
        select coalesce(sum(credited_global_today), 0)
          into credited_global_all
          from public.ghorzun_users
          where credited_global_day =
            (now() at time zone 'utc')::date;
        credited := least(delta, greatest(0, v_allowance),
                          greatest(0, 2000 - v_credited_today),
                          greatest(0, 10000
                            - coalesce(v_global_today, 0)),
                          greatest(0, 50000 - credited_global_all));
        update public.ghorzun_users
          set credited_today = credited_today + credited,
              generated_allowance = greatest(0,
                coalesce(generated_allowance, 0) - credited)
          where user_id = p_user_id;
        earn := credited * 0.05;
        -- Ronda 12 (1, medio): saldos EXACTOS, sin redondear
        -- por reporte. Con incrementos de 0,1 de hierro,
        -- earn = 0,005 y round(pending + earn, 2) lo subía a
        -- 0,01 en cada reporte: el 5% se duplicaba (200 en
        -- vez de 100 al llegar al cap diario). numeric guarda
        -- la fracción exacta; se redondea solo al mostrar
        -- (ghorzun_referral_state) y al reclamar (suelo).
        update public.ghorzun_users set
          pending = pending + earn,
          total_earned = total_earned + earn,
          credited_global_day = (now() at time zone 'utc')::date,
          credited_global_today =
            coalesce(v_global_today, 0) + credited
          where user_id = u.referred_by;
        if found then
          update public.ghorzun_users set
            generated_credited = generated_credited + credited,
            earned_for_referrer = earned_for_referrer + earn
            where user_id = p_user_id;
        end if;
      end if;
    end if;

  elsif p_action = 'claim' then
    -- Primero se confirman los ids que el cliente declara ya
    -- aplicados a su partida (solo uuid válidos, B5), y el saldo
    -- pendiente se mueve a un reclamo nuevo.
    if jsonb_typeof(body->'appliedClaimIds') = 'array' then
      update public.ghorzun_claims set applied = true
        where user_id = p_user_id and not applied
          and id::text in (
            select lower(x)
            from jsonb_array_elements_text(body->'appliedClaimIds') x
            where public.ghorzun_is_uuid(x));
    end if;
    select pending into claim_amount from public.ghorzun_users
      where user_id = p_user_id;
    -- Ronda 12 (1): reclamo con SUELO a céntimos sobre el
    -- saldo exacto (round subía 0,005 a un reclamo de 0,01
    -- no ganado). Un pending sub-céntimo da claim_amount = 0,
    -- no se crea reclamo y la fracción se queda en pending
    -- hasta juntar el céntimo.
    claim_amount :=
      floor(greatest(0, coalesce(claim_amount, 0)) * 100) / 100;
    delete from public.ghorzun_claims
      where user_id = p_user_id and applied;
    if claim_amount > 0 then
      if (select count(*) from public.ghorzun_claims
          where user_id = p_user_id and not applied) >= 50 then
        -- B3: con 50 reclamos sin aplicar NO se fusiona sobre
        -- el más viejo (ya entregado al cliente: cambiar su id
        -- e importe lo duplicaba al reaplicarlo). El saldo se
        -- queda en pending, reclamable en cuanto confirme
        -- alguno de los 50; total_claimed no se toca.
        claim_deferred := true;
      else
        -- Ronda 12 (1): solo sale lo reclamado; el resto
        -- sub-céntimo permanece en pending (antes pending=0
        -- tras round lo destruía o lo regalaba).
        update public.ghorzun_users set
          pending = pending - claim_amount,
          total_claimed = total_claimed + claim_amount
          where user_id = p_user_id;
        insert into public.ghorzun_claims (id, user_id, amount)
        values (gen_random_uuid(), p_user_id, claim_amount);
      end if;
    end if;

  elsif p_action = 'welcomeClaimed' then
    -- Libera el tramo disponible; claimed solo al entregar todo.
    -- Alias gu, no u (corrección 2026-12-25, 42702): `u` es
    -- la variable %rowtype de la función y u.user_id era ambiguo.
    update public.ghorzun_welcome w set
      released = least(w.gold, w.released + greatest(0, least(
        w.gold - w.released,
        greatest(floor(w.gold * (case
          when not w.tranches then 1
          when gu.created_at < now() - interval '72 hours'
               and gu.generated_credited >= 2000 then 1
          when gu.created_at < now() - interval '24 hours'
               and gu.generated_credited >= 500 then 0.6
          else 0.2 end))::integer,
          case when w.released = 0 then least(100, w.gold) else 0 end)
        - w.released))),
      claimed = (least(w.gold, w.released + greatest(0, least(
        w.gold - w.released,
        greatest(floor(w.gold * (case
          when not w.tranches then 1
          when gu.created_at < now() - interval '72 hours'
               and gu.generated_credited >= 2000 then 1
          when gu.created_at < now() - interval '24 hours'
               and gu.generated_credited >= 500 then 0.6
          else 0.2 end))::integer,
          case when w.released = 0 then least(100, w.gold) else 0 end)
        - w.released))) >= w.gold)
    from public.ghorzun_users gu
    where gu.user_id = p_user_id
      and w.user_id = p_user_id
      and w.id = v_welcome_id::uuid;

  elsif p_action = 'claimApplied' then
    update public.ghorzun_claims set applied = true
      where user_id = p_user_id
        and id = v_claim_id::uuid;
    delete from public.ghorzun_claims
      where user_id = p_user_id and applied;
  end if;

  -- Ronda 14 (3): un report puede cruzar el umbral de
  -- generated_credited de un tramo; liberar antes de
  -- devolver el estado (idempotente si no cambió nada).
  perform public.ghorzun_release_welcome_comp(p_user_id);
  return public.ghorzun_referral_state(p_user_id)
    || jsonb_build_object('refError', ref_error,
                          'claimDeferred', claim_deferred);
end;
$$;
-- M2: revoke/grant INMEDIATOS tras crear la función; un pegado
-- parcial nunca la deja ejecutable por public/anon/authenticated.
revoke all on function public.ghorzun_referral_action(text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.ghorzun_referral_action(text, text, jsonb)
  to service_role;

-- =====================================================================
-- v0.220 (2026-12-22, auditoría Cloudflare: altos y medios).
-- RE-PEGAR ESTE ARCHIVO ENTERO ES OBLIGATORIO para esta versión:
-- api/referrals.js falla cerrado en la migración legacy si estas
-- funciones no existen. Idempotente como el resto.
--   * Topes welcome concurrentes: advisory locks en la acción
--     'me' (ver ghorzun_referral_action arriba).
--   * Migración legacy atómica e idempotente con tabla de
--     reclamo único: concurrencia/reintentos no duplican saldos,
--     y el registro que solo vive en el Blob se importa una vez.
-- =====================================================================

create table if not exists public.ghorzun_migrated_legacy (
  legacy_id text primary key,
  user_id text not null,
  migrated_at timestamptz not null default now(),
  status text not null default 'migrated'
);
-- v0.460 (run-7 #23): bound != migrated.
alter table public.ghorzun_migrated_legacy
  add column if not exists status text not null default 'migrated';
-- M2: RLS + revoke inmediatos al crear la tabla.
alter table public.ghorzun_migrated_legacy enable row level security;
revoke all on table public.ghorzun_migrated_legacy
  from public, anon, authenticated;
grant all on table public.ghorzun_migrated_legacy to service_role;

create or replace function public.ghorzun_migrate_legacy(
  p_user_id text,
  p_legacy_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  legacy public.ghorzun_users%rowtype;
  dest public.ghorzun_users%rowtype;
  claimed_by text;
  v_referred text;
  child_id text;
  claim_row record;
  capacity integer;
  excess numeric := 0;
  returned numeric;
  lock_id text;
  v_today date := (now() at time zone 'utc')::date;
  v_comp numeric;
  v_gold_reported numeric;
  v_gold_reported_at timestamptz;
  v_credited_day date;
  v_credited_today numeric;
  v_global_day date;
  v_global_today numeric;
  v_referral_children integer;
  w_gold numeric;
  w_released numeric;
  w_tranches boolean;
  w_claimed boolean;
begin
  if p_user_id is null or p_user_id !~ '^0x[0-9a-f]{40}$'
     or p_legacy_id is null or p_legacy_id = ''
     or length(p_legacy_id) > 254 or p_legacy_id = p_user_id then
    return jsonb_build_object('migrated', false, 'found', false);
  end if;
  -- Orden de locks B2: grafo -> migrate:<legacy> -> user:<id>
  -- (ordenados) -> filas.
  perform pg_advisory_xact_lock(hashtext('ghorzun-referral-graph'));
  perform pg_advisory_xact_lock(hashtext('ghorzun-migrate:' || p_legacy_id));
  for lock_id in
    select x from unnest(array[p_user_id, p_legacy_id]) x order by x
  loop
    perform pg_advisory_xact_lock(hashtext('ghorzun-user:' || lock_id));
  end loop;
  select user_id into claimed_by from public.ghorzun_migrated_legacy
    where legacy_id = p_legacy_id and status = 'migrated';
  if claimed_by is not null then
    return jsonb_build_object(
      'migrated', claimed_by = p_user_id, 'found', true);
  end if;
  -- Ligadura previa (bound) a otra wallet: no migrar.
  if exists (select 1 from public.ghorzun_migrated_legacy
             where legacy_id = p_legacy_id and user_id <> p_user_id) then
    return jsonb_build_object('migrated', false, 'found', true);
  end if;
  -- Bloquear ambas filas en orden de user_id (B2).
  perform 1 from public.ghorzun_users
    where user_id in (p_user_id, p_legacy_id)
    order by user_id for update;
  select * into legacy from public.ghorzun_users
    where user_id = p_legacy_id;
  if not found then
    return jsonb_build_object('migrated', false, 'found', false);
  end if;
  select * into dest from public.ghorzun_users
    where user_id = p_user_id;
  insert into public.ghorzun_migrated_legacy (legacy_id, user_id, status)
    values (p_legacy_id, p_user_id, 'migrated')
    on conflict (legacy_id) do update
      set status = 'migrated', migrated_at = now();

  if dest.user_id is null then
    -- M1/B1: el referido heredado debe existir, no cerrar ciclo
    -- (incluido apuntar a la propia wallet destino aún sin fila)
    -- y no superar el tope de referidos; si no, se descarta.
    v_referred := legacy.referred_by;
    if v_referred is null or v_referred in (p_user_id, p_legacy_id)
       or not exists (select 1 from public.ghorzun_users
                      where user_id = v_referred)
       or public.ghorzun_referral_would_cycle(p_user_id, v_referred)
       or (select count(*) from public.ghorzun_users
           where referred_by = v_referred) >= 1000 then
      v_referred := null;
    end if;
    insert into public.ghorzun_users (
      user_id, code, email, name, created_at, referred_by, pending,
      total_earned, total_claimed, gold_reported, gold_reported_at,
      generated_credited, earned_for_referrer, credited_day,
      credited_today, welcome_deferred, generated_allowance,
      credited_global_day, credited_global_today,
      welcome_comp_locked, welcome_comp_gold,
      welcome_comp_released, welcome_comp_since)
    values (
      p_user_id, public.ghorzun_new_referral_code(), '',
      left(legacy.name, 24), legacy.created_at, v_referred,
      least(10000000, greatest(0, legacy.pending)),
      least(10000000, greatest(0, legacy.total_earned)),
      least(10000000, greatest(0, legacy.total_claimed)),
      -- Ronda 10 (4): pareja base/fecha coherente (base
      -- negativa corrupta = sin base; base sin fecha = ahora,
      -- sin accrual retroactivo) y credited_* solo vale si
      -- su día es hoy UTC; un día viejo copia 0, no el valor
      -- caducado.
      case when legacy.gold_reported is null
             or legacy.gold_reported < 0 then null
        else least(100000000, legacy.gold_reported) end,
      case when legacy.gold_reported is null
             or legacy.gold_reported < 0 then null
        else coalesce(legacy.gold_reported_at, now()) end,
      least(10000000, greatest(0, legacy.generated_credited)),
      least(1000000, greatest(0, legacy.earned_for_referrer)),
      legacy.credited_day,
      case when legacy.credited_day = v_today
        then least(2000, greatest(0, legacy.credited_today))
        else 0 end,
      legacy.welcome_deferred and v_referred is not null,
      case when legacy.gold_reported is null
             or legacy.gold_reported < 0
             or legacy.generated_allowance is null then null
        else least(14000, greatest(0, legacy.generated_allowance)) end,
      legacy.credited_global_day,
      case when legacy.credited_global_day = v_today
        then least(10000, greatest(0, legacy.credited_global_today))
        else 0 end,
      -- Ronda 14 (3): la compensación bloqueada viaja con la
      -- cuenta (sin esto se perdería al borrar el legacy).
      -- Ronda 15 (1): el agregado se copia como suma
      -- derivada y las filas se mueven tal cual justo
      -- después de insertar el destino.
      greatest(0, legacy.welcome_comp_locked),
      greatest(0, legacy.welcome_comp_gold),
      greatest(0, legacy.welcome_comp_released),
      legacy.welcome_comp_since);
    -- Ronda 15 (1): filas de compensación del legacy al
    -- destino, cada una con su gold/released/since (ensure
    -- materializa antes un agregado sin filas).
    perform public.ghorzun_welcome_comp_ensure(p_legacy_id);
    update public.ghorzun_welcome_comp set user_id = p_user_id
      where user_id = p_legacy_id;
    -- Welcome heredada con topes B1 (gold<=2500, released<=gold).
    update public.ghorzun_welcome set
      user_id = p_user_id,
      gold = least(2500, greatest(0, gold)),
      released = least(least(2500, greatest(0, gold)),
                       greatest(0, released)),
      claimed = claimed or released >= least(2500, greatest(0, gold))
    where user_id = p_legacy_id;
    -- B3: claims con su id intacto (sin duplicar al reentregar),
    -- máx. 50 sin aplicar; aplicados se podan y el exceso vuelve
    -- a pending descontando total_claimed.
    capacity := 50;
    for claim_row in
      select id, amount, applied from public.ghorzun_claims
      where user_id = p_legacy_id
      order by created_at, id
    loop
      if claim_row.applied or claim_row.amount <= 0 then
        delete from public.ghorzun_claims where id = claim_row.id;
      elsif capacity > 0 then
        update public.ghorzun_claims set
          user_id = p_user_id,
          amount = least(1000000, claim_row.amount)
          where id = claim_row.id;
        capacity := capacity - 1;
      else
        excess := excess + least(1000000, claim_row.amount);
        delete from public.ghorzun_claims where id = claim_row.id;
      end if;
    end loop;
    if excess > 0 then
      select pending into returned from public.ghorzun_users
        where user_id = p_user_id;
      returned := least(excess, greatest(0, 10000000 - returned));
      update public.ghorzun_users set
        pending = pending + returned,
        -- Ronda 10 (3): descuento completo del exceso.
        total_claimed = greatest(0, total_claimed - excess),
        welcome_deferred = welcome_deferred and not exists (
          select 1 from public.ghorzun_welcome
          where user_id = p_user_id)
        where user_id = p_user_id;
    end if;
  else
    -- Ambos existen: fusionar una sola vez (la tabla de reclamo
    -- de arriba ya impide repetir esta suma).
    -- Ronda 15 (1): materializar agregados sin filas de
    -- AMBAS cuentas antes de sumar el agregado en el update
    -- de abajo; si no, ensure(destino) vería el locked ya
    -- sumado sin filas propias y crearía una fila agregada
    -- que duplicaría las filas legacy al moverlas.
    perform public.ghorzun_welcome_comp_ensure(p_user_id);
    perform public.ghorzun_welcome_comp_ensure(p_legacy_id);
    -- M1: referido resultante válido y sin ciclo; se prefiere el
    -- del destino y, si no vale, el legacy saneado.
    v_referred := null;
    if dest.referred_by is not null
       and dest.referred_by not in (p_user_id, p_legacy_id)
       and exists (select 1 from public.ghorzun_users
                   where user_id = dest.referred_by)
       and not public.ghorzun_referral_would_cycle(
             p_user_id, dest.referred_by) then
      v_referred := dest.referred_by;
    elsif legacy.referred_by is not null
       and legacy.referred_by not in (p_user_id, p_legacy_id)
       and exists (select 1 from public.ghorzun_users
                   where user_id = legacy.referred_by)
       and not public.ghorzun_referral_would_cycle(
             p_user_id, legacy.referred_by)
       and (select count(*) from public.ghorzun_users
            where referred_by = legacy.referred_by) < 1000 then
      v_referred := legacy.referred_by;
    end if;
    -- Ronda 10 (4): días y baseline coherentes. credited_*
    -- solo cuenta si su día es hoy UTC (un valor caducado no
    -- se cuela como de hoy ni deja el día de la otra fila) y
    -- la pareja gold_reported/gold_reported_at sale de la
    -- MISMA fila, la de base mayor (antes: base mayor con la
    -- fecha del destino, que podía ser null o vieja y regalar
    -- accrual; y sin base en ninguna quedaba 0 en vez de null,
    -- saltándose la fijación de base del primer report).
    -- Ronda 12 (3, bajo): los contadores de HOY se SUMAN con
    -- su cap; quedarse con el mayor (greatest) dejaba gastar
    -- el cap diario dos veces (2000 por fila -> otros 2000
    -- tras fusionar). Un valor de otro día no suma.
    v_credited_today := least(2000,
      (case when dest.credited_day = v_today
         then greatest(0, dest.credited_today) else 0 end)
      + (case when legacy.credited_day = v_today
           then greatest(0, legacy.credited_today) else 0 end));
    v_credited_day := case
      when dest.credited_day = v_today
        or legacy.credited_day = v_today then v_today
      else greatest(dest.credited_day, legacy.credited_day) end;
    v_global_today := least(10000,
      (case when dest.credited_global_day = v_today
         then greatest(0, dest.credited_global_today) else 0 end)
      + (case when legacy.credited_global_day = v_today
           then greatest(0, legacy.credited_global_today) else 0 end));
    v_global_day := case
      when dest.credited_global_day = v_today
        or legacy.credited_global_day = v_today then v_today
      else greatest(dest.credited_global_day,
                    legacy.credited_global_day) end;
    if dest.gold_reported is not null and dest.gold_reported >= 0
       and (legacy.gold_reported is null or legacy.gold_reported < 0
            or dest.gold_reported > legacy.gold_reported) then
      v_gold_reported := least(100000000, dest.gold_reported);
      v_gold_reported_at := coalesce(dest.gold_reported_at, now());
    elsif legacy.gold_reported is not null
       and legacy.gold_reported >= 0
       and (dest.gold_reported is null or dest.gold_reported < 0
            or legacy.gold_reported > dest.gold_reported) then
      v_gold_reported := least(100000000, legacy.gold_reported);
      v_gold_reported_at := coalesce(legacy.gold_reported_at, now());
    elsif dest.gold_reported is not null and dest.gold_reported >= 0 then
      -- Bases iguales: la fecha más reciente (menos accrual).
      v_gold_reported := least(100000000, dest.gold_reported);
      v_gold_reported_at := coalesce(
        greatest(dest.gold_reported_at, legacy.gold_reported_at),
        now());
    else
      v_gold_reported := null;
      v_gold_reported_at := null;
    end if;
    update public.ghorzun_users set
      pending = least(10000000,
        greatest(0, dest.pending) + greatest(0, legacy.pending)),
      total_earned = least(10000000,
        greatest(0, dest.total_earned)
          + greatest(0, legacy.total_earned)),
      total_claimed = least(10000000,
        greatest(0, dest.total_claimed)
          + greatest(0, legacy.total_claimed)),
      welcome_deferred = (dest.welcome_deferred
        or legacy.welcome_deferred) and v_referred is not null,
      -- Ronda 14 (3) + ronda 15 (1): las columnas
      -- welcome_comp_* quedan como suma derivada de ambas
      -- cuentas, pero las compensaciones NO se fusionan:
      -- cada fila de ghorzun_welcome_comp conserva su
      -- gold/released/since y se libera por separado (las
      -- del legacy se mueven al destino más abajo). Antes
      -- la fracción se aplicaba sobre el agregado con
      -- since=least y la compensación joven se liberaba
      -- con la edad de la vieja.
      welcome_comp_locked = greatest(0, dest.welcome_comp_locked)
        + greatest(0, legacy.welcome_comp_locked),
      welcome_comp_gold = greatest(0, dest.welcome_comp_gold)
        + greatest(0, legacy.welcome_comp_gold),
      welcome_comp_released = greatest(0, dest.welcome_comp_released)
        + greatest(0, legacy.welcome_comp_released),
      welcome_comp_since = least(
        coalesce(dest.welcome_comp_since, legacy.welcome_comp_since),
        coalesce(legacy.welcome_comp_since, dest.welcome_comp_since)),
      generated_credited = least(10000000, greatest(
        dest.generated_credited, legacy.generated_credited, 0)),
      earned_for_referrer = least(1000000, greatest(
        dest.earned_for_referrer, legacy.earned_for_referrer, 0)),
      generated_allowance = case when v_gold_reported is null
        then null
        else least(14000, greatest(
          coalesce(dest.generated_allowance, 0),
          coalesce(legacy.generated_allowance, 0))) end,
      gold_reported = v_gold_reported,
      gold_reported_at = v_gold_reported_at,
      credited_day = v_credited_day,
      credited_today = v_credited_today,
      credited_global_day = v_global_day,
      credited_global_today = v_global_today,
      referred_by = v_referred,
      -- Ronda 12 (5): fusionar también es actividad real.
      last_seen_at = now()
      where user_id = p_user_id;
    if exists (select 1 from public.ghorzun_welcome
               where user_id = p_user_id) then
      -- Ronda 10 (3): el destino ya tiene caja y la legacy se
      -- borra; lo no liberado se compensa (+earned) en vez de
      -- perderse. Lo ya liberado ya se entregó y una caja
      -- claimed no compensa nada.
      -- Ronda 14 (3): con tranches el resto queda bloqueado
      -- por los mismos tramos (edad desde legacy.created_at),
      -- no entero e inmediato en pending.
      select gold, released, tranches, claimed
        into w_gold, w_released, w_tranches, w_claimed
        from public.ghorzun_welcome where user_id = p_legacy_id;
      delete from public.ghorzun_welcome where user_id = p_legacy_id;
      if w_gold is not null and not coalesce(w_claimed, false) then
        perform public.ghorzun_compensate_welcome(
          p_user_id, w_gold, w_released, w_tranches,
          legacy.created_at);
      end if;
    else
      update public.ghorzun_welcome set
        user_id = p_user_id,
        gold = least(2500, greatest(0, gold)),
        released = least(least(2500, greatest(0, gold)),
                         greatest(0, released)),
        claimed = claimed or released >= least(2500, greatest(0, gold))
      where user_id = p_legacy_id;
    end if;
    -- B3: fusionar claims sin duplicar ni pasar de 50 sin
    -- aplicar en destino; el exceso vuelve a pending.
    select greatest(0, 50 - count(*)) into capacity
      from public.ghorzun_claims
      where user_id = p_user_id and not applied;
    for claim_row in
      select id, amount, applied from public.ghorzun_claims
      where user_id = p_legacy_id
      order by created_at, id
    loop
      if claim_row.applied or claim_row.amount <= 0 then
        delete from public.ghorzun_claims where id = claim_row.id;
      elsif capacity > 0 then
        update public.ghorzun_claims set
          user_id = p_user_id,
          amount = least(1000000, claim_row.amount)
          where id = claim_row.id;
        capacity := capacity - 1;
      else
        excess := excess + least(1000000, claim_row.amount);
        delete from public.ghorzun_claims where id = claim_row.id;
      end if;
    end loop;
    if excess > 0 then
      select pending into returned from public.ghorzun_users
        where user_id = p_user_id;
      returned := least(excess, greatest(0, 10000000 - returned));
      update public.ghorzun_users set
        pending = pending + returned,
        -- Ronda 10 (3): descuento completo del exceso.
        total_claimed = greatest(0, total_claimed - excess)
        where user_id = p_user_id;
    end if;
    -- Ronda 15 (1): mover las filas de compensación del
    -- legacy al destino sin mezclarlas con las suyas.
    update public.ghorzun_welcome_comp set user_id = p_user_id
      where user_id = p_legacy_id;
    update public.ghorzun_users set
      welcome_deferred = welcome_deferred and not exists (
        select 1 from public.ghorzun_welcome where user_id = p_user_id)
      where user_id = p_user_id;
  end if;

  -- Repuntar los referidos del legacy al destino, uno a uno en
  -- orden y revalidando ciclo (M1) con el grafo ya actualizado:
  -- si repuntar cerraría un ciclo, ese referido queda sin
  -- referidor en vez de crear A<->B. Ronda 11 (bajo): también
  -- se aplica el tope de 1000 referidos por referidor, como en
  -- registro/import/fusión: se parte de los que el destino ya
  -- tiene (sin contar la fila legacy, que se borra justo
  -- después) y el exceso queda sin referidor. El advisory lock
  -- de grafo tomado al principio hace el conteo estable frente
  -- a altas/migraciones concurrentes.
  select count(*) into v_referral_children
    from public.ghorzun_users
    where referred_by = p_user_id and user_id <> p_legacy_id;
  for child_id in
    select user_id from public.ghorzun_users
    where referred_by = p_legacy_id
    order by user_id
  loop
    perform 1 from public.ghorzun_users
      where user_id = child_id for update;
    if child_id = p_user_id
       or v_referral_children >= 1000
       or public.ghorzun_referral_would_cycle(child_id, p_user_id) then
      update public.ghorzun_users set referred_by = null
        where user_id = child_id;
    else
      update public.ghorzun_users set referred_by = p_user_id
        where user_id = child_id;
      v_referral_children := v_referral_children + 1;
    end if;
  end loop;
  delete from public.ghorzun_users where user_id = p_legacy_id;
  if dest.user_id is null then
    -- Conservar el código legacy si es válido; si no, el destino
    -- se queda con el código generado al insertarlo.
    if legacy.code ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$' then
      update public.ghorzun_users set code = legacy.code
        where user_id = p_user_id;
    end if;
  end if;
  -- Ronda 14 (3): liberar el tramo ya cumplido de la
  -- compensación bloqueada (recién creada o heredada).
  perform public.ghorzun_release_welcome_comp(p_user_id);
  return jsonb_build_object('migrated', true, 'found', true);
end;
$$;
-- M2: revoke/grant INMEDIATOS tras crear la función.
revoke all on function public.ghorzun_migrate_legacy(text, text)
  from public, anon, authenticated;
grant execute on function public.ghorzun_migrate_legacy(text, text)
  to service_role;

create or replace function public.ghorzun_migrate_legacy_blob(
  p_user_id text,
  p_legacy_id text,
  p_record jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  claimed_by text;
  dest public.ghorzun_users%rowtype;
  san jsonb;
  v_referred text;
  claim jsonb;
  claim_ord bigint;
  capacity integer;
  excess numeric := 0;
  returned numeric;
  inserted integer;
  v_today date := (now() at time zone 'utc')::date;
  v_comp numeric;
  v_san_gold numeric;
  v_san_gold_at timestamptz;
  v_gold_reported numeric;
  v_gold_reported_at timestamptz;
begin
  if p_user_id is null or p_user_id !~ '^0x[0-9a-f]{40}$'
     or p_legacy_id is null or p_legacy_id = ''
     or length(p_legacy_id) > 254 or p_legacy_id = p_user_id
     or p_record is null or jsonb_typeof(p_record) <> 'object' then
    return jsonb_build_object('migrated', false, 'found', false);
  end if;
  -- Orden de locks B2: grafo -> migrate:<legacy> -> user:<wallet>
  -- -> filas.
  perform pg_advisory_xact_lock(hashtext('ghorzun-referral-graph'));
  perform pg_advisory_xact_lock(hashtext('ghorzun-migrate:' || p_legacy_id));
  perform pg_advisory_xact_lock(hashtext('ghorzun-user:' || p_user_id));
  select user_id into claimed_by from public.ghorzun_migrated_legacy
    where legacy_id = p_legacy_id and status = 'migrated';
  if claimed_by is not null then
    return jsonb_build_object(
      'migrated', claimed_by = p_user_id, 'found', true);
  end if;
  if exists (select 1 from public.ghorzun_migrated_legacy
             where legacy_id = p_legacy_id and user_id <> p_user_id) then
    return jsonb_build_object('migrated', false, 'found', true);
  end if;
  select * into dest from public.ghorzun_users
    where user_id = p_user_id for update;
  if dest.user_id is null
     and (select count(*) from public.ghorzun_users) >= 500000 then
    -- Sin marcador: podrá reintentar cuando haya hueco.
    return jsonb_build_object('migrated', false, 'found', true);
  end if;
  -- B1/B5/M1: mismo saneamiento que el import (topes, código,
  -- createdAt, referredBy existente sin ciclo, welcome,
  -- claims<=50 con exceso a pending).
  san := public.ghorzun_sanitize_legacy(p_user_id, p_record);
  insert into public.ghorzun_migrated_legacy (legacy_id, user_id, status)
    values (p_legacy_id, p_user_id, 'migrated')
    on conflict (legacy_id) do update
      set status = 'migrated', migrated_at = now();

  if dest.user_id is null then
    loop
      begin
        insert into public.ghorzun_users (
          user_id, code, name, created_at, referred_by, pending,
          total_earned, total_claimed, gold_reported,
          gold_reported_at, generated_credited,
          earned_for_referrer, credited_day, credited_today,
          welcome_deferred, generated_allowance,
          credited_global_day, credited_global_today)
        values (
          p_user_id,
          coalesce(san->>'code', public.ghorzun_new_referral_code()),
          san->>'name',
          to_timestamp((san->>'createdAtMs')::numeric / 1000.0),
          san->>'referredBy',
          (san->>'pending')::numeric,
          (san->>'totalEarned')::numeric,
          (san->>'totalClaimed')::numeric,
          (san->>'goldReported')::numeric,
          case when san->'goldReportedAtMs' = 'null'::jsonb then null
            else to_timestamp(
              (san->>'goldReportedAtMs')::numeric / 1000.0) end,
          (san->>'generatedCredited')::numeric,
          (san->>'earnedForReferrer')::numeric,
          case when (san->>'creditedToday')::numeric > 0
            then v_today end,
          (san->>'creditedToday')::numeric,
          public.ghorzun_json_bool(san->'welcomeDeferred'),
          (san->>'generatedAllowance')::numeric,
          case when (san->>'creditedGlobalToday')::numeric > 0
            then v_today end,
          (san->>'creditedGlobalToday')::numeric);
        exit;
      exception when unique_violation then
        if exists (select 1 from public.ghorzun_users
                   where user_id = p_user_id) then
          raise;
        end if;
        san := jsonb_set(san, '{code}', 'null'::jsonb);
      end;
    end loop;
    capacity := 50;
  else
    -- Fusión una sola vez (marcador de arriba). M1: referido
    -- resultante válido y sin ciclo.
    v_referred := null;
    if dest.referred_by is not null
       and dest.referred_by not in (p_user_id, p_legacy_id)
       and exists (select 1 from public.ghorzun_users
                   where user_id = dest.referred_by)
       and not public.ghorzun_referral_would_cycle(
             p_user_id, dest.referred_by) then
      v_referred := dest.referred_by;
    elsif san->>'referredBy' is not null
       and san->>'referredBy' <> p_legacy_id then
      v_referred := san->>'referredBy';
    end if;
    -- Ronda 10 (4): la fusión Blob también fusiona la pareja
    -- gold_reported/gold_reported_at (antes se quedaba la del
    -- destino aunque la del Blob fuera mayor: al reportar se
    -- re-acreditaba hierro ya contado). Misma regla que la
    -- migración legacy: base mayor con SU fecha, empate a la
    -- fecha más reciente, sin base en ninguna = null.
    v_san_gold := (san->>'goldReported')::numeric;
    v_san_gold_at := case
      when san->'goldReportedAtMs' = 'null'::jsonb then null
      else to_timestamp(
        (san->>'goldReportedAtMs')::numeric / 1000.0) end;
    if dest.gold_reported is not null and dest.gold_reported >= 0
       and (v_san_gold is null
            or dest.gold_reported > v_san_gold) then
      v_gold_reported := least(100000000, dest.gold_reported);
      v_gold_reported_at := coalesce(dest.gold_reported_at, now());
    elsif v_san_gold is not null
       and (dest.gold_reported is null or dest.gold_reported < 0
            or v_san_gold > dest.gold_reported) then
      v_gold_reported := least(100000000, v_san_gold);
      v_gold_reported_at := coalesce(v_san_gold_at, now());
    elsif dest.gold_reported is not null and dest.gold_reported >= 0 then
      v_gold_reported := least(100000000, dest.gold_reported);
      v_gold_reported_at := coalesce(
        greatest(dest.gold_reported_at, v_san_gold_at), now());
    else
      v_gold_reported := null;
      v_gold_reported_at := null;
    end if;
    update public.ghorzun_users set
      pending = least(10000000, greatest(0, dest.pending)
        + (san->>'pending')::numeric),
      total_earned = least(10000000, greatest(0, dest.total_earned)
        + (san->>'totalEarned')::numeric),
      total_claimed = least(10000000, greatest(0, dest.total_claimed)
        + (san->>'totalClaimed')::numeric),
      welcome_deferred = (dest.welcome_deferred
        or public.ghorzun_json_bool(san->'welcomeDeferred'))
        and v_referred is not null,
      generated_credited = least(10000000, greatest(
        dest.generated_credited,
        (san->>'generatedCredited')::numeric, 0)),
      earned_for_referrer = least(1000000, greatest(
        dest.earned_for_referrer,
        (san->>'earnedForReferrer')::numeric, 0)),
      generated_allowance = case when v_gold_reported is null
        then null
        else least(14000, greatest(
          coalesce(dest.generated_allowance, 0),
          coalesce((san->>'generatedAllowance')::numeric, 0))) end,
      gold_reported = v_gold_reported,
      gold_reported_at = v_gold_reported_at,
      credited_day = case
        when (san->>'creditedToday')::numeric > 0 then v_today
        else dest.credited_day end,
      -- Ronda 12 (3, bajo): suma con cap, no el mayor (ver
      -- ghorzun_migrate_legacy). El saneamiento ya deja los
      -- valores del Blob en 0 si su dayKey no es hoy UTC.
      credited_today = least(2000,
        (case when dest.credited_day = v_today
           then greatest(0, dest.credited_today) else 0 end)
        + greatest(0, (san->>'creditedToday')::numeric)),
      credited_global_day = case
        when (san->>'creditedGlobalToday')::numeric > 0 then v_today
        else dest.credited_global_day end,
      credited_global_today = least(10000,
        (case when dest.credited_global_day = v_today
           then greatest(0, dest.credited_global_today) else 0 end)
        + greatest(0, (san->>'creditedGlobalToday')::numeric)),
      referred_by = v_referred,
      -- Ronda 12 (5): fusionar también es actividad real.
      last_seen_at = now()
      where user_id = p_user_id;
    select greatest(0, 50 - count(*)) into capacity
      from public.ghorzun_claims
      where user_id = p_user_id and not applied;
  end if;

  if san->'welcome' <> 'null'::jsonb then
    insert into public.ghorzun_welcome
      (user_id, id, gold, item_id, claimed, released, tranches,
       created_at)
    values (p_user_id, (san->'welcome'->>'id')::uuid,
      (san->'welcome'->>'gold')::integer,
      san->'welcome'->>'itemId',
      public.ghorzun_json_bool(san->'welcome'->'claimed'),
      (san->'welcome'->>'released')::integer,
      public.ghorzun_json_bool(san->'welcome'->'tranches'),
      to_timestamp(
        (san->'welcome'->>'createdAtMs')::numeric / 1000.0))
    on conflict do nothing;
    get diagnostics inserted = row_count;
    if inserted = 0 then
      -- Ronda 10 (3) + ronda 13 (4): caja del Blob perdida por
      -- conflicto. Si el destino ya tiene ESA caja (mismo id)
      -- no se ha perdido nada. En cualquier otro caso (tiene
      -- otra caja, o el id es de otra wallet) se compensa el
      -- resto exacto no liberado (+earned), siempre: ya no se
      -- difiere una caja nueva entera aunque la perdida
      -- estuviera reclamada/liberada, que duplicaba el oro.
      -- Un welcome_deferred previo del destino (su propia
      -- caja aún no creada) no se toca.
      -- Ronda 14 (3): con tranches el resto queda bloqueado
      -- por los mismos tramos (edad desde el createdAt
      -- saneado), no entero e inmediato en pending.
      if exists (select 1 from public.ghorzun_welcome
                 where user_id = p_user_id
                   and id = (san->'welcome'->>'id')::uuid) then
        null;
      else
        perform public.ghorzun_compensate_welcome(
          p_user_id,
          (san->'welcome'->>'gold')::numeric,
          (san->'welcome'->>'released')::numeric,
          public.ghorzun_json_bool(san->'welcome'->'tranches'),
          to_timestamp((san->>'createdAtMs')::numeric / 1000.0));
      end if;
    end if;
  end if;
  -- B3: claims saneados (<=50) con su id intacto; si el destino
  -- ya tenía reclamos y no caben, el exceso vuelve a pending en
  -- vez de fusionarse sobre un claim ya entregado o perderse.
  for claim, claim_ord in
    select value, ordinality
    from jsonb_array_elements(san->'claims') with ordinality
  loop
    if capacity > 0 then
      insert into public.ghorzun_claims
        (id, user_id, amount, applied, created_at)
      values ((claim->>'id')::uuid, p_user_id,
        (claim->>'amount')::numeric, false,
        least(now(),
          to_timestamp((claim->>'createdAtMs')::numeric / 1000.0)
            + (claim_ord - 1) * interval '1 millisecond'))
      on conflict (id) do nothing;
      get diagnostics inserted = row_count;
      if inserted > 0 then
        capacity := capacity - 1;
      elsif not exists (select 1 from public.ghorzun_claims
                        where id = (claim->>'id')::uuid
                          and user_id = p_user_id) then
        -- Ronda 10 (3): id ya existente DE OTRA wallet: el
        -- claim se perdería; compensa pending y sale de
        -- total_claimed completo. Si el id ya era del destino
        -- no se ha perdido nada (ya lo tiene, no se duplica).
        update public.ghorzun_users set
          pending = least(10000000,
            pending + (claim->>'amount')::numeric),
          total_claimed = greatest(0,
            total_claimed - (claim->>'amount')::numeric)
          where user_id = p_user_id;
      end if;
    else
      excess := excess + (claim->>'amount')::numeric;
    end if;
  end loop;
  if excess > 0 then
    select pending into returned from public.ghorzun_users
      where user_id = p_user_id;
    returned := least(excess, greatest(0, 10000000 - returned));
    update public.ghorzun_users set
      pending = pending + returned,
      -- Ronda 10 (3): descuento completo del exceso.
      total_claimed = greatest(0, total_claimed - excess)
      where user_id = p_user_id;
  end if;
  update public.ghorzun_users set
    welcome_deferred = welcome_deferred and not exists (
      select 1 from public.ghorzun_welcome where user_id = p_user_id)
    where user_id = p_user_id;
  -- Ronda 14 (3): liberar el tramo ya cumplido de la
  -- compensación bloqueada (recién creada o previa).
  perform public.ghorzun_release_welcome_comp(p_user_id);
  return jsonb_build_object('migrated', true, 'found', true);
end;
$$;
-- M2: revoke/grant INMEDIATOS tras crear la función.
revoke all on function public.ghorzun_migrate_legacy_blob(text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.ghorzun_migrate_legacy_blob(text, text, jsonb)
  to service_role;

-- =====================================================================
-- v0.243 — Partidas por wallet + documentos en Supabase (fuente
-- principal; Vercel Blob solo de respaldo). Idempotente: pegar
-- este bloque (o el archivo entero) en el SQL Editor de Supabase.
-- Sin políticas públicas: solo la service key del servidor entra.
-- =====================================================================

create table if not exists public.ghorzun_saves (
  wallet text primary key,
  state text not null,
  level integer not null default 1,
  orcs integer not null default 0,
  rooms integer not null default 0,
  fresh boolean not null default true,
  version bigint not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.ghorzun_saves enable row level security;
revoke all on table public.ghorzun_saves
  from public, anon, authenticated;
grant all on table public.ghorzun_saves to service_role;

create table if not exists public.ghorzun_docs (
  key text primary key,
  doc jsonb not null,
  version bigint not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.ghorzun_docs enable row level security;
revoke all on table public.ghorzun_docs
  from public, anon, authenticated;
grant all on table public.ghorzun_docs to service_role;


-- =====================================================================
-- v0.255 (auditoría run-2, crítico C2): las RPC de migración
-- legacy son SECURITY DEFINER; sin revoke, public/anon/
-- authenticated podían ejecutarlas y acuñar saldos o robar
-- cuentas. Desde run-8 (M2) el revoke/grant va INMEDIATO tras
-- cada create function (arriba) y la verificación final lo
-- comprueba antes del commit. El truncado de nombres a 24 va
-- en la limpieza B4 de constraints (abajo).
-- =====================================================================

-- =====================================================================
-- Constraints idempotentes (v0.311 + auditoría run-8 B4).
-- Secuencia por constraint: DROP si existe -> ADD ... NOT VALID
-- (protege escrituras nuevas sin bloquear por filas legacy) ->
-- UPDATE que limpia las filas que la violan cuando es seguro ->
-- VALIDATE solo si ya ninguna fila la viola; si quedan filas
-- legacy imposibles de limpiar sin destruir datos (user_id no
-- wallet de cuentas legacy aún sin migrar, state gigante, key
-- desconocida), queda NOT VALID con NOTICE y el pegado no falla.
-- Las de formato wallet se sueltan al PRINCIPIO del archivo
-- (antes de cualquier UPDATE, corrección 2026-12-25: el
-- update de last_seen_at tocaba filas legacy did:privy: que
-- violan la constraint vieja solo-0x y el pegado abortaba
-- con 23514 sin llegar hasta aquí) y se re-crean al final de
-- este bloque, tras los UPDATE de limpieza. Los DROP de
-- abajo quedan como red idempotente sin efecto si el del
-- principio ya las soltó.
-- =====================================================================
alter table public.ghorzun_users
  drop constraint if exists ghorzun_users_wallet_format;
alter table public.ghorzun_saves
  drop constraint if exists ghorzun_saves_wallet_format;

alter table public.ghorzun_users
  drop constraint if exists ghorzun_users_nonnegative;
alter table public.ghorzun_users
  add constraint ghorzun_users_nonnegative
  check (pending >= 0 and total_earned >= 0 and total_claimed >= 0
    and generated_credited >= 0 and earned_for_referrer >= 0
    and credited_today >= 0 and credited_global_today >= 0
    and welcome_comp_locked >= 0 and welcome_comp_gold >= 0
    and welcome_comp_released >= 0) not valid;
alter table public.ghorzun_users
  drop constraint if exists ghorzun_users_no_self_referral;
alter table public.ghorzun_users
  add constraint ghorzun_users_no_self_referral
  check (referred_by is null or referred_by <> user_id) not valid;
alter table public.ghorzun_welcome
  drop constraint if exists ghorzun_welcome_nonnegative;
alter table public.ghorzun_welcome
  add constraint ghorzun_welcome_nonnegative
  check (gold >= 0 and released >= 0 and released <= gold) not valid;
alter table public.ghorzun_claims
  drop constraint if exists ghorzun_claims_nonnegative;
alter table public.ghorzun_claims
  add constraint ghorzun_claims_nonnegative check (amount >= 0) not valid;
alter table public.ghorzun_saves
  drop constraint if exists ghorzun_saves_bounds;
alter table public.ghorzun_saves
  add constraint ghorzun_saves_bounds
  check (version > 0 and level >= 1 and orcs >= 0 and rooms >= 0
    and length(state) <= 2000000) not valid;
alter table public.ghorzun_docs
  drop constraint if exists ghorzun_docs_bounds;
alter table public.ghorzun_docs
  add constraint ghorzun_docs_bounds
  check (version > 0 and key in ('gold', 'social', 'referrals')) not valid;

-- UPDATE de limpieza (B4) antes de validar. En ghorzun_users
-- es UN solo update que deja la fila cumpliendo a la vez
-- nonnegative y no_self_referral: una constraint NOT VALID ya
-- se exige en las filas que un update toca, así que limpiar
-- saldos y auto-referido por separado fallaría en filas que
-- violan ambas. M1: también rompe ciclos A<->B ya existentes
-- (se suelta un enlace, el del user_id menor, determinista);
-- ronda 10 (5): el bloque siguiente rompe igual los ciclos
-- existentes de cualquier longitud (>2).
update public.ghorzun_users u set
  pending = greatest(0, u.pending),
  total_earned = greatest(0, u.total_earned),
  total_claimed = greatest(0, u.total_claimed),
  generated_credited = greatest(0, u.generated_credited),
  earned_for_referrer = greatest(0, u.earned_for_referrer),
  credited_today = least(2000, greatest(0, u.credited_today)),
  credited_global_today = least(10000,
    greatest(0, u.credited_global_today)),
  welcome_comp_locked = greatest(0, u.welcome_comp_locked),
  welcome_comp_gold = greatest(0, u.welcome_comp_gold),
  welcome_comp_released = greatest(0, u.welcome_comp_released),
  generated_allowance = case when u.generated_allowance is null
    then null
    else least(14000, greatest(0, u.generated_allowance)) end,
  gold_reported = case when u.gold_reported < 0 then null
    else u.gold_reported end,
  gold_reported_at = case when u.gold_reported < 0 then null
    else u.gold_reported_at end,
  name = left(u.name, 24),
  referred_by = case
    when u.referred_by = u.user_id then null
    when u.referred_by is not null and u.user_id < u.referred_by
      and exists (select 1 from public.ghorzun_users r
                  where r.user_id = u.referred_by
                    and r.referred_by = u.user_id)
    then null else u.referred_by end
where u.pending < 0 or u.total_earned < 0 or u.total_claimed < 0
   or u.generated_credited < 0 or u.earned_for_referrer < 0
   or u.welcome_comp_locked < 0 or u.welcome_comp_gold < 0
   or u.welcome_comp_released < 0
   or u.credited_today < 0 or u.credited_today > 2000
   or u.credited_global_today < 0 or u.credited_global_today > 10000
   or u.generated_allowance < 0 or u.generated_allowance > 14000
   or u.gold_reported < 0 or length(u.name) > 24
   or u.referred_by = u.user_id
   or (u.referred_by is not null and u.user_id < u.referred_by
       and exists (select 1 from public.ghorzun_users r
                   where r.user_id = u.referred_by
                     and r.referred_by = u.user_id));
-- Ronda 10 (5): ciclos existentes de longitud >2 (A->B->C->A),
-- determinista: se suelta el enlace del menor user_id de cada
-- ciclo. Ronda 13 (2): la poda topológica es por GRADO DE
-- ENTRADA sobre tabla temporal: borrar en pasadas los nodos
-- a los que ya nadie apunta (ningún referred_by = su user_id).
-- Las ramas que alimentan un ciclo salen hoja a hoja y los
-- enlaces colgantes también; lo que queda son exactamente
-- los nodos de ciclo, cada uno con alguien apuntándole
-- dentro del ciclo. (La poda anterior borraba por el otro
-- extremo —referred_by fuera del conjunto—: una rama A->B
-- con B en ciclo nunca salía y el menor restante podía ser
-- la rama, rompiendo un enlace del árbol que no era ciclo.)
-- Después, el menor restante pertenece a un ciclo y es el
-- menor de SU ciclo: se le suelta el enlace en ghorzun_users
-- y se repite la poda, que retira el resto de ese ciclo sin
-- tocar los demás ni ninguna rama. Va tras el update de
-- arriba: nonnegative/no_self ya cumplen en todas las filas
-- y estos update de referred_by no chocan con el NOT VALID.
-- Ronda 14 (4): antes la foto en tabla temporal y los update
-- iban SIN lock: un alta/migración concurrente que cambiaba
-- el referred_by de la víctima a un enlace legítimo entre la
-- foto y el update lo veía anulado por la limpieza. Ahora se
-- toma el advisory lock del grafo (orden B2, nivel 1: el
-- mismo que toman registro/import/migración/poda) ANTES de
-- la foto —queda tomado hasta el commit del pegado, así el
-- grafo no cambia bajo la foto— y además cada update va
-- condicionado al referred_by de la foto: si aun así cambió
-- (escritura fuera del lock), no se anula nada y se repite
-- la foto entera (acotado: si el grafo no se estabiliza, el
-- pegado aborta y revierte en vez de romper enlaces).
do $$
declare
  victim text;
  victim_referred text;
  removed integer;
  updated integer;
  broken integer := 0;
  attempts integer := 0;
  stale boolean;
begin
  perform pg_advisory_xact_lock(hashtext('ghorzun-referral-graph'));
  loop
    attempts := attempts + 1;
    if attempts > 10 then
      raise exception
        'Limpieza de ciclos: el grafo de referidos no se estabiliza; re-pegar el archivo.';
    end if;
    stale := false;
    drop table if exists pg_temp.ghorzun_cycle_nodes;
    create temp table ghorzun_cycle_nodes on commit drop as
      select user_id, referred_by from public.ghorzun_users
      where referred_by is not null;
    create unique index ghorzun_cycle_nodes_user_idx
      on pg_temp.ghorzun_cycle_nodes (user_id);
    create index ghorzun_cycle_nodes_referred_idx
      on pg_temp.ghorzun_cycle_nodes (referred_by);
    loop
      loop
        -- Ronda 13 (2): sale quien ya no recibe ningún enlace
        -- (hoja de rama o resto de un ciclo ya roto); un nodo
        -- de ciclo siempre recibe el enlace de su predecesor.
        delete from pg_temp.ghorzun_cycle_nodes c
        where not exists (select 1 from pg_temp.ghorzun_cycle_nodes r
                          where r.referred_by = c.user_id);
        get diagnostics removed = row_count;
        exit when removed = 0;
      end loop;
      select user_id, referred_by into victim, victim_referred
        from pg_temp.ghorzun_cycle_nodes
        where referred_by is not null
        order by user_id limit 1;
      exit when victim is null;
      -- Condicionado a la foto: solo se suelta si el enlace
      -- sigue siendo el del ciclo fotografiado.
      update public.ghorzun_users set referred_by = null
        where user_id = victim
          and referred_by = victim_referred;
      get diagnostics updated = row_count;
      if updated = 0 then
        stale := true;
        exit;
      end if;
      update pg_temp.ghorzun_cycle_nodes set referred_by = null
        where user_id = victim;
      broken := broken + 1;
    end loop;
    exit when not stale;
  end loop;
  if broken > 0 then
    raise notice
      'Limpieza: % ciclo(s) de referidos roto(s) (menor user_id de cada ciclo).',
      broken;
  end if;
end $$;
update public.ghorzun_welcome set
  gold = least(2500, greatest(0, gold)),
  released = least(least(2500, greatest(0, gold)),
                   greatest(0, released)),
  claimed = claimed
    or released >= least(2500, greatest(0, gold))
where gold < 0 or gold > 2500 or released < 0 or released > gold;
update public.ghorzun_claims set amount = 0 where amount < 0;
-- Saves/docs: no tocar filas que seguirían violando la
-- constraint tras el update (state gigante, key desconocida):
-- quedan NOT VALID con NOTICE en vez de abortar el pegado.
update public.ghorzun_saves set
  version = greatest(1, version),
  level = greatest(1, level),
  orcs = greatest(0, orcs),
  rooms = greatest(0, rooms)
where (version <= 0 or level < 1 or orcs < 0 or rooms < 0)
  and length(state) <= 2000000;
update public.ghorzun_docs set version = greatest(1, version)
  where version <= 0
    and key in ('gold', 'social', 'referrals');

-- Formato wallet al final. Acepta también las filas legacy
-- did:privy: (cuentas de la era Privy, aún sin migrar): con
-- NOT VALID el check igual se exige en cualquier UPDATE que
-- toque la fila, así que exigir solo 0x hacía fallar el
-- pegado (23514) sobre esas filas. No se borran ni se
-- reescriben; las altas nuevas siguen siendo wallet 0x o
-- did:privy: legacy, nada más.
alter table public.ghorzun_users
  add constraint ghorzun_users_wallet_format
  check (user_id ~ '^0x[0-9a-f]{40}$'
         or user_id ~ '^did:privy:[A-Za-z0-9]+$') not valid;
alter table public.ghorzun_saves
  add constraint ghorzun_saves_wallet_format
  check (wallet ~ '^0x[0-9a-f]{40}$'
         or wallet ~ '^did:privy:[A-Za-z0-9]+$') not valid;

-- VALIDATE (B4) solo si los datos ya cumplen; si no, NOTICE.
do $$
declare
  r record;
  bad bigint;
begin
  for r in
    select * from (values
      ('ghorzun_users', 'ghorzun_users_nonnegative',
       'select count(*) from public.ghorzun_users where pending < 0 or total_earned < 0 or total_claimed < 0 or generated_credited < 0 or earned_for_referrer < 0 or credited_today < 0 or credited_global_today < 0 or welcome_comp_locked < 0 or welcome_comp_gold < 0 or welcome_comp_released < 0'),
      ('ghorzun_users', 'ghorzun_users_no_self_referral',
       'select count(*) from public.ghorzun_users where referred_by = user_id'),
      ('ghorzun_welcome', 'ghorzun_welcome_nonnegative',
       'select count(*) from public.ghorzun_welcome where gold < 0 or released < 0 or released > gold'),
      ('ghorzun_claims', 'ghorzun_claims_nonnegative',
       'select count(*) from public.ghorzun_claims where amount < 0'),
      ('ghorzun_saves', 'ghorzun_saves_bounds',
       'select count(*) from public.ghorzun_saves where version <= 0 or level < 1 or orcs < 0 or rooms < 0 or length(state) > 2000000'),
      ('ghorzun_docs', 'ghorzun_docs_bounds',
       'select count(*) from public.ghorzun_docs where version <= 0 or key not in (''gold'', ''social'', ''referrals'')'),
      ('ghorzun_users', 'ghorzun_users_wallet_format',
       'select count(*) from public.ghorzun_users where user_id !~ ''^0x[0-9a-f]{40}$'' and user_id !~ ''^did:privy:[A-Za-z0-9]+$'''),
      ('ghorzun_saves', 'ghorzun_saves_wallet_format',
       'select count(*) from public.ghorzun_saves where wallet !~ ''^0x[0-9a-f]{40}$'' and wallet !~ ''^did:privy:[A-Za-z0-9]+$''')
    ) as t(tbl, con, q)
  loop
    execute r.q into bad;
    if bad = 0 then
      execute format(
        'alter table public.%I validate constraint %I', r.tbl, r.con);
    else
      raise notice
        'Constraint % queda NOT VALID: % filas legacy la violan (revisar y re-pegar).',
        r.con, bad;
    end if;
  end loop;
end $$;

create index if not exists ghorzun_users_code_lower_idx
  on public.ghorzun_users (lower(code));
create index if not exists ghorzun_saves_wallet_lower_idx
  on public.ghorzun_saves (lower(wallet));
-- Barrido final de privilegios de tabla (además del revoke
-- inmediato tras cada create table).
revoke all on table public.ghorzun_users, public.ghorzun_welcome,
  public.ghorzun_claims, public.ghorzun_saves, public.ghorzun_docs,
  public.ghorzun_migrated_legacy, public.ghorzun_welcome_comp
  from public, anon, authenticated;
grant all on table public.ghorzun_users, public.ghorzun_welcome,
  public.ghorzun_claims, public.ghorzun_saves, public.ghorzun_docs,
  public.ghorzun_migrated_legacy, public.ghorzun_welcome_comp
  to service_role;


-- =====================================================================
-- v0.336 (auditoría run-6, bajos). RE-PEGAR ESTE ARCHIVO ENTERO.
-- Ligadura legacy atómica compartida gold/referrals (62/63),
-- rate-limit compartido entre instancias (130/142), poda de
-- partidas inactivas (120) y anti auto-referido (105/106, la
-- limpieza y constraint van en el bloque B4 de arriba).
-- =====================================================================
create or replace function public.ghorzun_claim_legacy_binding(
  p_user_id text, p_legacy_id text)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare claimed_by text;
begin
  if p_user_id is null or p_user_id !~ '^0x[0-9a-f]{40}$'
     or p_legacy_id is null or p_legacy_id = ''
     or length(p_legacy_id) > 254 or p_legacy_id = p_user_id then
    return false;
  end if;
  perform pg_advisory_xact_lock(hashtext('ghorzun-migrate:' || p_legacy_id));
  select user_id into claimed_by from public.ghorzun_migrated_legacy
    where legacy_id = p_legacy_id;
  if claimed_by is not null then
    return claimed_by = p_user_id;
  end if;
  -- La prueba legacy ya la verificó el servidor; esta fila solo
  -- liga el destino (no confirma migración alguna: sin registro
  -- legacy las funciones de migración siguen devolviendo false).
  insert into public.ghorzun_migrated_legacy (legacy_id, user_id, status)
    values (p_legacy_id, p_user_id, 'bound')
    on conflict (legacy_id) do nothing;
  select user_id into claimed_by from public.ghorzun_migrated_legacy
    where legacy_id = p_legacy_id;
  return claimed_by = p_user_id;
end;
$$;
revoke all on function public.ghorzun_claim_legacy_binding(text, text)
  from public, anon, authenticated;
grant execute on function public.ghorzun_claim_legacy_binding(text, text)
  to service_role;

create table if not exists public.ghorzun_rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 0,
  -- Ronda 10 (1): ventana de la clave, para que la poda no
  -- borre (y reinicie) una ventana aún viva. Las filas
  -- legacy sin columna quedan en 86400, el máximo permitido:
  -- conservador, nunca se poda antes de tiempo.
  window_secs integer not null default 86400
);
alter table public.ghorzun_rate_limits
  add column if not exists window_secs integer not null default 86400;
alter table public.ghorzun_rate_limits enable row level security;
revoke all on table public.ghorzun_rate_limits
  from public, anon, authenticated;
grant all on table public.ghorzun_rate_limits to service_role;
-- v0.593 (run-8): la poda por window_start usa índice.
create index if not exists ghorzun_rate_limits_window_idx
  on public.ghorzun_rate_limits (window_start);
create or replace function public.ghorzun_rate_limit(
  p_key text, p_max integer, p_window_secs integer)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare cur integer;
begin
  if p_key is null or length(p_key) > 200
     or p_max is null or p_max <= 0 or p_max > 10000
     or p_window_secs is null or p_window_secs <= 0
     or p_window_secs > 86400 then
    return false;
  end if;
  -- Poda amortizada: solo ~1 de cada 100 llamadas. Ronda 10
  -- (1): solo se borra si window_start + window_secs < now()
  -- (antes: 10 minutos fijos, que reiniciaba ventanas de
  -- hasta 86400 s y anulaba su límite).
  if random() < 0.01 then
    delete from public.ghorzun_rate_limits
      where window_start + make_interval(secs =>
              least(86400, greatest(0,
                coalesce(window_secs, 86400)))) < now();
  end if;
  insert into public.ghorzun_rate_limits
    (key, window_start, hits, window_secs)
    values (left(p_key, 200), now(), 1, p_window_secs)
  on conflict (key) do update set
    hits = case when public.ghorzun_rate_limits.window_start
        < now() - make_interval(secs => greatest(1, p_window_secs))
      then 1 else public.ghorzun_rate_limits.hits + 1 end,
    window_start = case when public.ghorzun_rate_limits.window_start
        < now() - make_interval(secs => greatest(1, p_window_secs))
      then now() else public.ghorzun_rate_limits.window_start end,
    -- Al reiniciar ventana manda la nueva; dentro de ventana
    -- se guarda la mayor vista, para que la poda nunca borre
    -- antes de que expire la ventana más larga de la clave.
    window_secs = case when public.ghorzun_rate_limits.window_start
        < now() - make_interval(secs => greatest(1, p_window_secs))
      then p_window_secs
      else greatest(public.ghorzun_rate_limits.window_secs,
                    p_window_secs) end
  returning hits into cur;
  return cur <= p_max;
end;
$$;
revoke all on function public.ghorzun_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.ghorzun_rate_limit(text, integer, integer)
  to service_role;
revoke all on table public.ghorzun_rate_limits
  from public, anon, authenticated;
grant all on table public.ghorzun_rate_limits to service_role;

-- Poda de partidas frescas inactivas >180 días (bajo 120);
-- nunca borra progreso real. La ejecuta el servidor/owner.
create or replace function public.ghorzun_prune_saves()
returns integer
language plpgsql security definer set search_path = public
as $$
declare n integer;
begin
  perform pg_advisory_xact_lock(hashtext('ghorzun-prune-saves'));
  delete from public.ghorzun_saves
    where fresh and level <= 1 and orcs <= 1
      and updated_at < now() - interval '180 days';
  get diagnostics n = row_count;
  delete from public.ghorzun_claims where applied
    and created_at < now() - interval '30 days';
  return n;
end;
$$;
revoke all on function public.ghorzun_prune_saves()
  from public, anon, authenticated;
grant execute on function public.ghorzun_prune_saves() to service_role;

-- =====================================================================
-- v0.460 (run-7 #38/#40): poda de cuentas vacías con tombstone.
-- Quien tiene referidos nunca se poda; re-registrarse conserva
-- la edad original y no reabre la ventana de bienvenida.
-- =====================================================================
create table if not exists public.ghorzun_pruned_users (
  user_id text primary key,
  created_at timestamptz not null,
  pruned_at timestamptz not null default now()
);
alter table public.ghorzun_pruned_users enable row level security;
revoke all on table public.ghorzun_pruned_users
  from public, anon, authenticated;
grant all on table public.ghorzun_pruned_users to service_role;

create or replace function public.ghorzun_prune_users()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  n integer;
  cand_ids text[];
  v_today date := (now() at time zone 'utc')::date;
begin
  -- Lock de grafo (B2): la poda no compite con altas, import,
  -- migración ni asignación de referidos.
  perform pg_advisory_xact_lock(hashtext('ghorzun-referral-graph'));
  -- Ronda 10 (6): además de saldos/referidos/welcome/claims,
  -- no se poda si queda rastro económico o de límites:
  -- earned_for_referrer, credited de hoy (o futuro) propio o
  -- global, base gold_reported, allowance bancado o caja
  -- diferida. Un credited_* de un día ya pasado está caducado
  -- y no bloquea.
  -- Ronda 12 (5, bajo): inactividad REAL. Antes bastaba
  -- created_at > 7 días: una cuenta vacía pero activa (solo
  -- abre el panel, sin referidos ni saldo) se borraba y al
  -- volver recibía otro código, rompiendo sus enlaces de
  -- invitación ya compartidos. Ahora también debe llevar
  -- 7 días sin actividad (last_seen_at, actualizado en cada
  -- acción); coalesce con created_at cubre filas sin marca.
  -- Ronda 13 (1): carrera con un me concurrente. Un me de
  -- cuenta existente sin código no toma el lock de grafo:
  -- podía actualizar last_seen_at DESPUÉS de calcular los
  -- candidatos y el DELETE (que solo rechequeaba user_id)
  -- borraba la cuenta activa, rotando su código. Ahora los
  -- candidatos se bloquean FOR UPDATE SKIP LOCKED (si el me
  -- ya tiene la fila, se salta en esta pasada; si la poda
  -- bloquea primero, el me espera y su update cae sobre la
  -- fila ya borrada o sobrevive a la poda) y el DELETE
  -- reevalúa TODOS los predicados sobre la fila bloqueada.
  -- Los dos bloques de predicados deben mantenerse idénticos.
  select coalesce(array_agg(user_id), '{}'::text[]) into cand_ids
  from (
    select u.user_id from public.ghorzun_users u
    where u.created_at < now() - interval '7 days'
      and coalesce(u.last_seen_at, u.created_at)
            < now() - interval '7 days'
      and u.referred_by is null
      and u.pending = 0 and u.total_earned = 0 and u.total_claimed = 0
      and u.generated_credited = 0
      and u.earned_for_referrer = 0
      and not (u.credited_day >= v_today and u.credited_today > 0)
      and not (u.credited_global_day >= v_today
               and u.credited_global_today > 0)
      and u.gold_reported is null
      and coalesce(u.generated_allowance, 0) = 0
      and not u.welcome_deferred
      and u.welcome_comp_locked = 0
      and not exists (select 1 from public.ghorzun_welcome_comp wc
                      where wc.user_id = u.user_id)
      and not exists (select 1 from public.ghorzun_users r
                      where r.referred_by = u.user_id)
      and not exists (select 1 from public.ghorzun_welcome w
                      where w.user_id = u.user_id)
      and not exists (select 1 from public.ghorzun_claims c
                      where c.user_id = u.user_id)
    order by u.user_id
    for update of u skip locked
  ) locked_cand;
  -- Tombstone solo de lo realmente borrado (RETURNING del
  -- DELETE con predicados reevaluados), sin divergencia.
  with del as (
    delete from public.ghorzun_users u
    where u.user_id = any (cand_ids)
      and u.created_at < now() - interval '7 days'
      and coalesce(u.last_seen_at, u.created_at)
            < now() - interval '7 days'
      and u.referred_by is null
      and u.pending = 0 and u.total_earned = 0 and u.total_claimed = 0
      and u.generated_credited = 0
      and u.earned_for_referrer = 0
      and not (u.credited_day >= v_today and u.credited_today > 0)
      and not (u.credited_global_day >= v_today
               and u.credited_global_today > 0)
      and u.gold_reported is null
      and coalesce(u.generated_allowance, 0) = 0
      and not u.welcome_deferred
      and u.welcome_comp_locked = 0
      and not exists (select 1 from public.ghorzun_welcome_comp wc
                      where wc.user_id = u.user_id)
      and not exists (select 1 from public.ghorzun_users r
                      where r.referred_by = u.user_id)
      and not exists (select 1 from public.ghorzun_welcome w
                      where w.user_id = u.user_id)
      and not exists (select 1 from public.ghorzun_claims c
                      where c.user_id = u.user_id)
    returning u.user_id, u.created_at
  ), tomb as (
    insert into public.ghorzun_pruned_users (user_id, created_at)
    select user_id, created_at from del
    on conflict (user_id) do nothing
    returning user_id
  )
  select count(*) into n from del;
  return n;
end;
$$;
revoke all on function public.ghorzun_prune_users()
  from public, anon, authenticated;
grant execute on function public.ghorzun_prune_users() to service_role;

-- Ronda 10 (7): barrido de privilegios de COLUMNA. El
-- `revoke all on table` no retira grants por columna
-- (attacl): un `grant select (code) ... to anon` previo
-- sobrevivía a todo el archivo. Se revoca cada grant de
-- columna a public/anon/authenticated en las tablas del
-- juego; la verificación final comprueba que no queda ninguno.
do $$
declare g record;
begin
  for g in
    select c.relname as tbl, a.attname as col,
           acl.privilege_type as priv,
           case when acl.grantee = 0 then 'public'
                else r.rolname end as grantee
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid
      and a.attnum > 0 and not a.attisdropped
    cross join lateral aclexplode(a.attacl) acl
    left join pg_roles r on r.oid = acl.grantee
    where n.nspname = 'public'
      and c.relname in (
        'ghorzun_users', 'ghorzun_welcome', 'ghorzun_claims',
        'ghorzun_migrated_legacy', 'ghorzun_saves', 'ghorzun_docs',
        'ghorzun_rate_limits', 'ghorzun_pruned_users',
        'ghorzun_welcome_comp')
      and (acl.grantee = 0 or r.rolname in ('anon', 'authenticated'))
  loop
    execute format('revoke %s (%I) on table public.%I from %I',
      g.priv, g.col, g.tbl, g.grantee);
  end loop;
end $$;

-- =====================================================================
-- M2: verificación final de grants/RLS/índices antes del COMMIT.
-- Si algo quedó accesible para public/anon/authenticated, falta
-- RLS, service_role no puede ejecutar las RPC o falta un índice
-- B2, se lanza excepción y TODA la transacción se revierte: el
-- pegado no puede dejar el esquema a medias en silencio.
-- Ronda 10 (7): también grants de columna (attacl) y la
-- definición/validez de cada índice (un índice homónimo con
-- otras columnas, en otra tabla o inválido ya no pasa por
-- bueno solo por existir: `create index if not exists` lo
-- habría conservado tal cual).
-- Ronda 15 (2): los ACL directos no ven herencia ni acceso
-- indirecto. Además de relacl/attacl/proacl se comprueban
-- los privilegios EFECTIVOS de anon/authenticated con
-- has_table_privilege / has_column_privilege /
-- has_function_privilege expandiendo los roles de los que
-- son miembros (pg_has_role MEMBER: cubre herencia INHERIT,
-- SET ROLE y grants a PUBLIC, que has_*_privilege ya suma).
-- Y se barre lo preexistente que daría acceso indirecto:
-- políticas RLS aplicables a public/anon/authenticated en
-- tablas ghorzun_* (este archivo no crea ninguna), vistas/
-- matviews/foreign tables ghorzun_* o que dependan
-- transitivamente de las tablas del juego y sean accesibles
-- por anon/authenticated (una vista normal lee con los
-- privilegios de su owner y salta RLS; las
-- security_invoker usan los del invocante y no cuentan),
-- tablas ghorzun_* desconocidas accesibles y funciones
-- SECURITY DEFINER ghorzun_* ejecutables por
-- anon/authenticated fuera de la lista conocida. Cualquier
-- acceso indirecto aborta el pegado (rollback): hay que
-- retirarlo a mano y re-pegar el archivo entero.
-- Ronda 16 (1): ese barrido se amplía a cualquier nombre y
-- schema (detalle y allowlist en el bloque ronda 16 tras la
-- lista de funciones conocidas, abajo): cierre transitivo
-- función/vista que toca el juego, tier opaco de SQL
-- dinámico, triggers/event triggers/reglas/políticas/
-- expresiones, tablas fuera de public y secuencias.
-- Ronda 17: además cierre de alcanzabilidad desde el cliente
-- hasta punto fijo sin tope (composición función inocua ->
-- trigger/default/check/regla/política -> definer que toca el
-- juego, y llamada a opaca/tainted no ejecutable por el
-- cliente), privilegios de columna en roles privilegiados,
-- familia partición/herencia deptype 'P'/'S' y referencias
-- quoted/unicode/guión con search_path del llamante
-- conservador/opaco. Allowlist solo para el tier opaco.
-- Ronda 19: un comentario entre tokens es whitespace en
-- Postgres (private /*x*/ . innocuous, set /*x*/ role,
-- dblink /*x*/ (...)) y prosrc no se normaliza, así que los
-- regex de arriba lo evadían. Antes del cierre se normaliza
-- una vez cada prosrc/pg_get_viewdef quitando comentarios de
-- bloque (anidados) y de línea, respetando literales,
-- dollar-quoting e identificadores entrecomillados (ver
-- pg_temp.r19_strip_sql_comments justo abajo), y TODOS los
-- regex del cierre (taint, opaco, alcanzabilidad y barridos
-- directos) leen el cuerpo normalizado.
-- =====================================================================
-- Ronda 19: normalizador temporal de comentarios SQL. Solo
-- vive en pg_temp durante la verificación (las tablas
-- temporales caen on commit drop y la función se borra al
-- final del bloque DO; si éste aborta, el rollback de su
-- sentencia lo retira todo). No es SECURITY DEFINER y su
-- schema pg_temp queda fuera de los barridos, así que no
-- se marca a sí misma.
-- Cada comentario se sustituye por UN espacio (es
-- whitespace: priv/*x*/ate son dos tokens, no uno). Los
-- literales ('...', E'...', U&'...'), el dollar-quoting y
-- los identificadores entrecomillados se copian tal cual:
-- un marcador de comentario dentro de un literal no es un
-- comentario y el contenido literal debe seguir visible
-- para los regex (set_config('search_path',...), SQL
-- dinámico literal, nextval('...')). Si un constructo no
-- cierra (comentario/string/dollar/identificador), el
-- cuerpo no es ejecutable tal cual: se devuelve tal cual
-- más el centinela ' execute ', que casa el tier opaco
-- (fail-closed) sin inventar nombres para el taint.
-- La función y las tablas temporales se crean DENTRO del
-- bloque DO de verificación de abajo (ver el comentario
-- 42P01 allí), no como sentencias sueltas.

do $$
declare
  problems text := '';
  -- Corrección 2026-12-25 (42703 record "pol" has no field
  -- "polrelid"): pg_policy SÍ tiene polrelid en el catálogo;
  -- el fallo era colisión de nombres PL/pgSQL: la variable
  -- record `pol` tapaba el alias `pg_policy pol` y
  -- pol.polrelid se resolvía como campo del record. Igual
  -- con la variable `t` contra los alias pg_type/pg_trigger
  -- `t` de más abajo (t.oid/t.tgfoid habrían fallado después)
  -- y el alias de subquery `v` contra el record `v`. Regla
  -- en este bloque: variables con prefijo v_ o nombre largo
  -- (problems/f/idx/pol/fn/trg/evtrg/rul/expr, sin alias
  -- homónimo en ninguna query) y alias de catálogo que nunca
  -- repitan una variable declarada.
  v_tbl text;
  f record;
  fn_oid oid;
  idx record;
  v_idx_valid boolean;
  v_idx_ready boolean;
  v_idx_live boolean;
  v_idx_def text;
  v_idx_cols text[];
  v_tables text[] := array[
    'ghorzun_users', 'ghorzun_welcome', 'ghorzun_claims',
    'ghorzun_migrated_legacy', 'ghorzun_saves', 'ghorzun_docs',
    'ghorzun_rate_limits', 'ghorzun_pruned_users',
    'ghorzun_welcome_comp'];
  v_anon oid;
  v_auth oid;
  v_priv text;
  v_col text;
  v_table_privs text[] := array[
    'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE',
    'REFERENCES', 'TRIGGER'];
  v record;
  pol record;
  fn record;
  v_known_fn_oids oid[] := '{}'::oid[];
  -- Ronda 16 (1): barrido amplio de acceso indirecto.
  trg record;
  evtrg record;
  rul record;
  expr record;
  v_client_roles oid[] := '{}'::oid[];
  v_game_rel_oids oid[] := '{}'::oid[];
  v_game_seq_oids oid[] := '{}'::oid[];
  v_tainted_rel_oids oid[] := '{}'::oid[];
  v_tainted_fn_oids oid[] := '{}'::oid[];
  v_privileged_roles oid[] := '{}'::oid[];
  v_allowlisted_fn_oids oid[] := '{}'::oid[];
  v_new_oids oid[];
  v_new_priv_oids oid[];
  v_before integer;
  v_opaque_pattern text;
  -- Ronda 17: familia partición/herencia, funciones peligrosas
  -- y cierre de alcanzabilidad desde el cliente.
  v_game_family_rel_oids oid[] := '{}'::oid[];
  v_danger_fn_oids oid[] := '{}'::oid[];
  v_danger_rel_write_oids oid[] := '{}'::oid[];
  v_reach_fn_oids oid[] := '{}'::oid[];
  v_reach_priv_fn_oids oid[] := '{}'::oid[];
  v_processed_fn_oids oid[] := '{}'::oid[];
  v_processed_priv_fn_oids oid[] := '{}'::oid[];
  v_frontier_fn_oids oid[] := '{}'::oid[];
  v_frontier_priv_fn_oids oid[] := '{}'::oid[];
  v_reach_rel_read_oids oid[] := '{}'::oid[];
  v_reach_rel_read_priv_oids oid[] := '{}'::oid[];
  v_reach_rel_write_oids oid[] := '{}'::oid[];
  v_reach_rel_write_priv_oids oid[] := '{}'::oid[];
  v_client_privileged boolean := false;
begin
  -- Corrección 2026-12-25 (42P01 relation
  -- "pg_temp.r19_norm_fn" does not exist): el editor SQL de
  -- Supabase ejecuta cada sentencia top-level en sesión/
  -- transacción separada, así que la función y las tablas
  -- temporales creadas como sentencias sueltas (con
  -- on commit drop) ya no existían cuando corría este DO.
  -- Todo lo pg_temp de la verificación nace y muere dentro
  -- de esta única sentencia: misma sesión, misma
  -- transacción, con o sin begin/commit envolvente.
  -- Nombres sin prefijo del juego para no ser semilla
  -- tainted. DDL vía execute: sin sustitución de variables
  -- PL/pgSQL (fn_oid es variable declarada de este bloque).
  execute $r19ddl$
create or replace function pg_temp.r19_strip_sql_comments(
  p_src text)
returns text
language plpgsql
stable
as $r19$
declare
  b bytea;
  n integer;
  i integer := 0;
  seg integer := 0;
  out_b bytea := ''::bytea;
  c integer;
  d integer;
  depth integer;
  cstart integer;
  esc boolean;
  uesc boolean;
  closed boolean;
  taglen integer;
  j integer;
  k integer;
  tag bytea;
begin
  if p_src is null
     or (position('/*' in p_src) = 0
         and position('--' in p_src) = 0) then
    return p_src;
  end if;
  if current_setting('server_encoding') <> 'UTF8' then
    -- El lexer trabaja por bytes UTF8 (ningún byte de un
    -- carácter multibyte es un delimitador ASCII); sin UTF8
    -- no es fiable: fail-closed como opaco.
    return p_src || ' execute ';
  end if;
  b := convert_to(p_src, 'UTF8');
  n := octet_length(b);
  while i < n loop
    c := get_byte(b, i);
    d := case when i + 1 < n then get_byte(b, i + 1) else -1 end;
    if c = 47 and d = 42 then
      -- Comentario de bloque, anidado en Postgres.
      cstart := i;
      out_b := out_b || substring(b from seg + 1 for i - seg)
               || ' '::bytea;
      depth := 1;
      i := i + 2;
      while i < n and depth > 0 loop
        d := case when i + 1 < n
                  then get_byte(b, i + 1) else -1 end;
        if get_byte(b, i) = 47 and d = 42 then
          depth := depth + 1;
          i := i + 2;
        elsif get_byte(b, i) = 42 and d = 47 then
          depth := depth - 1;
          i := i + 2;
        else
          i := i + 1;
        end if;
      end loop;
      if depth > 0 then
        return convert_from(out_b
                 || substring(b from cstart + 1 for n - cstart),
                 'UTF8') || ' execute ';
      end if;
      seg := i;
    elsif c = 45 and d = 45 then
      -- Comentario de línea: hasta el salto (el salto queda).
      -- Ronda 20: en Postgres el comentario de línea termina
      -- también en CR (byte 13), no solo en LF (10): su lexer
      -- define non_newline como [^\n\r]. Salir solo en LF
      -- dejaba invisible para taint/opaco todo lo que
      -- siguiera a un CR tras -- en la misma línea (p. ej.
      -- begin -- nota<CR> update public.ghorzun_users ...),
      -- que Postgres sí ejecuta. El CR queda copiado como
      -- whitespace (seg apunta a él), igual que el LF. Los
      -- demás constructos no tienen este problema: bloque,
      -- literales, identificadores y dollar-quoting terminan
      -- en su delimitador y el CR dentro es contenido que se
      -- copia tal cual; y \f/\v no terminan el comentario de
      -- línea ni en Postgres ni aquí.
      out_b := out_b || substring(b from seg + 1 for i - seg)
               || ' '::bytea;
      i := i + 2;
      loop
        exit when i >= n;
        exit when get_byte(b, i) in (10, 13);
        i := i + 1;
      end loop;
      seg := i;
    elsif c = 39 then
      -- Literal '...': '' es comilla escapada; en E'...' la
      -- barra escapa el siguiente byte y en U&'...' solo
      -- introduce escapes unicode (hex, + o barra). La E/U&
      -- solo cuenta pegada a la comilla y sin ser parte de
      -- un identificador (date'...' es literal estándar).
      esc := case
               when i < 1 then false
               when get_byte(b, i - 1) not in (69, 101) then false
               when i < 2 then true
               else not (get_byte(b, i - 2) >= 128
                    or get_byte(b, i - 2) between 48 and 57
                    or get_byte(b, i - 2) between 65 and 90
                    or get_byte(b, i - 2) between 97 and 122
                    or get_byte(b, i - 2) in (95, 36))
             end;
      uesc := case
                when i < 2 then false
                when get_byte(b, i - 1) <> 38 then false
                when get_byte(b, i - 2) not in (85, 117)
                  then false
                when i < 3 then true
                else not (get_byte(b, i - 3) >= 128
                     or get_byte(b, i - 3) between 48 and 57
                     or get_byte(b, i - 3) between 65 and 90
                     or get_byte(b, i - 3) between 97 and 122
                     or get_byte(b, i - 3) in (95, 36))
              end;
      i := i + 1;
      closed := false;
      while i < n loop
        d := case when i + 1 < n
                  then get_byte(b, i + 1) else -1 end;
        if esc and get_byte(b, i) = 92 then
          i := i + 2;
        elsif uesc and get_byte(b, i) = 92
              and (d between 48 and 57
                   or d between 65 and 70
                   or d between 97 and 102
                   or d in (43, 92)) then
          i := i + 2;
        elsif get_byte(b, i) = 39 then
          if d = 39 then
            i := i + 2;
          else
            i := i + 1;
            closed := true;
            exit;
          end if;
        else
          i := i + 1;
        end if;
      end loop;
      if not closed then
        return convert_from(out_b
                 || substring(b from seg + 1 for n - seg),
                 'UTF8') || ' execute ';
      end if;
    elsif c = 34 then
      -- Identificador "...": "" es comilla escapada; U&"..."
      -- admite escapes unicode como U&'...'.
      uesc := case
                when i < 2 then false
                when get_byte(b, i - 1) <> 38 then false
                when get_byte(b, i - 2) not in (85, 117)
                  then false
                when i < 3 then true
                else not (get_byte(b, i - 3) >= 128
                     or get_byte(b, i - 3) between 48 and 57
                     or get_byte(b, i - 3) between 65 and 90
                     or get_byte(b, i - 3) between 97 and 122
                     or get_byte(b, i - 3) in (95, 36))
              end;
      i := i + 1;
      closed := false;
      while i < n loop
        d := case when i + 1 < n
                  then get_byte(b, i + 1) else -1 end;
        if uesc and get_byte(b, i) = 92
              and (d between 48 and 57
                   or d between 65 and 70
                   or d between 97 and 102
                   or d in (43, 92)) then
          i := i + 2;
        elsif get_byte(b, i) = 34 then
          if d = 34 then
            i := i + 2;
          else
            i := i + 1;
            closed := true;
            exit;
          end if;
        else
          i := i + 1;
        end if;
      end loop;
      if not closed then
        return convert_from(out_b
                 || substring(b from seg + 1 for n - seg),
                 'UTF8') || ' execute ';
      end if;
    elsif c = 36 then
      -- Dollar-quoting $tag$...$tag$ (tag sin $; $1 es un
      -- parámetro, no apertura). Un $ pegado a un carácter
      -- de identificador es parte de ese identificador.
      -- Paréntesis obligatorios: sin ellos PL/pgSQL toma el
      -- THEN del CASE como el THEN del IF y la condición
      -- queda truncada (42601 en Supabase, 2026-12-25).
      if (case when i = 0 then false
              else get_byte(b, i - 1) >= 128
                   or get_byte(b, i - 1) between 48 and 57
                   or get_byte(b, i - 1) between 65 and 90
                   or get_byte(b, i - 1) between 97 and 122
                   or get_byte(b, i - 1) in (95, 36)
         end) then
        i := i + 1;
      else
        taglen := 0;
        if d = 36 then
          taglen := 2;
        elsif d >= 128 or d between 65 and 90
              or d between 97 and 122 or d = 95 then
          j := i + 2;
          loop
            exit when j >= n;
            exit when not (get_byte(b, j) >= 128
                      or get_byte(b, j) between 48 and 57
                      or get_byte(b, j) between 65 and 90
                      or get_byte(b, j) between 97 and 122
                      or get_byte(b, j) = 95);
            j := j + 1;
          end loop;
          if (case when j < n then get_byte(b, j) = 36
                  else false end) then
            taglen := j - i + 1;
          end if;
        end if;
        if taglen = 0 then
          i := i + 1;
        else
          tag := substring(b from i + 1 for taglen);
          k := i + taglen;
          closed := false;
          while k <= n - taglen loop
            if get_byte(b, k) = 36
               and substring(b from k + 1 for taglen) = tag then
              closed := true;
              exit;
            end if;
            k := k + 1;
          end loop;
          if not closed then
            return convert_from(out_b
                     || substring(b from seg + 1 for n - seg),
                     'UTF8') || ' execute ';
          end if;
          i := k + taglen;
        end if;
      end if;
    else
      i := i + 1;
    end if;
  end loop;
  out_b := out_b || substring(b from seg + 1 for n - seg);
  return convert_from(out_b, 'UTF8');
end;
$r19$;
$r19ddl$;
  execute 'drop table if exists pg_temp.r19_norm_fn';
  execute 'create temp table pg_temp.r19_norm_fn ('
          || 'fn_oid oid primary key, body text not null'
          || ') on commit drop';
  execute 'drop table if exists pg_temp.r19_norm_view';
  execute 'create temp table pg_temp.r19_norm_view ('
          || 'rel_oid oid primary key, body text not null'
          || ') on commit drop';

  select oid into v_anon from pg_roles where rolname = 'anon';
  select oid into v_auth from pg_roles where rolname = 'authenticated';
  if current_setting('server_version_num')::integer >= 170000 then
    -- array_append, no «|| 'MAINTAIN'»: el literal sin tipo se
    -- resuelve como array y Postgres lo parsea como literal de
    -- array (22P02 malformed array literal).
    v_table_privs := array_append(v_table_privs, 'MAINTAIN');
  end if;

  foreach v_tbl in array v_tables
  loop
    if not exists (select 1 from pg_class c
                   join pg_namespace n on n.oid = c.relnamespace
                   where n.nspname = 'public' and c.relname = v_tbl
                     and c.relrowsecurity) then
      problems := problems || ' RLS desactivado o falta tabla ' || v_tbl || ';';
    end if;
    if exists (select 1 from pg_class c
               join pg_namespace n on n.oid = c.relnamespace
               cross join lateral aclexplode(c.relacl) a
               where n.nspname = 'public' and c.relname = v_tbl
                 and (a.grantee = 0 or a.grantee in (
                   select oid from pg_roles
                   where rolname in ('anon', 'authenticated')))) then
      problems := problems
        || ' privilegios de tabla para public/anon/authenticated en '
        || v_tbl || ';';
    end if;
    -- Ronda 10 (7): grants de columna (attacl), invisibles
    -- en relacl.
    if exists (select 1 from pg_class c
               join pg_namespace n on n.oid = c.relnamespace
               join pg_attribute a on a.attrelid = c.oid
                 and a.attnum > 0 and not a.attisdropped
               cross join lateral aclexplode(a.attacl) acl
               where n.nspname = 'public' and c.relname = v_tbl
                 and (acl.grantee = 0 or acl.grantee in (
                   select oid from pg_roles
                   where rolname in ('anon', 'authenticated')))) then
      problems := problems
        || ' privilegios de columna para public/anon/authenticated en '
        || v_tbl || ';';
    end if;
    -- Ronda 15 (2): privilegios efectivos de tabla y columna
    -- para anon/authenticated, incluidos los heredados por
    -- membresía de rol y los de PUBLIC. El revoke directo
    -- del archivo no retira un grant a un rol del que anon
    -- es miembro: eso se detecta aquí y aborta el pegado.
    foreach v_priv in array v_table_privs
    loop
      if exists (select 1 from pg_roles r
                 where (r.oid = v_anon or r.oid = v_auth
                        or (v_anon is not null
                            and pg_has_role(v_anon, r.oid, 'MEMBER'))
                        or (v_auth is not null
                            and pg_has_role(v_auth, r.oid, 'MEMBER')))
                   and has_table_privilege(r.oid, 'public.' || v_tbl,
                                           v_priv)) then
        problems := problems
          || ' privilegio efectivo ' || v_priv
          || ' para anon/authenticated (directo/heredado/public) en '
          || v_tbl || ';';
      end if;
    end loop;
    for v_col in
      select a.attname from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = v_tbl
        and a.attnum > 0 and not a.attisdropped
    loop
      foreach v_priv in array array[
        'SELECT', 'INSERT', 'UPDATE', 'REFERENCES']
      loop
        if exists (select 1 from pg_roles r
                   where (r.oid = v_anon or r.oid = v_auth
                          or (v_anon is not null
                              and pg_has_role(v_anon, r.oid, 'MEMBER'))
                          or (v_auth is not null
                              and pg_has_role(v_auth, r.oid, 'MEMBER')))
                     and has_column_privilege(r.oid, 'public.' || v_tbl,
                                              v_col, v_priv)) then
          problems := problems
            || ' privilegio efectivo de columna ' || v_priv
            || ' para anon/authenticated (directo/heredado/public) en '
            || v_tbl || '.' || v_col || ';';
        end if;
      end loop;
    end loop;
    if not (has_table_privilege('service_role',
              'public.' || v_tbl, 'SELECT')
        and has_table_privilege('service_role',
              'public.' || v_tbl, 'INSERT')
        and has_table_privilege('service_role',
              'public.' || v_tbl, 'UPDATE')
        and has_table_privilege('service_role',
              'public.' || v_tbl, 'DELETE')) then
      problems := problems
        || ' service_role sin acceso completo a ' || v_tbl || ';';
    end if;
  end loop;

  -- Ronda 15 (2): políticas RLS preexistentes en tablas
  -- ghorzun_* aplicables a public/anon/authenticated (o a
  -- un rol del que sean miembros). Este archivo no crea
  -- políticas: una permisiva preexistente más cualquier
  -- grant heredado abriría la tabla saltando el revoke
  -- directo, así que su sola presencia aborta el pegado.
  for pol in
    select n.nspname || '.' || c.relname as tbl,
           p.polname, p.polroles
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    -- Ronda 16 (1): también fuera de public (tabla sombra).
    where n.nspname not in ('pg_catalog', 'information_schema')
      and n.nspname not like 'pg\_temp%' escape '\'
      and n.nspname not like 'pg\_toast%' escape '\'
      and c.relname like 'ghorzun\_%' escape '\'
  loop
    if 0::oid = any (pol.polroles)
       or exists (select 1 from unnest(pol.polroles) as r(role_oid)
                  where (v_anon is not null
                         and pg_has_role(v_anon, r.role_oid, 'MEMBER'))
                     or (v_auth is not null
                         and pg_has_role(v_auth, r.role_oid,
                                         'MEMBER'))) then
      problems := problems
        || ' política RLS preexistente aplicable a '
        || 'public/anon/authenticated: '
        || pol.tbl || '.' || pol.polname || ';';
    end if;
  end loop;

  -- Ronda 15 (2): acceso indirecto vía vistas, matviews,
  -- foreign tables o tablas ghorzun_* desconocidas. Una
  -- vista normal (sin security_invoker) lee con los
  -- privilegios de su owner y salta RLS de las tablas
  -- base; una matview guarda copia de los datos. Se barre
  -- todo objeto ghorzun_* y toda vista/matview que dependa
  -- transitivamente (vista sobre vista) de una tabla del
  -- juego, y se falla si anon/authenticated tiene algún
  -- privilegio efectivo sobre él.
  for v in
    select c.oid as rel_oid, n.nspname as sch, c.relname,
           c.relkind, c.reloptions
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname not in ('pg_catalog', 'information_schema')
      and n.nspname not like 'pg\_temp%' escape '\'
      and ((c.relkind in ('v', 'm', 'f')
            and (c.relname like 'ghorzun\_%' escape '\'
                 or exists (
                   with recursive deps(rel_oid) as (
                     select d.refobjid
                     from pg_depend d
                     join pg_rewrite rw on rw.oid = d.objid
                     where rw.ev_class = c.oid
                     union
                     select d.refobjid
                     from deps
                     join pg_rewrite rw
                       on rw.ev_class = deps.rel_oid
                     join pg_depend d on d.objid = rw.oid
                   )
                   select 1 from deps
                   join pg_class tc on tc.oid = deps.rel_oid
                   join pg_namespace tn on tn.oid = tc.relnamespace
                   where tn.nspname = 'public'
                     and tc.relname = any (v_tables))))
           -- Ronda 16 (1): tabla ghorzun_* desconocida en
           -- cualquier schema, no solo public (las secuencias
           -- van en el barrido amplio de abajo, con
           -- has_sequence_privilege).
           or (c.relkind in ('r', 'p')
               and c.relname like 'ghorzun\_%' escape '\'
               and not (n.nspname = 'public'
                        and c.relname = any (v_tables))))
  loop
    if v.relkind = 'v'
       and exists (select 1
                   from unnest(coalesce(v.reloptions,
                                        array[]::text[]))
                     as o(opt)
                   where o.opt ~*
                     '^security_invoker=(true|yes|on|1)$') then
      continue;
    end if;
    foreach v_priv in array v_table_privs
    loop
      if exists (select 1 from pg_roles r
                 where (r.oid = v_anon or r.oid = v_auth
                        or (v_anon is not null
                            and pg_has_role(v_anon, r.oid, 'MEMBER'))
                        or (v_auth is not null
                            and pg_has_role(v_auth, r.oid, 'MEMBER')))
                   and has_table_privilege(r.oid, v.rel_oid,
                                           v_priv)) then
        -- relkind/tgenabled son "char": sin ::text, text || "char"
        -- es ambiguo (42725) y el aviso abortaba con error de
        -- operador en vez del mensaje de verificación
        -- (corrección 2026-12-25, auditoría con objetos hostiles).
        problems := problems
          || ' acceso indirecto ' || v_priv
          || ' para anon/authenticated vía '
          || v.sch || '.' || v.relname
          || ' (' || v.relkind::text || ');';
      end if;
    end loop;
  end loop;

  for f in
    select * from (values
      ('public.ghorzun_referral_state(text)', true),
      ('public.ghorzun_referral_action(text,text,jsonb)', true),
      ('public.ghorzun_migrate_legacy(text,text)', true),
      ('public.ghorzun_migrate_legacy_blob(text,text,jsonb)', true),
      ('public.ghorzun_claim_legacy_binding(text,text)', true),
      ('public.ghorzun_rate_limit(text,integer,integer)', true),
      ('public.ghorzun_prune_saves()', true),
      ('public.ghorzun_prune_users()', true),
      ('public.ghorzun_is_uuid(text)', false),
      ('public.ghorzun_json_numeric(jsonb)', false),
      ('public.ghorzun_json_bool(jsonb)', false),
      ('public.ghorzun_json_text(jsonb,integer)', false),
      ('public.ghorzun_json_epoch_ms(jsonb)', false),
      ('public.ghorzun_referral_would_cycle(text,text)', false),
      ('public.ghorzun_new_referral_code()', false),
      ('public.ghorzun_welcome_comp_ensure(text)', false),
      ('public.ghorzun_compensate_welcome(text,numeric,numeric,boolean,timestamptz)', false),
      ('public.ghorzun_release_welcome_comp(text)', false),
      ('public.ghorzun_sanitize_legacy(text,jsonb)', false)
    ) as vals(sig, service_must_execute)
  loop
    fn_oid := to_regprocedure(f.sig);
    if fn_oid is null then
      problems := problems || ' falta función ' || f.sig || ';';
      continue;
    end if;
    v_known_fn_oids := v_known_fn_oids || fn_oid;
    -- proacl null = EXECUTE para PUBLIC por defecto.
    if exists (select 1 from pg_proc p where p.oid = fn_oid
               and p.proacl is null)
       or exists (select 1 from pg_proc p
                  cross join lateral aclexplode(p.proacl) a
                  where p.oid = fn_oid
                    and a.privilege_type = 'EXECUTE'
                    and (a.grantee = 0 or a.grantee in (
                      select oid from pg_roles
                      where rolname in ('anon', 'authenticated')))) then
      problems := problems
        || ' EXECUTE para public/anon/authenticated en ' || f.sig || ';';
    end if;
    -- Ronda 15 (2): EXECUTE efectivo heredado por membresía
    -- de rol (el ACL directo de arriba no lo ve).
    if exists (select 1 from pg_roles r
               where (r.oid = v_anon or r.oid = v_auth
                      or (v_anon is not null
                          and pg_has_role(v_anon, r.oid, 'MEMBER'))
                      or (v_auth is not null
                          and pg_has_role(v_auth, r.oid, 'MEMBER')))
                 and has_function_privilege(r.oid, fn_oid,
                                            'EXECUTE')) then
      problems := problems
        || ' EXECUTE efectivo para anon/authenticated '
        || '(directo/heredado/public) en ' || f.sig || ';';
    end if;
    if f.service_must_execute
       and not has_function_privilege('service_role', fn_oid, 'EXECUTE') then
      problems := problems
        || ' service_role no puede ejecutar ' || f.sig || ';';
    end if;
  end loop;

  -- =================================================================
  -- Ronda 16 (1): barrido amplio de acceso indirecto. Sustituye
  -- al barrido ronda 15 de funciones SECURITY DEFINER
  -- ghorzun_* en public: el nombre y el schema ya no importan.
  --
  -- Modelo: un objeto "toca el juego" (tainted) si depende de
  -- una tabla/secuencia/función del juego o la nombra en su
  -- cuerpo/definición, transitivamente (función que llama a
  -- función, vista sobre función, vista sobre vista...). Las
  -- dependencias salen de pg_depend (vistas, funciones SQL,
  -- triggers, reglas, políticas y expresiones las registran;
  -- el cuerpo plpgsql no, por eso también se busca el nombre
  -- en prosrc/pg_get_viewdef: cualificado siempre cuenta, sin
  -- cualificar solo si el nombre es distintivo ghorzun_*, si
  -- el objeto está en el mismo schema o si el search_path
  -- fijado de la función lo incluye; así un nombre común como
  -- "users" no contamina medio catálogo). Semillas: las 9
  -- tablas del juego, sus secuencias (owned/identity o usadas
  -- por un default), cualquier relación ghorzun_* en cualquier
  -- schema (copia/sombra) y las funciones conocidas de este
  -- archivo (llamarlas desde fuera también toca el juego).
  --
  -- Tier opaco: una función SECURITY DEFINER ejecutable por
  -- anon/authenticated, cuyo owner puede tocar el juego y cuyo
  -- destino no se puede probar (SQL dinámico EXECUTE, DDL,
  -- GRANT/REVOKE, SET ROLE, dblink, lectura de ficheros,
  -- nextval/setval/currval con argumento no literal o lenguaje
  -- distinto de sql/plpgsql) aborta igual, salvo allowlist.
  -- Allowlist SOLO para el tier opaco, nunca para una
  -- referencia explícita al juego ni para un trigger sobre
  -- tabla del juego:
  --   a) funciones miembro de una extensión instalada
  --      (pg_depend deptype 'e': pgcrypto, uuid-ossp, pg_net,
  --      pg_cron, pgmq, supabase_vault, pg_graphql, http...),
  --      que son código del sistema, no del proyecto;
  --   b) funciones de sistema Supabase conocidas, por
  --      schema+nombre+owner exactos en la lista de abajo:
  --      auth.uid/role/jwt/email, storage.foldername/filename/
  --      extension/search/get_size_by_bucket/
  --      update_updated_at_column, realtime.topic/send/
  --      broadcast_changes/broadcast,
  --      supabase_functions.http_request (webhooks),
  --      graphql_public.graphql, vault.create_secret/
  --      update_secret, pgbouncer.get_auth y los event
  --      triggers de plataforma public.pgrst_ddl_watch,
  --      public.pgrst_drop_watch y public.rls_auto_enable.
  -- Una función con ese nombre pero otro owner no está en la
  -- allowlist. Todo lo demás que dé acceso indirecto aborta
  -- el pegado entero (rollback de la única transacción).
  -- =================================================================
  select coalesce(array_agg(r.oid), '{}'::oid[])
    into v_client_roles
  from pg_roles r
  where r.oid = v_anon or r.oid = v_auth
     or (v_anon is not null
         and pg_has_role(v_anon, r.oid, 'MEMBER'))
     or (v_auth is not null
         and pg_has_role(v_auth, r.oid, 'MEMBER'));

  select coalesce(array_agg(c.oid), '{}'::oid[])
    into v_game_rel_oids
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = any (v_tables);

  -- Ronda 17: familia del juego por partición/herencia en
  -- ambas direcciones (pg_inherits y pg_depend deptype
  -- 'P'/'S'): una partición hija contiene filas del juego y
  -- un padre particionado/heredado las expone; antes la hija
  -- no heredaba el taint (deptype 'P'/'S' no estaba en el
  -- cierre) y un trigger/privilegio sobre ella no contaba.
  with recursive fam(rel_oid) as (
    select unnest(v_game_rel_oids)
    union
    select case when e.a = fam.rel_oid then e.b else e.a end
    from fam
    join (
      select inhrelid as a, inhparent as b from pg_inherits
      union
      select objid, refobjid from pg_depend
      where classid = 'pg_catalog.pg_class'::regclass
        and refclassid = 'pg_catalog.pg_class'::regclass
        and deptype in ('P', 'S')
    ) e on e.a = fam.rel_oid or e.b = fam.rel_oid
  )
  select coalesce(array_agg(distinct c.oid), '{}'::oid[])
    into v_game_family_rel_oids
  from fam
  join pg_class c on c.oid = fam.rel_oid
  where c.relkind in ('r', 'p', 'v', 'm', 'f');

  -- Secuencias del juego: owned/identity de una columna del
  -- juego (deptype 'a'/'i') o referenciadas por el default de
  -- una columna del juego (nextval manual).
  select coalesce(array_agg(distinct s.oid), '{}'::oid[])
    into v_game_seq_oids
  from pg_class s
  join pg_namespace sn on sn.oid = s.relnamespace
  where s.relkind = 'S'
    and sn.nspname not in ('pg_catalog', 'information_schema')
    and sn.nspname not like 'pg\_temp%' escape '\'
    and sn.nspname not like 'pg\_toast%' escape '\'
    and (exists (
           select 1 from pg_depend d
           where d.classid = 'pg_catalog.pg_class'::regclass
             and d.objid = s.oid
             and d.refclassid = 'pg_catalog.pg_class'::regclass
             and d.refobjid = any (v_game_family_rel_oids)
             and d.deptype in ('a', 'i'))
         or exists (
           select 1 from pg_attrdef ad
           join pg_depend d
             on d.classid = 'pg_catalog.pg_attrdef'::regclass
            and d.objid = ad.oid
           where ad.adrelid = any (v_game_family_rel_oids)
             and d.refclassid = 'pg_catalog.pg_class'::regclass
             and d.refobjid = s.oid));

  v_tainted_fn_oids := v_known_fn_oids;
  select coalesce(array_agg(distinct c.oid), '{}'::oid[])
    into v_tainted_rel_oids
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where c.oid = any (v_game_family_rel_oids)
     or c.oid = any (v_game_seq_oids)
     or (c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
         and c.relname ilike 'ghorzun\_%' escape '\'
         and n.nspname not in ('pg_catalog', 'information_schema')
         and n.nspname not like 'pg\_temp%' escape '\'
         and n.nspname not like 'pg\_toast%' escape '\')
     -- Foreign table con nombre inocuo que apunta a una tabla
     -- del juego por sus opciones (table_name=ghorzun_*).
     or (c.relkind = 'f'
         and exists (
               select 1 from pg_foreign_table ft
               cross join unnest(coalesce(ft.ftoptions,
                                          array[]::text[]))
                 as o(opt)
               where ft.ftrelid = c.oid
                 and o.opt ilike '%ghorzun\_%' escape '\'));

  -- Roles que pueden tocar el juego de verdad: superuser, o
  -- privilegio de tabla que salta RLS (TRUNCATE/TRIGGER/
  -- REFERENCES/MAINTAIN), o SELECT/INSERT/UPDATE/DELETE de
  -- tabla o de COLUMNA (ronda 17: un grant select (pending)
  -- con BYPASSRLS/política lee esa columna igual que el de
  -- tabla; REFERENCES de columna tampoco pasa por RLS) con
  -- RLS superable (sin RLS, owner de la tabla, BYPASSRLS o
  -- política aplicable), sobre cualquier relación de la
  -- familia partición/herencia del juego, o privilegio sobre
  -- una secuencia del juego, o EXECUTE sobre una función
  -- conocida. Un owner SECURITY DEFINER que sea (o pueda SET
  -- ROLE a) uno de estos roles puede tocar el juego; si no,
  -- su cuerpo fallaría.
  select coalesce(array_agg(r.oid), '{}'::oid[])
    into v_privileged_roles
  from pg_roles r
  where r.rolsuper
     or exists (
          select 1 from pg_class gc
          where gc.oid = any (v_game_family_rel_oids)
            and (has_table_privilege(r.oid, gc.oid, 'TRUNCATE')
                 or has_table_privilege(r.oid, gc.oid, 'TRIGGER')
                 or has_table_privilege(r.oid, gc.oid,
                                        'REFERENCES')
                 or (case when current_setting(
                               'server_version_num')::integer
                             >= 170000
                       then has_table_privilege(r.oid, gc.oid,
                                                'MAINTAIN')
                       else false end)
                 or ((has_table_privilege(r.oid, gc.oid, 'SELECT')
                      or has_table_privilege(r.oid, gc.oid,
                                             'INSERT')
                      or has_table_privilege(r.oid, gc.oid,
                                             'UPDATE')
                      or has_table_privilege(r.oid, gc.oid,
                                             'DELETE')
                      or exists (
                           select 1 from pg_attribute ga
                           where ga.attrelid = gc.oid
                             and ga.attnum > 0
                             and not ga.attisdropped
                             and (has_column_privilege(
                                    r.oid, gc.oid, ga.attnum,
                                    'SELECT')
                                  or has_column_privilege(
                                       r.oid, gc.oid, ga.attnum,
                                       'INSERT')
                                  or has_column_privilege(
                                       r.oid, gc.oid, ga.attnum,
                                       'UPDATE'))))
                     and (not gc.relrowsecurity
                          or gc.relowner = r.oid
                          or r.rolbypassrls
                          or exists (
                               select 1 from pg_policy gpol
                               where gpol.polrelid = gc.oid
                                 and (0::oid = any (gpol.polroles)
                                      or exists (
                                           select 1
                                           from unnest(gpol.polroles)
                                             as pr(role_oid)
                                           where pr.role_oid = r.oid
                                              or pg_has_role(
                                                   r.oid, pr.role_oid,
                                                   'MEMBER'))))))
                 or exists (
                      select 1 from pg_attribute ga
                      where ga.attrelid = gc.oid
                        and ga.attnum > 0
                        and not ga.attisdropped
                        and has_column_privilege(
                              r.oid, gc.oid, ga.attnum,
                              'REFERENCES'))))
     or exists (
          select 1 from unnest(v_game_seq_oids) as sq(seq_oid)
          where has_sequence_privilege(r.oid, sq.seq_oid, 'USAGE')
             or has_sequence_privilege(r.oid, sq.seq_oid, 'SELECT')
             or has_sequence_privilege(r.oid, sq.seq_oid, 'UPDATE'))
     or exists (
          select 1 from unnest(v_known_fn_oids) as kf(fn_oid)
          where has_function_privilege(r.oid, kf.fn_oid,
                                       'EXECUTE'));

  -- Allowlist del tier opaco (ver cabecera del bloque).
  select coalesce(array_agg(distinct p.oid), '{}'::oid[])
    into v_allowlisted_fn_oids
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  join pg_roles o on o.oid = p.proowner
  where exists (
          select 1 from pg_depend d
          where d.classid = 'pg_catalog.pg_proc'::regclass
            and d.objid = p.oid and d.deptype = 'e')
     or exists (
          select 1 from (values
            ('auth', 'uid',
             array['supabase_auth_admin', 'postgres',
                   'supabase_admin']),
            ('auth', 'role',
             array['supabase_auth_admin', 'postgres',
                   'supabase_admin']),
            ('auth', 'jwt',
             array['supabase_auth_admin', 'postgres',
                   'supabase_admin']),
            ('auth', 'email',
             array['supabase_auth_admin', 'postgres',
                   'supabase_admin']),
            ('storage', 'foldername',
             array['supabase_storage_admin', 'postgres',
                   'supabase_admin']),
            ('storage', 'filename',
             array['supabase_storage_admin', 'postgres',
                   'supabase_admin']),
            ('storage', 'extension',
             array['supabase_storage_admin', 'postgres',
                   'supabase_admin']),
            ('storage', 'search',
             array['supabase_storage_admin', 'postgres',
                   'supabase_admin']),
            ('storage', 'get_size_by_bucket',
             array['supabase_storage_admin', 'postgres',
                   'supabase_admin']),
            ('storage', 'update_updated_at_column',
             array['supabase_storage_admin', 'postgres',
                   'supabase_admin']),
            ('realtime', 'topic',
             array['supabase_admin', 'postgres']),
            ('realtime', 'send',
             array['supabase_admin', 'postgres']),
            ('realtime', 'broadcast_changes',
             array['supabase_admin', 'postgres']),
            ('realtime', 'broadcast',
             array['supabase_admin', 'postgres']),
            ('realtime', 'check_equality',
             array['supabase_admin', 'postgres']),
            ('realtime', 'cast',
             array['supabase_admin', 'postgres']),
            ('realtime', 'equality_op',
             array['supabase_admin', 'postgres']),
            ('realtime', 'is_visible_through_filters',
             array['supabase_admin', 'postgres']),
            ('realtime', 'apply_rls',
             array['supabase_admin', 'postgres']),
            ('realtime', 'build_prepared_statement_sql',
             array['supabase_admin', 'postgres']),
            ('realtime', 'subscription_check_filters',
             array['supabase_admin', 'postgres']),
            ('realtime', 'list_changes',
             array['supabase_admin', 'postgres']),
            ('supabase_functions', 'http_request',
             array['supabase_functions_admin', 'postgres',
                   'supabase_admin']),
            ('graphql_public', 'graphql',
             array['postgres', 'supabase_admin']),
            ('vault', 'create_secret',
             array['postgres', 'supabase_admin']),
            ('vault', 'update_secret',
             array['postgres', 'supabase_admin']),
            ('pgbouncer', 'get_auth',
             array['pgbouncer', 'postgres', 'supabase_admin']),
            ('public', 'pgrst_ddl_watch',
             array['postgres', 'supabase_admin']),
            ('public', 'pgrst_drop_watch',
             array['postgres', 'supabase_admin']),
            ('public', 'rls_auto_enable',
             array['postgres', 'supabase_admin'])
          ) as a(sch, fname, owners)
          where a.sch = n.nspname and a.fname = p.proname
            and o.rolname = any (a.owners));

  -- Ronda 19: normalizar una vez cada cuerpo antes de
  -- cualquier regex del cierre (taint, opaco, alcanzabilidad
  -- y barridos directos leen nb.body/nv.body, nunca prosrc
  -- crudo). Todas las funciones (el barrido de peligrosas no
  -- filtra schema) y las vistas/matviews del universo del
  -- cierre de relaciones.
  insert into pg_temp.r19_norm_fn (fn_oid, body)
  select p.oid,
         coalesce(pg_temp.r19_strip_sql_comments(p.prosrc), '')
  from pg_proc p;
  insert into pg_temp.r19_norm_view (rel_oid, body)
  select c.oid,
         coalesce(pg_temp.r19_strip_sql_comments(
                    pg_get_viewdef(c.oid)), '')
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('v', 'm')
    and n.nspname not in ('pg_catalog', 'information_schema')
    and n.nspname not like 'pg\_temp%' escape '\'
    and n.nspname not like 'pg\_toast%' escape '\';

  v_opaque_pattern :=
    '(\mexecute\M'
    || '|\mdblink\w*\s*\('
    || '|\mquery_to_xml\s*\('
    || '|\mlo_export\s*\('
    || '|\mpg_read_(binary_)?file\s*\('
    || '|\mpg_ls_dir\s*\('
    || '|\mset\s+(local\s+)?role\M'
    || '|\mset\s+session\s+authorization\M'
    || '|\m(grant|revoke)\M'
    || '|\malter\s+(table|view|materialized\s+view|function'
    || '|procedure|sequence|policy|role|trigger'
    || '|event\s+trigger)\M'
    || '|\mcreate\s+(or\s+replace\s+)?(unlogged\s+)?'
    || '(table|view|materialized\s+view|function|procedure'
    || '|sequence|policy|role|trigger|event\s+trigger'
    || '|extension|foreign\s+table|server)\M'
    || '|\mdrop\s+(table|view|materialized\s+view|function'
    || '|procedure|sequence|policy|role|trigger'
    || '|event\s+trigger|extension)\M'
    || '|\mcopy\M[^;]*\mprogram\M'
    -- Sin ')' final en esta alternativa (corrección
    -- 2026-12-25, 2201B parentheses not balanced): cerraba
    -- el grupo exterior y el ')' del final quedaba huérfano;
    -- la forma buena es la de to_reg... de abajo.
    || '|\m(nextval|setval|currval)\s*\(\s*[^''[:space:]]'
    || '|\mset\s+(local\s+)?search_path\M'
    || '|\mset_config\s*\([^)]*(search_path|role'
    || '|session_authorization)'
    || '|U&["'']'
    || '|\mE''[^'']*\\(x[0-9a-f]|u[0-9a-f])'
    || '|\mto_reg(class|procedure|proc)\s*\(\s*[^''[:space:]]'
    || '|([[:alnum:]_$\)])\s*::\s*reg(class|procedure|proc)\M'
    || '|\mlo_(import|export)\s*\('
    || '|\mpg_logdir_ls\s*\()';

  -- Cierre transitivo de objetos que tocan el juego. Ronda
  -- 17: sin tope arbitrario de iteraciones (antes 32: una
  -- cadena función/vista más larga quedaba fuera); los
  -- conjuntos solo crecen dentro del catálogo finito y el
  -- bucle sale en el punto fijo.
  loop
    v_before := cardinality(v_tainted_fn_oids)
              + cardinality(v_tainted_rel_oids);

    select coalesce(array_agg(distinct p.oid), '{}'::oid[])
      into v_new_oids
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_language l on l.oid = p.prolang
    left join pg_temp.r19_norm_fn nb on nb.fn_oid = p.oid
    where n.nspname not in ('pg_catalog', 'information_schema')
      and n.nspname not like 'pg\_temp%' escape '\'
      and n.nspname not like 'pg\_toast%' escape '\'
      and not (p.oid = any (v_tainted_fn_oids))
      and (exists (
             select 1 from pg_depend d
             where d.classid = 'pg_catalog.pg_proc'::regclass
               and d.objid = p.oid
               and ((d.refclassid = 'pg_catalog.pg_class'::regclass
                     and d.refobjid = any (v_tainted_rel_oids))
                    or (d.refclassid
                          = 'pg_catalog.pg_proc'::regclass
                        and d.refobjid
                              = any (v_tainted_fn_oids))))
           or (l.lanname in ('sql', 'plpgsql')
               and coalesce(nb.body, '') <> ''
               and exists (
                     select 1 from (
                       select pn.nspname as sch,
                              pp.proname as objname,
                              pp.proname ilike 'ghorzun\_%'
                                escape '\' as distinctive
                       from pg_proc pp
                       join pg_namespace pn
                         on pn.oid = pp.pronamespace
                       where pp.oid = any (v_tainted_fn_oids)
                       union all
                       select cn.nspname, cc.relname,
                              cc.relname ilike 'ghorzun\_%'
                                escape '\'
                       from pg_class cc
                       join pg_namespace cn
                         on cn.oid = cc.relnamespace
                       where cc.oid = any (v_tainted_rel_oids)
                     ) o
                     -- Ronda 17: nombre quoted con mayúsculas,
                     -- guión, espacios o unicode casa escapado
                     -- (antes el regex de identificador simple
                     -- lo descartaba); sin cualificar casa si es
                     -- distintivo, si la función no fija
                     -- search_path (manda el del llamante, que el
                     -- cliente elige), si el fijado incluye el
                     -- schema o es complejo ($user/pg_temp/
                     -- quoted/unicode: conservador), o si el
                     -- cuerpo cambia el search_path.
                     where position(lower(o.objname)
                                    in lower(coalesce(nb.body, ''))) > 0
                       and (lower(coalesce(nb.body, '')) ~
                              ('(^|[^[:alnum:]_$\"])(' || (case when o.sch ~ '^[[:alpha:]_][[:alnum:]_$]*$' and o.sch = lower(o.sch) then regexp_replace(lower(o.sch), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '|' else '' end || '"' || regexp_replace(lower(replace(o.sch, '"', '""')), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '"') || ')[[:space:]]*\.[[:space:]]*(' || (case when o.objname ~ '^[[:alpha:]_][[:alnum:]_$]*$' and o.objname = lower(o.objname) then regexp_replace(lower(o.objname), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '|' else '' end || '"' || regexp_replace(lower(replace(o.objname, '"', '""')), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '"') || ')([^[:alnum:]_$]|$)')
                            or ((o.distinctive
                                 or not exists (
                                      select 1 from unnest(coalesce(
                                             p.proconfig,
                                             '{}'::text[]))
                                        as cfg(entry)
                                      where cfg.entry
                                              like 'search_path=%')
                                 or exists (
                                      select 1 from unnest(coalesce(
                                             p.proconfig,
                                             '{}'::text[]))
                                        as cfg(entry)
                                      where cfg.entry
                                              like 'search_path=%'
                                        and (position(lower(o.sch)
                                                      in lower(cfg.entry)) > 0
                                             or cfg.entry ~ '(\$user|pg_temp|\"|[^a-z0-9_=,[:space:]_])'))
                                 or lower(coalesce(nb.body, '')) ~ '\mset\s+(local\s+)?search_path\M'
                                 or lower(coalesce(nb.body, '')) ~ '\mset_config\s*\([^)]*search_path')
                                and lower(coalesce(nb.body, '')) ~
                                  ('(^|[^[:alnum:]_$.])(' || (case when o.objname ~ '^[[:alpha:]_][[:alnum:]_$]*$' and o.objname = lower(o.objname) then regexp_replace(lower(o.objname), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '|' else '' end || '"' || regexp_replace(lower(replace(o.objname, '"', '""')), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '"') || ')([^[:alnum:]_$]|$)'))))));
    v_tainted_fn_oids := v_tainted_fn_oids || v_new_oids;

    select coalesce(array_agg(distinct c.oid), '{}'::oid[])
      into v_new_oids
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    left join pg_temp.r19_norm_view nv on nv.rel_oid = c.oid
    where c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
      and n.nspname not in ('pg_catalog', 'information_schema')
      and n.nspname not like 'pg\_temp%' escape '\'
      and n.nspname not like 'pg\_toast%' escape '\'
      and not (c.oid = any (v_tainted_rel_oids))
      and (exists (
             select 1 from pg_rewrite rw
             join pg_depend d
               on d.classid = 'pg_catalog.pg_rewrite'::regclass
              and d.objid = rw.oid
             where rw.ev_class = c.oid
               and ((d.refclassid = 'pg_catalog.pg_class'::regclass
                     and d.refobjid = any (v_tainted_rel_oids))
                    or (d.refclassid
                          = 'pg_catalog.pg_proc'::regclass
                        and d.refobjid
                              = any (v_tainted_fn_oids))))
           or exists (
             select 1 from pg_depend d
             where d.classid = 'pg_catalog.pg_class'::regclass
               and d.objid = c.oid
               and d.refclassid = 'pg_catalog.pg_class'::regclass
               and d.refobjid = any (v_tainted_rel_oids)
               and d.deptype in ('a', 'i', 'n', 'P', 'S'))
           -- Ronda 17: partición/herencia en ambas direcciones
           -- (la hija depende del padre con deptype 'P'/'S' y
           -- el padre expone las filas de la hija).
           or exists (
             select 1 from pg_inherits i
             where (i.inhrelid = c.oid
                    and i.inhparent = any (v_tainted_rel_oids))
                or (i.inhparent = c.oid
                    and i.inhrelid = any (v_tainted_rel_oids)))
           or exists (
             select 1 from pg_depend d
             where d.classid = 'pg_catalog.pg_class'::regclass
               and d.refclassid = 'pg_catalog.pg_class'::regclass
               and d.deptype in ('P', 'S')
               and ((d.objid = c.oid
                     and d.refobjid = any (v_tainted_rel_oids))
                    or (d.refobjid = c.oid
                        and d.objid = any (v_tainted_rel_oids))))
           or (c.relkind in ('v', 'm')
               and exists (
                     select 1 from (
                       select pn.nspname as sch,
                              pp.proname as objname,
                              pp.proname ilike 'ghorzun\_%'
                                escape '\' as distinctive
                       from pg_proc pp
                       join pg_namespace pn
                         on pn.oid = pp.pronamespace
                       where pp.oid = any (v_tainted_fn_oids)
                       union all
                       select cn.nspname, cc.relname,
                              cc.relname ilike 'ghorzun\_%'
                                escape '\'
                       from pg_class cc
                       join pg_namespace cn
                         on cn.oid = cc.relnamespace
                       where cc.oid = any (v_tainted_rel_oids)
                     ) o
                     where position(lower(o.objname)
                                    in lower(coalesce(nv.body, '')))
                             > 0
                       and (lower(coalesce(nv.body, '')) ~
                              ('(^|[^[:alnum:]_$\"])(' || (case when o.sch ~ '^[[:alpha:]_][[:alnum:]_$]*$' and o.sch = lower(o.sch) then regexp_replace(lower(o.sch), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '|' else '' end || '"' || regexp_replace(lower(replace(o.sch, '"', '""')), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '"') || ')[[:space:]]*\.[[:space:]]*(' || (case when o.objname ~ '^[[:alpha:]_][[:alnum:]_$]*$' and o.objname = lower(o.objname) then regexp_replace(lower(o.objname), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '|' else '' end || '"' || regexp_replace(lower(replace(o.objname, '"', '""')), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '"') || ')([^[:alnum:]_$]|$)')
                            or ((o.distinctive
                                 or o.sch = 'public'
                                 or position(lower(o.sch) in
                                      lower(current_setting(
                                              'search_path'))) > 0)
                                and lower(coalesce(nv.body, '')) ~
                                  ('(^|[^[:alnum:]_$.])(' || (case when o.objname ~ '^[[:alpha:]_][[:alnum:]_$]*$' and o.objname = lower(o.objname) then regexp_replace(lower(o.objname), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '|' else '' end || '"' || regexp_replace(lower(replace(o.objname, '"', '""')), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '"') || ')([^[:alnum:]_$]|$)'))))));
    v_tainted_rel_oids := v_tainted_rel_oids || v_new_oids;

    exit when cardinality(v_tainted_fn_oids)
            + cardinality(v_tainted_rel_oids) = v_before;
  end loop;


  -- =================================================================
  -- Ronda 17: cierre de alcanzabilidad desde el cliente.
  -- Funciones peligrosas: conocidas, tainted SECURITY DEFINER
  -- con owner capaz de tocar el juego (columna/partición
  -- incluidos vía v_privileged_roles) y opacas SECURITY
  -- DEFINER con owner capaz, salvo allowlist (solo opaco: una
  -- tainted allowlisted sigue siendo peligrosa). Agregados
  -- cuya función de soporte es peligrosa también.
  -- =================================================================
  select coalesce(array_agg(distinct p.oid), '{}'::oid[])
    into v_danger_fn_oids
  from pg_proc p
  join pg_language l on l.oid = p.prolang
  left join pg_temp.r19_norm_fn nb on nb.fn_oid = p.oid
  where p.oid = any (v_known_fn_oids)
     or ((p.oid = any (v_tainted_fn_oids)
          or ((l.lanname not in ('sql', 'plpgsql')
               or coalesce(nb.body, '') ~* v_opaque_pattern)
              and not (p.oid = any (v_allowlisted_fn_oids))))
         and p.prosecdef
         and exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(p.proowner, pr.role_oid, 'MEMBER')));
  select coalesce(array_agg(distinct p.oid), '{}'::oid[])
    into v_new_oids
  from pg_proc p
  join pg_aggregate a on a.aggfnoid = p.oid
  where not (p.oid = any (v_danger_fn_oids))
    and (a.aggtransfn = any (v_danger_fn_oids)
         or a.aggfinalfn = any (v_danger_fn_oids)
         or a.aggcombinefn = any (v_danger_fn_oids)
         or a.aggserialfn = any (v_danger_fn_oids)
         or a.aggdeserialfn = any (v_danger_fn_oids)
         or a.aggmtransfn = any (v_danger_fn_oids)
         or a.aggminvtransfn = any (v_danger_fn_oids)
         or a.aggmfinalfn = any (v_danger_fn_oids));
  v_danger_fn_oids := v_danger_fn_oids || v_new_oids;

  select exists (
           select 1 from unnest(v_client_roles) as cr(role_oid)
           join unnest(v_privileged_roles) as pr(role_oid)
             on pg_has_role(cr.role_oid, pr.role_oid, 'MEMBER'))
    into v_client_privileged;

  -- Entradas función: ejecutables por el cliente y funciones
  -- invocables sin EXECUTE directo vía operador/cast/tipo con
  -- USAGE de schema para el cliente (cast siempre).
  select coalesce(array_agg(distinct p.oid), '{}'::oid[])
    into v_reach_fn_oids
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname not in ('pg_catalog', 'information_schema')
        and n.nspname not like 'pg\_temp%' escape '\'
        and n.nspname not like 'pg\_toast%' escape '\'
    and not (p.oid = any (v_known_fn_oids))
    and p.prorettype not in (
            select t.oid from pg_type t
            join pg_namespace tn on tn.oid = t.typnamespace
            where tn.nspname = 'pg_catalog'
              and t.typname in ('trigger', 'event_trigger'))
    and (exists (
           select 1 from unnest(v_client_roles) as cr(role_oid)
           where has_function_privilege(cr.role_oid, p.oid,
                                        'EXECUTE'))
         or exists (
              select 1 from pg_operator o
              join pg_namespace onsp on onsp.oid = o.oprnamespace
              where p.oid in (o.oprcode, o.oprrest, o.oprjoin)
                and exists (
                      select 1 from unnest(v_client_roles)
                        as cr(role_oid)
                      where has_schema_privilege(cr.role_oid,
                                                 onsp.oid,
                                                 'USAGE')))
         or exists (
              select 1 from pg_cast ca where ca.castfunc = p.oid)
         or exists (
              select 1 from pg_type t
              join pg_namespace tnsp on tnsp.oid = t.typnamespace
              where p.oid in (t.typinput, t.typoutput,
                              t.typreceive, t.typsend, t.typmodin,
                              t.typmodout, t.typanalyze)
                and exists (
                      select 1 from unnest(v_client_roles)
                        as cr(role_oid)
                      where has_schema_privilege(cr.role_oid,
                                                 tnsp.oid,
                                                 'USAGE'))));
  select coalesce(array_agg(distinct p.oid), '{}'::oid[])
    into v_reach_priv_fn_oids
  from pg_proc p
  where p.oid = any (v_reach_fn_oids)
    and ((p.prosecdef and exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(p.proowner, pr.role_oid, 'MEMBER')))
         or (not p.prosecdef and v_client_privileged));

  -- Entradas relación: legibles/escribibles por el cliente
  -- (tabla o columna; secuencia USAGE/SELECT) más
  -- auth/storage/realtime, que el cliente dispara por
  -- signup/subida/mensaje aunque no tenga privilegio directo
  -- (contexto privilegiado conservador, como el barrido de
  -- triggers ronda 16).
  select coalesce(array_agg(distinct c.oid), '{}'::oid[])
    into v_reach_rel_read_oids
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
    and n.nspname not in ('pg_catalog', 'information_schema')
        and n.nspname not like 'pg\_temp%' escape '\'
        and n.nspname not like 'pg\_toast%' escape '\'
    and ((n.nspname in ('auth', 'storage', 'realtime')
          and c.relkind <> 'S')
         or (c.relkind = 'S'
             and exists (
                   select 1 from unnest(v_client_roles)
                     as cr(role_oid)
                   where has_sequence_privilege(cr.role_oid,
                                                c.oid, 'USAGE')
                      or has_sequence_privilege(cr.role_oid,
                                                c.oid,
                                                'SELECT')))
         or (c.relkind <> 'S'
             and (exists (
                    select 1 from unnest(v_client_roles)
                      as cr(role_oid)
                    where has_table_privilege(cr.role_oid, c.oid,
                                              'SELECT'))
                  or exists (
                       select 1 from pg_attribute a
                       cross join unnest(v_client_roles)
                         as cr(role_oid)
                       where a.attrelid = c.oid
                         and a.attnum > 0 and not a.attisdropped
                         and has_column_privilege(cr.role_oid,
                                                  c.oid, a.attname,
                                                  'SELECT')))));
  select coalesce(array_agg(distinct c.oid), '{}'::oid[])
    into v_reach_rel_write_oids
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p', 'v', 'f')
    and n.nspname not in ('pg_catalog', 'information_schema')
        and n.nspname not like 'pg\_temp%' escape '\'
        and n.nspname not like 'pg\_toast%' escape '\'
    and ((n.nspname in ('auth', 'storage', 'realtime'))
         or exists (
              select 1 from unnest(v_client_roles) as cr(role_oid)
              where has_table_privilege(cr.role_oid, c.oid,
                                        'INSERT')
                 or has_table_privilege(cr.role_oid, c.oid,
                                        'UPDATE')
                 or has_table_privilege(cr.role_oid, c.oid,
                                        'DELETE')
                 or has_table_privilege(cr.role_oid, c.oid,
                                        'TRUNCATE'))
         or exists (
              select 1 from pg_attribute a
              cross join unnest(v_client_roles) as cr(role_oid)
              where a.attrelid = c.oid
                and a.attnum > 0 and not a.attisdropped
                and (has_column_privilege(cr.role_oid, c.oid,
                                          a.attname, 'INSERT')
                     or has_column_privilege(cr.role_oid, c.oid,
                                             a.attname,
                                             'UPDATE'))));
  select coalesce(array_agg(distinct c.oid), '{}'::oid[])
    into v_reach_rel_read_priv_oids
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where c.oid = any (v_reach_rel_read_oids)
    and (v_client_privileged
         or n.nspname in ('auth', 'storage', 'realtime'));
  select coalesce(array_agg(distinct c.oid), '{}'::oid[])
    into v_reach_rel_write_priv_oids
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where c.oid = any (v_reach_rel_write_oids)
    and (v_client_privileged
         or n.nspname in ('auth', 'storage', 'realtime'));

  -- Punto fijo sin tope arbitrario: cada conjunto solo crece
  -- dentro del catálogo finito. Función alcanzable expande a
  -- funciones llamadas (pg_depend, soporte de agregado,
  -- contenedor operador/cast/tipo y llamada en el cuerpo con
  -- nombre quoted/unicode/guión y search_path del llamante) y
  -- a relaciones leídas/escritas; relación alcanzable expande
  -- a trigger/regla/política/expresión/vista/familia. El
  -- contexto privilegiado: definer lo fija su owner, invoker
  -- hereda llamante/escritor, vista/regla su owner salvo
  -- security_invoker.
  loop
    v_before := cardinality(v_reach_fn_oids)
              + cardinality(v_reach_priv_fn_oids)
              + cardinality(v_reach_rel_read_oids)
              + cardinality(v_reach_rel_read_priv_oids)
              + cardinality(v_reach_rel_write_oids)
              + cardinality(v_reach_rel_write_priv_oids);
    select coalesce(array_agg(distinct x.oid), '{}'::oid[])
      into v_frontier_fn_oids
    from (select unnest(v_reach_fn_oids) as oid
          except select unnest(v_processed_fn_oids)) x;
    select coalesce(array_agg(distinct x.oid), '{}'::oid[])
      into v_frontier_priv_fn_oids
    from (select unnest(v_reach_priv_fn_oids) as oid
          except select unnest(v_processed_priv_fn_oids)) x;
    v_processed_fn_oids := v_processed_fn_oids
                           || v_frontier_fn_oids;
    v_processed_priv_fn_oids := v_processed_priv_fn_oids
                                || v_frontier_priv_fn_oids;

    -- Función -> función.
    with src as (
      select p.oid as src_oid, coalesce(nb.body, '') as prosrc,
             lower(coalesce(nb.body, '')) as body_lower,
             p.proconfig, p.prolang,
             false as priv
      from pg_proc p
      left join pg_temp.r19_norm_fn nb on nb.fn_oid = p.oid
      where p.oid = any (v_frontier_fn_oids)
      union all
      select p.oid, coalesce(nb.body, ''),
             lower(coalesce(nb.body, '')),
             p.proconfig, p.prolang, true
      from pg_proc p
      left join pg_temp.r19_norm_fn nb on nb.fn_oid = p.oid
      where p.oid = any (v_frontier_priv_fn_oids)
    ),
    edges as (
      select d.refobjid as oid,
             case when tp.prosecdef then exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(tp.proowner, pr.role_oid, 'MEMBER'))
                  else src.priv end as priv
      from src
      join pg_depend d
        on d.classid = 'pg_catalog.pg_proc'::regclass
       and d.objid = src.src_oid
       and d.refclassid = 'pg_catalog.pg_proc'::regclass
      join pg_proc tp on tp.oid = d.refobjid
      join pg_namespace tn on tn.oid = tp.pronamespace
      where tn.nspname not in ('pg_catalog', 'information_schema')
        and tn.nspname not like 'pg\_temp%' escape '\'
        and tn.nspname not like 'pg\_toast%' escape '\'
        and tp.oid <> src.src_oid
        and tp.prorettype not in (
            select t.oid from pg_type t
            join pg_namespace tn on tn.oid = t.typnamespace
            where tn.nspname = 'pg_catalog'
              and t.typname in ('trigger', 'event_trigger'))
      union all
      select sup.oid,
             case when sup.prosecdef then exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(sup.proowner, pr.role_oid, 'MEMBER'))
                  else src.priv end
      from src
      join pg_aggregate a on a.aggfnoid = src.src_oid
      join pg_proc sup
        on sup.oid in (a.aggtransfn, a.aggfinalfn,
                       a.aggcombinefn, a.aggserialfn,
                       a.aggdeserialfn, a.aggmtransfn,
                       a.aggminvtransfn, a.aggmfinalfn)
      join pg_namespace sn2 on sn2.oid = sup.pronamespace
      where sn2.nspname not in ('pg_catalog', 'information_schema')
        and sn2.nspname not like 'pg\_temp%' escape '\'
        and sn2.nspname not like 'pg\_toast%' escape '\'
      union all
      select fp.oid,
             case when fp.prosecdef then exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(fp.proowner, pr.role_oid, 'MEMBER'))
                  else src.priv end
      from src
      join pg_depend d
        on d.classid = 'pg_catalog.pg_proc'::regclass
       and d.objid = src.src_oid
       and d.refclassid in ('pg_catalog.pg_operator'::regclass,
                            'pg_catalog.pg_cast'::regclass,
                            'pg_catalog.pg_type'::regclass)
      left join pg_operator o
        on d.refclassid = 'pg_catalog.pg_operator'::regclass
       and o.oid = d.refobjid
      left join pg_cast ca
        on d.refclassid = 'pg_catalog.pg_cast'::regclass
       and ca.oid = d.refobjid
      left join pg_type t
        on d.refclassid = 'pg_catalog.pg_type'::regclass
       and t.oid = d.refobjid
      join pg_proc fp
        on fp.oid in (o.oprcode, o.oprrest, o.oprjoin,
                      ca.castfunc, t.typinput, t.typoutput,
                      t.typreceive, t.typsend, t.typmodin,
                      t.typmodout, t.typanalyze)
      join pg_namespace fnn on fnn.oid = fp.pronamespace
      where fnn.nspname not in ('pg_catalog', 'information_schema')
        and fnn.nspname not like 'pg\_temp%' escape '\'
        and fnn.nspname not like 'pg\_toast%' escape '\'
        and fp.oid <> src.src_oid
      union all
      select tp.oid,
             case when tp.prosecdef then exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(tp.proowner, pr.role_oid, 'MEMBER'))
                  else src.priv end
      from src
      join pg_language sl
        on sl.oid = src.prolang
       and sl.lanname in ('sql', 'plpgsql')
      join pg_proc tp on tp.oid <> src.src_oid
      join pg_namespace tn on tn.oid = tp.pronamespace
      where tn.nspname not in ('pg_catalog', 'information_schema')
        and tn.nspname not like 'pg\_temp%' escape '\'
        and tn.nspname not like 'pg\_toast%' escape '\'
        and tp.prorettype not in (
            select t.oid from pg_type t
            join pg_namespace tn on tn.oid = t.typnamespace
            where tn.nspname = 'pg_catalog'
              and t.typname in ('trigger', 'event_trigger'))
        and coalesce(src.prosrc, '') <> ''
        and position(lower(tp.proname) in src.body_lower) > 0
        and (src.body_lower ~ ('(^|[^[:alnum:]_$\"])(' || (case when tn.nspname ~ '^[[:alpha:]_][[:alnum:]_$]*$' and tn.nspname = lower(tn.nspname) then regexp_replace(lower(tn.nspname), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '|' else '' end || '"' || regexp_replace(lower(replace(tn.nspname, '"', '""')), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '"') || ')[[:space:]]*\.[[:space:]]*(' || (case when tp.proname ~ '^[[:alpha:]_][[:alnum:]_$]*$' and tp.proname = lower(tp.proname) then regexp_replace(lower(tp.proname), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '|' else '' end || '"' || regexp_replace(lower(replace(tp.proname, '"', '""')), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '"') || ')[[:space:]]*\(')
             or ((tp.proname ilike 'ghorzun\_%' escape '\' or not exists (select 1 from unnest(coalesce(src.proconfig, '{}'::text[])) as cfg(entry) where cfg.entry like 'search_path=%') or exists (select 1 from unnest(coalesce(src.proconfig, '{}'::text[])) as cfg(entry) where cfg.entry like 'search_path=%' and (position(lower(tn.nspname) in lower(cfg.entry)) > 0 or cfg.entry ~ '(\$user|pg_temp|\"|[^a-z0-9_=,[:space:]_])')) or src.body_lower ~ '\mset\s+(local\s+)?search_path\M' or src.body_lower ~ '\mset_config\s*\([^)]*search_path')
                 and src.body_lower ~ ('(^|[^[:alnum:]_$.])(' || (case when tp.proname ~ '^[[:alpha:]_][[:alnum:]_$]*$' and tp.proname = lower(tp.proname) then regexp_replace(lower(tp.proname), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '|' else '' end || '"' || regexp_replace(lower(replace(tp.proname, '"', '""')), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '"') || ')[[:space:]]*\(')))
    )
    select coalesce(array_agg(distinct e.oid) filter (
                      where not (e.oid = any (v_reach_fn_oids))),
                    '{}'::oid[]),
           coalesce(array_agg(distinct e.oid) filter (
                      where e.priv
                        and not (e.oid
                                 = any (v_reach_priv_fn_oids))),
                    '{}'::oid[])
      into v_new_oids, v_new_priv_oids
    from (select oid, bool_or(priv) as priv
          from edges group by oid) e;
    v_reach_fn_oids := v_reach_fn_oids || v_new_oids;
    v_reach_priv_fn_oids := v_reach_priv_fn_oids
                            || v_new_priv_oids;

    -- Función -> relación leída.
    with src as (
      select p.oid as src_oid, coalesce(nb.body, '') as prosrc,
             lower(coalesce(nb.body, '')) as body_lower,
             p.proconfig, p.prolang,
             false as priv
      from pg_proc p
      left join pg_temp.r19_norm_fn nb on nb.fn_oid = p.oid
      where p.oid = any (v_frontier_fn_oids)
      union all
      select p.oid, coalesce(nb.body, ''),
             lower(coalesce(nb.body, '')),
             p.proconfig, p.prolang, true
      from pg_proc p
      left join pg_temp.r19_norm_fn nb on nb.fn_oid = p.oid
      where p.oid = any (v_frontier_priv_fn_oids)
    ),
    edges as (
      select d.refobjid as oid,
             src.priv or (c.relkind in ('v', 'm') and exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(c.relowner, pr.role_oid, 'MEMBER')) and not exists (select 1 from unnest(coalesce(c.reloptions, array[]::text[])) as o(opt) where o.opt ~* '^security_invoker=(true|yes|on|1)$')) as priv
      from src
      join pg_depend d
        on d.classid = 'pg_catalog.pg_proc'::regclass
       and d.objid = src.src_oid
       and d.refclassid = 'pg_catalog.pg_class'::regclass
      join pg_class c on c.oid = d.refobjid
      join pg_namespace cn on cn.oid = c.relnamespace
      where c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
        and cn.nspname not in ('pg_catalog', 'information_schema')
        and cn.nspname not like 'pg\_temp%' escape '\'
        and cn.nspname not like 'pg\_toast%' escape '\'
      union all
      select c.oid, src.priv or (c.relkind in ('v', 'm') and exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(c.relowner, pr.role_oid, 'MEMBER')) and not exists (select 1 from unnest(coalesce(c.reloptions, array[]::text[])) as o(opt) where o.opt ~* '^security_invoker=(true|yes|on|1)$'))
      from src
      join pg_language sl
        on sl.oid = src.prolang
       and sl.lanname in ('sql', 'plpgsql')
      join pg_class c
        on c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
      join pg_namespace cn on cn.oid = c.relnamespace
      where cn.nspname not in ('pg_catalog', 'information_schema')
        and cn.nspname not like 'pg\_temp%' escape '\'
        and cn.nspname not like 'pg\_toast%' escape '\'
        and coalesce(src.prosrc, '') <> ''
        and position(lower(c.relname) in src.body_lower) > 0
        and (src.body_lower ~ ('(^|[^[:alnum:]_$\"])(' || (case when cn.nspname ~ '^[[:alpha:]_][[:alnum:]_$]*$' and cn.nspname = lower(cn.nspname) then regexp_replace(lower(cn.nspname), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '|' else '' end || '"' || regexp_replace(lower(replace(cn.nspname, '"', '""')), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '"') || ')[[:space:]]*\.[[:space:]]*(' || (case when c.relname ~ '^[[:alpha:]_][[:alnum:]_$]*$' and c.relname = lower(c.relname) then regexp_replace(lower(c.relname), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '|' else '' end || '"' || regexp_replace(lower(replace(c.relname, '"', '""')), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '"') || ')([^[:alnum:]_$]|$)')
             or ((c.relname ilike 'ghorzun\_%' escape '\' or not exists (select 1 from unnest(coalesce(src.proconfig, '{}'::text[])) as cfg(entry) where cfg.entry like 'search_path=%') or exists (select 1 from unnest(coalesce(src.proconfig, '{}'::text[])) as cfg(entry) where cfg.entry like 'search_path=%' and (position(lower(cn.nspname) in lower(cfg.entry)) > 0 or cfg.entry ~ '(\$user|pg_temp|\"|[^a-z0-9_=,[:space:]_])')) or src.body_lower ~ '\mset\s+(local\s+)?search_path\M' or src.body_lower ~ '\mset_config\s*\([^)]*search_path')
                 and src.body_lower ~ ('(^|[^[:alnum:]_$.])(' || (case when c.relname ~ '^[[:alpha:]_][[:alnum:]_$]*$' and c.relname = lower(c.relname) then regexp_replace(lower(c.relname), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '|' else '' end || '"' || regexp_replace(lower(replace(c.relname, '"', '""')), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '"') || ')([^[:alnum:]_$]|$)')))
    )
    select coalesce(array_agg(distinct e.oid) filter (
                      where not (e.oid
                                 = any (v_reach_rel_read_oids))),
                    '{}'::oid[]),
           coalesce(array_agg(distinct e.oid) filter (
                      where e.priv
                        and not (e.oid = any (
                                   v_reach_rel_read_priv_oids))),
                    '{}'::oid[])
      into v_new_oids, v_new_priv_oids
    from (select oid, bool_or(priv) as priv
          from edges group by oid) e;
    v_reach_rel_read_oids := v_reach_rel_read_oids || v_new_oids;
    v_reach_rel_read_priv_oids := v_reach_rel_read_priv_oids
                                  || v_new_priv_oids;

    -- Función -> relación escrita (destino de
    -- insert/update/delete/merge/truncate/copy en el cuerpo,
    -- también dentro de SQL dinámico literal).
    with src as (
      select p.oid as src_oid, coalesce(nb.body, '') as prosrc,
             lower(coalesce(nb.body, '')) as body_lower,
             p.proconfig, p.prolang,
             false as priv
      from pg_proc p
      left join pg_temp.r19_norm_fn nb on nb.fn_oid = p.oid
      where p.oid = any (v_frontier_fn_oids)
      union all
      select p.oid, coalesce(nb.body, ''),
             lower(coalesce(nb.body, '')),
             p.proconfig, p.prolang, true
      from pg_proc p
      left join pg_temp.r19_norm_fn nb on nb.fn_oid = p.oid
      where p.oid = any (v_frontier_priv_fn_oids)
    ),
    edges as (
      select c.oid as oid,
             src.priv or (c.relkind in ('v', 'm') and exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(c.relowner, pr.role_oid, 'MEMBER')) and not exists (select 1 from unnest(coalesce(c.reloptions, array[]::text[])) as o(opt) where o.opt ~* '^security_invoker=(true|yes|on|1)$')) as priv
      from src
      join pg_language sl
        on sl.oid = src.prolang
       and sl.lanname in ('sql', 'plpgsql')
      join pg_class c on c.relkind in ('r', 'p', 'v', 'f')
      join pg_namespace cn on cn.oid = c.relnamespace
      where cn.nspname not in ('pg_catalog', 'information_schema')
        and cn.nspname not like 'pg\_temp%' escape '\'
        and cn.nspname not like 'pg\_toast%' escape '\'
        and coalesce(src.prosrc, '') <> ''
        and position(lower(c.relname) in src.body_lower) > 0
        and (src.body_lower ~ ('\m(insert\s+into|update|delete\s+from|merge\s+into|truncate(\s+table)?|copy)\s+(only\s+)?(' || (case when cn.nspname ~ '^[[:alpha:]_][[:alnum:]_$]*$' and cn.nspname = lower(cn.nspname) then regexp_replace(lower(cn.nspname), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '|' else '' end || '"' || regexp_replace(lower(replace(cn.nspname, '"', '""')), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '"') || ')[[:space:]]*\.[[:space:]]*(' || (case when c.relname ~ '^[[:alpha:]_][[:alnum:]_$]*$' and c.relname = lower(c.relname) then regexp_replace(lower(c.relname), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '|' else '' end || '"' || regexp_replace(lower(replace(c.relname, '"', '""')), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '"') || ')([^[:alnum:]_$]|$)')
             or ((c.relname ilike 'ghorzun\_%' escape '\' or not exists (select 1 from unnest(coalesce(src.proconfig, '{}'::text[])) as cfg(entry) where cfg.entry like 'search_path=%') or exists (select 1 from unnest(coalesce(src.proconfig, '{}'::text[])) as cfg(entry) where cfg.entry like 'search_path=%' and (position(lower(cn.nspname) in lower(cfg.entry)) > 0 or cfg.entry ~ '(\$user|pg_temp|\"|[^a-z0-9_=,[:space:]_])')) or src.body_lower ~ '\mset\s+(local\s+)?search_path\M' or src.body_lower ~ '\mset_config\s*\([^)]*search_path')
                 and src.body_lower ~ ('\m(insert\s+into|update|delete\s+from|merge\s+into|truncate(\s+table)?|copy)\s+(only\s+)?(' || (case when c.relname ~ '^[[:alpha:]_][[:alnum:]_$]*$' and c.relname = lower(c.relname) then regexp_replace(lower(c.relname), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '|' else '' end || '"' || regexp_replace(lower(replace(c.relname, '"', '""')), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '"') || ')([^[:alnum:]_$]|$)')))
    )
    select coalesce(array_agg(distinct e.oid) filter (
                      where not (e.oid
                                 = any (v_reach_rel_write_oids))),
                    '{}'::oid[]),
           coalesce(array_agg(distinct e.oid) filter (
                      where e.priv
                        and not (e.oid = any (
                                   v_reach_rel_write_priv_oids))),
                    '{}'::oid[])
      into v_new_oids, v_new_priv_oids
    from (select oid, bool_or(priv) as priv
          from edges group by oid) e;
    v_reach_rel_write_oids := v_reach_rel_write_oids
                              || v_new_oids;
    v_reach_rel_write_priv_oids := v_reach_rel_write_priv_oids
                                   || v_new_priv_oids;

    -- Relación alcanzable -> función evaluada al leer/escribir:
    -- trigger, default/check/generated/índice (incluida la
    -- función de soporte de opclass del índice), política
    -- aplicable al cliente/escritor definer/rol privilegiado
    -- y regla/vista.
    with edges as (
      select t.tgfoid as oid,
             case when p.prosecdef then exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(p.proowner, pr.role_oid, 'MEMBER'))
                  else t.tgrelid
                       = any (v_reach_rel_write_priv_oids)
             end as priv
      from pg_trigger t
      join pg_proc p on p.oid = t.tgfoid
      join pg_namespace fnn on fnn.oid = p.pronamespace
      where t.tgrelid = any (v_reach_rel_write_oids)
        and t.tgenabled <> 'D'
        and fnn.nspname not in ('pg_catalog', 'information_schema')
        and fnn.nspname not like 'pg\_temp%' escape '\'
        and fnn.nspname not like 'pg\_toast%' escape '\'
      union all
      select fp.oid,
             case when fp.prosecdef then exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(fp.proowner, pr.role_oid, 'MEMBER'))
                  else x.src_oid
                       = any (v_reach_rel_write_priv_oids)
             end
      from (
        select ad.adrelid as src_oid, ad.oid as expr_oid,
               'pg_catalog.pg_attrdef'::regclass as expr_class
        from pg_attrdef ad
        where ad.adrelid = any (v_reach_rel_write_oids)
        union all
        select con.conrelid, con.oid,
               'pg_catalog.pg_constraint'::regclass
        from pg_constraint con
        where con.conrelid = any (v_reach_rel_write_oids)
          and con.contype in ('c', 'x')
        union all
        select ix.indrelid, ix.indexrelid,
               'pg_catalog.pg_class'::regclass
        from pg_index ix
        where ix.indrelid = any (v_reach_rel_write_oids)
      ) x
      join pg_depend d
        on d.classid = x.expr_class and d.objid = x.expr_oid
       and d.refclassid in ('pg_catalog.pg_proc'::regclass,
                            'pg_catalog.pg_operator'::regclass,
                            'pg_catalog.pg_cast'::regclass,
                            'pg_catalog.pg_type'::regclass)
      left join pg_operator o
        on d.refclassid = 'pg_catalog.pg_operator'::regclass
       and o.oid = d.refobjid
      left join pg_cast ca
        on d.refclassid = 'pg_catalog.pg_cast'::regclass
       and ca.oid = d.refobjid
      left join pg_type t
        on d.refclassid = 'pg_catalog.pg_type'::regclass
       and t.oid = d.refobjid
      join pg_proc fp
        on (d.refclassid = 'pg_catalog.pg_proc'::regclass
            and fp.oid = d.refobjid)
        or fp.oid in (o.oprcode, o.oprrest, o.oprjoin,
                      ca.castfunc, t.typinput, t.typoutput,
                      t.typreceive, t.typsend, t.typmodin,
                      t.typmodout, t.typanalyze)
      join pg_namespace fnn on fnn.oid = fp.pronamespace
      where fnn.nspname not in ('pg_catalog', 'information_schema')
        and fnn.nspname not like 'pg\_temp%' escape '\'
        and fnn.nspname not like 'pg\_toast%' escape '\'
      union all
      select ap.amproc,
             case when fp.prosecdef then exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(fp.proowner, pr.role_oid, 'MEMBER'))
                  else ix.indrelid
                       = any (v_reach_rel_write_priv_oids)
             end
      from pg_index ix
      join pg_opclass oc
        on oc.oid = any (string_to_array(ix.indclass::text, ' ')
                           ::oid[])
      join pg_amproc ap on ap.amprocfamily = oc.opcfamily
      join pg_proc fp on fp.oid = ap.amproc
      join pg_namespace fnn on fnn.oid = fp.pronamespace
      where ix.indrelid = any (v_reach_rel_write_oids)
        and fnn.nspname not in ('pg_catalog', 'information_schema')
        and fnn.nspname not like 'pg\_temp%' escape '\'
        and fnn.nspname not like 'pg\_toast%' escape '\'
      union all
      -- Check de dominio y entrada/salida del tipo de columna
      -- (también tipo base del dominio), evaluados al
      -- escribir/leer la relación alcanzable.
      select fp.oid,
             case when fp.prosecdef then exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(fp.proowner, pr.role_oid, 'MEMBER'))
                  else a.attrelid
                       = any (v_reach_rel_write_priv_oids)
             end
      from pg_attribute a
      join pg_constraint con
        on con.contypid = a.atttypid and con.contype = 'c'
      join pg_depend d
        on d.classid = 'pg_catalog.pg_constraint'::regclass
       and d.objid = con.oid
       and d.refclassid in ('pg_catalog.pg_proc'::regclass,
                            'pg_catalog.pg_operator'::regclass,
                            'pg_catalog.pg_cast'::regclass,
                            'pg_catalog.pg_type'::regclass)
      left join pg_operator o
        on d.refclassid = 'pg_catalog.pg_operator'::regclass
       and o.oid = d.refobjid
      left join pg_cast ca
        on d.refclassid = 'pg_catalog.pg_cast'::regclass
       and ca.oid = d.refobjid
      left join pg_type t
        on d.refclassid = 'pg_catalog.pg_type'::regclass
       and t.oid = d.refobjid
      join pg_proc fp
        on (d.refclassid = 'pg_catalog.pg_proc'::regclass
            and fp.oid = d.refobjid)
        or fp.oid in (o.oprcode, o.oprrest, o.oprjoin,
                      ca.castfunc, t.typinput, t.typoutput,
                      t.typreceive, t.typsend, t.typmodin,
                      t.typmodout, t.typanalyze)
      join pg_namespace fnn on fnn.oid = fp.pronamespace
      where a.attrelid = any (v_reach_rel_write_oids)
        and a.attnum > 0 and not a.attisdropped
        and fnn.nspname not in ('pg_catalog', 'information_schema')
        and fnn.nspname not like 'pg\_temp%' escape '\'
        and fnn.nspname not like 'pg\_toast%' escape '\'
      union all
      select fp.oid,
             case when fp.prosecdef then exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(fp.proowner, pr.role_oid, 'MEMBER'))
                  else a.attrelid
                       = any (v_reach_rel_write_priv_oids)
             end
      from pg_attribute a
      join pg_type t on t.oid = a.atttypid
      left join pg_type bt on bt.oid = t.typbasetype
      join pg_proc fp
        on fp.oid in (t.typinput, t.typreceive, t.typmodin,
                      bt.typinput, bt.typreceive, bt.typmodin)
      join pg_namespace fnn on fnn.oid = fp.pronamespace
      where a.attrelid = any (v_reach_rel_write_oids)
        and a.attnum > 0 and not a.attisdropped
        and fnn.nspname not in ('pg_catalog', 'information_schema')
        and fnn.nspname not like 'pg\_temp%' escape '\'
        and fnn.nspname not like 'pg\_toast%' escape '\'
      union all
      select fp.oid,
             case when fp.prosecdef then exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(fp.proowner, pr.role_oid, 'MEMBER'))
                  else a.attrelid
                       = any (v_reach_rel_read_priv_oids)
             end
      from pg_attribute a
      join pg_type t on t.oid = a.atttypid
      left join pg_type bt on bt.oid = t.typbasetype
      join pg_proc fp
        on fp.oid in (t.typoutput, t.typsend, t.typmodout,
                      bt.typoutput, bt.typsend, bt.typmodout)
      join pg_namespace fnn on fnn.oid = fp.pronamespace
      where a.attrelid = any (v_reach_rel_read_oids)
        and a.attnum > 0 and not a.attisdropped
        and fnn.nspname not in ('pg_catalog', 'information_schema')
        and fnn.nspname not like 'pg\_temp%' escape '\'
        and fnn.nspname not like 'pg\_toast%' escape '\'
      union all
      select fp.oid,
             case when fp.prosecdef then exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(fp.proowner, pr.role_oid, 'MEMBER'))
                  else p.polrelid
                         = any (v_reach_rel_read_priv_oids)
                       or p.polrelid
                         = any (v_reach_rel_write_priv_oids)
             end
      from pg_policy p
      join pg_depend d
        on d.classid = 'pg_catalog.pg_policy'::regclass
       and d.objid = p.oid
       and d.refclassid in ('pg_catalog.pg_proc'::regclass,
                            'pg_catalog.pg_operator'::regclass,
                            'pg_catalog.pg_cast'::regclass,
                            'pg_catalog.pg_type'::regclass)
      left join pg_operator o
        on d.refclassid = 'pg_catalog.pg_operator'::regclass
       and o.oid = d.refobjid
      left join pg_cast ca
        on d.refclassid = 'pg_catalog.pg_cast'::regclass
       and ca.oid = d.refobjid
      left join pg_type t
        on d.refclassid = 'pg_catalog.pg_type'::regclass
       and t.oid = d.refobjid
      join pg_proc fp
        on (d.refclassid = 'pg_catalog.pg_proc'::regclass
            and fp.oid = d.refobjid)
        or fp.oid in (o.oprcode, o.oprrest, o.oprjoin,
                      ca.castfunc, t.typinput, t.typoutput,
                      t.typreceive, t.typsend, t.typmodin,
                      t.typmodout, t.typanalyze)
      join pg_namespace fnn on fnn.oid = fp.pronamespace
      where ((p.polcmd in ('r', '*')
              and p.polrelid = any (v_reach_rel_read_oids))
             or (p.polcmd in ('a', 'w', 'd', '*')
                 and p.polrelid = any (v_reach_rel_write_oids)))
        and fnn.nspname not in ('pg_catalog', 'information_schema')
        and fnn.nspname not like 'pg\_temp%' escape '\'
        and fnn.nspname not like 'pg\_toast%' escape '\'
        and (0::oid = any (p.polroles)
             or exists (
                  select 1 from unnest(p.polroles) as pr2(role_oid)
                  where pr2.role_oid = any (v_client_roles)
                     or pr2.role_oid = any (v_privileged_roles)
                     or exists (
                          select 1 from pg_proc rp
                          where rp.oid = any (v_reach_fn_oids)
                            and rp.prosecdef
                            and pg_has_role(rp.proowner,
                                            pr2.role_oid,
                                            'MEMBER'))))
      union all
      select fp.oid,
             case when fp.prosecdef then exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(fp.proowner, pr.role_oid, 'MEMBER'))
                  else rw.ev_class
                         = any (v_reach_rel_read_priv_oids)
                       or rw.ev_class
                         = any (v_reach_rel_write_priv_oids)
                       or (exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(sc.relowner, pr.role_oid, 'MEMBER'))
                           and not exists (select 1 from unnest(coalesce(sc.reloptions, array[]::text[])) as o(opt) where o.opt ~* '^security_invoker=(true|yes|on|1)$'))
             end
      from pg_rewrite rw
      join pg_class sc on sc.oid = rw.ev_class
      join pg_depend d
        on d.classid = 'pg_catalog.pg_rewrite'::regclass
       and d.objid = rw.oid
       and d.refclassid in ('pg_catalog.pg_proc'::regclass,
                            'pg_catalog.pg_operator'::regclass,
                            'pg_catalog.pg_cast'::regclass,
                            'pg_catalog.pg_type'::regclass)
      left join pg_operator o
        on d.refclassid = 'pg_catalog.pg_operator'::regclass
       and o.oid = d.refobjid
      left join pg_cast ca
        on d.refclassid = 'pg_catalog.pg_cast'::regclass
       and ca.oid = d.refobjid
      left join pg_type t
        on d.refclassid = 'pg_catalog.pg_type'::regclass
       and t.oid = d.refobjid
      join pg_proc fp
        on (d.refclassid = 'pg_catalog.pg_proc'::regclass
            and fp.oid = d.refobjid)
        or fp.oid in (o.oprcode, o.oprrest, o.oprjoin,
                      ca.castfunc, t.typinput, t.typoutput,
                      t.typreceive, t.typsend, t.typmodin,
                      t.typmodout, t.typanalyze)
      join pg_namespace fnn on fnn.oid = fp.pronamespace
      where (rw.rulename = '_RETURN'
             and (rw.ev_class = any (v_reach_rel_read_oids)
                  or rw.ev_class = any (v_reach_rel_write_oids)))
         or (rw.rulename <> '_RETURN' and rw.ev_type = '1'
             and rw.ev_class = any (v_reach_rel_read_oids))
         or (rw.rulename <> '_RETURN' and rw.ev_type <> '1'
             and rw.ev_class = any (v_reach_rel_write_oids))
        and fnn.nspname not in ('pg_catalog', 'information_schema')
        and fnn.nspname not like 'pg\_temp%' escape '\'
        and fnn.nspname not like 'pg\_toast%' escape '\'
    )
    select coalesce(array_agg(distinct e.oid) filter (
                      where not (e.oid = any (v_reach_fn_oids))),
                    '{}'::oid[]),
           coalesce(array_agg(distinct e.oid) filter (
                      where e.priv
                        and not (e.oid
                                 = any (v_reach_priv_fn_oids))),
                    '{}'::oid[])
      into v_new_oids, v_new_priv_oids
    from (select oid, bool_or(priv) as priv
          from edges group by oid) e;
    v_reach_fn_oids := v_reach_fn_oids || v_new_oids;
    v_reach_priv_fn_oids := v_reach_priv_fn_oids
                            || v_new_priv_oids;

    -- Relación alcanzable -> relación leída: familia
    -- partición/herencia, base de vista/matview y acción de
    -- regla ON SELECT.
    with edges as (
      select c.oid as oid,
             src.oid = any (v_reach_rel_read_priv_oids) as priv
      from (select unnest(v_reach_rel_read_oids) as oid) src
      join pg_inherits i
        on i.inhrelid = src.oid or i.inhparent = src.oid
      join pg_class c
        on (c.oid = i.inhrelid or c.oid = i.inhparent)
       and c.oid <> src.oid
      where c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
      union all
      select c.oid, src.oid = any (v_reach_rel_read_priv_oids)
      from (select unnest(v_reach_rel_read_oids) as oid) src
      join pg_depend d
        on d.classid = 'pg_catalog.pg_class'::regclass
       and d.refclassid = 'pg_catalog.pg_class'::regclass
       and d.deptype in ('P', 'S')
       and (d.objid = src.oid or d.refobjid = src.oid)
      join pg_class c
        on (c.oid = d.objid or c.oid = d.refobjid)
       and c.oid <> src.oid
      where c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
      union all
      select d.refobjid,
             rw.ev_class = any (v_reach_rel_read_priv_oids)
             or rw.ev_class = any (v_reach_rel_write_priv_oids)
             or (exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(sc.relowner, pr.role_oid, 'MEMBER')) and not exists (select 1 from unnest(coalesce(sc.reloptions, array[]::text[])) as o(opt) where o.opt ~* '^security_invoker=(true|yes|on|1)$'))
      from pg_rewrite rw
      join pg_class sc
        on sc.oid = rw.ev_class and sc.relkind in ('v', 'm')
      join pg_depend d
        on d.classid = 'pg_catalog.pg_rewrite'::regclass
       and d.objid = rw.oid
       and d.refclassid = 'pg_catalog.pg_class'::regclass
      join pg_class tc
        on tc.oid = d.refobjid
       and tc.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
      where rw.rulename = '_RETURN'
        and (rw.ev_class = any (v_reach_rel_read_oids)
             or rw.ev_class = any (v_reach_rel_write_oids))
      union all
      select d.refobjid,
             rw.ev_class = any (v_reach_rel_read_priv_oids)
             or exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(sc.relowner, pr.role_oid, 'MEMBER'))
      from pg_rewrite rw
      join pg_class sc on sc.oid = rw.ev_class
      join pg_depend d
        on d.classid = 'pg_catalog.pg_rewrite'::regclass
       and d.objid = rw.oid
       and d.refclassid = 'pg_catalog.pg_class'::regclass
      join pg_class tc
        on tc.oid = d.refobjid
       and tc.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
      where rw.rulename <> '_RETURN' and rw.ev_type = '1'
        and d.refobjid <> rw.ev_class
        and rw.ev_class = any (v_reach_rel_read_oids)
    )
    select coalesce(array_agg(distinct e.oid) filter (
                      where not (e.oid
                                 = any (v_reach_rel_read_oids))),
                    '{}'::oid[]),
           coalesce(array_agg(distinct e.oid) filter (
                      where e.priv
                        and not (e.oid = any (
                                   v_reach_rel_read_priv_oids))),
                    '{}'::oid[])
      into v_new_oids, v_new_priv_oids
    from (select oid, bool_or(priv) as priv
          from edges group by oid) e;
    v_reach_rel_read_oids := v_reach_rel_read_oids || v_new_oids;
    v_reach_rel_read_priv_oids := v_reach_rel_read_priv_oids
                                  || v_new_priv_oids;

    -- Relación alcanzable -> relación escrita: familia, base
    -- de vista auto-actualizable y acción de regla de
    -- escritura.
    with edges as (
      select c.oid as oid,
             src.oid = any (v_reach_rel_write_priv_oids) as priv
      from (select unnest(v_reach_rel_write_oids) as oid) src
      join pg_inherits i
        on i.inhrelid = src.oid or i.inhparent = src.oid
      join pg_class c
        on (c.oid = i.inhrelid or c.oid = i.inhparent)
       and c.oid <> src.oid
      where c.relkind in ('r', 'p', 'v', 'f')
      union all
      select c.oid, src.oid = any (v_reach_rel_write_priv_oids)
      from (select unnest(v_reach_rel_write_oids) as oid) src
      join pg_depend d
        on d.classid = 'pg_catalog.pg_class'::regclass
       and d.refclassid = 'pg_catalog.pg_class'::regclass
       and d.deptype in ('P', 'S')
       and (d.objid = src.oid or d.refobjid = src.oid)
      join pg_class c
        on (c.oid = d.objid or c.oid = d.refobjid)
       and c.oid <> src.oid
      where c.relkind in ('r', 'p', 'v', 'f')
      union all
      select d.refobjid,
             rw.ev_class = any (v_reach_rel_write_priv_oids)
             or (exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(sc.relowner, pr.role_oid, 'MEMBER')) and not exists (select 1 from unnest(coalesce(sc.reloptions, array[]::text[])) as o(opt) where o.opt ~* '^security_invoker=(true|yes|on|1)$'))
      from pg_rewrite rw
      join pg_class sc
        on sc.oid = rw.ev_class and sc.relkind = 'v'
      join pg_depend d
        on d.classid = 'pg_catalog.pg_rewrite'::regclass
       and d.objid = rw.oid
       and d.refclassid = 'pg_catalog.pg_class'::regclass
      join pg_class tc
        on tc.oid = d.refobjid
       and tc.relkind in ('r', 'p', 'v', 'f')
      where rw.rulename = '_RETURN'
        and rw.ev_class = any (v_reach_rel_write_oids)
      union all
      select d.refobjid,
             rw.ev_class = any (v_reach_rel_write_priv_oids)
             or exists (select 1 from unnest(v_privileged_roles) as pr(role_oid) where pg_has_role(sc.relowner, pr.role_oid, 'MEMBER'))
      from pg_rewrite rw
      join pg_class sc on sc.oid = rw.ev_class
      join pg_depend d
        on d.classid = 'pg_catalog.pg_rewrite'::regclass
       and d.objid = rw.oid
       and d.refclassid = 'pg_catalog.pg_class'::regclass
      join pg_class tc
        on tc.oid = d.refobjid
       and tc.relkind in ('r', 'p', 'v', 'f')
      where rw.rulename <> '_RETURN' and rw.ev_type <> '1'
        and d.refobjid <> rw.ev_class
        and rw.ev_class = any (v_reach_rel_write_oids)
    )
    select coalesce(array_agg(distinct e.oid) filter (
                      where not (e.oid
                                 = any (v_reach_rel_write_oids))),
                    '{}'::oid[]),
           coalesce(array_agg(distinct e.oid) filter (
                      where e.priv
                        and not (e.oid = any (
                                   v_reach_rel_write_priv_oids))),
                    '{}'::oid[])
      into v_new_oids, v_new_priv_oids
    from (select oid, bool_or(priv) as priv
          from edges group by oid) e;
    v_reach_rel_write_oids := v_reach_rel_write_oids
                              || v_new_oids;
    v_reach_rel_write_priv_oids := v_reach_rel_write_priv_oids
                                   || v_new_priv_oids;

    exit when cardinality(v_reach_fn_oids)
            + cardinality(v_reach_priv_fn_oids)
            + cardinality(v_reach_rel_read_oids)
            + cardinality(v_reach_rel_read_priv_oids)
            + cardinality(v_reach_rel_write_oids)
            + cardinality(v_reach_rel_write_priv_oids) = v_before;
  end loop;

  -- Composición alcanzable que termina en función peligrosa
  -- no ejecutable directamente por el cliente (las directas
  -- ya abortan en el barrido de funciones de abajo), o en
  -- función tainted/opaca invoker ejecutada en contexto
  -- privilegiado heredado del llamante/escritor definer.
  -- Allowlist solo exime lo opaco, nunca lo tainted/conocido.
  for fn in
    select p.oid as fn_oid, n.nspname as sch, p.proname,
           pg_get_function_identity_arguments(p.oid) as args,
           l.lanname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_language l on l.oid = p.prolang
    left join pg_temp.r19_norm_fn nb on nb.fn_oid = p.oid
    where p.oid = any (v_reach_fn_oids)
      and not exists (
            select 1 from unnest(v_client_roles) as cr(role_oid)
            where has_function_privilege(cr.role_oid, p.oid,
                                         'EXECUTE'))
      and (p.oid = any (v_danger_fn_oids)
           or (p.oid = any (v_reach_priv_fn_oids)
               and (p.oid = any (v_tainted_fn_oids)
                    or ((l.lanname not in ('sql', 'plpgsql')
                         or coalesce(nb.body, '')
                              ~* v_opaque_pattern)
                        and not (p.oid
                                 = any (v_allowlisted_fn_oids))))))
  loop
    problems := problems
      || ' composición alcanzable desde anon/authenticated'
      || ' que toca el juego o es opaca en contexto'
      || ' privilegiado (ronda 17): '
      || fn.sch || '.' || fn.proname || '(' || fn.args || ') ['
      || fn.lanname || '];';
  end loop;

  -- Composición que termina en relación tainted alcanzable en
  -- contexto privilegiado sin privilegio directo del cliente
  -- sobre ella (vista de owner privilegiado, regla, familia
  -- partición/herencia...; las directas ya abortan abajo).
  for v in
    select c.oid as rel_oid, n.nspname as sch, c.relname,
           c.relkind, c.reloptions
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where c.oid = any (v_tainted_rel_oids)
      and not (c.oid = any (v_game_rel_oids))
      and (c.oid = any (v_reach_rel_read_priv_oids)
           or c.oid = any (v_reach_rel_write_priv_oids))
  loop
    if v.relkind = 'v' and exists (select 1 from unnest(coalesce(v.reloptions, array[]::text[])) as o(opt) where o.opt ~* '^security_invoker=(true|yes|on|1)$') then
      continue;
    end if;
    if not ((v.relkind = 'S'
             and exists (
                   select 1 from unnest(v_client_roles)
                     as cr(role_oid)
                   where has_sequence_privilege(cr.role_oid,
                                                v.rel_oid, 'USAGE')
                      or has_sequence_privilege(cr.role_oid,
                                                v.rel_oid,
                                                'SELECT')
                      or has_sequence_privilege(cr.role_oid,
                                                v.rel_oid,
                                                'UPDATE')))
            or (v.relkind <> 'S'
                and (exists (
                       select 1
                       from unnest(v_client_roles) as cr(role_oid)
                       cross join unnest(v_table_privs) as tp(priv)
                       where has_table_privilege(cr.role_oid,
                                                 v.rel_oid,
                                                 tp.priv))
                     or exists (
                          select 1 from pg_attribute a
                          cross join unnest(v_client_roles)
                            as cr(role_oid)
                          cross join unnest(array['SELECT',
                                                  'INSERT',
                                                  'UPDATE',
                                                  'REFERENCES'])
                            as tp(priv)
                          where a.attrelid = v.rel_oid
                            and a.attnum > 0
                            and not a.attisdropped
                            and has_column_privilege(cr.role_oid,
                                                     v.rel_oid,
                                                     a.attname,
                                                     tp.priv))))) then
      problems := problems
        || ' composición alcanzable desde anon/authenticated'
        || ' a relación que toca el juego en contexto'
        || ' privilegiado (ronda 17): '
        || v.sch || '.' || v.relname || ' (' || v.relkind::text
        || ');';
    end if;
  end loop;


  -- Opaca SECURITY DEFINER alcanzable cuyo owner no toca el
  -- juego directamente pero sí puede ejecutar una función
  -- peligrosa o escribir una relación cuyo
  -- trigger/default/check/índice/política/regla invoca una
  -- peligrosa: su destino dinámico (nombre construido, U&,
  -- search_path cambiado en el cuerpo) no se puede probar y
  -- la composición es posible. Allowlist solo exime lo opaco.
  select coalesce(array_agg(distinct x.oid), '{}'::oid[])
    into v_danger_rel_write_oids
  from (
    select t.tgrelid as oid from pg_trigger t
    where t.tgenabled <> 'D'
      and t.tgfoid = any (v_danger_fn_oids)
    union
    select ad.adrelid from pg_attrdef ad
    join pg_depend d
      on d.classid = 'pg_catalog.pg_attrdef'::regclass
     and d.objid = ad.oid
     and d.refclassid = 'pg_catalog.pg_proc'::regclass
     and d.refobjid = any (v_danger_fn_oids)
    union
    select con.conrelid from pg_constraint con
    join pg_depend d
      on d.classid = 'pg_catalog.pg_constraint'::regclass
     and d.objid = con.oid
     and d.refclassid = 'pg_catalog.pg_proc'::regclass
     and d.refobjid = any (v_danger_fn_oids)
    where con.contype in ('c', 'x')
    union
    select a.attrelid from pg_attribute a
    join pg_constraint con
      on con.contypid = a.atttypid and con.contype = 'c'
    join pg_depend d
      on d.classid = 'pg_catalog.pg_constraint'::regclass
     and d.objid = con.oid
     and d.refclassid = 'pg_catalog.pg_proc'::regclass
     and d.refobjid = any (v_danger_fn_oids)
    where a.attnum > 0 and not a.attisdropped
    union
    select ix.indrelid from pg_index ix
    join pg_depend d
      on d.classid = 'pg_catalog.pg_class'::regclass
     and d.objid = ix.indexrelid
     and d.refclassid = 'pg_catalog.pg_proc'::regclass
     and d.refobjid = any (v_danger_fn_oids)
    union
    select p.polrelid from pg_policy p
    join pg_depend d
      on d.classid = 'pg_catalog.pg_policy'::regclass
     and d.objid = p.oid
     and d.refclassid = 'pg_catalog.pg_proc'::regclass
     and d.refobjid = any (v_danger_fn_oids)
    union
    select rw.ev_class from pg_rewrite rw
    join pg_depend d
      on d.classid = 'pg_catalog.pg_rewrite'::regclass
     and d.objid = rw.oid
     and ((d.refclassid = 'pg_catalog.pg_proc'::regclass
           and d.refobjid = any (v_danger_fn_oids))
          or (d.refclassid = 'pg_catalog.pg_class'::regclass
              and d.refobjid = any (v_tainted_rel_oids)
              and d.refobjid <> rw.ev_class))
    where rw.rulename <> '_RETURN'
  ) x
  join pg_class c on c.oid = x.oid
  where c.relkind in ('r', 'p', 'v', 'f');
  for fn in
    select p.oid as fn_oid, n.nspname as sch, p.proname,
           pg_get_function_identity_arguments(p.oid) as args,
           l.lanname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_language l on l.oid = p.prolang
    left join pg_temp.r19_norm_fn nb on nb.fn_oid = p.oid
    where p.oid = any (v_reach_fn_oids)
      and p.prosecdef
      and not (p.oid = any (v_danger_fn_oids))
      and not (p.oid = any (v_allowlisted_fn_oids))
      and (l.lanname not in ('sql', 'plpgsql')
           or coalesce(nb.body, '') ~* v_opaque_pattern)
      and (exists (
             select 1 from unnest(v_danger_fn_oids) as g(fn_oid)
             where has_function_privilege(p.proowner, g.fn_oid,
                                          'EXECUTE'))
           or exists (
                select 1
                from unnest(v_danger_rel_write_oids) as t(rel_oid)
                where has_table_privilege(p.proowner, t.rel_oid,
                                          'INSERT')
                   or has_table_privilege(p.proowner, t.rel_oid,
                                          'UPDATE')
                   or has_table_privilege(p.proowner, t.rel_oid,
                                          'DELETE')
                   or exists (
                        select 1 from pg_attribute a
                        where a.attrelid = t.rel_oid
                          and a.attnum > 0
                          and not a.attisdropped
                          and (has_column_privilege(
                                 p.proowner, t.rel_oid,
                                 a.attname, 'INSERT')
                               or has_column_privilege(
                                    p.proowner, t.rel_oid,
                                    a.attname, 'UPDATE')))))
  loop
    problems := problems
      || ' función SECURITY DEFINER opaca alcanzable desde'
      || ' anon/authenticated cuyo owner puede ejecutar una'
      || ' función peligrosa o escribir una relación con'
      || ' trigger/expresión/regla/política peligrosa'
      || ' (ronda 17): '
      || fn.sch || '.' || fn.proname || '(' || fn.args || ') ['
      || fn.lanname || '];';
  end loop;

  -- Funciones SECURITY DEFINER ejecutables por el cliente con
  -- cualquier nombre/schema: las que tocan el juego siempre, y
  -- las opacas si su owner puede tocarlo y no están en la
  -- allowlist. Las de trigger/event_trigger no se pueden
  -- llamar directamente: van en su barrido de abajo.
  for fn in
    select p.oid as fn_oid, n.nspname as sch, p.proname,
           pg_get_function_identity_arguments(p.oid) as args,
           l.lanname,
           (p.oid = any (v_tainted_fn_oids)) as tainted
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_language l on l.oid = p.prolang
    left join pg_temp.r19_norm_fn nb on nb.fn_oid = p.oid
    where n.nspname not in ('pg_catalog', 'information_schema')
      and n.nspname not like 'pg\_temp%' escape '\'
      and n.nspname not like 'pg\_toast%' escape '\'
      -- Agregados/ventana: el cliente solo necesita EXECUTE
      -- sobre el agregado, no sobre su función de transición/
      -- final definer que toca el juego.
      and (p.prosecdef or p.prokind in ('a', 'w'))
      and not (p.oid = any (v_known_fn_oids))
      and p.prorettype not in (
            select t.oid from pg_type t
            join pg_namespace tn on tn.oid = t.typnamespace
            where tn.nspname = 'pg_catalog'
              and t.typname in ('trigger', 'event_trigger'))
      and exists (
            select 1 from unnest(v_client_roles) as cr(role_oid)
            where has_function_privilege(cr.role_oid, p.oid,
                                         'EXECUTE'))
      and (exists (
             select 1 from unnest(v_privileged_roles)
               as pr(role_oid)
             where pr.role_oid = p.proowner
                or pg_has_role(p.proowner, pr.role_oid, 'MEMBER'))
           or exists (
             select 1 from pg_depend d
             join pg_proc ip on ip.oid = d.refobjid
             where d.classid = 'pg_catalog.pg_proc'::regclass
               and d.objid = p.oid
               and d.refclassid = 'pg_catalog.pg_proc'::regclass
               and d.refobjid = any (v_tainted_fn_oids)
               and (ip.oid = any (v_known_fn_oids)
                    or (ip.prosecdef
                        and exists (
                              select 1
                              from unnest(v_privileged_roles)
                                as pr(role_oid)
                              where pr.role_oid = ip.proowner
                                 or pg_has_role(ip.proowner,
                                                pr.role_oid,
                                                'MEMBER'))))))
      and (p.oid = any (v_tainted_fn_oids)
           or (p.prosecdef
               and (l.lanname not in ('sql', 'plpgsql')
                    or coalesce(nb.body, '') ~* v_opaque_pattern)
               and not (p.oid = any (v_allowlisted_fn_oids))))
  loop
    problems := problems
      || case when fn.tainted
           then ' función/agregado que toca el juego'
                || ' ejecutable por anon/authenticated: '
           else ' función SECURITY DEFINER opaca (SQL dinámico'
                || '/DDL/lenguaje no analizable) con owner capaz'
                || ' de tocar el juego, ejecutable por'
                || ' anon/authenticated: '
         end
      || fn.sch || '.' || fn.proname || '(' || fn.args || ') ['
      || fn.lanname || '];';
  end loop;

  -- Relaciones que tocan el juego accesibles por el cliente en
  -- cualquier schema: vista/matview/foreign table (también vía
  -- función), tabla desconocida o sombra ghorzun_* fuera de
  -- public, partición/herencia y secuencias del juego. Una
  -- vista security_invoker usa los privilegios del invocante:
  -- si además llama a una función definer que toca el juego y
  -- el cliente puede ejecutarla, ya abortó el barrido de
  -- funciones; si no puede, la vista falla al consultarla.
  for v in
    select c.oid as rel_oid, n.nspname as sch, c.relname,
           c.relkind, c.reloptions
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname not in ('pg_catalog', 'information_schema')
      and n.nspname not like 'pg\_temp%' escape '\'
      and n.nspname not like 'pg\_toast%' escape '\'
      and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
      and not (c.oid = any (v_game_rel_oids))
      and (c.oid = any (v_tainted_rel_oids)
           or c.relname like 'ghorzun\_%' escape '\')
  loop
    if v.relkind = 'v'
       and exists (select 1
                   from unnest(coalesce(v.reloptions,
                                        array[]::text[]))
                     as o(opt)
                   where o.opt ~*
                     '^security_invoker=(true|yes|on|1)$') then
      continue;
    end if;
    if (v.relkind = 'S'
        and exists (
              select 1 from unnest(v_client_roles) as cr(role_oid)
              where has_sequence_privilege(cr.role_oid, v.rel_oid,
                                           'USAGE')
                 or has_sequence_privilege(cr.role_oid, v.rel_oid,
                                           'SELECT')
                 or has_sequence_privilege(cr.role_oid, v.rel_oid,
                                           'UPDATE')))
       or (v.relkind <> 'S'
           and (exists (
                  select 1
                  from unnest(v_client_roles) as cr(role_oid)
                  cross join unnest(v_table_privs) as tp(priv)
                  where has_table_privilege(cr.role_oid, v.rel_oid,
                                            tp.priv))
                or exists (
                  select 1 from pg_attribute a
                  cross join unnest(v_client_roles) as cr(role_oid)
                  cross join unnest(array['SELECT', 'INSERT',
                                          'UPDATE', 'REFERENCES'])
                    as tp(priv)
                  where a.attrelid = v.rel_oid
                    and a.attnum > 0 and not a.attisdropped
                    and has_column_privilege(cr.role_oid,
                                             v.rel_oid, a.attname,
                                             tp.priv)))) then
      problems := problems
        || ' acceso indirecto para anon/authenticated vía '
        || v.sch || '.' || v.relname || ' (' || v.relkind::text
        || ', ronda 16);';
    end if;
  end loop;

  -- Triggers (pg_trigger): cualquiera no interno sobre la
  -- familia del juego (puede modificar/bloquear/exfiltrar
  -- filas en cada escritura del servidor, también vía webhook
  -- o broadcast de la allowlist: ahí no exime), y fuera del
  -- juego los disparables desde el cliente (privilegio de
  -- escritura directo, relación escrita por una función
  -- alcanzable ronda 17, u origen auth/storage/realtime por
  -- signup/subida/mensaje) si su función es peligrosa, o
  -- tainted/opaca invoker ejecutada en contexto privilegiado
  -- del escritor definer (allowlist solo exime lo opaco).
  for trg in
    select t.tgname, t.tgenabled,
           sn.nspname as src_sch, sc.relname as src_rel,
           fnn.nspname as fn_sch, p.proname as fn_name,
           pg_get_function_identity_arguments(p.oid) as fn_args,
           (sc.oid = any (v_game_family_rel_oids)) as src_game,
           (sc.oid = any (v_reach_rel_write_oids))
             as src_reach_write,
           (sc.oid = any (v_reach_rel_write_priv_oids))
             as src_reach_write_priv,
           (p.oid = any (v_tainted_fn_oids)) as fn_tainted,
           (p.oid = any (v_danger_fn_oids)) as fn_danger,
           p.prosecdef,
           (l.lanname not in ('sql', 'plpgsql')
            or coalesce(nb.body, '') ~* v_opaque_pattern)
             as fn_opaque,
           (p.oid = any (v_allowlisted_fn_oids)) as fn_allowlisted,
           exists (
             select 1 from unnest(v_privileged_roles)
               as pr(role_oid)
             where pr.role_oid = p.proowner
                or pg_has_role(p.proowner, pr.role_oid, 'MEMBER'))
             as owner_privileged,
           exists (
             select 1 from unnest(v_client_roles) as cr(role_oid)
             where has_table_privilege(cr.role_oid, sc.oid,
                                       'INSERT')
                or has_table_privilege(cr.role_oid, sc.oid,
                                       'UPDATE')
                or has_table_privilege(cr.role_oid, sc.oid,
                                       'DELETE')
                or has_table_privilege(cr.role_oid, sc.oid,
                                       'TRUNCATE'))
             as fireable
    from pg_trigger t
    join pg_class sc on sc.oid = t.tgrelid
    join pg_namespace sn on sn.oid = sc.relnamespace
    join pg_proc p on p.oid = t.tgfoid
    join pg_namespace fnn on fnn.oid = p.pronamespace
    join pg_language l on l.oid = p.prolang
    left join pg_temp.r19_norm_fn nb on nb.fn_oid = p.oid
    where not t.tgisinternal
      and sn.nspname not in ('pg_catalog', 'information_schema')
      and sn.nspname not like 'pg\_temp%' escape '\'
      and sn.nspname not like 'pg\_toast%' escape '\'
  loop
    if trg.src_game then
      problems := problems
        || ' trigger sobre tabla del juego: ' || trg.tgname
        || ' en ' || trg.src_sch || '.' || trg.src_rel
        || ' -> ' || trg.fn_sch || '.' || trg.fn_name
        || '(' || trg.fn_args || ') [enabled='
        || trg.tgenabled::text || '];';
    elsif trg.tgenabled <> 'D'
      and (trg.fireable or trg.src_reach_write
           or trg.src_sch in ('auth', 'storage', 'realtime'))
      and (trg.fn_danger
           or ((trg.fn_tainted
                or (trg.fn_opaque and not trg.fn_allowlisted))
               and (trg.src_reach_write_priv
                    or trg.src_sch in ('auth', 'storage',
                                       'realtime')))) then
      problems := problems
        || ' trigger disparable por anon/authenticated que'
        || ' toca el juego o es opaco definer: ' || trg.tgname
        || ' en ' || trg.src_sch || '.' || trg.src_rel
        || ' -> ' || trg.fn_sch || '.' || trg.fn_name
        || '(' || trg.fn_args || ');';
    end if;
  end loop;

  -- Event triggers: se disparan con el DDL del servidor; si su
  -- función toca el juego o es opaca definer con owner capaz
  -- de tocarlo (salvo allowlist de plataforma), aborta.
  for evtrg in
    select e.evtname, e.evtevent,
           fnn.nspname as fn_sch, p.proname as fn_name,
           pg_get_function_identity_arguments(p.oid) as fn_args
    from pg_event_trigger e
    join pg_proc p on p.oid = e.evtfoid
    join pg_namespace fnn on fnn.oid = p.pronamespace
    join pg_language l on l.oid = p.prolang
    left join pg_temp.r19_norm_fn nb on nb.fn_oid = p.oid
    where e.evtenabled <> 'D'
      and (p.oid = any (v_tainted_fn_oids)
           or (p.prosecdef
               and (l.lanname not in ('sql', 'plpgsql')
                    or coalesce(nb.body, '') ~* v_opaque_pattern)
               and not (p.oid = any (v_allowlisted_fn_oids))
               and exists (
                     select 1 from unnest(v_privileged_roles)
                       as pr(role_oid)
                     where pr.role_oid = p.proowner
                        or pg_has_role(p.proowner, pr.role_oid,
                                       'MEMBER'))))
  loop
    problems := problems
      || ' event trigger que toca el juego o es opaco definer: '
      || evtrg.evtname || ' (' || evtrg.evtevent || ') -> '
      || evtrg.fn_sch || '.' || evtrg.fn_name
      || '(' || evtrg.fn_args || ');';
  end loop;

  -- Reglas (pg_rewrite que no sea el _RETURN de una vista):
  -- cualquiera sobre la familia del juego, o sobre relación
  -- accesible/alcanzable desde el cliente (ronda 17: también
  -- escrita/leída vía función definer inocua) si su acción
  -- toca el juego o invoca una función peligrosa.
  for rul in
    select rw.rulename, sn.nspname as src_sch,
           sc.relname as src_rel,
           (sc.oid = any (v_game_family_rel_oids)) as src_game,
           ((rw.ev_type = '1'
             and sc.oid = any (v_reach_rel_read_oids))
            or (rw.ev_type <> '1'
                and sc.oid = any (v_reach_rel_write_oids)))
             as src_reachable,
           exists (
             select 1 from pg_depend d
             where d.classid = 'pg_catalog.pg_rewrite'::regclass
               and d.objid = rw.oid
               and ((d.refclassid = 'pg_catalog.pg_class'::regclass
                     and d.refobjid = any (v_tainted_rel_oids)
                     and not (d.refobjid = sc.oid))
                    or (d.refclassid
                          = 'pg_catalog.pg_proc'::regclass
                        and (d.refobjid
                               = any (v_tainted_fn_oids)
                             or d.refobjid
                               = any (v_danger_fn_oids)))))
             as touches_game,
           exists (
             select 1 from unnest(v_client_roles) as cr(role_oid)
             cross join unnest(v_table_privs) as tp(priv)
             where has_table_privilege(cr.role_oid, sc.oid,
                                       tp.priv))
             as client_accessible
    from pg_rewrite rw
    join pg_class sc on sc.oid = rw.ev_class
    join pg_namespace sn on sn.oid = sc.relnamespace
    where rw.rulename <> '_RETURN'
      and sn.nspname not in ('pg_catalog', 'information_schema')
      and sn.nspname not like 'pg\_temp%' escape '\'
      and sn.nspname not like 'pg\_toast%' escape '\'
  loop
    if rul.src_game
       or (rul.touches_game
           and (rul.client_accessible or rul.src_reachable)) then
      problems := problems
        || ' regla que toca el juego: ' || rul.rulename
        || ' en ' || rul.src_sch || '.' || rul.src_rel || ';';
    end if;
  end loop;

  -- Políticas RLS cuya expresión invoca una función que toca
  -- el juego o peligrosa, aplicables al cliente, a un rol
  -- privilegiado o al owner definer alcanzable que escribe/
  -- lee la relación (ronda 17), sobre relación accesible o
  -- alcanzable desde el cliente (las políticas sobre tablas
  -- ghorzun_* ya abortan arriba en cualquier schema).
  for pol in
    select sn.nspname || '.' || sc.relname as tbl,
           p.polname,
           fnn.nspname || '.' || fp.proname as fn_name
    from pg_policy p
    join pg_class sc on sc.oid = p.polrelid
    join pg_namespace sn on sn.oid = sc.relnamespace
    join pg_depend d
      on d.classid = 'pg_catalog.pg_policy'::regclass
     and d.objid = p.oid
     and d.refclassid = 'pg_catalog.pg_proc'::regclass
     and (d.refobjid = any (v_tainted_fn_oids)
          or d.refobjid = any (v_danger_fn_oids))
    join pg_proc fp on fp.oid = d.refobjid
    join pg_namespace fnn on fnn.oid = fp.pronamespace
    where sn.nspname not in ('pg_catalog', 'information_schema')
      and sn.nspname not like 'pg\_temp%' escape '\'
      and (0::oid = any (p.polroles)
           or exists (select 1 from unnest(p.polroles)
                        as pr(role_oid)
                      where pr.role_oid = any (v_client_roles)
                         or pr.role_oid = any (v_privileged_roles)
                         or exists (
                              select 1 from pg_proc rp
                              where rp.oid = any (v_reach_fn_oids)
                                and rp.prosecdef
                                and pg_has_role(rp.proowner,
                                                pr.role_oid,
                                                'MEMBER'))))
      and ((p.polcmd in ('r', '*')
            and (sc.oid = any (v_reach_rel_read_oids)
                 or exists (
                      select 1 from unnest(v_client_roles)
                        as cr(role_oid)
                      where has_table_privilege(cr.role_oid,
                                                sc.oid,
                                                'SELECT'))))
           or (p.polcmd in ('a', 'w', 'd', '*')
               and (sc.oid = any (v_reach_rel_write_oids)
                    or exists (
                         select 1 from unnest(v_client_roles)
                           as cr(role_oid)
                         where has_table_privilege(cr.role_oid,
                                                   sc.oid,
                                                   'INSERT')
                            or has_table_privilege(cr.role_oid,
                                                   sc.oid,
                                                   'UPDATE')
                            or has_table_privilege(cr.role_oid,
                                                   sc.oid,
                                                   'DELETE')))))
  loop
    problems := problems
      || ' política RLS aplicable a anon/authenticated que'
      || ' invoca función que toca el juego: ' || pol.tbl
      || '.' || pol.polname || ' -> ' || pol.fn_name || ';';
  end loop;

  -- Expresiones default/check/generated/índice que invocan una
  -- función que toca el juego, peligrosa u opaca: sobre la
  -- familia del juego siempre (las evalúa el servidor al
  -- escribir; allowlist solo exime lo opaco), y sobre relación
  -- escribible por el cliente o escrita vía función alcanzable
  -- (ronda 17) si es conocida/peligrosa, o tainted/opaca
  -- invoker en contexto privilegiado del escritor definer.
  for expr in
    select x.src_sch, x.src_rel, x.kind, x.fn_name
    from (
      select sn.nspname as src_sch, sc.relname as src_rel,
             'default/generated' as kind,
             fnn.nspname || '.' || fp.proname as fn_name,
             sc.oid as src_oid, fp.oid as fn_oid,
             fp.prosecdef, fp.proowner
      from pg_attrdef ad
      join pg_class sc on sc.oid = ad.adrelid
      join pg_namespace sn on sn.oid = sc.relnamespace
      join pg_depend d
        on d.classid = 'pg_catalog.pg_attrdef'::regclass
       and d.objid = ad.oid
       and d.refclassid = 'pg_catalog.pg_proc'::regclass
      join pg_proc fp on fp.oid = d.refobjid
      join pg_namespace fnn on fnn.oid = fp.pronamespace
      where fnn.nspname not in ('pg_catalog',
                                'information_schema')
      union all
      select sn.nspname, sc.relname, 'check',
             fnn.nspname || '.' || fp.proname,
             sc.oid, fp.oid, fp.prosecdef, fp.proowner
      from pg_constraint con
      join pg_class sc on sc.oid = con.conrelid
      join pg_namespace sn on sn.oid = sc.relnamespace
      join pg_depend d
        on d.classid = 'pg_catalog.pg_constraint'::regclass
       and d.objid = con.oid
       and d.refclassid = 'pg_catalog.pg_proc'::regclass
      join pg_proc fp on fp.oid = d.refobjid
      join pg_namespace fnn on fnn.oid = fp.pronamespace
      where fnn.nspname not in ('pg_catalog',
                                'information_schema')
      union all
      select sn.nspname, sc.relname, 'índice',
             fnn.nspname || '.' || fp.proname,
             sc.oid, fp.oid, fp.prosecdef, fp.proowner
      from pg_index ix
      join pg_class sc on sc.oid = ix.indrelid
      join pg_namespace sn on sn.oid = sc.relnamespace
      join pg_depend d
        on d.classid = 'pg_catalog.pg_class'::regclass
       and d.objid = ix.indexrelid
       and d.refclassid = 'pg_catalog.pg_proc'::regclass
      join pg_proc fp on fp.oid = d.refobjid
      join pg_namespace fnn on fnn.oid = fp.pronamespace
      where fnn.nspname not in ('pg_catalog',
                                'information_schema')
    ) x
    where x.src_sch not in ('pg_catalog', 'information_schema')
      and x.src_sch not like 'pg\_temp%' escape '\'
      and ((x.src_oid = any (v_game_family_rel_oids)
            and (x.fn_oid = any (v_tainted_fn_oids)
                 or x.fn_oid = any (v_danger_fn_oids)
                 or (exists (
                       select 1 from pg_proc op
                       join pg_language ol on ol.oid = op.prolang
                       left join pg_temp.r19_norm_fn nb
                         on nb.fn_oid = op.oid
                       where op.oid = x.fn_oid
                         and (ol.lanname not in ('sql', 'plpgsql')
                              or coalesce(nb.body, '')
                                   ~* v_opaque_pattern))
                     and not (x.fn_oid
                              = any (v_allowlisted_fn_oids)))))
           or ((x.src_oid = any (v_reach_rel_write_oids)
                or exists (
                     select 1 from unnest(v_client_roles)
                       as cr(role_oid)
                     where has_table_privilege(cr.role_oid,
                                               x.src_oid,
                                               'INSERT')
                        or has_table_privilege(cr.role_oid,
                                               x.src_oid,
                                               'UPDATE')))
               and (x.fn_oid = any (v_known_fn_oids)
                    or x.fn_oid = any (v_danger_fn_oids)
                    or ((x.fn_oid = any (v_tainted_fn_oids)
                         or (exists (
                               select 1 from pg_proc op
                               join pg_language ol
                                 on ol.oid = op.prolang
                               left join pg_temp.r19_norm_fn nb
                                 on nb.fn_oid = op.oid
                               where op.oid = x.fn_oid
                                 and (ol.lanname
                                        not in ('sql', 'plpgsql')
                                      or coalesce(nb.body, '')
                                           ~* v_opaque_pattern))
                             and not (x.fn_oid = any (
                                        v_allowlisted_fn_oids))))
                        and x.src_oid = any (
                              v_reach_rel_write_priv_oids)))))
  loop
    problems := problems
      || ' expresión ' || expr.kind || ' que invoca función'
      || ' que toca el juego: ' || expr.src_sch || '.'
      || expr.src_rel || ' -> ' || expr.fn_name || ';';
  end loop;

  -- Contenedores que invocan una función sin exigir EXECUTE
  -- sobre ella al cliente: operador (función principal o de
  -- selectividad), cast y funciones de entrada/salida de un
  -- tipo. Si la función interna toca el juego y es conocida o
  -- definer con owner capaz de tocarlo, o es peligrosa
  -- opaca/tainted (ronda 17), aborta.
  for expr in
    select x.src_sch, x.src_rel, x.kind, x.fn_name
    from (
      select n.nspname as src_sch, o.oprname as src_rel,
             'operador' as kind,
             fnn.nspname || '.' || fp.proname as fn_name,
             fp.oid as fn_oid, fp.prosecdef, fp.proowner,
             n.oid as cont_nsp
      from pg_operator o
      join pg_namespace n on n.oid = o.oprnamespace
      join pg_proc fp
        on fp.oid in (o.oprcode, o.oprrest, o.oprjoin)
       and (fp.oid = any (v_tainted_fn_oids)
            or fp.oid = any (v_danger_fn_oids))
      join pg_namespace fnn on fnn.oid = fp.pronamespace
      union all
      select sn.nspname, st.typname || '->' || tt.typname,
             'cast', fnn.nspname || '.' || fp.proname,
             fp.oid, fp.prosecdef, fp.proowner, sn.oid
      from pg_cast ca
      join pg_type st on st.oid = ca.castsource
      join pg_namespace sn on sn.oid = st.typnamespace
      join pg_type tt on tt.oid = ca.casttarget
      join pg_proc fp on fp.oid = ca.castfunc
       and (fp.oid = any (v_tainted_fn_oids)
            or fp.oid = any (v_danger_fn_oids))
      join pg_namespace fnn on fnn.oid = fp.pronamespace
      union all
      select n.nspname, t.typname, 'tipo',
             fnn.nspname || '.' || fp.proname,
             fp.oid, fp.prosecdef, fp.proowner, n.oid
      from pg_type t
      join pg_namespace n on n.oid = t.typnamespace
      join pg_proc fp
        on fp.oid in (t.typinput, t.typoutput, t.typreceive,
                      t.typsend, t.typmodin, t.typmodout,
                      t.typanalyze)
       and (fp.oid = any (v_tainted_fn_oids)
            or fp.oid = any (v_danger_fn_oids))
      join pg_namespace fnn on fnn.oid = fp.pronamespace
    ) x
    where x.src_sch not in ('pg_catalog', 'information_schema')
      and x.src_sch not like 'pg\_temp%' escape '\'
      and (x.fn_oid = any (v_known_fn_oids)
           or x.fn_oid = any (v_danger_fn_oids)
           or (x.prosecdef
               and exists (
                     select 1 from unnest(v_privileged_roles)
                       as pr(role_oid)
                     where pr.role_oid = x.proowner
                        or pg_has_role(x.proowner, pr.role_oid,
                                       'MEMBER'))))
      and (x.kind = 'cast'
           or exists (
                 select 1 from unnest(v_client_roles)
                   as cr(role_oid)
                 where has_schema_privilege(cr.role_oid,
                                            x.cont_nsp, 'USAGE')))
  loop
    problems := problems
      || ' ' || expr.kind || ' que invoca función que toca'
      || ' el juego: ' || expr.src_sch || '.' || expr.src_rel
      || ' -> ' || expr.fn_name || ';';
  end loop;

  -- Ronda 10 (1): la columna de ventana del rate-limit existe.
  if not exists (select 1 from pg_attribute a
                 join pg_class c on c.oid = a.attrelid
                 join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'public'
                   and c.relname = 'ghorzun_rate_limits'
                   and a.attname = 'window_secs'
                   and a.attnum > 0 and not a.attisdropped) then
    problems := problems
      || ' falta columna ghorzun_rate_limits.window_secs;';
  end if;
  -- Ronda 12 (5): la columna de última actividad existe.
  if not exists (select 1 from pg_attribute a
                 join pg_class c on c.oid = a.attrelid
                 join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'public'
                   and c.relname = 'ghorzun_users'
                   and a.attname = 'last_seen_at'
                   and a.attnum > 0 and not a.attisdropped) then
    problems := problems
      || ' falta columna ghorzun_users.last_seen_at;';
  end if;
  -- Ronda 14 (3): la compensación welcome bloqueada existe.
  if not exists (select 1 from pg_attribute a
                 join pg_class c on c.oid = a.attrelid
                 join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'public'
                   and c.relname = 'ghorzun_users'
                   and a.attname = 'welcome_comp_locked'
                   and a.attnum > 0 and not a.attisdropped) then
    problems := problems
      || ' falta columna ghorzun_users.welcome_comp_locked;';
  end if;
  -- Ronda 15 (1): la tabla de compensaciones por fila existe
  -- (la RLS/grants ya se comprobaron en el bucle de tablas).
  if not exists (select 1 from pg_attribute a
                 join pg_class c on c.oid = a.attrelid
                 join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'public'
                   and c.relname = 'ghorzun_welcome_comp'
                   and a.attname = 'locked'
                   and a.attnum > 0 and not a.attisdropped) then
    problems := problems
      || ' falta tabla/columna ghorzun_welcome_comp.locked;';
  end if;

  -- Ronda 10 (7): cada índice debe estar en SU tabla, válido,
  -- listo y vivo, y con SU definición (columnas en orden; en
  -- los de expresión/orden, el patrón sobre pg_get_indexdef).
  for idx in
    select * from (values
      ('ghorzun_users_referred_by_idx', 'ghorzun_users',
       'referred_by', null),
      ('ghorzun_welcome_created_at_idx', 'ghorzun_welcome',
       'created_at', null),
      ('ghorzun_users_credited_global_day_idx', 'ghorzun_users',
       'credited_global_day,credited_global_today', null),
      ('ghorzun_claims_user_idx', 'ghorzun_claims',
       'user_id,created_at', '%created_at desc%'),
      ('ghorzun_users_code_lower_idx', 'ghorzun_users',
       null, '%lower(%code%'),
      ('ghorzun_saves_wallet_lower_idx', 'ghorzun_saves',
       null, '%lower(%wallet%'),
      ('ghorzun_rate_limits_window_idx', 'ghorzun_rate_limits',
       'window_start', null),
      ('ghorzun_welcome_comp_user_idx', 'ghorzun_welcome_comp',
       'user_id,since', null)
    ) as vals(idx_name, tbl, cols, def_like)
  loop
    select i.indisvalid, i.indisready, i.indislive,
           pg_get_indexdef(i.indexrelid),
           (select array_agg(a.attname order by k.ord)
            from unnest(string_to_array(i.indkey::text, ' ')::integer[])
              with ordinality as k(attnum, ord)
            join pg_attribute a on a.attrelid = i.indrelid
              and a.attnum = k.attnum
            where k.attnum > 0)
      into v_idx_valid, v_idx_ready, v_idx_live, v_idx_def, v_idx_cols
    from pg_index i
    join pg_class ic on ic.oid = i.indexrelid
    join pg_namespace n on n.oid = ic.relnamespace
    join pg_class tc on tc.oid = i.indrelid
    where n.nspname = 'public' and ic.relname = idx.idx_name
      and tc.relname = idx.tbl;
    if not found then
      problems := problems || ' falta índice ' || idx.idx_name
        || ' en ' || idx.tbl || ';';
    elsif not (v_idx_valid and v_idx_ready and v_idx_live) then
      problems := problems || ' índice inválido/no listo '
        || idx.idx_name || ';';
    elsif idx.cols is not null
       and v_idx_cols is distinct from string_to_array(idx.cols, ',') then
      problems := problems || ' definición de índice incorrecta '
        || idx.idx_name || ' (' || coalesce(v_idx_def, '?') || ');';
    elsif idx.def_like is not null
       and v_idx_def not ilike idx.def_like then
      problems := problems || ' definición de índice incorrecta '
        || idx.idx_name || ' (' || coalesce(v_idx_def, '?') || ');';
    end if;
  end loop;

  -- Ronda 19: nada pg_temp queda creado tras la
  -- verificación (las tablas caerían on commit drop, pero
  -- en sesión reutilizada sin commit envolvente quedarían;
  -- se borran aquí, también si problems va a abortar).
  execute 'drop table if exists pg_temp.r19_norm_fn';
  execute 'drop table if exists pg_temp.r19_norm_view';
  execute 'drop function if exists '
          || 'pg_temp.r19_strip_sql_comments(text)';

  if problems <> '' then
    raise exception 'Verificación final falló:%', problems;
  end if;
  raise notice
    'Verificación final OK: RLS activo, sin grants directos ni efectivos/heredados ni acceso indirecto para public/anon/authenticated, service_role operativo.';
end $$;

commit;
