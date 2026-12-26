// Ghorzun — backend de referidos (función serverless de
// Vercel, v0.220: auditoría Cloudflare, altos y medios —
// dominio de sesión solo allow-list del servidor, challenge
// emitido por /api/gold verificado aquí, dispatch con Set
// explícito y código de referido con formato/own-property,
// gate de seguridad fail-closed sin reescribir el Blob en
// cada petición, migración legacy atómica por RPC con
// idempotencia y topes welcome para toda edad).
//
// POST /api/referrals  { action, ... }  con Authorization: Bearer
// <token de sesión firmado por la wallet de extensión del
// navegador> (v0.146: sin login por correo, sin wallet embebida,
// sin límite de usuarios y sin servidor de terceros; la
// identidad es la dirección de la wallet, verificada aquí
// recuperando la firma personal_sign).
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
// doc_conflict al cliente (fallo real del 2026-12-20). Al pasar
// a Supabase, la primera visita de cada wallet importa su
// registro del Blob (código, saldos, caja y reclamo) una sola vez.
// Migración v0.146: el registro de la cuenta anterior (correo)
// se renombra a la dirección de la wallet cuando el cliente lo
// reclama desde el mismo navegador (legacyUserId + prueba de
// la sesión anterior verificada en servidor, una sola vez),
// en Blob y en Supabase, sin perder código, caja ni saldos.
// Sin dependencias npm: fetch + node:crypto (aleatoriedad).
//
// Reglas (anti-abuso básico):
// - Código propio único de 6 caracteres alfanuméricos por wallet.
// - El código de referido se fija UNA vez, nunca el propio, y no
//   se puede cambiar. Caja de bienvenida una sola vez por wallet:
//   HIERRO aleatorio 100–2500 (crypto) + 1 ítem raro del equipo
//   (dos monedas v0.112; sin oro gratis desde v0.206,
//   anti-alt). El campo del protocolo sigue
//   llamándose `gold` por compatibilidad: el importe es hierro.
// - Quien refiere gana el 5% del HIERRO GENERADO por sus referidos
//   (producción forja/taller, ventas de mercado, recompensas de
//   objetivos/misiones y botín; el cliente reporta su contador
//   acumulado y aquí se acredita el incremento, con tope por
//   tiempo transcurrido). Se acumula como saldo reclamable. Con
//   el contrato de cobro desplegado, además cobra el 5% del ETH
//   de las compras de oro de sus referidos, en cadena.
// - Reclamos idempotentes: cada reclamo crea un id único; el
//   cliente lo aplica una vez a su partida y confirma.
// - CORRECCIÓN 2026-12-21 (auditoría, altos 1 y 5): la caja de
//   bienvenida es SOLO para wallets recién registradas que fijan
//   el código al registrarse (ventana de gracia de 1 h desde el
//   alta; una wallet vieja sin referido que pegue un código
//   recibe ref_existing_account y no cobra caja: no farmeable
//   con wallets alternas sobre la misma partida, que además va
//   ligada a la wallet en el cliente). El email no se acepta del
//   body ni se guarda ni se devuelve: la identidad es solo la
//   dirección firmada y el panel muestra nombre de usuario o
//   wallet abreviada. Los saldos y la idempotencia de reclamos
//   no cambian.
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

// v0.183 (auditoría 2026-12-21, altos A4/A5/A6 + C2):
// - Reporte de hierro generado con allowance acumulativo
//   prorrateado (4000/h, banco máx. 8000, sin suelo de 500 por
//   llamada: repetir reportes no acredita más), tope diario
//   por referido (2000) Y global por referidor (10000 de
//   hierro generado/día = 500 de saldo/día entre todos sus
//   referidos) y tope global de cajas de bienvenida (50/día
//   entre todos, además de 3/referidor/día).
// - Bienvenida y reclamos se entregaban una sola vez desde
//   el servidor (A6); v0.206 lo sustituye por reentrega
//   idempotente con el mismo id hasta confirmación del
//   cliente, para que una respuesta perdida no pierda la
//   recompensa ni la duplique.
// - Blob sin reescritura incondicional (A5): doc_conflict y
//   el cliente reintenta. Rate-limit por wallet e IP (C2).

"use strict";

const crypto = require("node:crypto");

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
// Ventana para fijar el código de referido tras registrar la wallet:
// pasado esto, la caja de bienvenida ya no se concede.
const WELCOME_GRACE_MS = 60 * 60_000;
const MAX_GENERATED_ALLOWANCE = 500;
// Anti-alt (v0.134, alto 3): máximo 3 cajas de bienvenida por
// referidor y día UTC; la caja se libera por tramos ligados a
// progreso real (20% al instante, +40% con 24 h de cuenta y
// 500 de hierro generado acreditado, resto con 72 h y 2000);
// y el 5% acredita como máximo 2000 de hierro generado por
// referido y día (máx. 100 de hierro/día por referido para
// quien refiere; antes ~150/hora por wallet alterna). Los
// saldos ya ganados se conservan intactos.
const MAX_WELCOMES_PER_REFERRER_DAY = 3;
const MAX_CREDITED_PER_REFERRAL_DAY = 2000;
// v0.183 anti-alt global (A4): topes entre TODOS los referidos
// de un referidor y de cajas en todo el juego por día UTC.
const MAX_CREDITED_PER_REFERRER_DAY = 10000;
const MAX_WELCOMES_GLOBAL_DAY = 50;
const MAX_CREDITED_GLOBAL_DAY = 50000; // v0.288: techo global del 5%
// Allowance de hierro generado acreditable (C2/A4, v0.206):
// prorrateado por tiempo sin suelo por llamada, acorde a la
// producción+botín tardíos (~6337/h a nivel 26); los topes
// diarios por referido/referidor siguen mandando.
const GENERATED_RATE_PER_HOUR = 7000;
const GENERATED_ALLOWANCE_MAX = 14000;
// v0.326 (medios 11/35): sin allowance inicial. El primer
// reporte fija la base y el allowance se acumula desde ahí
// (7000/h); Sybils ya no acreditan 2000 de hierro generado
// autodeclarado al instante para farmear caja/referido.
const GENERATED_ALLOWANCE_INITIAL = 0;

// ------------------------------------------------------------------
// Identidad por wallet (v0.146): la sesión es un mensaje firmado
// con personal_sign por la extensión del navegador. Aquí se
// verifica recuperando la dirección de la firma (keccak-256 +
// secp256k1, sin dependencias ni servidor de terceros): nadie
// puede actuar como otra wallet sin su clave.
// Token v2: base64url(JSON {v:2,address,domain,nonce,
// issuedAt,expiresAt,signature}), caducidad 24 h.
// Mensaje firmado (el cliente lo construye igual):
//   Ghorzun login\nDomain: …\nWallet: 0x…\nNonce: …\nIssued: ISO\nExpires: ISO
// ------------------------------------------------------------------

const KECCAK_RC = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an,
  0x8000000080008000n, 0x000000000000808bn, 0x0000000080000001n,
  0x8000000080008081n, 0x8000000000008009n, 0x000000000000008an,
  0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n,
  0x8000000000008003n, 0x8000000000008002n, 0x8000000000000080n,
  0x000000000000800an, 0x800000008000000an, 0x8000000080008081n,
  0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
const KECCAK_RHO = [
  0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15,
  21, 8, 18, 2, 61, 56, 14,
];
const MASK64 = (1n << 64n) - 1n;

function keccakF(state) {
  const rot = (x, n) =>
    n === 0 ? x : ((x << BigInt(n)) | (x >> BigInt(64 - n))) & MASK64;
  for (let round = 0; round < 24; round++) {
    const at = (i) => state[i] ?? 0n;
    const c = [];
    for (let x = 0; x < 5; x++)
      c[x] = at(x) ^ at(x + 5) ^ at(x + 10) ^ at(x + 15) ^ at(x + 20);
    const d = [];
    for (let x = 0; x < 5; x++)
      d[x] = (c[(x + 4) % 5] ?? 0n) ^ rot(c[(x + 1) % 5] ?? 0n, 1);
    for (let x = 0; x < 5; x++)
      for (let y = 0; y < 5; y++) state[x + 5 * y] = at(x + 5 * y) ^ (d[x] ?? 0n);
    const b = new Array(25).fill(0n);
    for (let x = 0; x < 5; x++)
      for (let y = 0; y < 5; y++)
        b[y + 5 * ((2 * x + 3 * y) % 5)] = rot(
          at(x + 5 * y),
          KECCAK_RHO[x + 5 * y] ?? 0,
        );
    for (let x = 0; x < 5; x++)
      for (let y = 0; y < 5; y++)
        state[x + 5 * y] =
          (b[x + 5 * y] ?? 0n) ^
          (~(b[((x + 1) % 5) + 5 * y] ?? 0n) &
            MASK64 &
            (b[((x + 2) % 5) + 5 * y] ?? 0n));
    state[0] = at(0) ^ (KECCAK_RC[round] ?? 0n);
  }
}

/** keccak-256 de unos bytes -> 32 bytes. */
function keccak256(data) {
  const rate = 136;
  const state = new Array(25).fill(0n);
  const padded = new Uint8Array(Math.ceil((data.length + 1) / rate) * rate);
  padded.set(data);
  padded[data.length] = (padded[data.length] ?? 0) | 0x01;
  padded[padded.length - 1] = (padded[padded.length - 1] ?? 0) | 0x80;
  for (let off = 0; off < padded.length; off += rate) {
    for (let i = 0; i < rate / 8; i++) {
      let lane = 0n;
      for (let j = 7; j >= 0; j--)
        lane = (lane << 8n) | BigInt(padded[off + i * 8 + j] ?? 0);
      state[i] = (state[i] ?? 0n) ^ lane;
    }
    keccakF(state);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 4; i++) {
    let lane = state[i] ?? 0n;
    for (let j = 0; j < 8; j++) {
      out[i * 8 + j] = Number(lane & 0xffn);
      lane >>= 8n;
    }
  }
  return out;
}

function bytesToHex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex) {
  const clean = hex.replace(/^0x/, "");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++)
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

const SECP_P =
  0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
const SECP_N =
  0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const SECP_G = [
  0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,
  0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n,
];

function modPow(base, exp, mod) {
  let result = 1n;
  let b = ((base % mod) + mod) % mod;
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    b = (b * b) % mod;
    e >>= 1n;
  }
  return result;
}

function ecAdd(p1, p2) {
  if (!p1) return p2;
  if (!p2) return p1;
  const [x1, y1] = p1;
  const [x2, y2] = p2;
  let slope;
  if (x1 === x2) {
    if ((y1 + y2) % SECP_P === 0n) return null;
    slope =
      ((3n * x1 * x1) % SECP_P) * modPow(2n * y1, SECP_P - 2n, SECP_P) % SECP_P;
  } else {
    slope =
      (((y2 - y1) % SECP_P + SECP_P) % SECP_P) *
      modPow(((x2 - x1) % SECP_P + SECP_P) % SECP_P, SECP_P - 2n, SECP_P) %
      SECP_P;
  }
  const x3 = (((slope * slope - x1 - x2) % SECP_P) + SECP_P) % SECP_P;
  const y3 = (((slope * (x1 - x3) - y1) % SECP_P) + SECP_P) % SECP_P;
  return [x3, y3];
}

function ecMul(k, point) {
  let result = null;
  let addend = point;
  let scalar = k;
  while (scalar > 0n) {
    if (scalar & 1n) result = ecAdd(result, addend);
    addend = ecAdd(addend, addend);
    scalar >>= 1n;
  }
  return result;
}

/** Recupera la dirección que firmó un hash de 32 bytes con una
 *  firma ECDSA de 65 bytes (r, s, v). Null si no es válida. */
