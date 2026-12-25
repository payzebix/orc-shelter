// Pruebas de verificación de pago ETH y sesión por wallet.
// v0.221: token nuevo + V7 activo, Banco abierto, paquetes
// v7, migración 66,1 entregando el legacy, V6 legacy con
// corte al activar. v0.208: token nuevo + V6 activa, Banco abierto, paquetes
// v6, migración 319,1 convertida una sola vez sin doble
// derecho y retiro 30/70.
// v0.206: sesiones v2 dominio+nonce+24 h+revocación, depósito
// pausado hasta V6, allowance 1,25/h, oro inicial no
// redimible, fundición por tiempo con tope global, intención
// de quema, todos los logs, venta sin doble descuento, RPC
// con fallback y confirmaciones seguras.
// v0.184: V5 activo (compra con descuento, venta, quema
// forzada, mint acotado, V4 legacy con corte y conversión sin
// doble derecho). v0.183: regresiones de la auditoría (C1 oro
// gratis 0 ETH declarando v4:2, C2 syncBalance sin saldo
// declarado ni suelo por llamada, C3 fuente única con recorte
// por GGOLD, A3 rutas legacy cerradas tras el corte, A4
// fundición validada, A5 Blob sin reescritura incondicional).
// Uso: node api/gold.test.js  (sin red: fetch simulado)
"use strict";
const assert = require("node:assert");

process.env.SUPABASE_URL = "https://mock.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-service-key";
const gold = require("./gold.js");
const { GOLD_CONFIG, packageById, ethWei, verifyTransferTx, verifyContractTx,
  verifyWalletToken, migrateLegacyDb, handleAction,
  assertTxFresh, syncBalanceDb, verifyV4Tx, v4PackageIndex,
  verifyV5Tx, v5PackageIndex, verifyV6Tx, v6PackageIndex,
  verifyV7Tx, v7PackageIndex, V6_PACKAGE_CREDIT_CUTOFF_MS,
  V4_CREDIT_CUTOFF_MS, V5_DEPLOYED,
  verifyOnChain, LEGACY_CREDIT_CUTOFF_MS, mutateDb, rateLimited,
  V5_PACKAGE_CREDIT_CUTOFF_MS, rpc, clientIp,
  persistentRateLimited, sessionRevoked, revokeSessionDb,
  createBurnIntentDb, addressFromPrivateKey, selectorOf,
  signLegacyTx, LEGACY_LOG_CUTOFF_MS, issueSessionChallengeDb,
  checkSessionChallengeDb, burnDescriptorPriceRange,
  GOLD_ACTIONS, SMELTERY_UNVERIFIED_GLOBAL_DAILY_CAP,
  keccak256, BANK_EVENT_TOPICS, BANK_SPEND_CATEGORY, bankStatus,
  parseBankLogs, bankCreditSmelteryCalldata,
  bankCreditEarnedCalldata, bankDebitConsumptionCalldata,
  bankPackageIndex, BANK_DEPLOY_BLOCK, activeBankAddress } =
  gold._test;

const TREASURY = "0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77";
const PLAYER = "0x1111111111111111111111111111111111111111";
const OTHER = "0x2222222222222222222222222222222222222222";
const USER = PLAYER; // identidad v0.146: dirección de la wallet
const HASH = "0x" + "ab".repeat(32);
const HASH_OLD = "0x" + "cd".repeat(32);

assert.equal(GOLD_CONFIG.treasury, TREASURY);
assert.equal(GOLD_CONFIG.chainId, 84532);
assert.equal(GOLD_CONFIG.pricePerGoldEth, 0.005);
// V1 desplegado con límites (ya no se usa), V2 desplegado
// con precios viejos (v0.159, bloque 74815013) y V3
// configurable desplegado (v0.162, bloque 74829256).
assert.equal(GOLD_CONFIG.legacyContractAddress, "0x515F37Ba5e65E43b61201998B7EBbc279d0f0A06");
assert.equal(GOLD_CONFIG.contractAddressV2, "0xa8D68015EAdbE0A1f3Fe8A05CbE2d934333e54b0");
assert.equal(GOLD_CONFIG.contractAddressV3, "0xD80756982942C3Ceb1AeF2695Fb561d8e8f1254d");
// Prototipo V4 desplegado (v0.173, legacy) y V5 DESPLEGADO y
// activo (v0.184): GGOLD V5 + economía V5.
assert.equal(GOLD_CONFIG.tokenAddress, "0x381B1f12566ce3C429Ca3369f16991A0b0a9EA7E");
assert.equal(GOLD_CONFIG.economyAddressV4, "0xae37105d3462C615C2139A35638f0A3593357568");
assert.equal(GOLD_CONFIG.tokenAddressV5, "0x9E5174FDc5b06df3a0e0d3d451F5a643dBE1BC4D");
assert.equal(GOLD_CONFIG.economyAddressV5, "0x3Cf20d904715E64d1d76286a984BB8E756736d10");
assert.equal(GOLD_CONFIG.tokenV5DeployBlock, 74844514);
assert.equal(GOLD_CONFIG.economyV5DeployBlock, 74844519);
assert.equal(GOLD_CONFIG.setMinterV5Block, 74844544);
assert.equal(V5_DEPLOYED, true);
assert.equal(v5PackageIndex("v5:2"), 2);
assert.equal(v6PackageIndex("v6:2"), 2);
assert.equal(v6PackageIndex("v5:2"), null);
assert.equal(GOLD_CONFIG.tokenAddressV6, "0x41D6a14D05D0673734c64859335bD8095Bc0f5e3");
assert.equal(GOLD_CONFIG.economyAddressV6, "0x70899A514ecCcc6F6a735c079a53F69C524E4988");
assert.equal(GOLD_CONFIG.tokenV6DeployBlock, 74976398);
assert.equal(GOLD_CONFIG.economyV6DeployBlock, 74976424);
assert.equal(GOLD_CONFIG.setMinterV6Block, 74976448);
assert.equal(GOLD_CONFIG.v6SeededLiquidityEth, 2);
assert.equal(GOLD_CONFIG.v6MigrationGold, 319.1);
assert.equal(GOLD_CONFIG.v6MigrationRegisterBlock, 74976457);
assert.equal(GOLD_CONFIG.economyAddressV6Abandoned, "0x16BF5b058D7AeaE9D0DC2Dc8ED5e2B626D65ddBA");
// V7 ACTIVO con token nuevo (v0.221).
assert.equal(v7PackageIndex("v7:2"), 2);
assert.equal(v7PackageIndex("v6:2"), null);
assert.equal(GOLD_CONFIG.v7Active, false); // V7 legacy desde v0.232
assert.equal(GOLD_CONFIG.tokenAddressV7, "0x034E33c0b7C9f453fF6ca4Bf3d0D30099b47e7dF");
assert.equal(GOLD_CONFIG.economyAddressV7, "0x62DF74d3BcF0944C3F3e4fd99b618aBa2dB66F4E");
assert.equal(GOLD_CONFIG.tokenV7DeployBlock, 75098390);
assert.equal(GOLD_CONFIG.economyV7DeployBlock, 75098395);
assert.equal(GOLD_CONFIG.legacyTokenAddressV7, "0x41D6a14D05D0673734c64859335bD8095Bc0f5e3");
assert.equal(GOLD_CONFIG.setMinterV7Block, 75098399);
assert.equal(GOLD_CONFIG.v7MinterActivated, true);
assert.equal(GOLD_CONFIG.v7MigrationGold, 66.1);
assert.equal(GOLD_CONFIG.v7MigrationRegisterBlock, 75098424);
assert.equal(GOLD_CONFIG.v7SpotPriceEthPerGold, 0.00509);
assert.equal(GOLD_CONFIG.v7WithdrawFeeBps, 3000);
assert.equal(GOLD_CONFIG.v7SellDailyCapGlobalGold, 240);
assert.equal(GOLD_CONFIG.economyAddressV7Abandoned, "0x143B20b02b410bEc9a37AdbbC1eFBCFD8D9a5f45");
assert.equal(v5PackageIndex("v4:2"), null);
assert.equal(GOLD_CONFIG.founderWallet, "0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924");
assert.equal(v4PackageIndex("v4:1"), 1);
assert.equal(v4PackageIndex("contract:1"), null);
// Montos exactos en wei por paquete con descuento (v0.161):
// 20 = 0,1, 110 = 0,5 (+10% extra), 240 = 1,0 ETH (+20%).
assert.equal(ethWei(packageById("oro_20")), 100000000000000000n);
assert.equal(ethWei(packageById("oro_110")), 524000000000000000n);
assert.equal(ethWei(packageById("oro_240")), 1091000000000000000n);
assert.equal(packageById("oro_20").bonusPct, 0);
assert.equal(packageById("oro_110").bonusPct, 5);
assert.equal(packageById("oro_240").bonusPct, 10);
assert.equal(packageById("oro_650"), null);

const pkg = packageById("oro_110");
const goodTx = {
  from: PLAYER,
  to: TREASURY,
  value: "0x" + ethWei(pkg).toString(16),
  input: "0x",
};
const goodReceipt = { status: "0x1", to: TREASURY, logs: [], blockNumber: "0x10" };
const wallets = [PLAYER];

// Acepta la transferencia correcta.
assert.deepEqual(
  verifyTransferTx({ tx: goodTx, receipt: goodReceipt, pkg, walletAddresses: wallets }),
  { from: PLAYER },
);
// Rechaza monto incorrecto (ni 1 wei de más ni de menos).
for (const delta of [1n, -1n]) {
  assert.throws(
    () =>
      verifyTransferTx({
        tx: { ...goodTx, value: "0x" + (ethWei(pkg) + delta).toString(16) },
        receipt: goodReceipt, pkg, walletAddresses: wallets,
      }),
    /wrong_amount/,
  );
}
// Rechaza destino incorrecto.
assert.throws(
  () =>
    verifyTransferTx({
      tx: { ...goodTx, to: OTHER },
      receipt: { ...goodReceipt, to: OTHER }, pkg, walletAddresses: wallets,
    }),
  /wrong_destination/,
);
// Rechaza remitente que no es la wallet autenticada.
assert.throws(
  () =>
    verifyTransferTx({
      tx: { ...goodTx, from: OTHER },
      receipt: goodReceipt, pkg, walletAddresses: wallets,
    }),
  /wrong_sender/,
);
// Rechaza calldata (no es transferencia nativa) y recibo fallido.
assert.throws(
  () =>
    verifyTransferTx({
      tx: { ...goodTx, input: "0xa9059cbb" },
      receipt: goodReceipt, pkg, walletAddresses: wallets,
    }),
  /wrong_calldata/,
);
assert.throws(
  () =>
    verifyTransferTx({
      tx: goodTx,
      receipt: { ...goodReceipt, status: "0x0" }, pkg, walletAddresses: wallets,
    }),
  /tx_reverted/,
);

