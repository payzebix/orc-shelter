// Ghorzun — backend social (v0.242): comercio entre jugadores
// y clanes. POST /api/social { action, ... } con la sesión
// firmada por la wallet (misma verificación que /api/referrals
// y /api/gold: dominio allow-list, challenge del servidor y
// revocación). Almacenamiento: un JSON privado en el mismo
// Blob store (ghorzun/social.json) con concurrencia optimista:
// cada acción muta atómicamente, así un ítem listado se vende
// UNA sola vez (sin doble gasto) y las entregas llevan id
// idempotente que el cliente aplica una vez a su partida.
//
// Comercio: el vendedor escrow el ítem en el servidor al
// listar (su cliente lo retira del inventario al confirmar);
// el comprador paga el precio en oro quemándolo en el Banco
// (cola de quema del libro mayor, como cualquier gasto) y el
// vendedor recibe el precio menos la comisión del 10% como
// oro reclamable: la comisión sale de circulación (quemada).
// Clanes: crear/unirse/salir, miembros visibles, defensa
// aliada (+1% daño defensor por miembro, tope +20%) y misión
// semanal de clan (enemigos derrotados entre todos) con
// recompensa en hierro reclamable una vez por semana.
"use strict";
const crypto = require("node:crypto");
const BLOB_PATHNAME = "ghorzun/social.json";
const TRADE_FEE_RATE = 0.10;
const TRADE_MIN_GOLD = 1;
const TRADE_MAX_GOLD = 240;
const MAX_LISTINGS_PER_WALLET = 10;
const MAX_CLAN_MEMBERS = 30;
const CLAN_MISSION_TARGET = 50;
const CLAN_MISSION_IRON = 500;
// Ítems comerciables: equipo y consumibles de la tienda
// (debe coincidir con SHOP de engine.ts; sin cajas/mejoras).
const TRADEABLE_ITEMS = new Set([
  "hacha_hierro", "amuleto_chaman", "botas_rapidas", "collar_jefe",
  "colmillo_suerte", "guantes_obrero", "escudo_hueso", "tambor_guerra",
  "hacha_guerra", "cetro_arcano", "botas_viento", "manto_jefe",
  "hacha_tosca", "amuleto_hueso", "botas_cuero", "collar_dientes",
  "colmillo_roto", "guantes_remendados", "hacha_reforzada",
  "cetro_cristal", "botas_sombra", "manto_piel",
  "hacha_ancestral", "cetro_vacio", "botas_tormenta", "corona_jefe",
  "guantes_titan", "colmillo_dragon",
  "hacha_montana", "cetro_estrella", "botas_vacio", "manto_rey",
  "pocion_salud", "pocion_mayor", "festin_tribu", "kit_reparacion",
  "antena_imant", "caja_comida", "caja_agua",
  // Pociones del laboratorio (v0.289): comerciables.
  "pocion_vigor", "pocion_alegria", "pocion_produccion",
  "elixir_guardia",
]);
function emptyDb() {
  return { listings: {}, clans: {}, members: {}, claims: {},
    sessionFirstSeen: {}, sessionRevocations: {}, sessionEpochs: {},
    clanCooldowns: {}, listingQuota: {} };
}
function normalizeDb(db) {
  const out = emptyDb();
  if (db && typeof db === "object") {
    for (const k of Object.keys(out)) {
      if (db[k] && typeof db[k] === "object") out[k] = db[k];
    }
  }
  // v0.245: wallets siempre en minúsculas (miembros, vendedor/
  // comprador de anuncios, reclamos y fundador de clan); una
  // clave checksum heredada se renombra y si ya existe la de
  // minúsculas manda esa.
  const lowerWallet = (v) =>
    typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v)
      ? v.toLowerCase() : v;
  for (const map of [out.members, out.sessionEpochs, out.sessionFirstSeen]) {
    for (const key of Object.keys(map)) {
      const lower = lowerWallet(key);
      if (lower === key) continue;
      if (!(lower in map)) map[lower] = map[key];
      delete map[key];
    }
  }
  for (const listing of Object.values(out.listings)) {
    if (!listing) continue;
    listing.seller = lowerWallet(listing.seller);
    if (listing.buyer) listing.buyer = lowerWallet(listing.buyer);
  }
  for (const claim of Object.values(out.claims)) {
    if (claim) claim.userId = lowerWallet(claim.userId);
  }
  for (const clan of Object.values(out.clans)) {
    if (clan) clan.founder = lowerWallet(clan.founder);
  }
  return out;
}
const CLEAR_ERRORS = {
  item_not_in_server_inventory:
    "Ese ítem aún no está sincronizado con el servidor. Espera unos segundos e inténtalo de nuevo.",
  bad_item: "Ese ítem no se puede vender.",
  bad_price: "El precio debe estar entre 1 y 240 de oro.",
  too_many_listings: "Ya tienes 10 ítems a la venta. Cancela uno para vender otro.",
  listing_cap: "El comercio está lleno ahora mismo. Inténtalo más tarde.",
  listing_gone: "Esa venta ya no está disponible.",
  own_listing: "No puedes comprar tu propio ítem.",
  listing_reserved: "Otro jugador está comprando ese ítem ahora mismo.",
  too_many_reserves: "Ya estás comprando varios ítems. Termina una compra primero.",
  not_yours: "Esa venta no es tuya.",
  listing_settling: "Esa venta se está completando. Espera unos segundos.",
  payment_required: "Falta el pago en oro para completar la compra.",
  payment_already_used: "Ese pago ya se usó en otra compra.",
  payment_not_verified:
    "El pago aún no se confirmó. Espera unos segundos e inténtalo de nuevo; no se te cobró dos veces.",
  escrow_conflict: "Ese ítem ya está en una venta. Actualiza el comercio.",
  no_escrow: "Esa venta ya no está disponible.",
  no_ledger: "Tu partida aún se está sincronizando. Espera unos segundos.",
  already_in_clan: "Ya estás en un clan. Sal del actual para unirte a otro.",
  bad_clan_name: "El nombre del clan necesita al menos 3 letras y la etiqueta 2.",
  clan_cap: "Hay demasiados clanes ahora mismo. Inténtalo más tarde.",
  clan_create_cooldown: "Espera un poco antes de crear otro clan.",
  mission_pool_exhausted: "La recompensa de misión de tu clan ya se repartió esta semana.",
  listing_rate: "Estás publicando demasiadas ventas seguidas. Espera un poco.",
  clan_name_taken: "Ya hay un clan con ese nombre.",
  clan_gone: "Ese clan ya no existe.",
  clan_full: "Ese clan está lleno.",
  gold_backend_unavailable:
    "El servidor de comercio no responde ahora. Inténtalo de nuevo en unos segundos.",
  gold_conflict: "Hubo un choque de sincronización. Inténtalo de nuevo.",
  rate_limited: "Demasiadas peticiones seguidas. Espera un minuto.",
  session_revoked: "Tu sesión caducó. Vuelve a conectar tu wallet.",
  bad_session_challenge: "Tu sesión caducó. Vuelve a conectar tu wallet.",
  bad_action: "Esa acción no está disponible.",
};
function clearError(error) {
  const code = String(error || "server_error").split(":")[0].trim();
  const text = CLEAR_ERRORS[code];
  return text ? `${code}: ${text}` : String(error || "server_error");
}
function maskedId(userId) {
  return userId ? `${userId.slice(0, 6)}…${userId.slice(-4)}` : "";
}
function weekKey(now) {
  const d = new Date(now);
  const day = (d.getUTCDay() + 6) % 7;
  const monday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
  return new Date(monday).toISOString().slice(0, 10);
}
function cleanName(v, max) {
  return String(v || "").replace(/[<>&"']/g, "").trim().slice(0, max);
}
function publicState(db, userId, now) {
  const listings = Object.values(db.listings)
    .filter((l) => l && l.escrowed === true &&
      (l.status === "open" ||
       (l.status === "reserved" && l.reservedBy === userId)))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 100)
    .map((l) => ({
      id: l.id, itemId: l.itemId, priceGold: l.priceGold,
      seller: maskedId(l.seller), mine: l.seller === userId,
      createdAt: l.createdAt,
    }));
  const myClanId = db.members[userId]?.clanId || null;
  // v0.336 (bajo 77): conteo en una pasada, no cuadrático.
  const memberCounts = {};
  for (const m of Object.values(db.members))
    if (m && m.clanId)
      memberCounts[m.clanId] = (memberCounts[m.clanId] || 0) + 1;
  const clans = Object.values(db.clans)
    .filter((c) => memberCounts[c.id] > 0)
    .map((c) => ({
      id: c.id, name: c.name, tag: c.tag,
      members: memberCounts[c.id] || 0,
      mine: c.id === myClanId,
    }))
    .sort((a, b) => b.members - a.members)
    .slice(0, 50);
  let clan = null;
  if (myClanId && db.clans[myClanId]) {
    const c = db.clans[myClanId];
    const members = Object.entries(db.members)
      .filter(([, m]) => m.clanId === myClanId)
      .map(([id, m]) => ({
        wallet: maskedId(id),
        memberWallet: c.founder === userId ? id : undefined,
        name: m.name || "", me: id === userId,
        joinedAt: m.joinedAt, weekKills: m.weekKey === weekKey(now) ? (m.weekKills || 0) : 0,
      }))
      .sort((a, b) => b.weekKills - a.weekKills);
    const missionKills = Math.max(
      members.reduce((a, m) => a + m.weekKills, 0),
      c.missionWeek === weekKey(now) ? (c.missionKillsSnapshot || 0) : 0);
    clan = {
      id: c.id, name: c.name, tag: c.tag, members,
      isFounder: c.founder === userId,
      // v0.336 (bajos 85/147): defensa solo de miembros
      // activos de verdad (reporte/actividad ≤7 días y
      // ≥24 h en el clan); Sybils envejecidas no cuentan.
      defensePct: Math.min(10, Math.max(0,
        Object.entries(db.members)
          .filter(([, m]) => m.clanId === myClanId &&
            now - (m.joinedAt || now) >= 24 * 3600_000 &&
            now - (m.lastActiveAt || 0) <= 7 * 24 * 3600_000)
          .length - 1)),
      mission: {
        week: weekKey(now), kills: missionKills,
        target: CLAN_MISSION_TARGET, iron: CLAN_MISSION_IRON,
        claimed: Boolean(db.claims[`${userId}:clan:${weekKey(now)}`]),
      },
    };
  }
  const deliveries = Object.values(db.claims)
    .filter((c) => c && c.userId === userId && !c.applied)
    .map((c) => ({ id: c.id, kind: c.kind, itemId: c.itemId || null,
      gold: c.gold || 0, iron: c.iron || 0 }));
  return { listings, clans, clan, deliveries, feeRate: TRADE_FEE_RATE };
}
const actions = {
  me(db, userId, body, now) {
    return publicState(db, userId, now);
  },
  listItem() { return { error: "trade_async" }; },
  reserveListing() { return { error: "trade_async" }; },
  cancelListing() { return { error: "trade_async" }; },
  buyListing() { return { error: "trade_async" }; },
  createClan(db, userId, body, now) {
    if (db.members[userId]?.clanId) return { error: "already_in_clan" };
    const name = cleanName(body.name, 24);
    const tag = cleanName(body.tag, 5).toUpperCase();
    if (name.length < 3 || tag.length < 2) return { error: "bad_clan_name" };
    // v0.326 (medio 13): los clanes vacíos se podan al crear
    // y no cuentan para el cap; crear tiene cooldown por
    // wallet. Una wallet ya no llena el cap con vacíos.
    db.clanCooldowns = db.clanCooldowns &&
      typeof db.clanCooldowns === "object" ? db.clanCooldowns : {};
    if (now - (db.clanCooldowns[userId] || 0) < 3600_000)
      return { error: "clan_create_cooldown" };
    const counts = {};
    const lastActive = {};
    for (const m of Object.values(db.members)) {
      if (!m || !m.clanId) continue;
      counts[m.clanId] = (counts[m.clanId] || 0) + 1;
      lastActive[m.clanId] = Math.max(
        lastActive[m.clanId] || 0, m.lastActiveAt || m.joinedAt || 0);
    }
    for (const [id, clan] of Object.entries(db.clans)) {
      const members = counts[id] || 0;
      if (members === 0) delete db.clans[id];
      else if (Object.keys(db.clans).length >= 5000 &&
          ((members === 1 &&
            now - (clan.createdAt || 0) > 30 * 24 * 3600_000) ||
           now - (lastActive[id] || clan.createdAt || 0) >
             90 * 24 * 3600_000)) {
        // v0.336 (bajo 145): con el cap lleno, clanes
        // inactivos >90 días se archivan aunque quede
        // fundador; Sybils no bloquean para siempre.
        for (const [mid, m] of Object.entries(db.members))
          if (m.clanId === id) delete db.members[mid];
        delete db.clans[id];
      }
    }
    if (Object.keys(db.clans).length >= 5000) return { error: "clan_cap" };
    db.clanCooldowns[userId] = now;
    if (Object.values(db.clans).some((c) => c.name.toLowerCase() === name.toLowerCase()))
      return { error: "clan_name_taken" };
    const id = `clan_${crypto.randomBytes(6).toString("hex")}`;
    db.clans[id] = { id, name, tag, createdAt: now, founder: userId };
    db.members[userId] = { clanId: id, name: cleanName(body.playerName, 24),
      joinedAt: now, weekKey: weekKey(now), weekKills: 0, killsBase: null };
    return publicState(db, userId, now);
  },
  joinClan(db, userId, body, now) {
    if (db.members[userId]?.clanId) return { error: "already_in_clan" };
    const clan = db.clans[String(body.clanId || "")];
    if (!clan) return { error: "clan_gone" };
    let count = Object.values(db.members).filter((m) => m.clanId === clan.id).length;
    if (count >= MAX_CLAN_MEMBERS) {
      // v0.336 (bajo 84): hueco podando inactivos sin
      // contribución >30 días antes de declarar lleno.
      for (const [mid, m] of Object.entries(db.members)) {
        if (count < MAX_CLAN_MEMBERS) break;
        if (m.clanId === clan.id && mid !== clan.founder &&
            now - (m.lastActiveAt || m.joinedAt || 0) >
              30 * 24 * 3600_000 && !(m.weekKills > 0)) {
          delete db.members[mid]; count--;
        }
      }
    }
    if (count >= MAX_CLAN_MEMBERS) return { error: "clan_full" };
    db.members[userId] = { clanId: clan.id, name: cleanName(body.playerName, 24),
      joinedAt: now, weekKey: weekKey(now), weekKills: 0, killsBase: null };
    return publicState(db, userId, now);
  },
  kickMember(db, userId, body, now) {
    // v0.336 (bajo 84): el fundador puede expulsar.
    const clanId = db.members[userId]?.clanId;
    const clan = clanId && db.clans[clanId];
    if (!clan || clan.founder !== userId) return { error: "not_yours" };
    const target = String(body.memberWallet || "").toLowerCase();
    if (!target || target === userId ||
        db.members[target]?.clanId !== clanId)
      return { error: "clan_gone" };
    delete db.members[target];
    return publicState(db, userId, now);
  },
  leaveClan(db, userId, body, now) {
    const clanId = db.members[userId]?.clanId;
    delete db.members[userId];
    if (clanId) {
      const remaining = Object.entries(db.members)
        .filter(([, m]) => m.clanId === clanId)
        .sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
      if (!remaining.length) delete db.clans[clanId];
      // v0.460 (run-7 #44): si sale el fundador, el clan no
      // queda sin líder: hereda el miembro más antiguo.
      else if (db.clans[clanId]?.founder === userId)
        db.clans[clanId].founder = remaining[0][0];
    }
    return publicState(db, userId, now);
  },
  reportKills(db, userId, body, now) {
    const m = db.members[userId];
    if (!m?.clanId) return publicState(db, userId, now);
    const total = Math.max(0, Math.floor(Number(body.incidentsWon) || 0));
    const wk = weekKey(now);
    if (m.weekKey !== wk) {
      m.weekKey = wk; m.weekKills = 0;
      m.killsBase = total; m.killsHighWater = total;
      m.lastKillReportAt = now;
    }
    if (m.killsBase === null || m.killsBase === undefined) {
      m.killsBase = total; m.killsHighWater = total;
      m.lastKillReportAt = now;
    }
    // Anti-forja (v0.255): solo incrementos sobre el máximo
    // visto (bajar el total no resetea la base), acotados por
    // tiempo servidor (2/hora) y tope semanal 25 por miembro.
    const high = Math.max(m.killsHighWater ?? m.killsBase, m.killsBase);
    // v0.288: allowance fraccionario por tiempo servidor; el
    // spam inmediato no concede el mínimo 1 de antes.
    const hours = Math.max(0,
      (now - (m.lastKillReportAt || m.joinedAt || now)) / 3_600_000);
    // v0.326 (medios 14/44): 1 kill/hora de allowance, banco
    // máx. 2: fabricar kills con Sybils lleva horas reales.
    m.killAllowance = Math.min(2, Math.max(0, m.killAllowance || 0) + hours);
    if (total > high) {
      const allowed = Math.floor(m.killAllowance);
      const add = Math.min(total - high, allowed,
        Math.max(0, 25 - (m.weekKills || 0)));
      m.weekKills = (m.weekKills || 0) + add;
      m.killsHighWater = high + add;
      m.killAllowance = Math.max(0, m.killAllowance - add);
    }
    m.lastKillReportAt = now;
    m.lastActiveAt = now;
    if (cleanName(body.playerName, 24)) m.name = cleanName(body.playerName, 24);
    const clan = db.clans[m.clanId];
    if (clan) {
      const kills = Object.values(db.members)
        .filter((x) => x.clanId === m.clanId && x.weekKey === wk)
        .reduce((a, x) => a + (x.weekKills || 0), 0);
      if (kills >= CLAN_MISSION_TARGET &&
          clan.missionWeek !== wk) {
        clan.missionWeek = wk;
        clan.missionCompletedAt = now;
        // v0.336 (bajo 82): foto de elegibles/total; salir
        // después no des-completa ni barra a quien cumplió.
        clan.missionKillsSnapshot = kills;
        clan.missionEligible = Object.entries(db.members)
          .filter(([, x]) => x.clanId === m.clanId &&
            x.weekKey === wk && (x.weekKills || 0) >= 5)
          .map(([id]) => id);
      }
    }
    return publicState(db, userId, now);
  },
  claimClanMission(db, userId, body, now) {
    const state = publicState(db, userId, now);
    if (!state.clan) return { error: "no_clan" };
    if (state.clan.mission.kills < CLAN_MISSION_TARGET) return { error: "mission_incomplete" };
    const member = db.members[userId];
    const clanRec = db.clans[member?.clanId];
    // Anti-Sybil (v0.255): entró antes de completarse, lleva
    // >=12 h en el clan y contribuyó >=5 kills esta semana.
    // v0.326 (medio 16): la contribución debe ser de ESTA
    // semana (weekKey), no de la pasada.
    const snapshotEligible = clanRec?.missionWeek === weekKey(now) &&
      Array.isArray(clanRec.missionEligible) &&
      clanRec.missionEligible.includes(userId);
    if (!member || (!snapshotEligible &&
        (member.weekKey !== weekKey(now) ||
         (member.weekKills || 0) < 5)))
      return { error: "mission_contribution_required" };
    member.lastActiveAt = now;
    // Pool fijo (v0.326, medios 14/44): máx. 10 reclamantes
    // por clan y semana; Sybils no multiplican el hierro.
    const clanClaimants = Object.values(db.claims).filter((c) =>
      c && c.kind === "iron" && c.clanId === member.clanId &&
      c.week === weekKey(now)).length;
    if (clanClaimants >= 10) return { error: "mission_pool_exhausted" };
    if (now - (member.joinedAt || now) < 12 * 3_600_000)
      return { error: "mission_membership_too_new" };
    if (clanRec?.missionWeek === weekKey(now) &&
        clanRec.missionCompletedAt &&
        (member.joinedAt || 0) >= clanRec.missionCompletedAt)
      return { error: "mission_joined_after_completion" };
    const cid = `${userId}:clan:${weekKey(now)}`;
    if (db.claims[cid]) return { error: "already_claimed" };
    db.claims[cid] = { id: cid, userId, kind: "iron",
      iron: CLAN_MISSION_IRON, applied: false, createdAt: now,
      clanId: member.clanId, week: weekKey(now) };
    return publicState(db, userId, now);
  },
  deliveryApplied(db, userId, body, now) {
    const ids = Array.isArray(body.ids) ? body.ids.slice(0, 50) : [];
    for (const id of ids) {
      const c = db.claims[String(id)];
      if (c && c.userId === userId) { c.applied = true; c.appliedAt = now; }
    }
    return publicState(db, userId, now);
  },
};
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
function parseWalletToken(token, req) {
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
  return { userId: address, domain, nonce, issuedAt, expiresAt, signature };
}
// v0.314 (menos consumo Vercel): recuperar la dirección
// ECDSA en JS puro (BigInt) era el coste fijo de CADA
// petición. La firma de un token no cambia: se cachea el
// éxito por hash del token en la instancia (tope 1024).
// Caducidad y dominio se siguen comprobando al parsear y
// revocación/challenge en cada petición, como siempre.
const verifiedTokenCache = new Map();
// v0.326 (run-6, medios 37/51/58): caché NEGATIVA de firmas
// inválidas. Repetir el mismo token malo ya no fuerza una
// recuperación ECDSA pura en JS por petición: el fallo se
// recuerda 60 s por hash del token (tope LRU 1024).
const failedTokenCache = new Map();
function rememberFailedToken(cacheKey) {
  while (failedTokenCache.size >= 1024) {
    const oldest = failedTokenCache.keys().next().value;
    if (oldest === undefined) break;
    failedTokenCache.delete(oldest);
  }
  failedTokenCache.delete(cacheKey);
  failedTokenCache.set(cacheKey, Date.now() + 60_000);
}
function verifyParsedWalletToken(session) {
  const { userId: address, domain, nonce, issuedAt, expiresAt, signature } =
    session;
  const cacheKey = crypto.createHash("sha256")
    .update(`${address}|${domain}|${nonce}|${issuedAt}|${expiresAt}|${signature}`)
    .digest("hex");
  const failedUntil = failedTokenCache.get(cacheKey);
  if (failedUntil && failedUntil > Date.now())
    throw new Error("bad_signature");
  const cachedUntil = verifiedTokenCache.get(cacheKey);
  if (cachedUntil && cachedUntil > Date.now())
    return { userId: address, domain, nonce, issuedAt, expiresAt };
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
  if (!recovered || recovered.toLowerCase() !== address) {
    rememberFailedToken(cacheKey);
    throw new Error("bad_signature");
  }
  while (verifiedTokenCache.size >= 1024) {
    const oldest = verifiedTokenCache.keys().next().value;
    if (oldest === undefined) break;
    verifiedTokenCache.delete(oldest);
  }
  verifiedTokenCache.set(cacheKey, expiresAt);
  return { userId: address, domain, nonce, issuedAt, expiresAt };
}
function verifyWalletToken(token, req) {
  return verifyParsedWalletToken(parseWalletToken(token, req));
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

function blobAuth() {
  const token =
    process.env.BLOB_READ_WRITE_TOKEN || process.env.VERCEL_OIDC_TOKEN || "";
  let storeId = (process.env.BLOB_STORE_ID || "").replace(/^store_/, "");
  if (!storeId && token) storeId = token.split("_")[3] || "";
  return { token, storeId };
}

async function blobReadRaw(pathname = BLOB_PATHNAME) {
  const { token, storeId } = blobAuth();
  if (!token || !storeId) throw new Error("blob_not_configured");
  // Cache-busting único + no-cache: una lectura obsoleta devuelve
  // un etag viejo y TODAS las escrituras dan 412 (blob_conflict).
  const url = `https://${storeId}.private.blob.vercel-storage.com/${pathname}?cache=0&ts=${Date.now()}-${Math.random()}`;
  const res = await fetch(url, {
    headers: {
      authorization: `Bearer ${token}`,
      "cache-control": "no-cache",
      pragma: "no-cache",
    },
    signal: AbortSignal.timeout(8000), // v0.460 run-7 #84
  });
  if (res.status === 404) return { db: pathname === BLOB_PATHNAME ? emptyDb() : null, etag: null };
  if (!res.ok) throw new Error(`blob_read_${res.status}`);
  const declared = Number(res.headers.get("content-length") || 0);
  if (declared > 64 * 1024 * 1024) throw new Error("blob_too_large");
  const text = await res.text();
  if (text.length > 64 * 1024 * 1024) throw new Error("blob_too_large");
  let db;
  try {
    db = JSON.parse(text);
  } catch {
    throw new Error("blob_corrupt");
  }
  return { db: pathname === BLOB_PATHNAME ? normalizeDb(db) : db, etag: res.headers.get("etag") };
}

function etagVariants(etag) {
  if (!etag) return [null];
  const stripped = etag.replace(/^W\//, "").replace(/^"|"$/g, "");
  return stripped === etag ? [etag] : [etag, stripped];
}

async function blobWrite(db, etag, pathname = BLOB_PATHNAME) {
  const { token, storeId } = blobAuth();
  const url = `https://vercel.com/api/blob/?pathname=${encodeURIComponent(pathname)}`;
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
  else headers["x-if-none-match"] = "*"; // v0.336: crear-solo, nunca pisar
  const res = await fetch(url, {
    method: "PUT",
    headers,
    body: JSON.stringify(db),
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 412) return false; // otro escribió antes: reintentar
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error("blob_write", res.status, detail.slice(0, 300));
    throw new Error(`blob_write_${res.status}`); // run-7 #97
  }
  return true;
}

// ------------------------------------------------------------------
// Almacén principal Supabase (v0.243): el documento entero vive
// en public.ghorzun_docs (key/doc/version, CAS por version) y
// Vercel Blob queda SOLO como respaldo si Supabase no está
// configurado o la tabla aún no existe (pegar el SQL nuevo de
// supabase-referrals.sql). La primera lectura con Supabase
// importa el documento del Blob una sola vez, sin perder nada.
// Lecturas de gate/solo-lectura cacheadas unos segundos en la
// instancia y escritura solo si el documento cambió de verdad:
// nada de reescribir el almacén entero en cada petición ni en
// peticiones rate-limited (esas ni llegan aquí).
// ------------------------------------------------------------------
const DOC_KEY = "social";
const DOC_CACHE_TTL_MS = 5_000;
let docCache = { db: null, etag: null, backend: null, at: 0 };
let docProbe = { ready: null, at: 0 };

function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  // v0.460 (run-7 #3): config parcial = fallo cerrado. Antes,
  // perder UNA variable caía en silencio al Blob viejo y
  // resucitaba estado vendido/revocado. Con el marcador de
  // migración puesto, perder AMBAS también falla cerrado.
  if (Boolean(url) !== Boolean(key))
    throw new Error("supabase_config_partial");
  if (!url && process.env.GHORZUN_SUPABASE_MIGRATED === "1")
    throw new Error("supabase_config_missing");
  return url && key ? { url, key } : null;
}

function supabaseDocHeaders(cfg, extra = {}) {
  return {
    apikey: cfg.key,
    authorization: `Bearer ${cfg.key}`,
    "content-type": "application/json",
    ...extra,
  };
}
async function supabaseDocRead(cfg, key = DOC_KEY) {
  const res = await fetch(
    `${cfg.url}/rest/v1/ghorzun_docs?key=eq.${encodeURIComponent(key)}&select=doc,version`,
    { headers: supabaseDocHeaders(cfg), signal: AbortSignal.timeout(8000) },
  );
  if (res.status === 404 || res.status === 400) {
    const detail = await res.text().catch(() => "");
    if (/ghorzun_docs|PGRST|42P01/.test(detail)) return { missing: true };
    throw new Error(`supabase_doc_read_${res.status}`);
  }
  if (!res.ok) throw new Error(`supabase_doc_read_${res.status}`);
  const rows = await res.json().catch(() => []);
  if (!Array.isArray(rows) || !rows.length) return { row: null };
  return { row: rows[0] };
}
async function supabaseDocInsert(cfg, db) {
  const res = await fetch(`${cfg.url}/rest/v1/ghorzun_docs`, {
    method: "POST",
    headers: supabaseDocHeaders(cfg, {
      prefer: "return=representation,resolution=ignore-duplicates",
    }),
    body: JSON.stringify({ key: DOC_KEY, doc: db, version: 1 }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`supabase_doc_insert_${res.status}`);
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}
async function supabaseDocWrite(cfg, db, version, key = DOC_KEY) {
  const res = await fetch(
    `${cfg.url}/rest/v1/ghorzun_docs?key=eq.${encodeURIComponent(key)}&version=eq.${encodeURIComponent(version)}`,
    {
      method: "PATCH",
      headers: supabaseDocHeaders(cfg, { prefer: "return=representation" }),
      body: JSON.stringify({
        doc: db, version: Number(version) + 1,
        updated_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!res.ok) throw new Error(`supabase_doc_write_${res.status}`);
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows.length > 0;
}
function cacheDoc(db, etag, backend) {
  docCache = { db, etag, backend, at: Date.now() };
  return { db, etag, backend };
}
/** Lectura del documento: Supabase primero, Blob de respaldo.
 *  Con {cached:true} (gate y solo-lectura) reutiliza la copia
 *  de la instancia durante DOC_CACHE_TTL_MS. */
async function blobRead(opts = {}) {
  if (opts.cached && docCache.db &&
      Date.now() - docCache.at < DOC_CACHE_TTL_MS)
    return { db: docCache.db, etag: docCache.etag, backend: docCache.backend };
  const cfg = supabaseConfig();
  if (cfg) {
    // Fail-closed (v0.255): con Supabase configurado, un fallo
    // NO cae al Blob viejo (split-brain que resucita estado
    // vendido/revocado). Blob solo si Supabase no está
    // configurado; la importación única inicial se conserva.
    try {
      const { row, missing } = await supabaseDocRead(cfg);
      if (missing) {
        docProbe = { ready: false, at: Date.now() };
        throw new Error("backend_unavailable: pega supabase-referrals.sql actualizado");
      } else {
        docProbe = { ready: true, at: Date.now() };
        if (row) return cacheDoc(normalizeDb(row.doc), row.version, "supabase");
        // Primera vez: importar el documento del Blob una vez.
        const imported = await blobReadRaw();
        const db = imported ? imported.db : emptyDb();
        const inserted = await supabaseDocInsert(cfg, db);
        if (inserted)
          return cacheDoc(normalizeDb(inserted.doc), inserted.version, "supabase");
        const again = await supabaseDocRead(cfg);
        if (again.row)
          return cacheDoc(normalizeDb(again.row.doc), again.row.version, "supabase");
        // v0.301 fail-closed: la importación no quedó
        // persistida ni se puede leer de vuelta; servir el
        // documento importado como si fuera Supabase (fail-open)
        // resucitaba estado viejo y las escrituras CAS
        // fallaban en silencio. Se reintenta en la próxima.
        throw new Error("backend_unavailable: importación inicial no confirmada");
      }
    } catch (error) {
      docProbe = { ready: false, at: Date.now() };
      throw error;
    }
  }
  const raw = await blobReadRaw();
  return cacheDoc(raw.db, raw.etag, "blob");
}
async function storeWrite(db, etag, backend) {
  if (backend === "supabase") {
    const cfg = supabaseConfig();
    if (!cfg) return false;
    const ok = await supabaseDocWrite(cfg, db, etag);
    if (ok) cacheDoc(db, Number(etag) + 1, "supabase");
    return ok;
  }
  for (const variant of etagVariants(etag)) {
    if (await blobWrite(db, variant)) {
      docCache = { db: null, etag: null, backend: null, at: 0 };
      return true;
    }
  }
  return false;
}

/** Lee, aplica la mutación (pura sobre db) y escribe con
 *  concurrencia optimista (A5, v0.183): SIN reescritura
 *  incondicional. Si el etag no casa tras los reintentos se
 *  lanza blob_conflict y el cliente reintenta la acción; nunca
 *  se pisa el saldo de otra petición ni se duplica un reclamo. */
let mutateQueue = Promise.resolve();
let mutatePending = 0;
async function mutateDb(mutator) {
  // v0.460 (run-7 #96): cola acotada por instancia.
  if (mutatePending >= 200)
    throw new Error("rate_limited: demasiadas mutaciones en curso");
  mutatePending++;
  const run = mutateQueue.then(() => mutateDbInner(mutator));
  mutateQueue = run.catch(() => undefined);
  try { return await run; } finally { mutatePending--; }
}
async function mutateDbInner(mutator) {
  for (let attempt = 0; attempt < 20; attempt++) {
    // v0.314: base cacheada si es reciente (CAS protege) y
    // copia nativa; antes cada mutación releía el documento
    // entero de Supabase y lo stringificaba/parseaba 3 veces.
    const read = attempt === 0 && docCache.db &&
        Date.now() - docCache.at < 2_500
      ? { db: docCache.db, etag: docCache.etag, backend: docCache.backend }
      : await blobRead();
    const { etag, backend } = read;
    const before = JSON.stringify(read.db);
    // Copia propia: mutar no contamina la caché de lecturas.
    const db = structuredClone(read.db);
    pruneSocialDb(db, Date.now());
    const result = mutator(db);
    if (result && result.__noWrite) return result.value;
    // Solo se escribe si cambió de verdad (v0.243).
    if (JSON.stringify(db) === before) return result;
    if (await storeWrite(db, etag, backend)) return result;
    docCache = { db: null, etag: null, backend: null, at: 0 };
    await new Promise((r) =>
      setTimeout(r, 40 + Math.random() * 160 * (attempt + 1)),
    );
  }
  throw new Error("blob_conflict: reintenta la acción");
}


function pruneSocialDb(db, now) {
  const DAY = 24 * 3600_000;
  for (const [id, l] of Object.entries(db.listings || {})) {
    if (!l) { delete db.listings[id]; continue; }
    if ((l.status === "sold" || l.status === "cancelled") &&
        now - (l.soldAt || l.cancelledAt || l.createdAt || 0) > 7 * DAY)
      delete db.listings[id];
    else if (l.status === "escrow_pending" && !l.escrowed &&
        now - (l.createdAt || 0) > 3600_000)
      delete db.listings[id];
    else if (l.status === "reserved" &&
        (l.reservedUntil || 0) <= now && !l.paymentIntentId) {
      l.status = "open"; delete l.reservedBy; delete l.reservedUntil;
    }
  }
  const counts = {};
  for (const m of Object.values(db.members || {}))
    if (m && m.clanId) counts[m.clanId] = (counts[m.clanId] || 0) + 1;
  for (const [id, clan] of Object.entries(db.clans || {})) {
    if (!counts[id]) delete db.clans[id];
    void clan;
  }
  for (const [wallet, at] of Object.entries(db.clanCooldowns || {})) {
    if (now - (Number(at) || 0) > DAY) delete db.clanCooldowns[wallet];
  }
  for (const [wallet, list] of Object.entries(db.listingQuota || {})) {
    const fresh = (Array.isArray(list) ? list : [])
      .filter((at) => now - at < 3600_000);
    if (fresh.length) db.listingQuota[wallet] = fresh;
    else delete db.listingQuota[wallet];
  }
  for (const [id, c] of Object.entries(db.claims || {})) {
    if (!c) { delete db.claims[id]; continue; }
    // v0.336 (bajo 83): backfill createdAt desde la semana.
    if (!c.createdAt && c.week)
      c.createdAt = Date.parse(`${c.week}T00:00:00Z`) || now;
    if (c.applied && (!c.appliedAt || now - c.appliedAt > 7 * DAY))
      delete db.claims[id];
    // Sin aplicar >30 días (v0.326, medio 17): el ítem/oro ya
    // está en el inventario/derecho servidor; la entrega a la
    // partida local caduca y el tombstone no vive 180 días.
    else if (!c.applied && c.createdAt &&
        now - c.createdAt > 30 * DAY)
      delete db.claims[id];
  }
  for (const [k, issuedAt] of Object.entries(db.sessionFirstSeen || {})) {
    if (Number(issuedAt) + SESSION_MAX_TTL_MS <= now)
      delete db.sessionFirstSeen[k];
  }
  for (const [k, rec] of Object.entries(db.sessionRevocations || {})) {
    const at = typeof rec === "number" ? rec : Number(rec?.at) || 0;
    if (at && at + SESSION_MAX_TTL_MS <= now)
      delete db.sessionRevocations[k];
  }
  for (const [k, at] of Object.entries(db.sessionEpochs || {})) {
    if (Number(at) + SESSION_MAX_TTL_MS <= now)
      delete db.sessionEpochs[k];
  }
}
// --- Comercio seguro cross-doc (v0.255) ---
// El inventario y el pago viven en el documento gold; social
// solo lista lo que gold escrow y solo vende tras verificar
// en gold una quema ligada a listing/comprador/precio.
const GOLD_DOC_KEY = "gold";
async function mutateGoldDoc(mutator) {
  const cfg = supabaseConfig();
  for (let attempt = 0; attempt < 20; attempt++) {
    let raw = null, etag = null, backend = "blob";
    if (cfg) {
      const { row, missing } = await supabaseDocRead(cfg, GOLD_DOC_KEY);
      if (missing || !row) throw new Error("gold_backend_unavailable");
      raw = row.doc; etag = row.version; backend = "supabase";
    } else {
      const read = await blobReadRaw(GOLD_BLOB_PATHNAME);
      if (!read.db) throw new Error("gold_backend_unavailable");
      raw = read.db; etag = read.etag;
    }
    const before = JSON.stringify(raw);
    const db = JSON.parse(before);
    db.balances = db.balances && typeof db.balances === "object" ? db.balances : {};
    db.burnIntents = db.burnIntents && typeof db.burnIntents === "object" ? db.burnIntents : {};
    const result = mutator(db);
    if (result && result.__noWrite) return result.value;
    if (JSON.stringify(db) === before) return result;
    let ok = false;
    if (backend === "supabase") ok = await supabaseDocWrite(cfg, db, etag, GOLD_DOC_KEY);
    else {
      for (const variant of etagVariants(etag)) {
        if (await blobWrite(db, variant, GOLD_BLOB_PATHNAME)) { ok = true; break; }
      }
    }
    if (ok) return result;
    await new Promise((r) => setTimeout(r, 40 + Math.random() * 160 * (attempt + 1)));
  }
  throw new Error("gold_conflict: reintenta la acción");
}
function goldEco(db, wallet) {
  const ledger = db.balances[wallet];
  if (!ledger) return null;
  ledger.economy = ledger.economy && typeof ledger.economy === "object"
    ? ledger.economy : {};
  const eco = ledger.economy;
  eco.tradeInventory = eco.tradeInventory && typeof eco.tradeInventory === "object"
    ? eco.tradeInventory : {};
  eco.tradeEquipped = eco.tradeEquipped && typeof eco.tradeEquipped === "object"
    ? eco.tradeEquipped : {};
  eco.tradeEscrows = eco.tradeEscrows && typeof eco.tradeEscrows === "object"
    ? eco.tradeEscrows : {};
  return { ledger, eco };
}
const round2 = (n) => Math.round(n * 100) / 100;
async function escrowTradeItem(listing) {
  return mutateGoldDoc((db) => {
    const found = goldEco(db, listing.seller);
    if (!found) return { ok: false, error: "item_not_in_server_inventory" };
    const { eco } = found;
    const prev = eco.tradeEscrows[listing.id];
    if (prev && prev.status === "escrowed" && prev.itemId === listing.itemId)
      return { ok: true, already: true };
    if (prev) return { ok: false, error: "escrow_conflict" };
    if (!((eco.tradeInventory[listing.itemId] || 0) > 0))
      return { ok: false, error: "item_not_in_server_inventory" };
    eco.tradeInventory[listing.itemId] -= 1;
    eco.tradeEscrows[listing.id] = {
      itemId: listing.itemId, seller: listing.seller,
      status: "escrowed", at: Date.now(),
    };
    return { ok: true };
  });
}
async function releaseTradeEscrow(listing, toWallet, status) {
  return mutateGoldDoc((db) => {
    const found = goldEco(db, listing.seller);
    if (!found) return { ok: false, error: "no_escrow" };
    const { eco } = found;
    const rec = eco.tradeEscrows[listing.id];
    if (rec && rec.itemId === listing.itemId && rec.status === status &&
        rec.releasedTo === toWallet)
      return { ok: true, already: true };
    if (!rec && listing.escrowed === true && status === "returned") {
      // Escrow huérfano (v0.301): el listing quedó marcado
      // escrowed (solo se marca tras escrow confirmado) pero
      // el registro en gold se perdió en un corte entre
      // documentos. Se devuelve el ítem al vendedor una vez,
      // dejando registro, en vez de perderlo para siempre.
      const dest0 = goldEco(db, toWallet);
      if (!dest0) return { ok: false, error: "no_ledger" };
      dest0.eco.tradeInventory[listing.itemId] =
        (dest0.eco.tradeInventory[listing.itemId] || 0) + 1;
      eco.tradeEscrows[listing.id] = {
        itemId: listing.itemId, seller: listing.seller,
        status, releasedTo: toWallet, releasedAt: Date.now(),
        orphanRecovered: true,
      };
      return { ok: true, orphanRecovered: true };
    }
    if (!rec || rec.status !== "escrowed" || rec.itemId !== listing.itemId)
      return { ok: false, error: "no_escrow" };
    const dest = goldEco(db, toWallet);
    if (!dest) return { ok: false, error: "no_ledger" };
    dest.eco.tradeInventory[listing.itemId] =
      (dest.eco.tradeInventory[listing.itemId] || 0) + 1;
    rec.status = status;
    rec.releasedTo = toWallet;
    rec.releasedAt = Date.now();
    return { ok: true };
  });
}
/** Crédito de oro de comercio/reembolso con el cupo diario
 *  compartido (v0.288/v0.301; v0.311 también el reembolso,
 *  que antes entraba entero fuera de cupo y era wash-trading
 *  gratis): máximo 15/día entre comercio y oro ganado entra
 *  ya como derecho; el resto queda pendiente y se libera al
 *  mismo ritmo en syncBalanceDb. */
function creditTradeGoldCapped(found, amount) {
  const { ledger, eco } = found;
  const day = new Date().toISOString().slice(0, 10);
  if (eco.tradeEarnedDay !== day) {
    eco.tradeEarnedDay = day;
    eco.tradeEarnedToday = 0;
  }
  const earnedToday = eco.earnedDayKey === day
    ? (eco.earnedCreditedToday || 0) : 0;
  const immediate = round2(Math.min(
    amount,
    Math.max(0, 15 - (eco.tradeEarnedToday || 0) - earnedToday)));
  const pending = round2(amount - immediate);
  eco.tradeEarnedToday = round2((eco.tradeEarnedToday || 0) + immediate);
  eco.tradeEarnedPending = round2((eco.tradeEarnedPending || 0) + pending);
  ledger.balance = round2((ledger.balance || 0) + immediate);
  ledger.totalEarned = round2((ledger.totalEarned || 0) + immediate);
  eco.earnedEntitlement =
    round2((eco.earnedEntitlement || 0) + immediate);
  return { immediate, pending };
}
async function settleTradePayment(listing, buyer, paymentIntentId) {
  return mutateGoldDoc((db) => {
    const intent = db.burnIntents[String(paymentIntentId || "")];
    const d = intent?.descriptor;
    if (!intent || intent.userId !== buyer || !d ||
        d.type !== "trade" || d.listingId !== listing.id ||
        d.seller !== listing.seller || d.itemId !== listing.itemId ||
        d.priceGold !== listing.priceGold ||
        Math.abs((intent.amount || 0) - listing.priceGold) > 0.001 ||
        Math.abs((intent.onChainAmount || 0) - listing.priceGold) > 0.001 ||
        !(intent.status === "burned" || intent.status === "claimed") ||
        !intent.txHash)
      return { ok: false, error: "payment_not_verified" };
    if (intent.tradeSettledAt)
      return { ok: true, already: true,
        fee: intent.tradeFee ?? round2(listing.priceGold * TRADE_FEE_RATE),
        sellerGold: intent.tradeSellerGold ??
          round2(listing.priceGold - round2(listing.priceGold * TRADE_FEE_RATE)) };
    const seller = goldEco(db, listing.seller);
    const buyerEco = goldEco(db, buyer);
    if (!seller || !buyerEco) return { ok: false, error: "no_ledger" };
    const rec = seller.eco.tradeEscrows[listing.id];
    if (!rec || rec.status !== "escrowed" || rec.itemId !== listing.itemId)
      return { ok: false, error: "no_escrow" };
    const fee = Math.max(0.01,
      Math.round(listing.priceGold * TRADE_FEE_RATE * 100) / 100);
    const sellerGold = round2(listing.priceGold - fee);
    intent.tradeSettledAt = Date.now();
    intent.tradeFee = fee;
    intent.tradeSellerGold = sellerGold;
    intent.status = "claimed";
    intent.claimedAt = intent.claimedAt || Date.now();
    rec.status = "sold";
    rec.releasedTo = buyer;
    rec.releasedAt = Date.now();
    buyerEco.eco.tradeInventory[listing.itemId] =
      (buyerEco.eco.tradeInventory[listing.itemId] || 0) + 1;
    creditTradeGoldCapped(seller, sellerGold);
    seller.eco.tradeEarnedTotal =
      round2((seller.eco.tradeEarnedTotal || 0) + sellerGold);
    return { ok: true, fee, sellerGold };
  });
}
/** Reembolso de un pago quemado sin entrega (v0.301,
 *  auditoría run-4: estados pagados sin recuperación). Si el
 *  comprador quemó el precio pero el ítem ya no se puede
 *  entregar (escrow vendido a otro, cancelado/devuelto o
 *  listing terminal), se le acredita el precio entero como
 *  derecho ganado una sola vez: el oro quemado en cadena
 *  respalda el reembolso, no se crea de la nada. */
async function refundTradePayment(listing, buyer, paymentIntentId) {
  return mutateGoldDoc((db) => {
    const intent = db.burnIntents[String(paymentIntentId || "")];
    const d = intent?.descriptor;
    if (!intent || intent.userId !== buyer || !d ||
        d.type !== "trade" || d.listingId !== listing.id ||
        d.seller !== listing.seller || d.itemId !== listing.itemId ||
        d.priceGold !== listing.priceGold ||
        Math.abs((intent.amount || 0) - listing.priceGold) > 0.001 ||
        Math.abs((intent.onChainAmount || 0) - listing.priceGold) > 0.001 ||
        !(intent.status === "burned" || intent.status === "claimed") ||
        !intent.txHash)
      return { ok: false, error: "payment_not_verified" };
    if (intent.tradeSettledAt) return { ok: false, error: "already_settled" };
    if (intent.tradeRefundedAt)
      return { ok: true, already: true, refundGold: listing.priceGold };
    const buyerEco = goldEco(db, buyer);
    if (!buyerEco) return { ok: false, error: "no_ledger" };
    intent.tradeRefundedAt = Date.now();
    intent.status = "claimed";
    intent.claimedAt = intent.claimedAt || Date.now();
    // Con cupo (v0.311): el reembolso no salta el 15/día.
    creditTradeGoldCapped(buyerEco, listing.priceGold);
    return { ok: true, refundGold: listing.priceGold };
  });
}
/** Reembolso por intención con descriptor incorrecto
 *  (v0.311, run-5 alto A2): el comprador quemó el precio con
 *  una intención ligada a este listing pero con vendedor/
 *  ítem/precio que no casan, así que ni settle ni el
 *  reembolso exacto podían liquidarla y el escrow quedaba
 *  bloqueado para siempre. Se reembolsa el importe quemado
 *  de la propia intención una sola vez, con cupo; esa
 *  intención no puede liquidar en ningún otro listing
 *  porque su descriptor nombra este. */
async function refundTradePaymentByIntent(listingId, paymentIntentId) {
  return mutateGoldDoc((db) => {
    const intent = db.burnIntents[String(paymentIntentId || "")];
    const d = intent?.descriptor;
    if (!intent || !d || d.type !== "trade" ||
        d.listingId !== listingId ||
        !(intent.status === "burned" || intent.status === "claimed") ||
        !intent.txHash || !(intent.amount > 0) ||
        Math.abs((intent.onChainAmount || 0) - intent.amount) > 0.001)
      return { ok: false, error: "payment_not_verified" };
    if (intent.tradeSettledAt) return { ok: false, error: "already_settled" };
    if (intent.tradeRefundedAt)
      return { ok: true, already: true, refundGold: intent.amount };
    const buyerEco = goldEco(db, intent.userId);
    if (!buyerEco) return { ok: false, error: "no_ledger" };
    intent.tradeRefundedAt = Date.now();
    intent.status = "claimed";
    intent.claimedAt = intent.claimedAt || Date.now();
    creditTradeGoldCapped(buyerEco, round2(intent.amount));
    return { ok: true, refundGold: round2(intent.amount),
      buyer: intent.userId };
  });
}
/** Foto única del comercio en el doc gold (v0.311, run-5
 *  A4): UNA lectura para todos los listings, en vez de leer
 *  el documento entero por cada sold/cancelled de 30 días.
 *  Devuelve intenciones de comercio quemadas por listing y
 *  escrows por listing. */
async function goldTradeSnapshot() {
  return mutateGoldDoc((db) => {
    const intentsByListing = {};
    for (const intent of Object.values(db.burnIntents || {})) {
      const d = intent?.descriptor;
      if (!intent || !d || d.type !== "trade" || !d.listingId)
        continue;
      if (!((intent.status === "burned" ||
             intent.status === "claimed") && intent.txHash))
        continue;
      (intentsByListing[d.listingId] =
        intentsByListing[d.listingId] || []).push({
        id: intent.id, userId: intent.userId,
        amount: intent.amount, onChainAmount: intent.onChainAmount,
        descriptor: { ...d },
        tradeSettledAt: intent.tradeSettledAt || null,
        tradeRefundedAt: intent.tradeRefundedAt || null,
        createdAt: intent.createdAt || null, // run-7 #102
        tradeSellerGold: intent.tradeSellerGold || null,
        tradeFee: intent.tradeFee || null,
      });
    }
    const escrowsByListing = {};
    for (const [wallet, ledger] of Object.entries(db.balances || {})) {
      const escrows = ledger?.economy?.tradeEscrows;
      if (!escrows || typeof escrows !== "object") continue;
      for (const [listingId, rec] of Object.entries(escrows)) {
        if (rec) escrowsByListing[listingId] =
          { ...rec, seller: rec.seller || wallet };
      }
    }
    return { __noWrite: true,
      value: { intentsByListing, escrowsByListing } };
  });
}
async function goldTradeState(listing) {
  const snap = await goldTradeSnapshot();
  const intents = snap.intentsByListing[listing.id] || [];
  const burned = intents.find((intent) =>
      !intent.tradeSettledAt && !intent.tradeRefundedAt) || null;
  return {
    escrow: snap.escrowsByListing[listing.id] || null,
    burnedIntent: burned,
  };
}
/** Valida un pago ANTES de marcar el listing settling
 *  (v0.311): una intención ajena/inventada/con descriptor
 *  incorrecto ya no bloquea el escrow. */
async function validateTradePayment(listing, buyer, paymentIntentId) {
  return mutateGoldDoc((db) => {
    const intent = db.burnIntents[String(paymentIntentId || "")];
    const d = intent?.descriptor;
    const ok = Boolean(intent && intent.userId === buyer && d &&
      d.type === "trade" && d.listingId === listing.id &&
      d.seller === listing.seller && d.itemId === listing.itemId &&
      d.priceGold === listing.priceGold &&
      Math.abs((intent.amount || 0) - listing.priceGold) <= 0.001 &&
      Math.abs((intent.onChainAmount || 0) - listing.priceGold) <= 0.001 &&
      (intent.status === "burned" || intent.status === "claimed") &&
      intent.txHash && !intent.tradeSettledAt &&
      !intent.tradeRefundedAt);
    return { __noWrite: true, value: { ok } };
  });
}
async function finalizeSoldListing(
  listing, buyer, sellerGold, fee, now, paymentIntentId,
) {
  return mutateDb((db) => {
    const l = db.listings[listing.id];
    if (l) {
      l.status = "sold"; l.soldAt = l.soldAt || now;
      l.buyer = buyer; l.escrowed = true; l.fee = fee;
      if (paymentIntentId) l.paymentIntentId = paymentIntentId;
    }
    const itemClaim = `${buyer}:item:${listing.id}`;
    if (!db.claims[itemClaim])
      db.claims[itemClaim] = { id: itemClaim, userId: buyer, kind: "item",
        itemId: listing.itemId, applied: false, createdAt: now };
    const goldClaim = `${listing.seller}:gold:${listing.id}`;
    if (!db.claims[goldClaim])
      db.claims[goldClaim] = { id: goldClaim, userId: listing.seller,
        kind: "trade_gold", gold: sellerGold, applied: false, createdAt: now };
    return { ok: true, fee };
  });
}
async function addRefundClaim(listingId, buyer, gold, now) {
  return mutateDb((db) => {
    const cid = `${buyer}:refund:${listingId}`;
    if (!db.claims[cid])
      db.claims[cid] = { id: cid, userId: buyer,
        kind: "trade_gold", gold, applied: false, createdAt: now };
    return { ok: true };
  });
}
/** Recupera estados de comercio interrumpidos en TODOS los
 *  estados (v0.288/v0.301; v0.311 run-5 alto A2):
 *  - Liquidado en gold pero no finalizado en social: se
 *    finaliza, NUNCA se reabre fantasma.
 *  - Pagado en open/cancelled/sold/reserved/settling, con o
 *    sin paymentIntentId: liquida si el escrow vive, si no
 *    reembolsa entero una vez (con cupo).
 *  - Descriptor incorrecto: reembolso por la intención y el
 *    listing se reabre o cancela según el escrow.
 *  - Intención quemada huérfana (listing podado/inexistente):
 *    liquida desde el descriptor si el escrow vive, si no
 *    reembolsa.
 *  - Reembolsado con escrow vivo: reabre limpio.
 *  Una sola lectura del doc gold para todo el pase (A4);
 *  todo idempotente. Corre al abrir el panel (me) y antes
 *  de cada acción de comercio. */
let reconcileInFlight = null;
async function reconcileTradeStates(now = Date.now()) {
  // v0.460 (run-7 #26/#42): un solo pase en vuelo por
  // instancia; los demás esperan al mismo.
  if (reconcileInFlight) return reconcileInFlight;
  reconcileInFlight = reconcileTradeStatesInner(now)
    .finally(() => { reconcileInFlight = null; });
  return reconcileInFlight;
}
async function reconcileTradeStatesInner(now = Date.now()) {
  let listings = [];
  try {
    const { db } = await blobRead();
    // v0.460 (run-7 #90): copia propia; mutar la foto local
    // no contamina la caché compartida del documento.
    listings = structuredClone(Object.values(db.listings || {}));
  } catch { return; }
  let snap;
  try {
    snap = await goldTradeSnapshot();
  } catch { return; }
  const byId = new Map(listings.map((l) => [l.id, l]));
  // Huérfanas: intenciones quemadas sin liquidar cuyo
  // listing ya no existe en social (podado o nunca creado).
  for (const [listingId, intents] of
      Object.entries(snap.intentsByListing)) {
    if (byId.has(listingId)) continue;
    for (const intent of intents) {
      if (intent.tradeSettledAt || intent.tradeRefundedAt) continue;
      try {
        const d = intent.descriptor;
        const pseudo = { id: listingId, seller: d.seller,
          itemId: d.itemId, priceGold: d.priceGold,
          status: "open", escrowed: true };
        const escrow = snap.escrowsByListing[listingId];
        const settled = escrow && escrow.status === "escrowed" &&
            escrow.itemId === d.itemId
          ? await settleTradePayment(pseudo, intent.userId, intent.id)
          : { ok: false };
        if (settled.ok) {
          await finalizeSoldListing(pseudo, intent.userId,
            settled.sellerGold, settled.fee, now, intent.id);
        } else {
          const refunded = await refundTradePaymentByIntent(
            listingId, intent.id);
          if (refunded.ok)
            await addRefundClaim(listingId, intent.userId,
              refunded.refundGold, now);
        }
      } catch { /* se reintenta en la próxima acción */ }
    }
  }
  for (const listing of listings) {
    try {
      const intents = snap.intentsByListing[listing.id] || [];
      const escrow = snap.escrowsByListing[listing.id] || null;
      const unsettled = intents.filter((i) =>
        !i.tradeSettledAt && !i.tradeRefundedAt);
      const settledIntent = intents.find((i) => i.tradeSettledAt);
      const refundedIntent = intents.find((i) => i.tradeRefundedAt);
      if (listing.status === "escrow_pending") {
        if (escrow?.status === "escrowed") {
          await mutateDb((db) => {
            const l = db.listings[listing.id];
            if (l?.status === "escrow_pending") { l.status = "open"; l.escrowed = true; }
            return { ok: true };
          });
        } else if (escrow?.status === "returned") {
          await mutateDb((db) => {
            const l = db.listings[listing.id];
            if (l?.status === "escrow_pending") {
              l.status = "cancelled"; l.cancelledAt = now;
              const cid = `${listing.seller}:return:${listing.id}`;
              if (!db.claims[cid])
                db.claims[cid] = { id: cid, userId: listing.seller,
                  kind: "item", itemId: listing.itemId,
                  applied: false, createdAt: now };
            }
            return { ok: true };
          });
        } else if (!escrow && now - (listing.createdAt || 0) > 60_000) {
          await mutateDb((db) => { delete db.listings[listing.id]; return { ok: true }; });
        }
        continue;
      }
      // Liquidado en gold: finalizar siempre, nunca reabrir
      // (v0.311: el fantasma reabierto vendía un escrow ya
      // entregado a otro).
      if (settledIntent && listing.status !== "sold") {
        const fee = settledIntent.tradeFee ??
          round2(listing.priceGold * TRADE_FEE_RATE);
        const sellerGold = settledIntent.tradeSellerGold ??
          round2(listing.priceGold - fee);
        await finalizeSoldListing(listing, settledIntent.userId,
          sellerGold, fee, now, settledIntent.id);
        listing.status = "sold";
      }
      // Pagos quemados sin liquidar en cualquier estado, con
      // o sin paymentIntentId (v0.311).
      for (const intent of unsettled) {
        const buyer = intent.userId;
        // v0.336 (bajos 80/81): no liquidar contra reserva
        // ajena viva ni listing cancelando/cancelado; el
        // pago falso se reembolsa sin tocar la reserva de
        // otro comprador.
        const reservedByOther = listing.status === "reserved" &&
          listing.reservedBy && listing.reservedBy !== buyer &&
          (listing.reservedUntil || 0) > now &&
          listing.paymentIntentId !== intent.id;
        if (reservedByOther) continue;
        // Pagado ANTES de cancelar sí liquida; intención
        // creada tras la cancelación se reembolsa.
        const cancellish = (listing.status === "cancelling" ||
          listing.status === "cancelled") &&
          (!listing.cancelledAt || !intent.createdAt ||
            intent.createdAt >= listing.cancelledAt);
        const settled = cancellish ? { ok: false }
          : await settleTradePayment(listing, buyer, intent.id);
        if (settled.ok) {
          await finalizeSoldListing(listing, buyer,
            settled.sellerGold, settled.fee, now, intent.id);
          listing.status = "sold";
          continue;
        }
        // No entregable o descriptor incorrecto: reembolso
        // entero una vez (exacto o por intención) y el
        // listing queda coherente con su escrow.
        const escrowGone = !escrow || escrow.status !== "escrowed";
        let refunded = await refundTradePayment(
          listing, buyer, intent.id);
        if (!refunded.ok)
          refunded = await refundTradePaymentByIntent(
            listing.id, intent.id);
        if (refunded.ok) {
          await addRefundClaim(listing.id, buyer,
            refunded.refundGold, now);
          await mutateDb((db) => {
            const l = db.listings[listing.id];
            if (!l) return { ok: true };
            if (l.paymentIntentId === intent.id)
              delete l.paymentIntentId;
            const ownReservation = l.paymentIntentId === intent.id ||
              l.reservedBy === buyer || l.buyer === buyer;
            if ((l.status === "settling" || l.status === "reserved") &&
                ownReservation) {
              if (escrowGone) {
                l.status = "cancelled"; l.cancelledAt = now;
              } else {
                l.status = "open";
              }
              delete l.buyer; delete l.reservedBy;
              delete l.reservedUntil; delete l.settlingAt;
            }
            return { ok: true };
          });
          if (listing.status === "settling" ||
              listing.status === "reserved")
            listing.status = escrowGone ? "cancelled" : "open";
        }
        // Si ni liquida ni reembolsa (p. ej. sin ledger), se
        // reintenta en la próxima acción sin reabrir nada.
      }
      if (unsettled.length) continue;
      if (listing.status === "cancelling" ||
          (listing.status === "open" && !listing.paymentIntentId &&
           now - (listing.createdAt || 0) > 14 * 24 * 3600_000)) {
        // v0.326 (medios 17/55): listing abierto caduca a los
        // 14 días con retorno de escrow, y el cancelado se
        // BORRA (sin tombstone de 30 días); una intención
        // quemada huérfana la recupera el pase de arriba.
        const rel = listing.escrowed
          ? await releaseTradeEscrow(listing, listing.seller, "returned")
          : { ok: false };
        await mutateDb((db) => {
          const l = db.listings[listing.id];
          if (l && (l.status === "cancelling" || l.status === "open"))
            delete db.listings[listing.id];
          if (rel.ok) {
            const cid = `${listing.seller}:return:${listing.id}`;
            if (!db.claims[cid])
              db.claims[cid] = { id: cid, userId: listing.seller, kind: "item",
                itemId: listing.itemId, applied: false, createdAt: now };
          }
          return { ok: true };
        });
      } else if (listing.status === "settling" &&
          now - (listing.settlingAt || listing.createdAt || 0) > 10 * 60_000) {
        // Sin pago quemado tras 10 min en settling: reabrir.
        // Un liquidado ya se finalizó arriba y un reembolsado
        // con escrow vivo también reabre limpio.
        await mutateDb((db) => {
          const l = db.listings[listing.id];
          if (l?.status === "settling") {
            l.status = "open"; delete l.buyer; delete l.paymentIntentId;
            delete l.reservedBy; delete l.reservedUntil;
            delete l.settlingAt;
          }
          return { ok: true };
        });
      } else if (listing.status === "reserved" &&
          (listing.reservedUntil || 0) <= now) {
        // Reserva vencida sin pago quemado: reabrir y limpiar
        // el paymentIntentId que bloqueaba cancelación/prune.
        await mutateDb((db) => {
          const l = db.listings[listing.id];
          if (l?.status === "reserved" &&
              (l.reservedUntil || 0) <= now) {
            l.status = "open";
            delete l.reservedBy; delete l.reservedUntil;
            delete l.paymentIntentId;
          }
          return { ok: true };
        });
      } else if (listing.status === "open" && listing.paymentIntentId &&
          !intents.some((i) => i.id === listing.paymentIntentId &&
            !i.tradeSettledAt && !i.tradeRefundedAt)) {
        // paymentIntentId colgado en un open (inválido,
        // reembolsado o liquidado en otro listing): limpiarlo
        // para que cancelar no quede bloqueado (v0.311).
        await mutateDb((db) => {
          const l = db.listings[listing.id];
          if (l?.status === "open") delete l.paymentIntentId;
          return { ok: true };
        });
      }
      void refundedIntent;
    } catch { /* se reintenta en la próxima acción */ }
  }
}
/** Validación barata de parámetros (v0.326, medio 15):
 *  una acción inválida ya no dispara la reconciliación
 *  completa del comercio. */
function validateTradeActionParams(action, body) {
  if (action === "listItem") {
    const price = Math.round(Number(body.priceGold) || 0);
    if (!TRADEABLE_ITEMS.has(String(body.itemId || "")))
      return "bad_item";
    if (price < TRADE_MIN_GOLD || price > TRADE_MAX_GOLD)
      return "bad_price";
    return null;
  }
  if (action === "reserveListing" || action === "cancelListing")
    return /^lst_[0-9a-f]{16}$/.test(String(body.listingId || ""))
      ? null : "listing_gone";
  if (action === "buyListing") {
    if (!/^lst_[0-9a-f]{16}$/.test(String(body.listingId || "")))
      return "listing_gone";
    if (!String(body.paymentIntentId || "")) return "payment_required";
    return null;
  }
  return "bad_action";
}
let lastTradeActionReconcileAt = 0;
const absentListingReconciles = new Map();
async function handleTradeAction(action, userId, body, now) {
  const invalid = validateTradeActionParams(action, body || {});
  if (invalid) return { error: invalid };
  // Reconciliación con throttle (v0.326, medio 15): comprar/
  // cancelar/reservar siempre reconcilia (liquida pagos y
  // marca escrow legacy); listar como mucho cada 30 s por
  // instancia. Parámetros inválidos ya salieron arriba sin
  // reconciliar.
  // v0.460 (run-7 #26/#42): un listing inexistente no fuerza
  // la reconciliación completa en cada petición; el pase
  // global va como mucho cada 10 s salvo objetivo accionable.
  let targetExists = action === "listItem";
  if (!targetExists) {
    try {
      const { db } = await blobRead({ cached: true });
      targetExists = Boolean(db.listings[String(body.listingId || "")]);
    } catch { targetExists = true; }
  }
  // Id ausente nuevo reconcilia (puede ser listing recién
  // creado en otra instancia); el mismo id repetido o una
  // ráfaga de ids distintos no fuerza pases sin límite.
  const absentId = String(body.listingId || "");
  const absentFresh = !targetExists &&
    !absentListingReconciles.has(absentId) &&
    absentListingReconciles.size < 20;
  if (targetExists || absentFresh ||
      now - lastTradeActionReconcileAt >= 10_000) {
    if (!targetExists) {
      if (now - lastTradeActionReconcileAt >= 10_000)
        absentListingReconciles.clear();
      absentListingReconciles.set(absentId, now);
    }
    lastTradeActionReconcileAt = now;
    await reconcileTradeStates(now);
  }
  if (action === "listItem") {
    const itemId = String(body.itemId || "");
    const price = Math.round(Number(body.priceGold) || 0);
    if (!TRADEABLE_ITEMS.has(itemId)) return { error: "bad_item" };
    if (price < TRADE_MIN_GOLD || price > TRADE_MAX_GOLD)
      return { error: "bad_price" };
    const id = `lst_${crypto.randomBytes(8).toString("hex")}`;
    const listing = { id, itemId, priceGold: price, seller: userId,
      status: "escrow_pending", escrowed: false, createdAt: now };
    const created = await mutateDb((db) => {
      const mine = Object.values(db.listings).filter((l) =>
        l.seller === userId &&
        ["open", "reserved", "escrow_pending", "settling"].includes(l.status)).length;
      if (mine >= MAX_LISTINGS_PER_WALLET) return { error: "too_many_listings" };
      // Cuota de publicación (v0.326, medio 17): el bucle
      // listar-cancelar cuenta aunque el listing se borre.
      db.listingQuota = db.listingQuota &&
        typeof db.listingQuota === "object" ? db.listingQuota : {};
      const quota = (Array.isArray(db.listingQuota[userId])
        ? db.listingQuota[userId] : [])
        .filter((at) => now - at < 3600_000);
      if (quota.length >= 30) return { error: "listing_rate" };
      // Cap solo con listings vivos (v0.326, medio 55): los
      // abiertos caducados no bloquean el comercio.
      const open = Object.values(db.listings)
        .filter((l) => l.status === "open" &&
          now - (l.createdAt || 0) <= 14 * 24 * 3600_000).length;
      if (open >= 5000) return { error: "listing_cap" };
      quota.push(now);
      db.listingQuota[userId] = quota;
      db.listings[id] = listing;
      return { ok: true };
    });
    if (created.error) return created;
    const escrow = await escrowTradeItem(listing);
    if (!escrow.ok) {
      await mutateDb((db) => { delete db.listings[id]; return { ok: true }; });
      return { error: escrow.error || "item_not_in_server_inventory" };
    }
    const opened = await mutateDb((db) => {
      const l = db.listings[id];
      // Solo escrow_pending -> open (v0.326, medio 54): un
      // listItem tardío ya no resucita un listing vendido/
      // cancelado ni deja su escrow huérfano.
      // v0.460 (run-7 #45): si el reconcile ya lo abrió, es
      // éxito (no liberar el escrow dejando fantasma abierto);
      // vendido/cancelado tampoco libera aquí.
      if (l && l.status === "open" && l.escrowed === true)
        return { listingId: id, ...publicState(db, userId, now) };
      if (!l || l.status !== "escrow_pending")
        return { error: "listing_gone",
          listingStatus: l ? l.status : null };
      l.status = "open"; l.escrowed = true;
      // Vender la copia entregada consume su entrega
      // (v0.326, medio 53): aplicarla después no duplica.
      const delivery = Object.values(db.claims)
        .filter((c) => c && c.userId === userId && !c.applied &&
          c.kind === "item" && c.itemId === itemId)
        .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))[0];
      if (delivery) { delivery.applied = true; delivery.appliedAt = now; }
      return { listingId: id, ...publicState(db, userId, now) };
    });
    if (opened.error &&
        (!opened.listingStatus ||
         opened.listingStatus === "escrow_pending")) {
      // Solo se libera si sigue sin abrir; si el reconcile lo
      // abrió/vendió/canceló, su escrow ya tiene dueño.
      const closed = await mutateDb((db) => {
        const l = db.listings[id];
        if (l && l.status === "escrow_pending") {
          delete db.listings[id];
          return { closed: true };
        }
        return { closed: !l };
      }).catch(() => ({ closed: false }));
      if (closed.closed)
        await releaseTradeEscrow(listing, userId, "returned")
          .catch(() => undefined);
    }
    return opened;
  }
  if (action === "reserveListing") {
    return mutateDb((db) => {
      const l = db.listings[String(body.listingId || "")];
      if (!l || l.escrowed !== true) return { error: "listing_gone" };
      if (l.seller === userId) return { error: "own_listing" };
      if (l.status === "reserved" && l.reservedBy !== userId &&
          (l.reservedUntil || 0) > now) return { error: "listing_reserved" };
      if (l.status !== "open" && l.status !== "reserved")
        return { error: "listing_gone" };
      // Reserva propia vigente: se devuelve tal cual, sin
      // renovar el plazo (v0.311: renovar en bucle bloqueaba
      // el listing para siempre sin pagar).
      if (l.status === "reserved" && l.reservedBy === userId &&
          (l.reservedUntil || 0) > now) {
        return { listing: { id: l.id, itemId: l.itemId,
          priceGold: l.priceGold, seller: maskedId(l.seller),
          reservedUntil: l.reservedUntil },
          ...publicState(db, userId, now) };
      }
      // v0.336 (bajo 122): intentos por listing/wallet con
      // cooldown tras caducar; re-reservar en bucle no
      // bloquea el listing para siempre.
      l.reserveHistory = l.reserveHistory &&
        typeof l.reserveHistory === "object" ? l.reserveHistory : {};
      const hist = l.reserveHistory[userId] || { count: 0, until: 0 };
      if (hist.count >= 3 && now - (hist.until || 0) < 24 * 3600_000)
        return { error: "listing_reserved" };
      if (hist.until && hist.until <= now &&
          now - hist.until < 10 * 60_000 && hist.count >= 1 &&
          l.reservedBy !== userId)
        return { error: "listing_reserved" };
      const activeReserves = Object.values(db.listings).filter((x) =>
        x.status === "reserved" && x.reservedBy === userId &&
        (x.reservedUntil || 0) > now && x.id !== l.id).length;
      if (activeReserves >= 3) return { error: "too_many_reserves" };
      l.status = "reserved";
      l.reservedBy = userId;
      l.reservedUntil = now + 5 * 60_000;
      l.reserveHistory[userId] = {
        count: (hist.count || 0) + 1, until: l.reservedUntil,
      };
      // v0.301: paymentIntentId no se acepta al reservar sin
      // validar en gold; un id ajeno/inventado bloqueaba la
      // cancelación y el prune para siempre.
      return { listing: { id: l.id, itemId: l.itemId,
        priceGold: l.priceGold, seller: maskedId(l.seller),
        reservedUntil: l.reservedUntil },
        ...publicState(db, userId, now) };
    });
  }
  if (action === "cancelListing") {
    const listingId = String(body.listingId || "");
    {
      const { db } = await blobRead();
      const existing = db.listings[listingId];
      if (existing) {
        const state = await goldTradeState(existing);
        if (state.burnedIntent) return { error: "listing_settling" };
      }
    }
    const checked = await mutateDb((db) => {
      const l = db.listings[listingId];
      if (!l || !["open", "reserved"].includes(l.status))
        return { error: "listing_gone" };
      if (l.seller !== userId) return { error: "not_yours" };
      // v0.336 (bajo 122): el vendedor puede cancelar una
      // reserva sin pagar (burnedIntent ya se comprobó).
      if (l.paymentIntentId) return { error: "listing_settling" };
      l.status = "cancelling";
      l.cancellingAt = now;
      return { listing: { ...l } };
    });
    if (checked.error) return checked;
    const listing = checked.listing;
    let returned = false;
    if (listing.escrowed === true) {
      const rel = await releaseTradeEscrow(listing, userId, "returned");
      returned = rel.ok === true;
    }
    return mutateDb((db) => {
      const l = db.listings[listingId];
      // Sin tombstone (v0.326, medio 17): cancelado = borrado.
      if (l && l.status === "cancelling") delete db.listings[listingId];
      // Solo devuelve ítem si hubo escrow real (v0.255).
      if (returned) {
        const cid = `${userId}:return:${listingId}`;
        db.claims[cid] = { id: cid, userId, kind: "item",
          itemId: listing.itemId, applied: false, createdAt: now };
      }
      return publicState(db, userId, now);
    });
  }
  if (action === "buyListing") {
    const listingId = String(body.listingId || "");
    const paymentIntentId = String(body.paymentIntentId || "");
    if (!paymentIntentId) return { error: "payment_required" };
    // Validar la intención en gold ANTES de tocar el listing
    // (v0.311): un id ajeno/inventado/con descriptor
    // incorrecto ya no deja el escrow bloqueado en settling.
    {
      const { db } = await blobRead();
      const existing = db.listings[listingId];
      if (existing?.status === "sold" && existing.buyer === userId &&
          existing.paymentIntentId === paymentIntentId) {
        // Idempotente (v0.311): el reconcile ya liquidó este
        // pago (p. ej. intención huérfana); comprar de nuevo
        // con la misma intención devuelve la compra, no error.
        return mutateDb((db2) => ({ bought: {
          itemId: existing.itemId, priceGold: existing.priceGold,
          fee: existing.fee ?? Math.round(existing.priceGold * 0.1),
        }, ...publicState(db2, userId, now) }));
      }
      if (existing) {
        const valid = await validateTradePayment(
          existing, userId, paymentIntentId);
        if (!valid.ok) return { error: "payment_not_verified" };
      }
    }
    const checked = await mutateDb((db) => {
      const l = db.listings[listingId];
      if (!l || l.escrowed !== true) return { error: "listing_gone" };
      if (l.seller === userId) return { error: "own_listing" };
      if (l.status === "reserved" && l.reservedBy !== userId &&
          (l.reservedUntil || 0) > now) return { error: "listing_reserved" };
      if (!["open", "reserved"].includes(l.status))
        return { error: "listing_gone" };
      if (Object.values(db.listings).some((x) =>
          x.paymentIntentId === paymentIntentId && x.id !== listingId))
        return { error: "payment_already_used" };
      l.status = "settling";
      l.settlingAt = now;
      l.buyer = userId;
      l.paymentIntentId = paymentIntentId;
      return { listing: { ...l } };
    });
    if (checked.error) return checked;
    const listing = checked.listing;
    const settled = await settleTradePayment(listing, userId, paymentIntentId);
    if (!settled.ok) {
      const state = await goldTradeState(listing).catch(() => null);
      if (state?.burnedIntent) return { error: "listing_settling" };
      await mutateDb((db) => {
        const l = db.listings[listingId];
        if (l && l.status === "settling") {
          l.status = "reserved"; l.reservedBy = userId;
          l.reservedUntil = now + 5 * 60_000;
          delete l.paymentIntentId; delete l.buyer;
          delete l.settlingAt;
        }
        return { ok: true };
      });
      return { error: settled.error || "payment_not_verified" };
    }
    await finalizeSoldListing(listing, userId, settled.sellerGold, settled.fee, now, paymentIntentId);
    return mutateDb((db) => ({ bought: { itemId: listing.itemId,
      priceGold: listing.priceGold, fee: settled.fee },
      ...publicState(db, userId, now) }));
  }
  return { error: "bad_action" };
}

// ------------------------------------------------------------------
// Supabase (PostgREST + RPC atómica); Blob como respaldo mientras
// las tablas no existan o falten las variables de entorno.
// ------------------------------------------------------------------

let supabaseProbe = { ready: null, at: 0 };

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_PER_WALLET = 30;
const RATE_MAX_PER_IP = 90;
const rateBuckets = new Map();
const RATE_MAX_BUCKETS = 5000;
function rateLimited(key, max, nowMs = Date.now()) {
  const existing = rateBuckets.get(key);
  const bucket = (existing || []).filter(
    (at) => nowMs - at < RATE_WINDOW_MS,
  );
  if (bucket.length >= max) {
    rateBuckets.delete(key);
    rateBuckets.set(key, bucket);
    return true;
  }
  // Expulsión LRU (v0.255): con el mapa lleno se expulsan
  // las claves más antiguas en vez de denegar para siempre a
  // clientes nuevos cuando 5000 claves se acumulan.
  if (!existing) {
    // v0.336 (bajo 130): expulsar solo buckets vencidos;
    // expulsar uno activo reseteaba su límite. Sin hueco
    // vencido, la clave nueva se limita (fail-closed).
    while (rateBuckets.size >= 5000) {
      let evicted = false;
      for (const [k, v] of rateBuckets) {
        if (!v.length || nowMs - v[v.length - 1] >= RATE_WINDOW_MS) {
          rateBuckets.delete(k); evicted = true; break;
        }
      }
      if (!evicted) return true;
    }
  }
  bucket.push(nowMs);
  rateBuckets.delete(key);
  rateBuckets.set(key, bucket);
  return false;
}

function clientIp(req) {
  // Cabeceras de plataforma primero (v0.206), como en gold.js.
  const headers = (req && req.headers) || {};
  // v0.460 (run-7 #101): las cabeceras de plataforma solo se
  // creen desplegado en Vercel (que las sobrescribe); fuera,
  // un cliente directo las falsificaría para rotar buckets.
  const platform = process.env.VERCEL ? String(
    headers["x-vercel-forwarded-for"] || headers["x-real-ip"] || "",
  ).split(",")[0].trim() : "";
  if (platform) return platform;
  // v0.336 (bajos 134/144): x-forwarded-for lo puede
  // falsificar el cliente; solo cabeceras de plataforma
  // (x-vercel-forwarded-for/x-real-ip) o el socket.
  return String((req && req.socket && req.socket.remoteAddress) || "unknown");
}

function persistentRateLimited(db, key, max, nowMs = Date.now()) {
  db.rateLimits =
    db.rateLimits && typeof db.rateLimits === "object" ? db.rateLimits : {};
  const minute = Math.floor(nowMs / RATE_WINDOW_MS);
  const bucketKey = `${key}:${minute}`;
  const count = Number(db.rateLimits[bucketKey]) || 0;
  if (count >= max) return true;
  db.rateLimits[bucketKey] = count + 1;
  for (const k of Object.keys(db.rateLimits)) {
    const at = Number(k.slice(k.lastIndexOf(":") + 1));
    if (!Number.isFinite(at) || minute - at > 2) delete db.rateLimits[k];
  }
  return false;
}

function sessionNonceHash(nonce, userId = "") {
  return crypto.createHash("sha256")
    .update(`${String(userId).toLowerCase()}:${String(nonce)}`)
    .digest("hex");
}
function legacySessionNonceHash(nonce) {
  return crypto.createHash("sha256").update(String(nonce)).digest("hex");
}

function sessionRevoked(db, session) {
  const revoked =
    db.sessionRevocations && typeof db.sessionRevocations === "object"
      ? db.sessionRevocations : {};
  if (revoked[sessionNonceHash(session.nonce, session.userId)] ||
      revoked[legacySessionNonceHash(session.nonce)]) return true;
  const epochs =
    db.sessionEpochs && typeof db.sessionEpochs === "object"
      ? db.sessionEpochs : {};
  const epoch = Number(epochs[session.userId]) || 0;
  return epoch > 0 && session.issuedAt <= epoch;
}

function revokeSessionDb(db, session, all = false, nowMs = Date.now()) {
  db.sessionRevocations =
    db.sessionRevocations && typeof db.sessionRevocations === "object"
      ? db.sessionRevocations : {};
  db.sessionEpochs =
    db.sessionEpochs && typeof db.sessionEpochs === "object"
      ? db.sessionEpochs : {};
  // v0.336 (bajo 86): tope por wallet; al superarlo se
  // colapsa a época (mata sesiones viejas) y se borran sus
  // revocaciones individuales: el ciclo challenge/sign/
  // revoke ya no infla los documentos sin límite.
  const mine = Object.entries(db.sessionRevocations)
    .filter(([, v]) => v && typeof v === "object" &&
      v.wallet === session.userId);
  if (all || mine.length >= 20) {
    db.sessionEpochs[session.userId] = nowMs;
    for (const [k] of mine) delete db.sessionRevocations[k];
  }
  db.sessionRevocations[sessionNonceHash(session.nonce, session.userId)] =
    { exp: session.expiresAt, wallet: session.userId };
  for (const [k, v] of Object.entries(db.sessionRevocations)) {
    const exp = typeof v === "number" ? v : Number(v && v.exp) || 0;
    if (exp <= nowMs) delete db.sessionRevocations[k];
  }
  for (const [k, at] of Object.entries(db.sessionEpochs)) {
    if (Number(at) + SESSION_MAX_TTL_MS <= nowMs)
      delete db.sessionEpochs[k];
  }
  return { revoked: true, all: all === true };
}

// Challenge de sesión emitido por /api/gold (v0.220): aquí se
// verifica contra el Blob de gold la primera vez y se cachea
// el first-seen en este registro; una firma con fecha futura
// o nonce inventado no entra, y revocar todo mata las
// sesiones emitidas antes de la época.
const GOLD_BLOB_PATHNAME = "ghorzun/gold-purchases.json";
// v0.243: el documento de gold se lee de Supabase
// (ghorzun_docs) con caché de 30 s; Blob solo de respaldo.
let goldDocCache = { db: null, at: 0 };
async function readGoldDoc() {
  // v0.326 (medio 45): caché breve de instancia (5 s) para
  // el gate; la revocación tarda como mucho eso en verse
  // aquí y el documento entero no se relee por petición.
  if (goldDocCache.db && Date.now() - goldDocCache.at < 2_000)
    return goldDocCache.db;
  // Fail-closed (v0.255): con Supabase configurado un fallo
  // no cae al Blob viejo.
  const cfg = supabaseConfig();
  if (cfg) {
    try {
      const res = await fetch(
        `${cfg.url}/rest/v1/ghorzun_docs?key=eq.gold&select=doc`,
        { headers: supabaseDocHeaders(cfg), signal: AbortSignal.timeout(8000) },
      );
      if (!res.ok) return null;
      const rows = await res.json().catch(() => []);
      if (Array.isArray(rows) && rows.length && rows[0].doc) {
        goldDocCache = { db: rows[0].doc, at: Date.now() };
        return goldDocCache.db;
      }
      return null;
    } catch { return null; }
  }
  const { token, storeId } = blobAuth();
  if (!token || !storeId) return null;
  const url = `https://${storeId}.private.blob.vercel-storage.com/${GOLD_BLOB_PATHNAME}?cache=0&ts=${Date.now()}-${Math.random()}`;
  const res = await fetch(url, {
    headers: {
      authorization: `Bearer ${token}`,
      "cache-control": "no-cache",
      pragma: "no-cache",
    },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res || !res.ok) return null;
  try {
    const text = await res.text();
    if (text.length > 64 * 1024 * 1024) return null;
    const db = JSON.parse(text);
    goldDocCache = { db, at: Date.now() };
    return db;
  } catch {
    return null;
  }
}

function statelessChallengeOk(session) {
  const raw = process.env.GHORZUN_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.BLOB_READ_WRITE_TOKEN || "";
  if (!raw) return false;
  const secret = crypto.createHash("sha256")
    .update(`ghorzun-session-challenge:${raw}`).digest();
  const expected = crypto.createHmac("sha256", secret)
    .update(`${String(session.userId).toLowerCase()}|${session.issuedAt}|${session.expiresAt}`)
    .digest("hex").slice(0, 32);
  return expected === session.nonce;
}
function goldSessionRevoked(goldDb, session) {
  if (!goldDb) return true;
  const hash = sessionNonceHash(session.nonce, session.userId);
  const revoked = goldDb.sessionRevocations || {};
  const legacyHash = crypto.createHash("sha256")
    .update(String(session.nonce)).digest("hex");
  if (revoked[hash] || revoked[legacyHash]) return true;
  const epoch = Number((goldDb.sessionEpochs || {})[session.userId]) || 0;
  return epoch > 0 && session.issuedAt <= epoch;
}
async function verifySessionChallenge(db, session) {
  void db;
  const goldDb = await readGoldDoc();
  if (!goldDb || goldSessionRevoked(goldDb, session)) return null;
  if (statelessChallengeOk(session)) return "ok";
  const hash = sessionNonceHash(session.nonce, session.userId);
  const challenges =
    goldDb.sessionChallenges &&
    typeof goldDb.sessionChallenges === "object"
      ? goldDb.sessionChallenges : {};
  const rec = challenges[hash];
  if (!rec || rec.userId !== session.userId ||
      rec.issuedAt !== session.issuedAt ||
      rec.expiresAt !== session.expiresAt) return null;
  if (!rec.seenAt && Date.now() > (rec.signBy || 0)) return null;
  return "ok";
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

function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "authorization, content-type");
  res.setHeader("access-control-allow-methods", "POST, OPTIONS");
  res.end(JSON.stringify(obj));
}
let lastTradeReconcileAt = 0;
module.exports = async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, {});
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  if (rateLimited(`social-preauth-ip:${clientIp(req)}`, RATE_MAX_PER_IP))
    return send(res, 429, { error: "rate_limited" });
  let body = req.body;
  if (typeof body === "string") {
    if (body.length > 65_536) return send(res, 413, { error: "body_too_large" });
    try { body = JSON.parse(body); } catch { body = null; }
  }
  if (!body || typeof body !== "object") {
    try {
      const chunks = []; let total = 0;
      for await (const chunk of req) {
        total += chunk.length;
        if (total > 65_536) return send(res, 413, { error: "body_too_large" });
        chunks.push(chunk);
      }
      body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    } catch { return send(res, 400, { error: "bad_json" }); }
  }
  // v0.336 (bajos 124/131/141/143/146): el cuerpo que la
  // plataforma pre-parsea también respeta el tope.
  if (body && typeof body === "object") {
    let serialized = "";
    try { serialized = JSON.stringify(body); } catch { serialized = ""; }
    if (!serialized || serialized.length > 65_536 ||
        Object.keys(body).length > 64)
      return send(res, 413, { error: "body_too_large" });
  }
  const SOCIAL_ACTIONS = new Set([...Object.keys(actions), "revokeSession"]);
  if (typeof body.action !== "string" || !SOCIAL_ACTIONS.has(body.action))
    return send(res, 400, { error: "bad_action" });
  const auth = String(req.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  let parsedSession;
  try { parsedSession = parseWalletToken(token, req); }
  catch (error) { return send(res, 401, { error: String(error.message || "unauthorized") }); }
  const userId = parsedSession.userId;
  try {
    // v0.326 (medios 37/45): presupuesto por wallet reclamada
    // y firma verificada ANTES de leer el documento gold
    // entero; una petición sin autenticar ya no fuerza esa
    // lectura fresca. La revocación/challenge se comprueba
    // después, igual de fail-closed.
    if ((rateLimited(`social-preverify-wallet-ip:${userId}:${clientIp(req)}`, 120) ||
        rateLimited(`social-preverify-wallet:${userId}`, 600)))
      return send(res, 429, { error: "rate_limited" });
    let session;
    try { session = verifyParsedWalletToken(parsedSession); }
    catch (error) { return send(res, 401, { error: String(error.message || "unauthorized") }); }
    let gateDb;
    try { ({ db: gateDb } = await blobRead({ cached: true })); }
    catch { return send(res, 503, { error: "security_registry_unavailable" }); }
    if (sessionRevoked(gateDb, parsedSession))
      return send(res, 401, { error: "session_revoked" });
    const challengeState = await verifySessionChallenge(gateDb, parsedSession);
    if (!challengeState) return send(res, 401, { error: "bad_session_challenge" });
    if (rateLimited(`social-wallet:${userId}`, RATE_MAX_PER_WALLET * 2))
      return send(res, 429, { error: "rate_limited" });
    if (body.action === "revokeSession") {
      // Registro único (v0.288): gold manda; social guarda copia.
      await mutateGoldDoc((db) => revokeSessionDb(db, session, body.all === true));
      const result = await mutateDb((db) =>
        revokeSessionDb(db, session, body.all === true));
      return send(res, 200, { ok: true, ...result });
    }
    // v0.314: reconciliar comercio lee el documento de oro
    // entero; como mucho una vez por minuto por instancia
    // (la recuperación de huérfanas espera ≤1 min).
    if (body.action === "me" &&
        Date.now() - lastTradeReconcileAt >= 60_000) {
      lastTradeReconcileAt = Date.now();
      await reconcileTradeStates(Date.now());
    }
    const result = ["listItem", "reserveListing", "cancelListing", "buyListing"]
      .includes(body.action)
      ? await handleTradeAction(body.action, userId, body, Date.now())
      : await mutateDb((db) =>
          actions[body.action](db, userId, body, Date.now()));
    if (result && result.error)
      return send(res, 400, { ...result, error: clearError(result.error) });
    return send(res, 200, { ok: true, ...result });
  } catch (error) {
    return send(res, 500, { error: clearError(error.message || "server_error") });
  }
};
module.exports._test = { actions, emptyDb, publicState, weekKey, pruneSocialDb, handleTradeAction, reconcileTradeStates, settleTradePayment, refundTradePayment, refundTradePaymentByIntent, validateTradePayment, goldTradeSnapshot, creditTradeGoldCapped, releaseTradeEscrow, clearError, TRADEABLE_ITEMS, validateTradeActionParams };