function recoverAddress(hash, signatureHex) {
  try {
    const sig = hexToBytes(String(signatureHex));
    if (sig.length !== 65) return null;
    const r = BigInt("0x" + bytesToHex(sig.subarray(0, 32)));
    const s = BigInt("0x" + bytesToHex(sig.subarray(32, 64)));
    let v = sig[64] ?? 0;
    if (v >= 27) v -= 27;
    if (v !== 0 && v !== 1) return null;
    if (r <= 0n || r >= SECP_N || s <= 0n || s >= SECP_N) return null;
    const x = r;
    const alpha = (modPow(x, 3n, SECP_P) + 7n) % SECP_P;
    let y = modPow(alpha, (SECP_P + 1n) / 4n, SECP_P);
    if (modPow(y, 2n, SECP_P) !== alpha) return null;
    if (Number(y & 1n) !== v) y = SECP_P - y;
    const z = BigInt("0x" + bytesToHex(hash));
    const rInv = modPow(r, SECP_N - 2n, SECP_N);
    const u1 = (((-z) % SECP_N) + SECP_N) * rInv % SECP_N;
    const u2 = s * rInv % SECP_N;
    const point = ecAdd(ecMul(u1, SECP_G), ecMul(u2, [x, y]));
    if (!point) return null;
    const pub = new Uint8Array(64);
    pub.set(hexToBytes(point[0].toString(16).padStart(64, "0")), 0);
    pub.set(hexToBytes(point[1].toString(16).padStart(64, "0")), 32);
    return "0x" + bytesToHex(keccak256(pub).subarray(12));
  } catch {
    return null;
  }
}

const SESSION_MAX_TTL_MS = 24 * 60 * 60 * 1000;
// Allow-list del SERVIDOR (v0.220, alto A5): Origin/Referer
// nunca prueban dominio. localhost solo con
// SESSION_ALLOW_LOCALHOST=1 (desarrollo/tests).
const SESSION_DOMAINS = new Set([
  "orc-shelter.vercel.app",
  ...(process.env.SESSION_ALLOW_LOCALHOST === "1"
    ? ["localhost", "127.0.0.1"] : []),
  ...String(process.env.SESSION_DOMAINS || "")
    .split(",").map((x) => x.trim().toLowerCase()).filter(Boolean),
]);

/** Verifica el token de sesión v2 firmado por la wallet
 *  (v0.206): dominio + nonce + caducidad corta (24 h). Las
 *  sesiones v1 de 7 días ya no valen: hay que volver a firmar.
 *  El dominio firmado debe estar en la allow-list del
 *  servidor; Origin/Referer no cuentan. Devuelve
 *  { userId, domain, nonce, issuedAt, expiresAt }. */
function parseWalletToken(token, req) {
  if (!token || typeof token !== "string" || token.length > 8192)
    throw new Error("no_token");
  let payload;
  try {
    const b64 = token.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error("bad_token");
  }
  const address = String(payload?.address ?? "").toLowerCase();
  const domain = String(payload?.domain ?? "").toLowerCase();
  const nonce = String(payload?.nonce ?? "");
  const issuedAt = Number(payload?.issuedAt);
  const expiresAt = Number(payload?.expiresAt);
  const signature = payload?.signature;
  if (payload?.v !== 2 ||
      !/^0x[0-9a-f]{40}$/.test(address) ||
      !/^[a-z0-9.-]+$/.test(domain) || domain.includes("..") ||
      !/^[0-9a-f]{32}$/.test(nonce) ||
      !Number.isFinite(issuedAt) || !Number.isFinite(expiresAt) ||
      typeof signature !== "string")
    throw new Error("bad_token");
  void req;
  if (!SESSION_DOMAINS.has(domain))
    throw new Error("bad_domain");
  const now = Date.now();
  if (issuedAt > now + 60_000) throw new Error("bad_token");
  if (expiresAt <= now) throw new Error("expired");
  if (expiresAt - issuedAt > SESSION_MAX_TTL_MS + 60_000)
    throw new Error("bad_token");
  return { userId: address, domain, nonce, issuedAt, expiresAt, signature };
}
// v0.314 (menos consumo Vercel): recuperar la dirección
// ECDSA en JS puro (BigInt) era el coste fijo de CADA
// petición. La firma de un token no cambia: se cachea el
// éxito por hash del token en la instancia (tope 1024).
// Caducidad y dominio se siguen comprobando al parsear y
// revocación/challenge en cada petición, como siempre.
const verifiedTokenCache = new Map();
// v0.326 (run-6, medios 37/51/58): caché NEGATIVA de firmas
// inválidas. Repetir el mismo token malo ya no fuerza una
// recuperación ECDSA pura en JS por petición: el fallo se
// recuerda 60 s por hash del token (tope LRU 1024).
const failedTokenCache = new Map();
function rememberFailedToken(cacheKey) {
  while (failedTokenCache.size >= 1024) {
    const oldest = failedTokenCache.keys().next().value;
    if (oldest === undefined) break;
    failedTokenCache.delete(oldest);
  }
  failedTokenCache.delete(cacheKey);
  failedTokenCache.set(cacheKey, Date.now() + 60_000);
}
function verifyParsedWalletToken(session) {
  const { userId: address, domain, nonce, issuedAt, expiresAt, signature } =
    session;
  const cacheKey = crypto.createHash("sha256")
    .update(`${address}|${domain}|${nonce}|${issuedAt}|${expiresAt}|${signature}`)
    .digest("hex");
  const failedUntil = failedTokenCache.get(cacheKey);
  if (failedUntil && failedUntil > Date.now())
    throw new Error("bad_signature");
  const cachedUntil = verifiedTokenCache.get(cacheKey);
  if (cachedUntil && cachedUntil > Date.now())
    return { userId: address, domain, nonce, issuedAt, expiresAt };
  const message = [
    "Ghorzun login",
    `Domain: ${domain}`,
    `Wallet: ${address}`,
    `Nonce: ${nonce}`,
    `Issued: ${new Date(issuedAt).toISOString()}`,
    `Expires: ${new Date(expiresAt).toISOString()}`,
  ].join("\n");
  const msgBytes = new TextEncoder().encode(message);
  const prefix = new TextEncoder().encode(
    `\x19Ethereum Signed Message:\n${msgBytes.length}`,
  );
  const joined = new Uint8Array(prefix.length + msgBytes.length);
  joined.set(prefix);
  joined.set(msgBytes, prefix.length);
  const hash = keccak256(joined);
  const recovered = recoverAddress(hash, signature);
  if (!recovered || recovered.toLowerCase() !== address) {
    rememberFailedToken(cacheKey);
    throw new Error("bad_signature");
  }
  while (verifiedTokenCache.size >= 1024) {
    const oldest = verifiedTokenCache.keys().next().value;
    if (oldest === undefined) break;
    verifiedTokenCache.delete(oldest);
  }
  verifiedTokenCache.set(cacheKey, expiresAt);
  return { userId: address, domain, nonce, issuedAt, expiresAt };
}
function verifyWalletToken(token, req) {
  return verifyParsedWalletToken(parseWalletToken(token, req));
}


// ------------------------------------------------------------------
// Prueba de propiedad de la cuenta anterior (migración v0.146):
// reclamar el id anterior no basta. El cliente envía el token
// de su sesión anterior guardado en el navegador y aquí se
// verifica UNA vez contra el emisor de aquella sesión (JWT
// ES256 contra su JWKS público, o intercambio del refresh
// token). Sin prueba válida no se migra saldo ni referidos a
// ninguna wallet. Es el único contacto con el proveedor
// anterior y solo durante la migración; jugar, conectar y
// firmar ya no dependen de él.
// ------------------------------------------------------------------

const LEGACY_APP_ID = "cmxwk1kdb00ih0ikzjmz2ie5f";
let legacyJwksCache = { keys: null, at: 0 };
// v0.336 (bajos 59/69/70/117): kids desconocidos en caché
// negativa y refresco forzado como mucho cada 60 s; la
// caché JWKS vive 60 s (clave rotada/revocada sale pronto).
const legacyUnknownKids = new Map();
let legacyJwksLastFetchAt = 0;

async function verifyLegacyProof(legacyUserId, proof) {
  if (!legacyUserId || !proof || typeof proof !== "string" ||
      proof.length > 8192) return false;
  try {
    const parts = proof.split(".");
    if (parts.length === 3) {
      const decode = (part) =>
        JSON.parse(
          Buffer.from(
            part.replace(/-/g, "+").replace(/_/g, "/"),
            "base64",
          ).toString("utf8"),
        );
      const header = decode(parts[0]);
      const payload = decode(parts[1]);
      if (header.alg !== "ES256") return false;
      if (payload.iss !== "privy.io" || payload.aud !== LEGACY_APP_ID)
        return false;
      if (payload.sub !== legacyUserId) return false;
      if (!payload.exp || payload.exp * 1000 <= Date.now()) return false;
      // JWKS (v0.220): caché corta, refresco forzado si el kid
      // no está (clave rotada/revocada deja de verificar en
      // cuanto sale del JWKS) y NUNCA fallback a keys[0] ni
      // caché de conjuntos vacíos/malformados.
      const fetchJwks = async (force = false) => {
        if (!force && legacyJwksCache.keys &&
            Date.now() - legacyJwksCache.at <= 60_000)
          return legacyJwksCache.keys;
        // loop-9 fail-closed: la caché solo se sirve con
        // menos de 60 s. Antes, tras un refresco fallido,
        // la ventana anti-amplificación devolvía claves de
        // más de 60 s (una clave rotada/revocada seguía
        // verificando); ahora sin claves frescas se falla
        // cerrado hasta el siguiente intento permitido.
        if (Date.now() - legacyJwksLastFetchAt < 60_000) {
          return legacyJwksCache.keys &&
              Date.now() - legacyJwksCache.at <= 60_000
            ? legacyJwksCache.keys : null;
        }
        legacyJwksLastFetchAt = Date.now();
        const res = await fetch(
          `https://auth.privy.io/api/v1/apps/${LEGACY_APP_ID}/jwks.json`,
          { signal: AbortSignal.timeout(8000), redirect: "error" },
        );
        if (!res.ok) return null;
        const data = await res.json().catch(() => null);
        const keys = data && Array.isArray(data.keys)
          ? data.keys.filter((k) => k && typeof k.kid === "string")
          : [];
        if (!keys.length) return null;
        legacyJwksCache = { keys, at: Date.now() };
        return keys;
      };
      if ((legacyUnknownKids.get(header.kid) || 0) > Date.now())
        return false;
      let keys = legacyJwksCache.keys;
      if (!keys || Date.now() - legacyJwksCache.at > 60_000)
        keys = await fetchJwks();
      if (!keys) return false;
      let jwk = keys.find((k) => k.kid === header.kid);
      if (!jwk) {
        keys = await fetchJwks(true);
        if (!keys) return false;
        jwk = keys.find((k) => k.kid === header.kid);
      }
      if (!jwk) {
        if (legacyUnknownKids.size >= 256) legacyUnknownKids.clear();
        legacyUnknownKids.set(header.kid, Date.now() + 60_000);
        return false;
      }
      const key = require("node:crypto").createPublicKey({
        key: jwk,
        format: "jwk",
      });
      return require("node:crypto").verify(
        "sha256",
        Buffer.from(`${parts[0]}.${parts[1]}`),
        { key, dsaEncoding: "ieee-p1363" },
        Buffer.from(parts[2].replace(/-/g, "+").replace(/_/g, "/"), "base64"),
      );
    }
    // Refresh token de la sesión anterior: intercambio único.
    const res = await fetch("https://auth.privy.io/api/v1/sessions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "privy-app-id": LEGACY_APP_ID,
      },
      body: JSON.stringify({ refresh_token: proof }),
      signal: AbortSignal.timeout(8000), redirect: "error",
    });
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    if (!data) return false;
    return (data.user && data.user.id) === legacyUserId ||
      data.user_id === legacyUserId ||
      data.id === legacyUserId;
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------
// Documento legacy de referidos en Supabase (v0.473)
// ------------------------------------------------------------------

