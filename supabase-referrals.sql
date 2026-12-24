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

create table if not exists public.ghorzun_claims (
  id uuid primary key,
  user_id text not null references public.ghorzun_users(user_id),
  amount numeric not null,
  applied boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists ghorzun_claims_user_idx
  on public.ghorzun_claims (user_id, created_at desc);

alter table public.ghorzun_users enable row level security;
alter table public.ghorzun_welcome enable row level security;
alter table public.ghorzun_claims enable row level security;
-- Sin políticas a propósito: solo la service role (servidor) entra.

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

-- Aplica una acción del panel de forma atómica y devuelve el
-- estado. p_action: me | report | claim | welcomeClaimed |
-- claimApplied | import (migración única desde Vercel Blob).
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
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  new_code text;
  ref_error text := null;
  referrer_id text;
  total numeric;
  delta numeric;
  hours numeric;
  credited numeric;
  earn numeric;
  claim_amount numeric;
  credited_global_all numeric;
  i integer;
begin
  -- Importación única desde el respaldo en Vercel Blob: solo si la
  -- wallet aún no existe en Supabase (conserva código y saldos).
  if p_action = 'import' then
    if exists (select 1 from public.ghorzun_users where user_id = p_user_id) then
      return public.ghorzun_referral_state(p_user_id);
    end if;
    insert into public.ghorzun_users (
      user_id, code, name, created_at, referred_by, pending,
      total_earned, total_claimed, gold_reported, gold_reported_at,
      generated_credited, earned_for_referrer)
    values (
      p_user_id,
      p_body->>'code',
      left(coalesce(p_body->>'name', ''), 24),
      coalesce(to_timestamp((p_body->>'createdAt')::bigint / 1000.0), now()),
      case when p_body->>'referredBy' = p_user_id then null
           else p_body->>'referredBy' end,
      coalesce((p_body->>'pending')::numeric, 0),
      coalesce((p_body->>'totalEarned')::numeric, 0),
      coalesce((p_body->>'totalClaimed')::numeric, 0),
      (p_body->>'goldReported')::numeric,
      case when p_body->>'goldReportedAt' is null then null
        else to_timestamp((p_body->>'goldReportedAt')::bigint / 1000.0) end,
      coalesce((p_body->>'generatedCredited')::numeric, 0),
      coalesce((p_body->>'earnedForReferrer')::numeric, 0))
    on conflict (user_id) do nothing;
    if p_body->'welcome' is not null and p_body->'welcome' <> 'null'::jsonb then
      -- v0.336 (bajo 104): conservar released/tranches/fecha.
      insert into public.ghorzun_welcome
        (user_id, id, gold, item_id, claimed, released, tranches, created_at)
      values (p_user_id, (p_body->'welcome'->>'id')::uuid,
        (p_body->'welcome'->>'gold')::integer,
        p_body->'welcome'->>'itemId',
        coalesce((p_body->'welcome'->>'claimed')::boolean, false),
        coalesce((p_body->'welcome'->>'released')::integer, 0),
        coalesce((p_body->'welcome'->>'tranches')::boolean, false),
        coalesce(to_timestamp(
          (p_body->'welcome'->>'createdAt')::bigint / 1000.0), now()))
      on conflict (user_id) do nothing;
    end if;
    -- v0.336 (bajo 108): importar TODOS los claims.
    insert into public.ghorzun_claims (id, user_id, amount, applied)
    select (c->>'id')::uuid, p_user_id,
      coalesce((c->>'amount')::numeric, 0),
      coalesce((c->>'applied')::boolean, false)
    from jsonb_array_elements(
      case when jsonb_typeof(p_body->'claims') = 'array'
           then p_body->'claims' else '[]'::jsonb end) c
    where (c->>'id') ~ '^[0-9a-fA-F-]{36}$'
    on conflict (id) do nothing;
    if p_body->'lastClaim' is not null and p_body->'lastClaim' <> 'null'::jsonb
       and (p_body->'lastClaim'->>'id') ~ '^[0-9a-fA-F-]{36}$' then
      insert into public.ghorzun_claims (id, user_id, amount, applied)
      values ((p_body->'lastClaim'->>'id')::uuid, p_user_id,
        (p_body->'lastClaim'->>'amount')::numeric,
        coalesce((p_body->'lastClaim'->>'applied')::boolean, false))
      on conflict (id) do nothing;
    end if;
    update public.ghorzun_users set
      welcome_deferred = coalesce((p_body->>'welcomeDeferred')::boolean, false),
      generated_allowance = (p_body->>'generatedAllowance')::numeric,
      credited_today = coalesce((p_body->>'creditedToday')::numeric, 0),
      credited_global_today =
        coalesce((p_body->>'creditedGlobalToday')::numeric, 0)
    where user_id = p_user_id;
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
      new_code := '';
      for i in 1..6 loop
        new_code := new_code || substr(alphabet, 1 + floor(random() * 32)::integer, 1);
      end loop;
      exit when not exists (
        select 1 from public.ghorzun_users where code = new_code);
    end loop;
    insert into public.ghorzun_users (user_id, code, name, created_at)
    values (p_user_id, new_code, left(coalesce(p_body->>'name', ''), 24),
      coalesce((select created_at from public.ghorzun_pruned_users
                where user_id = p_user_id), now()))
    on conflict (user_id) do nothing;
    select * into u from public.ghorzun_users
      where user_id = p_user_id for update;
  else
    update public.ghorzun_users set
      email = '',
      name = case when left(coalesce(p_body->>'name', ''), 24) <> ''
        then left(p_body->>'name', 24) else name end
    where user_id = p_user_id;
  end if;

  if p_action = 'me' then
    -- Topes welcome concurrentes (v0.220): lock global y por
    -- referidor ANTES de contar; contar e insertar sin lock
    -- dejaba pasar registros simultáneos por encima de
    -- 3/referidor/día y 50/global/día.
    perform pg_advisory_xact_lock(hashtext('ghorzun-welcome-global'));
    if u.referred_by is not null then
      perform pg_advisory_xact_lock(
        hashtext('ghorzun-welcome:' || u.referred_by));
    end if;
    -- Bienvenida diferida por el tope diario: se crea en cuanto
    -- haya hueco otro día.
    if u.welcome_deferred and u.referred_by is not null
       and not exists (select 1 from public.ghorzun_welcome
                       where user_id = p_user_id)
       and (select count(*) from public.ghorzun_users r
            join public.ghorzun_welcome rw on rw.user_id = r.user_id
            where r.referred_by = u.referred_by
              and rw.created_at >= date_trunc('day', now() at time zone 'utc')) < 3
       and (select count(*) from public.ghorzun_welcome
            where created_at >= date_trunc('day', now() at time zone 'utc')) < 50 then
      insert into public.ghorzun_welcome (user_id, id, gold, item_id, tranches)
      values (p_user_id, gen_random_uuid(),
        100 + floor(random() * 2401)::integer,
        (array['hacha_hierro','amuleto_chaman','botas_rapidas','collar_jefe'])
          [1 + floor(random() * 4)::integer], true);
      update public.ghorzun_users set welcome_deferred = false
        where user_id = p_user_id;
    end if;
    if coalesce(p_body->>'refCode', '') <> ''
       and u.referred_by is null
       and not exists (select 1 from public.ghorzun_welcome
                       where user_id = p_user_id) then
      select user_id into referrer_id from public.ghorzun_users
        where code = upper(p_body->>'refCode');
      if referrer_id is not null then
        perform pg_advisory_xact_lock(
          hashtext('ghorzun-welcome:' || referrer_id));
      end if;
      if referrer_id is null then
        ref_error := 'ref_not_found';
      elsif referrer_id = p_user_id then
        ref_error := 'ref_self';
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
              and rw.created_at >= date_trunc('day', now() at time zone 'utc')) >= 3
           or (select count(*) from public.ghorzun_welcome
               where created_at >= date_trunc('day', now() at time zone 'utc')) >= 50 then
          update public.ghorzun_users set welcome_deferred = true
            where user_id = p_user_id;
          ref_error := 'ref_daily_cap';
        else
          insert into public.ghorzun_welcome (user_id, id, gold, item_id, tranches)
          values (p_user_id, gen_random_uuid(),
            100 + floor(random() * 2401)::integer,
            (array['hacha_hierro','amuleto_chaman','botas_rapidas','collar_jefe'])
              [1 + floor(random() * 4)::integer], true);
        end if;
      end if;
    end if;

  elsif p_action = 'report' then
    total := (p_body->>'goldGeneratedTotal')::numeric;
    if total is null or total < 0 then
      return jsonb_build_object('error', 'bad_total');
    end if;
    if u.gold_reported is null then
      update public.ghorzun_users
        set gold_reported = total, gold_reported_at = now(),
            generated_allowance = 0
        where user_id = p_user_id;
    else
      delta := total - u.gold_reported;
      hours := greatest(0,
        extract(epoch from (now() - coalesce(u.gold_reported_at, now()))) / 3600.0);
      -- v0.460 (run-7 #74): el allowance se banca en el mismo
      -- update que avanza el reloj; reportar sin acreditar ya
      -- no descarta el accrual acumulado.
      update public.ghorzun_users
        set gold_reported = total, gold_reported_at = now(),
            generated_allowance = least(14000,
              coalesce(generated_allowance, 0) + 7000 * hours)
        where user_id = p_user_id;
      -- v0.336 (bajo 107): referidor colgante/propio no
      -- consume allowance ni caps.
      if delta > 0 and u.referred_by is not null
         and u.referred_by <> p_user_id
         and exists (select 1 from public.ghorzun_users
                     where user_id = u.referred_by) then
        if u.credited_day is distinct from (now() at time zone 'utc')::date then
          update public.ghorzun_users
            set credited_day = (now() at time zone 'utc')::date,
                credited_today = 0
            where user_id = p_user_id;
          u.credited_today := 0;
        end if;
        -- Allowance acumulativo sin suelo por llamada (v0.183)
        -- + tope global por referidor entre todos sus referidos.
        u.generated_allowance := least(14000,
          coalesce(u.generated_allowance, 0) + 7000 * hours);
        select credited_global_day, credited_global_today
          into u.credited_global_day, u.credited_global_today
          from public.ghorzun_users
          where user_id = u.referred_by for update;
        if u.credited_global_day is distinct from
             (now() at time zone 'utc')::date then
          u.credited_global_today := 0;
        end if;
        -- Techo global de TODOS los referidores (v0.301,
        -- auditoría run-4: el de 50000/día solo existía en el
        -- camino Blob, no en este RPC). Lock global para que
        -- la suma del día no se salte con concurrencia.
        perform pg_advisory_xact_lock(
          hashtext('ghorzun-referral-credited-global'));
        select coalesce(sum(credited_global_today), 0)
          into credited_global_all
          from public.ghorzun_users
          where credited_global_day = (now() at time zone 'utc')::date;
        credited := least(delta, greatest(0, u.generated_allowance),
                          greatest(0, 2000 - u.credited_today),
                          greatest(0, 10000 - coalesce(u.credited_global_today, 0)),
                          greatest(0, 50000 - credited_global_all));
        update public.ghorzun_users
          set credited_today = credited_today + credited,
              generated_allowance = greatest(0,
                coalesce(generated_allowance, 0) - credited)
          where user_id = p_user_id;
        earn := credited * 0.05;
        update public.ghorzun_users set
          pending = round(pending + earn, 2),
          total_earned = round(total_earned + earn, 2),
          credited_global_day = (now() at time zone 'utc')::date,
          credited_global_today =
            coalesce(u.credited_global_today, 0) + credited
          where user_id = u.referred_by;
        if found then
          update public.ghorzun_users set
            generated_credited = round(generated_credited + credited, 2),
            earned_for_referrer = round(earned_for_referrer + earn, 2)
            where user_id = p_user_id;
        end if;
      end if;
    end if;

  elsif p_action = 'claim' then
    -- Arreglo 2026-12-21: un reclamo anterior sin confirmar ya
    -- NO bloquea el saldo nuevo (ganado 95, reclamado 46, por
    -- reclamar 49 quedaba fijo). Primero se confirman los ids
    -- que el cliente declara ya aplicados a su partida, y el
    -- saldo pendiente siempre se mueve a un reclamo nuevo.
    if jsonb_typeof(p_body->'appliedClaimIds') = 'array' then
      update public.ghorzun_claims set applied = true
        where user_id = p_user_id and not applied
          and id::text in (
            select jsonb_array_elements_text(p_body->'appliedClaimIds'));
    end if;
    select pending into claim_amount from public.ghorzun_users
      where user_id = p_user_id;
    claim_amount := round(coalesce(claim_amount, 0), 2);
    -- v0.336 (bajo 72): podar aplicados; tope 50 sin aplicar
    -- fusionando en el más viejo.
    delete from public.ghorzun_claims
      where user_id = p_user_id and applied;
    if claim_amount > 0 then
      update public.ghorzun_users set
        pending = 0,
        total_claimed = round(total_claimed + claim_amount, 2)
        where user_id = p_user_id;
      if (select count(*) from public.ghorzun_claims
          where user_id = p_user_id and not applied) >= 50 then
        -- v0.593 (run-8): fusionar con id NUEVO; reutilizar
        -- uno ya aplicado en local perdía el importe.
        update public.ghorzun_claims
          set amount = amount + claim_amount, id = gen_random_uuid()
          where id = (select id from public.ghorzun_claims
            where user_id = p_user_id and not applied
            order by created_at limit 1);
      else
        insert into public.ghorzun_claims (id, user_id, amount)
        values (gen_random_uuid(), p_user_id, claim_amount);
      end if;
    end if;

  elsif p_action = 'welcomeClaimed' then
    -- Libera el tramo disponible; claimed solo al entregar todo.
    update public.ghorzun_welcome w set
      released = least(w.gold, w.released + greatest(0, least(
        w.gold - w.released,
        greatest(floor(w.gold * (case
          when not w.tranches then 1
          when u.created_at < now() - interval '72 hours'
               and u.generated_credited >= 2000 then 1
          when u.created_at < now() - interval '24 hours'
               and u.generated_credited >= 500 then 0.6
          else 0.2 end))::integer,
          case when w.released = 0 then least(100, w.gold) else 0 end)
        - w.released))),
      claimed = (least(w.gold, w.released + greatest(0, least(
        w.gold - w.released,
        greatest(floor(w.gold * (case
          when not w.tranches then 1
          when u.created_at < now() - interval '72 hours'
               and u.generated_credited >= 2000 then 1
          when u.created_at < now() - interval '24 hours'
               and u.generated_credited >= 500 then 0.6
          else 0.2 end))::integer,
          case when w.released = 0 then least(100, w.gold) else 0 end)
        - w.released))) >= w.gold)
    from public.ghorzun_users u
    where u.user_id = p_user_id
      and w.user_id = p_user_id
      and w.id = (p_body->>'welcomeId')::uuid;

  elsif p_action = 'claimApplied' then
    update public.ghorzun_claims set applied = true
      where user_id = p_user_id
        and id = (p_body->>'claimId')::uuid;
    delete from public.ghorzun_claims
      where user_id = p_user_id and applied;
  end if;

  return public.ghorzun_referral_state(p_user_id)
    || jsonb_build_object('refError', ref_error);
end;
$$;

-- Solo el servidor (service role) puede ejecutar la función.
revoke all on function public.ghorzun_referral_action(text, text, jsonb)
  from public, anon, authenticated;
revoke all on function public.ghorzun_referral_state(text)
  from public, anon, authenticated;
grant execute on function public.ghorzun_referral_action(text, text, jsonb)
  to service_role;
grant execute on function public.ghorzun_referral_state(text)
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
alter table public.ghorzun_migrated_legacy enable row level security;
-- Sin políticas: solo la service role (servidor) entra.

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
begin
  if p_legacy_id is null or p_legacy_id = '' or p_legacy_id = p_user_id then
    return jsonb_build_object('migrated', false, 'found', false);
  end if;
  perform pg_advisory_xact_lock(hashtext('ghorzun-migrate:' || p_legacy_id));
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
  select * into legacy from public.ghorzun_users
    where user_id = p_legacy_id for update;
  if not found then
    return jsonb_build_object('migrated', false, 'found', false);
  end if;
  insert into public.ghorzun_migrated_legacy (legacy_id, user_id, status)
    values (p_legacy_id, p_user_id, 'migrated')
    on conflict (legacy_id) do update
      set status = 'migrated', migrated_at = now();
  select * into dest from public.ghorzun_users
    where user_id = p_user_id for update;
  if not found then
    insert into public.ghorzun_users (
      user_id, code, email, name, created_at, referred_by, pending,
      total_earned, total_claimed, gold_reported, gold_reported_at,
      generated_credited, earned_for_referrer, credited_day,
      credited_today, welcome_deferred, generated_allowance,
      credited_global_day, credited_global_today)
    values (
      p_user_id, legacy.code || '~', '', legacy.name, legacy.created_at,
      case when legacy.referred_by = p_user_id then null
           else legacy.referred_by end,
      legacy.pending, legacy.total_earned, legacy.total_claimed,
      legacy.gold_reported, legacy.gold_reported_at,
      legacy.generated_credited, legacy.earned_for_referrer,
      legacy.credited_day, legacy.credited_today,
      legacy.welcome_deferred, legacy.generated_allowance,
      legacy.credited_global_day, legacy.credited_global_today);
    update public.ghorzun_welcome set user_id = p_user_id
      where user_id = p_legacy_id;
    update public.ghorzun_claims set user_id = p_user_id
      where user_id = p_legacy_id;
    -- v0.336 (bajos 105/106): nunca auto-referido.
    update public.ghorzun_users set referred_by = null
      where referred_by = p_legacy_id and user_id = p_user_id;
    update public.ghorzun_users set referred_by = p_user_id
      where referred_by = p_legacy_id and user_id <> p_user_id;
    delete from public.ghorzun_users where user_id = p_legacy_id;
    update public.ghorzun_users set code = legacy.code
      where user_id = p_user_id;
    return jsonb_build_object('migrated', true, 'found', true);
  end if;
  -- Ambos existen: fusionar una sola vez (la tabla de reclamo
  -- de arriba ya impide repetir esta suma).
  -- v0.336 (bajo 109): conservar deferred/progreso/caps.
  update public.ghorzun_users set
    pending = dest.pending + legacy.pending,
    total_earned = dest.total_earned + legacy.total_earned,
    total_claimed = dest.total_claimed + legacy.total_claimed,
    welcome_deferred = (dest.welcome_deferred or legacy.welcome_deferred),
    generated_credited = greatest(dest.generated_credited,
      legacy.generated_credited),
    earned_for_referrer = greatest(dest.earned_for_referrer,
      legacy.earned_for_referrer),
    generated_allowance = greatest(
      coalesce(dest.generated_allowance, 0),
      coalesce(legacy.generated_allowance, 0)),
    gold_reported = greatest(coalesce(dest.gold_reported, 0),
      coalesce(legacy.gold_reported, 0)),
    credited_today = greatest(dest.credited_today, legacy.credited_today),
    credited_global_today = greatest(dest.credited_global_today,
      legacy.credited_global_today),
    referred_by = case
      when dest.referred_by in (p_user_id, p_legacy_id) then null
      when dest.referred_by is not null then dest.referred_by
      when legacy.referred_by in (p_user_id, p_legacy_id) then null
      else legacy.referred_by end
    where user_id = p_user_id;
  if exists (select 1 from public.ghorzun_welcome
             where user_id = p_user_id) then
    delete from public.ghorzun_welcome where user_id = p_legacy_id;
  else
    update public.ghorzun_welcome set user_id = p_user_id
      where user_id = p_legacy_id;
  end if;
  update public.ghorzun_claims set user_id = p_user_id
    where user_id = p_legacy_id;
  update public.ghorzun_users set referred_by = p_user_id
    where referred_by = p_legacy_id and user_id <> p_user_id;
  delete from public.ghorzun_users where user_id = p_legacy_id;
  return jsonb_build_object('migrated', true, 'found', true);
end;
$$;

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
  claim jsonb;
begin
  if p_legacy_id is null or p_legacy_id = '' or p_legacy_id = p_user_id
     or p_record is null or jsonb_typeof(p_record) <> 'object' then
    return jsonb_build_object('migrated', false, 'found', false);
  end if;
  perform pg_advisory_xact_lock(hashtext('ghorzun-migrate:' || p_legacy_id));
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
  insert into public.ghorzun_migrated_legacy (legacy_id, user_id, status)
    values (p_legacy_id, p_user_id, 'migrated')
    on conflict (legacy_id) do update
      set status = 'migrated', migrated_at = now();
  select * into dest from public.ghorzun_users
    where user_id = p_user_id for update;
  if not found then
    insert into public.ghorzun_users (
      user_id, code, name, created_at, referred_by, pending,
      total_earned, total_claimed, generated_credited,
      earned_for_referrer)
    values (
      p_user_id,
      coalesce(nullif(p_record->>'code', ''), 'LEGACY'),
      left(coalesce(p_record->>'name', ''), 24),
      coalesce(to_timestamp((p_record->>'createdAt')::bigint / 1000.0),
        now()),
      case when p_record->>'referredBy' = p_user_id then null
           else p_record->>'referredBy' end,
      coalesce((p_record->>'pending')::numeric, 0),
      coalesce((p_record->>'totalEarned')::numeric, 0),
      coalesce((p_record->>'totalClaimed')::numeric, 0),
      coalesce((p_record->>'generatedCredited')::numeric, 0),
      coalesce((p_record->>'earnedForReferrer')::numeric, 0))
    on conflict (user_id) do nothing;
  else
    update public.ghorzun_users set
      pending = dest.pending + coalesce((p_record->>'pending')::numeric, 0),
      total_earned = dest.total_earned
        + coalesce((p_record->>'totalEarned')::numeric, 0),
      total_claimed = dest.total_claimed
        + coalesce((p_record->>'totalClaimed')::numeric, 0),
      welcome_deferred = dest.welcome_deferred
        or coalesce((p_record->>'welcomeDeferred')::boolean, false),
      generated_credited = greatest(dest.generated_credited,
        coalesce((p_record->>'generatedCredited')::numeric, 0)),
      earned_for_referrer = greatest(dest.earned_for_referrer,
        coalesce((p_record->>'earnedForReferrer')::numeric, 0)),
      generated_allowance = greatest(
        coalesce(dest.generated_allowance, 0),
        coalesce((p_record->>'generatedAllowance')::numeric, 0)),
      credited_today = greatest(dest.credited_today,
        coalesce((p_record->>'creditedToday')::numeric, 0)),
      credited_global_today = greatest(dest.credited_global_today,
        coalesce((p_record->>'creditedGlobalToday')::numeric, 0)),
      referred_by = case
        when dest.referred_by = p_user_id then null
        when dest.referred_by is not null then dest.referred_by
        when p_record->>'referredBy' in (p_user_id, p_legacy_id) then null
        else p_record->>'referredBy' end
      where user_id = p_user_id;
  end if;
  if p_record->'welcome' is not null
     and p_record->'welcome' <> 'null'::jsonb
     and (p_record->'welcome'->>'id') ~
       '^[0-9a-fA-F-]{36}$' then
    insert into public.ghorzun_welcome
      (user_id, id, gold, item_id, claimed, released, tranches, created_at)
    values (p_user_id, (p_record->'welcome'->>'id')::uuid,
      coalesce((p_record->'welcome'->>'gold')::integer, 0),
      coalesce(p_record->'welcome'->>'itemId', ''),
      coalesce((p_record->'welcome'->>'claimed')::boolean, false),
      coalesce((p_record->'welcome'->>'released')::integer, 0),
      coalesce((p_record->'welcome'->>'tranches')::boolean, false),
      coalesce(to_timestamp(
        (p_record->'welcome'->>'createdAt')::bigint / 1000.0), now()))
    on conflict (user_id) do nothing;
  end if;
  for claim in
    select value from jsonb_array_elements(
      case when jsonb_typeof(p_record->'claims') = 'array'
           then p_record->'claims' else '[]'::jsonb end)
  loop
    if (claim->>'id') ~ '^[0-9a-fA-F-]{36}$' then
      insert into public.ghorzun_claims (id, user_id, amount, applied)
      values ((claim->>'id')::uuid, p_user_id,
        coalesce((claim->>'amount')::numeric, 0),
        coalesce((claim->>'applied')::boolean, false))
      on conflict (id) do nothing;
    end if;
  end loop;
  return jsonb_build_object('migrated', true, 'found', true);
end;
$$;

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

create table if not exists public.ghorzun_docs (
  key text primary key,
  doc jsonb not null,
  version bigint not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.ghorzun_docs enable row level security;


-- =====================================================================
-- v0.255 (auditoría run-2, crítico C2): las RPC de migración
-- legacy son SECURITY DEFINER; sin revoke, public/anon/
-- authenticated podían ejecutarlas y acuñar saldos o robar
-- cuentas. Solo service_role (el servidor) puede ejecutarlas.
-- Idempotente: re-pegar este archivo entero en Supabase.
-- =====================================================================
revoke all on function public.ghorzun_migrate_legacy(text, text)
  from public, anon, authenticated;
revoke all on function public.ghorzun_migrate_legacy_blob(text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.ghorzun_migrate_legacy(text, text)
  to service_role;
grant execute on function public.ghorzun_migrate_legacy_blob(text, text, jsonb)
  to service_role;
-- Nombres visibles ya guardados: truncar a 24 (v0.255).
update public.ghorzun_users set name = left(name, 24)
  where length(name) > 24;

-- =====================================================================
-- v0.311 (auditoría run-5 + error real 42710 al re-pegar):
-- constraints TOTALMENTE idempotentes y re-pegables sin
-- errores. Cada constraint se elimina si existe y se vuelve
-- a crear NOT VALID (no bloquea filas legacy); después se
-- valida solo si ninguna fila la viola. Si hay filas legacy
-- que la violan, queda NOT VALID (protege escrituras nuevas)
-- y se avisa con un NOTICE, sin error.
-- RE-PEGAR este archivo entero en Supabase para aplicarlo.
-- =====================================================================
alter table public.ghorzun_users
  drop constraint if exists ghorzun_users_wallet_format;
alter table public.ghorzun_users
  add constraint ghorzun_users_wallet_format
  check (user_id ~ '^0x[0-9a-f]{40}$') not valid;
alter table public.ghorzun_users
  drop constraint if exists ghorzun_users_nonnegative;
alter table public.ghorzun_users
  add constraint ghorzun_users_nonnegative
  check (pending >= 0 and total_earned >= 0 and total_claimed >= 0
    and generated_credited >= 0 and earned_for_referrer >= 0
    and credited_today >= 0 and credited_global_today >= 0) not valid;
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
  drop constraint if exists ghorzun_saves_wallet_format;
alter table public.ghorzun_saves
  add constraint ghorzun_saves_wallet_format
  check (wallet ~ '^0x[0-9a-f]{40}$') not valid;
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

-- Validar solo si los datos ya cumplen; si no, NOTICE y sigue.
do $$
declare
  r record;
  bad bigint;
begin
  for r in
    select * from (values
      ('ghorzun_users', 'ghorzun_users_wallet_format',
       'select count(*) from public.ghorzun_users where user_id !~ ''^0x[0-9a-f]{40}$'''),
      ('ghorzun_users', 'ghorzun_users_nonnegative',
       'select count(*) from public.ghorzun_users where pending < 0 or total_earned < 0 or total_claimed < 0 or generated_credited < 0 or earned_for_referrer < 0 or credited_today < 0 or credited_global_today < 0'),
      ('ghorzun_welcome', 'ghorzun_welcome_nonnegative',
       'select count(*) from public.ghorzun_welcome where gold < 0 or released < 0 or released > gold'),
      ('ghorzun_claims', 'ghorzun_claims_nonnegative',
       'select count(*) from public.ghorzun_claims where amount < 0'),
      ('ghorzun_saves', 'ghorzun_saves_wallet_format',
       'select count(*) from public.ghorzun_saves where wallet !~ ''^0x[0-9a-f]{40}$'''),
      ('ghorzun_saves', 'ghorzun_saves_bounds',
       'select count(*) from public.ghorzun_saves where version <= 0 or level < 1 or orcs < 0 or rooms < 0 or length(state) > 2000000'),
      ('ghorzun_docs', 'ghorzun_docs_bounds',
       'select count(*) from public.ghorzun_docs where version <= 0 or key not in (''gold'', ''social'', ''referrals'')')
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
revoke all on table public.ghorzun_users, public.ghorzun_welcome,
  public.ghorzun_claims, public.ghorzun_saves, public.ghorzun_docs,
  public.ghorzun_migrated_legacy
  from public, anon, authenticated;
grant all on table public.ghorzun_users, public.ghorzun_welcome,
  public.ghorzun_claims, public.ghorzun_saves, public.ghorzun_docs,
  public.ghorzun_migrated_legacy
  to service_role;

-- =====================================================================
-- v0.336 (auditoría run-6, bajos). RE-PEGAR ESTE ARCHIVO ENTERO.
-- Ligadura legacy atómica compartida gold/referrals (62/63),
-- rate-limit compartido entre instancias (130/142), poda de
-- partidas inactivas (120) y anti auto-referido (105/106).
-- =====================================================================
update public.ghorzun_users set referred_by = null
  where referred_by = user_id;
alter table public.ghorzun_users
  drop constraint if exists ghorzun_users_no_self_referral;
alter table public.ghorzun_users
  add constraint ghorzun_users_no_self_referral
  check (referred_by is null or referred_by <> user_id) not valid;
alter table public.ghorzun_users
  validate constraint ghorzun_users_no_self_referral;

create or replace function public.ghorzun_claim_legacy_binding(
  p_user_id text, p_legacy_id text)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare claimed_by text;
begin
  if p_legacy_id is null or p_legacy_id = '' or p_legacy_id = p_user_id
     or p_user_id is null or p_user_id = '' then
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
  hits integer not null default 0
);
alter table public.ghorzun_rate_limits enable row level security;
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
  if p_key is null or length(p_key) > 200 or p_max <= 0 then
    return false;
  end if;
  -- Poda amortizada: solo ~1 de cada 100 llamadas.
  if random() < 0.01 then
    delete from public.ghorzun_rate_limits
      where window_start < now() - interval '10 minutes';
  end if;
  insert into public.ghorzun_rate_limits (key, window_start, hits)
    values (left(p_key, 200), now(), 1)
  on conflict (key) do update set
    hits = case when public.ghorzun_rate_limits.window_start
        < now() - make_interval(secs => greatest(1, p_window_secs))
      then 1 else public.ghorzun_rate_limits.hits + 1 end,
    window_start = case when public.ghorzun_rate_limits.window_start
        < now() - make_interval(secs => greatest(1, p_window_secs))
      then now() else public.ghorzun_rate_limits.window_start end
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
declare n integer;
begin
  insert into public.ghorzun_pruned_users (user_id, created_at)
  select u.user_id, u.created_at from public.ghorzun_users u
  where u.created_at < now() - interval '7 days'
    and u.referred_by is null
    and u.pending = 0 and u.total_earned = 0 and u.total_claimed = 0
    and u.generated_credited = 0
    and not exists (select 1 from public.ghorzun_users r
                    where r.referred_by = u.user_id)
    and not exists (select 1 from public.ghorzun_welcome w
                    where w.user_id = u.user_id)
    and not exists (select 1 from public.ghorzun_claims c
                    where c.user_id = u.user_id)
  on conflict (user_id) do nothing;
  delete from public.ghorzun_users u
  where u.created_at < now() - interval '7 days'
    and u.referred_by is null
    and u.pending = 0 and u.total_earned = 0 and u.total_claimed = 0
    and u.generated_credited = 0
    and not exists (select 1 from public.ghorzun_users r
                    where r.referred_by = u.user_id)
    and not exists (select 1 from public.ghorzun_welcome w
                    where w.user_id = u.user_id)
    and not exists (select 1 from public.ghorzun_claims c
                    where c.user_id = u.user_id);
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.ghorzun_prune_users()
  from public, anon, authenticated;
grant execute on function public.ghorzun_prune_users() to service_role;
