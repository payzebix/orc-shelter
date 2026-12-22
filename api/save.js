// Ghorzun — partidas guardadas por wallet (v0.243).
//
// POST /api/save { action: "load" | "save", state? } con la
// sesión firmada por la wallet (misma verificación que
// /api/gold: dominio allow-list + challenge del servidor +
// revocación leída del documento de gold, cacheada).
//
// Fuente principal: Supabase, tabla public.ghorzun_saves
// (una fila por wallet en minúsculas: state, level, orcs,
// rooms, fresh, version, updated_at; SQL idempotente al final
// de supabase-referrals.sql). Vercel Blob (ghorzun/saves.json)
// solo como respaldo si Supabase no está configurado o la
// tabla aún no existe, y como origen de importación única.
// Protección v0.243: una partida vacía recién creada NUNCA
// pisa una guardada con progreso (409 fresh_overwrite_blocked
// con la partida buena para recuperarla); guardar sin cambios
// no escribe nada; rate-limit en memoria antes de tocar el
// almacén (una petición limitada no escribe).
"use strict";
const crypto = require("node:crypto");
const BLOB_PATHNAME = "ghorzun/saves.json";
const MAX_STATE_BYTES = 500_000;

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
function verifyWalletToken(token, req) {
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
  if (!recovered || recovered.toLowerCase() !== address)
    throw new Error("bad_signature");
  return { userId: address, domain, nonce, issuedAt, expiresAt };
}


// ------------------------------------------------------------------
// Progreso de la partida (v0.243, mismo criterio que el cliente)
// ------------------------------------------------------------------
function saveProgress(raw) {
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.cells) ||
        ![21, 24, 63].includes(parsed.cells.length) ||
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
function wouldOverwriteProgress(existing, incoming) {
  const prev = saveProgress(existing);
  if (!prev || prev.fresh) return false;
  const next = saveProgress(incoming);
  return !next || next.fresh;
}

// ------------------------------------------------------------------
// Rate-limit en memoria (antes de verificar firma y de tocar el
// almacén: una petición limitada no lee ni escribe nada).
// ------------------------------------------------------------------
const RATE_WINDOW_MS = 60_000;
const rateBuckets = new Map();
function rateLimited(key, max, nowMs = Date.now()) {
  const bucket = (rateBuckets.get(key) || [])
    .filter((at) => nowMs - at < RATE_WINDOW_MS);
  if (bucket.length >= max) {
    rateBuckets.set(key, bucket);
    return true;
  }
  if (rateBuckets.size >= 5000 && !rateBuckets.has(key)) return true;
  bucket.push(nowMs);
  rateBuckets.set(key, bucket);
  return false;
}
function clientIp(req) {
  const headers = (req && req.headers) || {};
  const platform = String(
    headers["x-vercel-forwarded-for"] || headers["x-real-ip"] || "",
  ).split(",")[0].trim();
  if (platform) return platform;
  const forwarded = String(headers["x-forwarded-for"] || "")
    .split(",").map((x) => x.trim()).filter(Boolean);
  if (forwarded.length) return forwarded[forwarded.length - 1];
  return String((req && req.socket && req.socket.remoteAddress) || "unknown");
}