// ------------------------------------------------------------------
// Almacén principal Supabase (v0.243): el documento entero vive
// en public.ghorzun_docs (key/doc/version, CAS por version) y
// v0.473 (orden del usuario): Supabase es la ÚNICA fuente;
// sin variables se falla cerrado, sin respaldo ni
// importación.
// Lecturas de gate/solo-lectura cacheadas unos segundos en la
// instancia y escritura solo si el documento cambió de verdad:
// nada de reescribir el almacén entero en cada petición ni en
// peticiones rate-limited (esas ni llegan aquí).
// ------------------------------------------------------------------
const DOC_KEY = "referrals";
const DOC_CACHE_TTL_MS = 5_000;
let docCache = { db: null, etag: null, backend: null, at: 0 };
let docProbe = { ready: null, at: 0 };

function supabaseDocHeaders(cfg, extra = {}) {
  return {
    apikey: cfg.key,
    authorization: `Bearer ${cfg.key}`,
    "content-type": "application/json",
    ...extra,
  };
}
async function supabaseDocRead(cfg, key = DOC_KEY) {
  const res = await fetch(
    `${cfg.url}/rest/v1/ghorzun_docs?key=eq.${encodeURIComponent(key)}&select=doc,version`,
    { headers: supabaseDocHeaders(cfg), signal: AbortSignal.timeout(8000), redirect: "error" },
  );
  if (res.status === 404 || res.status === 400) {
    const detail = await res.text().catch(() => "");
    if (/ghorzun_docs|PGRST|42P01/.test(detail)) return { missing: true };
    throw new Error(`supabase_doc_read_${res.status}`);
  }
  if (!res.ok) throw new Error(`supabase_doc_read_${res.status}`);
  // loop-10: un error de lectura/parseo NO es ausencia del
  // documento legacy; tratarlo como vacío creaba la welcome
  // limpia y duplicaba caja/referido.
  let rows;
  try {
    rows = await res.json();
  } catch {
    throw new Error("referral_backend_unavailable: no se pudo leer tu registro anterior; inténtalo de nuevo en unos segundos");
  }
  if (!Array.isArray(rows))
    throw new Error("referral_backend_unavailable: no se pudo leer tu registro anterior; inténtalo de nuevo en unos segundos");
  if (!rows.length) return { row: null };
  const row = rows[0];
  // loop-11: documento legacy malformado = fail-closed,
  // nunca ausencia. Antes solo se validaba `users` y un
  // codes/migrated/prunedUsers corrupto se normalizaba a
  // {} (ausencia), reabriendo welcome/referido/migración
  // y pisando el documento al escribir. Campo ausente
  // (documento viejo) sigue siendo válido; presente y
  // malformado, no.
  const doc = row && row.doc;
  const plain = (v) => v && typeof v === "object" &&
    !Array.isArray(v);
  if (!plain(doc))
    throw new Error("referral_backend_unavailable: no se pudo leer tu registro anterior; inténtalo de nuevo en unos segundos");
  const knownMaps = key === DOC_KEY
    ? ["users", "codes", "migrated", "prunedUsers",
        "sessionRevocations", "sessionEpochs", "rateLimits",
        "sessionFirstSeen"]
    : ["balances", "burnIntents", "sessionRevocations",
        "sessionEpochs", "sessionChallenges", "sessionSeen"];
  for (const field of knownMaps)
    if (doc[field] !== undefined && !plain(doc[field]))
      throw new Error("referral_backend_unavailable: no se pudo leer tu registro anterior; inténtalo de nuevo en unos segundos");
  if (key === DOC_KEY) {
    if (plain(doc.users) &&
        Object.values(doc.users).some((u) => !plain(u)))
      throw new Error("referral_backend_unavailable: no se pudo leer tu registro anterior; inténtalo de nuevo en unos segundos");
    for (const field of ["codes", "migrated"])
      if (plain(doc[field]) &&
          Object.values(doc[field])
            .some((v) => typeof v !== "string"))
        throw new Error("referral_backend_unavailable: no se pudo leer tu registro anterior; inténtalo de nuevo en unos segundos");
  }
  return { row };
}
async function supabaseDocInsert(cfg, db) {
  const res = await fetch(`${cfg.url}/rest/v1/ghorzun_docs`, {
    method: "POST",
    headers: supabaseDocHeaders(cfg, {
      prefer: "return=representation,resolution=ignore-duplicates",
    }),
    body: JSON.stringify({ key: DOC_KEY, doc: db, version: 1 }),
    signal: AbortSignal.timeout(15000), redirect: "error",
  });
  if (!res.ok) throw new Error(`supabase_doc_insert_${res.status}`);
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}
async function supabaseDocWrite(cfg, db, version, key = DOC_KEY) {
  const res = await fetch(
    `${cfg.url}/rest/v1/ghorzun_docs?key=eq.${encodeURIComponent(key)}&version=eq.${encodeURIComponent(version)}`,
    {
      method: "PATCH",
      headers: supabaseDocHeaders(cfg, { prefer: "return=representation" }),
      body: JSON.stringify({
        doc: db, version: Number(version) + 1,
        updated_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(15000), redirect: "error",
    },
  );
  if (!res.ok) throw new Error(`supabase_doc_write_${res.status}`);
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows.length > 0;
}
function cacheDoc(db, etag, backend) {
  docCache = { db, etag, backend, at: Date.now() };
  return { db, etag, backend };
}
/** Lectura del documento legacy: solo Supabase (v0.473).
 *  Con {cached:true} (gate y solo-lectura) reutiliza la copia
 *  de la instancia durante DOC_CACHE_TTL_MS. */
async function docRead(opts = {}) {
  if (opts.cached && docCache.db &&
      Date.now() - docCache.at < DOC_CACHE_TTL_MS)
    return { db: docCache.db, etag: docCache.etag, backend: docCache.backend };
  const cfg = supabaseConfig();
  try {
    const { row, missing } = await supabaseDocRead(cfg);
    if (missing) {
      docProbe = { ready: false, at: Date.now() };
      throw new Error("backend_unavailable: pega supabase-referrals.sql actualizado");
    }
    docProbe = { ready: true, at: Date.now() };
    if (row) return cacheDoc(normalizeDb(row.doc), row.version, "supabase");
      // Sin fila: aún no hay documento legacy; el relacional
      // de Supabase manda y la primera escritura lo crea.
      return cacheDoc(normalizeDb(emptyDb()), null, "supabase");
  } catch (error) {
    docProbe = { ready: false, at: Date.now() };
    throw error;
  }
}
async function storeWrite(db, etag, backend) {
  void backend;
  const cfg = supabaseConfig();
  if (etag === null || etag === undefined) {
    const inserted = await supabaseDocInsert(cfg, db);
    if (!inserted) return false;
    cacheDoc(db, inserted.version, "supabase");
    return true;
  }
  const ok = await supabaseDocWrite(cfg, db, etag);
  if (ok) cacheDoc(db, Number(etag) + 1, "supabase");
  return ok;
}

/** Lee, aplica la mutación (pura sobre db) y escribe con
 *  concurrencia optimista (A5, v0.183): SIN reescritura
 *  incondicional. Si el etag no casa tras los reintentos se
 *  lanza doc_conflict y el cliente reintenta la acción; nunca
 *  se pisa el saldo de otra petición ni se duplica un reclamo. */
let mutateQueue = Promise.resolve();
let mutatePending = 0;
async function mutateDb(mutator) {
  if (mutatePending >= 200)
    throw new Error("rate_limited: demasiadas mutaciones en curso");
  mutatePending++;
  const run = mutateQueue.then(() => mutateDbInner(mutator));
  mutateQueue = run.catch(() => undefined);
  try { return await run; } finally { mutatePending--; }
}
async function mutateDbInner(mutator) {
  for (let attempt = 0; attempt < 20; attempt++) {
    // v0.314: base cacheada si es reciente (CAS protege) y
    // copia nativa; antes cada mutación releía el documento
    // entero de Supabase y lo stringificaba/parseaba 3 veces.
    const read = attempt === 0 && docCache.db &&
        Date.now() - docCache.at < 2_500
      ? { db: docCache.db, etag: docCache.etag, backend: docCache.backend }
      : await docRead();
    const { etag, backend } = read;
    const before = JSON.stringify(read.db);
    // Copia propia: mutar no contamina la caché de lecturas.
    const db = structuredClone(read.db);
    const result = mutator(db);
    if (result && result.__noWrite) return result.value;
    // Solo se escribe si cambió de verdad (v0.243).
    if (JSON.stringify(db) === before) return result;
    if (await storeWrite(db, etag, backend)) return result;
    docCache = { db: null, etag: null, backend: null, at: 0 };
    await new Promise((r) =>
      setTimeout(r, 40 + Math.random() * 160 * (attempt + 1)),
    );
  }
  throw new Error("doc_conflict: reintenta la acción");
}

// ------------------------------------------------------------------
// Supabase (PostgREST + RPC atómica); Blob como respaldo mientras
// las tablas no existan o falten las variables de entorno.
// ------------------------------------------------------------------

let supabaseProbe = { ready: null, at: 0 };

function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  // v0.473 (orden del usuario): Supabase es la ÚNICA fuente;
  // ya no hay respaldo. Sin ambas variables se falla cerrado
  // con error claro en vez de resucitar estado viejo.
  if (Boolean(url) !== Boolean(key))
    throw new Error("supabase_config_partial");
  if (!url) throw new Error("supabase_config_missing");
  if (!/^https:\/\//.test(url) &&
      !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url))
    throw new Error("supabase_config_insecure");
  return { url, key };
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
    signal: AbortSignal.timeout(8000), redirect: "error",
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
    signal: AbortSignal.timeout(8000), redirect: "error",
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

/** Fila de la wallet en Supabase (created_at, referred_by) o
 *  null si aún no existe. Lanza con err.missing si las tablas
 *  aún no existen. */
async function supabaseUserRow(cfg, userId) {
  // v0.245: búsqueda sin importar mayúsculas; si la fila quedó
  // con clave checksum se renombra a minúsculas (si no existe
  // ya la de minúsculas) para que el RPC la encuentre.
  const key = String(userId).toLowerCase();
  const rows = await supabaseGet(
    cfg,
    `ghorzun_users?user_id=ilike.${encodeURIComponent(key)}&select=user_id,created_at,referred_by`,
  );
  const exact = rows.find((r) => r.user_id === key);
  if (exact) return exact;
  const other = rows.find(
    (r) => String(r.user_id || "").toLowerCase() === key);
  if (!other) return null;
  try {
    await supabaseWrite(
      cfg, "PATCH",
      `ghorzun_users?user_id=eq.${encodeURIComponent(other.user_id)}`,
      { user_id: key },
    );
    return { ...other, user_id: key };
  } catch {
    // Fail-closed (v0.255): devolver la fila checksum hacía
    // que el RPC creara otra identidad en minúsculas.
    throw new Error("referral_backend_unavailable: identidad duplicada por mayúsculas");
  }
}

/** Escritura PostgREST (POST/PATCH/DELETE) para la migración
 *  de la cuenta anterior; err.missing si faltan las tablas. */
async function supabaseWrite(cfg, method, path, payload) {
  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: cfg.key,
      authorization: `Bearer ${cfg.key}`,
      "content-type": "application/json",
      prefer: "return=minimal",
    },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(8000), redirect: "error",
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    const code = data && data.code ? String(data.code) : `http_${res.status}`;
    const err = new Error(`supabase_${code}`);
    err.missing =
      res.status === 404 || code === "PGRST205" || code === "42P01";
    throw err;
  }
}

