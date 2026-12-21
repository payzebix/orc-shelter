// Ghorzun — backend de referidos (función serverless de Vercel).
//
// POST /api/referrals  { action, ... }  con Authorization: Bearer
// <token de acceso de Privy>. El token es un JWT ES256 que se
// verifica aquí contra el JWKS público de la app de Privy (sin
// App Secret): identidad real del jugador (sub = did:privy:…).
//
// Almacenamiento (2026-12-20): Supabase cuando las tablas existen
// (supabase-referrals.sql pegado en el dashboard + variables
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en Vercel, solo en el
// servidor): cada acción corre en la función SQL
// ghorzun_referral_action, atómica con bloqueo de filas, así dos
// peticiones a la vez (reporte de hierro + abrir el panel) no se
// pisan. Mientras tanto, respaldo en Vercel Blob (un único JSON
// privado, store "ghorzun-referrals") con concurrencia optimista
// y reintentos acotados con espera aleatoria; si el etag nunca
// casa (caché obsoleta/formato), el último intento reescribe sin
// condición sobre la lectura más fresca en vez de devolver
// blob_conflict al cliente (fallo real del 2026-12-20). Al pasar
// a Supabase, la primera visita de cada cuenta importa su
// registro del Blob (código, saldos, caja y reclamo) una sola vez.
// Sin dependencias npm: fetch + node:crypto.
//
// Reglas (anti-abuso básico):
// - Código propio único de 6 caracteres alfanuméricos por cuenta.
// - El código de referido se fija UNA vez, nunca el propio, y no
//   se puede cambiar. Caja de bienvenida una sola vez por cuenta:
//   HIERRO aleatorio 100–2500 (crypto) + 1 ítem raro del equipo
//   (dos monedas v0.112; el cliente suma rara vez 2-5 de oro,
//   determinista por id de caja). El campo del protocolo sigue
//   llamándose `gold` por compatibilidad: el importe es hierro.
// - Quien refiere gana el 5% del HIERRO GENERADO por sus referidos
//   (producción forja/taller, ventas de mercado, recompensas de
//   objetivos/misiones y botín; el cliente reporta su contador
//   acumulado y aquí se acredita el incremento, con tope por
//   tiempo transcurrido). Se acumula como saldo reclamable.
// - Reclamos idempotentes: cada reclamo crea un id único; el
//   cliente lo aplica una vez a su partida y confirma.
// - CORRECCIÓN 2026-12-21 (auditoría, altos 1 y 5): la caja de
//   bienvenida es SOLO para cuentas recién creadas que fijan el
//   código al registrarse (ventana de gracia de 1 h desde el alta
//   de la cuenta de referidos; una cuenta vieja sin referido que
//   pegue un código recibe ref_existing_account y no cobra caja:
//   no farmeable con cuentas alternas sobre la misma partida, que
//   además ahora va ligada a la cuenta en el cliente). El email
//   ya no se acepta del body ni se guarda ni se devuelve: la
//   identidad es solo el sub del JWT verificado y el panel
//   muestra nombre de usuario o identificador enmascarado. Los
//   saldos y la idempotencia de reclamos no cambian.
// - ARREGLO 2026-12-21 (saldo bloqueado: ganado 95, reclamado 46,
//   por reclamar 49 y el botón no completaba): si quedaba un
//   reclamo anterior sin confirmar (confirmación perdida o
//   importado así desde Blob), la acción claim devolvía SOLO ese
//   reclamo viejo y nunca movía el saldo nuevo: pending quedaba
//   en 49 para siempre y el cliente, que ya había aplicado el
//   reclamo viejo, no hacía nada. Ahora claim SIEMPRE mueve el
//   saldo pendiente a un reclamo nuevo, el estado devuelve TODOS
//   los reclamos sin aplicar (claims[], el más viejo primero) y
//   el cliente re-confirma los que ya aplicó. Contra la función
//   SQL ya desplegada (que aún bloquea con un reclamo sin
//   aplicar) esta capa confirma antes el reclamo viejo SOLO si
//   el cliente declara haberlo aplicado (appliedClaimIds), sin
//   perder saldo: total ganado/reclamado/por reclamar se
//   conservan y se reclaman 1:1 en hierro (v0.112).

"use strict";

const crypto = require("node:crypto");

