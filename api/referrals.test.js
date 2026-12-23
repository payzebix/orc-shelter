// Pruebas de referidos con identidad por wallet (v0.146),
// v0.206: reentrega idempotente con el mismo id hasta que el
// cliente confirma aplicado (cerrar tras recibir no pierde ni
// duplica), auto-referido bloqueado, allowance 7000/h y topes
// globales anti-alt.
// Uso: node api/referrals.test.js
"use strict";
const assert = require("node:assert");

const referrals = require("./referrals.js");
const { actions, emptyDb, migrateLegacyDb, publicState, maskedId,
  verifyWalletToken } = referrals._test;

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
  // Reentrega idempotente: mismo id hasta confirmar aplicado.
  assert.equal(publicState(db, WALLET, now).claims.length, 0);
  const delivered = actions.me(db, WALLET, {}, now);
  assert.equal(delivered.claims.length, 1);
  assert.equal(delivered.claims[0].amount, 5);
  const again = actions.me(db, WALLET, {}, now);
  assert.equal(again.claims.length, 1);
  assert.equal(again.claims[0].id, delivered.claims[0].id);
  const confirmed = actions.claimApplied(
    db, WALLET, { claimId: delivered.claims[0].id }, now,
  );
  assert.equal(confirmed.claims.length, 0);
  assert.equal(actions.me(db, WALLET, {}, now).claims.length, 0);
}

// Bienvenida: mismo tramo/id hasta confirmar total aplicado.
{
  const db = emptyDb();
  const ref = actions.me(db, REFERRER, {}, now);
  const first = actions.me(db, WALLET, { refCode: ref.code }, now);
  assert.ok(first.welcome && first.welcome.gold > 0);
  const second = actions.me(db, WALLET, {}, now);
  assert.equal(second.welcome.id, first.welcome.id);
  assert.equal(second.welcome.gold, first.welcome.gold);
  const third = actions.welcomeClaimed(db, WALLET, {
    welcomeId: first.welcome.id,
    welcomeAppliedTotal: first.welcome.gold,
  }, now);
  assert.equal(third.welcome, null);
}
// Auto-referido bloqueado.
{
  const db = emptyDb();
  const own = actions.me(db, WALLET, {}, now);
  const self = actions.me(db, WALLET, { refCode: own.code }, now);
  assert.equal(self.referredByCode, null);
  assert.equal(self.welcome, null);
}
// Reclamo: reentrega mismo id hasta claimApplied.
{
  const db = emptyDb();
  actions.me(db, WALLET, {}, now);
  db.users[WALLET].pending = 120;
  const claimed = actions.claim(db, WALLET, {}, now);
  assert.equal(claimed.claims.length, 1);
  assert.equal(claimed.claims[0].amount, 120);
  const again = actions.claim(db, WALLET, {}, now);
  assert.equal(again.claims.length, 1);
  assert.equal(again.claims[0].id, claimed.claims[0].id);
  actions.claimApplied(db, WALLET, { claimId: claimed.claims[0].id }, now);
  const meAgain = actions.me(db, WALLET, {}, now);
  assert.equal(meAgain.claims.length, 0);
}
// C2/A4 + v0.326 (medios 11/35): sin allowance inicial,
// repetir reportes en el mismo instante no acredita nada;
// tras 1 h de allowance acumulado acredita con tope, y el
// tope global por referidor corta entre referidos.
{
  const db = emptyDb();
  const ref = actions.me(db, REFERRER, {}, now);
  const alt = "0x4444444444444444444444444444444444444444";
  actions.me(db, alt, { refCode: ref.code }, now);
  actions.report(db, alt, { goldGeneratedTotal: 0 }, now);
  for (let i = 1; i <= 50; i++) {
    actions.report(db, alt, { goldGeneratedTotal: i * 100000 }, now);
  }
  assert.equal(db.users[REFERRER].pending, 0);
  actions.report(db, alt, { goldGeneratedTotal: 10000000 },
    now + 3600_000);
  assert.ok(db.users[REFERRER].pending <= 100);
  assert.equal(db.users[REFERRER].pending, 100);
  // Tope global: 6 referidos con allowance lleno no pasan de
  // 10000 generado acreditado/día (500 de saldo) al referidor.
  const db2 = emptyDb();
  const ref2 = actions.me(db2, REFERRER, {}, now);
  for (let i = 0; i < 6; i++) {
    const w = "0x" + String(i + 5).repeat(40);
    actions.me(db2, w, { refCode: ref2.code }, now);
    db2.users[w].generatedAllowance = 14000;
    actions.report(db2, w, { goldGeneratedTotal: 0 }, now);
    db2.users[w].generatedAllowance = 14000;
    actions.report(db2, w, { goldGeneratedTotal: 100000 }, now);
  }
  assert.ok(db2.users[REFERRER].pending <= 500);
  assert.equal(db2.users[REFERRER].pending, 500);
}

// v0.220 A5/A6: dominio fuera de allow-list aunque Origin
// coincida; refCode CONSTRUCTOR no crea referidor falso ni
// caja; tope welcome por referidor/día en wallet nueva.
{
  const evil = Buffer.from(JSON.stringify({
    v: 2, address: WALLET, domain: "evil.example",
    nonce: "00112233445566778899aabbccddeeff",
    issuedAt: now, expiresAt: now + 3600_000,
    signature: "0x" + "11".repeat(65),
  })).toString("base64url");
  assert.throws(
    () => verifyWalletToken(evil, { headers: {
      origin: "https://evil.example",
      referer: "https://evil.example/",
    } }),
    /bad_domain/,
  );
  const db = emptyDb();
  const st = actions.me(db, WALLET, { refCode: "CONSTRUCTOR" }, now);
  assert.equal(st.referredByCode, null);
  assert.equal(st.welcome, null);
  const db2 = emptyDb();
  const ref = actions.me(db2, REFERRER, {}, now);
  let welcomes = 0;
  for (let i = 0; i < 5; i++) {
    const w = "0x" + String(i + 7).repeat(40);
    const s = actions.me(db2, w, { refCode: ref.code }, now);
    if (s.welcome) welcomes++;
  }
  assert.equal(welcomes, 3);
}

console.log(
  "OK referrals.test.js v0.220: auditoría Cloudflare (dominio allow-list sin Origin, CONSTRUCTOR sin referidor falso, welcome cap 3/referidor/día); v0.206: alta por wallet con caja, migración sin perder código/saldo/referidos, reentrega idempotente de bienvenida/reclamos hasta confirmar, auto-referido bloqueado, allowance y topes globales anti-alt",
);