/** RPC genérica de Supabase con err.missing si la función
 *  aún no existe (SQL antiguo sin pegar). */
async function supabaseRpcFn(cfg, fn, args) {
  const res = await fetch(`${cfg.url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: cfg.key,
      authorization: `Bearer ${cfg.key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(8000), redirect: "error",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const code = data && data.code ? String(data.code) : `http_${res.status}`;
    const err = new Error(`supabase_${code}`);
    err.missing =
      res.status === 404 || code === "PGRST202" || code === "42P01" ||
      code === "42883";
    throw err;
  }
  return data;
}

/** Migración legacy ATÓMICA en Supabase (v0.220): una sola
 *  RPC transaccional con tabla de idempotencia
 *  ghorzun_migrated_legacy; concurrencia y reintentos ya no
 *  duplican saldos. Si el registro legacy solo existe en el
 *  Blob, se importa por la RPC idempotente equivalente en
 *  vez de confirmar falsamente y perder la prueba. Si el SQL
 *  nuevo no está pegado, falla cerrado. */
async function migrateLegacySupabase(userId, legacyUserId) {
  const cfg = supabaseConfig();
  if (!cfg) return null;
  let result;
  try {
    result = await supabaseRpcFn(cfg, "ghorzun_migrate_legacy", {
      p_user_id: userId, p_legacy_id: legacyUserId,
    });
  } catch (error) {
    if (error && error.missing)
      throw new Error(
        "referral_backend_unavailable: pega supabase-referrals.sql actualizado para migrar la cuenta anterior",
      );
    throw error;
  }
  if (result && result.migrated === true) return true;
  if (result && result.found === true) return false;
  // No existe en Supabase: puede vivir solo en el Blob.
  let legacyRecord = null;
  try {
    const { db } = await docRead();
    legacyRecord = db.users[legacyUserId] || null;
    if (!legacyRecord && db.migrated && db.migrated[legacyUserId])
      return db.migrated[legacyUserId] === userId;
  } catch {
    // loop-10: error de lectura legacy != ausencia; se
    // bloquea hasta resolver en vez de seguir y crear una
    // welcome limpia encima.
    throw new Error(
      "referral_backend_unavailable: no se pudo comprobar tu registro anterior; inténtalo de nuevo en unos segundos");
  }
  if (!legacyRecord) return false; // no confirmar sin migrar nada
  const { email: _email, ...clean } = legacyRecord;
  const imported = await supabaseRpcFn(
    cfg, "ghorzun_migrate_legacy_blob",
    { p_user_id: userId, p_legacy_id: legacyUserId, p_record: clean },
  );
  return Boolean(imported && imported.migrated === true);
}

/** ¿Existe registro legacy previo en alguna fuente?
 *  (loop-9, como gold v0.593): sin registro no se reclama
 *  el binding Privy, porque la marca quedaba como
 *  tombstone y bloqueaba la migración real posterior.
 *  Fuentes: ledger/compras/intenciones gold, documento de
 *  referidos y fila relacional de referidos. Falla cerrado
 *  ante errores de lectura. */
async function legacyRecordExists(legacyUserId, goldDb) {
  try {
    if (goldDb && (goldDb.balances?.[legacyUserId] ||
        Object.values(goldDb.purchases || {}).some(
          (pp) => pp && pp.userId === legacyUserId) ||
        Object.values(goldDb.burnIntents || {}).some(
          (i) => i && i.userId === legacyUserId) ||
        Object.values(goldDb.economyTxs || {}).some(
          (x) => x && x.userId === legacyUserId) ||
        Object.keys(goldDb.intents || {}).some(
          (k) => k.startsWith(legacyUserId + ":"))))
      return true;
    const { db } = await docRead();
    if (db && (db.users?.[legacyUserId] ||
        db.migrated?.[legacyUserId]))
      return true;
    const cfg = supabaseConfig();
    if (cfg) {
      const rows = await supabaseGet(cfg,
        `ghorzun_users?user_id=eq.${encodeURIComponent(legacyUserId)}&select=user_id`);
      if (rows.length) return true;
    }
    return false;
  } catch {
    // loop-10: si no se puede leer, no se afirma ausencia;
    // el llamador bloquea (welcome/binding) hasta resolver.
    throw new Error(
      "referral_backend_unavailable: no se pudo comprobar tu registro anterior; inténtalo de nuevo en unos segundos");
  }
}

/** Migración de la cuenta anterior reclamada (v0.146): solo
 *  en la fuente activa, con prueba verificada. */
async function migrateLegacy(userId, body) {
  const legacyUserId = String(body.legacyUserId || "");
  if (!legacyUserId || legacyUserId === userId) return false;
  const goldDb = await readGoldDoc();
  // v0.593 (run-8): ya ligado a esta wallet = no reverificar
  // contra Privy en cada petición.
  const preBound = goldDb?.legacyBinding?.[legacyUserId] ||
    goldDb?.migrated?.[legacyUserId];
  if (preBound && preBound !== userId) return false;
  // loop-9: sin registro legacy previo no se reclama el
  // binding (ni se verifica la prueba): nada que migrar.
  if (!preBound &&
      !(await legacyRecordExists(legacyUserId, goldDb)))
    return false;
  if (!preBound) {
    if (rateLimited(`legacy-proof:${userId}`, 30)) return false;
    if (!(await verifyLegacyProof(legacyUserId,
        String(body.legacyProof || ""))))
      return false;
  }
  // v0.336 (bajos 63/71): sin leer el documento gold no se
  // migra, también en Blob (antes fallaba abierto).
  if (!goldDb) return false;
  // v0.460 (run-7 #23): ligadura y migración son marcas
  // distintas; reclamar la ligadura ya no finge la migración
  // gold ni deja el ledger varado.
  const bound = goldDb?.legacyBinding?.[legacyUserId] ||
    goldDb?.migrated?.[legacyUserId];
  if (bound && bound !== userId) return false;
  // Reclamo atómico compartido gold/referrals (bajo 63).
  if (supabaseConfig()) {
    try {
      const claimed = await supabaseRpcFn(
        supabaseConfig(), "ghorzun_claim_legacy_binding",
        { p_user_id: userId, p_legacy_id: legacyUserId });
      if (!(claimed === true || (claimed && claimed.claimed === true)))
        return false;
    } catch { return false; }
  } else if (!bound) {
    // Blob: reclamar en el documento gold (CAS) antes de
    // migrar referidos; si otro ganó, no se migra.
    try {
      const won = await mutateGoldDoc((db) => {
        db.legacyBinding = db.legacyBinding &&
          typeof db.legacyBinding === "object" ? db.legacyBinding : {};
        const existing = db.legacyBinding[legacyUserId] ||
          (db.migrated && db.migrated[legacyUserId]);
        if (existing) return existing === userId;
        db.legacyBinding[legacyUserId] = userId;
        return true;
      });
      if (!won) return false;
    } catch { return false; }
  }
  if (supabaseConfig()) {
    return (await migrateLegacySupabase(userId, legacyUserId)) === true;
  }
  const result = await mutateDb((db) => {
    const done = migrateLegacyDb(db, userId, legacyUserId);
    return done
      ? { legacyMigrated: true }
      : { __noWrite: true, value: { legacyMigrated: false } };
  });
  return Boolean(result && result.legacyMigrated);
}

/** Acción vía Supabase (v0.206, un solo backend): si Supabase
 *  está configurado es LA fuente de referidos y cualquier
 *  fallo cierra en error (referral_backend_unavailable) en
 *  vez de caer al Blob y duplicar bienvenida/reclamo. Blob
 *  solo se usa cuando Supabase no está configurado. La
 *  importación única del registro Blob anterior se conserva
 *  para no perder cuentas ya creadas allí. */
async function supabaseAction(userId, action, body) {
  const cfg = supabaseConfig();
  if (!cfg) return null;
  const now = Date.now();
  // El email no se acepta del body (identidad = firma de la
  // wallet): se quita antes de cualquier RPC para que ni la
  // función SQL antigua lo guarde, igual que el reclamo de la
  // cuenta anterior (ya migrado en esta capa). El nombre
  // visible sí puede venir del cliente porque es el nombre de
  // usuario de la propia wallet autenticada.
  // v0.336 (bajos 131/143): allow-list por acción antes del
  // RPC; nada de campos internos (ip, etc.) inyectados.
  const ALLOWED = {
    me: ["action", "name", "refCode"],
    welcomeClaimed: ["action", "name", "welcomeAppliedTotal", "welcomeId"],
    report: ["action", "name", "goldGeneratedTotal"],
    claim: ["action", "name", "appliedClaimIds"],
    claimApplied: ["action", "name", "claimId"],
    import: ["code", "name", "createdAt", "referredBy", "welcome",
      "welcomeDeferred", "pending", "totalEarned", "totalClaimed",
      "claims", "lastClaim", "goldReported", "goldReportedAt",
      "generatedAllowance", "generatedCredited", "earnedForReferrer",
      "creditedDayKey", "creditedToday", "creditedGlobalDayKey",
      "creditedGlobalToday"],
  };
  const allowed = new Set(ALLOWED[action] || ["action", "name"]);
  const cleanBody = {};
  for (const k of Object.keys(body)) if (allowed.has(k)) cleanBody[k] = body[k];
  if (Array.isArray(cleanBody.appliedClaimIds))
    cleanBody.appliedClaimIds = cleanBody.appliedClaimIds
      .filter((x) => typeof x === "string" && x.length <= 64).slice(0, 50);
  if (typeof cleanBody.name === "string")
    cleanBody.name = cleanName(cleanBody.name);
  if (typeof cleanBody.refCode === "string")
    cleanBody.refCode = cleanBody.refCode.slice(0, 16);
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
        const { db } = await docRead();
        const legacy = db.users[userId];
        if (legacy) {
          const { email: _email, ...legacyClean } = legacy;
          await supabaseRpc(cfg, userId, "import", legacyClean);
          row = await supabaseUserRow(cfg, userId);
        }
      } catch (error) {
        // Fail-closed (v0.311, run-5 alto A5): si el Blob
        // legacy no se puede leer, NO se crea la wallet limpia
        // en Supabase (eso duplicaba caja de bienvenida y
        // perdía el referido). Solo si Blob ni siquiera está
        // configurado no hay legacy que importar.
        throw new Error(
            "referral_backend_unavailable: no se pudo comprobar tu registro anterior; inténtalo de nuevo en unos segundos",
          );
      }
    }
    if (action === "report" && row) {
      // Anti-alt también contra la función SQL antigua: se
      // recorta el total reportado a lo acreditable por tiempo
      // prorrateado SIN suelo por llamada (7000/h; loop-14:
      // fuera el +25 por reporte, que se renovaba en cada
      // llamada) antes del RPC. La base es high-water: un
      // total menor que gold_reported se eleva a la base, así
      // bajar el contador y volver a subirlo no re-acredita
      // lo ya acreditado (la función SQL debe aplicar la
      // misma semántica: gold_reported = GREATEST(previo,
      // reportado) y acreditar solo sobre el máximo).
      try {
        const rows = await supabaseGet(
          cfg,
          `ghorzun_users?user_id=ilike.${encodeURIComponent(userId)}&select=gold_reported,gold_reported_at`,
        );
        const r = rows[0];
        const total = Number(body.goldGeneratedTotal);
        if (r && r.gold_reported !== null && Number.isFinite(total)) {
          const hours = Math.max(
            0,
            (Date.now() - Date.parse(r.gold_reported_at || new Date().toISOString())) / 3_600_000,
          );
          const cap = GENERATED_RATE_PER_HOUR * hours;
          const base = Number(r.gold_reported);
          const clipped = Math.min(Math.max(total, base),
            base + cap);
          if (clipped !== total)
            body = { ...body, goldGeneratedTotal: clipped };
        }
      } catch {
        // Sin lectura: el RPC aplica su propio tope.
      }
    }
    if (
      action === "me" &&
      typeof body.refCode === "string" &&
      body.refCode.trim() &&
      (!row || !row.referred_by)
    ) {
      // Topes welcome para TODA edad (v0.220): antes las
      // wallets nuevas dependían solo del SQL desplegado.
      // Wallet vieja sin referido: además, la caja es solo
      // para recién registradas (ref_existing_account).
      // Código inexistente o propio: lo resuelve el RPC.
      // loop-10: crear la welcome exige haber podido leer el
      // registro legacy; un error de lectura bloquea hasta
      // resolver y un registro legacy sin importar también.
      try {
        const { db } = await docRead();
        const legacyUser = db.users[userId];
        if (legacyUser && (legacyUser.welcome ||
            legacyUser.referredBy))
          throw new Error(
            "referral_backend_unavailable: tu registro anterior aún no se importó; inténtalo de nuevo en unos segundos");
      } catch (error) {
        if (String(error?.message || "")
            .startsWith("referral_backend_unavailable"))
          throw error;
        throw new Error(
          "referral_backend_unavailable: no se pudo comprobar tu registro anterior; inténtalo de nuevo en unos segundos");
      }
      const code = body.refCode.trim().toUpperCase();
      const owners = await supabaseGet(
        cfg,
        `ghorzun_users?code=eq.${encodeURIComponent(code)}&select=user_id`,
      );
      const ownerId = owners[0] && owners[0].user_id;
      if (ownerId && ownerId !== userId) {
        // Topes welcome: los aplica el SQL con advisory locks
        // y welcome_deferred (v0.255). Borrar refCode aquí
        // nacía la wallet sin referred_by y bloqueaba la
        // bienvenida para siempre; ya no se borra por cap.
      }
      if (ownerId && ownerId !== userId && !refErrorOverride &&
          row &&
          Date.now() - Date.parse(row.created_at) > WELCOME_GRACE_MS) {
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
    // Reentrega idempotente (v0.206): NO se marca entregado
    // antes de responder. Bienvenida y reclamos vuelven con
    // el mismo id hasta que el cliente confirma
    // (welcomeClaimed/claimApplied); el cliente deduplica.
    if (refErrorOverride && state && !state.error)
      state.refError = refErrorOverride;
    // Dirección de quien refirió para el contrato de cobro: la
    // función SQL no la devuelve; se lee de la fila propia.
    if (state && !state.error && state.referredByAddress === undefined) {
      try {
        // v0.314: fuera de "me" el referido no cambia en esta
        // petición; se reutiliza la fila ya leída al entrar.
        const fresh = row && action !== "me"
          ? row
          : await supabaseUserRow(cfg, userId);
        state.referredByAddress =
          fresh && /^0x[0-9a-fA-F]{40}$/.test(fresh.referred_by || "")
            ? String(fresh.referred_by).toLowerCase()
            : null;
      } catch {
        state.referredByAddress = null;
      }
    }
    return state;
  } catch (error) {
    if (error && error.missing) {
      supabaseProbe = { ready: false, at: now };
      throw new Error(
        "referral_backend_unavailable: Supabase configurado pero sin tablas; pega supabase-referrals.sql",
      );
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
      name: cleanProfile({ name: r.name }).name,
      registeredAt: r.registeredAt,
      generated: round2(Number(r.generated) || 0),
      earned: round2(Number(r.earned) || 0),
    }));
  }
  return state;
}