const PRIVY_APP_ID = "cmxwk1kdb00ih0ikzjmz2ie5f";
const JWKS_URL = `https://auth.privy.io/api/v1/apps/${PRIVY_APP_ID}/jwks.json`;
const BLOB_PATHNAME = "ghorzun/referrals.json";
const REFERRAL_RATE = 0.05;
const WELCOME_GOLD_MIN = 100;
const WELCOME_GOLD_MAX = 2500;
// Ítems raros = equipo de la tienda (+2 a un stat). Debe coincidir
// con RARE_ITEM_IDS de client/src/game/engine.ts.
const RARE_ITEM_IDS = ["hacha_hierro", "amuleto_chaman", "botas_rapidas", "collar_jefe"];
// Alfabeto del código: letras y números sin 0/O/1/I (confusos).
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;
// Tope de hierro generado acreditable por reporte según el tiempo
// desde el último reporte (anti-trampa básico: ni la mejor forja
// genera esto por hora; el excedente no se acredita ni se pierde
// la base: la base avanza igual).
const MAX_GENERATED_PER_HOUR = 1000;
// Ventana para fijar el código de referido tras crear la cuenta:
// pasado esto, la caja de bienvenida ya no se concede.
const WELCOME_GRACE_MS = 60 * 60_000;
const MAX_GENERATED_ALLOWANCE = 500;
// Anti-alt (v0.134, alto 3): máximo 3 cajas de bienvenida por
// referidor y día UTC; la caja se libera por tramos ligados a
// progreso real (20% al instante, +40% con 24 h de cuenta y
// 500 de hierro generado acreditado, resto con 72 h y 2000);
// y el 5% acredita como máximo 2000 de hierro generado por
// referido y día (máx. 100 de hierro/día por referido para
// quien refiere; antes ~150/hora por cuenta alterna). Los
// saldos ya ganados se conservan intactos.
const MAX_WELCOMES_PER_REFERRER_DAY = 3;
const MAX_CREDITED_PER_REFERRAL_DAY = 2000;

// ------------------------------------------------------------------
// Privy JWT (ES256) contra JWKS público
// ------------------------------------------------------------------

let jwksCache = { keys: null, at: 0 };

async function getJwks() {
  if (jwksCache.keys && Date.now() - jwksCache.at < 60 * 60_000) {
    return jwksCache.keys;
  }
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error(`jwks_${res.status}`);
  const data = await res.json();
  jwksCache = { keys: data.keys || [], at: Date.now() };
  return jwksCache.keys;
}

function b64urlToBuffer(s) {
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

/** Verifica el token y devuelve { userId } o lanza Error con código. */
async function verifyPrivyToken(token) {
  if (!token || typeof token !== "string") throw new Error("no_token");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("bad_token");
  let header, payload;
  try {
    header = JSON.parse(b64urlToBuffer(parts[0]).toString("utf8"));
    payload = JSON.parse(b64urlToBuffer(parts[1]).toString("utf8"));
  } catch {
    throw new Error("bad_token");
  }
  if (header.alg !== "ES256") throw new Error("bad_alg");
  const keys = await getJwks();
  const jwk = keys.find((k) => k.kid === header.kid) || keys[0];
  if (!jwk) throw new Error("no_jwk");
  const key = crypto.createPublicKey({ key: jwk, format: "jwk" });
  const ok = crypto.verify(
    "sha256",
    Buffer.from(`${parts[0]}.${parts[1]}`),
    { key, dsaEncoding: "ieee-p1363" },
    b64urlToBuffer(parts[2]),
  );
  if (!ok) throw new Error("bad_signature");
  const now = Math.floor(Date.now() / 1000);
  if (payload.iss !== "privy.io") throw new Error("bad_iss");
  if (payload.aud !== PRIVY_APP_ID) throw new Error("bad_aud");
  if (!payload.exp || payload.exp < now) throw new Error("expired");
  if (!payload.sub || !String(payload.sub).startsWith("did:privy:")) {
    throw new Error("bad_sub");
  }
  return { userId: String(payload.sub) };
}

// ------------------------------------------------------------------
// Vercel Blob (privado) por REST, protocolo del SDK oficial
// ------------------------------------------------------------------

function blobAuth() {
  const token =
    process.env.BLOB_READ_WRITE_TOKEN || process.env.VERCEL_OIDC_TOKEN || "";
  let storeId = (process.env.BLOB_STORE_ID || "").replace(/^store_/, "");
  if (!storeId && token) storeId = token.split("_")[3] || "";
  return { token, storeId };
}

async function blobRead() {
  const { token, storeId } = blobAuth();
  if (!token || !storeId) throw new Error("blob_not_configured");
  // Cache-busting único + no-cache: una lectura obsoleta devuelve
  // un etag viejo y TODAS las escrituras dan 412 (blob_conflict).
  const url = `https://${storeId}.private.blob.vercel-storage.com/${BLOB_PATHNAME}?cache=0&ts=${Date.now()}-${Math.random()}`;
  const res = await fetch(url, {
    headers: {
      authorization: `Bearer ${token}`,
      "cache-control": "no-cache",
      pragma: "no-cache",
    },
  });
  if (res.status === 404) return { db: emptyDb(), etag: null };
  if (!res.ok) throw new Error(`blob_read_${res.status}`);
  const text = await res.text();
  let db;
  try {
    db = JSON.parse(text);
  } catch {
    throw new Error("blob_corrupt");
  }
  return { db: normalizeDb(db), etag: res.headers.get("etag") };
}

function etagVariants(etag) {
  if (!etag) return [null];
  const stripped = etag.replace(/^W\//, "").replace(/^"|"$/g, "");
  return stripped === etag ? [etag] : [etag, stripped];
}

async function blobWrite(db, etag) {
  const { token, storeId } = blobAuth();
  const url = `https://vercel.com/api/blob/?pathname=${encodeURIComponent(BLOB_PATHNAME)}`;
  const headers = {
    authorization: `Bearer ${token}`,
    "x-api-version": "13",
    "x-vercel-blob-store-id": storeId,
    "x-vercel-blob-access": "private",
    "x-content-type": "application/json",
    "x-add-random-suffix": "0",
    "x-allow-overwrite": "1",
    "x-cache-control-max-age": "0",
  };
  if (etag) headers["x-if-match"] = etag;
  const res = await fetch(url, {
    method: "PUT",
    headers,
    body: JSON.stringify(db),
  });
  if (res.status === 412) return false; // otro escribió antes: reintentar
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`blob_write_${res.status}:${detail.slice(0, 120)}`);
  }
  return true;
}