// ---- Sesión v2 firmada por la wallet (v0.206): dominio +
// nonce + 24 h. Vector clave 0x00…01 -> 0x7E5F…5Bdf.
{
  const payload = {
    v: 2,
    address: "0x7e5f4552091a69125d5dfcb7b8c2659029395bdf",
    domain: "orc-shelter.vercel.app",
    nonce: "00112233445566778899aabbccddeeff",
    issuedAt: Date.parse("2026-12-22T00:00:00.000Z"),
    expiresAt: Date.parse("2026-12-23T00:00:00.000Z"),
    signature:
      "0x0d38bf9bd53fc34c0688a09544e4ab6e0ed991e135bf4f19acaf461284020e1c5d14a258c2866341f496e9d5006d9e445dbe08043e8c4e5f4df713af8c9b07901b",
  };
  const token = Buffer.from(JSON.stringify(payload)).toString("base64url");
  if (Date.now() >= payload.issuedAt && Date.now() < payload.expiresAt) {
    const session = verifyWalletToken(token, { headers: {} });
    assert.equal(session.userId, payload.address);
    assert.equal(session.domain, payload.domain);
    assert.equal(session.nonce, payload.nonce);
    const forged = Buffer.from(
      JSON.stringify({ ...payload, address: PLAYER }),
    ).toString("base64url");
    assert.throws(() => verifyWalletToken(forged, { headers: {} }), /bad_signature/);
    // Dominio firmado distinto sin Origin coincidente: fuera.
    const otherDomain = Buffer.from(
      JSON.stringify({ ...payload, domain: "evil.example" }),
    ).toString("base64url");
    assert.throws(
      () => verifyWalletToken(otherDomain, { headers: {} }),
      /bad_domain/,
    );
    // v0.220 A5: ni con Origin/Referer del atacante coincide.
    assert.throws(
      () => verifyWalletToken(otherDomain, { headers: {
        origin: "https://evil.example",
        referer: "https://evil.example/login",
      } }),
      /bad_domain/,
    );
    // Sesión con fecha futura: fuera aunque la firma fuese
    // válida (sobrevivía a revoke-all y se activaba después).
    const future = Buffer.from(JSON.stringify({
      ...payload,
      issuedAt: Date.now() + 3600_000,
      expiresAt: Date.now() + 25 * 3600_000,
    })).toString("base64url");
    assert.throws(
      () => verifyWalletToken(future, { headers: {} }), /bad_token/);
    // Revocación por nonce y por época.
    const secDb = {};
    assert.equal(sessionRevoked(secDb, session), false);
    revokeSessionDb(secDb, session, false, payload.issuedAt + 1000);
    assert.equal(sessionRevoked(secDb, session), true);
  } else if (Date.now() >= payload.expiresAt) {
    assert.throws(() => verifyWalletToken(token, { headers: {} }), /expired/);
  }
  // Sesión v1 de 7 días: ya no vale aunque no haya expirado.
  const v1 = Buffer.from(JSON.stringify({
    v: 1, address: payload.address,
    issuedAt: Date.now() - 1000,
    expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
    signature: payload.signature,
  })).toString("base64url");
  assert.throws(() => verifyWalletToken(v1, { headers: {} }), /bad_token/);
  assert.throws(() => verifyWalletToken(""), /no_token/);
  assert.throws(() => verifyWalletToken("basura"), /bad_token/);
  // IP de plataforma manda sobre x-forwarded-for falsificado
  // (solo en Vercel, run-7 #101).
  process.env.VERCEL = "1";
  assert.equal(clientIp({ headers: {
    "x-vercel-forwarded-for": "203.0.113.9",
    "x-forwarded-for": "1.2.3.4, 203.0.113.9",
  } }), "203.0.113.9");
  delete process.env.VERCEL;
  // Rate-limit persistente por minuto en DB.
  const rateDb = {};
  assert.equal(persistentRateLimited(rateDb, "wallet:x", 2, 120_000), false);
  assert.equal(persistentRateLimited(rateDb, "wallet:x", 2, 120_000), false);
  assert.equal(persistentRateLimited(rateDb, "wallet:x", 2, 120_000), true);
  assert.equal(persistentRateLimited(rateDb, "wallet:x", 2, 180_000), false);
}

// ---- Verificación del evento del contrato de cobro
{
  const contract = "0xa8D68015EAdbE0A1f3Fe8A05CbE2d934333e54b0";
  GOLD_CONFIG.contractAddressV2 = contract;
  const word = (n) => BigInt(n).toString(16).padStart(64, "0");
  const topicAddr = (a) => "0x" + "0".repeat(24) + a.slice(2).toLowerCase();
  const paid = ethWei(pkg);
  const referralWei = (paid * 500n) / 10000n;
  const log = {
    address: contract,
    topics: [
      "0x3634e2d8c94c330cef3b53b8b205ef876c5b902e171d6bea8bb6c0faac9a4009",
      topicAddr(PLAYER),
      "0x" + word(1),
      topicAddr(OTHER),
    ],
    data: "0x" + word(110) + word(paid) + word(referralWei) +
      word(paid - referralWei),
  };
  const tx = { from: PLAYER, to: contract, value: "0x" + paid.toString(16), input: "0x70a55c20" };
  const receipt = { status: "0x1", to: contract, logs: [log], blockNumber: "0x10" };
  assert.deepEqual(
    verifyContractTx({ tx, receipt, pkg, buyerAddress: PLAYER }),
    { from: PLAYER, referrer: OTHER },
  );
  assert.throws(
    () => verifyContractTx({ tx: { ...tx, from: OTHER }, receipt, pkg, buyerAddress: PLAYER }),
    /wrong_sender/,
  );
  assert.throws(
    () => verifyContractTx({ tx, receipt: { ...receipt, logs: [] }, pkg, buyerAddress: PLAYER }),
    /wrong_event/,
  );
  // La integración de abajo simula la vía actual:
  // transferencia directa a la tesorería a los precios nuevos,
  // y una compra V2 antigua a los precios viejos.
}

// ---- Migración de la cuenta anterior a la wallet
{
  const legacyDb = {
    version: 2,
    purchases: {
      [HASH_OLD]: { txHash: HASH_OLD, userId: "did:anterior", from: OTHER, packageId: "oro_20", gold: 20, verifiedAt: 1, applied: true },
    },
    balances: { "did:anterior": { balance: 33, totalPurchased: 20, totalEarned: 5, totalSpent: 2, initial: 10 } },
    intents: { "did:anterior:oro_20": { at: 1 } },
    migrated: {},
  };
  assert.equal(migrateLegacyDb(legacyDb, PLAYER, "did:anterior", OTHER), true);
  assert.equal(legacyDb.balances[PLAYER].balance, 33);
  assert.equal(legacyDb.balances["did:anterior"], undefined);
  assert.equal(legacyDb.purchases[HASH_OLD].userId, PLAYER);
  assert.ok(legacyDb.intents[PLAYER + ":oro_20"]);
  // Segunda vez a otra wallet: no se entrega.
  assert.equal(migrateLegacyDb(legacyDb, OTHER, "did:anterior", OTHER), false);
}

// ---- Integración handleAction con fetch simulado (Blob/RPC)
let db = {
  version: 1,
  balances: { [USER]: { balance: 10, initial: 10 } },
  purchases: {
    [HASH_OLD]: {
      txHash: HASH_OLD, userId: USER, from: PLAYER, packageId: "oro_20",
      gold: 20, usdc: 1, chainId: 84532, verifiedAt: 1000, applied: true,
    },
  },
};
// Compra simulada vía contrato (V2 antiguo a precios viejos
// o V3 futuro): tx a buyGold + recibo con evento
// GoldPurchased exacto del paquete.
const CONTRACT_V2 = "0xa8D68015EAdbE0A1f3Fe8A05CbE2d934333e54b0";
const PKG_INDEX = { oro_20: 0, oro_110: 1, oro_240: 2 };
function contractPurchase(p, paidOverride) {
  const word = (n) => BigInt(n).toString(16).padStart(64, "0");
  const topicAddr = (a) => "0x" + "0".repeat(24) + a.slice(2).toLowerCase();
  const paid = paidOverride ?? ethWei(p);
  const referralWei = (paid * 500n) / 10000n;
  return {
    tx: {
      from: PLAYER, to: CONTRACT_V2,
      value: "0x" + paid.toString(16), input: "0x70a55c20",
    },
    receipt: {
      status: "0x1", to: CONTRACT_V2, blockNumber: "0x10",
      logs: [{
        address: CONTRACT_V2,
        topics: [
          "0x3634e2d8c94c330cef3b53b8b205ef876c5b902e171d6bea8bb6c0faac9a4009",
          topicAddr(PLAYER), "0x" + word(PKG_INDEX[p.id]), topicAddr(OTHER),
        ],
        data: "0x" + word(p.gold) + word(paid) + word(referralWei) +
          word(paid - referralWei),
      }],
    },
  };
}
// Vía actual (v0.161): transferencia directa a la tesorería
// a los precios con descuento, sin calldata.
function directPurchase(p) {
  return {
    tx: {
      from: PLAYER, to: TREASURY,
      value: "0x" + ethWei(p).toString(16), input: "0x",
    },
    receipt: { status: "0x1", to: TREASURY, blockNumber: "0x10", logs: [] },
  };
}
let mock = directPurchase(pkg);
let mockTx = mock.tx;
let mockReceipt = mock.receipt;
let mockBlockSec = null; // null = ahora
let mockGgoldWei = 0n;
let mockBankWei = 0n;
let dbVersion = 1;
// Partida servidor mock mutable: por defecto sin celdas
// (solo digs para acelerar); el bloque de claim de
// Fundición la sustituye por una con sala válida, porque
// desde ronda 11 la fundición se deriva de esta partida
// y sin sala el tope es el Sybil de 1/día.
let mockSaveState = { orcs: [], inventory: {}, upgrades: {},
  digs: [{ cell: 5, progress: 10, total: 100 },
    { cell: 9, progress: 10, total: 100 }] };
function supabaseDocsResponse(u, opts) {
  if (u.includes("/rest/v1/ghorzun_saves"))
    return new Response(JSON.stringify([{
      state: JSON.stringify(mockSaveState),
      version: 1, updated_at: new Date().toISOString(),
    }]), { status: 200 });
  if (!u.includes("/rest/v1/ghorzun_docs")) return null;
  const key = new URL(u).searchParams.get("key") || "";
  if (key !== "eq.gold") return new Response("[]", { status: 200 });
  if (!opts.method || opts.method === "GET")
    return new Response(JSON.stringify([{ doc: db, version: dbVersion }]),
      { status: 200 });
  const body = JSON.parse(opts.body);
  db = body.doc;
  dbVersion = Number(body.version) || dbVersion + 1;
  return new Response(JSON.stringify([{ doc: db, version: dbVersion }]),
    { status: 200 });
}
global.fetch = async (url, opts = {}) => {
  const u = String(url);
  const docRes = supabaseDocsResponse(u, opts);
  if (docRes) return docRes;
  if (u.includes("sepolia.base.org") || u.includes("publicnode.com") || u.includes("drpc.org")) {
    const parsedBody = JSON.parse(opts.body);
    if (Array.isArray(parsedBody)) {
      const out = [];
      for (const call of parsedBody) {
        const r = await global.fetch(url, { ...opts,
          body: JSON.stringify(call) });
        out.push(await r.json());
      }
      return new Response(JSON.stringify(out), { status: 200 });
    }
    const { method } = parsedBody;
    const result =
      method === "eth_call"
        ? (String(JSON.parse(opts.body).params[0].to || "").toLowerCase() ===
            // Saldo en el Banco ACTIVO (BankV7): el mock lo
            // servía solo en bankV5Address y fetchBankState
            // lee activeBankAddress(), así que el handler
            // veía saldo 0 y la intención salía
            // burn_intent_uncovered pese a mockBankWei=100.
            activeBankAddress().toLowerCase()
            ? "0x" + (JSON.parse(opts.body).params[0].data.startsWith(
                selectorOf("goldBalanceOf(address)"))
                ? mockBankWei : 0n).toString(16).padStart(64, "0")
            : (JSON.parse(opts.body).params[0].data.startsWith(selectorOf("migrationEntitlement(address)")) ||
            JSON.parse(opts.body).params[0].data.startsWith(selectorOf("migrationRemaining(address)")) ||
            JSON.parse(opts.body).params[0].data.startsWith(selectorOf("walletGoldLocked(address)")) ||
            JSON.parse(opts.body).params[0].data.startsWith(selectorOf("goldBalanceOf(address)")) ||
            JSON.parse(opts.body).params[0].data.startsWith(selectorOf("migrationClaimed(address)")))
            ? "0x" + "0".repeat(64)
            : JSON.parse(opts.body).params[0].data.startsWith("0x70a08231")
            ? "0x" + mockGgoldWei.toString(16).padStart(64, "0")
            : JSON.parse(opts.body).params[0].data.startsWith("0xc216212a")
            ? (() => {
                const idx = Number(BigInt(
                  "0x" + JSON.parse(opts.body).params[0].data.slice(10),
                ));
                const pkgs = [[20n, 0n], [110n, 909n], [240n, 1667n]];
                const [g, d] = pkgs[idx] || [20n, 0n];
                const w = (n) => n.toString(16).padStart(64, "0");
                // V4 legacy: packages = (oro, activo); V5:
                // (oro, descuentoBps, activo).
                const to = String(
                  JSON.parse(opts.body).params[0].to || "",
                ).toLowerCase();
                return to === GOLD_CONFIG.economyAddressV4.toLowerCase()
                  ? "0x" + w(g * 10n ** 18n) + w(1n)
                  : "0x" + w(g * 10n ** 18n) + w(d) + w(1n);
              })()
            : JSON.parse(opts.body).params[0].data.startsWith("0xfa7c0d3a")
            ? "0x" + (500).toString(16).padStart(64, "0")
            : "0x" + (1800000000000000000n).toString(16).padStart(64, "0"))
      : method === "eth_chainId" ? "0x14a34"
      : method === "eth_blockNumber" ? "0x20"
      : method === "eth_getTransactionByHash" ? mockTx
      : method === "eth_getTransactionReceipt" ? mockReceipt
      : method === "eth_getBlockByNumber"
        ? { timestamp: "0x" + (mockBlockSec ?? Math.floor(Date.now() / 1000)).toString(16) }
      : null;
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: parsedBody.id ?? 1, result }), {
      status: 200,
    });
  }
  throw new Error("fetch no simulado: " + u);
};