/** Identificador enmascarado para referidos sin nombre visible:
 *  wallet abreviada si el id ya es una dirección. */
function maskedId(userId) {
  const id = String(userId);
  if (/^0x[0-9a-fA-F]{40}$/.test(id))
    return `${id.slice(0, 6)}…${id.slice(-4)}`;
  return `orco·${id.slice(-6)}`;
}

// ------------------------------------------------------------------
// Modelo de datos
// ------------------------------------------------------------------

// Reinicio total v0.638: el doc anterior se descarta
// (identidad/código/referido viven en ghorzun_users con
// contadores a cero; bienvenidas viejas no se cobran).
// Solo sobreviven las sesiones.
const RESET_EPOCH = 638;
function emptyDb() {
  return {
    version: 1, resetEpoch: RESET_EPOCH,
    users: {}, codes: {}, migrated: {}, prunedUsers: {},
    sessionRevocations: {}, sessionEpochs: {}, rateLimits: {},
    sessionFirstSeen: {},
  };
}

function normalizeDb(db) {
  if (!db || typeof db !== "object") return emptyDb();
  if (db.resetEpoch !== RESET_EPOCH) {
    const out = emptyDb();
    for (const key of [
      "sessionRevocations", "sessionEpochs", "sessionFirstSeen",
    ]) {
      if (db[key] && typeof db[key] === "object") out[key] = db[key];
    }
    return out;
  }
  db.users = db.users && typeof db.users === "object" ? db.users : {};
  db.codes = db.codes && typeof db.codes === "object" ? db.codes : {};
  db.migrated =
    db.migrated && typeof db.migrated === "object" ? db.migrated : {};
  db.prunedUsers = db.prunedUsers &&
    typeof db.prunedUsers === "object" ? db.prunedUsers : {};
  // Registro de seguridad v0.206 (revocación + rate-limit
  // persistente) aunque los datos de referidos vivan en
  // Supabase: un solo sitio para matar sesiones.
  for (const key of [
    "sessionRevocations", "sessionEpochs", "rateLimits", "sessionFirstSeen",
  ]) {
    db[key] = db[key] && typeof db[key] === "object" ? db[key] : {};
  }
  // v0.245: claves de wallet siempre en minúsculas (renombra
  // una checksum heredada; si ya existe la de minúsculas manda
  // esa). El referredBy guardado también se normaliza.
  for (const map of [db.users, db.sessionEpochs, db.sessionFirstSeen]) {
    for (const key of Object.keys(map)) {
      if (!/^0x[0-9a-fA-F]{40}$/.test(key) || key === key.toLowerCase())
        continue;
      if (!(key.toLowerCase() in map)) map[key.toLowerCase()] = map[key];
      delete map[key];
    }
  }
  for (const user of Object.values(db.users)) {
    if (user && typeof user.referredBy === "string")
      user.referredBy = user.referredBy.toLowerCase();
  }
  return db;
}

/** Migra el registro de la cuenta anterior (correo) a la wallet
 *  que lo reclama desde el mismo navegador (v0.146), en el Blob:
 *  renombra el registro y repunta códigos y referidos; si la
 *  wallet ya tenía registro, fusiona saldos y reclamos sin
 *  duplicar y conserva su código. Una sola vez (db.migrated).
 *  Devuelve true si quedó confirmado para ESTA wallet. */
