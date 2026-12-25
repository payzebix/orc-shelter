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
    // loop-11: fresh es SOLO el placeholder sin progreso.
    // Antes bastaba bajar nivel/orcos/salas y poner a cero
    // built/recruited/upgraded para volver a ser fresh con
    // picos, objetivos, contadores, inventario y recursos
    // de una partida avanzada, y recargar baseline +
    // presupuesto. Todo rastro de progreso lo impide; la
    // monotonicidad frente al previo impide borrarlo.
    const counters = parsed.counters &&
      typeof parsed.counters === "object" ? parsed.counters : {};
    const counterProgress = Object.entries(counters).some(([k, v]) =>
      k === "builtTypes"
        ? Array.isArray(v) && v.length > 4
        : k === "produced"
          ? v && typeof v === "object" &&
            Object.values(v).some((x) => Number(x) > 0)
          : Number(v) > 0);
    const sumValues = (o) => o && typeof o === "object"
      ? Object.values(o).reduce(
          (a, v) => a + Math.max(0, Number(v) || 0), 0) : 0;
    const res = parsed.resources &&
      typeof parsed.resources === "object" ? parsed.resources : {};
    const fresh = level <= 1 && parsed.orcs.length <= 6 &&
      rooms.length <= 4 && built <= 0 && recruited <= 0 &&
      upgraded <= 0 && roomLevelSum <= 4 &&
      !(Number(parsed.peakOrcs) > 6) &&
      !(Number(parsed.peakRooms) > 4) &&
      !(Number(parsed.peakRoomLevelSum) > 4) &&
      !(Array.isArray(parsed.objectivesClaimed) &&
        parsed.objectivesClaimed.length) &&
      !(Array.isArray(parsed.equippedItemIds) &&
        parsed.equippedItemIds.length) &&
      !counterProgress &&
      sumValues(parsed.inventory) <= 0 &&
      sumValues(parsed.upgrades) <= 0 &&
      !(Number(parsed.treasuryIron) > 0) &&
      !(Number(res.oro) > 10) && !(Number(res.hierro) > 600) &&
      !(Number(res.comida) > 120) && !(Number(res.agua) > 120) &&
      !(Number(res.energia) > 80) && !(Number(res.minerales) > 0) &&
      parsed.orcs.every((o) => !o || typeof o !== "object" ||
        ((Number(o.level) || 1) <= 1 &&
          !(o.equip && typeof o.equip === "object" &&
            Object.keys(o.equip).length)));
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
 *  medios 52/57; loop-9): esquema completo con valores
 *  finitos en rango y, si hay guardado previo con progreso,
 *  las ganancias se cobran de un PRESUPUESTO por tiempo real
 *  acumulado en servidor por wallet: cada métrica tiene una
 *  base fija mínima (ráfaga) y una tasa por día; el saldo no
 *  consumido se guarda dentro de la propia fila de la
 *  partida (campo `_srvBudget`, inyectado por el servidor al
 *  escribir y nunca creído si viene del cliente: manda el de
 *  la fila anterior). Guardar 120 veces por minuto ya no
 *  multiplica el delta permitido: entre guardados solo se
 *  recarga tasa × tiempo transcurrido (tope de acumulación
 *  30 días para quien vuelve tras una ausencia larga). El
 *  cliente ya no es autoritativo sin límites. */
// Objetivos únicos canónicos (OBJECTIVES del motor).
const OBJECTIVE_IDS = new Set([
  "granja", "pop8", "comida300", "forja", "mina",
  "minerales100", "sala3", "vender100", "incidente1",
  "equipar1", "pop14", "agua1000", "radio", "pop20",
  "sala5", "incidente5", "orco10", "fundicion",
]);
// Equipo canónico id -> stat (SHOP kind "equipo" del motor).
const EQUIP_ITEM_STAT = {
  hacha_tosca: "FUE", hacha_hierro: "FUE",
  hacha_reforzada: "FUE", escudo_hueso: "FUE",
  hacha_guerra: "FUE", hacha_ancestral: "FUE",
  hacha_montana: "FUE",
  amuleto_hueso: "INT", amuleto_chaman: "INT",
  cetro_cristal: "INT", cetro_arcano: "INT",
  cetro_vacio: "INT", cetro_estrella: "INT",
  botas_cuero: "AGI", botas_rapidas: "AGI",
  botas_sombra: "AGI", botas_viento: "AGI",
  botas_tormenta: "AGI", botas_vacio: "AGI",
  collar_dientes: "CAR", collar_jefe: "CAR",
  manto_piel: "CAR", tambor_guerra: "CAR",
  manto_jefe: "CAR", corona_jefe: "CAR", manto_rey: "CAR",
  colmillo_roto: "SUE", colmillo_suerte: "SUE",
  colmillo_dragon: "SUE",
  guantes_remendados: "EFI", guantes_obrero: "EFI",
  guantes_titan: "EFI",
};
const STAT_IDS = new Set(["FUE", "AGI", "INT", "CAR", "SUE", "EFI"]);
// loop-10: allowlist de inventario (equipo + consumibles que
// quedan en mochila; recursos/cajas/mejoras se entregan al
// instante y nunca viven en inventory) con su precio en oro
// para ponderar la métrica por VALOR, no por unidades: 100
// hachas míticas ya no cuentan como 100 pociones.
const ITEM_PRICE = {
  hacha_tosca: 4, amuleto_hueso: 4, botas_cuero: 4,
  collar_dientes: 4, colmillo_roto: 4, guantes_remendados: 4,
  hacha_hierro: 8, amuleto_chaman: 8, botas_rapidas: 8,
  collar_jefe: 8, colmillo_suerte: 7, guantes_obrero: 8,
  escudo_hueso: 10, tambor_guerra: 8,
  hacha_reforzada: 12, cetro_cristal: 12, botas_sombra: 12,
  manto_piel: 12,
  hacha_guerra: 18, cetro_arcano: 18, botas_viento: 18,
  manto_jefe: 18,
  hacha_ancestral: 42, cetro_vacio: 42, botas_tormenta: 42,
  corona_jefe: 42, guantes_titan: 42, colmillo_dragon: 42,
  hacha_montana: 95, cetro_estrella: 95, botas_vacio: 95,
  manto_rey: 95,
  pocion_salud: 2, pocion_mayor: 4, pocion_vigor: 3,
  pocion_alegria: 3, pocion_produccion: 5, elixir_guardia: 5,
  festin_tribu: 8, kit_reparacion: 10, antena_imant: 15,
};
// Mejoras permanentes: id -> [precio base, crecimiento, tope].
const UPGRADE_DEFS = {
  antorchas_eternas: [18, 1, 3], estandarte_clan: [28, 1, 2],
  cristales_luz: [22, 1, 2], decoracion_cueva: [40, 1.45, 8],
  almacen_reforzado: [60, 1.7, 5], sala_trofeos: [75, 1.8, 5],
  corazon_montana: [180, 2.2, 3],
};
// Salas únicas del motor: duplicarlas es ganancia (segunda
// Fundición/Tesorería/Mercado...), no una sala más.
const UNIQUE_ROOMS = new Set([
  "expedicion", "clanes", "mercado", "tesoreria", "radio",
  "fundicion", "mayordomo",
]);
const RESOURCE_KEYS = new Set([
  "comida", "agua", "energia", "oro", "hierro", "minerales",
]);
const COUNTER_KEYS = new Set([
  "soldUnits", "incidentsWon", "equipped", "recruited",
  "built", "upgraded", "banished", "goldEarned", "trained",
  "healed", "elitesWon", "bossesWon", "digsDone",
  "expeditionsDone", "floorBossesWon",
]);
// Enemigo -> [ataque base, plazo s, minSalas, minOrcos].
const ENEMY_EXTRA = {
  incendio: [0.54, 60, 0, 4], aranas: [0.81, 75, 0, 4],
  rata: [0.63, 75, 0, 4], goblin: [1.17, 90, 6, 8],
  saqueador: [1.35, 90, 8, 10], murcielago: [0.99, 80, 8, 8],
  troll: [2.07, 120, 10, 12], escorpion: [0.90, 80, 4, 6],
  babosa: [0.72, 95, 6, 8], espectro: [1.50, 100, 12, 14],
  invasion: [1.17, 90, 6, 8],
};
const ROOM_HP = { 1: 100, 2: 160, 3: 240, 4: 340, 5: 460 };
// Misiones: tipo -> [meta base diaria, crecimiento, mult.
// semanal, recompensa base] (MISSION_POOL del motor).
const MISSION_DEFS = {
  comida: [70, 1.28, 5, 30], agua: [70, 1.28, 5, 30],
  energia: [45, 1.28, 5, 30], minerales: [40, 1.28, 5, 38],
  oro_prod: [45, 1.28, 5, 36], oro_ganado: [140, 1.28, 5, 38],
  vendido: [45, 1.20, 5, 28], enemigos: [2, 0, 4, 40],
  elite: [2, 0, 4, 55], jefe: [1, 0, 4, 70],
  entrenar: [1, 0, 4, 40], reclutar: [1, 0, 3, 50],
  construir: [1, 0, 2, 45], mejorar: [1, 0, 2, 45],
  equipar: [1, 0, 2, 32], curar: [70, 1.15, 5, 35],
};
// Misiones del sistema anterior: id -> [tipo, meta, recompensa].
const LEGACY_MISSION_DEFS = {
  d_comida: ["comida", 60, 36], d_agua: ["agua", 60, 36],
  d_vender: ["vendido", 20, 30], d_incidente: ["enemigos", 1, 60],
  d_construir: ["construir", 1, 48], d_mejorar: ["mejorar", 1, 48],
  d_minerales: ["minerales", 30, 54], d_oro: ["oro_prod", 40, 42],
  d_equipar: ["equipar", 1, 36], d_reclutar: ["reclutar", 1, 60],
  w_comida: ["comida", 600, 245], w_agua: ["agua", 600, 245],
  w_vender: ["vendido", 200, 210],
  w_incidentes: ["enemigos", 5, 350],
  w_construir: ["construir", 3, 280],
  w_mejorar: ["mejorar", 3, 280],
  w_minerales: ["minerales", 300, 315],
  w_oro: ["oro_prod", 400, 280], w_equipar: ["equipar", 3, 210],
  w_reclutar: ["reclutar", 2, 350],
};
// Botín base por enemigo (ENEMIES del motor).
const ENEMY_REWARD = {
  incendio: 45, aranas: 65, rata: 55, goblin: 120,
  saqueador: 150, murcielago: 110, troll: 320,
  escorpion: 95, babosa: 130, espectro: 190, invasion: 120,
};
const ENEMY_HP = {
  incendio: 63, aranas: 81, rata: 58, goblin: 127,
  saqueador: 165, murcielago: 98, troll: 299,
  escorpion: 110, babosa: 150, espectro: 180, invasion: 127,
};
const PREMIUM_ROOMS = new Set([
  "torre", "armeria", "invernadero", "laboratorio",
  "tesoreria", "guarderia", "templo", "prision",
  "cerveceria", "hospital", "mayordomo",
]);
// Presupuesto por métrica: [base fija mínima, tasa/día].
// Las bases son las de los deltas anteriores (ráfaga única);
// lo que cambia es que consumirlas no se repone guardando:
// solo recarga la tasa con el tiempo real.
const BUDGET_DEFS = {
  nivel: [5, 5], orcos: [30, 30], salas: [40, 40],
  nivelesSala: [40, 40], hierro: [100_000, 480_000],
  oro: [500, 500], comida: [50_000, 480_000],
  agua: [50_000, 480_000], energia: [50_000, 480_000],
  minerales: [50_000, 480_000], inventario: [1000, 1000],
  mejoras: [1000, 1000], nivelOrcos: [100, 200],
  equippedUnique: [8, 4], builtTypes: [6, 3],
  duplicateUnique: [0, 0],
  stats: [500, 2_000],
  invested: [100_000, 480_000], investedGold: [200, 200],
  tesoreria: [100_000, 480_000],
  // loop-11: equipo ponderado por VALOR en oro, como el
  // inventario; 50 míticas ya no cuentan como 50 pociones.
  equipo: [1000, 1000], equipoTotal: [1000, 1000], pisos: [2, 1], pisosRotos: [2, 1],
  peakOrcs: [30, 30], peakRooms: [40, 40],
  peakRoomLevelSum: [40, 40], objetivos: [12, 3],
  trainPaid: [10_000, 120_000], prisioneros: [6, 6],
  // loop-12: las holguras de ritmo (incidentes ganados,
  // reclamos de misión) se cobran de un presupuesto
  // acumulado con recarga por tiempo real, no se renuevan
  // en cada guardado. Incidentes: respiro mínimo 3 min
  // (480/día) con ráfaga inicial de 2. Misiones: set
  // completo 5+7 con recarga de un set por día.
  ritmoIncidentes: [2, 480], ritmoMisiones: [12, 12],
  // loop-14: exceso de interés de tesorería sobre la cota
  // por tasa se cobra de presupuesto acumulado (holgura de
  // redondeo única, recarga mínima); pasos de 0,25 por
  // guardado ya no convierten interés forjado.
  interesOroTesoreria: [0.05, 0.01],
  interesHierroTesoreria: [0.05, 0.01],
  // loop-15: la holgura agregada de restauración de orcos
  // (+5 por magnitud) se cobra de presupuesto acumulado
  // como el interés de tesorería; antes se renovaba en
  // cada guardado (salud/felicidad/fatiga/sueño +5 gratis
  // guardando en ráfaga). Ráfaga única de 5, recarga 1/día.
  holguraSaludOrcos: [5, 1], holguraFelicidadOrcos: [5, 1],
  holguraFatigaOrcos: [5, 1], holguraSuenoOrcos: [5, 1],
  // loop-17: la tolerancia de céntimo de los chequeos de
  // oro (restitución/colas y acciones con precio/
  // investedGold) se cobra de este presupuesto acumulado;
  // antes era +0,01 fijo renovable en cada guardado y
  // drenaba colas/restitución/investedGold en pasos de
  // 0,009 (boosts gratis). Ráfaga única de 0,05 para el
  // redondeo a céntimos del sync (round2 en gold.js),
  // recarga 0,01/día; el epsilon de coma flotante es
  // solo 1e-9.
  toleranciaOro: [0.05, 0.01],
  // loop-18: adelantos de reloj (ms) que antes se
  // renovaban en cada guardado (-60 s de romance/bebé,
  // labNextAt acortado sin progreso, timers de orco
  // borrados, cooldown de guardería) se cobran de
  // presupuestos acumulados con recarga por tiempo real:
  // ráfaga única de 60 s (skew de reloj) y recarga de
  // 60 s/día; timers de orco agregados, ráfaga/recarga
  // de 10 min. generadoOro sustituye el +100 fijo por
  // guardado de goldGeneratedTotal (ráfaga 100, 10/día).
  adelantoRomance: [60_000, 60_000],
  adelantoBebe: [60_000, 60_000],
  adelantoLab: [60_000, 60_000],
  adelantoGuarderia: [60_000, 60_000],
  adelantoTimersOrcos: [600_000, 600_000],
  generadoOro: [100, 10],
};
const COUNTER_BUDGET = {
  goldEarned: [100, 100], incidentsWon: [20, 240],
  elitesWon: [10, 120], bossesWon: [5, 60],
  soldUnits: [10_000, 50_000], trained: [100, 1_000],
  healed: [50_000, 200_000], recruited: [30, 30],
  built: [40, 40], upgraded: [40, 40], banished: [30, 30],
  equipped: [50, 200], digsDone: [40, 40],
  expeditionsDone: [6, 6], floorBossesWon: [2, 1],
};
const PRODUCED_BUDGET = {
  comida: [100_000, 500_000], agua: [100_000, 500_000],
  energia: [100_000, 500_000], minerales: [100_000, 500_000],
  hierro: [100_000, 500_000], oro: [500, 1_000],
};
function budgetDef(key) {
  if (BUDGET_DEFS[key]) return BUDGET_DEFS[key];
  // loop-12: XP por orco, ráfaga 200 (expedición máx. 90)
  // y recarga 5/min de trabajo; cobrarla del presupuesto
  // acumulado impide +200 XP/orco en cada guardado.
  if (key.startsWith("xp:")) return [200, 7_200];
  if (key.startsWith("ctr:"))
    return COUNTER_BUDGET[key.slice(4)] || [100_000, 100_000];
  if (key.startsWith("prod:"))
    return PRODUCED_BUDGET[key.slice(5)] || [100_000, 500_000];
  return [100_000, 100_000];
}
// loop-19: cola efectiva de gasto en oro declarada en la
// partida (spent siempre; burnItem/Upgrade si no quemó
// on-chain: el mismo importe, sin sumar ambos canales).
function goldQueueEff(g) {
  const num0 = (v) => typeof v === "number" &&
    Number.isFinite(v) ? v : 0;
  if (!g || typeof g !== "object") return 0;
  return Math.max(num0(g.goldPendingSpent),
    num0(g.goldPendingBurnItem) +
      num0(g.goldPendingBurnUpgrade));
}
function initialBudget(nowMs, goldAuthPaid = null,
    goldEscrow = 0) {
  const left = {};
  for (const [key, [base]] of Object.entries(BUDGET_DEFS))
    left[key] = base;
  // loop-10: ctr/prod nacen en el presupuesto; omitir un
  // contador en un guardado ya no lo resetea a la base.
  for (const k of Object.keys(COUNTER_BUDGET))
    left[`ctr:${k}`] = COUNTER_BUDGET[k][0];
  for (const k of Object.keys(PRODUCED_BUDGET))
    left[`prod:${k}`] = PRODUCED_BUDGET[k][0];
  return { v: 2, at: nowMs, left, goldAuthPaid, goldEscrow };
}
/** Quita el presupuesto del servidor de un state serializado
 *  para comparar contenido del cliente sin él. */
function stripServerBudget(raw) {
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== "object") return raw;
    if (!("_srvBudget" in parsed)) return raw;
    const { _srvBudget: _ignored, ...rest } = parsed;
    return JSON.stringify(rest);
  } catch { return raw; }
}
/** Inyecta el presupuesto consumido en el state que se
 *  persiste (misma fila, escritura atómica con la partida). */
