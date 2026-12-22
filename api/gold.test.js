// Pruebas de verificación de pago ETH y sesión por wallet.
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

process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_TESTSTORE_secret";
const gold = require("./gold.js");
const { GOLD_CONFIG, packageById, ethWei, verifyTransferTx, verifyContractTx,
  verifyWalletToken, migrateLegacyDb, handleAction,
  assertTxFresh, syncBalanceDb, verifyV4Tx, v4PackageIndex,
  verifyV5Tx, v5PackageIndex, V4_CREDIT_CUTOFF_MS, V5_DEPLOYED,
  verifyOnChain, LEGACY_CREDIT_CUTOFF_MS, mutateDb, rateLimited } =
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
assert.equal(v5PackageIndex("v4:2"), null);
assert.equal(GOLD_CONFIG.founderWallet, "0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924");
assert.equal(v4PackageIndex("v4:1"), 1);
assert.equal(v4PackageIndex("contract:1"), null);
// Montos exactos en wei por paquete con descuento (v0.161):
// 20 = 0,1, 110 = 0,5 (+10% extra), 240 = 1,0 ETH (+20%).
assert.equal(ethWei(packageById("oro_20")), 100000000000000000n);
assert.equal(ethWei(packageById("oro_110")), 500000000000000000n);
assert.equal(ethWei(packageById("oro_240")), 1000000000000000000n);
assert.equal(packageById("oro_20").bonusPct, 0);
assert.equal(packageById("oro_110").bonusPct, 10);
assert.equal(packageById("oro_240").bonusPct, 20);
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

