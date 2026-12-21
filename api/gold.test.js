// Pruebas de verificación de pago ETH y sesión por wallet (v0.162, contrato V3 desplegado, transferencia directa anterior y V2 antiguo).
// Uso: node api/gold.test.js  (sin red: fetch simulado)
"use strict";
const assert = require("node:assert");

process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_TESTSTORE_secret";
const gold = require("./gold.js");
const { GOLD_CONFIG, packageById, ethWei, verifyTransferTx, verifyContractTx,
  verifyWalletToken, migrateLegacyDb, handleAction,
  assertTxFresh, syncBalanceDb } =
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
        ? (JSON.parse(opts.body).params[0].data.startsWith("0xfa7c0d3a")
            ? "0x" + (500).toString(16).padStart(64, "0")
            : "0x" + (1800000000000000000n).toString(16).padStart(64, "0"))
      : method === "eth_chainId" ? "0x14a34"
      : method === "eth_getTransactionByHash" ? mockTx
      : method === "eth_getTransactionReceipt" ? mockReceipt
      : method === "eth_getBlockByNumber"
        ? { timestamp: "0x" + Math.floor(Date.now() / 1000).toString(16) }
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

  // Verify correcto acredita una vez.
  const first = await handleAction(USER, {
    action: "verify", txHash: HASH, packageId: "oro_110",
  });
  assert.equal(first.purchase.gold, 110);
  assert.equal(first.purchase.eth, 0.5);
  assert.equal(first.purchase.currency, "ETH");
  assert.equal(first.purchase.legacy, false);
  assert.equal(Object.keys(db.purchases).length, 2);

  // Hash repetido: no acredita dos veces (alreadyCredited, sin fila nueva).
  const repeat = await handleAction(USER, {
    action: "verify", txHash: HASH, packageId: "oro_110",
  });
  assert.equal(repeat.alreadyCredited, true);
  assert.equal(repeat.purchase.txHash, HASH);
  assert.equal(Object.keys(db.purchases).length, 2);

  // Hash repetido en otra wallet u otro paquete: rechazado.
  await assert.rejects(
    handleAction(OTHER, {
      action: "verify", txHash: HASH, packageId: "oro_110",
    }),
    /hash_already_credited/,
  );
  await assert.rejects(
    handleAction(USER, {
      action: "verify", txHash: HASH, packageId: "oro_20",
    }),
    /hash_already_credited/,
  );
  assert.equal(Object.keys(db.purchases).length, 2);

  // SIN LÍMITE DIARIO (v0.158): segunda compra del MISMO
  // paquete hoy (otro hash, pago válido) acredita igual.
  const HASH2 = "0x" + "ef".repeat(32);
  const secondSame = await handleAction(USER, {
    action: "verify", txHash: HASH2, packageId: "oro_110",
  });
  assert.equal(secondSame.purchase.gold, 110);
  assert.equal(Object.keys(db.purchases).length, 3);

  // Y un oro_240 el mismo día también: hoy van 460 comprados,
  // por encima del antiguo tope de 240/día.
  const HASH_CAP = "0x" + "78".repeat(32);
  const pkg240cap = packageById("oro_240");
  mock = directPurchase(pkg240cap);
  mockTx = mock.tx; mockReceipt = mock.receipt;
  const overOldCap = await handleAction(USER, {
    action: "verify", txHash: HASH_CAP, packageId: "oro_240",
  });
  assert.equal(overOldCap.purchase.gold, 240);
  assert.equal(Object.keys(db.purchases).length, 4);
  // La intención de compra ya no avisa de ningún tope.
  const intentOk = await handleAction(USER, {
    action: "intent", packageId: "oro_240",
  });
  assert.equal(intentOk.intent, true);
  assert.equal(intentOk.error, undefined);

  // Compra de AYER (UTC) tampoco bloquea: se siembra oro_240
  // de ayer, se retiran las de hoy y la compra acredita.
  const HASH3 = "0x" + "12".repeat(32);
  const HASH_YDAY = "0x" + "34".repeat(32);
  db.purchases[HASH_YDAY] = {
    txHash: HASH_YDAY, userId: USER, from: PLAYER, packageId: "oro_240",
    gold: 240, eth: 1.2, chainId: 84532,
    verifiedAt: Date.now() - 24 * 60 * 60 * 1000, applied: true,
  };
  delete db.purchases[HASH];
  delete db.purchases[HASH2];
  delete db.purchases[HASH_CAP];
  const pkg240 = packageById("oro_240");
  mock = directPurchase(pkg240);
  mockTx = mock.tx; mockReceipt = mock.receipt;
  const today240 = await handleAction(USER, {
    action: "verify", txHash: HASH3, packageId: "oro_240",
  });
  assert.equal(today240.purchase.gold, 240);
  assert.equal(today240.purchase.eth, 1.0);

  // Compra V2 antigua (precios viejos 0,55) aún sin verificar:
  // acredita igual y registra el ETH realmente pagado.
  const HASH_LEGACY = "0x" + "9a".repeat(32);
  mock = contractPurchase(pkg, 550000000000000000n);
  mockTx = mock.tx; mockReceipt = mock.receipt;
  const legacyV2 = await handleAction(USER, {
    action: "verify", txHash: HASH_LEGACY, packageId: "oro_110",
  });
  assert.equal(legacyV2.purchase.gold, 110);
  assert.equal(legacyV2.purchase.eth, 0.55);

  // Paquete del contrato V3 configurable desplegado (v0.162):
  // el dueño añadió el paquete 3 (500 oro = 1,8 ETH) sin
  // actualizar el juego; el servidor lo lee de la cadena y
  // acredita verificando el evento GoldPurchased del V3.
  const CONTRACT_V3 = "0xD80756982942C3Ceb1AeF2695Fb561d8e8f1254d";
  assert.equal(GOLD_CONFIG.contractAddressV3, CONTRACT_V3);
  const word3 = (n) => BigInt(n).toString(16).padStart(64, "0");
  const topicAddr3 = (a) => "0x" + "0".repeat(24) + a.slice(2).toLowerCase();
  const paid3 = 1800000000000000000n;
  const referral3 = (paid3 * 500n) / 10000n;
  mockTx = {
    from: PLAYER, to: CONTRACT_V3,
    value: "0x" + paid3.toString(16), input: "0x70a55c20",
  };
  mockReceipt = {
    status: "0x1", to: CONTRACT_V3, blockNumber: "0x10",
    logs: [{
      address: CONTRACT_V3,
      topics: [
        "0x3634e2d8c94c330cef3b53b8b205ef876c5b902e171d6bea8bb6c0faac9a4009",
        topicAddr3(PLAYER), "0x" + word3(3), topicAddr3(OTHER),
      ],
      data: "0x" + word3(500) + word3(paid3) + word3(referral3) +
        word3(paid3 - referral3),
    }],
  };
  const HASH_CHAIN = "0x" + "77".repeat(32);
  const chainPkg = await handleAction(USER, {
    action: "verify", txHash: HASH_CHAIN, packageId: "contract:3",
  });
  assert.equal(chainPkg.purchase.gold, 500);
  assert.equal(chainPkg.purchase.eth, 1.8);
  assert.equal(GOLD_CONFIG.contractAddressV3, "0xD80756982942C3Ceb1AeF2695Fb561d8e8f1254d");

  // Otra wallet: el pago simulado sale de USER.
  const HASH4 = "0x" + "56".repeat(32);
  mock = directPurchase(pkg);
  mockTx = mock.tx; mockReceipt = mock.receipt;
  const otherUser = await handleAction(OTHER, {
    action: "verify", txHash: HASH4, packageId: "oro_110",
  }).catch((e) => e);
  assert.match(String(otherUser.message || otherUser), /wrong_sender/);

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

  // LIBRO MAYOR (v0.134): primera sincronización registra el
  // saldo actual como inicial verificado + compras sin aplicar;
  // después lo ganado se acredita con tope por tiempo y editar
  // la partida (saldo cliente inflado) no da oro.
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
    { clientBalance: 37, pendingEarned: 0, pendingSpent: 0, snapshot: { hierro: 100 } }, t0);
  assert.equal(mig.initial, true);
  assert.equal(mig.balance, 57);
  assert.equal(ledgerDb.purchases[HASH_OLD].applied, true);
  // Una hora después: gana 10 (cabe), gasta 5, y el cliente
  // dice tener 99999 (editado): el saldo manda el servidor.
  const sync2 = syncBalanceDb(ledgerDb, USER,
    { clientBalance: 99999, pendingEarned: 10, pendingSpent: 5, snapshot: { hierro: 200 } },
    t0 + 60 * 60_000);
  assert.equal(sync2.balance, 62);
  // Salto imposible de ganado en 1 minuto: tope 25+12/h.
  const sync3 = syncBalanceDb(ledgerDb, USER,
    { clientBalance: 99999, pendingEarned: 5000, pendingSpent: 0, snapshot: { hierro: 99999999 } },
    t0 + 61 * 60_000);
  assert.ok(sync3.creditedEarned <= 26);
  assert.ok(sync3.clamp.hierro < 99999999);

  console.log("OK gold.test.js: sesión por firma, evento GoldPurchased del V3 desplegado (paquete en cadena), transferencia directa anterior y V2 antiguo verificados; compra acreditada; monto/destino/remitente/calldata/revertido y hash repetido rechazados; historial USDC antiguo legacy; SIN limite diario de compra en servidor");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
