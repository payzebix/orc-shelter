// Ghorzun — partidas guardadas por wallet (v0.243).
//
// POST /api/save { action: "load" | "save", state? } con la
// sesión firmada por la wallet (misma verificación que
// /api/gold: dominio allow-list + challenge del servidor +
// revocación leída del documento de gold, cacheada).
//
// Única fuente (v0.473, orden del usuario): Supabase, tabla
// public.ghorzun_saves (una fila por wallet en minúsculas:
// state, level, orcs, rooms, fresh, version, updated_at; SQL
// idempotente al final de supabase-referrals.sql). Sin
// respaldo ni importación: sin variables o sin tabla se
// falla cerrado con error claro.
// Restauración v0.244: la wallet 0x8981…5a0a quedó en nivel
// 1 porque su fila ya era la partida vacía que pisó la buena
// antes de la protección v0.243. Al cargar o guardar esa
// wallet, si su partida está borrada (vacía o casi), se
// aplica una sola vez la partida equivalente a la que tenía
// (nivel 26, 64 orcos, Fundición nivel 5, oro 16) y se
// persiste; con progreso real nunca se repite. Ningún otro
// jugador se toca. La misma partida la genera
// restore244.ts / restore-0x8981.ts (script contra Supabase).
// v0.245: la wallet va en minúsculas en todo y la búsqueda es
// case-insensitive (ilike): si existen dos filas de la misma
// wallet en distinto caso (la restaurada checksum nivel 26 y
// una fresca en minúsculas nivel 1), carga la de progreso, un
// autoguardado fresh se rechaza y al guardar la clave queda en
// minúsculas borrando la duplicada.
// Protección v0.243: una partida vacía recién creada NUNCA
// pisa una guardada con progreso (409 fresh_overwrite_blocked
// con la partida buena para recuperarla); guardar sin cambios
// no escribe nada; rate-limit en memoria antes de tocar el
// almacén (una petición limitada no escribe).
"use strict";
const crypto = require("node:crypto");
const MAX_STATE_BYTES = 500_000;
// Tamaños de rejilla válidos (v0.371): 216 desde v0.349
// (24 pisos x 9). Sin el 216 aquí, saveProgress devolvía
// null y TODO autoguardado del cliente actualizado se
// rechazaba con 400 bad_state («No se pudo guardar» pegado
// en el teléfono desde la v0.349; último guardado bueno en
// BD 2026-12-23 13:58 UTC). Si TOTAL_CELLS cambia en el
// motor, esta lista cambia con él.
const VALID_CELL_COUNTS = [21, 24, 63, 210, 216];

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
// Progreso de la partida (v0.243, mismo criterio que el cliente)
// ------------------------------------------------------------------
function saveProgress(raw) {
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.cells) ||
        !VALID_CELL_COUNTS.includes(parsed.cells.length) ||
        !Array.isArray(parsed.orcs))
      return null;
    const rooms = parsed.cells.filter(Boolean);
    const roomLevelSum = rooms.reduce(
      (a, r) => a + (typeof r?.level === "number" ? r.level : 1), 0);
    const level = typeof parsed.levelFloor === "number" &&
      Number.isFinite(parsed.levelFloor)
      ? Math.max(1, Math.floor(parsed.levelFloor)) : 1;
    const built = Number(parsed.counters?.built) || 0;
    const recruited = Number(parsed.counters?.recruited) || 0;
    const upgraded = Number(parsed.counters?.upgraded) || 0;
    const fresh = level <= 1 && parsed.orcs.length <= 6 &&
      rooms.length <= 4 && built <= 0 && recruited <= 0 &&
      upgraded <= 0 && roomLevelSum <= 4;
    return {
      level, orcs: parsed.orcs.length, rooms: rooms.length, fresh,
      owner: String(parsed.ownerUserId ?? parsed.walletAddress ?? "")
        .toLowerCase(),
      score: level * 100_000 + parsed.orcs.length * 1_000 +
        rooms.length * 100 + roomLevelSum * 10 + built + recruited,
    };
  } catch {
    return null;
  }
}
/** Validación de plausibilidad del guardado (v0.326,
 *  medios 52/57): esquema completo con valores finitos en
 *  rango y, si hay guardado previo con progreso, deltas de
 *  progresión/recursos acotados por el tiempo transcurrido.
 *  El cliente ya no es autoritativo sin límites. */