// ---- Sesión firmada por la wallet (v0.146): vector conocido
// clave 0x00…01 -> 0x7E5F…5Bdf, mensaje Ghorzun login.
{
  const issuedAt = Date.now() - 60_000;
  const expiresAt = issuedAt + 7 * 24 * 60 * 60 * 1000;
  // Firma del vector con fechas fijas: se verifica con el reloj
  // real solo si aún no expiró; el vector fijo se prueba
  // manipulando la dirección (bad_signature) en cualquier fecha
  // dentro de su ventana y, fuera, por expiración.
  const payload = {
    v: 1,
    address: "0x7e5f4552091a69125d5dfcb7b8c2659029395bdf",
    issuedAt: Date.parse("2026-12-21T18:51:02.000Z"),
    expiresAt: Date.parse("2026-12-28T18:51:02.000Z"),
    signature:
      "0x1a83115a903b888f2fecbcec471e0570a666514a6da82b9da39b1df8b4dd13bd7af8f0df1c6721ffab777fdc3fd113c25cbe81d1a7076171c93607e2143ef5051c",
  };
  const token = Buffer.from(JSON.stringify(payload)).toString("base64url");
  if (Date.now() < payload.expiresAt) {
    assert.equal(verifyWalletToken(token).userId, payload.address);
    const forged = Buffer.from(
      JSON.stringify({ ...payload, address: PLAYER }),
    ).toString("base64url");
    assert.throws(() => verifyWalletToken(forged), /bad_signature/);
  } else {
    assert.throws(() => verifyWalletToken(token), /expired/);
  }
  assert.throws(() => verifyWalletToken(""), /no_token/);
  assert.throws(() => verifyWalletToken("basura"), /bad_token/);
  void issuedAt; void expiresAt;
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
global.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("private.blob.vercel-storage.com")) {
    return new Response(JSON.stringify(db), {
      status: 200, headers: { etag: '"e1"' },
    });
  }
  if (u.includes("vercel.com/api/blob")) {
    db = JSON.parse(opts.body);
    return new Response("{}", { status: 200 });
  }
  if (u.includes("sepolia.base.org")) {
    const { method } = JSON.parse(opts.body);
    const result =
      method === "eth_call"
        ? (JSON.parse(opts.body).params[0].data.startsWith("0x70a08231")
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
      : method === "eth_getTransactionByHash" ? mockTx
      : method === "eth_getTransactionReceipt" ? mockReceipt
      : method === "eth_getBlockByNumber"
        ? { timestamp: "0x" + (mockBlockSec ?? Math.floor(Date.now() / 1000)).toString(16) }
      : null;
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), {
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
    // Intent solo acepta paquetes v5 (V4 y legacy cerradas).
    await assert.rejects(
      handleAction(USER, { action: "intent", packageId: "oro_240" }),
      /bad_package/,
    );
    await assert.rejects(
      handleAction(USER, { action: "intent", packageId: "v4:2" }),
      /bad_package/,
    );
    const intentOk = await handleAction(USER, {
      action: "intent", packageId: "v5:2",
    });
    assert.equal(intentOk.intent, true);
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
    assert.equal(ok.paidEth, 0.5);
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

  // LIBRO MAYOR (v0.183, C2): el saldo inicial NO acepta lo
  // declarado (ni 100000): 10 de partida + compras verificadas
  // sin aplicar + ganado dentro del allowance inicial (30).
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
  // REGRESIÓN C2: repetir sync en el mismo instante no fabrica
  // oro. Allowance inicial 30; después 3/h prorrateado.
  let repeatedCredited = 0;
  for (let i = 0; i < 50; i++) {
    const r = syncBalanceDb(ledgerDb, USER,
      { clientBalance: 99999, pendingEarned: 25, pendingSpent: 0, snapshot: { hierro: 999999 } }, t0);
    repeatedCredited += r.creditedEarned;
    assert.ok(r.clamp.hierro === undefined || r.clamp.hierro <= 3600);
  }
  assert.equal(repeatedCredited, 30);
  assert.equal(ledgerDb.balances[USER].balance, 60);
  // Una hora después solo hay 3 más de allowance.
  const syncHour = syncBalanceDb(ledgerDb, USER,
    { clientBalance: 99999, pendingEarned: 100, pendingSpent: 5, snapshot: { hierro: 200 } },
    t0 + 60 * 60_000);
  assert.equal(syncHour.creditedEarned, 3);
  assert.equal(syncHour.balance, 58);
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
  assert.ok(ironLater.clamp.hierro <= 3600 + 4000);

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
    const v5Buy = await handleAction(USER, {
      action: "verify", txHash: HASH_V5, packageId: "v5:1",
    });
    assert.equal(v5Buy.purchase.gold, 110);
    assert.ok(Math.abs(v5Buy.purchase.eth - 0.5005556) < 1e-6);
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
      economy: { migrationEntitlement: 10, migrationMinted: 0 },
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
    const sell = await handleAction(USER, {
      action: "verifyEconomyTx", txHash: HASH_SELL,
    });
    assert.equal(sell.kind, "sellGold");
    assert.equal(sell.amount, 20);
    assert.equal(db.balances[USER].balance, 90);
    assert.equal(sell.economy.soldOnChain, 20);
    // Reclamo de migración acotado al derecho (10): reclamar
    // 50 en cadena solo registra 10 en el servidor.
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
    assert.equal(claim.economy.migrationMinted, 10);
    // v0.186: comprar quema de una vez. La quema inmediata se
    // registra como quemada SIN descontar la cola pendiente
    // anterior (172,97 en la captura del usuario): descontarla
    // dejaría ese importe sin quemar nunca (doble gasto). La
    // cola se salda quemándola una vez con su botón (sin
    // immediate).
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
    assert.equal(burnNow.economy.pendingBurnItem, 172.97);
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
    // Conversión única V4 -> derecho (sin doble derecho):
    // saldo 250 con 240 GGOLD V4 y 0 V5 cuadra tras convertir;
    // repetir la sync no convierte otra vez.
    const convDb = { version: 2, balances: {}, intents: {}, purchases: {} };
    const tc = Date.UTC(2026, 11, 21, 18, 10, 0);
    // Libro v0.183 existente: saldo 250 = 240 GGOLD V4 + 10 de
    // migración registrada; GGOLD V5 aún 0.
    convDb.balances[USER] = {
      balance: 250, lastSyncAt: tc, totalEarned: 0, totalSpent: 0,
      totalPurchased: 240, earnAllowance: 0, ironAllowance: 0,
      lastSnapshot: null,
      economy: {
        migrationEntitlement: 10, migrationMinted: 0,
        reconciledV183: true, v4PurchasedGold: 240,
      },
    };
    const conv = syncBalanceDb(convDb, USER, { snapshot: {} }, tc + 1000,
      { ggoldBalance: 0, legacyGgoldBalance: 240 });
    assert.equal(conv.balance, 250); // 10 migración + 240 convertidos
    assert.equal(conv.economy.migrationEntitlement, 250);
    assert.equal(conv.economy.legacyGgoldBalance, 240);
    const convAgain = syncBalanceDb(convDb, USER, { snapshot: {} }, tc + 2000,
      { ggoldBalance: 0, legacyGgoldBalance: 240 });
    assert.equal(convAgain.economy.migrationEntitlement, 250);
    assert.equal(convAgain.balance, 250);
  }
  // C3/C4/A4 (v0.183): migración capada y una sola vez,
  // fundición validada en servidor (sala/nivel/orcos) con tope
  // diario por nivel, neteo de quema contra derecho sin
  // mintear y recorte por GGOLD real (doble gasto cerrado).
  {
    const ecoDb = { version: 2, balances: {}, intents: {}, purchases: {} };
    const t = Date.UTC(2026, 11, 21, 12, 0, 0);
    const fundSnap = { fundicion: { level: 5, playerLevel: 26, qualifiedOrcs: 4 } };
    // Saldo declarado 1180 ya no registra migración de 1180:
    // inicial = 10 + fundición aceptada (12, tope nivel 5).
    const first = syncBalanceDb(ecoDb, USER, {
      clientBalance: 1180, pendingEarned: 0, pendingSpent: 0,
      pendingSmelteryMint: 20, snapshot: fundSnap,
    }, t);
    assert.equal(first.acceptedSmelteryMint, 12);
    assert.equal(first.balance, 22);
    assert.equal(first.economy.migrationEntitlement, 10);
    assert.equal(first.economy.pendingSmelteryMint, 12);
    // Mismo día: tope diario agotado; migración no cambia.
    const second = syncBalanceDb(ecoDb, USER, {
      clientBalance: 2000, pendingEarned: 0, pendingSpent: 0,
      pendingSmelteryMint: 8, snapshot: fundSnap,
    }, t + 60_000);
    assert.equal(second.acceptedSmelteryMint, 0);
    assert.equal(second.economy.migrationEntitlement, 10);
    // Sin requisitos (sin sala/nivel/orcos) acepta 0 (A4).
    const noReq = syncBalanceDb(ecoDb, OTHER, {
      pendingSmelteryMint: 12, snapshot: {},
    }, t);
    assert.equal(noReq.acceptedSmelteryMint, 0);
    const lowLevel = syncBalanceDb(ecoDb, OTHER, {
      pendingSmelteryMint: 12,
      snapshot: { fundicion: { level: 5, playerLevel: 14, qualifiedOrcs: 4 } },
    }, t + 1000);
    assert.equal(lowLevel.acceptedSmelteryMint, 0);
    // Gastar netea contra derecho sin mintear: gastar 15 con
    // quema reportada cancela fundición (12) + migración (3),
    // sin exigir firma y sin dejar quema pendiente.
    const spend = syncBalanceDb(ecoDb, USER, {
      pendingEarned: 0, pendingSpent: 15,
      pendingBurnItem: 15, pendingBurnUpgrade: 0, snapshot: fundSnap,
    }, t + 120_000);
    assert.equal(spend.balance, 7);
    assert.equal(spend.nettedBurn, 15);
    assert.equal(spend.economy.pendingBurnItem, 0);
    assert.equal(spend.economy.pendingSmelteryMint, 0);
    assert.equal(spend.economy.migrationEntitlement, 7);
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
    // Migración capada a 10000 aunque el libro venga inflado.
    const capDb = { version: 2, balances: {}, intents: {}, purchases: {} };
    capDb.balances[USER] = {
      balance: 500000, lastSyncAt: t, totalEarned: 0, totalSpent: 0,
      totalPurchased: 0, earnAllowance: 0, ironAllowance: 0,
      lastSnapshot: null, economy: {},
    };
    const capped = syncBalanceDb(capDb, USER, { snapshot: {} }, t,
      { ggoldBalance: 0 });
    assert.equal(capped.economy.migrationEntitlement, 10000);
    assert.equal(capped.balance, 10000);
  }
  // A5: Blob que siempre responde 412 -> blob_conflict y
  // NUNCA una escritura sin x-if-match.
  {
    const realFetch = global.fetch;
    let unconditionalWrites = 0;
    global.fetch = async (url, opts = {}) => {
      const u = String(url);
      if (u.includes("private.blob.vercel-storage.com")) {
        return new Response(JSON.stringify({ version: 2, balances: {}, purchases: {}, intents: {} }), {
          status: 200, headers: { etag: '"e1"' },
        });
      }
      if (u.includes("vercel.com/api/blob")) {
        if (!opts.headers || !opts.headers["x-if-match"])
          unconditionalWrites++;
        return new Response("conflict", { status: 412 });
      }
      throw new Error("fetch no simulado: " + u);
    };
    await assert.rejects(mutateDb((db) => { db.x = 1; return {}; }),
      /blob_conflict/);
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

  console.log("OK gold.test.js v0.184: V5 compra con descuento/venta/quema forzada/reclamo acotado, V4 legacy con corte y conversión sin doble derecho; v0.183: C1 0 ETH declarando v4:2 acredita 0, C2 sync sin saldo declarado ni suelo por llamada (repetir no fabrica oro/hierro), C3 fuente única con neteo y recorte por GGOLD, C4 migración capada, A3 legacy cerrado tras el corte y honrado antes, A4 fundición validada, A5 Blob sin reescritura incondicional, rate-limit, V4 PackagePurchased 60/30/10 y quema idempotente");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