/** Lee, aplica la mutación (pura sobre db) y escribe con
 *  concurrencia optimista. Reintentos acotados con espera
 *  aleatoria (peticiones concurrentes del mismo usuario: reporte
 *  de oro + abrir el panel); prueba también el etag sin comillas
 *  por si el formato difiere entre lectura y escritura; y como
 *  último recurso reescribe sin condición sobre la lectura más
 *  fresca, para no devolver blob_conflict al cliente jamás. */
async function mutateDb(mutator) {
  let lastResult = null;
  for (let attempt = 0; attempt < 12; attempt++) {
    const { db, etag } = await blobRead();
    const result = mutator(db);
    if (result && result.__noWrite) return result.value;
    lastResult = result;
    for (const variant of etagVariants(etag)) {
      if (await blobWrite(db, variant)) return result;
    }
    await new Promise((r) =>
      setTimeout(r, 40 + Math.random() * 160 * (attempt + 1)),
    );
  }
  // Último recurso: relectura fresca + reaplicar + escritura sin
  // x-if-match. La ventana de carrera es mínima y el panel carga.
  const { db } = await blobRead();
  const result = mutator(db);
  if (result && result.__noWrite) return result.value;
  if (await blobWrite(db, null)) return result;
  return lastResult;
}

// ------------------------------------------------------------------
// Supabase (PostgREST + RPC atómica); Blob como respaldo mientras
// las tablas no existan o falten las variables de entorno.
// ------------------------------------------------------------------

let supabaseProbe = { ready: null, at: 0 };

function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  return url && key ? { url, key } : null;
}

