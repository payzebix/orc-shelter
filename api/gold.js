// Ghorzun — backend de compra de oro por ETH de Base Sepolia
// (función serverless de Vercel, v0.183).
//
// v0.183 (auditoría 2026-12-21, críticos y altos): la ruta
// insegura queda cerrada hasta desplegar el contrato V5
// (creado, compilado y probado SIN desplegar; desplegar exige
// confirmación expresa con vista previa):
// - C1/A3: la verificación enruta por TIPO de paquete, no por
//   destino. Un paquete v4:<i> solo acredita con buyPackage al
//   V4 y su evento PackagePurchased exacto; una transferencia
//   de 0 ETH a la tesorería declarando v4:2 acredita 0
//   (regresión en gold.test.js). eth=0 se rechaza siempre.
//   Las rutas V3/directa/V2 a precio fijo dejaron de acreditar
//   para pagos posteriores al corte LEGACY_CREDIT_CUTOFF_MS
//   (solo se honran pagos anteriores aún sin verificar, con
//   monto/evento exactos y frescura de 1 h): el precio flotante
//   ya no es opcional ni hay doble derecho de migración.
// - C2: syncBalance ya no acepta saldo declarado. El saldo
//   inicial es 10 (oro de partida) + compras verificadas sin
//   aplicar. Lo ganado se acredita con allowance acumulativo
//   prorrateado por tiempo (3/h, banco máx. 60, sin suelo por
//   llamada: repetir llamadas no acredita más). Igual para el
//   hierro del snapshot (4000/h, banco máx. 10000). Rate-limit
//   por wallet e IP en todos los endpoints.
// - C3: una sola fuente de verdad en modo prototipo sin doble
//   gasto: saldo del juego = GGOLD en wallet + derecho sin
//   mintear (migración/ganado/fundición aceptados) - quema
//   pendiente. Gastar netea primero contra el derecho sin
//   mintear; el resto exige quema real firmada y el cliente
//   bloquea nuevos gastos con quema pendiente y GGOLD en
//   wallet. Si el jugador mueve GGOLD fuera, el saldo del
//   juego se recorta al reclamo en la siguiente sincronización
//   (balanceOf leído por RPC). Upkeep y robo también queman.
//   El oro ganado/fundición entra como derecho de mint con
//   topes y estado validado (fundición: sala/nivel/orcos), no
//   como token libre; su mint espera al V5 (sin ventana de
//   minter temporal: el mint de migración por minter temporal
//   ya no se registra).
// - C4: derecho de migración capado en servidor (10000) y
//   registrado una sola vez; reconciliación v0.183 única
//   contra balanceOf para que la invariante cuadre sin bajar
//   el saldo legítimo.
// - A5: Blob sin reescritura incondicional: si la concurrencia
//   optimista no casa tras los reintentos, se devuelve
//   blob_conflict y el cliente reintenta; un hash acreditado
//   no puede volver a acreditar bajo concurrencia.
//
// Identidad: dirección de la wallet de extensión verificada
// con la firma de sesión (personal_sign), sin servidor de
// terceros (v0.146). POST /api/gold { action, ... } con
// Authorization: Bearer <token firmado por la wallet>.
// Acciones: history, intent (solo paquetes v4), verify,
// confirmApplied, syncBalance y verifyEconomyTx. Sin límite
// diario de compra; solo se rechazan pagos de más de 1 hora.
// Testnet sin dinero real. Almacenamiento: Vercel Blob privado,
// concurrencia optimista. Sin dependencias npm: solo fetch.

"use strict";


const BLOB_PATHNAME = "ghorzun/gold-purchases.json";

// Configuración de la venta (espejo de gold-config.ts del cliente;
// el servidor manda: paquetes y montos se validan contra esto).
const GOLD_CONFIG = {
  networkName: "Base Sepolia",
  chainId: 84532,
  testnet: true,
  rpcUrl: "https://sepolia.base.org",
  explorerUrl: "https://sepolia.basescan.org",
  treasury: "0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77",
  // Contrato V1 desplegado (límites diarios en cadena): ya no
  // se usa para comprar. V2 sin límites desplegado en Base
  // Sepolia (v0.159, bloque 74815013) con los precios viejos:
  // desde v0.161 solo acredita compras V2 anteriores aún sin
  // verificar. V3 configurable desplegado en la v0.162
  // (bloque 74829256): contrato activo de compra. Mismas
  // direcciones que en gold-config.ts.
  legacyContractAddress: "0x515F37Ba5e65E43b61201998B7EBbc279d0f0A06",
  contractAddressV2: "0xa8D68015EAdbE0A1f3Fe8A05CbE2d934333e54b0",
  contractAddressV3: "0xD80756982942C3Ceb1AeF2695Fb561d8e8f1254d",
  // Prototipo V4 desplegado (v0.173): contrato activo de
  // compra. Mismas direcciones que en gold-config.ts.
  tokenAddress: "0x381B1f12566ce3C429Ca3369f16991A0b0a9EA7E",
  economyAddressV4: "0xae37105d3462C615C2139A35638f0A3593357568",
  founderWallet: "0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924",
  tokenDeployTx: "0x3ca64d2de30227989b3bf42b261b2464ddea778fe03276ece4873259da028b8f",
  tokenDeployBlock: 74836185,
  economyDeployTx: "0x496a7456fca880470602af54eff6332c9649bc3e26d0a6eaea9e883094e230f9",
  economyDeployBlock: 74836212,
  setMinterTx: "0x00e4fe2c14558cbc3b71de51ea4efba615566fccaa67cfd25b69e49f0aaec92f",
  setMinterBlock: 74836217,
  pricePerGoldEth: 0.005,
  packages: [
    { id: "oro_20", gold: 20, eth: 0.1, bonusPct: 0 },
    { id: "oro_110", gold: 110, eth: 0.5, bonusPct: 10 },
    { id: "oro_240", gold: 240, eth: 1.0, bonusPct: 20 },
  ],
};

// v0.183: corte de las rutas legacy a precio fijo (V3,
// transferencia directa, V2). Pagos con bloque posterior ya no
// acreditan: comprar oro va solo por el V4 (cotización
// flotante, mint y reparto 60/30/10) hasta desplegar el V5.
const LEGACY_CREDIT_CUTOFF_MS = Date.parse("2026-12-21T22:00:00Z");
// Saldo inicial de una wallet nueva: el oro de partida del
// juego (START.oro) + compras verificadas. Nunca el declarado.
const START_GOLD = 10;
// Allowance de oro ganado: prorrateado por tiempo, sin suelo
// por llamada (C2). 3/h con banco máximo 60 cubre misiones
// difíciles (~5-15/día), jefes (~1,8/h activa) y objetivos
// (burst inicial de 30); repetir sync no acredita más.
const EARN_RATE_PER_HOUR = 3;
const EARN_ALLOWANCE_MAX = 60;
const EARN_ALLOWANCE_INITIAL = 30;
// Allowance de hierro del snapshot: producción tardía + botín
// + ventas + reembolsos caben en 4000/h con banco 10000.
const IRON_RATE_PER_HOUR = 4000;
const IRON_ALLOWANCE_MAX = 10000;
const IRON_ALLOWANCE_INITIAL = 3000;
// Derecho de migración 1:1 máximo registrable (C4).
const MIGRATION_CAP = 10000;
// Topes diarios de Fundición por nivel de sala (espejo del
// motor: FUNDICION_DAILY_CAP). El servidor valida sala, nivel
// de jugador y orcos cualificados antes de aceptar mint (A4).
const FUNDICION_DAILY_CAP = { 1: 3, 2: 4.5, 3: 6.5, 4: 9, 5: 12 };
const FUNDICION_PLAYER_LEVEL = 15;
// Contrato V5 creado/probado SIN desplegar (v0.183): mientras
// no esté desplegado, el mint de migración/ganado no se
// registra (sin ventana de minter temporal).
const V5_DEPLOYED = false;

const lower = (s) => String(s || "").toLowerCase();
const isHash = (s) => /^0x[0-9a-fA-F]{64}$/.test(String(s || ""));
const isAddress = (s) => /^0x[0-9a-fA-F]{40}$/.test(String(s || ""));

