// Regresiones v0.255: comercio con escrow + pago quemado
// ligado a listing/comprador/precio y clanes no farmeables.
// Sin red: Supabase simulado en memoria (v0.473: única
// fuente, ghorzun_docs con CAS por version).
"use strict";
const assert = require("node:assert");

process.env.SUPABASE_URL = "https://mock.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-service-key";

const SELLER = "0x1111111111111111111111111111111111111111";
const BUYER = "0x2222222222222222222222222222222222222222";
const ALT = "0x3333333333333333333333333333333333333333";

const docs = {
  social: {
    db: { listings: {}, clans: {}, members: {}, claims: {},
      sessionFirstSeen: {}, sessionRevocations: {}, sessionEpochs: {} },
    version: 1,
  },
  gold: {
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
  const keyParam = u.searchParams.get("key") || "";
  const key = keyParam.replace(/^eq\./, "");
  const entry = docs[key];
  const respond = (status, payload) => ({
    ok: status >= 200 && status < 300, status,
    headers: { get: () => null },
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  });
  if (!entry) return respond(404, []);
  if (!opts.method || opts.method === "GET")
    return respond(200, [{ doc: entry.db, version: entry.version }]);
  const body = JSON.parse(opts.body || "{}");
  if (opts.method === "POST") {
    if (docs[body.key]) return respond(200, []);
    docs[body.key] = { db: body.doc, version: body.version || 1 };
    return respond(201, [{ doc: body.doc, version: body.version || 1 }]);
  }
  if (opts.method === "PATCH") {
    const versionParam = u.searchParams.get("version") || "";
    const expected = Number(versionParam.replace(/^eq\./, ""));
    if (expected && expected !== entry.version) return respond(200, []);
    entry.db = body.doc;
    entry.version = Number(body.version) || entry.version + 1;
    return respond(200, [{ doc: entry.db, version: entry.version }]);
  }
  return respond(405, []);
};

const social = require("./social.js");
const { actions, emptyDb, handleTradeAction, pruneSocialDb } = social._test;
const goldDoc = () => docs.gold.db;
const socialDoc = () => docs.social.db;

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
  docs.social.version += 1;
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
  // Loop-11: el tombstone aplicado SIN appliedAt ya no se
  // poda (podarlo permitía recrear el claim y cobrar dos
  // veces): se fecha con `now` y se conserva para siempre.
  assert.ok(pdb.claims.done, "tombstone aplicado podado");
  assert.equal(pdb.claims.done.applied, true);
  assert.equal(pdb.claims.done.appliedAt, now);
  assert.equal(pdb.claims.done.createdAt, now);
  pruneSocialDb(pdb, now + 365 * 24 * 3600_000);
  assert.ok(pdb.claims.done, "tombstone aplicado podado al año");
  assert.equal(pdb.claims.done.appliedAt, now);

  console.log("OK social.test.js v0.255: escrow, pago ligado, " +
    "sin oro gratis, clanes anti-sybil, poda");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
