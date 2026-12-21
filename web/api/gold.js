// Ghorzun — backend de compra de oro por ETH de Base Sepolia
// (función serverless de Vercel, v0.147).
//
// v0.146 (orden del usuario 2026-12-21): fuera el login por
// correo con wallet embebida y su límite de usuarios. La
// identidad es la dirección de la wallet de extensión del
// navegador, verificada con la firma de sesión (personal_sign)
// sin servidor de terceros. El saldo/compras de la cuenta
// anterior se migran a la wallet al reclamarla desde el mismo
// navegador (legacyUserId + prueba de la sesión anterior
// verificada en servidor, una sola vez).
//
// POST /api/gold  { action, ... }  con Authorization: Bearer
// <token de sesión firmado por la wallet>.
//
// Acciones:
// - history: compras verificadas de la wallet + serverNow y
//   nextResetAt (00:00 UTC) para la cuenta atrás del límite.
// - intent: intención de compra antes de firmar; avisa si el
//   límite diario ya no deja comprar ese paquete, sin cobrar.
// - verify { txHash, packageId }: verifica el pago ON-CHAIN y
//   solo entonces registra la compra acreditable. Desde la
//   v0.147 el contrato GhorzunGoldShop está DESPLEGADO en Base
//   Sepolia (0x515F37Ba5e65E43b61201998B7EBbc279d0f0A06,
//   tx 0x21591feeb2933e97f157d32c1b92773adc119afc1f61149453b9c9f001064c9c,
//   bloque 74790982): llamada a buyGold(paquete, referidor)
//   con evento GoldPurchased del comprador/paquete/monto
//   exactos; el contrato además aplica en cadena 1
//   paquete/día, tope 240/día y reparte el 5% a quien refirió
//   (95% tesorería). Idempotente por hash.
// - confirmApplied { txHash }: la partida ya sumó el oro.
// - syncBalance: libro mayor de oro en servidor (v0.134):
//   compras verificadas suman; lo ganado jugando se acredita
//   con tope por tiempo; lo gastado se descuenta. Editar la
//   partida no da oro. Primera sincronización: saldo actual
//   como inicial verificado, sin castigar.
//
// LÍMITES (órdenes del usuario): cada paquete 1 vez por wallet
// y día UTC y tope TOTAL de 240 de oro comprado al día entre
// todos los paquetes; pagos de otro día o de más de 1 hora se
// rechazan (anti-acaparamiento). Se aplican aquí y también en
// cadena por el contrato desplegado.
//
// EN TESTNET (sin dinero real): Base Sepolia (84532), ETH de
// faucet y tesorería del dueño. Almacenamiento: Vercel Blob
// privado con concurrencia optimista y reintentos acotados.
// Sin dependencias npm: solo fetch.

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
  // Contrato de cobro y distribución GhorzunGoldShop (repo,
  // contracts/), desplegado en Base Sepolia el 2026-12-21
  // (tx 0x21591feeb2933e97f157d32c1b92773adc119afc1f61149453b9c9f001064c9c,
  // bloque 74790982). Misma dirección que en gold-config.ts.
  contractAddress: "0x515F37Ba5e65E43b61201998B7EBbc279d0f0A06",
  pricePerGoldEth: 0.005,
  packages: [
    { id: "oro_20", gold: 20, eth: 0.1 },
    { id: "oro_110", gold: 110, eth: 0.55 },
    { id: "oro_240", gold: 240, eth: 1.2 },
    { id: "oro_650", gold: 650, eth: 3.25 },
  ],
};

const lower = (s) => String(s || "").toLowerCase();
const isHash = (s) => /^0x[0-9a-fA-F]{64}$/.test(String(s || ""));
const isAddress = (s) => /^0x[0-9a-fA-F]{40}$/.test(String(s || ""));

function packageById(id) {
  return GOLD_CONFIG.packages.find((p) => p.id === id) || null;
}

/** Monto exacto del paquete en wei (1 ETH = 10^18 wei), desde
 *  milésimas enteras: 0,55 ETH = 550 x 10^15 wei, sin flotantes. */