function packageById(id) {
  return GOLD_CONFIG.packages.find((p) => p.id === id) || null;
}

/** Id de paquete leído del contrato V3: "contract:<índice>".
 *  El dueño puede añadir paquetes y cambiar precios sin
 *  actualizar el juego ni este servidor: la compra se
 *  verifica contra el paquete en cadena. */
function contractPackageIndex(id) {
  const match = /^contract:(\d{1,3})$/.exec(String(id || ""));
  if (!match) return null;
  const index = Number(match[1]);
  return index <= 255 ? index : null;
}

/** Id de paquete del V4: "v4:<índice>" (precio flotante). */
function v4PackageIndex(id) {
  const match = /^v4:(\d{1,3})$/.exec(String(id || ""));
  if (!match) return null;
  const index = Number(match[1]);
  return index <= 255 ? index : null;
}

/** Monto exacto del paquete en wei (1 ETH = 10^18 wei), desde
 *  milésimas enteras: 0,5 ETH = 500 x 10^15 wei, sin flotantes. */
function ethWei(pkg) {
  if (pkg.priceWei !== undefined) return BigInt(pkg.priceWei);
  return BigInt(Math.round(pkg.eth * 1000)) * 10n ** 15n;
}

/** Clave de día UTC (AAAA-MM-DD) de un instante en ms. */
function utcDayKey(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Próximo reinicio diario: 00:00 UTC tras `ms`. */
function nextUtcResetMs(ms) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

const MAX_TX_AGE_MS = 60 * 60_000;

/** Campos de reloj del servidor para el cliente. */
function clockFields(nowMs) {
  return { serverNow: nowMs, nextResetAt: nextUtcResetMs(nowMs) };
}

// Rate-limit por wallet e IP (C2, v0.183): ventana deslizante
// en memoria de la instancia serverless. No es un límite
// global perfecto entre instancias, pero corta el martilleo
// de sync/verify/report que explotaba los suelos por llamada;
// los topes acumulativos hacen el resto. El cliente legítimo
// sincroniza 1/min y verifica tras comprar: 30/min por wallet
// y 90/min por IP sobran.
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_PER_WALLET = 30;
const RATE_MAX_PER_IP = 90;
const rateBuckets = new Map();
function rateLimited(key, max, nowMs = Date.now()) {
  const bucket = (rateBuckets.get(key) || []).filter(
    (at) => nowMs - at < RATE_WINDOW_MS,
  );
  if (bucket.length >= max) {
    rateBuckets.set(key, bucket);
    return true;
  }
  bucket.push(nowMs);
  rateBuckets.set(key, bucket);
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets) {
      if (!v.length || nowMs - v[v.length - 1] >= RATE_WINDOW_MS)
        rateBuckets.delete(k);
    }
  }
  return false;
}
function clientIp(req) {
  const forwarded = String(
    (req.headers && req.headers["x-forwarded-for"]) || "",
  );
  return forwarded.split(",")[0].trim() || "unknown";
}

// ------------------------------------------------------------------
// Identidad por wallet (v0.146): la sesión es un mensaje firmado
// con personal_sign por la extensión del navegador. Aquí se
// verifica recuperando la dirección de la firma (keccak-256 +
// secp256k1, sin dependencias ni servidor de terceros): nadie
// puede actuar como otra wallet sin su clave.
// Token: base64url(JSON {v,address,issuedAt,expiresAt,signature})
// Mensaje firmado (el cliente lo construye igual):
//   Ghorzun login\nWallet: 0x…\nIssued: ISO\nExpires: ISO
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

const SESSION_MAX_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Verifica el token de sesión firmado por la wallet y devuelve
 *  { userId } con userId = dirección en minúsculas. Lanza Error
 *  con código estable si no vale. */