function migrateLegacyDb(db, userId, legacyUserId, now = Date.now()) {
  if (!legacyUserId || legacyUserId === userId) return false;
  db.migrated =
    db.migrated && typeof db.migrated === "object" ? db.migrated : {};
  if (db.migrated[legacyUserId])
    return db.migrated[legacyUserId] === userId;
  const legacy = db.users[legacyUserId];
  // v0.336 (bajo 67): sin registro legacy no se confirma ni
  // se deja tombstone.
  if (!legacy) return false;
  if (legacy) {
    const user = db.users[userId];
    if (!user) {
      db.users[userId] = legacy;
      if (legacy.code) db.codes[legacy.code] = userId;
    } else {
      // loop-12: saldos exactos al fusionar, sin round2.
      user.pending = (user.pending || 0) + (legacy.pending || 0);
      user.totalEarned =
        (user.totalEarned || 0) + (legacy.totalEarned || 0);
      user.totalClaimed =
        (user.totalClaimed || 0) + (legacy.totalClaimed || 0);
      if (!user.welcome && legacy.welcome) user.welcome = legacy.welcome;
      // v0.336 (bajos 105/106/109): fusionar progreso sin
      // crear auto-referido.
      user.welcomeDeferred = Boolean(
        user.welcomeDeferred || legacy.welcomeDeferred) && !user.welcome;
      user.generatedCredited = Math.max(
        user.generatedCredited || 0, legacy.generatedCredited || 0);
      user.earnedForReferrer = Math.max(
        user.earnedForReferrer || 0, legacy.earnedForReferrer || 0);
      user.generatedAllowance = Math.max(
        user.generatedAllowance || 0, legacy.generatedAllowance || 0);
      if ((legacy.goldReported || 0) > (user.goldReported || 0)) {
        user.goldReported = legacy.goldReported;
        user.goldReportedAt = legacy.goldReportedAt;
      }
      // loop-12: los contadores diarios se SUMAN (son la
      // misma persona en dos registros) con tope al cap
      // diario, contando solo lo acreditado hoy; Math.max
      // dejaba hueco para acreditar el cap dos veces.
      const mergeDay = utcDayKey(now);
      const sumToday = (a, aDay, b, bDay, cap) => Math.min(cap,
        (aDay === mergeDay ? a || 0 : 0) +
        (bDay === mergeDay ? b || 0 : 0));
      user.creditedToday = sumToday(
        user.creditedToday, user.creditedDayKey,
        legacy.creditedToday, legacy.creditedDayKey,
        MAX_CREDITED_PER_REFERRAL_DAY);
      user.creditedDayKey = mergeDay;
      user.creditedGlobalToday = sumToday(
        user.creditedGlobalToday, user.creditedGlobalDayKey,
        legacy.creditedGlobalToday, legacy.creditedGlobalDayKey,
        MAX_CREDITED_PER_REFERRER_DAY);
      user.creditedGlobalDayKey = mergeDay;
      if (!user.referredBy && legacy.referredBy &&
          legacy.referredBy !== userId &&
          legacy.referredBy !== legacyUserId)
        user.referredBy = legacy.referredBy;
      if (user.referredBy === userId ||
          user.referredBy === legacyUserId)
        user.referredBy = null;
      const claims = Array.isArray(user.claims) ? [...user.claims] : [];
      const seen = new Set(claims.map((c) => c && c.id));
      for (const claim of [
        ...(Array.isArray(legacy.claims) ? legacy.claims : []),
        legacy.lastClaim,
      ]) {
        if (claim && claim.id && !seen.has(claim.id)) claims.push(claim);
      }
      user.claims = claims;
      if (legacy.code && db.codes[legacy.code] === legacyUserId)
        delete db.codes[legacy.code];
    }
    delete db.users[legacyUserId];
    for (const [otherId, other] of Object.entries(db.users)) {
      if (other && other.referredBy === legacyUserId)
        // v0.336 (bajos 105/106): nunca auto-referido.
        other.referredBy = otherId === userId ? null : userId;
    }
    const moved = db.users[userId];
    if (moved && (moved.referredBy === userId ||
        moved.referredBy === legacyUserId))
      moved.referredBy = null;
  }
  db.migrated[legacyUserId] = userId;
  return true;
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

/** Poda de cuentas vacías Blob (v0.326, medio 12): sin
 *  referido/caja/saldo/progreso son desalojables; Sybils ya
 *  no llenan para siempre el cap de 20000. */
function pruneZeroProgressUsers(db, now, force = false) {
  const DAY = 86_400_000;
  let deleted = 0;
  // v0.460 (run-7 #40): quien tiene referidos nunca se poda;
  // su código y los referredBy ajenos no quedan colgando.
  const referenced = new Set(Object.values(db.users || {})
    .map((u) => u && u.referredBy).filter(Boolean));
  const candidates = Object.entries(db.users || {})
    .filter(([id, u]) => u && !referenced.has(id) &&
      !u.referredBy && !u.welcome &&
      !(u.pending > 0) && !(u.totalEarned > 0) &&
      !(u.totalClaimed > 0) && !(u.generatedCredited > 0) &&
      !(Array.isArray(u.claims) && u.claims.length))
    .sort((a, b) =>
      Math.max(a[1].lastSeenAt || 0, a[1].createdAt || 0) -
      Math.max(b[1].lastSeenAt || 0, b[1].createdAt || 0));
  for (const [userId, u] of candidates) {
    // loop-12: solo inactividad >7 días (lastSeenAt se
    // actualiza en cada acción vía ensureUser); ni la
    // antigüedad de la cuenta ni el cap fuerzan la poda
    // de quien sigue activo.
    const lastActive = Math.max(u.lastSeenAt || 0, u.createdAt || 0);
    if (now - lastActive > 7 * DAY) {
      if (u.code && db.codes && db.codes[u.code] === userId)
        delete db.codes[u.code];
      // v0.460 (run-7 #38): tombstone con la edad original;
      // re-registrarse no reabre la ventana de bienvenida.
      db.prunedUsers = db.prunedUsers &&
        typeof db.prunedUsers === "object" ? db.prunedUsers : {};
      if (Object.keys(db.prunedUsers).length < 50000)
        db.prunedUsers[userId] = { createdAt: u.createdAt || now };
      delete db.users[userId];
      deleted++;
    }
    if (force && Object.keys(db.users).length < 20000) break;
  }
  return deleted;
}
function ensureUser(db, userId, profile, now) {
  let user = db.users[userId];
  if (!user) {
    // Tope de cuentas del Blob único (v0.220, DoS) con poda
    // de vacías antes de cerrar el registro (v0.326).
    if (Object.keys(db.users).length >= 19000)
      pruneZeroProgressUsers(db, now, false);
    if (Object.keys(db.users).length >= 20000)
      pruneZeroProgressUsers(db, now, true);
    if (Object.keys(db.users).length >= 20000)
      throw new Error("account_cap: registro temporalmente cerrado");
    const code = newCode(db);
    const tomb = db.prunedUsers && db.prunedUsers[userId];
    user = {
      code,
      name: profile.name || "",
      createdAt: tomb && tomb.createdAt ? tomb.createdAt : now,
      welcomeIneligible: Boolean(tomb),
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
      lastSeenAt: now, // loop-12: actividad para la poda
    };
    db.users[userId] = user;
    db.codes[code] = userId;
  } else {
    user.lastSeenAt = now;
    if (profile.name) user.name = profile.name;
    // Scrub: registros viejos guardaban el email del body; se
    // borra en la primera escritura que toque el registro.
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

/** Cajas de bienvenida creadas hoy (UTC) en todo el juego. */
function welcomesTodayGlobal(db, now) {
  const today = utcDayKey(now);
  let count = 0;
  for (const u of Object.values(db.users)) {
    if (!u || !u.welcome) continue;
    const at = u.welcome.createdAt || u.createdAt || 0;
    if (utcDayKey(at) === today) count++;
  }
  return count;
}

/** Entrega idempotente (v0.206): el tramo de bienvenida y
 *  los reclamos se devuelven con el MISMO id en cada respuesta
 *  hasta que el cliente confirma haberlos aplicado
 *  (welcomeClaimed con total aplicado / claimApplied). Si la
 *  respuesta se pierde tras aplicar, el cliente deduplica por
 *  id/total y re-confirma; si se pierde antes de aplicar, la
 *  recompensa no se pierde. Ya no se marca entregado antes de
 *  responder. */
function deliverPending(user, now) {
  let welcome = null;
  const available = welcomeAvailable(user, now);
  if (user.welcome && available > 0) {
    const releasedBefore = user.welcome.released || 0;
    welcome = {
      id: user.welcome.id,
      gold: available,
      itemId: releasedBefore > 0 ? "" : user.welcome.itemId,
      firstRelease: !(releasedBefore > 0),
      released: releasedBefore,
      locked: Math.max(
        0,
        user.welcome.gold - releasedBefore - available,
      ),
    };
  }
  return { welcome, claims: unappliedClaims(user) };
}

/** Fracción de la caja desbloqueada por progreso real: edad
 *  del registro + hierro generado acreditado a su referidor. Las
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

function publicState(db, userId, now = Date.now(), delivered = null) {
  const user = db.users[userId];
  const allReferrals = Object.entries(db.users)
    .filter(([, u]) => u.referredBy === userId)
    .map(([id, u]) => ({
      name: cleanName(u.name) || maskedId(id),
      registeredAt: u.createdAt,
      generated: round2(u.generatedCredited || 0),
      earned: round2(u.earnedForReferrer || 0),
    }))
    .sort((a, b) => a.registeredAt - b.registeredAt);
  // Lista acotada (v0.326, medio 34): últimos 100 + total.
  const referrals = allReferrals.slice(-100);
  const referrer = user.referredBy ? db.users[user.referredBy] : null;
  return {
    code: user.code,
    inviteUrl: `https://orc-shelter.vercel.app/?ref=${user.code}`,
    referredByCode: referrer ? referrer.code : null,
    // Dirección de quien refirió (para el 5% en ETH del
    // contrato de cobro); null si aún no es una wallet.
    referredByAddress:
      user.referredBy && /^0x[0-9a-fA-F]{40}$/.test(user.referredBy)
        ? user.referredBy.toLowerCase()
        : null,
    // Solo lo entregable en esta acción (reentrega idempotente
    // v0.206 con el mismo id hasta confirmación).
    welcome: delivered ? delivered.welcome : null,
    welcomeClaimed: !!(user.welcome && user.welcome.claimed),
    referrals,
    referralsTotal: allReferrals.length,
    pending: round2(user.pending || 0),
    totalEarned: round2(user.totalEarned || 0),
    totalClaimed: round2(user.totalClaimed || 0),
    claims: delivered ? delivered.claims : [],
    lastClaim: delivered && delivered.claims.length
      ? delivered.claims[0]
      : null,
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
  return out.slice(0, 50);
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

/** Nombre visible sin controles ni bidi (loop-9): fuera
 *  C0/C1, zero-width, marcas direccionales y overrides
 *  bidi (U+202A-202E, U+2066-2069, U+061C) que permitían
 *  suplantar visualmente a otro jugador en listas. */
function cleanName(value) {
  if (typeof value !== "string") return "";
  // loop-11: bidi/zero-width completo (U+034F, U+180E,
  // U+2028/2029, U+2065, U+206A-206F, especiales,
  // no-caracteres y etiquetas invisibles astrales) y
  // truncado sin partir pares subrogados.
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F-\u009F\u00AD\u034F\u061C\u180E\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u206F\uFEFF\uFFF0-\uFFF8\uFFFE\uFFFF]/g, "")
    .replace(/[\u{E0001}\u{E0020}-\u{E007F}]/gu, "")
    .replace(/[<>&"']/g, "")
    .replace(/\s+/g, " ").trim();
  let out = cleaned.slice(0, 24);
  const last = out.charCodeAt(out.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) out = out.slice(0, -1);
  return out.replace(
    /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g,
    "");
}
function cleanProfile(body) {
  // Solo el nombre de usuario visible de la propia wallet. El
  // email no se acepta del body: la identidad es la firma.
  return { name: cleanName(body && body.name) };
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
  /** Estado propio; crea el registro (y su código) si es nuevo y
   *  aplica el código de referido pendiente si viene uno válido. */
  me(db, userId, body, now) {
    const user = ensureUser(db, userId, cleanProfile(body), now);
    let refError = null;
    // Bienvenida diferida por el tope diario del referidor: en
    // cuanto haya hueco otro día, la caja se crea sola.
    if (user.welcomeDeferred && user.referredBy && !user.welcome) {
      if (
        welcomesTodayFor(db, user.referredBy, now) < MAX_WELCOMES_PER_REFERRER_DAY &&
        welcomesTodayGlobal(db, now) < MAX_WELCOMES_GLOBAL_DAY
      ) {
        user.welcome = newWelcome(now);
        user.welcomeDeferred = false;
      }
    }
    const refCode =
      typeof body.refCode === "string"
        ? body.refCode.trim().toUpperCase()
        : "";
    if (refCode && !user.referredBy && !user.welcome) {
      // Formato emitido + own-property (v0.220): "CONSTRUCTOR"
      // y demás claves de prototipo no son referidores.
      const referrerId =
        /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/.test(refCode) &&
        Object.prototype.hasOwnProperty.call(db.codes, refCode)
          ? db.codes[refCode] : null;
      if (!referrerId) refError = "ref_not_found";
      else if (referrerId === userId) refError = "ref_self";
      else if (user.welcomeIneligible ||
          now - (user.createdAt || 0) > WELCOME_GRACE_MS) {
        // Wallet vieja: la caja es solo para wallets recién
        // registradas que fijan el código al registrarse.
        refError = "ref_existing_account";
      } else {
        user.referredBy = referrerId;
        if (
          welcomesTodayFor(db, referrerId, now) >= MAX_WELCOMES_PER_REFERRER_DAY ||
          welcomesTodayGlobal(db, now) >= MAX_WELCOMES_GLOBAL_DAY
        ) {
          // Tope anti-alt: 3 bienvenidas por referidor y día y
          // 50 en todo el juego. La caja queda diferida.
          user.welcomeDeferred = true;
          refError = "ref_daily_cap";
        } else {
          user.welcome = newWelcome(now);
        }
      }
    }
    return {
      ...publicState(db, userId, now, deliverPending(user, now)),
      refError,
    };
  },

  /** Confirmación de bienvenida (v0.206): el cliente declara
   *  el total de hierro de caja ya aplicado a su partida y el
   *  servidor marca liberado hasta ahí; después entrega el
   *  siguiente tramo si ya se desbloqueó. Sin total declarado
   *  (cliente antiguo) se confirma el tramo disponible. */
  welcomeClaimed(db, userId, body, now) {
    const user = ensureUser(db, userId, cleanProfile(body), now);
    if (user.welcome && !user.welcome.claimed) {
      const appliedTotal = Number(body.welcomeAppliedTotal);
      const target = Number.isFinite(appliedTotal)
        ? Math.min(user.welcome.gold, Math.max(0, Math.floor(appliedTotal)))
        : Math.min(
            user.welcome.gold,
            (user.welcome.released || 0) + welcomeAvailable(user, now),
          );
      user.welcome.released = Math.max(user.welcome.released || 0, target);
      if (user.welcome.released >= user.welcome.gold)
        user.welcome.claimed = true;
    }
    return publicState(db, userId, now, deliverPending(user, now));
  },

  /** Reporte del contador acumulado de hierro generado: acredita el
   *  5% del incremento al referidor con allowance acumulativo
   *  prorrateado sin suelo por llamada (C2/A4), tope diario por
   *  referido y tope global por referidor. */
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
      user.generatedAllowance = GENERATED_ALLOWANCE_INITIAL;
      return publicState(db, userId, now, deliverPending(user, now));
    }
    // loop-14: base high-water. Bajar el contador no baja
    // la base: solo acredita lo que supere el máximo
    // histórico ya reportado (antes bajar a 0 y volver a
    // subir re-acreditaba el mismo generado cada día al
    // resetearse los topes diarios).
    const delta = Math.max(0, total - user.goldReported);
    const hours = Math.max(0, (now - (user.goldReportedAt || now)) / 3_600_000);
    user.goldReported = Math.max(user.goldReported, total);
    user.goldReportedAt = now;
    user.generatedAllowance = Math.min(
      GENERATED_ALLOWANCE_MAX,
      (typeof user.generatedAllowance === "number"
        ? user.generatedAllowance
        : GENERATED_ALLOWANCE_INITIAL) +
        GENERATED_RATE_PER_HOUR * hours,
    );
    // v0.336 (bajo 107): referidor colgante no consume
    // allowance/caps ni paga a nadie.
    if (delta > 0 && user.referredBy && db.users[user.referredBy] &&
        user.referredBy !== userId) {
      const today = utcDayKey(now);
      if (user.creditedDayKey !== today) {
        user.creditedDayKey = today;
        user.creditedToday = 0;
      }
      const referrer = db.users[user.referredBy];
      let globalRemaining = MAX_CREDITED_PER_REFERRER_DAY;
      if (referrer) {
        if (referrer.creditedGlobalDayKey !== today) {
          referrer.creditedGlobalDayKey = today;
          referrer.creditedGlobalToday = 0;
        }
        globalRemaining = Math.max(
          0,
          MAX_CREDITED_PER_REFERRER_DAY -
            (referrer.creditedGlobalToday || 0),
        );
      }
      if (db.globalCreditedDayKey !== today) {
        db.globalCreditedDayKey = today;
        db.globalCreditedToday = 0;
      }
      const cap = Math.min(
        Math.max(0, user.generatedAllowance || 0),
        Math.max(0, MAX_CREDITED_PER_REFERRAL_DAY - (user.creditedToday || 0)),
        globalRemaining,
        Math.max(0, MAX_CREDITED_GLOBAL_DAY - (db.globalCreditedToday || 0)),
      );
      const credited = Math.min(delta, cap);
      // loop-12: saldos exactos, sin round2 por reporte.
      // Redondear pending a céntimos en cada reporte
      // duplicaba el 5% de importes pequeños (0,0049 ->
      // 0,01 cada vez); el redondeo va solo al reclamar,
      // a la baja y conservando el resto.
      user.generatedAllowance =
        Math.max(0, (user.generatedAllowance || 0) - credited);
      user.creditedToday = (user.creditedToday || 0) + credited;
      const earn = credited * REFERRAL_RATE;
      if (referrer && credited > 0) {
        db.globalCreditedToday =
          (db.globalCreditedToday || 0) + credited;
        referrer.creditedGlobalToday =
          (referrer.creditedGlobalToday || 0) + credited;
        referrer.pending = (referrer.pending || 0) + earn;
        referrer.totalEarned = (referrer.totalEarned || 0) + earn;
        user.generatedCredited =
          (user.generatedCredited || 0) + credited;
        user.earnedForReferrer =
          (user.earnedForReferrer || 0) + earn;
      }
    }
    return publicState(db, userId, now, deliverPending(user, now));
  },

  /** Reclamar el saldo: mueve pending a un reclamo nuevo con id
   *  único, SIEMPRE (aunque quede un reclamo anterior sin
   *  confirmar: ese se devuelve en claims[] para aplicarlo o
   *  re-confirmarlo, nunca bloquea el saldo nuevo). Los ids que
   *  el cliente declara ya aplicados se confirman aquí. */
  claim(db, userId, body, now) {
    const user = ensureUser(db, userId, cleanProfile(body), now);
    markClaimsApplied(user, body.appliedClaimIds);
    pruneClaims(user);
    // loop-12: reclamo suelo a céntimos; el resto exacto
    // queda en pending (antes round2 + pending=0 creaba o
    // destruía el fracción en cada reclamo).
    const amount = Math.floor(((user.pending || 0) + 1e-9) * 100) / 100;
    // v0.336 (bajo 72): mínimo/cooldown anti-spam de claims.
    // loop-15: con 50 reclamos sin aplicar no se crea otro
    // ni se fusionan los viejos en un id nuevo (duplicable
    // si el cliente ya aplicó alguno sin confirmar); el
    // saldo queda en pending, reclamable al confirmar
    // alguno. Espejo del SQL (claim_deferred).
    const unapplied = (user.claims || []).length;
    let claimDeferred = false;
    if (amount > 0 && unapplied >= 50) claimDeferred = true;
    if (amount > 0 && unapplied < 50 &&
        (amount >= 1 || unapplied === 0) &&
        now - (user.lastClaimAt || 0) >= 60_000) {
      user.lastClaimAt = now;
      user.pending = (user.pending || 0) - amount;
      user.totalClaimed = (user.totalClaimed || 0) + amount;
      const claim = { id: crypto.randomUUID(), amount, applied: false };
      const list = Array.isArray(user.claims) ? [...user.claims] : [];
      // El reclamo legado sin confirmar entra en la lista antes
      // de pisar lastClaim, para no perderlo de claims[].
      if (user.lastClaim && !list.some((c) => c.id === user.lastClaim.id))
        list.push(user.lastClaim);
      user.claims = [...list, claim];
      user.lastClaim = claim;
    }
    // El reclamo creado se entrega en esta respuesta y se
    // reentrega con el mismo id hasta claimApplied (v0.206).
    return {
      ...publicState(db, userId, now, deliverPending(user, now)),
      claimDeferred,
    };
  },

  /** El cliente aplicó el reclamo a su hierro. */
  claimApplied(db, userId, body, now) {
    const user = ensureUser(db, userId, cleanProfile(body), now);
    markClaimsApplied(user, [body.claimId]);
    return publicState(db, userId, now, deliverPending(user, now));
  },
};

function markClaimsApplied(user, ids) {
  if (!Array.isArray(ids)) return;
  const wanted = new Set(
    ids.filter((x) => typeof x === "string").slice(0, 500));
  if (!wanted.size) return;
  for (const claim of Array.isArray(user.claims) ? user.claims : [])
    if (wanted.has(claim.id)) claim.applied = true;
  if (user.lastClaim && wanted.has(user.lastClaim.id))
    user.lastClaim.applied = true;
  pruneClaims(user);
}
/** loop-15: claims aplicados se podan; los sin aplicar
 *  conservan SIEMPRE su id e importe originales. Antes el
 *  exceso sobre 50 se fusionaba en un claim con id nuevo:
 *  si el cliente ya había aplicado alguno de los fusionados
 *  sin confirmarlo, aplicaba el fusionado entero otra vez
 *  (duplicado), y re-fusionar el fusionado repetía el
 *  ciclo. El tope de 50 lo impone la creación (claim
 *  diferido, pending intacto) y la entrega
 *  (unappliedClaims, viejo primero); un exceso legado
 *  drena al confirmarse, sin perder ni duplicar importe.
 *  Espejo del SQL, que tampoco fusiona. */
function pruneClaims(user) {
  const list = Array.isArray(user.claims) ? user.claims : [];
  const seen = new Set();
  const kept = [];
  for (const claim of list) {
    if (!claim || !claim.id || claim.applied ||
        seen.has(claim.id)) continue;
    seen.add(claim.id);
    kept.push(claim);
  }
  user.claims = kept;
  if (user.lastClaim && user.lastClaim.applied) user.lastClaim = null;
  else if (kept.length && (!user.lastClaim ||
      !kept.some((c) => c.id === user.lastClaim.id)))
    user.lastClaim = kept[kept.length - 1];
}

// Rate-limit por wallet e IP (C2, v0.183), ventana deslizante
// en memoria de la instancia. El cliente legítimo reporta
// 1/min: 30/min por wallet y 90/min por IP sobran.
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_PER_WALLET = 30;
const RATE_MAX_PER_IP = 90;
const rateBuckets = new Map();
const RATE_MAX_BUCKETS = 5000;
function rateLimited(key, max, nowMs = Date.now()) {
  const existing = rateBuckets.get(key);
  const bucket = (existing || []).filter(
    (at) => nowMs - at < RATE_WINDOW_MS,
  );
  if (bucket.length >= max) {
    rateBuckets.delete(key);
    rateBuckets.set(key, bucket);
    return true;
  }
  // Expulsión LRU (v0.255): con el mapa lleno se expulsan
  // las claves más antiguas en vez de denegar para siempre a
  // clientes nuevos cuando 5000 claves se acumulan.
  if (!existing) {
    // v0.336 (bajo 130): expulsar solo buckets vencidos;
    // expulsar uno activo reseteaba su límite. Sin hueco
    // vencido, la clave nueva se limita (fail-closed).
    while (rateBuckets.size >= 5000) {
      let evicted = false;
      for (const [k, v] of rateBuckets) {
        if (!v.length || nowMs - v[v.length - 1] >= RATE_WINDOW_MS) {
          rateBuckets.delete(k); evicted = true; break;
        }
      }
      if (!evicted) return true;
    }
  }
  bucket.push(nowMs);
  rateBuckets.delete(key);
  rateBuckets.set(key, bucket);
  return false;
}

function clientIp(req) {
  // Cabeceras de plataforma primero (v0.206), como en gold.js.
  const headers = (req && req.headers) || {};
  // v0.460 (run-7 #101): las cabeceras de plataforma solo se
  // creen desplegado en Vercel (que las sobrescribe); fuera,
  // un cliente directo las falsificaría para rotar buckets.
  const platform = process.env.VERCEL ? String(
    headers["x-vercel-forwarded-for"] || headers["x-real-ip"] || "",
  ).split(",")[0].trim() : "";
  if (platform) return platform;
  // v0.336 (bajos 134/144): x-forwarded-for lo puede
  // falsificar el cliente; solo cabeceras de plataforma
  // (x-vercel-forwarded-for/x-real-ip) o el socket.
  return String((req && req.socket && req.socket.remoteAddress) || "unknown");
}

function persistentRateLimited(db, key, max, nowMs = Date.now()) {
  db.rateLimits =
    db.rateLimits && typeof db.rateLimits === "object" ? db.rateLimits : {};
  const minute = Math.floor(nowMs / RATE_WINDOW_MS);
  const bucketKey = `${key}:${minute}`;
  const count = Number(db.rateLimits[bucketKey]) || 0;
  if (count >= max) return true;
  db.rateLimits[bucketKey] = count + 1;
  for (const k of Object.keys(db.rateLimits)) {
    const at = Number(k.slice(k.lastIndexOf(":") + 1));
    if (!Number.isFinite(at) || minute - at > 2) delete db.rateLimits[k];
  }
  return false;
}

function sessionNonceHash(nonce, userId = "") {
  return crypto.createHash("sha256")
    .update(`${String(userId).toLowerCase()}:${String(nonce)}`)
    .digest("hex");
}
function legacySessionNonceHash(nonce) {
  return crypto.createHash("sha256").update(String(nonce)).digest("hex");
}

function sessionRevoked(db, session) {
  const revoked =
    db.sessionRevocations && typeof db.sessionRevocations === "object"
      ? db.sessionRevocations : {};
  if (revoked[sessionNonceHash(session.nonce, session.userId)] ||
      revoked[legacySessionNonceHash(session.nonce)]) return true;
  const epochs =
    db.sessionEpochs && typeof db.sessionEpochs === "object"
      ? db.sessionEpochs : {};
  const epoch = Number(epochs[session.userId]) || 0;
  return epoch > 0 && session.issuedAt <= epoch;
}

function revokeSessionDb(db, session, all = false, nowMs = Date.now()) {
  db.sessionRevocations =
    db.sessionRevocations && typeof db.sessionRevocations === "object"
      ? db.sessionRevocations : {};
  db.sessionEpochs =
    db.sessionEpochs && typeof db.sessionEpochs === "object"
      ? db.sessionEpochs : {};
  // v0.336 (bajo 86): tope por wallet; al superarlo se
  // colapsa a época (mata sesiones viejas) y se borran sus
  // revocaciones individuales: el ciclo challenge/sign/
  // revoke ya no infla los documentos sin límite.
  const mine = Object.entries(db.sessionRevocations)
    .filter(([, v]) => v && typeof v === "object" &&
      v.wallet === session.userId);
  if (all || mine.length >= 20) {
    db.sessionEpochs[session.userId] = nowMs;
    for (const [k] of mine) delete db.sessionRevocations[k];
  }
  db.sessionRevocations[sessionNonceHash(session.nonce, session.userId)] =
    { exp: session.expiresAt, wallet: session.userId };
  for (const [k, v] of Object.entries(db.sessionRevocations)) {
    const exp = typeof v === "number" ? v : Number(v && v.exp) || 0;
    if (exp <= nowMs) delete db.sessionRevocations[k];
  }
  for (const [k, at] of Object.entries(db.sessionEpochs)) {
    if (Number(at) + SESSION_MAX_TTL_MS <= nowMs)
      delete db.sessionEpochs[k];
  }
  return { revoked: true, all: all === true };
}

// Challenge de sesión emitido por /api/gold (v0.220): aquí se
// verifica contra el Blob de gold la primera vez y se cachea
// el first-seen en este registro; una firma con fecha futura
// o nonce inventado no entra, y revocar todo mata las
// sesiones emitidas antes de la época.
// v0.243: el documento de gold se lee de Supabase
// (ghorzun_docs) con caché de 30 s; Blob solo de respaldo.
let goldDocCache = { db: null, at: 0 };
async function mutateGoldDoc(mutator) {
  const cfg = supabaseConfig();
  for (let attempt = 0; attempt < 20; attempt++) {
    const { row, missing } = await supabaseDocRead(cfg, "gold");
    if (missing || !row) throw new Error("gold_backend_unavailable");
    const raw = row.doc; const etag = row.version;
    const before = JSON.stringify(raw);
    const db = JSON.parse(before);
    const result = mutator(db);
    if (JSON.stringify(db) === before) return result;
    const ok = await supabaseDocWrite(cfg, db, etag, "gold");
    if (ok) return result;
    await new Promise((r) => setTimeout(r, 40 + Math.random() * 160 * (attempt + 1)));
  }
  throw new Error("gold_conflict");
}
async function readGoldDoc() {
  // Fresco y fail-closed (v0.255): revocaciones de gold se
  // consultan siempre; con Supabase configurado un fallo no
  // cae al Blob viejo ni a caché de 30 s.
  const cfg = supabaseConfig();
  if (cfg) {
    // v0.593 (run-8): caché corta de 3 s; sin caché fresca
    // sigue fail-closed.
    if (goldDocCache.db && Date.now() - goldDocCache.at < 3_000)
      return goldDocCache.db;
    try {
      const res = await fetch(
        `${cfg.url}/rest/v1/ghorzun_docs?key=eq.gold&select=doc`,
        { headers: supabaseDocHeaders(cfg), signal: AbortSignal.timeout(8000), redirect: "error" },
      );
      if (!res.ok) return null;
      const rows = await res.json().catch(() => []);
      if (Array.isArray(rows) && rows.length && rows[0].doc) {
        goldDocCache = { db: rows[0].doc, at: Date.now() };
        return goldDocCache.db;
      }
      return null;
    } catch { return null; }
  }
  return null;
}
function statelessChallengeOk(session) {
  const raw = process.env.GHORZUN_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!raw) return false;
  const secret = crypto.createHash("sha256")
    .update(`ghorzun-session-challenge:${raw}`).digest();
  const expected = crypto.createHmac("sha256", secret)
    .update(`${String(session.userId).toLowerCase()}|${session.issuedAt}|${session.expiresAt}`)
    .digest("hex").slice(0, 32);
  return expected === session.nonce;
}
function goldSessionRevoked(goldDb, session) {
  if (!goldDb) return true;
  const hash = sessionNonceHash(session.nonce, session.userId);
  const revoked = goldDb.sessionRevocations || {};
  const legacyHash = crypto.createHash("sha256")
    .update(String(session.nonce)).digest("hex");
  if (revoked[hash] || revoked[legacyHash]) return true;
  const epoch = Number((goldDb.sessionEpochs || {})[session.userId]) || 0;
  return epoch > 0 && session.issuedAt <= epoch;
}
async function verifySessionChallenge(db, session) {
  void db;
  const goldDb = await readGoldDoc();
  if (!goldDb || goldSessionRevoked(goldDb, session)) return null;
  if (statelessChallengeOk(session)) {
    const hash = sessionNonceHash(session.nonce, session.userId);
    if ((goldDb.sessionSeen || {})[hash]) return "ok";
    // loop-18: sin grandfather por fecha de emisión;
    // token viejo sin seen = firmar en 10 min o re-login.
    return Date.now() - session.issuedAt <= 10 * 60_000 ? "ok" : null;
  }
  const hash = sessionNonceHash(session.nonce, session.userId);
  const challenges =
    goldDb.sessionChallenges &&
    typeof goldDb.sessionChallenges === "object"
      ? goldDb.sessionChallenges : {};
  const rec = challenges[hash];
  if (!rec || rec.userId !== session.userId ||
      rec.issuedAt !== session.issuedAt ||
      rec.expiresAt !== session.expiresAt) return null;
  if (!rec.seenAt && Date.now() > (rec.signBy || 0)) return null;
  return "ok";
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
  // Rate-limit ANTES de verificar la firma; global primero
  // (v0.220).
  if (
    rateLimited(`preauth-ip:${clientIp(req)}`, RATE_MAX_PER_IP)
  ) {
    return send(res, 429, { error: "rate_limited: demasiadas peticiones, espera un minuto" });
  }
  let body = req.body;
  if (typeof body === "string") {
    if (body.length > 65_536) return send(res, 413, { error: "body_too_large" });
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }
  if (!body || typeof body !== "object") {
    try {
      const chunks = [];
      let total = 0;
      for await (const chunk of req) {
        total += chunk.length;
        if (total > 65_536) return send(res, 413, { error: "body_too_large" });
        chunks.push(chunk);
      }
      body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    } catch {
      return send(res, 400, { error: "bad_json" });
    }
  }
  // v0.336 (bajos 124/131/141/143/146): el cuerpo que la
  // plataforma pre-parsea también respeta el tope.
  if (body && typeof body === "object") {
    let serialized = "";
    try { serialized = JSON.stringify(body); } catch { serialized = ""; }
    if (!serialized || serialized.length > 65_536 ||
        Object.keys(body).length > 64)
      return send(res, 413, { error: "body_too_large" });
  }
  const isRevoke = body.action === "revokeSession";
  // Dispatch con Set explícito (v0.220, alto A6):
  // action:"constructor" ya no resuelve al prototipo ni
  // devuelve la base de datos.
  const REFERRAL_ACTIONS = new Set([
    "me", "welcomeClaimed", "report", "claim", "claimApplied",
  ]);
  if (typeof body.action !== "string" ||
      (!isRevoke && !REFERRAL_ACTIONS.has(body.action)))
    return send(res, 400, { error: "bad_action" });
  const action = isRevoke ? null : actions[body.action];
  const auth = String(req.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  let parsedSession;
  try {
    parsedSession = parseWalletToken(token, req);
  } catch (error) {
    return send(res, 401, { error: String(error.message || "unauthorized") });
  }
  const userId = parsedSession.userId;
  try {
    // Gate FAIL-CLOSED y de solo lectura (v0.220): sin
    // registro de seguridad Blob no se acepta la sesión (una
    // revocada no resucita por falta de configuración), y la
    // petición normal ya no reescribe el Blob entero.
    // v0.326 (medios 37/43): presupuesto por wallet reclamada
    // y firma verificada ANTES de leer el documento gold
    // entero; sin autenticar ya no se fuerza esa lectura.
    if (rateLimited(`preverify-wallet-ip:${userId}:${clientIp(req)}`, 120))
      return send(res, 429, { error: "rate_limited: demasiadas peticiones, espera un minuto" });
    let session;
    try {
      session = verifyParsedWalletToken(parsedSession);
    } catch (error) {
      return send(res, 401, { error: String(error.message || "unauthorized") });
    }
    let gateDb;
    try {
      ({ db: gateDb } = await docRead({ cached: true }));
    } catch {
      return send(res, 503, { error: "security_registry_unavailable" });
    }
    if (sessionRevoked(gateDb, parsedSession))
      return send(res, 401, { error: "session_revoked" });
    const challengeState = await verifySessionChallenge(gateDb, parsedSession);
    if (!challengeState)
      return send(res, 401, { error: "bad_session_challenge" });
    // v0.593 (run-8): bucket global solo tras verificar.
    if (rateLimited(`postauth-ip:${clientIp(req)}`, RATE_MAX_PER_IP * 2) ||
        rateLimited("postauth-global", 5000))
      return send(res, 429, { error: "rate_limited: demasiadas peticiones, espera un minuto" });
    if (rateLimited(`wallet:${userId}`, RATE_MAX_PER_WALLET * 2))
      return send(res, 429, { error: "rate_limited: demasiadas peticiones, espera un minuto" });
    if (isRevoke) {
      // Revocar reporta éxito SOLO si se persistió (v0.220).
      try {
        await mutateGoldDoc((db) =>
          revokeSessionDb(db, session, body.all === true));
        const result = await mutateDb((db) =>
          revokeSessionDb(db, session, body.all === true),
        );
        return send(res, 200, { ok: true, ...result });
      } catch {
        return send(res, 503, { error: "revoke_not_persisted" });
      }
    }
    const now = Date.now();
    // v0.336 (bajos 130/142): límite compartido en Supabase
    // (todas las instancias) además del de memoria.
    if (supabaseConfig()) {
      try {
        const ipHash = crypto.createHash("sha256")
          .update(clientIp(req)).digest("hex").slice(0, 32);
        const ok = await supabaseRpcFn(
          supabaseConfig(), "ghorzun_rate_limit",
          { p_key: `ref:${userId}:${ipHash}`, p_max: 60, p_window_secs: 60 });
        if (ok === false)
          return send(res, 429, { error: "rate_limited: demasiadas peticiones, espera un minuto" });
      } catch (e) {
        if (!e || !e.missing) { /* memoria sigue mandando */ }
      }
    }
    const legacyMigrated = await migrateLegacy(userId, body);
    const viaSupabase = await supabaseAction(userId, body.action, body);
    const result =
      viaSupabase !== null
        ? viaSupabase
        : await mutateDb((db) => action(db, userId, body, now));
    if (legacyMigrated && result && typeof result === "object")
      result.legacyMigrated = true;
    if (result && result.error) return send(res, 400, result);
    return send(res, 200, { ok: true, ...result });
  } catch (error) {
    const message = String(error.message || "server_error");
    const status = message.startsWith("referral_backend_unavailable")
      ? 503 : 500;
    return send(res, status, { error: message });
  }
};

// Para pruebas locales (no se usa en producción).
module.exports._test = {
  actions, emptyDb, verifyWalletToken, publicState, mutateDb, normalizeState,
  migrateLegacyDb, migrateLegacy, verifyLegacyProof,
  cleanName, cleanProfile, legacyRecordExists, supabaseDocRead,
  normalizeDb,
  supabaseAction, maskedId, WELCOME_GRACE_MS,
  MAX_WELCOMES_PER_REFERRER_DAY, MAX_CREDITED_PER_REFERRAL_DAY,
  MAX_CREDITED_PER_REFERRER_DAY, MAX_WELCOMES_GLOBAL_DAY, MAX_CREDITED_GLOBAL_DAY,
  welcomeAvailable, welcomesTodayFor, welcomesTodayGlobal,
  deliverPending, rateLimited, clientIp, persistentRateLimited,
  sessionRevoked, revokeSessionDb, GENERATED_RATE_PER_HOUR,
  GENERATED_ALLOWANCE_MAX, verifySessionChallenge,
  migrateLegacySupabase, supabaseRpcFn, pruneZeroProgressUsers,
  GENERATED_ALLOWANCE_INITIAL, pruneClaims,
  _resetLegacyCaches: () => {
    legacyJwksCache = { keys: null, at: 0 };
    legacyJwksLastFetchAt = 0;
    legacyUnknownKids.clear();
    docCache = { db: null, etag: null, backend: null, at: 0 };
    goldDocCache = { db: null, at: 0 };
  },
};