function ethWei(pkg) {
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

/** Compra ya registrada de este paquete por esta cuenta en el
 *  día UTC de `nowMs` (por verifiedAt del servidor), o null.
 *  Las compras antiguas (USDC/ETH a otro precio) del mismo
 *  paquete hoy también cuentan: el límite es por paquete. */
function dailyLimitHit(db, userId, packageId, nowMs) {
  const today = utcDayKey(nowMs);
  for (const p of Object.values(db.purchases)) {
    if (!p || p.userId !== userId || p.packageId !== packageId) continue;
    const day = p.dayUtc || (p.verifiedAt ? utcDayKey(p.verifiedAt) : "");
    if (day === today) return p;
  }
  return null;
}

const DAILY_GOLD_CAP = 240;
const MAX_TX_AGE_MS = 60 * 60_000;

/** Oro comprado hoy (día UTC) por esta cuenta, todos los
 *  paquetes: el tope total diario es 240 (v0.134). */
function goldBoughtToday(db, userId, nowMs) {
  const today = utcDayKey(nowMs);
  let total = 0;
  for (const p of Object.values(db.purchases)) {
    if (!p || p.userId !== userId) continue;
    const day = p.dayUtc || (p.verifiedAt ? utcDayKey(p.verifiedAt) : "");
    if (day === today) total += Number(p.gold) || 0;
  }
  return total;
}

function dailyCapError(boughtToday) {
  return new Error(
    `daily_cap: tope diario de oro comprado alcanzado (${boughtToday}/${DAILY_GOLD_CAP} hoy entre todos los paquetes); no se acreditó nada. Vuelve tras el reinicio 00:00 UTC`,
  );
}

function dailyLimitError() {
  return new Error(
    "daily_limit: ya compraste este paquete hoy (1 por paquete y día UTC); no se acreditó nada. Vuelve tras el reinicio 00:00 UTC; los demás paquetes sí están disponibles hoy",
  );
}

/** Campos de reloj para la cuenta atrás del cliente. */
function clockFields(nowMs) {
  return { serverNow: nowMs, nextResetAt: nextUtcResetMs(nowMs) };
}

/** Campos del tope diario total para la tienda (visible con
 *  cuenta atrás: comprado hoy, tope y resto). */
function dailyFields(db, userId, nowMs) {
  const boughtToday = goldBoughtToday(db, userId, nowMs);
  return {
    dailyCap: DAILY_GOLD_CAP,
    boughtTodayGold: boughtToday,
    remainingTodayGold: Math.max(0, DAILY_GOLD_CAP - boughtToday),
  };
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

/** Comprueba tx+recibo contra el contrato de cobro: llamada a
 *  buyGold desde la wallet autenticada, monto exacto y evento
 *  GoldPurchased con comprador, paquete, oro y pago exactos
 *  (el reparto tesorería/referidor debe sumar el pago). */
function verifyContractTx({ tx, receipt, pkg, buyerAddress }) {
  if (!tx) throw new Error("tx_not_found: la transacción aún no se ve en la red");
  if (!receipt) throw new Error("tx_pending: la transacción aún no está confirmada");
  if (receipt.status !== "0x1")
    throw new Error("tx_reverted: la transacción falló on-chain");
  const from = lower(tx.from);
  if (from !== lower(buyerAddress))
    throw new Error("wrong_sender: el remitente no es tu wallet conectada");
  const contract = lower(GOLD_CONFIG.contractAddress);
  if (lower(tx.to) !== contract)
    throw new Error("wrong_destination: el destino no es el contrato de cobro");
  let value;
  try {
    value = BigInt(tx.value || "0x0");
  } catch {
    throw new Error("wrong_amount: monto ilegible en la transacción");
  }
  if (value !== ethWei(pkg))
    throw new Error(
      `wrong_amount: el monto no es el exacto del paquete (${pkg.eth} ETH)`,
    );
  const index = CONTRACT_PACKAGE_INDEX[pkg.id];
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

/** Verifica el pago contra la red (Base Sepolia): cadena,
 *  transacción y recibo por RPC público. */
async function verifyOnChain(txHash, pkg, buyerAddress, nowMs = Date.now()) {
  const chainHex = await rpc("eth_chainId", []);
  if (parseInt(chainHex, 16) !== GOLD_CONFIG.chainId)
    throw new Error(`wrong_chain: RPC en cadena ${chainHex}`);
  const [tx, receipt] = await Promise.all([
    rpc("eth_getTransactionByHash", [txHash]),
    rpc("eth_getTransactionReceipt", [txHash]),
  ]);
  const { from } = GOLD_CONFIG.contractAddress
    ? verifyContractTx({ tx, receipt, pkg, buyerAddress })
    : verifyTransferTx({ tx, receipt, pkg, walletAddresses: [buyerAddress] });
  // Anti-acaparamiento (v0.134): el bloque debe ser del día UTC
  // actual y tener menos de 1 hora. Un pago acaparado y
  // verificado otro día ya no acredita ni salta el límite.
  const block = receipt.blockNumber
    ? await rpc("eth_getBlockByNumber", [receipt.blockNumber, false])
    : null;
  const blockTs = block && block.timestamp
    ? parseInt(block.timestamp, 16) * 1000
    : null;
  if (!blockTs || !Number.isFinite(blockTs))
    throw new Error("tx_pending: aún no se ve el bloque de la transacción");
  assertTxFresh(blockTs, nowMs);
  return { from, blockTimestamp: blockTs };
}

/** Rechaza pagos viejos: otro día UTC o más de 1 hora. */
function assertTxFresh(blockTsMs, nowMs) {
  if (utcDayKey(blockTsMs) !== utcDayKey(nowMs) || nowMs - blockTsMs > MAX_TX_AGE_MS)
    throw new Error(
      "tx_too_old: el pago no es de hoy o tiene más de 1 hora; por seguridad no se acredita. Compra de nuevo y verifica al momento (el límite diario cuenta el día del pago)",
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
  return { version: 2, purchases: {}, balances: {}, intents: {}, migrated: {} };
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
  return db;
}

const round2 = (n) => Math.round(n * 100) / 100;

/** Sincroniza el libro mayor (v0.134, crítico 1). Pura sobre
 *  db para poder probarla. Primera vez: registra el saldo del
 *  cliente como inicial verificado (una sola vez, sin
 *  castigar) más las compras verificadas sin aplicar, que
 *  quedan marcadas aplicadas. Después: acredita lo ganado con
 *  tope por tiempo (25 + 12/h desde la última sincronización,
 *  máx. 400: misiones difíciles ~7/día y jefes ~1,8/h activa
 *  caben de sobra; un salto editado no) y descuenta lo
 *  gastado. Devuelve el saldo autoritativo y, si el hierro
 *  reportado salta de forma imposible, el tope al que el
 *  cliente debe recortarlo (plausibilidad de recursos). */
function syncBalanceDb(db, userId, body, nowMs) {
  const clientBalance = Math.max(0, Math.min(100000, Number(body.clientBalance) || 0));
  const pendingEarned = Math.max(0, Number(body.pendingEarned) || 0);
  const pendingSpent = Math.max(0, Number(body.pendingSpent) || 0);
  const snapshot = body.snapshot && typeof body.snapshot === "object" ? body.snapshot : {};
  let ledger = db.balances[userId];
  let initial = false;
  let creditedEarned = 0;
  let appliedSpent = 0;
  if (!ledger) {
    initial = true;
    let unapplied = 0;
    for (const p of Object.values(db.purchases)) {
      if (p && p.userId === userId && !p.applied) {
        unapplied += Number(p.gold) || 0;
        p.applied = true;
      }
    }
    ledger = {
      balance: round2(clientBalance + unapplied),
      initialAt: nowMs,
      lastSyncAt: nowMs,
      totalEarned: 0,
      totalSpent: 0,
      totalPurchased: unapplied,
      lastSnapshot: null,
    };
    db.balances[userId] = ledger;
  } else {
    const hours = Math.max(0, (nowMs - (ledger.lastSyncAt || nowMs)) / 3_600_000);
    const earnCap = Math.min(400, 25 + 12 * hours);
    creditedEarned = round2(Math.min(pendingEarned, earnCap));
    appliedSpent = round2(
      Math.min(pendingSpent, Math.max(0, ledger.balance + creditedEarned)),
    );
    ledger.balance = round2(ledger.balance + creditedEarned - appliedSpent);
    ledger.totalEarned = round2((ledger.totalEarned || 0) + creditedEarned);
    ledger.totalSpent = round2((ledger.totalSpent || 0) + appliedSpent);
    ledger.lastSyncAt = nowMs;
  }
  // Plausibilidad de hierro/recursos: saltos imposibles se
  // recortan en el cliente al tope devuelto. Topes generosos
  // (hierro tardío ~720/h de producción + botín; bienvenida y
  // reembolsos caben en la holgura inicial de 5000).
  const clamp = {};
  const prev = ledger.lastSnapshot;
  const hoursSnap = prev && prev.at
    ? Math.max(0, (nowMs - prev.at) / 3_600_000)
    : null;
  const iron = Number(snapshot.hierro);
  if (Number.isFinite(iron) && iron >= 0) {
    const cap = prev && Number.isFinite(prev.hierro)
      ? prev.hierro + 5000 + 9000 * (hoursSnap || 0)
      : 100000;
    if (iron > cap) clamp.hierro = Math.floor(cap);
  }
  for (const r of ["comida", "agua", "energia", "minerales"]) {
    const v = Number(snapshot[r]);
    if (Number.isFinite(v) && v > 50000) clamp[r] = 50000;
  }
  ledger.lastSnapshot = {
    at: nowMs,
    hierro: Number.isFinite(iron) ? Math.min(iron, clamp.hierro ?? iron) : (prev ? prev.hierro : null),
  };
  return {
    balance: ledger.balance,
    initial,
    creditedEarned,
    appliedSpent,
    clamp,
    ...dailyFields(db, userId, nowMs),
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
 *  (reintentos acotados; último recurso sin condición sobre la
 *  lectura más fresca, como en referidos). */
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
  const { db } = await blobRead();
  const result = mutator(db);
  if (result && result.__noWrite) return result.value;
  if (await blobWrite(db, null)) return result;
  return lastResult;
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
      ...dailyFields(db, userId, now),
      ...clockFields(now),
    };
  }
  if (action === "intent") {
    // Intención de compra registrada ANTES de firmar (v0.134):
    // deja constancia del día/paquete y avisa si el tope diario
    // ya no deja comprar ese paquete, sin cobrar nada.
    const pkg = packageById(body.packageId);
    if (!pkg) throw new Error("bad_package");
    const now = Date.now();
    return mutateDb((db) => {
      if (dailyLimitHit(db, userId, pkg.id, now))
        return { __noWrite: true, value: { error: dailyLimitError().message } };
      const bought = goldBoughtToday(db, userId, now);
      if (bought + pkg.gold > DAILY_GOLD_CAP)
        return { __noWrite: true, value: { error: dailyCapError(bought).message } };
      db.intents[`${userId}:${pkg.id}`] = { at: now, dayUtc: utcDayKey(now), packageId: pkg.id };
      return { intent: true, ...dailyFields(db, userId, now), ...clockFields(now) };
    });
  }
  if (action === "syncBalance") {
    const now = Date.now();
    return mutateDb((db) => syncBalanceDb(db, userId, body, now));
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
    const pkg = packageById(body.packageId);
    if (!pkg) throw new Error("bad_package");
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
    // Límite diario: si esta wallet ya compró este paquete hoy
    // (UTC), se rechaza sin acreditar aunque haya pagado. El
    // chequeo autoritativo se repite dentro de la mutación.
    if (dailyLimitHit(before, userId, pkg.id, Date.now()))
      throw dailyLimitError();
    const boughtBefore = goldBoughtToday(before, userId, Date.now());
    if (boughtBefore + pkg.gold > DAILY_GOLD_CAP)
      throw dailyCapError(boughtBefore);
    // Verificación completa antes de registrar nada: el pago
    // debe salir de la wallet autenticada (firma de sesión).
    const { from } = await verifyOnChain(txHash, pkg, userId);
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
      // Límite diario autoritativo (sin carreras entre dos
      // verificaciones simultáneas del mismo paquete) y tope
      // total de 240 de oro comprado al día (v0.134).
      if (dailyLimitHit(db, userId, pkg.id, now))
        return {
          __noWrite: true,
          value: { error: dailyLimitError().message },
        };
      const bought = goldBoughtToday(db, userId, now);
      if (bought + pkg.gold > DAILY_GOLD_CAP)
        return {
          __noWrite: true,
          value: { error: dailyCapError(bought).message },
        };
      const purchase = {
        txHash,
        userId,
        from,
        packageId: pkg.id,
        gold: pkg.gold,
        eth: pkg.eth,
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
      }
      return {
        purchase: publicPurchase(purchase),
        purchases: userPurchases(db, userId),
        balance: ledger ? ledger.balance : null,
        ...dailyFields(db, userId, now),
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
  try {
    const result = await handleAction(userId, body);
    if (result && result.error) return send(res, 400, result);
    return send(res, 200, { ok: true, ...result });
  } catch (error) {
    const message = String(error.message || "server_error");
    const clientError =
      /^(bad_|wrong_|tx_|hash_|wallet_|daily_limit|daily_cap)/.test(message);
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
  verifyWalletToken,
  migrateLegacyDb,
  verifyLegacyProof,
  handleAction,
  utcDayKey,
  nextUtcResetMs,
  dailyLimitHit,
  emptyDb,
  userPurchases,
  DAILY_GOLD_CAP,
  MAX_TX_AGE_MS,
  goldBoughtToday,
  assertTxFresh,
  syncBalanceDb,
  normalizeDb,
};