function verifyWalletToken(token) {
  if (!token || typeof token !== "string") throw new Error("no_token");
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
  const issuedAt = Number(payload?.issuedAt);
  const expiresAt = Number(payload?.expiresAt);
  const signature = payload?.signature;
  if (!/^0x[0-9a-f]{40}$/.test(address) || !Number.isFinite(issuedAt) ||
      !Number.isFinite(expiresAt) || typeof signature !== "string")
    throw new Error("bad_token");
  const now = Date.now();
  if (issuedAt > now + 5 * 60_000) throw new Error("bad_token");
  if (expiresAt <= now) throw new Error("expired");
  if (expiresAt - issuedAt > SESSION_MAX_TTL_MS + 60_000)
    throw new Error("bad_token");
  const message = [
    "Ghorzun login",
    `Wallet: ${address}`,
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
  return { userId: address };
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

async function verifyLegacyProof(legacyUserId, proof) {
  if (!legacyUserId || !proof || typeof proof !== "string") return false;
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
      if (!legacyJwksCache.keys ||
          Date.now() - legacyJwksCache.at > 60 * 60_000) {
        const res = await fetch(
          `https://auth.privy.io/api/v1/apps/${LEGACY_APP_ID}/jwks.json`,
        );
        if (!res.ok) return false;
        const data = await res.json().catch(() => null);
        legacyJwksCache = { keys: (data && data.keys) || [], at: Date.now() };
      }
      const jwk =
        legacyJwksCache.keys.find((k) => k.kid === header.kid) ||
        legacyJwksCache.keys[0];
      if (!jwk) return false;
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
// Verificación on-chain (pura y testeable: tx + recibo + paquete)
// ------------------------------------------------------------------

/** Comprueba tx+recibo contra el paquete y las wallets del
 *  jugador: transferencia NATIVA de ETH a la tesorería por el
 *  monto exacto en wei. Devuelve { from } o lanza Error con
 *  código estable (el cliente lo muestra tal cual, con el hash
 *  para soporte). */
function verifyTransferTx({ tx, receipt, pkg, walletAddresses }) {
  if (!tx) throw new Error("tx_not_found: la transacción aún no se ve en la red");
  if (!receipt) throw new Error("tx_pending: la transacción aún no está confirmada");
  if (receipt.status !== "0x1")
    throw new Error("tx_reverted: la transacción falló on-chain");
  const from = lower(tx.from);
  if (!walletAddresses.map(lower).includes(from))
    throw new Error(
      "wrong_sender: el remitente no es tu wallet conectada",
    );
  if (lower(tx.to) !== lower(GOLD_CONFIG.treasury))
    throw new Error("wrong_destination: el destino no es la tesorería");
  if (receipt.to && lower(receipt.to) !== lower(GOLD_CONFIG.treasury))
    throw new Error("wrong_destination: el recibo no es a la tesorería");
  const input = lower(tx.input || tx.data || "0x");
  if (input !== "0x" && input !== "0x0")
    throw new Error(
      "wrong_calldata: no es una transferencia nativa de ETH (lleva calldata)",
    );
  let value;
  try {
    value = BigInt(tx.value || "0x0");
  } catch {
    throw new Error("wrong_amount: monto ilegible en la transacción");
  }
  // C1 (v0.183): eth=0 nunca acredita. Un paquete sin precio
  // fijo (v4) no puede verificarse como transferencia directa.
  if (value <= 0n || ethWei(pkg) <= 0n)
    throw new Error("wrong_amount: pago de 0 ETH no acredita oro");
  if (value !== ethWei(pkg))
    throw new Error(
      `wrong_amount: el monto no es el exacto del paquete (${pkg.eth} ETH)`,
    );
  return { from };
}

// Evento GoldPurchased(address,uint8,uint256,uint256,address,
// uint256,uint256) del contrato GhorzunGoldShop (contracts/).
const GOLD_PURCHASED_TOPIC =
  "0x3634e2d8c94c330cef3b53b8b205ef876c5b902e171d6bea8bb6c0faac9a4009";
// Índices de paquete en el contrato: 20 -> 0, 110 -> 1, 240 -> 2.
const CONTRACT_PACKAGE_INDEX = { oro_20: 0, oro_110: 1, oro_240: 2 };
// Precios viejos grabados en el V2 desplegado (antes del
// descuento v0.161): solo para acreditar compras V2
// anteriores aún sin verificar.
const LEGACY_V2_ETH = { oro_20: 0.1, oro_110: 0.55, oro_240: 1.2 };

/** Comprueba tx+recibo contra el contrato de cobro: llamada a
 *  buyGold desde la wallet autenticada, monto exacto y evento
 *  GoldPurchased con comprador, paquete, oro y pago exactos
 *  (el reparto tesorería/referidor debe sumar el pago). */
function verifyContractTx({ tx, receipt, pkg, buyerAddress, contractAddress }) {
  if (!tx) throw new Error("tx_not_found: la transacción aún no se ve en la red");
  if (!receipt) throw new Error("tx_pending: la transacción aún no está confirmada");
  if (receipt.status !== "0x1")
    throw new Error("tx_reverted: la transacción falló on-chain");
  const from = lower(tx.from);
  if (from !== lower(buyerAddress))
    throw new Error("wrong_sender: el remitente no es tu wallet conectada");
  const contract = lower(contractAddress || GOLD_CONFIG.contractAddressV2);
  if (lower(tx.to) !== contract)
    throw new Error("wrong_destination: el destino no es el contrato de cobro");
  let value;
  try {
    value = BigInt(tx.value || "0x0");
  } catch {
    throw new Error("wrong_amount: monto ilegible en la transacción");
  }
  if (value <= 0n || ethWei(pkg) <= 0n)
    throw new Error("wrong_amount: pago de 0 ETH no acredita oro");
  if (value !== ethWei(pkg))
    throw new Error(
      `wrong_amount: el monto no es el exacto del paquete (${pkg.eth} ETH)`,
    );
  const index = pkg.contractIndex ?? CONTRACT_PACKAGE_INDEX[pkg.id];
  const log = (receipt.logs || []).find(
    (entry) =>
      entry &&
      lower(entry.address) === contract &&
      Array.isArray(entry.topics) &&
      lower(entry.topics[0]) === GOLD_PURCHASED_TOPIC,
  );
  if (!log)
    throw new Error("wrong_event: no se ve la compra del contrato en el recibo");
  const topicAddress = (topic) => "0x" + lower(topic).slice(-40);
  if (topicAddress(log.topics[1]) !== from)
    throw new Error("wrong_event: el comprador del evento no es tu wallet");
  if (BigInt(log.topics[2] || "0x0") !== BigInt(index))
    throw new Error("wrong_event: el paquete del evento no coincide");
  const words = String(log.data || "0x").replace(/^0x/, "");
  const word = (i) => BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"));
  const gold = word(0);
  const paidWei = word(1);
  const referralWei = word(2);
  const treasuryWei = word(3);
  if (gold !== BigInt(pkg.gold) || paidWei !== value)
    throw new Error("wrong_event: oro o pago del evento no coinciden");
  if (referralWei + treasuryWei !== paidWei)
    throw new Error("wrong_event: el reparto del evento no suma el pago");
  return { from, referrer: topicAddress(log.topics[3]) };
}

// Eventos del prototipo V4 (v0.173, keccak256 de la firma).
const PACKAGE_PURCHASED_TOPIC =
  "0x83ca2120cc59c1759ed439e57dc1e4989bd2d65776fd35c7949a7dd6aa53818d";
const GOLD_BURNED_ITEM_TOPIC =
  "0x31127fc9f8e6fba8c6205a760f8f73d3c8e8762f167263735625f338ee41c25e";
const GOLD_BURNED_UPGRADE_TOPIC =
  "0x60bf00e93951d499cda9bd16ad6fcf126032c9fa32a00e77427ae8bf3cba16cd";
const SMELTERY_MINTED_TOPIC =
  "0x57d2340f8ce345f35336c52d6d8171c4d91d678ecaec46faf1ccbb5fa1ee0c00";
const GOLD_MINTED_TOPIC =
  "0xdb3afa843be15594016ef9e8b59dee2391602b675f3aeab0d50d03ba69d7ade1";

/** Comprueba una compra V4: buyPackage desde la wallet
 *  autenticada y evento PackagePurchased exacto (comprador,
 *  paquete, oro minteado = paquete, coste <= pagado y reparto
 *  60/30/10 que suma el coste). El precio flota: no hay monto
 *  fijo que exigir, manda el evento. */
function verifyV4Tx({ tx, receipt, pkg, buyerAddress }) {
  if (!tx) throw new Error("tx_not_found: la transacción aún no se ve en la red");
  if (!receipt) throw new Error("tx_pending: la transacción aún no está confirmada");
  if (receipt.status !== "0x1")
    throw new Error("tx_reverted: la transacción falló on-chain");
  const from = lower(tx.from);
  if (from !== lower(buyerAddress))
    throw new Error("wrong_sender: el remitente no es tu wallet conectada");
  const contract = lower(GOLD_CONFIG.economyAddressV4);
  if (lower(tx.to) !== contract)
    throw new Error("wrong_destination: el destino no es el contrato V4");
  let value;
  try {
    value = BigInt(tx.value || "0x0");
  } catch {
    throw new Error("wrong_amount: monto ilegible en la transacción");
  }
  const index = pkg.contractIndex ?? CONTRACT_PACKAGE_INDEX[pkg.id];
  const log = (receipt.logs || []).find(
    (entry) =>
      entry &&
      lower(entry.address) === contract &&
      Array.isArray(entry.topics) &&
      lower(entry.topics[0]) === PACKAGE_PURCHASED_TOPIC,
  );
  if (!log)
    throw new Error("wrong_event: no se ve la compra V4 en el recibo");
  const topicAddress = (topic) => "0x" + lower(topic).slice(-40);
  if (topicAddress(log.topics[1]) !== from)
    throw new Error("wrong_event: el comprador del evento no es tu wallet");
  if (BigInt(log.topics[2] || "0x0") !== BigInt(index))
    throw new Error("wrong_event: el paquete del evento no coincide");
  const words = String(log.data || "0x").replace(/^0x/, "");
  const word = (i) => BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"));
  const goldMinted = word(0);
  const costWei = word(1);
  const liquidityWei = word(2);
  const treasuryWei = word(3);
  const founderWei = word(4);
  if (goldMinted !== BigInt(Math.round(pkg.gold * 1_000_000)) * 10n ** 12n)
    throw new Error("wrong_event: el oro minteado no coincide con el paquete");
  if (value <= 0n || costWei <= 0n || costWei > value)
    throw new Error("wrong_amount: el coste del evento supera lo pagado");
  if (liquidityWei + treasuryWei + founderWei !== costWei)
    throw new Error("wrong_event: el reparto 60/30/10 no suma el coste");
  return { from, paidEth: Number(costWei) / 1e18, costWei };
}

async function rpc(method, params) {
  const res = await fetch(GOLD_CONFIG.rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.error)
    throw new Error(
      `rpc_${method}: ${(data && data.error && data.error.message) || res.status}`,
    );
  return data.result;
}

// Selectores de packageGold(uint8) / packagePrice(uint8) del
// V3 (keccak256 de la firma, verificados con cast sig).
const PACKAGE_GOLD_SELECTOR = "0xfa7c0d3a";
const PACKAGE_PRICE_SELECTOR = "0xd90f64cc";

/** Lee un paquete del contrato V3 (oro y precio exacto en
 *  wei) para verificar una compra "contract:<índice>". */
async function fetchChainPackage(index) {
  const contract = GOLD_CONFIG.contractAddressV3;
  if (!contract) throw new Error("bad_package");
  const arg = index.toString(16).padStart(64, "0");
  const [goldHex, priceHex] = await Promise.all([
    rpc("eth_call", [{ to: contract, data: PACKAGE_GOLD_SELECTOR + arg }, "latest"]),
    rpc("eth_call", [{ to: contract, data: PACKAGE_PRICE_SELECTOR + arg }, "latest"]),
  ]);
  const gold = Number(BigInt(goldHex || "0x0"));
  const priceWei = BigInt(priceHex || "0x0");
  if (!gold || priceWei <= 0n) throw new Error("bad_package");
  return {
    id: `contract:${index}`,
    gold,
    eth: Number(priceWei) / 1e18,
    priceWei,
    contractIndex: index,
  };
}

const V4_PACKAGES_SELECTOR = "0xc216212a"; // packages(uint256)

/** Lee un paquete del V4 (oro en wei, activo) para verificar
 *  una compra "v4:<índice>"; el precio lo da el evento. */
async function fetchV4Package(index) {
  const arg = index.toString(16).padStart(64, "0");
  const hex = await rpc("eth_call", [
    { to: GOLD_CONFIG.economyAddressV4, data: V4_PACKAGES_SELECTOR + arg },
    "latest",
  ]);
  const words = String(hex || "0x").replace(/^0x/, "");
  const word = (i) => BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"));
  const gold = Number(word(0)) / 1e18;
  if (!(gold > 0) || gold > 100000 || word(1) !== 1n)
    throw new Error("bad_package");
  return { id: `v4:${index}`, gold, eth: 0, contractIndex: index, v4: true };
}

/** Verifica el pago contra la red (Base Sepolia): cadena,
 *  transacción y recibo por RPC público.
 *  C1/A3 (v0.183): enruta por TIPO de paquete, nunca por
 *  destino. v4:<i> solo acredita buyPackage al V4 con su
 *  evento exacto (una transferencia de 0 ETH a la tesorería
 *  declarando v4:2 acredita 0). contract:<i> solo buyGold al
 *  V3 y oro_* solo tesorería/V3/V2, y únicamente para pagos
 *  anteriores al corte legacy con monto/evento exactos. */
async function verifyOnChain(txHash, pkg, buyerAddress, nowMs = Date.now()) {
  const chainHex = await rpc("eth_chainId", []);
  if (parseInt(chainHex, 16) !== GOLD_CONFIG.chainId)
    throw new Error(`wrong_chain: RPC en cadena ${chainHex}`);
  const [tx, receipt] = await Promise.all([
    rpc("eth_getTransactionByHash", [txHash]),
    rpc("eth_getTransactionReceipt", [txHash]),
  ]);
  if (!tx) throw new Error("tx_not_found: la transacción aún no se ve en la red");
  const dest = lower(tx.to);
  const isV4 = pkg.v4 === true || /^v4:/.test(String(pkg.id || ""));
  const isChainPkg = /^contract:/.test(String(pkg.id || ""));
  let from;
  let paidEth = pkg.eth;
  let legacyRoute = false;
  if (isV4) {
    if (dest !== lower(GOLD_CONFIG.economyAddressV4))
      throw new Error(
        "wrong_destination: un paquete v4 solo acredita con buyPackage al contrato V4",
      );
    ({ from, paidEth } = verifyV4Tx({ tx, receipt, pkg, buyerAddress }));
  } else if (isChainPkg) {
    legacyRoute = true;
    if (dest !== lower(GOLD_CONFIG.contractAddressV3))
      throw new Error(
        "wrong_destination: un paquete del contrato solo acredita con buyGold al V3",
      );
    ({ from } = verifyContractTx({
      tx, receipt, pkg, buyerAddress,
      contractAddress: GOLD_CONFIG.contractAddressV3,
    }));
  } else if (dest === lower(GOLD_CONFIG.treasury)) {
    legacyRoute = true;
    ({ from } = verifyTransferTx({
      tx, receipt, pkg, walletAddresses: [buyerAddress],
    }));
  } else if (
    GOLD_CONFIG.contractAddressV3 &&
    dest === lower(GOLD_CONFIG.contractAddressV3)
  ) {
    legacyRoute = true;
    ({ from } = verifyContractTx({
      tx, receipt, pkg, buyerAddress,
      contractAddress: GOLD_CONFIG.contractAddressV3,
    }));
  } else if (dest === lower(GOLD_CONFIG.contractAddressV2)) {
    legacyRoute = true;
    paidEth = LEGACY_V2_ETH[pkg.id] ?? pkg.eth;
    const legacyPkg = { ...pkg, eth: paidEth };
    ({ from } = verifyContractTx({
      tx, receipt, pkg: legacyPkg, buyerAddress,
      contractAddress: GOLD_CONFIG.contractAddressV2,
    }));
  } else {
    throw new Error(
      "wrong_destination: el destino no es el contrato V4 ni una ruta anterior válida",
    );
  }
  // Anti-acaparamiento: el bloque debe tener menos de 1 hora.
  const block = receipt && receipt.blockNumber
    ? await rpc("eth_getBlockByNumber", [receipt.blockNumber, false])
    : null;
  const blockTs = block && block.timestamp
    ? parseInt(block.timestamp, 16) * 1000
    : null;
  if (!blockTs || !Number.isFinite(blockTs))
    throw new Error("tx_pending: aún no se ve el bloque de la transacción");
  // A3: rutas legacy cerradas tras el corte (precio flotante
  // obligatorio, sin bypass a precio fijo).
  if (legacyRoute && blockTs > LEGACY_CREDIT_CUTOFF_MS)
    throw new Error(
      "legacy_route_closed: las compras V3/directas a precio fijo ya no acreditan; compra el paquete por el contrato V4",
    );
  assertTxFresh(blockTs, nowMs);
  return { from, paidEth, blockTimestamp: blockTs };
}

/** GGOLD real en la wallet (balanceOf por RPC) para la
 *  invariante de fuente única (C3). Null si el RPC falla: la
 *  sincronización sigue sin recorte, nunca inventa saldo. */
async function fetchGgoldBalance(address) {
  try {
    const arg = lower(address).replace(/^0x/, "").padStart(64, "0");
    const hex = await rpc("eth_call", [
      { to: GOLD_CONFIG.tokenAddress, data: "0x70a08231" + arg },
      "latest",
    ]);
    return Number(BigInt(hex || "0x0")) / 1e18;
  } catch {
    return null;
  }
}

/** Rechaza pagos viejos: más de 1 hora (o del futuro). */
function assertTxFresh(blockTsMs, nowMs) {
  if (nowMs - blockTsMs > MAX_TX_AGE_MS || blockTsMs - nowMs > 5 * 60_000)
    throw new Error(
      "tx_too_old: el pago tiene más de 1 hora; por seguridad no se acredita. Compra de nuevo y verifica al momento",
    );
}

// ------------------------------------------------------------------
// Vercel Blob (privado) por REST, como api/referrals.js
// ------------------------------------------------------------------

function blobAuth() {
  const token =
    process.env.BLOB_READ_WRITE_TOKEN || process.env.VERCEL_OIDC_TOKEN || "";
  let storeId = (process.env.BLOB_STORE_ID || "").replace(/^store_/, "");
  if (!storeId && token) storeId = token.split("_")[3] || "";
  return { token, storeId };
}

function emptyDb() {
  return {
    version: 2, purchases: {}, balances: {}, intents: {},
    migrated: {}, economyTxs: {},
  };
}

/** Migra saldo/compras/intenciones de la cuenta anterior
 *  (correo) a la wallet que la reclama desde el mismo
 *  navegador (v0.146). Una sola vez: db.migrated recuerda el
 *  destino. Devuelve true si la migración quedó confirmada
 *  para ESTA wallet (recién hecha o ya hecha antes). */
function migrateLegacyDb(db, userId, legacyUserId, legacyWallet) {
  if (!legacyUserId || legacyUserId === userId) return false;
  db.migrated =
    db.migrated && typeof db.migrated === "object" ? db.migrated : {};
  if (db.migrated[legacyUserId])
    return db.migrated[legacyUserId] === userId;
  const legacyPurchases = Object.values(db.purchases).filter(
    (p) => p && p.userId === legacyUserId,
  );
  // Si la cuenta anterior pagó desde otra wallet embebida
  // distinta a la reclamada, no se entrega nada.
  if (
    legacyWallet &&
    legacyPurchases.length &&
    !legacyPurchases.some((p) => lower(p.from) === lower(legacyWallet))
  )
    return false;
  const legacyLedger = db.balances[legacyUserId];
  if (legacyLedger) {
    const ledger = db.balances[userId];
    if (ledger) {
      ledger.balance = round2(ledger.balance + (legacyLedger.balance || 0));
      ledger.totalPurchased = round2(
        (ledger.totalPurchased || 0) + (legacyLedger.totalPurchased || 0),
      );
      ledger.totalEarned = round2(
        (ledger.totalEarned || 0) + (legacyLedger.totalEarned || 0),
      );
      ledger.totalSpent = round2(
        (ledger.totalSpent || 0) + (legacyLedger.totalSpent || 0),
      );
      ledger.initial = round2(
        (ledger.initial || 0) + (legacyLedger.initial || 0),
      );
    } else {
      db.balances[userId] = legacyLedger;
    }
    delete db.balances[legacyUserId];
  }
  for (const purchase of legacyPurchases) purchase.userId = userId;
  for (const key of Object.keys(db.intents)) {
    if (key.startsWith(legacyUserId + ":")) {
      db.intents[userId + key.slice(legacyUserId.length)] = db.intents[key];
      delete db.intents[key];
    }
  }
  db.migrated[legacyUserId] = userId;
  return true;
}

function normalizeDb(db) {
  if (!db || typeof db !== "object") return emptyDb();
  db.purchases =
    db.purchases && typeof db.purchases === "object" ? db.purchases : {};
  // Libro mayor de oro (v0.134) e intenciones de compra: los
  // registros anteriores no los traen y nacen vacíos; compras,
  // hashes e historial se conservan intactos.
  db.balances =
    db.balances && typeof db.balances === "object" ? db.balances : {};
  db.intents =
    db.intents && typeof db.intents === "object" ? db.intents : {};
  db.migrated =
    db.migrated && typeof db.migrated === "object" ? db.migrated : {};
  db.economyTxs =
    db.economyTxs && typeof db.economyTxs === "object" ? db.economyTxs : {};
  return db;
}

/** Estado de economía V4 del jugador para el panel (v0.173). */
function publicEconomy(ledger) {
  if (!ledger) return null;
  const eco = ledger.economy || {};
  return {
    migrationEntitlement:
      typeof eco.migrationEntitlement === "number"
        ? eco.migrationEntitlement
        : null,
    migrationMinted: eco.migrationMinted || 0,
    pendingBurnItem: eco.pendingBurnItem || 0,
    pendingBurnUpgrade: eco.pendingBurnUpgrade || 0,
    pendingSmelteryMint: eco.pendingSmelteryMint || 0,
    smelteryMintedOnChain: eco.smelteryMintedOnChain || 0,
    burnedOnChain: eco.burnedOnChain || 0,
    // Fuente única v0.183: derecho de mint del oro ganado,
    // quema neteada contra derecho sin mintear y GGOLD real.
    earnedEntitlement: eco.earnedEntitlement || 0,
    earnedMinted: eco.earnedMinted || 0,
    nettedBurn: eco.nettedBurn || 0,
    ggoldBalance:
      typeof eco.lastGgoldBalance === "number" ? eco.lastGgoldBalance : null,
    burnGate:
      (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0) > 0.01,
  };
}

function ensureEconomy(ledger) {
  ledger.economy =
    ledger.economy && typeof ledger.economy === "object"
      ? ledger.economy
      : {};
  return ledger.economy;
}

const round2 = (n) => Math.round(n * 100) / 100;

/** Derecho sin mintear total (migración + ganado + fundición
 *  aceptada aún sin mintear). Es parte del reclamo del jugador
 *  junto al GGOLD en wallet, menos la quema pendiente. */
function unmintedEntitlement(eco) {
  const migration = Math.max(
    0,
    (typeof eco.migrationEntitlement === "number"
      ? eco.migrationEntitlement
      : 0) - (eco.migrationMinted || 0),
  );
  const earned = Math.max(
    0, (eco.earnedEntitlement || 0) - (eco.earnedMinted || 0),
  );
  return {
    migration,
    earned,
    smeltery: eco.pendingSmelteryMint || 0,
    total: migration + earned + (eco.pendingSmelteryMint || 0),
  };
}

/** Sincroniza el libro mayor (v0.183, C2/C3). Pura sobre db
 *  para poder probarla; `ggoldBalance` es el balanceOf real
 *  leído por RPC (null si no se pudo leer).
 *  - Primera vez: saldo = 10 de partida + compras verificadas
 *    sin aplicar. El saldo declarado por el cliente se ignora.
 *  - Ganado: allowance acumulativo prorrateado (3/h, banco 60,
 *    sin suelo por llamada) y entra como derecho de mint.
 *  - Fundición: se valida sala/nivel de jugador/orcos
 *    cualificados del snapshot y el tope diario por nivel de
 *    sala; lo aceptado acredita saldo y derecho de mint.
 *  - Gastado: se descuenta y la quema reportada (capada a lo
 *    gastado) netea primero contra el derecho sin mintear; el
 *    resto queda como quema pendiente que exige firma real.
 *  - Invariante: saldo <= GGOLD + derecho sin mintear - quema
 *    pendiente. Mover GGOLD fuera recorta el saldo del juego.
 *  - Hierro del snapshot: allowance acumulativo (4000/h, banco
 *    10000) sin suelo por llamada; el resto de recursos se
 *    recorta al máximo de almacén posible. */
function syncBalanceDb(db, userId, body, nowMs, opts = {}) {
  const ggoldBalance =
    typeof opts.ggoldBalance === "number" && Number.isFinite(opts.ggoldBalance)
      ? Math.max(0, opts.ggoldBalance)
      : null;
  const pendingEarned = Math.max(0, Number(body.pendingEarned) || 0);
  const pendingSpent = Math.max(0, Number(body.pendingSpent) || 0);
  const snapshot = body.snapshot && typeof body.snapshot === "object" ? body.snapshot : {};
  let ledger = db.balances[userId];
  let initial = false;
  if (!ledger) {
    initial = true;
    let unapplied = 0;
    let unappliedV4 = 0;
    for (const p of Object.values(db.purchases)) {
      if (p && p.userId === userId && !p.applied) {
        unapplied += Number(p.gold) || 0;
        if (/^v4:/.test(String(p.packageId || "")))
          unappliedV4 += Number(p.gold) || 0;
        p.applied = true;
      }
    }
    ledger = {
      balance: round2(START_GOLD + unapplied),
      initialAt: nowMs,
      lastSyncAt: nowMs,
      totalEarned: 0,
      totalSpent: 0,
      totalPurchased: unapplied,
      earnAllowance: EARN_ALLOWANCE_INITIAL,
      ironAllowance: IRON_ALLOWANCE_INITIAL,
      lastSnapshot: null,
      economy: { v4PurchasedGold: round2(unappliedV4) },
    };
    db.balances[userId] = ledger;
  } else {
    const hours = Math.max(0, (nowMs - (ledger.lastSyncAt || nowMs)) / 3_600_000);
    ledger.earnAllowance = Math.min(
      EARN_ALLOWANCE_MAX,
      (typeof ledger.earnAllowance === "number"
        ? ledger.earnAllowance
        : EARN_ALLOWANCE_INITIAL) + EARN_RATE_PER_HOUR * hours,
    );
    ledger.ironAllowance = Math.min(
      IRON_ALLOWANCE_MAX,
      (typeof ledger.ironAllowance === "number"
        ? ledger.ironAllowance
        : IRON_ALLOWANCE_INITIAL) + IRON_RATE_PER_HOUR * hours,
    );
    ledger.lastSyncAt = nowMs;
  }
  const eco = ensureEconomy(ledger);
  // Oro ganado con allowance acumulativo (sin suelo por llamada).
  const creditedEarned = round2(
    Math.min(pendingEarned, Math.max(0, ledger.earnAllowance || 0)),
  );
  ledger.earnAllowance = round2((ledger.earnAllowance || 0) - creditedEarned);
  ledger.balance = round2(ledger.balance + creditedEarned);
  ledger.totalEarned = round2((ledger.totalEarned || 0) + creditedEarned);
  eco.earnedEntitlement = round2((eco.earnedEntitlement || 0) + creditedEarned);
  // Fundición validada en servidor (A4): sala, nivel de
  // jugador y orcos cualificados; tope diario por nivel.
  const reportedSmeltery = Math.max(0, Number(body.pendingSmelteryMint) || 0);
  const fund = snapshot.fundicion && typeof snapshot.fundicion === "object"
    ? snapshot.fundicion
    : null;
  const fundLevel = fund ? Math.floor(Number(fund.level) || 0) : 0;
  const fundValid = Boolean(
    fund &&
    fundLevel >= 1 && fundLevel <= 5 &&
    Number(fund.playerLevel) >= FUNDICION_PLAYER_LEVEL &&
    Number(fund.qualifiedOrcs) >= 1,
  );
  const dayKey = utcDayKey(nowMs);
  eco.smelteryAcceptedByDay =
    eco.smelteryAcceptedByDay &&
    typeof eco.smelteryAcceptedByDay === "object"
      ? eco.smelteryAcceptedByDay
      : {};
  const acceptedToday = eco.smelteryAcceptedByDay[dayKey] || 0;
  const dailyCap = fundValid ? (FUNDICION_DAILY_CAP[fundLevel] || 3) : 0;
  const acceptedSmelteryMint = round2(
    Math.min(reportedSmeltery, Math.max(0, dailyCap - acceptedToday)),
  );
  if (acceptedSmelteryMint > 0) {
    eco.smelteryAcceptedByDay[dayKey] = round2(
      acceptedToday + acceptedSmelteryMint,
    );
    eco.pendingSmelteryMint = round2(
      (eco.pendingSmelteryMint || 0) + acceptedSmelteryMint,
    );
    ledger.balance = round2(ledger.balance + acceptedSmelteryMint);
  }
  // Gastado y quema reportada (capada a lo gastado: reportar
  // quema sin gasto no crea obligación ni netea derecho).
  const appliedSpent = round2(
    Math.min(pendingSpent, Math.max(0, ledger.balance)),
  );
  ledger.balance = round2(ledger.balance - appliedSpent);
  ledger.totalSpent = round2((ledger.totalSpent || 0) + appliedSpent);
  let reportedBurnItem = Math.max(0, Number(body.pendingBurnItem) || 0);
  let reportedBurnUpgrade = Math.max(
    0, Number(body.pendingBurnUpgrade) || 0,
  );
  const reportedBurnTotal = reportedBurnItem + reportedBurnUpgrade;
  if (reportedBurnTotal > pendingSpent && reportedBurnTotal > 0) {
    const scale = pendingSpent / reportedBurnTotal;
    reportedBurnItem *= scale;
    reportedBurnUpgrade *= scale;
  }
  eco.pendingBurnItem = round2((eco.pendingBurnItem || 0) + reportedBurnItem);
  eco.pendingBurnUpgrade = round2(
    (eco.pendingBurnUpgrade || 0) + reportedBurnUpgrade,
  );
  // Derecho de migración 1:1 una sola vez, capado (C4). Se
  // calcula para que la invariante cuadre: saldo + quema
  // pendiente - GGOLD (o compras V4 si no se leyó) - demás
  // derechos sin mintear.
  const pendingBurnTotal =
    (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0);
  if (typeof eco.migrationEntitlement !== "number") {
    const unminted = unmintedEntitlement(eco);
    const ggoldProxy = ggoldBalance !== null
      ? ggoldBalance
      : (eco.v4PurchasedGold || 0);
    eco.migrationEntitlement = round2(Math.min(
      MIGRATION_CAP,
      Math.max(
        0,
        ledger.balance + pendingBurnTotal - ggoldProxy -
          unminted.earned - unminted.smeltery,
      ),
    ));
    eco.migrationRegisteredAt = nowMs;
    eco.reconciledV183 = true;
  } else if (!eco.reconciledV183 && ggoldBalance !== null) {
    // Reconciliación única v0.183: el derecho registrado antes
    // no contaba la quema pendiente ni el GGOLD real; se ajusta
    // una vez (capado) para que saldo = reclamo sin bajar el
    // saldo legítimo ni crear derecho por encima del cap.
    const unminted = unmintedEntitlement(eco);
    const neededMigrationUnminted =
      ledger.balance + pendingBurnTotal - ggoldBalance -
      unminted.earned - unminted.smeltery;
    eco.migrationEntitlement = round2(Math.min(
      MIGRATION_CAP,
      Math.max(
        eco.migrationMinted || 0,
        (eco.migrationMinted || 0) + Math.max(0, neededMigrationUnminted),
      ),
    ));
    eco.reconciledV183 = true;
  }
  // Neteo de quema contra derecho sin mintear (ganado, luego
  // fundición, luego migración): gastar oro aún no minteado
  // cancela el derecho en vez de exigir quema en cadena.
  let netted = 0;
  {
    let burnLeft =
      (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0);
    const unminted = unmintedEntitlement(eco);
    netted = Math.min(burnLeft, unminted.total);
    let toNet = netted;
    const netEarned = Math.min(toNet, unminted.earned);
    eco.earnedEntitlement = round2(
      Math.max(eco.earnedMinted || 0, (eco.earnedEntitlement || 0) - netEarned),
    );
    toNet -= netEarned;
    const netSmeltery = Math.min(toNet, eco.pendingSmelteryMint || 0);
    eco.pendingSmelteryMint = round2(
      (eco.pendingSmelteryMint || 0) - netSmeltery,
    );
    toNet -= netSmeltery;
    if (toNet > 0 && typeof eco.migrationEntitlement === "number") {
      eco.migrationEntitlement = round2(Math.max(
        eco.migrationMinted || 0,
        eco.migrationEntitlement - toNet,
      ));
    }
    let burnToClear = netted;
    const clearItem = Math.min(burnToClear, eco.pendingBurnItem || 0);
    eco.pendingBurnItem = round2((eco.pendingBurnItem || 0) - clearItem);
    burnToClear -= clearItem;
    eco.pendingBurnUpgrade = round2(
      Math.max(0, (eco.pendingBurnUpgrade || 0) - burnToClear),
    );
    eco.nettedBurn = round2((eco.nettedBurn || 0) + netted);
  }
  // Invariante de fuente única (C3): con GGOLD leído, el saldo
  // nunca supera el reclamo. Mover GGOLD fuera lo recorta.
  let claimBalance = null;
  if (ggoldBalance !== null) {
    eco.lastGgoldBalance = round2(ggoldBalance);
    const unminted = unmintedEntitlement(eco);
    const burnLeft =
      (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0);
    claimBalance = round2(Math.max(0, ggoldBalance + unminted.total - burnLeft));
    if (ledger.balance > claimBalance) ledger.balance = claimBalance;
  }
  // Plausibilidad de hierro/recursos con allowance acumulativo
  // (sin suelo por llamada: repetir sync no sube el tope).
  const clamp = {};
  const prev = ledger.lastSnapshot;
  const iron = Number(snapshot.hierro);
  if (Number.isFinite(iron) && iron >= 0) {
    // Sin snapshot anterior: inicio (600) + bienvenida máxima
    // (2500) + holgura. Con snapshot: anterior + allowance.
    const cap = prev && Number.isFinite(prev.hierro)
      ? prev.hierro + Math.max(0, ledger.ironAllowance || 0)
      : 3600;
    if (iron > cap) clamp.hierro = Math.floor(cap);
    const acceptedIron = Math.min(iron, clamp.hierro ?? iron);
    if (prev && Number.isFinite(prev.hierro) && acceptedIron > prev.hierro) {
      ledger.ironAllowance = round2(Math.max(
        0, (ledger.ironAllowance || 0) - (acceptedIron - prev.hierro),
      ));
    }
    ledger.lastSnapshot = { at: nowMs, hierro: acceptedIron };
  }
  for (const r of ["comida", "agua", "energia", "minerales"]) {
    const v = Number(snapshot[r]);
    if (Number.isFinite(v) && v > 6000) clamp[r] = 6000;
  }
  return {
    balance: ledger.balance,
    initial,
    creditedEarned,
    appliedSpent,
    acceptedSmelteryMint,
    nettedBurn: round2(netted),
    claimBalance,
    ggoldBalance,
    economy: publicEconomy(ledger),
    clamp,
    ...clockFields(nowMs),
  };
}

async function blobRead() {
  const { token, storeId } = blobAuth();
  if (!token || !storeId) throw new Error("blob_not_configured");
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
  let db;
  try {
    db = JSON.parse(await res.text());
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
  if (res.status === 412) return false;
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`blob_write_${res.status}:${detail.slice(0, 120)}`);
  }
  return true;
}

/** Lee, aplica la mutación y escribe con concurrencia optimista
 *  (A5, v0.183): SIN reescritura incondicional. Si el etag no
 *  casa tras los reintentos se lanza blob_conflict y el cliente
 *  reintenta la acción entera; así un hash acreditado no puede
 *  volver a acreditar bajo concurrencia ni se pisa el saldo de
 *  otra petición. */
async function mutateDb(mutator) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const { db, etag } = await blobRead();
    const result = mutator(db);
    if (result && result.__noWrite) return result.value;
    for (const variant of etagVariants(etag)) {
      if (await blobWrite(db, variant)) return result;
    }
    await new Promise((r) =>
      setTimeout(r, 40 + Math.random() * 160 * (attempt + 1)),
    );
  }
  throw new Error("blob_conflict: reintenta la acción");
}