(async () => {
  // Historial compatible: la compra USDC antigua sale marcada legacy.
  const hist = await handleAction(USER, { action: "history" });
  assert.equal(hist.purchases.length, 1);
  assert.equal(hist.purchases[0].usdc, 1);
  assert.equal(hist.purchases[0].eth, 0);
  assert.equal(hist.purchases[0].legacy, true);
  assert.equal(hist.purchases[0].currency, "USDC");

  // C1 REGRESIÓN (v0.183 + v0.184): transferencia de 0 ETH a
  // la tesorería declarando paquete v5:2 (o v4:2) acredita 0.
  {
    mockTx = { from: PLAYER, to: TREASURY, value: "0x0", input: "0x" };
    mockReceipt = { status: "0x1", to: TREASURY, blockNumber: "0x10", logs: [] };
    const before = Object.keys(db.purchases).length;
    await assert.rejects(
      handleAction(USER, {
        action: "verify", txHash: "0x" + "00".repeat(32), packageId: "v5:2",
      }),
      /wrong_destination/,
    );
    await assert.rejects(
      handleAction(USER, {
        action: "verify", txHash: "0x" + "01".repeat(32), packageId: "v4:2",
      }),
      /wrong_destination/,
    );
    assert.equal(Object.keys(db.purchases).length, before);
    // eth=0 también se rechaza en la verificación directa.
    assert.throws(
      () => verifyTransferTx({
        tx: mockTx, receipt: mockReceipt,
        pkg: { id: "v5:2", gold: 240, eth: 0 }, walletAddresses: wallets,
      }),
      /wrong_amount/,
    );
    // v0.232: Banco activo; intención bank aceptada y
    // paquetes legacy v7/v6/v5 rechazados.
    const intent = await handleAction(USER, {
      action: "intent", packageId: "bank:2",
    });
    assert.equal(intent.intent, true);
    await assert.rejects(
      handleAction(USER, { action: "intent", packageId: "v7:2" }),
      /bad_package/,
    );
    await assert.rejects(
      handleAction(USER, { action: "intent", packageId: "v6:2" }),
      /bad_package/,
    );
    await assert.rejects(
      handleAction(USER, { action: "intent", packageId: "v5:2" }),
      /bad_package/,
    );
    assert.equal(GOLD_CONFIG.bankDepositPausedUntilV6, false);
    assert.equal(GOLD_CONFIG.bankWithdrawPausedUntilV6, false);
    assert.equal(GOLD_CONFIG.withdrawFeeBps, 3000);
    assert.equal(GOLD_CONFIG.withdrawPlayerPct, 70);
    assert.equal(GOLD_CONFIG.v6Deployed, true);
    assert.equal(GOLD_CONFIG.v6MinterActivated, true);
  }

  // A3: rutas legacy (directa/V2/V3) con bloque POSTERIOR al
  // corte ya no acreditan a precio fijo.
  {
    mock = directPurchase(pkg);
    mockTx = mock.tx; mockReceipt = mock.receipt;
    mockBlockSec = Math.floor(LEGACY_CREDIT_CUTOFF_MS / 1000) + 60;
    await assert.rejects(
      handleAction(USER, { action: "verify", txHash: HASH, packageId: "oro_110" }),
      /legacy_route_closed/,
    );
    mockBlockSec = null;
  }
  // La misma compra legacy ANTES del corte (y dentro de la
  // frescura de 1 h) sí se honra: verifyOnChain con reloj
  // inyectado de entonces.
  {
    mock = directPurchase(pkg);
    mockTx = mock.tx; mockReceipt = mock.receipt;
    mockBlockSec = Math.floor(LEGACY_CREDIT_CUTOFF_MS / 1000) - 600;
    const ok = await verifyOnChain(
      HASH, pkg, USER, LEGACY_CREDIT_CUTOFF_MS - 300_000,
    );
    assert.equal(ok.from, PLAYER);
    assert.equal(ok.paidEth, 0.524);
    mockBlockSec = null;
  }
  // Hash ya acreditado de antes sigue idempotente sin re-verificar.
  db.purchases[HASH] = {
    txHash: HASH, userId: USER, from: PLAYER, packageId: "oro_110",
    gold: 110, eth: 0.5, chainId: 84532,
    verifiedAt: Date.now(), applied: true,
  };
  const repeat = await handleAction(USER, {
    action: "verify", txHash: HASH, packageId: "oro_110",
  });
  assert.equal(repeat.alreadyCredited, true);
  await assert.rejects(
    handleAction(OTHER, { action: "verify", txHash: HASH, packageId: "oro_110" }),
    /hash_already_credited/,
  );

  // Historial con reloj del servidor.
  const hist2 = await handleAction(USER, { action: "history" });
  assert.ok(hist2.serverNow > 0);
  assert.ok(hist2.nextResetAt > hist2.serverNow);
  assert.equal(new Date(hist2.nextResetAt).getUTCHours(), 0);

  // ANTIGÜEDAD: pago de hace más de 1 hora se rechaza
  // (anti-acaparamiento); cruzar el 00:00 UTC ya no importa.
  assert.throws(() => assertTxFresh(Date.now() - 61 * 60_000, Date.now()), /tx_too_old/);
  assert.throws(
    () => assertTxFresh(Date.now() - 24 * 60 * 60_000, Date.now()),
    /tx_too_old/,
  );
  assertTxFresh(Date.now() - 5 * 60_000, Date.now());

  // LIBRO MAYOR (v0.183 C2 + v0.206 anti-alt): el saldo
  // inicial NO acepta lo declarado (ni 100000): 10 de partida
  // no redimibles + compras verificadas sin aplicar.
  const ledgerDb = {
    version: 2, balances: {}, intents: {},
    purchases: {
      [HASH_OLD]: {
        txHash: HASH_OLD, userId: USER, packageId: "oro_20",
        gold: 20, eth: 0.1, verifiedAt: Date.now(), applied: false,
      },
    },
  };
  const t0 = Date.now();
  const mig = syncBalanceDb(ledgerDb, USER,
    { clientBalance: 100000, pendingEarned: 0, pendingSpent: 0, snapshot: { hierro: 100 } }, t0);
  assert.equal(mig.initial, true);
  assert.equal(mig.balance, 30); // 10 + 20 verificados, no 100000
  assert.equal(ledgerDb.purchases[HASH_OLD].applied, true);
  // REGRESIÓN C2/v0.206 + v0.220: repetir sync no fabrica
  // oro y una wallet fresca ya NO nace con allowance
  // instantáneo (antes 8: 63 wallets drenaban el global);
  // el allowance se gana a 1,25/h.
  let repeatedCredited = 0;
  for (let i = 0; i < 50; i++) {
    const r = syncBalanceDb(ledgerDb, USER,
      { clientBalance: 99999, pendingEarned: 25, pendingSpent: 0, snapshot: { hierro: 999999 } }, t0);
    repeatedCredited += r.creditedEarned;
    assert.ok(r.clamp.hierro === undefined || r.clamp.hierro <= 3600);
  }
  assert.equal(repeatedCredited, 0); // v0.220: sin allowance instantáneo
  assert.equal(ledgerDb.balances[USER].balance, 30);
  // Una hora después solo hay 1,25 más de allowance.
  const syncHour = syncBalanceDb(ledgerDb, USER,
    { clientBalance: 99999, pendingEarned: 100, pendingSpent: 5, snapshot: { hierro: 200 } },
    t0 + 60 * 60_000);
  assert.equal(syncHour.creditedEarned, 1.25);
  assert.equal(syncHour.balance, 26.25); // 30 + 1,25 ganado - 5 gastado
  // Hierro: repetir el snapshot inflado no sube el tope sin
  // que pase tiempo (allowance acumulativo, sin suelo).
  const ironDb = { version: 2, balances: {}, intents: {}, purchases: {} };
  syncBalanceDb(ironDb, USER, { snapshot: { hierro: 600 } }, t0);
  for (let i = 0; i < 20; i++) {
    const r = syncBalanceDb(ironDb, USER, { snapshot: { hierro: 999999 } }, t0);
    assert.ok(r.clamp.hierro <= 3600);
  }
  const ironLater = syncBalanceDb(ironDb, USER,
    { snapshot: { hierro: 999999 } }, t0 + 60 * 60_000);
  assert.ok(ironLater.clamp.hierro <= 3600 + 7000);

  // ---- V5 DESPLEGADO y activo (v0.184): compra con
  // descuento verificada por PackagePurchased V5 (110 oro al
  // ancla = 0,5005556 ETH, paga como 100), quema forzada y
  // venta registradas, reclamo de migración acotado; el V4
  // legacy solo honra bloques anteriores al corte.
  {
    const V5 = GOLD_CONFIG.economyAddressV5;
    const V4 = GOLD_CONFIG.economyAddressV4;
    const word = (n) => BigInt(n).toString(16).padStart(64, "0");
    const topicAddr = (a) => "0x" + "0".repeat(24) + a.slice(2).toLowerCase();
    // Cotización V5 al ancla para 110 con descuento 909 bps.
    const cost = 500555611172289519n;
    const liq = (cost * 6000n) / 10000n;
    const fou = (cost * 1000n) / 10000n;
    const tre = cost - liq - fou;
    const v5Log = {
      address: V5,
      topics: [
        "0x24bcf35801492deaaffe02d2f0b29bb969a344dc941a5896bceb646cd3060e86",
        topicAddr(PLAYER), "0x" + word(1), topicAddr("0x" + "0".repeat(40)),
      ],
      data: "0x" + word(110n * 10n ** 18n) + word(cost) + word(liq) +
        word(tre) + word(fou) + word(0n) + word(5000000000000000n),
    };
    const v5Tx = {
      from: PLAYER, to: V5, value: "0x" + cost.toString(16),
      input: "0x8734af1a",
    };
    const v5Receipt = {
      status: "0x1", to: V5, blockNumber: "0x10", logs: [v5Log],
    };
    const v5Pkg = {
      id: "v5:1", gold: 110, eth: 0, contractIndex: 1, v5: true,
      discountBps: 909,
    };
    const verified = verifyV5Tx({
      tx: v5Tx, receipt: v5Receipt, pkg: v5Pkg, buyerAddress: PLAYER,
    });
    assert.equal(verified.from, PLAYER);
    assert.ok(Math.abs(verified.paidEth - 0.5005556) < 1e-6);
    assert.throws(
      () => verifyV5Tx({
        tx: { ...v5Tx, from: OTHER }, receipt: v5Receipt,
        pkg: v5Pkg, buyerAddress: PLAYER,
      }),
      /wrong_sender/,
    );
    // Reparto que no suma el coste: rechazado.
    assert.throws(
      () => verifyV5Tx({
        tx: v5Tx,
        receipt: {
          ...v5Receipt,
          logs: [{ ...v5Log, data: "0x" + word(110n * 10n ** 18n) +
            word(cost) + word(liq) + word(tre) + word(fou) +
            word(1n) + word(0n) }],
        },
        pkg: v5Pkg, buyerAddress: PLAYER,
      }),
      /wrong_event/,
    );
    mockTx = v5Tx; mockReceipt = v5Receipt;
    const HASH_V5 = "0x" + "44".repeat(32);
    // Compra V5 anterior al corte: se honra (reloj inyectado).
    mockBlockSec = Math.floor(V5_PACKAGE_CREDIT_CUTOFF_MS / 1000) - 600;
    const honored = await verifyOnChain(
      HASH_V5, v5Pkg, USER, V5_PACKAGE_CREDIT_CUTOFF_MS - 300_000,
    );
    assert.equal(honored.goldTotal, 110);
    // Posterior al corte: legacy cerrada, depositar va por V7.
    mockBlockSec = Math.floor(V5_PACKAGE_CREDIT_CUTOFF_MS / 1000) + 60;
    await assert.rejects(
      verifyOnChain(
        HASH_V5, v5Pkg, USER, V5_PACKAGE_CREDIT_CUTOFF_MS + 120_000,
      ),
      /legacy_route_closed/,
    );
    // Compra V6 legacy: mismo evento exacto, destino V6;
    // la V6 abandonada no acredita y tras la activación V7
    // ya no acredita compras nuevas.
    const V6 = GOLD_CONFIG.economyAddressV6;
    const v6Log = { ...v5Log, address: V6 };
    const v6Tx = { ...v5Tx, to: V6 };
    const v6Receipt = { status: "0x1", to: V6, blockNumber: "0x10", logs: [v6Log] };
    const v6Pkg = {
      id: "v6:1", gold: 110, eth: 0, contractIndex: 1, v6: true,
      discountBps: 909,
    };
    assert.equal(
      verifyV6Tx({ tx: v6Tx, receipt: v6Receipt, pkg: v6Pkg, buyerAddress: PLAYER }).goldTotal,
      110,
    );
    assert.throws(
      () => verifyV6Tx({
        tx: { ...v6Tx, to: GOLD_CONFIG.economyAddressV7Abandoned },
        receipt: v6Receipt, pkg: v6Pkg, buyerAddress: PLAYER,
      }),
      /wrong_destination/,
    );
    mockTx = v6Tx; mockReceipt = v6Receipt;
    mockBlockSec = Math.floor(V6_PACKAGE_CREDIT_CUTOFF_MS / 1000) - 600;
    const honoredV6 = await verifyOnChain(
      "0x" + "45".repeat(32), v6Pkg, USER,
      V6_PACKAGE_CREDIT_CUTOFF_MS - 300_000,
    );
    assert.equal(honoredV6.goldTotal, 110);
    mockBlockSec = Math.floor(V6_PACKAGE_CREDIT_CUTOFF_MS / 1000) + 60;
    await assert.rejects(
      verifyOnChain(
        "0x" + "45".repeat(32), v6Pkg, USER,
        V6_PACKAGE_CREDIT_CUTOFF_MS + 120_000,
      ),
      /legacy_route_closed/,
    );
    // Compra V7 sobre el token nuevo: mismo evento exacto,
    // destino V7 activo; la primera V7 abandonada no acredita.
    const V7 = GOLD_CONFIG.economyAddressV7;
    const v7Log = { ...v5Log, address: V7 };
    const v7Tx = { ...v5Tx, to: V7 };
    const v7Receipt = { status: "0x1", to: V7, blockNumber: "0x10", logs: [v7Log] };
    const v7Pkg = {
      id: "v7:1", gold: 110, eth: 0, contractIndex: 1, v7: true,
      discountBps: 909,
    };
    assert.equal(
      verifyV7Tx({ tx: v7Tx, receipt: v7Receipt, pkg: v7Pkg, buyerAddress: PLAYER }).goldTotal,
      110,
    );
    assert.throws(
      () => verifyV7Tx({
        tx: { ...v7Tx, to: GOLD_CONFIG.economyAddressV7Abandoned },
        receipt: v7Receipt, pkg: v7Pkg, buyerAddress: PLAYER,
      }),
      /wrong_destination/,
    );
    mockTx = v7Tx; mockReceipt = v7Receipt; mockBlockSec = null;
    const honoredV7 = await verifyOnChain("0x" + "46".repeat(32), v7Pkg, USER);
    assert.equal(honoredV7.goldTotal, 110);
    // Logs legacy V5 anteriores al corte v0.220 se honran;
    // posteriores ya no pagan (regresión más abajo).
    mockBlockSec = Math.floor(LEGACY_LOG_CUTOFF_MS / 1000) - 3600;
    // Quema de ítems firmada en el V5: descuenta la cola.
    const HASH_BURN = "0x" + "55".repeat(32);
    mockTx = { from: PLAYER, to: V5, value: "0x0", input: "0x6fafc052" };
    mockReceipt = {
      status: "0x1", to: V5, blockNumber: "0x10",
      logs: [{
        address: V5,
        topics: [
          "0x8b2997cc6fdd0835707d778bdb391d1bc3694be74e8becf9e2cd6d1a74107928",
          topicAddr(PLAYER),
        ],
        data: "0x" + word(18n * 10n ** 18n),
      }],
    };
    const burn = await handleAction(USER, {
      action: "verifyEconomyTx", txHash: HASH_BURN,
    });
    assert.equal(burn.kind, "burnItem");
    assert.equal(burn.amount, 18);
    const burnAgain = await handleAction(USER, {
      action: "verifyEconomyTx", txHash: HASH_BURN,
    });
    assert.equal(burnAgain.alreadyCredited, true);
    // Quemar GGOLD legacy V4 ya no salda la cola (doble derecho).
    const HASH_BURN_V4 = "0x" + "56".repeat(32);
    mockTx = { from: PLAYER, to: V4, value: "0x0", input: "0x6fafc052" };
    mockReceipt = {
      status: "0x1", to: V4, blockNumber: "0x10",
      logs: [{
        address: V4,
        topics: [
          "0x31127fc9f8e6fba8c6205a760f8f73d3c8e8762f167263735625f338ee41c25e",
          topicAddr(PLAYER),
        ],
        data: "0x" + word(18n * 10n ** 18n),
      }],
    };
    await assert.rejects(
      handleAction(USER, { action: "verifyEconomyTx", txHash: HASH_BURN_V4 }),
      /wrong_event/,
    );
    // Venta/redención V5: GoldSold descuenta el saldo del juego.
    db.balances = db.balances || {};
    db.balances[USER] = {
      balance: 110, lastSyncAt: Date.now(), totalEarned: 0,
      totalSpent: 0, totalPurchased: 110, earnAllowance: 0,
      ironAllowance: 0, lastSnapshot: null,
      economy: { migrationEntitlement: 0, migrationMinted: 0, startCredit: 0 },
    };
    const HASH_SELL = "0x" + "57".repeat(32);
    mockTx = { from: PLAYER, to: V5, value: "0x0", input: "0xbde7f64f" };
    mockReceipt = {
      status: "0x1", to: V5, blockNumber: "0x10",
      logs: [{
        address: V5,
        topics: [
          "0x90e95ce8f311b71e262a84727f7d03aea76594213202e4c1d47d281f001db71a",
          topicAddr(PLAYER),
        ],
        data: "0x" + word(20n * 10n ** 18n) +
          word(98990000000000000n) + word(5000000000000000n),
      }],
    };
    mockGgoldWei = 90n * 10n ** 18n; // GGOLD real tras vender
    const sell = await handleAction(USER, {
      action: "verifyEconomyTx", txHash: HASH_SELL,
    });
    mockGgoldWei = 0n;
    assert.equal(sell.kind, "sellGold");
    assert.equal(sell.amount, 20);
    assert.equal(db.balances[USER].balance, 90);
    assert.equal(sell.economy.soldOnChain, 20);
    db.balances[USER].economy.migrationEntitlement = 10;
    // Reclamo de migración real en cadena (50) con derecho
    // servidor obsoleto (10): v0.220 reconcilia lo minteado
    // de verdad y sube el derecho, no lo capa al dato viejo
    // (caparlo dejaba el resto como no minteado: doble gasto).
    const HASH_CLAIM = "0x" + "58".repeat(32);
    mockTx = { from: PLAYER, to: V5, value: "0x0", input: "0xdecb690c" };
    mockReceipt = {
      status: "0x1", to: V5, blockNumber: "0x10",
      logs: [{
        address: V5,
        topics: [
          "0xdc119af32a8db82f48d6cf3d8347399c4253fb47b8313c43afd4af6243b4a54c",
          topicAddr(PLAYER),
        ],
        data: "0x" + word(50n * 10n ** 18n) + word(50n * 10n ** 18n),
      }],
    };
    const claim = await handleAction(USER, {
      action: "verifyEconomyTx", txHash: HASH_CLAIM,
    });
    assert.equal(claim.kind, "migrationMint");
    assert.equal(claim.economy.migrationMinted, 50);
    assert.equal(claim.economy.migrationEntitlement, 50);
    // v0.206: el flag immediate del cliente ya no manda. Una
    // quema SIN intención solo salda cola pendiente vieja;
    // declararla inmediata no la convierte en compra.
    db.balances[USER].economy.pendingBurnItem = 172.97;
    const HASH_BURN_NOW = "0x" + "66".repeat(32);
    mockTx = { from: PLAYER, to: V5, value: "0x0", input: "0x6fafc052" };
    mockReceipt = {
      status: "0x1", to: V5, blockNumber: "0x10",
      logs: [{
        address: V5,
        topics: [
          "0x8b2997cc6fdd0835707d778bdb391d1bc3694be74e8becf9e2cd6d1a74107928",
          topicAddr(PLAYER),
        ],
        data: "0x" + word(20n * 10n ** 18n),
      }],
    };
    const burnNow = await handleAction(USER, {
      action: "verifyEconomyTx", txHash: HASH_BURN_NOW, immediate: true,
    });
    assert.equal(burnNow.kind, "burnItem");
    assert.equal(burnNow.amount, 20);
    assert.equal(burnNow.economy.pendingBurnItem, 152.97);
    assert.equal(burnNow.economy.burnedOnChain, 20);
    const HASH_BURN_OLD = "0x" + "67".repeat(32);
    mockReceipt = {
      status: "0x1", to: V5, blockNumber: "0x10",
      logs: [{
        address: V5,
        topics: [
          "0x8b2997cc6fdd0835707d778bdb391d1bc3694be74e8becf9e2cd6d1a74107928",
          topicAddr(PLAYER),
        ],
        data: "0x" + word(17297n * 10n ** 16n),
      }],
    };
    const burnOld = await handleAction(USER, {
      action: "verifyEconomyTx", txHash: HASH_BURN_OLD,
    });
    assert.equal(burnOld.economy.pendingBurnItem, 0);
    assert.equal(burnOld.economy.burnedOnChain, 192.97);
    // Intención de gasto del servidor (ruta actual Banco):
    // paga la compra y NO salda la cola vieja.
    mockBlockSec = null;
    db.balances[USER].economy.pendingBurnItem = 50;
    db.balances[USER].economy.lastBankBalance = 100;
    mockBankWei = 100n * 10n ** 18n; // saldo real del Banco (v0.257)
    // La mutación directa del mock debe verse: la base
    // cacheada de mutateDb dura 2,5 s (v0.473 Supabase).
    await new Promise((r) => setTimeout(r, 2600));
    const intentRes = await handleAction(USER, {
      action: "burnIntent", kind: "burnItem", amount: 20,
      onChainAmount: 20,
      descriptor: { type: "buyItem", itemId: "pocion_mayor", qty: 5 },
    });
    assert.equal(intentRes.intent.status, "issued");
    const HASH_BURN_INTENT = "0x" + "68".repeat(32);
    // Gasto en el Banco ACTIVO: con bankV5Address el log es
    // legacy cerrado (legacy_log_closed) y la intención
    // emitida nunca se verificaba.
    mockTx = { from: PLAYER, to: activeBankAddress(), value: "0x0", input: "0x90bcfb57" };
    mockReceipt = {
      status: "0x1", to: activeBankAddress(), blockNumber: "0x10",
      logs: [{
        address: activeBankAddress(),
        topics: [BANK_EVENT_TOPICS.gasto, topicAddr(PLAYER)],
        data: "0x" + word(20n * 10n ** 18n) + word(0n) + word(5n) + intentRes.intent.id.replaceAll("-", "").padStart(64, "0"),
      }],
    };
    const burnIntent = await handleAction(USER, {
      action: "verifyEconomyTx", txHash: HASH_BURN_INTENT,
      intentId: intentRes.intent.id,
    });
    assert.equal(burnIntent.intent.status, "burned");
    assert.equal(burnIntent.economy.pendingBurnItem, 50);
    const claimed = await handleAction(USER, {
      action: "claimBurnIntent", intentId: intentRes.intent.id,
    });
    assert.equal(claimed.intent.status, "claimed");
    // Aceleración v0.256/v0.301: acelerar es gasto premium
    // (burnItem). Crear la intención con kind cruzado
    // (burnUpgrade) se rechaza desde v0.301 (esa quema pagaba
    // la intención y saldaba la cola del otro tipo); con el
    // kind correcto verifica y se reclama. Y no se crea una
    // segunda intención activa para la misma celda.
    db.balances[USER].economy.lastBankBalance = 100;
    await assert.rejects(
      handleAction(USER, {
        action: "burnIntent", kind: "burnUpgrade", amount: 10,
        onChainAmount: 10,
        descriptor: { type: "accelerateDig", cell: 5 },
      }),
      /bad_burn_intent/,
    );
    const accelIntent = await handleAction(USER, {
      action: "burnIntent", kind: "burnItem", amount: 9,
      onChainAmount: 9,
      descriptor: { type: "accelerateDig", cell: 5 },
    });
    assert.equal(accelIntent.intent.status, "issued");
    await assert.rejects(
      handleAction(USER, {
        action: "burnIntent", kind: "burnItem", amount: 9,
        onChainAmount: 9,
        descriptor: { type: "accelerateDig", cell: 5 },
      }),
      /burn_intent_duplicate/,
    );
    const HASH_ACCEL = "0x" + "6b".repeat(32);
    mockTx = { from: PLAYER, to: activeBankAddress(), value: "0x0", input: "0x90bcfb57" };
    mockReceipt = {
      status: "0x1", to: activeBankAddress(), blockNumber: "0x10",
      logs: [{
        address: activeBankAddress(),
        topics: [BANK_EVENT_TOPICS.gasto, topicAddr(PLAYER)],
        data: "0x" + word(9n * 10n ** 18n) + word(2n) + word(1n) + accelIntent.intent.id.replaceAll("-", "").padStart(64, "0"),
      }],
    };
    const accelBurn = await handleAction(USER, {
      action: "verifyEconomyTx", txHash: HASH_ACCEL,
      intentId: accelIntent.intent.id,
    });
    assert.equal(accelBurn.intent.status, "burned");
    const accelClaimed = await handleAction(USER, {
      action: "claimBurnIntent", intentId: accelIntent.intent.id,
    });
    assert.equal(accelClaimed.intent.status, "claimed");
    // v0.257 (captura del usuario): saldo del Banco 15 y
    // coste 9, sin cobertura off-chain y con la pista del
    // cliente en 0: la intención se cubre firmando el gasto
    // premium del Banco por los 9 enteros, se verifica, se
    // reclama y no se cobra otra vez.
    db.balances[USER].balance = 15;
    db.balances[USER].economy.lastBankBalance = 0; // conocido viejo
    db.balances[USER].economy.startCredit = 0;
    mockBankWei = 15n * 10n ** 18n; // saldo real en cadena
    const accel257 = await handleAction(USER, {
      action: "burnIntent", kind: "burnItem", amount: 9,
      onChainAmount: 0,
      descriptor: { type: "accelerateDig", cell: 9 },
    });
    assert.equal(accel257.intent.status, "issued");
    assert.equal(accel257.intent.onChainAmount, 9);
    assert.equal(accel257.bankBalance, 15);
    await assert.rejects(
      handleAction(USER, {
        action: "burnIntent", kind: "burnItem", amount: 9,
        onChainAmount: 9,
        descriptor: { type: "accelerateDig", cell: 9 },
      }),
      /burn_intent_duplicate/,
    );
    const HASH_ACCEL_257 = "0x" + "6c".repeat(32);
    mockTx = { from: PLAYER, to: activeBankAddress(), value: "0x0", input: "0x90bcfb57" };
    mockReceipt = {
      status: "0x1", to: activeBankAddress(), blockNumber: "0x10",
      logs: [{
        address: activeBankAddress(),
        topics: [BANK_EVENT_TOPICS.gasto, topicAddr(PLAYER)],
        data: "0x" + word(9n * 10n ** 18n) + word(2n) + word(1n) + accel257.intent.id.replaceAll("-", "").padStart(64, "0"),
      }],
    };
    const accel257Burn = await handleAction(USER, {
      action: "verifyEconomyTx", txHash: HASH_ACCEL_257,
      intentId: accel257.intent.id,
    });
    assert.equal(accel257Burn.intent.status, "burned");
    const accel257Claim = await handleAction(USER, {
      action: "claimBurnIntent", intentId: accel257.intent.id,
    });
    assert.equal(accel257Claim.intent.status, "claimed");
    // Reclamar otra vez no cobra ni entrega de nuevo.
    const accel257Reclaim = await handleAction(USER, {
      action: "claimBurnIntent", intentId: accel257.intent.id,
    });
    assert.equal(accel257Reclaim.intent.status, "claimed");
    // Comprar un ítem con el mismo saldo (15) y pista en 0:
    // gasto de ítem del Banco por el precio entero.
    const item257 = await handleAction(USER, {
      action: "burnIntent", kind: "burnItem", amount: 10,
      onChainAmount: 0,
      descriptor: { type: "buyItem", itemId: "kit_reparacion", qty: 1 },
    });
    assert.equal(item257.intent.status, "issued");
    assert.equal(item257.intent.onChainAmount, 10);
    await handleAction(USER, {
      action: "cancelBurnIntent", intentId: item257.intent.id,
    });
    mockBankWei = 0n;
    // Todos los logs: quema item + upgrade en una tx se agregan.
    const HASH_MULTI = "0x" + "69".repeat(32);
    mockReceipt = {
      status: "0x1", to: GOLD_CONFIG.economyAddressV7, blockNumber: "0x10",
      logs: [
        {
          address: GOLD_CONFIG.economyAddressV7,
          topics: [
            "0x8b2997cc6fdd0835707d778bdb391d1bc3694be74e8becf9e2cd6d1a74107928",
            topicAddr(PLAYER),
          ],
          data: "0x" + word(5n * 10n ** 18n),
        },
        {
          address: GOLD_CONFIG.economyAddressV7,
          topics: [
            "0x477fe202426d048cf4f1aabd9a49a4a35b9ca16eb78675ede09409002e0c339d",
            topicAddr(PLAYER),
          ],
          data: "0x" + word(7n * 10n ** 18n),
        },
      ],
    };
    db.balances[USER].economy.pendingBurnItem = 50;
    db.balances[USER].economy.pendingBurnUpgrade = 7;
    const multi = await handleAction(USER, {
      action: "verifyEconomyTx", txHash: HASH_MULTI,
    });
    assert.equal(multi.events.length, 2);
    assert.equal(multi.economy.pendingBurnItem, 45);
    assert.equal(multi.economy.pendingBurnUpgrade, 0);
    // v0.220 A2: el mismo log legacy V5 DESPUÉS del corte ya
    // no paga cola ni intents; solo se acepta como consumo
    // legacy explícito (legacyBurn) para la migración.
    mockBlockSec = Math.floor(LEGACY_LOG_CUTOFF_MS / 1000) + 3600;
    mockTx = { from: PLAYER, to: V5, value: "0x0", input: "0x6fafc052" };
    mockReceipt = {
      status: "0x1", to: V5, blockNumber: "0x10",
      logs: [{
        address: V5,
        topics: [
          "0x8b2997cc6fdd0835707d778bdb391d1bc3694be74e8becf9e2cd6d1a74107928",
          topicAddr(PLAYER),
        ],
        data: "0x" + word(5n * 10n ** 18n),
      }],
    };
    await assert.rejects(
      handleAction(USER, {
        action: "verifyEconomyTx", txHash: "0x" + "6a".repeat(32),
      }),
      /legacy_log_closed/,
    );
    // v0.255: legacyBurn tras el corte también se cierra
    // (antes creaba entitlement fuera de snapshot).
    await assert.rejects(
      handleAction(USER, {
        action: "verifyEconomyTx", txHash: "0x" + "6a".repeat(32),
        legacyBurn: true,
      }),
      /legacy_log_closed/,
    );
    mockBlockSec = Math.floor(LEGACY_LOG_CUTOFF_MS / 1000) - 3600;
    const legacyBurn = await handleAction(USER, {
      action: "verifyEconomyTx", txHash: "0x" + "6a".repeat(32),
      legacyBurn: true,
    });
    assert.equal(legacyBurn.kind, "legacyBurn");
    assert.equal(legacyBurn.amount, 5);
    assert.equal(db.balances[USER].economy.legacyBurnedVerified, 5);
    // Repetir el mismo hash no suma otra vez (idempotente).
    const legacyBurnAgain = await handleAction(USER, {
      action: "verifyEconomyTx", txHash: "0x" + "6a".repeat(32),
      legacyBurn: true,
    });
    assert.equal(legacyBurnAgain.alreadyCredited, true);
    assert.equal(db.balances[USER].economy.legacyBurnedVerified, 5);
    mockBlockSec = null;
    // RPC con fallback: el primer RPC falla y responde el segundo.
    const rpcResult = await rpc("eth_blockNumber", [], {
      rpcUrls: ["https://caido.example", "https://ok.example", "https://ok2.example"],
      rpcFetch: async (url) => {
        if (url.includes("caido")) throw new Error("down");
        return "0x20";
      },
    });
    assert.equal(rpcResult, "0x20");
    // V4 legacy: compra anterior al corte se honra; posterior
    // al corte ya no acredita (comprar va por el V5).
    const v4Cost = 100100100100100101n;
    const v4Liq = 60060060060060060n;
    const v4Fou = 10010010010010010n;
    const v4Tre = v4Cost - v4Liq - v4Fou;
    mockTx = {
      from: PLAYER, to: V4, value: "0x" + v4Cost.toString(16),
      input: "0x254b516e",
    };
    mockReceipt = {
      status: "0x1", to: V4, blockNumber: "0x10",
      logs: [{
        address: V4,
        topics: [
          "0x83ca2120cc59c1759ed439e57dc1e4989bd2d65776fd35c7949a7dd6aa53818d",
          topicAddr(PLAYER), "0x" + word(0),
        ],
        data: "0x" + word(20n * 10n ** 18n) + word(v4Cost) +
          word(v4Liq) + word(v4Tre) + word(v4Fou) + word(0n),
      }],
    };
    const v4Pkg = { id: "v4:0", gold: 20, eth: 0, contractIndex: 0, v4: true };
    mockBlockSec = Math.floor(V4_CREDIT_CUTOFF_MS / 1000) - 600;
    const v4Ok = await verifyOnChain(
      "0x" + "59".repeat(32), v4Pkg, USER, V4_CREDIT_CUTOFF_MS - 300_000,
    );
    assert.equal(v4Ok.from, PLAYER);
    mockBlockSec = Math.floor(V4_CREDIT_CUTOFF_MS / 1000) + 60;
    await assert.rejects(
      verifyOnChain(
        "0x" + "5a".repeat(32), v4Pkg, USER, V4_CREDIT_CUTOFF_MS + 120_000,
      ),
      /legacy_route_closed/,
    );
    mockBlockSec = null;
    // v0.220: ya no se crea derecho desde saldo legacy sin
    // quemar. El libro ya convertido antes (derecho 250 =
    // 240 legacy convertidos + 10 registrados) se preserva y
    // repetir la sync no duplica.
    const convDb = { version: 2, balances: {}, intents: {}, purchases: {} };
    const tc = Date.UTC(2026, 11, 21, 18, 10, 0);
    // Libro v0.183 existente: saldo 250 = 240 GGOLD V4 + 10 de
    // migración registrada; GGOLD V5 aún 0.
    convDb.balances[USER] = {
      balance: 250, lastSyncAt: tc, totalEarned: 0, totalSpent: 0,
      totalPurchased: 240, earnAllowance: 0, ironAllowance: 0,
      lastSnapshot: null,
      economy: {
        migrationEntitlement: 250, migrationMinted: 0,
        reconciledV183: true, v4PurchasedGold: 240,
        legacyConvertedGold: 240,
      },
    };
    const conv = syncBalanceDb(convDb, USER, { snapshot: {} }, tc + 1000,
      { ggoldBalance: 0, legacyGgoldBalance: 240 });
    assert.equal(conv.balance, 250); // derecho ya registrado, sin recorte
    assert.equal(conv.economy.migrationEntitlement, 250);
    assert.equal(conv.economy.legacyGgoldBalance, 240);
    const convAgain = syncBalanceDb(convDb, USER, { snapshot: {} }, tc + 2000,
      { ggoldBalance: 0, legacyGgoldBalance: 240 });
    assert.equal(convAgain.economy.migrationEntitlement, 250);
    assert.equal(convAgain.balance, 250);
    // v0.208/v0.220: migración 319,1 ya registrada en cadena
    // y en servidor, con el legacy aún en wallet: se preserva
    // exacta, repetir no duplica y tras reclamar (GGOLD nuevo
    // 319,1) el saldo se mantiene. Sin registro ni quema
    // legacy no nacería derecho nuevo (regresión v0.220 abajo).
    const migDb = { version: 2, balances: {}, intents: {}, purchases: {} };
    migDb.balances[USER] = {
      balance: 319.1, lastSyncAt: tc, totalEarned: 0, totalSpent: 0,
      totalPurchased: 319.1, earnAllowance: 0, ironAllowance: 0,
      lastSnapshot: null,
      economy: {
        migrationEntitlement: 319.1, migrationMinted: 0, startCredit: 0,
        reconciledV183: true, reconciledV184: true,
        reconciledV208: true, legacyV208ConvertedGold: 319.1,
      },
    };
    const mig = syncBalanceDb(migDb, USER, { snapshot: {} }, tc + 3000,
      { ggoldBalance: 0, legacyGgoldBalance: 319.1,
        migrationOnChain: { ok: true, entitlement: 319.1, claimed: 0 } });
    assert.equal(mig.balance, 319.1);
    assert.equal(mig.economy.migrationEntitlement, 319.1);
    const migAgain = syncBalanceDb(migDb, USER, { snapshot: {} }, tc + 4000,
      { ggoldBalance: 0, legacyGgoldBalance: 319.1,
        migrationOnChain: { ok: true, entitlement: 319.1, claimed: 0 } });
    assert.equal(migAgain.economy.migrationEntitlement, 319.1);
    migDb.balances[USER].economy.migrationMinted = 319.1;
    const migClaimed = syncBalanceDb(migDb, USER, { snapshot: {} }, tc + 5000,
      { ggoldBalance: 319.1, legacyGgoldBalance: 0,
        migrationOnChain: { ok: true, entitlement: 319.1, claimed: 319.1 } });
    assert.equal(migClaimed.balance, 319.1);
    assert.equal(migClaimed.economy.migrationEntitlement, 319.1);
  }
  // C3/C4/A4 (v0.183): migración capada y una sola vez,
  // fundición validada en servidor (sala/nivel/orcos) con tope
  // diario por nivel, neteo de quema contra derecho sin
  // mintear y recorte por GGOLD real (doble gasto cerrado).
  {
    const ecoDb = { version: 2, balances: {}, intents: {}, purchases: {} };
    const t = Date.UTC(2026, 11, 21, 12, 0, 0);
    const fundSnap = { fundicion: { level: 5, playerLevel: 26, qualifiedOrcs: 4, workers: 4, population: 40, roomsBuilt: 19 } };
    // Saldo declarado 1180 ya no registra migración: inicial =
    // 10 no redimibles. Claim de Fundición (v0.209): sin reclamo
    // explícito no se acepta nada, se acumula en la partida.
    const first = syncBalanceDb(ecoDb, USER, {
      clientBalance: 1180, pendingEarned: 0, pendingSpent: 0,
      pendingSmelteryMint: 20, snapshot: fundSnap,
    }, t);
    assert.equal(first.acceptedSmelteryMint, 0);
    assert.equal(first.balance, 10);
    assert.equal(first.economy.migrationEntitlement, 0);
    assert.equal(first.economy.pendingSmelteryMint, 0);
    assert.equal(first.economy.startCredit, 10);
    // Reclamar con menos de 1 reportado: no se puede (v0.209).
    const belowMin = syncBalanceDb(ecoDb, USER, {
      pendingSmelteryMint: 0.99, smelteryClaim: true, snapshot: fundSnap,
    }, t + 30_000);
    assert.equal(belowMin.acceptedSmelteryMint, 0);
    // Reclamar >= 1 pero los topes/allowance aún no cubren 1
    // entero (buffer 0,25 + ~0,16/min): tampoco, se acumula.
    const second = syncBalanceDb(ecoDb, USER, {
      clientBalance: 2000, pendingEarned: 0, pendingSpent: 0,
      pendingSmelteryMint: 8, smelteryClaim: true, snapshot: fundSnap,
    }, t + 60_000);
    assert.equal(second.acceptedSmelteryMint, 0);
    assert.equal(second.economy.migrationEntitlement, 0);
    // A los 10 min el allowance cubre >= 1: sin construcción
    // pagada verificada (v0.255) el tope no verificado es
    // 1/día, aunque el allowance de tiempo cubra 1,83.
    const claimed = syncBalanceDb(ecoDb, USER, {
      pendingEarned: 0, pendingSpent: 0,
      pendingSmelteryMint: 8, smelteryClaim: true, snapshot: fundSnap,
    }, t + 600_000);
    assert.equal(claimed.acceptedSmelteryMint, 1);
    assert.equal(claimed.balance, 11);
    assert.equal(claimed.economy.pendingSmelteryMint, 1);
    // Sin requisitos (sin sala/nivel/orcos) acepta 0 (A4).
    const noReq = syncBalanceDb(ecoDb, OTHER, {
      pendingSmelteryMint: 12, smelteryClaim: true, snapshot: {},
    }, t);
    assert.equal(noReq.acceptedSmelteryMint, 0);
    const lowLevel = syncBalanceDb(ecoDb, OTHER, {
      pendingSmelteryMint: 12, smelteryClaim: true,
      snapshot: { fundicion: { level: 5, playerLevel: 14, qualifiedOrcs: 4 } },
    }, t + 1000);
    assert.equal(lowLevel.acceptedSmelteryMint, 0);
    // Gastar consume primero el oro inicial no redimible y
    // netea el resto contra derecho sin mintear.
    const spend = syncBalanceDb(ecoDb, USER, {
      pendingEarned: 0, pendingSpent: 15,
      pendingBurnItem: 15, pendingBurnUpgrade: 0, snapshot: fundSnap,
    }, t + 660_000);
    assert.equal(spend.balance, 0);
    assert.equal(spend.nettedBurn, 1);
    assert.equal(spend.economy.pendingBurnItem, 0);
    assert.equal(spend.economy.pendingSmelteryMint, 0);
    assert.equal(spend.economy.migrationEntitlement, 0);
    // Doble gasto: si el jugador mueve GGOLD fuera, el saldo
    // del juego se recorta al reclamo (GGOLD + derecho - quema).
    const claimDb = { version: 2, balances: {}, intents: {}, purchases: {} };
    syncBalanceDb(claimDb, USER, { snapshot: {} }, t, { ggoldBalance: 0 });
    // Compra V4 ya minteada entra en saldo y en GGOLD: sin recorte.
    claimDb.balances[USER].balance = 250;
    const claimOk = syncBalanceDb(claimDb, USER, { snapshot: {} }, t + 1000,
      { ggoldBalance: 240 });
    assert.equal(claimOk.balance, 250); // 240 GGOLD + 10 migración
    const claimCut = syncBalanceDb(claimDb, USER, { snapshot: {} }, t + 2000,
      { ggoldBalance: 0 });
    assert.equal(claimCut.balance, 10); // vendió/movió los GGOLD
    assert.equal(claimCut.claimBalance, 10);
    // v0.220: saldo manufacturado sin respaldo no crea
    // derecho de migración: se recorta al reclamo real (0).
    const capDb = { version: 2, balances: {}, intents: {}, purchases: {} };
    capDb.balances[USER] = {
      balance: 500000, lastSyncAt: t, totalEarned: 0, totalSpent: 0,
      totalPurchased: 0, earnAllowance: 0, ironAllowance: 0,
      lastSnapshot: null, economy: {},
    };
    const capped = syncBalanceDb(capDb, USER, { snapshot: {} }, t,
      { ggoldBalance: 0 });
    assert.equal(capped.economy.migrationEntitlement, 0);
    assert.equal(capped.balance, 0);
  }
  // A5 (v0.473 Supabase): CAS que siempre pierde ->
  // doc_conflict y NUNCA una escritura sin version=eq.
  {
    const realFetch = global.fetch;
    let unconditionalWrites = 0;
    const conflictFetch = async (url, opts = {}) => {
      const u = String(url);
      if (u.includes("/rest/v1/ghorzun_docs")) {
        if (!opts.method || opts.method === "GET")
          return new Response(JSON.stringify([{
            doc: { version: 2, balances: {}, purchases: {}, intents: {} },
            version: 1,
          }]), { status: 200 });
        if (!u.includes("version=eq.")) unconditionalWrites++;
        return new Response("[]", { status: 200 });
      }
      throw new Error("fetch no simulado: " + u);
    };
    global.fetch = conflictFetch;
    const reinstall = setInterval(() => { global.fetch = conflictFetch; }, 5);
    try {
      await assert.rejects(mutateDb((db) => { db.x = 1; return {}; }),
        /doc_conflict/);
    } finally {
      clearInterval(reinstall);
    }
    assert.equal(unconditionalWrites, 0);
    global.fetch = realFetch;
  }
  // Rate-limit: la llamada 31 en un minuto se corta.
  {
    let limitedAt = null;
    for (let i = 0; i < 40; i++) {
      if (rateLimited("test:wallet", 30, 1_000_000)) { limitedAt = i; break; }
    }
    assert.equal(limitedAt, 30);
  }

  // v0.210: claim de Fundición con mint real firmado por el
  // operator (clave de prueba 0x00..01, nunca la real):
  // reserva -> mintSmeltery -> confirmación -> acredita.
  // Idempotente por claimId; fallo devuelve la reserva; sin
  // variable de entorno, error claro sin acreditar.
  {
    assert.equal(
      addressFromPrivateKey(1n),
      "0x7e5f4552091a69125d5dfcb7b8c2659029395bdf",
    );
    assert.equal(selectorOf("balanceOf(address)"), "0x70a08231");
    assert.equal(
      selectorOf("creditSmeltery(address,uint256,uint256,bytes32)"),
      "0xe503b46d",
    );
    const CLAIM_USER = "0x3333333333333333333333333333333333333333";
    const FAIL_USER = "0x4444444444444444444444444444444444444444";
    // v0.220: el hash se calcula de la rawTx firmada y se
    // persiste antes de emitir; el mock devuelve ese hash.
    let MINT_HASH = "0x" + "ef".repeat(32);
    const word = (n) => BigInt(n).toString(16).padStart(64, "0");
    const topicAddr = (a) => "0x" + "0".repeat(24) + a.slice(2);
    let ggoldWei = 18n * 10n ** 18n;
    let sendCount = 0;
    let failEstimate = false;
    let lastMintWei = 0n;
    const seedLedger = (balance, queued) => ({
      balance, lastSyncAt: Date.now(), totalEarned: 0,
      totalSpent: 0, totalPurchased: balance, earnAllowance: 0,
      ironAllowance: 0, lastSnapshot: null,
      economy: {
        migrationEntitlement: 0, migrationMinted: 0,
        startCredit: 0, reconciledV183: true,
        reconciledV184: true, reconciledV208: true,
        pendingSmelteryMint: queued, fundicionAllowance: 12,
        smelteryVerified: true,
        smelteryAcceptedByDay: {},
      },
    });
    db.balances = db.balances || {};
    db.balances[CLAIM_USER] = seedLedger(20, 2);
    db.balances[FAIL_USER] = seedLedger(10, 0);
    const realFetch2 = global.fetch;
    const blobConflictFetch = async (url, opts = {}) => {
      const u = String(url);
      const docRes = supabaseDocsResponse(u, opts);
      if (docRes) return docRes;
      const parsedRpc = JSON.parse(opts.body);
      if (Array.isArray(parsedRpc)) {
        const out = [];
        for (const call of parsedRpc) {
          const r = await blobConflictFetch(url, { ...opts,
            body: JSON.stringify(call) });
          const j = await r.json();
          out.push({ ...j, id: call.id });
        }
        return new Response(JSON.stringify(out), { status: 200 });
      }
      const { method, params } = parsedRpc;
      const reply = (result) => new Response(
        JSON.stringify({ jsonrpc: "2.0", id: 1, result }),
        { status: 200 },
      );
      if (method === "eth_chainId") return reply("0x14a34");
      if (method === "eth_blockNumber") return reply("0x102");
      if (method === "eth_getBlockByNumber")
        return reply({
          number: "0x102",
          timestamp: "0x" + Math.floor(Date.now() / 1000).toString(16),
        });
      if (method === "eth_call") {
        const data = String(params[0].data || "");
        if (data.startsWith("0x70a08231"))
          return reply("0x" + word(ggoldWei));
        return reply("0x" + word(0)); // mintedOn/globalOn = 0
      }
      if (method === "eth_getTransactionCount") return reply("0x0");
      if (method === "eth_gasPrice") return reply("0x3b9aca00");
      if (method === "eth_estimateGas") {
        if (failEstimate)
          return new Response(JSON.stringify({
            jsonrpc: "2.0", id: 1,
            error: { message: "execution reverted: daily cap" },
          }), { status: 200 });
        return reply("0x186a0");
      }
      if (method === "eth_sendRawTransaction") {
        sendCount++;
        ggoldWei += lastMintWei;
        const raw = Buffer.from(String(params[0]).replace(/^0x/, ""), "hex");
        MINT_HASH = "0x" + Buffer.from(keccak256(raw)).toString("hex");
        return reply(MINT_HASH);
      }
      if (method === "eth_getTransactionReceipt") {
        return reply({
          status: "0x1", blockNumber: "0x100",
          transactionHash: MINT_HASH,
          logs: [{
            address: activeBankAddress(),
            topics: [
              BANK_EVENT_TOPICS.smelteryCredited,
              topicAddr(lastMintPlayer),
            ],
            data: "0x" + word(lastMintWei) + word(lastMintWei) +
              word(12n * 10n ** 18n),
          }],
        });
      }
      throw new Error("RPC no simulado: " + method);
    };
    global.fetch = blobConflictFetch;
    // Ronda 11: la fundición se deriva de la partida del
    // servidor, no del snapshot del body. La partida mock
    // por defecto no tiene celdas y el claim caía al tope
    // Sybil de 1/día; con sala de fundición nv5 y 4 orcos
    // cualificados asignados (nivel 12, 8+ en 3 stats) el
    // tope verificado vuelve a cubrir los 5 reclamados.
    const prevMockSaveState = mockSaveState;
    mockSaveState = {
      levelFloor: 26,
      cells: [{ type: "fundicion", level: 5, invested: 2200, hp: 460 }],
      orcs: Array.from({ length: 4 }, (_, i) => ({
        id: i + 1, level: 12, room: 0,
        stats: { FUE: 8, AGI: 8, INT: 8, CAR: 5, SUE: 5, EFI: 5 },
      })),
      inventory: {}, upgrades: {}, digs: [],
    };
    let lastMintPlayer = CLAIM_USER;
    const fundSnap2 = { fundicion: { level: 5, playerLevel: 26, qualifiedOrcs: 4, workers: 4, population: 40, roomsBuilt: 19 } };
    const deps = {
      operatorPrivateKey: "0x" + "00".repeat(31) + "01",
      operatorAddress: "0x7e5f4552091a69125d5dfcb7b8c2659029395bdf",
      mintPollMs: 1, mintTimeoutMs: 5000,
    };
    // Reclama 5 nuevos + 2 en cola de un reclamo anterior:
    // mintea 7 en una tx y acredita solo los 5 nuevos.
    lastMintWei = 7n * 10n ** 18n;
    const claimedMint = await handleAction(CLAIM_USER, {
      action: "syncBalance", smelteryClaim: true,
      smelteryClaimId: "00000000-0000-4000-8000-000000000001",
      pendingSmelteryMint: 5, snapshot: fundSnap2,
    }, null, deps);
    assert.equal(claimedMint.smelteryMint.amount, 7);
    assert.equal(claimedMint.smelteryMint.txHash, MINT_HASH);
    assert.equal(claimedMint.acceptedSmelteryMint, 5);
    assert.equal(claimedMint.balance, 25);
    assert.equal(claimedMint.economy.pendingSmelteryMint, 0);
    assert.equal(claimedMint.economy.smelteryMintedOnChain, 7);
    assert.equal(
      claimedMint.economy.lastSmelteryMint.txHash, MINT_HASH,
    );
    assert.equal(sendCount, 1);
    // Mismo claimId otra vez: devuelve el mint, no mintea.
    const repeatClaim = await handleAction(CLAIM_USER, {
      action: "syncBalance", smelteryClaim: true,
      smelteryClaimId: "00000000-0000-4000-8000-000000000001",
      pendingSmelteryMint: 5, snapshot: fundSnap2,
    }, null, deps);
    assert.equal(repeatClaim.smelteryMint.amount, 7);
    assert.equal(repeatClaim.balance, 25);
    assert.equal(sendCount, 1);
    // Fallo antes de enviar: reserva devuelta, sin acreditar.
    lastMintPlayer = FAIL_USER;
    ggoldWei = 10n * 10n ** 18n;
    failEstimate = true;
    const failedClaim = await handleAction(FAIL_USER, {
      action: "syncBalance", smelteryClaim: true,
      smelteryClaimId: "00000000-0000-4000-8000-000000000002",
      pendingSmelteryMint: 4, snapshot: fundSnap2,
    }, null, deps);
    assert.match(failedClaim.smelteryMintError, /mint_failed/);
    assert.equal(failedClaim.acceptedSmelteryMint, 0);
    assert.equal(failedClaim.balance, 10);
    assert.equal(
      db.balances[FAIL_USER].economy.fundicionAllowance, 12,
    );
    assert.equal(sendCount, 1);
    // Reintento con el mismo id tras el fallo: mintea.
    failEstimate = false;
    lastMintWei = 4n * 10n ** 18n;
    const retriedClaim = await handleAction(FAIL_USER, {
      action: "syncBalance", smelteryClaim: true,
      smelteryClaimId: "00000000-0000-4000-8000-000000000002",
      pendingSmelteryMint: 4, snapshot: fundSnap2,
    }, null, deps);
    assert.equal(retriedClaim.smelteryMint.amount, 4);
    assert.equal(retriedClaim.balance, 14);
    assert.equal(sendCount, 2);
    // Sin variable de entorno: error claro, nada se acredita.
    delete process.env.GHORZUN_OPERATOR_PRIVATE_KEY;
    await assert.rejects(
      handleAction(FAIL_USER, {
        action: "syncBalance", smelteryClaim: true,
        smelteryClaimId: "00000000-0000-4000-8000-000000000003",
        pendingSmelteryMint: 4, snapshot: fundSnap2,
      }),
      /mint_not_configured/,
    );
    assert.equal(db.balances[FAIL_USER].balance, 14);
    mockSaveState = prevMockSaveState;
    global.fetch = realFetch2;
  }

  // ---- v0.220 regresiones auditoría Cloudflare (altos/medios)
  {
    // A6 dispatch: constructor no es acción.
    assert.equal(GOLD_ACTIONS.has("constructor"), false);
    await assert.rejects(
      handleAction(USER, { action: "constructor" }), /bad_action/);
    await assert.rejects(
      handleAction(USER, { action: 42 }), /bad_action/);
    // A5 challenge del servidor: nonce/fechas exactos, wallet
    // ligada, signBy caduca; sin challenge no hay sesión.
    const chDb = {};
    const tCh = Date.UTC(2026, 11, 22, 13, 0, 0);
    const ch = issueSessionChallengeDb(chDb, USER, tCh);
    const sess = { userId: USER.toLowerCase(), nonce: ch.nonce,
      issuedAt: ch.issuedAt, expiresAt: ch.expiresAt };
    // v0.255: con secreto, challenge stateless HMAC sin
    // escribir en el documento (anti-DoS de challenges).
    assert.equal(checkSessionChallengeDb(chDb, sess, tCh + 1000), "stateless");
    assert.equal(checkSessionChallengeDb(chDb, sess, tCh + 2000), "stateless");
    assert.deepEqual(chDb, {});
    assert.equal(checkSessionChallengeDb(chDb,
      { ...sess, userId: OTHER.toLowerCase() }, tCh + 1000), null);
    assert.equal(checkSessionChallengeDb(chDb,
      { ...sess, issuedAt: ch.issuedAt + 1 }, tCh + 1000), null);
    const ch2 = issueSessionChallengeDb(chDb, USER, tCh);
    assert.equal(checkSessionChallengeDb(chDb,
      { userId: USER.toLowerCase(), nonce: ch2.nonce,
        issuedAt: ch2.issuedAt, expiresAt: ch2.expiresAt },
      tCh + 11 * 60_000), "stateless"); // válido hasta expiresAt
    // A1 Sybil Fundición: 20 wallets fabricadas sin quema de
    // construir no agotan el global 240: cap 1/wallet y
    // subtope compartido 12/día.
    const sybilDb = { version: 2, balances: {}, intents: {}, purchases: {} };
    const tS = Date.UTC(2026, 11, 23, 12, 0, 0);
    const snap5 = { fundicion: { level: 5, playerLevel: 26,
      qualifiedOrcs: 4, workers: 4, population: 40, roomsBuilt: 19 } };
    let sybilTotal = 0;
    for (let i = 0; i < 20; i++) {
      const w = "0x" + String(i + 100).padStart(40, "0");
      syncBalanceDb(sybilDb, w, { snapshot: snap5 }, tS);
      const r = syncBalanceDb(sybilDb, w, {
        pendingSmelteryMint: 12, smelteryClaim: true, snapshot: snap5,
      }, tS + 3 * 3600_000);
      assert.ok(r.acceptedSmelteryMint <= 1,
        "wallet no verificada supera 1/día: " + r.acceptedSmelteryMint);
      sybilTotal += r.acceptedSmelteryMint;
    }
    assert.ok(sybilTotal <= SMELTERY_UNVERIFIED_GLOBAL_DAILY_CAP,
      "20 wallets fabricadas superan el subtope: " + sybilTotal);
    // A2 legacy sin quemar/registrar no crea derecho; vender
    // el legacy debita el derecho convertido.
    const legDb = { version: 2, balances: {}, intents: {}, purchases: {} };
    const leg = syncBalanceDb(legDb, USER, { snapshot: {} }, tS,
      { ggoldBalance: 0, legacyGgoldBalance: 100,
        migrationOnChain: { ok: true, entitlement: 0, claimed: 0 } });
    assert.equal(leg.economy.migrationEntitlement, 0);
    const dropDb = { version: 2, balances: {}, intents: {}, purchases: {} };
    dropDb.balances[USER] = {
      balance: 100, lastSyncAt: tS, totalEarned: 0, totalSpent: 0,
      totalPurchased: 100, earnAllowance: 0, ironAllowance: 0,
      lastSnapshot: null,
      economy: { migrationEntitlement: 100, migrationMinted: 0,
        startCredit: 0, legacyConvertedGold: 100 },
    };
    const dropped = syncBalanceDb(dropDb, USER, { snapshot: {} }, tS + 1000,
      { ggoldBalance: 0, legacyGgoldBalance: 0,
        migrationOnChain: { ok: true, entitlement: 100, claimed: 0 } });
    assert.equal(dropped.economy.migrationEntitlement, 0);
    assert.equal(dropped.balance, 0);
    // A3/A4: gastar no netea contra derecho registrado en
    // cadena; claimed on-chain se reconcilia sin reportarlo.
    const netDb = { version: 2, balances: {}, intents: {}, purchases: {} };
    netDb.balances[USER] = {
      balance: 100, lastSyncAt: tS, totalEarned: 0, totalSpent: 0,
      totalPurchased: 100, earnAllowance: 0, ironAllowance: 0,
      lastSnapshot: null,
      economy: { migrationEntitlement: 100, migrationMinted: 0,
        startCredit: 0, legacyConvertedGold: 100 },
    };
    const net = syncBalanceDb(netDb, USER, {
      pendingSpent: 100, pendingBurnItem: 100, snapshot: {},
    }, tS + 1000, { ggoldBalance: 0, legacyGgoldBalance: 100,
      migrationOnChain: { ok: true, entitlement: 100, claimed: 0 } });
    assert.equal(net.nettedBurn, 0);
    assert.equal(net.economy.migrationEntitlement, 100);
    assert.equal(net.economy.pendingBurnItem, 100);
    const rec = syncBalanceDb(netDb, USER, { snapshot: {} }, tS + 2000,
      { ggoldBalance: 100, legacyGgoldBalance: 0,
        migrationOnChain: { ok: true, entitlement: 100, claimed: 100 } });
    assert.equal(rec.economy.migrationMinted, 100);
    // Burn intent: precio y cobertura del servidor.
    assert.deepEqual(
      burnDescriptorPriceRange({ type: "build", cell: 1, roomType: "fundicion" }),
      [30, 30]);
    const biDb = { version: 2, balances: {}, intents: {}, purchases: {} };
    biDb.balances[USER] = {
      balance: 100, lastSyncAt: tS, totalEarned: 0, totalSpent: 0,
      totalPurchased: 100, earnAllowance: 0, ironAllowance: 0,
      lastSnapshot: null, economy: { startCredit: 2 },
    };
    assert.throws(() => createBurnIntentDb(biDb, USER, {
      kind: "burnItem", amount: 20, onChainAmount: 20,
      descriptor: { type: "buyItem", itemId: "pocion_salud", qty: 1 },
    }, tS), /bad_burn_intent_price/);
    assert.throws(() => createBurnIntentDb(biDb, USER, {
      kind: "burnItem", amount: 4, onChainAmount: 0,
      descriptor: { type: "buyItem", itemId: "pocion_mayor", qty: 1 },
    }, tS), /burn_intent_uncovered/);
    const covered = createBurnIntentDb(biDb, USER, {
      kind: "burnItem", amount: 2, onChainAmount: 0,
      descriptor: { type: "buyItem", itemId: "pocion_salud", qty: 1 },
    }, tS);
    assert.equal(covered.status, "no_burn_required");
    // La reserva impide reutilizar la misma cobertura.
    assert.throws(() => createBurnIntentDb(biDb, USER, {
      kind: "burnItem", amount: 2, onChainAmount: 0,
      descriptor: { type: "buyItem", itemId: "pocion_salud", qty: 1 },
    }, tS), /burn_intent_uncovered/);
    // v0.257: todos los gastos premium se cubren con el
    // saldo real del Banco (15) aunque el ledger off-chain
    // no tenga cobertura y la pista del cliente sea 0.
    for (const [descriptor, amount] of [
      [{ type: "buyItem", itemId: "kit_reparacion", qty: 1 }, 10],
      [{ type: "accelerateDig", cell: 3 }, 9],
      [{ type: "reviveGold", orcId: 1 }, 3],
      [{ type: "rerollCandidates" }, 2],
      [{ type: "rerollMissions", period: "daily" }, 3],
      [{ type: "templeBlessing" }, 5],
      [{ type: "finishTrain", orcId: 1 }, 3],
    ]) {
      const premiumDb = { version: 2, balances: {}, intents: {}, purchases: {} };
      premiumDb.balances[USER] = {
        balance: 15, lastSyncAt: tS, totalEarned: 0, totalSpent: 0,
        totalPurchased: 15, earnAllowance: 0, ironAllowance: 0,
        lastSnapshot: null,
        economy: { startCredit: 0, lastBankBalance: 0 },
      };
      const premium = createBurnIntentDb(premiumDb, USER, {
        kind: "burnItem", amount, onChainAmount: 0, descriptor,
      }, tS, { bankBalance: 15, variablePriceStrict: false });
      assert.equal(premium.status, "issued", descriptor.type);
      assert.equal(premium.onChainAmount, amount, descriptor.type);
    }
    // Ledger por detrás del Banco: se reconcilia respaldado.
    const behindDb = { version: 2, balances: {}, intents: {}, purchases: {} };
    behindDb.balances[USER] = {
      balance: 0, lastSyncAt: tS, totalEarned: 0, totalSpent: 0,
      totalPurchased: 0, earnAllowance: 0, ironAllowance: 0,
      lastSnapshot: null, economy: { startCredit: 0 },
    };
    const behind = createBurnIntentDb(behindDb, USER, {
      kind: "burnItem", amount: 9, onChainAmount: 0,
      descriptor: { type: "accelerateDig", cell: 4 },
    }, tS, { bankBalance: 15, variablePriceStrict: false });
    assert.equal(behind.onChainAmount, 9);
    assert.equal(behindDb.balances[USER].balance, 9);
    // Sin saldo suficiente: error con motivo en claro.
    assert.throws(() => createBurnIntentDb(behindDb, USER, {
      kind: "burnItem", amount: 10, onChainAmount: 0,
      descriptor: { type: "buyItem", itemId: "kit_reparacion", qty: 1 },
    }, tS, { bankBalance: 5 }), /no tienes oro suficiente en el Banco/);
    // Rate buckets (v0.336 bajo 130): un bucket activo nunca
    // se expulsa por LRU (resetearía el límite de la víctima);
    // con el mapa lleno de activos, la clave nueva se limita.
    for (let i = 0; i < 6000; i++) rateLimited("flood:" + i, 1000, tS);
    assert.equal(rateLimited("flood:nuevo", 1000, tS), true);
  }

  // ---- v0.232 contrato Banco GhorzunBank ACTIVO
  {
    // Desplegado y verificado en cadena (orden del usuario
    // 2026-12-22): un solo saldo, V7 legacy.
    assert.equal(GOLD_CONFIG.bankDeployed, true);
    assert.equal(GOLD_CONFIG.bankActive, true);
    assert.equal(GOLD_CONFIG.bankAddress,
      "0x05bc28b14225596a0B80205f1A9EcFd1926bB20A");
    assert.equal(GOLD_CONFIG.bankDeployBlock, 75137431);
    assert.equal(BANK_DEPLOY_BLOCK, 75137431);
    assert.equal(GOLD_CONFIG.bankMigrationGold, 16);
    assert.equal(GOLD_CONFIG.bankMigrationRegisterBlock, 75137482);
    assert.equal(GOLD_CONFIG.bankSeededLiquidityEth, 0.01);
    assert.equal(bankPackageIndex("bank:2"), 2);
    assert.equal(bankPackageIndex("v7:2"), null);
    assert.equal(GOLD_CONFIG.bankSellDailyCapGold, 240);
    assert.equal(GOLD_CONFIG.bankSellDailyCapGlobalGold, 240);
    assert.equal(GOLD_CONFIG.bankSmelteryClaimMinGold, 1);
    assert.equal(GOLD_CONFIG.bankSmelteryDailyCapGold, 12);
    assert.equal(GOLD_CONFIG.bankEarnedDailyCapGold, 15);
    assert.equal(GOLD_CONFIG.bankEarnedDailyCapGlobalGold, 500);
    assert.equal(GOLD_CONFIG.bankMaxItemsPerSpend, 5);
    const status = bankStatus();
    assert.equal(status.bank.deployed, true);
    assert.equal(status.bank.active, true);
    assert.equal(status.bank.address, GOLD_CONFIG.bankV5Address);
    assert.equal(status.bank.historyPageSize, 10);
    assert.equal(GOLD_ACTIONS.has("bankStatus"), true);
    assert.equal(GOLD_ACTIONS.has("verifyBankTx"), true);
    const viaAction = await handleAction(USER, { action: "bankStatus" },
      null, {
        rpcUrls: ["https://ok.example"],
        rpcFetch: async () => "0x" + (16n * 10n ** 18n).toString(16),
      });
    assert.equal(viaAction.bank.active, true);
    assert.equal(viaAction.balance, 16);
    // Topics del historial completo: compra, venta, gasto,
    // consumo, ganancia, fundición y migración.
    const kinds = new Set(Object.values(BANK_EVENT_TOPICS));
    for (const kind of ["compra", "retiro", "gasto_otro", "consumo",
      "ganancia", "fundicion", "migracion"])
      assert.equal(kinds.has(kind), true, kind);
    assert.deepEqual(BANK_SPEND_CATEGORY,
      { item: 0, upgrade: 1, premium: 2, upkeep: 3, steal: 4 });
    // Parser: un log de otro contrato nunca cuenta; la
    // compra lee el oro de word0 (word1 es el coste ETH).
    assert.deepEqual(parseBankLogs([{
      address: OTHER,
      topics: [BANK_EVENT_TOPICS.compra,
        "0x" + USER.slice(2).padStart(64, "0")],
      data: "0x" + "0".repeat(128),
    }], USER), []);
    const word = (v) => BigInt(v).toString(16).padStart(64, "0");
    const compra = parseBankLogs([{
      address: GOLD_CONFIG.bankV5Address,
      topics: [BANK_EVENT_TOPICS.compra,
        "0x" + USER.slice(2).padStart(64, "0")],
      data: "0x" + word(20n * 10n ** 18n) + word(10n ** 17n),
    }], USER);
    assert.deepEqual(compra, [{ kind: "compra", gold: 20 }]);
    const gasto = parseBankLogs([{
      address: GOLD_CONFIG.bankV5Address,
      topics: [BANK_EVENT_TOPICS.gasto,
        "0x" + USER.slice(2).padStart(64, "0")],
      data: "0x" + word(8n * 10n ** 18n) + word(2n),
    }], USER);
    assert.deepEqual(gasto,
      [{ kind: "gasto_premium", gold: 8, category: 2 }]);
    // Calldata del operator: selectores exactos del contrato
    // compilado (cast sig) + jugador/importe/idempotencia.
    const creditId = "ab".repeat(32);
    assert.equal(
      bankCreditSmelteryCalldata(USER, 2, 12, creditId).slice(0, 10),
      "0xe503b46d");
    assert.equal(
      bankCreditEarnedCalldata(USER, 3, creditId).slice(0, 10),
      "0xf53ad1f1");
    assert.equal(
      bankDebitConsumptionCalldata(USER, 1, 3, creditId).slice(0, 10),
      "0x33f31cea");
    assert.equal(
      bankCreditEarnedCalldata(USER, 3, creditId).endsWith(creditId),
      true);
    // Sync con saldo único: migración restante 16 respalda
    // el saldo y nunca se netea; el consumo candidato sale
    // del gasto pendiente acotado al saldo del Banco.
    const dbBank = {
      balances: {}, purchases: {}, intents: {}, economyTxs: {},
      burnIntents: {}, smelteryClaims: {}, globalCaps: {},
    };
    const tBank = Date.parse("2026-12-22T15:00:00Z");
    const r1 = syncBalanceDb(dbBank, USER, {
      pendingEarned: 0, pendingSpent: 0,
      pendingBurnItem: 0, pendingBurnUpgrade: 0,
      pendingSmelteryMint: 0, snapshot: {},
    }, tBank, {
      ggoldBalance: 0, legacyGgoldBalance: 0,
      migrationOnChain: { ok: true, entitlement: 0, claimed: 0 },
      bankState: {
        ok: true, balance: 0, entitlement: 16, claimed: 0,
        remaining: 16, walletLocked: 0,
      },
    });
    assert.equal(r1.economy.bankMigrationRemaining, 16);
    assert.equal(r1.balance, 10); // oro inicial, sin fabricar
    const ecoBank = dbBank.balances[USER].economy;
    ecoBank.startCredit = 0;
    dbBank.balances[USER].balance = 16;
    const r2 = syncBalanceDb(dbBank, USER, {
      pendingEarned: 0, pendingSpent: 5,
      pendingBurnItem: 0, pendingBurnUpgrade: 5,
      pendingConsumptionUpkeep: 5, pendingConsumptionSteal: 0,
      pendingSmelteryMint: 0, snapshot: {},
    }, tBank + 60_000, {
      ggoldBalance: 0, legacyGgoldBalance: 0,
      migrationOnChain: { ok: true, entitlement: 0, claimed: 0 },
      bankState: {
        ok: true, balance: 16, entitlement: 16, claimed: 16,
        remaining: 0, walletLocked: 0,
      },
    });
    assert.equal(r2.consumptionCandidate.total, 5);
    assert.equal(r2.consumptionCandidate.upkeep, 5);
    assert.equal(r2.bankBalance, 16);
  }

  console.log("OK gold.test.js v0.232: Banco activo un solo saldo (bank:<i>, migración 16, parse compra word0, sync saldo único + consumo candidato, calldata operator idempotente, V7 legacy); v0.223: contrato Banco listo; v0.221: V7 activo con token nuevo (paquetes v7, migración entregando el legacy, V6 legacy con corte, mint/quema en V7); v0.220: auditoría Cloudflare altos/medios (challenge+allow-list sesión, Fundición Sybil 1/12, legacy sin doble gasto, neteo/claimed reconciliado, burn intent precio/cobertura, dispatch Set, buckets con tope); v0.210: claim de Fundición mintea en cadena al reclamar (reserva, firma operator, confirmación, idempotencia por claimId, fallo devuelve reserva, sin variable mint_not_configured); v0.208: token nuevo + V6 activa, Banco abierto, paquetes v6 y retiro 30/70; v0.206: sesiones v2/revocación, depósito pausado hasta V6 con retiro 30/70, intención de quema, todos los logs, RPC fallback, fundición por tiempo, anti-alt; v0.184: V5 compra con descuento/venta/quema forzada/reclamo acotado, V4 legacy con corte y conversión sin doble derecho; v0.183: C1 0 ETH declarando v4:2 acredita 0, C2 sync sin saldo declarado ni suelo por llamada (repetir no fabrica oro/hierro), C3 fuente única con neteo y recorte por GGOLD, C4 migración capada, A3 legacy cerrado tras el corte y honrado antes, A4 fundición validada, A5 Blob sin reescritura incondicional, rate-limit, V4 PackagePurchased 60/30/10 y quema idempotente");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