function injectServerBudget(raw, budget) {
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== "object" || !budget)
      return raw;
    parsed._srvBudget = budget;
    return JSON.stringify(parsed);
  } catch { return raw; }
}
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
  const bad = (label) => ({ ok: false, error: `implausible_save: ${label}` });
  const resources = parsed.resources && typeof parsed.resources === "object"
    ? parsed.resources : {};
  for (const [key, value] of Object.entries(resources)) {
    if (!RESOURCE_KEYS.has(key)) return bad(`recurso ${key}`);
    const cap = key === "hierro" ? 10_000_000
      : key === "oro" ? 100_000 : 1_000_000;
    if (!finiteIn(value, 0, cap))
      return bad(`recurso ${key}`);
  }
  if (parsed.levelFloor !== undefined &&
      !finiteIn(parsed.levelFloor, 1, 100))
    return bad("nivel");
  // v0.337: credito de migracion de la curva de nivel x5.
  if (parsed.levelPointsCredit !== undefined &&
      !finiteIn(parsed.levelPointsCredit, 0, 200_000))
    return bad("credito de nivel");
  if (parsed.levelCurve337 !== undefined &&
      typeof parsed.levelCurve337 !== "boolean")
    return bad("curva de nivel");
  // v0.338: marca de migracion de la curva de XP de orcos x3.
  if (parsed.orcXpCurve338 !== undefined &&
      typeof parsed.orcXpCurve338 !== "boolean")
    return bad("curva de XP de orcos");
  // lastSeen (loop-9): nunca por delante del reloj del
  // servidor (margen de reloj del cliente 5 min); la
  // monotonicidad frente al guardado previo va abajo.
  if (parsed.lastSeen !== undefined &&
      !finiteIn(parsed.lastSeen, 0, nowMs + 5 * 60_000))
    return bad("lastSeen");
  if (parsed.startedAt !== undefined &&
      !finiteIn(parsed.startedAt, 0, nowMs + 5 * 60_000))
    return bad("startedAt");
  // Timers/boosts (loop-10): cada instante futuro va acotado
  // a su horizonte real del motor; un boost hasta el año
  // 2100 o un nextIncidentAt lejano ya no apaga el juego ni
  // regala producción/defensa permanente.
  const TIMER_CAPS = [
    ["nextIncidentAt", 24 * 3_600_000],
    ["labBoostUntil", 35 * 60_000],
    ["guardBoostUntil", 35 * 60_000],
    ["templeBlessingUntil", 65 * 60_000],
    ["nextChatAt", 3_600_000],
    ["nextRomanceAt", 12 * 3_600_000],
    ["prisonEscapeCheckAt", 2 * 3_600_000],
    ["nextTempleVisitAt", 3_600_000],
    ["nurseryReadyAt", 25 * 3_600_000],
    ["labNextAt", 25 * 3_600_000],
    ["floorBossCooldownUntil", 24 * 3_600_000],
    ["nextIdleAiAt", 3_600_000],
    ["roomUseSince", 0],
  ];
  for (const [field, horizon] of TIMER_CAPS)
    if (parsed[field] !== undefined && parsed[field] !== null &&
        !finiteIn(parsed[field], 0, nowMs + horizon + 5 * 60_000))
      return bad(field);
  // Instantes pasados que mandan en cooldowns: nunca futuros.
  for (const field of ["emergencySalvageAt",
      "playerNameChangedAt", "lastOverflowLogAt",
      "restoreV244At", "ironAccSince"])
    if (parsed[field] !== undefined && parsed[field] !== null &&
        !finiteIn(parsed[field], 0, nowMs + 5 * 60_000))
      return bad(field);
  if (parsed.playerName !== undefined &&
      (typeof parsed.playerName !== "string" ||
        parsed.playerName.length > 24))
    return bad("playerName");
  if (parsed.clanDefensePct !== undefined &&
      (!finiteIn(parsed.clanDefensePct, 0, 10) ||
        (parsed.clanDefensePct > 0 && !parsed.clanId)))
    return bad("clanDefensePct");
  if (parsed.radioProgress !== undefined &&
      !finiteIn(parsed.radioProgress, 0, 900))
    return bad("radioProgress");
  // loop-11: totales de oro y marcas menores con forma y
  // rango; un goldBurnedTotal negativo o de texto ya no
  // entra (statistics lo sumaba tal cual) y omitir/bajar
  // un total frente al previo se rechaza abajo.
  for (const field of ["goldGeneratedTotal", "goldBurnedTotal",
      "goldSmelteryMintedTotal", "ggoldBalance",
      "goldPendingEarned", "goldPendingSpent",
      "goldPendingBurnItem", "goldPendingBurnUpgrade",
      "goldPendingConsumptionUpkeep",
      "goldPendingConsumptionSteal", "goldPendingRestitution",
      "goldPendingSmelteryMint", "goldMigrationEntitlement",
      "referralWelcomeApplied", "goldJournalSeq"])
    if (parsed[field] !== undefined && parsed[field] !== null &&
        !finiteIn(parsed[field], 0, 1_000_000_000))
      return bad(field);
  if (parsed.nextOrcId !== undefined &&
      (!Number.isInteger(parsed.nextOrcId) ||
        !finiteIn(parsed.nextOrcId, 1, 1_000_000)))
    return bad("nextOrcId");
  if (parsed.lastIncidentAt !== undefined &&
      !finiteIn(parsed.lastIncidentAt, 0, nowMs + 5 * 60_000))
    return bad("lastIncidentAt");
  if (parsed.socialDeliveryConsumed !== undefined) {
    const sdc = parsed.socialDeliveryConsumed;
    if (!sdc || typeof sdc !== "object" || Array.isArray(sdc) ||
        Object.keys(sdc).length > 64 ||
        Object.entries(sdc).some(([k, v]) =>
          !/^[a-z0-9_]{1,64}$/.test(k) ||
          !Number.isInteger(v) || !finiteIn(v, 0, 100_000)))
      return bad("socialDeliveryConsumed");
  }
  if (parsed.ironLedger !== undefined) {
    if (!Array.isArray(parsed.ironLedger) ||
        parsed.ironLedger.length > 300 ||
        parsed.ironLedger.some((e) => !e ||
          typeof e !== "object" ||
          !finiteIn(e.at, 0, nowMs + 5 * 60_000) ||
          !finiteIn(e.delta, -10_000_000, 10_000_000) ||
          typeof e.reason !== "string" || e.reason.length > 140))
      return bad("ironLedger");
  }
  for (const field of ["ironProdAcc", "ironUseAcc"])
    if (parsed[field] !== undefined &&
        !finiteIn(parsed[field], 0, 10_000_000))
      return bad(field);
  if (parsed.ironLedgerTotal !== undefined &&
      !finiteIn(parsed.ironLedgerTotal,
        -1_000_000_000, 1_000_000_000))
    return bad("ironLedgerTotal");
  // Acumuladores fraccionarios (loop-13): tras cada tick el
  // motor convierte la parte entera en interés pagado, así
  // que en un guardado legítimo ambos son <1. Antes se
  // admitía treasuryAcc=1 / treasuryIronAcc=70 y al tick
  // siguiente se convertían enteros (+1 oro / +70 hierro
  // diarios forjados a tope). El delta plausible frente al
  // previo va abajo (interés por tiempo real).
  if (parsed.treasuryAcc !== undefined &&
      !(finiteIn(parsed.treasuryAcc, 0, 1) &&
        parsed.treasuryAcc < 1))
    return bad("treasuryAcc");
  if (parsed.overflowGoldPending !== undefined &&
      !finiteIn(parsed.overflowGoldPending, 0, 1000))
    return bad("overflowGoldPending");
  if (parsed.marketAutoHour !== undefined) {
    const mh = parsed.marketAutoHour;
    if (!mh || typeof mh !== "object" || Array.isArray(mh))
      return bad("marketAutoHour");
    const curHour = Math.floor(nowMs / 3_600_000);
    for (const [k, v] of Object.entries(mh))
      if (!["comida", "agua", "energia", "minerales"].includes(k) ||
          !Number.isInteger(v) || v < 0 || v > curHour + 1)
        return bad("marketAutoHour");
  }
  if (parsed.marketAutoLast !== undefined &&
      parsed.marketAutoLast !== null) {
    const ml = parsed.marketAutoLast;
    if (typeof ml !== "object" ||
        !finiteIn(ml.at, 0, nowMs + 5 * 60_000) ||
        !["comida", "agua", "energia", "minerales"]
          .includes(ml.resource) ||
        !finiteIn(ml.qty, 0, 250) ||
        !finiteIn(ml.iron, 0, Math.max(0, Number(ml.qty) || 0) * 5 + 1) ||
        !finiteIn(ml.premiumPct, -100, 200))
      return bad("marketAutoLast");
  }
  if (parsed.butler !== undefined && parsed.butler !== null) {
    const b = parsed.butler;
    if (typeof b !== "object" || Array.isArray(b) ||
        (b.lastRunAt !== undefined &&
          !finiteIn(b.lastRunAt, 0, nowMs + 5 * 60_000)) ||
        (b.goldPaidToday !== undefined &&
          !finiteIn(b.goldPaidToday, 0, 2)) ||
        (b.day !== undefined && typeof b.day !== "string") ||
        (b.log !== undefined &&
          (!Array.isArray(b.log) || b.log.length > 50)))
      return bad("butler");
  }
  if (parsed.romance !== undefined && parsed.romance !== null) {
    const r = parsed.romance;
    // loop-12: pareja válida y fin de etapa en su duración
    // real (coqueteo 5-12 min, dormitorio 10-25 min); un
    // romance forjado ya no nace listo para embarazar.
    const romanceOrcIds = new Set(
      parsed.orcs.map((o) => o && o.id));
    if (typeof r !== "object" ||
        !["flirting", "bedroom"].includes(r.stage) ||
        !romanceOrcIds.has(r.motherId) ||
        !romanceOrcIds.has(r.fatherId) ||
        r.motherId === r.fatherId ||
        !finiteIn(r.stageEndsAt, 0, nowMs +
          (r.stage === "bedroom" ? 30 : 17) * 60_000) ||
        (r.stage === "bedroom" &&
          (!Number.isInteger(r.bedroomCell) ||
            r.bedroomCell < 0 ||
            r.bedroomCell >= parsed.cells.length)) ||
        (r.stage === "flirting" && r.bedroomCell !== undefined &&
          r.bedroomCell !== null))
      return bad("romance");
  }
  // Diario de oro con concepto (v0.350): forma y tamaño
  // acotados; una entrada corrupta no bloquea la partida
  // entera, solo se rechaza si el diario es abusivo.
  if (parsed.goldJournal !== undefined) {
    if (!Array.isArray(parsed.goldJournal) ||
        parsed.goldJournal.length > 240)
      return bad("diario de oro");
    for (const e of parsed.goldJournal) {
      if (!e || typeof e !== "object" ||
          !finiteIn(e.at, 0, 4102444800000) ||
          !finiteIn(e.amount, -100000, 100000) || e.amount === 0 ||
          typeof e.concept !== "string" || e.concept.length > 40 ||
          (e.detail !== undefined &&
            (typeof e.detail !== "string" || e.detail.length > 64)))
        return bad("diario de oro");
    }
  }
  if (parsed.goldJournal350 !== undefined &&
      typeof parsed.goldJournal350 !== "boolean")
    return bad("diario de oro");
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
  // Oro plausible invertido en una sala (loop-9): construir
  // (premium/fundición/mayordomo) + mejoras (premium cada
  // una, fundición tabla, mayordomo tabla, resto solo nv5).
  // Margen x2+10 por precios legacy. Demoler devuelve el
  // 75%: sin este tope investedGold forjado era oro gratis.
  const investedGoldCap = (type, level) => {
    const cost = ROOM_COST[type] || 0;
    let total = 0;
    if (type === "mayordomo") {
      total = 50 + [15, 25, 40, 60]
        .slice(0, Math.max(0, level - 1))
        .reduce((a, v) => a + v, 0);
    } else if (type === "fundicion") {
      total = 30 + [10, 15, 25, 40]
        .slice(0, Math.max(0, level - 1))
        .reduce((a, v) => a + v, 0);
    } else if (PREMIUM_ROOMS.has(type)) {
      total = Math.ceil(cost / 10) * level;
    } else if (level >= 5) {
      total = Math.round(cost / 10);
    }
    return total * 2 + 10;
  };
  const buildGoldCap = (type) =>
    investedGoldCap(type, 1);
  // Oro exacto de construir (loop-10): premium coste/10,
  // fundición 30, mayordomo 50, resto 0. Un dig/pendiente
  // con goldCost inflado devolvía oro al cancelar.
  const buildGoldExact = (type) => type === "mayordomo" ? 50
    : type === "fundicion" ? 30
    : PREMIUM_ROOMS.has(type)
      ? Math.ceil((ROOM_COST[type] || 0) / 10) : 0;
  const buildIronFloor = (type) => type === "mayordomo"
    ? 1000 : (ROOM_COST[type] || 0) * 1.3 * 0.9;
  const buildIronCap = (type, rooms) => type === "mayordomo"
    ? 2_000
    : (ROOM_COST[type] || 0) * 1.3 *
      Math.pow(1.045, Math.max(0, rooms)) * 2 + 100;
  for (const cell of parsed.cells) {
    if (!cell) continue;
    if (typeof cell !== "object" ||
        !Object.prototype.hasOwnProperty.call(ROOM_COST, cell.type) ||
        (cell.level !== undefined &&
          (!Number.isInteger(cell.level) ||
            !finiteIn(cell.level, 1, 5))) ||
        // loop-10: hp acotada al máximo absoluto; la cota
        // fina hp<=max(nivel) va en baseline/delta (una hp
        // legacy por encima del máximo no bloquea la partida,
        // pero tampoco puede crecer).
        (cell.hp !== undefined && !finiteIn(cell.hp, 0, 460)))
      return bad("sala");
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
        !finiteIn(cell.investedGold, 0,
          investedGoldCap(cell.type,
            Math.max(1, Math.min(5, Math.floor(cell.level) || 1)))))
      return { ok: false, error: "implausible_save: investedGold" };
  }
  // Tesorería, picos y equipo equipado coherentes (#14).
  if (parsed.treasuryIron !== undefined &&
      !finiteIn(parsed.treasuryIron, 0, 10_000_000))
    return bad("treasuryIron");
  if (parsed.treasuryIronAcc !== undefined &&
      !(finiteIn(parsed.treasuryIronAcc, 0, 1) &&
        parsed.treasuryIronAcc < 1))
    return bad("treasuryIronAcc");
  const roomLevelSumNow = parsed.cells.filter(Boolean)
    .reduce((a, r) => a + (Number(r.level) || 1), 0);
  if (parsed.peakOrcs !== undefined &&
      (!finiteIn(parsed.peakOrcs, 0, 512) ||
        parsed.peakOrcs < parsed.orcs.length))
    return bad("peakOrcs");
  if (parsed.peakRooms !== undefined &&
      (!finiteIn(parsed.peakRooms, 0, 216) ||
        parsed.peakRooms < roomCount))
    return bad("peakRooms");
  if (parsed.peakRoomLevelSum !== undefined &&
      (!finiteIn(parsed.peakRoomLevelSum, 0, 216 * 5) ||
        parsed.peakRoomLevelSum < roomLevelSumNow))
    return bad("peakRoomLevelSum");
  // Objetivos (loop-9): ids canónicos únicos; el nivel
  // derivado cuenta objectivesClaimed.length x3, así que
  // ids inventados/duplicados ya no inflan el nivel.
  if (parsed.objectivesClaimed !== undefined) {
    if (!Array.isArray(parsed.objectivesClaimed) ||
        parsed.objectivesClaimed.length > OBJECTIVE_IDS.size ||
        new Set(parsed.objectivesClaimed).size !==
          parsed.objectivesClaimed.length ||
        parsed.objectivesClaimed.some((id) => !OBJECTIVE_IDS.has(id)))
      return bad("objetivos");
  }
  if (parsed.equippedItemIds !== undefined) {
    if (!Array.isArray(parsed.equippedItemIds) ||
        parsed.equippedItemIds.length >
          Object.keys(EQUIP_ITEM_STAT).length ||
        new Set(parsed.equippedItemIds).size !==
          parsed.equippedItemIds.length ||
        parsed.equippedItemIds.some(
          (id) => !Object.prototype.hasOwnProperty.call(
            EQUIP_ITEM_STAT, id)))
      return bad("equippedItemIds");
  }
  // Equipo (loop-9): id de la allowlist y en su stat.
  const equippedCount = {};
  let trainPaidTotal = 0;
  for (const orc of parsed.orcs) {
    if (orc && orc.equip && typeof orc.equip === "object") {
      for (const [stat, itemId] of Object.entries(orc.equip)) {
        if (!STAT_IDS.has(stat) ||
            EQUIP_ITEM_STAT[itemId] !== stat)
          return bad("equipo");
        equippedCount[itemId] = (equippedCount[itemId] || 0) + 1;
      }
    } else if (orc && orc.equip !== undefined &&
        orc.equip !== null)
      return bad("equipo");
    if (orc && ((orc.skin !== undefined &&
          !finiteIn(orc.skin, 0, 15)) ||
        (orc.hair !== undefined && !finiteIn(orc.hair, 0, 15))))
      return bad("aspecto");
    // trainPaid (loop-9): reembolso si cae entrenando; el
    // coste real máximo es ~348 (skill 20), tope 400/orco.
    if (orc && orc.trainPaid !== undefined) {
      if (!finiteIn(orc.trainPaid, 0, 400))
        return bad("trainPaid");
      trainPaidTotal += orc.trainPaid;
    }
  }
  if (Object.values(equippedCount).reduce((a, v) => a + v, 0) >
      parsed.orcs.length * 6)
    return bad("equipo");
  // loop-11: ids de orco únicos y nextOrcId por encima de
  // todos; reutilizar ids confundía la XP por orco y los
  // candidatos de la radio.
  {
    const seenOrcIds = new Set();
    for (const orc of parsed.orcs) {
      if (!orc || orc.id === undefined) continue;
      if (!Number.isInteger(orc.id) || orc.id < 1 ||
          seenOrcIds.has(orc.id))
        return bad("orco id");
      seenOrcIds.add(orc.id);
    }
    if (parsed.nextOrcId !== undefined && seenOrcIds.size &&
        parsed.nextOrcId <= Math.max(...seenOrcIds))
      return bad("nextOrcId");
  }
  if (trainPaidTotal > 400 * 64) return bad("trainPaid");
  // Digs y salas pendientes (loop-9): cuentan como salas en
  // métricas/baseline/presupuesto y sus costes pagados
  // (que al completar pasan a invested/investedGold de la
  // sala y al cancelar devuelven la mitad) van acotados al
  // coste plausible de construir ese tipo.
  const orcIds = new Set(parsed.orcs.map((o) => o && o.id));
  const pendingCells = new Set();
  const pendingTypes = new Set();
  const checkPendingRoom = (entry, label) => {
    if (!entry || typeof entry !== "object" ||
        !Number.isInteger(entry.cell) ||
        entry.cell < 0 || entry.cell >= parsed.cells.length ||
        parsed.cells[entry.cell] ||
        pendingCells.has(entry.cell) ||
        !Object.prototype.hasOwnProperty.call(ROOM_COST, entry.type) ||
        !finiteIn(entry.ironCost ?? 0, buildIronFloor(entry.type),
          buildIronCap(entry.type, roomCount + pendingCells.size)) ||
        (entry.goldCost ?? 0) !== buildGoldExact(entry.type) ||
        // Sala única: no se excava/pende otra si ya existe
        // construida o en curso (el motor lo impide).
        (UNIQUE_ROOMS.has(entry.type) &&
          (pendingTypes.has(entry.type) ||
            parsed.cells.some((r) => r && r.type === entry.type))))
      return bad(label);
    pendingCells.add(entry.cell);
    pendingTypes.add(entry.type);
    return null;
  };
  if (parsed.digs !== undefined) {
    if (!Array.isArray(parsed.digs) || parsed.digs.length > 216)
      return bad("digs");
    for (const dig of parsed.digs) {
      const err = checkPendingRoom(dig, "digs");
      if (err) return err;
      // total de la fórmula del motor desde el coste pagado
      // y el piso: total = (120 + coste*0,25)*(1+piso*0,25).
      // Un total=1 terminaba la excavación al instante.
      const digFloor = Math.floor(dig.cell / 9);
      const digExpected = Math.round(
        (120 + (Number(dig.ironCost) || 0) * 0.25) *
          (1 + digFloor * 0.25));
      if ((dig.progress !== undefined &&
            !finiteIn(dig.progress, 0, 100_000)) ||
          !finiteIn(dig.total, digExpected * 0.95,
            digExpected * 1.05 + 2) ||
          (Number(dig.progress) || 0) >
            (Number(dig.total) || 0) + 1 ||
          // loop-12: startedAt obligatorio; sin él una
          // excavación nacía completa (progress = total).
          !finiteIn(dig.startedAt, 1, nowMs + 5 * 60_000) ||
          (Number(dig.progress) || 0) >
            Math.max(0, nowMs - dig.startedAt) / 60_000 * 160 + 1e-6 ||
          (dig.orcIds !== undefined &&
            (!Array.isArray(dig.orcIds) || dig.orcIds.length > 4 ||
              new Set(dig.orcIds).size !== dig.orcIds.length ||
              dig.orcIds.some((id) => !Number.isInteger(id) ||
                !orcIds.has(id)))))
        return bad("digs");
    }
  }
  if (parsed.pendingFloorRooms !== undefined) {
    if (!Array.isArray(parsed.pendingFloorRooms) ||
        parsed.pendingFloorRooms.length > 24)
      return bad("pendingFloorRooms");
    for (const entry of parsed.pendingFloorRooms) {
      const err = checkPendingRoom(entry, "pendingFloorRooms");
      if (err) return err;
    }
  }
  if (parsed.pendingFloorRoom !== undefined &&
      parsed.pendingFloorRoom !== null) {
    // Legado: duplica la primera de la cola; si no está en
    // la cola cuenta como una pendiente más.
    const pf = parsed.pendingFloorRoom;
    const inQueue = Array.isArray(parsed.pendingFloorRooms) &&
      parsed.pendingFloorRooms.some((q) => q && q.cell === pf.cell);
    if (!inQueue) {
      const err = checkPendingRoom(pf, "pendingFloorRoom");
      if (err) return err;
    } else if (typeof pf !== "object" ||
        !Object.prototype.hasOwnProperty.call(ROOM_COST, pf.type))
      return bad("pendingFloorRoom");
  }
  for (const field of ["brokenFloors", "floorsCleared"]) {
    if (parsed[field] !== undefined &&
        (!Array.isArray(parsed[field]) || parsed[field].length > 24 ||
          parsed[field].some((v) => !finiteIn(v, 0, 24)) ||
          new Set(parsed[field]).size !== parsed[field].length))
      return bad(field);
  }
  // floorBreak (loop-9): costes exactos por piso (cancelar
  // devuelve la mitad), trabajo total de la fórmula.
  if (parsed.floorBreak !== undefined && parsed.floorBreak !== null) {
    const fb = parsed.floorBreak;
    if (typeof fb !== "object" ||
        !Number.isInteger(fb.floor) || fb.floor < 1 || fb.floor > 23 ||
        !finiteIn(fb.progress ?? 0, 0, 100_000) ||
        // total/coste de la fórmula exacta del motor.
        fb.total !== Math.round(450 * (1 + fb.floor * 0.6)) ||
        (Number(fb.progress) || 0) > (Number(fb.total) || 0) + 1 ||
        !finiteIn(fb.ironCost ?? 0, 0, 150 + fb.floor * 100) ||
        (fb.goldCost ?? 0) !==
          (fb.floor < 4 ? 0 : 5 + (fb.floor - 3) * 5) ||
        !finiteIn(fb.startedAt, 1, nowMs + 5 * 60_000) ||
        (Number(fb.progress) || 0) >
          Math.max(0, nowMs - fb.startedAt) / 60_000 * 160 + 1e-6 ||
        (fb.orcIds !== undefined &&
          (!Array.isArray(fb.orcIds) || fb.orcIds.length > 4 ||
            new Set(fb.orcIds).size !== fb.orcIds.length ||
            fb.orcIds.some((id) => !Number.isInteger(id) ||
              !orcIds.has(id)))))
      return bad("floorBreak");
  }
  if (Array.isArray(parsed.log)) {
    for (const entry of parsed.log)
      if (typeof entry !== "string" || entry.length > 500)
        return bad("log");
  }
  for (const orc of parsed.orcs) {
    if (!orc || typeof orc !== "object")
      return bad("orco");
    const orcLevel = Math.floor(Number(orc.level) || 1);
    // loop-10: nivel <=50, stats <=20 (STAT_CAP), vida <=
    // máxima de su nivel (+120 de equipo), felicidad 0-100 y
    // xp acotada (la cota fina por nivel va en baseline y
    // el delta acumulado frente al previo abajo).
    if ((orc.level !== undefined &&
          (!Number.isInteger(orc.level) ||
            !finiteIn(orc.level, 1, 50))) ||
        (orc.maxHealth !== undefined &&
          !finiteIn(orc.maxHealth, 1,
            100 + 8 * Math.max(0, orcLevel - 1) + 120)) ||
        (orc.health !== undefined &&
          !finiteIn(orc.health, 0,
            Number(orc.maxHealth) > 0
              ? Number(orc.maxHealth)
              : 100 + 8 * Math.max(0, orcLevel - 1) + 120)) ||
        (orc.happiness !== undefined &&
          !finiteIn(orc.happiness, 0, 100)) ||
        (orc.xp !== undefined && !finiteIn(orc.xp, 0, 20_000)) ||
        (orc.fatigue !== undefined &&
          !finiteIn(orc.fatigue, 0, 100)) ||
        (orc.sleepiness !== undefined &&
          !finiteIn(orc.sleepiness, 0, 100)) ||
        (orc.workProgress !== undefined &&
          !finiteIn(orc.workProgress, 0, 1)) ||
        (orc.trainSessions !== undefined &&
          !finiteIn(orc.trainSessions, 0, 100_000)) ||
        (orc.studySessions !== undefined &&
          !finiteIn(orc.studySessions, 0, 100_000)))
      return bad("orco");
    if (orc.stats && typeof orc.stats === "object") {
      for (const [stat, v] of Object.entries(orc.stats))
        if (!STAT_IDS.has(stat) || !finiteIn(v, 0, 20))
          return bad("stats");
    } else if (orc.stats !== undefined && orc.stats !== null)
      return bad("stats");
    // loop-12: forma y horizonte de los timers del orco.
    // Un cooldown a +10 años (o de texto) ya no entra: cada
    // instante futuro va acotado a la duración real del
    // motor (+5 min de reloj) y los flags a su tipo.
    const ORC_TIMERS = [
      ["arrivesAt", 2 * 60_000], ["trainEndsAt", 65 * 60_000],
      ["dotUntil", 2 * 60_000], ["stunUntil", 60_000],
      ["breakUntil", 30 * 60_000],
      ["breakCooldownUntil", 35 * 60_000],
      ["sleepCooldownUntil", 35 * 60_000],
      ["patrolStartAt", 10 * 60_000],
      ["patrolArriveAt", 10 * 60_000],
      ["patrolLeaveAt", 10 * 60_000],
      ["patrolBackAt", 10 * 60_000],
      ["patrolNextAt", 10 * 60_000],
      ["templeVisitUntil", 10 * 60_000],
      ["pregnantUntil", 100 * 60_000],
      ["caringUntil", 190 * 60_000],
      ["drunkUntil", 60_000],
      ["autoTrainCooldownUntil", 6 * 3_600_000],
    ];
    for (const [field, horizon] of ORC_TIMERS)
      if (orc[field] !== undefined && orc[field] !== null &&
          !finiteIn(orc[field], 0, nowMs + horizon + 5 * 60_000))
        return bad(`orco ${field}`);
    for (const field of ["lastChatAt", "butlerMovedAt"])
      if (orc[field] !== undefined && orc[field] !== null &&
          !finiteIn(orc[field], 0, nowMs + 5 * 60_000))
        return bad(`orco ${field}`);
    for (const field of ["down", "sleeping", "onBreak",
        "defending", "noRestSpot", "leisureBreak"])
      if (orc[field] !== undefined &&
          typeof orc[field] !== "boolean")
        return bad(`orco ${field}`);
    if (orc.medical !== undefined && orc.medical !== null &&
        !["toInfirmary", "recovering"].includes(orc.medical))
      return bad("orco medical");
    for (const field of ["room", "returnRoom", "guardPost",
        "digCell", "patrolCell", "rescueHospitalCell",
        "nurseHomeCell", "butlerPost", "meleePost",
        "floorBreakFloor"])
      if (orc[field] !== undefined && orc[field] !== null &&
          (!Number.isInteger(orc[field]) || orc[field] < 0 ||
            orc[field] >= parsed.cells.length))
        return bad(`orco ${field}`);
    // Caído = vida 0 y vida 0 = caído (el motor normaliza
    // así antes de guardar); un caído con vida plena o un
    // orco a 0 sin caer ya no se restaura gratis.
    if (orc.down === true && Number(orc.health) > 0)
      return bad("orco caído con vida");
    if (typeof orc.health === "number" && orc.health <= 0 &&
        orc.down !== true)
      return bad("orco sin vida no caído");
  }
  // v0.460 (run-7 #100): subarrays acotados; una sesión
  // revocada ya no congela el cliente con expediciones sin fin.
  for (const [field, cap] of [["expeditions", 32], ["candidates", 32],
      ["log", 500], ["objectivesClaimed", 500],
      // loop-10: el tombstone de quemas no se recorta (doble
      // entrega); el cap sube a 20000, coherente con el
      // tamaño máximo de partida (500 KB).
      ["appliedBurnIntentIds", 20_000], ["equippedItemIds", 200],
      // loop-12: el tombstone social tampoco se recorta en
      // el cliente; cap coherente con appliedBurnIntentIds
      // (500 bloqueaba el autoguardado tras 500 entregas).
      ["socialAppliedIds", 20_000], ["referralClaimIds", 5000],
      ["goldPurchaseTxHashes", 5000],
      ["missionsClaimedKeys", 100]]) {
    if (parsed[field] !== undefined &&
        (!Array.isArray(parsed[field]) || parsed[field].length > cap))
      return bad(field);
  }
  for (const field of ["appliedBurnIntentIds", "socialAppliedIds",
      "referralClaimIds", "goldPurchaseTxHashes",
      "missionsClaimedKeys"]) {
    if (parsed[field] === undefined) continue;
    if (new Set(parsed[field]).size !== parsed[field].length ||
        parsed[field].some((id) => typeof id !== "string" ||
          !id || id.length > 128))
      return bad(field);
  }
  for (const orc of parsed.orcs) {
    for (const v of Object.values(orc || {}))
      if (Array.isArray(v) && v.length > 64)
        return bad("orco subarray");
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
  if (!counts(parsed.counters, 1_000_000_000))
    return bad("contadores");
  // Allowlist de inventario/mejoras (loop-10): ids inventados
  // o mejoras por encima de su tope de compras no entran.
  if (parsed.inventory !== undefined) {
    if (!parsed.inventory || typeof parsed.inventory !== "object" ||
        Array.isArray(parsed.inventory))
      return bad("inventario");
    for (const [id, v] of Object.entries(parsed.inventory))
      if (!Object.prototype.hasOwnProperty.call(ITEM_PRICE, id) ||
          !Number.isInteger(v) || !finiteIn(v, 0, 9999))
        return bad("inventario");
  }
  if (parsed.upgrades !== undefined) {
    if (!parsed.upgrades || typeof parsed.upgrades !== "object" ||
        Array.isArray(parsed.upgrades))
      return bad("mejoras");
    for (const [id, v] of Object.entries(parsed.upgrades)) {
      const def = UPGRADE_DEFS[id];
      if (!def || !Number.isInteger(v) || !finiteIn(v, 0, def[2]))
        return bad("mejoras");
    }
  }
  // Contadores anidados (loop-9): produced y builtTypes son
  // parte del nivel/misiones; forma canónica.
  const countersObj = parsed.counters &&
    typeof parsed.counters === "object" ? parsed.counters : {};
  for (const k of Object.keys(countersObj))
    if (k !== "produced" && k !== "builtTypes" &&
        !COUNTER_KEYS.has(k))
      return bad(`contador ${k}`);
  if (countersObj.produced !== undefined) {
    if (!countersObj.produced ||
        typeof countersObj.produced !== "object" ||
        Object.entries(countersObj.produced).some(([k, v]) =>
          !["comida", "agua", "energia", "oro", "hierro",
            "minerales"].includes(k) ||
          !finiteIn(v, 0, 1_000_000_000)))
      return bad("produced");
  }
  if (countersObj.builtTypes !== undefined) {
    if (!Array.isArray(countersObj.builtTypes) ||
        countersObj.builtTypes.length >
          Object.keys(ROOM_COST).length ||
        new Set(countersObj.builtTypes).size !==
          countersObj.builtTypes.length ||
        countersObj.builtTypes.some((t) =>
          !Object.prototype.hasOwnProperty.call(ROOM_COST, t)))
      return bad("builtTypes");
  }
  // Recompensas en curso (loop-9): expediciones, armería,
  // laboratorio, prisión, candidatos, bebé e incidente.
  const roomLevelOf = (type) => Math.max(0, ...parsed.cells
    .filter((r) => r && r.type === type)
    .map((r) => Number(r.level) || 1));
  // loop-12: ningún periodo futuro. Declarar mañana (o una
  // semana futura) renovaba misiones y cupos diarios sin
  // que el reloj del servidor hubiera entrado en ese
  // periodo. dayKey <= hoy UTC; weekKey = lunes UTC
  // vigente o anterior.
  const todayKey = new Date(nowMs).toISOString().slice(0, 10);
  const mondayMs = Date.UTC(
    new Date(nowMs).getUTCFullYear(),
    new Date(nowMs).getUTCMonth(),
    new Date(nowMs).getUTCDate()) -
    ((new Date(nowMs).getUTCDay() + 6) % 7) * 86_400_000;
  const currentWeekKey =
    new Date(mondayMs).toISOString().slice(0, 10);
  const dayKeyMs = (key) => {
    if (typeof key !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(key)) return NaN;
    const ms = Date.parse(`${key}T00:00:00Z`);
    // Fecha real: 2026-02-31 no rueda a marzo.
    if (!Number.isFinite(ms) ||
        new Date(ms).toISOString().slice(0, 10) !== key)
      return NaN;
    return ms;
  };
  const dayKeyOk = (key) => {
    const ms = dayKeyMs(key);
    return Number.isFinite(ms) && key <= todayKey &&
      ms >= nowMs - 366 * 86_400_000;
  };
  const weekKeyOk = (key) => {
    const ms = dayKeyMs(key);
    return Number.isFinite(ms) && key <= currentWeekKey &&
      new Date(ms).getUTCDay() === 1 &&
      ms >= nowMs - 366 * 86_400_000;
  };
  // Contadores diarios con su día: [campoDía, [[campo, tope]]]
  const DAILY_FIELDS = [
    ["expeditionDay", [["expeditionsToday", 6]]],
    ["armoryDay", [["armoryCraftsToday", 3]]],
    ["labDay", [["labPotionsToday", 4]]],
    ["prisonerDay", [["prisonersCapturedToday", 6],
      ["prisonersSoldToday", 4]]],
    ["patrolDay", [["patrolLootToday", 100_000]]],
    // loop-13: topes diarios reales del motor (1 oro/día,
    // 20+10*nivel<=70 hierro/día); antes 1.000/1.000.000.
    ["treasuryDay", [["treasuryPaidToday", 1]]],
    ["treasuryIronDay", [["treasuryIronPaidToday", 70]]],
  ];
  for (const [dayField, fields] of DAILY_FIELDS) {
    if (parsed[dayField] !== undefined &&
        parsed[dayField] !== null && !dayKeyOk(parsed[dayField]))
      return bad(dayField);
    for (const [field, cap] of fields)
      if (parsed[field] !== undefined &&
          !finiteIn(parsed[field], 0, cap))
        return bad(field);
  }
  if (parsed.fundicionDay !== undefined &&
      parsed.fundicionDay !== null) {
    const fd = parsed.fundicionDay;
    if (typeof fd !== "object" || !dayKeyOk(fd.day) ||
        !finiteIn(fd.produced ?? 0, 0, 12))
      return bad("fundicionDay");
  }
  if (parsed.expeditions !== undefined) {
    // Máx. 2 simultáneas y 6/día (expeditionsToday arriba);
    // tier/duración/orcos de la tabla del motor: el botín
    // al volver queda acotado por tier x multiplicadores.
    if (!Array.isArray(parsed.expeditions) ||
        parsed.expeditions.length > 2)
      return bad("expeditions");
    const tierMinutes = { 1: 30, 2: 120, 3: 360 };
    const seenExp = new Set();
    for (const exp of parsed.expeditions) {
      if (!exp || typeof exp !== "object" ||
          !tierMinutes[exp.tier] ||
          !Array.isArray(exp.orcIds) ||
          exp.orcIds.length < 1 || exp.orcIds.length > 4 ||
          new Set(exp.orcIds).size !== exp.orcIds.length ||
          exp.orcIds.some((id) => !Number.isInteger(id) ||
            !orcIds.has(id)) ||
          !finiteIn(exp.startedAt, 0, nowMs + 5 * 60_000) ||
          !finiteIn(exp.endsAt, 0, nowMs + 7 * 86_400_000) ||
          exp.endsAt - exp.startedAt <
            tierMinutes[exp.tier] * 60_000 * 0.9 ||
          exp.endsAt - exp.startedAt >
            tierMinutes[exp.tier] * 60_000 * 2 + 3_600_000 ||
          (exp.guideLevel !== undefined &&
            (!Number.isInteger(exp.guideLevel) ||
              !finiteIn(exp.guideLevel, 0, 5))) ||
          seenExp.has(exp.id))
        return bad("expeditions");
      seenExp.add(exp.id);
    }
  }
  // Entrenamiento en curso (loop-10): sesión pagada solo en
  // sala de entrenamiento/biblioteca, nivel de sesión <=
  // nivel de sala, fin dentro de la duración (30-60 min) y
  // trainPaid acotado a la fórmula de coste según la mejor
  // habilidad elegible (reembolso si no puede subir).
  for (const orc of parsed.orcs) {
    const paid = Number(orc.trainPaid) || 0;
    const endsAt = orc.trainEndsAt;
    if (paid > 0 || (endsAt !== undefined && endsAt !== null &&
        Number(endsAt) > nowMs)) {
      const room = Number.isInteger(orc.room)
        ? parsed.cells[orc.room] : null;
      const trainLevel = Math.floor(Number(orc.trainLevel) || 0);
      if (!room ||
          !["entrenamiento", "biblioteca"].includes(room.type) ||
          trainLevel < 1 || trainLevel > 5 ||
          trainLevel > (Number(room.level) || 1) ||
          !finiteIn(endsAt, nowMs - 10 * 60_000,
            nowMs + 65 * 60_000) ||
          paid <= 0)
        return bad("train");
      const statsForRoom = room.type === "entrenamiento"
        ? ["FUE", "AGI", "EFI"] : ["INT", "CAR", "SUE"];
      const eligible = statsForRoom
        .map((st) => Number(orc.stats?.[st]) || 0)
        .filter((v) => v < (Number(orc.level) || 1) && v < 20);
      if (!eligible.length) return bad("train");
      const h = Math.max(...eligible);
      const costCap = Math.round(
        (8 + 6 * h + 0.55 * h * h) *
          (1 - 0.09 * (trainLevel - 1))) + 2;
      if (paid > costCap) return bad("trainPaid");
    }
  }
  if (parsed.armoryJob !== undefined && parsed.armoryJob !== null) {
    const job = parsed.armoryJob;
    const baseMinByLevel = { 1: 1440, 2: 1080, 3: 720, 4: 540, 5: 360 };
    if (typeof job !== "object" ||
        !finiteIn(job.level, 1, 5) ||
        job.level > Math.max(1, roomLevelOf("armeria")) ||
        !finiteIn(job.startedAt, 0, nowMs + 5 * 60_000) ||
        !finiteIn(job.endsAt, 0, nowMs + 7 * 86_400_000) ||
        (job.baseMin !== undefined &&
          job.baseMin !== baseMinByLevel[Math.floor(job.level)]) ||
        (job.progressMin !== undefined &&
          (!finiteIn(job.progressMin, 0,
            baseMinByLevel[Math.floor(job.level)]) ||
            job.progressMin >
              Math.max(0, nowMs - job.startedAt) / 60_000 * 10 + 1e-6)) ||
        // loop-12: ni con la velocidad máxima plausible
        // (16x) termina antes de baseMin/16.
        job.endsAt - job.startedAt <
          baseMinByLevel[Math.floor(job.level)] / 16 * 60_000 * 0.9)
      return bad("armoryJob");
  }
  for (const field of ["labProgressByCell", "labNextAtByCell"]) {
    if (parsed[field] === undefined) continue;
    if (!parsed[field] || typeof parsed[field] !== "object" ||
        Array.isArray(parsed[field]) ||
        Object.keys(parsed[field]).length > 216)
      return bad(field);
    for (const [cellKey, value] of Object.entries(parsed[field])) {
      const cell = Number(cellKey);
      const room = Number.isInteger(cell)
        ? parsed.cells[cell] : null;
      if (!room || room.type !== "laboratorio")
        return bad(field);
      const baseMin = { 1: 1440, 2: 1080, 3: 720, 4: 540, 5: 360 }[
        Math.max(1, Math.min(5, Math.floor(room.level) || 1))];
      if (field === "labProgressByCell" &&
          !finiteIn(value, 0, baseMin))
        return bad(field);
      if (field === "labNextAtByCell" &&
          !finiteIn(value, 0, nowMs + 7 * 86_400_000))
        return bad(field);
    }
  }
  if (parsed.prisoners !== undefined &&
      !finiteIn(parsed.prisoners, 0,
        Math.max(2, 2 * roomLevelOf("prision"))))
    return bad("prisoners");
  if (parsed.candidates !== undefined) {
    if (!Array.isArray(parsed.candidates) ||
        parsed.candidates.length > 5)
      return bad("candidates");
    // loop-11: sin radio no hay candidatos ni señal (el
    // motor los limpia al cargar; guardarlos era cobrarlos
    // tras reconstruirla sin haberlos captado).
    if ((parsed.candidates.length ||
          (Number(parsed.radioProgress) || 0) > 0) &&
        !parsed.cells.some((r) => r && r.type === "radio"))
      return bad("candidates sin radio");
    {
      const candIds = new Set();
      for (const cand of parsed.candidates) {
        if (cand && cand.id !== undefined &&
            (!Number.isInteger(cand.id) || cand.id < 1 ||
              candIds.has(cand.id) || orcIds.has(cand.id) ||
              (parsed.nextOrcId !== undefined &&
                cand.id >= parsed.nextOrcId)))
          return bad("candidates id");
        if (cand && cand.id !== undefined) candIds.add(cand.id);
      }
    }
    for (const cand of parsed.candidates) {
      // randomOrc (loop-13): nivel 1, las 6 stats enteras,
      // EFI 0 y el resto 2-7 salvo como máximo UNA
      // especialidad (+2) que puede llegar a 9. Antes un
      // candidato forjado 9x5+EFI2 entraba tal cual.
      if (!cand || typeof cand !== "object" ||
          !finiteIn(cand.level ?? 1, 1, 1) ||
          (cand.skin !== undefined && !finiteIn(cand.skin, 0, 15)) ||
          (cand.hair !== undefined && !finiteIn(cand.hair, 0, 15)) ||
          !finiteIn(cand.expiresAt ?? nowMs, 0,
            nowMs + 6 * 3_600_000 + 5 * 60_000) ||
          !cand.stats || typeof cand.stats !== "object" ||
          Object.keys(cand.stats).length !== STAT_IDS.size ||
          Object.entries(cand.stats).some(([stat, v]) =>
            !STAT_IDS.has(stat) || !Number.isInteger(v) ||
            !finiteIn(v, stat === "EFI" ? 0 : 2,
              stat === "EFI" ? 0 : 9)) ||
          ["FUE", "AGI", "INT", "CAR", "SUE"]
            .filter((stat) => cand.stats[stat] > 7).length > 1)
        return bad("candidates");
    }
  }
  if (parsed.nurseryBaby !== undefined &&
      parsed.nurseryBaby !== null) {
    const baby = parsed.nurseryBaby;
    // Herencia acotada: stats <=10 (EFI <=5) con bonus niñera.
    // loop-12: guardería presente, madre válida y plazos de
    // la gestación/crianza reales (total 42-180 min según
    // nivel y niñeras; parto a mitad). Un bebé instantáneo
    // sin romance ni guardería ya no entra.
    if (typeof baby !== "object" ||
        !parsed.cells.some((r) => r && r.type === "guarderia") ||
        !orcIds.has(baby.motherId) ||
        !Array.isArray(baby.parents) || baby.parents.length !== 2 ||
        baby.parents.some((name) =>
          typeof name !== "string" || !name || name.length > 40) ||
        (baby.born !== undefined && typeof baby.born !== "boolean") ||
        !finiteIn(baby.bornAt, 1, nowMs + 100 * 60_000) ||
        !finiteIn(baby.readyAt, 1, nowMs + 190 * 60_000) ||
        baby.readyAt - baby.bornAt < 15 * 60_000 ||
        baby.readyAt - baby.bornAt > 100 * 60_000 ||
        (baby.born === true && baby.bornAt > nowMs + 5 * 60_000) ||
        (baby.skin !== undefined && !finiteIn(baby.skin, 0, 15)) ||
        (baby.hair !== undefined && !finiteIn(baby.hair, 0, 15)) ||
        !baby.stats || typeof baby.stats !== "object" ||
        Object.keys(baby.stats).length !== STAT_IDS.size ||
        Object.entries(baby.stats).some(([stat, v]) =>
          !STAT_IDS.has(stat) || !Number.isInteger(v) ||
          !finiteIn(v, stat === "EFI" ? 0 : 1,
            stat === "EFI" ? 5 : 10)) ||
        // loop-13: suma acotada (antes 10x5+EFI5=55, bebé
        // perfecto forjado) y atada a los padres cuando se
        // identifican: herencia = stat de un padre/media/
        // tirada propia (<=8, EFI<=2) +-1, + niñeras (<=+4
        // en una stat). Padre por nombre solo si es único.
        [...STAT_IDS].reduce((a, stat) =>
          a + baby.stats[stat], 0) > 52)
      return bad("nurseryBaby");
    {
      const baby = parsed.nurseryBaby;
      const mother = parsed.orcs.find(
        (o) => o && o.id === baby.motherId);
      const fathers = parsed.orcs.filter((o) => o &&
        o.id !== baby.motherId && o.name === baby.parents[1]);
      const father = fathers.length === 1 ? fathers[0] : null;
      if (mother && father) {
        const eff = (orc, stat) =>
          (Number(orc.stats?.[stat]) || 0) +
          (EQUIP_ITEM_STAT[orc.equip?.[stat]] === stat ? 2 : 0);
        for (const stat of STAT_IDS) {
          const cap = stat === "EFI" ? 5 : 10;
          const ownRoll = stat === "EFI" ? 2 : 8;
          const inherited = Math.max(eff(mother, stat),
            eff(father, stat), ownRoll);
          if (baby.stats[stat] >
              Math.min(cap, inherited + 1 + 4))
            return bad("nurseryBaby herencia");
        }
      }
    }
  }
  if (parsed.incident !== undefined && parsed.incident !== null) {
    const inc = parsed.incident;
    if (typeof inc !== "object" ||
        !Object.prototype.hasOwnProperty.call(ENEMY_REWARD, inc.type) ||
        !Number.isInteger(inc.cell) ||
        inc.cell < 0 || inc.cell >= parsed.cells.length ||
        (inc.level !== undefined && !finiteIn(inc.level, 1, 3)) ||
        (inc.floorBoss !== undefined &&
          !finiteIn(inc.floorBoss, 0, 23)) ||
        // loop-11: vida y plazo siempre presentes; un
        // incidente sin deadline se borraba sin coste y
        // uno sin hp se cobraba sin pelear.
        !finiteIn(inc.hp, 0, 1_000_000) ||
        !finiteIn(inc.maxHp, 1, 1_000_000) ||
        !finiteIn(inc.deadline, 0, nowMs + 10 * 60_000) ||
        (inc.arriveStart !== undefined &&
          !finiteIn(inc.arriveStart, 0, nowMs + 5 * 60_000)) ||
        (inc.arriveEnd !== undefined &&
          !finiteIn(inc.arriveEnd, 0, nowMs + 15 * 60_000)) ||
        (inc.combatStartedAt !== undefined &&
          !finiteIn(inc.combatStartedAt, 0, nowMs + 5 * 60_000)))
      return bad("incident");
    // Fórmula del motor sin el x2 de margen (loop-10):
    // escala por salas/orcos/nivel/piso (0,18/piso; jefe de
    // piso 0,28), botín = base*factor(<=0,65)*multNivel
    // (+70/piso en jefe), vida/ataque/plazo de su tabla.
    const incLevel = Math.floor(inc.level) || 1;
    const [atkBase, deadlineSec, minRooms, minPop] =
      ENEMY_EXTRA[inc.type];
    // Elegibilidad y nivel según avance (con holgura de 2
    // por demoliciones/muertes tras aparecer; el jefe de
    // piso aparece por la excavación, sin elegibilidad).
    if (!inc.floorBoss &&
        (roomCount < minRooms - 2 ||
          parsed.orcs.length < minPop - 2 ||
          (incLevel >= 2 && roomCount < 5 &&
            parsed.orcs.length < 8) ||
          (incLevel >= 3 && (roomCount < 10 ||
            parsed.orcs.length < 14))))
      return bad("incident");
    if (inc.floorBoss && (inc.type !== "troll" || incLevel !== 3))
      return bad("incident");
    const maxOrcLevel = Math.max(1,
      ...parsed.orcs.map((o) => Number(o?.level) || 1));
    const deepest = Math.max(0, ...parsed.cells
      .map((r, i) => (r ? Math.floor(i / 9) : 0)));
    const scale = 1 + roomCount * 0.1 + parsed.orcs.length * 0.06 +
      maxOrcLevel * 0.05 +
      (inc.floorBoss ? inc.floorBoss * 0.28 : deepest * 0.18);
    const lvlMult = [1, 1, 1.4, 2][incLevel];
    const rewardCap = ENEMY_REWARD[inc.type] * 0.65 * lvlMult +
      (inc.floorBoss ? inc.floorBoss * 70 : 0) + 2;
    const hpCap = ENEMY_HP[inc.type] * scale *
      [1, 1, 2, 4][incLevel] * 1.05 + 5;
    const attackCap = atkBase * (1 + scale * 0.3) *
      [1, 1, 1.4, 2][incLevel] * 1.05 + 0.1;
    const combatCapMs = deadlineSec *
      [1, 1, 1.25, 1.75][incLevel] * 1000;
    if ((inc.reward !== undefined &&
          !finiteIn(inc.reward, 0, rewardCap)) ||
        (inc.hp !== undefined && !finiteIn(inc.hp, 0, hpCap)) ||
        (inc.maxHp !== undefined &&
          !finiteIn(inc.maxHp, 1, hpCap)) ||
        (Number(inc.hp) > Number(inc.maxHp) &&
          inc.maxHp !== undefined) ||
        (inc.attack !== undefined &&
          !finiteIn(inc.attack, 0, attackCap)) ||
        (inc.combatMs !== undefined &&
          !finiteIn(inc.combatMs, 0,
            inc.floorBoss ? 5 * 60_000 : combatCapMs + 1000)) ||
        (inc.hitCount !== undefined &&
          (!Number.isInteger(inc.hitCount) ||
            !finiteIn(inc.hitCount, 0, 300))) ||
        (inc.roomDamage !== undefined &&
          !finiteIn(inc.roomDamage, 0, 460)) ||
        (inc.stolenGold !== undefined &&
          !finiteIn(inc.stolenGold, 0, 3)) ||
        (inc.deadline !== undefined &&
          !finiteIn(inc.deadline, 0, nowMs + 10 * 60_000)))
      return bad("incident");
    // loop-12: subcampos del combate con rangos del motor.
    // enemyHitAcc=-1e9 hacía que el enemigo nunca golpeara;
    // areaDamage/hitCount/stolenGold/phase sin validar
    // reseteaban el daño ya hecho a las salas.
    {
      const roomAt = (cell) => parsed.cells[cell];
      const areaCap = (cell) => {
        const room = roomAt(cell);
        const lvl = Math.max(1, Math.min(5,
          Math.floor(Number(room?.level) || 1)));
        return ROOM_HP[lvl] * (incLevel >= 3 ? 0.7 : 0.4) + 1;
      };
      const neighborOf = (cell) => {
        const col = inc.cell % 9, row = Math.floor(inc.cell / 9);
        const c2 = cell % 9, r2 = Math.floor(cell / 9);
        return Math.abs(col - c2) + Math.abs(row - r2) === 1;
      };
      if ((inc.phase !== undefined &&
            !["arriving", "fighting"].includes(inc.phase)) ||
          (inc.enemyHitAcc !== undefined &&
            !finiteIn(inc.enemyHitAcc, 0, 3.6)) ||
          (inc.hitAcc !== undefined &&
            !finiteIn(inc.hitAcc, 0, 10)) ||
          (inc.enemyTargetIdx !== undefined &&
            (!Number.isInteger(inc.enemyTargetIdx) ||
              !finiteIn(inc.enemyTargetIdx, 0, 10_000))) ||
          (inc.roomDamage !== undefined &&
            inc.roomDamage > areaCap(inc.cell)) ||
          (inc.roomDamageWarned !== undefined &&
            typeof inc.roomDamageWarned !== "boolean") ||
          (inc.orcsFell !== undefined &&
            typeof inc.orcsFell !== "boolean") ||
          (inc.stolenGold !== undefined && inc.stolenGold > 0 &&
            !((inc.type === "goblin" ||
               inc.type === "saqueador") && incLevel === 2)) ||
          (inc.lastAttackAt !== undefined &&
            !finiteIn(inc.lastAttackAt, 0, nowMs + 5 * 60_000)) ||
          (inc.cells !== undefined &&
            (!Array.isArray(inc.cells) || inc.cells.length > 5 ||
              inc.cells.some((cell) =>
                !Number.isInteger(cell) || cell < 0 ||
                cell >= parsed.cells.length ||
                (cell !== inc.cell && !neighborOf(cell))))))
        return bad("incident subcampos");
      if (inc.areaDamage !== undefined) {
        if (!inc.areaDamage || typeof inc.areaDamage !== "object" ||
            Array.isArray(inc.areaDamage) ||
            Object.keys(inc.areaDamage).length > 5)
          return bad("incident areaDamage");
        for (const [key, value] of
            Object.entries(inc.areaDamage)) {
          const cell = Number(key);
          if (!Number.isInteger(cell) || String(cell) !== key ||
              cell < 0 || cell >= parsed.cells.length ||
              (cell !== inc.cell && !neighborOf(cell) &&
                !(Array.isArray(inc.cells) &&
                  inc.cells.includes(cell))) ||
              !finiteIn(value, 0, areaCap(cell)))
            return bad("incident areaDamage");
        }
      }
      if (inc.orcHitAt !== undefined) {
        if (!inc.orcHitAt || typeof inc.orcHitAt !== "object" ||
            Array.isArray(inc.orcHitAt) ||
            Object.keys(inc.orcHitAt).length > 64 ||
            Object.values(inc.orcHitAt).some((v) =>
              !finiteIn(v, 0, nowMs + 60_000)))
          return bad("incident orcHitAt");
      }
      for (const field of ["moveStartAt", "moveEndAt",
          "nextMoveAt"])
        if (inc[field] !== undefined && inc[field] !== null &&
            !finiteIn(inc[field], 0, nowMs + 10 * 60_000))
          return bad("incident movimiento");
      for (const field of ["moveFromCell", "moveToCell"])
        if (inc[field] !== undefined && inc[field] !== null &&
            (!Number.isInteger(inc[field]) || inc[field] < 0 ||
              inc[field] >= parsed.cells.length))
          return bad("incident movimiento");
    }
  }
  // Métricas agregadas para baseline/presupuesto (v0.460;
  // loop-9: picos, objetivos, incidentsWon y produced
  // anidado entran en métricas — el nivel derivado sale de
  // picos+incidentes+objetivos y ya no se forja gratis — y
  // digs/pendientes cuentan como salas e inversión).
  const metrics = (g) => {
    if (!g || typeof g !== "object") return null;
    const rooms = (g.cells || []).filter(Boolean);
    const sumObj = (o) => o && typeof o === "object"
      ? Object.values(o).reduce((a, v) =>
          a + (typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : 0), 0)
      : 0;
    const pending = [
      ...(Array.isArray(g.digs) ? g.digs : []),
      ...(Array.isArray(g.pendingFloorRooms)
        ? g.pendingFloorRooms : []),
    ];
    if (g.pendingFloorRoom &&
        !pending.some((q) => q && q.cell === g.pendingFloorRoom.cell))
      pending.push(g.pendingFloorRoom);
    const counters = g.counters && typeof g.counters === "object"
      ? g.counters : {};
    const produced = counters.produced &&
      typeof counters.produced === "object" ? counters.produced : {};
    const equipByItem = {};
    // loop-11: valor en oro del equipo equipado y de la
    // conservación (mochila + equipado), no unidades.
    let equippedTotal = 0;
    for (const o of g.orcs || []) {
      if (o && o.equip && typeof o.equip === "object")
        for (const itemId of Object.values(o.equip)) {
          equipByItem[itemId] = (equipByItem[itemId] || 0) + 1;
          equippedTotal += ITEM_PRICE[itemId] || 0;
        }
    }
    const inventory = g.inventory && typeof g.inventory === "object"
      ? g.inventory : {};
    let equipConservation = 0;
    for (const id of Object.keys(EQUIP_ITEM_STAT))
      equipConservation += (ITEM_PRICE[id] || 0) *
        (Math.max(0, Number(inventory[id]) || 0) +
          (equipByItem[id] || 0));
    const roomLevelSum = rooms.reduce(
      (a, r) => a + (Number(r?.level) || 1), 0);
    // loop-10: inventario/mejoras ponderados por VALOR en
    // oro (precio x unidades; mejoras con precio creciente
    // por compra), no por unidades.
    let inventoryValue = 0;
    for (const [id, v] of Object.entries(inventory))
      inventoryValue += (ITEM_PRICE[id] || 0) *
        Math.max(0, Number(v) || 0);
    let upgradesValue = 0;
    const upgradesObj = g.upgrades &&
      typeof g.upgrades === "object" ? g.upgrades : {};
    for (const [id, v] of Object.entries(upgradesObj)) {
      const def = UPGRADE_DEFS[id];
      if (!def) continue;
      const stacks = Math.max(0, Math.floor(Number(v) || 0));
      for (let i = 0; i < stacks; i++)
        upgradesValue += Math.round(def[0] * Math.pow(def[1], i));
    }
    // Salas únicas duplicadas (construidas o en curso).
    const uniqueCounts = {};
    for (const r of [...rooms, ...pending])
      if (r && UNIQUE_ROOMS.has(r.type))
        uniqueCounts[r.type] = (uniqueCounts[r.type] || 0) + 1;
    const duplicateUnique = Object.values(uniqueCounts)
      .reduce((a, n) => a + Math.max(0, n - 1), 0);
    // Invested ESTIMADO (loop-10): demoler reembolsa el 75%
    // de roomInvested(), que estima desde coste+nivel si el
    // campo falta; la métrica usa max(declarado, estimado)
    // para que omitir invested no oculte la inversión.
    const estimatedInvested = (r) => {
      const lvl = Math.max(1, Math.min(5,
        Math.floor(Number(r?.level) || 1)));
      if (r?.type === "mayordomo") {
        let total = 1000;
        for (const c of [600, 900, 1400, 2000].slice(0, lvl - 1))
          total += c;
        return total;
      }
      let total = Math.round((ROOM_COST[r?.type] || 0) * 1.3);
      for (let i = 1; i < lvl; i++)
        total += Math.round((ROOM_COST[r?.type] || 0) * 1.3 *
          Math.pow(1.9, i - 1));
      return total;
    };
    const estimatedInvestedGold = (r) => {
      if (Number(r?.investedGold) > 0) return Number(r.investedGold);
      if (r?.type !== "fundicion") return 0;
      const lvl = Math.max(1, Math.min(5,
        Math.floor(Number(r?.level) || 1)));
      return 30 + [10, 15, 25, 40].slice(0, lvl - 1)
        .reduce((a, v) => a + v, 0);
    };
    // XP acumulada por orco (niveles ya subidos + parcial):
    // el delta frente al previo acota la XP forjada.
    const xpForLevel = (lvl) =>
      Math.round(120 * Math.pow(Math.max(1, lvl), 1.2));
    const orcXpById = {};
    for (const o of g.orcs || []) {
      if (!o || !Number.isInteger(o.id)) continue;
      const lvl = Math.max(1, Math.min(50,
        Math.floor(Number(o.level) || 1)));
      let cum = Math.max(0, Number(o.xp) || 0);
      for (let l = 1; l < lvl; l++) cum += xpForLevel(l);
      orcXpById[o.id] = cum;
    }
    return {
      level: Math.max(1, Math.floor(Number(g.levelFloor) || 1)),
      orcs: (g.orcs || []).length, rooms: rooms.length,
      roomsEff: rooms.length + pending.length,
      roomLevelSum,
      inventoryTotal: inventoryValue,
      upgradesSum: upgradesValue,
      equippedUnique: Array.isArray(g.equippedItemIds)
        ? g.equippedItemIds.length : 0,
      builtTypesCount: Array.isArray(counters.builtTypes)
        ? counters.builtTypes.length : 0,
      duplicateUnique, orcXpById,
      orcLevelSum: (g.orcs || []).reduce((a, o) => a + (Number(o?.level) || 1), 0),
      statsSum: (g.orcs || []).reduce((a, o) => a + sumObj(o?.stats), 0),
      levelPointsCredit: Number(g.levelPointsCredit) || 0,
      investedTotal: rooms.reduce(
        (a, r) => a + Math.max(
          Math.max(0, Number(r?.invested) || 0),
          estimatedInvested(r)), 0) +
        pending.reduce(
          (a, q) => a + Math.max(0, Number(q?.ironCost) || 0), 0),
      investedGoldTotal: rooms.reduce(
        (a, r) => a + estimatedInvestedGold(r), 0) +
        pending.reduce(
          (a, q) => a + Math.max(0, Number(q?.goldCost) || 0), 0),
      treasuryIron: Math.max(0, Number(g.treasuryIron) || 0),
      equippedTotal, equipConservation,
      floorsCleared: Array.isArray(g.floorsCleared)
        ? g.floorsCleared.length : 0,
      brokenFloors: Array.isArray(g.brokenFloors)
        ? g.brokenFloors.length : 0,
      peakOrcs: Math.max(Number(g.peakOrcs) || 0, (g.orcs || []).length),
      peakRooms: Math.max(Number(g.peakRooms) || 0, rooms.length),
      peakRoomLevelSum: Math.max(
        Number(g.peakRoomLevelSum) || 0, roomLevelSum),
      objectives: Array.isArray(g.objectivesClaimed)
        ? g.objectivesClaimed.length : 0,
      trainPaidTotal: (g.orcs || []).reduce(
        (a, o) => a + Math.max(0, Number(o?.trainPaid) || 0), 0),
      prisoners: Math.max(0, Number(g.prisoners) || 0),
      counters, produced,
      resources: g.resources && typeof g.resources === "object" ? g.resources : {},
    };
  };
  const nextM = metrics(parsed);
  // Crédito de migración v0.337 acotado por su fórmula:
  // diferencia entre curvas para el nivel alcanzado más el
  // progreso dentro del nivel escalado x5.
  const levelPointsCreditCap = (level) => {
    const L = Math.max(1, Math.min(100, Math.floor(level) || 1));
    const n = L - 1;
    const requiredNew = 12 + 5 * (12 * n + (n * (n - 1)) / 2);
    const requiredOld = 12 + 12 * n + (n * (n - 1)) / 2;
    return Math.max(0, requiredNew - requiredOld) + 5 * (11 + L);
  };
  // loop-11: goldGeneratedTotal acotado a lo que los
  // contadores explican (misma fórmula que el cliente en
  // materializeSaveFields); inflarlo de golpe ya no
  // acredita referidos sin generar hierro.
  if (typeof parsed.goldGeneratedTotal === "number") {
    const ageDaysDeclared = typeof parsed.startedAt === "number" &&
        parsed.startedAt > 0
      ? Math.max(0, (nowMs - parsed.startedAt) / 86_400_000) : 0;
    const generatedCap = 5_000 +
      (Number(nextM.produced.hierro) || 0) +
      (Number(nextM.counters.goldEarned) || 0) +
      (Number(nextM.counters.soldUnits) || 0) * 5 +
      (Number(nextM.counters.incidentsWon) || 0) * 400 +
      nextM.objectives * 500 + ageDaysDeclared * 3_000;
    if (parsed.goldGeneratedTotal > generatedCap)
      return bad("goldGeneratedTotal sobre contadores");
  }
  // Misiones (loop-9): set <=5 diarias / <=7 semanales de
  // tipos únicos canónicos, meta/recompensa acotadas por la
  // fortaleza del refugio y reclamada solo con progreso
  // real (métrica - baseline >= meta). La monotonicidad de
  // claimed por periodo frente al guardado previo va abajo.
  const missionMetric = (m, g, type) => {
    switch (type) {
      case "comida": return Number(m.produced.comida) || 0;
      case "agua": return Number(m.produced.agua) || 0;
      case "energia": return Number(m.produced.energia) || 0;
      case "minerales": return Number(m.produced.minerales) || 0;
      case "oro_prod": return Number(m.produced.hierro) || 0;
      case "oro_ganado": return Number(m.counters.goldEarned) || 0;
      case "vendido": return Number(m.counters.soldUnits) || 0;
      case "enemigos": return Number(m.counters.incidentsWon) || 0;
      case "elite": return Number(m.counters.elitesWon) || 0;
      case "jefe": return Number(m.counters.bossesWon) || 0;
      case "entrenar": return Number(m.counters.trained) || 0;
      case "reclutar": return m.peakOrcs;
      case "construir": return m.peakRooms;
      case "mejorar": return m.peakRoomLevelSum;
      case "equipar": return Array.isArray(g.equippedItemIds)
        ? g.equippedItemIds.length : 0;
      case "curar": return Number(m.counters.healed) || 0;
      default: return 0;
    }
  };
  const missionEntries = (g, period) => {
    const list = g && g.missions && Array.isArray(g.missions[period])
      ? g.missions[period] : null;
    if (!list) return null;
    return list.map((entry) => {
      if (!entry || typeof entry !== "object") return null;
      const legacy = LEGACY_MISSION_DEFS[entry.id];
      const type = entry.type ?? (legacy && legacy[0]);
      return {
        id: entry.id, type,
        baseline: Number(entry.baseline),
        claimed: entry.claimed === true,
        target: entry.target ?? (legacy && legacy[1]),
        reward: entry.reward ?? (legacy && legacy[2]),
        goldReward: entry.goldReward ?? 0,
      };
    });
  };
  if (parsed.missions !== undefined && parsed.missions !== null) {
    const ms = parsed.missions;
    if (typeof ms !== "object" || !dayKeyOk(ms.dayKey) ||
        !weekKeyOk(ms.weekKey))
      return bad("misiones");
    const strength = Math.min(60, 1 +
      0.35 * Math.max(0, nextM.level - 1) +
      0.12 * Math.max(0, nextM.peakOrcs - 6) +
      0.25 * Math.max(0, nextM.peakRooms - 4));
    const actionTargetCap = {
      enemigos: [8, 32], elite: [5, 20], jefe: [1, 4],
      entrenar: [4, 16], reclutar: [2, 6], construir: [1, 3],
      mejorar: [1, 3], equipar: [1, 3],
    };
    const goldRewardBase = {
      daily: { jefe: 3, elite: 2 },
      weekly: { jefe: 8, elite: 5, enemigos: 3,
        construir: 2, mejorar: 2, reclutar: 1.5 },
    };
    for (const period of ["daily", "weekly"]) {
      const entries = missionEntries(parsed, period);
      const cap = period === "daily" ? 5 : 7;
      if (!entries || entries.length > cap ||
          entries.some((e) => !e))
        return bad("misiones");
      const types = entries.map((e) => e.type);
      if (new Set(types).size !== types.length ||
          new Set(entries.map((e) => e.id)).size !== entries.length)
        return bad("misiones");
      for (const e of entries) {
        const def = MISSION_DEFS[e.type];
        const legacy = LEGACY_MISSION_DEFS[e.id];
        const canonicalId =
          e.id === `${period === "daily" ? "d" : "w"}_${e.type}`;
        if (!def || (!canonicalId && !legacy) ||
            (legacy && legacy[0] !== e.type) ||
            !finiteIn(e.baseline, 0, 1_000_000_000) ||
            !finiteIn(e.target, 1, 10_000_000) ||
            !finiteIn(e.reward, 0, 1_000_000) ||
            !finiteIn(e.goldReward, 0, 1_000))
          return bad("misiones");
        const [baseTarget, growth, weeklyMult, baseReward] = def;
        const weekly = period === "weekly";
        const targetCap = actionTargetCap[e.type]
          ? actionTargetCap[e.type][weekly ? 1 : 0]
          : baseTarget * Math.pow(strength, growth) *
            (weekly ? weeklyMult : 1) * 2 + 10;
        let rewardCap = baseReward *
          Math.pow(strength, 0.55) *
          (weekly ? 2.9 : 1) * 2 + 5;
        const goldBase = goldRewardBase[period][e.type] || 0;
        let goldCap = goldBase
          ? Math.ceil(goldBase * Math.pow(strength, 0.3)) * 2 + 2
          : 0;
        // loop-11: la meta también tiene SUELO de fórmula.
        // Antes target=1 con la recompensa al tope de la
        // fortaleza actual se cobraba haciendo 1 unidad.
        // Producción: suelo = base (x mult. semanal) y la
        // recompensa se ata a la fortaleza que la meta
        // implica, no a la actual (vendido exento del atado:
        // su meta legitima la recorta el almacén). Acción:
        // suelo de su fórmula a fortaleza mínima y atado
        // equivalente en enemigos/elite/entrenar. Los tipos
        // con meta recortable por margen real (reclutar/
        // construir/mejorar/equipar) conservan suelo 1.
        const legacyOnly = legacy && !canonicalId;
        const actionFloor = {
          enemigos: weekly ? 8 : 2, elite: weekly ? 4 : 1,
          jefe: weekly ? 4 : 1, entrenar: weekly ? 4 : 1,
          reclutar: 1, construir: 1, mejorar: 1, equipar: 1,
        };
        const targetFloor = legacyOnly ? legacy[1]
          : actionFloor[e.type] !== undefined
            ? actionFloor[e.type]
            : baseTarget * (weekly ? weeklyMult : 1);
        if (e.target < targetFloor)
          return bad("misiones meta bajo fórmula");
        if (legacyOnly &&
            (e.target !== legacy[1] || e.reward !== legacy[2] ||
              e.goldReward > 0))
          return bad("misiones legacy");
        if (!legacyOnly && growth > 0 && e.type !== "vendido") {
          const implied = Math.max(1, Math.pow(
            e.target / (baseTarget * (weekly ? weeklyMult : 1)),
            1 / growth));
          rewardCap = Math.min(rewardCap, baseReward *
            Math.pow(implied, 0.55) * (weekly ? 2.9 : 1) * 2 + 5);
          if (goldBase)
            goldCap = Math.min(goldCap,
              Math.ceil(goldBase * Math.pow(implied, 0.3)) * 2 + 2);
        }
        const actionFormula = {
          enemigos: [1.5, 0.45], elite: [0.5, 0.25],
          entrenar: [0.6, 0.28],
        }[e.type];
        if (!legacyOnly && actionFormula) {
          const dailyTarget = e.target / (weekly ? weeklyMult : 1);
          const implied = Math.max(1,
            (dailyTarget - actionFormula[0]) / actionFormula[1]);
          rewardCap = Math.min(rewardCap, baseReward *
            Math.pow(implied, 0.55) * (weekly ? 2.9 : 1) * 2 + 5);
          if (goldBase)
            goldCap = Math.min(goldCap,
              Math.ceil(goldBase * Math.pow(implied, 0.3)) * 2 + 2);
        }
        if (e.target > Math.max(targetCap,
              legacyOnly ? legacy[1] : 0) ||
            e.reward > Math.max(rewardCap,
              legacyOnly ? legacy[2] : 0) ||
            e.goldReward > goldCap)
          return bad("misiones recompensa");
        if (e.claimed &&
            missionMetric(nextM, parsed, e.type) - e.baseline <
              e.target - 1e-9)
          return bad("misiones reclamada sin progreso");
      }
    }
  }
  // Baseline primera partida / fresh (v0.460, run-7 #4/#24):
  // sin guardado previo con progreso ya no entra una partida
  // máxima forjada. loop-10: la edad DECLARADA (startedAt)
  // ya no escala nada — la ventana de migración (corte
  // 2026-12-25) cerró y declararse viejo era gratis. Solo
  // escala el tiempo con prueba del servidor: una fila
  // previa (fresh) y su updated_at. Sin fila previa,
  // ageDays=0. Las partidas existentes con fila previa con
  // progreso no pasan por baseline: se respetan tal cual.
  // La restauración v0.244 va exenta.
  const prevProgress = existingRaw ? saveProgress(existingRaw) : null;
  // loop-11: un guardado previo corrupto (saveProgress
  // null) ya no salta baseline ni presupuesto: se trata
  // como primera partida con edad 0. Antes cualquier fila
  // ilegible autorizaba una partida máxima forjada con el
  // presupuesto reseteado.
  if (!opts.schemaOnly && !opts.skipBaseline &&
      (!existingRaw || !prevProgress || prevProgress.fresh)) {
    const prevUpdatedMs = existingRaw && prevProgress &&
        prevProgress.fresh && existingUpdatedAt
      ? Date.parse(existingUpdatedAt) : NaN;
    const ageDays = Number.isFinite(prevUpdatedMs) &&
        prevUpdatedMs <= nowMs
      ? Math.min(30, (nowMs - prevUpdatedMs) / 86_400_000) : 0;
    const caps = [
      [nextM.level, 10 + ageDays, "nivel inicial"],
      [nextM.orcs, 24 + 4 * ageDays, "orcos iniciales"],
      [nextM.roomsEff, 20 + 3 * ageDays, "salas iniciales"],
      [nextM.roomLevelSum, 40 + 6 * ageDays, "niveles de sala iniciales"],
      [nextM.inventoryTotal, 1000 + 500 * ageDays, "inventario inicial"],
      [nextM.upgradesSum, 2000 + 500 * ageDays, "mejoras iniciales"],
      [nextM.equippedUnique, 8 + ageDays, "equippedItemIds inicial"],
      [nextM.builtTypesCount, 12 + ageDays, "builtTypes inicial"],
      [nextM.duplicateUnique, 0, "salas únicas duplicadas"],
      [nextM.orcLevelSum, 200 + 50 * ageDays, "nivel de orcos inicial"],
      [nextM.statsSum, 2000 + 500 * ageDays, "stats iniciales"],
      [nextM.levelPointsCredit,
        levelPointsCreditCap(nextM.level), "crédito inicial"],
      [Number(resources.hierro) || 0, 20000 + 20000 * ageDays, "hierro inicial"],
      [nextM.investedTotal, 20000 + 20000 * ageDays, "invested inicial"],
      [nextM.investedGoldTotal, 200 + 50 * ageDays, "investedGold inicial"],
      [nextM.treasuryIron, 20000 + 20000 * ageDays, "tesorería inicial"],
      [nextM.equippedTotal, 1000 + 500 * ageDays, "equipo inicial"],
      [nextM.equipConservation, 2000 + 1000 * ageDays, "equipo total inicial"],
      [nextM.floorsCleared, 2 + ageDays / 7, "pisos iniciales"],
      [nextM.brokenFloors, 2 + ageDays / 7, "pisos rotos iniciales"],
      [nextM.peakOrcs, 24 + 4 * ageDays, "peakOrcs inicial"],
      [nextM.peakRooms, 20 + 3 * ageDays, "peakRooms inicial"],
      [nextM.peakRoomLevelSum, 40 + 6 * ageDays, "peakRoomLevelSum inicial"],
      [nextM.objectives, Math.min(18, 12 + ageDays), "objetivos iniciales"],
      [nextM.trainPaidTotal, 10_000, "trainPaid inicial"],
      [nextM.prisoners, 10, "prisioneros iniciales"],
      [Number(resources.oro) || 0, 200 + 50 * ageDays, "oro inicial"],
    ];
    for (const r of ["comida", "agua", "energia", "minerales"])
      caps.push([Number(resources[r]) || 0,
        10000 + 5000 * ageDays, `${r} inicial`]);
    for (const [value, cap, label] of caps)
      if (value > cap)
        return bad(label);
    const counterCaps = {
      goldEarned: 100 + 15 * ageDays,
      incidentsWon: 50 + 50 * ageDays,
      elitesWon: 20 + 20 * ageDays,
      bossesWon: 10 + 10 * ageDays,
      soldUnits: 10_000 + 10_000 * ageDays,
      trained: 200 + 200 * ageDays,
      healed: 50_000 + 50_000 * ageDays,
      expeditionsDone: 6 + 6 * ageDays,
      digsDone: 40 + 10 * ageDays,
      floorBossesWon: 2 + ageDays / 7,
    };
    for (const [k, v] of Object.entries(nextM.counters)) {
      if (typeof v !== "number") continue;
      const cap = counterCaps[k] ?? (10000 + 10000 * ageDays);
      if (v > cap)
        return bad(`contador ${k}`);
    }
    for (const [k, v] of Object.entries(nextM.produced)) {
      if (typeof v !== "number") continue;
      const cap = k === "oro" ? 500 + 100 * ageDays
        : 50_000 + 50_000 * ageDays;
      if (v > cap)
        return bad(`produced ${k}`);
    }
    // Baseline fino (loop-10): hp<=max(nivel), xp parcial
    // dentro de su nivel, guía/tier de expedición con su
    // sala presente y misiones sin baseline retroactiva.
    for (const cell of parsed.cells) {
      if (!cell) continue;
      const lvl = Math.max(1, Math.min(5,
        Math.floor(Number(cell.level) || 1)));
      if (cell.hp !== undefined && cell.hp > ROOM_HP[lvl])
        return bad("sala hp");
    }
    for (const orc of parsed.orcs) {
      const lvl = Math.max(1, Math.floor(Number(orc.level) || 1));
      if ((Number(orc.xp) || 0) >
          Math.round(120 * Math.pow(lvl, 1.2)))
        return bad("orco xp");
    }
    for (const exp of parsed.expeditions || []) {
      if ((exp.guideLevel || 0) > roomLevelOf("expedicion") ||
          !roomLevelOf("expedicion"))
        return bad("expeditions guía");
      const gate = { 1: [1, 1, null], 2: [5, 3, "torre"],
        3: [10, 6, "armeria"] }[exp.tier];
      if (gate && (nextM.level < gate[0] ||
          exp.orcIds.some((id) => {
            const o = parsed.orcs.find((x) => x.id === id);
            return !o || (Number(o.level) || 1) < gate[1];
          }) ||
          (gate[2] && !roomLevelOf(gate[2]))))
        return bad("expeditions gate");
    }
    if (!existingRaw && parsed.missions) {
      for (const period of ["daily", "weekly"])
        for (const e of missionEntries(parsed, period) || [])
          if (!e.claimed &&
              e.baseline < missionMetric(nextM, parsed, e.type))
            return bad("misiones baseline retroactiva");
    }
    // loop-11: en baseline el próximo incidente no se
    // aplaza más allá del ritmo del motor (3-7 min).
    if (typeof parsed.nextIncidentAt === "number" &&
        parsed.nextIncidentAt > nowMs + 12 * 60_000)
      return bad("nextIncidentAt inicial");
    if (!existingRaw || !prevProgress)
      return { ok: true, budget: initialBudget(nowMs,
        Number.isFinite(opts.goldAuthPaid)
          ? opts.goldAuthPaid : null,
        goldQueueEff(parsed)) };
    // Con previo fresh se sigue a las monotonicidades de
    // abajo (objetivos/misiones/días no retroceden ni en el
    // arranque) y la ganancia se COBRA del presupuesto del
    // previo (loop-11: ya no se resetea a la base).
  }
  // Delta frente al guardado previo con progreso: se cobra
  // del presupuesto acumulado (loop-9), no de un delta fijo
  // por guardado repetible.
  if (existingRaw && !opts.schemaOnly && !opts.skipBaseline) {
    const prev = prevProgress;
    const next = saveProgress(raw);
    if (prev && next) {
      let prevParsed = null;
      try { prevParsed = JSON.parse(existingRaw); } catch { /* */ }
      const prevM = metrics(prevParsed);
      if (prevM && prevParsed) {
        // Monotonicidades (loop-9): objetivos reclamados,
        // tipos construidos, ítems equipados alguna vez,
        // picos, lastSeen, días/contadores diarios y
        // claimed de misiones por periodo nunca retroceden.
        // loop-12: ganancias de ritmo a cobrar del
        // presupuesto acumulado (ver BUDGET_DEFS).
        const paceGains = [];
        // --- loop-13 (ALTA): evidencia de pago en oro real.
        // El cliente paga TODO gasto con burnGold->spendGold:
        // goldPendingSpent sube el importe entero siempre y,
        // si no quemó on-chain, también goldPendingBurnItem/
        // Upgrade. Al sincronizar, el servidor debita spent
        // (appliedSpent -> ledger.totalSpent) y escala la
        // quema reportada a burnableSpent.
        // oroDrop y delta goldBurnedTotal solos NO prueban
        // nada: ambos se forjan sin debitar (antes boosts,
        // bendición, antena, salud, revives y kits se
        // renovaban gratis declarando la caída).
        // --- loop-19 (ALTA): la subida de cola declarada
        // tampoco prueba pago por sí sola: nadie debita la
        // cola guardada en la partida (gold solo debita el
        // pendingSpent reportado en el body de sync), así
        // que subirla en cada guardado financiaba acciones
        // sin débito alguno, y mantenerla al llegar el
        // débito real contaba el mismo pago dos veces
        // (cola + documento). Ahora la evidencia es:
        //  (1) débito autoritativo nuevo: delta de
        //      totalSpent (opts.goldAuthPaid contra la
        //      marca en _srvBudget) MENOS el escrow de
        //      cola ya acreditado que ese débito salda;
        //  (2) crédito escrow por subida de cola, acotado
        //      al saldo autoritativo del documento gold
        //      (opts.goldAuthBalance): sync debita la cola
        //      contra ese saldo (appliedSpent <= balance),
        //      así que una cola mayor nunca se debitará
        //      entera y no acredita. El escrow vivo se
        //      persiste en _srvBudget.goldEscrow (lo impone
        //      el servidor) y solo baja cuando llega el
        //      débito del documento o la cola se cancela
        //      por reembolso: sin débito no se renueva, y
        //      el débito que lo salda no vuelve a probar.
        // Flujo legítimo intacto: gastar (cola sube),
        // guardar (acción contra escrow <= saldo), sync
        // debita (totalSpent sube, cola baja en el guardado
        // siguiente: escrow saldado, evidencia 0, sin
        // rechazo ni doble conteo). Gastar y sincronizar
        // antes de guardar prueba por el documento (1).
        // Sin saldo conocido (documento ilegible o caller
        // legacy sin opts.goldAuthBalance) el escrow se
        // acota a un crédito fijo pequeño: acotado una
        // vez, nunca renovable sin débito.
        // Límite residual (exige gold.js): el escrow vivo
        // (<= saldo) puede no debitarse nunca si el cliente
        // jamás reporta la cola en sync; cerrar eso exige
        // que gold debite la cola del serverSave o que el
        // sync exija reportarla. Aquí queda acotado al
        // saldo real y consumido una sola vez.
        const num0 = (v) => typeof v === "number" &&
          Number.isFinite(v) ? v : 0;
        const queueDelta = (field) =>
          num0(parsed[field]) - num0(prevParsed[field]);
        const spentDelta = queueDelta("goldPendingSpent");
        const burnDelta = queueDelta("goldPendingBurnItem") +
          queueDelta("goldPendingBurnUpgrade");
        const prevAuthPaid = prevParsed._srvBudget &&
            Number.isFinite(prevParsed._srvBudget.goldAuthPaid)
          ? prevParsed._srvBudget.goldAuthPaid : null;
        const authPaidNow = Number.isFinite(opts.goldAuthPaid)
          ? opts.goldAuthPaid : null;
        const docPaidDelta = authPaidNow !== null &&
            prevAuthPaid !== null
          ? Math.max(0, authPaidNow - prevAuthPaid) : 0;
        const queueEff = goldQueueEff;
        const queueRise = Math.max(0,
          queueEff(parsed) - queueEff(prevParsed));
        const queueFall = Math.max(0,
          queueEff(prevParsed) - queueEff(parsed));
        // Escrow vivo del guardado previo; filas legacy sin
        // goldEscrow: su cola ya acreditó con la fórmula
        // anterior, así que nace debiendo esa cola entera.
        const escrowPrev = prevParsed._srvBudget &&
            Number.isFinite(prevParsed._srvBudget.goldEscrow)
          ? Math.max(0, prevParsed._srvBudget.goldEscrow)
          : queueEff(prevParsed);
        // El débito del documento y la cancelación de cola
        // (sync o reembolso) saldan el mismo escrow: baja
        // por el mayor de ambos, no por la suma.
        const escrowBase = Math.max(0, escrowPrev -
          Math.max(docPaidDelta, queueFall));
        const authBalance = Number.isFinite(opts.goldAuthBalance)
          ? Math.max(0, opts.goldAuthBalance) : null;
        const escrowCap = authBalance !== null
          ? authBalance : 25;
        const escrowGrant = Math.min(queueRise,
          Math.max(0, escrowCap - escrowBase));
        const goldPaid = Math.max(0,
          docPaidDelta - escrowPrev) + escrowGrant;
        const goldEscrowNext = escrowBase + escrowGrant;
        // Acciones con precio fijo pagadas con esa evidencia
        // en este intervalo: la suma no puede superar lo
        // probado (el mismo pago no renueva dos cosas).
        let pricedGoldNeeded = 0;
        // loop-17: exceso de céntimo usado en los chequeos
        // de oro de este intervalo; se suma entre ambos
        // sitios (restitución/colas y precio/investedGold)
        // y se cobra una sola vez del presupuesto acumulado
        // toleranciaOro vía paceGains (un push por clave:
        // dos pushes de la misma clave gastarían el saldo
        // dos veces en el bucle de presupuesto).
        let goldToleranceUsed = 0;
        // --- loop-15 (ALTA): restitución/reembolso atados
        // a cargo previo. Antes la bajada de colas se
        // autorizaba declarando goldPendingRestitution al
        // alza (sin atar y no monotónica: subirla cancelaba
        // el pago de un boost, bajarla después permitía
        // re-encolar el mismo pago en ciclo) o cancelando
        // floorBreak/digs/investedGold declarados en el
        // guardado previo sin cargo que los probara.
        // Ahora: (1) el evento de reembolso R sale de la
        // transición real (demoler 75%, cancelar dig/
        // floorBreak la mitad exacta del motor, robo
        // recuperado al ganar) y acota tanto la bajada de
        // colas como la subida de restitución (la
        // restitución ya no autoriza nada por sí misma, así
        // que bajarla y re-subirla exige un evento nuevo);
        // (2) R se cobra de una base reembolsable consumible
        // en _srvBudget.refundBasis: nace solo de cargos
        // evidenciados (semilla legacy acotada a colas +
        // totalSpent autoritativo, aumentos de base
        // asignados desde goldPaid) y se consume al usarla;
        // (3) crear base reembolsable nueva (dig/floorBreak
        // con goldCost, investedGold, robo) exige su cargo
        // en el intervalo (chequeo final con pricedGold).
        // El reembolso de 3 de terminar entrenamiento y el
        // robo nacido y recuperado en el intervalo solo
        // autorizan restitución, nunca bajada de colas.
        const effInvGold = (room) => {
          if (!room) return 0;
          if (num0(room.investedGold) > 0)
            return num0(room.investedGold);
          if (room.type !== "fundicion") return 0;
          const lvl = Math.max(1, Math.min(5,
            Math.floor(Number(room.level) || 1)));
          return 30 + [10, 15, 25, 40].slice(0, lvl - 1)
            .reduce((a, v) => a + v, 0);
        };
        const pendingRoomsOf = (g) => {
          const byCell = new Map();
          for (const q of [
              ...(Array.isArray(g.pendingFloorRooms)
                ? g.pendingFloorRooms : []),
              ...(g.pendingFloorRoom ? [g.pendingFloorRoom] : [])])
            if (q && Number.isInteger(q.cell) &&
                !byCell.has(q.cell))
              byCell.set(q.cell, q);
          return byCell;
        };
        const digsOf = (g) => new Map(
          (Array.isArray(g.digs) ? g.digs : [])
            .filter((d) => d && Number.isInteger(d.cell))
            .map((d) => [d.cell, d]));
        const refundBasisOf = (g) => {
          let total = 0;
          for (const room of g.cells || [])
            if (room)
              total += Math.floor(effInvGold(room) * 0.75);
          for (const dig of digsOf(g).values())
            total += Math.floor(num0(dig.goldCost) / 2);
          for (const q of pendingRoomsOf(g).values())
            total += Math.floor(num0(q.goldCost) * 0.75);
          if (g.floorBreak)
            total += Math.floor(num0(g.floorBreak.goldCost) / 2);
          if (g.incident)
            total += num0(g.incident.stolenGold);
          return total;
        };
        const prevDigs = digsOf(prevParsed);
        const nextDigs = digsOf(parsed);
        const prevPending = pendingRoomsOf(prevParsed);
        const nextPending = pendingRoomsOf(parsed);
        const incidentsWonGain0 =
          num0(countersObj.incidentsWon) -
          num0(prevM.counters.incidentsWon);
        let refundEvents = 0;
        let basisConversion = 0;
        let grossChargeIncrease = 0;
        for (let i = 0; i < parsed.cells.length; i++) {
          const before = prevParsed.cells?.[i] || null;
          const after = parsed.cells[i] || null;
          if (before && (!after || after.type !== before.type))
            refundEvents +=
              Math.floor(effInvGold(before) * 0.75);
          if (!after) continue;
          if (before && after.type === before.type) {
            grossChargeIncrease += Math.max(0,
              effInvGold(after) - effInvGold(before));
          } else if (prevDigs.has(i) &&
              prevDigs.get(i).type === after.type) {
            const dig = prevDigs.get(i);
            basisConversion += Math.max(0,
              Math.floor(effInvGold(after) * 0.75) -
                Math.floor(num0(dig.goldCost) / 2));
            grossChargeIncrease += Math.max(0,
              effInvGold(after) - num0(dig.goldCost));
          } else if (prevPending.has(i) &&
              prevPending.get(i).type === after.type) {
            const q = prevPending.get(i);
            basisConversion += Math.max(0,
              Math.floor(effInvGold(after) * 0.75) -
                Math.floor(num0(q.goldCost) * 0.75));
            grossChargeIncrease += Math.max(0,
              effInvGold(after) - num0(q.goldCost));
          } else {
            grossChargeIncrease += effInvGold(after);
          }
        }
        // Dig/pending que desaparece sin sala: cancelar
        // devuelve la mitad; si los contadores prueban que
        // completó y se demolió en el mismo intervalo, el
        // reembolso es el de demolición (75%).
        const digsDoneGain = num0(countersObj.digsDone) -
          num0(prevM.counters.digsDone);
        const builtGain = num0(countersObj.built) -
          num0(prevM.counters.built);
        for (const [cell, dig] of prevDigs)
          if (!nextDigs.has(cell) && !parsed.cells[cell] &&
              !nextPending.has(cell)) {
            if (digsDoneGain > 0 || builtGain > 0) {
              refundEvents +=
                Math.floor(num0(dig.goldCost) * 0.75);
              basisConversion += Math.max(0,
                Math.floor(num0(dig.goldCost) * 0.75) -
                  Math.floor(num0(dig.goldCost) / 2));
            } else {
              refundEvents += Math.floor(num0(dig.goldCost) / 2);
            }
          }
        for (const [cell, q] of prevPending)
          if (!nextPending.has(cell) && !parsed.cells[cell] &&
              builtGain > 0)
            refundEvents += Math.floor(num0(q.goldCost) * 0.75);
        for (const [cell, dig] of nextDigs) {
          const before = prevDigs.get(cell);
          grossChargeIncrease += before
            ? Math.max(0, num0(dig.goldCost) -
                num0(before.goldCost))
            : num0(dig.goldCost);
        }
        for (const [cell, q] of nextPending) {
          if (prevPending.has(cell)) {
            grossChargeIncrease += Math.max(0,
              num0(q.goldCost) -
                num0(prevPending.get(cell).goldCost));
          } else if (prevDigs.has(cell)) {
            const dig = prevDigs.get(cell);
            basisConversion += Math.max(0,
              Math.floor(num0(q.goldCost) * 0.75) -
                Math.floor(num0(dig.goldCost) / 2));
            grossChargeIncrease += Math.max(0,
              num0(q.goldCost) - num0(dig.goldCost));
          } else {
            grossChargeIncrease += num0(q.goldCost);
          }
        }
        {
          const prevFb = prevParsed.floorBreak || null;
          const nextFb = parsed.floorBreak || null;
          const nextBroken = new Set(
            Array.isArray(parsed.brokenFloors)
              ? parsed.brokenFloors : []);
          if (prevFb && (!nextFb ||
                nextFb.floor !== prevFb.floor) &&
              !nextBroken.has(prevFb.floor))
            refundEvents +=
              Math.floor(num0(prevFb.goldCost) / 2);
          if (nextFb && (!prevFb ||
                nextFb.floor !== prevFb.floor))
            grossChargeIncrease += num0(nextFb.goldCost);
        }
        const prevStolen = prevParsed.incident
          ? num0(prevParsed.incident.stolenGold) : 0;
        const nextStolen = parsed.incident
          ? num0(parsed.incident.stolenGold) : 0;
        const sameIncident0 = prevParsed.incident &&
          parsed.incident &&
          prevParsed.incident.type === parsed.incident.type &&
          prevParsed.incident.cell === parsed.incident.cell;
        if (sameIncident0) {
          grossChargeIncrease +=
            Math.max(0, nextStolen - prevStolen);
        } else {
          grossChargeIncrease += nextStolen;
          if (prevStolen > 0 && incidentsWonGain0 > 0)
            refundEvents += prevStolen;
        }
        const extraStolenRestitution = incidentsWonGain0 > 0
          ? Math.max(0, 3 * incidentsWonGain0 -
              (sameIncident0 ? 0 : prevStolen)) : 0;
        const nextOrcById0 = new Map(parsed.orcs
          .filter((o) => o && o.id !== undefined)
          .map((o) => [o.id, o]));
        const statSum0 = (o) => [...STAT_IDS].reduce(
          (a, stat) => a + num0(o?.stats?.[stat]), 0);
        const trainRefunds = (prevParsed.orcs || [])
          .filter((o) => o && num0(o.trainPaid) > 0 &&
            num0(o.trainEndsAt) > nowMs)
          .filter((o) => {
            const after = nextOrcById0.get(o.id);
            return after &&
              num0(after.trainEndsAt) !== num0(o.trainEndsAt) &&
              statSum0(after) <= statSum0(o);
          }).length * 3;
        const basisPrevState = refundBasisOf(prevParsed);
        const basisNextState = refundBasisOf(parsed);
        const storedBasis = prevParsed._srvBudget &&
            Number.isFinite(prevParsed._srvBudget.refundBasis)
          ? Math.max(0, prevParsed._srvBudget.refundBasis)
          : null;
        const prevBasis = storedBasis !== null ? storedBasis
          : Math.min(basisPrevState, queueEff(prevParsed) +
              Math.max(prevAuthPaid ?? 0, authPaidNow ?? 0));
        const queueDrop = Math.max(0, -spentDelta, -burnDelta);
        // --- loop-16 (ALTA): wallet sin ledger en el
        // documento gold ya no deja goldAuthPaid en null
        // para siempre (storeSave: documento legible sin
        // ledger = 0; null solo si la lectura falla). Y
        // con null (fallo de lectura o fila legacy) la
        // bajada de colas ya no es libre: queda acotada
        // por el evento de reembolso y la base, igual que
        // la restitución; un débito de sync durante el
        // fallo se reconoce al reintentar con documento.
        // Transición legacy (previo null, ahora conocido):
        // la bajada se explica hasta el totalSpent ya
        // debitado (primer sync que crea el ledger), pero
        // ese acumulado NO entra en goldPaid como
        // evidencia nueva para acciones con precio.
        const docQueueAllowance =
          prevAuthPaid !== null && authPaidNow !== null
            ? docPaidDelta
            : prevAuthPaid === null && authPaidNow !== null
              ? Math.min(queueDrop, authPaidNow) : 0;
        const queueExcess =
          Math.max(0, queueDrop - docQueueAllowance);
        const restitutionRise = Math.max(0,
          queueDelta("goldPendingRestitution"));
        // --- loop-16 (MEDIA): los canales de cobro del
        // reembolso SUMAN, no max(): restitución en
        // efectivo + bajada de colas son dos cobros del
        // mismo evento. Canales sin solape: la restitución
        // es solo su subida (la bajada de burn ya va en
        // queueExcess; contarla en ambos rechazaba la
        // demolición legítima antes de sync). Único
        // solape real del motor: refundGold sube la
        // restitución en (reembolso - burn cancelada) y
        // además cancela spent, así que con parte pagada
        // on-chain (spent previo > burn previo) la misma
        // cantidad aparece en ambos canales sin ser doble
        // cobro; se descuenta solo ese solape acotado.
        const restitutionChannel = Math.max(0,
          restitutionRise - trainRefunds -
            extraStolenRestitution);
        const engineOverlap = Math.min(restitutionChannel,
          queueExcess,
          Math.max(0, num0(prevParsed.goldPendingSpent) -
            num0(prevParsed.goldPendingBurnItem) -
            num0(prevParsed.goldPendingBurnUpgrade)));
        const allowanceUsed = restitutionChannel +
          queueExcess - engineOverlap;
        const paidBasisIncrease = Math.min(
          goldPaid + allowanceUsed,
          Math.max(0, basisNextState - basisPrevState +
            refundEvents - basisConversion));
        const basisAvailable = prevBasis + basisConversion +
          paidBasisIncrease;
        // loop-17: sin tolerancia fija renovable. El exceso
        // sobre la cota más estricta (evento o base) mayor
        // de un céntimo se rechaza como antes; el de
        // céntimo o menos (redondeo round2 del sync) se
        // cobra del presupuesto acumulado toleranciaOro,
        // así pasos de 0,009 ya no drenan las colas ni
        // inflan la restitución guardando en ráfaga. El
        // epsilon de coma flotante es solo 1e-9.
        const allowanceExcess = allowanceUsed -
          Math.min(refundEvents, basisAvailable);
        if (allowanceExcess > 0.01 + 1e-9)
          return bad(restitutionChannel > 0
            ? "restitución sin cargo previo"
            : "colas de oro bajan sin débito");
        if (allowanceExcess > 1e-9)
          goldToleranceUsed += allowanceExcess;
        const refundBasisNext = Math.min(basisNextState,
          Math.max(0, basisAvailable - allowanceUsed));
        const superset = (nextList, prevList) => {
          const set = new Set(Array.isArray(nextList) ? nextList : []);
          return (Array.isArray(prevList) ? prevList : [])
            .every((x) => set.has(x));
        };
        if (!superset(parsed.objectivesClaimed,
              prevParsed.objectivesClaimed))
          return bad("objetivos retroceden");
        if (!superset(countersObj.builtTypes,
              (prevM.counters.builtTypes || [])
                .filter((t) => t !== "ascensor")))
          return bad("builtTypes retrocede");
        if (!superset(parsed.equippedItemIds,
              prevParsed.equippedItemIds))
          return bad("equippedItemIds retrocede");
        // loop-10: omitir un campo que existía no lo resetea.
        // Misiones/diarios/fundicionDay/lastSeen/contadores
        // que desaparecen se rechazan; los contadores (y
        // produced) son monotónicos.
        if (prevParsed.missions && !parsed.missions)
          return bad("misiones desaparecen");
        if (prevParsed.fundicionDay && !parsed.fundicionDay)
          return bad("fundicionDay desaparece");
        if (typeof prevParsed.lastSeen === "number" &&
            typeof parsed.lastSeen !== "number")
          return bad("lastSeen desaparece");
        if (typeof prevParsed.startedAt === "number" &&
            (typeof parsed.startedAt !== "number" ||
              parsed.startedAt < prevParsed.startedAt - 60_000))
          return bad("startedAt retrocede");
        for (const [k, v] of Object.entries(prevM.counters)) {
          if (typeof v !== "number") continue;
          if (typeof countersObj[k] !== "number" ||
              countersObj[k] < v)
            return bad(`contador ${k} retrocede`);
        }
        for (const [k, v] of Object.entries(prevM.produced)) {
          if (typeof v !== "number") continue;
          const nextProduced = countersObj.produced || {};
          if (typeof nextProduced[k] !== "number" ||
              nextProduced[k] < v)
            return bad(`produced ${k} retrocede`);
        }
        // Tombstones monotónicos: quemas entregadas, reclamos
        // de referidos, compras aplicadas, pisos y libro de
        // misiones del periodo vigente nunca se borran.
        if (!superset(parsed.appliedBurnIntentIds,
              prevParsed.appliedBurnIntentIds))
          return bad("appliedBurnIntentIds retrocede");
        if (!superset(parsed.referralClaimIds,
              prevParsed.referralClaimIds))
          return bad("referralClaimIds retrocede");
        if (!superset(
              (parsed.goldPurchaseTxHashes || [])
                .map((h) => String(h).toLowerCase()),
              (prevParsed.goldPurchaseTxHashes || [])
                .map((h) => String(h).toLowerCase())))
          return bad("goldPurchaseTxHashes retrocede");
        // loop-12: superset siempre; la exención al llegar
        // a 500 permitía podar el tombstone y reentregar.
        if (!superset(parsed.socialAppliedIds,
              prevParsed.socialAppliedIds))
          return bad("socialAppliedIds retrocede");
        if (!superset(parsed.floorsCleared,
              prevParsed.floorsCleared) ||
            !superset(parsed.brokenFloors,
              prevParsed.brokenFloors))
          return bad("pisos retroceden");
        if (Array.isArray(prevParsed.missionsClaimedKeys) &&
            parsed.missions) {
          const vigente = prevParsed.missionsClaimedKeys
            .filter((k) => {
              const [period, key] = String(k).split(":");
              if (period === "daily")
                return key >= parsed.missions.dayKey;
              if (period === "weekly")
                return key >= parsed.missions.weekKey;
              return false;
            });
          if (!superset(parsed.missionsClaimedKeys, vigente))
            return bad("missionsClaimedKeys retrocede");
        }
        for (const field of ["referralWelcomeId",
            "referralClaimId"])
          if (prevParsed[field] &&
              parsed[field] !== prevParsed[field])
            return bad(`${field} retrocede`);
        // Migraciones únicas monotónicas: una vez true, nunca
        // vuelve a false (re-dispararía el escalado x3/x5).
        if (prevParsed.orcXpCurve338 === true &&
            parsed.orcXpCurve338 !== true)
          return bad("orcXpCurve338 retrocede");
        if (prevParsed.levelCurve337 === true &&
            parsed.levelCurve337 !== true)
          return bad("levelCurve337 retrocede");
        // levelPointsCredit: solo nace en la transición única
        // a la curva v0.337 y acotado por su fórmula; después
        // ganancia 0 (solo puede bajar).
        {
          const prevCredit = Number(prevParsed.levelPointsCredit) || 0;
          const nextCredit = Number(parsed.levelPointsCredit) || 0;
          const transition = prevParsed.levelCurve337 !== true &&
            parsed.levelCurve337 === true;
          if (transition) {
            if (nextCredit > levelPointsCreditCap(nextM.level))
              return bad("crédito de nivel");
          } else if (nextCredit > prevCredit + 1e-9) {
            return bad("crédito de nivel retrocede");
          }
        }
        // Cooldowns que no se resetean omitiendo/bajando.
        for (const field of ["emergencySalvageAt",
            "playerNameChangedAt"]) {
          if (typeof prevParsed[field] === "number" &&
              (typeof parsed[field] !== "number" ||
                parsed[field] < prevParsed[field]))
            return bad(`${field} retrocede`);
        }
        // loop-13: nombre. El primero es gratis; cambiarlo
        // cuesta 5 de oro real (evidencia de colas/doc) con
        // cooldown de 7 días, también si el changedAt previo
        // era 0/omitido (legacy: antes renombrar era gratis
        // y sin cooldown para siempre). El changedAt nuevo
        // es el instante del cambio: entre el guardado
        // previo y ahora (+5 min de reloj), nunca una fecha
        // vieja que ya nazca con el cooldown cumplido ni
        // avanzar sin cambiar el nombre.
        {
          const prevName = typeof prevParsed.playerName ===
            "string" ? prevParsed.playerName.trim() : "";
          const nextName = typeof parsed.playerName ===
            "string" ? parsed.playerName.trim() : "";
          const prevChangedAt =
            num0(prevParsed.playerNameChangedAt);
          const nextChangedAt =
            num0(parsed.playerNameChangedAt);
          const updNameMs = existingUpdatedAt
            ? Date.parse(existingUpdatedAt) : NaN;
          const changeFloor = Number.isFinite(updNameMs)
            ? updNameMs - 5 * 60_000
            : nowMs - 7 * 86_400_000;
          if (prevName && !nextName)
            return bad("playerName desaparece");
          if (nextName !== prevName) {
            if (!(nextChangedAt >= changeFloor &&
                  nextChangedAt <= nowMs + 5 * 60_000 &&
                  nextChangedAt > prevChangedAt))
              return bad("playerName changedAt incoherente");
            if (prevName) {
              if (prevChangedAt > 0 &&
                  nextChangedAt - prevChangedAt <
                    7 * 86_400_000)
                return bad("playerName cooldown");
              pricedGoldNeeded += 5;
              if (goldPaid < 5)
                return bad("playerName sin pago");
            }
          } else if (nextChangedAt > prevChangedAt &&
              prevName) {
            return bad("playerName changedAt sin cambio");
          }
        }
        if (prevParsed.marketAutoHour &&
            typeof prevParsed.marketAutoHour === "object") {
          const nextHours = parsed.marketAutoHour || {};
          for (const [k, v] of
              Object.entries(prevParsed.marketAutoHour))
            if (typeof nextHours[k] !== "number" ||
                nextHours[k] < v)
              return bad("marketAutoHour retrocede");
        }
        // hp de sala: <= máximo de su nivel, salvo hp legacy
        // ya por encima en el previo (que no puede crecer).
        for (let i = 0; i < parsed.cells.length; i++) {
          const cell = parsed.cells[i];
          if (!cell || cell.hp === undefined) continue;
          const lvl = Math.max(1, Math.min(5,
            Math.floor(Number(cell.level) || 1)));
          const prevHp = prevParsed.cells?.[i]?.hp;
          const cap = Math.max(ROOM_HP[lvl],
            typeof prevHp === "number" ? prevHp : 0);
          if (cell.hp > cap) return bad("sala hp");
        }
        if (nextM.peakOrcs < prevM.peakOrcs ||
            nextM.peakRooms < prevM.peakRooms ||
            nextM.peakRoomLevelSum < prevM.peakRoomLevelSum)
          return bad("picos retroceden");
        if (typeof parsed.lastSeen === "number" &&
            typeof prevParsed.lastSeen === "number" &&
            parsed.lastSeen < prevParsed.lastSeen - 60_000)
          return bad("lastSeen retrocede");
        for (const [dayField, fields] of DAILY_FIELDS) {
          const prevDay = prevParsed[dayField];
          const nextDay = parsed[dayField];
          if (typeof prevDay === "string" &&
              typeof nextDay !== "string")
            return bad(`${dayField} desaparece`);
          for (const [field] of fields)
            if (typeof prevParsed[field] === "number" &&
                typeof parsed[field] !== "number")
              return bad(`${field} desaparece`);
          if (typeof prevDay === "string" &&
              typeof nextDay === "string") {
            // loop-12: bajar el contador exige que el día
            // del servidor haya avanzado respecto al día
            // del cupo previo y que el nuevo día sea hoy.
            // Declarar mañana (ya rechazado en forma) o
            // saltar a un día intermedio reseteaba el cupo
            // sin que pasara un día real. Un previo futuro
            // legacy solo se corrige a hoy sin bajar el
            // contador.
            if (nextDay < prevDay &&
                !(prevDay > todayKey && nextDay === todayKey))
              return bad(`${dayField} retrocede`);
            if (nextDay !== prevDay && nextDay !== todayKey)
              return bad(`${dayField} no es hoy`);
            if (nextDay === prevDay || prevDay >= todayKey)
              for (const [field] of fields)
                if ((Number(parsed[field]) || 0) <
                    (Number(prevParsed[field]) || 0))
                  return bad(`${field} retrocede`);
          } else if (typeof prevDay !== "string") {
            // Sin día previo, un contador con uso no baja al
            // materializar el cupo (el cliente lo da por
            // agotado si había evidencia de uso).
            for (const [field] of fields)
              if ((Number(prevParsed[field]) || 0) > 0 &&
                  (Number(parsed[field]) || 0) <
                    (Number(prevParsed[field]) || 0))
                return bad(`${field} retrocede`);
          }
        }
        if (prevParsed.fundicionDay && parsed.fundicionDay) {
          // (la desaparición ya se rechazó arriba)
          // loop-12: mismo criterio que los demás cupos.
          const prevFd = prevParsed.fundicionDay.day;
          const nextFd = parsed.fundicionDay.day;
          if (nextFd < prevFd &&
              !(prevFd > todayKey && nextFd === todayKey))
            return bad("fundicionDay retrocede");
          if (nextFd !== prevFd && nextFd !== todayKey)
            return bad("fundicionDay no es hoy");
          if ((nextFd === prevFd || prevFd >= todayKey) &&
              (Number(parsed.fundicionDay.produced) || 0) <
                (Number(prevParsed.fundicionDay.produced) || 0))
            return bad("fundicionDay retrocede");
        }
        // Misiones frente al previo: el periodo no retrocede;
        // en el mismo periodo lo reclamado sigue reclamado e
        // intacto, y una entrada nueva (re-tirada) nace con
        // baseline >= métrica anterior (sin progreso
        // retroactivo). Al cambiar de periodo, baseline >=
        // métrica anterior - meta (margen de arranque).
        if (prevParsed.missions && parsed.missions) {
          for (const [period, keyField] of
              [["daily", "dayKey"], ["weekly", "weekKey"]]) {
            const prevKey = prevParsed.missions[keyField];
            const nextKey = parsed.missions[keyField];
            const currentKey = period === "daily"
              ? todayKey : currentWeekKey;
            // loop-12: el periodo nuevo solo existe si el
            // reloj del servidor ya entró en él (la forma ya
            // exige dayKey<=hoy y weekKey lunes vigente o
            // anterior; aquí el salto debe aterrizar en el
            // periodo vigente, no en uno intermedio futuro
            // ni pasado que renueve dos veces). Un previo
            // futuro legacy se corrige al vigente tratando
            // las entradas como del mismo periodo: lo
            // reclamado no se renueva al corregir.
            const futureCorrection = typeof prevKey === "string" &&
              prevKey > currentKey && nextKey === currentKey;
            if (typeof prevKey === "string" &&
                typeof nextKey === "string" &&
                nextKey < prevKey && !futureCorrection)
              return bad("misiones periodo retrocede");
            if (typeof prevKey === "string" &&
                typeof nextKey === "string" &&
                nextKey !== prevKey && !futureCorrection &&
                nextKey !== currentKey)
              return bad("misiones periodo no vigente");
            const prevEntries = missionEntries(prevParsed, period) || [];
            const nextEntries = missionEntries(parsed, period) || [];
            const samePeriod = prevKey === nextKey ||
              futureCorrection;
            // loop-13: re-tirar el set no reclamado en el
            // mismo periodo cuesta 3 (diaria) / 5 (semanal)
            // de oro real. Antes cambiar las entradas era
            // gratis y se re-tiraba hasta la misión fácil.
            // Top-up legítimo exento: solo AÑADE faltantes
            // (set por debajo de 5/7) con las previas intactas.
            if (samePeriod) {
              const entryChanged = (before, after) =>
                !after ||
                after.baseline !== before.baseline ||
                after.target !== before.target ||
                after.reward !== before.reward ||
                after.goldReward !== before.goldReward;
              const replaced = prevEntries.some((before) =>
                !before.claimed && entryChanged(before,
                  nextEntries.find((e) => e.type === before.type)));
              if (replaced) {
                const cost = period === "daily" ? 3 : 5;
                pricedGoldNeeded += cost;
                if (goldPaid < cost)
                  return bad("misiones re-tirada sin pago");
              }
            }
            for (const e of nextEntries) {
              const before = prevEntries.find((p) => p.type === e.type);
              if (samePeriod && before && before.claimed) {
                if (!e.claimed || e.baseline !== before.baseline ||
                    e.target !== before.target ||
                    e.reward !== before.reward ||
                    e.goldReward !== before.goldReward)
                  return bad("misiones claimed retrocede");
              } else if (samePeriod && before && !before.claimed &&
                  e.baseline === before.baseline &&
                  e.target === before.target &&
                  e.reward === before.reward) {
                // Entrada intacta: nada que exigir.
              } else {
                // Sin slack (loop-10): baseline >= métrica del
                // guardado anterior, también al cambiar de
                // periodo o re-tirar.
                const prevMetric =
                  missionMetric(prevM, prevParsed, e.type);
                if (e.baseline < prevMetric)
                  return bad("misiones baseline retroactiva");
              }
            }
            if (samePeriod)
              for (const p of prevEntries)
                if (p.claimed &&
                    !nextEntries.some((e) => e.type === p.type))
                  return bad("misiones claimed desaparece");
          }
        }
        if (!prevParsed.missions && parsed.missions) {
          for (const period of ["daily", "weekly"])
            for (const e of missionEntries(parsed, period) || [])
              if (!e.claimed && e.baseline <
                  missionMetric(prevM, prevParsed, e.type))
                return bad("misiones baseline retroactiva");
        }
        // Trabajos en curso nuevos no nacen retrodatados
        // antes del guardado anterior (expedición/armería
        // ya terminadas al aparecer = botín instantáneo).
        {
          const updMs = existingUpdatedAt
            ? Date.parse(existingUpdatedAt) : NaN;
          if (Number.isFinite(updMs)) {
            const prevExpIds = new Set(
              (prevParsed.expeditions || []).map((e) => e && e.id));
            const prevExpById = new Map(
              (prevParsed.expeditions || [])
                .filter((e) => e && e.id !== undefined)
                .map((e) => [e.id, e]));
            for (const exp of parsed.expeditions || []) {
              const before = prevExpById.get(exp.id);
              if (!before &&
                  exp.startedAt < updMs - 10 * 60_000)
                return bad("expeditions retrodatada");
              // Guía/tier validados al aparecer (loop-10): el
              // guideLevel que manda al resolver no puede
              // superar la sala de expedición presente, y el
              // tier exige nivel de jugador/orcos/sala.
              if (!before ||
                  (exp.guideLevel || 0) > (before.guideLevel || 0)) {
                if ((exp.guideLevel || 0) >
                      roomLevelOf("expedicion") ||
                    !roomLevelOf("expedicion"))
                  return bad("expeditions guía");
                const gate = { 1: [1, 1, null],
                  2: [5, 3, "torre"], 3: [10, 6, "armeria"] }[exp.tier];
                if (gate && (nextM.level < gate[0] ||
                    exp.orcIds.some((id) => {
                      const o = parsed.orcs.find((x) => x.id === id);
                      return !o || (Number(o.level) || 1) < gate[1];
                    }) ||
                    (gate[2] && !roomLevelOf(gate[2]))))
                  return bad("expeditions gate");
              }
            }
            // XP acumulada por orco: ganancia acotada por el
            // tiempo real entre guardados (5 XP/min trabajando
            // + holgura de expedición); la migración x3 única
            // permite escalar la parcial una vez.
            {
              const elapsedMin = Math.max(0,
                (nowMs - updMs) / 60_000);
              const xpGainCap = elapsedMin * 5 + 200;
              const xpTransition =
                prevParsed.orcXpCurve338 !== true &&
                parsed.orcXpCurve338 === true;
              for (const [id, cum] of
                  Object.entries(nextM.orcXpById)) {
                const before = prevM.orcXpById[id];
                if (before === undefined) {
                  if (cum > xpGainCap + 120) return bad("orco xp");
                  // Orco nuevo: su XP inicial también se
                  // cobra (ráfaga 200 del presupuesto).
                  if (cum > 0)
                    paceGains.push([`xp:${id}`, cum,
                      "ritmo de XP"]);
                } else if (cum - before >
                    xpGainCap + (xpTransition ? before * 2 : 0)) {
                  return bad("orco xp");
                } else if (cum > before) {
                  // loop-12: la holgura de 200 ya no se
                  // renueva por guardado; se cobra del
                  // presupuesto xp:<id> con recarga 5/min.
                  paceGains.push([`xp:${id}`,
                    cum - before -
                      (xpTransition ? before * 2 : 0),
                    "ritmo de XP"]);
                }
              }
            }
            if (parsed.armoryJob &&
                (!prevParsed.armoryJob ||
                  prevParsed.armoryJob.startedAt !==
                    parsed.armoryJob.startedAt)) {
              if (parsed.armoryJob.startedAt < updMs - 10 * 60_000)
                return bad("armoryJob retrodatado");
              // loop-12: un job nuevo no nace con avance de
              // antes del guardado anterior (retrodatado
              // 9 min con progressMin 95 y previo de 1 min).
              const elapsedMinJob = Math.max(0,
                (nowMs - updMs) / 60_000);
              if ((Number(parsed.armoryJob.progressMin) || 0) >
                  elapsedMinJob * 10 + 1e-6)
                return bad("armoryJob avance inicial");
            }
          }
        }
        // Avance de fabricación (armería/laboratorio) entre
        // guardados: acotado por tiempo real x velocidad
        // máxima plausible (4 trabajadores muy buenos).
        const updatedMs = existingUpdatedAt
          ? Date.parse(existingUpdatedAt) : NaN;
        const elapsedMs = Number.isFinite(updatedMs)
          ? Math.max(0, nowMs - updatedMs) : 24 * 3_600_000;
        // loop-14: sin holgura fija renovable (+5 por
        // guardado); solo tasa x tiempo real + epsilon.
        const maxProgressGain = elapsedMs / 60_000 * 10 + 1e-6;
        if (prevParsed.armoryJob && parsed.armoryJob &&
            prevParsed.armoryJob.startedAt ===
              parsed.armoryJob.startedAt &&
            (Number(parsed.armoryJob.progressMin) || 0) -
              (Number(prevParsed.armoryJob.progressMin) || 0) >
                maxProgressGain)
          return bad("armoryJob avance");
        if (parsed.labProgressByCell) {
          const prevLab = prevParsed.labProgressByCell || {};
          for (const [cellKey, value] of
              Object.entries(parsed.labProgressByCell)) {
            const before = Number(prevLab[cellKey]);
            if (Number.isFinite(before) &&
                value - before > maxProgressGain &&
                value >= before)
              return bad("lab avance");
          }
        }
        // --- loop-11: timers/recompensas no retrodatables
        // ni omitibles, boosts/defensa/radio/incidente no
        // renovables gratis y omisiones menores monotónicas.
        {
          const numOr0 = (v) =>
            typeof v === "number" && Number.isFinite(v) ? v : 0;
          const prevInv = prevParsed.inventory &&
            typeof prevParsed.inventory === "object"
            ? prevParsed.inventory : {};
          const nextInv = parsed.inventory &&
            typeof parsed.inventory === "object"
            ? parsed.inventory : {};
          // loop-13: oroDrop/goldBurnedGain ya no son
          // evidencia (ver goldPaid arriba): declarar que el
          // oro cayó no debita nada.
          // Boosts: extender la caducidad exige el pago
          // real (poción consumida de la mochila, poción de
          // laboratorio recién producida o su precio en oro
          // descontado). Renovar cada guardado ya no regala
          // +20% producción / +25% defensa permanentes.
          // loop-15: la poción de laboratorio recién
          // producida solo da crédito si hay laboratorio
          // del nivel que desbloquea esa poción (producción
          // nv2+, elixir nv3+) y progreso consumido que la
          // pruebe: progreso previo + avance máximo por
          // tiempo real - progreso nuevo >= tiempo base por
          // poción. Declarar labPotionsToday al alza sin
          // laboratorio/progreso/tiempo ya no renueva el
          // boost; el crédito sigue consumible entre ambos
          // boosts (loop-14) y acotado a lo declarado.
          const labDeclared = parsed.labDay &&
              parsed.labDay === prevParsed.labDay
            ? numOr0(parsed.labPotionsToday) -
              numOr0(prevParsed.labPotionsToday)
            : parsed.labDay === todayKey
              ? numOr0(parsed.labPotionsToday) : 0;
          const labBaseMin = { 1: 1440, 2: 1080, 3: 720,
            4: 540, 5: 360 };
          const labEvidenced = (minLevel) => {
            let potions = 0;
            const prevProgress = prevParsed.labProgressByCell &&
                typeof prevParsed.labProgressByCell === "object"
              ? prevParsed.labProgressByCell : {};
            const nextProgress = parsed.labProgressByCell &&
                typeof parsed.labProgressByCell === "object"
              ? parsed.labProgressByCell : {};
            for (let cell = 0; cell < parsed.cells.length;
                cell++) {
              const rooms = [prevParsed.cells?.[cell],
                parsed.cells[cell]].filter((r) =>
                  r && r.type === "laboratorio" && !r.ruined);
              if (!rooms.length) continue;
              const level = Math.max(...rooms.map((r) =>
                Math.max(1, Math.min(5,
                  Math.floor(Number(r.level) || 1)))));
              if (level < minLevel) continue;
              const available = numOr0(prevProgress[cell]) +
                maxProgressGain - numOr0(nextProgress[cell]);
              potions += Math.floor(
                Math.max(0, available) / labBaseMin[level]);
            }
            return potions;
          };
          let labDeclaredLeft = Math.max(0,
            Math.floor(labDeclared));
          let labPool2 = labEvidenced(2);
          let labPool3 = labEvidenced(3);
          for (const [field, itemId] of [
              ["labBoostUntil", "pocion_produccion"],
              ["guardBoostUntil", "elixir_guardia"]]) {
            const before = numOr0(prevParsed[field]);
            const after = numOr0(parsed[field]);
            if (after > before && after > nowMs &&
                numOr0(prevInv[itemId]) - numOr0(nextInv[itemId]) < 1) {
              const pool = itemId === "elixir_guardia"
                ? labPool3 : labPool2;
              if (labDeclaredLeft >= 1 && pool >= 1) {
                labDeclaredLeft--;
                if (itemId === "elixir_guardia") {
                  labPool3--; labPool2--;
                } else if (labPool2 > labPool3) {
                  labPool2--;
                } else {
                  labPool2--; labPool3--;
                }
              } else {
                pricedGoldNeeded += 5;
                if (goldPaid < 5)
                  return bad(`${field} sin pago`);
              }
            }
          }
          // Bendición del templo: re-lanzarla cuesta 5 de
          // oro quemado; resetear su cooldown sin pagar no.
          if (numOr0(parsed.templeBlessingUntil) >
                numOr0(prevParsed.templeBlessingUntil) &&
              numOr0(parsed.templeBlessingUntil) > nowMs) {
            pricedGoldNeeded += 5;
            if (goldPaid < 5)
              return bad("templeBlessingUntil sin pago");
          }
          // Defensa de clan: el valor real lo impone el
          // servidor desde el documento social al guardar
          // (clampClanDefense en storeSave, antes de esta
          // validación); aquí no se acota el crecimiento
          // porque un clan que crece la sube legítimamente.
          // Incidente (loop-12): el bucle era resolver con
          // nextIncidentAt pasado intacto y reaparecer al
          // guardado siguiente. Al resolver se impone el
          // respiro del motor y lastIncidentAt coherente;
          // aparecer exige que venciera y que pasara el
          // respiro desde el último incidente.
          const prevInc = prevParsed.incident || null;
          const nextInc = parsed.incident || null;
          const incidentsWonGain =
            numOr0(countersObj.incidentsWon) -
            numOr0(prevM.counters.incidentsWon);
          const prevCellGone = prevInc &&
            (!parsed.cells[prevInc.cell] ||
              parsed.cells[prevInc.cell].type !==
                prevParsed.cells?.[prevInc.cell]?.type ||
              parsed.cells[prevInc.cell].ruined);
          const prevIncResolved = prevInc &&
            (incidentsWonGain > 0 ||
              numOr0(prevInc.deadline) <= nowMs + 60_000 ||
              numOr0(prevInc.hp) <= 0 || prevCellGone);
          const sameIncident = prevInc && nextInc &&
            prevInc.type === nextInc.type &&
            numOr0(prevInc.floorBoss) ===
              numOr0(nextInc.floorBoss) &&
            (prevInc.cell === nextInc.cell ||
              // El JEFE se mueve entre las salas que ataca.
              ((prevInc.level || 1) >= 3 &&
                (Array.isArray(prevInc.cells) &&
                  prevInc.cells.includes(nextInc.cell) ||
                  Math.abs((prevInc.cell % 9) -
                    (nextInc.cell % 9)) +
                    Math.abs(Math.floor(prevInc.cell / 9) -
                      Math.floor(nextInc.cell / 9)) === 1)));
          // Con un incidente nuevo ya en curso el plazo
          // pasado es el spawn vencido legítimo; el respiro
          // se impone al resolver sin incidente en curso
          // (o al sustituirlo), que era el bucle.
          const incidentResolvedNow =
            (prevInc && !nextInc && prevIncResolved) ||
            (incidentsWonGain > 0 && !nextInc) ||
            (prevInc && nextInc && !sameIncident &&
              prevIncResolved);
          // nextIncidentAt: ni retrocede (incidente a la
          // carta) ni se aplaza guardado a guardado. Al
          // resolver, el nuevo plazo es >= max(previo,
          // ahora+3 min) con 60 s de margen de reloj; si el
          // previo quedaba a >7 min (jefe de piso que saltó
          // el plazo), el motor reprograma a 3-7 min y eso
          // es lo que se exige, nunca un plazo pasado.
          const prevNextIncident = prevParsed.nextIncidentAt;
          if (typeof prevNextIncident === "number") {
            const after = parsed.nextIncidentAt;
            if (typeof after !== "number")
              return bad("nextIncidentAt retrocede");
            if (incidentResolvedNow) {
              const floor = Math.max(nowMs + 2 * 60_000,
                Math.min(prevNextIncident,
                  nowMs + 8 * 60_000));
              if (after < floor)
                return bad("nextIncidentAt sin respiro");
              // lastIncidentAt coherente: la resolución lo
              // mueve al instante de resolver, posterior al
              // spawn anterior y con el respiro hasta el
              // próximo plazo.
              const lastAfter = numOr0(parsed.lastIncidentAt);
              const lastBefore = numOr0(prevParsed.lastIncidentAt);
              if (lastAfter <= 0 || lastAfter < lastBefore ||
                  (prevInc && lastBefore > 0 &&
                    lastAfter <= lastBefore) ||
                  after < lastAfter + 2 * 60_000)
                return bad("lastIncidentAt incoherente");
            } else {
              if (after < prevNextIncident)
                return bad("nextIncidentAt retrocede");
              if (after !== prevNextIncident &&
                  prevNextIncident > nowMs + 60_000 &&
                  !prevInc)
                return bad("nextIncidentAt aplazado");
            }
            if (after !== prevNextIncident &&
                after > nowMs + 12 * 60_000)
              return bad("nextIncidentAt aplazado");
          } else if (typeof parsed.nextIncidentAt === "number" &&
              parsed.nextIncidentAt > nowMs + 12 * 60_000) {
            return bad("nextIncidentAt aplazado");
          }
          // Aparición: solo si vencía y pasó el respiro
          // desde el último incidente. El jefe de piso
          // salta el plazo solo con evidencia previa (sala
          // pendiente o excavación de esa celda en el
          // guardado anterior), no declarando ambas cosas
          // en el mismo guardado.
          const floorBossEvidence = nextInc &&
            nextInc.floorBoss &&
            ((Array.isArray(prevParsed.pendingFloorRooms) &&
              prevParsed.pendingFloorRooms.some((q) =>
                q && q.cell === nextInc.cell)) ||
              (prevParsed.pendingFloorRoom &&
                prevParsed.pendingFloorRoom.cell ===
                  nextInc.cell) ||
              (Array.isArray(prevParsed.digs) &&
                prevParsed.digs.some((d) =>
                  d && d.cell === nextInc.cell)));
          if (!prevInc && nextInc) {
            if (typeof prevNextIncident === "number" &&
                prevNextIncident > nowMs + 60_000 &&
                !floorBossEvidence)
              return bad("incident no tocaba");
            const lastBefore = numOr0(prevParsed.lastIncidentAt);
            if (lastBefore > 0 && !floorBossEvidence &&
                nowMs + 60_000 < lastBefore + 3 * 60_000)
              return bad("incident sin respiro");
            // El spawn mueve lastIncidentAt a su instante.
            if (lastBefore > 0 &&
                numOr0(parsed.lastIncidentAt) <= lastBefore &&
                !floorBossEvidence)
              return bad("lastIncidentAt incoherente");
          }
          if (prevInc && !nextInc && !prevIncResolved)
            return bad("incident desaparece sin resolver");
          if (prevInc && nextInc) {
            if (sameIncident) {
              if (numOr0(nextInc.hp) > numOr0(prevInc.hp) ||
                  numOr0(nextInc.maxHp) > numOr0(prevInc.maxHp) ||
                  numOr0(nextInc.reward) >
                    numOr0(prevInc.reward) ||
                  numOr0(nextInc.deadline) >
                    numOr0(prevInc.deadline) ||
                  numOr0(nextInc.attack) >
                    numOr0(prevInc.attack))
                return bad("incident se refuerza");
              // loop-12: monotonicidad de subcampos en el
              // mismo incidente. enemyHitAcc baja 1,2 por
              // golpe dado, así que lo monótono es
              // hitCount*1,2+enemyHitAcc; areaDamage por
              // celda no baja ni desaparece; phase solo
              // avanza arriving -> fighting.
              const hitTime = (inc) =>
                numOr0(inc.hitCount) * 1.2 +
                numOr0(inc.enemyHitAcc);
              if ((prevInc.hitCount !== undefined &&
                    numOr0(nextInc.hitCount) <
                      numOr0(prevInc.hitCount)) ||
                  (prevInc.enemyHitAcc !== undefined &&
                    prevInc.hitCount !== undefined &&
                    hitTime(nextInc) < hitTime(prevInc) - 1e-9) ||
                  numOr0(nextInc.hitAcc) <
                    numOr0(prevInc.hitAcc) - 1e-9 ||
                  numOr0(nextInc.stolenGold) <
                    numOr0(prevInc.stolenGold) - 1e-9 ||
                  (prevInc.phase === "fighting" &&
                    nextInc.phase === "arriving") ||
                  (prevInc.combatStartedAt !== undefined &&
                    (nextInc.combatStartedAt === undefined ||
                      numOr0(nextInc.combatStartedAt) <
                        numOr0(prevInc.combatStartedAt))) ||
                  (prevInc.enemyTargetIdx !== undefined &&
                    numOr0(nextInc.enemyTargetIdx) <
                      numOr0(prevInc.enemyTargetIdx)))
                return bad("incident subcampos retroceden");
              const prevArea = prevInc.areaDamage &&
                  typeof prevInc.areaDamage === "object"
                ? prevInc.areaDamage : {};
              const nextArea = nextInc.areaDamage &&
                  typeof nextInc.areaDamage === "object"
                ? nextInc.areaDamage : {};
              for (const [cellKey, value] of
                  Object.entries(prevArea))
                if (numOr0(nextArea[cellKey]) <
                    numOr0(value) - 1e-9)
                  return bad("incident areaDamage retrocede");
              if (prevInc.cell === nextInc.cell &&
                  numOr0(nextInc.roomDamage) <
                    numOr0(prevInc.roomDamage) - 1e-9)
                return bad("incident roomDamage retrocede");
              if (prevInc.cell !== nextInc.cell &&
                  Math.abs(numOr0(nextInc.roomDamage) -
                    numOr0(nextArea[String(nextInc.cell)])) >
                    1e-9)
                return bad("incident roomDamage incoherente");
            } else if (!prevIncResolved ||
                elapsedMs < 2 * 60_000) {
              // Otro incidente exige el anterior resuelto y
              // el respiro mínimo del motor entre spawns.
              return bad("incident se sustituye");
            }
          }
          // Radio: la señal y los candidatos nuevos se pagan
          // con tiempo real de radio (tasa máxima generosa
          // por radio) o con la antena imán consumida.
          {
            const radioRooms = Math.max(
              parsed.cells.filter((r) => r && r.type === "radio")
                .length,
              (prevParsed.cells || [])
                .filter((r) => r && r.type === "radio").length);
            // loop-14: sin +50 fijo por guardado (se
            // renovaba guardando); solo tasa x tiempo real.
            const signalCap = elapsedMs / 1000 * 45 *
              Math.max(1, radioRooms) + 1e-6;
            const prevCands = Array.isArray(prevParsed.candidates)
              ? prevParsed.candidates : [];
            const nextCands = Array.isArray(parsed.candidates)
              ? parsed.candidates : [];
            const prevCandById = new Map(prevCands
              .filter((c) => c && c.id !== undefined)
              .map((c) => [c.id, c]));
            let newCands = 0;
            for (const cand of nextCands) {
              const before = cand && cand.id !== undefined
                ? prevCandById.get(cand.id) : undefined;
              if (!before) { newCands++; continue; }
              if (numOr0(cand.expiresAt) >
                    numOr0(before.expiresAt) ||
                  ["FUE", "AGI", "INT", "CAR", "SUE", "EFI"]
                    .some((st) => numOr0(cand.stats?.[st]) >
                      numOr0(before.stats?.[st])))
                return bad("candidate se refuerza");
            }
            const antenaItems = Math.max(0,
              numOr0(prevInv.antena_imant) -
                numOr0(nextInv.antena_imant));
            const antenaPaid = antenaItems +
              Math.floor(goldPaid / 15);
            const signalNeeded = 900 * newCands +
              numOr0(parsed.radioProgress) -
              numOr0(prevParsed.radioProgress);
            // La parte de antena no cubierta por ítem se
            // cobra de la evidencia (15/antena).
            if (signalNeeded > signalCap + 900 * antenaItems)
              pricedGoldNeeded += 15 * Math.ceil(
                (signalNeeded - signalCap -
                  900 * antenaItems) / 900);
            if (signalNeeded > signalCap + 900 * antenaPaid)
              return bad("radio sin señal");
          }
          // Trabajos en curso: el mismo no se retrodata, no
          // acorta su fin ni salta su avance; uno nuevo no
          // nace empezado antes del guardado anterior.
          const updMs2 = Number.isFinite(updatedMs)
            ? updatedMs : nowMs;
          const prevDigByCell = new Map(
            (Array.isArray(prevParsed.digs) ? prevParsed.digs : [])
              .filter((d) => d).map((d) => [d.cell, d]));
          // loop-12: trabajo nuevo (o reiniciado tras
          // cancelar) nace con startedAt no anterior al
          // guardado previo (margen de reloj) y progreso
          // inicial acotado por el tiempo real desde ese
          // guardado, no desde un startedAt retrodatado.
          const newJobOk = (job) =>
            typeof job.startedAt === "number" &&
            job.startedAt >= updMs2 - 10 * 60_000 &&
            (Number(job.progress) || 0) <=
              elapsedMs / 60_000 * 160 + 1e-6;
          for (const dig of Array.isArray(parsed.digs)
              ? parsed.digs : []) {
            const before = prevDigByCell.get(dig.cell);
            if (before && before.type === dig.type) {
              // loop-18: el mismo dig (misma celda/tipo del
              // guardado del servidor) no baja su coste ni
              // su total: bajarlos (5000/2055 -> 117/213
              // con progreso 214) completaba la excavación
              // sin excavar el resto. El progreso va
              // acotado por el total original y por el
              // ritmo real entre guardados, también si se
              // cambia startedAt para disfrazarlo de nuevo.
              if (numOr0(dig.ironCost) <
                    numOr0(before.ironCost) - 1e-9 ||
                  numOr0(dig.total) <
                    numOr0(before.total) - 1e-9)
                return bad("digs coste retrocede");
              if (numOr0(before.total) > 0 &&
                  numOr0(dig.progress) >
                    numOr0(before.total) + 1)
                return bad("digs progreso sobre total original");
              if (numOr0(dig.progress) - numOr0(before.progress) >
                    elapsedMs / 60_000 * 160 + 1e-6)
                return bad("digs avance");
              if (numOr0(dig.startedAt) !==
                    numOr0(before.startedAt) &&
                  !newJobOk(dig))
                return bad("digs retrodatada");
            } else if (!newJobOk(dig)) {
              return bad("digs retrodatada");
            }
          }
          // loop-18: dig que se convierte en sala (o en
          // pendiente de piso) en el intervalo solo si el
          // progreso previo más el ritmo máximo por el
          // tiempo real alcanza el total original; si no,
          // la sala nació sin excavar el resto.
          {
            const nextDigCells = new Set(
              (Array.isArray(parsed.digs) ? parsed.digs : [])
                .filter((d) => d).map((d) => d.cell));
            for (const [cell, before] of prevDigByCell) {
              if (nextDigCells.has(cell)) continue;
              const room = parsed.cells[cell];
              const pending = nextPending.get(cell);
              const completed = (room &&
                  room.type === before.type) ||
                (pending && pending.type === before.type);
              if (completed && numOr0(before.total) > 0 &&
                  numOr0(before.progress) +
                    elapsedMs / 60_000 * 160 <
                    numOr0(before.total) - 1)
                return bad("digs sala sin excavar");
            }
          }
          if (parsed.floorBreak) {
            const before = prevParsed.floorBreak;
            if (before && before.floor === parsed.floorBreak.floor &&
                numOr0(parsed.floorBreak.startedAt) ===
                  numOr0(before.startedAt)) {
              if (numOr0(parsed.floorBreak.progress) -
                    numOr0(before.progress) >
                    elapsedMs / 60_000 * 160 + 1e-6)
                return bad("floorBreak avance");
            } else if (!newJobOk(parsed.floorBreak)) {
              return bad("floorBreak retrodatado");
            }
          }
          const prevExpById2 = new Map(
            (Array.isArray(prevParsed.expeditions)
              ? prevParsed.expeditions : [])
              .filter((e) => e && e.id !== undefined)
              .map((e) => [e.id, e]));
          for (const exp of Array.isArray(parsed.expeditions)
              ? parsed.expeditions : []) {
            const before = exp && exp.id !== undefined
              ? prevExpById2.get(exp.id) : undefined;
            if (before &&
                (numOr0(exp.startedAt) !== numOr0(before.startedAt) ||
                  numOr0(exp.endsAt) < numOr0(before.endsAt) ||
                  exp.tier !== before.tier ||
                  JSON.stringify([...(exp.orcIds || [])].sort()) !==
                    JSON.stringify(
                      [...(before.orcIds || [])].sort())))
              return bad("expeditions se acorta");
          }
          if (prevParsed.armoryJob && parsed.armoryJob &&
              prevParsed.armoryJob.startedAt ===
                parsed.armoryJob.startedAt &&
              (numOr0(parsed.armoryJob.endsAt) <
                  numOr0(prevParsed.armoryJob.endsAt) ||
                numOr0(parsed.armoryJob.level) >
                  numOr0(prevParsed.armoryJob.level)))
            return bad("armoryJob se acorta");
          // Laboratorio: avance nuevo también acotado y el
          // próximo listo no se retrodata ni se omite.
          const prevLabProgress = prevParsed.labProgressByCell &&
              typeof prevParsed.labProgressByCell === "object"
            ? prevParsed.labProgressByCell : {};
          const nextLabProgress = parsed.labProgressByCell &&
              typeof parsed.labProgressByCell === "object"
            ? parsed.labProgressByCell : {};
          if (parsed.labProgressByCell) {
            for (const [cellKey, value] of
                Object.entries(parsed.labProgressByCell))
              if (value - numOr0(prevLabProgress[cellKey]) >
                  maxProgressGain)
                return bad("lab avance");
          }
          // loop-18: omitir el progreso de una celda que
          // el servidor ya tenía no lo resetea ni crea
          // progreso implícito: el motor convierte un
          // labNextAt legacy sin progreso en hasta el 95%
          // del tiempo base, así que omitir progreso +
          // acortar labNextAt a now+1 min regalaba la
          // poción. Con progreso presente labNextAt es
          // derivado (velocidad del personal) y puede
          // adelantarse; sin progreso, su adelanto frente
          // al previo se cobra del presupuesto adelantoLab
          // y un reloj nuevo sin progreso previo no entra
          // (el cliente moderno siempre emite progreso al
          // tick; el legacy ya traía su labNextAt).
          for (const cellKey of Object.keys(prevLabProgress)) {
            const cell = Number(cellKey);
            if (parsed.cells[cell] &&
                parsed.cells[cell].type === "laboratorio" &&
                typeof nextLabProgress[cellKey] !== "number")
              return bad("lab progreso omitido");
          }
          {
            const prevLabNext = prevParsed.labNextAtByCell &&
                typeof prevParsed.labNextAtByCell === "object"
              ? prevParsed.labNextAtByCell : {};
            const nextLabNext = parsed.labNextAtByCell &&
                typeof parsed.labNextAtByCell === "object"
              ? parsed.labNextAtByCell : {};
            let labAdvance = 0;
            for (const [cellKey, after] of
                Object.entries(nextLabNext)) {
              const cell = Number(cellKey);
              if (!parsed.cells[cell] ||
                  parsed.cells[cell].type !== "laboratorio" ||
                  typeof nextLabProgress[cellKey] === "number")
                continue;
              if (typeof prevLabNext[cellKey] !== "number")
                return bad("labNextAt sin progreso previo");
              labAdvance = Math.max(labAdvance,
                prevLabNext[cellKey] - after);
            }
            const labMissingProgress = parsed.cells.some(
              (r, i) => r && r.type === "laboratorio" &&
                !r.ruined &&
                typeof nextLabProgress[String(i)] !== "number");
            if (typeof parsed.labNextAt === "number" &&
                labMissingProgress) {
              if (typeof prevParsed.labNextAt !== "number")
                return bad("labNextAt sin progreso previo");
              labAdvance = Math.max(labAdvance,
                prevParsed.labNextAt - parsed.labNextAt);
            }
            if (labAdvance > 0)
              paceGains.push(["adelantoLab", labAdvance,
                "adelanto de laboratorio"]);
          }
          if (prevParsed.labNextAtByCell &&
              typeof prevParsed.labNextAtByCell === "object") {
            const nextLabNext = parsed.labNextAtByCell || {};
            for (const [cellKey, before] of
                Object.entries(prevParsed.labNextAtByCell)) {
              const cell = Number(cellKey);
              if (!parsed.cells[cell] ||
                  parsed.cells[cell].type !== "laboratorio")
                continue;
              const after = nextLabNext[cellKey];
              if (typeof after !== "number" ||
                  (after < before && after <= nowMs))
                return bad("labNextAt retrocede");
            }
          }
          // Entrenamiento en curso: su fin no se acorta.
          // loop-13: cerrar antes de vencer una sesión
          // pagada CON ganancia (stat/sesión) es terminarla
          // con oro: 3/sesión de evidencia real. Antes
          // poner trainPaid=0 la terminaba gratis. Cerrar
          // sin ganancia (cancelación/caída/reembolso) y
          // vencer por tiempo siguen libres.
          {
            const prevOrcById = new Map((prevParsed.orcs || [])
              .filter((o) => o && o.id !== undefined)
              .map((o) => [o.id, o]));
            const statSum = (o) => [...STAT_IDS].reduce(
              (a, stat) => a + numOr0(o?.stats?.[stat]), 0);
            let earlyTrainFinishes = 0;
            for (const orc of parsed.orcs) {
              const before = orc && orc.id !== undefined
                ? prevOrcById.get(orc.id) : undefined;
              if (!before) continue;
              if (numOr0(before.trainPaid) > 0 &&
                  numOr0(orc.trainPaid) > 0 &&
                  numOr0(orc.trainEndsAt) <
                    numOr0(before.trainEndsAt))
                return bad("train se acorta");
              const prevEnds = numOr0(before.trainEndsAt);
              const closedEarly =
                numOr0(before.trainPaid) > 0 &&
                prevEnds > nowMs + 5 * 60_000 &&
                numOr0(orc.trainEndsAt) !== prevEnds;
              if (closedEarly) {
                const gained = statSum(orc) > statSum(before) ||
                  numOr0(orc.trainSessions) >
                    numOr0(before.trainSessions) ||
                  numOr0(orc.studySessions) >
                    numOr0(before.studySessions);
                if (gained) earlyTrainFinishes++;
              }
            }
            if (earlyTrainFinishes > 0) {
              pricedGoldNeeded += 3 * earlyTrainFinishes;
              if (goldPaid < 3 * earlyTrainFinishes)
                return bad("train terminar sin pago");
            }
          }
          // --- loop-12: restauración de orcos acotada por
          // tiempo real o pago evidenciado. Salud/felicidad
          // no suben ni fatiga/sueño bajan gratis entre
          // guardados; caído/paciente no se limpian sin
          // poción o recuperación real; cooldowns de orco
          // no se resetean.
          {
            const elapsedMin = elapsedMs / 60_000;
            const consumed = (itemId) => Math.max(0,
              numOr0(prevInv[itemId]) - numOr0(nextInv[itemId]));
            // loop-13: solo oro realmente debitado/encolado
            // para débito prueba la restauración pagada.
            const goldSpent = goldPaid;
            const prevOrcById2 = new Map((prevParsed.orcs || [])
              .filter((o) => o && o.id !== undefined)
              .map((o) => [o.id, o]));
            let healthExcess = 0, happinessExcess = 0;
            let fatigueExcess = 0, sleepExcess = 0, revives = 0;
            for (const orc of parsed.orcs) {
              const before = orc && orc.id !== undefined
                ? prevOrcById2.get(orc.id) : undefined;
              if (!before) continue;
              const maxHp = numOr0(orc.maxHealth) ||
                numOr0(before.maxHealth) || 100;
              // Tasas máximas del motor: hospital ~60/min,
              // felicidad ~6/min con break/taberna/chat,
              // fatiga break en estar nv5 ~6,9/min, sueño
              // dormitorio nv5 4,5/min. loop-14: el exceso
              // sobre la tasa se suma por orco y la holgura
              // de redondeo (+5) se resta UNA vez del total
              // agregado tras el bucle; antes era +5 por
              // orco y guardado (restauración gratis
              // renovable guardando en ráfaga).
              healthExcess += Math.max(0,
                numOr0(orc.health) - numOr0(before.health) -
                  elapsedMin * 60);
              happinessExcess += Math.max(0,
                numOr0(orc.happiness) - numOr0(before.happiness) -
                  elapsedMin * 6);
              fatigueExcess += Math.max(0,
                numOr0(before.fatigue) - numOr0(orc.fatigue) -
                  elapsedMin * 7);
              sleepExcess += Math.max(0,
                numOr0(before.sleepiness) - numOr0(orc.sleepiness) -
                  elapsedMin * 5);
              if (before.down === true && orc.down !== true) {
                revives++;
                // Revive con 15%/30% y luego se cura con
                // tiempo o más pociones (exceso arriba).
                if (numOr0(orc.health) >
                    maxHp * 0.3 + elapsedMin * 60 + 1e-6 +
                      120 * (consumed("pocion_salud") +
                        consumed("pocion_mayor")))
                  return bad("orco revive a plena vida");
              }
              if (before.medical && !orc.medical &&
                  orc.down !== true &&
                  numOr0(orc.health) < maxHp * 0.65 &&
                  elapsedMin < 180) {
                const prevRoom = Number.isInteger(before.room)
                  ? parsed.cells[before.room] : null;
                if (prevRoom && !prevRoom.ruined &&
                    ["enfermeria", "hospital"].includes(prevRoom.type))
                  return bad("orco paciente se limpia gratis");
              }
              // Cooldowns que el motor nunca limpia antes de
              // vencer: bajarlos/omitirlos no los resetea
              // (previo fuera de horizonte = corrección
              // legacy, la forma ya acota el nuevo valor).
              for (const [field, horizon] of [
                  ["autoTrainCooldownUntil", 6 * 3_600_000],
                  ["breakCooldownUntil", 35 * 60_000],
                  ["sleepCooldownUntil", 35 * 60_000]]) {
                const b = before[field];
                if (typeof b === "number" && b > nowMs &&
                    b <= nowMs + horizon + 5 * 60_000 &&
                    (typeof orc[field] !== "number" ||
                      orc[field] < b))
                  return bad(`orco ${field} retrocede`);
              }
              // Embarazo/crianza: no se acortan antes de su
              // fin salvo parto/crecimiento evidenciado por
              // el bebé.
              const babyNow = parsed.nurseryBaby;
              const babyBefore = prevParsed.nurseryBaby;
              if (typeof before.pregnantUntil === "number" &&
                  before.pregnantUntil > nowMs + 5 * 60_000 &&
                  (typeof orc.pregnantUntil !== "number" ||
                    orc.pregnantUntil < before.pregnantUntil) &&
                  !(babyNow && babyNow.motherId === orc.id &&
                    babyNow.born === true))
                return bad("orco pregnantUntil retrocede");
              if (typeof before.caringUntil === "number" &&
                  before.caringUntil > nowMs + 5 * 60_000 &&
                  (typeof orc.caringUntil !== "number" ||
                    orc.caringUntil < before.caringUntil) &&
                  !(babyBefore && babyBefore.motherId === orc.id &&
                    !babyNow &&
                    numOr0(babyBefore.readyAt) <=
                      nowMs + 5 * 60_000))
                return bad("orco caringUntil retrocede");
            }
            // loop-15: la holgura agregada (+5 por
            // magnitud) se cobra del presupuesto acumulado
            // holgura*Orcos (ráfaga 5, recarga 1/día, como
            // el interés de tesorería); antes se renovaba
            // en cada guardado. Solo consume holgura la
            // parte no cubierta por ítems consumidos; la
            // parte pagada con oro va a pricedGoldNeeded.
            const slackCharge = (key, rawExcess, itemPaid,
                goldRate, label, errorLabel) => {
              const excess = rawExcess - itemPaid;
              if (excess <= 0) return null;
              // Exceso dentro de la holgura: la consume.
              // Exceso mayor pagado con oro evidenciado: lo
              // paga el oro (pricedGoldNeeded), sin consumir
              // holgura; esta solo cubre el resto que el oro
              // no alcanza (<=5).
              let slackUsed;
              if (excess <= 5) {
                slackUsed = excess;
              } else {
                const goldCover = goldSpent * goldRate;
                if (excess > goldCover + 5 + 1e-9)
                  return bad(errorLabel);
                slackUsed = Math.max(0,
                  Math.min(5, excess - goldCover));
                pricedGoldNeeded +=
                  (excess - slackUsed) / goldRate;
              }
              if (slackUsed > 0)
                paceGains.push([key, slackUsed, label]);
              return null;
            };
            const festin = consumed("festin_tribu");
            const healthItemPaid =
              consumed("pocion_salud") * 50 +
              consumed("pocion_mayor") * 120 +
              festin * 15 * parsed.orcs.length;
            let slackErr = slackCharge("holguraSaludOrcos",
              healthExcess, healthItemPaid, 30,
              "holgura de salud de orcos",
              "orco salud sin tiempo ni pago");
            if (slackErr) return slackErr;
            // Bendición del templo: +20 (+4/nivel con
            // padre) a toda la tribu al lanzarla.
            const blessingPaid =
              numOr0(parsed.templeBlessingUntil) >
                numOr0(prevParsed.templeBlessingUntil)
              ? 24 * parsed.orcs.length : 0;
            const happinessItemPaid =
              consumed("pocion_alegria") * 30 +
              consumed("pocion_mayor") * 20 +
              festin * 25 * parsed.orcs.length + blessingPaid;
            slackErr = slackCharge("holguraFelicidadOrcos",
              happinessExcess, happinessItemPaid, 10,
              "holgura de felicidad de orcos",
              "orco felicidad sin tiempo ni pago");
            if (slackErr) return slackErr;
            slackErr = slackCharge("holguraFatigaOrcos",
              fatigueExcess, consumed("pocion_vigor") * 50, 17,
              "holgura de fatiga de orcos",
              "orco fatiga sin tiempo ni pago");
            if (slackErr) return slackErr;
            slackErr = slackCharge("holguraSuenoOrcos",
              sleepExcess, consumed("pocion_vigor") * 30, 10,
              "holgura de sueño de orcos",
              "orco sueño sin tiempo ni pago");
            if (slackErr) return slackErr;
            // Revive con oro: 3/revive (REVIVE_GOLD_COST).
            const revivePotions = consumed("pocion_salud") +
              consumed("pocion_mayor");
            if (revives > revivePotions +
                  Math.floor(goldSpent / 3))
              return bad("orco revive sin poción");
            if (revives > revivePotions)
              pricedGoldNeeded += 3 * (revives - revivePotions);
          }
          // --- loop-12: reparación de salas. Sin
          // regeneración pasiva: hp solo sube por mejora
          // (delta de nivel), kit (+80/sala) o reparación/
          // reconstrucción pagada (invested sube el coste).
          // Arruinada -> sana exige evidencia de
          // reconstrucción al mismo nivel.
          {
            const REBUILD_COST = { 1: 50, 2: 100, 3: 175,
              4: 275, 5: 400 };
            const kitItems = Math.max(0,
              numOr0(prevInv.kit_reparacion) -
                numOr0(nextInv.kit_reparacion));
            const kitUsed = kitItems +
              Math.floor(goldPaid / 10);
            // loop-14: cota AGREGADA. Antes la cota era por
            // sala: 1 kit (o 10 de oro) reparaba +80 TODAS
            // las salas. Ahora la suma de hp ganado por kit
            // (descontada la mejora de nivel y las salas
            // reparadas/reconstruidas con invested) no pasa
            // de 80 por kit usado (+1 de redondeo por sala),
            // y la parte no cubierta por kits de mochila se
            // cobra de la evidencia a 10/kit.
            let totalKitHp = 0;
            let kitRooms = 0;
            const effInvested = (room) => {
              if (typeof room?.invested === "number")
                return room.invested;
              const lvl = Math.max(1, Math.min(5,
                Math.floor(Number(room?.level) || 1)));
              let total = Math.round(
                (ROOM_COST[room?.type] || 0) * 1.3);
              for (let i = 1; i < lvl; i++)
                total += Math.round((ROOM_COST[room?.type] || 0) *
                  1.3 * Math.pow(1.9, i - 1));
              return total;
            };
            for (let i = 0; i < parsed.cells.length; i++) {
              const cell = parsed.cells[i];
              const before = prevParsed.cells?.[i];
              if (!cell || !before || cell.type !== before.type)
                continue;
              const lvl = Math.max(1, Math.min(5,
                Math.floor(Number(cell.level) || 1)));
              const prevLvl = Math.max(1, Math.min(5,
                Math.floor(Number(before.level) || 1)));
              if (cell.ruined !== undefined &&
                  typeof cell.ruined !== "boolean")
                return bad("sala ruined");
              if (cell.ruined === true && numOr0(cell.hp) > 0)
                return bad("sala arruinada con hp");
              const investedGain = effInvested(cell) -
                effInvested(before);
              if (before.ruined === true && cell.ruined !== true) {
                if (lvl !== prevLvl ||
                    investedGain < REBUILD_COST[prevLvl] * 0.9)
                  return bad("sala reconstruida sin pago");
                continue;
              }
              const prevHp = typeof before.hp === "number"
                ? before.hp : ROOM_HP[prevLvl];
              const nextHp = typeof cell.hp === "number"
                ? cell.hp : ROOM_HP[lvl];
              const upgradeDelta = Math.max(0,
                ROOM_HP[lvl] - ROOM_HP[prevLvl]);
              const repairCost = Math.max(5, Math.ceil(
                REBUILD_COST[prevLvl] *
                  (1 - prevHp / ROOM_HP[prevLvl])));
              const repairPaid = nextHp >= ROOM_HP[lvl] &&
                investedGain >= repairCost * 0.9;
              if (nextHp - prevHp >
                  upgradeDelta + kitUsed * 80 + 1 &&
                  !repairPaid)
                return bad("sala hp sin pago");
              if (!repairPaid) {
                const kitHp = Math.max(0,
                  nextHp - prevHp - upgradeDelta);
                if (kitHp > 0) {
                  totalKitHp += kitHp;
                  kitRooms++;
                }
              }
            }
            if (totalKitHp > 80 * kitUsed + kitRooms)
              return bad("sala hp sin pago (kit agregado)");
            pricedGoldNeeded += 10 * Math.ceil(
              Math.max(0, totalKitHp - 80 * kitItems) / 80);
          }
          // --- loop-12 (extra): salvamento de emergencia.
          // Al avanzar emergencySalvageAt: cooldown 24 h,
          // reclamo entre guardados y riqueza total
          // coherente con ruina genuina. Umbral conservador
          // (mínimo entre previo y nuevo, con producción
          // plausible en el intervalo) para no bloquear
          // saves legítimos: solo se rechaza riqueza clara
          // en ambos lados del reclamo.
          {
            const prevSalvage = numOr0(prevParsed.emergencySalvageAt);
            const nextSalvage = numOr0(parsed.emergencySalvageAt);
            if (nextSalvage > prevSalvage) {
              const updSalvage = Number.isFinite(updatedMs)
                ? updatedMs : nowMs;
              if ((prevSalvage > 0 &&
                    nextSalvage - prevSalvage <
                      24 * 3_600_000 - 5 * 60_000) ||
                  nextSalvage < updSalvage - 5 * 60_000)
                return bad("emergencySalvage cooldown");
              // loop-13: los prisioneros valen su precio de
              // venta (80+20/nivel prisión, 40 sin prisión;
              // sin policías, conservador) y el oro de
              // fundición pendiente de reclamar es riqueza:
              // esconder la ruina ahí tampoco cuela.
              const prisonerValue = (g) => {
                const lvl = Math.max(0, ...(g.cells || [])
                  .filter((r) => r && r.type === "prision")
                  .map((r) => Math.min(5,
                    Math.floor(Number(r.level) || 1))));
                const price = lvl > 0 ? 80 + 20 * lvl : 40;
                return Math.max(0, Number(g.prisoners) || 0) *
                  price;
              };
              const ironWealth = (g, m) =>
                (Number(g.resources?.hierro) || 0) +
                m.treasuryIron + prisonerValue(g);
              const goldWealth = (g, m) =>
                (Number(g.resources?.oro) || 0) +
                m.inventoryTotal + m.equippedTotal +
                Math.max(0, Number(g.goldPendingSmelteryMint) || 0);
              const elapsedMinSalvage = elapsedMs / 60_000;
              // loop-16 (BAJA): la holgura por tiempo tiene
              // tope absoluto. Sin tope, esperar entre
              // guardados inflaba el umbral sin límite
              // (30 días: hierro 2,6 M, oro 1.530) y un
              // jugador rico reclamaba el salvamento sin
              // estar en ruina. Al menos un lado del
              // reclamo debe estar bajo el umbral fijo
              // acotado (hierro 2.000, oro 80); la ruina
              // genuina del motor (<50 / <5) pasa siempre.
              const ironCap = Math.min(
                500 + elapsedMinSalvage * 60, 2_000);
              const goldCap = Math.min(
                30 + elapsedMs / 86_400_000 * 50, 80);
              if (Math.min(ironWealth(prevParsed, prevM),
                    ironWealth(parsed, nextM)) > ironCap ||
                  Math.min(goldWealth(prevParsed, prevM),
                    goldWealth(parsed, nextM)) > goldCap)
                return bad("emergencySalvage sin ruina");
            }
          }
          // Bebé/romance (loop-12): no nacen listos, no se
          // aceleran y el romance nuevo fin futuro coherente.
          if (parsed.nurseryBaby) {
            const baby = parsed.nurseryBaby;
            if (prevParsed.nurseryBaby) {
              const before = prevParsed.nurseryBaby;
              if (Math.abs(numOr0(baby.readyAt) -
                    numOr0(before.readyAt)) > 60_000 ||
                  Math.abs(numOr0(baby.bornAt) -
                    numOr0(before.bornAt)) > 60_000 ||
                  baby.motherId !== before.motherId ||
                  Object.entries(baby.stats || {}).some(
                    ([stat, v]) =>
                      numOr0(v) > numOr0(before.stats?.[stat])))
                return bad("nurseryBaby se acelera");
              // loop-18: el -60 s por guardado ya no se
              // renueva; el adelanto (máx. de readyAt/
              // bornAt, mismo desplazamiento de reloj) se
              // cobra del presupuesto adelantoBebe.
              const babyAdvance = Math.max(
                numOr0(before.readyAt) - numOr0(baby.readyAt),
                numOr0(before.bornAt) - numOr0(baby.bornAt));
              if (babyAdvance > 0)
                paceGains.push(["adelantoBebe", babyAdvance,
                  "adelanto de bebé"]);
            } else {
              // Concepción entre guardados: readyAt a la
              // duración real mínima (42 min con guardería
              // nv5 y niñeras) desde el guardado anterior,
              // madre con pregnant/caring coherentes y sin
              // cooldown de romance/guardería vigente.
              const updBaby = Number.isFinite(updatedMs)
                ? updatedMs : nowMs;
              const mother = parsed.orcs.find(
                (o) => o && o.id === baby.motherId);
              if (numOr0(baby.readyAt) <
                    updBaby + 37 * 60_000 ||
                  numOr0(baby.bornAt) < updBaby + 16 * 60_000 ||
                  !mother ||
                  Math.abs(numOr0(mother.pregnantUntil) -
                    numOr0(baby.bornAt)) > 60_000 ||
                  Math.abs(numOr0(mother.caringUntil) -
                    numOr0(baby.readyAt)) > 60_000 ||
                  (typeof prevParsed.nextRomanceAt === "number" &&
                    prevParsed.nextRomanceAt > nowMs + 5 * 60_000 &&
                    !prevParsed.romance) ||
                  (typeof prevParsed.nurseryReadyAt === "number" &&
                    prevParsed.nurseryReadyAt > nowMs + 5 * 60_000))
                return bad("nurseryBaby sin romance");
            }
          }
          if (parsed.romance && prevParsed.romance) {
            const r = parsed.romance, before = prevParsed.romance;
            if (r.motherId !== before.motherId ||
                r.fatherId !== before.fatherId)
              return bad("romance cambia de pareja");
            if (r.stage === before.stage &&
                Math.abs(numOr0(r.stageEndsAt) -
                  numOr0(before.stageEndsAt)) > 60_000)
              return bad("romance se acelera");
            // loop-18: el -60 s por guardado ya no se
            // renueva (120 guardados/min = 2 h por minuto
            // real); el adelanto en la misma etapa se
            // cobra del presupuesto adelantoRomance.
            if (r.stage === before.stage &&
                numOr0(before.stageEndsAt) >
                  numOr0(r.stageEndsAt))
              paceGains.push(["adelantoRomance",
                numOr0(before.stageEndsAt) -
                  numOr0(r.stageEndsAt),
                "adelanto de romance"]);
            if (before.stage === "bedroom" &&
                r.stage === "flirting")
              return bad("romance retrocede");
            if (before.stage === "flirting" &&
                r.stage === "bedroom" &&
                numOr0(r.stageEndsAt) <
                  numOr0(before.stageEndsAt) + 5 * 60_000)
              return bad("romance se acelera");
          } else if (parsed.romance && !prevParsed.romance) {
            const r = parsed.romance;
            const updRomance = Number.isFinite(updatedMs)
              ? updatedMs : nowMs;
            // Romance nuevo: coqueteo primero (salvo tiempo
            // real para completarlo), fin futuro coherente
            // con su duración y sin cooldown vigente.
            if ((r.stage === "bedroom" &&
                  elapsedMs < 5 * 60_000) ||
                numOr0(r.stageEndsAt) < updRomance + 60_000 ||
                (typeof prevParsed.nextRomanceAt === "number" &&
                  prevParsed.nextRomanceAt > nowMs + 5 * 60_000) ||
                !parsed.cells.some((c) =>
                  c && c.type === "dormitorio" && !c.ruined) ||
                !parsed.cells.some((c) =>
                  c && c.type === "guarderia" && !c.ruined))
              return bad("romance nuevo incoherente");
          } else if (!parsed.romance && prevParsed.romance) {
            // Al terminar, el próximo romance va a 3-9 h;
            // limpiar el romance no reabre la tirada.
            const updRomance = Number.isFinite(updatedMs)
              ? updatedMs : nowMs;
            if (numOr0(parsed.nextRomanceAt) <
                updRomance + 150 * 60_000)
              return bad("romance cooldown reseteado");
          }
          // Cooldowns menores: omitirlos o bajarlos no los
          // resetea (mayordomo, templo, prisión, romance,
          // chat, jefe de piso).
          for (const [field, stillApplies] of [
              ["nextTempleVisitAt",
                parsed.cells.some((r) => r && r.type === "templo")],
              ["prisonEscapeCheckAt",
                numOr0(parsed.prisoners) > 0],
              ["nextRomanceAt", !parsed.romance],
              ["nextChatAt", true],
              ["floorBossCooldownUntil",
                !(prevInc && prevInc.floorBoss && !nextInc) &&
                numOr0(countersObj.floorBossesWon) <=
                  numOr0(prevM.counters.floorBossesWon)],
            ]) {
            const before = prevParsed[field];
            if (typeof before === "number" && before > nowMs &&
                stillApplies &&
                (typeof parsed[field] !== "number" ||
                  parsed[field] < before))
              return bad(`${field} retrocede`);
          }
          if (prevParsed.butler &&
              typeof prevParsed.butler === "object") {
            const before = prevParsed.butler;
            const after = parsed.butler;
            if (!after || typeof after !== "object")
              return bad("butler desaparece");
            if (typeof after.day === "string" &&
                after.day > todayKey)
              return bad("butler día futuro");
            if (typeof before.day === "string" &&
                (typeof after.day !== "string" ||
                  (after.day < before.day &&
                    !(before.day > todayKey &&
                      after.day === todayKey)) ||
                  (after.day !== before.day &&
                    after.day !== todayKey) ||
                  ((after.day === before.day ||
                    before.day >= todayKey) &&
                    numOr0(after.goldPaidToday) <
                      numOr0(before.goldPaidToday))))
              return bad("butler día retrocede");
            if (numOr0(after.lastRunAt) < numOr0(before.lastRunAt))
              return bad("butler retrocede");
          }
          // loop-18: timers/cooldowns de orco no se
          // borran ni se acortan gratis (stun/dot/drunk/
          // break/arrives a 0) ni nextIdleAiAt/
          // nurseryReadyAt retroceden: el tiempo restante
          // saltado frente al previo se cobra de
          // presupuestos acumulados. La expiración natural
          // (previo ya vencido) es libre, y el motor limpia
          // legítimamente al caer/ir a enfermería (down/
          // medical) y el break al reasignar de sala,
          // dormir, defender, entrenar o expedición.
          {
            const prevOrcByIdT = new Map((prevParsed.orcs || [])
              .filter((o) => o && o.id !== undefined)
              .map((o) => [o.id, o]));
            let timerAdvance = 0;
            for (const orc of parsed.orcs) {
              const before = orc && orc.id !== undefined
                ? prevOrcByIdT.get(orc.id) : undefined;
              if (!before) continue;
              if (orc.down === true || orc.medical) continue;
              for (const [field, horizon] of [
                  ["stunUntil", 60_000],
                  ["dotUntil", 2 * 60_000],
                  ["drunkUntil", 60_000],
                  ["breakUntil", 30 * 60_000],
                  ["arrivesAt", 2 * 60_000]]) {
                const b = before[field];
                if (typeof b !== "number" || b <= nowMs ||
                    b > nowMs + horizon + 5 * 60_000)
                  continue;
                if (field === "breakUntil" &&
                    (orc.room !== before.room || orc.sleeping ||
                      orc.defending ||
                      orc.expeditionId != null ||
                      numOr0(orc.trainPaid) > 0))
                  continue;
                const after = typeof orc[field] === "number"
                  ? orc[field] : 0;
                if (after < b)
                  timerAdvance += b - Math.max(after, nowMs);
              }
            }
            const prevIdle = prevParsed.nextIdleAiAt;
            if (typeof prevIdle === "number" &&
                prevIdle > nowMs &&
                prevIdle <= nowMs + 60_000) {
              const afterIdle =
                typeof parsed.nextIdleAiAt === "number"
                  ? parsed.nextIdleAiAt : 0;
              if (afterIdle < prevIdle)
                timerAdvance +=
                  prevIdle - Math.max(afterIdle, nowMs);
            }
            if (timerAdvance > 0)
              paceGains.push(["adelantoTimersOrcos",
                timerAdvance, "adelanto de timers de orco"]);
            const prevNursery = prevParsed.nurseryReadyAt;
            if (typeof prevNursery === "number" &&
                prevNursery > nowMs) {
              const afterNursery =
                typeof parsed.nurseryReadyAt === "number"
                  ? parsed.nurseryReadyAt : 0;
              if (afterNursery < prevNursery)
                paceGains.push(["adelantoGuarderia",
                  prevNursery - Math.max(afterNursery, nowMs),
                  "adelanto de guardería"]);
            }
          }
          // Marcas menores monotónicas: nivel, ids, totales
          // de oro, bienvenida aplicada y diario.
          if (typeof prevParsed.levelFloor === "number" &&
              (typeof parsed.levelFloor !== "number" ||
                parsed.levelFloor < prevParsed.levelFloor))
            return bad("nivel retrocede");
          for (const field of ["nextOrcId",
              "referralWelcomeApplied", "goldJournalSeq",
              "goldGeneratedTotal", "goldBurnedTotal",
              "goldSmelteryMintedTotal"])
            if (numOr0(prevParsed[field]) > 0 &&
                numOr0(parsed[field]) < numOr0(prevParsed[field]))
              return bad(`${field} retrocede`);
          // --- loop-11 (addendum servidor): omisión de
          // campos que newGame siempre emite. Si el save
          // anterior los traía, omitirlos en un POST
          // directo se rechaza (reclamo/cupo/libro no se
          // resetean borrando la clave; null sigue siendo
          // el valor emitido para los anulables).
          const ALWAYS_EMITTED = [
            "peakOrcs", "peakRooms", "peakRoomLevelSum",
            "equippedItemIds", "emergencySalvageAt",
            "appliedBurnIntentIds", "missionsClaimedKeys",
            "referralClaimIds", "goldPurchaseTxHashes",
            "socialAppliedIds", "socialDeliveryConsumed",
            "goldPendingEarned", "goldPendingSpent",
            "goldPendingBurnItem", "goldPendingBurnUpgrade",
            "goldPendingConsumptionUpkeep",
            "goldPendingConsumptionSteal",
            "goldPendingRestitution", "goldPendingSmelteryMint",
            "goldBurnedTotal", "goldSmelteryMintedTotal",
            "goldGeneratedTotal", "treasuryIron",
            "treasuryIronAcc", "prisoners", "armoryJob",
            "nurseryBaby", "romance", "pendingFloorRooms",
            "pendingFloorRoom", "labProgressByCell",
            "labNextAtByCell", "armoryDay", "armoryCraftsToday",
            "labDay", "labPotionsToday", "patrolDay",
            "patrolLootToday", "expeditionDay",
            "expeditionsToday", "prisonerDay",
            "prisonersCapturedToday", "prisonersSoldToday",
            "treasuryDay", "treasuryPaidToday",
            "treasuryIronDay", "treasuryIronPaidToday",
            "fundicionDay", "ironLedger", "ironProdAcc",
            "ironUseAcc", "ironLedgerTotal", "lastIncidentAt",
            "incident", "nextIncidentAt", "radioProgress",
            "candidates", "digs", "expeditions",
            "floorsCleared", "brokenFloors", "floorBreak",
            "nextOrcId", "goldJournal", "goldJournalSeq",
            "objectivesClaimed", "inventory", "upgrades",
          ];
          for (const field of ALWAYS_EMITTED)
            if (Object.prototype.hasOwnProperty.call(
                  prevParsed, field) &&
                !Object.prototype.hasOwnProperty.call(
                  parsed, field))
              return bad(`${field} desaparece`);
          // Cupo diario: aunque el previo (legacy/directo)
          // ya omitiera día/contador, si había uso real del
          // cupo, seguir omitiéndolo no lo resetea: el
          // cliente honesto materializa cupo agotado.
          const quotaUsePrev = [
            ["armoryDay", "armoryCraftsToday",
              Boolean(prevParsed.armoryJob)],
            ["labDay", "labPotionsToday",
              Boolean(prevParsed.labProgressByCell &&
                Object.keys(prevParsed.labProgressByCell).length)],
            ["patrolDay", "patrolLootToday", false],
            ["expeditionDay", "expeditionsToday",
              (Number(prevM.counters.expeditionsDone) || 0) > 0 ||
                (Array.isArray(prevParsed.expeditions) &&
                  prevParsed.expeditions.length > 0)],
            ["prisonerDay", "prisonersCapturedToday",
              numOr0(prevParsed.prisoners) > 0],
            ["prisonerDay", "prisonersSoldToday",
              numOr0(prevParsed.prisoners) > 0],
            ["treasuryDay", "treasuryPaidToday",
              numOr0(prevParsed.treasuryAcc) > 0],
            ["treasuryIronDay", "treasuryIronPaidToday",
              numOr0(prevParsed.treasuryIron) > 0 ||
                numOr0(prevParsed.treasuryIronAcc) > 0],
          ];
          for (const [dayField, countField, used] of quotaUsePrev)
            if ((used || numOr0(prevParsed[countField]) > 0) &&
                (typeof parsed[dayField] !== "string" ||
                  typeof parsed[countField] !== "number"))
              return bad(`${countField} omitido con uso previo`);
          if ((numOr0(prevParsed.goldSmelteryMintedTotal) > 0 ||
                numOr0(prevParsed.goldPendingSmelteryMint) > 0 ||
                numOr0(prevParsed.fundicionDay?.produced) > 0) &&
              !parsed.fundicionDay)
            return bad("fundicionDay omitido con uso previo");
          // goldGeneratedTotal: delta atado a los contadores
          // que lo generan y al tiempo entre saves. Omitirlo
          // en el previo no lo pone a cero: arranca en lo ya
          // generado según producción/ganado (como el
          // cliente al materializar).
          {
            const prevGenerated = typeof prevParsed
                  .goldGeneratedTotal === "number"
              ? prevParsed.goldGeneratedTotal
              : Math.max(
                  Number(prevM.produced.hierro) || 0,
                  Number(prevM.counters.goldEarned) || 0);
            const nextGenerated = typeof parsed
                  .goldGeneratedTotal === "number"
              ? parsed.goldGeneratedTotal : prevGenerated;
            const counterDelta = (obj, prevObj, k) =>
              Math.max(0, (Number(obj[k]) || 0) -
                (Number(prevObj[k]) || 0));
            const generatedAllowance =
              counterDelta(nextM.produced, prevM.produced,
                "hierro") +
              counterDelta(nextM.counters, prevM.counters,
                "goldEarned") +
              counterDelta(nextM.counters, prevM.counters,
                "soldUnits") * 5 +
              counterDelta(nextM.counters, prevM.counters,
                "incidentsWon") * 400 +
              Math.max(0, nextM.objectives - prevM.objectives) *
                500 +
              elapsedMs / 86_400_000 * 3_000;
            // loop-18: fuera el +100 fijo renovable por
            // guardado; el exceso sobre contadores+tiempo
            // se cobra del presupuesto generadoOro
            // (ráfaga 100, recarga 10/día).
            if (nextGenerated - prevGenerated >
                generatedAllowance)
              paceGains.push(["generadoOro",
                nextGenerated - prevGenerated -
                  generatedAllowance,
                "goldGeneratedTotal"]);
            if (nextGenerated < prevGenerated)
              return bad("goldGeneratedTotal retrocede");
          }
          // Ritmo de incidentes: un ciclo completo tarda
          // >=3 min de respiro más la pelea; ganar más de
          // uno por cada 3 min entre saves (con holgura de
          // 2 por el que ya estaba en curso y el offline
          // asentado al volver) es forjado. Élites/jefes
          // son subconjunto de incidentsWon.
          {
            const wonGain = numOr0(countersObj.incidentsWon) -
              numOr0(prevM.counters.incidentsWon);
            if (wonGain > elapsedMs / 180_000 + 2)
              return bad("incidentsWon ritmo");
            // loop-12: la holgura de 2 se cobra del
            // presupuesto acumulado ritmoIncidentes
            // (ráfaga 2, recarga 1/3 min); +2 en cada
            // guardado de 1 s ya no se renueva.
            if (wonGain > 0)
              paceGains.push(["ritmoIncidentes", wonGain,
                "ritmo de incidentes"]);
            if (numOr0(countersObj.elitesWon) -
                  numOr0(prevM.counters.elitesWon) >
                Math.max(0, wonGain) ||
                numOr0(countersObj.bossesWon) -
                  numOr0(prevM.counters.bossesWon) >
                Math.max(0, wonGain))
              return bad("elitesWon/bossesWon ritmo");
            if (typeof prevParsed.lastIncidentAt === "number" &&
                numOr0(parsed.lastIncidentAt) <
                  prevParsed.lastIncidentAt)
              return bad("lastIncidentAt retrocede");
            if (!parsed.incident &&
                numOr0(parsed.lastIncidentAt) > 0 &&
                typeof parsed.nextIncidentAt === "number" &&
                parsed.nextIncidentAt <
                  numOr0(parsed.lastIncidentAt) + 3 * 60_000 &&
                parsed.nextIncidentAt !==
                  prevParsed.nextIncidentAt)
              return bad("nextIncidentAt antes de lastIncidentAt+3m");
          }
          // Ritmo de reclamos de misión: claves nuevas del
          // libro acotadas por periodo (5+7 por día/semana
          // que pase entre saves, con el set completo de
          // holgura inicial).
          {
            const prevKeys = new Set(Array.isArray(
              prevParsed.missionsClaimedKeys)
              ? prevParsed.missionsClaimedKeys : []);
            const newKeys = (Array.isArray(
              parsed.missionsClaimedKeys)
              ? parsed.missionsClaimedKeys : [])
              .filter((k) => !prevKeys.has(k)).length;
            if (newKeys > 12 + elapsedMs / 86_400_000 * 12)
              return bad("missionsClaimedKeys ritmo");
            if (newKeys > 0)
              paceGains.push(["ritmoMisiones", newKeys,
                "ritmo de misiones"]);
          }
          // Armería empezada hoy cuenta en el cupo de hoy;
          // un job de hoy con cupo a cero no se pagó.
          if (parsed.armoryJob &&
              typeof parsed.armoryJob.startedAt === "number") {
            const todayKey = new Date(nowMs)
              .toISOString().slice(0, 10);
            const startedKey = new Date(
              parsed.armoryJob.startedAt).toISOString()
              .slice(0, 10);
            if (startedKey === todayKey &&
                parsed.armoryDay === todayKey &&
                numOr0(parsed.armoryCraftsToday) < 1)
              return bad("armoryJob sin contar en cupo");
          }
        }
        // loop-13: interés de tesorería plausible por
        // tiempo real. Generado = delta acumulador + delta
        // pagado hoy (al cambiar de día, lo pagado del día
        // nuevo). Tasas del motor: oro saldo*0,000005/min*
        // nivel (tope 1/día), hierro depositado*0,001*nivel
        // /día. Base conservadora: máximo saldo visto en
        // ambos guardados (hierro total, depositar retira
        // del suelto) x2; forjar el acumulador a 0,999999
        // en un minuto ya no convierte 1 oro / 1 hierro al
        // tick siguiente. loop-14: fuera el umbral de 0,25
        // y la holgura fija por guardado (pasos de 0,25
        // renovables convertían interés forjado); el exceso
        // sobre la cota por tasa se cobra del presupuesto
        // acumulado interes*Tesoreria (holgura única).
        {
          const tesLevel = Math.max(
            roomLevelOf("tesoreria"),
            Math.max(0, ...(prevParsed.cells || [])
              .filter((r) => r && r.type === "tesoreria")
              .map((r) => Math.min(5,
                Math.floor(Number(r.level) || 1)))));
          const generated = (accField, dayField, paidField) => {
            const sameDay = prevParsed[dayField] &&
              prevParsed[dayField] === parsed[dayField];
            const paidDelta = sameDay
              ? num0(parsed[paidField]) -
                num0(prevParsed[paidField])
              : num0(parsed[paidField]);
            return num0(parsed[accField]) -
              num0(prevParsed[accField]) + paidDelta;
          };
          const elapsedDaysT = elapsedMs / 86_400_000;
          if (tesLevel > 0 || num0(parsed.treasuryAcc) > 0 ||
              num0(parsed.treasuryIronAcc) > 0) {
            // loop-18: ggoldBalance declarado ya no infla
            // la cota de interés: en el cliente legítimo
            // es idéntico a resources.oro (saldo
            // unificado) y su ganancia ya va presupuestada
            // como "oro"; un ggoldBalance sin saldo detrás
            // no suma base de interés.
            const goldBase = Math.max(
              num0(prevM.resources.oro), num0(resources.oro));
            const goldGen = generated("treasuryAcc",
              "treasuryDay", "treasuryPaidToday");
            const goldBound = goldBase * 0.000005 *
              tesLevel * (elapsedMs / 60_000) * 2;
            if (goldGen > goldBound + 1e-9)
              paceGains.push(["interesOroTesoreria",
                goldGen - goldBound, "interés de tesorería"]);
            const ironBase = Math.max(
              num0(prevM.resources.hierro) + prevM.treasuryIron,
              num0(resources.hierro) + nextM.treasuryIron);
            const ironGen = generated("treasuryIronAcc",
              "treasuryIronDay", "treasuryIronPaidToday");
            const ironBound = ironBase * 0.001 *
              tesLevel * elapsedDaysT * 2;
            if (ironGen > ironBound + 1e-9)
              paceGains.push(["interesHierroTesoreria",
                ironGen - ironBound,
                "interés de hierro de tesorería"]);
          }
        }
        // loop-13: la suma de acciones con precio pagadas
        // con evidencia en oro no supera lo probado.
        // loop-15: crear base reembolsable (dig/floorBreak/
        // investedGold/robo) también exige su cargo en el
        // intervalo; el reembolso del propio intervalo
        // netea (demoler y reconstruir, cancelar y volver
        // a excavar). El mismo pago no prueba un boost y
        // una base reembolsable a la vez.
        // loop-16 (MEDIA): solo netea la parte del
        // reembolso aún NO cobrada. Lo ya cobrado en
        // efectivo (restitución) o cancelando colas
        // (allowanceUsed) no financia además una base
        // nueva o un boost sin cargo: era doble gasto del
        // mismo reembolso. El neteo legítimo en colas
        // (demoler y reconstruir antes de sync) no cobra
        // allowance y conserva su crédito entero.
        // loop-17: igual que en restitución/colas, el
        // exceso de céntimo sobre lo probado se cobra del
        // presupuesto acumulado toleranciaOro (sumado al
        // del otro sitio) y el mayor se rechaza; pasos de
        // 0,009 ya no crean investedGold/base ni renuevan
        // boosts gratis guardando en ráfaga.
        const pricedExcess = pricedGoldNeeded +
          grossChargeIncrease - goldPaid -
          Math.max(0, refundEvents - allowanceUsed);
        if (pricedExcess > 0.01 + 1e-9)
          return bad("acciones de oro sin pago suficiente");
        if (pricedExcess > 1e-9)
          goldToleranceUsed += pricedExcess;
        if (goldToleranceUsed > 1e-9)
          paceGains.push(["toleranciaOro", goldToleranceUsed,
            "tolerancia de oro"]);
        // Presupuesto acumulado: saldo de la fila anterior
        // (inyectado por el servidor) + recarga por tiempo
        // real desde su marca; sin presupuesto previo (filas
        // anteriores a loop-9) se parte de la base y recarga
        // desde updated_at. Tope de acumulación: base +
        // 30 días de tasa.
        const prevBudget = prevParsed._srvBudget &&
          typeof prevParsed._srvBudget === "object" &&
          prevParsed._srvBudget.left &&
          typeof prevParsed._srvBudget.left === "object"
          ? prevParsed._srvBudget : null;
        const budgetAt = prevBudget &&
          Number.isFinite(prevBudget.at)
          ? prevBudget.at
          : (Number.isFinite(updatedMs) ? updatedMs : nowMs);
        const elapsedDays = Math.max(0,
          (nowMs - budgetAt) / 86_400_000);
        const gains = [
          ["nivel", next.level - prev.level, "nivel"],
          ["orcos", next.orcs - prev.orcs, "orcos"],
          ["salas", nextM.roomsEff - prevM.roomsEff, "salas"],
          ["nivelesSala", nextM.roomLevelSum - prevM.roomLevelSum,
            "niveles de sala"],
          ["hierro", (Number(resources.hierro) || 0) -
            (Number(prevM.resources.hierro) || 0), "hierro"],
          ["oro", (Number(resources.oro) || 0) -
            (Number(prevM.resources.oro) || 0), "oro"],
          ["inventario", nextM.inventoryTotal - prevM.inventoryTotal,
            "inventario"],
          ["mejoras", nextM.upgradesSum - prevM.upgradesSum, "mejoras"],
          ["nivelOrcos", nextM.orcLevelSum - prevM.orcLevelSum,
            "nivel de orcos"],
          ["stats", nextM.statsSum - prevM.statsSum, "stats"],
          // levelPointsCredit no va al presupuesto: solo la
          // transición única acotada de arriba; luego 0.
          ["equippedUnique",
            nextM.equippedUnique - prevM.equippedUnique,
            "equippedItemIds"],
          ["builtTypes",
            nextM.builtTypesCount - prevM.builtTypesCount,
            "builtTypes"],
          ["duplicateUnique",
            nextM.duplicateUnique - prevM.duplicateUnique,
            "salas únicas duplicadas"],
          ["invested", nextM.investedTotal - prevM.investedTotal,
            "invested"],
          ["investedGold",
            nextM.investedGoldTotal - prevM.investedGoldTotal,
            "investedGold"],
          ["tesoreria", nextM.treasuryIron - prevM.treasuryIron,
            "tesorería"],
          ["equipo", nextM.equippedTotal - prevM.equippedTotal,
            "equipo"],
          ["equipoTotal",
            nextM.equipConservation - prevM.equipConservation,
            "equipo total"],
          ["pisos", nextM.floorsCleared - prevM.floorsCleared, "pisos"],
          ["pisosRotos", nextM.brokenFloors - prevM.brokenFloors,
            "pisos rotos"],
          ["peakOrcs", nextM.peakOrcs - prevM.peakOrcs, "peakOrcs"],
          ["peakRooms", nextM.peakRooms - prevM.peakRooms, "peakRooms"],
          ["peakRoomLevelSum",
            nextM.peakRoomLevelSum - prevM.peakRoomLevelSum,
            "peakRoomLevelSum"],
          ["objetivos", nextM.objectives - prevM.objectives, "objetivos"],
          ["trainPaid", nextM.trainPaidTotal - prevM.trainPaidTotal,
            "trainPaid"],
          ["prisioneros", nextM.prisoners - prevM.prisoners,
            "prisioneros"],
        ];
        for (const r of ["comida", "agua", "energia", "minerales"])
          gains.push([r, (Number(resources[r]) || 0) -
            (Number(prevM.resources[r]) || 0), r]);
        for (const k of new Set([
            ...Object.keys(nextM.counters),
            ...Object.keys(prevM.counters),
            ...Object.keys(COUNTER_BUDGET)])) {
          const v = nextM.counters[k];
          if (typeof v !== "number" &&
              typeof prevM.counters[k] !== "number" &&
              !COUNTER_BUDGET[k]) continue;
          gains.push([`ctr:${k}`,
            (Number(v) || 0) - (Number(prevM.counters[k]) || 0),
            `contador ${k}`]);
        }
        for (const k of new Set([
            ...Object.keys(nextM.produced),
            ...Object.keys(prevM.produced),
            ...Object.keys(PRODUCED_BUDGET)])) {
          gains.push([`prod:${k}`,
            (Number(nextM.produced[k]) || 0) -
              (Number(prevM.produced[k]) || 0), `produced ${k}`]);
        }
        for (const pace of paceGains) gains.push(pace);
        const left = {};
        const seenKeys = new Set();
        for (const [key, gain, label] of gains) {
          const [base, rate] = budgetDef(key);
          // loop-11: presupuestos v1 guardaban equipo en
          // unidades; al pasar a valor en oro esas dos
          // claves nacen en la base nueva una sola vez.
          const stored = prevBudget &&
              Number.isFinite(prevBudget.left[key]) &&
              !((prevBudget.v || 1) < 2 &&
                (key === "equipo" || key === "equipoTotal"))
            ? Math.max(0, prevBudget.left[key]) : base;
          const available = Math.min(base + rate * 30,
            stored + rate * elapsedDays);
          if (gain > available + 1e-9)
            return bad(`salto de ${label}`);
          left[key] = available - Math.max(0, gain);
          seenKeys.add(key);
        }
        // Conserva el saldo recargado de métricas sin
        // ganancia en este guardado, incluidas ctr:/prod: y
        // cualquier clave ya presente en _srvBudget: omitir
        // un contador no resetea su presupuesto (loop-10).
        for (const key of new Set([
            ...Object.keys(BUDGET_DEFS),
            ...Object.keys(prevBudget?.left || {})])) {
          if (seenKeys.has(key)) continue;
          // loop-12: el presupuesto XP de orcos que ya no
          // están no se conserva (ids no se reutilizan).
          if (key.startsWith("xp:") &&
              !Object.prototype.hasOwnProperty.call(
                nextM.orcXpById, key.slice(3)))
            continue;
          const [base, rate] = budgetDef(key);
          const stored = prevBudget &&
            Number.isFinite(prevBudget.left[key])
            ? Math.max(0, prevBudget.left[key]) : base;
          left[key] = Math.min(base + rate * 30,
            stored + rate * elapsedDays);
        }
        return { ok: true, budget: { v: 2, at: nowMs, left,
          refundBasis: refundBasisNext,
          goldAuthPaid: authPaidNow !== null
            ? authPaidNow : prevAuthPaid,
          goldEscrow: goldEscrowNext } };
      }
    }
  }
  return { ok: true, budget: initialBudget(nowMs,
    Number.isFinite(opts.goldAuthPaid)
      ? opts.goldAuthPaid : null,
    goldQueueEff(parsed)) };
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
// ghorzun_docs; solo Supabase). La caché de instancia (1 s)
// es SOLO para el gate de sesión/revocación.
let goldDocCache = { db: null, at: 0 };
async function readGoldDoc(opts = {}) {
  // v0.314: caché de instancia (la revocación tarda como
  // mucho eso en verse aquí; antes se leía el documento de
  // oro entero en cada guardado pese a existir la caché).
  // loop-20 (BAJA): la evidencia de oro de storeSave
  // (goldAuthPaid/Balance) NO puede salir de esta caché:
  // poblarla con saldo 100, gastar/vender los 100 por gold
  // y guardar <1 s una acción con cola +100 acreditaba
  // escrow 100 contra un saldo ya inexistente (doble
  // gasto; sync nunca podría debitar esa cola). Con
  // opts.fresh se salta la caché y, si la lectura falla,
  // se devuelve null (documento ilegible: evidencia
  // null/null), nunca el valor cacheado.
  if (!opts.fresh && goldDocCache.db &&
      Date.now() - goldDocCache.at < 1_000)
    return goldDocCache.db;
  const startedAt = Date.now();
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
          // No pisar una caché poblada después de arrancar
          // esta lectura: una respuesta en vuelo anterior a
          // un gasto/revocación no revive el documento viejo.
          if (startedAt >= goldDocCache.at)
            goldDocCache = { db: rows[0].doc, at: Date.now() };
          return rows[0].doc;
        }
      }
    } catch { /* cae al respaldo de abajo */ }
    // v0.460 (run-7 #25/#28): con Supabase configurado, un
    // fallo NO cae a caché vieja ni al Blob legacy: la
    // revocación falla cerrada (null -> 401) hasta que
    // Supabase responda. La caché de 1 s de arriba acota la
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
    // loop-18: sin grandfather por fecha de emisión;
    // un token viejo sin seen registrado exige firmar
    // dentro de la ventana de 10 min o re-login.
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
/** loop-11: la defensa de clan la impone el servidor
 *  desde el documento social (misma fórmula que
 *  publicState en social.js: miembros activos con >=24 h
 *  en el clan, menos uno, tope 10). El cliente ya no se
 *  concede +10% con un clanId inventado ni lo renueva
 *  tras salir del clan. Si el documento social no se
 *  puede leer, la defensa cae a 0 (fail-closed) sin
 *  bloquear el guardado; se resincroniza al cargar. */