// ------------------------------------------------------------------
// Acciones
// ------------------------------------------------------------------

function publicPurchase(p) {
  // Compatibilidad: compras v0.122 guardaron usdc (sin eth);
  // se devuelven marcadas legacy para el historial «antiguo».
  const eth = Number(p.eth) || 0;
  const usdc = Number(p.usdc) || 0;
  return {
    txHash: p.txHash,
    packageId: p.packageId,
    gold: p.gold,
    eth,
    usdc,
    currency: eth > 0 ? "ETH" : "USDC",
    legacy: eth <= 0 && usdc > 0,
    verifiedAt: p.verifiedAt,
    applied: p.applied === true,
  };
}

function userPurchases(db, userId) {
  return Object.values(db.purchases)
    .filter((p) => p && p.userId === userId)
    .sort((a, b) => b.verifiedAt - a.verifiedAt)
    .map(publicPurchase);
}

async function handleAction(userId, body) {
  // Migración de la cuenta anterior reclamada (v0.146): se
  // aplica antes de cualquier acción para que historial,
  // límites y saldo ya sean los de la wallet.
  let legacyMigrated = false;
  const legacyUserId = String(body.legacyUserId || "");
  if (
    legacyUserId &&
    legacyUserId !== userId &&
    (await verifyLegacyProof(legacyUserId, String(body.legacyProof || "")))
  ) {
    legacyMigrated = await mutateDb((db) => {
      const done = migrateLegacyDb(
        db,
        userId,
        legacyUserId,
        String(body.legacyWallet || ""),
      );
      return done
        ? { legacyMigrated: true }
        : { __noWrite: true, value: { legacyMigrated: false } };
    }).then((result) => Boolean(result && result.legacyMigrated));
  }
  const result = await handleActionInner(userId, body);
  if (legacyMigrated && result && typeof result === "object")
    result.legacyMigrated = true;
  return result;
}