// ------------------------------------------------------------------
// Supabase (principal) y Blob (respaldo)
// ------------------------------------------------------------------
function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  return url && key ? { url, key } : null;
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
async function supabaseSaveRow(cfg, wallet) {
  const res = await fetch(
    `${cfg.url}/rest/v1/ghorzun_saves?wallet=eq.${encodeURIComponent(wallet)}&select=state,level,orcs,rooms,fresh,version,updated_at`,
    { headers: supabaseHeaders(cfg) },
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    if (supabaseMissing(res.status, detail)) return { missing: true };
    throw new Error(`supabase_save_read_${res.status}`);
  }
  const rows = await res.json().catch(() => []);
  return { row: Array.isArray(rows) && rows.length ? rows[0] : null };
}
async function supabaseSaveUpsert(cfg, wallet, state, progress, version) {
  const payload = {
    wallet, state,
    level: progress.level, orcs: progress.orcs, rooms: progress.rooms,
    fresh: progress.fresh, version,
    updated_at: new Date().toISOString(),
  };
  if (version > 1) {
    const res = await fetch(
      `${cfg.url}/rest/v1/ghorzun_saves?wallet=eq.${encodeURIComponent(wallet)}&version=eq.${version - 1}`,
      {
        method: "PATCH",
        headers: supabaseHeaders(cfg, { prefer: "return=representation" }),
        body: JSON.stringify(payload),
      },
    );
    if (!res.ok) throw new Error(`supabase_save_write_${res.status}`);
    const rows = await res.json().catch(() => []);
    return Array.isArray(rows) && rows.length > 0;
  }
  const res = await fetch(`${cfg.url}/rest/v1/ghorzun_saves`, {
    method: "POST",
    headers: supabaseHeaders(cfg, {
      prefer: "return=representation,resolution=ignore-duplicates",
    }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`supabase_save_write_${res.status}`);
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows.length > 0;
}

function blobAuth() {
  const token =
    process.env.BLOB_READ_WRITE_TOKEN || process.env.VERCEL_OIDC_TOKEN || "";
  let storeId = (process.env.BLOB_STORE_ID || "").replace(/^store_/, "");
  if (!storeId && token) storeId = token.split("_")[3] || "";
  return { token, storeId };
}
async function blobDocRead(pathname) {
  const { token, storeId } = blobAuth();
  if (!token || !storeId) throw new Error("blob_not_configured");
  const url = `https://${storeId}.private.blob.vercel-storage.com/${pathname}?cache=0&ts=${Date.now()}-${Math.random()}`;
  const res = await fetch(url, {
    headers: {
      authorization: `Bearer ${token}`,
      "cache-control": "no-cache", pragma: "no-cache",
    },
  });
  if (res.status === 404) return { db: null, etag: null };
  if (!res.ok) throw new Error(`blob_read_${res.status}`);
  try {
    return { db: JSON.parse(await res.text()), etag: res.headers.get("etag") };
  } catch {
    throw new Error("blob_corrupt");
  }
}
async function blobSavesWrite(db, etag) {
  const { token, storeId } = blobAuth();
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
  const res = await fetch(
    `https://vercel.com/api/blob/?pathname=${encodeURIComponent(BLOB_PATHNAME)}`,
    { method: "PUT", headers, body: JSON.stringify(db) },
  );
  if (res.status === 412) return false;
  if (!res.ok) throw new Error(`blob_write_${res.status}`);
  return true;
}
function blobSaveEntry(db, wallet) {
  const saves = db && typeof db.saves === "object" ? db.saves : {};
  for (const [key, value] of Object.entries(saves)) {
    if (key.toLowerCase() === wallet && value && typeof value.state === "string")
      return value;
  }
  return null;
}

// Challenge + revocación desde el documento de gold (Supabase
// ghorzun_docs con caché de 30 s; Blob solo de respaldo).
let goldDocCache = { db: null, at: 0 };
async function readGoldDoc() {
  if (goldDocCache.db && Date.now() - goldDocCache.at < 30_000)
    return goldDocCache.db;
  const cfg = supabaseConfig();
  if (cfg) {
    try {
      const res = await fetch(
        `${cfg.url}/rest/v1/ghorzun_docs?key=eq.gold&select=doc`,
        { headers: supabaseHeaders(cfg) },
      );
      if (res.ok) {
        const rows = await res.json().catch(() => []);
        if (Array.isArray(rows) && rows.length && rows[0].doc) {
          goldDocCache = { db: rows[0].doc, at: Date.now() };
          return goldDocCache.db;
        }
      }
    } catch { /* respaldo Blob abajo */ }
  }
  try {
    const { db } = await blobDocRead("ghorzun/gold-purchases.json");
    if (db) {
      goldDocCache = { db, at: Date.now() };
      return db;
    }
  } catch { /* sin registro de seguridad */ }
  return null;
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
  const cfg = supabaseConfig();
  if (cfg && !(savesProbe.ready === false &&
      Date.now() - savesProbe.at < 60_000)) {
    const { row, missing } = await supabaseSaveRow(cfg, wallet);
    if (missing) {
      savesProbe = { ready: false, at: Date.now() };
    } else {
      savesProbe = { ready: true, at: Date.now() };
      if (row) return { state: row.state, backend: "supabase",
        updatedAt: row.updated_at || null };
      // Sin fila: importar una vez desde el respaldo Blob.
      try {
        const { db } = await blobDocRead(BLOB_PATHNAME);
        const entry = blobSaveEntry(db, wallet);
        if (entry) {
          const progress = saveProgress(entry.state);
          if (progress) await supabaseSaveUpsert(
            cfg, wallet, entry.state, progress, 1).catch(() => false);
          return { state: entry.state, backend: "supabase",
            updatedAt: entry.updatedAt || null };
        }
      } catch { /* sin respaldo: partida nueva legítima */ }
      return { state: null, backend: "supabase", updatedAt: null };
    }
  }
  const { db } = await blobDocRead(BLOB_PATHNAME);
  const entry = blobSaveEntry(db, wallet);
  return { state: entry ? entry.state : null, backend: "blob",
    updatedAt: entry ? entry.updatedAt || null : null };
}

async function storeSave(wallet, state, progress) {
  const cfg = supabaseConfig();
  if (cfg && !(savesProbe.ready === false &&
      Date.now() - savesProbe.at < 60_000)) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { row, missing } = await supabaseSaveRow(cfg, wallet);
      if (missing) {
        savesProbe = { ready: false, at: Date.now() };
        break;
      }
      savesProbe = { ready: true, at: Date.now() };
      if (row && wouldOverwriteProgress(row.state, state))
        return { blocked: true, state: row.state, backend: "supabase" };
      if (row && row.state === state)
        return { unchanged: true, backend: "supabase" };
      const version = row ? Number(row.version || 1) + 1 : 1;
      if (await supabaseSaveUpsert(cfg, wallet, state, progress, version))
        return { backend: "supabase", version };
    }
    if (savesProbe.ready) throw new Error("save_conflict");
  }
  // Respaldo Blob: documento único con CAS, solo si cambió.
  for (let attempt = 0; attempt < 10; attempt++) {
    const { db, etag } = await blobDocRead(BLOB_PATHNAME);
    const doc = db && typeof db === "object" ? db : { saves: {} };
    if (!doc.saves || typeof doc.saves !== "object") doc.saves = {};
    const entry = blobSaveEntry(doc, wallet);
    if (entry && wouldOverwriteProgress(entry.state, state))
      return { blocked: true, state: entry.state, backend: "blob" };
    if (entry && entry.state === state)
      return { unchanged: true, backend: "blob" };
    doc.saves[wallet] = {
      state, updatedAt: new Date().toISOString(),
      version: entry ? Number(entry.version || 1) + 1 : 1,
    };
    const variants = etag
      ? [etag, etag.replace(/^W\//, "").replace(/^"|"$/g, "")]
      : [null];
    for (const variant of [...new Set(variants)]) {
      if (await blobSavesWrite(doc, variant)) return { backend: "blob" };
    }
  }
  throw new Error("save_conflict");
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
  if (rateLimited("save-preauth-global", 900) ||
      rateLimited(`save-preauth-ip:${clientIp(req)}`, 180))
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
  if (body.action !== "load" && body.action !== "save")
    return send(res, 400, { error: "bad_action" });
  const auth = String(req.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  let session;
  try { session = verifyWalletToken(token, req); }
  catch (error) {
    return send(res, 401, { error: String(error.message || "unauthorized") });
  }
  const wallet = session.userId.toLowerCase();
  if (rateLimited(`save-wallet:${wallet}`, 120))
    return send(res, 429, { error: "rate_limited" });
  try {
    if (!sessionGateOk(await readGoldDoc(), session))
      return send(res, 401, { error: "bad_session_challenge" });
    if (body.action === "load") {
      const loaded = await loadSave(wallet);
      return send(res, 200, { ok: true, wallet, ...loaded });
    }
    const state = typeof body.state === "string" ? body.state : "";
    if (!state || state.length > MAX_STATE_BYTES)
      return send(res, 400, { error: "bad_state" });
    const progress = saveProgress(state);
    if (!progress) return send(res, 400, { error: "bad_state" });
    if (progress.owner && progress.owner !== wallet)
      return send(res, 400, { error: "owner_mismatch" });
    const result = await storeSave(wallet, state, progress);
    if (result.blocked)
      return send(res, 409, {
        ok: false, error: "fresh_overwrite_blocked",
        wallet, state: result.state, backend: result.backend,
      });
    return send(res, 200, { ok: true, wallet, ...result });
  } catch (error) {
    return send(res, 500, { error: String(error.message || "server_error") });
  }
};
module.exports._test = {
  saveProgress, wouldOverwriteProgress, verifyWalletToken, sessionGateOk,
};