async function supabaseRpc(cfg, userId, action, body) {
  const res = await fetch(`${cfg.url}/rest/v1/rpc/ghorzun_referral_action`, {
    method: "POST",
    headers: {
      apikey: cfg.key,
      authorization: `Bearer ${cfg.key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ p_user_id: userId, p_action: action, p_body: body }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const code = data && data.code ? String(data.code) : `http_${res.status}`;
    const err = new Error(`supabase_${code}`);
    // Función/tabla aún no creada (SQL sin pegar): respaldo Blob.
    err.missing =
      res.status === 404 || code === "PGRST202" || code === "42P01" ||
      code === "42883";
    throw err;
  }
  return data;
}

async function supabaseGet(cfg, path) {
  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    headers: { apikey: cfg.key, authorization: `Bearer ${cfg.key}` },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const code = data && data.code ? String(data.code) : `http_${res.status}`;
    const err = new Error(`supabase_${code}`);
    err.missing =
      res.status === 404 || code === "PGRST205" || code === "42P01";
    throw err;
  }
  return Array.isArray(data) ? data : [];
}

/** Fila de la cuenta en Supabase (created_at, referred_by) o
 *  null si aún no existe. Lanza con err.missing si las tablas
 *  aún no existen. */
async function supabaseUserRow(cfg, userId) {
  const rows = await supabaseGet(
    cfg,
    `ghorzun_users?user_id=eq.${encodeURIComponent(userId)}&select=user_id,created_at,referred_by`,
  );
  return rows[0] || null;
}

/** Acción vía Supabase, importando antes el registro del Blob si
 *  la cuenta aún no existe allí. Devuelve null si toca usar el
 *  respaldo Blob (sin variables o tablas sin crear). */
async function supabaseAction(userId, action, body) {
  const cfg = supabaseConfig();
  if (!cfg) return null;
  const now = Date.now();
  if (supabaseProbe.ready === false && now - supabaseProbe.at < 15_000)
    return null;
  // El email ya no se acepta del body (identidad = JWT): se quita
  // antes de cualquier RPC para que ni la función SQL antigua lo
  // guarde. El nombre visible sí puede venir del cliente porque
  // es el nombre de usuario de la propia cuenta autenticada.
  const cleanBody = { ...body };
  delete cleanBody.email;
  body = cleanBody;
  let refErrorOverride = null;
  try {
    let row = await supabaseUserRow(cfg, userId);
    supabaseProbe = { ready: true, at: now };
    if (!row) {
      // Migración única desde Blob (si había registro): conserva
      // código, referido, saldos, caja y reclamo pendiente. El
      // email legado no se importa.
      try {
        const { db } = await blobRead();
        const legacy = db.users[userId];
        if (legacy) {
          const { email: _email, ...legacyClean } = legacy;
          await supabaseRpc(cfg, userId, "import", legacyClean);
          row = await supabaseUserRow(cfg, userId);
        }
      } catch {
        // Sin Blob legible: la cuenta nace limpia en Supabase.
      }
    }
    if (action === "report" && row) {
      // Anti-alt también contra la función SQL antigua: se
      // recorta el total reportado a lo acreditable por tiempo
      // (500 + 1000/h) antes del RPC, que acreditaría 3000/h.
      try {
        const rows = await supabaseGet(
          cfg,
          `ghorzun_users?user_id=eq.${encodeURIComponent(userId)}&select=gold_reported,gold_reported_at`,
        );
        const r = rows[0];
        const total = Number(body.goldGeneratedTotal);
        if (r && r.gold_reported !== null && Number.isFinite(total)) {
          const hours = Math.max(
            0,
            (Date.now() - Date.parse(r.gold_reported_at || new Date().toISOString())) / 3_600_000,
          );
          const cap = MAX_GENERATED_ALLOWANCE + MAX_GENERATED_PER_HOUR * hours;
          if (total - Number(r.gold_reported) > cap)
            body = { ...body, goldGeneratedTotal: Number(r.gold_reported) + cap };
        }
      } catch {
        // Sin lectura: el RPC aplica su propio tope.
      }
    }
    if (
      action === "me" &&
      typeof body.refCode === "string" &&
      body.refCode.trim() &&
      row &&
      !row.referred_by &&
      Date.now() - Date.parse(row.created_at) > WELCOME_GRACE_MS
    ) {
      // Cuenta vieja sin referido: la caja de bienvenida es solo
      // para cuentas recién creadas. Si el código es válido y no
      // es el propio, se retira antes del RPC (la función SQL
      // antigua concedería la caja igual) y se avisa al cliente.
      // Código inexistente o propio: lo resuelve el RPC como
      // siempre (ref_not_found / ref_self). Si ya tenía caja, el
      // RPC no concede otra y no hay aviso que dar.
      const code = body.refCode.trim().toUpperCase();
      const owners = await supabaseGet(
        cfg,
        `ghorzun_users?code=eq.${encodeURIComponent(code)}&select=user_id`,
      );
      const ownerId = owners[0] && owners[0].user_id;
      if (ownerId && ownerId !== userId) {
        // Tope anti-alt (v0.134): máximo 3 bienvenidas por
        // referidor y día UTC también en la vía Supabase.
        const todayIso = new Date().toISOString().slice(0, 10) + "T00:00:00Z";
        const todays = await supabaseGet(
          cfg,
          `ghorzun_users?referred_by=eq.${encodeURIComponent(ownerId)}&created_at=gte.${encodeURIComponent(todayIso)}&select=user_id`,
        );
        if (todays.length >= MAX_WELCOMES_PER_REFERRER_DAY) {
          delete body.refCode;
          refErrorOverride = "ref_daily_cap";
        }
      }
      if (ownerId && ownerId !== userId && !refErrorOverride) {
        const welcome = await supabaseGet(
          cfg,
          `ghorzun_welcome?user_id=eq.${encodeURIComponent(userId)}&select=user_id`,
        );
        if (!welcome.length) {
          delete body.refCode;
          refErrorOverride = "ref_existing_account";
        }
      }
    }
    if (action === "claim") {
      // Compatibilidad con la función SQL desplegada antes del
      // arreglo: si hay un reclamo sin aplicar, su claim no mueve
      // el saldo nuevo. Si el cliente declara haber aplicado ese
      // reclamo (appliedClaimIds, ids guardados en su partida),
      // se confirma aquí y el reclamo nuevo sí se crea. Si no lo
      // ha aplicado, se devuelve tal cual para que lo aplique y
      // reintente: nunca se marca aplicado sin su declaración.
      const appliedIds = Array.isArray(body.appliedClaimIds)
        ? body.appliedClaimIds.filter((x) => typeof x === "string")
        : [];
      const before = await supabaseRpc(cfg, userId, "me", body);
      const stuck =
        before && before.lastClaim && appliedIds.includes(before.lastClaim.id)
          ? before.lastClaim
          : null;
      if (stuck) {
        await supabaseRpc(cfg, userId, "claimApplied", {
          ...body,
          claimId: stuck.id,
        });
      }
    }
    const state = normalizeState(
      await supabaseRpc(cfg, userId, action, body),
    );
    if (refErrorOverride && state && !state.error)
      state.refError = refErrorOverride;
    return state;
  } catch (error) {
    if (error && error.missing) {
      supabaseProbe = { ready: false, at: now };
      return null;
    }
    throw error;
  }
}

/** Normaliza el estado (Supabase o Blob): claims[] con todos los
 *  reclamos sin aplicar (viejo primero) y lastClaim = el más
 *  viejo, para clientes anteriores. La función SQL antigua solo
 *  devuelve lastClaim: se sintetiza la lista desde ahí. */
function normalizeState(state) {
  if (!state || typeof state !== "object" || state.error) return state;
  let claims = Array.isArray(state.claims)
    ? state.claims.filter((c) => c && c.id)
    : [];
  if (!claims.length && state.lastClaim && state.lastClaim.id)
    claims = [state.lastClaim];
  state.claims = claims.map((c) => ({
    id: c.id,
    amount: round2(Number(c.amount) || 0),
  }));
  state.lastClaim = state.claims[0] || null;
  // La función SQL antigua devuelve email en cada referido: se
  // elimina aquí para que nunca salga del servidor.
  if (Array.isArray(state.referrals)) {
    state.referrals = state.referrals.map((r) => ({
      name: typeof r.name === "string" ? r.name : "",
      registeredAt: r.registeredAt,
      generated: round2(Number(r.generated) || 0),
      earned: round2(Number(r.earned) || 0),
    }));
  }
  return state;
}

/** Identificador enmascarado para referidos sin nombre visible. */
function maskedId(userId) {
  const tail = String(userId).replace(/^did:privy:/, "").slice(-6);
  return `orco·${tail}`;
}

// ------------------------------------------------------------------
// Modelo de datos
// ------------------------------------------------------------------

function emptyDb() {
  return { version: 1, users: {}, codes: {} };
}

function normalizeDb(db) {
  if (!db || typeof db !== "object") return emptyDb();
  db.users = db.users && typeof db.users === "object" ? db.users : {};
  db.codes = db.codes && typeof db.codes === "object" ? db.codes : {};
  return db;
}

function newCode(db) {
  for (let tries = 0; tries < 50; tries++) {
    let code = "";
    const bytes = crypto.randomBytes(CODE_LENGTH);
    for (let i = 0; i < CODE_LENGTH; i++) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!db.codes[code]) return code;
  }
  throw new Error("code_exhausted");
}

function ensureUser(db, userId, profile, now) {
  let user = db.users[userId];
  if (!user) {
    const code = newCode(db);
    user = {
      code,
      name: profile.name || "",
      createdAt: now,
      referredBy: null, // userId de quien lo refirió
      welcome: null, // { id, gold, itemId, claimed }
      pending: 0, // saldo reclamable (5% acumulado)
      totalEarned: 0,
      totalClaimed: 0,
      lastClaim: null, // { id, amount, applied } (legado)
      claims: [], // [{ id, amount, applied }] todos los reclamos
      goldReported: null, // base del contador reportado
      goldReportedAt: null,
      generatedCredited: 0, // hierro generado acreditado a su referidor
      earnedForReferrer: 0,
    };
    db.users[userId] = user;
    db.codes[code] = userId;
  } else {
    if (profile.name) user.name = profile.name;
    // Scrub: registros viejos guardaban el email del body; se
    // borra en la primera escritura que toque la cuenta.
    if ("email" in user) delete user.email;
  }
  return user;
}

function utcDayKey(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Cajas de bienvenida creadas hoy (UTC) para este referidor. */
function welcomesTodayFor(db, referrerId, now) {
  const today = utcDayKey(now);
  let count = 0;
  for (const u of Object.values(db.users)) {
    if (!u || u.referredBy !== referrerId || !u.welcome) continue;
    const at = u.welcome.createdAt || u.createdAt || 0;
    if (utcDayKey(at) === today) count++;
  }
  return count;
}

/** Fracción de la caja desbloqueada por progreso real: edad de
 *  la cuenta + hierro generado acreditado a su referidor. Las
 *  cajas anteriores a v0.134 (sin tramos) van enteras. */
function welcomeUnlockedFrac(user, now) {
  const w = user.welcome;
  if (!w || !w.tranches) return 1;
  const ageMs = now - (user.createdAt || now);
  const generated = user.generatedCredited || 0;
  let frac = 0.2;
  if (ageMs >= 24 * 3_600_000 && generated >= 500) frac = 0.6;
  if (ageMs >= 72 * 3_600_000 && generated >= 2000) frac = 1;
  return frac;
}

/** Importe de la caja disponible ahora (tramo desbloqueado
 *  menos lo ya entregado), con mínimo de 100 en el primer
 *  tramo. 0 si aún no toca nada nuevo. */
function welcomeAvailable(user, now) {
  const w = user.welcome;
  if (!w || w.claimed) return 0;
  const released = w.released || 0;
  let unlocked = Math.floor(w.gold * welcomeUnlockedFrac(user, now));
  if (released === 0) unlocked = Math.max(unlocked, Math.min(100, w.gold));
  return Math.max(0, Math.min(w.gold - released, unlocked - released));
}

function publicState(db, userId, now = Date.now()) {
  const user = db.users[userId];
  const referrals = Object.entries(db.users)
    .filter(([, u]) => u.referredBy === userId)
    .map(([id, u]) => ({
      name: u.name || maskedId(id),
      registeredAt: u.createdAt,
      generated: round2(u.generatedCredited || 0),
      earned: round2(u.earnedForReferrer || 0),
    }))
    .sort((a, b) => a.registeredAt - b.registeredAt);
  const referrer = user.referredBy ? db.users[user.referredBy] : null;
  return {
    code: user.code,
    inviteUrl: `https://orc-shelter.vercel.app/?ref=${user.code}`,
    referredByCode: referrer ? referrer.code : null,
    welcome: (() => {
      const available = welcomeAvailable(user, now);
      if (!user.welcome || available <= 0) return null;
      const firstRelease = !(user.welcome.released > 0);
      return {
        id: user.welcome.id,
        gold: available,
        // El ítem raro va solo en el primer tramo.
        itemId: firstRelease ? user.welcome.itemId : "",
        firstRelease,
        released: user.welcome.released || 0,
        locked: Math.max(
          0,
          user.welcome.gold - (user.welcome.released || 0) - available,
        ),
      };
    })(),
    welcomeClaimed: !!(user.welcome && user.welcome.claimed),
    referrals,
    pending: round2(user.pending || 0),
    totalEarned: round2(user.totalEarned || 0),
    totalClaimed: round2(user.totalClaimed || 0),
    claims: unappliedClaims(user),
    lastClaim: unappliedClaims(user)[0] || null,
  };
}

/** Reclamos sin aplicar del registro Blob (lista nueva + el
 *  lastClaim legado, sin duplicar), viejo primero. */
function unappliedClaims(user) {
  const list = Array.isArray(user.claims) ? user.claims : [];
  const seen = new Set();
  const out = [];
  for (const claim of [...list, user.lastClaim]) {
    if (!claim || claim.applied || !claim.id || seen.has(claim.id)) continue;
    seen.add(claim.id);
    out.push({ id: claim.id, amount: round2(claim.amount || 0) });
  }
  return out;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function cleanProfile(body) {
  // Solo el nombre de usuario visible de la propia cuenta. El
  // email no se acepta del body: la identidad es el sub del JWT.
  const name =
    typeof body.name === "string" ? body.name.trim().slice(0, 24) : "";
  return { name };
}

// ------------------------------------------------------------------
// Acciones
// ------------------------------------------------------------------

function newWelcome(now) {
  return {
    id: crypto.randomUUID(),
    gold:
      WELCOME_GOLD_MIN +
      crypto.randomInt(WELCOME_GOLD_MAX - WELCOME_GOLD_MIN + 1),
    itemId: RARE_ITEM_IDS[crypto.randomInt(RARE_ITEM_IDS.length)],
    claimed: false,
    createdAt: now,
    tranches: true,
    released: 0,
  };
}

const actions = {
  /** Estado propio; crea la cuenta (y su código) si es nueva y
   *  aplica el código de referido pendiente si viene uno válido. */
  me(db, userId, body, now) {
    const user = ensureUser(db, userId, cleanProfile(body), now);
    let refError = null;
    // Bienvenida diferida por el tope diario del referidor: en
    // cuanto haya hueco otro día, la caja se crea sola.
    if (user.welcomeDeferred && user.referredBy && !user.welcome) {
      if (welcomesTodayFor(db, user.referredBy, now) < MAX_WELCOMES_PER_REFERRER_DAY) {
        user.welcome = newWelcome(now);
        user.welcomeDeferred = false;
      }
    }
    const refCode =
      typeof body.refCode === "string"
        ? body.refCode.trim().toUpperCase()
        : "";
    if (refCode && !user.referredBy && !user.welcome) {
      const referrerId = db.codes[refCode];
      if (!referrerId) refError = "ref_not_found";
      else if (referrerId === userId) refError = "ref_self";
      else if (now - (user.createdAt || 0) > WELCOME_GRACE_MS) {
        // Cuenta vieja: la caja es solo para cuentas recién
        // creadas que fijan el código al registrarse.
        refError = "ref_existing_account";
      } else {
        user.referredBy = referrerId;
        if (welcomesTodayFor(db, referrerId, now) >= MAX_WELCOMES_PER_REFERRER_DAY) {
          // Tope anti-alt: máximo 3 bienvenidas por referidor y
          // día. La caja queda diferida, no perdida.
          user.welcomeDeferred = true;
          refError = "ref_daily_cap";
        } else {
          user.welcome = newWelcome(now);
        }
      }
    }
    return { ...publicState(db, userId, now), refError };
  },

  /** El cliente aplicó la caja de bienvenida a su partida. */
  welcomeClaimed(db, userId, body, now) {
    const user = ensureUser(db, userId, cleanProfile(body), now);
    if (user.welcome && user.welcome.id === body.welcomeId) {
      const available = welcomeAvailable(user, now);
      user.welcome.released = (user.welcome.released || 0) + available;
      if (user.welcome.released >= user.welcome.gold)
        user.welcome.claimed = true;
    }
    return publicState(db, userId, now);
  },

  /** Reporte del contador acumulado de hierro generado: acredita el
   *  5% del incremento al referidor (con tope por tiempo). */
  report(db, userId, body, now) {
    const user = ensureUser(db, userId, cleanProfile(body), now);
    const total = Number(body.goldGeneratedTotal);
    if (!Number.isFinite(total) || total < 0) {
      return { __noWrite: true, value: { error: "bad_total" } };
    }
    if (user.goldReported === null || user.goldReported === undefined) {
      // Primer reporte: fija la base, no acredita el pasado.
      user.goldReported = total;
      user.goldReportedAt = now;
      return publicState(db, userId);
    }
    const delta = total - user.goldReported;
    const hours = Math.max(0, (now - (user.goldReportedAt || now)) / 3_600_000);
    user.goldReported = total;
    user.goldReportedAt = now;
    if (delta > 0 && user.referredBy) {
      const today = utcDayKey(now);
      if (user.creditedDayKey !== today) {
        user.creditedDayKey = today;
        user.creditedToday = 0;
      }
      const cap = Math.min(
        MAX_GENERATED_ALLOWANCE + MAX_GENERATED_PER_HOUR * hours,
        Math.max(0, MAX_CREDITED_PER_REFERRAL_DAY - (user.creditedToday || 0)),
      );
      const credited = Math.min(delta, cap);
      user.creditedToday = round2((user.creditedToday || 0) + credited);
      const earn = credited * REFERRAL_RATE;
      const referrer = db.users[user.referredBy];
      if (referrer) {
        referrer.pending = round2((referrer.pending || 0) + earn);
        referrer.totalEarned = round2((referrer.totalEarned || 0) + earn);
        user.generatedCredited = round2(
          (user.generatedCredited || 0) + credited,
        );
        user.earnedForReferrer = round2(
          (user.earnedForReferrer || 0) + earn,
        );
      }
    }
    return publicState(db, userId);
  },

  /** Reclamar el saldo: mueve pending a un reclamo nuevo con id
   *  único, SIEMPRE (aunque quede un reclamo anterior sin
   *  confirmar: ese se devuelve en claims[] para aplicarlo o
   *  re-confirmarlo, nunca bloquea el saldo nuevo). Los ids que
   *  el cliente declara ya aplicados se confirman aquí. */
  claim(db, userId, body, now) {
    const user = ensureUser(db, userId, cleanProfile(body), now);
    markClaimsApplied(user, body.appliedClaimIds);
    const amount = round2(user.pending || 0);
    if (amount > 0) {
      user.pending = 0;
      user.totalClaimed = round2((user.totalClaimed || 0) + amount);
      const claim = { id: crypto.randomUUID(), amount, applied: false };
      const list = Array.isArray(user.claims) ? [...user.claims] : [];
      // El reclamo legado sin confirmar entra en la lista antes
      // de pisar lastClaim, para no perderlo de claims[].
      if (user.lastClaim && !list.some((c) => c.id === user.lastClaim.id))
        list.push(user.lastClaim);
      user.claims = [...list, claim];
      user.lastClaim = claim;
    }
    return publicState(db, userId);
  },

  /** El cliente aplicó el reclamo a su hierro. */
  claimApplied(db, userId, body, now) {
    const user = ensureUser(db, userId, cleanProfile(body), now);
    markClaimsApplied(user, [body.claimId]);
    return publicState(db, userId);
  },
};

function markClaimsApplied(user, ids) {
  if (!Array.isArray(ids)) return;
  const wanted = new Set(ids.filter((x) => typeof x === "string"));
  if (!wanted.size) return;
  for (const claim of Array.isArray(user.claims) ? user.claims : [])
    if (wanted.has(claim.id)) claim.applied = true;
  if (user.lastClaim && wanted.has(user.lastClaim.id))
    user.lastClaim.applied = true;
}

// ------------------------------------------------------------------
// HTTP
// ------------------------------------------------------------------

function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "authorization, content-type");
  res.setHeader("access-control-allow-methods", "POST, OPTIONS");
  res.end(JSON.stringify(obj));
}

module.exports = async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, {});
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }
  if (!body || typeof body !== "object") {
    // Sin body parseado por la plataforma: leer el stream.
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    } catch {
      return send(res, 400, { error: "bad_json" });
    }
  }
  const action = actions[body.action];
  if (!action) return send(res, 400, { error: "bad_action" });
  const auth = String(req.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  let userId;
  try {
    ({ userId } = await verifyPrivyToken(token));
  } catch (error) {
    return send(res, 401, { error: String(error.message || "unauthorized") });
  }
  try {
    const now = Date.now();
    const viaSupabase = await supabaseAction(userId, body.action, body);
    const result =
      viaSupabase !== null
        ? viaSupabase
        : await mutateDb((db) => action(db, userId, body, now));
    if (result && result.error) return send(res, 400, result);
    return send(res, 200, { ok: true, ...result });
  } catch (error) {
    return send(res, 500, { error: String(error.message || "server_error") });
  }
};

// Para pruebas locales (no se usa en producción).
module.exports._test = {
  actions, emptyDb, verifyPrivyToken, publicState, mutateDb, normalizeState,
  supabaseAction, etagVariants, maskedId, WELCOME_GRACE_MS,
  MAX_WELCOMES_PER_REFERRER_DAY, MAX_CREDITED_PER_REFERRAL_DAY,
  welcomeAvailable, welcomesTodayFor,
};