async function handleActionInner(userId, body) {
  const action = body.action;
  if (action === "history") {
    const { db } = await blobRead();
    const now = Date.now();
    const ledger = db.balances[userId];
    return {
      purchases: userPurchases(db, userId),
      balance: ledger ? ledger.balance : null,
      economy: publicEconomy(ledger),
      ...clockFields(now),
    };
  }
  if (action === "intent") {
    // Intención de compra registrada ANTES de firmar. Sin
    // límite diario: solo valida paquete y sesión. Desde
    // v0.183 solo paquetes v4:<índice> (rutas legacy cerradas).
    const v4Index = v4PackageIndex(body.packageId);
    if (v4Index === null) throw new Error("bad_package");
    const packageId = `v4:${v4Index}`;
    const now = Date.now();
    return mutateDb((db) => {
      db.intents[`${userId}:${packageId}`] = { at: now, dayUtc: utcDayKey(now), packageId };
      return { intent: true, ...clockFields(now) };
    });
  }
  if (action === "syncBalance") {
    const now = Date.now();
    const ggoldBalance = await fetchGgoldBalance(userId);
    return mutateDb((db) =>
      syncBalanceDb(db, userId, body, now, { ggoldBalance }),
    );
  }
  if (action === "confirmApplied") {
    const txHash = lower(body.txHash);
    if (!isHash(txHash)) throw new Error("bad_tx_hash");
    return mutateDb((db) => {
      const purchase = db.purchases[txHash];
      if (!purchase || purchase.userId !== userId)
        return { __noWrite: true, value: { purchases: userPurchases(db, userId) } };
      purchase.applied = true;
      return { purchases: userPurchases(db, userId) };
    });
  }
  if (action === "verify") {
    const txHash = lower(body.txHash);
    if (!isHash(txHash)) throw new Error("bad_tx_hash");
    let pkg = packageById(body.packageId);
    if (!pkg) {
      const v4Index = v4PackageIndex(body.packageId);
      const chainIndex = contractPackageIndex(body.packageId);
      if (v4Index !== null) pkg = await fetchV4Package(v4Index);
      else if (chainIndex !== null) pkg = await fetchChainPackage(chainIndex);
      else throw new Error("bad_package");
    }
    // Idempotencia primero: si el hash ya acreditó, se devuelve
    // la compra registrada sin volver a verificar ni acreditar.
    const { db: before } = await blobRead();
    const existing = before.purchases[txHash];
    if (existing) {
      if (existing.userId !== userId)
        throw new Error(
          "hash_already_credited: ese pago ya acreditó oro en otra wallet",
        );
      if (existing.packageId !== pkg.id)
        throw new Error(
          "hash_already_credited: ese pago ya acreditó otro paquete",
        );
      return {
        purchase: publicPurchase(existing),
        purchases: userPurchases(before, userId),
        alreadyCredited: true,
        ...clockFields(Date.now()),
      };
    }
    // Sin límite diario: se puede comprar el mismo paquete
    // varias veces el mismo día. Verificación completa antes de registrar nada: el pago
    // debe salir de la wallet autenticada (firma de sesión).
    const { from, paidEth } = await verifyOnChain(txHash, pkg, userId);
    const now = Date.now();
    return mutateDb((db) => {
      const raced = db.purchases[txHash];
      if (raced) {
        if (raced.userId !== userId)
          return {
            __noWrite: true,
            value: {
              error:
                "hash_already_credited: ese pago ya acreditó oro en otra wallet",
            },
          };
        return {
          __noWrite: true,
          value: {
            purchase: publicPurchase(raced),
            purchases: userPurchases(db, userId),
            alreadyCredited: true,
            ...clockFields(now),
          },
        };
      }
      const purchase = {
        txHash,
        userId,
        from,
        packageId: pkg.id,
        gold: pkg.gold,
        eth: paidEth,
        currency: "ETH",
        chainId: GOLD_CONFIG.chainId,
        verifiedAt: now,
        dayUtc: utcDayKey(now),
        applied: false,
      };
      db.purchases[txHash] = purchase;
      // Libro mayor: la compra verificada suma al saldo del
      // servidor al momento. Si aún no hay libro (wallet que
      // compra antes de su primera sincronización), la
      // migración lo sumará como compra sin aplicar.
      const ledger = db.balances[userId];
      if (ledger) {
        ledger.balance = round2(ledger.balance + pkg.gold);
        ledger.totalPurchased = round2((ledger.totalPurchased || 0) + pkg.gold);
        // Oro ya minteado a la wallet por el V4: no entra en
        // el derecho de migración 1:1 (sería doble mint).
        const eco = ensureEconomy(ledger);
        if (pkg.v4) {
          eco.v4PurchasedGold = round2((eco.v4PurchasedGold || 0) + pkg.gold);
        } else if (typeof eco.migrationEntitlement === "number") {
          // Compra legacy anterior al corte: el oro entra como
          // derecho sin mintear (no hay GGOLD) para que la
          // invariante de fuente única no lo recorte.
          eco.migrationEntitlement = round2(Math.min(
            MIGRATION_CAP,
            eco.migrationEntitlement + pkg.gold,
          ));
        }
      }
      return {
        purchase: publicPurchase(purchase),
        purchases: userPurchases(db, userId),
        balance: ledger ? ledger.balance : null,
          ...clockFields(now),
      };
    });
  }
  if (action === "verifyEconomyTx") {
    // Quema firmada por el jugador o mint del operador ya
    // confirmado en cadena: se verifica el evento y se
    // descuenta la cola. Idempotente por hash.
    const txHash = lower(body.txHash);
    if (!isHash(txHash)) throw new Error("bad_tx_hash");
    const { db: before } = await blobRead();
    if (before.economyTxs[txHash]) {
      if (before.economyTxs[txHash].userId !== userId)
        throw new Error(
          "hash_already_credited: esa transacción ya se registró en otra wallet",
        );
      return {
        economy: publicEconomy(before.balances[userId]),
        alreadyCredited: true,
        ...clockFields(Date.now()),
      };
    }
    const [tx, receipt] = await Promise.all([
      rpc("eth_getTransactionByHash", [txHash]),
      rpc("eth_getTransactionReceipt", [txHash]),
    ]);
    if (!tx) throw new Error("tx_not_found: la transacción aún no se ve en la red");
    if (!receipt) throw new Error("tx_pending: la transacción aún no está confirmada");
    if (receipt.status !== "0x1")
      throw new Error("tx_reverted: la transacción falló on-chain");
    const v4 = lower(GOLD_CONFIG.economyAddressV4);
    const token = lower(GOLD_CONFIG.tokenAddress);
    const topicAddress = (topic) => "0x" + lower(topic).slice(-40);
    const wordOf = (log, i) => {
      const words = String(log.data || "0x").replace(/^0x/, "");
      return BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"));
    };
    let kind = null;
    let amount = 0;
    for (const log of receipt.logs || []) {
      if (!log || !Array.isArray(log.topics)) continue;
      const topic = lower(log.topics[0]);
      const from = lower(log.address);
      if (from === v4 && topic === GOLD_BURNED_ITEM_TOPIC &&
          topicAddress(log.topics[1]) === userId) {
        kind = "burnItem";
        amount = Number(wordOf(log, 0)) / 1e18;
      } else if (from === v4 && topic === GOLD_BURNED_UPGRADE_TOPIC &&
          topicAddress(log.topics[1]) === userId) {
        kind = "burnUpgrade";
        amount = Number(wordOf(log, 0)) / 1e18;
      } else if (from === v4 && topic === SMELTERY_MINTED_TOPIC &&
          topicAddress(log.topics[1]) === userId) {
        kind = "smelteryMint";
        amount = Number(wordOf(log, 0)) / 1e18;
      } else if (from === token && topic === GOLD_MINTED_TOPIC &&
          topicAddress(log.topics[1]) === userId &&
          (wordOf(log, 1) === 2n || wordOf(log, 1) === 3n)) {
        // Mint de migración (reason 2) o ganado (reason 3):
        // solo con el V5 desplegado y acotado al derecho
        // registrado. Sin V5 no hay ventana de minter temporal
        // que valga (C4): no se registra.
        if (!V5_DEPLOYED)
          throw new Error(
            "mint_closed_until_v5: el mint de migración/ganado espera al contrato V5",
          );
        kind = wordOf(log, 1) === 2n ? "migrationMint" : "earnedMint";
        amount = Number(wordOf(log, 0)) / 1e18;
      }
      if (kind) break;
    }
    if (!kind || !(amount > 0))
      throw new Error("wrong_event: no se ve quema ni mint de tu wallet en el recibo");
    const now = Date.now();
    return mutateDb((db) => {
      if (db.economyTxs[txHash]) {
        return {
          __noWrite: true,
          value: {
            economy: publicEconomy(db.balances[userId]),
            alreadyCredited: true,
            ...clockFields(now),
          },
        };
      }
      db.economyTxs[txHash] = { userId, kind, amount, at: now };
      const ledger = db.balances[userId];
      if (ledger) {
        const eco = ensureEconomy(ledger);
        if (kind === "burnItem") {
          eco.pendingBurnItem = round2(
            Math.max(0, (eco.pendingBurnItem || 0) - amount),
          );
          eco.burnedOnChain = round2((eco.burnedOnChain || 0) + amount);
        } else if (kind === "burnUpgrade") {
          eco.pendingBurnUpgrade = round2(
            Math.max(0, (eco.pendingBurnUpgrade || 0) - amount),
          );
          eco.burnedOnChain = round2((eco.burnedOnChain || 0) + amount);
        } else if (kind === "smelteryMint") {
          // Capado a lo aceptado en servidor: mintear de más en
          // cadena no crea derecho ni saldo (C3/A4).
          const counted = Math.min(amount, eco.pendingSmelteryMint || 0);
          eco.pendingSmelteryMint = round2(
            (eco.pendingSmelteryMint || 0) - counted,
          );
          eco.smelteryMintedOnChain = round2(
            (eco.smelteryMintedOnChain || 0) + counted,
          );
        } else if (kind === "migrationMint") {
          const remaining = Math.max(
            0,
            (typeof eco.migrationEntitlement === "number"
              ? eco.migrationEntitlement
              : 0) - (eco.migrationMinted || 0),
          );
          eco.migrationMinted = round2(
            (eco.migrationMinted || 0) + Math.min(amount, remaining),
          );
        } else if (kind === "earnedMint") {
          const remaining = Math.max(
            0,
            (eco.earnedEntitlement || 0) - (eco.earnedMinted || 0),
          );
          eco.earnedMinted = round2(
            (eco.earnedMinted || 0) + Math.min(amount, remaining),
          );
        }
      }
      return {
        economy: publicEconomy(ledger),
        kind,
        amount,
        ...clockFields(now),
      };
    });
  }
  throw new Error("bad_action");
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
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    } catch {
      return send(res, 400, { error: "bad_json" });
    }
  }
  const auth = String(req.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  let userId;
  try {
    ({ userId } = verifyWalletToken(token));
  } catch (error) {
    return send(res, 401, { error: String(error.message || "unauthorized") });
  }
  // Rate-limit por wallet e IP en todos los endpoints (C2).
  if (
    rateLimited(`wallet:${userId}`, RATE_MAX_PER_WALLET) ||
    rateLimited(`ip:${clientIp(req)}`, RATE_MAX_PER_IP)
  ) {
    return send(res, 429, { error: "rate_limited: demasiadas peticiones, espera un minuto" });
  }
  try {
    const result = await handleAction(userId, body);
    if (result && result.error) return send(res, 400, result);
    return send(res, 200, { ok: true, ...result });
  } catch (error) {
    const message = String(error.message || "server_error");
    const clientError =
      /^(bad_|wrong_|tx_|hash_|wallet_|legacy_|mint_|blob_conflict|rate_)/.test(message);
    return send(res, clientError ? 400 : 500, { error: message });
  }
};

// Para pruebas locales (no se usa en producción).
module.exports._test = {
  GOLD_CONFIG,
  packageById,
  ethWei,
  verifyTransferTx,
  verifyContractTx,
  contractPackageIndex,
  verifyWalletToken,
  migrateLegacyDb,
  verifyLegacyProof,
  handleAction,
  utcDayKey,
  nextUtcResetMs,
  emptyDb,
  userPurchases,
  MAX_TX_AGE_MS,
  assertTxFresh,
  syncBalanceDb,
  normalizeDb,
  verifyV4Tx,
  v4PackageIndex,
  publicEconomy,
  verifyOnChain,
  fetchGgoldBalance,
  mutateDb,
  rateLimited,
  unmintedEntitlement,
  LEGACY_CREDIT_CUTOFF_MS,
  START_GOLD,
  EARN_RATE_PER_HOUR,
  EARN_ALLOWANCE_MAX,
  MIGRATION_CAP,
};