async function clampClanDefense(cfg, wallet, state, nowMs = Date.now()) {
  let parsed;
  try {
    parsed = typeof state === "string" ? JSON.parse(state) : state;
  } catch { return state; }
  if (!parsed || typeof parsed !== "object" ||
      (!(Number(parsed.clanDefensePct) > 0) && !parsed.clanId))
    return state;
  let defense = 0;
  let clanId = "";
  let clanName = "";
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/ghorzun_docs?key=eq.social&select=doc`,
      { headers: supabaseHeaders(cfg),
        signal: AbortSignal.timeout(8000), redirect: "error" });
    if (res.ok) {
      const rows = await res.json().catch(() => []);
      const doc = Array.isArray(rows) && rows.length
        ? rows[0].doc : null;
      const members = doc && doc.members &&
        typeof doc.members === "object" ? doc.members : {};
      const member = members[String(wallet).toLowerCase()];
      if (member && member.clanId &&
          String(member.clanId) === String(parsed.clanId || "")) {
        clanId = String(member.clanId);
        defense = Math.min(10, Math.max(0,
          Object.values(members).filter((m) => m &&
            m.clanId === clanId &&
            nowMs - (m.joinedAt || nowMs) >= 24 * 3600_000 &&
            nowMs - (m.lastActiveAt || 0) <= 7 * 24 * 3600_000)
            .length - 1));
        const clan = doc.clans && typeof doc.clans === "object"
          ? doc.clans[clanId] : null;
        clanName = clan && typeof clan.name === "string"
          ? clan.name : "";
      }
    }
  } catch { /* defensa a 0, guardado sigue */ }
  if (Number(parsed.clanDefensePct) === defense &&
      String(parsed.clanId || "") === clanId &&
      String(parsed.clanName || "") === clanName)
    return state;
  parsed.clanDefensePct = defense;
  parsed.clanId = clanId;
  parsed.clanName = clanName;
  return JSON.stringify(parsed);
}
/** loop-16 (ALTA): totalSpent autoritativo desde el
 *  documento gold. Documento legible sin ledger para la
 *  wallet = 0 debitado (antes null para siempre: authKnown
 *  nunca era cierto y las colas bajaban gratis en ciclo,
 *  renovando premium/boosts sin debitar nunca). null solo
 *  cuando el documento no se pudo leer; ese caso queda
 *  acotado por reembolso/base en el validador. */
function goldAuthPaidFromDoc(goldDb, wallet) {
  if (!goldDb || typeof goldDb !== "object") return null;
  const ledger = goldDb.balances &&
      typeof goldDb.balances === "object"
    ? goldDb.balances[String(wallet).toLowerCase()] : null;
  return ledger && Number.isFinite(ledger.totalSpent)
    ? ledger.totalSpent : 0;
}
/** loop-19: saldo autoritativo del documento gold, tope
 *  del escrow de cola (sync debita appliedSpent contra
 *  este saldo). Documento legible sin ledger = 0, igual
 *  que goldAuthPaidFromDoc; null solo si no se pudo leer. */
function goldAuthBalanceFromDoc(goldDb, wallet) {
  if (!goldDb || typeof goldDb !== "object") return null;
  const ledger = goldDb.balances &&
      typeof goldDb.balances === "object"
    ? goldDb.balances[String(wallet).toLowerCase()] : null;
  return ledger && Number.isFinite(ledger.balance)
    ? Math.max(0, ledger.balance) : 0;
}
async function storeSave(wallet, stateIn, progress, expectedVersion = null, opts = {}) {
  const cfg = supabaseConfig();
  const state = await clampClanDefense(cfg, wallet, stateIn);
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
          Number(expectedVersion) !== currentVersion &&
          stripServerBudget(row?.state) !== stripServerBudget(state))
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
      // loop-13/19: totalSpent y saldo autoritativos del
      // documento gold (lo que sync ya debitó / puede
      // debitar) como evidencia de pago y tope del escrow
      // de cola. loop-20: lectura FRESCA en cada intento,
      // sin la caché de instancia del gate (ver
      // readGoldDoc): un saldo cacheado que gold ya
      // gastó/vendió no acredita escrow, tampoco en el
      // reintento tras un conflicto de versión. Sin
      // documento legible se guarda igual, solo sin esa
      // evidencia (null/null, nunca el valor cacheado; la
      // sesión ya exigió el documento para autenticar).
      let goldAuthPaid = null;
      let goldAuthBalance = null;
      try {
        const goldDb = await readGoldDoc({ fresh: true });
        goldAuthPaid = goldAuthPaidFromDoc(goldDb, wallet);
        goldAuthBalance = goldAuthBalanceFromDoc(goldDb, wallet);
      } catch { /* sin evidencia autoritativa */ }
      // loop-9: el presupuesto consumido se inyecta en la
      // fila al escribir; el contenido del cliente se
      // compara sin él (sin cambios = sin escritura, y la
      // recarga sigue corriendo desde la marca guardada).
      let budget = null;
      const contentChanged = !row ||
        stripServerBudget(row.state) !== stripServerBudget(state);
      if (row && contentChanged) {
        const plausible = validateSavePlausibility(
          state, row.state, row.updated_at, Date.now(),
          { skipBaseline: Boolean(opts.skipBaseline),
            goldAuthPaid, goldAuthBalance });
        if (!plausible.ok)
          return { implausible: true, error: plausible.error,
            state: row.state, version: currentVersion,
            backend: "supabase" };
        budget = plausible.budget;
      }
      // v0.460 (run-7 #4): primera fila = baseline; una
      // partida máxima forjada no nace en servidor.
      if (!row) {
        const base = validateSavePlausibility(state, null, null,
          Date.now(), { skipBaseline: Boolean(opts.skipBaseline),
            goldAuthPaid, goldAuthBalance });
        if (!base.ok)
          return { implausible: true, error: base.error,
            state: null, version: 0, backend: "supabase" };
        budget = base.budget;
      }
      if (row && !contentChanged) {
        // Solo sanear duplicadas/caso: se conserva el
        // presupuesto ya guardado en la fila.
        try {
          budget = JSON.parse(row.state)?._srvBudget || null;
        } catch { budget = null; }
        if (!budget) {
          // loop-19: sin presupuesto previo, el escrow nace
          // debiendo la cola ya guardada (ya acreditó).
          let rowParsed = null;
          try { rowParsed = JSON.parse(row.state); } catch { /* */ }
          budget = initialBudget(Date.now(), goldAuthPaid,
            goldQueueEff(rowParsed));
        }
      }
      const duplicates = (rows || []).slice(1);
      const needsHeal = !!row &&
        (String(row.wallet || "") !== wallet || duplicates.length > 0);
      if (row && !contentChanged && !needsHeal)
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
        cfg, wallet, injectServerBudget(state, budget),
        progress, version, row, duplicates))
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
  validateSavePlausibility, stripServerBudget,
  injectServerBudget, initialBudget, clampClanDefense,
  isWipedSave, restoreStateNow, RESTORE_244_WALLET,
  supabaseSaveRow, supabaseSaveUpsert, loadSave, storeSave, supabaseConfig,
  goldAuthPaidFromDoc, goldAuthBalanceFromDoc, readGoldDoc,
  _resetGoldDocCache: () => { goldDocCache = { db: null, at: 0 }; },
};