function validateSavePlausibility(raw, existingRaw, existingUpdatedAt, nowMs = Date.now(), opts = {}) {
  let parsed;
  try {
    parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch { return { ok: false, error: "implausible_save: json" }; }
  if (!parsed || typeof parsed !== "object" || parsed.version !== 1 ||
      !Array.isArray(parsed.cells) ||
      !VALID_CELL_COUNTS.includes(parsed.cells.length) ||
      !Array.isArray(parsed.orcs) || parsed.orcs.length > 512)
    return { ok: false, error: "implausible_save: esquema" };
  const finiteIn = (v, min, max) =>
    typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
  const resources = parsed.resources && typeof parsed.resources === "object"
    ? parsed.resources : {};
  for (const [key, value] of Object.entries(resources)) {
    const cap = key === "hierro" ? 10_000_000
      : key === "oro" ? 100_000 : 1_000_000;
    if (!finiteIn(value, 0, cap))
      return { ok: false, error: `implausible_save: recurso ${key}` };
  }
  if (parsed.levelFloor !== undefined &&
      !finiteIn(parsed.levelFloor, 1, 100))
    return { ok: false, error: "implausible_save: nivel" };
  // v0.337: credito de migracion de la curva de nivel x5.
  if (parsed.levelPointsCredit !== undefined &&
      !finiteIn(parsed.levelPointsCredit, 0, 200_000))
    return { ok: false, error: "implausible_save: credito de nivel" };
  if (parsed.levelCurve337 !== undefined &&
      typeof parsed.levelCurve337 !== "boolean")
    return { ok: false, error: "implausible_save: curva de nivel" };
  // v0.338: marca de migracion de la curva de XP de orcos x3.
  if (parsed.orcXpCurve338 !== undefined &&
      typeof parsed.orcXpCurve338 !== "boolean")
    return { ok: false, error: "implausible_save: curva de XP de orcos" };
  // Diario de oro con concepto (v0.350): forma y tamaño
  // acotados; una entrada corrupta no bloquea la partida
  // entera, solo se rechaza si el diario es abusivo.
  if (parsed.goldJournal !== undefined) {
    if (!Array.isArray(parsed.goldJournal) ||
        parsed.goldJournal.length > 240)
      return { ok: false, error: "implausible_save: diario de oro" };
    for (const e of parsed.goldJournal) {
      if (!e || typeof e !== "object" ||
          !finiteIn(e.at, 0, 4102444800000) ||
          !finiteIn(e.amount, -100000, 100000) || e.amount === 0 ||
          typeof e.concept !== "string" || e.concept.length > 40 ||
          (e.detail !== undefined &&
            (typeof e.detail !== "string" || e.detail.length > 64)))
        return { ok: false, error: "implausible_save: diario de oro" };
    }
  }
  if (parsed.goldJournal350 !== undefined &&
      typeof parsed.goldJournal350 !== "boolean")
    return { ok: false, error: "implausible_save: diario de oro" };
  // v0.593 (run-8): tipos de sala del motor (+ ascensor
  // legacy que el motor migra) e invested capado al coste
  // plausible por tipo/nivel: demoler ya no convierte
  // inversión inflada en hierro.
  const ROOM_COST = { cocina:100, destileria:100, generador:120,
    granja:80, forja:170, taller:150, dormitorio:90,
    entrenamiento:150, biblioteca:150, enfermeria:160,
    hospital:260, radio:200, almacen:70, mina:250, fundicion:400,
    estar:110, torre:140, armeria:180, invernadero:130,
    laboratorio:200, tesoreria:220, guarderia:160, templo:170,
    prision:150, cerveceria:140, clanes:160, expedicion:150,
    mercado:130, mayordomo:500, ascensor:190 };
  const roomCount = parsed.cells.filter(Boolean).length;
  for (const cell of parsed.cells) {
    if (!cell) continue;
    if (typeof cell !== "object" ||
        !Object.prototype.hasOwnProperty.call(ROOM_COST, cell.type) ||
        (cell.level !== undefined && !finiteIn(cell.level, 1, 5)) ||
        (cell.hp !== undefined && !finiteIn(cell.hp, 0, 100_000)))
      return { ok: false, error: "implausible_save: sala" };
    if (cell.invested !== undefined) {
      const lvl = Math.max(1, Math.min(5, Math.floor(cell.level) || 1));
      let series = 0;
      for (let i = 0; i < lvl; i++) series += Math.pow(1.9, i);
      const cap = cell.type === "mayordomo" ? 20_000
        : ROOM_COST[cell.type] * 1.3 *
          Math.pow(1.045, Math.max(0, roomCount)) * series * 2 + 100;
      if (!finiteIn(cell.invested, 0, cap))
        return { ok: false, error: "implausible_save: invested" };
    }
    if (cell.investedGold !== undefined &&
        !finiteIn(cell.investedGold, 0, 10_000))
      return { ok: false, error: "implausible_save: investedGold" };
  }
  // Tesorería, picos y equipo equipado coherentes (#14).
  if (parsed.treasuryIron !== undefined &&
      !finiteIn(parsed.treasuryIron, 0, 10_000_000))
    return { ok: false, error: "implausible_save: treasuryIron" };
  if (parsed.treasuryIronAcc !== undefined &&
      !finiteIn(parsed.treasuryIronAcc, 0, 10_000_000))
    return { ok: false, error: "implausible_save: treasuryIronAcc" };
  const roomLevelSumNow = parsed.cells.filter(Boolean)
    .reduce((a, r) => a + (Number(r.level) || 1), 0);
  if (parsed.peakOrcs !== undefined &&
      (!finiteIn(parsed.peakOrcs, 0, 512) ||
        parsed.peakOrcs < parsed.orcs.length))
    return { ok: false, error: "implausible_save: peakOrcs" };
  if (parsed.peakRooms !== undefined &&
      (!finiteIn(parsed.peakRooms, 0, 216) ||
        parsed.peakRooms < roomCount))
    return { ok: false, error: "implausible_save: peakRooms" };
  if (parsed.peakRoomLevelSum !== undefined &&
      (!finiteIn(parsed.peakRoomLevelSum, 0, 216 * 5) ||
        parsed.peakRoomLevelSum < roomLevelSumNow))
    return { ok: false, error: "implausible_save: peakRoomLevelSum" };
  {
    const equippedCount = {};
    for (const orc of parsed.orcs) {
      if (orc && orc.equip && typeof orc.equip === "object")
        for (const itemId of Object.values(orc.equip)) {
          if (typeof itemId !== "string" || itemId.length > 64)
            return { ok: false, error: "implausible_save: equipo" };
          equippedCount[itemId] = (equippedCount[itemId] || 0) + 1;
        }
      if (orc && ((orc.skin !== undefined &&
            !finiteIn(orc.skin, 0, 15)) ||
          (orc.hair !== undefined && !finiteIn(orc.hair, 0, 15))))
        return { ok: false, error: "implausible_save: aspecto" };
    }
    if (Object.values(equippedCount).reduce((a, v) => a + v, 0) >
        parsed.orcs.length * 6)
      return { ok: false, error: "implausible_save: equipo" };
  }
  // Digs y pisos coherentes (#16): sin salas premium ni
  // pisos gratis declarando estructuras.
  if (parsed.digs !== undefined) {
    if (!Array.isArray(parsed.digs)) return { ok: false, error: "implausible_save: digs" };
    for (const dig of parsed.digs) {
      if (!dig || typeof dig !== "object" ||
          !finiteIn(dig.cell, 0, parsed.cells.length - 1) ||
          parsed.cells[Math.floor(dig.cell)] ||
          (dig.type !== undefined && dig.type !== null &&
            !Object.prototype.hasOwnProperty.call(ROOM_COST, dig.type)) ||
          (dig.progress !== undefined &&
            !finiteIn(dig.progress, 0, 100_000)) ||
          (dig.total !== undefined && !finiteIn(dig.total, 0, 100_000)) ||
          (Number(dig.progress) || 0) > (Number(dig.total) || 0) + 1)
        return { ok: false, error: "implausible_save: digs" };
    }
  }
  for (const field of ["brokenFloors", "floorsCleared"]) {
    if (parsed[field] !== undefined &&
        (!Array.isArray(parsed[field]) || parsed[field].length > 24 ||
          parsed[field].some((v) => !finiteIn(v, 0, 24))))
      return { ok: false, error: `implausible_save: ${field}` };
  }
  if (parsed.pendingFloorRoom !== undefined &&
      parsed.pendingFloorRoom !== null) {
    const pf = parsed.pendingFloorRoom;
    if (typeof pf !== "object" ||
        (pf.type !== undefined &&
          !Object.prototype.hasOwnProperty.call(ROOM_COST, pf.type)))
      return { ok: false, error: "implausible_save: pendingFloorRoom" };
  }
  if (parsed.pendingFloorRooms !== undefined &&
      (!Array.isArray(parsed.pendingFloorRooms) ||
        parsed.pendingFloorRooms.length > 24))
    return { ok: false, error: "implausible_save: pendingFloorRooms" };
  if (parsed.floorBossCooldownUntil !== undefined &&
      !finiteIn(parsed.floorBossCooldownUntil, 0, 4102444800000))
    return { ok: false, error: "implausible_save: floorBoss" };
  if (Array.isArray(parsed.log)) {
    for (const entry of parsed.log)
      if (typeof entry !== "string" || entry.length > 500)
        return { ok: false, error: "implausible_save: log" };
  }
  for (const orc of parsed.orcs) {
    if (!orc || typeof orc !== "object" ||
        (orc.level !== undefined && !finiteIn(orc.level, 1, 100)) ||
        (orc.health !== undefined && !finiteIn(orc.health, 0, 100_000)) ||
        (orc.maxHealth !== undefined &&
          !finiteIn(orc.maxHealth, 1, 100_000)) ||
        (orc.xp !== undefined && !finiteIn(orc.xp, 0, 10_000_000)))
      return { ok: false, error: "implausible_save: orco" };
    if (orc.stats && typeof orc.stats === "object")
      for (const v of Object.values(orc.stats))
        if (!finiteIn(v, 0, 100))
          return { ok: false, error: "implausible_save: stats" };
  }
  // v0.460 (run-7 #100): subarrays acotados; una sesión
  // revocada ya no congela el cliente con expediciones sin fin.
  for (const [field, cap] of [["expeditions", 32], ["candidates", 32],
      ["digs", 216], ["log", 500], ["objectivesClaimed", 500],
      ["appliedBurnIntentIds", 500], ["equippedItemIds", 200]]) {
    if (parsed[field] !== undefined &&
        (!Array.isArray(parsed[field]) || parsed[field].length > cap))
      return { ok: false, error: `implausible_save: ${field}` };
  }
  for (const orc of parsed.orcs) {
    for (const v of Object.values(orc || {}))
      if (Array.isArray(v) && v.length > 64)
        return { ok: false, error: "implausible_save: orco subarray" };
  }
  const counts = (obj, cap) => {
    if (!obj || typeof obj !== "object") return true;
    // v0.460 (run-7 #83): profundidad y nodos acotados; un
    // objeto anidado ya no revienta la pila del servidor.
    let nodes = 0;
    const leaf = (v, depth = 0) => {
      if (++nodes > 20000 || depth > 8) return false;
      if (typeof v === "number") return finiteIn(v, 0, cap);
      if (typeof v === "string" || typeof v === "boolean" || v === null)
        return true;
      if (Array.isArray(v))
        return v.length <= 1000 && v.every((x) => leaf(x, depth + 1));
      if (typeof v === "object")
        return Object.values(v).every((x) => leaf(x, depth + 1));
      return false;
    };
    return Object.values(obj).every((v) => leaf(v, 0));
  };
  if (!counts(parsed.inventory, 9999) ||
      !counts(parsed.upgrades, 100) ||
      !counts(parsed.counters, 1_000_000_000))
    return { ok: false, error: "implausible_save: contadores" };
  // Métricas agregadas para baseline/deltas (v0.460).
  const metrics = (g) => {
    if (!g || typeof g !== "object") return null;
    const rooms = (g.cells || []).filter(Boolean);
    const sumObj = (o) => o && typeof o === "object"
      ? Object.values(o).reduce((a, v) =>
          a + (typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : 0), 0)
      : 0;
    return {
      level: Math.max(1, Math.floor(Number(g.levelFloor) || 1)),
      orcs: (g.orcs || []).length, rooms: rooms.length,
      roomLevelSum: rooms.reduce((a, r) => a + (Number(r?.level) || 1), 0),
      inventoryTotal: sumObj(g.inventory),
      upgradesSum: sumObj(g.upgrades),
      orcLevelSum: (g.orcs || []).reduce((a, o) => a + (Number(o?.level) || 1), 0),
      statsSum: (g.orcs || []).reduce((a, o) => a + sumObj(o?.stats), 0),
      levelPointsCredit: Number(g.levelPointsCredit) || 0,
      investedTotal: rooms.reduce(
        (a, r) => a + Math.max(0, Number(r?.invested) || 0), 0),
      treasuryIron: Math.max(0, Number(g.treasuryIron) || 0),
      equippedTotal: (g.orcs || []).reduce((a, o) =>
        a + (o && o.equip && typeof o.equip === "object"
          ? Object.keys(o.equip).length : 0), 0),
      floorsCleared: Array.isArray(g.floorsCleared)
        ? g.floorsCleared.length : 0,
      brokenFloors: Array.isArray(g.brokenFloors)
        ? g.brokenFloors.length : 0,
      counters: g.counters && typeof g.counters === "object" ? g.counters : {},
      resources: g.resources && typeof g.resources === "object" ? g.resources : {},
    };
  };
  const nextM = metrics(parsed);
  // Baseline primera partida / fresh (v0.460, run-7 #4/#24):
  // sin guardado previo con progreso ya no entra una partida
  // máxima forjada; el tope crece con la edad declarada
  // (startedAt, máx. 30 días) para no bloquear migraciones
  // locales legítimas. La restauración v0.244 va exenta.
  const prevProgress = existingRaw ? saveProgress(existingRaw) : null;
  if (!opts.schemaOnly && !opts.skipBaseline &&
      (!existingRaw || (prevProgress && prevProgress.fresh))) {
    // v0.593 (run-8): la edad declarada solo escala para
    // partidas empezadas antes del corte; una cuenta nueva
    // no se declara vieja para nacer máxima.
    const startedAt = Number(parsed.startedAt) || 0;
    const ageDays = startedAt > 0 && startedAt <= nowMs &&
        startedAt < Date.parse("2026-12-25T02:00:00Z")
      ? Math.min(30, (nowMs - startedAt) / 86_400_000) : 0;
    const caps = [
      [nextM.level, 10 + ageDays, "nivel inicial"],
      [nextM.orcs, 24 + 4 * ageDays, "orcos iniciales"],
      [nextM.rooms, 20 + 3 * ageDays, "salas iniciales"],
      [nextM.roomLevelSum, 40 + 6 * ageDays, "niveles de sala iniciales"],
      [nextM.inventoryTotal, 200 + 50 * ageDays, "inventario inicial"],
      [nextM.upgradesSum, 20 + 2 * ageDays, "mejoras iniciales"],
      [nextM.orcLevelSum, 200 + 50 * ageDays, "nivel de orcos inicial"],
      [nextM.statsSum, 2000 + 500 * ageDays, "stats iniciales"],
      [nextM.levelPointsCredit, 2000 + 1000 * ageDays, "crédito inicial"],
      [Number(resources.hierro) || 0, 20000 + 20000 * ageDays, "hierro inicial"],
      [nextM.investedTotal, 20000 + 20000 * ageDays, "invested inicial"],
      [nextM.treasuryIron, 20000 + 20000 * ageDays, "tesorería inicial"],
      [nextM.equippedTotal, 50 + 10 * ageDays, "equipo inicial"],
      [nextM.floorsCleared, 2 + ageDays / 7, "pisos iniciales"],
      [nextM.brokenFloors, 2 + ageDays / 7, "pisos rotos iniciales"],
      [Number(resources.oro) || 0, 200 + 50 * ageDays, "oro inicial"],
    ];
    for (const r of ["comida", "agua", "energia", "minerales"])
      caps.push([Number(resources[r]) || 0,
        10000 + 5000 * ageDays, `${r} inicial`]);
    for (const [value, cap, label] of caps)
      if (value > cap)
        return { ok: false, error: `implausible_save: ${label}` };
    for (const [k, v] of Object.entries(nextM.counters)) {
      const cap = k === "goldEarned" ? 100 + 15 * ageDays
        : 10000 + 10000 * ageDays;
      if (typeof v === "number" && v > cap)
        return { ok: false, error: `implausible_save: contador ${k}` };
    }
  }
  // Delta frente al guardado previo con progreso.
  if (existingRaw) {
    const prev = prevProgress;
    const next = saveProgress(raw);
    if (prev && next && !prev.fresh) {
      const updatedMs = existingUpdatedAt
        ? Date.parse(existingUpdatedAt) : NaN;
      const elapsedHours = Number.isFinite(updatedMs)
        ? Math.max(0, (nowMs - updatedMs) / 3600_000) : 24;
      const elapsedDays = elapsedHours / 24;
      if (next.level - prev.level > 5 + elapsedDays * 5)
        return { ok: false, error: "implausible_save: salto de nivel" };
      if (next.orcs - prev.orcs > 30 + elapsedDays * 30)
        return { ok: false, error: "implausible_save: salto de orcos" };
      if (next.rooms - prev.rooms > 40 + elapsedDays * 40)
        return { ok: false, error: "implausible_save: salto de salas" };
      let prevParsed = null;
      try { prevParsed = JSON.parse(existingRaw); } catch { /* */ }
      const prevM = metrics(prevParsed);
      if (prevM) {
        // v0.460 (run-7 #24): deltas de TODO lo demás, no solo
        // nivel/orcos/salas/hierro. Generosos por día para no
        // bloquear juego legítimo con guardado caído.
        const gains = [
          [(Number(resources.hierro) || 0) - (Number(prevM.resources.hierro) || 0),
            100_000 + elapsedHours * 20_000, "hierro"],
          [(Number(resources.oro) || 0) - (Number(prevM.resources.oro) || 0),
            500 + elapsedDays * 500, "oro"],
          [nextM.roomLevelSum - prevM.roomLevelSum,
            40 + elapsedDays * 40, "niveles de sala"],
          [nextM.inventoryTotal - prevM.inventoryTotal,
            100 + elapsedDays * 100, "inventario"],
          [nextM.upgradesSum - prevM.upgradesSum,
            10 + elapsedDays * 10, "mejoras"],
          [nextM.orcLevelSum - prevM.orcLevelSum,
            100 + elapsedDays * 100, "nivel de orcos"],
          [nextM.statsSum - prevM.statsSum,
            500 + elapsedDays * 500, "stats"],
          [nextM.levelPointsCredit - prevM.levelPointsCredit,
            5000 + elapsedDays * 5000, "crédito de nivel"],
          [nextM.investedTotal - prevM.investedTotal,
            100_000 + elapsedHours * 20_000, "invested"],
          [nextM.treasuryIron - prevM.treasuryIron,
            100_000 + elapsedHours * 20_000, "tesorería"],
          [nextM.equippedTotal - prevM.equippedTotal,
            50 + elapsedDays * 50, "equipo"],
          [nextM.floorsCleared - prevM.floorsCleared,
            2 + elapsedDays, "pisos"],
          [nextM.brokenFloors - prevM.brokenFloors,
            2 + elapsedDays, "pisos rotos"],
        ];
        for (const r of ["comida", "agua", "energia", "minerales"])
          gains.push([(Number(resources[r]) || 0) -
            (Number(prevM.resources[r]) || 0),
            50000 + elapsedHours * 20000, r]);
        for (const [gain, cap, label] of gains)
          if (gain > cap)
            return { ok: false, error: `implausible_save: salto de ${label}` };
        for (const [k, v] of Object.entries(nextM.counters)) {
          if (typeof v !== "number") continue;
          const gain = v - (Number(prevM.counters[k]) || 0);
          const cap = k === "goldEarned" ? 100 + elapsedDays * 100
            : 100_000 + elapsedDays * 100_000;
          if (gain > cap)
            return { ok: false, error: `implausible_save: contador ${k}` };
        }
      }
    }
  }
  return { ok: true };
}
function wouldOverwriteProgress(existing, incoming) {
  const prev = saveProgress(existing);
  if (!prev || prev.fresh) return false;
  const next = saveProgress(incoming);
  if (!next || next.fresh) return true;
  // v0.244: tampoco pisa una partida mucho mejor (la
  // restaurada nivel 26 frente a la vacía ya jugada un rato,
  // que ya no cuenta como «fresh»).
  return prev.score > next.score + 50_000;
}

// ------------------------------------------------------------------
// Restauración v0.244 (solo 0x8981…5a0a, una sola vez)
// ------------------------------------------------------------------
// v0.245: SIEMPRE en minúsculas. La constante en checksum
// nunca igualaba la wallet normalizada de la sesión y la
// restauración no se aplicaba; la fila restaurada además se
// insertó con clave checksum y la búsqueda exacta no la veía.
const RESTORE_244_WALLET =
  "0x898116872cc7a0c093bfaec82d9ddd3f0de65a0a";
// Partida generada por restore244.ts (determinista); las
// marcas de tiempo se refrescan al aplicarla.
const RESTORE_244_STATE = "{\"version\":1,\"resources\":{\"comida\":850,\"agua\":850,\"energia\":800,\"oro\":16,\"hierro\":4000,\"minerales\":850},\"cells\":[{\"type\":\"cocina\",\"level\":5,\"invested\":550,\"hp\":460,\"investedGold\":10},{\"type\":\"destileria\",\"level\":5,\"invested\":550,\"hp\":460,\"investedGold\":10},{\"type\":\"generador\",\"level\":5,\"invested\":660,\"hp\":460,\"investedGold\":12},{\"type\":\"dormitorio\",\"level\":5,\"invested\":495,\"hp\":460,\"investedGold\":9},{\"type\":\"taller\",\"level\":5,\"invested\":825,\"hp\":460,\"investedGold\":15},{\"type\":\"radio\",\"level\":4,\"invested\":880,\"hp\":340},{\"type\":\"granja\",\"level\":5,\"invested\":440,\"hp\":460,\"investedGold\":8},{\"type\":\"mina\",\"level\":5,\"invested\":1375,\"hp\":460,\"investedGold\":25},{\"type\":\"entrenamiento\",\"level\":4,\"invested\":660,\"hp\":340},{\"type\":\"forja\",\"level\":5,\"invested\":935,\"hp\":460,\"investedGold\":17},{\"type\":\"biblioteca\",\"level\":4,\"invested\":660,\"hp\":340},{\"type\":\"enfermeria\",\"level\":5,\"invested\":880,\"hp\":460,\"investedGold\":16},{\"type\":\"almacen\",\"level\":5,\"invested\":385,\"hp\":460,\"investedGold\":7},{\"type\":\"dormitorio\",\"level\":5,\"invested\":495,\"hp\":460,\"investedGold\":9},{\"type\":\"cocina\",\"level\":4,\"invested\":440,\"hp\":340},{\"type\":\"destileria\",\"level\":4,\"invested\":440,\"hp\":340},{\"type\":\"generador\",\"level\":4,\"invested\":528,\"hp\":340},{\"type\":\"dormitorio\",\"level\":5,\"invested\":495,\"hp\":460,\"investedGold\":9},{\"type\":\"almacen\",\"level\":5,\"invested\":385,\"hp\":460,\"investedGold\":7},{\"type\":\"fundicion\",\"level\":5,\"invested\":2200,\"hp\":460,\"investedGold\":120},{\"type\":\"estar\",\"level\":3,\"invested\":363,\"hp\":240},{\"type\":\"torre\",\"level\":3,\"invested\":462,\"hp\":240},{\"type\":\"armeria\",\"level\":3,\"invested\":594,\"hp\":240},{\"type\":\"invernadero\",\"level\":3,\"invested\":429,\"hp\":240},{\"type\":\"laboratorio\",\"level\":3,\"invested\":660,\"hp\":240},{\"type\":\"tesoreria\",\"level\":3,\"invested\":726,\"hp\":240},{\"type\":\"ascensor\",\"level\":3,\"invested\":627,\"hp\":240},{\"type\":\"cerveceria\",\"level\":3,\"invested\":462,\"hp\":240},{\"type\":\"guarderia\",\"level\":2,\"invested\":352,\"hp\":160},{\"type\":\"templo\",\"level\":2,\"invested\":374,\"hp\":160},{\"type\":\"prision\",\"level\":2,\"invested\":330,\"hp\":160},null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],\"orcs\":[{\"id\":1,\"name\":\"Ghorza\",\"level\":32,\"xp\":730,\"health\":348,\"maxHealth\":348,\"happiness\":91,\"stats\":{\"FUE\":6,\"AGI\":18,\"INT\":6,\"CAR\":11,\"SUE\":5,\"EFI\":8},\"room\":0,\"equip\":{\"AGI\":\"botas_viento\"},\"skin\":0,\"hair\":0,\"train\":0,\"fatigue\":2,\"sleepiness\":21,\"workProgress\":0.7164500276558101},{\"id\":2,\"name\":\"Brakk\",\"level\":30,\"xp\":1269,\"health\":332,\"maxHealth\":332,\"happiness\":89,\"stats\":{\"FUE\":5,\"AGI\":18,\"INT\":11,\"CAR\":6,\"SUE\":8,\"EFI\":2},\"room\":0,\"equip\":{\"AGI\":\"botas_viento\"},\"skin\":1,\"hair\":1,\"train\":0,\"fatigue\":2,\"sleepiness\":7,\"workProgress\":0.6194760897196829},{\"id\":3,\"name\":\"Urzog\",\"level\":29,\"xp\":551,\"health\":324,\"maxHealth\":324,\"happiness\":88,\"stats\":{\"FUE\":6,\"AGI\":18,\"INT\":6,\"CAR\":8,\"SUE\":5,\"EFI\":3},\"room\":0,\"equip\":{\"AGI\":\"botas_viento\"},\"skin\":2,\"hair\":2,\"train\":0,\"fatigue\":16,\"sleepiness\":28,\"workProgress\":0.30494887894019485},{\"id\":4,\"name\":\"Mokna\",\"level\":28,\"xp\":1525,\"health\":316,\"maxHealth\":316,\"happiness\":94,\"stats\":{\"FUE\":11,\"AGI\":18,\"INT\":7,\"CAR\":9,\"SUE\":5,\"EFI\":6},\"room\":0,\"equip\":{\"AGI\":\"botas_viento\"},\"skin\":0,\"hair\":3,\"train\":0,\"fatigue\":16,\"sleepiness\":24,\"workProgress\":0.21812153537757695},{\"id\":5,\"name\":\"Thokk\",\"level\":12,\"xp\":379,\"health\":188,\"maxHealth\":188,\"happiness\":85,\"stats\":{\"FUE\":6,\"AGI\":5,\"INT\":14,\"CAR\":9,\"SUE\":5,\"EFI\":2},\"room\":1,\"equip\":{},\"skin\":1,\"hair\":0,\"train\":0,\"fatigue\":1,\"sleepiness\":1,\"workProgress\":0.44070534291677177},{\"id\":6,\"name\":\"Zarga\",\"level\":18,\"xp\":393,\"health\":236,\"maxHealth\":236,\"happiness\":94,\"stats\":{\"FUE\":9,\"AGI\":7,\"INT\":17,\"CAR\":11,\"SUE\":6,\"EFI\":2},\"room\":1,\"equip\":{\"INT\":\"cetro_arcano\"},\"skin\":2,\"hair\":1,\"train\":0,\"fatigue\":19,\"sleepiness\":26,\"workProgress\":0.09432085463777184},{\"id\":7,\"name\":\"Grubnak\",\"level\":13,\"xp\":343,\"health\":196,\"maxHealth\":196,\"happiness\":83,\"stats\":{\"FUE\":6,\"AGI\":6,\"INT\":12,\"CAR\":11,\"SUE\":6,\"EFI\":9},\"room\":1,\"equip\":{},\"skin\":0,\"hair\":2,\"train\":0,\"fatigue\":3,\"sleepiness\":20,\"workProgress\":0.591848147334531},{\"id\":8,\"name\":\"Shagra\",\"level\":24,\"xp\":1245,\"health\":284,\"maxHealth\":284,\"happiness\":92,\"stats\":{\"FUE\":6,\"AGI\":11,\"INT\":18,\"CAR\":11,\"SUE\":5,\"EFI\":9},\"room\":1,\"equip\":{\"INT\":\"cetro_arcano\"},\"skin\":1,\"hair\":3,\"train\":0,\"fatigue\":11,\"sleepiness\":29,\"workProgress\":0.3125793649815023},{\"id\":9,\"name\":\"Durotan\",\"level\":12,\"xp\":463,\"health\":188,\"maxHealth\":188,\"happiness\":87,\"stats\":{\"FUE\":14,\"AGI\":5,\"INT\":11,\"CAR\":6,\"SUE\":8,\"EFI\":8},\"room\":2,\"equip\":{},\"skin\":2,\"hair\":0,\"train\":0,\"fatigue\":23,\"sleepiness\":3,\"workProgress\":0.07211811258457601},{\"id\":10,\"name\":\"Morgra\",\"level\":18,\"xp\":606,\"health\":236,\"maxHealth\":236,\"happiness\":93,\"stats\":{\"FUE\":16,\"AGI\":11,\"INT\":7,\"CAR\":11,\"SUE\":8,\"EFI\":2},\"room\":2,\"equip\":{\"FUE\":\"hacha_guerra\"},\"skin\":0,\"hair\":1,\"train\":0,\"fatigue\":20,\"sleepiness\":18,\"workProgress\":0.2286868104711175},{\"id\":11,\"name\":\"Karguk\",\"level\":19,\"xp\":952,\"health\":244,\"maxHealth\":244,\"happiness\":82,\"stats\":{\"FUE\":14,\"AGI\":10,\"INT\":11,\"CAR\":9,\"SUE\":9,\"EFI\":6},\"room\":2,\"equip\":{\"FUE\":\"hacha_guerra\"},\"skin\":1,\"hair\":2,\"train\":0,\"fatigue\":12,\"sleepiness\":21,\"workProgress\":0.28753195446915925},{\"id\":12,\"name\":\"Yubba\",\"level\":25,\"xp\":950,\"health\":292,\"maxHealth\":292,\"happiness\":93,\"stats\":{\"FUE\":18,\"AGI\":7,\"INT\":8,\"CAR\":9,\"SUE\":6,\"EFI\":2},\"room\":2,\"equip\":{\"FUE\":\"hacha_guerra\"},\"skin\":2,\"hair\":3,\"train\":0,\"fatigue\":9,\"sleepiness\":2,\"workProgress\":0.6672411162871867},{\"id\":13,\"name\":\"Snaga\",\"level\":15,\"xp\":377,\"health\":212,\"maxHealth\":212,\"happiness\":86,\"stats\":{\"FUE\":7,\"AGI\":6,\"INT\":14,\"CAR\":10,\"SUE\":10,\"EFI\":3},\"room\":4,\"equip\":{},\"skin\":0,\"hair\":0,\"train\":0,\"fatigue\":9,\"sleepiness\":4,\"workProgress\":0.6419774047099054},{\"id\":14,\"name\":\"Ruknar\",\"level\":12,\"xp\":257,\"health\":188,\"maxHealth\":188,\"happiness\":89,\"stats\":{\"FUE\":6,\"AGI\":5,\"INT\":14,\"CAR\":8,\"SUE\":5,\"EFI\":3},\"room\":4,\"equip\":{},\"skin\":1,\"hair\":1,\"train\":0,\"fatigue\":1,\"sleepiness\":1,\"workProgress\":0.7203235132619739},{\"id\":15,\"name\":\"Olga\",\"level\":16,\"xp\":600,\"health\":220,\"maxHealth\":220,\"happiness\":82,\"stats\":{\"FUE\":9,\"AGI\":11,\"INT\":15,\"CAR\":7,\"SUE\":10,\"EFI\":7},\"room\":4,\"equip\":{},\"skin\":2,\"hair\":2,\"train\":0,\"fatigue\":17,\"sleepiness\":1,\"workProgress\":0.20552479731850326},{\"id\":16,\"name\":\"Varguk\",\"level\":17,\"xp\":307,\"health\":228,\"maxHealth\":228,\"happiness\":85,\"stats\":{\"FUE\":6,\"AGI\":5,\"INT\":15,\"CAR\":6,\"SUE\":6,\"EFI\":8},\"room\":4,\"equip\":{},\"skin\":0,\"hair\":3,\"train\":0,\"fatigue\":18,\"sleepiness\":5,\"workProgress\":0.08762773289345205},{\"id\":17,\"name\":\"Nazgrel\",\"level\":13,\"xp\":400,\"health\":196,\"maxHealth\":196,\"happiness\":91,\"stats\":{\"FUE\":8,\"AGI\":5,\"INT\":9,\"CAR\":12,\"SUE\":10,\"EFI\":6},\"room\":5,\"equip\":{},\"skin\":1,\"hair\":0,\"train\":0,\"fatigue\":12,\"sleepiness\":24,\"workProgress\":0.1268671730067581},{\"id\":18,\"name\":\"Burzum\",\"level\":18,\"xp\":453,\"health\":236,\"maxHealth\":236,\"happiness\":86,\"stats\":{\"FUE\":11,\"AGI\":6,\"INT\":8,\"CAR\":17,\"SUE\":11,\"EFI\":8},\"room\":5,\"equip\":{\"CAR\":\"manto_jefe\"},\"skin\":2,\"hair\":1,\"train\":0,\"fatigue\":23,\"sleepiness\":7,\"workProgress\":0.9438088913448155},{\"id\":19,\"name\":\"Lagduf\",\"level\":12,\"xp\":289,\"health\":188,\"maxHealth\":188,\"happiness\":90,\"stats\":{\"FUE\":9,\"AGI\":13,\"INT\":10,\"CAR\":7,\"SUE\":10,\"EFI\":3},\"room\":6,\"equip\":{},\"skin\":0,\"hair\":2,\"train\":0,\"fatigue\":17,\"sleepiness\":27,\"workProgress\":0.3170788446441293},{\"id\":20,\"name\":\"Mauhur\",\"level\":19,\"xp\":854,\"health\":244,\"maxHealth\":244,\"happiness\":90,\"stats\":{\"FUE\":10,\"AGI\":16,\"INT\":11,\"CAR\":5,\"SUE\":6,\"EFI\":5},\"room\":6,\"equip\":{\"AGI\":\"botas_viento\"},\"skin\":1,\"hair\":3,\"train\":0,\"fatigue\":8,\"sleepiness\":7,\"workProgress\":0.9284606529399753},{\"id\":21,\"name\":\"Ugluk\",\"level\":13,\"xp\":455,\"health\":196,\"maxHealth\":196,\"happiness\":95,\"stats\":{\"FUE\":8,\"AGI\":12,\"INT\":6,\"CAR\":6,\"SUE\":10,\"EFI\":4},\"room\":6,\"equip\":{},\"skin\":2,\"hair\":0,\"train\":0,\"fatigue\":18,\"sleepiness\":1,\"workProgress\":0.6596981608308852},{\"id\":22,\"name\":\"Sharku\",\"level\":26,\"xp\":1239,\"health\":300,\"maxHealth\":300,\"happiness\":85,\"stats\":{\"FUE\":18,\"AGI\":9,\"INT\":11,\"CAR\":10,\"SUE\":9,\"EFI\":8},\"room\":7,\"equip\":{\"FUE\":\"hacha_guerra\"},\"skin\":0,\"hair\":1,\"train\":0,\"fatigue\":1,\"sleepiness\":20,\"workProgress\":0.355475737946108},{\"id\":23,\"name\":\"Gorbag\",\"level\":15,\"xp\":594,\"health\":212,\"maxHealth\":212,\"happiness\":91,\"stats\":{\"FUE\":13,\"AGI\":7,\"INT\":11,\"CAR\":5,\"SUE\":5,\"EFI\":6},\"room\":7,\"equip\":{},\"skin\":1,\"hair\":2,\"train\":0,\"fatigue\":24,\"sleepiness\":24,\"workProgress\":0.17077952506951988},{\"id\":24,\"name\":\"Radbug\",\"level\":14,\"xp\":247,\"health\":204,\"maxHealth\":204,\"happiness\":86,\"stats\":{\"FUE\":13,\"AGI\":9,\"INT\":9,\"CAR\":11,\"SUE\":10,\"EFI\":4},\"room\":7,\"equip\":{},\"skin\":2,\"hair\":3,\"train\":0,\"fatigue\":15,\"sleepiness\":16,\"workProgress\":0.10320110293105245},{\"id\":25,\"name\":\"Torgra\",\"level\":14,\"xp\":570,\"health\":204,\"maxHealth\":204,\"happiness\":93,\"stats\":{\"FUE\":14,\"AGI\":6,\"INT\":7,\"CAR\":6,\"SUE\":10,\"EFI\":6},\"room\":7,\"equip\":{},\"skin\":0,\"hair\":0,\"train\":0,\"fatigue\":18,\"sleepiness\":2,\"workProgress\":0.3337578228674829},{\"id\":26,\"name\":\"Wulfak\",\"level\":23,\"xp\":359,\"health\":276,\"maxHealth\":276,\"happiness\":94,\"stats\":{\"FUE\":17,\"AGI\":7,\"INT\":9,\"CAR\":5,\"SUE\":6,\"EFI\":5},\"room\":9,\"equip\":{\"FUE\":\"hacha_guerra\"},\"skin\":1,\"hair\":1,\"train\":0,\"fatigue\":11,\"sleepiness\":23,\"workProgress\":0.11784319789148867},{\"id\":27,\"name\":\"Zogzog\",\"level\":18,\"xp\":827,\"health\":236,\"maxHealth\":236,\"happiness\":87,\"stats\":{\"FUE\":14,\"AGI\":9,\"INT\":11,\"CAR\":11,\"SUE\":10,\"EFI\":9},\"room\":9,\"equip\":{\"FUE\":\"hacha_guerra\"},\"skin\":2,\"hair\":2,\"train\":0,\"fatigue\":13,\"sleepiness\":24,\"workProgress\":0.8870218119118363},{\"id\":28,\"name\":\"Branka\",\"level\":14,\"xp\":470,\"health\":204,\"maxHealth\":204,\"happiness\":93,\"stats\":{\"FUE\":14,\"AGI\":10,\"INT\":7,\"CAR\":5,\"SUE\":6,\"EFI\":9},\"room\":9,\"equip\":{},\"skin\":0,\"hair\":3,\"train\":0,\"fatigue\":4,\"sleepiness\":1,\"workProgress\":0.2365235686302185},{\"id\":29,\"name\":\"Krimpa\",\"level\":24,\"xp\":1200,\"health\":284,\"maxHealth\":284,\"happiness\":89,\"stats\":{\"FUE\":18,\"AGI\":5,\"INT\":9,\"CAR\":10,\"SUE\":10,\"EFI\":4},\"room\":9,\"equip\":{\"FUE\":\"hacha_guerra\"},\"skin\":1,\"hair\":0,\"train\":0,\"fatigue\":19,\"sleepiness\":0,\"workProgress\":0.9984117976855487},{\"id\":30,\"name\":\"Dregor\",\"level\":19,\"xp\":591,\"health\":244,\"maxHealth\":244,\"happiness\":84,\"stats\":{\"FUE\":8,\"AGI\":5,\"INT\":10,\"CAR\":17,\"SUE\":11,\"EFI\":6},\"room\":11,\"equip\":{\"CAR\":\"manto_jefe\"},\"skin\":2,\"hair\":1,\"train\":0,\"fatigue\":22,\"sleepiness\":17,\"workProgress\":0.8972905513364822},{\"id\":31,\"name\":\"Hulda\",\"level\":25,\"xp\":1233,\"health\":292,\"maxHealth\":292,\"happiness\":85,\"stats\":{\"FUE\":11,\"AGI\":9,\"INT\":6,\"CAR\":18,\"SUE\":8,\"EFI\":3},\"room\":11,\"equip\":{\"CAR\":\"manto_jefe\"},\"skin\":0,\"hair\":2,\"train\":0,\"fatigue\":23,\"sleepiness\":1,\"workProgress\":0.19874559389427304},{\"id\":32,\"name\":\"Skabrat\",\"level\":16,\"xp\":247,\"health\":220,\"maxHealth\":220,\"happiness\":93,\"stats\":{\"FUE\":8,\"AGI\":10,\"INT\":6,\"CAR\":13,\"SUE\":5,\"EFI\":7},\"room\":11,\"equip\":{},\"skin\":1,\"hair\":3,\"train\":0,\"fatigue\":9,\"sleepiness\":24,\"workProgress\":0.9158098523039371},{\"id\":33,\"name\":\"Morvain\",\"level\":22,\"xp\":1055,\"health\":268,\"maxHealth\":268,\"happiness\":86,\"stats\":{\"FUE\":11,\"AGI\":17,\"INT\":7,\"CAR\":9,\"SUE\":8,\"EFI\":2},\"room\":14,\"equip\":{\"AGI\":\"botas_viento\"},\"skin\":2,\"hair\":0,\"train\":0,\"fatigue\":19,\"sleepiness\":14,\"workProgress\":0.45457339053973556},{\"id\":34,\"name\":\"Ghazka\",\"level\":12,\"xp\":369,\"health\":188,\"maxHealth\":188,\"happiness\":88,\"stats\":{\"FUE\":9,\"AGI\":13,\"INT\":11,\"CAR\":7,\"SUE\":6,\"EFI\":8},\"room\":14,\"equip\":{},\"skin\":0,\"hair\":1,\"train\":0,\"fatigue\":17,\"sleepiness\":3,\"workProgress\":0.9009826660621911},{\"id\":35,\"name\":\"Urzula\",\"level\":14,\"xp\":226,\"health\":204,\"maxHealth\":204,\"happiness\":93,\"stats\":{\"FUE\":11,\"AGI\":13,\"INT\":10,\"CAR\":11,\"SUE\":11,\"EFI\":3},\"room\":14,\"equip\":{},\"skin\":1,\"hair\":2,\"train\":0,\"fatigue\":9,\"sleepiness\":4,\"workProgress\":0.33397456584498286},{\"id\":36,\"name\":\"Bolgash\",\"level\":24,\"xp\":1009,\"health\":284,\"maxHealth\":284,\"happiness\":87,\"stats\":{\"FUE\":5,\"AGI\":11,\"INT\":16,\"CAR\":8,\"SUE\":7,\"EFI\":8},\"room\":15,\"equip\":{\"INT\":\"cetro_arcano\"},\"skin\":2,\"hair\":3,\"train\":0,\"fatigue\":22,\"sleepiness\":23,\"workProgress\":0.8928727791644633},{\"id\":37,\"name\":\"Snorri\",\"level\":26,\"xp\":1486,\"health\":300,\"maxHealth\":300,\"happiness\":83,\"stats\":{\"FUE\":7,\"AGI\":11,\"INT\":18,\"CAR\":7,\"SUE\":8,\"EFI\":6},\"room\":15,\"equip\":{\"INT\":\"cetro_arcano\"},\"skin\":0,\"hair\":0,\"train\":0,\"fatigue\":19,\"sleepiness\":17,\"workProgress\":0.026465400820598006},{\"id\":38,\"name\":\"Yagmur\",\"level\":14,\"xp\":428,\"health\":204,\"maxHealth\":204,\"happiness\":90,\"stats\":{\"FUE\":11,\"AGI\":6,\"INT\":14,\"CAR\":11,\"SUE\":8,\"EFI\":9},\"room\":15,\"equip\":{},\"skin\":1,\"hair\":1,\"train\":0,\"fatigue\":14,\"sleepiness\":27,\"workProgress\":0.21560489176772535},{\"id\":39,\"name\":\"Krogar\",\"level\":15,\"xp\":435,\"health\":212,\"maxHealth\":212,\"happiness\":93,\"stats\":{\"FUE\":16,\"AGI\":5,\"INT\":9,\"CAR\":8,\"SUE\":9,\"EFI\":3},\"room\":16,\"equip\":{},\"skin\":2,\"hair\":2,\"train\":0,\"fatigue\":24,\"sleepiness\":1,\"workProgress\":0.03654983430169523},{\"id\":40,\"name\":\"Vexna\",\"level\":13,\"xp\":375,\"health\":196,\"maxHealth\":196,\"happiness\":90,\"stats\":{\"FUE\":14,\"AGI\":9,\"INT\":7,\"CAR\":7,\"SUE\":9,\"EFI\":4},\"room\":16,\"equip\":{},\"skin\":0,\"hair\":3,\"train\":0,\"fatigue\":14,\"sleepiness\":12,\"workProgress\":0.9366384642198682},{\"id\":41,\"name\":\"Dumag\",\"level\":14,\"xp\":196,\"health\":204,\"maxHealth\":204,\"happiness\":89,\"stats\":{\"FUE\":13,\"AGI\":10,\"INT\":9,\"CAR\":10,\"SUE\":11,\"EFI\":2},\"room\":16,\"equip\":{},\"skin\":1,\"hair\":0,\"train\":0,\"fatigue\":23,\"sleepiness\":14,\"workProgress\":0.28665064624510705},{\"id\":42,\"name\":\"Ragash\",\"level\":20,\"xp\":628,\"health\":252,\"maxHealth\":252,\"happiness\":90,\"stats\":{\"FUE\":8,\"AGI\":8,\"INT\":18,\"CAR\":9,\"SUE\":7,\"EFI\":6},\"room\":19,\"equip\":{\"INT\":\"cetro_arcano\"},\"skin\":2,\"hair\":1,\"train\":0,\"fatigue\":6,\"sleepiness\":25,\"workProgress\":0.41131955990567803},{\"id\":43,\"name\":\"Olbrum\",\"level\":20,\"xp\":484,\"health\":252,\"maxHealth\":252,\"happiness\":92,\"stats\":{\"FUE\":5,\"AGI\":5,\"INT\":17,\"CAR\":9,\"SUE\":6,\"EFI\":7},\"room\":19,\"equip\":{\"INT\":\"cetro_arcano\"},\"skin\":0,\"hair\":2,\"train\":0,\"fatigue\":13,\"sleepiness\":17,\"workProgress\":0.40074792597442865},{\"id\":44,\"name\":\"Zimra\",\"level\":17,\"xp\":424,\"health\":228,\"maxHealth\":228,\"happiness\":90,\"stats\":{\"FUE\":11,\"AGI\":9,\"INT\":16,\"CAR\":9,\"SUE\":8,\"EFI\":6},\"room\":19,\"equip\":{},\"skin\":1,\"hair\":3,\"train\":0,\"fatigue\":3,\"sleepiness\":15,\"workProgress\":0.8069338258355856},{\"id\":45,\"name\":\"Thraka\",\"level\":14,\"xp\":589,\"health\":204,\"maxHealth\":204,\"happiness\":90,\"stats\":{\"FUE\":5,\"AGI\":6,\"INT\":13,\"CAR\":9,\"SUE\":9,\"EFI\":4},\"room\":19,\"equip\":{},\"skin\":2,\"hair\":0,\"train\":0,\"fatigue\":1,\"sleepiness\":15,\"workProgress\":0.585282888263464},{\"id\":46,\"name\":\"Gulda\",\"level\":23,\"xp\":428,\"health\":276,\"maxHealth\":276,\"happiness\":91,\"stats\":{\"FUE\":10,\"AGI\":5,\"INT\":9,\"CAR\":18,\"SUE\":9,\"EFI\":7},\"room\":20,\"equip\":{\"CAR\":\"manto_jefe\"},\"skin\":0,\"hair\":1,\"train\":0,\"fatigue\":6,\"sleepiness\":25,\"workProgress\":0.5934322108514607},{\"id\":47,\"name\":\"Mozgrok\",\"level\":12,\"xp\":197,\"health\":188,\"maxHealth\":188,\"happiness\":93,\"stats\":{\"FUE\":6,\"AGI\":11,\"INT\":7,\"CAR\":13,\"SUE\":5,\"EFI\":4},\"room\":20,\"equip\":{},\"skin\":1,\"hair\":2,\"train\":0,\"fatigue\":13,\"sleepiness\":27,\"workProgress\":0.5103486343286932},{\"id\":48,\"name\":\"Harza\",\"level\":26,\"xp\":826,\"health\":300,\"maxHealth\":300,\"happiness\":94,\"stats\":{\"FUE\":5,\"AGI\":8,\"INT\":5,\"CAR\":18,\"SUE\":10,\"EFI\":2},\"room\":21,\"equip\":{\"CAR\":\"manto_jefe\"},\"skin\":2,\"hair\":3,\"train\":0,\"fatigue\":19,\"sleepiness\":4,\"workProgress\":0.9248732621781528},{\"id\":49,\"name\":\"Korgath\",\"level\":26,\"xp\":1571,\"health\":300,\"maxHealth\":300,\"happiness\":82,\"stats\":{\"FUE\":6,\"AGI\":10,\"INT\":5,\"CAR\":18,\"SUE\":11,\"EFI\":4},\"room\":21,\"equip\":{\"CAR\":\"manto_jefe\"},\"skin\":0,\"hair\":0,\"train\":0,\"fatigue\":6,\"sleepiness\":24,\"workProgress\":0.7756649968214333},{\"id\":50,\"name\":\"Muzgash\",\"level\":15,\"xp\":243,\"health\":212,\"maxHealth\":212,\"happiness\":89,\"stats\":{\"FUE\":8,\"AGI\":8,\"INT\":11,\"CAR\":16,\"SUE\":11,\"EFI\":5},\"room\":21,\"equip\":{},\"skin\":1,\"hair\":1,\"train\":0,\"fatigue\":11,\"sleepiness\":7,\"workProgress\":0.7704290424007922},{\"id\":51,\"name\":\"Roknar\",\"level\":20,\"xp\":802,\"health\":252,\"maxHealth\":252,\"happiness\":95,\"stats\":{\"FUE\":15,\"AGI\":7,\"INT\":10,\"CAR\":8,\"SUE\":9,\"EFI\":2},\"room\":22,\"equip\":{\"FUE\":\"hacha_guerra\"},\"skin\":2,\"hair\":2,\"train\":0,\"fatigue\":8,\"sleepiness\":24,\"workProgress\":0.4856880910228938},{\"id\":52,\"name\":\"Shulka\",\"level\":22,\"xp\":1064,\"health\":268,\"maxHealth\":268,\"happiness\":91,\"stats\":{\"FUE\":15,\"AGI\":11,\"INT\":9,\"CAR\":8,\"SUE\":5,\"EFI\":3},\"room\":22,\"equip\":{\"FUE\":\"hacha_guerra\"},\"skin\":0,\"hair\":3,\"train\":0,\"fatigue\":19,\"sleepiness\":4,\"workProgress\":0.7277730209752917},{\"id\":53,\"name\":\"Targok\",\"level\":15,\"xp\":419,\"health\":212,\"maxHealth\":212,\"happiness\":92,\"stats\":{\"FUE\":7,\"AGI\":14,\"INT\":7,\"CAR\":8,\"SUE\":10,\"EFI\":8},\"room\":23,\"equip\":{},\"skin\":1,\"hair\":0,\"train\":0,\"fatigue\":1,\"sleepiness\":2,\"workProgress\":0.0491882860660553},{\"id\":54,\"name\":\"Urzanna\",\"level\":19,\"xp\":467,\"health\":244,\"maxHealth\":244,\"happiness\":87,\"stats\":{\"FUE\":6,\"AGI\":17,\"INT\":5,\"CAR\":7,\"SUE\":7,\"EFI\":5},\"room\":23,\"equip\":{\"AGI\":\"botas_viento\"},\"skin\":2,\"hair\":1,\"train\":0,\"fatigue\":13,\"sleepiness\":25,\"workProgress\":0.26862573460675776},{\"id\":55,\"name\":\"Vorgath\",\"level\":13,\"xp\":374,\"health\":196,\"maxHealth\":196,\"happiness\":88,\"stats\":{\"FUE\":7,\"AGI\":5,\"INT\":12,\"CAR\":8,\"SUE\":9,\"EFI\":2},\"room\":24,\"equip\":{},\"skin\":0,\"hair\":2,\"train\":0,\"fatigue\":17,\"sleepiness\":29,\"workProgress\":0.3994973006192595},{\"id\":56,\"name\":\"Zulmira\",\"level\":17,\"xp\":666,\"health\":228,\"maxHealth\":228,\"happiness\":95,\"stats\":{\"FUE\":11,\"AGI\":10,\"INT\":13,\"CAR\":8,\"SUE\":11,\"EFI\":7},\"room\":24,\"equip\":{},\"skin\":1,\"hair\":3,\"train\":0,\"fatigue\":3,\"sleepiness\":19,\"workProgress\":0.7472369645256549},{\"id\":57,\"name\":\"Brakka\",\"level\":8,\"xp\":286,\"health\":156,\"maxHealth\":156,\"happiness\":92,\"stats\":{\"FUE\":10,\"AGI\":6,\"INT\":5,\"CAR\":11,\"SUE\":6,\"EFI\":6},\"room\":25,\"equip\":{},\"skin\":2,\"hair\":0,\"train\":0,\"fatigue\":23,\"sleepiness\":27,\"workProgress\":0.9405604577623308},{\"id\":58,\"name\":\"Ghorbash\",\"level\":11,\"xp\":163,\"health\":180,\"maxHealth\":180,\"happiness\":90,\"stats\":{\"FUE\":5,\"AGI\":13,\"INT\":5,\"CAR\":11,\"SUE\":9,\"EFI\":9},\"room\":26,\"equip\":{},\"skin\":0,\"hair\":1,\"train\":0,\"fatigue\":20,\"sleepiness\":5,\"workProgress\":0.6802427200600505},{\"id\":59,\"name\":\"Moktar\",\"level\":8,\"xp\":329,\"health\":156,\"maxHealth\":156,\"happiness\":95,\"stats\":{\"FUE\":11,\"AGI\":11,\"INT\":9,\"CAR\":12,\"SUE\":7,\"EFI\":3},\"room\":27,\"equip\":{},\"skin\":1,\"hair\":2,\"train\":0,\"fatigue\":11,\"sleepiness\":0,\"workProgress\":0.8294003829360008},{\"id\":60,\"name\":\"Nazgulla\",\"level\":11,\"xp\":519,\"health\":180,\"maxHealth\":180,\"happiness\":89,\"stats\":{\"FUE\":8,\"AGI\":7,\"INT\":7,\"CAR\":13,\"SUE\":5,\"EFI\":9},\"room\":27,\"equip\":{},\"skin\":2,\"hair\":3,\"train\":0,\"fatigue\":7,\"sleepiness\":28,\"workProgress\":0.17552411532960832},{\"id\":61,\"name\":\"Rukmira\",\"level\":12,\"xp\":558,\"health\":188,\"maxHealth\":188,\"happiness\":90,\"stats\":{\"FUE\":6,\"AGI\":11,\"INT\":6,\"CAR\":15,\"SUE\":7,\"EFI\":8},\"room\":28,\"equip\":{},\"skin\":0,\"hair\":0,\"train\":0,\"fatigue\":1,\"sleepiness\":23,\"workProgress\":0.8564560513477772},{\"id\":62,\"name\":\"Thulgar\",\"level\":8,\"xp\":260,\"health\":156,\"maxHealth\":156,\"happiness\":92,\"stats\":{\"FUE\":5,\"AGI\":9,\"INT\":8,\"CAR\":11,\"SUE\":9,\"EFI\":2},\"room\":29,\"equip\":{},\"skin\":1,\"hair\":1,\"train\":0,\"fatigue\":9,\"sleepiness\":3,\"workProgress\":0.9617192030418664},{\"id\":63,\"name\":\"Zagmok\",\"level\":11,\"xp\":563,\"health\":180,\"maxHealth\":180,\"happiness\":94,\"stats\":{\"FUE\":11,\"AGI\":7,\"INT\":9,\"CAR\":9,\"SUE\":6,\"EFI\":5},\"room\":30,\"equip\":{},\"skin\":2,\"hair\":2,\"train\":0,\"fatigue\":15,\"sleepiness\":28,\"workProgress\":0.6005330418702215},{\"id\":64,\"name\":\"Orco 64\",\"level\":9,\"xp\":282,\"health\":164,\"maxHealth\":164,\"happiness\":94,\"stats\":{\"FUE\":14,\"AGI\":5,\"INT\":11,\"CAR\":5,\"SUE\":8,\"EFI\":2},\"room\":30,\"equip\":{},\"skin\":0,\"hair\":3,\"train\":0,\"fatigue\":8,\"sleepiness\":11,\"workProgress\":0.7418799183797091}],\"inventory\":{\"pocion_salud\":8,\"pocion_mayor\":4,\"kit_reparacion\":2,\"festin_tribu\":2},\"upgrades\":{\"antorchas_eternas\":2,\"estandarte_clan\":2,\"cristales_luz\":2,\"decoracion_cueva\":3,\"almacen_reforzado\":2,\"sala_trofeos\":2},\"counters\":{\"produced\":{\"comida\":42000,\"agua\":38000,\"energia\":52000,\"oro\":140,\"hierro\":68000,\"minerales\":24000},\"builtTypes\":[\"cocina\",\"destileria\",\"generador\",\"dormitorio\",\"taller\",\"radio\",\"granja\",\"mina\",\"entrenamiento\",\"forja\",\"biblioteca\",\"enfermeria\",\"almacen\",\"fundicion\",\"estar\",\"torre\",\"armeria\",\"invernadero\",\"laboratorio\",\"tesoreria\",\"ascensor\",\"cerveceria\",\"guarderia\",\"templo\",\"prision\"],\"soldUnits\":4200,\"incidentsWon\":280,\"equipped\":28,\"recruited\":58,\"built\":27,\"upgraded\":93,\"banished\":3,\"goldEarned\":54000,\"trained\":210,\"healed\":18000,\"elitesWon\":64,\"bossesWon\":18,\"digsDone\":27,\"expeditionsDone\":0,\"floorBossesWon\":1},\"objectivesClaimed\":[\"granja\",\"pop8\",\"comida300\",\"forja\",\"mina\",\"minerales100\",\"sala3\",\"vender100\",\"incidente1\",\"equipar1\",\"pop14\",\"agua1000\",\"radio\",\"pop20\",\"sala5\",\"incidente5\",\"orco10\",\"fundicion\"],\"peakOrcs\":64,\"peakRooms\":31,\"peakRoomLevelSum\":124,\"equippedItemIds\":[\"botas_viento\",\"cetro_arcano\",\"hacha_guerra\",\"manto_jefe\"],\"incident\":null,\"nextIncidentAt\":1797954405136,\"radioProgress\":0,\"radioReadyWarned\":false,\"candidates\":[],\"digs\":[],\"expeditions\":[],\"floorsCleared\":[1],\"pendingFloorRoom\":null,\"ownerUserId\":\"0x898116872cC7A0C093Bfaec82d9ddD3F0dE65A0a\",\"walletAddress\":\"0x898116872cC7A0C093Bfaec82d9ddD3F0dE65A0a\",\"levelFloor\":26,\"goldGeneratedTotal\":0,\"goldPendingEarned\":0,\"goldPendingSpent\":0,\"goldLedgerSynced\":true,\"goldBurnedTotal\":900,\"goldSmelteryMintedTotal\":120,\"goldPendingBurnItem\":0,\"goldPendingBurnUpgrade\":0,\"goldPendingConsumptionUpkeep\":0,\"goldPendingConsumptionSteal\":0,\"goldPendingSmelteryMint\":0,\"ggoldBalance\":16,\"fundicionDay\":{\"day\":\"2026-12-22\",\"produced\":0},\"restoreV244At\":1797953505136,\"nextOrcId\":65,\"lastSeen\":1797953505136,\"startedAt\":1797737505136,\"log\":[\"Partida restaurada: progreso recuperado. ¡A trabajar!\"]}";
function isWipedSave(progress) {
  if (!progress) return true;
  return progress.fresh ||
    (progress.level <= 3 && progress.orcs <= 12);
}
function restoreStateNow(nowMs = Date.now()) {
  const parsed = JSON.parse(RESTORE_244_STATE);
  parsed.ownerUserId = RESTORE_244_WALLET;
  parsed.walletAddress = RESTORE_244_WALLET;
  parsed.lastSeen = nowMs;
  parsed.nextIncidentAt = nowMs + 15 * 60_000;
  parsed.restoreV244At = nowMs;
  parsed.fundicionDay = {
    day: new Date(nowMs).toISOString().slice(0, 10), produced: 0,
  };
  return JSON.stringify(parsed);
}
/** Si es la wallet afectada y su partida guardada está
 *  borrada, persiste y devuelve la restaurada; si no, null. */
async function maybeRestoreSave(wallet, storedState) {
  if (wallet !== RESTORE_244_WALLET) return null;
  if (!isWipedSave(storedState ? saveProgress(storedState) : null))
    return null;
  const restored = restoreStateNow();
  const progress = saveProgress(restored);
  const result = await storeSave(wallet, restored, progress, null, { skipBaseline: true });
  if (result.blocked || result.conflict || result.implausible ||
      result.error)
    return null;
  return { state: restored, backend: result.backend };
}

// ------------------------------------------------------------------
// Rate-limit en memoria (antes de verificar firma y de tocar el
// almacén: una petición limitada no lee ni escribe nada).
// ------------------------------------------------------------------
const RATE_WINDOW_MS = 60_000;
const rateBuckets = new Map();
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

// ------------------------------------------------------------------
// Supabase: única fuente (v0.473)
// ------------------------------------------------------------------
function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  // v0.473 (orden del usuario): Supabase es la ÚNICA fuente
  // del guardado; ya no hay respaldo. Sin ambas variables
  // se falla cerrado con error claro.
  if (Boolean(url) !== Boolean(key))
    throw new Error("supabase_config_partial");
  if (!url) throw new Error("supabase_config_missing");
  if (!/^https:\/\//.test(url) &&
      !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url))
    throw new Error("supabase_config_insecure");
  return { url, key };
}
function supabaseHeaders(cfg, extra = {}) {
  return {
    apikey: cfg.key,
    authorization: `Bearer ${cfg.key}`,
    "content-type": "application/json",
    ...extra,
  };
}
let savesProbe = { ready: null, at: 0 };
function supabaseMissing(status, detail) {
  return (status === 404 || status === 400) &&
    /ghorzun_saves|ghorzun_docs|PGRST|42P01/.test(detail || "");
}
/** Puntuación de progreso de una fila (v0.245): entre filas
 *  duplicadas de la misma wallet gana la de más progreso. */
