// Regresiones v0.255: comercio con escrow + pago quemado
// ligado a listing/comprador/precio y clanes no farmeables.
// Sin red: Blob simulado en memoria con CAS por etag.
"use strict";
const assert = require("node:assert");

process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_teststore_secret";
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const SELLER = "0x1111111111111111111111111111111111111111";
const BUYER = "0x2222222222222222222222222222222222222222";
const ALT = "0x3333333333333333333333333333333333333333";

const docs = {
  "ghorzun/social.json": {
    db: { listings: {}, clans: {}, members: {}, claims: {},
      sessionFirstSeen: {}, sessionRevocations: {}, sessionEpochs: {} },
    version: 1,
  },
  "ghorzun/gold-purchases.json": {
    db: {
      balances: {
        [SELLER]: { balance: 0, economy: {
          tradeInventory: { hacha_hierro: 1 }, tradeEquipped: {},
          earnedEntitlement: 0 } },
        [BUYER]: { balance: 240, economy: {
          tradeInventory: {}, tradeEquipped: {} } },
        [ALT]: { balance: 0, economy: {
          tradeInventory: {}, tradeEquipped: {} } },
      },
      burnIntents: {},
    },
    version: 1,
  },
};

global.fetch = async (url, opts = {}) => {
  const u = new URL(String(url));
  let pathname = u.searchParams.get("pathname");
  if (!pathname) pathname = u.pathname.replace(/^\//, "");
  const entry = docs[pathname];
  if (!entry) return { ok: false, status: 404,
    headers: { get: () => null }, text: async () => "" };
  if (!opts.method || opts.method === "GET") {
    return { ok: true, status: 200,
      headers: { get: (h) => h === "etag" ? String(entry.version) : null },
      text: async () => JSON.stringify(entry.db) };
  }
  const ifMatch = opts.headers && opts.headers["x-if-match"];
  if (ifMatch && Number(ifMatch) !== entry.version) {
    return { ok: false, status: 412,
      headers: { get: () => null }, text: async () => "" };
  }
  entry.db = JSON.parse(opts.body);
  entry.version += 1;
  return { ok: true, status: 200,
    headers: { get: () => String(entry.version) },
    text: async () => "{}" };
};

const social = require("./social.js");
const { actions, emptyDb, handleTradeAction, pruneSocialDb } = social._test;
const goldDoc = () => docs["ghorzun/gold-purchases.json"].db;
const socialDoc = () => docs["ghorzun/social.json"].db;

(async () => {
  const now = Date.now();
  // Listar sin ítem en inventario servidor: rechazado, sin
  // listing fantasma que luego devuelva ítem al cancelar.
  let r = await handleTradeAction("listItem", ALT,
    { itemId: "hacha_hierro", priceGold: 240 }, now);
  assert.equal(r.error, "item_not_in_server_inventory");
  assert.equal(Object.keys(socialDoc().listings).length, 0);

  // Listar con procedencia: escrow debita inventario servidor.
  r = await handleTradeAction("listItem", SELLER,
    { itemId: "hacha_hierro", priceGold: 240 }, now);
  assert.ok(r.listingId, JSON.stringify(r));
  const listingId = r.listingId;
  assert.equal(
    goldDoc().balances[SELLER].economy.tradeInventory.hacha_hierro, 0);
  assert.equal(socialDoc().listings[listingId].escrowed, true);

  // Comprar sin pago: no entrega ni crea oro.
  r = await handleTradeAction("buyListing", BUYER,
    { listingId }, now);
  assert.equal(r.error, "payment_required");
  r = await handleTradeAction("buyListing", BUYER,
    { listingId, paymentIntentId: "inventado" }, now);
  assert.equal(r.error, "payment_not_verified");
  // v0.311: el pago se valida ANTES de tocar el listing;
  // un intent inventado ya no lo bloquea en settling/reserved.
  assert.equal(socialDoc().listings[listingId].status, "open");
  assert.equal(
    goldDoc().balances[SELLER].economy.earnedEntitlement, 0);

  // Auto-compra bloqueada.
  r = await handleTradeAction("reserveListing", SELLER,
    { listingId }, now);
  assert.equal(r.error, "own_listing");

  // Pago quemado ligado a listing/vendedor/ítem/precio.
  goldDoc().burnIntents["intent-1"] = {
    id: "intent-1", userId: BUYER, kind: "burnItem",
    amount: 240, onChainAmount: 240, status: "burned",
    txHash: "0x" + "ab".repeat(32),
    descriptor: { type: "trade", listingId, seller: SELLER,
      itemId: "hacha_hierro", priceGold: 240 },
  };
  r = await handleTradeAction("buyListing", BUYER,
    { listingId, paymentIntentId: "intent-1" }, now);
  assert.ok(r.bought, JSON.stringify(r));
  assert.equal(r.bought.fee, 24);
  // Vendedor 90% como derecho ganado; comprador recibe ítem
  // en inventario servidor; escrow vendido.
  // v0.288 anti wash-trading: 15/día inmediato, resto pendiente.
  assert.equal(goldDoc().balances[SELLER].economy.earnedEntitlement, 15);
  assert.equal(goldDoc().balances[SELLER].balance, 15);
  assert.equal(goldDoc().balances[SELLER].economy.tradeEarnedPending, 201);
  assert.equal(
    goldDoc().balances[BUYER].economy.tradeInventory.hacha_hierro, 1);
  assert.equal(socialDoc().listings[listingId].status, "sold");

  // Doble compra / reuso de pago: cerrado.
  r = await handleTradeAction("buyListing", ALT,
    { listingId, paymentIntentId: "intent-1" }, now);
  assert.ok(r.error);
  assert.equal(goldDoc().balances[SELLER].economy.earnedEntitlement, 15);

  // Cancelar listing legacy sin escrow no devuelve ítem.
  socialDoc().listings["lst_1e9ac70000000000"] = {
    id: "lst_1e9ac70000000000", itemId: "hacha_hierro",
    priceGold: 10, seller: ALT, status: "open", createdAt: now,
  };
  docs["ghorzun/social.json"].version += 1;
  r = await handleTradeAction("cancelListing", ALT,
    { listingId: "lst_1e9ac70000000000" }, now);
  assert.ok(!r.error, JSON.stringify(r));
  assert.equal(
    goldDoc().balances[ALT].economy.tradeInventory.hacha_hierro ?? 0, 0);
  assert.equal(
    Object.values(socialDoc().claims)
      .filter((c) => c.userId === ALT && c.kind === "item").length, 0);

  // Clanes: entrar tras completar / sin contribución / nuevo
  // no reclama; kills forjados por total se acotan por tiempo.
  const db = emptyDb();
  const t0 = Date.UTC(2026, 11, 21, 12, 0, 0); // lunes
  actions.createClan(db, SELLER,
    { name: "Clan Test", tag: "CT", playerName: "A" }, t0);
  const clanId = Object.keys(db.clans)[0];
  db.members[SELLER].joinedAt = t0 - 24 * 3600_000;
  actions.reportKills(db, SELLER, { incidentsWon: 100 }, t0);
  actions.reportKills(db, SELLER, { incidentsWon: 100000 }, t0 + 1000);
  assert.ok(db.members[SELLER].weekKills <= 1,
    "kills forjados no acotados: " + db.members[SELLER].weekKills);
  // Completar misión de forma legítima en el estado.
  db.members[SELLER].weekKills = 50;
  db.clans[clanId].missionWeek = "2026-12-21";
  db.clans[clanId].missionCompletedAt = t0 + 2000;
  actions.joinClan(db, ALT, { clanId, playerName: "B" }, t0 + 3000);
  r = actions.claimClanMission(db, ALT, {}, t0 + 4000);
  assert.ok(r.error, "sybil nuevo reclamó la misión");
  r = actions.claimClanMission(db, SELLER, {}, t0 + 4000);
  assert.ok(!r.error, JSON.stringify(r));

  // Poda del documento social.
  const pdb = emptyDb();
  pdb.listings.old = { id: "old", status: "sold", soldAt: 0 };
  pdb.claims.done = { id: "done", applied: true };
  pruneSocialDb(pdb, now);
  assert.equal(pdb.listings.old, undefined);
  assert.equal(pdb.claims.done, undefined);

  console.log("OK social.test.js v0.255: escrow, pago ligado, " +
    "sin oro gratis, clanes anti-sybil, poda");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
