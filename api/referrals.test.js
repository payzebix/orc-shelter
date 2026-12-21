// Pruebas de referidos con identidad por wallet (v0.146):
// migración de la cuenta anterior, referredByAddress para el
// contrato y nombre enmascarado. Uso: node api/referrals.test.js
"use strict";
const assert = require("node:assert");

const referrals = require("./referrals.js");
const { actions, emptyDb, migrateLegacyDb, publicState, maskedId } =
  referrals._test;

const WALLET = "0x1111111111111111111111111111111111111111";
const REFERRER = "0x2222222222222222222222222222222222222222";
const LEGACY = "did:cuenta-anterior";
const now = Date.now();

// Alta nueva con código de quien refiere (wallet).
{
  const db = emptyDb();
  const refState = actions.me(db, REFERRER, {}, now);
  assert.ok(refState.code);
  const state = actions.me(db, WALLET, { refCode: refState.code }, now);
  assert.equal(state.referredByCode, refState.code);
  assert.equal(state.referredByAddress, REFERRER);
  assert.ok(state.welcome, "caja de bienvenida para wallet nueva");
  assert.equal(maskedId(WALLET), "0x1111…1111");
}

// Migración: el registro anterior se renombra a la wallet sin
// perder código, caja, saldos ni referidos que apuntaban a él.
{
  const db = emptyDb();
  const legacyState = actions.me(db, LEGACY, {}, now);
  db.users[LEGACY].pending = 49;
  db.users[LEGACY].totalEarned = 95;
  const fan = "0x3333333333333333333333333333333333333333";
  actions.me(db, fan, { refCode: legacyState.code }, now);
  assert.equal(db.users[fan].referredBy, LEGACY);

  assert.equal(migrateLegacyDb(db, WALLET, LEGACY), true);
  assert.equal(db.users[LEGACY], undefined);
  assert.equal(db.users[WALLET].code, legacyState.code);
  assert.equal(db.codes[legacyState.code], WALLET);
  assert.equal(db.users[WALLET].pending, 49);
  assert.equal(db.users[fan].referredBy, WALLET);
  const fanState = publicState(db, fan, now);
  assert.equal(fanState.referredByAddress, WALLET);
  // Una sola vez: otra wallet no puede reclamarlo después.
  assert.equal(migrateLegacyDb(db, REFERRER, LEGACY), false);
  assert.equal(migrateLegacyDb(db, WALLET, LEGACY), true);
}

// Fusión si la wallet ya tenía registro: saldos suman, código
// de la wallet se conserva y reclamos no se duplican.
{
  const db = emptyDb();
  actions.me(db, WALLET, {}, now);
  actions.me(db, LEGACY, {}, now);
  const walletCode = db.users[WALLET].code;
  db.users[WALLET].pending = 10;
  db.users[LEGACY].pending = 5;
  db.users[LEGACY].claims = [{ id: "c1", amount: 5, applied: false }];
  assert.equal(migrateLegacyDb(db, WALLET, LEGACY), true);
  assert.equal(db.users[WALLET].pending, 15);
  assert.equal(db.users[WALLET].code, walletCode);
  assert.equal(publicState(db, WALLET, now).claims.length, 1);
}

console.log(
  "OK referrals.test.js: alta por wallet con caja, migración sin perder código/saldo/referidos y fusión verificadas",
);