function saveRowScore(row) {
  // v0.314: con metadatos guardados no se parsea el state
  // entero solo para ordenar duplicadas (nivel/orcos/salas
  // dominan la puntuación; la restaurada gana igual).
  if (row && (Number(row.level) > 1 || Number(row.orcs) > 6 ||
      Number(row.rooms) > 4))
    return (Number(row.level) || 1) * 100_000 +
      (Number(row.orcs) || 0) * 1_000 + (Number(row.rooms) || 0) * 100;
  const progress = row ? saveProgress(row.state) : null;
  if (progress) return progress.score;
  return (Number(row?.level) || 1) * 100_000 +
    (Number(row?.orcs) || 0) * 1_000 + (Number(row?.rooms) || 0) * 100;
}
/** TODAS las filas de la wallet sin importar mayúsculas
 *  (v0.245): la restaurada quedó con clave checksum
 *  (0x8981…5a0a nivel 26) y el cliente recreó otra fresca en
 *  minúsculas (nivel 1); buscar con eq solo veía la fresca.
 *  ilike + filtro exacto en minúsculas, ordenadas por progreso:
 *  la primera es la buena y el resto son duplicadas a limpiar
 *  al guardar. */
async function supabaseSaveRow(cfg, wallet) {
  const key = String(wallet).toLowerCase();
  const res = await fetch(
    `${cfg.url}/rest/v1/ghorzun_saves?wallet=ilike.${encodeURIComponent(key)}&select=wallet,state,level,orcs,rooms,fresh,version,updated_at`,
    { headers: supabaseHeaders(cfg), signal: AbortSignal.timeout(8000), redirect: "error" },
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    if (supabaseMissing(res.status, detail)) return { missing: true };
    throw new Error(`supabase_save_read_${res.status}`);
  }
  const all = await res.json().catch(() => []);
  const rows = (Array.isArray(all) ? all : [])
    .filter((r) => r && String(r.wallet || "").toLowerCase() === key)
    // v0.460 (run-7 #88): manda versión y luego updated_at;
    // el score solo desempata (salvo diferencia enorme: la
    // fila restaurada v0.244 frente a una fresca recreada).
    .sort((a, b) => {
      const scoreDiff = saveRowScore(b) - saveRowScore(a);
      if (Math.abs(scoreDiff) > 50_000) return scoreDiff;
      return (Number(b.version) || 1) - (Number(a.version) || 1) ||
        String(b.updated_at || "").localeCompare(String(a.updated_at || "")) ||
        scoreDiff ||
        (String(a.wallet) === key ? -1 : 1);
    });
  return { row: rows[0] || null, rows };
}
async function supabaseSaveUpsert(cfg, wallet, state, progress, version, existing, duplicates) {
  const key = String(wallet).toLowerCase();
  const payload = {
    wallet: key, state,
    level: progress.level, orcs: progress.orcs, rooms: progress.rooms,
    fresh: progress.fresh, version,
    updated_at: new Date().toISOString(),
  };
  if (version > 1) {
    // Primero se borran las duplicadas peores de la misma
    // wallet (v0.245): si la buena lleva clave checksum y la
    // duplicada ya está en minúsculas, borrar DESPUÉS de
    // renombrar se llevaría también la buena. Luego se parchea
    // la fila buena tal como esté guardada y el payload la
    // renombra a minúsculas: queda una sola fila.
    const storedKey = existing && existing.wallet ? String(existing.wallet) : key;
    // v0.460 (run-7 #88): primero PATCH versionado SIN
    // renombrar; las duplicadas se borran solo si el PATCH
    // ganó, y el renombre a minúsculas va después. Antes se
    // borraba la fila nueva y luego el PATCH podía fallar.
    const patchPayload = { ...payload, wallet: storedKey };
    const res = await fetch(
      `${cfg.url}/rest/v1/ghorzun_saves?wallet=eq.${encodeURIComponent(storedKey)}&version=eq.${version - 1}&select=version`,
      {
        method: "PATCH",
        headers: supabaseHeaders(cfg, { prefer: "return=representation" }),
        body: JSON.stringify(patchPayload),
        signal: AbortSignal.timeout(8000), redirect: "error",
      },
    );
    if (!res.ok) throw new Error(`supabase_save_write_${res.status}`);
    const rows = await res.json().catch(() => []);
    if (!(Array.isArray(rows) && rows.length > 0)) return false;
    for (const dup of duplicates || []) {
      if (!dup || !dup.wallet || String(dup.wallet) === storedKey) continue;
      await fetch(
        `${cfg.url}/rest/v1/ghorzun_saves?wallet=eq.${encodeURIComponent(String(dup.wallet))}`,
        { method: "DELETE", headers: supabaseHeaders(cfg), signal: AbortSignal.timeout(8000), redirect: "error" },
      ).catch(() => undefined);
    }
    if (storedKey !== key) {
      await fetch(
        `${cfg.url}/rest/v1/ghorzun_saves?wallet=eq.${encodeURIComponent(storedKey)}&version=eq.${version}`,
        { method: "PATCH", headers: supabaseHeaders(cfg),
          body: JSON.stringify({ wallet: key }),
          signal: AbortSignal.timeout(8000), redirect: "error" },
      ).catch(() => undefined);
    }
    return true;
  }
  const res = await fetch(`${cfg.url}/rest/v1/ghorzun_saves?select=version`, {
    method: "POST",
    headers: supabaseHeaders(cfg, {
      prefer: "return=representation,resolution=ignore-duplicates",
    }),
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000), redirect: "error",
  });
  if (!res.ok) throw new Error(`supabase_save_write_${res.status}`);
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows.length > 0;
}

// Challenge + revocación desde el documento de gold (Supabase
// ghorzun_docs con caché de 15 s; solo Supabase).
let goldDocCache = { db: null, at: 0 };
async function readGoldDoc() {
  // v0.314: caché de instancia 15 s (la revocación tarda
  // como mucho eso en verse aquí; antes se leía el documento
  // de oro entero en cada guardado pese a existir la caché).
  if (goldDocCache.db && Date.now() - goldDocCache.at < 1_000)
    return goldDocCache.db;
  const cfg = supabaseConfig();
  if (cfg) {
    try {
      const res = await fetch(
        `${cfg.url}/rest/v1/ghorzun_docs?key=eq.gold&select=doc`,
        { headers: supabaseHeaders(cfg), signal: AbortSignal.timeout(8000), redirect: "error" },
      );
      if (res.ok) {
        const rows = await res.json().catch(() => []);
        if (Array.isArray(rows) && rows.length && rows[0].doc) {
          goldDocCache = { db: rows[0].doc, at: Date.now() };
          return goldDocCache.db;
        }
      }
    } catch { /* cae al respaldo de abajo */ }
    // v0.460 (run-7 #25/#28): con Supabase configurado, un
    // fallo NO cae a caché vieja ni al Blob legacy: la
    // revocación falla cerrada (null -> 401) hasta que
    // Supabase responda. La caché de 15 s de arriba acota la
    // ventana de una revocación reciente.
    return null;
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

function sessionNonceHash(nonce, userId) {
  return crypto.createHash("sha256")
    .update(`${String(userId).toLowerCase()}:${String(nonce)}`)
    .digest("hex");
}
function sessionGateOk(goldDb, session) {
  if (!goldDb) return false;
  const hash = sessionNonceHash(session.nonce, session.userId);
  const revoked = goldDb.sessionRevocations || {};
  const legacyHash = crypto.createHash("sha256")
    .update(String(session.nonce)).digest("hex");
  if (revoked[hash] || revoked[legacyHash]) return false;
  const epoch = Number((goldDb.sessionEpochs || {})[session.userId]) || 0;
  if (epoch > 0 && session.issuedAt <= epoch) return false;
  if (statelessChallengeOk(session)) {
    // v0.593 (run-8): sign-by de 10 min o seen registrado.
    const seen = (goldDb.sessionSeen || {})[hash];
    if (seen) return true;
    if (session.issuedAt <= Date.parse("2026-12-25T02:00:00Z"))
      return true;
    return Date.now() - session.issuedAt <= 10 * 60_000;
  }
  const rec = (goldDb.sessionChallenges || {})[hash];
  if (!rec || rec.userId !== session.userId ||
      rec.issuedAt !== session.issuedAt ||
      rec.expiresAt !== session.expiresAt) return false;
  if (!rec.seenAt && Date.now() > (rec.signBy || 0)) return false;
  return true;
}

// ------------------------------------------------------------------
// Cargar / guardar
// ------------------------------------------------------------------
async function loadSave(wallet) {
  // v0.473: solo Supabase (ghorzun_saves). Sin fila = partida
  // nueva; ya no se importa de ningún respaldo.
  const cfg = supabaseConfig();
  const { row, missing } = await supabaseSaveRow(cfg, wallet);
  if (missing) {
    savesProbe = { ready: false, at: Date.now() };
    throw new Error("backend_unavailable: pega supabase-referrals.sql actualizado");
  }
  savesProbe = { ready: true, at: Date.now() };
  if (!row)
    return { state: null, backend: "supabase", version: 0, updatedAt: null };
  return { state: row.state, backend: "supabase",
    version: Number(row.version || 1),
    updatedAt: row.updated_at || null };
}
async function storeSave(wallet, state, progress, expectedVersion = null, opts = {}) {
  const cfg = supabaseConfig();
  {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { row, rows, missing } = await supabaseSaveRow(cfg, wallet);
      if (missing) {
        savesProbe = { ready: false, at: Date.now() };
        throw new Error("backend_unavailable: pega supabase-referrals.sql actualizado");
      }
      savesProbe = { ready: true, at: Date.now() };
      // `row` es la mejor entre TODAS las variantes de caso:
      // un fresh nunca pisa progreso exista en el caso que sea,
      // ni crea fila nueva si ya hay progreso (v0.245).
      const currentVersion = row ? Number(row.version || 1) : 0;
      if (expectedVersion !== null && expectedVersion !== undefined &&
          Number(expectedVersion) !== currentVersion && row?.state !== state)
        return { conflict: true, state: row?.state || null,
          version: currentVersion, backend: "supabase" };
      const metaScore = row
        ? (Number(row.level) || 1) * 100_000 +
          (Number(row.orcs) || 0) * 1_000 +
          (Number(row.rooms) || 0) * 100
        : 0;
      const overwriteRisk = !!row && row.fresh !== true &&
        (progress.fresh || progress.score < metaScore - 20_000);
      if (overwriteRisk && wouldOverwriteProgress(row.state, state))
        return { blocked: true, state: row.state, version: currentVersion, backend: "supabase" };
      if (row && row.state !== state) {
        const plausible = validateSavePlausibility(
          state, row.state, row.updated_at);
        if (!plausible.ok)
          return { implausible: true, error: plausible.error,
            state: row.state, version: currentVersion,
            backend: "supabase" };
      }
      // v0.460 (run-7 #4): primera fila = baseline; una
      // partida máxima forjada no nace en servidor.
      if (!row && !opts.skipBaseline) {
        const base = validateSavePlausibility(state, null, null);
        if (!base.ok)
          return { implausible: true, error: base.error,
            state: null, version: 0, backend: "supabase" };
      }
      const duplicates = (rows || []).slice(1);
      const needsHeal = !!row &&
        (String(row.wallet || "") !== wallet || duplicates.length > 0);
      if (row && row.state === state && !needsHeal)
        return { unchanged: true, version: currentVersion, backend: "supabase" };
      const version = row ? Number(row.version || 1) + 1 : 1;
      if (!row) {
        // v0.336 (bajo 120): cap agregado de partidas; la
        // poda de inactivas va en SQL (ghorzun_prune_saves).
        try {
          const res = await fetch(
            `${cfg.url}/rest/v1/ghorzun_saves?select=wallet&limit=1`,
            { signal: AbortSignal.timeout(8000), redirect: "error", headers: { ...supabaseHeaders(cfg),
              prefer: "count=exact", range: "0-0" } });
          const total = Number(
            (res.headers.get("content-range") || "").split("/")[1]);
          if (Number.isFinite(total) && total >= 100_000)
            return { error: "save_cap", backend: "supabase", version: 0 };
        } catch { /* sin conteo no se bloquea al jugador */ }
      }
      if (await supabaseSaveUpsert(
        cfg, wallet, state, progress, version, row, duplicates))
        return { backend: "supabase", version };
    }
    throw new Error("save_conflict");
  }
}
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
  if (rateLimited(`save-preauth-ip:${clientIp(req)}`, 180))
    return send(res, 429, { error: "rate_limited" });
  let body = req.body;
  if (typeof body === "string") {
    if (body.length > MAX_STATE_BYTES + 65_536)
      return send(res, 413, { error: "body_too_large" });
    try { body = JSON.parse(body); } catch { body = null; }
  }
  if (!body || typeof body !== "object") {
    try {
      const chunks = []; let total = 0;
      for await (const chunk of req) {
        total += chunk.length;
        if (total > MAX_STATE_BYTES + 65_536)
          return send(res, 413, { error: "body_too_large" });
        chunks.push(chunk);
      }
      body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    } catch { return send(res, 400, { error: "bad_json" }); }
  }
  // v0.336 (bajos 124/131/141/143/146): el cuerpo que la
  // plataforma pre-parsea también respeta el tope.
  if (body && typeof body === "object") {
    let serialized = "";
    try { serialized = JSON.stringify(body); } catch { serialized = ""; }
    if (!serialized || serialized.length > MAX_STATE_BYTES + 65_536 ||
        Object.keys(body).length > 64)
      return send(res, 413, { error: "body_too_large" });
  }
  if (body.action !== "load" && body.action !== "save")
    return send(res, 400, { error: "bad_action" });
  const auth = String(req.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  let parsedSession;
  try { parsedSession = parseWalletToken(token, req); }
  catch (error) {
    return send(res, 401, { error: String(error.message || "unauthorized") });
  }
  const wallet = parsedSession.userId.toLowerCase();
  try {
    // v0.326 (medios 51/58): presupuesto por wallet reclamada
    // y firma verificada ANTES de leer el documento gold.
    if (rateLimited(`save-preverify-wallet-ip:${wallet}:${clientIp(req)}`, 120))
      return send(res, 429, { error: "rate_limited" });
    let session;
    try { session = verifyParsedWalletToken(parsedSession); }
    catch (error) {
      return send(res, 401, { error: String(error.message || "unauthorized") });
    }
    void session;
    if (!sessionGateOk(await readGoldDoc(), parsedSession))
      return send(res, 401, { error: "bad_session_challenge" });
    // v0.336 (bajo 120): cuota de partidas nuevas por IP.
    if (body.action === "save" && Number(body.expectedVersion || 0) === 0 &&
        rateLimited(`save-new-ip:${clientIp(req)}`, 5))
      return send(res, 429, { error: "rate_limited" });
    if (rateLimited(`save-wallet:${wallet}`, 120))
      return send(res, 429, { error: "rate_limited" });
    if (body.action === "load") {
      const loaded = await loadSave(wallet);
      const restored = await maybeRestoreSave(wallet, loaded.state);
      if (restored) {
        return send(res, 200, {
          ok: true, wallet, state: restored.state,
          backend: restored.backend, restored: true,
          version: loaded.version || 0,
          updatedAt: new Date().toISOString(),
        });
      }
      return send(res, 200, { ok: true, wallet, ...loaded });
    }
    const state = typeof body.state === "string" ? body.state : "";
    if (!state || state.length > MAX_STATE_BYTES)
      return send(res, 400, { error: "bad_state" });
    const progress = saveProgress(state);
    if (!progress) return send(res, 400, { error: "bad_state" });
    const schemaOk = validateSavePlausibility(state, null, null, Date.now(), { schemaOnly: true });
    if (!schemaOk.ok) return send(res, 400, { error: schemaOk.error });
    if (progress.owner !== wallet && !progress.fresh)
      return send(res, 400, { error: "owner_mismatch" });
    if (progress.owner && progress.owner !== wallet)
      return send(res, 400, { error: "owner_mismatch" });
    // v0.244: el autoguardado de la partida borrada de la
    // wallet afectada no gana la carrera: se aplica la
    // restauración y se devuelve la buena (409, el cliente la
    // recupera en local como con fresh_overwrite_blocked).
    if (wallet === RESTORE_244_WALLET && isWipedSave(progress)) {
      const loaded = await loadSave(wallet);
      const restored = await maybeRestoreSave(wallet, loaded.state);
      const good = restored ? restored.state : loaded.state;
      if (good && !isWipedSave(saveProgress(good))) {
        return send(res, 409, {
          ok: false, error: "save_restored", wallet, state: good,
          backend: restored ? restored.backend : loaded.backend,
        });
      }
    }
    // v0.301 (auditoría run-4, alto): expectedVersion es
    // OBLIGATORIO al guardar. Omitirlo ya no salta el control
    // de concurrencia y pisa la partida más nueva de otro
    // dispositivo; el cliente lo envía siempre (0 si aún no
    // hay fila en servidor).
    if (!Number.isInteger(body.expectedVersion) ||
        body.expectedVersion < 0)
      return send(res, 400, { error: "expected_version_required" });
    const expectedVersion = body.expectedVersion;
    const result = await storeSave(wallet, state, progress, expectedVersion);
    if (result.conflict)
      return send(res, 409, {
        ok: false, error: "save_conflict",
        wallet, state: result.state, version: result.version,
        backend: result.backend,
      });
    if (result.blocked)
      return send(res, 409, {
        ok: false, error: "fresh_overwrite_blocked",
        wallet, state: result.state, version: result.version,
        backend: result.backend,
      });
    if (result.implausible)
      return send(res, 400, {
        ok: false, error: result.error || "implausible_save",
        wallet, state: result.state, version: result.version,
        backend: result.backend,
      });
    return send(res, 200, { ok: true, wallet, ...result });
  } catch (error) {
    return send(res, 500, { error: String(error.message || "server_error") });
  }
};
module.exports._test = {
  saveProgress, wouldOverwriteProgress, verifyWalletToken, sessionGateOk,
  validateSavePlausibility,
  isWipedSave, restoreStateNow, RESTORE_244_WALLET,
  supabaseSaveRow, supabaseSaveUpsert, loadSave, storeSave, supabaseConfig,
};
