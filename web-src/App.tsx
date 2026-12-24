import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
// Versión estática: el libro de partidas se guarda en
// localStorage del navegador (una partida por wallet,
// {v:2, saves:{address: partida}}; la partida de la cuenta
// anterior reclamada o el formato de una sola partida se
// adoptan al conectar la wallet, sin perder nada).
const SAVE_KEY = "orc-shelter-partida-v1";
// Respaldo del libro tal como estaba al abrir el juego: si el
// principal se corrompe o desaparece, se restaura este en vez de
// empezar de cero y pisar lo que hubiera. Nunca se borra al
// conectar o desconectar la wallet.
const SAVE_BACKUP_KEY = "orc-shelter-partida-respaldo-v1";
// Tamaños válidos con 216 (v0.371): la rejilla es de 216
// desde v0.349; sin el 216, saveProgressOf devolvía null
// para la partida actual y la fusión local la trataba como
// inválida frente a la vieja de 210 del servidor.
function validSave(raw: string | null): raw is string {
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as {
      v?: unknown; saves?: unknown; version?: unknown; cells?: unknown;
    };
    if (parsed.v === 2 && parsed.saves && typeof parsed.saves === "object") {
      return Object.values(parsed.saves as Record<string, unknown>)
        .every((v) => typeof v === "string");
    }
    return parsed.version === 1 && Array.isArray(parsed.cells) &&
      [21, 24, 63, 210, 216].includes(parsed.cells.length);
  } catch {
    return false;
  }
}
function saveProgressOf(raw: string): { fresh: boolean; score: number } | null {
  try {
    const parsed = JSON.parse(raw) as {
      version?: unknown; cells?: unknown; orcs?: unknown;
      levelFloor?: unknown;
      counters?: { built?: unknown; recruited?: unknown; upgraded?: unknown };
    };
    if (parsed.version !== 1 || !Array.isArray(parsed.cells) ||
        ![21, 24, 63, 210, 216].includes(parsed.cells.length) ||
        !Array.isArray(parsed.orcs)) return null;
    const rooms = parsed.cells.filter(Boolean) as { level?: unknown }[];
    const roomLevelSum = rooms.reduce(
      (a, r) => a + (typeof r?.level === "number" ? r.level : 1), 0);
    const level = typeof parsed.levelFloor === "number"
      ? Math.max(1, Math.floor(parsed.levelFloor)) : 1;
    const built = Number(parsed.counters?.built) || 0;
    const recruited = Number(parsed.counters?.recruited) || 0;
    const upgraded = Number(parsed.counters?.upgraded) || 0;
    return {
      fresh: level <= 1 && parsed.orcs.length <= 6 && rooms.length <= 4 &&
        built <= 0 && recruited <= 0 && upgraded <= 0 && roomLevelSum <= 4,
      score: level * 100000 + parsed.orcs.length * 1000 +
        rooms.length * 100 + roomLevelSum * 10 + built + recruited,
    };
  } catch {
    return null;
  }
}
function mergeSaveBooks(
  current: string | null,
  incoming: string,
): string {
  // Fusión por wallet (v0.220) + protección v0.243: claves de
  // wallet en minúsculas y una partida vacía recién creada
  // nunca pisa la guardada con progreso de esa wallet, ni en
  // el libro principal ni en el respaldo.
  try {
    const inc = JSON.parse(incoming) as {
      v?: unknown; saves?: Record<string, unknown>;
    };
    if (inc.v !== 2 || !inc.saves || typeof inc.saves !== "object")
      return incoming;
    const saves: Record<string, string> = {};
    const put = (key: string, value: unknown) => {
      if (typeof value !== "string") return;
      const k = /^0x[0-9a-fA-F]{40}$/.test(key) ? key.toLowerCase() : key;
      const prev = saves[k];
      if (!prev) { saves[k] = value; return; }
      // v0.312: misma partida byte a byte, sin parsear nada.
      // Al autoguardar solo cambia la wallet propia; las demás
      // ya no se parsean enteras en cada guardado.
      if (prev === value) return;
      const prevP = saveProgressOf(prev);
      const nextP = saveProgressOf(value);
      if (prevP && !prevP.fresh && (!nextP || nextP.fresh)) return;
      // v0.244: una partida mucho peor tampoco pisa la mucho
      // mejor (la restaurada nivel 26 frente a la vacía ya
      // jugada un rato, que ya no cuenta como «fresh»).
      if (prevP && nextP && prevP.score > nextP.score + 50000) return;
      saves[k] = value;
    };
    if (validSave(current)) {
      const cur = JSON.parse(current as string) as {
        v?: unknown; saves?: Record<string, unknown>; version?: unknown;
      };
      if (cur.v === 2 && cur.saves && typeof cur.saves === "object") {
        for (const [k, v] of Object.entries(cur.saves)) put(k, v);
      } else if (cur.version === 1) {
        put("__legacy__", current);
      }
    }
    for (const [k, v] of Object.entries(inc.saves)) put(k, v);
    return JSON.stringify({ v: 2, saves });
  } catch {
    return incoming;
  }
}
// Sincronización con la BD (v0.243): la partida vive en
// Supabase (ghorzun_saves por wallet, /api/save) como fuente
// principal; localStorage es caché/respaldo del navegador.
// Guardar: debounce + solo si cambió (hash), nada de subir el
// libro entero en cada tick. Cargar: al conectar, la de la BD
// se fusiona con protección (progreso gana a vacía).
let lastSentSaveHash = "";
let saveSyncTimer: number | undefined = undefined;
let pendingServerSave: { wallet: string; state: string } | null = null;
// v0.314 (menos consumo Vercel): el servidor recibe la
// partida como mucho una vez por minuto (antes cada ~15 s,
// 240/h por jugador: la mayor fuente de CPU). Lo local se
// sigue guardando al momento y al ocultar/cerrar la pestaña
// se envía lo pendiente al instante (keepalive), así que el
// riesgo real es solo un cierre brusco sin pagehide.
const SERVER_SAVE_MIN_INTERVAL_MS = 60_000;
let lastServerSaveAt = 0;
// v0.245: ningún autoguardado sube a la BD hasta que la carga
// de la BD de esta wallet se resolvió. Antes el autoguardado
// de la partida local fresca podía ganar la carrera, crear su
// fila en minúsculas y tapar la restaurada con clave checksum.
let serverSaveGateWallet = "";
let serverSaveGateFailed = false;
const serverSaveVersionByWallet: Record<string, number> = {};
// v0.311 (run-5 UI): guardar con reintento y aviso. Un fallo
// ya no pierde el pendiente ni calla: restaura, avisa a la UI
// (banner persistente) y reintenta con backoff 5s..60s.
let saveFailures = 0;
let saveRetryTimer: number | undefined = undefined;
// v0.315: un solo envío en vuelo. Antes el temporizador, el
// reintento y pagehide/visibility podían lanzar dos POST con
// el mismo expectedVersion: uno ganaba, el otro recibía 409
// y el aviso quedaba pegado. Si piden guardar en pleno envío,
// se repite al terminar con lo último pendiente.
let saveInFlight = false;
let saveFlushAgain = false;
let saveConflictRetries = 0;
function saveFailed(pending: { wallet: string; state: string }) {
  if (!pendingServerSave) pendingServerSave = pending;
  window.dispatchEvent(new CustomEvent("ghorzun-save-error"));
  const delay = Math.min(60_000, 5_000 * 2 ** saveFailures);
  saveFailures += 1;
  window.clearTimeout(saveRetryTimer);
  saveRetryTimer = window.setTimeout(() => void flushServerSave(), delay);
}
function saveHash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return text.length + ":" + h;
}
async function flushServerSave(urgent = false) {
  if (saveInFlight) { saveFlushAgain = true; return; }
  const pending = pendingServerSave;
  if (!pending) return;
  const token = getWalletToken();
  if (!token) { saveFailed(pending); return; }
  // v0.288: nunca enviar la partida de A con el token de B.
  if (currentWalletAddress().toLowerCase() !== pending.wallet) return;
  pendingServerSave = null;
  saveInFlight = true;
  let failed = false;
  try {
    const body = JSON.stringify({ action: "save", state: pending.state,
      // v0.301: obligatorio en servidor; 0 = aún sin fila.
      expectedVersion: serverSaveVersionByWallet[pending.wallet] ?? 0 });
    const res = await fetch("api/save", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + token,
      },
      body,
      // v0.315: keepalive SOLO al ocultar/cerrar y con cuerpo
      // pequeño. El navegador rechaza keepalive con cuerpos
      // de más de ~64 KB y una cueva grande los supera: cada
      // guardado fallaba en bucle con el aviso pegado. En
      // juego normal va sin keepalive, como cualquier POST.
      keepalive: urgent && body.length < 60_000,
    });
    if (res.status === 409) {
      // La BD tenía progreso y lo nuestro era vacío: se
      // recupera la buena en local sin pisar nada.
      const data = (await res.json().catch(() => null)) as
        { state?: unknown; version?: unknown; wallet?: unknown } | null;
      if (data && typeof data.wallet === "string" &&
          data.wallet.toLowerCase() !== pending.wallet) return;
      if (data && typeof data.version === "number")
        serverSaveVersionByWallet[pending.wallet] = data.version;
      // v0.315: conflicto CAS puro (respuesta perdida u otra
      // pestaña adelantó la versión) con lo nuestro igual o
      // más nuevo: adoptar la versión del servidor y
      // reintentar el MISMO guardado, sin fusionar hacia
      // atrás ni dejar el aviso pegado. Solo si la del
      // servidor es claramente mejor se recupera la suya.
      const ownP = saveProgressOf(pending.state);
      const serverP = data && typeof data.state === "string"
        ? saveProgressOf(data.state) : null;
      const errKind = (data as { error?: unknown } | null)?.error;
      if (errKind === "save_conflict" && ownP && !ownP.fresh &&
          (!serverP || ownP.score >= serverP.score - 20_000) &&
          saveConflictRetries < 3) {
        saveConflictRetries += 1;
        if (!pendingServerSave) pendingServerSave = pending;
        saveFlushAgain = true;
        return;
      }
      saveConflictRetries = 0;
      saveFailures = 0;
      window.dispatchEvent(new CustomEvent("ghorzun-save-ok"));
      if (data && typeof data.state === "string") {
        const book = JSON.stringify({
          v: 2, saves: { [pending.wallet.toLowerCase()]: data.state },
        });
        try {
          const current = window.localStorage.getItem(SAVE_KEY);
          window.localStorage.setItem(SAVE_KEY, mergeSaveBooks(current, book));
          window.localStorage.setItem(
            SAVE_BACKUP_KEY,
            mergeSaveBooks(window.localStorage.getItem(SAVE_BACKUP_KEY), book),
          );
        } catch { /* sin almacenamiento */ }
        window.dispatchEvent(new CustomEvent("ghorzun-save-recovered"));
      }
      return;
    }
    if (res.ok) {
      lastSentSaveHash = saveHash(pending.state);
      lastServerSaveAt = Date.now();
      saveFailures = 0;
      saveConflictRetries = 0;
      window.dispatchEvent(new CustomEvent("ghorzun-save-ok"));
      const data = (await res.json().catch(() => null)) as
        { version?: unknown; wallet?: unknown } | null;
      if (data && typeof data.version === "number" &&
          (typeof data.wallet !== "string" ||
           data.wallet.toLowerCase() === pending.wallet))
        serverSaveVersionByWallet[pending.wallet] = data.version;
      return;
    }
    // No-OK (no 409): pendiente restaurado + aviso + reintento.
    // 401 = sesión caducada/revocada (v0.350): cerrar la local
    // para que la UI pida reconectar; el pendiente se conserva
    // y sube tras reconectar, sin reintentar con token muerto.
    if (res.status === 401) expireWalletSession();
    failed = true;
    saveFailed(pending);
  } catch {
    // Sin red: pendiente restaurado + aviso + reintento solo.
    failed = true;
    saveFailed(pending);
  } finally {
    saveInFlight = false;
    // Lo pedido en pleno envío sale ahora (con la versión ya
    // actualizada); si falló, manda el backoff de saveFailed.
    if (saveFlushAgain && !failed) {
      saveFlushAgain = false;
      void flushServerSave();
    } else {
      saveFlushAgain = false;
    }
  }
}
function scheduleServerSave(bookJson: string) {
  try {
    const parsed = JSON.parse(bookJson) as { saves?: Record<string, string> };
    const wallet = currentWalletAddress().toLowerCase();
    const own = wallet ? parsed.saves?.[wallet] : undefined;
    if (!wallet || !own) return;
    if (serverSaveGateWallet !== wallet) {
      // Puerta de carga aún cerrada (v0.350): el pendiente se
      // guarda en vez de perderse y, si la carga ya falló, el
      // aviso sale en vez de fallar en silencio.
      pendingServerSave = { wallet, state: own };
      if (serverSaveGateFailed)
        window.dispatchEvent(new CustomEvent("ghorzun-save-error"));
      return;
    }
    if (saveHash(own) === lastSentSaveHash) return;
    pendingServerSave = { wallet, state: own };
    window.clearTimeout(saveSyncTimer);
    // Debounce corto + suelo de 1/min entre envíos: los
    // autoguardados intermedios se agrupan en el último.
    const wait = Math.max(
      2500,
      lastServerSaveAt + SERVER_SAVE_MIN_INTERVAL_MS - Date.now(),
    );
    saveSyncTimer = window.setTimeout(() => void flushServerSave(), wait);
  } catch { /* libro ilegible: no se sube nada */ }
}
// Al ocultar o cerrar, lo pendiente sube ya (keepalive en
// flushServerSave), sin esperar al suelo de 1/min.
window.addEventListener("pagehide", () => void flushServerSave(true));
document.addEventListener("visibilitychange", () => {
  // Ocultar envía ya salvo que se acabe de enviar (<15 s):
  // cambiar de pestaña en bucle no debe multiplicar envíos.
  if (document.visibilityState === "hidden" &&
      Date.now() - lastServerSaveAt >= 15_000)
    void flushServerSave(true);
});
let loadRetryTimer: number | undefined = undefined;
async function loadServerSave(
  rawWallet: string, attempt = 0,
): Promise<string | null> {
  const wallet = rawWallet.toLowerCase();
  const token = getWalletToken();
  if (!token || !wallet) return null;
  try {
    const res = await fetch("api/save", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + token,
      },
      body: JSON.stringify({ action: "load" }),
    });
    if (res.status === 401) {
      // Sesión muerta: reconectar, no reintentar la carga.
      expireWalletSession();
      return null;
    }
    if (!res.ok) throw new Error("save_load_http");
    const data = (await res.json().catch(() => null)) as
      { state?: unknown; version?: unknown; wallet?: unknown } | null;
    if (!data || typeof data.wallet !== "string" ||
        data.wallet.toLowerCase() !== wallet) return null;
    if (currentWalletAddress().toLowerCase() !== wallet) return null;
    if (typeof data.version === "number")
      serverSaveVersionByWallet[wallet] = data.version;
    serverSaveGateWallet = wallet;
    serverSaveGateFailed = false;
    if (typeof data.state !== "string") {
      // Sin fila en servidor: lo pendiente local sube ya.
      if (pendingServerSave?.wallet === wallet)
        window.setTimeout(() => void flushServerSave(), 2500);
      return null;
    }
    lastSentSaveHash = saveHash(data.state);
    // Pendiente local con progreso igual o mayor que el de la
    // BD: sube tras la fusión; si era menor, se descarta y
    // manda la BD (el autoguardado subirá lo fusionado).
    if (pendingServerSave?.wallet === wallet) {
      const ownP = saveProgressOf(pendingServerSave.state);
      const serverP = saveProgressOf(data.state);
      if (ownP && (!serverP || ownP.score >= serverP.score) &&
          saveHash(pendingServerSave.state) !== lastSentSaveHash)
        window.setTimeout(() => void flushServerSave(), 2500);
      else pendingServerSave = null;
    }
    return JSON.stringify({ v: 2, saves: { [wallet]: data.state } });
  } catch {
    // v0.311: reintentar la carga (3 veces rápidas y luego
    // cada 30 s en segundo plano) y avisar que se juega con
    // la copia local. La puerta de guardado sigue cerrada
    // hasta cargar, para no pisar la partida de la BD.
    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 2_000 * (attempt + 1)));
      return loadServerSave(rawWallet, attempt + 1);
    }
    serverSaveGateFailed = true;
    window.dispatchEvent(new CustomEvent("ghorzun-save-load-error"));
    if (pendingServerSave?.wallet === wallet)
      window.dispatchEvent(new CustomEvent("ghorzun-save-error"));
    window.clearTimeout(loadRetryTimer);
    // v0.314: backoff 30 s -> 5 min; sin red o con el servidor
    // caído no se golpea /api/save cada 30 s para siempre.
    const delay = Math.min(300_000, 30_000 * 2 ** (attempt - 2));
    loadRetryTimer = window.setTimeout(() => {
      void loadServerSave(rawWallet, attempt + 1).then((book) => {
        if (book) window.dispatchEvent(
          new CustomEvent("ghorzun-save-recovered"));
      });
    }, delay);
    return null;
  }
}
function loadSavedGame(): string | null {
  try {
    const main = window.localStorage.getItem(SAVE_KEY);
    const backup = window.localStorage.getItem(SAVE_BACKUP_KEY);
    if (validSave(main)) {
      // El respaldo se fusiona, nunca se pisa con un libro
      // reducido que haya perdido wallets (v0.220).
      const merged = mergeSaveBooks(backup, main);
      window.localStorage.setItem(SAVE_BACKUP_KEY, merged);
      return merged;
    }
    if (validSave(backup)) {
      window.localStorage.setItem(SAVE_KEY, backup);
      return backup;
    }
    return main;
  } catch {
    return null;
  }
}
let lastBackupWriteAt = 0;
function persistGame(state: string): boolean {
  let localOk = true;
  try {
    const current = window.localStorage.getItem(SAVE_KEY);
    const merged = mergeSaveBooks(current, state);
    // Solo se escribe si cambió (v0.243).
    if (merged !== current) {
      window.localStorage.setItem(SAVE_KEY, merged);
      // v0.312: el respaldo se escribe como mucho una vez por
      // minuto; escribir el libro entero dos veces en
      // localStorage (síncrono) era un tirón en el teléfono.
      if (Date.now() - lastBackupWriteAt >= 60_000) {
        lastBackupWriteAt = Date.now();
        const backup = window.localStorage.getItem(SAVE_BACKUP_KEY);
        const mergedBackup = mergeSaveBooks(backup, merged);
        if (mergedBackup !== backup)
          window.localStorage.setItem(SAVE_BACKUP_KEY, mergedBackup);
      }
    }
  } catch {
    // Almacenamiento no disponible (modo privado/cuota):
    // avisar (v0.311) y seguir intentando el servidor.
    localOk = false;
    window.dispatchEvent(new CustomEvent("ghorzun-save-error"));
  }
  scheduleServerSave(state);
  return localOk;
}
import {
  BUILD_ORDER, FINISH_TRAIN_GOLD_COST, FUNDICION_GOLD_BUILD_COST, FUNDICION_ORC_LEVEL,
  FUNDICION_PLAYER_LEVEL, FUNDICION_SKILL_MIN, FUNDICION_SKILLS_NEEDED, FUNDICION_IRON_PER_GOLD, FUNDICION_MINERALS_PER_GOLD, FUNDICION_WATER_PER_GOLD, FLEE_SPEED_MULT, MAX_CANDIDATES, OBJECTIVES, RADIO_THRESHOLD,
  REROLL_CANDIDATES_GOLD_COST, REROLL_MISSIONS_GOLD_COST, REVIVE_GOLD_COST, SELL_GOLD_MIN_PLAYER_LEVEL,
  RECOVER_HEALTH_FRAC, REVIVE_GREATER_FRAC, REVIVE_HEALTH_FRAC, ROOMS, STORAGE_PER_LEVEL,
  SHOP, STATS, acceptCandidate, banishOrc, activeMissions, applyOffline, assignOrc, assignOrcPurpose, dualPurposeOptions, addIron, ironLedgerSnap, settleIronLedger, buildCost, canTrain,
  buyItem, claimMission, claimObjective, claimableMissions, cocinaWaterPerWorker, finishTrainingWithGold,
  demolishRefund, demolishRefundGold, demolishRoom, demolishWarnings, digRequiredLevel,
  buildGoldCost, FUNDICION_CLAIM_MIN, fundicionAccumulated, fundicionClaimable, fundicionOrcCheck, fundicionSimulation, fundicionToday, roomInvestedGold, upgradeGoldCost,
  derived, displayGold, setUnifiedGold, effectiveStat, enemyOf, ensureMissions, ensureState, equipItem, forjaMineralPerWorker, goldUpkeepPerMin, incidentCombatStarted,
  isTrainingRoom, isValidCellCount, marketAutoInfo, marketPrice, nextDailyReset, nextWeeklyReset, orcLocked, playerLevel, playerLevelProgress, pxText,
  saveProgress, wouldOverwriteProgress,
  rebuildCost, rebuildRoom, rejectCandidate, repairCost, repairRoom, roomEnergyUse, roomInvested, roomMaxHp,
  newGame, objectiveGoldReward, orcArrived, orcOnBreak, radioEtaSec, rerollCandidates, rerollMissions, reviveWithGold, roomOrcs, roomStatus, roomUnderAttack,
  roomWorkers, sellResource, shopPrice, shopPriceTotal, MAX_BUY_QTY, startBreak, tick, trainCostFor, trainCostFactor,
  trainCostForSkill, trainDurationMin, trainingGate, trainingOutcomes, upgradeCost,
  upgradeRoom, useItem, usePotion, wakeOrc, workCycleSec, workSpeedFactor, xpForLevel,
  claimEmergencySalvage, emergencySalvageAvailable,
  EXPEDITION_TIERS, EXPEDITION_GATES, PRISON_SELL_DAILY_CAP, accelerateDig, addGold, availableDiggers, burnGold, cancelDig, digAccelerateGoldCost,
  digEtaMin, digJobAt, digPowerPerMin, digTotalWork, floorOfCell, orcSleeping,
  startDig, startExpedition, startFloorBreak, cancelFloorBreak, floorBreakEtaMin, recordGoldJournal,
  floorRequiredLevel, isFloorBroken, isPremiumRoom,
  floorBreakIronCost, floorBreakGoldCost, floorBreakTotalWork,
  isUniqueRoom, uniqueRoomExists, roomWorkerCap, roomStaff,
  roomRequirementMsg, hospitalPatientCount, hospitalHealPerMin, infirmaryHealPerMin,
  armorySpeedInfo, labSpeedInfo, craftDurationText, radioLevelMult, dormSleepSpots,
  patientHealPerMin, armoryIdle, labIdleReason, tavernGuests,
  TAVERN_GUESTS, HOSPITAL_MAX_PATIENTS,
  templeBlessing, prisonerConvert, prisonerSell,
  roleStaffInfo, nannyPregnancyChance, nannyGrowFactor,
  priestBlessingHappiness, prisonCaptureChance, prisonerSellPrice,
  prisonerEscapeChancePerHour, heraldDefenseBonusPct,
  heraldMissionBonusPct, heraldMissionBonusIron, effectiveClanDefensePct,
  guideLootBonusPct,
  butlerStatus, sanitizeButler, mayordomoIntervalSec, mayordomoManagedCap,
  MAYORDOMO_GOLD_PER_DAY, type ButlerPriority,
  ARMORY_CRAFT_MIN, armoryCraftCost, armoryRarityChances, startArmoryCraft,
  LAB_POTION_MIN, labPotionPool,
  depositIron, withdrawIron, treasuryIronInterestPerDay,
  NAME_CHANGE_GOLD_COST, nameChangeState, renamePlayer,
  orcCaringBaby, orcMothering, orcPatrolling, orcPregnant, orcRomance, loungeCapacity,
  WAKE_HAPPINESS_PENALTY, efficiencyFactor, fatigueFactor, healEtaSec, healthFactor,
  medicSelfHealPerMin,
  roomUseSummary, type GameState, type MissionPeriod, type OfflineSummary, type Orc, type Resource, type RoomType,
  type RoomUseEvent, type RoomUseKind,
  type ShopCategory
} from "./game/engine";
import {
  iconSprite, orcPortrait, orcSprite,
} from "./game/sprites";
import { ROOM_BG_URL } from "./game/roomImages";
import {
  Shelter, type Burst, type PerfInfo, type Walker,
} from "./game/Shelter";
import {
  enemyAttackName, engineText, goldConceptLabel, incidentName, loadSettings, missionText, objectiveText, resourceName, sanitizeSettings,
  roomDesc, roomName, roomShortDesc, saveSettings, shopDesc, shopName, statCode, statName, t,
  rarityName, RARITY_COLORS, roomRole,
  type Lang, type Settings,
} from "./game/i18n";
import { gameAudio, type SfxKind } from "./game/audio";
import { GAME_VERSION, isNewerVersion } from "./game/version";
import { MigrationPage } from "./game/MigrationPage";
import { StatisticsPage } from "./game/StatisticsPage";
import { DemoPage } from "./game/DemoPage";
import {
  WALLET_CHAIN_ID, WALLET_NETWORK_NAME, connectWallet,
  currentWalletAddress, disconnectWallet, ensureWalletChain, getWalletToken,
  addTokenToWallet, confirmLegacyClaim, isMobileBrowser, legacyClaim, pendingLegacyClaim, shortAddress, startWallet,
  subscribeWallet, walletErrorDetail, type WalletState
} from "./game/wallet";
import {
  capturePendingRef, claimReferralGold, clearPendingRef,
  confirmClaimApplied, confirmWelcomeClaimed, fetchReferralState,
  reportGoldGenerated, type ReferralState,
} from "./game/referrals";
import {
  burnGoldOnChain, cancelBurnIntent,
  claimBurnIntent,
  claimMigrationOnChain, clearPendingBurnDelivery,
  clearPendingBurnVerify, clearPendingGoldPurchase,
  confirmGoldApplied, createBurnIntent,
  estimateTransferGasWei, explorerTxUrl,
  fetchBankTransactions, fetchBurnIntents, fetchContractPackages,
  fetchBankBalance, fetchEconomyChainState, fetchGgoldBalance, fetchGoldHistory,
  fetchWalletBalances, loadPendingBurnDeliveries,
  loadPendingBurnVerifies, loadPendingGoldPurchase,
  payGoldPackage, payGoldPackageUsdc, quoteSellDetailedGold,
  quoteSellDetailedUsdcGold, registerGoldIntent,
  savePendingBurnDelivery, savePendingBurnVerify,
  inventoryConsume, inventoryRelease, syncTradeInventory,
  sellGoldOnChain, sellGoldUsdcOnChain, syncGoldBalance,
  verifyEconomyTx,
  verifyGoldPurchase, waitForReceipt,
  type BankTransaction, type BurnDescriptor,
  type EconomyChainState, type GoldEconomyServerState,
  type GoldMovement, type GoldPurchase, type PurchaseLedgerEntry,
} from "./game/gold";
import {
  BANK_SPEND_CATEGORY, GOLD_PURCHASE_CONFIG, ONE_CLICK_CAP_OPTIONS,
  bankUsdcActive, bankV5Active, defaultOneClickCapGold,
  operatorBankActive, purchasesUsdcOnly, spendDailyCapGold,
  ethAmountWei, usdcAmountUnits,
  type GoldPackage,
} from "./game/gold-config";
import {
  fetchOneClick, migrateWalletGoldOnChain, operatorBurnIntent,
  setOneClickEnabled, setSpendAllowanceOnChain,
  type OneClickState,
} from "./game/gold";
import ggoldLogo from "./assets/ggold-logo.png";
import {
  buyTradeListing, cancelTradeListing, claimClanMission, confirmSocialDeliveries,
  reserveTradeListing,
  createClan, fetchSocialState, joinClan, kickClanMember, leaveClan, listTradeItem,
  reportClanKills, type SocialState,
} from "./game/social";

type Sheet =
  | { kind: "build"; cell: number }
  | { kind: "room"; cell: number }
  | { kind: "orc"; id: number }
  | { kind: "orcos" }
  | { kind: "tienda" }
  | { kind: "oro" }
  | { kind: "objetivos" }
  | { kind: "anuncios" }
  | { kind: "ajustes" }
  | { kind: "perfil" }
  | { kind: "referidos" }
  | { kind: "social" }
  | { kind: "hierro" }
  | { kind: "salas" }
  | null;

const fmt = (n: number, lang: Lang = "en") =>
  Math.floor(n).toLocaleString(lang === "es" ? "es-ES" : "en-US");
/** Oro con hasta 2 decimales (saldos GGOLD/pendientes).
 *  v0.316: nunca un saldo negativo visible (un pendiente de
 *  0,01 por liquidar salía como «fuera del Banco: -0,01»). */
const fmtGoldAmount = (n: number, lang: Lang = "en") =>
  (Math.round(Math.max(0, n) * 100) / 100).toLocaleString(
    lang === "es" ? "es-ES" : "en-US",
    { maximumFractionDigits: 2 },
  );

/** Tope de 1 solo clic elegido por el jugador (v0.519,
 *  orden del usuario): al activar elige entre 1.000, 2.000,
 *  5.000 y 10.000 de oro; la elección se guarda en el
 *  dispositivo y los aumentos de tope la reutilizan. Sin
 *  elección guardada manda el tope diario del Banco activo
 *  (10.000 con BankV7, 2.000 con BankV6). */
const ONE_CLICK_CAP_KEY = "ghorzun-oneclick-cap";
function chosenOneClickCap(): number {
  try {
    const v = Number(localStorage.getItem(ONE_CLICK_CAP_KEY));
    if ((ONE_CLICK_CAP_OPTIONS as readonly number[]).includes(v))
      return v;
  } catch { /* sin almacenamiento: tope por defecto */ }
  return defaultOneClickCapGold();
}
function saveOneClickCap(cap: number): void {
  try { localStorage.setItem(ONE_CLICK_CAP_KEY, String(cap)); }
  catch { /* la elección vale para esta sesión */ }
}

/** Error de gasto en lenguaje claro (v0.257): nunca se
 *  muestra el código técnico (burn_intent_uncovered y
 *  similares) al jugador. */
function burnErrorText(lang: Lang, error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/signing_rejected|user rejected|rejected the request/i.test(message))
    return t(lang, "burnRejected");
  if (/burn_intent_uncovered|insufficient_gold|insufficient|not enough/i.test(message))
    return t(lang, "burnInsufficient");
  if (/burn_intent_duplicate|tx_pending_timeout|mint_pending/i.test(message))
    return t(lang, "burnDuplicate");
  if (/spend_daily_cap|cap_exceeded|0xa4875a49/i.test(message))
    return t(lang, "burnDailyCap");
  if (/bank_paused|0x9e87fac8/i.test(message))
    return t(lang, "burnPaused");
  if (/one_click_allowance/i.test(message))
    return t(lang, "oneClickAllowanceLow");
  if (/one_click|operator_burn/i.test(message))
    return t(lang, "oneClickSpendFailed");
  if (/timeout_30s/i.test(message))
    return t(lang, "burnTimeout");
  // v0.508: ningún fallo del servidor sale ya con el texto
  // genérico sin decir qué pasó (captura del usuario:
  // «todavía no se puede» sin causa). Cada familia de código
  // tiene su texto claro y accionable.
  if (/burn_intent_limit|rate_limited|doc_conflict/i.test(message))
    return t(lang, "burnDuplicate");
  if (/mint_not_configured|mint_operator_mismatch|mint_gas_too_high|mint_wrong_event|mint_reverted/i.test(message))
    return t(lang, "oneClickSpendFailed");
  if (/mint_|supabase|backend_unavailable|network_error|http_|sync_required|session_revoked|bad_burn_intent|burn_intent_not_burned|burn_intent_expired|no_session|stale_session/i.test(message))
    return t(lang, "burnRetryLater");
  return t(lang, "burnFailed");
}

/** Mochila + equipo puesto en conteos para sincronizar el
 *  inventario comerciable con el servidor (v0.289). */
function tradeInventoryCounts(game: GameState): {
  inventory: Record<string, number>;
  equipped: Record<string, number>;
} {
  const inventory: Record<string, number> = {};
  for (const [itemId, n] of Object.entries(game.inventory)) {
    if (n > 0) inventory[itemId] = Math.floor(n);
  }
  const equipped: Record<string, number> = {};
  for (const orc of game.orcs) {
    for (const itemId of Object.values(orc.equip)) {
      if (itemId) equipped[itemId] = (equipped[itemId] ?? 0) + 1;
    }
  }
  return { inventory, equipped };
}

/** Sincroniza el inventario comerciable (v0.289): migra los
 *  ítems legacy una vez y acredita lo ganado en tienda,
 *  armería, laboratorio, bienvenida, cajas o botín para que
 *  vender en comercio no salga «item_not_in_server_inventory».
 *  Silencioso: si falla (sin red/sesión) se reintenta al
 *  cambiar el inventario o al vender. */
async function syncTradeInventoryFor(game: GameState): Promise<boolean> {
  try {
    const { inventory, equipped } = tradeInventoryCounts(game);
    await syncTradeInventory(inventory, equipped);
    return true;
  } catch {
    return false;
  }
}

/** Debita un ítem en el servidor al equipar/usar (v0.289):
 *  si el servidor aún no lo conoce (legacy o recién ganado),
 *  sincroniza primero y reintenta, para que no quede una
 *  copia vendible de un ítem ya usado/equipado.
 *  v0.326 (medio 56): devuelve si se puede aplicar en local.
 *  Consumido o legacy sin copia servidor = sí; fallo de
 *  servidor/red tras reintentar = NO, se aborta con aviso. */
async function consumeTradeItem(
  game: GameState, itemId: string, equip: boolean,
): Promise<boolean> {
  const first = await inventoryConsume(itemId, equip).catch(() => null);
  if (first?.consumed || first?.legacy) return true;
  if (await syncTradeInventoryFor(game)) {
    const second = await inventoryConsume(itemId, equip)
      .catch(() => null);
    return Boolean(second?.consumed || second?.legacy);
  }
  return false;
}
const CONSUME_FAILED_MSG = {
  es: "No se pudo confirmar el ítem con el servidor. Inténtalo de nuevo en unos segundos.",
  en: "Could not confirm the item with the server. Try again in a few seconds.",
};

/** Error de clan/comercio en lenguaje claro (v0.289): nunca
 *  se muestra el código técnico al jugador. */
function socialErrorText(lang: Lang, error: unknown): string {
  const es = lang === "es";
  const message = error instanceof Error ? error.message : String(error);
  const code = message.split(":")[0]?.trim() ?? "";
  const known: Record<string, [string, string]> = {
    item_not_in_server_inventory: [
      "Ese ítem aún se está sincronizando. Espera unos segundos e inténtalo de nuevo.",
      "That item is still syncing. Wait a few seconds and try again.",
    ],
    bad_item: ["Ese ítem no se puede vender.", "That item cannot be sold."],
    bad_price: [
      "El precio debe estar entre 1 y 240 de oro.",
      "The price must be between 1 and 240 gold.",
    ],
    too_many_listings: [
      "Ya tienes 10 ítems a la venta. Cancela uno para vender otro.",
      "You already have 10 items for sale. Cancel one to sell another.",
    ],
    listing_cap: [
      "El comercio está lleno ahora mismo. Inténtalo más tarde.",
      "Trade is full right now. Try again later.",
    ],
    listing_gone: ["Esa venta ya no está disponible.", "That listing is no longer available."],
    own_listing: ["No puedes comprar tu propio ítem.", "You cannot buy your own item."],
    listing_reserved: [
      "Otro jugador está comprando ese ítem ahora mismo.",
      "Another player is buying that item right now.",
    ],
    too_many_reserves: [
      "Ya estás comprando varios ítems. Termina una compra primero.",
      "You are already buying several items. Finish one purchase first.",
    ],
    not_yours: ["Esa venta no es tuya.", "That listing is not yours."],
    listing_settling: [
      "Esa venta se está completando. Espera unos segundos.",
      "That sale is being completed. Wait a few seconds.",
    ],
    payment_required: [
      "Falta el pago en oro para completar la compra.",
      "The gold payment is missing to complete the purchase.",
    ],
    payment_already_used: [
      "Ese pago ya se usó en otra compra.",
      "That payment was already used for another purchase.",
    ],
    payment_not_verified: [
      "El pago aún no se confirmó. Espera unos segundos e inténtalo de nuevo; no se te cobró dos veces.",
      "The payment is not confirmed yet. Wait a few seconds and try again; you were not charged twice.",
    ],
    escrow_conflict: [
      "Ese ítem ya está en una venta. Actualiza el comercio.",
      "That item is already in a sale. Refresh trade.",
    ],
    no_escrow: ["Esa venta ya no está disponible.", "That listing is no longer available."],
    no_ledger: [
      "Tu partida aún se está sincronizando. Espera unos segundos.",
      "Your game is still syncing. Wait a few seconds.",
    ],
    already_in_clan: [
      "Ya estás en un clan. Sal del actual para unirte a otro.",
      "You are already in a clan. Leave it to join another.",
    ],
    bad_clan_name: [
      "El nombre del clan necesita al menos 3 letras y la etiqueta 2.",
      "The clan name needs at least 3 letters and the tag 2.",
    ],
    clan_cap: [
      "Hay demasiados clanes ahora mismo. Inténtalo más tarde.",
      "There are too many clans right now. Try again later.",
    ],
    clan_name_taken: ["Ya hay un clan con ese nombre.", "A clan with that name already exists."],
    clan_gone: ["Ese clan ya no existe.", "That clan no longer exists."],
    clan_full: ["Ese clan está lleno.", "That clan is full."],
    no_session: [
      "Conecta tu wallet para usar el comercio.",
      "Connect your wallet to use trade.",
    ],
    timeout_20s: [
      "El servidor tardó demasiado. Inténtalo de nuevo.",
      "The server took too long. Try again.",
    ],
    network_error: [
      "Sin conexión con el servidor. Revisa tu red e inténtalo de nuevo.",
      "No connection to the server. Check your network and try again.",
    ],
    rate_limited: [
      "Demasiadas peticiones seguidas. Espera un minuto.",
      "Too many requests in a row. Wait a minute.",
    ],
    gold_backend_unavailable: [
      "El servidor de comercio no responde ahora. Inténtalo de nuevo en unos segundos.",
      "The trade server is not responding right now. Try again in a few seconds.",
    ],
    gold_conflict: [
      "Hubo un choque de sincronización. Inténtalo de nuevo.",
      "There was a sync clash. Try again.",
    ],
    session_revoked: [
      "Tu sesión caducó. Vuelve a conectar tu wallet.",
      "Your session expired. Reconnect your wallet.",
    ],
    bad_session_challenge: [
      "Tu sesión caducó. Vuelve a conectar tu wallet.",
      "Your session expired. Reconnect your wallet.",
    ],
  };
  const hit = known[code];
  if (hit) return es ? hit[0] : hit[1];
  if (/burn_intent|insufficient_gold|signing_rejected/.test(message))
    return burnErrorText(lang, error);
  // Mensaje ya en lenguaje claro tras el código: se muestra
  // solo el texto, nunca el código.
  if (message.includes(": ")) {
    const text = message.split(": ").slice(1).join(": ").trim();
    if (text && !/^[a-z0-9_]+$/.test(text)) return text;
  }
  if (/^[a-z0-9_]+$/.test(message.trim()) || /^http_\d+$/.test(message.trim()))
    return es
      ? "No se pudo completar. Inténtalo de nuevo en unos segundos."
      : "That could not be completed. Try again in a few seconds.";
  return message;
}

/** Error en lenguaje claro para cualquier superficie
 *  (v0.311, run-5 UI): nunca códigos técnicos ni mensajes
 *  crudos de red/RPC/wallet. Reusa el mapa de comercio y
 *  quema; lo desconocido se dice simple y accionable. */
function clearErrorText(lang: Lang, error: unknown): string {
  const es = lang === "es";
  const message = error instanceof Error ? error.message : String(error);
  if (/signing_rejected|user rejected|rejected the request/i.test(message))
    return t(lang, "buyGoldSigningRejected");
  // Reclamo de Fundición (v0.471): códigos del mint en
  // lenguaje simple, nunca el error crudo del RPC.
  if (/mint_bank_paused|bank_paused/i.test(message))
    return es
      ? "El Banco está en pausa para reclamos ahora mismo. Inténtalo más tarde."
      : "The Bank is paused for claims right now. Try again later.";
  if (/mint_cap_reached/i.test(message))
    return es
      ? "Hoy ya casi cubriste el tope diario de la Fundición. Mañana podrás reclamar el resto."
      : "You have almost reached today's Smeltery cap. You can claim the rest tomorrow.";
  if (/mint_in_progress|mint_pending/i.test(message))
    return es
      ? "Tu reclamo ya está en curso. Espera unos segundos y vuelve a tocar reclamar."
      : "Your claim is already in progress. Wait a few seconds and tap claim again.";
  if (/mint_not_configured|mint_operator_mismatch/i.test(message))
    return es
      ? "El reclamo no está disponible ahora mismo en el servidor. Inténtalo más tarde."
      : "Claims are not available on the server right now. Try again later.";
  if (/mint_failed|mint_reverted|mint_wrong_event|mint_replaced|execution reverted/i.test(message))
    return es
      ? "El Banco rechazó el reclamo en cadena y no se movió nada. Inténtalo de nuevo en un rato."
      : "The Bank rejected the claim on-chain and nothing moved. Try again in a bit.";
  if (/insufficient|not enough|exceeds balance/i.test(message))
    return t(lang, "burnInsufficient");
  if (/wrong chain|chain.*mismatch|switch.*chain|unsupported chain/i.test(message))
    return es
      ? "Tu wallet está en otra red. Cambia a Base Sepolia e inténtalo de nuevo."
      : "Your wallet is on another network. Switch to Base Sepolia and try again.";
  if (/network_error|failed to fetch|fetch failed|load failed|timeout|timed out|http_\d|rpc|json|unexpected token|typeerror/i.test(message))
    return es
      ? "Sin conexión con el servidor o la red. Revisa tu conexión e inténtalo de nuevo."
      : "No connection to the server or network. Check your connection and try again.";
  const mapped = socialErrorText(lang, error);
  // socialErrorText devuelve el mensaje tal cual si no lo
  // conoce: si parece técnico (código, hex, inglés de
  // librería), se sustituye por el genérico claro.
  if (mapped === message &&
      (/^[a-z][a-z0-9_]+(:|\s|$)/.test(message.trim()) ||
       /0x[0-9a-f]{16,}/i.test(message) ||
       /\b(error|failed|invalid|unknown|exception)\b/i.test(message)))
    return es
      ? "No se pudo completar. Inténtalo de nuevo en unos segundos; no se te cobró nada."
      : "That could not be completed. Try again in a few seconds; you were not charged.";
  return mapped;
}

/** Ventana emergente de confirmación de transacción (v0.186,
 *  orden del usuario): centrada sobre el juego, sin subir ni
 *  hacer scroll para confirmar; muestra qué se firma, coste
 *  exacto y saldo resultante, con confirmar/cancelar siempre
 *  visibles también en horizontal. */
interface TxConfirmRequest {
  title: string;
  lines: { label: string; value: string; color?: string }[];
  confirmLabel?: string;
  confirmColor?: string;
}
type RequestTxConfirm = (req: TxConfirmRequest) => Promise<boolean>;
const fmtCraftDur = (lang: Lang, minutes: number) =>
  lang === "en"
    ? craftDurationText(minutes).replace(",", ".")
    : craftDurationText(minutes);
const fmtCountdown = (seconds: number) => {
  const total = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return h > 0
    ? `${h}h ${String(m).padStart(2, "0")}m`
    : `${m}m ${String(sec).padStart(2, "0")}s`;
};
const fmtRate = (n: number) =>
  `${n >= 0 ? "+" : "−"}${Math.abs(n) >= 10 ? Math.abs(n).toFixed(0) : Math.abs(n).toFixed(2)}/min`;
// Umbral de «hierro generando poco» (dos monedas 2026-12-21):
// rojo solo si el neto de hierro es menor de 0,25/min (menos de
// 15/hora: prácticamente parado); con un taller trabajando ya va
// en verde. El oro no se genera de continuo: su chip solo se pone
// en rojo si las salas nv5 consumen oro y el saldo es cero.
const GOLD_LOW_PER_MIN = 0.25;

/** Qué chip del HUD muestra su tarjeta de detalle (long-press). */
type RateDetailKind = Resource | "poblacion" | "felicidad" | "vida";

const fmtRateNum = (n: number) => {
  const abs = Math.abs(n);
  const text = abs >= 100 ? abs.toFixed(0) : abs >= 10 ? abs.toFixed(1) : abs.toFixed(2);
  return `${n < 0 ? "−" : "+"}${text}`;
};

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  return (
    <div className="h-3.5 w-full border-2 border-black bg-[#0b0820]" style={{ boxShadow: "inset 0 0 0 1px #2b7fd4" }} aria-hidden>
      <div className="h-full" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

function PxIcon({ name, size = 20, alt = "", className = "", animated = false, glow }: {
  name: string; size?: number; alt?: string; className?: string;
  /** v0.430: ítem flotando con brillo de su rareza (tienda,
   *  mochila, equipo puesto, caja de bienvenida). */
  animated?: boolean; glow?: string;
}) {
  return (
    <img
      src={iconSprite(name)}
      alt={alt}
      width={size}
      height={size}
      className={`pixelated shrink-0 ${animated ? "item-anim" : ""} ${className}`}
      style={glow ? { ["--item-glow" as string]: glow } : undefined}
      draggable={false}
    />
  );
}

/** Banner «Actualización disponible»: se muestra también sobre
 *  la puerta de login y las pantallas de carga (antes solo dentro
 *  del juego, y quien se quedaba en el login nunca lo veía). */
function UpdateBanner({
  lang, updateVersion, onUpdate, onDismiss,
}: {
  lang: Lang;
  updateVersion: string;
  onUpdate: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      role="alert"
      className="px-frame px-rise fixed left-1/2 top-16 z-[60] w-[min(92vw,480px)] -translate-x-1/2 bg-[#1e1845] px-3 py-2.5"
      style={{ ["--frame" as string]: "#ffcd75" }}
    >
      <div className="flex items-start gap-2.5">
        <PxIcon name="megafono" size={26} />
        <div className="min-w-0 flex-1">
          <p className="font-pixel text-[10px] leading-5 text-[#ffcd75]">
            {pxText(t(lang, "updateAvailable").toUpperCase())}
          </p>
          <p className="mt-0.5 text-lg leading-5 text-[#e6defc]">
            {t(lang, "updateBody", { new: updateVersion, current: GAME_VERSION })}
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t(lang, "updateDismissAria")}
          className="px-btn font-pixel shrink-0 bg-[#b13e53] px-2 py-1.5 text-[9px] text-white"
        >
          X
        </button>
      </div>
      <button
        type="button"
        onClick={onUpdate}
        aria-label={t(lang, "updateBtn")}
        className="px-btn font-pixel px-blink mt-2 w-full bg-[#38b764] py-2.5 text-[10px] text-[#100c26]"
      >
        {t(lang, "updateBtn")} · {updateVersion}
      </button>
    </div>
  );
}

/** Modo mantenimiento (v0.372, orden del usuario 2026-12-23
 *  «pon en mantenimiento el juego»): al entrar solo se ve la
 *  pantalla de mantenimiento, sin jugar, hasta nuevo aviso.
 *  Para reabrir: ponerlo en false y subir la versión. La
 *  partida y el oro no se tocan mientras tanto.
 *  v0.384: mantenimiento quitado por orden del usuario
 *  («después de que apliques los cambios quitas el
 *  mantenimiento del juego»); el juego reabre. */
const MAINTENANCE_MODE = false;

function MaintenanceGate() {
  const [settings, setSettings] = useState<Settings>(
    () => loadSettings().settings,
  );
  const lang = settings.lang;
  const onLang = (code: Lang) => {
    const next = { ...settings, lang: code };
    setSettings(next);
    saveSettings(next);
  };
  return (
    <div
      className="flex h-dvh-safe items-start justify-center overflow-y-auto px-4 pb-safe pt-6"
      style={{
        background:
          "radial-gradient(120% 70% at 50% 0%, #2a1e5e 0%, #171233 50%, #0b0820 100%)",
      }}
    >
      <div
        className="px-frame px-rise my-auto w-full max-w-md bg-[#1e1845] px-4 py-5"
        style={{ ["--frame" as string]: "#ffcd75" }}
      >
        <p
          className="font-pixel text-center text-[20px] leading-7 text-[#a7f070]"
          style={{ textShadow: "3px 3px 0 #0b0820, 0 0 18px rgba(56,183,100,0.45)" }}
        >
          GHORZUN
        </p>
        <div className="mt-3 flex justify-center gap-2" role="group" aria-label={t(lang, "language")}>
          {([
            { code: "en" as Lang, label: "ENGLISH" },
            { code: "es" as Lang, label: "ESPANOL" },
          ]).map(({ code: c, label }) => (
            <button
              key={c}
              type="button"
              onClick={() => onLang(c)}
              aria-pressed={lang === c}
              className={`px-btn font-pixel px-3 py-2 text-[9px] ${lang === c ? "bg-[#ffcd75] text-[#100c26]" : "bg-[#3b5dc9] text-white"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mt-5 flex justify-center">
          <PxIcon name="martillo" size={56} />
        </div>
        <h1 className="font-pixel mt-4 text-center text-[13px] leading-6 text-[#ffcd75]">
          {pxText(t(lang, "maintenanceTitle"))}
        </h1>
        <p className="mt-2 text-center text-lg leading-5 text-[#cdbcf5]" role="status">
          {t(lang, "maintenanceBody")}
        </p>
        <p className="font-pixel mt-4 text-center text-[8px] leading-4 text-[#8fa3c9]">
          v{GAME_VERSION}
        </p>
      </div>
    </div>
  );
}

export function App() {
  if (MAINTENANCE_MODE) return <MaintenanceGate />;
  if (typeof window !== "undefined" &&
      /\/migration(\.html)?\/?$/.test(window.location.pathname))
    return <MigrationPage />;
  // /statistics (v0.529): estadísticas de todos los jugadores
  // y del oro, actualizadas cada 10 min.
  if (typeof window !== "undefined" &&
      /\/statistics(\.html)?\/?$/.test(window.location.pathname))
    return <StatisticsPage />;
  // /demo (v0.582): demostración de movimientos de orcos y
  // enemigos con nombre, ms y dirección de cada uno.
  if (typeof window !== "undefined" &&
      /\/demo(\.html)?\/?$/.test(window.location.pathname))
    return <DemoPage />;

  const [game, setGame] = useState<GameState | null>(null);
  // v0.312 (rendimiento): el tick muta la partida en sitio (sin
  // structuredClone cada segundo) y este contador dispara el
  // render. La identidad de `game` solo cambia al cargar o al
  // aplicar una acción del jugador (update clona).
  const [renderTick, setRenderTick] = useState(0);
  const pendingRenderRef = useRef(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const sheetRef = useRef<Sheet>(null);
  sheetRef.current = sheet;
  // Botón de retroceso (v0.440): pila de ventanas abiertas.
  // Abrir una ventana desde otra guarda la anterior; el botón
  // ← vuelve a ella sin cerrar todo. Cerrar con X limpia.
  const [sheetHistory, setSheetHistory] = useState<NonNullable<Sheet>[]>([]);
  const prevSheetRef = useRef<Sheet>(null);
  const sheetBackRef = useRef(false);
  useEffect(() => {
    const prev = prevSheetRef.current;
    prevSheetRef.current = sheet;
    if (sheetBackRef.current) {
      sheetBackRef.current = false;
      return;
    }
    if (sheet === null) {
      setSheetHistory([]);
    } else if (prev !== null &&
        JSON.stringify(prev) !== JSON.stringify(sheet)) {
      setSheetHistory((h) => [...h.slice(-11), prev]);
    }
  }, [sheet]);
  const goBackSheet = useCallback(() => {
    setSheetHistory((h) => {
      const last = h[h.length - 1];
      if (!last) return h;
      sheetBackRef.current = true;
      setSheet(last);
      return h.slice(0, -1);
    });
  }, []);
  // Derivados una vez por tick/acción (v0.312): antes derived()
  // corría en cada render (tick, frame de panel, toast, perf)
  // y los objetivos se evaluaban dos veces por objetivo.
  const derivedMemo = useMemo(() => {
    if (!game) return null;
    const d = derived(game);
    let claimable = claimableMissions(game, Date.now());
    for (const o of OBJECTIVES) {
      if (game.objectivesClaimed.includes(o.id)) continue;
      const progress = o.progress(game);
      if (progress.cur >= progress.target) claimable++;
    }
    return { d, claimable };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, renderTick]);
  // Anuncios: instante en que se abrió ANUNCIOS por última vez
  // (persistido); los publicados después cuentan como no leídos.
  const [newsReadAt, setNewsReadAt] = useState<number>(() => loadNewsReadAt());
  // Banner de actualización: versión desplegada mayor que la
  // embebida (GAME_VERSION), detectada contra /version.json sin
  // caché. Se puede cerrar por esta sesión (sessionStorage).
  const [updateVersion, setUpdateVersion] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<number | null>(null);
  // Doble propósito (v0.440): pregunta antes de enviar.
  const [purposeAsk, setPurposeAsk] = useState<{
    orcId: number; cell: number; workLabel: string; serviceLabel: string;
  } | null>(null);
  const [toast, setToast] = useState("");
  // Aviso persistente de guardado (v0.311): si guardar falla
  // se reintenta solo con backoff y se avisa hasta lograrlo.
  const [saveError, setSaveError] = useState(false);
  const saveFailuresRef = useRef(0);
  const saveRetryTimerRef = useRef<number | undefined>(undefined);
  const [toastFading, setToastFading] = useState(false);
  const [logBanner, setLogBanner] = useState("");
  const [logFading, setLogFading] = useState(false);
  const [offline, setOffline] = useState<OfflineSummary | null>(null);
  // v0.460 (run-7 #76/#82): adoptar partida sin dueño/legacy
  // exige confirmación explícita mostrando el progreso.
  const [pendingAdoption, setPendingAdoption] = useState<{
    key: string; level: number; orcs: number; legacy: boolean;
  } | null>(null);
  const adoptionDecisionRef = useRef<Map<string, boolean>>(new Map());
  const [frame, setFrame] = useState(0);
  const [paused, setPaused] = useState(false);
  const [walkers, setWalkers] = useState<Walker[]>([]);
  const [bursts, setBursts] = useState<Burst[]>([]);
  const [floaters, setFloaters] = useState<
    { id: number; text: string; color: string; icon: string; offset: number }[]
  >([]);
  const [perf, setPerf] = useState<PerfInfo | null>(null);
  // Detalle de tasas al dejar presionado un recurso del HUD:
  // se cierra a los 10 s o al tocar cualquier otra cosa.
  const [rateDetail, setRateDetail] = useState<RateDetailKind | null>(null);
  const openRateDetail = useCallback((kind: RateDetailKind) => {
    setRateDetail((prev) => (prev === kind ? null : kind));
  }, []);
  useEffect(() => {
    if (!rateDetail) return undefined;
    const timer = window.setTimeout(() => setRateDetail(null), 10_000);
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-hud-chip], [data-rate-detail]")) return;
      setRateDetail(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRateDetail(null);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [rateDetail]);
  // Wallet de extensión del navegador (v0.146): la identidad es
  // la dirección. Sin wallet conectada y sesión firmada no se
  // juega; sin límite de usuarios ni servidor de terceros.
  const [walletState, setWalletState] = useState<WalletState>({
    hasProvider: false, options: [], session: null,
    authorizedAddress: "", chainId: null, checking: true,
  });
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const authenticated = !!walletState.session?.address;
  // Referidos: estado del backend compartido + caja de bienvenida.
  // Tienda de oro en ETH Sepolia (v0.123, testnet): historial verificado
  // por el servidor (/api/gold) y su error/carga para la tienda.
  const [goldPurchases, setGoldPurchases] = useState<GoldPurchase[] | null>(null);
  // Movimientos de oro fuera de cadena (v0.313) para el historial.
  const [goldMovements, setGoldMovements] = useState<GoldMovement[]>([]);
  const [goldLedger, setGoldLedger] = useState<PurchaseLedgerEntry[]>([]);
  const [goldEconomy, setGoldEconomy] =
    useState<GoldEconomyServerState | null>(null);
  const goldEconomyRef = useRef<GoldEconomyServerState | null>(null);
  goldEconomyRef.current = goldEconomy;
  // Desfase reloj del servidor − reloj del teléfono (ms): el día
  // UTC del límite diario y su cuenta atrás usan hora de servidor.
  const [goldServerOffsetMs, setGoldServerOffsetMs] = useState(0);
  const [goldHistoryError, setGoldHistoryError] = useState<string | null>(null);
  const [goldHistoryBusy, setGoldHistoryBusy] = useState(false);
  const goldInitForRef = useRef<string>("");
  const [referrals, setReferrals] = useState<ReferralState | null>(null);
  const [referralsError, setReferralsError] = useState<string | null>(null);
  const [referralsBusy, setReferralsBusy] = useState(false);
  const [welcomeBox, setWelcomeBox] = useState<
    { iron: number; goldBonus: number; itemId: string } | null
  >(null);
  const pendingRefRef = useRef<string | null>(null);
  if (pendingRefRef.current === null) {
    pendingRefRef.current = capturePendingRef() ?? "";
  }
  const referralsInitForRef = useRef<string>("");
  const initialSettingsRef = useRef<{ settings: Settings; stored: boolean } | null>(null);
  if (!initialSettingsRef.current) initialSettingsRef.current = loadSettings();
  const [settings, setSettingsState] = useState<Settings>(initialSettingsRef.current.settings);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const lang = settings.lang;
  const [portraitPhone, setPortraitPhone] = useState(false);
  const pausedRef = useRef(false);
  const boundUserRef = useRef<string>("");
  const currentUserId = walletState.session?.address ?? "";
  pausedRef.current =
    paused || portraitPhone || !authenticated ||
    boundUserRef.current !== currentUserId;

  const gameRef = useRef<GameState | null>(null);
  const dirtyRef = useRef(false);
  // Libro de partidas por wallet (v0.146): cada dirección tiene
  // SU partida (clave = dirección en minúsculas). La partida de
  // la cuenta anterior (login por correo) se adopta al conectar
  // la wallet —reclamada por su id guardado en este navegador—
  // y la anterior sin dueño (__legacy__) también, sin perder
  // nada; otra wallet en el mismo navegador empieza la suya.
  const saveBookRef = useRef<Record<string, string>>({});
  const [bookLoaded, setBookLoaded] = useState(false);
  // v0.243: sube en cada carga/fusión del libro para re-vincular
  // si llega (BD/local) una partida con progreso y la vinculada
  // es una recién creada vacía.
  const [bookVersion, setBookVersion] = useState(0);
  // Cuenta para la que ya cargó el libro: al cambiar de cuenta no
  // se vincula (ni se crea partida nueva) hasta que loadGame de
  // ESA cuenta termina, o se sobrescribiría su partida guardada.
  // "__local__" = libro local completo (versión web).
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  // Persistencia en servidor con identidad verificada: cada
  // llamada lleva el token firmado por la wallet y el servidor
  // solo devuelve / acepta la partida de ESA dirección (nunca
  // el libro entero). El reclamo de la cuenta anterior viaja
  // hasta que el servidor confirma la migración.
  const toastTimer = useRef<number | undefined>(undefined);
  const toastHideTimer = useRef<number | undefined>(undefined);
  const prevRoomsRef = useRef<Map<number, number | null> | null>(null);
  const saveTimerRef = useRef<number | undefined>(undefined);
  // Guardado inmediato a demanda (antes de recargar por una
  // actualización): lo registra el efecto de autoguardado.
  const flushSaveRef = useRef<() => void>(() => undefined);
  const floaterIdRef = useRef(0);
  const burstIdRef = useRef(0);
  const assigningRef = useRef<number | null>(null);
  assigningRef.current = assigning;
  // v0.312: gameRef NO se asigna en el render. Antes, mientras
  // se deslizaba (render del tick diferido), cualquier otro
  // render restauraba la partida vieja en el ref y el tick
  // siguiente partía de ahí: tirones y retrocesos. El ref lo
  // fijan la carga, update() y el propio tick.

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    let flushTimer: number | undefined = undefined;
    const onScroll = () => {
      (window as unknown as { __ghorzunScrollingUntil?: number })
        .__ghorzunScrollingUntil = performance.now() + 220;
      // Al parar el gesto se pinta el tick diferido sin
      // esperar al siguiente segundo (v0.312).
      window.clearTimeout(flushTimer);
      flushTimer = window.setTimeout(() => {
        if (!pendingRenderRef.current) return;
        pendingRenderRef.current = false;
        startTransition(() => setRenderTick((v) => v + 1));
      }, 260);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      window.clearTimeout(flushTimer);
      document.removeEventListener("scroll", onScroll, true);
    };
  }, []);
  useEffect(() => {
    if (!sheet) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Retroceso antes que cerrar todo (v0.440).
      setSheetHistory((h) => {
        const last = h[h.length - 1];
        if (last) {
          sheetBackRef.current = true;
          setSheet(last);
          return h.slice(0, -1);
        }
        setSheet(null);
        return h;
      });
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sheet]);
  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettingsState((prev) => ({ ...prev, ...patch }));
  }, []);

  // Vincula la wallet a la partida guardada (solo identidad: la
  // economía no se toca). Al desconectar se desvincula.
  const linkWallet = useCallback((address: string) => {
    const g = gameRef.current;
    // Solo se vincula la wallet a la partida de SU cuenta y nunca
    // se borra al cerrar sesión (la partida guardada la conserva).
    if (!g || !address || (g.walletAddress ?? "") === address) return;
    if (!g.ownerUserId || g.ownerUserId !== boundUserRef.current) return;
    g.walletAddress = address;
    dirtyRef.current = true;
    setRenderTick((v) => v + 1);
  }, []);

  const walletFail = useCallback((error: unknown) => {
    // Detalle real de la extensión para diagnosticar desde el
    // teléfono sin adivinar; rechazo y petición pendiente se
    // dicen en lenguaje simple en el panel.
    setWalletError(walletErrorDetail(error));
    gameAudio.play("error");
  }, []);

  const onConnectWallet = useCallback(async (optionId?: string) => {
    setWalletBusy(true);
    setWalletError(null);
    try {
      await connectWallet(optionId);
      gameAudio.play("objective");
      showToastRef.current(t(settingsRef.current.lang, "walletConnectedToast"));
    } catch (error) {
      walletFail(error);
    } finally {
      setWalletBusy(false);
    }
  }, [walletFail]);

  const onDisconnectWallet = useCallback(async () => {
    setWalletBusy(true);
    try {
      // Revocar la sesión en el Space antes de borrarla local
      // (v0.206); disconnectWallet revoca en oro/referidos.
      const token = getWalletToken();
      // Web estática: disconnectWallet revoca en /api/gold y /api/referrals.
      await disconnectWallet();
    } finally {
      setReferrals(null);
      referralsInitForRef.current = "";
      goldInitForRef.current = "";
      setWalletBusy(false);
      showToastRef.current(t(settingsRef.current.lang, "walletDisconnectedToast"));
    }
  }, []);

  const onSwitchChain = useCallback(async () => {
    setWalletBusy(true);
    setWalletError(null);
    try {
      await ensureWalletChain();
    } catch (error) {
      walletFail(error);
    } finally {
      setWalletBusy(false);
    }
  }, [walletFail]);

  const showToastRef = useRef<(msg: string) => void>(() => undefined);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setToastFading(false);
    window.clearTimeout(toastTimer.current);
    window.clearTimeout(toastHideTimer.current);
    // El anuncio inferior se va solo a los 5 s, con fundido.
    toastTimer.current = window.setTimeout(() => setToastFading(true), 4400);
    toastHideTimer.current = window.setTimeout(() => setToast(""), 5000);
  }, []);

  showToastRef.current = showToast;

  const spawnFloaters = useCallback(
    (before: GameState["resources"], after: GameState["resources"]) => {
      const colors: Record<string, string> = {
        oro: "#ffcd75", hierro: "#a8b8e8", comida: "#a7f070", agua: "#5ce1ff", energia: "#ffcd3b", minerales: "#c084fc",
      };
      const news: typeof floaters = [];
      (Object.keys(after) as (keyof typeof after)[]).forEach((r, i) => {
        const delta = Math.round(after[r] - before[r]);
        if (Math.abs(delta) >= 1) {
          news.push({
            id: ++floaterIdRef.current,
            text: `${delta > 0 ? "+" : "−"}${Math.abs(delta).toLocaleString(settingsRef.current.lang === "es" ? "es-ES" : "en-US")}`,
            color: delta > 0 ? (colors[r] ?? "#ffffff") : "#ef7d57",
            icon: r,
            offset: i,
          });
        }
      });
      if (!news.length) return;
      setFloaters((prev) => [...prev.slice(-5), ...news]);
      const ids = new Set(news.map((n) => n.id));
      window.setTimeout(() => {
        setFloaters((prev) => prev.filter((f) => !ids.has(f.id)));
      }, 1800);
    },
    [],
  );

  const update = useCallback(
    (
      fn: (s: GameState) => { ok: boolean; msg: string } | void,
      opts?: { burstCell?: number; burstKind?: "build" | "upgrade" | "demolish"; sfx?: SfxKind },
    ) => {
      const prev = gameRef.current;
      if (!prev) return;
      const before = { ...prev.resources };
      const s = structuredClone(prev);
      const ironSnap = ironLedgerSnap(s);
      const result = fn(s);
      if (result) {
        showToast(engineText(settingsRef.current.lang, result.msg));
        if (result.ok && opts?.sfx) gameAudio.play(opts.sfx);
        if (!result.ok) gameAudio.play("error");
      } else if (opts?.sfx) {
        gameAudio.play(opts.sfx);
      }
      // Historial de hierro (v0.471): cada fuente asienta su
      // movimiento con su motivo (addIron en el motor); esta
      // red asienta cualquier resto que una acción mueva sin
      // asentar, también si la acción falló a mitad (el saldo
      // ya cambió y el historial debe decirlo).
      settleIronLedger(
        s, ironSnap,
        result?.msg ? result.msg : "Acción del jugador",
      );
      if (!result || result.ok) {
        spawnFloaters(before, s.resources);
        if (opts?.burstCell !== undefined) {
          const burst: Burst = {
            id: ++burstIdRef.current,
            cell: opts.burstCell,
            kind: opts.burstKind ?? "build",
          };
          setBursts((b) => [...b.slice(-3), burst]);
          window.setTimeout(() => {
            setBursts((b) => b.filter((x) => x.id !== burst.id));
          }, 1600);
        }
      }
      dirtyRef.current = true;
      gameRef.current = s;
      setGame(s);
    },
    [showToast, spawnFloaters],
  );

  // Carga del libro de partidas (una por wallet). El formato
  // anterior (una sola partida JSON) se migra a __legacy__ y se
  // vincula a la primera wallet que conecte.
  const initSaveBook = useCallback((raw: string | null, forUserId?: string) => {
    const saves: Record<string, string> = {};
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as {
          v?: unknown; saves?: unknown; version?: unknown; cells?: unknown;
        };
        if (parsed.v === 2 && parsed.saves && typeof parsed.saves === "object") {
          for (const [k, v] of Object.entries(parsed.saves as Record<string, unknown>)) {
            if (typeof v !== "string") continue;
            // v0.410 (save-systems): una entrada corrupta o de
            // forma inválida se descarta al cargar en vez de
            // ocupar la clave de la wallet y bloquear la
            // recuperación desde otra clave/respaldo.
            if (!saveProgress(v)) continue;
            // Clave por wallet exacta sin importar mayúsculas
            // (v0.243): 0x8981…5A0a y 0x8981…5a0a son la misma.
            const key = /^0x[0-9a-fA-F]{40}$/.test(k) ? k.toLowerCase() : k;
            const prev = saves[key];
            if (!prev || !wouldOverwriteProgress(prev, v)) saves[key] = v;
          }
        } else if (
          parsed.version === 1 && Array.isArray(parsed.cells) &&
          isValidCellCount(parsed.cells.length)
        ) {
          saves["__legacy__"] = raw;
        }
      } catch {
        // Libro corrupto: se empieza vacío, sin pisar nada más.
      }
    }
    // Fusión protectora (v0.243): una partida vacía recién
    // creada nunca pisa la guardada con progreso de esa wallet,
    // venga de la BD, del respaldo local o de otra pestaña.
    const merged = { ...saveBookRef.current };
    for (const [key, value] of Object.entries(saves)) {
      const prev = merged[key];
      if (!prev || !wouldOverwriteProgress(prev, value)) merged[key] = value;
    }
    saveBookRef.current = merged;
    setBookLoaded(true);
    setLoadedFor(forUserId ?? "__local__");
    setBookVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    initSaveBook(loadSavedGame());
    const onRecovered = () => initSaveBook(loadSavedGame(), currentUserId || undefined);
    window.addEventListener("ghorzun-save-recovered", onRecovered);
    return () => window.removeEventListener("ghorzun-save-recovered", onRecovered);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initSaveBook]);
  // v0.243: al conectar la wallet se carga su partida de la BD
  // (Supabase vía /api/save) y se fusiona con protección: si la
  // local era vacía y la de la BD tiene progreso, se recupera.
  useEffect(() => {
    if (!authenticated || !currentUserId) return;
    let cancelled = false;
    void loadServerSave(currentUserId).then((book) => {
      if (cancelled || !book) return;
      try {
        const current = window.localStorage.getItem(SAVE_KEY);
        const merged = mergeSaveBooks(current, book);
        if (merged !== current) window.localStorage.setItem(SAVE_KEY, merged);
        const backup = window.localStorage.getItem(SAVE_BACKUP_KEY);
        const mergedBackup = mergeSaveBooks(backup, book);
        if (mergedBackup !== backup)
          window.localStorage.setItem(SAVE_BACKUP_KEY, mergedBackup);
      } catch { /* sin almacenamiento: se fusiona en memoria */ }
      initSaveBook(book, currentUserId);
    });
    return () => { cancelled = true; };
  }, [authenticated, currentUserId, initSaveBook]);

  // Vincula la partida de la wallet que conectó: la suya si
  // existe; si no, adopta la de la cuenta anterior reclamada
  // por este navegador, o la anterior sin dueño, o la más
  // reciente que no sea de otra wallet (la partida actual del
  // jugador no se pierde al conectar). Si tampoco, partida
  // nueva. Al cambiar de wallet se guarda la anterior en su
  // clave y se carga la de la nueva: nunca se mezclan.
  useEffect(() => {
    if (!bookLoaded || !authenticated || !currentUserId) return;
    if (loadedFor !== currentUserId && loadedFor !== "__local__") return;
    if (boundUserRef.current === currentUserId && gameRef.current) {
      // Recuperación (v0.243): si lo vinculado es una partida
      // vacía pero el libro trae una con progreso de esta
      // wallet (BD/respaldo/otra clave), se re-vincula a la
      // buena en vez de seguir desde cero.
      const boundProgress = saveProgress(gameRef.current);
      const stored = saveBookRef.current[currentUserId];
      const storedProgress = stored ? saveProgress(stored) : null;
      // v0.244: también re-vincula si lo guardado es MUCHO
      // mejor que lo vinculado (la partida restaurada nivel 26
      // frente a la vacía ya jugada un rato, que ya no es
      // «fresh»): seguir con la mala la autoguardaría encima.
      const muchBetter = !!boundProgress && !!storedProgress &&
        storedProgress.score > boundProgress.score + 50_000;
      if (!((boundProgress?.fresh && storedProgress &&
          !storedProgress.fresh) || muchBetter))
        return;
    }
    const saves = saveBookRef.current;
    const prevGame = gameRef.current;
    if (prevGame && boundUserRef.current && boundUserRef.current !== currentUserId) {
      saves[boundUserRef.current] = JSON.stringify(prevGame);
    }
    let raw = saves[currentUserId] ?? null;
    let claimedLegacy = false;
    let recovered = false;
    const rawProgress = raw ? saveProgress(raw) : null;
    if (!raw || !rawProgress || rawProgress.fresh) {
      // Busca la partida de ESTA wallet bajo cualquier clave
      // (v0.243): otra capitalización, id de la cuenta anterior
      // reclamado, __legacy__ o una clave cuyo dueño guardado
      // sea esta dirección. Si la de su clave es vacía y otra
      // tiene progreso, gana la de progreso y se avisa.
      const claim = legacyClaim() ?? pendingLegacyClaim();
      const ownerOf = (rawSave: string): string => {
        try {
          const parsed = JSON.parse(rawSave) as {
            ownerUserId?: unknown; walletAddress?: unknown;
          };
          const owner = String(parsed.ownerUserId ?? "").toLowerCase();
          const wallet = String(parsed.walletAddress ?? "").toLowerCase();
          return owner || wallet;
        } catch {
          return "";
        }
      };
      // Tombstone de adopción (v0.255): una partida ya
      // adoptada no resucita por unión de libros ni se copia
      // a otra wallet en este navegador.
      const adoptedHashes = (() => {
        try {
          const parsed = JSON.parse(
            window.localStorage.getItem("ghorzun-adopted-saves-v1") ?? "[]",
          ) as unknown;
          return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
        } catch { return new Set<string>(); }
      })();
      const saveHash = (rawSave: string) => {
        let h = 2166136261;
        for (let i = 0; i < rawSave.length; i++) {
          h ^= rawSave.charCodeAt(i);
          h = Math.imul(h, 16777619);
        }
        return String(h >>> 0);
      };
      const candidates = Object.entries(saves)
        .filter(([key, value]) => {
          if (key === currentUserId) return false;
          if (adoptedHashes.has(saveHash(value)) &&
              ownerOf(value) !== currentUserId &&
              !(claim && key === claim.userId)) return false;
          if (claim && key === claim.userId) return true;
          if (key === "__legacy__") return true;
          if (ownerOf(value) === currentUserId) return true;
          return !/^0x[0-9a-f]{40}$/.test(key) && !ownerOf(value);
        })
        .map(([key, value]) => ({ key, value, progress: saveProgress(value) }))
        .filter((c) => c.progress)
        .sort((a, b) => {
          const rank = (c: typeof a) =>
            claim && c.key === claim.userId ? 0
            : ownerOf(c.value) === currentUserId ? 1
            : c.key === "__legacy__" ? 2 : 3;
          return rank(a) - rank(b) ||
            (b.progress?.score ?? 0) - (a.progress?.score ?? 0) ||
            (b.progress?.lastSeen ?? 0) - (a.progress?.lastSeen ?? 0);
        });
      const best = candidates[0];
      if (best && (!rawProgress || best.progress!.score > rawProgress.score) &&
          ownerOf(best.value) !== currentUserId) {
        const decisionKey = `${currentUserId}:${best.key}:${saveHash(best.value)}`;
        const decision = adoptionDecisionRef.current.get(decisionKey);
        if (decision === undefined) {
          setPendingAdoption({
            key: decisionKey,
            level: best.progress!.level,
            orcs: best.progress!.orcs,
            legacy: Boolean(claim && best.key === claim.userId),
          });
          return;
        }
        if (!decision) {
          // Rechazada: no se adopta ni se borra; partida nueva.
        } else {
          raw = best.value;
          claimedLegacy = true;
          recovered = !!rawProgress?.fresh && !best.progress!.fresh;
          delete saves[best.key];
          try {
            adoptedHashes.add(saveHash(best.value));
            window.localStorage.setItem(
              "ghorzun-adopted-saves-v1",
              JSON.stringify([...adoptedHashes].slice(-50)),
            );
          } catch { /* sin almacenamiento */ }
        }
      } else if (best && (!rawProgress || best.progress!.score > rawProgress.score)) {
        raw = best.value;
        claimedLegacy = true;
        recovered = !!rawProgress?.fresh && !best.progress!.fresh;
        delete saves[best.key];
        try {
          adoptedHashes.add(saveHash(best.value));
          window.localStorage.setItem(
            "ghorzun-adopted-saves-v1",
            JSON.stringify([...adoptedHashes].slice(-50)),
          );
        } catch { /* sin almacenamiento: la clave ya se borró */ }
      }
    }
    const now = Date.now();
    let state: GameState | null = null;
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as GameState;
        if (
          parsed.version === 1 && Array.isArray(parsed.cells) &&
          isValidCellCount(parsed.cells.length) &&
          (!parsed.ownerUserId ||
            parsed.ownerUserId.toLowerCase() === currentUserId ||
            claimedLegacy)
        ) {
          state = ensureState(parsed);
        }
      } catch {
        state = null;
      }
    }
    if (!state) {
      state = newGame(now);
      showToast(t(settingsRef.current.lang, "newGameToast"));
    } else {
      if (recovered) {
        const progress = saveProgress(state);
        showToast(t(settingsRef.current.lang, "saveRecoveredToast", {
          level: progress?.level ?? 1, orcs: progress?.orcs ?? state.orcs.length,
        }));
      }
      const summary = applyOffline(state, now);
      if (summary && (summary.minutes >= 5 || summary.attacks.total > 0))
        setOffline(summary);
    }
    state.ownerUserId = currentUserId;
    state.walletAddress = currentUserId;
    if (!initialSettingsRef.current?.stored && state.settings) {
      const merged: Settings = sanitizeSettings(state.settings);
      setSettingsState(merged);
      settingsRef.current = merged;
    }
    ensureMissions(state, now);
    state.settings = settingsRef.current;
    boundUserRef.current = currentUserId;
    saves[currentUserId] = JSON.stringify(state);
    gameRef.current = state;
    setGame(state);
    setSheet(null);
    setAssigning(null);
    dirtyRef.current = true;
  }, [bookLoaded, bookVersion, loadedFor, authenticated, currentUserId, showToast]);

  // v0.460 (run-7 #82): migración legacy sin partida candidata
  // también pide confirmación explícita antes de ligarse.
  useEffect(() => {
    if (!authenticated || !currentUserId || pendingAdoption) return;
    const pending = pendingLegacyClaim();
    if (!pending) return;
    const key = `${currentUserId}:legacy:${pending.userId}`;
    if (adoptionDecisionRef.current.has(key)) return;
    const g = gameRef.current;
    setPendingAdoption({
      key, legacy: true,
      level: g ? playerLevel(g) : 1,
      orcs: g ? g.orcs.length : 0,
    });
  }, [authenticated, currentUserId, pendingAdoption, bookVersion]);

  // Puerta de wallet: se descubren las extensiones (EIP-6963 +
  // window.ethereum) y se restaura la sesión firmada si la
  // cuenta sigue autorizada. Cambiar de cuenta o desconectar
  // en la extensión devuelve a la puerta sin perder la partida.
  useEffect(() => {
    const unsubscribe = subscribeWallet((state) => {
      setWalletState(state);
      if (state.session?.address) linkWallet(state.session.address);
    });
    void startWallet();
    return unsubscribe;
  }, [linkWallet]);

  // Referidos: al backend solo va el nombre de usuario visible.
  // La identidad la toma el servidor de la firma de sesión de
  // la wallet (nunca del body); no hay correos que exponer.
  const referralProfile = useCallback(
    () => ({ name: gameRef.current?.playerName ?? "" }),
    [],
  );

  // Aplica a la partida lo que el backend tenga pendiente (caja de
  // bienvenida y/o reclamos sin aplicar), una sola vez por id.
  // Devuelve los ids de reclamo ya aplicados a esta partida.
  // Arreglo 2026-12-21: un reclamo ya aplicado pero sin confirmar
  // al servidor bloqueaba el saldo nuevo (49 por reclamar fijos);
  // ahora se re-confirma siempre y se aplican TODOS los reclamos
  // sin aplicar que devuelva el servidor (claims[]), en orden.
  const applyReferralPending = useCallback(
    (state: ReferralState): string[] => {
      const g = gameRef.current;
      // La caja/reclamos solo se aplican a la partida DE ESTA
      // cuenta: nunca encima de la partida de otra.
      if (!g || !g.ownerUserId || g.ownerUserId !== boundUserRef.current) return [];
      if (state.welcome) {
        const welcome = state.welcome;
        // Tramos v0.134: la caja se libera por progreso real
        // (20% ya, resto a las 24/72 h con hierro generado).
        // Se aplica solo lo no aplicado de este tramo: si la
        // confirmación se pierde, el servidor repite el tramo
        // y aquí no se suma dos veces.
        const appliedBefore =
          g.referralWelcomeId === welcome.id
            ? (g.referralWelcomeApplied ?? 0)
            : 0;
        const trancheTotal = (welcome.released ?? 0) + welcome.gold;
        const ironDelta = Math.max(0, trancheTotal - appliedBefore);
        if (ironDelta > 0) {
          const first = welcome.firstRelease !== false && appliedBefore === 0;
          // Dos monedas: el importe de la caja (campo `gold` del
          // servidor, por compatibilidad) es HIERRO; sin oro
          // gratis desde v0.206 (anti-alt).
          const goldBonus = 0;
          update((s) => {
            addIron(s, ironDelta, "Caja de bienvenida de referidos");
            if (first && welcome.itemId)
              s.inventory[welcome.itemId] =
                (s.inventory[welcome.itemId] ?? 0) + 1;
            s.referralWelcomeId = welcome.id;
            s.referralWelcomeApplied = trancheTotal;
          }, { sfx: "objective" });
          setWelcomeBox({
            iron: ironDelta, goldBonus,
            itemId: first ? welcome.itemId : "",
          });
        }
        void confirmWelcomeClaimed(
          referralProfile(), welcome.id, trancheTotal,
        )
          .then(setReferrals)
          .catch(() => undefined);
      }
      const claims =
        state.claims && state.claims.length
          ? state.claims
          : state.lastClaim
            ? [state.lastClaim]
            : [];
      const applied = new Set<string>([
        ...(gameRef.current?.referralClaimIds ?? []),
        ...(gameRef.current?.referralClaimId
          ? [gameRef.current.referralClaimId]
          : []),
      ]);
      const fresh = claims.filter((c) => !applied.has(c.id));
      if (fresh.length) {
        const total = fresh.reduce((sum, c) => sum + c.amount, 0);
        update((s) => {
          // Saldo de referidos: se reclama en hierro 1:1 (los
          // saldos ya ganados conservan su valor nominal).
          addIron(s, total, "Referidos: hierro reclamado");
          s.referralClaimIds = [
            ...new Set([
              ...(s.referralClaimIds ?? []),
              ...fresh.map((c) => c.id),
            ]),
          ];
          s.referralClaimId = fresh[fresh.length - 1]?.id;
        }, { sfx: "sell" });
        showToast(
          t(settingsRef.current.lang, "refClaimedToast", {
            gold: fmt(total, settingsRef.current.lang),
          }),
        );
        for (const c of fresh) applied.add(c.id);
      }
      // Confirmar (o re-confirmar) cada reclamo ya aplicado: si
      // una confirmación se perdió, el servidor lo sigue viendo
      // sin aplicar y antes bloqueaba el siguiente reclamo.
      for (const claim of claims) {
        if (!applied.has(claim.id)) continue;
        void confirmClaimApplied(referralProfile(), claim.id)
          .then((next) => {
            // Solo refrescar si no pisa un estado más nuevo con
            // saldo pendiente ya movido a un reclamo posterior.
            setReferrals((prev) =>
              prev && prev.pending > next.pending ? prev : next,
            );
          })
          .catch(() => undefined);
      }
      return [...applied];
    },
    [referralProfile, showToast, update],
  );

  const refreshReferrals = useCallback(async () => {
    setReferralsBusy(true);
    try {
      const state = await fetchReferralState(
        referralProfile(),
        pendingRefRef.current || null,
      );
      setReferrals(state);
      setReferralsError(null);
      if (pendingRefRef.current) {
        if (state.refError === "ref_not_found") {
          showToast(t(settingsRef.current.lang, "refBadCode"));
        } else if (state.refError === "ref_self") {
          showToast(t(settingsRef.current.lang, "refSelfCode"));
        } else if (state.refError === "ref_existing_account") {
          showToast(t(settingsRef.current.lang, "refExistingAccount"));
        }
        pendingRefRef.current = "";
        clearPendingRef();
      }
      applyReferralPending(state);
    } catch (error) {
      setReferralsError(clearErrorText(lang, error));
    } finally {
      setReferralsBusy(false);
    }
  }, [applyReferralPending, referralProfile, showToast]);

  // Al confirmar sesión (y con la partida cargada): vincular
  // cuenta, aplicar código pendiente y traer el estado de
  // referidos. Una vez por cuenta; el panel refresca al abrirse.
  useEffect(() => {
    if (!authenticated || !game) return;
    const userId = currentUserId;
    if (!userId || referralsInitForRef.current === userId) return;
    referralsInitForRef.current = userId;
    void refreshReferrals();
  }, [authenticated, game, currentUserId, refreshReferrals]);

  // Inventario comerciable sincronizado (v0.289): al cargar la
  // partida (migración legacy una vez) y cada vez que cambia la
  // mochila o el equipo puesto (tienda, armería, laboratorio,
  // bienvenida, cajas, botín, entregas de comercio). Así todo
  // ítem de la mochila se puede vender sin errores.
  const tradeSyncSigRef = useRef("");
  useEffect(() => {
    if (!authenticated || !game) return;
    if (!game.ownerUserId || game.ownerUserId !== currentUserId) return;
    const counts = tradeInventoryCounts(game);
    const sig = `${currentUserId}|${JSON.stringify(counts)}`;
    if (tradeSyncSigRef.current === sig) return;
    tradeSyncSigRef.current = sig;
    // v0.314: agrupado 4 s (antes 0,4 s): varias compras o
    // entregas seguidas suben en una sola llamada; vender
    // sincroniza explícito antes de listar.
    const timer = window.setTimeout(() => {
      void syncTradeInventoryFor(game).then((ok) => {
        if (!ok && tradeSyncSigRef.current === sig) {
          // Reintento diferido: la sync de oro puede crear el
          // libro mayor justo después de cargar.
          window.setTimeout(() => {
            const g = gameRef.current;
            if (g && tradeSyncSigRef.current === sig)
              void syncTradeInventoryFor(g);
          }, 60_000);
        }
      });
    }, 4_000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated, game, currentUserId, renderTick]);

  // Reporte del hierro generado jugando (acredita el 5% a
  // quien refirió) y al abrir el panel de referidos.
  // v0.314 (menos consumo Vercel): con hierro nuevo cada
  // 5 min y sin cambios cada 15 min (antes cada minuto);
  // el panel sigue reportando al abrirse.
  useEffect(() => {
    if (!authenticated) return;
    let lastReported = -1;
    let lastReportAt = 0;
    const report = () => {
      const g = gameRef.current;
      if (!g) return;
      const total = g.goldGeneratedTotal ?? 0;
      const sinceLast = Date.now() - lastReportAt;
      if (sinceLast < (total === lastReported ? 900_000 : 300_000))
        return;
      lastReported = total;
      lastReportAt = Date.now();
      void reportGoldGenerated(
        referralProfile(),
        total,
      )
        .then((state) => {
          setReferrals(state);
          applyReferralPending(state);
        })
        .catch(() => undefined);
    };
    const timer = window.setInterval(report, 60_000);
    return () => window.clearInterval(timer);
  }, [authenticated, applyReferralPending, referralProfile]);

  useEffect(() => {
    if (sheet?.kind === "referidos" && authenticated) {
      void refreshReferrals();
      const g = gameRef.current;
      if (g) {
        void reportGoldGenerated(referralProfile(), g.goldGeneratedTotal ?? 0)
          .then(setReferrals)
          .catch(() => undefined);
      }
    }
  }, [sheet, authenticated, refreshReferrals, referralProfile]);

  const onClaimReferrals = useCallback(async () => {
    setReferralsBusy(true);
    try {
      // Hasta 3 vueltas en una sola pulsación: aplicar reclamos
      // viejos sin confirmar y volver a reclamar el saldo que
      // quedara, hasta dejarlo en cero (arreglo 2026-12-21).
      let appliedIds: string[] = [
        ...(gameRef.current?.referralClaimIds ?? []),
        ...(gameRef.current?.referralClaimId
          ? [gameRef.current.referralClaimId]
          : []),
      ];
      for (let round = 0; round < 3; round++) {
        const state = await claimReferralGold(referralProfile(), appliedIds);
        setReferrals(state);
        setReferralsError(null);
        appliedIds = applyReferralPending(state);
        if (state.pending <= 0) break;
        if (round === 2) {
          setReferralsError(
            `claim_pending_left: ${state.pending} (total ${state.totalEarned}, reclamado ${state.totalClaimed})`,
          );
          gameAudio.play("error");
        }
      }
    } catch (error) {
      setReferralsError(clearErrorText(lang, error));
      gameAudio.play("error");
    } finally {
      setReferralsBusy(false);
    }
  }, [applyReferralPending, referralProfile]);

  // Aplica a la partida las compras verificadas por el servidor
  // que aún no estén anotadas por hash (idempotencia doble: el
  // servidor guarda la compra por hash y la partida anota los
  // hashes ya sumados; el mismo pago nunca acredita dos veces).
  // Libro mayor de oro en servidor (v0.134; v0.183 fuente
  // única sin doble gasto): saldo = GGOLD en wallet + derecho
  // sin mintear - quema pendiente. Lo ganado se acredita con
  // allowance prorrateado (lo no acreditado queda pendiente,
  // no gastable, hasta acreditarse), la quema netea contra el
  // derecho sin mintear y mover GGOLD fuera recorta el saldo.
  const goldSyncBusyRef = useRef(false);
  // v0.314 (menos consumo Vercel): última sync de oro, para no
  // repetirla en cada vuelta de pestaña ni al abrir el Banco
  // si acaba de hacerse. Las acciones con dinero fuerzan.
  const lastGoldSyncAtRef = useRef(0);
  // Quema inmediata en curso (v0.186): mientras se firma y se
  // confirma, el tick se pausa y la sincronización espera, para
  // que nada cambie el saldo entre quemar y entregar.
  const burnBusyRef = useRef(false);
  const [burnBusy, setBurnBusy] = useState(false);
  const [burnPhase, setBurnPhase] = useState<
    "preparing" | "signing" | "operator"
  >("preparing");
  // v0.509: segundos visibles en el overlay de compra; la
  // ventana de tienda quedaba gris sin ninguna señal de
  // progreso y parecía colgada aunque siguiera trabajando.
  const [burnElapsed, setBurnElapsed] = useState(0);
  useEffect(() => {
    if (!burnBusy) { setBurnElapsed(0); return; }
    const started = Date.now();
    const timer = window.setInterval(
      () => setBurnElapsed(Math.floor((Date.now() - started) / 1000)),
      500,
    );
    return () => window.clearInterval(timer);
  }, [burnBusy]);
  // Confirmación de transacción en ventana emergente centrada
  // (v0.186): el llamador espera la respuesta del jugador.
  const [txConfirm, setTxConfirm] = useState<TxConfirmRequest | null>(null);
  const txConfirmResolveRef = useRef<((ok: boolean) => void) | null>(null);
  const requestTxConfirm = useCallback<RequestTxConfirm>((req) => {
    if (txConfirmResolveRef.current) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      txConfirmResolveRef.current = resolve;
      setTxConfirm(req);
    });
  }, []);
  const answerTxConfirm = useCallback((ok: boolean) => {
    const resolve = txConfirmResolveRef.current;
    txConfirmResolveRef.current = null;
    setTxConfirm(null);
    resolve?.(ok);
  }, []);
  // Devuelve el resultado del claim de Fundición de esta sync
  // (v0.210): oro nuevo aceptado, mint confirmado en cadena
  // con su hash si lo hubo, y error si el mint falló (sin
  // acreditar ni descontar el acumulado). accepted -1 =
  // no se pudo sincronizar; definitive=false = resultado
  // desconocido, el claimId se conserva para reintentar sin
  // mintear dos veces.
  const syncGoldLedger = useCallback(async (
    force = false, claimSmeltery = false, smelteryClaimId?: string,
  ): Promise<{
    accepted: number;
    mint: { amount: number; txHash: string; explorerUrl: string; queuedRemaining: number } | null;
    mintError: string | null;
    definitive: boolean;
  }> => {
    const g = gameRef.current;
    const fail = (mintError: string) => ({
      accepted: -1, mint: null, mintError, definitive: false,
    });
    if (!g || !g.ownerUserId || g.ownerUserId !== boundUserRef.current)
      return fail("no_game");
    if (goldSyncBusyRef.current) return fail("busy");
    if (burnBusyRef.current && !force) return fail("busy");
    goldSyncBusyRef.current = true;
    lastGoldSyncAtRef.current = Date.now();
    const sentEarned = g.goldPendingEarned ?? 0;
    const sentSpent = g.goldPendingSpent ?? 0;
    const sentBurnItem = g.goldPendingBurnItem ?? 0;
    const sentBurnUpgrade = g.goldPendingBurnUpgrade ?? 0;
    const sentConsumptionUpkeep = g.goldPendingConsumptionUpkeep ?? 0;
    const sentConsumptionSteal = g.goldPendingConsumptionSteal ?? 0;
    const sentSmeltery = g.goldPendingSmelteryMint ?? 0;
    const sentRestitution = g.goldPendingRestitution ?? 0;
    try {
      const result = await syncGoldBalance({
        clientBalance: displayGold(g),
        pendingEarned: sentEarned,
        pendingSpent: sentSpent,
        pendingBurnItem: sentBurnItem,
        pendingBurnUpgrade: sentBurnUpgrade,
        // Consumo automático (v0.232): el servidor lo netea o
        // lo debita del saldo del Banco vía operator.
        pendingConsumptionUpkeep: sentConsumptionUpkeep,
        pendingConsumptionSteal: sentConsumptionSteal,
        pendingRestitution: sentRestitution,
        // Sin reclamo no se reporta producción (v0.209): se
        // acumula en la partida hasta reclamar desde 1 oro.
        pendingSmelteryMint: claimSmeltery ? sentSmeltery : 0,
        smelteryClaim: claimSmeltery,
        smelteryClaimId: claimSmeltery ? smelteryClaimId : undefined,
        snapshot: {
          ...g.resources,
          activity: {
            goldEarnedLifetime: g.counters.goldEarned ?? 0,
            level: playerLevel(g),
            orcs: g.orcs.length,
            rooms: g.cells.filter(Boolean).length,
          },
          // Validación de Fundición en servidor (A4): sala,
          // nivel de jugador y orcos cualificados/trabajando.
          fundicion: (() => {
            const idx = g.cells.findIndex((r) => r?.type === "fundicion");
            const room = idx >= 0 ? g.cells[idx] : null;
            const workers = idx >= 0 ? roomOrcs(g, idx) : [];
            return {
              level: room?.level ?? 0,
              playerLevel: playerLevel(g),
              qualifiedOrcs: workers.filter(
                (o) => fundicionOrcCheck(o).ok && !o.down,
              ).length,
              workers: workers.length,
              // Estado verificable (v0.206): el servidor acota
              // la fundición por tiempo entre snapshots y
              // plausibilidad de población/salas.
              population: g.orcs.length,
              roomsBuilt: g.cells.filter(Boolean).length,
              roomLevelSum: g.cells.reduce(
                (a, r) => a + (r?.level ?? 0), 0,
              ),
            };
          })(),
        },
      });
      if (result.economy) setGoldEconomy(result.economy);
      setGoldMovements(result.movements);
      setGoldServerOffsetMs(result.serverNow - Date.now());
      update((state) => {
        // Cambios durante la petición se conservan encima del
        // saldo autoritativo.
        const earnedDuring =
          (state.goldPendingEarned ?? 0) - sentEarned;
        const spentDuring =
          (state.goldPendingSpent ?? 0) - sentSpent;
        state.resources.oro = Math.max(
          0,
          result.balance + earnedDuring - spentDuring,
        );
        // Lo ganado no acreditado por el allowance queda
        // pendiente para la siguiente sync; lo neteado contra
        // gasto (v0.350) ya se consumió y sale del pendiente.
        state.goldPendingEarned = Math.max(
          0,
          (state.goldPendingEarned ?? 0) - result.creditedEarned -
            result.nettedPendingEarned,
        );
        // Gasto que el servidor no aplicó (tope/saldo) no se
        // descarta: queda pendiente para la siguiente sync.
        state.goldPendingSpent = Math.max(
          0,
          sentSpent - result.appliedSpent + spentDuring,
        );
        state.goldPendingRestitution = Math.max(
          0,
          (state.goldPendingRestitution ?? 0) -
            result.restitutionCredited,
        );
        // Quema pendiente autoritativa del servidor (tras
        // netear contra derecho sin mintear) + lo acumulado
        // durante la petición. Del mint de Fundición solo sale
        // lo aceptado con el tope diario validado.
        const burnItemDuring = Math.max(
          0, (state.goldPendingBurnItem ?? 0) - sentBurnItem,
        );
        const burnUpgradeDuring = Math.max(
          0, (state.goldPendingBurnUpgrade ?? 0) - sentBurnUpgrade,
        );
        state.goldPendingBurnItem =
          (result.economy?.pendingBurnItem ?? 0) + burnItemDuring;
        state.goldPendingBurnUpgrade =
          (result.economy?.pendingBurnUpgrade ?? 0) + burnUpgradeDuring;
        // Saldo único del Banco (v0.232) en el campo espejo.
        // v0.278: un solo número visible en todo el juego — el
        // del Banco en cadena más lo ganado/gastado durante la
        // petición; el saldo jugable se iguala a ese mismo
        // número para que HUD, tienda y Banco nunca difieran.
        const bankBal = result.bankBalance ??
          result.economy?.bankBalance ?? result.ggoldBalance ??
          result.economy?.ggoldBalance;
        // Componentes conocidos del servidor (v0.313).
        state.goldStartCreditKnown = result.startCreditAvailable;
        state.goldEarnedUncreditedKnown = result.earnedUncredited;
        if (typeof bankBal === "number") {
          // Saldo único completo (v0.313): Banco en cadena +
          // oro inicial disponible + ganado acreditado aún
          // sin entrar al Banco + ganado pendiente de
          // acreditar - gastado pendiente - quema/consumo
          // pendiente de liquidar. Antes solo era cadena +
          // pendiente neto: lo acreditado en fracciones por
          // allowance (1,25/h) salía del pendiente y no
          // entraba al Banco hasta juntar 1 entero, así que
          // la cifra bajaba sola en cada sync (cuenta nueva:
          // +3 de objetivo -> 2,63 -> 2,57 sin gastar) y el
          // oro inicial no se veía nunca.
          const pendingBurn =
            (state.goldPendingBurnItem ?? 0) +
            (state.goldPendingBurnUpgrade ?? 0);
          const unified = Math.max(0, bankBal +
            result.startCreditAvailable +
            result.earnedUncredited +
            (state.goldPendingEarned ?? 0) -
            (state.goldPendingSpent ?? 0) -
            pendingBurn);
          state.ggoldBalance = unified;
          state.resources.oro = unified;
        }
        // Consumo liquidado en esta sync: sale de la cola
        // local (upkeep primero) y nunca supera la quema
        // pendiente que queda tras el neteo.
        let settled = result.consumptionSettled;
        const upkeepLeft = Math.max(
          0, (state.goldPendingConsumptionUpkeep ?? 0) -
            Math.min(settled, sentConsumptionUpkeep),
        );
        settled = Math.max(0, settled - sentConsumptionUpkeep);
        const stealLeft = Math.max(
          0, (state.goldPendingConsumptionSteal ?? 0) -
            Math.min(settled, sentConsumptionSteal),
        );
        const burnLeft = state.goldPendingBurnItem +
          state.goldPendingBurnUpgrade;
        const consumptionLeft = upkeepLeft + stealLeft;
        if (consumptionLeft > burnLeft && consumptionLeft > 0) {
          const scale = burnLeft / consumptionLeft;
          state.goldPendingConsumptionUpkeep = upkeepLeft * scale;
          state.goldPendingConsumptionSteal = stealLeft * scale;
        } else {
          state.goldPendingConsumptionUpkeep = upkeepLeft;
          state.goldPendingConsumptionSteal = stealLeft;
        }
        state.goldPendingSmelteryMint = Math.max(
          0,
          (state.goldPendingSmelteryMint ?? 0) -
            result.acceptedSmelteryMint,
        );
        if (result.economy?.migrationEntitlement != null)
          state.goldMigrationEntitlement =
            result.economy.migrationEntitlement;
        state.goldLedgerSynced = true;
        for (const [resource, cap] of Object.entries(result.clamp)) {
          const key = resource as Resource;
          if (state.resources[key] > cap) {
            if (key === "hierro") {
              addIron(state, cap - state.resources[key],
                "Ajuste de saldo (tope del servidor)");
            } else {
              state.resources[key] = cap;
            }
          }
        }
      });
      return {
        accepted: result.acceptedSmelteryMint,
        mint: result.smelteryMint,
        mintError: result.smelteryMintError,
        definitive: true,
      };
    } catch (error) {
      // Sin servidor no se toca el saldo local: se reintenta en
      // la siguiente sincronización y lo pendiente se conserva.
      // En un claim el error se muestra tal cual (p. ej.
      // mint_not_configured si falta la clave del operator).
      return fail(clearErrorText(lang, error));
    } finally {
      goldSyncBusyRef.current = false;
    }
  }, [update]);

  // Reclamar el oro de la Fundición (v0.209 mínimo 1 oro;
  // v0.210 mint real): al reclamar el servidor valida con sus
  // topes, firma mintSmeltery con la clave del operator,
  // espera confirmación y devuelve el hash; solo entonces se
  // acredita. Si el mint falla, el acumulado no se descuenta.
  const [claimSmelteryBusy, setClaimSmelteryBusy] = useState(false);
  const claimSmeltery = useCallback(async () => {
    const lang = settingsRef.current.lang;
    const g = gameRef.current;
    if (!g || claimSmelteryBusy) return;
    // Reclamar también mintea la cola ya aceptada sin mintear
    // de reclamos anteriores (v0.210): con cola pendiente se
    // puede reclamar aunque lo acumulado nuevo sea < 1.
    const queued = goldEconomyRef.current?.pendingSmelteryMint ?? 0;
    if (!fundicionClaimable(g) && !(queued > 0)) {
      showToast(t(lang, "fundicionClaimHint", { min: FUNDICION_CLAIM_MIN }));
      gameAudio.play("error");
      return;
    }
    // Id idempotente persistente: si la respuesta se pierde o
    // el mint queda sin confirmar, reintentar con el mismo id
    // finaliza ese mint, nunca mintea dos veces.
    const CLAIM_ID_KEY =
      `ghorzun-smeltery-claim-id:${currentWalletAddress() ?? "local"}`;
    let claimId = "";
    try {
      claimId = window.localStorage.getItem(CLAIM_ID_KEY) ?? "";
      if (!/^[a-zA-Z0-9-]{8,64}$/.test(claimId)) {
        claimId = typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `claim-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
        window.localStorage.setItem(CLAIM_ID_KEY, claimId);
      }
    } catch {
      claimId = `claim-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
    }
    const clearClaimId = () => {
      try {
        window.localStorage.removeItem(CLAIM_ID_KEY);
      } catch {
        // Sin almacenamiento: el servidor deduplica por id.
      }
    };
    setClaimSmelteryBusy(true);
    try {
      for (let i = 0; i < 150 && goldSyncBusyRef.current; i++)
        await new Promise((r) => window.setTimeout(r, 200));
      // v0.473: si el mint deja resto en cola (tope de una
      // vía), se sigue reclamando solo con id nuevo hasta
      // vaciarlo (máx. 3 mints por toque).
      let result = await syncGoldLedger(true, true, claimId);
      let mintedTotal = 0;
      for (let attempt = 0; attempt < 3 && result.mint; attempt++) {
        clearClaimId();
        mintedTotal += result.mint.amount;
        const mintAmount = result.mint.amount;
        update((s) => {
          recordGoldJournal(s, mintAmount, "smeltery");
        });
        if (!(result.mint.queuedRemaining > 0) || attempt === 2) break;
        claimId = typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `claim-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
        try {
          window.localStorage.setItem(CLAIM_ID_KEY, claimId);
        } catch { /* el servidor deduplica por id */ }
        result = await syncGoldLedger(true, true, claimId);
      }
      if (mintedTotal > 0) {
        showToast(t(lang, "fundicionClaimDone", {
          n: mintedTotal.toFixed(2),
        }));
        gameAudio.play("objective");
      } else if (result.mintError) {
        // Error definitivo del servidor (reserva devuelta): el
        // oro sigue acumulado y el próximo claim usa id nuevo.
        // Sin respuesta definitiva se conserva el id.
        if (result.definitive) clearClaimId();
        showToast(t(lang, "fundicionClaimFailed", {
          error: clearErrorText(lang, new Error(result.mintError)),
        }));
        gameAudio.play("error");
      } else if (result.accepted === 0) {
        clearClaimId();
        showToast(t(lang, "fundicionClaimWait"));
        gameAudio.play("error");
      } else {
        showToast(t(lang, "fundicionClaimFailed", {
          error: lang === "es"
            ? "No se pudo sincronizar con el servidor. Inténtalo de nuevo."
            : "Could not sync with the server. Try again.",
        }));
        gameAudio.play("error");
      }
    } finally {
      setClaimSmelteryBusy(false);
    }
  }, [claimSmelteryBusy, showToast, syncGoldLedger, update]);

  // Comprar gasta el oro DE UNA VEZ (v0.232 Banco activo):
  // al confirmar se firma spendGold por la parte del precio
  // que respalda el saldo único del Banco (tienda hasta 5
  // ítems, mejoras/nivel 5, premium) y el ítem o la mejora
  // solo se entrega si el gasto se confirma en cadena. Si el
  // usuario rechaza o la tx falla, no se cobra ni se entrega
  // nada. El resto del precio, cubierto por derecho sin
  // acreditar (oro inicial/ganado/Fundición), netea contra
  // ese derecho al sincronizar. El gasto pendiente anterior
  // se liquida una vez con su botón en el Banco.
  const spendWithBurn = useCallback(
    async (
      kind: "item" | "upgrade",
      price: number,
      action: (
        s: GameState,
        paidOnChain: number,
      ) => { ok: boolean; msg: string },
      opts?: {
        burstCell?: number;
        burstKind?: "build" | "upgrade" | "demolish";
        sfx?: SfxKind;
        /** Título de la ventana emergente de confirmación. */
        confirmTitle?: string;
        /** La tienda ya confirmó en su ventana con cantidad. */
        skipConfirm?: boolean;
        /** Importe on-chain mostrado al confirmar (tienda):
         *  si la intención quema más, se reconfirma. */
        shownOnChain?: number;
        /** Descriptor serializable de entrega (v0.206): la
         *  intención del servidor lo guarda para recuperar la
         *  compra si el juego se cierra tras quemar. */
        descriptor: BurnDescriptor;
      },
    ): Promise<boolean> => {
      const lang = settingsRef.current.lang;
      if (!(price > 0)) {
        update((s) => action(s, 0), opts);
        return true;
      }
      if (burnBusyRef.current) {
        showToast(t(lang, "burnBusy"));
        gameAudio.play("error");
        return false;
      }
      const wallet = boundUserRef.current;
      if (!wallet) {
        showToast(t(lang, "burnNoWallet"));
        gameAudio.play("error");
        return false;
      }
      burnBusyRef.current = true;
      setBurnBusy(true);
      setBurnPhase("preparing");
      try {
        // Saldo coherente antes de quemar: espera la sync en
        // curso y sincroniza (el tick ya está pausado).
        // v0.509: esperar la sync en curso como mucho ~8 s y
        // saltar la forzada si hubo una hace <45 s (la
        // intención del servidor lee el saldo real del Banco
        // igual). Antes: hasta 30 s esperando + sync de hasta
        // 30 s antes siquiera de emitir la intención.
        for (let i = 0; i < 40 && goldSyncBusyRef.current; i++)
          await new Promise((r) => window.setTimeout(r, 200));
        if (Date.now() - lastGoldSyncAtRef.current > 45_000)
          await syncGoldLedger(true);
        const g = gameRef.current;
        if (!g) return false;
        // Validación previa en un clon: si la compra no se
        // puede hacer, no se firma nada.
        const dry = action(structuredClone(g), price);
        if (!dry.ok) {
          showToast(engineText(lang, dry.msg));
          gameAudio.play("error");
          return false;
        }
        // Saldo del Banco: lectura del cliente y espejo de
        // la sync recién hecha; la mayor de las dos es solo
        // una pista. Quien decide cuánto se firma es el
        // servidor con su lectura real en cadena (v0.257):
        // el oro vive en el Banco, no en el ledger off-chain,
        // y una lectura local en 0 ya no deja el gasto sin
        // cobertura.
        let ggold = Math.max(0, g.ggoldBalance ?? 0);
        try {
          // v0.509: pista acotada a 6 s; la lectura RPC con
          // reintentos podía tardar decenas de segundos y la
          // compra ni llegaba a la intención.
          const hint = await Promise.race([
            fetchBankBalance(wallet),
            new Promise<null>((r) => window.setTimeout(() => r(null), 6_000)),
          ]);
          ggold = Math.max(ggold, hint ?? 0);
        } catch {
          // Sin lectura local se sigue con el espejo: el
          // servidor lee el saldo real al emitir la intención.
        }
        const hintOnChain = Math.min(price, ggold);
        // Intención de quema del servidor ANTES de confirmar
        // y firmar (v0.206 + v0.257): cubre el gasto con el
        // saldo real del Banco (spendGold ítem/mejora/
        // premium según el descriptor) y devuelve la parte
        // exacta a firmar. Si no se puede emitir, no se
        // firma ni se entrega nada, con error en lenguaje
        // claro. Con intención, cerrar tras quemar ya no
        // pierde la compra: queda reclamable al volver.
        const descriptor = opts?.descriptor;
        if (!descriptor) return false;
        let intent;
        try {
          intent = await createBurnIntent({
            kind: kind === "item" ? "burnItem" : "burnUpgrade",
            amount: price,
            onChainAmount: hintOnChain,
            descriptor,
          });
        } catch (error) {
          showToast(burnErrorText(lang, error));
          gameAudio.play("error");
          return false;
        }
        let onChain = Math.min(price, Math.max(0, intent.onChainAmount));
        if (typeof intent.bankBalance === "number")
          ggold = intent.bankBalance;
        // Tope 1 solo clic (v0.508, orden del usuario): al
        // llegar al tope de la autorización debe volver a
        // pedir una firma para aumentar el tope, no fallar ni
        // caer a firmar cada gasto con la wallet. Se firma el
        // tope elegido por el jugador (v0.519: 1.000, 2.000,
        // 5.000 o 10.000) y la compra sigue sola con 1 solo
        // clic; si no firma, el gasto firma con su wallet.
        const raiseOneClickCap = async (
          allowanceLeft: number,
        ): Promise<boolean> => {
          const cap = chosenOneClickCap();
          const ok = await requestTxConfirm({
            title: t(lang, "oneClickTopUpTitle"),
            confirmLabel: t(lang, "oneClickTopUpBtn"),
            confirmColor: "#38b764",
            lines: [{
              label: t(lang, "txWhatSign"),
              value: t(lang, "oneClickTopUpLine", {
                n: fmtGoldAmount(Math.max(0, allowanceLeft), lang),
                cap: fmtGoldAmount(cap, lang),
              }),
            }],
          });
          if (!ok) return false;
          showToast(t(lang, "oneClickSignAuth"));
          const hash = await setSpendAllowanceOnChain(cap);
          await waitForReceipt(hash);
          await setOneClickEnabled(true);
          showToast(t(lang, "oneClickTopUpDone", {
            cap: fmtGoldAmount(cap, lang),
          }));
          return true;
        };
        if (!intent.oneClick && intent.oneClickEnabled &&
            onChain > 0.000001 &&
            typeof intent.oneClickAllowance === "number" &&
            intent.oneClickAllowance + 0.001 < onChain) {
          let raised = false;
          try {
            raised = await raiseOneClickCap(intent.oneClickAllowance);
          } catch {
            showToast(t(lang, "oneClickFailed"));
            gameAudio.play("error");
          }
          if (raised) {
            // Intención nueva ya con el tope subido: nace de
            // 1 solo clic y el operador firma el gasto.
            await cancelBurnIntent(intent.id);
            try {
              intent = await createBurnIntent({
                kind: kind === "item" ? "burnItem" : "burnUpgrade",
                amount: price,
                onChainAmount: hintOnChain,
                descriptor,
              });
            } catch (error) {
              showToast(burnErrorText(lang, error));
              gameAudio.play("error");
              return false;
            }
            onChain = Math.min(
              price, Math.max(0, intent.onChainAmount));
            if (typeof intent.bankBalance === "number")
              ggold = intent.bankBalance;
          }
        }
        // Ventana emergente centrada de confirmación (v0.186):
        // qué se firma, coste exacto y saldos resultantes, sin
        // subir ni hacer scroll. Cancelar borra la intención
        // y no cobra nada.
        // v0.473: con resto diferido por el tope diario se
        // confirma también desde la tienda: se firma menos
        // hoy y el resto queda pendiente en el Banco.
        if (!opts?.skipConfirm || intent.deferredBurn > 0.000001 ||
            (opts.shownOnChain !== undefined &&
              onChain > opts.shownOnChain + 0.000001)) {
          const remainder = price - onChain;
          const netted = Math.max(0, remainder - intent.deferredBurn);
          const ok = await requestTxConfirm({
            title: opts?.confirmTitle ?? t(lang, "txConfirmBtn"),
            confirmColor: "#e04a5a",
            lines: [
              {
                label: t(lang, "txWhatSign"),
                value: onChain > 0.000001
                  ? intent.oneClick
                    ? t(lang, "txOneClickLine", {
                        n: fmtGoldAmount(onChain, lang),
                      })
                    : t(lang, "txBurnSignLine", {
                        fn: "spendGold",
                        n: fmtGoldAmount(onChain, lang),
                      })
                  : t(lang, "txNoSignLine"),
              },
              {
                label: t(lang, "txCost"),
                value: `${fmtGoldAmount(price, lang)} ${t(lang, "txGoldUnit")}`,
                color: "#ffcd75",
              },
              ...(netted > 0.000001
                ? [{
                    label: t(lang, "txNettedLine"),
                    value: `${fmtGoldAmount(netted, lang)} ${t(lang, "txGoldUnit")}`,
                  }]
                : []),
              ...(intent.deferredBurn > 0.000001
                ? [{
                    label: t(lang, "txDeferredLine"),
                    value: `${fmtGoldAmount(intent.deferredBurn, lang)} ${t(lang, "txGoldUnit")}`,
                    color: "#ffcd75",
                  }]
                : []),
              {
                label: t(lang, "txBalanceAfter"),
                value: `${fmtGoldAmount(Math.max(displayGold(g), ggold) - price, lang)} ${t(lang, "txGoldUnit")}`,
              },
            ],
          });
          if (!ok) {
            await cancelBurnIntent(intent.id);
            return false;
          }
        }
        savePendingBurnDelivery({
          intentId: intent.id,
          descriptor,
          kind: intent.kind,
          amount: price,
          onChainAmount: onChain,
          wallet,
          createdAt: Date.now(),
        });
        if (onChain > 0.000001) {
          setBurnPhase(intent.oneClick ? "operator" : "signing");
          showToast(intent.oneClick
            ? t(lang, "oneClickSigning", { n: fmt(onChain, lang) })
            : t(lang, "burnSigning", { n: fmt(onChain, lang) }));
          let hash: string;
          try {
            const category = descriptor.type === "buyItem"
              ? BANK_SPEND_CATEGORY.item
              : descriptor.type === "build" ||
                  descriptor.type === "floorBreak" ||
                  descriptor.type === "upgrade"
                ? BANK_SPEND_CATEGORY.upgrade
                : BANK_SPEND_CATEGORY.premium;
            // 1 solo clic (v0.494 + v0.506): con autorización
            // onchain el operador firma spendGoldFor y NUNCA
            // se cae a firmar con la wallet (captura del
            // usuario: 1 solo clic ON, 2.000 autorizados, y la
            // wallet seguía pidiendo confirmación por gasto
            // porque el fallo del operador se tragaba en
            // silencio). Si el operador falla sin emitir, se
            // avisa en lenguaje claro y no se cobra nada; si
            // la tx ya salió, la intención queda en vuelo y
            // se recupera al volver, sin doble cobro.
            hash = "";
            if (intent.oneClick) {
              try {
                hash = await operatorBurnIntent(intent.id);
              } catch (operatorError) {
                // v0.509: si la respuesta se pierde o tarda
                // (timeout/mint_pending), la tx puede estar ya
                // emitida o confirmada en el servidor: se
                // sondea la intención hasta ~45 s y, con hash,
                // se sigue esperando su recibo abajo en vez de
                // abandonar la compra sin confirmar.
                let server;
                for (let attempt = 0; attempt < 15; attempt++) {
                  server = (await fetchBurnIntents().catch(() => []))
                    .find((i) => i.id === intent.id);
                  if (server?.txHash) break;
                  if (!/timeout|mint_pending|network_error/i.test(
                      operatorError instanceof Error
                        ? operatorError.message
                        : String(operatorError))) break;
                  await new Promise((r) =>
                    window.setTimeout(r, 3_000));
                }
                if (server?.txHash) {
                  hash = server.txHash;
                } else if (/one_click_allowance/i.test(
                    operatorError instanceof Error
                      ? operatorError.message
                      : String(operatorError))) {
                  // Tope alcanzado entre emitir y firmar
                  // (v0.508): se pide la firma para aumentar
                  // el tope y se reintenta esta misma compra
                  // con 1 solo clic, sin cobrar dos veces (la
                  // intención no tiene tx todavía).
                  const left = typeof intent.oneClickAllowance ===
                      "number"
                    ? intent.oneClickAllowance : 0;
                  if (!await raiseOneClickCap(left))
                    throw operatorError;
                  hash = await operatorBurnIntent(intent.id);
                } else {
                  throw operatorError;
                }
              }
            }
            if (!hash) {
              hash = await burnGoldOnChain(kind, onChain, wallet, {
                category,
                itemCount: descriptor.type === "buyItem"
                  ? Math.min(5, Math.max(1, descriptor.qty))
                  : 1,
                refId: intent.id,
              });
            }
            savePendingBurnDelivery({
              intentId: intent.id,
              descriptor,
              kind: intent.kind,
              amount: price,
              onChainAmount: onChain,
              wallet,
              createdAt: intent.createdAt || Date.now(),
              txHash: hash,
            });
            await waitForReceipt(hash, 75_000);
          } catch (error) {
            const message =
              error instanceof Error ? error.message : String(error);
            if (message.startsWith("tx_pending_timeout")) {
              // La quema puede confirmar igual: la intención
              // queda pendiente y se recupera al volver.
              showToast(burnErrorText(lang, error));
              gameAudio.play("error");
              return false;
            }
            await cancelBurnIntent(intent.id);
            clearPendingBurnDelivery(intent.id);
            showToast(burnErrorText(lang, error));
            gameAudio.play("error");
            return false;
          }
          // Quema confirmada: registrarla contra la intención.
          // Si el registro falla, la recuperación lo reintenta;
          // la entrega ya no depende de esa respuesta.
          try {
            const economy = await verifyEconomyTx(hash, {
              intentId: intent.id,
            });
            if (economy) setGoldEconomy(economy);
          } catch {
            savePendingBurnVerify(hash);
          }
        }
        // Claim ANTES de entregar (v0.220): la intención se
        // reclama en el servidor y solo si eso confirma se
        // entrega. Si el claim falla, no se entrega ni se
        // limpia la entrega pendiente: la recuperación lo
        // reintenta y nunca hay doble entrega por expulsar el
        // id aplicado de la lista local.
        const dryAgain = action(structuredClone(gameRef.current ?? g), onChain);
        if (!dryAgain.ok) {
          showToast(engineText(lang, dryAgain.msg));
          gameAudio.play("error");
          return false;
        }
        try {
          await claimBurnIntent(intent.id);
        } catch (error) {
          showToast(burnErrorText(lang, error));
          gameAudio.play("error");
          return false;
        }
        update((s) => {
          const result = action(s, onChain);
          if (result.ok) {
            s.appliedBurnIntentIds = [
              ...new Set([...(s.appliedBurnIntentIds ?? []), intent.id]),
            ].slice(-500);
          }
          return result;
        }, opts);
        clearPendingBurnDelivery(intent.id);
        void syncGoldLedger(true);
        return true;
      } finally {
        burnBusyRef.current = false;
        setBurnBusy(false);
      }
    },
    [requestTxConfirm, showToast, syncGoldLedger, update],
  );

  // Recuperación de quema (v0.206): intenciones emitidas por
  // el servidor que quedaron quemadas sin entregar (cierre tras
  // firmar/confirmar) se entregan una sola vez al volver. La
  // partida marca el id aplicado en la misma actualización.
  const recoverBurnIntents = useCallback(async () => {
    const g = gameRef.current;
    const wallet = boundUserRef.current;
    if (!g || !wallet || g.ownerUserId !== wallet) return;
    let serverIntents: Awaited<ReturnType<typeof fetchBurnIntents>> = [];
    try {
      serverIntents = await fetchBurnIntents();
    } catch {
      return;
    }
    const local = new Map(
      loadPendingBurnDeliveries()
        .filter((p) => p.wallet === wallet)
        .map((p) => [p.intentId, p]),
    );
    const deliver = (
      descriptor: BurnDescriptor,
      paidOnChain: number,
      intentId: string,
      paidTotal: number,
    ): boolean => {
      let ok = false;
      update((state) => {
        if ((state.appliedBurnIntentIds ?? []).includes(intentId)) {
          ok = true;
          return { ok: true, msg: "" };
        }
        const now = Date.now();
        const result = (() => {
          switch (descriptor.type) {
            case "build": {
              // v0.242: la entrega recuperada inicia la excavación
              // con los dos mejores excavadores libres, no construye
              // instantáneo saltándose el tiempo. v0.256: primero
              // los disponibles sin trabajo; si no hay, cualquier
              // orco capaz (ya está pagado, no se pierde).
              const idleDiggers = availableDiggers(state, now);
              const diggers = (idleDiggers.length > 0 ? idleDiggers : state.orcs
                .filter((o) => !o.down && !o.medical && o.digCell == null && o.expeditionId == null && !orcOnBreak(o) && !orcSleeping(o) && !orcMothering(o))
                .sort((a, b) => digPowerPerMin(b) - digPowerPerMin(a)))
                .slice(0, 2)
                .map((o) => o.id);
              return startDig(
                state, descriptor.cell,
                descriptor.roomType as RoomType, diggers, now, paidOnChain,
              );
            }
            case "templeBlessing":
              return templeBlessing(state, paidOnChain);
            case "renamePlayer":
              // Ya pagado: aplica el nombre sin cobrar otra vez.
              return renamePlayer(state, descriptor.name, now, paidOnChain);
            case "accelerateDig":
              // Ya pagado: completa sin cobrar otra vez (v0.256).
              return accelerateDig(state, descriptor.cell, now, paidOnChain, paidTotal);
            case "upgrade":
              return upgradeRoom(state, descriptor.cell, paidOnChain);
            case "floorBreak": {
              // Ya pagado (v0.398): rompe el piso con los orcos
              // elegidos si siguen libres; si no, los mejores
              // libres, y si nadie está libre se saca a los
              // capaces de su puesto. Antes los elegidos podían
              // estar ya asignados, la entrega fallaba tras el
              // claim y el piso quedaba sin picar con el gasto
              // cobrado («ya está pagado o en curso»).
              const free = availableDiggers(state, now);
              const freeIds = new Set(free.map((o) => o.id));
              const chosenFree = descriptor.orcIds.filter((id) =>
                freeIds.has(id));
              if (chosenFree.length > 0)
                return startFloorBreak(state, descriptor.floor,
                  chosenFree, now, paidOnChain, { alreadyPaid: true });
              if (free.length > 0)
                return startFloorBreak(state, descriptor.floor,
                  free.slice(0, 2).map((o) => o.id), now, paidOnChain,
                  { alreadyPaid: true });
              const capable = state.orcs
                .filter((o) => !o.down && !o.medical &&
                  o.digCell == null && o.floorBreakFloor == null &&
                  o.expeditionId == null && !orcMothering(o))
                .sort((a, b) => digPowerPerMin(b) - digPowerPerMin(a))
                .slice(0, 2)
                .map((o) => o.id);
              return startFloorBreak(state, descriptor.floor, capable,
                now, paidOnChain,
                { alreadyPaid: true, allowAssigned: true });
            }
            case "rerollCandidates":
              return rerollCandidates(state, now, paidOnChain);
            case "reviveGold":
              return reviveWithGold(state, descriptor.orcId, now, paidOnChain);
            case "finishTrain":
              return finishTrainingWithGold(
                state, descriptor.orcId, now, paidOnChain,
              );
            case "buyItem":
              return buyItem(
                state, descriptor.itemId, paidOnChain, descriptor.qty,
              );
            case "rerollMissions":
              return rerollMissions(
                state, descriptor.period, now, paidOnChain,
              );
            case "trade":
              // Comercio se liquida en /api/social contra la
              // quema; aquí no se entrega nada local.
              return { ok: false, msg: "trade" };
          }
        })();
        if (result.ok) {
          state.appliedBurnIntentIds = [
            ...new Set([...(state.appliedBurnIntentIds ?? []), intentId]),
          ].slice(-500);
          ok = true;
        }
        return result;
      }, { sfx: "objective" });
      return ok;
    };
    for (const intent of serverIntents) {
      const applied =
        (gameRef.current?.appliedBurnIntentIds ?? []).includes(intent.id);
      if (applied) {
        await claimBurnIntent(intent.id).catch(() => undefined);
        clearPendingBurnDelivery(intent.id);
        continue;
      }
      let status = intent.status;
      if (status === "issued") {
        // ¿Se firmó y se cerró antes de guardar el hash? Se
        // busca la quema en el historial de cadena y se
        // verifica contra la intención. v0.399: se prueban
        // TODAS las tx candidatas (hash local primero), no
        // solo la primera que casa por tipo/importe: con dos
        // quemas de 10 de oro (romper piso cobrado dos veces
        // antes de v0.397) la primera era la de la otra
        // intención, la verificación fallaba por refId y la
        // recuperación abandonaba la intención en cada
        // intento, dejando el piso pagado sin romper.
        const candidates: string[] = [];
        const localHash = local.get(intent.id)?.txHash;
        if (localHash) candidates.push(localHash);
        try {
          const txs = await fetchBankTransactions(wallet);
          // Acelerar quema como premium (v0.256): las
          // intenciones viejas burnUpgrade de acelerar se
          // pagaron con gasto_premium y deben encontrarse.
          const wantedKinds = intent.descriptor.type === "accelerateDig"
            ? ["gasto_premium", "gasto_mejora"]
            : intent.kind === "burnItem"
              ? ["gasto_item", "gasto_premium"] : ["gasto_mejora"];
          for (const tx of txs) {
            if (wantedKinds.includes(tx.kind) &&
                Math.abs(tx.gold - intent.onChainAmount) < 0.011 &&
                tx.at >= intent.createdAt - 5 * 60_000 &&
                !candidates.includes(tx.txHash))
              candidates.push(tx.txHash);
            if (candidates.length >= 6) break;
          }
        } catch {
          // Sin historial se prueba al menos el hash local.
        }
        for (const hash of candidates) {
          try {
            const economy = await verifyEconomyTx(hash, {
              intentId: intent.id,
            });
            if (economy) setGoldEconomy(economy);
            // No asumir burned (v0.220): el estado manda el
            // servidor tras verificar contra ESTA intención.
            const fresh = await fetchBurnIntents().catch(() => []);
            status = fresh.find((i) => i.id === intent.id)?.status ??
              status;
            if (status === "burned" || status === "claimed") break;
          } catch {
            // Esa tx no es la de esta intención (refId de
            // otra): se prueba la siguiente candidata.
          }
        }
      }
      if (status === "burned" || status === "no_burn_required" ||
          // Reclamado sin entregar (v0.399, romper piso): el
          // claim ya confirmó y la entrega local falló; se
          // entrega ahora sin cobrar otra vez (el claim es
          // idempotente y el id aplicado evita duplicar).
          status === "claimed") {
        // Claim antes de entregar (v0.220): si el servidor no
        // confirma el reclamo, no se entrega nada esta vez.
        try {
          await claimBurnIntent(intent.id);
        } catch {
          continue;
        }
        if (deliver(intent.descriptor, intent.onChainAmount, intent.id, intent.amount)) {
          showToast(t(settingsRef.current.lang, "burnRecovered"));
          clearPendingBurnDelivery(intent.id);
          void syncGoldLedger(true);
        }
      }
    }
  }, [showToast, syncGoldLedger, update]);

  const applyGoldPurchases = useCallback(
    (purchases: GoldPurchase[]): GoldPurchase[] => {
      const g = gameRef.current;
      if (!g || !g.ownerUserId || g.ownerUserId !== boundUserRef.current)
        return purchases;
      const appliedHashes = new Set(
        (g.goldPurchaseTxHashes ?? []).map((h) => h.toLowerCase()),
      );
      const fresh = purchases.filter(
        (purchase) => !appliedHashes.has(purchase.txHash.toLowerCase()),
      );
      if (fresh.length) {
        const total = fresh.reduce((sum, purchase) => sum + purchase.gold, 0);
        update((state) => {
          // v0.134: el oro comprado lo suma el servidor a su
          // libro mayor y llega con syncGoldLedger; sumarlo
          // aquí también lo duplicaría. Solo se anota el hash.
          state.goldPurchaseTxHashes = [
            ...new Set([
              ...(state.goldPurchaseTxHashes ?? []),
              ...fresh.map((purchase) => purchase.txHash.toLowerCase()),
            ]),
          ];
        }, { sfx: "objective" });
        showToast(
          t(settingsRef.current.lang, "buyGoldCreditedToast", { gold: total }),
        );
        void syncGoldLedger();
        for (const purchase of fresh)
          appliedHashes.add(purchase.txHash.toLowerCase());
      }
      // Confirmar (o re-confirmar) al servidor las ya aplicadas.
      const next = purchases.map((purchase) =>
        appliedHashes.has(purchase.txHash.toLowerCase())
          ? { ...purchase, applied: true }
          : purchase,
      );
      for (const purchase of purchases) {
        if (purchase.applied) continue;
        if (!appliedHashes.has(purchase.txHash.toLowerCase())) continue;
        clearPendingGoldPurchase(purchase.txHash);
        void confirmGoldApplied(purchase.txHash).catch(() => undefined);
      }
      setGoldPurchases(next);
      return next;
    },
    [showToast, syncGoldLedger, update],
  );

  const refreshGoldHistory = useCallback(async () => {
    setGoldHistoryBusy(true);
    try {
      // Pago firmado sin acreditar (cerró el juego tras firmar):
      // se verifica ahora; el servidor decide, nunca el cliente.
      const pending = loadPendingGoldPurchase();
      if (pending) {
        try {
          const purchase = await verifyGoldPurchase(
            pending.txHash,
            pending.packageId,
          );
          applyGoldPurchases([purchase]);
        } catch {
          // Sigue pendiente: el historial y el panel lo muestran
          // con su hash para reintentar; no se acredita nada.
        }
      }
      const history = await fetchGoldHistory();
      if (history.economy) setGoldEconomy(history.economy);
      setGoldMovements(history.movements);
      setGoldLedger(history.ledger);
      update((state) => {
        state.goldStartCreditKnown = history.startCreditAvailable;
        state.goldEarnedUncreditedKnown = history.earnedUncredited;
      });
      setGoldServerOffsetMs(history.serverNow - Date.now());
      setGoldHistoryError(null);
      applyGoldPurchases(history.purchases);
    } catch (error) {
      setGoldHistoryError(clearErrorText(lang, error));
    } finally {
      setGoldHistoryBusy(false);
    }
  }, [applyGoldPurchases, update]);

  // Al entrar (partida cargada): historial de compras y crédito
  // de cualquier compra verificada sin aplicar, una vez por cuenta.
  useEffect(() => {
    if (!authenticated || !game) return;
    const userId = currentUserId;
    if (!userId || goldInitForRef.current === userId) return;
    goldInitForRef.current = userId;
    void refreshGoldHistory();
    void syncGoldLedger();
    void recoverBurnIntents();
    // Quemar de una vez (v0.186): registrar en el servidor las
    // quemas ya confirmadas cuyo registro falló al comprar.
    for (const hash of loadPendingBurnVerifies()) {
      // v0.398: verificar CONTRA su intención si la entrega
      // pendiente la conoce; sin intentId la quema quedaba
      // registrada huérfana y la recuperación la rechazaba
      // por no coincidir con la intención pagada.
      const pendingIntent = loadPendingBurnDeliveries()
        .find((p) => p.txHash === hash && p.wallet === userId);
      void verifyEconomyTx(hash,
        pendingIntent ? { intentId: pendingIntent.intentId } : undefined)
        .then((economy) => {
          clearPendingBurnVerify(hash);
          if (economy) setGoldEconomy(economy);
        })
        .catch(() => undefined);
    }
  }, [authenticated, game, currentUserId, refreshGoldHistory, syncGoldLedger, recoverBurnIntents]);

  // Sincronización periódica del libro mayor y al volver a la
  // pestaña: lo ganado/gastado no se acumula.
  // v0.314 (menos consumo Vercel): con pendientes cada 2 min
  // y sin pendientes cada 5 min (antes 1/2 min); al volver a
  // la pestaña solo si la última sync tiene más de 1 min.
  // Comprar/vender/reclamar fuerzan su propia sync al momento.
  useEffect(() => {
    if (!authenticated) return;
    const id = window.setInterval(() => {
      const g = gameRef.current;
      const hasPending = !!g && (
        (g.goldPendingEarned ?? 0) > 0.001 ||
        (g.goldPendingSpent ?? 0) > 0.001 ||
        (g.goldPendingBurnItem ?? 0) > 0.001 ||
        (g.goldPendingBurnUpgrade ?? 0) > 0.001 ||
        (g.goldPendingConsumptionUpkeep ?? 0) > 0.001 ||
        (g.goldPendingConsumptionSteal ?? 0) > 0.001
      );
      const sinceLast = Date.now() - lastGoldSyncAtRef.current;
      if (sinceLast >= (hasPending ? 120_000 : 300_000))
        void syncGoldLedger();
      // Pago quemado sin entregar (v0.256): reintento de
      // recuperación cada minuto, sin cobrar otra vez.
      if (loadPendingBurnDeliveries().length > 0)
        void recoverBurnIntents();
    }, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible" &&
          Date.now() - lastGoldSyncAtRef.current >= 60_000)
        void syncGoldLedger();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [authenticated, syncGoldLedger, recoverBurnIntents]);

  // Al abrir el Banco se refresca el historial (y
  // cualquier pago pendiente de verificar).
  useEffect(() => {
    if (sheet?.kind === "oro" && authenticated) {
      void refreshGoldHistory();
      // v0.278: al abrir el Banco se sincroniza el saldo para
      // que la barra superior y el Banco digan lo mismo.
      // v0.314: si la sync es de hace <30 s, el historial ya
      // trae el saldo; no se duplica la llamada.
      if (Date.now() - lastGoldSyncAtRef.current >= 30_000)
        void syncGoldLedger();
    }
  }, [sheet, authenticated, refreshGoldHistory, syncGoldLedger]);

  const copyText = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        showToast(t(settingsRef.current.lang, "refCopied"));
        gameAudio.play("objective");
      } catch {
        showToast(t(settingsRef.current.lang, "refCopyFail"));
        gameAudio.play("error");
      }
    },
    [showToast],
  );

  // Tick de simulación (1s, con dt real acotado). La animación del
  // refugio va en el lienzo; aquí solo se animan los paneles abiertos.
  // v0.312 (rendimiento): la simulación muta la partida EN SITIO.
  // Antes cada segundo se hacía structuredClone de toda la
  // partida (210 celdas, 68 orcos, registro, misiones…) y un
  // re-render completo con objeto nuevo; en el teléfono eso era
  // el tirón periódico. Ahora el render se dispara con un
  // contador y como transición (no bloquea toques ni scroll).
  useEffect(() => {
    let last = Date.now();
    const t = window.setInterval(() => {
      const now = Date.now();
      const dt = Math.min(10, Math.max(0, (now - last) / 1000));
      last = now;
      const s = gameRef.current;
      if (!s || pausedRef.current || burnBusyRef.current || dt <= 0) return;
      tick(s, dt, now);
      dirtyRef.current = true;
      // Scroll sin re-renders: mientras se desliza la cueva o
      // un panel, la simulación avanza y el render se difiere
      // hasta que el gesto termina (flush al parar, v0.312).
      const scrollingUntil = (window as unknown as {
        __ghorzunScrollingUntil?: number;
      }).__ghorzunScrollingUntil ?? 0;
      if (document.visibilityState === "hidden") {
        pendingRenderRef.current = true;
      } else if (performance.now() >= scrollingUntil) {
        pendingRenderRef.current = false;
        startTransition(() => setRenderTick((v) => v + 1));
      } else {
        pendingRenderRef.current = true;
      }
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!sheet || paused) return;
    const f = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const scrollingUntil = (window as unknown as {
        __ghorzunScrollingUntil?: number;
      }).__ghorzunScrollingUntil ?? 0;
      if (performance.now() < scrollingUntil) return;
      setFrame((v) => (v + 1) % 4);
    }, 450);
    return () => window.clearInterval(f);
  }, [sheet, paused]);

  // Orcos que cambian de sala: caminan hasta su nuevo puesto.
  useEffect(() => {
    if (!game) return;
    const current = new Map(game.orcs.map((o) => [o.id, o.room]));
    const prev = prevRoomsRef.current;
    prevRoomsRef.current = current;
    if (!prev) return;
    const news: Walker[] = [];
    for (const orc of game.orcs) {
      if (!prev.has(orc.id)) continue;
      const from = prev.get(orc.id) ?? null;
      const to = orc.room;
      if (from === to) continue;
      const fromWorkers = from !== null ? game.orcs.filter((o) => o.room === from) : [];
      const toWorkers = to !== null ? game.orcs.filter((o) => o.room === to) : [];
      const toRoom = to !== null ? game.cells[to] : null;
      const fromRoom = from !== null ? game.cells[from] : null;
      news.push({
        id: orc.id,
        fromCell: from,
        toCell: to,
        fromIndex: Math.max(0, fromWorkers.findIndex((o) => o.id === orc.id)),
        toIndex: Math.max(0, toWorkers.findIndex((o) => o.id === orc.id)),
        skin: orc.skin,
        hair: orc.hair,
        shirt: toRoom
          ? ROOMS[toRoom.type].frame
          : fromRoom
            ? ROOMS[fromRoom.type].frame
            : "#4a5fc9",
        speed: orc.medical === "toInfirmary" || orc.defending || orc.meleePost != null ? FLEE_SPEED_MULT : 1, // vigías y cuerpo a cuerpo corriendo (v0.268/v0.483)
      });
    }
    if (news.length) {
      setWalkers((prevWalkers) => [
        ...prevWalkers.filter((w) => !news.some((n) => n.id === w.id)),
        ...news,
      ]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, renderTick]);

  // Orientación: en teléfono vertical se pide girar a horizontal
  // (en escritorio nunca). Se intenta bloquear a horizontal tras la
  // primera interacción, sin romper si el navegador no lo permite.
  useEffect(() => {
    const mq = window.matchMedia(
      "(orientation: portrait) and (max-width: 820px) and (pointer: coarse)",
    );
    // v0.242: vertical también se juega (scroll hacia abajo);
    // ya no hay aviso de girar el teléfono.
    const apply = () => setPortraitPhone(false);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  const tryLandscapeLock = useCallback(async (fullscreen: boolean) => {
    try {
      if (fullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.().catch(() => undefined);
      }
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (o: string) => Promise<void>;
      };
      await orientation.lock?.("landscape").catch(() => undefined);
    } catch {
      // Sin permiso de bloqueo: el aviso de girar sigue guiando.
    }
  }, []);

  useEffect(() => {
    const onFirstTap = () => {
      if (window.matchMedia("(pointer: coarse)").matches) {
        void tryLandscapeLock(false);
      }
    };
    window.addEventListener("pointerdown", onFirstTap, { once: true });
    return () => window.removeEventListener("pointerdown", onFirstTap);
  }, [tryLandscapeLock]);

  // Ajustes: aplicar al audio, guardar en localStorage y espejar en
  // la partida (persiste también entre dispositivos).
  useEffect(() => {
    gameAudio.setSettings(settings);
    saveSettings(settings);
    const g = gameRef.current;
    if (g && JSON.stringify(g.settings) !== JSON.stringify(settings)) {
      g.settings = settings;
      dirtyRef.current = true;
    }
  }, [settings]);

  // El audio arranca tras la primera interacción; clics de botones.
  useEffect(() => {
    const unlock = () => gameAudio.unlock();
    const click = (e: Event) => {
      const btn = (e.target as HTMLElement).closest?.("button");
      if (btn && !(btn as HTMLButtonElement).disabled) gameAudio.play("click");
    };
    window.addEventListener("pointerdown", unlock);
    document.addEventListener("click", click);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      document.removeEventListener("click", click);
    };
  }, []);

  // Sonidos de eventos del tick
  // (incidente, candidato nuevo, recluta aceptado, objetivo listo).
  const prevEventsRef = useRef<{ incident: boolean; orcs: number; candidates: number; claimable: number; trainFxId: number; down: number } | null>(null);
  const lastCombatFxRef = useRef<number | null>(null);
  const lastEnemyFxRef = useRef<number | null>(null);
  const lastEnemySoundRef = useRef(0);
  const lastAttackSoundRef = useRef(0);
  useEffect(() => {
    if (!game) return;
    // Sin ambiente (v0.440): solo música y efectos.

    const claimableNow = derivedMemo?.claimable ?? 0;
    // Música de invasión mientras haya enemigo; sonido de ataque
    // propio de cada enemigo al aparecer y cada ~2 s.
    gameAudio.setBattle(!!game.incident);
    if (game.incident) {
      const nowMs = Date.now();
      const attackAt = game.incident.lastAttackAt ?? 0;
      if (attackAt > lastAttackSoundRef.current) {
        lastAttackSoundRef.current = attackAt;
        gameAudio.playEnemyAttack(enemyOf(game.incident), game.incident.level ?? 1);
      }
      if (nowMs - lastEnemySoundRef.current > 1900) {
        lastEnemySoundRef.current = nowMs;
        gameAudio.playEnemy(enemyOf(game.incident), game.incident.level ?? 1);
      }
    }
    // Golpes audibles sincronizados con la animación y el daño
    // flotante: cada combatFx nuevo suena según el equipo del
    // orco (hacha/magia/patada/grito/puño) y cada enemyFx es el
    // golpe del enemigo a un orco. El módulo de audio limita la
    // cadencia y baja el volumen si pelean varios a la vez.
    const combatFx = game.combatFx ?? [];
    const enemyFx = game.enemyFx ?? [];
    if (lastCombatFxRef.current === null) {
      lastCombatFxRef.current = Math.max(0, ...combatFx.map((fx) => fx.id));
    } else {
      for (const fx of combatFx) {
        if (fx.id > lastCombatFxRef.current) gameAudio.playOrcHit(fx.kind);
      }
      lastCombatFxRef.current = Math.max(
        lastCombatFxRef.current, ...combatFx.map((fx) => fx.id),
      );
    }
    if (lastEnemyFxRef.current === null) {
      lastEnemyFxRef.current = Math.max(0, ...enemyFx.map((fx) => fx.id));
    } else {
      for (const fx of enemyFx) {
        if (fx.id > lastEnemyFxRef.current) gameAudio.playEnemyHit();
      }
      lastEnemyFxRef.current = Math.max(
        lastEnemyFxRef.current, ...enemyFx.map((fx) => fx.id),
      );
    }
    const prev = prevEventsRef.current;
    const candidatesNow = game.candidates?.length ?? 0;
    const trainFxId = Math.max(0, ...(game.trainFx ?? []).map((fx) => fx.id));
    const downNow = game.orcs.filter((o) => o.down).length;
    prevEventsRef.current = {
      incident: !!game.incident, orcs: game.orcs.length,
      candidates: candidatesNow, claimable: claimableNow, trainFxId,
      down: downNow,
    };
    if (!prev) return;
    if (downNow > prev.down) gameAudio.play("down");
    if (downNow < prev.down) gameAudio.play("revive");
    if (trainFxId > prev.trainFxId) gameAudio.play("train");
    if (game.incident && !prev.incident) gameAudio.play("alarm");
    if (candidatesNow > prev.candidates) gameAudio.play("recruit");
    if (game.orcs.length > prev.orcs) gameAudio.play("objective");
    if (claimableNow > prev.claimable) gameAudio.play("objective");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, renderTick]);

  // Anuncio inferior de eventos: aparece con cada evento nuevo y
  // desaparece solo a los 5 segundos (fundido), sin esperar al siguiente.
  const lastLogRef = useRef<string>("");
  const latestLog = game?.log[0] ?? "";
  useEffect(() => {
    // Solo depende del mensaje: los ticks del juego no cancelan
    // los temporizadores de desaparición.
    if (!latestLog || latestLog === lastLogRef.current) return;
    lastLogRef.current = latestLog;
    setLogBanner(latestLog);
    setLogFading(false);
    const fade = window.setTimeout(() => setLogFading(true), 4400);
    const hide = window.setTimeout(() => setLogBanner(""), 5000);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(hide);
    };
  }, [latestLog]);

  const onWalkDone = useCallback((orcId: number) => {
    setWalkers((prev) => prev.filter((w) => w.id !== orcId));
  }, []);
  const onPerf = useCallback((info: PerfInfo) => {
    // v0.312: el informe de FPS solo se pinta en Ajustes; fuera
    // de ahí no debe re-renderizar todo el juego 2 veces/seg.
    if (sheetRef.current?.kind !== "ajustes") return;
    const bucketed = { ...info, fps: Math.round(info.fps / 5) * 5 };
    setPerf((prev) =>
      prev && prev.fps === bucketed.fps && prev.canvasW === bucketed.canvasW &&
      prev.quality === bucketed.quality
        ? prev
        : bucketed,
    );
  }, []);

  // Autoguardado agrupado: cada 30 s en idle si hay cambios
  // (v0.314, antes 15 s; en la web el servidor recibe como
  // mucho 1/min), y al instante al ocultar/cerrar (v0.312).
  useEffect(() => {
    const doSave = () => {
      const s = gameRef.current;
      if (!s || !dirtyRef.current) return;
      // Solo se guarda la partida vinculada a su cuenta, en su
      // clave del libro; las demás cuentas quedan intactas.
      if (!boundUserRef.current || s.ownerUserId !== boundUserRef.current) return;
      // Protección v0.243: un autoguardado vacío/nuevo jamás
      // pisa la partida guardada con progreso de esta wallet.
      const existing = saveBookRef.current[boundUserRef.current];
      if (existing && wouldOverwriteProgress(existing, s)) {
        dirtyRef.current = false;
        showToastRef.current(
          t(settingsRef.current.lang, "saveProtectedToast"));
        return;
      }
      dirtyRef.current = false;
      saveBookRef.current[boundUserRef.current] = JSON.stringify(s);
      const book = JSON.stringify({ v: 2, saves: saveBookRef.current });
      if (!persistGame(book)) {
        // v0.311: fallo local visible y reintentable; el
        // servidor además avisa por eventos si su flush falla.
        dirtyRef.current = true;
        setSaveError(true);
        const delay = Math.min(
          60_000, 5_000 * 2 ** saveFailuresRef.current);
        saveFailuresRef.current += 1;
        window.clearTimeout(saveRetryTimerRef.current);
        saveRetryTimerRef.current = window.setTimeout(
          () => flushSaveRef.current(), delay);
      } else {
        saveFailuresRef.current = 0;
      }
    };
    // v0.312: autoguardado en tiempo idle y nunca en pleno
    // gesto de scroll (serializar + localStorage es síncrono
    // y se notaba como un tirón cada ~12 s). Al ocultar o
    // cerrar se guarda al instante, como siempre.
    let idleId: number | undefined = undefined;
    const schedule = () => {
      if (!dirtyRef.current) return;
      const scrollingUntil = (window as unknown as {
        __ghorzunScrollingUntil?: number;
      }).__ghorzunScrollingUntil ?? 0;
      if (performance.now() < scrollingUntil) return;
      const idle = (window as unknown as {
        requestIdleCallback?: (
          cb: () => void, opts?: { timeout: number },
        ) => number;
      }).requestIdleCallback;
      if (idle) {
        if (idleId !== undefined) return;
        idleId = idle(() => { idleId = undefined; doSave(); },
          { timeout: 4000 });
      } else {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = window.setTimeout(doSave, 0);
      }
    };
    const intervalId = window.setInterval(schedule, 30000);
    const onVis = () => {
      if (document.visibilityState === "hidden") doSave();
    };
    flushSaveRef.current = doSave;
    // Versión web: el guardado local/servidor avisa por
    // eventos (v0.311); en el Space no se disparan.
    const onSaveError = () => {
      setSaveError(true);
    };
    const onSaveOk = () => setSaveError(false);
    const onSaveLoadError = () => {
      showToastRef.current(
        t(settingsRef.current.lang, "saveLoadLocalToast"));
    };
    window.addEventListener("ghorzun-save-error", onSaveError);
    window.addEventListener("ghorzun-save-ok", onSaveOk);
    window.addEventListener("ghorzun-save-load-error", onSaveLoadError);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", doSave);
    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(saveTimerRef.current);
      const cancelIdle = (window as unknown as {
        cancelIdleCallback?: (id: number) => void;
      }).cancelIdleCallback;
      if (idleId !== undefined) cancelIdle?.(idleId);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", doSave);
      window.removeEventListener("ghorzun-save-error", onSaveError);
      window.removeEventListener("ghorzun-save-ok", onSaveOk);
      window.removeEventListener("ghorzun-save-load-error", onSaveLoadError);
      window.clearTimeout(saveRetryTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Comprobación de actualización: consulta /version.json del
  // mismo dominio al abrir, cada 15 min, al volver a primer
  // plano, al restaurarse desde bfcache (pageshow) y al
  // recuperar red (online). El banner se renderiza también
  // sobre login/carga, no solo en el juego. Solo avisa si la
  // versión desplegada es mayor que la embebida (sin falsos
  // positivos si coinciden) y no se cerró ya en esta sesión.
  // Si el archivo no existe (p. ej. en el Space) no pasa nada.
  // v0.314 (menos consumo): sin cache-buster en la URL (el
  // servidor ya sirve version.json con no-store), sin chequeo
  // en cada focus y como mucho un chequeo por minuto entre
  // eventos; reintentos al abrir solo si el primero falla.
  useEffect(() => {
    let cancelled = false;
    let lastCheckAt = 0;
    let checkOk = false;
    const check = async (force = false) => {
      if (!force && Date.now() - lastCheckAt < 60_000) return;
      lastCheckAt = Date.now();
      try {
        const res = await fetch("version.json", {
          cache: "no-store",
        });
        if (!res.ok) return;
        checkOk = true;
        const data = (await res.json()) as { version?: unknown };
        const remote = typeof data.version === "string" ? data.version : "";
        if (cancelled || !isNewerVersion(remote)) return;
        let dismissed = "";
        try {
          dismissed = window.sessionStorage.getItem("ghorzun-update-dismissed") ?? "";
        } catch {
          dismissed = "";
        }
        if (dismissed === remote) return;
        setUpdateVersion(remote);
      } catch {
        // Sin red o sin version.json: se reintenta en el próximo ciclo.
      }
    };
    void check(true);
    // Reintentos cortos al abrir solo si el primer chequeo no
    // llegó (red aún no lista): el banner no espera 15 min.
    const retries = [2_000, 8_000, 30_000].map((ms) =>
      window.setTimeout(() => { if (!checkOk) void check(true); }, ms),
    );
    const timer = window.setInterval(() => void check(), 15 * 60_000);
    const onVis = () => {
      if (document.visibilityState === "visible") void check();
    };
    // pageshow: restauración desde bfcache en el teléfono (la
    // página vuelve sin recargar y sin disparar focus/visibility
    // en algunos navegadores). online: al recuperar la red.
    const onPageShow = () => void check();
    const onOnline = () => void check();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("online", onOnline);
    return () => {
      cancelled = true;
      retries.forEach((id) => window.clearTimeout(id));
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  const onUpdateGame = useCallback(() => {
    // Guardar la partida antes de recargar: en la web el guardado
    // es síncrono (localStorage); se espera un instante por si el
    // guardado en servidor sigue en vuelo.
    dirtyRef.current = true;
    flushSaveRef.current();
    const target = updateVersion;
    window.setTimeout(() => {
      try {
        const url = new URL(window.location.href);
        if (target) url.searchParams.set("v", target);
        window.location.replace(url.toString());
      } catch {
        window.location.reload();
      }
    }, 450);
  }, [updateVersion]);

  const onDismissUpdate = useCallback(() => {
    try {
      if (updateVersion) {
        window.sessionStorage.setItem("ghorzun-update-dismissed", updateVersion);
      }
    } catch {
      // Sin sessionStorage: se cierra solo en memoria.
    }
    setUpdateVersion(null);
  }, [updateVersion]);

  // Enviar un orco a una sala (v0.440): si la sala es de doble
  // propósito y ambos están disponibles, se pregunta a qué va.
  const requestAssign = useCallback((orcId: number, cell: number) => {
    const g = gameRef.current;
    const orc = g?.orcs.find((o) => o.id === orcId);
    const options = g && orc ? dualPurposeOptions(g, orc, cell) : null;
    if (options) {
      setPurposeAsk({ orcId, cell, ...options });
      return;
    }
    update((st) => assignOrc(st, orcId, cell), { sfx: "assign" });
  }, [update]);

  const onCellTap = useCallback(
    (cell: number) => {
      const g = gameRef.current;
      if (!g) return;
      const room = g.cells[cell];
      const assigningId = assigningRef.current;
      if (assigningId !== null) {
        if (!room) {
          showToast(t(settingsRef.current.lang, "rockOnly"));
          return;
        }
        requestAssign(assigningId, cell);
        setAssigning(null);
        return;
      }
      setSheet(room ? { kind: "room", cell } : { kind: "build", cell });
    },
    [showToast, requestAssign],
  );

  const onOrcTap = useCallback((orc: Orc) => {
    if (assigningRef.current !== null) {
      setAssigning(orc.id);
      return;
    }
    // Tocar a un orco de break lo manda a trabajar otra vez
    // (orden del usuario 2026-12-21), con su bajada de felicidad.
    if (orcOnBreak(orc) || orcSleeping(orc)) {
      update((s) => wakeOrc(s, orc.id, Date.now()), { sfx: "assign" });
      return;
    }
    setSheet({ kind: "orc", id: orc.id });
  }, [update]);

  if (!bookLoaded) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#100c26] px-6">
        <p className="font-pixel px-blink text-xs text-[#a7f070]">{t(lang, "loading")}</p>
      </div>
    );
  }

  // Puerta de wallet obligatoria: sin wallet de extensión
  // conectada y sesión firmada no se entra a jugar. Al conectar
  // se carga la partida DE ESA dirección (la anterior se adopta
  // sin perderse).
  if (!authenticated) {
    return (
      <>
        {updateVersion && (
          <UpdateBanner lang={lang} updateVersion={updateVersion} onUpdate={onUpdateGame} onDismiss={onDismissUpdate} />
        )}
        <LoginGate
          lang={lang}
          onLang={(code) => updateSettings({ lang: code })}
          walletState={walletState}
          busy={walletBusy}
          error={walletError}
          pendingRef={pendingRefRef.current || null}
          onConnect={(optionId) => void onConnectWallet(optionId)}
        />
      </>
    );
  }

  if (!game) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#100c26] px-6">
        {updateVersion && (
          <UpdateBanner lang={lang} updateVersion={updateVersion} onUpdate={onUpdateGame} onDismiss={onDismissUpdate} />
        )}
        <p className="font-pixel px-blink text-xs text-[#a7f070]">{t(lang, "loading")}</p>
      </div>
    );
  }

  const d = derivedMemo?.d ?? derived(game);
  const now = Date.now();
  const claimable = derivedMemo?.claimable ?? 0;
  const unassigned = game.orcs.filter((o) => o.room === null && !o.down && !o.medical && o.expeditionId == null);
  const candidatesCount = game.candidates?.length ?? 0;
  const downCount = game.orcs.filter((o) => o.down).length;
  const assigningOrc = assigning !== null ? game.orcs.find((o) => o.id === assigning) : undefined;
  const tribeLevel = playerLevel(game);
  const chief = game.orcs[0];
  const nextObjective = OBJECTIVES.find((o) => !game.objectivesClaimed.includes(o.id));
  const nextProgress = nextObjective ? nextObjective.progress(game) : null;
  const firstEmpty = game.cells.findIndex((r) => r === null);
  const roomBlockValues = [...d.roomBlocks.values()];
  const kitchenNoWater = roomBlockValues.includes("sin_agua");
  const fundicionBlocked = game.cells.some(
    (room, i) => room?.type === "fundicion" &&
      ["sin_hierro", "sin_minerales", "sin_agua", "tope_diario"].includes(d.roomBlocks.get(i) ?? ""),
  );
  const forgeBlock = roomBlockValues.includes("sin_mina")
    ? "sin_mina"
    : roomBlockValues.includes("sin_minerales")
      ? "sin_minerales"
      : null;

  const togglePause = () => {
    gameAudio.play(paused ? "resume" : "pause");
    setPaused((p) => {
      showToast(t(lang, p ? "backToWork" : "pausedToast"));
      return !p;
    });
  };
  const openBuild = () => {
    if (firstEmpty >= 0) setSheet({ kind: "build", cell: firstEmpty });
    else showToast(t(lang, "noRock"));
  };
  // Dos monedas (2026-12-21): el HIERRO es la moneda de trabajo;
  // en rojo si genera poco (<0,25/min neto). El ORO es escaso y no
  // se genera de forma continua: su chip solo se pone en rojo si
  // las salas nv5 consumen oro y el saldo llegó a cero (rinden a
  // la mitad). Ver /docs.
  const ironLow = d.net.hierro < GOLD_LOW_PER_MIN;
  const goldDry = d.goldUpkeep > 0 && displayGold(game) <= 0.01;
  const healthAvg = game.orcs.length
    ? game.orcs.reduce((a, o) => a + (o.maxHealth > 0 ? (o.health / o.maxHealth) * 100 : 100), 0) / game.orcs.length
    : 100;
  const hudHidden = settings.hudHidden === true;
  // Anuncios vigentes (24 horas) y sin leer para la insignia.
  const newsUnread = visibleNews(now).filter(
    (entry) => newsTimestamp(entry) > newsReadAt,
  ).length;
  const openNews = () => {
    const readAt = Date.now();
    setNewsReadAt(readAt);
    saveNewsReadAt(readAt);
    setSheet({ kind: "anuncios" });
  };
  // Sin botón ENTRENA inferior: al entrenamiento se entra tocando
  // la sala Gym en el refugio. El último botón es ANUNCIOS.

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#100c26] text-[#f4f4f4]">
      {/* Franja superior integrada (2026-12-21): sin rectángulos
          por recurso. Retrato/nivel a la izquierda, recursos como
          icono + cantidad separados por divisiones sutiles en
          orden oro | comida/agua/energía/minerales | orcos/vida,
          objetivo en pantallas anchas y ojo/engranaje como iconos
          sin caja a la derecha. */}
      <header className="relative z-30 shrink-0 border-b-[3px] border-black pt-safe" style={{ background: "linear-gradient(180deg,rgba(59,93,201,0.92) 0%,rgba(26,42,94,0.94) 55%,rgba(16,23,54,0.96) 100%)", boxShadow: "inset 0 2px 0 rgba(255,255,255,0.4), inset 0 -2px 0 rgba(0,0,0,0.5)" }}>
        {hudHidden ? (
          /* Modo ocultar: SOLO hierro (con su +/min en rojo/verde),
             oro y vida %, sin rectángulos y con la misma división
             sutil, más el ojo como icono. El tablero gana el alto. */
          <div className="mx-auto flex max-w-[1600px] items-center justify-end px-2 py-0.5">
            {/* Panel de usuario también en la barra oculta
                (v0.289): hay espacio a la izquierda. */}
            <button
              type="button"
              onClick={() => setSheet({ kind: "perfil" })}
              aria-label={t(lang, "profileAria", { level: tribeLevel })}
              className="hud-avatar relative mr-auto shrink-0"
            >
              <img
                src={orcPortrait(chief?.skin ?? 0, chief?.hair ?? 2)}
                alt=""
                width={36}
                height={36}
                className="pixelated block rounded-full border-[3px] border-[#f2b83b] bg-[#241a4d]" style={{ boxShadow: "0 0 0 2px #0b0820, 0 0 10px rgba(242,184,59,0.45)" }}
                draggable={false}
              />
              <span className="font-pixel absolute -bottom-1 -right-1 border-2 border-black bg-[#2b7fd4] px-1 py-px text-[8px] text-white" style={{ boxShadow: "inset 0 2px 0 rgba(255,255,255,0.5)" }}>
                {tribeLevel}
              </span>
            </button>
            <HudChip compact icon="hierro" label={resourceName(lang, "hierro")} accent={ironLow ? "#e04a5a" : "#a8b8e8"} value={fmt(game.resources.hierro, lang)} rate={d.net.hierro} raw={game.resources.hierro} rateAlways valueColor={ironLow ? "#ff6b7a" : "#a7f070"} ariaExtra={ironLow ? t(lang, "goldLowAria") : undefined} onDetail={() => setSheet({ kind: "hierro" })} />
            <HudChip compact icon="oro" label={resourceName(lang, "oro")} accent={goldDry ? "#e04a5a" : "#f2b83b"} value={fmtGoldAmount(displayGold(game), lang)} rate={d.net.oro} raw={displayGold(game)} valueColor={goldDry ? "#ff6b7a" : "#ffcd75"} ariaExtra={t(lang, "goldShopAria")} onDetail={() => setSheet({ kind: "oro" })} />
            <HudChip compact icon="corazon" label={t(lang, "health")} accent="#ff6b8a" value={`${Math.round(healthAvg)}%`} danger={healthAvg < 40} onDetail={() => openRateDetail("vida")} />
            <button
              type="button"
              onClick={() => updateSettings({ hudHidden: false })}
              aria-label={t(lang, "showHud")}
              aria-pressed={true}
              className="hud-icon-btn flex h-9 w-10 shrink-0 items-center justify-center"
            >
              <EyeIcon hidden={true} />
            </button>
          </div>
        ) : (
        <div className="hud-bar mx-auto flex max-w-[1600px] flex-wrap items-center px-1 py-1 min-[760px]:flex-nowrap min-[760px]:px-2">
          <button
            type="button"
            onClick={() => setSheet({ kind: "perfil" })}
            aria-label={t(lang, "profileAria", { level: tribeLevel })}
            className="hud-avatar relative mr-1.5 shrink-0"
          >
            <img
              src={orcPortrait(chief?.skin ?? 0, chief?.hair ?? 2)}
              alt=""
              width={44}
              height={44}
              className="pixelated block rounded-full border-[3px] border-[#f2b83b] bg-[#241a4d]" style={{ boxShadow: "0 0 0 2px #0b0820, 0 0 10px rgba(242,184,59,0.45)" }}
              draggable={false}
            />
            <span className="font-pixel absolute -bottom-1 -right-1 border-2 border-black bg-[#2b7fd4] px-1 py-px text-[9px] text-white" style={{ boxShadow: "inset 0 2px 0 rgba(255,255,255,0.5)" }}>
              {tribeLevel}
            </span>
          </button>
          {/* En pantallas pequeñas cada recurso muestra solo icono y
              cantidad; la tasa se ve en pantallas grandes y el
              detalle completo (genera/consume por min y hora) sale
              al dejar presionado el chip. Hierro en rojo si genera
              poco (<0,25/min neto); oro en rojo solo si las salas
              nv5 consumen y no queda oro. */}
          <HudChip grow={0.9} icon="hierro" label={resourceName(lang, "hierro")} accent={ironLow ? "#e04a5a" : "#a8b8e8"} value={fmt(game.resources.hierro, lang)} rate={d.net.hierro} raw={game.resources.hierro} valueColor={ironLow ? "#ff6b7a" : "#a7f070"} ariaExtra={ironLow ? t(lang, "goldLowAria") : undefined} onDetail={() => setSheet({ kind: "hierro" })} />
          <HudChip grow={0.9} icon="oro" label={resourceName(lang, "oro")} accent={goldDry ? "#e04a5a" : "#f2b83b"} value={fmtGoldAmount(displayGold(game), lang)} rate={d.net.oro} raw={displayGold(game)} valueColor={goldDry ? "#ff6b7a" : "#ffcd75"} badge={goldDry ? t(lang, "goldUpkeepBadge") : fundicionBlocked ? t(lang, "smelteryBadge") : undefined} ariaExtra={t(lang, "goldShopAria")} onDetail={() => setSheet({ kind: "oro" })} />
          <span className="mx-0.5 hidden h-7 w-[2px] shrink-0 bg-white/30 min-[760px]:block" aria-hidden />
          <HudChip grow={0.8} icon="comida" label={resourceName(lang, "comida")} accent="#ef7d57" value={`${fmt(game.resources.comida, lang)}/${d.storage.comida}`} rate={d.net.comida} danger={game.resources.comida <= 0.01} capacity={[game.resources.comida, d.storage.comida]} raw={game.resources.comida} onDetail={() => openRateDetail("comida")} />
          <HudChip grow={0.8} icon="agua" label={resourceName(lang, "agua")} accent="#41a6f6" value={`${fmt(game.resources.agua, lang)}/${d.storage.agua}`} rate={d.net.agua} danger={game.resources.agua <= 0.01} badge={kitchenNoWater ? t(lang, "kitchenWaterBadge") : undefined} capacity={[game.resources.agua, d.storage.agua]} raw={game.resources.agua} onDetail={() => openRateDetail("agua")} />
          <HudChip grow={0.8} icon="energia" label={resourceName(lang, "energia")} accent="#ffcd3b" value={`${fmt(game.resources.energia, lang)}/${d.storage.energia}`} rate={d.net.energia} danger={game.resources.energia <= 0.01 && d.net.energia < 0} capacity={[game.resources.energia, d.storage.energia]} raw={game.resources.energia} onDetail={() => openRateDetail("energia")} />
          <HudChip grow={0.8} icon="minerales" label={resourceName(lang, "minerales")} accent="#c084fc" value={`${fmt(game.resources.minerales, lang)}/${d.storage.minerales}`} rate={d.net.minerales} badge={forgeBlock ? t(lang, forgeBlock === "sin_mina" ? "forgeMineBadge" : "forgeMineralsBadge") : undefined} capacity={[game.resources.minerales, d.storage.minerales]} raw={game.resources.minerales} onDetail={() => openRateDetail("minerales")} />
          <span className="mx-0.5 hidden h-7 w-[2px] shrink-0 bg-white/30 min-[760px]:block" aria-hidden />
          <HudChip grow={1.55} badgeAlways icon="poblacion" label={t(lang, "population")} accent="#38b764" value={`${game.orcs.length}/${d.cap}`} badge={downCount ? (downCount === 1 ? t(lang, "downBadge") : t(lang, "downBadgeN", { n: downCount })) : candidatesCount ? t(lang, candidatesCount === 1 ? "candidateBadge" : "candidatesBadge", { n: candidatesCount }) : unassigned.length ? t(lang, "noRoomBadge", { n: unassigned.length }) : undefined} capacity={[game.orcs.length, d.cap]} onDetail={() => openRateDetail("poblacion")} />
          <HudChip grow={0.85} icon="corazon" label={t(lang, "happiness")} accent="#ff6b8a" value={`${Math.round(d.happinessAvg)}%`} capacity={[d.happinessAvg, 100]} onDetail={() => openRateDetail("felicidad")} />
          {/* Objetivo actual integrado en la misma fila (pantallas anchas) */}
          <div className="hud-objective mx-1 hidden min-w-0 flex-1 items-center gap-2 border-l-2 border-white/15 pl-3 min-[1100px]:flex">
            <PxIcon name="pergamino" size={18} />
            <div className="min-w-0 flex-1">
              <p className="font-pixel truncate text-[8px] leading-3 text-[#cdbcf5]">
                {nextObjective ? pxText(objectiveText(lang, nextObjective.id).toUpperCase()) : t(lang, "allDone")}
              </p>
              <div
                className="mt-1 h-2.5 border border-[#a8ecff]/80 bg-[#0b0820]/85"
                role="progressbar"
                aria-label={nextObjective ? t(lang, "objectiveAria", { text: objectiveText(lang, nextObjective.id) }) : t(lang, "objectivesDoneAria")}
                aria-valuenow={nextProgress ? Math.min(nextProgress.cur, nextProgress.target) : 1}
                aria-valuemax={nextProgress?.target ?? 1}
              >
                <div
                  className="h-full"
                  style={{
                    width: `${nextProgress ? Math.min(100, (nextProgress.cur / Math.max(1, nextProgress.target)) * 100) : 100}%`,
                    background: "linear-gradient(180deg,#a7f070 0%,#38b764 55%,#1e8a4d 100%)",
                  }}
                />
              </div>
            </div>
            {claimable > 0 ? (
              <span className="font-pixel px-blink shrink-0 border-2 border-black bg-[#ffcd75] px-2 py-1.5 text-[8px] text-[#100c26]">
                {t(lang, "claimBadge", { n: claimable })}
              </span>
            ) : (
              <span className="font-pixel shrink-0 text-[8px] text-white">
                {nextProgress ? `${fmt(Math.min(nextProgress.cur, nextProgress.target), lang)}/${fmt(nextProgress.target, lang)}` : ""}
              </span>
            )}
          </div>
          <div className="ml-auto flex shrink-0 items-center border-l-2 border-white/15 pl-1 min-[1100px]:ml-0">
            {/* Ojo: oculta la barra completa y deja solo oro y vida
                compactos; al tocarlo de nuevo vuelve. */}
            <button
              type="button"
              onClick={() => updateSettings({ hudHidden: true })}
              aria-label={t(lang, "hideHud")}
              aria-pressed={false}
              className="hud-icon-btn hud-gear flex items-center justify-center"
            >
              <EyeIcon hidden={false} />
            </button>
            <button
              type="button"
              onClick={() => setSheet({ kind: "ajustes" })}
              aria-label={t(lang, "settings")}
              className="hud-icon-btn hud-gear flex items-center justify-center"
            >
              <PxIcon name="ajustes" size={26} />
            </button>
          </div>
        </div>
        )}
        {rateDetail && (
          <RateDetailCard
            kind={rateDetail}
            lang={lang}
            game={game}
            prod={d.prod}
            net={d.net}
            cap={d.cap}
            happinessAvg={d.happinessAvg}
            healthAvg={healthAvg}
          />
        )}
      </header>

      {updateVersion && (
        <UpdateBanner lang={lang} updateVersion={updateVersion} onUpdate={onUpdateGame} onDismiss={onDismissUpdate} />
      )}

      {/* Refugio: corte lateral de la cueva, salas grandes decoradas */}
      <main className="relative flex min-h-0 w-full flex-1 flex-col px-1.5 pb-1 pt-1.5">
        <Shelter
          game={game}
          lang={lang}
          powered={d.powered}
          roomBlocks={d.roomBlocks}
          roomProd={d.roomProd}
          attacked={d.attacked}
          version={renderTick}
          assigning={assigning}
          paused={paused || portraitPhone || !!sheet}
          walkers={walkers}
          bursts={bursts}
          onCellTap={onCellTap}
          onOrcTap={onOrcTap}
          onWalkDone={onWalkDone}
          onPerf={onPerf}
        />
        {/* Banda de invasión/incendio y aviso de asignación:
            SUPERPUESTOS sobre el tablero. Antes vivían en el flujo
            de la cabecera y al aparecer desplazaban y comprimían
            toda la cuadrícula en el teléfono. */}
        {(game.incident || assigningOrc) && (
          <div className="pointer-events-none absolute inset-x-1.5 top-1 z-30 flex flex-col items-center gap-1">
            {game.incident && (
              /* Banda de ataque COMPACTA y semitransparente
                 (v0.124, orden del usuario): pastilla centrada
                 que ya no tapa el combate de las salas de la
                 fila superior; tipo/nivel, sala, ataque especial
                 y tiempo restante legibles con sombra de texto. */
              <div className={`w-fit max-w-[94%] border border-black/70 px-2 py-0.5 text-center ${game.incident.level === 3 ? "bg-[#7a1f2b]/72" : "bg-[#b13e53]/68"}`} role="alert" style={{ boxShadow: "inset 0 1px 0 rgba(255,255,255,0.30), 2px 2px 0 rgba(0,0,0,0.45)" }}>
                <span className="font-pixel px-blink text-[8px] leading-3.5 text-white" style={{ textShadow: "1px 1px 0 #000, -1px 0 0 rgba(0,0,0,0.7)" }}>
                  {pxText(t(lang, game.incident.phase === "arriving"
                    ? "incidentArriving"
                    : roomWorkers(game, game.incident.cell).some(
                          (o) => o.health > 0 && (o.arrivesAt ?? 0) <= Date.now(),
                        )
                      ? "incidentBanner"
                      : "incidentRoomHit", {
                    incident: incidentName(lang, game.incident.type, game.incident.level ?? 1),
                    room: game.cells[game.incident.cell]
                      ? roomName(lang, game.cells[game.incident.cell]!.type).toUpperCase()
                      : t(lang, "aRoom"),
                  }))}
                  {game.incident.lastAttackAt &&
                    Date.now() - game.incident.lastAttackAt < 2500 && (
                    <span className="text-[#ffcd3b]">
                      {" — "}{pxText(enemyAttackName(
                        lang, enemyOf(game.incident), game.incident.level ?? 1,
                      ).toUpperCase())}!
                    </span>
                  )}
                  {/* v0.290 (orden del usuario): sin cuenta
                      mientras el enemigo camina; la cuenta de
                      combate aparece y arranca con su primer
                      ataque a los orcos o a la sala. */}
                  {incidentCombatStarted(game.incident) && (
                    <span className="text-[#ffd9de]">
                      {" · "}{(() => {
                        const left = Math.max(
                          0,
                          Math.ceil((game.incident.deadline - Date.now()) / 1000),
                        );
                        return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
                      })()}
                    </span>
                  )}
                </span>
              </div>
            )}
            {assigningOrc && (
              <div className="pointer-events-auto flex w-full items-center justify-between gap-2 border-2 border-black bg-[#2c2360]/94 px-3 py-1.5" style={{ boxShadow: "inset 0 2px 0 rgba(255,255,255,0.25), 3px 3px 0 rgba(0,0,0,0.55)" }}>
                <span className="font-pixel text-[9px] leading-4 text-[#5ce1ff]">
                  {pxText(t(lang, "assignPrompt", { name: assigningOrc.name.toUpperCase() }))}
                </span>
                <button
                  type="button"
                  onClick={() => setAssigning(null)}
                  className="px-btn font-pixel shrink-0 bg-[#b13e53] px-2 py-1.5 text-[8px] text-white"
                >
                  {t(lang, "cancel")}
                </button>
              </div>
            )}
          </div>
        )}
        {emergencySalvageAvailable(game, now) && (
          <div className="absolute bottom-10 left-1/2 z-30 w-[min(94%,430px)] -translate-x-1/2 border-[3px] border-black bg-[#3d2c14]/96 px-3 py-2.5 text-center" role="alert" style={{ boxShadow: "inset 0 2px 0 rgba(255,255,255,0.25), 4px 4px 0 rgba(0,0,0,0.55)" }}>
            <p className="font-pixel text-[9px] leading-4 text-[#ffcd75]">
              {pxText(t(lang, "emergencySalvageTitle"))}
            </p>
            <p className="mt-1 text-lg leading-5 text-[#e6defc]">
              {t(lang, "emergencySalvageBody")}
            </p>
            <button
              type="button"
              aria-label={t(lang, "emergencySalvageAria")}
              onClick={() => update(
                (state) => claimEmergencySalvage(state, Date.now()),
                { sfx: "objective" },
              )}
              className="px-btn font-pixel mt-2 bg-[#38b764] px-3 py-2.5 text-[9px] text-[#100c26]"
            >
              {pxText(t(lang, "emergencySalvageBtn"))}
            </button>
          </div>
        )}
        {logBanner && (
          <p
            className={`pointer-events-none absolute left-1/2 top-9 z-40 w-max max-w-[94%] -translate-x-1/2 border border-[#ffcd75]/70 bg-[#0d1226]/92 px-3 py-1 text-center text-lg leading-5 text-[#ffcd75] transition-opacity duration-500 ${logFading ? "opacity-0" : "opacity-100"}`}
            aria-live="polite"
          >
            {engineText(lang, logBanner)}
          </p>
        )}
      </main>

      {/* Barra inferior como la referencia: botones cuadrados de colores,
          barra de progreso larga y botón amarillo de play */}
      <nav
        className="z-30 shrink-0 border-t-4 border-black pb-safe" style={{ background: "linear-gradient(180deg,#241a4d 0%,#171233 40%,#0b0820 100%)", boxShadow: "inset 0 3px 0 rgba(92,225,255,0.35)" }}
        aria-label={t(lang, "sectionsAria")}
      >
        <div className="nav-bar mx-auto flex max-w-6xl flex-wrap items-stretch gap-1.5 px-2 py-2 [@media(orientation:landscape)_and_(max-height:540px)]:flex-nowrap [@media(orientation:landscape)_and_(max-height:540px)]:py-1.5">
          <NavBtn icon="martillo" label={t(lang, "navBuild")} color="#2ecc40" badge={firstEmpty >= 0 ? 1 : undefined} onClick={openBuild} />
          <NavBtn icon="orco" label={t(lang, "navOrcs")} color="#f2760a" badge={unassigned.length + candidatesCount + downCount || undefined} active={sheet?.kind === "orcos"} onClick={() => setSheet({ kind: "orcos" })} />
          <NavBtn icon="pergamino" label={t(lang, "navQuests")} color="#1e9be0" badge={claimable || undefined} active={sheet?.kind === "objetivos"} onClick={() => setSheet({ kind: "objetivos" })} />
          <NavBtn icon="cofre" label={t(lang, "navShop")} color="#22b14c" active={sheet?.kind === "tienda"} onClick={() => setSheet({ kind: "tienda" })} />
          <NavBtn icon="regalo" label={t(lang, "navInvite")} color="#c026d3" badge={referrals && referrals.pending >= 1 ? Math.floor(referrals.pending) : undefined} active={sheet?.kind === "referidos"} onClick={() => setSheet({ kind: "referidos" })} />
          <NavBtn icon="espadas" label={lang === "es" ? "COMERCIO" : "TRADE"} color="#0e7490" active={sheet?.kind === "social"} onClick={() => setSheet({ kind: "social" })} />
          <NavBtn icon="megafono" label={t(lang, "navNews")} color="#8b2fc9" badge={newsUnread > 0 ? newsUnread : undefined} ariaLabel={newsUnread > 0 ? t(lang, "newsUnreadAria", { n: newsUnread }) : undefined} active={sheet?.kind === "anuncios"} onClick={openNews} />
        </div>
      </nav>

      {floaters.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 top-28 z-40 flex justify-center" aria-hidden>
          <div className="relative h-0 w-64">
            {floaters.map((f) => (
              <span
                key={f.id}
                className="px-float-up font-pixel absolute flex items-center gap-1.5 text-[13px]"
                style={{
                  color: f.color,
                  left: `${8 + f.offset * 22}%`,
                  textShadow: "2px 2px 0 #000, -1px -1px 0 #000",
                }}
              >
                <PxIcon name={f.icon} size={20} />
                {f.text}
              </span>
            ))}
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`px-frame font-pixel fixed inset-x-4 top-[8.5rem] z-[110] mx-auto max-w-md bg-[#2c2360] px-3 py-3 text-center text-[9px] leading-4 text-white transition-opacity duration-500 min-[760px]:top-24 ${toastFading ? "opacity-0" : "opacity-100"}`}
          style={{ ["--frame" as string]: "#5ce1ff" }}
          role="status"
        >
          {pxText(toast.toUpperCase())}
        </div>
      )}

      {purposeAsk && game && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
          <button
            type="button"
            aria-label={lang === "es" ? "Cancelar" : "Cancel"}
            onClick={() => setPurposeAsk(null)}
            className="px-backdrop absolute inset-0 h-full w-full bg-[#0b0820]/75"
          />
          <section
            className="px-frame px-rise relative w-full max-w-sm bg-[#1e1845] px-4 py-4"
            style={{ ["--frame" as string]: "#f2b83b" }}
            role="dialog"
            aria-modal="true"
            aria-label={lang === "es" ? "¿A qué va el orco?" : "What is the orc going to do?"}
          >
            <p className="font-pixel text-center text-[10px] leading-5 text-white">
              {pxText((lang === "es"
                ? `¿A QUE VA ${game.orcs.find((o) => o.id === purposeAsk.orcId)?.name.toUpperCase() ?? ""}?`
                : `WHAT WILL ${game.orcs.find((o) => o.id === purposeAsk.orcId)?.name.toUpperCase() ?? ""} DO?`))}
            </p>
            <p className="mt-1 text-center text-lg leading-5 text-[#cdbcf5]">
              {game.cells[purposeAsk.cell]
                ? roomName(lang, game.cells[purposeAsk.cell]!.type)
                : ""}
            </p>
            <button
              type="button"
              onClick={() => {
                update(
                  (st) => assignOrcPurpose(st, purposeAsk.orcId, purposeAsk.cell, "work"),
                  { sfx: "assign" },
                );
                setPurposeAsk(null);
              }}
              className="px-btn font-pixel mt-3 w-full bg-[#38b764] px-3 py-3 text-[9px] leading-4 text-[#100c26]"
            >
              {pxText((lang === "es" ? purposeAsk.workLabel : ({
                "Trabajar curando": "Work healing",
                "Trabajar de tabernero": "Work as barkeep",
                "Trabajar de padre": "Work as priest",
              } as Record<string, string>)[purposeAsk.workLabel] ?? purposeAsk.workLabel).toUpperCase())}
            </button>
            <button
              type="button"
              onClick={() => {
                update(
                  (st) => assignOrcPurpose(st, purposeAsk.orcId, purposeAsk.cell, "service"),
                  { sfx: "assign" },
                );
                setPurposeAsk(null);
              }}
              className="px-btn font-pixel mt-2 w-full bg-[#2b7fd4] px-3 py-3 text-[9px] leading-4 text-white"
            >
              {pxText((lang === "es" ? purposeAsk.serviceLabel : ({
                "Curarse como paciente": "Heal as a patient",
                "Tomar algo de break": "Take a break drink",
                "Visitar el templo": "Visit the temple",
                "Dormir": "Sleep",
              } as Record<string, string>)[purposeAsk.serviceLabel] ?? purposeAsk.serviceLabel).toUpperCase())}
            </button>
            <button
              type="button"
              onClick={() => setPurposeAsk(null)}
              className="px-btn font-pixel mt-2 w-full bg-[#b13e53] px-3 py-2.5 text-[9px] text-white"
            >
              {t(lang, "cancel")}
            </button>
          </section>
        </div>
      )}

      {saveError && (
        <div
          className="px-frame fixed inset-x-3 bottom-52 z-40 mx-auto flex max-w-md items-center gap-2 bg-[#4a1420] px-2.5 py-1.5 min-[480px]:bottom-40"
          style={{ ["--frame" as string]: "#e04a5a" }}
          role="alert"
        >
          <p className="flex-1 text-base leading-4 text-white">
            {t(lang, "saveRetryToast")}
          </p>
          <button
            type="button"
            className="px-btn font-pixel shrink-0 bg-[#e04a5a] px-2 py-1.5 text-[8px] text-white"
            onClick={() => {
              // Forzar de verdad (v0.350): en la web el guardado
              // local ya salió y dirty puede estar en falso
              // aunque el servidor haya fallado.
              dirtyRef.current = true;
              flushSaveRef.current();
            }}
          >
            {t(lang, "retry")}
          </button>
        </div>
      )}

      {burnBusy && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-[#0b0820]/70 px-5"
          role="alertdialog"
          aria-label={t(lang, "burnOverlayTitle")}
          aria-busy="true"
        >
          <div
            className="px-frame px-rise w-full max-w-sm bg-[#1e1845] px-5 py-6 text-center"
            style={{ ["--frame" as string]: "#e04a5a" }}
          >
            <PxIcon name="oro" size={40} className="mx-auto" />
            <h2 className="font-pixel px-blink mt-3 text-[12px] leading-6 text-white">
              {pxText(t(lang, burnPhase === "preparing"
                ? "burnPreparingTitle"
                : burnPhase === "operator"
                  ? "burnOperatorTitle" : "burnOverlayTitle"))}
            </h2>
            <p className="mt-3 text-xl leading-6 text-[#cdbcf5]">
              {t(lang, burnPhase === "preparing"
                ? "burnPreparingBody"
                : burnPhase === "operator"
                  ? "burnOperatorBody" : "burnOverlayBody")}
            </p>
            <p className="font-pixel mt-3 text-[10px] text-[#ffcd75]"
              aria-live="polite">
              {burnElapsed}s
            </p>
          </div>
        </div>
      )}

      {txConfirm && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0b0820]/75 px-3 py-3"
          role="alertdialog"
          aria-modal="true"
          aria-label={txConfirm.title}
        >
          <div
            className="px-frame px-rise flex max-h-[94dvh] w-full max-w-md flex-col bg-[#1e1845] px-4 py-4"
            style={{ ["--frame" as string]: "#ffcd75" }}
          >
            <h2 className="font-pixel shrink-0 text-center text-[11px] leading-5 text-white">
              {pxText(txConfirm.title.toUpperCase())}
            </h2>
            <dl className="mt-3 min-h-0 flex-1 space-y-1.5 overflow-y-auto">
              {txConfirm.lines.map((line) => (
                <div
                  key={line.label}
                  className="flex items-baseline justify-between gap-3 border-b border-[#4a5fc9]/40 pb-1"
                >
                  <dt className="shrink-0 text-lg leading-5 text-[#cdbcf5]">
                    {line.label}
                  </dt>
                  <dd
                    className="text-right text-xl leading-6 text-white"
                    style={line.color ? { color: line.color } : undefined}
                  >
                    {line.value}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => answerTxConfirm(true)}
                aria-label={txConfirm.confirmLabel ?? t(lang, "txConfirmBtn")}
                className="px-btn font-pixel flex-1 py-3 text-[10px] text-[#100c26]"
                style={{
                  backgroundColor: txConfirm.confirmColor ?? "#38b764",
                }}
              >
                {pxText(txConfirm.confirmLabel ?? t(lang, "txConfirmBtn"))}
              </button>
              <button
                type="button"
                onClick={() => answerTxConfirm(false)}
                aria-label={t(lang, "cancel")}
                className="px-btn font-pixel flex-1 bg-[#4a5fc9] py-3 text-[10px] text-white"
              >
                {t(lang, "cancel")}
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingAdoption && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0b0820]/85 px-3 py-3">
          <div className="px-frame px-rise w-full max-w-md bg-[#1e1845] p-4" role="dialog" aria-modal="true">
            <h2 className="font-pixel text-center text-[11px] leading-5 text-[#ffcd75]">
              {lang === "es" ? "¿Adoptar esta partida?" : "Adopt this save?"}
            </h2>
            <p className="mt-2 text-center text-lg leading-5 text-[#cdbcf5]">
              {lang === "es"
                ? `Hay una partida ${pendingAdoption.legacy ? "de la cuenta anterior " : "sin dueño "}en este navegador: nivel ${pendingAdoption.level}, ${pendingAdoption.orcs} orcos. Se vinculará a esta wallet.`
                : `There is a ${pendingAdoption.legacy ? "previous-account " : "ownerless "}save in this browser: level ${pendingAdoption.level}, ${pendingAdoption.orcs} orcs. It will be linked to this wallet.`}
            </p>
            <div className="mt-3 flex gap-2">
              <button type="button" className="px-btn flex-1 bg-[#38b764] px-3 py-2 font-pixel text-[10px] text-[#0b0820]"
                onClick={() => { adoptionDecisionRef.current.set(pendingAdoption.key, true); if (pendingAdoption.legacy) confirmLegacyClaim(); setPendingAdoption(null); setBookVersion((v) => v + 1); }}>
                {lang === "es" ? "Adoptar" : "Adopt"}
              </button>
              <button type="button" className="px-btn flex-1 bg-[#566c9e] px-3 py-2 font-pixel text-[10px] text-white"
                onClick={() => { adoptionDecisionRef.current.set(pendingAdoption.key, false); setPendingAdoption(null); setBookVersion((v) => v + 1); }}>
                {lang === "es" ? "Partida nueva" : "New game"}
              </button>
            </div>
          </div>
        </div>
      )}

      {offline && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b0820]/80 px-3 py-3">
          {/* Anuncio offline compacto (v0.184, captura del
              usuario: el panel ocupaba casi toda la pantalla y
              la lista de subidas de nivel se salía por abajo).
              Panel centrado con altura máxima de la pantalla,
              contenido con scroll interno y botón de cerrar
              siempre visible; recursos en filas cortas de dos
              columnas y subidas resumidas por nivel. */}
          <div
            className="px-frame px-rise flex max-h-full w-full max-w-md flex-col bg-[#1e1845] p-3 sm:p-4"
            style={{ ["--frame" as string]: "#ffcd75" }}
            role="dialog"
            aria-modal="true"
            aria-label={t(lang, "whileAway")}
          >
            <h2 className="font-pixel shrink-0 text-center text-[11px] leading-5 text-[#ffcd75]">
              {t(lang, "whileAway")}
            </h2>
            <p className="mt-1 shrink-0 text-center text-lg leading-5 text-[#cdbcf5]">
              {t(lang, "awayWork", {
                time: offline.minutes >= 60
                  ? `${Math.floor(offline.minutes / 60)} h ${Math.round(offline.minutes % 60)} min`
                  : `${Math.round(offline.minutes)} min`,
              })}
            </p>
            <div className="mt-2 min-h-0 flex-1 overflow-y-auto pr-1">
              {offline.slept && (
                <p className="border-2 border-[#ffcd75]/70 bg-[#0b0820]/60 px-2.5 py-1.5 text-center text-base leading-5 text-[#ffcd75]" role="alert">
                  {t(lang, "offlineSlept", { n: offline.reassigned ?? 0 })}
                </p>
              )}
              <p className="mt-1 text-center text-sm leading-4 text-[#8fa3c9]">
                {t(lang, "offlineCapNote")}
              </p>
              <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
                {(Object.keys(offline.gains) as Resource[]).map((r) => (
                  <li key={r} className="flex items-center justify-between gap-2 text-lg leading-5">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <PxIcon name={r} size={18} />
                      <span className="truncate">{resourceName(lang, r)}</span>
                    </span>
                    <span className={offline.gains[r] >= 0 ? "text-[#a7f070]" : "text-[#ff8fa3]"}>
                      {offline.gains[r] >= 0 ? "+" : "−"}{fmt(Math.abs(offline.gains[r]), lang)}
                    </span>
                  </li>
                ))}
              </ul>
              {offline.attacks && offline.attacks.total > 0 && (
                <div className="mt-2 border-2 border-[#e04a5a]/80 bg-[#3d1420]/70 px-2.5 py-2" role="alert">
                  <p className="font-pixel text-center text-[9px] leading-4 text-[#ffb3ba]">
                    {pxText(t(lang, "offlineAttacksTitle"))}
                  </p>
                  <p className="mt-1 text-center text-lg leading-5 text-white">
                    {t(lang, "offlineAttacksLine", {
                      total: offline.attacks.total,
                      won: offline.attacks.won,
                      lost: offline.attacks.lost,
                    })}
                  </p>
                  {offline.attacks.won > 0 && (
                    <p className="text-center text-lg leading-5 text-[#a7f070]">
                      {t(lang, "offlineAttacksLoot", {
                        iron: fmt(offline.attacks.lootIron, lang),
                      })}
                      {offline.attacks.goldDrop > 0 && (
                        <span className="text-[#ffcd75]">
                          {" · "}{t(lang, "offlineAttacksGold", {
                            n: offline.attacks.goldDrop,
                          })}
                        </span>
                      )}
                    </p>
                  )}
                  {offline.attacks.lost > 0 && (
                    <p className="text-center text-lg leading-5 text-[#ffb3ba]">
                      {t(lang, "offlineAttacksStolen", {
                        food: fmt(offline.attacks.stolenFood, lang),
                        iron: fmt(offline.attacks.stolenIron, lang),
                      })}
                      {offline.attacks.stolenGold > 0 && (
                        <>{" · "}{t(lang, "offlineAttacksStolenGold", {
                          n: offline.attacks.stolenGold,
                        })}</>
                      )}
                    </p>
                  )}
                  {offline.attacks.roomsDamaged.length > 0 && (
                    <p className="text-center text-base leading-5 text-[#ffcd75]">
                      {t(lang, "offlineAttacksDamage", {
                        list: offline.attacks.roomsDamaged.slice(0, 4)
                          .map((r) => `${roomName(lang, r.room)} −${fmt(r.damage, lang)}`)
                          .join(", "),
                      })}
                    </p>
                  )}
                  {offline.attacks.orcsHurt > 0 && (
                    <p className="text-center text-base leading-5 text-[#cdbcf5]">
                      {t(lang, "offlineAttacksHurt", {
                        n: offline.attacks.orcsHurt,
                      })}
                    </p>
                  )}
                  {offline.attacks.prisoners > 0 && (
                    <p className="text-center text-base leading-5 text-[#a7f070]">
                      {t(lang, "offlineAttacksPrisoners", {
                        n: offline.attacks.prisoners,
                      })}
                    </p>
                  )}
                  <p className="mt-0.5 text-center text-sm leading-4 text-[#8fa3c9]">
                    {t(lang, "offlineAttacksNote")}
                  </p>
                </div>
              )}
              {offline.xpGained > 0 && (
                <div className="mt-2 text-center">
                  <p className="text-lg leading-5 text-[#cdbcf5]">
                    {t(lang, "offlineXp", { xp: fmt(offline.xpGained, lang) })}
                  </p>
                  {offline.levelUps.length > 0 && (
                    <>
                      <p className="mt-0.5 text-lg leading-5 text-[#ffcd75]">
                        {t(lang, "offlineLevelUps", { n: offline.levelUps.length })}
                        {" · "}
                        {[...offline.levelUps.reduce(
                          (byLevel, u) => byLevel.set(
                            u.level, (byLevel.get(u.level) ?? 0) + 1,
                          ),
                          new Map<number, number>(),
                        ).entries()]
                          .sort((a, b) => b[0] - a[0])
                          .map(([level, count]) =>
                            `${t(lang, "levelShort")} ${level} ×${count}`)
                          .join(" · ")}
                      </p>
                      <p className="mt-0.5 text-base leading-5 text-[#8fa3c9]">
                        {offline.levelUps.slice(0, 3)
                          .map((u) => `${u.name} → ${t(lang, "levelShort")} ${u.level}`)
                          .join(", ")}
                        {offline.levelUps.length > 3 &&
                          `, ${t(lang, "offlineAndMore", { n: offline.levelUps.length - 3 })}`}
                      </p>
                    </>
                  )}
                </div>
              )}
              {offline.notes.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {offline.notes.map((note, i) => (
                    <li key={i} className="border-2 border-[#ffcd75]/70 bg-[#0b0820]/60 px-2.5 py-1 text-base leading-5 text-[#ffcd75]">
                      {engineText(lang, note)}
                    </li>
                  ))}
                </ul>
              )}
              {offline.trained.length > 0 && (
                <div className="mt-2 border-t-2 border-[#4a5fc9] pt-1.5">
                  <p className="text-center text-base leading-5 text-[#cdbcf5]">
                    {t(lang, "offlineTrained")}
                  </p>
                  <ul className="mt-0.5 grid grid-cols-2 gap-x-4">
                    {offline.trained.slice(0, 6).map((tr, i) => (
                      <li key={i} className="flex items-center justify-between gap-2 text-lg leading-5">
                        <span className="truncate">{tr.name}</span>
                        <span className="text-[#a7f070]">
                          +{tr.amount} {statCode(lang, tr.stat)}
                          {tr.cost > 0 && <span className="text-[#ffcd75]"> −{tr.cost}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {offline.trained.length > 6 && (
                    <p className="text-center text-base leading-5 text-[#8fa3c9]">
                      {t(lang, "offlineAndMore", { n: offline.trained.length - 6 })}
                    </p>
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setOffline(null)}
              className="px-btn font-pixel mt-3 w-full shrink-0 bg-[#38b764] py-2.5 text-[10px] text-[#100c26]"
            >
              {t(lang, "workBtn")}
            </button>
          </div>
        </div>
      )}

      {welcomeBox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b0820]/80 px-4">
          <div
            className="px-frame px-rise w-full max-w-sm bg-[#1e1845] p-4 text-center"
            style={{ ["--frame" as string]: "#c026d3" }}
            role="alertdialog"
            aria-label={t(lang, "refWelcomeTitle")}
          >
            <div className="flex justify-center" aria-hidden>
              <PxIcon name="regalo" size={56} />
            </div>
            <h2 className="font-pixel mt-2 text-[12px] leading-6 text-[#ffcd75]">
              {pxText(t(lang, "refWelcomeTitle"))}
            </h2>
            <p className="mt-2 flex items-center justify-center gap-2 text-2xl leading-7 text-white">
              <PxIcon name="hierro" size={24} />
              +{fmt(welcomeBox.iron, lang)}
              {welcomeBox.goldBonus > 0 && (
                <span className="flex items-center gap-1.5 text-[#ffcd75]">
                  <PxIcon name="oro" size={24} />
                  +{welcomeBox.goldBonus}
                </span>
              )}
            </p>
            {welcomeBox.itemId && (() => {
              const item = SHOP.find((i) => i.id === welcomeBox.itemId);
              if (!item) return null;
              const rarityColor = item.rarity
                ? RARITY_COLORS[item.rarity] : "#c026d3";
              return (
                <div
                  className="mx-auto mt-3 flex max-w-[240px] flex-col items-center border-[3px] border-black bg-[#100c26] px-3 py-3"
                  style={{ boxShadow: `inset 0 0 0 2px ${rarityColor}` }}
                >
                  <PxIcon name={item.icon} size={72} alt={shopName(lang, item.id)} animated glow={rarityColor} />
                  <p className="font-pixel mt-2 text-[10px] leading-5 text-white">
                    {pxText(shopName(lang, item.id).toUpperCase())}
                  </p>
                  {item.rarity && (
                    <span
                      className="font-pixel mt-1.5 px-1.5 py-0.5 text-[8px] leading-4 text-[#100c26]"
                      style={{ backgroundColor: rarityColor }}
                    >
                      {pxText(rarityName(lang, item.rarity).toUpperCase())}
                    </span>
                  )}
                  <p className="mt-1.5 text-lg leading-5 text-[#cdbcf5]">
                    {shopDesc(lang, item.id)}
                  </p>
                </div>
              );
            })()}
            <p className="mt-1 text-xl leading-6 text-[#cdbcf5]">
              {t(lang, "refWelcomeBody", {
                gold: fmt(welcomeBox.iron, lang),
                goldBonus: welcomeBox.goldBonus > 0
                  ? lang === "es"
                    ? ` y ${welcomeBox.goldBonus} de oro`
                    : ` and ${welcomeBox.goldBonus} gold`
                  : "",
                item: shopName(lang, welcomeBox.itemId),
              })}
            </p>
            <button
              type="button"
              onClick={() => setWelcomeBox(null)}
              className="px-btn font-pixel mt-4 w-full bg-[#38b764] py-3 text-[10px] text-[#100c26]"
            >
              {t(lang, "refWelcomeBtn")}
            </button>
          </div>
        </div>
      )}

      {game.coinMigrationNotice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b0820]/80 px-4">
          <div
            className="px-frame px-rise w-full max-w-sm bg-[#1e1845] p-4 text-center"
            style={{ ["--frame" as string]: "#ffcd75" }}
            role="alertdialog"
            aria-label={t(lang, "coinMigrationTitle")}
          >
            <div className="flex items-center justify-center gap-3" aria-hidden>
              <PxIcon name="hierro" size={44} />
              <PxIcon name="oro" size={44} />
            </div>
            <h2 className="font-pixel mt-2 text-[11px] leading-5 text-[#ffcd75]">
              {pxText(t(lang, "coinMigrationTitle"))}
            </h2>
            <p className="mt-2 flex items-center justify-center gap-4 text-2xl leading-7 text-white">
              <span className="flex items-center gap-1.5">
                <PxIcon name="hierro" size={24} />
                {fmt(game.coinMigrationNotice.iron, lang)}
              </span>
              <span className="flex items-center gap-1.5 text-[#ffcd75]">
                <PxIcon name="oro" size={24} />
                {fmt(game.coinMigrationNotice.goldKept, lang)}
              </span>
            </p>
            <p className="mt-1 text-xl leading-6 text-[#cdbcf5]">
              {t(lang, "coinMigrationBody", {
                before: fmt(game.coinMigrationNotice.goldBefore, lang),
                gold: fmt(game.coinMigrationNotice.goldKept, lang),
                iron: fmt(game.coinMigrationNotice.iron, lang),
              })}
            </p>
            <button
              type="button"
              onClick={() => update((s) => { s.coinMigrationNotice = null; })}
              className="px-btn font-pixel mt-4 w-full bg-[#38b764] py-3 text-[10px] text-[#100c26]"
            >
              {t(lang, "coinMigrationBtn")}
            </button>
          </div>
        </div>
      )}

      {portraitPhone && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center px-5"
          style={{
            background:
              "radial-gradient(100% 70% at 50% 30%, #2a1e5e 0%, #171233 55%, #0b0820 100%)",
          }}
          role="alertdialog"
          aria-label={t(lang, "rotateAria")}
        >
          <div
            className="px-frame px-rise w-full max-w-sm bg-[#1e1845] px-5 py-6 text-center"
            style={{ ["--frame" as string]: "#2b7fd4" }}
          >
            <div className="mx-auto mb-4 flex h-28 items-center justify-center" aria-hidden>
              <div
                className="px-rotate-phone flex h-24 w-14 flex-col items-center justify-center border-4 border-black bg-[#101736]"
                style={{ boxShadow: "inset 0 0 0 2px #41a6f6, inset 0 3px 0 rgba(255,255,255,0.4)" }}
              >
                <PxIcon name="orco" size={36} />
                <span className="mt-1 block h-1.5 w-6 bg-[#5ce1ff]" />
              </div>
            </div>
            <h2 className="font-pixel text-[13px] leading-6 text-white">
              {t(lang, "rotateTitle")}
            </h2>
            <p className="mt-3 text-xl leading-6 text-[#cdbcf5]">
              {t(lang, "rotateBody")}
            </p>
            <button
              type="button"
              onClick={() => void tryLandscapeLock(true)}
              className="px-btn font-pixel mt-5 w-full bg-[#ffc21f] py-3.5 text-[10px] leading-4 text-[#100c26]"
            >
              {t(lang, "rotateBtn")}
            </button>
            {t(lang, "rotateHint") && (
              <p className="mt-3 text-lg leading-5 text-[#cdbcf5]">
                {t(lang, "rotateHint")}
              </p>
            )}
          </div>
        </div>
      )}

      {sheet && (
        <SheetShell title={sheetTitle(sheet, game, lang)} lang={lang} onClose={() => setSheet(null)} onBack={sheetHistory.length > 0 ? goBackSheet : undefined}>
          {sheet.kind === "build" && (
            <BuildSheet game={game} lang={lang} cell={sheet.cell} burnBusy={burnBusy}
              onFloorBreak={(floor, orcIds) => {
                // v0.398: si este piso ya tiene un gasto pagado
                // sin entregar, se entrega ese (los orcos se
                // ponen a picar) en vez de crear otra intención
                // y responder «ya está pagado o en curso» sin
                // que se vea ningún orco picando.
                void (async () => {
                  try {
                    await recoverBurnIntents();
                  } catch {
                    // Sin recuperación se sigue con el gasto normal.
                  }
                  const g = gameRef.current;
                  if (g && (g.floorBreak?.floor === floor ||
                      isFloorBroken(g, floor))) {
                    setSheet(null);
                    return;
                  }
                  // Piso ya pagado sin entregar (v0.399): si
                  // queda una intención de este piso quemada/
                  // reclamada (o firmada en local) y la
                  // recuperación no la entregó esta vez, NO se
                  // crea otro gasto: sería cobrar otra vez o
                  // chocar con el duplicado («ya está pagado
                  // o en curso») sin que nadie pique. Se avisa
                  // y la recuperación lo entrega sin cobrar.
                  const pendingLocal = loadPendingBurnDeliveries()
                    .some((x) => x.wallet === currentWalletAddress() &&
                      x.descriptor.type === "floorBreak" &&
                      x.descriptor.floor === floor && !!x.txHash);
                  let paidPending = pendingLocal;
                  if (!paidPending) {
                    try {
                      const intents = await fetchBurnIntents();
                      paidPending = intents.some((x) =>
                        x.descriptor.type === "floorBreak" &&
                        x.descriptor.floor === floor &&
                        !(g?.appliedBurnIntentIds ?? []).includes(x.id) &&
                        (x.status === "burned" ||
                          x.status === "claimed" ||
                          x.status === "no_burn_required"));
                    } catch {
                      // Sin lectura se sigue con el gasto normal;
                      // el servidor bloquea el duplicado igual.
                    }
                  }
                  if (paidPending) {
                    showToast(lang === "en"
                      ? "That floor is already paid: it will be broken without charging you again."
                      : "Ese piso ya está pagado: se romperá sin cobrarte otra vez.");
                    return;
                  }
                  // Romper piso desde el 5 cuesta oro (v0.384):
                  // quema con intención como construir premium;
                  // sin oro (pisos 2-4) va directo.
                  const ok = await spendWithBurn(
                    "upgrade", floorBreakGoldCost(floor),
                    (s, paid) => startFloorBreak(s, floor, orcIds, Date.now(), paid),
                    { sfx: "build", confirmTitle: lang === "en" ? `Break floor ${floor + 1}` : `Romper piso ${floor + 1}`, descriptor: { type: "floorBreak", floor, orcIds } },
                  );
                  if (ok) setSheet(null);
                })();
              }}
              onFloorBreakCancel={() => {
                update((s) => cancelFloorBreak(s), { sfx: "demolish" });
              }}
              onCancelDig={() => { update((s) => cancelDig(s, sheet.cell), { sfx: "demolish" }); setSheet(null); }}
              onAccelerateDig={() => {
                const job = digJobAt(game, sheet.cell);
                // Pago ya quemado sin entregar (v0.256): se
                // completa la aceleración, no se cobra otra vez.
                const pendingPaid = loadPendingBurnDeliveries().some(
                  (p) => p.wallet === currentWalletAddress() &&
                    p.descriptor.type === "accelerateDig" &&
                    p.descriptor.cell === sheet.cell,
                );
                if (pendingPaid) {
                  void recoverBurnIntents().then(() => {
                    if (!digJobAt(gameRef.current ?? game, sheet.cell))
                      setSheet(null);
                  });
                  return;
                }
                const price = job ? digAccelerateGoldCost(job) : 0;
                // Gasto premium = intención burnItem (v0.256):
                // con "upgrade" la quema premium no verificaba
                // contra la intención y nunca se entregaba.
                void spendWithBurn(
                  "item", price,
                  (s, paid) => accelerateDig(s, sheet.cell, Date.now(), paid, price),
                  { sfx: "build", burstCell: sheet.cell, burstKind: "build", confirmTitle: lang === "en" ? "Speed up digging" : "Acelerar excavación", descriptor: { type: "accelerateDig", cell: sheet.cell, remaining: job ? Math.max(0, 1 - job.progress / Math.max(1, job.total)) : 0 } },
                ).then((ok) => { if (ok) setSheet(null); });
              }}
              onBuild={(type, orcIds) => {
              // Excavar con tiempo (v0.242): los orcos elegidos
              // pican la celda; la Fundición quema su oro de una
              // vez (v0.186) al empezar la excavación.
              void spendWithBurn(
                "upgrade", buildGoldCost(type),
                (s, paid) => startDig(s, sheet.cell, type, orcIds, Date.now(), paid),
                { sfx: "build", confirmTitle: t(lang, "txBuildTitle", { room: roomName(lang, type) }), descriptor: { type: "build", cell: sheet.cell, roomType: type } },
              ).then((ok) => { if (ok) setSheet(null); });
            }} />
          )}
          {sheet.kind === "room" && (
            <RoomSheet
              game={game}
              lang={lang}
              cell={sheet.cell}
              frame={frame}
              burnBusy={burnBusy}
              claimSmelteryBusy={claimSmelteryBusy}
              smelteryMintQueued={goldEconomy?.pendingSmelteryMint ?? 0}
              smelteryLastMint={goldEconomy?.lastSmelteryMint ?? null}
              onClaimSmeltery={() => void claimSmeltery()}
              onRoomAction={(fn) => update(fn)}
              onTempleBlessing={() => {
                void spendWithBurn("item", 5, (s, paid) => templeBlessing(s, paid), {
                  sfx: "upgrade",
                  confirmTitle: lang === "en" ? "Temple blessing" : "Bendición del templo",
                  descriptor: { type: "templeBlessing" },
                });
              }}
              onUpgrade={() => {
                // Mejorar con oro quema de una vez (v0.186).
                const room = game.cells[sheet.cell];
                void spendWithBurn(
                  "upgrade", room ? upgradeGoldCost(room) : 0,
                  (s, paid) => upgradeRoom(s, sheet.cell, paid),
                  { burstCell: sheet.cell, burstKind: "upgrade", sfx: "upgrade", confirmTitle: t(lang, "txUpgradeTitle", { room: room ? roomName(lang, room.type) : "", level: (room?.level ?? 0) + 1 }), descriptor: { type: "upgrade", cell: sheet.cell, roomType: room?.type ?? "", level: room?.level ?? 0 } },
                );
              }}
              onRebuild={() =>
                update((s) => rebuildRoom(s, sheet.cell), {
                  burstCell: sheet.cell, burstKind: "build", sfx: "build",
                })
              }
              onRepair={() =>
                update((s) => repairRoom(s, sheet.cell), {
                  burstCell: sheet.cell, burstKind: "upgrade", sfx: "upgrade",
                })
              }
              onDemolish={() => {
                update((s) => demolishRoom(s, sheet.cell, Date.now()), {
                  burstCell: sheet.cell, burstKind: "demolish", sfx: "demolish",
                });
                setSheet(null); // cerrar para ver los escombros y el hierro
              }}
              onOrc={(id) => setSheet({ kind: "orc", id })}
              onAssign={(orcId) => requestAssign(orcId, sheet.cell)}
              onUnassign={(orcId) => update((s) => assignOrc(s, orcId, null), { sfx: "unassign" })}
              onAcceptCandidate={(id) => update((s) => acceptCandidate(s, id, Date.now()))}
              onRejectCandidate={(id) => update((s) => rejectCandidate(s, id), { sfx: "unassign" })}
              onRerollCandidates={() => void spendWithBurn("item", REROLL_CANDIDATES_GOLD_COST, (s, paid) => rerollCandidates(s, Date.now(), paid), { sfx: "objective", confirmTitle: t(lang, "txRerollCandidatesTitle"), descriptor: { type: "rerollCandidates" } })}
              onRoomLogs={() => setSheet({ kind: "salas" })}
            />
          )}
          {sheet.kind === "orc" && (
            <OrcSheet
              game={game}
              lang={lang}
              orcId={sheet.id}
              frame={frame}
              onAssignMode={() => {
                setAssigning(sheet.id);
                setSheet(null);
              }}
              onAssignRoom={(cell) => {
                requestAssign(sheet.id, cell);
                setSheet(null);
              }}
              onUnassign={() => update((s) => assignOrc(s, sheet.id, null), { sfx: "unassign" })}
              onEquip={(itemId) => void (async () => {
                const orc = game.orcs.find((o) => o.id === sheet.id);
                const item = SHOP.find((i) => i.id === itemId);
                const previous = orc && item?.stat ? orc.equip[item.stat] : null;
                if (!await consumeTradeItem(game, itemId, true)) {
                  showToast(CONSUME_FAILED_MSG[lang]);
                  return;
                }
                update((s) => {
                  s.socialDeliveryConsumed ??= {};
                  s.socialDeliveryConsumed[itemId] =
                    (s.socialDeliveryConsumed[itemId] ?? 0) + 1;
                  return equipItem(s, sheet.id, itemId);
                }, { sfx: "equip" });
                if (previous) void inventoryRelease(previous).catch(() => undefined);
              })()}
              onPotion={() => void (async () => {
                if (!await consumeTradeItem(game, "pocion_salud", false)) {
                  showToast(CONSUME_FAILED_MSG[lang]);
                  return;
                }
                update((s) => {
                  s.socialDeliveryConsumed ??= {};
                  s.socialDeliveryConsumed.pocion_salud =
                    (s.socialDeliveryConsumed.pocion_salud ?? 0) + 1;
                  return usePotion(s, sheet.id);
                }, { sfx: "potion" });
              })()}
              onReviveGold={() => void spendWithBurn("item", REVIVE_GOLD_COST, (s, paid) => reviveWithGold(s, sheet.id, Date.now(), paid), { sfx: "revive", confirmTitle: t(lang, "txReviveTitle", { name: game.orcs.find((o) => o.id === sheet.id)?.name ?? "" }), descriptor: { type: "reviveGold", orcId: sheet.id } })}
              onFinishTrain={() => void spendWithBurn("item", FINISH_TRAIN_GOLD_COST, (s, paid) => finishTrainingWithGold(s, sheet.id, Date.now(), paid), { sfx: "train", confirmTitle: t(lang, "txFinishTrainTitle", { name: game.orcs.find((o) => o.id === sheet.id)?.name ?? "" }), descriptor: { type: "finishTrain", orcId: sheet.id } })}
              onUseItem={(itemId) => void (async () => {
                if (!await consumeTradeItem(game, itemId, false)) {
                  showToast(CONSUME_FAILED_MSG[lang]);
                  return;
                }
                update((s) => {
                  s.socialDeliveryConsumed ??= {};
                  s.socialDeliveryConsumed[itemId] =
                    (s.socialDeliveryConsumed[itemId] ?? 0) + 1;
                  return useItem(s, itemId, sheet.id, Date.now());
                }, { sfx: "potion" });
              })()}
              onBreak={() => update((s) => {
                const target = s.orcs.find((o) => o.id === sheet.id);
                return target
                  ? startBreak(s, target, Date.now(), true)
                  : { ok: false, msg: "Orco no encontrado." };
              }, { sfx: "assign" })}
              onWake={() => update((s) => wakeOrc(s, sheet.id, Date.now()), { sfx: "assign" })}
              onBanish={() => {
                const orc = game.orcs.find((o) => o.id === sheet.id);
                for (const itemId of Object.values(orc?.equip ?? {})) {
                  if (itemId) void inventoryRelease(itemId).catch(() => undefined);
                }
                update((s) => banishOrc(s, sheet.id, Date.now()), { sfx: "demolish" });
                if (assigning === sheet.id) setAssigning(null);
                setSheet(null);
              }}
            />
          )}
          {sheet.kind === "orcos" && (
            <OrcosSheet game={game} lang={lang} frame={frame} onOrc={(id) => setSheet({ kind: "orc", id })} />
          )}
          {sheet.kind === "tienda" && (
            <TiendaSheet
              game={game}
              lang={lang}
              burnBusy={burnBusy}
              walletAddress={currentUserId}
              onBuy={(id, qty) => {
                // Comprar hasta 5 ítems quema el oro de una vez
                // en una sola transacción (v0.186); la ventana
                // emergente de la tienda ya confirmó cantidad,
                // coste exacto y saldo resultante.
                const item = SHOP.find((i) => i.id === id);
                return spendWithBurn(
                  "item", item ? shopPriceTotal(game, item, qty) : 0,
                  (s, paid) => buyItem(s, id, paid, qty),
                  { sfx: "buy", skipConfirm: true,
                    shownOnChain: Math.min(
                      item ? shopPriceTotal(game, item, qty) : 0,
                      Math.max(0, game.ggoldBalance ?? 0)),
                    descriptor: { type: "buyItem", itemId: id, qty, orcs: game.orcs.length } },
                );
              }}
              onUse={(id) => void (async () => {
                if (!await consumeTradeItem(game, id, false)) {
                  showToast(CONSUME_FAILED_MSG[lang]);
                  return;
                }
                update((s) => {
                  s.socialDeliveryConsumed ??= {};
                  s.socialDeliveryConsumed[id] =
                    (s.socialDeliveryConsumed[id] ?? 0) + 1;
                  return useItem(s, id, undefined, Date.now());
                }, { sfx: "potion" });
              })()}
            />
          )}
          {sheet.kind === "oro" && (
            <GoldShopSheet
              game={game}
              lang={lang}
              walletAddress={currentUserId}
              chainId={walletState.chainId}
              referrerAddress={referrals?.referredByAddress ?? ""}
              onConnectWallet={() => void onConnectWallet()}
              onSwitchChain={() => void onSwitchChain()}
              purchases={goldPurchases}
              movements={goldMovements}
              ledger={goldLedger}
              serverOffsetMs={goldServerOffsetMs}
              historyError={goldHistoryError}
              historyBusy={goldHistoryBusy}
              onPurchases={applyGoldPurchases}
              onRefreshHistory={() => void refreshGoldHistory()}
              economy={goldEconomy}
              onRequestTxConfirm={requestTxConfirm}
              onSold={(amount, economy) => {
                if (economy) setGoldEconomy(economy);
                update((state) => {
                  setUnifiedGold(state, displayGold(state) - amount);
                });
              }}
              onBurned={(kind, amount, economy) => {
                if (economy) setGoldEconomy(economy);
                update((state) => {
                  if (kind === "item") {
                    state.goldPendingBurnItem = Math.max(
                      0, (state.goldPendingBurnItem ?? 0) - amount,
                    );
                  } else {
                    state.goldPendingBurnUpgrade = Math.max(
                      0, (state.goldPendingBurnUpgrade ?? 0) - amount,
                    );
                  }
                  // v0.278: el saldo visible ya bajó al gastar
                  // (spendGold); quemar la pendiente no lo baja
                  // otra vez.
                });
              }}
              onBankBalance={(value) => {
                update((state) => {
                  // v0.313: el saldo de cadena no incluye el
                  // oro inicial, lo ganado acreditado aún sin
                  // entrar al Banco ni lo pendiente de
                  // acreditar, ni descuenta lo gastado/quemado
                  // sin liquidar; pisar el visible con el de
                  // cadena hacía bajar la cifra al abrir el
                  // Banco. Misma fórmula que tras la sync.
                  setUnifiedGold(state, Math.max(0, value +
                    (state.goldStartCreditKnown ?? 0) +
                    (state.goldEarnedUncreditedKnown ?? 0) +
                    (state.goldPendingEarned ?? 0) -
                    (state.goldPendingSpent ?? 0) -
                    (state.goldPendingBurnItem ?? 0) -
                    (state.goldPendingBurnUpgrade ?? 0)));
                });
              }}
            />
          )}
          {sheet.kind === "objetivos" && (
            <ObjetivosSheet
              game={game}
              lang={lang}
              onClaim={(id) => update((s) => claimObjective(s, id), { sfx: "objective" })}
              onClaimMission={(period, id) =>
                update((s) => claimMission(s, period, id, Date.now()), { sfx: "objective" })
              }
              onRerollMissions={(period) =>
                void spendWithBurn(
                  "item", REROLL_MISSIONS_GOLD_COST[period],
                  (s, paid) => rerollMissions(s, period, Date.now(), paid),
                  { sfx: "objective", confirmTitle: t(lang, "txRerollMissionsTitle"), descriptor: { type: "rerollMissions", period } },
                )
              }
            />
          )}
          {sheet.kind === "social" && (
            <SocialSheet game={game} lang={lang} onRequestTxConfirm={requestTxConfirm} onGame={(fn) => update(fn, { sfx: "objective" })} />
          )}
          {sheet.kind === "anuncios" && <AnunciosSheet lang={lang} />}
          {sheet.kind === "hierro" && (
            <IronHistorySheet game={game} lang={lang} netPerMin={d.net.hierro} />
          )}
          {sheet.kind === "referidos" && (
            <ReferidosSheet
              lang={lang}
              state={referrals}
              error={referralsError}
              busy={referralsBusy}
              onRetry={() => void refreshReferrals()}
              onClaim={() => void onClaimReferrals()}
              onCopy={(text) => void copyText(text)}
            />
          )}
          {sheet.kind === "perfil" && (
            <PerfilSheet
              game={game}
              lang={lang}
              frame={frame}
              onSaveName={(name) => {
                const clean = name.trim().slice(0, 24);
                if (!clean) return;
                const st = nameChangeState(game, Date.now());
                if (st.cost === 0 || clean === game.playerName) {
                  update((s) => renamePlayer(s, clean));
                  return;
                }
                if (st.nextAt) {
                  showToast(lang === "en"
                    ? `You can change your username again on ${new Date(st.nextAt).toLocaleDateString("en-GB")} (every 7 days, ${NAME_CHANGE_GOLD_COST} gold).`
                    : `Podrás cambiar tu nombre el ${new Date(st.nextAt).toLocaleDateString("es-ES")} (cada 7 días, ${NAME_CHANGE_GOLD_COST} de oro).`);
                  gameAudio.play("error");
                  return;
                }
                void spendWithBurn(
                  "item", NAME_CHANGE_GOLD_COST,
                  (s, paid) => renamePlayer(s, clean, Date.now(), paid),
                  {
                    sfx: "upgrade",
                    confirmTitle: lang === "en" ? "Change username" : "Cambiar nombre de usuario",
                    descriptor: { type: "renamePlayer", name: clean },
                  },
                );
              }}
              onTribe={() => setSheet({ kind: "orcos" })}
              onInvite={() => setSheet({ kind: "referidos" })}
              walletState={walletState}
              walletBusy={walletBusy}
              walletError={walletError}
              onConnectWallet={(optionId) => void onConnectWallet(optionId)}
              onDisconnectWallet={() => void onDisconnectWallet()}
              onSwitchChain={() => void onSwitchChain()}
            />
          )}
          {sheet.kind === "salas" && (
            <RoomUseSheet
              game={game}
              lang={lang}
              onRoom={(cell) => setSheet({ kind: "room", cell })}
            />
          )}
          {sheet.kind === "ajustes" && (
            <AjustesSheet
              game={game}
              lang={lang}
              settings={settings}
              onSettings={updateSettings}
              perf={perf}
              paused={paused}
              onTogglePause={togglePause}
              onRoomLogs={() => setSheet({ kind: "salas" })}
              walletState={walletState}
              walletBusy={walletBusy}
              walletError={walletError}
              onConnectWallet={(optionId) => void onConnectWallet(optionId)}
              onDisconnectWallet={() => void onDisconnectWallet()}
              onSwitchChain={() => void onSwitchChain()}
            />
          )}
        </SheetShell>
      )}
    </div>
  );
}

function sheetTitle(sheet: NonNullable<Sheet>, game: GameState, lang: Lang): string {
  switch (sheet.kind) {
    case "build": return t(lang, "digRoom");
    case "room": {
      const room = game.cells[sheet.cell];
      return room ? roomName(lang, room.type).toUpperCase() : t(lang, "roomFallback");
    }
    case "orc": {
      const orc = game.orcs.find((o) => o.id === sheet.id);
      return orc ? orc.name.toUpperCase() : t(lang, "orcFallback");
    }
    case "orcos": return t(lang, "tribe");
    case "tienda": return t(lang, "shop");
    case "oro": return t(lang, "buyGoldTitle");
    case "objetivos": return t(lang, "questsTitle");
    case "anuncios": return t(lang, "newsTitle");
    case "hierro": return lang === "es" ? "HISTORIAL DE HIERRO" : "IRON HISTORY";
    case "salas": return lang === "es" ? "LOGS DE SALAS" : "ROOM LOGS";
    case "ajustes": return t(lang, "settingsTitle");
    case "perfil": return t(lang, "profile");
    case "referidos": return t(lang, "refTitle");
    case "social": return lang === "es" ? "COMERCIO" : "TRADE";
  }
}

/** Ojo pixel para ocultar/mostrar la barra superior. */
function EyeIcon({ hidden }: { hidden: boolean }) {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden focusable="false" style={{ imageRendering: "pixelated" }}>
      <path d="M2 12 L6 6 H18 L22 12 L18 18 H6 Z" fill="#f4f4f4" stroke="#0b0820" strokeWidth="2" />
      <rect x="9" y="9" width="6" height="6" fill={hidden ? "#8fa3c9" : "#2b7fd4"} stroke="#0b0820" strokeWidth="1.5" />
      {hidden && <path d="M3 21 L21 3" stroke="#ff6b7a" strokeWidth="3" />}
    </svg>
  );
}

function HudChip({
  icon, label, value, rate, danger, badge, accent, capacity, raw, grow = 1,
  rateAlways, badgeAlways, valueColor, ariaExtra, compact, onDetail,
}: {
  grow?: number;
  icon: string;
  label: string;
  value: string;
  rate?: number;
  danger?: boolean;
  badge?: string;
  accent: string;
  capacity?: [number, number];
  raw?: number;
  rateAlways?: boolean;
  /** Aviso que se queda también en pantallas pequeñas
   *  (orcos sin sala): los demás avisos se ocultan bajo
   *  1100px para que nunca se pisen (v0.161). */
  badgeAlways?: boolean;
  valueColor?: string;
  ariaExtra?: string;
  /** Chip del modo ocultar: ancho a medida, sin barra de capacidad. */
  compact?: boolean;
  /** Long-press (o toque): tarjeta con genera/consume por min y hora. */
  onDetail?: () => void;
}) {
  // Pulso breve del número cuando el contador salta (construir, vender…):
  // el cambio se nota al instante, sin esperar al tick.
  const prevRaw = useRef(raw);
  const [pop, setPop] = useState(false);
  useEffect(() => {
    if (raw !== undefined && prevRaw.current !== undefined && Math.abs(raw - prevRaw.current) >= 5) {
      setPop(true);
      const id = window.setTimeout(() => setPop(false), 450);
      prevRaw.current = raw;
      return () => window.clearTimeout(id);
    }
    prevRaw.current = raw;
    return undefined;
  }, [raw]);
  // Long-press de 450 ms: abre el detalle sin esperar a soltar.
  const pressTimer = useRef<number | null>(null);
  const longPressed = useRef(false);
  const clearPress = () => {
    if (pressTimer.current !== null) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };
  return (
    <button
      type="button"
      data-hud-chip={icon}
      onClick={() => {
        // Si ya abrió el long-press, el clic al soltar no lo cierra.
        if (longPressed.current) {
          longPressed.current = false;
          return;
        }
        onDetail?.();
      }}
      onPointerDown={() => {
        clearPress();
        longPressed.current = false;
        pressTimer.current = window.setTimeout(() => {
          pressTimer.current = null;
          longPressed.current = true;
          onDetail?.();
        }, 450);
      }}
      onPointerUp={clearPress}
      onPointerLeave={clearPress}
      onPointerCancel={clearPress}
      onContextMenu={(e) => e.preventDefault()}
      className={`hud-chip flex items-center text-left ${compact ? "hud-chip-compact" : ""}`}
      style={{ ["--chip" as string]: accent, flexGrow: compact ? 0 : grow }}
      aria-label={`${label} ${value}${rate !== undefined ? `, ${fmtRate(rate)}` : ""}${badge ? `, ${badge}` : ""}${ariaExtra ? `, ${ariaExtra}` : ""}`}
    >
      <PxIcon name={icon} size={24} className="hud-icon" />
      <span className="flex min-w-0 flex-col justify-center">
        <span className={`hud-value font-pixel whitespace-nowrap leading-4 ${danger ? "px-blink text-[#ff6b7a]" : "text-white"} ${pop ? "px-chip-pop" : ""}`} style={{ textShadow: "2px 2px 0 #0b0820", color: danger ? undefined : valueColor }}>
          {capacity && value.includes("/") ? (
            <>{value.split("/")[0]}<span className="hud-cap">/{value.split("/")[1]}</span></>
          ) : value}
        </span>
        {(rate !== undefined || badge) && (
          <span
            className={`font-pixel whitespace-nowrap text-[7px] leading-3 ${badge ? `hud-badge ${badgeAlways ? "hud-badge-always" : ""} px-blink text-[#ffcd75]` : `${rateAlways ? "hud-rate-always" : "hud-rate"} ${rate !== undefined && rate >= 0 ? "text-[#a7f070]" : "text-[#ef7d57]"}`}`}
            style={!badge && valueColor ? { color: valueColor } : undefined}
          >
            {badge ?? (rate !== undefined ? fmtRate(rate) : "")}
          </span>
        )}
      </span>
      {capacity && !compact && (
        <span className="capacity-track absolute inset-x-0 bottom-0 block h-[4px]" aria-hidden>
          <span
            className="capacity-fill block h-full"
            style={{
              width: `${Math.max(0, Math.min(100, (capacity[0] / Math.max(1, capacity[1])) * 100))}%`,
              backgroundColor: danger ? "#e04a5a" : accent,
            }}
          />
        </span>
      )}
    </button>
  );
}

/**
 * Tarjeta de detalle de un recurso (long-press en el HUD): cuánto
 * se genera por minuto y por hora, cuánto se consume y el neto.
 * Desaparece a los 10 s o al tocar cualquier otra cosa (lo maneja
 * el efecto en App). Los valores se leen en vivo del motor.
 */
function RateDetailCard({
  kind, lang, game, prod, net, cap, happinessAvg, healthAvg,
}: {
  kind: RateDetailKind;
  lang: Lang;
  game: GameState;
  prod: Record<Resource, number>;
  net: Record<Resource, number>;
  cap: number;
  happinessAvg: number;
  healthAvg: number;
}) {
  const isResource = kind !== "poblacion" && kind !== "felicidad" && kind !== "vida";
  const title = isResource
    ? t(lang, "rateDetailTitle", {
        resource: resourceName(lang, kind as Resource),
        amount: fmt(game.resources[kind as Resource], lang),
      })
    : kind === "poblacion"
      ? `${t(lang, "population")} · ${game.orcs.length}/${cap}`
      : kind === "felicidad"
        ? `${t(lang, "happiness")} · ${Math.round(happinessAvg)}%`
        : `${t(lang, "health")} · ${Math.round(healthAvg)}%`;
  const rows = isResource
    ? (() => {
        const produced = prod[kind as Resource];
        const consumed = produced - net[kind as Resource];
        return [
          { label: t(lang, "rateProduced"), perMin: produced, color: "#a7f070" },
          { label: t(lang, "rateConsumed"), perMin: -consumed, color: "#ef7d57" },
          { label: t(lang, "rateNet"), perMin: net[kind as Resource], color: net[kind as Resource] >= 0 ? "#a7f070" : "#ff6b7a" },
        ];
      })()
    : [];
  return (
    <div
      data-rate-detail
      role="status"
      className="px-frame px-rise absolute left-1/2 top-full z-50 mt-1.5 w-[min(92vw,340px)] -translate-x-1/2 bg-[#1e1845] px-3 py-2.5"
      style={{ ["--frame" as string]: "#ffcd75" }}
    >
      <p className="font-pixel text-center text-[10px] leading-4 text-[#ffcd75]">
        {pxText(title.toUpperCase())}
      </p>
      {isResource ? (
        <table className="mt-2 w-full text-lg leading-6">
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <td className="pr-2 text-[#cdbcf5]">{row.label}</td>
                <td className="font-pixel whitespace-nowrap pr-3 text-right text-[10px]" style={{ color: row.color }}>
                  {t(lang, "ratePerMin", { n: fmtRateNum(row.perMin) })}
                </td>
                <td className="font-pixel whitespace-nowrap text-right text-[10px]" style={{ color: row.color }}>
                  {t(lang, "ratePerHour", { n: fmtRateNum(row.perMin * 60) })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="mt-1.5 text-center text-lg leading-5 text-[#cdbcf5]">
          {kind === "poblacion"
            ? t(lang, "populationDetailBody", { n: game.orcs.length, cap })
            : kind === "felicidad"
              ? t(lang, "happinessDetailBody")
              : t(lang, "healthDetailBody")}
        </p>
      )}
      {(kind === "oro" || kind === "hierro") && (
        <p className="mt-1.5 text-center text-base leading-5 text-[#cdbcf5]">
          {t(lang, kind === "oro" ? "goldDetailBody" : "ironDetailBody")}
        </p>
      )}
      <p className="mt-1.5 text-center text-base leading-4 text-[#8fa3c9]">
        {t(lang, "rateDetailHint")}
      </p>
    </div>
  );
}

function NavBtn({
  icon, label, color, active, badge, onClick, ariaLabel,
}: {
  icon: string;
  label: string;
  color: string;
  active?: boolean;
  badge?: number;
  onClick: () => void;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel ?? label}
      aria-current={active ? "page" : undefined}
      className="px-btn nav-btn relative flex flex-col items-center justify-center gap-1 px-0.5 py-1.5"
      style={{
        backgroundColor: color,
        outline: active ? "3px solid #ffcd75" : undefined,
        outlineOffset: -3,
      }}
    >
      <PxIcon name={icon} size={30} className="nav-icon" />
      <span className="nav-label font-pixel whitespace-nowrap leading-3 text-white" style={{ textShadow: "1px 1px 0 #000" }}>
        {pxText(label.toUpperCase())}
      </span>
      {badge !== undefined && (
        <span className="font-pixel absolute right-0.5 -top-1.5 z-10 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-white bg-[#c22e2e] px-1 text-[9px] text-white" style={{ boxShadow: "2px 2px 0 rgba(0,0,0,0.6), inset 0 2px 0 rgba(255,255,255,0.45)" }}>
          {badge}
        </span>
      )}
    </button>
  );
}

// ------------------------------------------------------------ paneles

function SheetShell({
  title, lang, onClose, onBack, children,
}: {
  title: string;
  lang: Lang;
  onClose: () => void;
  /** Retroceso (v0.440): vuelve a la ventana anterior sin
   *  cerrar todas. Ausente si no hay ventana anterior. */
  onBack?: () => void;
  children: React.ReactNode;
}) {
  // v0.410 (game-ui-ux): el panel es un diálogo modal de
  // verdad: al abrir, el foco va al botón de cerrar (teclado
  // y lector de pantalla entran en el panel, no quedan en la
  // cueva de detrás) y al cerrar vuelve a donde estaba.
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (prev && document.contains(prev))
        prev.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div className="fixed inset-0 z-40">
      <button
        type="button"
        aria-label={t(lang, "closePanel")}
        onClick={onClose}
        className="px-backdrop absolute inset-0 h-full w-full bg-[#0b0820]/75"
      />
      <section
        className="px-frame px-rise sheet-shell sheet-scroll absolute inset-x-0 bottom-0 mx-auto w-full max-w-3xl overflow-y-auto bg-[#1e1845] pb-safe"
        style={{ ["--frame" as string]: "#2b7fd4" }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-header sticky top-0 z-10 flex items-center justify-between gap-2 border-b-[3px] border-black px-3 py-2.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label={lang === "es" ? "Volver a la ventana anterior" : "Back to the previous window"}
              className="px-btn font-pixel shrink-0 bg-[#3b5dc9] px-2.5 py-1.5 text-[10px] text-white"
            >
              ←
            </button>
          )}
          <h2 className="font-pixel min-w-0 flex-1 truncate px-1 text-[11px] text-white" style={{ textShadow: "2px 2px 0 #0b0820" }}>{pxText(title)}</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={t(lang, "close")}
            className="px-btn font-pixel bg-[#e02424] px-2.5 py-1.5 text-[10px] text-white"
          >
            X
          </button>
        </div>
        <div className="px-3 py-3">{children}</div>
      </section>
    </div>
  );
}

/** Coste en oro (tienda y servicios premium). */
function GoldCost({ amount, game, lang }: { amount: number; game: GameState; lang: Lang }) {
  const afford = displayGold(game) >= amount;
  return (
    <span className={`flex items-center gap-1 ${afford ? "text-[#ffcd75]" : "text-[#b13e53]"}`}>
      <PxIcon name="oro" size={16} />
      <span className="font-pixel text-[9px]">{fmt(amount, lang)}</span>
    </span>
  );
}

/** Coste en monedas de hierro (excavar, salas, entrenamiento…). */
function IronCost({ amount, game, lang }: { amount: number; game: GameState; lang: Lang }) {
  const afford = game.resources.hierro >= amount;
  return (
    <span className={`flex items-center gap-1 ${afford ? "text-[#dbe4ff]" : "text-[#b13e53]"}`}>
      <PxIcon name="hierro" size={16} />
      <span className="font-pixel text-[9px]">{fmt(amount, lang)}</span>
    </span>
  );
}

/** Qué le falta a un orco para la Fundición, en el idioma del
 *  juego (nivel 10+ y mínimo 8 en 3 habilidades). */
function fundicionMissingText(lang: Lang, orc: Orc): string {
  const check = fundicionOrcCheck(orc);
  const parts: string[] = [];
  if (!check.levelOk) {
    parts.push(t(lang, "fundicionMissingLevel", {
      need: FUNDICION_ORC_LEVEL, have: orc.level,
    }));
  }
  if (check.missingSkills > 0) {
    parts.push(t(lang, "fundicionMissingSkills", {
      min: FUNDICION_SKILL_MIN, n: FUNDICION_SKILLS_NEEDED,
      have: check.skillsAtMin.length,
      list: check.skillsAtMin.map((stat) => statCode(lang, stat)).join(", ") ||
        t(lang, "fundicionNone"),
    }));
  }
  return parts.join(lang === "es" ? " y " : " and ");
}

/** Panel social (v0.242): comercio entre jugadores, clanes y
 *  expediciones. El servidor valida la venta única; el oro del
 *  comprador se quema en el Banco y el vendedor recibe el
 *  precio menos la comisión como entrega idempotente. */
function SocialSheet({
  game, lang, onGame, mode = "trade", onRequestTxConfirm,
}: {
  game: GameState;
  lang: Lang;
  onGame: (fn: (s: GameState) => { ok: boolean; msg: string }) => void;
  /** Confirmación centrada (v0.508): pedir firma para
   *  aumentar el tope 1 clic al llegar a él en comercio. */
  onRequestTxConfirm?: RequestTxConfirm;
  /** v0.349: el botón es solo comercio; clan y expedición
   *  viven en sus salas y reutilizan este panel por modo. */
  mode?: "trade" | "clan" | "expedition";
}) {
  const es = lang === "es";
  const tab = mode;
  const [state, setState] = useState<SocialState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sellItem, setSellItem] = useState("");
  const [sellPrice, setSellPrice] = useState(5);
  const [clanName, setClanName] = useState("");
  const [clanTag, setClanTag] = useState("");
  const [party, setParty] = useState<number[]>([]);
  const [tier, setTier] = useState(1);
  const [tradeQuery, setTradeQuery] = useState("");
  const [tradeFilter, setTradeFilter] = useState<"all" | "mine" | "equipo" | "pocion" | "other">("all");
  const [tradeSort, setTradeSort] = useState<"cheap" | "pricey" | "name">("cheap");
  const [clanQuery, setClanQuery] = useState("");

  const applyState = useCallback((next: SocialState) => {
    setState(next);
    const deliveries = next.deliveries ?? [];
    onGame((s) => {
      s.clanId = next.clan?.id ?? "";
      s.clanName = next.clan?.name ?? "";
      s.clanDefensePct = next.clan?.defensePct ?? 0;
      const applied = new Set(s.socialAppliedIds ?? []);
      for (const d of deliveries) {
        if (applied.has(d.id)) continue;
        applied.add(d.id);
        if (d.kind === "item" && d.itemId) {
          // Ya gastada en servidor antes de aplicar la
          // entrega (v0.326, medio 53): no duplica en mochila.
          const consumed = s.socialDeliveryConsumed?.[d.itemId] ?? 0;
          if (consumed > 0) {
            s.socialDeliveryConsumed![d.itemId] = consumed - 1;
          } else {
            s.inventory[d.itemId] = (s.inventory[d.itemId] ?? 0) + 1;
          }
        } else if (d.kind === "trade_gold") {
          // Oro de comercio ya acreditado en servidor como
          // derecho ganado (v0.255): no sumar local o duplica;
          // la sync del libro mayor trae el saldo.
        } else if (d.kind === "gold" && d.gold > 0) {
          addGold(s, d.gold, "earned", "socialGold", d.kind);
        } else if (d.kind === "iron" && d.iron > 0) {
          addIron(s, d.iron, "Comercio entre jugadores");
        }
      }
      s.socialAppliedIds = [...applied].slice(-500);
      return { ok: true, msg: "" };
    });
    if (deliveries.length > 0) {
      void confirmSocialDeliveries(deliveries.map((d) => d.id)).catch(() => undefined);
    }
  }, [onGame]);

  const run = useCallback(async (fn: () => Promise<SocialState>) => {
    setBusy(true);
    setError("");
    try {
      applyState(await fn());
    } catch (e) {
      // Lenguaje claro (v0.289): nunca códigos técnicos.
      setError(socialErrorText(lang, e));
    } finally {
      setBusy(false);
    }
  }, [applyState, lang]);

  useEffect(() => {
    void run(async () => {
      const next = await reportClanKills(
        game.counters.incidentsWon, game.playerName ?? "",
      ).catch(() => fetchSocialState());
      return next;
    });
    // Solo al abrir el panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const inventoryItems = Object.entries(game.inventory)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => ({ item: SHOP.find((i) => i.id === id), n }))
    .filter((x) => x.item && x.item.kind !== "mejora" && x.item.kind !== "sorpresa");
  const freeOrcs = game.orcs.filter((o) =>
    !o.down && !o.medical && o.digCell == null && o.expeditionId == null &&
    !orcOnBreak(o) && !orcSleeping(o) && o.health >= o.maxHealth * 0.4);

  // Comercio/clan ordenados (v0.278): buscador, filtros y
  // orden por precio; rareza y precio siempre visibles.
  const norm = (v: string) => v.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const listings = (state?.listings ?? [])
    .map((l) => ({ l, item: SHOP.find((i) => i.id === l.itemId) }))
    .filter(({ l, item }) => {
      if (tradeFilter === "mine" && !l.mine) return false;
      if (tradeFilter === "equipo" && item?.kind !== "equipo") return false;
      if (tradeFilter === "pocion" && item?.category !== "consumibles") return false;
      if (tradeFilter === "other" && (item?.kind === "equipo" || item?.category === "consumibles")) return false;
      const q = norm(tradeQuery.trim());
      return !q || norm(shopName(lang, l.itemId)).includes(q) ||
        norm(l.seller).includes(q) ||
        (item?.rarity ? norm(rarityName(lang, item.rarity)).includes(q) : false);
    })
    .sort((a, b) => tradeSort === "cheap"
      ? a.l.priceGold - b.l.priceGold
      : tradeSort === "pricey"
        ? b.l.priceGold - a.l.priceGold
        : shopName(lang, a.l.itemId).localeCompare(shopName(lang, b.l.itemId)));
  const myListings = (state?.listings ?? []).filter((l) => l.mine).length;
  const sellItemDef = SHOP.find((i) => i.id === sellItem);
  const sellNet = Math.max(0, sellPrice - Math.ceil(sellPrice * (state?.feeRate ?? 0.1)));
  const clanList = (state?.clans ?? [])
    .filter((c) => {
      const q = norm(clanQuery.trim());
      return !q || norm(c.name).includes(q) || norm(c.tag).includes(q);
    })
    .sort((a, b) => b.members - a.members || a.name.localeCompare(b.name));

  return (
    <div>
      {error && <p className="mb-2 text-lg text-[#ff6b7a]" role="alert">{error}</p>}
      {busy && <p className="mb-2 text-lg text-[#8fa3c9]">{es ? "Conectando…" : "Connecting…"}</p>}

      {tab === "trade" && (
        <div>
          {/* Resumen compacto: mismo saldo único del Banco. */}
          <div className="grid grid-cols-3 gap-1.5 text-center">
            <div className="border-[3px] border-black bg-[#100c26] px-1 py-2">
              <p className="font-pixel flex items-center justify-center gap-1 text-[11px] text-[#ffcd75]">
                <PxIcon name="oro" size={16} />{fmtGoldAmount(displayGold(game), lang)}
              </p>
              <p className="text-base leading-4 text-[#8fa3c9]">{es ? "Tu oro" : "Your gold"}</p>
            </div>
            <div className="border-[3px] border-black bg-[#100c26] px-1 py-2">
              <p className="font-pixel text-[11px] text-white">{state?.listings.length ?? 0}</p>
              <p className="text-base leading-4 text-[#8fa3c9]">{es ? "En venta" : "For sale"}</p>
            </div>
            <div className="border-[3px] border-black bg-[#100c26] px-1 py-2">
              <p className="font-pixel text-[11px] text-[#a7f070]">{myListings}</p>
              <p className="text-base leading-4 text-[#8fa3c9]">{es ? "Tus ventas" : "Your listings"}</p>
            </div>
          </div>

          {/* Vender: elige ítem de tu mochila, precio y neto. */}
          <h3 className="font-pixel mb-1.5 mt-4 text-[9px] text-[#5ce1ff]">
            {es ? "VENDER UN ITEM" : "SELL AN ITEM"}
          </h3>
          {inventoryItems.length === 0 ? (
            <p className="text-lg leading-5 text-[#8fa3c9]">
              {es ? "No tienes ítems vendibles en la mochila." : "No sellable items in your bag."}
            </p>
          ) : (
            <>
              <div className="flex max-h-[28dvh] flex-wrap gap-1.5 overflow-y-auto pr-1" role="group"
                aria-label={es ? "Ítem a vender" : "Item to sell"}>
                {inventoryItems.map(({ item, n }) => (
                  <button key={item!.id} type="button" aria-pressed={sellItem === item!.id}
                    aria-label={`${shopName(lang, item!.id)} x${n}`}
                    onClick={() => setSellItem(sellItem === item!.id ? "" : item!.id)}
                    className="px-btn flex items-center gap-1.5 px-2 py-2 text-left"
                    style={{ backgroundColor: sellItem === item!.id ? "#ffc21f" : "#2c2360",
                      color: sellItem === item!.id ? "#100c26" : "#f4f4f4" }}>
                    <PxIcon name={item!.icon} size={20} />
                    <span>
                      <span className="font-pixel block text-[8px] leading-4">
                        {pxText(shopName(lang, item!.id).toUpperCase())} x{n}
                      </span>
                      {item!.rarity && (
                        <span className="font-pixel mt-0.5 inline-block px-1 py-px text-[7px] text-[#100c26]"
                          style={{ backgroundColor: RARITY_COLORS[item!.rarity] }}>
                          {pxText(rarityName(lang, item!.rarity).toUpperCase())}
                        </span>
                      )}
                    </span>
                  </button>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 text-lg text-[#cdbcf5]">
                  {es ? "Precio" : "Price"}
                  <PxIcon name="oro" size={16} />
                  <input aria-label={es ? "Precio en oro" : "Price in gold"} type="number" min={1} max={240}
                    value={sellPrice} onChange={(e) => setSellPrice(Math.max(1, Math.min(240, Number(e.target.value) || 1)))}
                    className="w-20 border-2 border-black bg-[#100c26] px-2 py-2 text-lg text-white" />
                </label>
                <span className="text-lg leading-5 text-[#8fa3c9]">
                  {es
                    ? `Recibes ~${sellNet} de oro (comisión ${Math.round((state?.feeRate ?? 0.1) * 100)}% quemada)`
                    : `You get ~${sellNet} gold (${Math.round((state?.feeRate ?? 0.1) * 100)}% fee burned)`}
                </span>
                <button type="button" disabled={busy || !sellItem}
                  aria-label={es ? "Poner ítem a la venta" : "List item for sale"}
                  onClick={() => void run(async () => {
                    // Sincronizar primero (v0.289): ítems legacy
                    // o recién ganados quedan reconocidos por el
                    // servidor antes de escrow la venta.
                    await syncTradeInventoryFor(game);
                    const next = await listTradeItem(sellItem, sellPrice);
                    onGame((s) => {
                      if ((s.inventory[sellItem] ?? 0) > 0) s.inventory[sellItem]!--;
                      return { ok: true, msg: es ? "Ítem a la venta." : "Item listed." };
                    });
                    setSellItem("");
                    return next;
                  })}
                  className="px-btn font-pixel ml-auto bg-[#38b764] px-3 py-2.5 text-[9px] text-[#100c26]">
                  {es ? "VENDER" : "LIST"}
                </button>
              </div>
              {sellItemDef && (
                <p className="mt-1 text-lg leading-5 text-[#cdbcf5]">{shopDesc(lang, sellItemDef.id)}</p>
              )}
            </>
          )}

          {/* Comprar: buscador, filtros y orden por precio. */}
          <h3 className="font-pixel mb-1.5 mt-4 text-[9px] text-[#5ce1ff]">
            {es ? "COMPRAR" : "BUY"}
          </h3>
          <input type="search" value={tradeQuery}
            onChange={(e) => setTradeQuery(e.target.value)}
            placeholder={es ? "Buscar ítem, rareza o vendedor…" : "Search item, rarity or seller…"}
            aria-label={es ? "Buscar en comercio" : "Search trade"}
            className="w-full border-[3px] border-black bg-[#100c26] px-2 py-2 text-xl text-white placeholder:text-[#8fa3c9]" />
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <div className="flex flex-wrap gap-1.5" role="group"
              aria-label={es ? "Filtros de comercio" : "Trade filters"}>
              {([
                ["all", es ? "TODO" : "ALL"],
                ["mine", es ? "MIOS" : "MINE"],
                ["equipo", es ? "EQUIPO" : "GEAR"],
                ["pocion", es ? "POCIONES" : "POTIONS"],
                ["other", es ? "OTROS" : "OTHER"],
              ] as const).map(([id, label]) => (
                <button key={id} type="button" aria-pressed={tradeFilter === id}
                  onClick={() => setTradeFilter(id)}
                  className="px-btn font-pixel px-2 py-2 text-[8px]"
                  style={{ backgroundColor: tradeFilter === id ? "#ffc21f" : "#2c2360",
                    color: tradeFilter === id ? "#100c26" : "#cdbcf5" }}>
                  {label}
                </button>
              ))}
            </div>
            <label className="ml-auto flex items-center gap-1.5 text-lg text-[#cdbcf5]">
              {es ? "Orden" : "Sort"}
              <select aria-label={es ? "Ordenar comercio" : "Sort trade"} value={tradeSort}
                onChange={(e) => setTradeSort(e.target.value as typeof tradeSort)}
                className="border-2 border-black bg-[#100c26] px-2 py-2 text-lg text-white">
                <option value="cheap">{es ? "Más barato" : "Cheapest"}</option>
                <option value="pricey">{es ? "Más caro" : "Priciest"}</option>
                <option value="name">{es ? "Nombre" : "Name"}</option>
              </select>
            </label>
          </div>
          <ul className="mt-2 space-y-1.5">
            {listings.map(({ l, item }) => (
              <li key={l.id}
                className="flex items-center gap-2 border-[3px] border-black bg-[#100c26] px-2 py-2"
                style={{ boxShadow: item?.rarity ? `inset 0 0 0 2px ${RARITY_COLORS[item.rarity]}` : undefined }}>
                {item && <PxIcon name={item.icon} size={30} animated glow={item.rarity ? RARITY_COLORS[item.rarity] : undefined} />}
                <span className="min-w-0 flex-1">
                  <span className="font-pixel block truncate text-[9px] leading-4 text-white">
                    {pxText(shopName(lang, l.itemId).toUpperCase())}
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-base leading-4 text-[#8fa3c9]">
                    {item?.rarity && (
                      <span className="font-pixel px-1 py-px text-[7px] text-[#100c26]"
                        style={{ backgroundColor: RARITY_COLORS[item.rarity] }}>
                        {pxText(rarityName(lang, item.rarity).toUpperCase())}
                      </span>
                    )}
                    <span>{l.mine ? (es ? "Tuyo" : "Yours") : l.seller}</span>
                    {item && <span className="text-[#cdbcf5]">{shopDesc(lang, item.id)}</span>}
                  </span>
                </span>
                <span className="font-pixel flex shrink-0 items-center gap-1 text-[11px] text-[#ffcd75]">
                  <PxIcon name="oro" size={16} />{l.priceGold}
                </span>
                {l.mine ? (
                  <button type="button" disabled={busy}
                    aria-label={es ? "Cancelar venta" : "Cancel listing"}
                    onClick={() => void run(() => cancelTradeListing(l.id))}
                    className="px-btn font-pixel shrink-0 bg-[#b13e53] px-2 py-2 text-[8px] text-white">
                    {es ? "CANCELAR" : "CANCEL"}
                  </button>
                ) : (
                  <button type="button" disabled={busy || displayGold(game) < l.priceGold}
                    aria-label={es ? `Comprar por ${l.priceGold} de oro` : `Buy for ${l.priceGold} gold`}
                    onClick={() => void run(async () => {
                      // Comercio seguro (v0.255): reserva ->
                      // intención ligada a listing/vendedor/
                      // precio -> spendGold completo en el
                      // Banco -> verificación -> buyListing
                      // liquida contra esa quema una sola vez.
                      const wallet = game.ownerUserId ?? "";
                      if (!wallet) throw new Error("no_session");
                      const reserved = await reserveTradeListing(l.id);
                      const listing = reserved.listing;
                      if (!listing) throw new Error("listing_gone");
                      const bank = Math.max(
                        displayGold(game),
                        (await fetchBankBalance(wallet).catch(() => null)) ?? 0,
                      );
                      if (bank + 0.001 < listing.priceGold)
                        throw new Error(es
                          ? "Saldo del Banco insuficiente para pagar el precio entero."
                          : "Bank balance is not enough to pay the full price.");
                      let intent = await createBurnIntent({
                        kind: "burnItem",
                        amount: listing.priceGold,
                        onChainAmount: listing.priceGold,
                        descriptor: { type: "trade", listingId: listing.id,
                          seller: listing.seller, itemId: listing.itemId,
                          priceGold: listing.priceGold },
                      });
                      // Tope 1 solo clic (v0.508, orden del
                      // usuario): al llegar al tope se pide una
                      // firma para aumentarlo y la compra sigue
                      // con 1 solo clic.
                      if (!intent.oneClick && intent.oneClickEnabled &&
                          typeof intent.oneClickAllowance === "number" &&
                          intent.oneClickAllowance + 0.001 <
                            listing.priceGold &&
                          onRequestTxConfirm) {
                        const ok = await onRequestTxConfirm({
                          title: t(lang, "oneClickTopUpTitle"),
                          confirmLabel: t(lang, "oneClickTopUpBtn"),
                          confirmColor: "#38b764",
                          lines: [{
                            label: t(lang, "txWhatSign"),
                            value: t(lang, "oneClickTopUpLine", {
                              n: fmtGoldAmount(
                                Math.max(0, intent.oneClickAllowance),
                                lang),
                              cap: fmtGoldAmount(
                                chosenOneClickCap(), lang),
                            }),
                          }],
                        });
                        if (ok) {
                          const authHash = await setSpendAllowanceOnChain(
                            chosenOneClickCap());
                          await waitForReceipt(authHash);
                          await setOneClickEnabled(true);
                          await cancelBurnIntent(intent.id);
                          intent = await createBurnIntent({
                            kind: "burnItem",
                            amount: listing.priceGold,
                            onChainAmount: listing.priceGold,
                            descriptor: { type: "trade",
                              listingId: listing.id,
                              seller: listing.seller,
                              itemId: listing.itemId,
                              priceGold: listing.priceGold },
                          });
                        }
                      }
                      try {
                        // 1 solo clic (v0.506): en comercio el
                        // operador también firma spendGoldFor;
                        // antes esta ruta ignoraba la intención
                        // oneClick y siempre abría la wallet.
                        const hash = intent.oneClick
                          ? await operatorBurnIntent(intent.id)
                          : await burnGoldOnChain(
                              "item", listing.priceGold, wallet, {
                                category: BANK_SPEND_CATEGORY.premium,
                                itemCount: 1, refId: intent.id,
                              });
                        await waitForReceipt(hash);
                        await verifyEconomyTx(hash, { intentId: intent.id });
                      } catch (e) {
                        await cancelBurnIntent(intent.id);
                        throw e;
                      }
                      const next = await buyTradeListing(l.id, intent.id);
                      onGame((s) => {
                        burnGold(s, listing.priceGold, "item", listing.priceGold, undefined, "tradeItem", listing.itemId);
                        s.log = [
                          `Compra en el mercado: ${listing.itemId} (-${listing.priceGold} de oro).`,
                          ...s.log,
                        ].slice(0, 30);
                        return { ok: true, msg: es ? "Compra hecha: oro quemado en el Banco." : "Bought: gold burned in the Bank." };
                      });
                      return next;
                    })}
                    className="px-btn font-pixel shrink-0 bg-[#ffc21f] px-2 py-2 text-[8px] text-[#100c26]">
                    {es ? "COMPRAR" : "BUY"}
                  </button>
                )}
              </li>
            ))}
            {state && listings.length === 0 && (
              <li className="text-lg text-[#8fa3c9]">
                {state.listings.length === 0
                  ? (es ? "Nadie vende nada ahora. ¡Sé el primero!" : "Nothing for sale right now. Be the first!")
                  : (es ? "Nada coincide con la búsqueda o el filtro." : "Nothing matches the search or filter.")}
              </li>
            )}
          </ul>
        </div>
      )}

      {tab === "clan" && (
        <div>
          {state?.clan ? (
            <div>
              <div className="border-[3px] border-black bg-[#100c26] px-3 py-3"
                style={{ boxShadow: "inset 0 0 0 2px #0e7490" }}>
                <p className="font-pixel text-[12px] leading-5 text-[#ffcd75]">
                  {pxText(`[${state.clan.tag}] ${state.clan.name.toUpperCase()}`)}
                </p>
                {(() => {
                  // Sala de clanes (v0.349): nivel, recursos y
                  // medallas del clan, derivados de sus datos
                  // reales (miembros, enemigos de la semana y
                  // misión): nivel = 1 + miembros/5 + enemigos/50.
                  const members = state.clan.members.length;
                  const weekKills = state.clan.members.reduce((a, m) => a + m.weekKills, 0);
                  const clanLevel = 1 + Math.floor(members / 5) + Math.floor(weekKills / 50);
                  const medals = [
                    { label: es ? "Clan fundado" : "Clan founded", got: true },
                    { label: es ? "5 refugios" : "5 shelters", got: members >= 5 },
                    { label: es ? "10 refugios" : "10 shelters", got: members >= 10 },
                    { label: es ? "50 enemigos/semana" : "50 enemies/week", got: weekKills >= 50 },
                    { label: es ? "200 enemigos/semana" : "200 enemies/week", got: weekKills >= 200 },
                    { label: es ? "Misión semanal" : "Weekly quest", got: state.clan.mission.kills >= state.clan.mission.target },
                  ];
                  return (
                    <>
                      <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
                        <div>
                          <p className="font-pixel text-[11px] text-[#5ce1ff]">{clanLevel}</p>
                          <p className="text-base leading-4 text-[#8fa3c9]">{es ? "Nivel del clan" : "Clan level"}</p>
                        </div>
                        <div>
                          <p className="font-pixel text-[11px] text-white">{members}</p>
                          <p className="text-base leading-4 text-[#8fa3c9]">{es ? "Refugios" : "Shelters"}</p>
                        </div>
                        <div>
                          <p className="font-pixel text-[11px] text-[#a7f070]">+{effectiveClanDefensePct(game)}%</p>
                          <p className="text-base leading-4 text-[#8fa3c9]">{es ? "Defensa aliada" : "Ally defense"}</p>
                        </div>
                        <div>
                          <p className="font-pixel text-[11px] text-[#ffcd75]">{state.clan.mission.iron}</p>
                          <p className="text-base leading-4 text-[#8fa3c9]">{es ? "Hierro del clan" : "Clan iron"}</p>
                        </div>
                        <div>
                          <p className="font-pixel text-[11px] text-[#ff8fa3]">{weekKills}</p>
                          <p className="text-base leading-4 text-[#8fa3c9]">{es ? "Enemigos/semana" : "Enemies/week"}</p>
                        </div>
                        <div>
                          <p className="font-pixel text-[11px] text-[#ffc21f]">{medals.filter((m) => m.got).length}/{medals.length}</p>
                          <p className="text-base leading-4 text-[#8fa3c9]">{es ? "Medallas" : "Medals"}</p>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {medals.map((m) => (
                          <span key={m.label}
                            className="font-pixel px-1.5 py-1 text-[7px] leading-3"
                            style={{
                              backgroundColor: m.got ? "#ffc21f" : "#241a4d",
                              color: m.got ? "#100c26" : "#8fa3c9",
                              border: "2px solid #0b0820",
                            }}>
                            {pxText(m.label.toUpperCase())}
                          </span>
                        ))}
                      </div>
                    </>
                  );
                })()}
              </div>

              <h3 className="font-pixel mb-1.5 mt-4 text-[9px] text-[#5ce1ff]">
                {es ? "MISION SEMANAL" : "WEEKLY MISSION"}
              </h3>
              <p className="text-xl leading-6 text-[#cdbcf5]">
                {es
                  ? `${state.clan.mission.kills}/${state.clan.mission.target} enemigos entre todos → ${state.clan.mission.iron} de hierro`
                  : `${state.clan.mission.kills}/${state.clan.mission.target} enemies together → ${state.clan.mission.iron} iron`}
              </p>
              {(() => {
                const herald = roleStaffInfo(game, "clanes");
                const bonusPct = heraldMissionBonusPct(herald.level, herald.workers > 0);
                const defenseBonus = heraldDefenseBonusPct(herald.level, herald.workers > 0);
                return (
                  <p className={`text-lg leading-5 ${herald.workers > 0 ? "text-[#7bf0a0]" : "text-[#8fa3c9]"}`} role="status">
                    {herald.workers > 0
                      ? (es
                          ? `Heraldo presente: defensa aliada +${defenseBonus}% y misión +${bonusPct}% de hierro al reclamarla.`
                          : `Herald present: ally defense +${defenseBonus}% and quest +${bonusPct}% iron when claimed.`)
                      : (es
                          ? "Sin Heraldo: defensa y misión normales. Asigna un Heraldo en la Sala de clanes para más."
                          : "No Herald: normal defense and quest. Assign a Herald in the Clan Hall for more.")}
                  </p>
                );
              })()}
              <Bar value={state.clan.mission.kills} max={Math.max(1, state.clan.mission.target)}
                color={state.clan.mission.kills >= state.clan.mission.target ? "#a7f070" : "#41a6f6"} />
              <div className="mt-3 flex gap-2">
                <button type="button" disabled={busy || state.clan.mission.claimed || state.clan.mission.kills < state.clan.mission.target}
                  aria-label={es ? "Reclamar misión de clan" : "Claim clan mission"}
                  onClick={() => void (async () => {
                    // Heraldo presente (v0.571): hierro extra al
                    // reclamar, solo si el reclamo del servidor
                    // salió bien y no estaba ya reclamada.
                    const missionIron = state.clan?.mission.iron ?? 0;
                    const wasClaimed = state.clan?.mission.claimed ?? true;
                    const bonus = heraldMissionBonusIron(game, missionIron);
                    setBusy(true);
                    setError("");
                    try {
                      const next = await claimClanMission();
                      applyState(next);
                      if (!wasClaimed && bonus > 0 && next.clan?.mission.claimed) {
                        onGame((s) => {
                          addIron(s, bonus, "Bono del Heraldo: misión de clan");
                          return { ok: true, msg: es
                            ? `El Heraldo suma +${bonus} de hierro de la misión de clan.`
                            : `The Herald adds +${bonus} iron from the clan quest.` };
                        });
                      }
                    } catch (e) {
                      setError(socialErrorText(lang, e));
                    } finally {
                      setBusy(false);
                    }
                  })()}
                  className="px-btn font-pixel flex-1 bg-[#38b764] py-2.5 text-[9px] text-[#100c26]">
                  {state.clan.mission.claimed
                    ? (es ? "RECLAMADA" : "CLAIMED")
                    : (es ? `RECLAMAR ${state.clan.mission.iron} HIERRO` : `CLAIM ${state.clan.mission.iron} IRON`)}
                </button>
                <button type="button" disabled={busy}
                  aria-label={es ? "Salir del clan" : "Leave clan"}
                  onClick={() => void run(() => leaveClan())}
                  className="px-btn font-pixel bg-[#b13e53] px-3 py-2.5 text-[9px] text-white">
                  {es ? "SALIR" : "LEAVE"}
                </button>
              </div>

              <h3 className="font-pixel mb-1.5 mt-4 text-[9px] text-[#5ce1ff]">
                {es ? "REFUGIOS DEL CLAN" : "CLAN SHELTERS"}
              </h3>
              <ul className="space-y-1">
                {[...state.clan.members]
                  .sort((a, b) => b.weekKills - a.weekKills || (a.name || a.wallet).localeCompare(b.name || b.wallet))
                  .map((m, idx) => (
                    <li key={m.wallet}
                      className="flex items-center gap-2 border-2 border-black bg-[#100c26] px-2 py-1.5 text-lg text-[#cdbcf5]"
                      style={m.me ? { boxShadow: "inset 0 0 0 2px #ffcd75" } : undefined}>
                      <span className="font-pixel w-7 shrink-0 text-[9px] text-[#ffcd75]">#{idx + 1}</span>
                      <span className="min-w-0 flex-1 truncate">
                        {m.name || m.wallet}{m.me ? (es ? " (tú)" : " (you)") : ""}
                      </span>
                      <span className="shrink-0">{m.weekKills} {es ? "esta semana" : "this week"}</span>
                      {state.clan?.isFounder && !m.me && m.memberHandle && (
                        <button type="button" disabled={busy}
                          aria-label={es ? `Expulsar a ${m.name || m.wallet}` : `Kick ${m.name || m.wallet}`}
                          onClick={() => void run(() => kickClanMember(m.memberHandle ?? ""))}
                          className="px-btn font-pixel shrink-0 bg-[#b13e53] px-2 py-1 text-[8px] text-white">
                          {es ? "EXPULSAR" : "KICK"}
                        </button>
                      )}
                    </li>
                  ))}
              </ul>
            </div>
          ) : (
            <div>
              <p className="text-lg leading-5 text-[#cdbcf5]">
                {es
                  ? "Defensa aliada (+1% por miembro, máx +20%) y misión semanal entre todos."
                  : "Ally defense (+1% per member, max +20%) and a weekly mission together."}
              </p>
              <h3 className="font-pixel mb-1.5 mt-4 text-[9px] text-[#5ce1ff]">
                {es ? "CREAR CLAN" : "CREATE CLAN"}
              </h3>
              <div className="flex flex-wrap gap-2">
                <input aria-label={es ? "Nombre del clan" : "Clan name"} value={clanName}
                  onChange={(e) => setClanName(e.target.value)} maxLength={24}
                  placeholder={es ? "Nombre del clan" : "Clan name"}
                  className="min-w-0 flex-1 border-2 border-black bg-[#100c26] px-2 py-2 text-lg text-white" />
                <input aria-label={es ? "Etiqueta del clan" : "Clan tag"} value={clanTag}
                  onChange={(e) => setClanTag(e.target.value.toUpperCase())} maxLength={5}
                  placeholder="TAG"
                  className="w-20 border-2 border-black bg-[#100c26] px-2 py-2 text-lg text-white" />
                <button type="button" disabled={busy || clanName.trim().length < 3 || clanTag.trim().length < 2}
                  aria-label={es ? "Crear clan" : "Create clan"}
                  onClick={() => void run(() => createClan(clanName.trim(), clanTag.trim(), game.playerName ?? ""))}
                  className="px-btn font-pixel bg-[#38b764] px-3 py-2.5 text-[9px] text-[#100c26]">
                  {es ? "CREAR" : "CREATE"}
                </button>
              </div>
              <h3 className="font-pixel mb-1.5 mt-4 text-[9px] text-[#5ce1ff]">
                {es ? "UNIRSE A UN CLAN" : "JOIN A CLAN"}
              </h3>
              <input type="search" value={clanQuery}
                onChange={(e) => setClanQuery(e.target.value)}
                placeholder={es ? "Buscar clan o etiqueta…" : "Search clan or tag…"}
                aria-label={es ? "Buscar clan" : "Search clan"}
                className="w-full border-[3px] border-black bg-[#100c26] px-2 py-2 text-xl text-white placeholder:text-[#8fa3c9]" />
              <ul className="mt-2 space-y-1.5">
                {clanList.map((c) => (
                  <li key={c.id} className="flex items-center gap-2 border-[3px] border-black bg-[#100c26] px-2 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="font-pixel block truncate text-[9px] leading-4 text-white">
                        {pxText(`[${c.tag}] ${c.name.toUpperCase()}`)}
                      </span>
                      <span className="text-base leading-4 text-[#8fa3c9]">
                        {c.members} {es ? "miembros" : "members"} · +{Math.min(20, c.members + 1)}% {es ? "defensa si te unes" : "defense if you join"}
                      </span>
                    </span>
                    <button type="button" disabled={busy}
                      aria-label={es ? `Unirse a ${c.name}` : `Join ${c.name}`}
                      onClick={() => void run(() => joinClan(c.id, game.playerName ?? ""))}
                      className="px-btn font-pixel shrink-0 bg-[#2b7fd4] px-2 py-2 text-[8px] text-white">
                      {es ? "UNIRSE" : "JOIN"}
                    </button>
                  </li>
                ))}
                {state && clanList.length === 0 && (
                  <li className="text-lg text-[#8fa3c9]">
                    {state.clans.length === 0
                      ? (es ? "Aún no hay clanes. ¡Crea el primero!" : "No clans yet. Create the first!")
                      : (es ? "Ningún clan coincide con la búsqueda." : "No clan matches the search.")}
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>
      )}

      {tab === "expedition" && (
        <div>
          <p className="text-lg leading-5 text-[#cdbcf5]">
            {es
              ? "Manda hasta 4 orcos fuera por botín (hierro, minerales y comida). Más nivel y equipo, más botín; pueden volver heridos."
              : "Send up to 4 orcs out for loot (iron, minerals and food). Higher level and gear, more loot; they may return wounded."}
          </p>
          {(() => {
            const guide = roleStaffInfo(game, "expedicion");
            return (
              <p className={`text-lg leading-5 ${guide.workers > 0 ? "text-[#7bf0a0]" : "text-[#8fa3c9]"}`} role="status">
                {guide.workers > 0
                  ? (es
                      ? `Guía presente: +${guideLootBonusPct(guide.level)}% de botín y -${guideLootBonusPct(guide.level)}% de heridos al salir.`
                      : `Guide present: +${guideLootBonusPct(guide.level)}% loot and -${guideLootBonusPct(guide.level)}% wounds at departure.`)
                  : (es
                      ? "Sin Guía: botín y heridos normales. Asigna un Guía en la Sala de expedición para más."
                      : "No Guide: normal loot and wounds. Assign a Guide in the Expedition Hall for more.")}
              </p>
            );
          })()}
          {(game.expeditions ?? []).map((exp) => {
            // Sala de expedición (v0.349): a dónde fueron, cuánto
            // llevan, cuánto falta, qué han conseguido (estimado
            // por el tiempo fuera) y la vida de cada orco.
            const dest = ([
              { es: "Cuevas de cristal", en: "Crystal caves" },
              { es: "Ruinas del clan antiguo", en: "Ancient clan ruins" },
              { es: "Profundidades de magma", en: "Magma depths" },
            ] as const)[exp.tier - 1] ?? { es: "Cuevas", en: "Caves" };
            const def = EXPEDITION_TIERS.find((x) => x.tier === exp.tier);
            const nowMs = Date.now();
            const totalMs = Math.max(1, exp.endsAt - exp.startedAt);
            const frac = Math.max(0, Math.min(1, (nowMs - exp.startedAt) / totalMs));
            const partyOrcs = exp.orcIds
              .map((id) => game.orcs.find((o) => o.id === id))
              .filter((o): o is Orc => Boolean(o));
            return (
              <div key={exp.id} className="mt-2 border-[3px] border-black bg-[#100c26] px-2.5 py-2"
                style={{ boxShadow: "inset 0 0 0 2px rgba(167,240,112,0.4)" }}>
                <p className="font-pixel text-[9px] leading-4 text-[#a7f070]">
                  {pxText(`${es ? "EXPEDICION" : "EXPEDITION"} NV${exp.tier} · ${dest[lang].toUpperCase()}`)}
                </p>
                <div className="mt-1.5"><Bar value={frac * 100} max={100} color="#a7f070" /></div>
                <p className="mt-1 text-lg leading-5 text-[#cdbcf5]">
                  {es
                    ? `Llevan ${fmtCountdown(Math.max(0, (nowMs - exp.startedAt) / 1000))} fuera · faltan ${fmtCountdown(Math.max(0, (exp.endsAt - nowMs) / 1000))}`
                    : `Out for ${fmtCountdown(Math.max(0, (nowMs - exp.startedAt) / 1000))} · ${fmtCountdown(Math.max(0, (exp.endsAt - nowMs) / 1000))} left`}
                </p>
                {def && (
                  <p className="text-lg leading-5 text-[#ffcd75]">
                    {es
                      ? `Conseguido (estimado): ~${Math.round(def.iron * frac)} hierro · ~${Math.round(def.minerals * frac)} minerales · ~${Math.round(def.food * frac)} comida`
                      : `Found so far (estimate): ~${Math.round(def.iron * frac)} iron · ~${Math.round(def.minerals * frac)} minerals · ~${Math.round(def.food * frac)} food`}
                  </p>
                )}
                <ul className="mt-1 space-y-1">
                  {partyOrcs.map((o) => (
                    <li key={o.id} className="flex items-center gap-2 text-lg leading-5 text-[#e6defc]">
                      <span className="min-w-0 flex-1 truncate">{o.name} NV{o.level}</span>
                      <span className="w-24 shrink-0"><Bar value={o.health} max={o.maxHealth} color={o.health <= o.maxHealth * 0.25 ? "#e04a4a" : "#38b764"} /></span>
                      <span className="shrink-0 text-base text-[#cdbcf5]">{Math.floor(o.health)}/{o.maxHealth}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          {(game.expeditions ?? []).length === 0 && (
            <p className="mt-2 text-lg leading-5 text-[#8fa3c9]">
              {es ? "Ninguna expedición fuera ahora mismo." : "No expedition out right now."}
            </p>
          )}
          <div className="mt-3 flex gap-1.5" role="group" aria-label={es ? "Nivel de expedición" : "Expedition tier"}>
            {EXPEDITION_TIERS.map((t) => (
              <button key={t.tier} type="button" aria-pressed={tier === t.tier}
                aria-label={`NV${t.tier} ${t.minutes} min`}
                onClick={() => setTier(t.tier)}
                className="px-btn font-pixel flex-1 py-2 text-[8px] leading-4"
                style={{ backgroundColor: tier === t.tier ? "#ffc21f" : "#2c2360", color: tier === t.tier ? "#100c26" : "#cdbcf5" }}>
                NV{t.tier} · {t.minutes >= 60 ? `${t.minutes / 60}h` : `${t.minutes}m`}
                <span className="block">~{t.iron} {es ? "hierro" : "iron"}</span>
              </button>
            ))}
          </div>
          {tier > 1 && EXPEDITION_GATES[tier] && (
            <p className="mt-2 text-lg leading-5 text-[#ffcd75]">
              {t(lang, "expeditionGateLine", {
                tier,
                player: EXPEDITION_GATES[tier].playerLevel,
                orc: EXPEDITION_GATES[tier].orcLevel,
                room: EXPEDITION_GATES[tier].room
                  ? ` · ${ROOMS[EXPEDITION_GATES[tier].room as keyof typeof ROOMS].name}`
                  : "",
              })}
            </p>
          )}
          {/* v0.483: disponibles primero, con vida, equipo y
              habilidades a la vista antes de elegir. */}
          <div className="mt-3 max-h-[42dvh] overflow-y-auto pr-1" role="group" aria-label={es ? "Orcos de la expedición" : "Expedition orcs"}>
            {([
              { label: t(lang, "expeditionAvailable"),
                orcs: freeOrcs.filter((o) => o.room === null) },
              { label: t(lang, "expeditionWorking"),
                orcs: freeOrcs.filter((o) => o.room !== null) },
            ] as const).map((group) => group.orcs.length > 0 && (
              <div key={group.label} className="mb-2">
                <p className="font-pixel text-[8px] leading-4 text-[#8fa3c9]">
                  {pxText(group.label)} ({group.orcs.length})
                </p>
                <div className="mt-1 space-y-1.5">
                  {[...group.orcs]
                    .sort((a, b) => b.level - a.level ||
                      b.health / b.maxHealth - a.health / a.maxHealth)
                    .map((orc) => {
                      const active = party.includes(orc.id);
                      const gear = Object.values(orc.equip ?? {})
                        .filter((id): id is string => Boolean(id));
                      const room = orc.room !== null
                        ? game.cells[orc.room] : null;
                      return (
                        <button key={orc.id} type="button" aria-pressed={active}
                          aria-label={`${orc.name} NV${orc.level} ${Math.floor(orc.health)}/${orc.maxHealth}`}
                          onClick={() => setParty((prev) => active
                            ? prev.filter((id) => id !== orc.id)
                            : prev.length >= 4 ? prev : [...prev, orc.id])}
                          className="px-btn block w-full px-2.5 py-2 text-left"
                          style={{ backgroundColor: active ? "#38b764" : "#2c2360",
                            color: active ? "#100c26" : "#e6defc" }}>
                          <span className="flex items-center gap-2">
                            <span className="font-pixel min-w-0 flex-1 truncate text-[9px]">
                              {pxText(orc.name.toUpperCase())} NV{orc.level}
                            </span>
                            <span className="shrink-0 text-base leading-4 opacity-80">
                              {room ? roomName(lang, room.type) : t(lang, "noRoom")}
                            </span>
                          </span>
                          <span className="mt-1 flex items-center gap-2">
                            <span className="min-w-0 flex-1">
                              <Bar value={orc.health} max={orc.maxHealth}
                                color={orc.health <= orc.maxHealth * 0.25 ? "#e04a4a" : "#38b764"} />
                            </span>
                            <span className="shrink-0 text-base leading-4">
                              {Math.floor(orc.health)}/{orc.maxHealth}
                            </span>
                          </span>
                          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-base leading-4">
                            {gear.length > 0 ? gear.map((itemId) => {
                              const item = SHOP.find((i) => i.id === itemId);
                              return (
                                <span key={itemId} className="inline-flex items-center gap-1">
                                  {item && <img src={iconSprite(item.icon)} alt="" width={16} height={16} className="pixelated" draggable={false} />}
                                  <span style={item?.rarity && !active
                                    ? { color: RARITY_COLORS[item.rarity] } : undefined}>
                                    {shopName(lang, itemId)}
                                  </span>
                                </span>
                              );
                            }) : <span className="opacity-70">{t(lang, "expeditionNoGear")}</span>}
                          </span>
                          <span className="mt-0.5 block text-base leading-4 opacity-90">
                            {STATS.map((stat) =>
                              `${statCode(lang, stat)} ${effectiveStat(orc, stat)}`).join(" · ")}
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>
            ))}
          </div>
          <button type="button" disabled={party.length === 0}
            aria-label={es ? "Enviar expedición" : "Send expedition"}
            onClick={() => {
              onGame((s) => startExpedition(s, party, tier, Date.now()));
              setParty([]);
            }}
            className="px-btn font-pixel mt-4 w-full bg-[#38b764] py-3 text-[10px] text-[#100c26]">
            {es ? "ENVIAR EXPEDICION" : "SEND EXPEDITION"}
          </button>
        </div>
      )}
    </div>
  );
}

function BuildSheet({
  game, lang, cell, burnBusy, onBuild, onCancelDig, onAccelerateDig,
  onFloorBreak, onFloorBreakCancel,
}: {
  game: GameState;
  lang: Lang;
  cell: number;
  burnBusy: boolean;
  onBuild: (type: RoomType, orcIds: number[]) => void;
  onCancelDig: () => void;
  onAccelerateDig: () => void;
  onFloorBreak: (floor: number, orcIds: number[]) => void;
  onFloorBreakCancel: () => void;
}) {
  const required = digRequiredLevel(game);
  const level = playerLevel(game);
  const locked = level < required;
  const es = lang === "es";
  const job = digJobAt(game, cell);
  const pending = game.pendingFloorRoom?.cell === cell ? game.pendingFloorRoom : null;
  // Solo orcos DISPONIBLES (v0.256): sin trabajo, break, sueño,
  // curación, entrenamiento ni expedición, por FUE descendente.
  const freeOrcs = availableDiggers(game, Date.now());
  const [selectedType, setSelectedType] = useState<RoomType | null>(null);
  // Excavación organizada (v0.440): generales a un lado y
  // premium al otro, con 2 botones arriba para verlas.
  const [buildTab, setBuildTab] = useState<"general" | "premium">("general");
  const [infoType, setInfoType] = useState<RoomType | null>(null);
  const [query, setQuery] = useState("");
  const [diggers, setDiggers] = useState<number[]>([]);
  if (job) {
    const pct = Math.floor((job.progress / Math.max(1, job.total)) * 100);
    const eta = digEtaMin(game, job);
    const gold = digAccelerateGoldCost(job);
    const alreadyPaid = loadPendingBurnDeliveries().some(
      (p) => p.wallet === currentWalletAddress() &&
        p.descriptor.type === "accelerateDig" &&
        p.descriptor.cell === cell,
    );
    return (
      <div>
        <p className="font-pixel text-[10px] leading-5 text-[#ffcd75]">
          {pxText(`${es ? "EXCAVANDO" : "DIGGING"} ${roomName(lang, job.type).toUpperCase()} · ${es ? "PISO" : "FLOOR"} ${floorOfCell(cell) + 1}`)}
        </p>
        <div className="mt-3 h-5 border-[3px] border-black bg-[#14213d]" role="progressbar" aria-valuenow={pct} aria-valuemax={100} aria-label={es ? "Progreso de excavación" : "Digging progress"}>
          <div className="h-full bg-[#f2b83b]" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-xl leading-6 text-[#cdbcf5]">
          {pct}% · {job.orcIds.map((id) => game.orcs.find((o) => o.id === id)?.name ?? "").filter(Boolean).join(", ")}
          {" · "}{Number.isFinite(eta) ? `~${Math.ceil(eta)} min` : "—"}
        </p>
        <button type="button" onClick={onAccelerateDig}
          disabled={!alreadyPaid && displayGold(game) < gold}
          aria-label={alreadyPaid
            ? (es ? "Completar la aceleración ya pagada" : "Complete the already paid speed-up")
            : (es ? `Acelerar con ${gold} de oro quemado en el Banco` : `Speed up for ${gold} gold burned in the Bank`)}
          className="px-btn font-pixel mt-4 w-full bg-[#ffc21f] py-3 text-[10px] text-[#100c26]">
          {pxText(alreadyPaid
            ? (es ? "COMPLETAR · YA PAGADO" : "COMPLETE · ALREADY PAID")
            : (es ? `ACELERAR · ${gold} ORO` : `SPEED UP · ${gold} GOLD`))}
        </button>
        <button type="button" onClick={onCancelDig}
          aria-label={es ? "Cancelar excavación, devuelve la mitad" : "Cancel digging, half refunded"}
          className="px-btn font-pixel mt-2 w-full bg-[#b13e53] py-3 text-[10px] text-white">
          {pxText(es ? `CANCELAR · DEVUELVE ${Math.floor(job.ironCost / 2)} HIERRO` : `CANCEL · REFUND ${Math.floor(job.ironCost / 2)} IRON`)}
        </button>
      </div>
    );
  }
  if (pending) {
    return (
      <p className="text-xl leading-6 text-[#ffcd75]" role="alert">
        {es
          ? `El jefe del piso ${floorOfCell(cell) + 1} guarda esta celda. Derróbalo para construir ${roomName(lang, pending.type)}; si se le acaba el tiempo, se retira y libera la celda.`
          : `The floor ${floorOfCell(cell) + 1} boss holds this cell. Defeat it to build ${roomName(lang, pending.type)}; if its time runs out, it leaves and frees the cell.`}
      </p>
    );
  }
  // Piso sin romper (v0.349): cada 9 salas es un piso; hay que
  // romper su losa a pico (con el nivel de refugio requerido)
  // antes de excavar ninguna sala en él.
  const floor = floorOfCell(cell);
  if (!isFloorBroken(game, floor)) {
    const req = floorRequiredLevel(floor);
    const breakJob = game.floorBreak;
    if (breakJob && breakJob.floor === floor) {
      const pct = Math.floor((breakJob.progress / Math.max(1, breakJob.total)) * 100);
      const eta = floorBreakEtaMin(game);
      return (
        <div>
          <p className="font-pixel text-[10px] leading-5 text-[#ffcd75]">
            {pxText(es ? `ROMPIENDO EL PISO ${floor + 1} A PICO` : `BREAKING FLOOR ${floor + 1} WITH PICKS`)}
          </p>
          <div className="mt-3 h-5 border-[3px] border-black bg-[#14213d]" role="progressbar" aria-valuenow={pct} aria-valuemax={100} aria-label={es ? "Progreso de rotura del piso" : "Floor breaking progress"}>
            <div className="h-full bg-[#f2b83b]" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-xl leading-6 text-[#cdbcf5]">
            {pct}% · {breakJob.orcIds.map((id) => game.orcs.find((o) => o.id === id)?.name ?? "").filter(Boolean).join(", ")}
            {" · "}{Number.isFinite(eta) ? `~${Math.ceil(eta)} min` : "—"}
          </p>
          <p className="mt-1 text-lg leading-5 text-[#8fa3c9]">
            {es ? "Al romperlo se podrán excavar sus 9 salas." : "Once broken, its 9 rooms can be dug."}
          </p>
          <button type="button"
            onClick={() => onFloorBreakCancel()}
            aria-label={es ? "Cancelar la rotura del piso, devuelve la mitad" : "Cancel breaking the floor, half refunded"}
            className="px-btn font-pixel mt-4 w-full bg-[#b13e53] py-3 text-[10px] text-white">
            {pxText(es
              ? `CANCELAR · DEVUELVE ${Math.floor((breakJob.ironCost ?? 0) / 2)} HIERRO${(breakJob.goldCost ?? 0) > 0 ? ` Y ${Math.floor((breakJob.goldCost ?? 0) / 2)} ORO` : ""}`
              : `CANCEL · REFUND ${Math.floor((breakJob.ironCost ?? 0) / 2)} IRON${(breakJob.goldCost ?? 0) > 0 ? ` AND ${Math.floor((breakJob.goldCost ?? 0) / 2)} GOLD` : ""}`)}
          </button>
        </div>
      );
    }
    const power = diggers.reduce((acc, id) => {
      const orc = game.orcs.find((o) => o.id === id);
      return acc + (orc ? digPowerPerMin(orc) : 0);
    }, 0);
    const etaMin = power > 0
      ? Math.ceil(floorBreakTotalWork(floor) / power) : null;
    const ironCost = floorBreakIronCost(floor);
    const goldCost = floorBreakGoldCost(floor);
    const affordFloor = game.resources.hierro >= ironCost &&
      displayGold(game) >= goldCost;
    // Piso ya pagado sin entregar (v0.399): el panel lo dice
    // y el botón completa la rotura sin cobrar otra vez, en
    // vez de seguir mostrando el coste como si no se hubiera
    // pagado (captura del usuario: «ya se pagó»).
    const floorAlreadyPaid = loadPendingBurnDeliveries().some(
      (x) => x.wallet === currentWalletAddress() &&
        x.descriptor.type === "floorBreak" &&
        x.descriptor.floor === floor && !!x.txHash,
    );
    return (
      <div>
        <p className="font-pixel text-[10px] leading-5 text-[#ffcd75]">
          {pxText(es ? `PISO ${floor + 1} SIN ROMPER` : `FLOOR ${floor + 1} NOT BROKEN`)}
        </p>
        <p className="mt-2 text-xl leading-6 text-[#cdbcf5]">
          {es
            ? `Cada 9 salas es un piso. Para excavar en el piso ${floor + 1} hay que romper su losa a pico. Romperlo requiere refugio nivel ${req} (vas por el ${level}).`
            : `Every 9 rooms is a floor. To dig on floor ${floor + 1} its slab must be broken with picks. Breaking it requires shelter level ${req} (you are ${level}).`}
        </p>
        {floorAlreadyPaid ? (
          <p className="mt-2 text-xl leading-6 text-[#a7f070]" role="alert">
            {es
              ? "Ya pagado: se rompe sin volver a cobrar."
              : "Already paid: it breaks without charging again."}
          </p>
        ) : (
          <p className="mt-2 flex flex-wrap items-center gap-2 text-lg leading-5 text-[#cdbcf5]">
            <span>{es ? "Coste:" : "Cost:"}</span>
            <IronCost amount={ironCost} game={game} lang={lang} />
            {goldCost > 0 && <GoldCost amount={goldCost} game={game} lang={lang} />}
          </p>
        )}
        {breakJob && (
          <p className="mt-2 text-lg leading-5 text-[#ff8fa3]" role="alert">
            {es
              ? `Ya se está rompiendo el piso ${breakJob.floor + 1}: termina ese primero.`
              : `Floor ${breakJob.floor + 1} is already being broken: finish that one first.`}
          </p>
        )}
        {level < req ? (
          <p className="mt-3 text-xl leading-6 text-[#ff6b7a]" role="alert">
            {es
              ? `Sube el refugio al nivel ${req} construyendo, mejorando, reclutando y reclamando objetivos.`
              : `Raise the shelter to level ${req} by building, upgrading, recruiting and claiming quests.`}
          </p>
        ) : (
          <>
            <p className="mt-3 text-lg leading-5 text-[#cdbcf5]">
              {es ? "Elige hasta 4 orcos con picos" : "Pick up to 4 orcs with picks"}
              {etaMin !== null ? ` · ~${etaMin} min` : ""}
            </p>
            {freeOrcs.length === 0 ? (
              <p className="mt-2 text-xl leading-6 text-[#ff6b7a]" role="alert">
                {es ? "No hay orcos disponibles. Libera alguno de su sala." : "No orcs available. Free one from its room."}
              </p>
            ) : (
              <ul className="mt-2 max-h-[36dvh] space-y-1.5 overflow-y-auto pr-1" role="group"
                aria-label={es ? "Orcos disponibles para romper el piso" : "Orcs available to break the floor"}>
                {freeOrcs.map((orc) => {
                  const active = diggers.includes(orc.id);
                  return (
                    <li key={orc.id}>
                      <button type="button" aria-pressed={active}
                        aria-label={`${orc.name} ${statCode(lang, "FUE")} ${effectiveStat(orc, "FUE")}`}
                        onClick={() => setDiggers((prev) => active
                          ? prev.filter((id) => id !== orc.id)
                          : prev.length >= 4 ? prev : [...prev, orc.id])}
                        className="px-btn flex w-full items-center gap-2 px-2.5 py-2 text-left"
                        style={{ backgroundColor: active ? "#38b764" : "#2c2360", color: active ? "#100c26" : "#e6defc" }}>
                        <span className="font-pixel min-w-0 flex-1 truncate text-[9px] leading-4">
                          {pxText(orc.name.toUpperCase())}
                        </span>
                        <span className="font-pixel shrink-0 text-[8px] leading-4">
                          {statCode(lang, "FUE")}{effectiveStat(orc, "FUE")} · NV{orc.level}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <button type="button"
              disabled={(diggers.length === 0 && !floorAlreadyPaid) ||
                Boolean(breakJob) || (!floorAlreadyPaid &&
                  (!affordFloor || (burnBusy && goldCost > 0)))}
              onClick={() => onFloorBreak(floor, diggers)}
              aria-label={floorAlreadyPaid
                ? (es ? `Romper el piso ${floor + 1} ya pagado, sin cobrar otra vez` : `Break floor ${floor + 1}, already paid, no new charge`)
                : (es ? `Romper el piso ${floor + 1} a pico` : `Break floor ${floor + 1} with picks`)}
              className="px-btn font-pixel mt-3 flex w-full items-center justify-center gap-2 bg-[#f2760a] py-3 text-[10px] text-[#100c26]">
              {pxText(floorAlreadyPaid
                ? (es ? `ROMPER EL PISO ${floor + 1} · YA PAGADO` : `BREAK FLOOR ${floor + 1} · ALREADY PAID`)
                : (es ? `ROMPER EL PISO ${floor + 1}` : `BREAK FLOOR ${floor + 1}`))}
              {!floorAlreadyPaid && <IronCost amount={ironCost} game={game} lang={lang} />}
              {!floorAlreadyPaid && goldCost > 0 && <GoldCost amount={goldCost} game={game} lang={lang} />}
            </button>
          </>
        )}
      </div>
    );
  }
  // Paso 2 (v0.256): sala elegida -> panel de excavadores
  // disponibles, con buscador y scroll interno.
  if (selectedType) {
    const type = selectedType;
    const cost = buildCost(game, type);
    const goldCost = buildGoldCost(type);
    const q = query.trim().toLowerCase();
    const shown = q
      ? freeOrcs.filter((o) => o.name.toLowerCase().includes(q))
      : freeOrcs;
    const power = diggers.reduce((acc, id) => {
      const orc = game.orcs.find((o) => o.id === id);
      return acc + (orc ? digPowerPerMin(orc) : 0);
    }, 0);
    const etaMin = power > 0
      ? Math.ceil(digTotalWork(game, cell, type) / power) : null;
    return (
      <div>
        <div className="flex items-center gap-3">
          <img src={ROOM_BG_URL[type]} alt="" width={56} height={42} loading="lazy" className="h-[42px] w-14 shrink-0 border-2 border-black object-cover" draggable={false} />
          <div className="min-w-0 flex-1">
            <p className="font-pixel text-[10px] leading-5 text-white">
              {pxText(roomName(lang, type).toUpperCase())}
            </p>
            <p className="text-lg leading-5 text-[#cdbcf5]">
              {es ? "Elige hasta 4 excavadores" : "Pick up to 4 diggers"}
              {etaMin !== null ? ` · ~${etaMin} min` : ""}
            </p>
          </div>
          <button type="button" onClick={() => setSelectedType(null)}
            aria-label={es ? "Volver a las salas" : "Back to rooms"}
            className="px-btn font-pixel shrink-0 bg-[#3b5dc9] px-2.5 py-2.5 text-[8px] text-white">
            {pxText(es ? "VOLVER" : "BACK")}
          </button>
        </div>
        {freeOrcs.length > 8 && (
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={es ? "Buscar orco…" : "Search orc…"}
            aria-label={es ? "Buscar orco disponible" : "Search available orc"}
            className="mt-3 w-full border-[3px] border-black bg-[#100c26] px-3 py-2 text-xl text-white outline-none focus:border-[#ffcd75]"
          />
        )}
        {freeOrcs.length === 0 ? (
          <p className="mt-3 text-xl leading-6 text-[#ff6b7a]" role="alert">
            {es
              ? "No hay orcos disponibles. Libera alguno de su sala."
              : "No orcs available. Free one from its room."}
          </p>
        ) : (
          <ul
            className="mt-3 max-h-[42dvh] space-y-1.5 overflow-y-auto pr-1"
            role="group"
            aria-label={es ? "Orcos disponibles para excavar" : "Orcs available to dig"}
          >
            {shown.map((orc) => {
              const active = diggers.includes(orc.id);
              return (
                <li key={orc.id}>
                  <button type="button" aria-pressed={active}
                    aria-label={`${orc.name} ${statCode(lang, "FUE")} ${effectiveStat(orc, "FUE")}`}
                    onClick={() => setDiggers((prev) => active
                      ? prev.filter((id) => id !== orc.id)
                      : prev.length >= 4 ? prev : [...prev, orc.id])}
                    className="px-btn flex w-full items-center gap-2 px-2.5 py-2 text-left"
                    style={{ backgroundColor: active ? "#38b764" : "#2c2360", color: active ? "#100c26" : "#e6defc" }}>
                    <span className="font-pixel min-w-0 flex-1 truncate text-[9px] leading-4">
                      {pxText(orc.name.toUpperCase())}
                    </span>
                    <span className="font-pixel shrink-0 text-[8px] leading-4">
                      {statCode(lang, "FUE")}{effectiveStat(orc, "FUE")}
                      {" · "}{statCode(lang, "EFI")}{orc.stats.EFI ?? 0}
                      {" · NV"}{orc.level}
                    </span>
                  </button>
                </li>
              );
            })}
            {shown.length === 0 && (
              <li className="text-lg text-[#cdbcf5]">
                {es ? "Sin resultados." : "No matches."}
              </li>
            )}
          </ul>
        )}
        <button type="button"
          disabled={diggers.length === 0 || (burnBusy && goldCost > 0)}
          onClick={() => onBuild(type, diggers)}
          aria-label={t(lang, "buildAria", { room: roomName(lang, type), cost })}
          className="px-btn font-pixel mt-3 flex w-full items-center justify-center gap-2 bg-[#38b764] py-3 text-[10px] text-[#100c26]">
          {pxText(es ? "EXCAVAR" : "DIG")}
          <IronCost amount={cost} game={game} lang={lang} />
          {goldCost > 0 && <GoldCost amount={goldCost} game={game} lang={lang} />}
        </button>
      </div>
    );
  }
  // Paso 1: tarjetas compactas (imagen + nombre + una línea +
  // coste); el detalle largo solo al tocar info (v0.256).
  return (
    <div>
      <p className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xl leading-6 text-[#cdbcf5]">
        <span>{es ? `Piso ${floorOfCell(cell) + 1}` : `Floor ${floorOfCell(cell) + 1}`}</span>
        <span className="inline-flex items-center gap-1.5">
          <PxIcon name="hierro" size={18} />
          <span className="font-pixel text-[11px] text-[#dbe4ff]">{fmt(game.resources.hierro, lang)}</span>
        </span>
        <span className={locked ? "text-[#ff6b7a]" : "text-[#a7f070]"} role={locked ? "alert" : undefined}>
          {t(lang, locked ? "digLevelReq" : "digLevelOk", { req: required, level })}
        </span>
      </p>
      <div className="sticky top-0 z-10 mb-2 grid grid-cols-2 gap-1.5 bg-[#1e1845] py-1" role="tablist" aria-label={es ? "Tipo de sala" : "Room type"}>
        <button
          type="button"
          role="tab"
          aria-selected={buildTab === "general"}
          onClick={() => setBuildTab("general")}
          className={`px-btn font-pixel px-3 py-2.5 text-[9px] ${buildTab === "general" ? "bg-[#38b764] text-[#100c26]" : "bg-[#2c2360] text-[#cdbcf5]"}`}
        >
          {pxText(es ? "GENERALES" : "GENERAL")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={buildTab === "premium"}
          onClick={() => setBuildTab("premium")}
          className={`px-btn font-pixel px-3 py-2.5 text-[9px] ${buildTab === "premium" ? "bg-[#ffc21f] text-[#100c26]" : "bg-[#2c2360] text-[#cdbcf5]"}`}
        >
          {pxText("PREMIUM")}
        </button>
      </div>
      <ul className="space-y-1.5">
        {BUILD_ORDER.filter((type) =>
          buildTab === "premium"
            ? isPremiumRoom(type) || type === "fundicion"
            : !isPremiumRoom(type) && type !== "fundicion",
        )
          // v0.483: la sala de una sola vez ya construida pasa
          // hasta el fondo de su pestaña (orden estable).
          .sort((a, b) =>
            Number(isUniqueRoom(a) && uniqueRoomExists(game, a)) -
            Number(isUniqueRoom(b) && uniqueRoomExists(game, b)))
          .map((type) => {
          const def = ROOMS[type];
          const cost = buildCost(game, type);
          const goldCost = buildGoldCost(type);
          const isFundicion = type === "fundicion";
          const fundicionLocked = isFundicion && level < FUNDICION_PLAYER_LEVEL;
          // Salas únicas (v0.384): expedición, clanes, mercado,
          // tesorería y radio solo 1 (la fundición ya lo era).
          const uniqueBuilt = isUniqueRoom(type) && uniqueRoomExists(game, type);
          const afford = game.resources.hierro >= cost &&
            displayGold(game) >= goldCost;
          const infoOpen = infoType === type;
          return (
            <li
              key={type}
              className="border-[3px] border-black px-2 py-1.5"
              style={{
                background: `linear-gradient(120deg, ${def.wall} 0%, #241a4d 78%, #171233 100%)`,
                boxShadow: "inset 0 2px 0 rgba(255,255,255,0.22), inset 0 -3px 0 rgba(0,0,0,0.45)",
              }}
            >
              <div className="flex items-center gap-2.5">
                <img src={ROOM_BG_URL[type]} alt="" width={56} height={42} loading="lazy" className="h-[42px] w-14 shrink-0 border-2 border-black object-cover" draggable={false} />
                <div className="min-w-0 flex-1">
                  <p className="font-pixel truncate text-[9px] leading-4 text-white">
                    {pxText(roomName(lang, type).toUpperCase())}
                    {isPremiumRoom(type) && (
                      <span className="ml-1.5 bg-[#ffc21f] px-1 py-px text-[7px] text-[#100c26]">PREMIUM</span>
                    )}
                    {isUniqueRoom(type) && (
                      <span className="ml-1.5 bg-[#3b5dc9] px-1 py-px text-[7px] text-white">{es ? "SOLO 1" : "ONLY 1"}</span>
                    )}
                  </p>
                  <p className="truncate text-lg leading-5 text-[#f4f4f4]/85">{roomShortDesc(lang, type)}</p>
                </div>
                <button
                  type="button"
                  aria-expanded={infoOpen}
                  aria-label={es ? `Info de ${roomName(lang, type)}` : `${roomName(lang, type)} info`}
                  onClick={() => setInfoType(infoOpen ? null : type)}
                  className="px-btn font-pixel shrink-0 bg-[#3b5dc9] px-2 py-2 text-[10px] text-white"
                >
                  i
                </button>
                <button
                  type="button"
                  disabled={!afford || locked || fundicionLocked || uniqueBuilt}
                  onClick={() => {
                    setDiggers(freeOrcs.slice(0, 2).map((o) => o.id));
                    setQuery("");
                    setSelectedType(type);
                  }}
                  aria-label={fundicionLocked
                    ? t(lang, "fundicionReqPlayer", { level: FUNDICION_PLAYER_LEVEL })
                    : uniqueBuilt
                      ? (es ? "Ya tienes una" : "You already have one")
                      : locked
                        ? t(lang, "digLevelReq", { req: required, level })
                        : t(lang, "buildAria", { room: roomName(lang, type), cost })}
                  className="px-btn font-pixel shrink-0 bg-[#38b764] px-2.5 py-2 text-[8px] leading-4 text-[#100c26]"
                >
                  {fundicionLocked
                    ? pxText(t(lang, "digLockedBtn", { req: FUNDICION_PLAYER_LEVEL }))
                    : uniqueBuilt
                      ? pxText(es ? "YA TIENES UNA" : "ALREADY BUILT")
                      : locked ? pxText(t(lang, "digLockedBtn", { req: required })) : t(lang, "buildBtn")}
                  {!uniqueBuilt && (
                  <span className="mt-0.5 flex flex-wrap justify-center gap-1.5">
                    <IronCost amount={cost} game={game} lang={lang} />
                    {goldCost > 0 && <GoldCost amount={goldCost} game={game} lang={lang} />}
                  </span>
                  )}
                </button>
              </div>
              {infoOpen && (
                <div className="mt-1.5 border-t-2 border-black/50 pt-1.5">
                  <p className="text-lg leading-5 text-[#f4f4f4]/90">{roomDesc(lang, type)}</p>
                  <p className="mt-1 text-lg leading-5 text-[#ffcd75]">
                    {roomRole(lang, type)
                      ? (es
                        ? `${roomRole(lang, type)}: máx. ${roomWorkerCap(type)}`
                        : `${roomRole(lang, type)}: max ${roomWorkerCap(type)}`)
                      : (es
                        ? `Trabajadores: máx. ${roomWorkerCap(type)}`
                        : `Workers: max ${roomWorkerCap(type)}`)}
                    {type === "cerveceria" && (es ? ` · ${TAVERN_GUESTS} clientes` : ` · ${TAVERN_GUESTS} guests`)}
                    {type === "hospital" && (es ? ` · máx. ${HOSPITAL_MAX_PATIENTS} caídos` : ` · max ${HOSPITAL_MAX_PATIENTS} downed`)}
                  </p>
                  {isFundicion && (
                    <>
                      <p className="mt-1 text-lg leading-5 text-[#ffcd75]">
                        {t(lang, "fundicionReqOrc", {
                          level: FUNDICION_ORC_LEVEL, min: FUNDICION_SKILL_MIN,
                          n: FUNDICION_SKILLS_NEEDED,
                        })}
                      </p>
                      <p className="text-lg leading-5 text-[#cdbcf5]">
                        {t(lang, "fundicionBaseLine", {
                          perDay: fundicionSimulation()[0]!.basePerDay.toFixed(2),
                          gold: FUNDICION_GOLD_BUILD_COST,
                          days: fundicionSimulation()[0]!.daysToRecoverPurchaseBase.toFixed(1),
                        })}
                      </p>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const fmtEta = (seconds: number) => {
  if (!Number.isFinite(seconds)) return "—";
  const total = Math.max(0, Math.ceil(seconds));
  if (total < 60) return `${total}s`;
  const m = Math.ceil(total / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
};

/** Detalle bajo la fila de un orco (2026-12-21): vida con barra,
 *  equipo (tribu), velocidad/progreso/cansancio (sala) o tiempo
 *  de curación hasta el 100% (enfermería). */
function OrcDetail({
  game, lang, orc, context,
}: {
  game: GameState;
  lang: Lang;
  orc: Orc;
  context: "tribe" | "room" | "heal";
}) {
  const now = Date.now();
  const room = orc.room !== null ? game.cells[orc.room] : null;
  const healthPct = orc.maxHealth > 0
    ? Math.round((orc.health / orc.maxHealth) * 100)
    : 100;
  const equipped = Object.values(orc.equip)
    .filter((id): id is string => Boolean(id))
    .map((id) => SHOP.find((i) => i.id === id))
    .filter((i): i is NonNullable<typeof i> => Boolean(i));
  const stat = room ? ROOMS[room.type].stat : null;
  const speed = stat ? workSpeedFactor(orc, stat) : null;
  const cycle = room ? workCycleSec(orc, room.type) : null;
  const progressPct = Math.round((orc.workProgress ?? 0) * 100);
  const eta70 = context === "heal" ? healEtaSec(game, orc, 0.7, now) : Infinity;
  const eta100 = context === "heal" ? healEtaSec(game, orc, 1, now) : Infinity;
  const healRate = orc.medical === "recovering" && orc.room !== null
    ? patientHealPerMin(game, orc.room, now)
    : medicSelfHealPerMin(orc);
  return (
    <div className="mt-1.5 space-y-1">
      <div className="flex items-center gap-2">
        <PxIcon name="corazon" size={14} />
        <div className="min-w-0 flex-1">
          <Bar value={orc.health} max={orc.maxHealth} color={healthPct <= 25 ? "#e04a4a" : "#38b764"} />
        </div>
        <span className="shrink-0 text-base leading-4 text-[#cdbcf5]">
          {healthPct}% · {Math.floor(orc.health)}/{orc.maxHealth}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span className="font-pixel shrink-0 text-[8px] text-[#8fa3c9]">
          {lang === "es" ? "SUENO" : "SLEEP"}
        </span>
        <div className="min-w-0 flex-1">
          <Bar value={orc.sleepiness ?? 0} max={100} color={(orc.sleepiness ?? 0) >= 85 ? "#e04a4a" : (orc.sleepiness ?? 0) >= 60 ? "#f2b83b" : "#41a6f6"} />
        </div>
        <span className="shrink-0 text-base leading-4 text-[#cdbcf5]">
          {Math.round(orc.sleepiness ?? 0)}%{orcSleeping(orc) ? " Zzz" : ""}
        </span>
      </div>
      {context === "tribe" && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-base leading-4 text-[#cdbcf5]">
          <span>{t(lang, "equipped")}</span>
          {equipped.length === 0 ? (
            <span className="text-[#8fa3c9]">{t(lang, "noGear")}</span>
          ) : equipped.map((item) => (
            <span key={item.id} className="flex items-center gap-1 text-[#ffcd75]">
              <PxIcon name={item.icon} size={14} />
              {shopName(lang, item.id)}
            </span>
          ))}
        </p>
      )}
      {context === "room" && speed !== null && cycle !== null && !orc.down && !orc.medical && (
        <>
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <Bar value={orc.workProgress ?? 0} max={1} color="#41a6f6" />
            </div>
            <span className="shrink-0 text-base leading-4 text-[#cdbcf5]">
              {t(lang, "speedLine", {
                speed: speed.toFixed(2), cycle: fmtEta(cycle), pct: progressPct,
              })}
            </span>
          </div>
          <p className="text-base leading-4 text-[#8fa3c9]">
            {t(lang, "fatigue")} {Math.round(orc.fatigue ?? 0)}%
            {orcOnBreak(orc) && orc.breakUntil != null && (
              <> · {t(lang, "breakLeft", { time: fmtCountdown((orc.breakUntil - now) / 1000) })}</>
            )}
          </p>
        </>
      )}
      {context === "heal" && !orc.down && (
        <p className="text-base leading-4 text-[#7bf0a0]">
          {healthPct >= 100
            ? t(lang, "healEtaFull", { pct: healthPct, eta100: fmtEta(0) })
            : !Number.isFinite(eta100)
              ? t(lang, "healPaused", { pct: healthPct })
              : orc.medical === "recovering" && healthPct < 70
                ? t(lang, "healEta", {
                    pct: healthPct, eta70: fmtEta(eta70), eta100: fmtEta(eta100),
                  })
                : t(lang, "healEtaFull", { pct: healthPct, eta100: fmtEta(eta100) })}
          {" · "}{t(lang, "healRate", { rate: healRate.toFixed(1) })}
        </p>
      )}
    </div>
  );
}

function OrcRow({
  game, lang, orc, frame, onTap, action, detail,
}: {
  game: GameState;
  lang: Lang;
  orc: Orc;
  frame: number;
  onTap?: () => void;
  action?: React.ReactNode;
  detail?: "tribe" | "room" | "heal";
}) {
  const room = orc.room !== null ? game.cells[orc.room] : null;
  // Ropa (v0.440): vigía defensor con su ropa de vigilante y
  // paciente con su bata, también en las listas.
  const outfitTool = orc.medical
    ? "paciente" as const
    : orc.defending
      ? "torre" as const
      : room?.type ?? null;
  const shirt = orc.medical
    ? "#dfeef5"
    : outfitTool && outfitTool !== "paciente"
      ? ROOMS[outfitTool].frame
      : "#4a5fc9";
  return (
    <li className="border-[3px] border-black bg-[#100c26] px-2 py-1.5">
      <div className="flex items-center gap-2.5">
      <button
        type="button"
        onClick={onTap}
        aria-label={t(lang, "orcCardAria", { name: orc.name })}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
      >
        <img src={orcSprite(orc.skin, orc.hair, shirt, orcOnBreak(orc) ? 0 : frame, outfitTool, orc.id, orcOnBreak(orc) ? "rest" : "work")} alt="" width={40} height={47} className="pixelated shrink-0" draggable={false} />
        <span className="min-w-0">
          <span className="font-pixel block truncate text-[9px] leading-4 text-white">
            {pxText(orc.name.toUpperCase())} <span className="text-[#5ce1ff]">{t(lang, "levelShort")} {orc.level}</span>
          </span>
          <span className="block truncate text-lg leading-5 text-[#cdbcf5]">
            {room ? roomName(lang, room.type) : t(lang, "noRoom")} · {statCode(lang, "FUE")} {effectiveStat(orc, "FUE")} {statCode(lang, "AGI")} {effectiveStat(orc, "AGI")} {statCode(lang, "INT")} {effectiveStat(orc, "INT")} {statCode(lang, "CAR")} {effectiveStat(orc, "CAR")}
            {(orc.stats.EFI ?? 0) > 0 && <> · {statCode(lang, "EFI")} {orc.stats.EFI}</>}
            {orc.down && (
              <span className="font-pixel px-blink ml-1.5 bg-[#b13e53] px-1 py-px text-[7px] text-white">
                {t(lang, "downBadge")}
              </span>
            )}
            {orc.medical && (
              <span className="font-pixel ml-1.5 bg-[#1e8a7d] px-1 py-px text-[7px] text-white">
                {t(lang, room?.type === "hospital" ? "hospitalPatientBadge" : "patientBadge")}
              </span>
            )}
            {!orc.down && !orc.medical && orc.room !== null && !orcArrived(orc) && (
              <span className="font-pixel ml-1.5 bg-[#8a6d1e] px-1 py-px text-[7px] text-white">
                {t(lang, "onTheWay")}
              </span>
            )}
            {orcLocked(orc, Date.now()) && (
              <span className="font-pixel ml-1.5 bg-[#8b2fc9] px-1 py-px text-[7px] text-white">
                {t(lang, "trainLockedBadge", { time: fmtCountdown(((orc.trainEndsAt ?? 0) - Date.now()) / 1000) })}
              </span>
            )}
            {orcOnBreak(orc) && (
              <span className="font-pixel ml-1.5 bg-[#2b7fd4] px-1 py-px text-[7px] text-white">
                {t(lang, "onBreakBadge")}
              </span>
            )}
            {orcPregnant(orc) && (
              <span className="font-pixel ml-1.5 bg-[#c026d3] px-1 py-px text-[7px] text-white">
                {lang === "en" ? "PREGNANT" : "EMBARAZADA"}
              </span>
            )}
            {orcCaringBaby(orc) && !orcPregnant(orc) && (
              <span className="font-pixel ml-1.5 bg-[#ff8fb3] px-1 py-px text-[7px] text-[#100c26]">
                {lang === "en" ? "WITH BABY" : "CON SU BEBE"}
              </span>
            )}
            {orc.defending && (
              <span className="font-pixel ml-1.5 bg-[#e04a4a] px-1 py-px text-[7px] text-white">
                {lang === "en" ? "DEFENDING" : "DEFENDIENDO"}
              </span>
            )}
            {!orc.defending && orcPatrolling(orc) && (
              <span className="font-pixel ml-1.5 bg-[#2b7fd4] px-1 py-px text-[7px] text-white">
                {lang === "en" ? "PATROLLING" : "PATRULLANDO"}
              </span>
            )}
            {orc.templeVisitUntil != null && (
              <span className="font-pixel ml-1.5 bg-[#d8b98a] px-1 py-px text-[7px] text-[#100c26]">
                {lang === "en" ? "AT TEMPLE" : "EN EL TEMPLO"}
              </span>
            )}
          </span>
        </span>
      </button>
      {action}
      </div>
      {detail && <OrcDetail game={game} lang={lang} orc={orc} context={detail} />}
    </li>
  );
}

// ------------------------------------------------- logs de uso de salas
// v0.541 (orden del usuario): saber de verdad si los orcos
// usan cada sala. Entradas, minutos-orco, actividad, hechos
// (borracheras, encuentros, embarazos, templo…) y última vez.
function roomUseKindLabel(lang: Lang, kind: RoomUseKind): string {
  const es: Record<RoomUseKind, string> = {
    trabajo: "Trabajando", descanso: "De descanso", durmiendo: "Durmiendo",
    taberna: "Tomando en la taberna", borracho: "Borracho",
    templo: "Visita al templo", paciente: "Paciente", caido: "Caído",
    embarazo: "Embarazada", cuidado_bebe: "Cuidando al bebé",
    encuentro: "Encuentro", entrenamiento: "Entrenando",
    estudio: "Estudiando", patrulla: "Patrullando",
    defensa: "Defendiendo", presente: "Presente sin trabajar",
  };
  const en: Record<RoomUseKind, string> = {
    trabajo: "Working", descanso: "On break", durmiendo: "Sleeping",
    taberna: "Drinking at the tavern", borracho: "Drunk",
    templo: "Temple visit", paciente: "Patient", caido: "Down",
    embarazo: "Pregnant", cuidado_bebe: "Caring for baby",
    encuentro: "Encounter", entrenamiento: "Training",
    estudio: "Studying", patrulla: "Patrolling",
    defensa: "Defending", presente: "Present, not working",
  };
  return (lang === "es" ? es : en)[kind];
}

function roomUseEventLabel(lang: Lang, event: RoomUseEvent): string {
  const es: Record<RoomUseEvent, string> = {
    borrachera: "Se emborrachó", encuentro: "Encuentro en el dormitorio",
    embarazo: "Embarazo", parto: "Parto",
    bebe_tribu: "Bebé se unió a la tribu", confesion: "Confesión",
    pedir: "Pedir por la tribu", misa: "Misa",
    sesion: "Sesión completada", recuperado: "Paciente recuperado",
    candidato: "Candidato captado", charla: "Charla",
    fabricado: "Ítem fabricado", pocion: "Poción producida",
  };
  const en: Record<RoomUseEvent, string> = {
    borrachera: "Got drunk", encuentro: "Bedroom encounter",
    embarazo: "Pregnancy", parto: "Birth",
    bebe_tribu: "Baby joined the tribe", confesion: "Confession",
    pedir: "Prayer for the tribe", misa: "Mass",
    sesion: "Session completed", recuperado: "Patient recovered",
    candidato: "Candidate found", charla: "Chat",
    fabricado: "Item crafted", pocion: "Potion brewed",
  };
  return (lang === "es" ? es : en)[event];
}

/** Minutos-orco legibles: «<1 min», «25 min», «3 h 05 min». */
function fmtRoomMinutes(lang: Lang, minutes: number): string {
  void lang; // mismo formato en EN/ES
  if (!(minutes > 0)) return "0 min";
  if (minutes < 1) return "<1 min";
  const total = Math.round(minutes);
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m > 0 ? `${h} h ${String(m).padStart(2, "0")} min` : `${h} h`;
}

/** Cuándo fue: hoy/ayer con hora, o fecha corta con hora. */
function fmtRoomWhen(lang: Lang, at: number): string {
  const date = new Date(at);
  const time = date.toLocaleTimeString(lang === "es" ? "es-ES" : "en-GB", {
    hour: "2-digit", minute: "2-digit",
  });
  const today = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(date, today)) return `${lang === "es" ? "hoy" : "today"} ${time}`;
  const yesterday = new Date(today.getTime() - 24 * 60 * 60_000);
  if (sameDay(date, yesterday))
    return `${lang === "es" ? "ayer" : "yesterday"} ${time}`;
  return `${date.toLocaleDateString(lang === "es" ? "es-ES" : "en-GB", {
    day: "numeric", month: "short",
  })} ${time}`;
}

function RoomUseBreakdown({
  lang, byKind, events,
}: {
  lang: Lang;
  byKind: Partial<Record<RoomUseKind, { visits: number; minutes: number }>>;
  events: Partial<Record<RoomUseEvent, number>>;
}) {
  const kinds = (Object.entries(byKind) as [RoomUseKind, { visits: number; minutes: number }][])
    .filter(([, v]) => v.visits > 0 || v.minutes > 0)
    .sort((a, b) => b[1].minutes - a[1].minutes || b[1].visits - a[1].visits);
  const facts = (Object.entries(events) as [RoomUseEvent, number][])
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  if (kinds.length === 0 && facts.length === 0) return null;
  return (
    <div className="mt-1.5">
      {kinds.length > 0 && (
        <ul className="space-y-0.5">
          {kinds.map(([kind, v]) => (
            <li key={kind} className="flex items-baseline justify-between gap-2 text-lg leading-5">
              <span className="min-w-0 text-[#cdbcf5]">{roomUseKindLabel(lang, kind)}</span>
              <span className="shrink-0 text-white">
                {v.visits}× · {fmtRoomMinutes(lang, v.minutes)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {facts.length > 0 && (
        <p className="mt-1 text-lg leading-5 text-[#ffcd75]">
          {facts.map(([event, n]) =>
            `${roomUseEventLabel(lang, event)}: ${n}`).join(" · ")}
        </p>
      )}
    </div>
  );
}

/** Sección de uso dentro del panel de una sala (v0.541). */
function RoomUseSection({
  game, lang, cell, onRoomLogs,
}: {
  game: GameState;
  lang: Lang;
  cell: number;
  onRoomLogs?: () => void;
}) {
  const room = game.cells[cell];
  if (!room) return null;
  // Log de ESTA sala (su celda), no del tipo: otra sala
  // igual que sí se use no tapa a esta si nadie entra.
  const row = roomUseSummary(game).find((r) => r.cell === cell && r.built);
  const sameType = game.cells.filter((r) => r?.type === room.type).length;
  const typeStat = game.roomUse?.[room.type];
  const recent = (game.roomUseLog ?? [])
    .filter((e) => e.cell === cell && e.type === room.type)
    .slice(-6)
    .reverse();
  const used = !!row && (row.visits > 0 || row.minutes > 0 ||
    Object.keys(row.events).length > 0);
  return (
    <div
      className="px-frame mt-3 bg-[#100c26] px-3 py-2.5"
      style={{ ["--frame" as string]: ROOMS[room.type].frame }}
    >
      <h3 className="font-pixel text-[9px] leading-4 text-[#5ce1ff]">
        {pxText(lang === "es" ? "LOG DE USO" : "USAGE LOG")}
      </h3>
      {!used ? (
        <p className="mt-1 text-lg leading-5 text-[#ff8fa3]">
          {lang === "es"
            ? "Sin uso registrado todavía: ningún orco ha entrado desde que empezó el registro."
            : "No use recorded yet: no orc has entered since logging started."}
        </p>
      ) : (
        <>
          <p className="mt-1 text-xl leading-6 text-white">
            {lang === "es"
              ? `${row!.visits} entradas · ${fmtRoomMinutes(lang, row!.minutes)} de orcos dentro`
              : `${row!.visits} entries · ${fmtRoomMinutes(lang, row!.minutes)} of orcs inside`}
            {row!.present > 0 && (
              <span className="text-[#a7f070]">
                {lang === "es"
                  ? ` · ahora: ${row!.present}`
                  : ` · now: ${row!.present}`}
              </span>
            )}
          </p>
          {row!.lastAt != null && (
            <p className="text-lg leading-5 text-[#cdbcf5]">
              {lang === "es" ? "Última vez: " : "Last used: "}
              {fmtRoomWhen(lang, row!.lastAt)}
            </p>
          )}
          {sameType > 1 && typeStat && (
            <p className="text-lg leading-5 text-[#8fa3c9]">
              {lang === "es"
                ? `Entre tus ${sameType} salas de este tipo: ${typeStat.visits} entradas · ${fmtRoomMinutes(lang, typeStat.minutes)}`
                : `Across your ${sameType} rooms of this type: ${typeStat.visits} entries · ${fmtRoomMinutes(lang, typeStat.minutes)}`}
            </p>
          )}
          <RoomUseBreakdown lang={lang} byKind={row!.byKind} events={row!.events} />
          {recent.length > 0 && (
            <ul className="mt-2 space-y-0.5 border-t-2 border-[#2a1e5e] pt-1.5">
              {recent.map((e, i) => (
                <li key={`${e.at}-${i}`} className="text-lg leading-5 text-[#cdbcf5]">
                  <span className="text-[#8fa3c9]">{fmtRoomWhen(lang, e.at)}</span>{" "}
                  {e.orcName ? `${e.orcName} · ` : ""}
                  {e.kind === "evento" && e.event
                    ? roomUseEventLabel(lang, e.event)
                    : roomUseKindLabel(lang, e.kind as RoomUseKind)}
                  {e.cell >= 0 && e.cell !== cell
                    ? (lang === "es"
                      ? ` (piso ${floorOfCell(e.cell) + 1})`
                      : ` (floor ${floorOfCell(e.cell) + 1})`)
                    : ""}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {game.roomUseSince != null && (
        <p className="mt-1.5 text-base leading-5 text-[#8fa3c9]">
          {lang === "es"
            ? `Registro desde el ${fmtRoomWhen(lang, game.roomUseSince)}.`
            : `Logging since ${fmtRoomWhen(lang, game.roomUseSince)}.`}
        </p>
      )}
      {onRoomLogs && (
        <button
          type="button"
          onClick={onRoomLogs}
          aria-label={lang === "es" ? "Ver logs de todas las salas" : "See all room logs"}
          className="px-btn font-pixel mt-2 w-full bg-[#3b5dc9] py-2.5 text-[9px] text-white"
        >
          {pxText(lang === "es" ? "LOGS DE TODAS LAS SALAS" : "ALL ROOM LOGS")}
        </button>
      )}
    </div>
  );
}

/** Hoja con el uso de todas las salas (v0.541): las usadas
 *  primero por tiempo de orcos dentro; las construidas sin
 *  uso quedan al final marcadas. Tocar una abre su sala. */
function RoomUseSheet({
  game, lang, onRoom,
}: {
  game: GameState;
  lang: Lang;
  onRoom: (cell: number) => void;
}) {
  const rows = roomUseSummary(game);
  const recent = (game.roomUseLog ?? []).slice(-60).reverse();
  return (
    <div>
      <p className="text-lg leading-5 text-[#cdbcf5]">
        {lang === "es"
          ? "Entradas y tiempo de orcos dentro de cada sala individual, por actividad. Una sala con ceros no la está usando nadie, aunque otra igual sí se use."
          : "Entries and orc time inside each individual room, by activity. A room with zeros is not being used by anyone, even if another of the same type is."}
        {game.roomUseSince != null && (lang === "es"
          ? ` Registro desde el ${fmtRoomWhen(lang, game.roomUseSince)}.`
          : ` Logging since ${fmtRoomWhen(lang, game.roomUseSince)}.`)}
      </p>
      <ul className="mt-3 space-y-2">
        {rows.map((row) => {
          const used = row.visits > 0 || row.minutes > 0 ||
            Object.keys(row.events).length > 0;
          return (
            <li
              key={`${row.cell}:${row.type}`}
              className="border-[3px] border-black bg-[#100c26] px-3 py-2.5"
              style={{ boxShadow: `inset 0 0 0 2px ${ROOMS[row.type].frame}55` }}
            >
              <button
                type="button"
                disabled={!row.built}
                onClick={() => row.built && onRoom(row.cell)}
                aria-label={lang === "es"
                  ? `Abrir ${roomName(lang, row.type)} del piso ${floorOfCell(row.cell) + 1}`
                  : `Open ${roomName(lang, row.type)} on floor ${floorOfCell(row.cell) + 1}`}
                className="flex w-full items-baseline justify-between gap-2 text-left disabled:opacity-70"
              >
                <span className="font-pixel min-w-0 text-[9px] leading-4 text-white">
                  {pxText(roomName(lang, row.type).toUpperCase())}
                  <span className="text-[#8fa3c9]">
                    {lang === "es"
                      ? ` · PISO ${floorOfCell(row.cell) + 1}`
                      : ` · FLOOR ${floorOfCell(row.cell) + 1}`}
                    {row.built ? ` · NV${row.level}` : ""}
                  </span>
                  {!row.built && (
                    <span className="text-[#8fa3c9]">
                      {lang === "es" ? " (demolida)" : " (demolished)"}
                    </span>
                  )}
                </span>
                {used ? (
                  <span className="shrink-0 text-lg leading-5 text-[#a7f070]">
                    {row.present > 0
                      ? (lang === "es" ? `ahora: ${row.present}` : `now: ${row.present}`)
                      : row.lastAt != null
                        ? fmtRoomWhen(lang, row.lastAt)
                        : ""}
                  </span>
                ) : (
                  <span className="font-pixel shrink-0 text-[8px] leading-4 text-[#ff8fa3]">
                    {pxText(lang === "es" ? "SIN USO" : "UNUSED")}
                  </span>
                )}
              </button>
              <p className="mt-0.5 text-xl leading-6 text-white">
                {lang === "es"
                  ? `${row.visits} entradas · ${fmtRoomMinutes(lang, row.minutes)} de orcos dentro`
                  : `${row.visits} entries · ${fmtRoomMinutes(lang, row.minutes)} of orcs inside`}
              </p>
              <RoomUseBreakdown lang={lang} byKind={row.byKind} events={row.events} />
            </li>
          );
        })}
      </ul>
      <h3 className="font-pixel mb-2 mt-6 text-[9px] text-[#5ce1ff]">
        {pxText(lang === "es" ? "ÚLTIMAS ENTRADAS" : "LATEST ENTRIES")}
      </h3>
      {recent.length === 0 ? (
        <p className="text-lg leading-5 text-[#cdbcf5]">
          {lang === "es"
            ? "Todavía no hay entradas registradas."
            : "No entries recorded yet."}
        </p>
      ) : (
        <ul className="space-y-1">
          {recent.map((e, i) => (
            <li key={`${e.at}-${i}`} className="text-lg leading-5 text-[#cdbcf5]">
              <span className="text-[#8fa3c9]">{fmtRoomWhen(lang, e.at)}</span>{" "}
              {e.orcName ? `${e.orcName} · ` : ""}
              <span className="text-white">{roomName(lang, e.type)}</span>
              {e.cell >= 0
                ? (lang === "es"
                  ? ` (piso ${floorOfCell(e.cell) + 1})`
                  : ` (floor ${floorOfCell(e.cell) + 1})`)
                : ""}{" "}
              · {e.kind === "evento" && e.event
                ? roomUseEventLabel(lang, e.event)
                : roomUseKindLabel(lang, e.kind as RoomUseKind)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RoomSheet({
  game, lang, cell, frame, burnBusy, claimSmelteryBusy, smelteryMintQueued,
  smelteryLastMint,
  onClaimSmeltery, onUpgrade, onRebuild, onRepair, onDemolish, onOrc, onAssign, onUnassign,
  onAcceptCandidate, onRejectCandidate, onRerollCandidates, onRoomAction, onTempleBlessing,
  onRoomLogs,
}: {
  game: GameState;
  lang: Lang;
  cell: number;
  frame: number;
  burnBusy: boolean;
  claimSmelteryBusy?: boolean;
  smelteryMintQueued?: number;
  smelteryLastMint?: { amount: number; txHash: string; at: number } | null;
  onClaimSmeltery?: () => void;
  onUpgrade: () => void;
  onRebuild: () => void;
  onRepair: () => void;
  onDemolish: () => void;
  onOrc: (id: number) => void;
  onAssign: (orcId: number) => void;
  onUnassign: (orcId: number) => void;
  onAcceptCandidate?: (id: number) => void;
  onRejectCandidate?: (id: number) => void;
  onRerollCandidates?: () => void;
  onRoomAction?: (fn: (s: GameState) => { ok: boolean; msg: string }) => void;
  onTempleBlessing?: () => void;
  onRoomLogs?: () => void;
}) {
  const [confirmDemolish, setConfirmDemolish] = useState(false);
  const [treasuryAmount, setTreasuryAmount] = useState("");
  const [infoOpen, setInfoOpen] = useState(false);
  const room = game.cells[cell];
  if (!room) return <p className="text-xl">{t(lang, "unexcavatedRock")}</p>;
  const def = ROOMS[room.type];
  const workers = roomWorkers(game, cell);
  const occupants = roomOrcs(game, cell);
  // Cupo de personal por sala (v0.384): taberna 1, prisión 2,
  // tesorería 1…; clientes/pacientes/visitas no ocupan cupo.
  const cap = roomWorkerCap(room.type);
  const staffCount = roomStaff(game, cell).length;
  const role = roomRole(lang, room.type);
  const presentWorkers = workers.filter((o) => orcArrived(o) && !orcOnBreak(o));
  const onTheWay = occupants.filter((o) => !orcArrived(o) && !o.down).length;
  const underAttack = roomUnderAttack(game, cell);
  const status = roomStatus(game, cell);
  const prod = status.prod;
  const cost = upgradeCost(room);
  const maxed = room.level >= 5;
  // v0.483: de expedición no sale para asignarse en otra sala.
  const idle = game.orcs.filter((o) => o.room === null && !o.down && !o.medical && !orcMothering(o) && o.expeditionId == null);
  // Fundición: lista de orcos que cumplen (nivel 10+ y
  // mínimo 8 en 3 habilidades), estén donde estén, para poder
  // reasignarlos aunque trabajen en otra sala. Los ya presentes
  // van al final; el resto por nivel e INT descendentes.
  const fundicionQualified = room.type === "fundicion"
    ? game.orcs
        .filter((o) => fundicionOrcCheck(o).ok && o.expeditionId == null && !o.down && !o.medical)
        .sort((a, b) =>
          Number(a.room === cell) - Number(b.room === cell) ||
          b.level - a.level ||
          (b.stats.INT ?? 0) - (a.stats.INT ?? 0) ||
          a.name.localeCompare(b.name))
    : [];
  // En la Fundición los sin sala cualificados ya salen en la
  // lista de arriba con su botón; la lista genérica de sin sala
  // queda para los que no cumplen, mostrando qué les falta.
  const idleForAssign = room.type === "fundicion"
    ? idle.filter((o) => !fundicionOrcCheck(o).ok)
    : idle;
  const d = derived(game);
  const invested = roomInvested(room);
  const investedGold = roomInvestedGold(room);
  const refund = demolishRefund(room);
  const refundGold = demolishRefundGold(room);
  const upgradeGold = upgradeGoldCost(room);
  const fundicionDay = room.type === "fundicion" ? fundicionToday(game) : null;
  const warnings = demolishWarnings(game, cell);

  return (
    <div>
      <div className="flex items-start gap-3">
        <img src={ROOM_BG_URL[room.type]} alt="" width={96} height={72} loading="lazy" className="h-[72px] w-24 shrink-0 border-[3px] border-black object-cover" draggable={false} />
        <div className="min-w-0 flex-1">
          <p className="font-pixel text-[10px] leading-5 text-white">
            {t(lang, "levelOf", { level: room.level })}
            {isPremiumRoom(room.type) && (
              <span className="ml-2 bg-[#ffc21f] px-1.5 py-0.5 text-[8px] text-[#100c26]">
                {pxText(lang === "es" ? "PREMIUM" : "PREMIUM")}
              </span>
            )}
          </p>
          <p className="flex items-center gap-2 text-xl leading-6 text-[#cdbcf5]">
            <span className="min-w-0 flex-1">{roomShortDesc(lang, room.type)}</span>
            <button type="button" aria-expanded={infoOpen}
              aria-label={lang === "es" ? `Info de ${roomName(lang, room.type)}` : `${roomName(lang, room.type)} info`}
              onClick={() => setInfoOpen(!infoOpen)}
              className="px-btn font-pixel shrink-0 bg-[#3b5dc9] px-2 py-1.5 text-[10px] text-white">i</button>
          </p>
          {infoOpen && (
            <p className="text-lg leading-5 text-[#cdbcf5]">{roomDesc(lang, room.type)}</p>
          )}
          {role && room.type !== "estar" && (
            <p className="text-lg leading-5 text-[#ffcd75]">
              {lang === "es"
                ? `${role}: ${staffCount}/${cap}`
                : `${role}: ${staffCount}/${cap}`}
              {room.type === "cerveceria" && (lang === "es"
                ? ` · clientes ${tavernGuests(game, cell)}/${TAVERN_GUESTS}`
                : ` · guests ${tavernGuests(game, cell)}/${TAVERN_GUESTS}`)}
              {room.type === "hospital" && (lang === "es"
                ? ` · pacientes ${hospitalPatientCount(game, cell)}/${HOSPITAL_MAX_PATIENTS}`
                : ` · patients ${hospitalPatientCount(game, cell)}/${HOSPITAL_MAX_PATIENTS}`)}
            </p>
          )}
          {room.type === "hospital" && (
            <p className={`text-lg leading-5 ${presentWorkers.length === 0 ? "text-[#ffcd75]" : "text-[#7bf0a0]"}`} role={presentWorkers.length === 0 ? "alert" : undefined}>
              {presentWorkers.length === 0
                ? (lang === "es"
                  ? "Sin personal presente: no cura. Asigna médico/enfermeros."
                  : "No staff present: it does not heal. Assign a doctor/nurses.")
                : lang === "es"
                  ? `Cura ${hospitalHealPerMin(game, cell, Date.now()).toFixed(1)} vida/min · por paciente: 0,3 comida + 0,3 agua + 0,1 minerales/min`
                  : `Heals ${hospitalHealPerMin(game, cell, Date.now()).toFixed(1)} HP/min · per patient: 0.3 food + 0.3 water + 0.1 minerals/min`}
            </p>
          )}
          {room.type === "enfermeria" && (() => {
            const rate = infirmaryHealPerMin(game, cell, Date.now());
            return (
              <p className={`text-lg leading-5 ${rate <= 0 ? "text-[#ffcd75]" : "text-[#7bf0a0]"}`} role={rate <= 0 ? "alert" : undefined}>
                {rate <= 0
                  ? (lang === "es"
                    ? "Sin personal presente: no cura. Asigna médicos."
                    : "No staff present: it does not heal. Assign medics.")
                  : lang === "es"
                    ? `Cura ${rate.toFixed(1)} vida/min con el personal presente`
                    : `Heals ${rate.toFixed(1)} HP/min with the staff present`}
              </p>
            );
          })()}
          {room.type === "armeria" && armoryIdle(game, Date.now()) && (
            <p className="font-pixel px-blink mt-1 text-[9px] leading-4 text-[#a7f070]" role="alert">
              {pxText(lang === "es" ? "LIBRE PARA FABRICAR" : "FREE TO CRAFT")}
            </p>
          )}
          {room.type === "laboratorio" && labIdleReason(game, cell, Date.now()) && (
            <p className="font-pixel px-blink mt-1 text-[9px] leading-4 text-[#ffcd75]" role="alert">
              {pxText(labIdleReason(game, cell, Date.now()) === "tope"
                ? (lang === "es" ? "TOPE DE HOY ALCANZADO" : "DAILY CAP REACHED")
                : (lang === "es" ? "PARADO: FALTAN RECURSOS" : "STOPPED: MISSING RESOURCES"))}
            </p>
          )}
          {def.prod && (
            <p className="flex items-center gap-1.5 text-xl leading-6">
              <PxIcon name={def.prod} size={18} />
              <span className="text-[#a7f070]">+{prod.toFixed(2)}/min</span>
              {room.type === "mina" && (
                <span className="text-[#cdbcf5]">{t(lang, "sellAtMarket")}</span>
              )}
            </p>
          )}
          {underAttack && !room.ruined && (
            <p className="flex items-center gap-1.5 text-xl leading-6" role="alert">
              <PxIcon name="espadas" size={18} />
              <span className="text-[#ff8fa3]">{t(lang, "underAttackNoProd")}</span>
            </p>
          )}
          {!underAttack && onTheWay > 0 && def.prod && (
            <p className="text-lg leading-5 text-[#ffcd75]">
              {t(lang, "onTheWayHint", { n: onTheWay })}
            </p>
          )}
          {!room.ruined && presentWorkers.length === 0 && occupants.length === 0 && room.type !== "almacen" && (
            <p className="flex items-center gap-1.5 text-xl leading-6 text-[#8fa3c9]">
              <PxIcon name="silencio" size={18} />
              {t(lang, "lightsOff")}
            </p>
          )}
          {room.type === "cocina" && room.level >= 3 && workers.length > 0 && (
            <p className="flex items-center gap-1.5 text-xl leading-6">
              <PxIcon name="agua" size={18} />
              {status.block === "sin_agua" ? (
                <span className="font-pixel px-blink text-[9px] text-[#ff6b7a]">
                  {pxText(t(lang, "kitchenNoWater"))}
                </span>
              ) : (
                <span className="text-[#cdbcf5]">
                  {t(lang, "kitchenWater", {
                    n: status.waterUse.toFixed(1), level: room.level,
                  })}
                  {" "}({cocinaWaterPerWorker(room.level).toFixed(1)}/orc)
                </span>
              )}
            </p>
          )}
          {room.type === "cocina" && game.resources.comida < 25 && (
            <p className="text-xl leading-6 text-[#ffcd75]">
              {lang === "en"
                ? "Survival: food is low — keep the farm and kitchen staffed and stock rations before digging deeper."
                : "Supervivencia: comida baja — mantén granja y cocina con personal y acumula raciones antes de excavar más hondo."}
            </p>
          )}
          {room.type === "forja" && workers.length > 0 && (
            <p className="flex items-center gap-1.5 text-xl leading-6">
              <PxIcon name="minerales" size={18} />
              {status.block ? (
                <span className="font-pixel px-blink text-[9px] text-[#ff6b7a]">
                  {pxText(t(lang, status.block === "sin_mina" ? "forgeNeedsMine" : status.block === "sin_oro" ? "goldUpkeepBadge" : "forgeNoMinerals"))}
                </span>
              ) : (
                <span className="text-[#cdbcf5]">
                  {t(lang, "forgeMineralsUse2", {
                    n: status.mineralUse.toFixed(1),
                    per: forjaMineralPerWorker(room.level).toFixed(1),
                    level: room.level,
                  })}
                </span>
              )}
            </p>
          )}
          {room.type === "fundicion" && fundicionDay && (
            <div className="mt-1">
              <p className="flex items-center gap-1.5 text-xl leading-6">
                <PxIcon name="oro" size={18} />
                <span className="text-[#ffcd75]">
                  {t(lang, "fundicionDailyCap", {
                    produced: fundicionDay.produced.toFixed(2),
                    cap: fundicionDay.cap,
                  })}
                </span>
              </p>
              <Bar value={fundicionDay.produced} max={fundicionDay.cap} color="#f2b83b" />
              {status.block === "tope_diario" ? (
                <p className="font-pixel px-blink mt-1 text-[9px] leading-4 text-[#ffcd75]" role="alert">
                  {pxText(t(lang, "fundicionCapReached"))}
                </p>
              ) : status.block === "sin_hierro" ? (
                <p className="font-pixel px-blink mt-1 text-[9px] leading-4 text-[#ff6b7a]" role="alert">
                  {pxText(t(lang, "fundicionNoIron"))}
                </p>
              ) : status.block === "sin_minerales" ? (
                <p className="font-pixel px-blink mt-1 text-[9px] leading-4 text-[#ff6b7a]" role="alert">
                  {pxText(t(lang, "fundicionNoMinerals"))}
                </p>
              ) : status.block === "sin_agua" ? (
                <p className="font-pixel px-blink mt-1 text-[9px] leading-4 text-[#ff6b7a]" role="alert">
                  {pxText(t(lang, "fundicionNoWater"))}
                </p>
              ) : null}
              {/* Los tres insumos siempre visibles (v0.161):
                  hierro, minerales y agua por oro y por minuto
                  al ritmo actual, también cuando está parada. */}
              <p className="mt-1 text-lg leading-5 text-[#cdbcf5]">
                {t(lang, "fundicionUse", {
                  iron: (status.gross * FUNDICION_IRON_PER_GOLD).toFixed(2),
                  minerals: (status.gross * FUNDICION_MINERALS_PER_GOLD).toFixed(2),
                  water: (status.gross * FUNDICION_WATER_PER_GOLD).toFixed(2),
                })}
              </p>
              <p className="mt-1 text-lg leading-5 text-[#ffcd75]">
                {t(lang, "fundicionReqOrc", {
                  level: FUNDICION_ORC_LEVEL, min: FUNDICION_SKILL_MIN,
                  n: FUNDICION_SKILLS_NEEDED,
                })}
              </p>
              {/* Claim de la Fundición (v0.209): el oro se
                  acumula en la sala; desde 1 oro se reclama y
                  se mintea a la wallet. Por debajo, se acumula. */}
              <div className="mt-2 border-[3px] border-black bg-[#100c26] px-3 py-2.5"
                style={{ boxShadow: "inset 0 0 0 2px rgba(242,184,59,0.45)" }}>
                <p className="font-pixel text-[8px] leading-4 text-[#ffcd75]">
                  {pxText(t(lang, "fundicionClaimTitle"))}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-xl leading-6 text-white">
                  <PxIcon name="oro" size={20} />
                  {t(lang, "fundicionClaimAccumulated", {
                    n: fundicionAccumulated(game).toFixed(2),
                  })}
                </p>
                <div className="mt-1">
                  <Bar value={Math.min(fundicionAccumulated(game), FUNDICION_CLAIM_MIN)} max={FUNDICION_CLAIM_MIN} color="#f2b83b" />
                </div>
                <button
                  type="button"
                  disabled={(!fundicionClaimable(game) && !((smelteryMintQueued ?? 0) > 0)) || claimSmelteryBusy || burnBusy}
                  onClick={onClaimSmeltery}
                  aria-label={t(lang, "fundicionClaimAria", { n: (fundicionAccumulated(game) + (smelteryMintQueued ?? 0)).toFixed(2) })}
                  className="px-btn font-pixel mt-2 w-full bg-[#f2b83b] py-3 text-[10px] text-[#100c26] disabled:opacity-50"
                >
                  {claimSmelteryBusy
                    ? pxText(t(lang, "fundicionClaiming"))
                    : fundicionClaimable(game) || (smelteryMintQueued ?? 0) > 0
                      ? pxText(t(lang, "fundicionClaimBtn", { n: (fundicionAccumulated(game) + (smelteryMintQueued ?? 0)).toFixed(2) }))
                      : pxText(t(lang, "fundicionClaimBtnMin", { min: FUNDICION_CLAIM_MIN }))}
                </button>
                <p className="mt-1.5 text-lg leading-5 text-[#cdbcf5]">
                  {t(lang, "fundicionClaimHint", { min: FUNDICION_CLAIM_MIN })}
                </p>
                {(smelteryMintQueued ?? 0) > 0 && (
                  <p className="mt-1 text-lg leading-5 text-[#a7f070]">
                    {t(lang, "fundicionMintQueued", { n: (smelteryMintQueued ?? 0).toFixed(2) })}
                  </p>
                )}
                {/* Mint confirmado en cadena (v0.210): importe y
                    enlace a la transacción en el explorador. */}
                {smelteryLastMint && (
                  <p className="mt-1 text-lg leading-5 text-[#a7f070]">
                    {t(lang, "fundicionMintConfirmed", {
                      n: smelteryLastMint.amount.toFixed(2),
                    })}{" "}
                    <a
                      href={explorerTxUrl(smelteryLastMint.txHash)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#5ce1ff] underline"
                    >
                      {t(lang, "fundicionMintTx")}
                    </a>
                  </p>
                )}
              </div>
            </div>
          )}
          {def.energy > 0 && (
            <p className="flex items-center gap-1.5 text-xl leading-6">
              <PxIcon name="energia" size={18} />
              {workers.length === 0 ? (
                <span className="text-[#a7f070]">
                  {t(lang, "noOrcsNoEnergy")}
                </span>
              ) : (
                <span className="text-[#cdbcf5]">
                  {t(lang, "consumesEnergy", { n: roomEnergyUse(game, cell).toFixed(2) })}
                </span>
              )}
            </p>
          )}
          {room.type === "dormitorio" && (
            <p className="text-xl leading-6 text-[#a7f070]">
              {t(lang, "capPlus", { n: 4 * room.level })}
              {lang === "en" ? " · no posts: orcs come here to sleep" : " · sin puestos: aquí se viene a dormir"}
            </p>
          )}
          {room.type === "almacen" && (
            <p className="text-xl leading-6 text-[#a7f070]">{t(lang, "storagePlus", { n: STORAGE_PER_LEVEL * room.level })}</p>
          )}
          {/* Paneles de salas v0.242 */}
          {room.type === "armeria" && onRoomAction && (() => {
            const cost = armoryCraftCost(room.level);
            const baseMin = ARMORY_CRAFT_MIN[room.level] ?? 1440;
            const chances = armoryRarityChances(room.level);
            const job = game.armoryJob;
            const info = armorySpeedInfo(game, Date.now());
            const jobBase = job?.baseMin ?? baseMin;
            const pct = job
              ? job.progressMin != null
                ? Math.min(100, Math.max(0, (job.progressMin / Math.max(1, jobBase)) * 100))
                : Math.min(100, Math.max(0, ((Date.now() - job.startedAt) / Math.max(1, job.endsAt - job.startedAt)) * 100))
              : 0;
            const leftMin = job
              ? job.progressMin != null
                ? info.speed > 0
                  ? Math.max(0, (jobBase - job.progressMin) / info.speed)
                  : null
                : Math.max(0, (job.endsAt - Date.now()) / 60_000)
              : info.speed > 0 ? baseMin / info.speed : null;
            const speedText = lang === "en"
              ? info.speed.toFixed(1)
              : info.speed.toFixed(1).replace(".", ",");
            return (
              <div className="mt-1">
                <p className="text-lg leading-5 text-[#cdbcf5]">
                  {lang === "en"
                    ? `Random gear: base ${fmtCraftDur(lang, baseMin)} with 1 worker at lv${room.level}; every worker present with good STR speeds it up. ${chances.comun}% common · ${chances.poco_comun}% uncommon · ${chances.raro}% rare${room.level >= 5 ? ` · ${chances.epico}% epic · ${chances.legendario}% legendary` : ""}. ${room.level >= 5 ? "Mythic is gold-shop only; epic/legendary are shop gear with that tiny lv5 chance here." : "Epic, legendary and mythic are gold-shop only (lv5 armory gets a tiny epic/legendary chance)."}`
                    : `Equipo al azar: base ${fmtCraftDur(lang, baseMin)} con 1 trabajador en nv${room.level}; cada trabajador presente con buena FUE acelera. ${chances.comun}% común · ${chances.poco_comun}% no común · ${chances.raro}% raro${room.level >= 5 ? ` · ${chances.epico}% épico · ${chances.legendario}% legendario` : ""}. ${room.level >= 5 ? "Mítico solo en la tienda en oro; épico/legendario son de tienda con esa probabilidad mínima aquí a nv5." : "Épico, legendario y mítico solo en la tienda en oro (la armería nv5 tiene una probabilidad mínima de épico/legendario)."}`}
                </p>
                {job ? (
                  <>
                    <div className="mt-2"><Bar value={pct} max={100} color="#f2b83b" /></div>
                    <p className="mt-1 text-xl leading-6 text-[#ffcd75]" role="status">
                      {leftMin != null
                        ? (lang === "en"
                          ? `Crafting a random piece… ${fmtCraftDur(lang, leftMin)} left with ${info.workers} orc${info.workers === 1 ? "" : "s"} (x${speedText})`
                          : `Fabricando una pieza al azar… quedan ${fmtCraftDur(lang, leftMin)} con ${info.workers} orco${info.workers === 1 ? "" : "s"} (x${speedText})`)
                        : (lang === "en"
                          ? "Crafting paused: no staff present; progress is kept."
                          : "Fabricación pausada: sin personal presente; el avance se guarda.")}
                    </p>
                  </>
                ) : (
                  <>
                    {info.workers === 0 && (
                      <p className="mt-1 text-xl leading-6 text-[#ffcd75]" role="alert">
                        {lang === "en" ? "Needs an orc working here to craft." : "Necesita un orco trabajando aquí para fabricar."}
                      </p>
                    )}
                    <button type="button" className="px-btn px-btn-gold mt-2 w-full justify-between"
                      disabled={game.resources.hierro < cost.hierro || game.resources.minerales < cost.minerales}
                      aria-label={lang === "en" ? `Craft random gear, ${fmtCraftDur(lang, leftMin ?? baseMin)}` : `Fabricar equipo al azar, ${fmtCraftDur(lang, leftMin ?? baseMin)}`}
                      onClick={() => onRoomAction((st) => startArmoryCraft(st))}>
                      <span>{lang === "en" ? `Craft random gear (${fmtCraftDur(lang, leftMin ?? baseMin)})` : `Fabricar equipo al azar (${fmtCraftDur(lang, leftMin ?? baseMin)})`}</span>
                      <span>{cost.hierro} Fe · {cost.minerales} min</span>
                    </button>
                  </>
                )}
              </div>
            );
          })()}
          {room.type === "laboratorio" && (() => {
            const baseMin = LAB_POTION_MIN[room.level] ?? 1440;
            const pool = labPotionPool(room.level);
            const info = labSpeedInfo(game, cell, Date.now());
            const pct = Math.min(100, Math.max(0,
              (info.progressMin / Math.max(1, info.baseMin)) * 100));
            const speedText = lang === "en"
              ? info.speed.toFixed(1)
              : info.speed.toFixed(1).replace(".", ",");
            return (
              <div className="mt-1">
                <p className="text-lg leading-5 text-[#cdbcf5]">
                  {lang === "en"
                    ? `Brews a random potion into your inventory: base ${fmtCraftDur(lang, baseMin)} with 1 worker at lv${room.level}; every worker present with good INT speeds it up: ${pool.map((id) => shopName(lang, id)).join(", ")}.`
                    : `Produce una poción al azar al inventario: base ${fmtCraftDur(lang, baseMin)} con 1 trabajador en nv${room.level}; cada trabajador presente con buen INT acelera: ${pool.map((id) => shopName(lang, id)).join(", ")}.`}
                </p>
                <div className="mt-2"><Bar value={pct} max={100} color="#73eff7" /></div>
                <p className="mt-1 text-xl leading-6 text-[#7bf0a0]" role="status">
                  {info.etaMin != null
                    ? (lang === "en"
                      ? `Next potion in ${fmtCraftDur(lang, info.etaMin)} with ${info.workers} orc${info.workers === 1 ? "" : "s"} (x${speedText})`
                      : `Próxima poción en ${fmtCraftDur(lang, info.etaMin)} con ${info.workers} orco${info.workers === 1 ? "" : "s"} (x${speedText})`)
                    : (lang === "en"
                      ? "Paused: needs an orc working here to brew; progress is kept."
                      : "Pausado: necesita un orco trabajando aquí para producir; el avance se guarda.")}
                </p>
                {(game.labBoostUntil ?? 0) > Date.now() && (
                  <p className="text-lg leading-5 text-[#ffcd75]">{lang === "en" ? "+20% production active" : "+20% de producción activo"}</p>
                )}
                {(game.guardBoostUntil ?? 0) > Date.now() && (
                  <p className="text-lg leading-5 text-[#ffcd75]">{lang === "en" ? "Guard elixir active: defenders +25% damage" : "Elixir de guardia activo: defensores +25% de daño"}</p>
                )}
              </div>
            );
          })()}
          {room.type === "templo" && (() => {
            const priest = roleStaffInfo(game, "templo");
            const blessing = priestBlessingHappiness(priest.level, priest.workers > 0);
            return (
            <div className="mt-1">
              <p className="text-lg leading-5 text-[#cdbcf5]">
                {lang === "en"
                  ? "Orcs come every so often to confess, pray or attend mass and leave happier."
                  : "Los orcos vienen cada cierto tiempo a confesarse, pedir o asistir a misa y salen más felices."}
              </p>
              <p className={`text-lg leading-5 ${priest.workers > 0 ? "text-[#7bf0a0]" : "text-[#8fa3c9]"}`} role="status">
                {priest.workers > 0
                  ? (lang === "en"
                      ? `Priest present: blessing +${blessing}, visits more often and +4 happiness.`
                      : `Padre presente: bendición +${blessing}, visitas más frecuentes y +4 de felicidad.`)
                  : (lang === "en"
                      ? "No priest: blessing +20 and normal visits. Assign a priest for more."
                      : "Sin padre: bendición +20 y visitas normales. Asigna un padre para más.")}
              </p>
              {occupants.filter((o) => o.templeVisitUntil != null).map((o) => (
                <p key={o.id} className="text-xl leading-6 text-[#ffcd75]" role="status">
                  {o.name}: {o.templeVisitKind === "confesion"
                    ? (lang === "en" ? "confessing" : "confesándose")
                    : o.templeVisitKind === "pedir"
                      ? (lang === "en" ? "praying for the tribe" : "pidiendo por la tribu")
                      : (lang === "en" ? "at mass" : "en misa")}
                </p>
              ))}
              {onTempleBlessing && (
                <button type="button" className="px-btn px-btn-gold mt-2" disabled={displayGold(game) < 5 || burnBusy}
                  onClick={onTempleBlessing}>
                  {lang === "en" ? `Blessing: +${blessing} happiness for all (5 gold, burned in Bank)` : `Bendición: +${blessing} felicidad a todos (5 oro, quemado en el Banco)`}
                </button>
              )}
            </div>
            );
          })()}
          {room.type === "guarderia" && (() => {
            const baby = game.nurseryBaby;
            const romance = game.romance ?? null;
            const romanceMother = romance
              ? game.orcs.find((o) => o.id === romance.motherId) : undefined;
            const romanceFather = romance
              ? game.orcs.find((o) => o.id === romance.fatherId) : undefined;
            const leftMin = baby
              ? Math.max(0, Math.ceil(((baby.born ? baby.readyAt : (baby.bornAt ?? baby.readyAt)) - Date.now()) / 60_000))
              : 0;
            const nannies = roleStaffInfo(game, "guarderia").workers;
            return (
              <div className="mt-1">
                <p className="text-lg leading-5 text-[#cdbcf5]">
                  {lang === "en"
                    ? "Pregnancy cannot be predicted or forced: rarely, two orcs flirt, go together to a bedroom and, after a while, she may get pregnant or may not. The baby inherits each skill at random from either parent, both, or its own."
                    : "El embarazo no se puede predecir ni forzar: rara vez dos orcos se coquetean, van juntos a un dormitorio y, tras un tiempo, puede que ella quede embarazada o puede que no. El bebé hereda cada habilidad al azar: de un padre, de ambos o una propia."}
                </p>
                <p className={`text-lg leading-5 ${nannies > 0 ? "text-[#7bf0a0]" : "text-[#8fa3c9]"}`} role="status">
                  {nannies > 0
                    ? (lang === "en"
                        ? `Nannies present: ${Math.min(2, nannies)} · pregnancy ${Math.round(nannyPregnancyChance(nannies) * 100)}%, gestation and care -${Math.round((1 - nannyGrowFactor(nannies)) * 100)}%, baby +1 in ${2 * Math.min(2, nannies)} skills.`
                        : `Niñeras presentes: ${Math.min(2, nannies)} · embarazo ${Math.round(nannyPregnancyChance(nannies) * 100)}%, gestación y crianza -${Math.round((1 - nannyGrowFactor(nannies)) * 100)}%, bebé +1 en ${2 * Math.min(2, nannies)} habilidades.`)
                    : (lang === "en"
                        ? "No nannies: pregnancy 18% and normal care. Assign nannies for more."
                        : "Sin niñeras: embarazo 18% y crianza normal. Asigna niñeras para más.")}
                </p>
                {baby ? (
                  <p className="mt-2 border-[3px] border-black bg-[#2c1428] px-2 py-2 text-xl leading-6 text-[#ffb3d9]" role="status">
                    {baby.born
                      ? (lang === "en"
                          ? `${baby.parents[0]} cares for her baby in the crib (~${leftMin} min until it joins the tribe). Father: ${baby.parents[1]}.`
                          : `${baby.parents[0]} cuida a su bebé en la cuna (~${leftMin} min para que se una a la tribu). Padre: ${baby.parents[1]}.`)
                      : (lang === "en"
                          ? `${baby.parents[0]} is pregnant by ${baby.parents[1]} (~${leftMin} min to give birth) and cannot work.`
                          : `${baby.parents[0]} está embarazada de ${baby.parents[1]} (~${leftMin} min para dar a luz) y no puede trabajar.`)}
                  </p>
                ) : romance && romanceMother && romanceFather ? (
                  <p className="mt-2 border-[3px] border-black bg-[#2c1428] px-2 py-2 text-xl leading-6 text-[#ffb3d9]" role="status">
                    {romance.stage === "flirting"
                      ? (lang === "en"
                          ? `${romanceMother.name} and ${romanceFather.name} are flirting…`
                          : `${romanceMother.name} y ${romanceFather.name} se están coqueteando…`)
                      : (lang === "en"
                          ? `${romanceMother.name} and ${romanceFather.name} are together in the bedroom. Nobody knows if she will get pregnant.`
                          : `${romanceMother.name} y ${romanceFather.name} están juntos en el dormitorio. Nadie sabe si quedará embarazada.`)}
                  </p>
                ) : (
                  <p className="mt-2 text-xl leading-6 text-[#8fa3c9]" role="status">
                    {lang === "en"
                      ? "Quiet for now. It happens rarely, on its own."
                      : "Tranquilo por ahora. Pasa rara vez, por sí solo."}
                  </p>
                )}
              </div>
            );
          })()}
          {room.type === "prision" && onRoomAction && (() => {
            const police = roleStaffInfo(game, "prision").workers;
            const capturePct = Math.round(prisonCaptureChance(room.level, police) * 100);
            const escapePct = prisonerEscapeChancePerHour(police) * 100;
            const sellPrice = prisonerSellPrice(room.level, police);
            return (
            <div className="mt-1 flex flex-col gap-1.5">
              <p className="text-xl leading-6 text-[#cdbcf5]">
                {lang === "en" ? `Prisoners: ${game.prisoners ?? 0}` : `Prisioneros: ${game.prisoners ?? 0}`}
                {" · "}
                {t(lang, "prisonSellLeft", {
                  n: Math.max(0, PRISON_SELL_DAILY_CAP -
                    (game.prisonerDay === new Date().toISOString().slice(0, 10)
                      ? game.prisonersSoldToday ?? 0 : 0)),
                })}
              </p>
              <button type="button" className="px-btn px-btn-gold" disabled={(game.prisoners ?? 0) < 1}
                onClick={() => onRoomAction((st) => prisonerConvert(st))}>
                {lang === "en" ? "Convert prisoner into an orc" : "Convertir prisionero en orco"}
              </button>
              <p className={`text-lg leading-5 ${police > 0 ? "text-[#7bf0a0]" : "text-[#8fa3c9]"}`} role="status">
                {lang === "en"
                  ? `Police present: ${Math.min(2, police)} · capture ${capturePct}% · escapes ${escapePct}%/h per prisoner.`
                  : `Policías presentes: ${Math.min(2, police)} · captura ${capturePct}% · fugas ${escapePct}%/h por prisionero.`}
              </p>
              <button type="button" className="px-btn" disabled={(game.prisoners ?? 0) < 1}
                onClick={() => onRoomAction((st) => prisonerSell(st))}>
                {lang === "en" ? `Sell prisoner (+${sellPrice} iron)` : `Vender prisionero (+${sellPrice} hierro)`}
              </button>
            </div>
            );
          })()}
          {room.type === "mayordomo" && onRoomAction && (() => {
            const status = butlerStatus(game, Date.now(), d);
            const b = status.settings;
            const es = lang === "es";
            const stateLabel = status.active
              ? (es ? "Activo" : "Active")
              : status.reason === "paused" ? (es ? "Pausado" : "Paused")
              : status.reason === "ruined" ? (es ? "Arruinada" : "Ruined")
              : status.reason === "no_staff" ? (es ? "Sin mayordomo" : "No butler")
              : status.reason === "no_energy" ? (es ? "Sin energía" : "No energy")
              : (es ? "Sin oro" : "No gold");
            const setButler = (patch: Partial<typeof b>) =>
              onRoomAction((st) => {
                const settings = sanitizeButler(st);
                Object.assign(settings, patch);
                settings.lastRunAt = 0;
                return { ok: true, msg: "Ajustes del Mayordomo guardados." };
              });
            const priorities: { id: ButlerPriority; es: string; en: string }[] = [
              { id: "equilibrada", es: "Equilibrada", en: "Balanced" },
              { id: "comida", es: "Comida y agua", en: "Food & water" },
              { id: "hierro", es: "Hierro", en: "Iron" },
              { id: "defensa", es: "Defensa", en: "Defense" },
              { id: "salud", es: "Salud y descanso", en: "Health & rest" },
              { id: "entrenamiento", es: "Entrenamiento", en: "Training" },
            ];
            const toggles: { key: "autoAssign" | "optimize" | "care"; es: string; en: string }[] = [
              { key: "autoAssign", es: "Auto-asignar", en: "Auto-assign" },
              { key: "optimize", es: "Optimizar puestos", en: "Optimize posts" },
              { key: "care", es: "Cuidar comida/sueño/salud", en: "Care: food/sleep/health" },
            ];
            return (
              <div className="mt-1">
                <p className="text-xl leading-6 text-[#a7f070]" role="status">
                  {stateLabel}
                  {status.orc ? ` · ${status.orc.name}` : ""}
                  {" · "}
                  {es
                    ? `${MAYORDOMO_GOLD_PER_DAY} oro/día activo · hoy ${b.goldPaidToday.toFixed(2)}`
                    : `${MAYORDOMO_GOLD_PER_DAY} gold/active day · today ${b.goldPaidToday.toFixed(2)}`}
                </p>
                <p className="text-lg leading-5 text-[#cdbcf5]">
                  {es
                    ? `Revisa cada ${mayordomoIntervalSec(room.level)} s · gestiona hasta ${mayordomoManagedCap(room.level) >= 9999 ? "toda la tribu" : `${mayordomoManagedCap(room.level)} orcos`}`
                    : `Checks every ${mayordomoIntervalSec(room.level)} s · manages up to ${mayordomoManagedCap(room.level) >= 9999 ? "the whole tribe" : `${mayordomoManagedCap(room.level)} orcs`}`}
                </p>
                <button type="button" aria-pressed={b.enabled}
                  className={`px-btn font-pixel mt-2 w-full px-2 py-2 text-[9px] ${b.enabled ? "bg-[#38b764] text-[#100c26]" : "bg-[#3b2d7a] text-white"}`}
                  onClick={() => setButler({ enabled: !b.enabled })}>
                  {b.enabled
                    ? (es ? "ACTIVADO · TOCA PARA PAUSAR" : "ON · TAP TO PAUSE")
                    : (es ? "PAUSADO · TOCA PARA ACTIVAR" : "PAUSED · TAP TO ENABLE")}
                </button>
                <p className="mt-2 text-lg leading-5 text-[#cdbcf5]">
                  {es ? "Prioridad" : "Priority"}
                </p>
                <div className="mt-1 grid grid-cols-3 gap-1.5">
                  {priorities.map((pr) => (
                    <button key={pr.id} type="button" aria-pressed={b.priority === pr.id}
                      className={`px-btn px-1 py-1.5 text-lg leading-5 ${b.priority === pr.id ? "bg-[#f2b83b] text-[#100c26]" : "bg-[#3b2d7a] text-white"}`}
                      onClick={() => setButler({ priority: pr.id })}>
                      {es ? pr.es : pr.en}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-lg leading-5 text-[#cdbcf5]">
                  {es ? "Huir del combate con vida menor que" : "Flee combat below health"}
                </p>
                <div className="mt-1 grid grid-cols-3 gap-1.5">
                  {[20, 35, 50].map((pct) => (
                    <button key={pct} type="button" aria-pressed={b.fleePct === pct}
                      aria-label={es ? `Huir con vida menor que ${pct}%` : `Flee below ${pct}% health`}
                      className={`px-btn px-1 py-1.5 text-lg leading-5 ${b.fleePct === pct ? "bg-[#f2b83b] text-[#100c26]" : "bg-[#3b2d7a] text-white"}`}
                      onClick={() => setButler({ fleePct: pct })}>
                      {pct}%
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex flex-col gap-1.5">
                  {toggles.map((tg) => (
                    <button key={tg.key} type="button" aria-pressed={b[tg.key]}
                      className={`px-btn px-2 py-1.5 text-left text-lg leading-5 ${b[tg.key] ? "bg-[#38b764] text-[#100c26]" : "bg-[#3b2d7a] text-white"}`}
                      onClick={() => setButler({ [tg.key]: !b[tg.key] })}>
                      {(es ? tg.es : tg.en)}: {b[tg.key] ? "ON" : "OFF"}
                    </button>
                  ))}
                </div>
                {b.log.length > 0 && (
                  <div className="mt-2">
                    <p className="text-lg leading-5 text-[#cdbcf5]">
                      {es ? "Últimas acciones" : "Latest actions"}
                    </p>
                    {[...b.log].reverse().slice(0, 5).map((entry, i) => (
                      <p key={`${entry.at}-${i}`} className="text-lg leading-5 text-[#8fa3c9]">
                        {new Date(entry.at).toLocaleTimeString(es ? "es-ES" : "en-US", { hour: "2-digit", minute: "2-digit" })}
                        {" · "}
                        {engineText(lang, entry.text)}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
          {room.type === "tesoreria" && onRoomAction && (() => {
            const stored = Math.floor(game.treasuryIron ?? 0);
            const loose = Math.floor(game.resources.hierro);
            const amount = Math.floor(Number(treasuryAmount) || 0);
            const dailyPct = (treasuryIronInterestPerDay(room.level) * 100).toFixed(1).replace(".", lang === "es" ? "," : ".");
            return (
              <div className="mt-1">
                <p className="text-xl leading-6 text-[#a7f070]">
                  {lang === "en"
                    ? `Stored iron: ${stored} · loose iron: ${loose}`
                    : `Hierro guardado: ${stored} · hierro suelto: ${loose}`}
                </p>
                <p className="text-lg leading-5 text-[#cdbcf5]">
                  {lang === "en"
                    ? `Deposited iron is theft-proof and earns ${dailyPct}% interest per day. Gold interest and goblin-theft protection ${20 * room.level}% also apply.`
                    : `El hierro depositado está protegido del robo y genera ${dailyPct}% de interés al día. También interés del oro y protección anti-robo goblin ${20 * room.level}%.`}
                </p>
                <div className="mt-2 flex gap-1.5">
                  <input
                    type="number" inputMode="numeric" min={1} value={treasuryAmount}
                    onChange={(e) => setTreasuryAmount(e.target.value)}
                    placeholder={lang === "en" ? "Iron amount" : "Cantidad de hierro"}
                    aria-label={lang === "en" ? "Iron amount to deposit or withdraw" : "Cantidad de hierro a depositar o retirar"}
                    className="min-w-0 flex-1 border-[3px] border-black bg-[#100c26] px-2.5 py-2 text-xl text-white outline-none focus:border-[#ffcd75]"
                  />
                  <button type="button" className="px-btn font-pixel shrink-0 bg-[#38b764] px-2.5 py-2 text-[8px] text-[#100c26]"
                    disabled={amount <= 0 || amount > loose}
                    aria-label={lang === "en" ? "Deposit iron" : "Depositar hierro"}
                    onClick={() => onRoomAction((st) => depositIron(st, amount))}>
                    {lang === "en" ? "DEPOSIT" : "DEPOSITAR"}
                  </button>
                  <button type="button" className="px-btn font-pixel shrink-0 bg-[#f2b83b] px-2.5 py-2 text-[8px] text-[#100c26]"
                    disabled={amount <= 0 || amount > stored}
                    aria-label={lang === "en" ? "Withdraw iron" : "Retirar hierro"}
                    onClick={() => onRoomAction((st) => withdrawIron(st, amount))}>
                    {lang === "en" ? "WITHDRAW" : "RETIRAR"}
                  </button>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {[100, 500, 1000].map((n) => (
                    <button key={n} type="button" className="px-btn font-pixel bg-[#3b2d7a] px-2 py-1.5 text-[8px] text-white"
                      aria-label={`${n}`}
                      onClick={() => setTreasuryAmount(String(n))}>{n}</button>
                  ))}
                  <button type="button" className="px-btn font-pixel bg-[#3b2d7a] px-2 py-1.5 text-[8px] text-white"
                    disabled={loose <= 0}
                    aria-label={lang === "en" ? "Deposit all loose iron" : "Depositar todo el hierro suelto"}
                    onClick={() => onRoomAction((st) => depositIron(st, Math.floor(st.resources.hierro)))}>
                    {lang === "en" ? "DEPOSIT ALL" : "DEPOSITAR TODO"}
                  </button>
                  <button type="button" className="px-btn font-pixel bg-[#3b2d7a] px-2 py-1.5 text-[8px] text-white"
                    disabled={stored <= 0}
                    aria-label={lang === "en" ? "Withdraw all stored iron" : "Retirar todo el hierro guardado"}
                    onClick={() => onRoomAction((st) => withdrawIron(st, Math.floor(st.treasuryIron ?? 0)))}>
                    {lang === "en" ? "WITHDRAW ALL" : "RETIRAR TODO"}
                  </button>
                </div>
              </div>
            );
          })()}
          {room.type === "torre" && (() => {
            const lookouts = game.orcs.filter((o) => o.room !== null && game.cells[o.room]?.type === "torre" && !o.down).length;
            const armed = game.orcs.filter((o) => o.room !== null && game.cells[o.room]?.type === "armeria" && !o.down).length;
            const defense = lookouts * 2 + armed + room.level;
            return (
            <p className="text-xl leading-6 text-[#a7f070]">
              {lang === "en"
                ? `Defense ${defense} · ${lookouts} lookouts · +${4 * room.level}s invasion warning · lookouts patrol corridors and rooms; if a room has no defenders they run armed to defend it`
                : `Defensa ${defense} · ${lookouts} vigías · +${4 * room.level}s de aviso de invasión · los vigías patrullan pasillos y salas; si una sala no tiene defensores corren armados a defenderla`}
            </p>
            );
          })()}
          {room.type === "estar" && (
            <p className="text-xl leading-6 text-[#a7f070]">
              {lang === "en"
                ? `Not a job: orcs on break come here on their own (fits ${loungeCapacity(room.level)}). No work assignment.`
                : `No es un trabajo: los orcos de break vienen solos (caben ${loungeCapacity(room.level)}). Sin asignación laboral.`}
            </p>
          )}
          {room.type === "cerveceria" && (
            <p className="text-xl leading-6 text-[#a7f070]">
              {lang === "en" ? "1 keeper · up to 3 guests on break drink and have fun (too much and they fall drunk) · uses food and water" : "1 tabernero · hasta 3 clientes de break toman y se divierten (si toman mucho se caen borrachos) · consume comida y agua"}
            </p>
          )}
          {room.level >= 5 && goldUpkeepPerMin(room) > 0 && !room.ruined && (
            <p className="flex flex-wrap items-center gap-1.5 text-xl leading-6">
              <PxIcon name="oro" size={18} />
              {displayGold(game) <= 0.01 ? (
                <span className="font-pixel px-blink text-[9px] leading-4 text-[#ff6b7a]" role="alert">
                  {pxText(t(lang, "goldUpkeepBadge"))}
                </span>
              ) : null}
              <span className="text-[#cdbcf5]">
                {t(lang, "goldUpkeepLine", { n: goldUpkeepPerMin(room).toFixed(3).replace(/0+$/, "").replace(/\.$/, "") })}
              </span>
            </p>
          )}
          {room.type === "radio" && (
            <div className="mt-1">
              <p className="text-lg leading-5 text-[#cdbcf5]">
                {t(lang, "recruitSignal")} {game.orcs.length >= d.cap ? t(lang, "noCap") : ""}
                {lang === "en"
                  ? ` · signal x${radioLevelMult(room.level).toFixed(2)} from lv${room.level} (each level x1.4)`
                  : ` · señal x${radioLevelMult(room.level).toFixed(2).replace(".", ",")} por nv${room.level} (cada nivel x1,4)`}
              </p>
              {/* Barra = avance real hasta el próximo candidato:
                  progreso acumulado / umbral (900). Si cambia el
                  personal no salta: solo cambia la velocidad. */}
              <Bar value={game.radioProgress} max={RADIO_THRESHOLD} color="#5ce1ff" />
              <p className="mt-0.5 text-lg leading-5 text-[#8fa3c9]">
                {(() => {
                  const pct = Math.min(100, Math.floor((game.radioProgress / RADIO_THRESHOLD) * 100));
                  if ((game.candidates?.length ?? 0) >= MAX_CANDIDATES) {
                    return t(lang, "radioPausedFull", { pct });
                  }
                  if (underAttack) return t(lang, "radioPausedAttack", { pct });
                  const eta = radioEtaSec(game, Date.now(), d.powered);
                  if (!Number.isFinite(eta)) return t(lang, "radioPausedNoCrew", { pct });
                  const mins = Math.max(1, Math.round(eta / 60));
                  return t(lang, "radioEta", {
                    pct,
                    time: mins >= 60 ? `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m` : `${mins} min`,
                  });
                })()}
              </p>
              {(game.candidates?.length ?? 0) >= MAX_CANDIDATES && (
                <p className="font-pixel mt-1 text-[8px] leading-4 text-[#ffcd75]" role="alert">
                  {pxText(t(lang, "radioFull"))}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Vida de la sala: un enemigo sin defensores dentro la golpea */}
      <div className="mt-3">
        <p className="flex items-center justify-between text-lg leading-5">
          <span className={room.ruined ? "font-pixel text-[9px] text-[#ff6b7a]" : "text-[#cdbcf5]"}>
            {room.ruined
              ? pxText(t(lang, "roomRuined"))
              : t(lang, "roomHp", {
                  hp: Math.ceil(room.hp ?? roomMaxHp(room.level)),
                  max: roomMaxHp(room.level),
                })}
          </span>
          {!room.ruined && (
            <span className="font-pixel text-[9px] text-[#ff8fa3]">
              {Math.ceil(room.hp ?? roomMaxHp(room.level))}/{roomMaxHp(room.level)}
            </span>
          )}
        </p>
        <Bar
          value={room.ruined ? 0 : (room.hp ?? roomMaxHp(room.level))}
          max={roomMaxHp(room.level)}
          color={room.ruined ? "#b13e53" : "#e04a4a"}
        />
        {room.ruined ? (
          <>
            <p className="mt-1.5 text-lg leading-5 text-[#ff8fa3]" role="alert">
              {t(lang, "roomRuinedDesc")}
            </p>
            <button
              type="button"
              disabled={game.resources.hierro < rebuildCost(room.level)}
              onClick={onRebuild}
              aria-label={t(lang, "rebuildAria", { room: roomName(lang, room.type), cost: rebuildCost(room.level) })}
              className="px-btn font-pixel mt-2 flex w-full items-center justify-center gap-3 bg-[#f2760a] py-3 text-[10px] text-[#100c26]"
            >
              <PxIcon name="martillo" size={18} />
              {t(lang, "rebuildBtn")}
              <IronCost amount={rebuildCost(room.level)} game={game} lang={lang} />
            </button>
          </>
        ) : repairCost(room) > 0 ? (
          <button
            type="button"
            disabled={game.resources.hierro < repairCost(room)}
            onClick={onRepair}
            aria-label={t(lang, "repairAria", { room: roomName(lang, room.type), cost: repairCost(room) })}
            className="px-btn font-pixel mt-2 flex w-full items-center justify-center gap-3 bg-[#f2760a] py-2.5 text-[10px] text-[#100c26]"
          >
            <PxIcon name="martillo" size={18} />
            {t(lang, "repairBtn")}
            <IronCost amount={repairCost(room)} game={game} lang={lang} />
          </button>
        ) : null}
      </div>

      <RoomUseSection game={game} lang={lang} cell={cell} onRoomLogs={onRoomLogs} />

      {!room.ruined && isTrainingRoom(room.type) && (
        <div
          className="px-frame mt-3 bg-[#100c26] px-3 py-2.5"
          style={{ ["--frame" as string]: def.frame }}
        >
          <h3 className="font-pixel text-[9px] leading-4 text-[#ffcd75]">
            {pxText(t(lang, "trainTableTitle", { level: room.level }))}
          </h3>
          <ul className="mt-1.5 space-y-0.5">
            {trainingOutcomes(room.type, room.level).map((outcome) => (
              <li
                key={outcome.stat}
                className="flex items-center justify-between text-xl leading-6"
              >
                <span className="text-[#cdbcf5]">
                  {outcome.chance}% · {statName(lang, outcome.stat)}
                </span>
                <span className="font-pixel text-[10px] text-[#a7f070]">
                  +{outcome.min}
                  {outcome.max > outcome.min ? `–${outcome.max}` : ""}{" "}
                  {statCode(lang, outcome.stat)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 flex items-center gap-1.5 text-lg leading-5 text-[#cdbcf5]">
            <PxIcon name="hierro" size={16} />
            {t(lang, "trainCostLine3", {
              min: trainDurationMin(room.level),
              c1: Math.round(trainCostForSkill(1) * trainCostFactor(room.level)),
              c10: Math.round(trainCostForSkill(10) * trainCostFactor(room.level)),
              c19: Math.round(trainCostForSkill(19) * trainCostFactor(room.level)),
            })}
          </p>
          <p className="mt-1 text-lg leading-5 text-[#ffcd75]">
            {t(lang, "trainReqLine")}
          </p>
          {workers.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {workers.map((orc) => {
                const locked = orcLocked(orc, Date.now());
                const remain = locked ? ((orc.trainEndsAt ?? 0) - Date.now()) / 1000 : 0;
                return (
                  <li key={orc.id}>
                    <p className="flex justify-between gap-2 text-lg leading-5">
                      <span>{orc.name}</span>
                      <span className={locked ? "text-[#e879f9]" : "text-[#cdbcf5]"}>
                        {locked
                          ? t(lang, "trainLockedLine", { name: "", time: fmtCountdown(remain) }).replace(/^ · /, "")
                          : t(lang, "trainIdleLine", { name: "" }).replace(/^ · /, "")}
                      </span>
                    </p>
                    <Bar
                      value={locked ? trainDurationMin(orc.trainLevel ?? room.level) * 60 - remain : 0}
                      max={trainDurationMin(orc.trainLevel ?? room.level) * 60}
                      color={locked ? "#e879f9" : "#ffcd75"}
                    />
                    {!locked && isTrainingRoom(room.type) && !canTrain(orc, room.type, room.level) && (
                      <p className="mt-0.5 text-lg leading-5 text-[#ff6b7a]" role="alert">
                        {(() => {
                          const gate = trainingGate(orc, room.type, room.level)
                            .slice()
                            .sort((a, b) => a.requiredLevel - b.requiredLevel)[0]!;
                          return t(lang, "trainBlockedLine", {
                            name: orc.name, level: orc.level,
                            req: gate.requiredLevel,
                            stat: statCode(lang, gate.stat), cur: gate.current,
                          });
                        })()}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {!room.ruined && room.type === "radio" && (
        <CandidatesList
          game={game}
          lang={lang}
          frame={frame}
          onAccept={onAcceptCandidate}
          onReject={onRejectCandidate}
          onReroll={onRerollCandidates}
        />
      )}

      {/* Salas v0.349: clanes, expedición y mercado en su sala */}
      {!room.ruined && room.type === "clanes" && onRoomAction && (
        <div className="mt-3">
          <SocialSheet game={game} lang={lang} mode="clan"
            onGame={(fn) => onRoomAction(fn)} />
        </div>
      )}
      {!room.ruined && room.type === "expedicion" && onRoomAction && (
        <div className="mt-3">
          <SocialSheet game={game} lang={lang} mode="expedition"
            onGame={(fn) => onRoomAction(fn)} />
        </div>
      )}
      {!room.ruined && room.type === "mercado" && onRoomAction && (
        <div className="mt-3">
          <MercadoSheet game={game} lang={lang} now={Date.now()}
            onSell={(r, qty) => onRoomAction((st) => sellResource(st, r, qty, Date.now()))} />
        </div>
      )}
      {room.ruined && (room.type === "clanes" || room.type === "expedicion" || room.type === "mercado") && (
        <p className="mt-2 text-lg leading-5 text-[#ff8fa3]" role="alert">
          {lang === "es"
            ? "Sala arruinada: reconstrúyela para volver a usarla."
            : "Ruined room: rebuild it to use it again."}
        </p>
      )}

      <button
        type="button"
        disabled={maxed || room.ruined || burnBusy || game.resources.hierro < cost || displayGold(game) < upgradeGold}
        onClick={onUpgrade}
        aria-label={maxed ? t(lang, "maxLevelAria") : t(lang, "upgradeAria", { room: roomName(lang, room.type), level: room.level + 1, cost })}
        className="px-btn font-pixel mt-3 flex w-full items-center justify-center gap-3 bg-[#3b5dc9] py-3 text-[10px] text-white"
      >
        {maxed ? t(lang, "upgradeMax") : t(lang, "upgradeTo", { level: room.level + 1 })}
        {!maxed && <IronCost amount={cost} game={game} lang={lang} />}
        {!maxed && upgradeGold > 0 && <GoldCost amount={upgradeGold} game={game} lang={lang} />}
      </button>
      {!maxed && def.prod && (
        <p className="mt-1.5 text-center text-lg leading-5 text-[#cdbcf5]">
          {t(lang, "prodUpgrade")}
        </p>
      )}
      {!maxed && upgradeGold > 0 && (
        <p className="mt-1.5 text-center text-lg leading-5 text-[#ffcd75]">
          {room.level + 1 >= 5 && room.type !== "fundicion"
            ? t(lang, "level5GoldHint")
            : t(lang, "burnOnBuyHint")}
        </p>
      )}

      {/* Demoler: recupera el 75% de lo invertido, con confirmación */}
      {!confirmDemolish ? (
        <button
          type="button"
          onClick={() => setConfirmDemolish(true)}
          aria-label={t(lang, "demolishAria", { room: roomName(lang, room.type), refund: fmt(refund, lang) })}
          className="px-btn font-pixel mt-2.5 flex w-full items-center justify-center gap-3 bg-[#b13e53] py-3 text-[10px] text-white"
        >
          <PxIcon name="martillo" size={18} />
          {t(lang, "demolishBtn")}
          <span className="flex items-center gap-1 text-[#dbe4ff]">
            <PxIcon name="hierro" size={16} />
            <span className="font-pixel text-[9px]">{fmt(refund, lang)}</span>
          </span>
          {refundGold > 0 && (
            <span className="flex items-center gap-1 text-[#ffcd75]">
              <PxIcon name="oro" size={16} />
              <span className="font-pixel text-[9px]">{fmt(refundGold, lang)}</span>
            </span>
          )}
        </button>
      ) : (
        <div
          className="px-frame mt-2.5 bg-[#2c1428] px-3 py-3"
          style={{ ["--frame" as string]: "#b13e53" }}
          role="alertdialog"
          aria-label={t(lang, "demolishConfirmAria", { room: roomName(lang, room.type) })}
        >
          <p className="font-pixel text-center text-[10px] leading-5 text-white">
            {pxText(t(lang, "demolishQ", { room: roomName(lang, room.type).toUpperCase(), level: room.level }))}
          </p>
          <p className="mt-2 text-center text-xl leading-6 text-[#f4f4f4]">
            {t(lang, "investedLine")}{" "}
            <span className="text-[#ffcd75]">{t(lang, "goldAmount", { n: fmt(invested, lang) })}</span>
            {investedGold > 0 && (
              <> {t(lang, "investedGoldLine", { n: fmt(investedGold, lang) })}</>
            )}.
            <br />
            {t(lang, "recoverLine")}{" "}
            <span className="font-pixel text-[11px] text-[#a7f070]">
              +{fmt(refund, lang)} {t(lang, "ironUpper")}
            </span>
            {refundGold > 0 && (
              <span className="font-pixel text-[11px] text-[#ffcd75]">
                {" "}{t(lang, "recoverGoldLine", { n: fmt(refundGold, lang) })}
              </span>
            )}
            .
          </p>
          <p className="mt-1.5 text-center text-lg leading-5 text-[#cdbcf5]">
            {t(lang, "cellRockAgain")}
            {workers.length === 1
              ? t(lang, "workerFreedOne")
              : workers.length > 1
                ? t(lang, "workersFreedMany", { n: workers.length })
                : "."}
          </p>
          {warnings.map((w) => (
            <p
              key={w}
              className="mt-2 flex items-start gap-2 border-2 border-[#ffcd75]/70 bg-[#0b0820]/60 px-2.5 py-1.5 text-lg leading-5 text-[#ffcd75]"
              role="alert"
            >
              <span aria-hidden>⚠</span>
              <span>{engineText(lang, w)}</span>
            </p>
          ))}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={onDemolish}
              aria-label={t(lang, "yesDemolishAria", { room: roomName(lang, room.type), refund: fmt(refund, lang) })}
              className="px-btn font-pixel flex-1 bg-[#e02424] py-3 text-[10px] text-white"
            >
              {t(lang, "yesDemolish")}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDemolish(false)}
              className="px-btn font-pixel flex-1 bg-[#3b5dc9] py-3 text-[10px] text-white"
            >
              {t(lang, "cancel")}
            </button>
          </div>
        </div>
      )}

      {!room.ruined && room.type !== "almacen" && (() => {
        // Encabezado según la actividad de la sala (2026-12-21):
        // enfermería separa CURÁNDOSE (pacientes) de MÉDICOS,
        // entrenamiento dice ENTRENANDO, biblioteca ESTUDIANDO y
        // dormitorio DESCANSANDO. Nada de «TRABAJANDO» genérico.
        const patients = occupants.filter((o) => o.medical);
        const staff = occupants.filter((o) => !o.medical);
        const headingKey = room.type === "entrenamiento"
          ? "trainingHead"
          : room.type === "biblioteca"
            ? "studyingHead"
            : room.type === "dormitorio" || room.type === "estar"
              ? "restingHead"
              : "working";
        const renderOccupant = (orc: Orc, detail: "room" | "heal") => (
          <OrcRow
            key={orc.id}
            game={game}
            lang={lang}
            orc={orc}
            frame={frame}
            detail={detail}
            onTap={() => onOrc(orc.id)}
            action={
              orc.down ? (
                <span className="font-pixel px-blink shrink-0 bg-[#b13e53] px-2 py-2 text-[7px] leading-3 text-white">
                  {t(lang, "downBadge")}
                </span>
              ) : orc.medical ? (
                <span className="font-pixel shrink-0 bg-[#1e8a7d] px-2 py-2 text-[7px] leading-3 text-white">
                  {t(lang, room.type === "hospital" ? "hospitalPatientBadge" : "patientBadge")}
                </span>
              ) : !orcArrived(orc) ? (
                <span className="font-pixel shrink-0 bg-[#8a6d1e] px-2 py-2 text-[7px] leading-3 text-white">
                  {t(lang, "onTheWay")}
                </span>
              ) : orcLocked(orc, Date.now()) ? (
                <span className="font-pixel shrink-0 bg-[#8b2fc9] px-2 py-2 text-[7px] leading-3 text-white">
                  {t(lang, "trainLockedBadge", {
                    time: fmtCountdown(((orc.trainEndsAt ?? 0) - Date.now()) / 1000),
                  })}
                </span>
              ) : (
                <span className="flex shrink-0 gap-1.5">
                  {isTrainingRoom(room.type) && (
                    <button
                      type="button"
                      disabled={game.resources.hierro < trainCostFor(orc, room.type, room.level) || !canTrain(orc, room.type, room.level)}
                      onClick={() => onAssign(orc.id)}
                      aria-label={t(lang, room.type === "biblioteca" ? "studyStartAria" : "trainStartAria", { name: orc.name, cost: trainCostFor(orc, room.type, room.level) })}
                      className="px-btn font-pixel bg-[#8b2fc9] px-2 py-2 text-[8px] text-white"
                    >
                      {t(lang, room.type === "biblioteca" ? "studyStart" : "trainStart")}
                      <span className="mt-0.5 flex justify-center">
                        <IronCost amount={trainCostFor(orc, room.type, room.level)} game={game} lang={lang} />
                      </span>
                    </button>
                  )}
                  {room.type !== "estar" && !orcMothering(orc) && (
                  <button
                    type="button"
                    onClick={() => onUnassign(orc.id)}
                    aria-label={t(lang, "removeFromAria", { name: orc.name, room: roomName(lang, room.type) })}
                    className="px-btn font-pixel bg-[#b13e53] px-2 py-2 text-[8px] text-white"
                  >
                    {t(lang, "remove")}
                  </button>
                  )}
                </span>
              )
            }
          />
        );
        return (
          <>
            {room.type === "enfermeria" || room.type === "hospital" ? (
              <>
                <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#7bf0a0]">
                  {pxText(t(lang, "healing", { n: patients.length }))}
                </h3>
                {patients.length === 0 ? (
                  <p className="text-xl leading-6 text-[#cdbcf5]">{t(lang, "nobodyHealing")}</p>
                ) : (
                  <ul className="space-y-2">
                    {patients.map((orc) => renderOccupant(orc, "heal"))}
                  </ul>
                )}
                <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#5ce1ff]">
                  {pxText(t(lang, "medics", { n: staff.filter((o) => orcArrived(o)).length, max: cap }))}
                </h3>
                {staff.length === 0 ? (
                  <p className="text-xl leading-6 text-[#ffcd75]">{t(lang, "nobodyMedics")}</p>
                ) : (
                  <ul className="space-y-2">
                    {staff.map((orc) => renderOccupant(orc, orc.health < orc.maxHealth ? "heal" : "room"))}
                  </ul>
                )}
              </>
            ) : (
              <>
                <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#5ce1ff]">
                  {pxText(t(lang, headingKey, { n: room.type === "estar" || room.type === "dormitorio" ? occupants.length : presentWorkers.length, max: room.type === "estar" ? loungeCapacity(room.level) : room.type === "dormitorio" ? dormSleepSpots(game, cell) : cap }))}
                </h3>
                {occupants.length === 0 ? (
                  <p className="text-xl leading-6 text-[#ffcd75]">{room.type === "estar" ? (lang === "en" ? "Nobody on break right now." : "Nadie de break ahora mismo.") : room.type === "dormitorio" ? (lang === "en" ? "Nobody sleeping right now." : "Nadie durmiendo ahora mismo.") : t(lang, "nobodyWorking")}</p>
                ) : (
                  <ul className="space-y-2">
                    {occupants.map((orc) => renderOccupant(orc, "room"))}
                  </ul>
                )}
              </>
            )}
            {room.type === "fundicion" && (
              <>
                <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#ffcd75]">
                  {pxText(t(lang, "fundicionQualifiedTitle", { n: fundicionQualified.length }))}
                </h3>
                <p className="mb-2 text-lg leading-5 text-[#cdbcf5]">
                  {t(lang, "fundicionQualifiedHint", {
                    level: FUNDICION_ORC_LEVEL, min: FUNDICION_SKILL_MIN,
                    n: FUNDICION_SKILLS_NEEDED,
                  })}
                </p>
                {staffCount >= cap && (
                  <p className="mb-2 text-lg leading-5 text-[#ffcd75]" role="alert">
                    {t(lang, "fundicionFull", { max: cap })}
                  </p>
                )}
                {fundicionQualified.length === 0 ? (
                  <p className="text-xl leading-6 text-[#ffcd75]">
                    {t(lang, "fundicionNoneQualified")}
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {fundicionQualified.map((orc) => {
                      const check = fundicionOrcCheck(orc);
                      const currentRoom = orc.room !== null
                        ? game.cells[orc.room]
                        : null;
                      const currentName = currentRoom
                        ? roomName(lang, currentRoom.type)
                        : t(lang, "noRoom");
                      const alreadyHere = orc.room === cell;
                      const unavailable = Boolean(orc.down || orc.medical) ||
                        orcLocked(orc, Date.now());
                      const full = staffCount >= cap && !alreadyHere;
                      return (
                        <li
                          key={orc.id}
                          className="border-[3px] border-black bg-[#100c26] px-2 py-1.5"
                          style={{ boxShadow: "inset 0 0 0 2px rgba(255,205,117,0.45)" }}
                        >
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => onOrc(orc.id)}
                              aria-label={t(lang, "orcCardAria", { name: orc.name })}
                              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                            >
                              <img
                                src={orcSprite(orc.skin, orc.hair, currentRoom ? ROOMS[currentRoom.type].frame : "#4a5fc9", frame, currentRoom?.type ?? null, orc.id)}
                                alt=""
                                width={40}
                                height={47}
                                className="pixelated shrink-0"
                                draggable={false}
                              />
                              <span className="min-w-0">
                                <span className="font-pixel block truncate text-[9px] leading-4 text-white">
                                  {pxText(orc.name.toUpperCase())}{" "}
                                  <span className="text-[#5ce1ff]">
                                    {t(lang, "levelShort")} {orc.level}
                                  </span>
                                  {orc.down && (
                                    <span className="font-pixel px-blink ml-1.5 bg-[#b13e53] px-1 py-px text-[7px] text-white">
                                      {t(lang, "downBadge")}
                                    </span>
                                  )}
                                  {orc.medical && (
                                    <span className="font-pixel ml-1.5 bg-[#1e8a7d] px-1 py-px text-[7px] text-white">
                                      {t(lang, currentRoom?.type === "hospital" ? "hospitalPatientBadge" : "patientBadge")}
                                    </span>
                                  )}
                                  {orcLocked(orc, Date.now()) && (
                                    <span className="font-pixel ml-1.5 bg-[#8b2fc9] px-1 py-px text-[7px] text-white">
                                      {t(lang, "trainLockedBadge", {
                                        time: fmtCountdown(((orc.trainEndsAt ?? 0) - Date.now()) / 1000),
                                      })}
                                    </span>
                                  )}
                                </span>
                                <span className="block text-lg leading-5 text-[#ffcd75]">
                                  {t(lang, "fundicionCurrentRoom", { room: currentName })}
                                </span>
                                <span className="flex flex-wrap gap-x-1.5 text-lg leading-5">
                                  {STATS.map((stat) => {
                                    const value = orc.stats[stat] ?? 0;
                                    return (
                                      <span
                                        key={stat}
                                        className={value >= FUNDICION_SKILL_MIN ? "text-[#a7f070]" : "text-[#8fa3c9]"}
                                      >
                                        {statCode(lang, stat)} {value}
                                      </span>
                                    );
                                  })}
                                </span>
                                <span className="block text-lg leading-5 text-[#a7f070]">
                                  {t(lang, "fundicionQualifiedSkills", {
                                    n: check.skillsAtMin.length,
                                    min: FUNDICION_SKILL_MIN,
                                    list: check.skillsAtMin
                                      .map((stat) => `${statCode(lang, stat)} ${orc.stats[stat] ?? 0}`)
                                      .join(", "),
                                  })}
                                </span>
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={alreadyHere || unavailable || full}
                              onClick={() => onAssign(orc.id)}
                              aria-label={alreadyHere
                                ? `${orc.name}: ${t(lang, "fundicionAlreadyHere")}`
                                : orc.room !== null
                                  ? t(lang, "fundicionReassignAria", { name: orc.name, room: currentName })
                                  : t(lang, "assignAria", { name: orc.name, room: roomName(lang, room.type) })}
                              className="px-btn font-pixel shrink-0 bg-[#38b764] px-2 py-2 text-[8px] leading-4 text-[#100c26]"
                            >
                              {alreadyHere
                                ? t(lang, "fundicionAlreadyHere")
                                : orc.room !== null
                                  ? t(lang, "fundicionReassign")
                                  : t(lang, "assign")}
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
            {room.type !== "estar" && room.type !== "dormitorio" && staffCount < cap && idleForAssign.length > 0 && (
              <>
                <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#5ce1ff]">{t(lang, "idleOrcs")}</h3>
                {isTrainingRoom(room.type) && (
                  <p className="mb-2 flex items-center gap-1.5 text-lg leading-5 text-[#ffcd75]">
                    <PxIcon name="hierro" size={16} />
                    {t(lang, "assignTrainHint2", { min: trainDurationMin(room.level) })}
                  </p>
                )}
                <ul className="space-y-2">
                  {idleForAssign.map((orc) => {
                    const fundicionCheck = room.type === "fundicion"
                      ? fundicionOrcCheck(orc)
                      : null;
                    const reqMsg = roomRequirementMsg(room.type, orc);
                    const blocked = (fundicionCheck !== null && !fundicionCheck.ok) || reqMsg !== null;
                    return (
                      <span key={orc.id} className="block">
                        <OrcRow
                          game={game}
                          lang={lang}
                          orc={orc}
                          frame={frame}
                          detail="room"
                          onTap={() => onOrc(orc.id)}
                          action={
                            <button
                              type="button"
                              disabled={blocked || (isTrainingRoom(room.type) && !canTrain(orc, room.type, room.level))}
                              onClick={() => onAssign(orc.id)}
                              aria-label={reqMsg
                                ? engineText(lang, reqMsg)
                                : blocked
                                  ? t(lang, "fundicionNotQualified", { why: fundicionMissingText(lang, orc) })
                                  : t(lang, "assignAria", { name: orc.name, room: roomName(lang, room.type) })}
                              className="px-btn font-pixel shrink-0 bg-[#38b764] px-2 py-2 text-[8px] text-[#100c26]"
                            >
                              {t(lang, "assign")}
                            </button>
                          }
                        />
                        {blocked && (
                          <span className="mt-0.5 block px-1 text-lg leading-5 text-[#ff6b7a]" role="alert">
                            {reqMsg
                              ? engineText(lang, reqMsg)
                              : t(lang, "fundicionNotQualified", { why: fundicionMissingText(lang, orc) })}
                          </span>
                        )}
                        {fundicionCheck?.ok && (
                          <span className="mt-0.5 block px-1 text-lg leading-5 text-[#a7f070]">
                            {t(lang, "fundicionQualified")}
                          </span>
                        )}
                      </span>
                    );
                  })}
                </ul>
              </>
            )}
            {room.type !== "fundicion" && room.type !== "estar" && room.type !== "dormitorio" &&
              staffCount < cap && idleForAssign.length === 0 && (
              <p className="mt-3 text-lg leading-5 text-[#cdbcf5]">
                {t(lang, "allAssigned")}
              </p>
            )}
          </>
        );
      })()}
    </div>
  );
}

// Candidatos captados por la radio: esperan hasta 6 horas reales a
// ser aceptados; si el plazo vence, se marchan (también offline).
function CandidatesList({
  game, lang, frame, onAccept, onReject, onReroll,
}: {
  game: GameState;
  lang: Lang;
  frame: number;
  onAccept?: (id: number) => void;
  onReject?: (id: number) => void;
  onReroll?: () => void;
}) {
  const candidates = game.candidates ?? [];
  const now = Date.now();
  const fmtLeft = (ms: number) => {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const sec = total % 60;
    return h > 0
      ? `${h}h ${String(m).padStart(2, "0")}m`
      : `${m}m ${String(sec).padStart(2, "0")}s`;
  };
  return (
    <div className="mt-4">
      <h3 className="font-pixel mb-2 text-[9px] text-[#ffcd75]">
        {t(lang, "candidatesTitle", { n: candidates.length, max: MAX_CANDIDATES })}
      </h3>
      {candidates.length >= MAX_CANDIDATES && (
        <p className="mb-2 border-2 border-[#ffcd75]/70 bg-[#0b0820]/60 px-2.5 py-1.5 text-lg leading-5 text-[#ffcd75]" role="alert">
          {t(lang, "candidatesFull", { max: MAX_CANDIDATES })}
        </p>
      )}
      {candidates.length > 0 && onReroll && (
        <button
          type="button"
          disabled={displayGold(game) < REROLL_CANDIDATES_GOLD_COST}
          onClick={onReroll}
          aria-label={t(lang, "rerollCandidatesAria", { n: REROLL_CANDIDATES_GOLD_COST })}
          className="px-btn font-pixel mb-2 flex w-full items-center justify-center gap-2 bg-[#8b2fc9] py-2.5 text-[9px] text-white"
        >
          <PxIcon name="oro" size={18} />
          {pxText(t(lang, "rerollCandidatesBtn", { n: REROLL_CANDIDATES_GOLD_COST }))}
        </button>
      )}
      {candidates.length === 0 ? (
        <p className="text-lg leading-5 text-[#cdbcf5]">{t(lang, "noCandidates")}</p>
      ) : (
        <>
          <p className="mb-2 text-lg leading-5 text-[#cdbcf5]">{t(lang, "candidatesHint")}</p>
          <ul className="space-y-2">
            {candidates.map((cand) => (
              <li
                key={cand.id}
                className="flex items-center gap-2.5 border-[3px] border-black bg-[#100c26] px-2 py-1.5"
                style={{ boxShadow: "inset 0 0 0 2px rgba(255,205,117,0.45)" }}
              >
                <img
                  src={orcSprite(cand.skin, cand.hair, "#73eff7", frame, "radio", cand.id)}
                  alt=""
                  width={40}
                  height={47}
                  className="pixelated shrink-0"
                  draggable={false}
                />
                <span className="min-w-0 flex-1">
                  <span className="font-pixel block truncate text-[9px] leading-4 text-white">
                    {pxText(cand.name.toUpperCase())}{" "}
                    <span className="text-[#5ce1ff]">{t(lang, "levelShort")} {cand.level}</span>
                  </span>
                  <span className="block truncate text-lg leading-5 text-[#cdbcf5]">
                    {STATS.map((stat) => `${statCode(lang, stat)} ${cand.stats[stat]}`).join(" · ")}
                  </span>
                  <span className="font-pixel block text-[8px] leading-4 text-[#ffcd75]">
                    {t(lang, "candidateExpires", { time: fmtLeft(cand.expiresAt - now) })}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={() => onAccept?.(cand.id)}
                    aria-label={t(lang, "acceptAria", { name: cand.name })}
                    className="px-btn font-pixel bg-[#38b764] px-2.5 py-2 text-[8px] text-[#100c26]"
                  >
                    {t(lang, "accept")}
                  </button>
                  <button
                    type="button"
                    onClick={() => onReject?.(cand.id)}
                    aria-label={t(lang, "rejectAria", { name: cand.name })}
                    className="px-btn font-pixel bg-[#b13e53] px-2.5 py-2 text-[8px] text-white"
                  >
                    {t(lang, "reject")}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function OrcSheet({
  game, lang, orcId, frame, onAssignMode, onAssignRoom, onUnassign, onEquip, onPotion, onUseItem, onBanish, onBreak, onWake,
  onReviveGold, onFinishTrain,
}: {
  game: GameState;
  lang: Lang;
  orcId: number;
  frame: number;
  onAssignMode: () => void;
  onAssignRoom: (cell: number) => void;
  onUnassign: () => void;
  onEquip: (itemId: string) => void;
  onPotion: () => void;
  onUseItem: (itemId: string) => void;
  onBanish: () => void;
  onBreak: () => void;
  onWake: () => void;
  onReviveGold: () => void;
  onFinishTrain: () => void;
}) {
  const [confirmBanish, setConfirmBanish] = useState(false);
  const [confirmRevive, setConfirmRevive] = useState<string | null>(null);
  const [moveQuery, setMoveQuery] = useState("");
  const [moveFilter, setMoveFilter] = useState<"all" | "free" | "prod" | "service" | "rest">("all");
  const orc = game.orcs.find((o) => o.id === orcId);
  if (!orc) return <p className="text-xl">{t(lang, "orcGone")}</p>;
  const room = orc.room !== null ? game.cells[orc.room] : null;
  const shirt = room ? ROOMS[room.type].frame : "#4a5fc9";
  const potions = game.inventory["pocion_salud"] ?? 0;
  const gearInBag = SHOP.filter((i) => i.kind === "equipo" && (game.inventory[i.id] ?? 0) > 0);
  const consumablesInBag = SHOP.filter(
    (i) => i.targetOrc && i.id !== "pocion_salud" && (game.inventory[i.id] ?? 0) > 0,
  );
  // MOVER A organizado (v0.278): todas las salas con puestos,
  // agrupadas por piso y ordenadas por tipo dentro del piso,
  // con buscador, filtro, ocupación y nivel. Las llenas y la
  // sala actual se ven pero no se pueden tocar.
  const roomCategory = (type: RoomType): "prod" | "service" | "rest" =>
    ROOMS[type].prod ? "prod"
    : type === "dormitorio" || type === "enfermeria" || type === "hospital" ||
        type === "guarderia" || type === "templo" || type === "cerveceria" ? "rest"
    : "service";
  const moveRooms = game.cells
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r && r.type !== "almacen" && r.type !== "estar")
    .map(({ r, i }) => ({
      r: r!, i, floor: floorOfCell(i) + 1,
      occupants: roomStaff(game, i).length,
      category: roomCategory(r!.type),
    }))
    .filter(({ r, occupants, category }) => {
      if (moveFilter === "free" && (occupants >= roomWorkerCap(r.type) || r.ruined)) return false;
      if (moveFilter !== "all" && moveFilter !== "free" && category !== moveFilter) return false;
      const q = moveQuery.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (!q) return true;
      const name = roomName(lang, r.type).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      return name.includes(q) || r.type.includes(q);
    })
    .sort((a, b) =>
      a.floor - b.floor ||
      roomName(lang, a.r.type).localeCompare(roomName(lang, b.r.type)) ||
      a.occupants - b.occupants || a.i - b.i);
  const moveFloors = [...new Set(moveRooms.map((x) => x.floor))];
  const romance = orcRomance(game, orc.id);
  const romancePartner = romance
    ? game.orcs.find((o) => o.id === (romance.motherId === orc.id ? romance.fatherId : romance.motherId))
    : undefined;

  return (
    <div>
      <div className="flex items-start gap-3">
        <img
          src={orcSprite(orc.skin, orc.hair, shirt, orcOnBreak(orc) ? 0 : frame, room?.type ?? null, orc.id, orcOnBreak(orc) ? "rest" : "work")}
          alt={t(lang, "spriteAlt", { name: orc.name })}
          width={84}
          height={98}
          className="pixelated border-[3px] border-black bg-[#2c2360] p-1"
          draggable={false}
        />
        <div className="min-w-0 flex-1">
          <p className="font-pixel text-[10px] leading-5 text-white">
            {t(lang, "levelWord")} {orc.level} <span className="text-[#ffcd75]">· {lang === "en"
              ? (orc.level >= 15 ? "Legend" : orc.level >= 10 ? "Veteran" : orc.level >= 6 ? "Seasoned" : orc.level >= 3 ? "Handy" : "Rookie")
              : (orc.level >= 15 ? "Leyenda" : orc.level >= 10 ? "Veterano" : orc.level >= 6 ? "Curtido" : orc.level >= 3 ? "Manitas" : "Novato")}</span> <span className="text-[#cdbcf5]">· {room ? roomName(lang, room.type) : t(lang, "noRoomUpper")}</span>
          </p>
          <div className="mt-1.5">
            <p className="flex justify-between text-lg leading-5">
              <span className="text-[#cdbcf5]">{t(lang, "health")}</span>
              <span>{Math.floor(orc.health)}/{orc.maxHealth}</span>
            </p>
            <Bar value={orc.health} max={orc.maxHealth} color="#38b764" />
          </div>
          <div className="mt-1.5">
            <p className="flex justify-between text-lg leading-5">
              <span className="text-[#cdbcf5]">{t(lang, "happiness")}</span>
              <span>{Math.round(orc.happiness)}%</span>
            </p>
            <Bar value={orc.happiness} max={100} color="#ffcd75" />
          </div>
          <div className="mt-1.5">
            <p className="flex justify-between text-lg leading-5">
              <span className="text-[#cdbcf5]">XP</span>
              <span>{Math.floor(orc.xp)}/{xpForLevel(orc.level)}</span>
            </p>
            <Bar value={orc.xp} max={xpForLevel(orc.level)} color="#41a6f6" />
          </div>
          <div className="mt-1.5">
            <p className="flex justify-between text-lg leading-5">
              <span className="text-[#cdbcf5]">{t(lang, "fatigue")}</span>
              <span>{Math.round(orc.fatigue ?? 0)}%</span>
            </p>
            <Bar value={orc.fatigue ?? 0} max={100} color={(orc.fatigue ?? 0) >= 80 ? "#e04a4a" : "#f2760a"} />
          </div>
          {room && ROOMS[room.type].stat && !orc.down && !orc.medical && (
            <div className="mt-1.5">
              <p className="flex justify-between text-lg leading-5">
                <span className="text-[#cdbcf5]">{t(lang, "workProgress")}</span>
                <span>
                  {t(lang, "speedLine", {
                    speed: workSpeedFactor(orc, ROOMS[room.type].stat!).toFixed(2),
                    cycle: fmtEta(workCycleSec(orc, room.type)),
                    pct: Math.round((orc.workProgress ?? 0) * 100),
                  })}
                </span>
              </p>
              <Bar value={orc.workProgress ?? 0} max={1} color="#41a6f6" />
              <p className="mt-0.5 text-base leading-4 text-[#8fa3c9]">
                {t(lang, "speedDetail", {
                  skill: (((0.5 + 0.05 * effectiveStat(orc, ROOMS[room.type].stat!)) / 0.75) * efficiencyFactor(orc)).toFixed(2),
                  health: healthFactor(orc).toFixed(2),
                  fatigue: fatigueFactor(orc).toFixed(2),
                })}
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-1.5">
        {STATS.map((stat) => {
          const eff = effectiveStat(orc, stat);
          const bonus = eff - orc.stats[stat];
          return (
            <div key={stat} className="border-[3px] border-black bg-[#100c26] px-1 py-2 text-center">
              <p className="font-pixel text-[8px] text-[#5ce1ff]">{statCode(lang, stat)}</p>
              <p className="font-pixel mt-1 text-[13px] text-white">
                {eff}
                {bonus > 0 && <span className="text-[8px] text-[#a7f070]"> +{bonus}</span>}
              </p>
              <p className="mt-0.5 text-base leading-4 text-[#cdbcf5]">{statName(lang, stat)}</p>
            </div>
          );
        })}
      </div>

      {(orc.stats.EFI ?? 0) > 0 && (
        <p className="mt-2 text-center text-lg leading-5 text-[#ffcd75]">
          {t(lang, "effBonus", { n: (orc.stats.EFI ?? 0) * 2 })}
        </p>
      )}

      {/* Equipo equipado (v0.278): siempre visible, ranura por
          habilidad, con rareza y bonus; vacío si no lleva nada. */}
      <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#5ce1ff]">
        {lang === "en" ? "EQUIPPED GEAR" : "EQUIPO EQUIPADO"}
      </h3>
      <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {STATS.map((stat) => {
          const itemId = orc.equip[stat];
          const item = itemId ? SHOP.find((i) => i.id === itemId) : undefined;
          return (
            <li key={stat}
              className="border-[3px] border-black px-2 py-2"
              style={{ background: item ? "#1a1438" : "#100c26",
                boxShadow: item?.rarity ? `inset 0 0 0 2px ${RARITY_COLORS[item.rarity]}` : undefined }}>
              {item ? (
                <>
                  <p className="flex items-center gap-1.5">
                    <PxIcon name={item.icon} size={22} animated glow={item.rarity ? RARITY_COLORS[item.rarity] : undefined} />
                    <span className="font-pixel min-w-0 flex-1 text-[8px] leading-4 text-white">
                      {pxText(shopName(lang, item.id).toUpperCase())}
                    </span>
                  </p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-1">
                    {item.rarity && (
                      <span className="font-pixel px-1 py-px text-[7px] text-[#100c26]"
                        style={{ backgroundColor: RARITY_COLORS[item.rarity] }}>
                        {pxText(rarityName(lang, item.rarity).toUpperCase())}
                      </span>
                    )}
                    <span className="text-base leading-4 text-[#a7f070]">
                      +{item.bonus ?? 2} {statCode(lang, stat)}
                    </span>
                  </p>
                </>
              ) : (
                <p className="flex items-center gap-1.5 text-base leading-5 text-[#8fa3c9]">
                  <span className="font-pixel text-[8px] text-[#5ce1ff]">{statCode(lang, stat)}</span>
                  {lang === "en" ? "No gear" : "Sin equipo"}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      {romance && romancePartner && (
        <p className="mt-3 border-[3px] border-black bg-[#2c1428] px-2 py-2 text-center text-xl leading-6 text-[#ffb3d9]" role="status">
          {romance.stage === "flirting"
            ? (lang === "en"
                ? `Flirting with ${romancePartner.name}…`
                : `Se está coqueteando con ${romancePartner.name}…`)
            : (lang === "en"
                ? `Together with ${romancePartner.name} in the bedroom.`
                : `Está con ${romancePartner.name} en el dormitorio.`)}
        </p>
      )}

      {orc.down && (
        <div
          className="px-frame mt-4 bg-[#2c1428] px-3 py-3"
          style={{ ["--frame" as string]: "#b13e53" }}
          role="alert"
        >
          <p className="font-pixel px-blink text-center text-[10px] leading-5 text-[#ff8fa3]">
            {pxText(t(lang, "downTitle", { name: orc.name.toUpperCase() }))}
          </p>
          <p className="mt-2 text-center text-xl leading-6 text-[#f4f4f4]">
            {t(lang, "downBody", {
              room: room ? roomName(lang, room.type) : t(lang, "aRoomLower"),
              pct: Math.round(REVIVE_HEALTH_FRAC * 100),
            })}
          </p>
          {potions > 0 ? (
            confirmRevive !== "pocion_salud" ? (
              <button
                type="button"
                onClick={() => setConfirmRevive("pocion_salud")}
                aria-label={t(lang, "reviveAria", { name: orc.name, n: potions })}
                className="px-btn font-pixel mt-3 flex w-full items-center justify-center gap-2 bg-[#38b764] py-3 text-[10px] text-[#100c26]"
              >
                <PxIcon name="pocion" size={18} />
                {t(lang, "reviveBtn", { n: potions })}
              </button>
            ) : (
              <div className="mt-3" role="alertdialog" aria-label={t(lang, "reviveQ", { name: orc.name.toUpperCase() })}>
                <p className="text-center text-xl leading-6 text-[#f4f4f4]">
                  {t(lang, "reviveBody", {
                    item: shopName(lang, "pocion_salud"),
                    name: orc.name,
                    pct: Math.round(REVIVE_HEALTH_FRAC * 100),
                  })}
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => { setConfirmRevive(null); onPotion(); }}
                    aria-label={t(lang, "reviveAria", { name: orc.name, n: potions })}
                    className="px-btn font-pixel flex-1 bg-[#38b764] py-3 text-[10px] text-[#100c26]"
                  >
                    {t(lang, "yesRevive")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRevive(null)}
                    className="px-btn font-pixel flex-1 bg-[#3b5dc9] py-3 text-[10px] text-white"
                  >
                    {t(lang, "cancel")}
                  </button>
                </div>
              </div>
            )
          ) : (
            <p className="mt-2 text-center text-lg leading-5 text-[#ffcd75]" role="alert">
              {t(lang, "downNoPotion", { name: orc.name })}
            </p>
          )}
          <button
            type="button"
            disabled={displayGold(game) < REVIVE_GOLD_COST}
            onClick={onReviveGold}
            aria-label={t(lang, "reviveGoldAria", { name: orc.name, n: REVIVE_GOLD_COST })}
            className="px-btn font-pixel mt-2.5 flex w-full items-center justify-center gap-2 bg-[#f2b83b] py-3 text-[10px] text-[#100c26]"
          >
            <PxIcon name="oro" size={18} />
            {pxText(t(lang, "reviveGoldBtn", { n: REVIVE_GOLD_COST }))}
          </button>
        </div>
      )}

      {orcMothering(orc) && (
        <div className="px-frame mt-4 bg-[#2c1428] px-3 py-3"
          style={{ ["--frame" as string]: "#c026d3" }} role="status">
          <p className="font-pixel text-center text-[10px] leading-5 text-[#ffb3d9]">
            {pxText(orcPregnant(orc)
              ? (lang === "en" ? "PREGNANT" : "EMBARAZADA")
              : (lang === "en" ? "CARING FOR HER BABY" : "CUIDANDO A SU BEBE"))}
          </p>
          <p className="mt-2 text-center text-xl leading-6 text-[#f4f4f4]">
            {orcPregnant(orc)
              ? (lang === "en"
                  ? `${orc.name} is pregnant in the nursery and cannot work until she gives birth (~${Math.max(0, Math.ceil(((orc.pregnantUntil ?? Date.now()) - Date.now()) / 60_000))} min), then she cares for her baby.`
                  : `${orc.name} está embarazada en la guardería y no puede trabajar hasta dar a luz (~${Math.max(0, Math.ceil(((orc.pregnantUntil ?? Date.now()) - Date.now()) / 60_000))} min); luego cuidará a su bebé.`)
              : (lang === "en"
                  ? `${orc.name} cares for her baby in the nursery (~${Math.max(0, Math.ceil(((orc.caringUntil ?? Date.now()) - Date.now()) / 60_000))} min) and then returns to her post or becomes available.`
                  : `${orc.name} cuida a su bebé en la guardería (~${Math.max(0, Math.ceil(((orc.caringUntil ?? Date.now()) - Date.now()) / 60_000))} min) y luego vuelve a su puesto o queda disponible.`)}
          </p>
        </div>
      )}

      {orc.medical && (
        <div
          className="px-frame mt-4 bg-[#10261f] px-3 py-3"
          style={{ ["--frame" as string]: "#1e8a7d" }}
          role="status"
        >
          <p className="font-pixel text-center text-[10px] leading-5 text-[#7bf0a0]">
            {pxText(t(lang, "patientTitle", { name: orc.name.toUpperCase() }))}
          </p>
          <p className="mt-2 text-center text-xl leading-6 text-[#f4f4f4]">
            {t(lang, orc.medical === "toInfirmary" ? "fleeingBody" : "patientBody", {
              name: orc.name,
              pct: Math.round(RECOVER_HEALTH_FRAC * 100),
            })}
          </p>
          <OrcDetail game={game} lang={lang} orc={orc} context="heal" />
        </div>
      )}

      {orcOnBreak(orc) || orcSleeping(orc) ? (
        <div className="mt-4">
          <p className="text-center text-xl leading-6 text-[#5ce1ff]">
            {orcSleeping(orc)
              ? (lang === "es" ? "Durmiendo Zzz: despertarlo le baja la felicidad." : "Sleeping Zzz: waking him lowers happiness.")
              : orc.breakUntil != null
                ? t(lang, "breakLeft", { time: fmtCountdown((orc.breakUntil - Date.now()) / 1000) })
                : t(lang, "onBreakBadge")}
          </p>
          <button
            type="button"
            onClick={onWake}
            aria-label={t(lang, "wakeBtnAria", { name: orc.name, n: WAKE_HAPPINESS_PENALTY })}
            className="px-btn font-pixel mt-2 w-full bg-[#f2760a] py-3 text-[10px] text-[#100c26]"
          >
            {pxText(t(lang, "wakeBtn", { n: WAKE_HAPPINESS_PENALTY }))}
          </button>
        </div>
      ) : room && !room.ruined && room.type !== "dormitorio" && room.type !== "estar" && !orc.down && !orc.medical && !orcMothering(orc) && !orcLocked(orc, Date.now()) ? (
        <button
          type="button"
          onClick={onBreak}
          aria-label={t(lang, "breakBtnAria", { name: orc.name })}
          className="px-btn font-pixel mt-4 w-full bg-[#2b7fd4] py-3 text-[10px] text-white"
        >
          {t(lang, "breakBtn")}
        </button>
      ) : null}

      {room && isTrainingRoom(room.type) && !orc.down && !orc.medical && (
        <div className="mt-3">
          <p className="flex justify-between text-lg leading-5">
            <span className="text-[#cdbcf5]">
              {roomName(lang, room.type)} · {t(lang, "levelShort")} {room.level}
            </span>
            <span className={orcLocked(orc, Date.now()) ? "text-[#e879f9]" : "text-[#cdbcf5]"}>
              {orcLocked(orc, Date.now())
                ? t(lang, "trainLockedBadge", {
                    time: fmtCountdown(((orc.trainEndsAt ?? 0) - Date.now()) / 1000),
                  })
                : t(lang, "trainIdleLine", { name: orc.name })}
            </span>
          </p>
          <Bar
            value={orcLocked(orc, Date.now())
              ? trainDurationMin(orc.trainLevel ?? room.level) * 60 - ((orc.trainEndsAt ?? 0) - Date.now()) / 1000
              : 0}
            max={trainDurationMin(orc.trainLevel ?? room.level) * 60}
            color="#e879f9"
          />
          <p className="mt-1 flex items-center gap-1.5 text-lg leading-5 text-[#cdbcf5]">
            <PxIcon name="hierro" size={16} />
            {t(lang, "trainCostLine3", {
              min: trainDurationMin(room.level),
              c1: Math.round(trainCostForSkill(1) * trainCostFactor(room.level)),
              c10: Math.round(trainCostForSkill(10) * trainCostFactor(room.level)),
              c19: Math.round(trainCostForSkill(19) * trainCostFactor(room.level)),
            })}
          </p>
          <ul className="mt-1 space-y-0.5">
            {trainingGate(orc, room.type, room.level).map((gate) => (
              <li
                key={gate.stat}
                className={`text-lg leading-5 ${gate.trainable ? "text-[#a7f070]" : "text-[#ff6b7a]"}`}
              >
                {t(lang, "trainGateLine", {
                  stat: statCode(lang, gate.stat), cur: gate.current,
                  req: gate.requiredLevel,
                })}
              </li>
            ))}
          </ul>
          {!orcLocked(orc, Date.now()) && !canTrain(orc, room.type, room.level) && (
            <p className="mt-1 text-lg leading-5 text-[#ff6b7a]" role="alert">
              {(() => {
                const gate = trainingGate(orc, room.type, room.level)
                  .slice()
                  .sort((a, b) => a.requiredLevel - b.requiredLevel)[0]!;
                return t(lang, "trainBlockedLine", {
                  name: orc.name, level: orc.level, req: gate.requiredLevel,
                  stat: statCode(lang, gate.stat), cur: gate.current,
                });
              })()}
            </p>
          )}
          {!orcLocked(orc, Date.now()) && canTrain(orc, room.type, room.level) && game.resources.hierro < trainCostFor(orc, room.type, room.level) && (
            <p className="font-pixel px-blink mt-1 text-[8px] leading-4 text-[#ff6b7a]" role="alert">
              {pxText(t(lang, "trainNoGoldWarn2", { cost: trainCostFor(orc, room.type, room.level) }).toUpperCase())}
            </p>
          )}
          {orcLocked(orc, Date.now()) && (
            <button
              type="button"
              disabled={displayGold(game) < FINISH_TRAIN_GOLD_COST}
              onClick={onFinishTrain}
              aria-label={t(lang, "finishTrainAria", { name: orc.name, n: FINISH_TRAIN_GOLD_COST })}
              className="px-btn font-pixel mt-2.5 flex w-full items-center justify-center gap-2 bg-[#f2b83b] py-3 text-[10px] text-[#100c26]"
            >
              <PxIcon name="oro" size={18} />
              {pxText(t(lang, "finishTrainBtn", { n: FINISH_TRAIN_GOLD_COST }))}
            </button>
          )}
        </div>
      )}

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={onAssignMode}
          disabled={orcLocked(orc, Date.now()) || !!orc.down || !!orc.medical || orcMothering(orc)}
          className="px-btn font-pixel flex-1 bg-[#38b764] py-3 text-[9px] leading-4 text-[#100c26]"
        >
          {t(lang, "assignToRoom")}
        </button>
        {orc.room !== null && (
          <button
            type="button"
            onClick={onUnassign}
            disabled={orcLocked(orc, Date.now()) || !!orc.down || !!orc.medical || orcMothering(orc)}
            aria-label={t(lang, "removeFromRoomAria", { name: orc.name })}
            className="px-btn font-pixel bg-[#b13e53] px-3 py-3 text-[9px] text-white"
          >
            {t(lang, "remove")}
          </button>
        )}
        <button
          type="button"
          onClick={orc.down ? () => setConfirmRevive("pocion_salud") : onPotion}
          disabled={potions <= 0}
          aria-label={orc.down
            ? t(lang, "reviveAria", { name: orc.name, n: potions })
            : t(lang, "potionAria", { name: orc.name, n: potions })}
          className="px-btn font-pixel flex items-center gap-1.5 bg-[#5d275d] px-3 py-3 text-[9px] text-white"
        >
          <PxIcon name="pocion" size={18} /> x{potions}
        </button>
      </div>

      {/* Desterrar: se va para siempre y libera cupo (con confirmación;
          bloqueado si está en sesión de entrenamiento/estudio) */}
      {!confirmBanish ? (
        <>
          <button
            type="button"
            disabled={orcLocked(orc, Date.now()) || !!orc.down || !!orc.medical || orcMothering(orc)}
            onClick={() => setConfirmBanish(true)}
            aria-label={t(lang, "banishAria", { name: orc.name })}
            className="px-btn font-pixel mt-2.5 flex w-full items-center justify-center gap-2 bg-[#7a1e2e] py-3 text-[10px] text-white"
          >
            <PxIcon name="espadas" size={18} />
            {t(lang, "banish")}
          </button>
          {orcLocked(orc, Date.now()) && (
            <p className="mt-1.5 text-center text-lg leading-5 text-[#cdbcf5]">
              {t(lang, "banishLocked")}
            </p>
          )}
        </>
      ) : (
        <div
          className="px-frame mt-2.5 bg-[#2c1428] px-3 py-3"
          style={{ ["--frame" as string]: "#b13e53" }}
          role="alertdialog"
          aria-label={t(lang, "banishQ", { name: orc.name.toUpperCase() })}
        >
          <p className="font-pixel text-center text-[10px] leading-5 text-white">
            {pxText(t(lang, "banishQ", { name: orc.name.toUpperCase() }))}
          </p>
          <p className="mt-2 text-center text-xl leading-6 text-[#f4f4f4]">
            {t(lang, "banishBody", { name: orc.name })}
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={onBanish}
              aria-label={t(lang, "banishAria", { name: orc.name })}
              className="px-btn font-pixel flex-1 bg-[#e02424] py-3 text-[10px] text-white"
            >
              {t(lang, "yesBanish")}
            </button>
            <button
              type="button"
              onClick={() => setConfirmBanish(false)}
              className="px-btn font-pixel flex-1 bg-[#3b5dc9] py-3 text-[10px] text-white"
            >
              {t(lang, "cancel")}
            </button>
          </div>
        </div>
      )}

      {gearInBag.length > 0 && (
        <>
          <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#5ce1ff]">{t(lang, "gearInBag")}</h3>
          <ul className="space-y-2">
            {gearInBag.map((item) => (
              <li key={item.id} className="flex items-center gap-3 border-[3px] border-black bg-[#100c26] px-2 py-2">
                <PxIcon name={item.icon} size={32} animated glow={item.rarity ? RARITY_COLORS[item.rarity] : undefined} />
                <div className="min-w-0 flex-1">
                  <p className="font-pixel text-[9px] leading-4 text-white">
                    {pxText(shopName(lang, item.id).toUpperCase())} x{game.inventory[item.id]}
                  </p>
                  <p className="flex flex-wrap items-center gap-1.5 text-lg leading-5 text-[#cdbcf5]">
                    {item.rarity && (
                      <span className="font-pixel px-1 py-px text-[7px] text-[#100c26]"
                        style={{ backgroundColor: RARITY_COLORS[item.rarity] }}>
                        {pxText(rarityName(lang, item.rarity).toUpperCase())}
                      </span>
                    )}
                    <span>{shopDesc(lang, item.id)}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onEquip(item.id)}
                  aria-label={t(lang, "equipAria", { item: shopName(lang, item.id), name: orc.name })}
                  className="px-btn font-pixel shrink-0 bg-[#ffcd75] px-2.5 py-2.5 text-[8px] text-[#100c26]"
                >
                  {t(lang, "equip")}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {consumablesInBag.length > 0 && (
        <>
          <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#5ce1ff]">{t(lang, "consumablesInBag")}</h3>
          <ul className="space-y-2">
            {consumablesInBag.map((item) => (
              <li key={item.id} className="flex items-center gap-3 border-[3px] border-black bg-[#100c26] px-2 py-2">
                <PxIcon name={item.icon} size={32} animated glow={item.rarity ? RARITY_COLORS[item.rarity] : undefined} />
                <div className="min-w-0 flex-1">
                  <p className="font-pixel text-[9px] leading-4 text-white">
                    {pxText(shopName(lang, item.id).toUpperCase())} x{game.inventory[item.id]}
                  </p>
                  <p className="text-lg leading-5 text-[#cdbcf5]">{shopDesc(lang, item.id)}</p>
                </div>
                {orc.down && item.id === "pocion_mayor" && confirmRevive === item.id ? (
                  <span className="flex shrink-0 flex-col gap-1.5">
                    <span className="max-w-[180px] text-base leading-4 text-[#f4f4f4]">
                      {t(lang, "reviveBody", {
                        item: shopName(lang, item.id),
                        name: orc.name,
                        pct: Math.round(REVIVE_GREATER_FRAC * 100),
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => { setConfirmRevive(null); onUseItem(item.id); }}
                      aria-label={t(lang, "reviveAria", { name: orc.name, n: game.inventory[item.id] ?? 0 })}
                      className="px-btn font-pixel bg-[#38b764] px-2.5 py-2.5 text-[8px] text-[#100c26]"
                    >
                      {t(lang, "yesRevive")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRevive(null)}
                      className="px-btn font-pixel bg-[#3b5dc9] px-2.5 py-2.5 text-[8px] text-white"
                    >
                      {t(lang, "cancel")}
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={!!orc.down && item.id !== "pocion_mayor"}
                    onClick={orc.down && item.id === "pocion_mayor"
                      ? () => setConfirmRevive(item.id)
                      : () => onUseItem(item.id)}
                    aria-label={orc.down && item.id === "pocion_mayor"
                      ? t(lang, "reviveAria", { name: orc.name, n: game.inventory[item.id] ?? 0 })
                      : t(lang, "useItemAria", { item: shopName(lang, item.id), name: orc.name, n: game.inventory[item.id] ?? 0 })}
                    className="px-btn font-pixel shrink-0 bg-[#7c3aed] px-2.5 py-2.5 text-[8px] text-white"
                  >
                    {orc.down && item.id === "pocion_mayor" ? t(lang, "yesRevive") : t(lang, "shopUse")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {/* MOVER A (v0.278): buscador + filtros y salas agrupadas
          por piso, cada una con nivel, ocupación y la habilidad
          que rinde; repetidas se distinguen por piso y nivel. */}
      <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#5ce1ff]">{t(lang, "moveTo")}</h3>
      <input
        type="search"
        value={moveQuery}
        onChange={(e) => setMoveQuery(e.target.value)}
        placeholder={lang === "en" ? "Search room…" : "Buscar sala…"}
        aria-label={lang === "en" ? "Search room to move to" : "Buscar sala para mover"}
        className="w-full border-[3px] border-black bg-[#100c26] px-2 py-2 text-xl text-white placeholder:text-[#8fa3c9]"
      />
      <div className="mt-2 flex flex-wrap gap-1.5" role="group"
        aria-label={lang === "en" ? "Room filters" : "Filtros de salas"}>
        {([
          ["all", lang === "en" ? "ALL" : "TODAS"],
          ["free", lang === "en" ? "WITH SPACE" : "CON SITIO"],
          ["prod", lang === "en" ? "PRODUCTION" : "PRODUCCION"],
          ["service", lang === "en" ? "SERVICES" : "SERVICIOS"],
          ["rest", lang === "en" ? "REST" : "DESCANSO"],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={moveFilter === id}
            onClick={() => setMoveFilter(id)}
            className="px-btn font-pixel px-2 py-2 text-[8px]"
            style={{ backgroundColor: moveFilter === id ? "#ffc21f" : "#2c2360",
              color: moveFilter === id ? "#100c26" : "#cdbcf5" }}>
            {label}
          </button>
        ))}
      </div>
      {moveRooms.length === 0 ? (
        <p className="mt-3 text-xl leading-6 text-[#8fa3c9]">
          {lang === "en" ? "No rooms match that search." : "Ninguna sala coincide con la búsqueda."}
        </p>
      ) : moveFloors.map((floor) => (
        <div key={floor} className="mt-3">
          <p className="font-pixel mb-1.5 text-[8px] text-[#ffcd75]">
            {lang === "en" ? `FLOOR ${floor}` : `PISO ${floor}`}
          </p>
          <ul className="grid grid-cols-1 gap-1.5 min-[480px]:grid-cols-2">
            {moveRooms.filter((x) => x.floor === floor).map(({ r, i, occupants }) => {
              const isCurrent = i === orc.room;
              const cap = roomWorkerCap(r.type);
              const isFull = occupants >= cap && !isCurrent;
              const reqMsg = roomRequirementMsg(r.type, orc);
              const fundicionBlocked = (r.type === "fundicion" &&
                !fundicionOrcCheck(orc).ok) || reqMsg !== null;
              const stat = ROOMS[r.type].stat;
              const disabled = isCurrent || isFull || !!r.ruined ||
                fundicionBlocked || orcLocked(orc, Date.now()) ||
                !!orc.down || !!orc.medical || orcMothering(orc) ||
                romance?.stage === "bedroom";
              return (
                <li key={i}>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onAssignRoom(i)}
                    aria-label={reqMsg
                      ? engineText(lang, reqMsg)
                      : fundicionBlocked
                        ? t(lang, "fundicionNotQualified", { why: fundicionMissingText(lang, orc) })
                        : `${t(lang, "assignAria", { name: orc.name, room: roomName(lang, r.type) })}, ${lang === "en" ? "floor" : "piso"} ${floor}, ${lang === "en" ? "level" : "nivel"} ${r.level}, ${occupants}/${cap}`}
                    className="px-btn flex w-full items-center gap-2 px-2 py-2 text-left text-white disabled:opacity-60"
                    style={{ background: ROOMS[r.type].wall,
                      outline: isCurrent ? "3px solid #ffcd75" : undefined, outlineOffset: -3 }}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="font-pixel block truncate text-[8px] leading-4">
                        {pxText(roomName(lang, r.type).toUpperCase())}
                      </span>
                      <span className="block text-base leading-4 text-[#e8e2ff]">
                        {lang === "en" ? "Lv" : "Nv"} {r.level}
                        {stat ? ` · ${statCode(lang, stat)} ${effectiveStat(orc, stat)}` : ""}
                        {isCurrent ? (lang === "en" ? " · HERE" : " · AQUI") : ""}
                        {r.ruined ? (lang === "en" ? " · RUINED" : " · ARRUINADA") : ""}
                      </span>
                    </span>
                    <span className={`font-pixel shrink-0 px-1.5 py-1 text-[8px] ${isFull ? "bg-[#b13e53] text-white" : "bg-[#100c26] text-[#a7f070]"}`}>
                      {occupants}/{cap}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {moveRooms.some(({ r }) => r.type === "fundicion") &&
        !fundicionOrcCheck(orc).ok && (
          <p className="mt-2 text-lg leading-5 text-[#ff6b7a]" role="alert">
            {t(lang, "fundicionNotQualified", { why: fundicionMissingText(lang, orc) })}
          </p>
        )}
    </div>
  );
}

function OrcosSheet({
  game, lang, frame, onOrc,
}: {
  game: GameState;
  lang: Lang;
  frame: number;
  onOrc: (id: number) => void;
}) {
  const d = derived(game);
  const es = lang === "es";
  // Filtro de la tribu (v0.440): buscar por nombre, ordenar
  // por nivel, nombre o habilidad, y ver solo desocupados
  // o caídos.
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<string>("nivel");
  const [only, setOnly] = useState<"todos" | "desocupados" | "caidos">("todos");
  const idleCount = game.orcs.filter(
    (o) => o.room === null && !o.down && !o.medical && o.expeditionId == null,
  ).length;
  const downCount = game.orcs.filter((o) => o.down).length;
  const q = query.trim().toLowerCase();
  const filtered = game.orcs.filter((o) =>
    (!q || o.name.toLowerCase().includes(q)) &&
    (only === "todos" ||
      (only === "caidos" ? o.down
        : o.room === null && !o.down && !o.medical && o.expeditionId == null)),
  );
  const sorted = [...filtered].sort((a, b) => {
    if (sortBy === "nombre") return a.name.localeCompare(b.name);
    if (sortBy !== "nivel") {
      const stat = sortBy as keyof Orc["stats"];
      return (effectiveStat(b, stat) - effectiveStat(a, stat)) ||
        b.level - a.level || a.name.localeCompare(b.name);
    }
    return b.level - a.level || b.xp - a.xp ||
      (b.maxHealth > 0 ? b.health / b.maxHealth : 0) -
        (a.maxHealth > 0 ? a.health / a.maxHealth : 0) ||
      a.name.localeCompare(b.name);
  });
  return (
    <div>
      <p className="mb-1 text-xl leading-6 text-[#cdbcf5]">
        {t(lang, "tribeSummary", { n: game.orcs.length, cap: d.cap, happiness: Math.round(d.happinessAvg) })}
      </p>
      <div className="sticky top-0 z-10 -mx-1 bg-[#1e1845] px-1 py-1.5">
        <div className="flex gap-1.5">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={es ? "Buscar orco…" : "Search orc…"}
            aria-label={es ? "Buscar orco por nombre" : "Search orc by name"}
            className="min-w-0 flex-1 border-[3px] border-black bg-[#100c26] px-3 py-2 text-xl text-white outline-none focus:border-[#ffcd75]"
          />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label={es ? "Ordenar la tribu" : "Sort the tribe"}
            className="shrink-0 border-[3px] border-black bg-[#2c2360] px-2 py-2 text-lg text-white outline-none"
          >
            <option value="nivel">{es ? "Nivel" : "Level"}</option>
            <option value="nombre">{es ? "Nombre" : "Name"}</option>
            {STATS.map((stat) => (
              <option key={stat} value={stat}>
                {statCode(lang, stat)}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-1.5 grid grid-cols-3 gap-1.5" role="group" aria-label={es ? "Filtrar la tribu" : "Filter the tribe"}>
          {([
            ["todos", es ? `TODOS ${game.orcs.length}` : `ALL ${game.orcs.length}`],
            ["desocupados", es ? `LIBRES ${idleCount}` : `IDLE ${idleCount}`],
            ["caidos", es ? `CAIDOS ${downCount}` : `DOWN ${downCount}`],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={only === id}
              onClick={() => setOnly(id)}
              className={`px-btn font-pixel px-2 py-2 text-[8px] ${only === id ? "bg-[#38b764] text-[#100c26]" : "bg-[#2c2360] text-[#cdbcf5]"}`}
            >
              {pxText(label)}
            </button>
          ))}
        </div>
      </div>
      {sorted.length === 0 && (
        <p className="mt-2 border-[3px] border-black bg-[#100c26] px-3 py-4 text-center text-xl leading-6 text-[#cdbcf5]">
          {es ? "Ningún orco coincide con el filtro." : "No orc matches the filter."}
        </p>
      )}
      <ul className="mt-2 space-y-2">
        {sorted.map((orc) => (
          <OrcRow
            key={orc.id}
            game={game}
            lang={lang}
            orc={orc}
            frame={frame}
            detail="tribe"
            onTap={() => onOrc(orc.id)}
            action={
              orc.expeditionId != null ? (
                <span className="font-pixel shrink-0 bg-[#38b764] px-1.5 py-1 text-[7px] text-[#100c26]">
                  {pxText(t(lang, "onExpedition").toUpperCase())}
                </span>
              ) : orc.room === null ? (
                <span className="font-pixel px-blink shrink-0 bg-[#ffcd75] px-1.5 py-1 text-[7px] text-[#100c26]">
                  {t(lang, "noRoomUpper")}
                </span>
              ) : undefined
            }
          />
        ))}
      </ul>
    </div>
  );
}

const SHOP_CATEGORIES: { id: ShopCategory | "todo"; labelKey: string; color: string }[] = [
  { id: "todo", labelKey: "shopCatAll", color: "#4a5fc9" },
  { id: "equipo", labelKey: "shopCatEquipo", color: "#b97e1e" },
  { id: "consumibles", labelKey: "shopCatConsumibles", color: "#7c3aed" },
  { id: "recursos", labelKey: "shopCatRecursos", color: "#1e8a4d" },
  { id: "cajas", labelKey: "shopCatCajas", color: "#c026d3" },
  { id: "mejoras", labelKey: "shopCatMejoras", color: "#1668b5" },
];


// -------------------------------------------------- banco
// BANCO (v0.196, antes tienda de oro v0.124): solo oro,
// se abre tocando el icono de oro de la barra superior (también
// en modo ocultar); la tienda normal queda para ítems. Paquetes
// en ETH de Base Sepolia testnet con descuento (v0.161:
// 20 = 0,1, 110 = 0,5 con +10% extra, 240 = 1,0 con +20%
// extra), SIN limitación diaria por ahora (v0.158), pagados
// con la wallet de extensión del navegador por el contrato
// configurable GhorzunGoldShopV3 desplegado en la v0.162
// (la tienda lee paquetes y precios de la cadena; el V2
// desplegado tiene los precios viejos grabados).
// Vista previa + confirmación
// explícita antes de firmar; el oro se acredita SOLO tras la
// verificación del servidor (/api/gold), idempotente por hash.
// Sin ETH suficiente (paquete + gas) no se cobra nada y se
// enlaza al faucet de ETH Base Sepolia.
type GoldBuyPhase =
  | "idle" | "preview" | "signing" | "confirming" | "verifying" | "done" | "error";

/** ETH con decimal según idioma: 0.005 en EN, 0,005 en ES
 *  (hasta 3 decimales exactos: 0,1 / 0,5 / 1). */
function fmtEthAmount(eth: number, lang: Lang): string {
  // Hasta 6 decimales: un precio ajustado en el contrato
  // (p. ej. 0,1234) se muestra tal cual, sin redondear.
  const text = eth.toFixed(6).replace(/\.?0+$/, "");
  return lang === "es" ? text.replace(".", ",") : text;
}


function fmtEthWei(wei: bigint): string {
  const scaled = Number(wei) / 1e18;
  return scaled >= 0.01 ? scaled.toFixed(3) : scaled.toFixed(5);
}

function fmtUsdcAmount(usdc: number, lang: Lang): string {
  const text = usdc.toLocaleString(lang === "es" ? "es-ES" : "en-US", {
    minimumFractionDigits: 2, maximumFractionDigits: 6,
  });
  return text;
}

// Acciones del Banco activo (v0.232): en Comprar, reclamo
// de migración y migración del GGOLD anterior; en Vender,
// venta desde el saldo único y gasto pendiente antiguo.
function BankActionsPanel({
  mode, game, lang, walletAddress, economy, onBurned, onSold,
  onRequestTxConfirm,
}: {
  /** deposit: migración pendiente si existe; withdraw:
   *  vender oro del saldo y gasto pendiente antiguo. */
  mode: "deposit" | "withdraw";
  game: GameState;
  lang: Lang;
  walletAddress: string;
  economy: GoldEconomyServerState | null;
  onRequestTxConfirm: RequestTxConfirm;
  onBurned: (
    kind: "item" | "upgrade",
    amount: number,
    economy: GoldEconomyServerState | null,
  ) => void;
  onSold: (
    amount: number,
    economy: GoldEconomyServerState | null,
  ) => void;
}) {
  const [chain, setChain] = useState<EconomyChainState | null>(null);
  const [chainError, setChainError] = useState<string | null>(null);
  const [burnBusy, setBurnBusy] = useState<"item" | "upgrade" | null>(null);
  const [burnMsg, setBurnMsg] = useState<string | null>(null);
  const [sellAmount, setSellAmount] = useState("20");
  const [sellCurrency, setSellCurrency] = useState<"eth" | "usdc">("eth");
  const [sellQuote, setSellQuote] = useState<
    { gross: number; fee: number; net: number } | null
  >(null);
  const [sellQuoteError, setSellQuoteError] = useState(false);
  const [sellBusy, setSellBusy] = useState(false);
  const [claimBusy, setClaimBusy] = useState(false);
  const loadChain = useCallback(async () => {
    try {
      setChain(await fetchEconomyChainState(walletAddress));
      setChainError(null);
    } catch (e) {
      setChainError(clearErrorText(lang, e));
    }
  }, [walletAddress]);
  useEffect(() => {
    void loadChain();
  }, [loadChain]);
  // La cola local ya incluye la del servidor tras sincronizar
  // (v0.183): se muestra el máximo, nunca la suma.
  const pendingBurnItem = Math.max(
    game.goldPendingBurnItem ?? 0, economy?.pendingBurnItem ?? 0,
  );
  const pendingBurnUpgrade = Math.max(
    game.goldPendingBurnUpgrade ?? 0, economy?.pendingBurnUpgrade ?? 0,
  );
  const fmtGold = (n: number) =>
    (Math.round(Math.max(0, n) * 100) / 100).toLocaleString(
      lang === "es" ? "es-ES" : "en-US",
      { maximumFractionDigits: 2 },
    );
  const onBurn = async (kind: "item" | "upgrade") => {
    const pending = kind === "item" ? pendingBurnItem : pendingBurnUpgrade;
    if (!walletAddress || burnBusy || pending <= 0) return;
    // Liquidar (v0.450): antes nunca funcionaba — se firmaba
    // spendGold sin refId (bytes32 cero, el Banco revierte) y
    // de una sola vez (tope 1.000/firma y tope diario —2.000
    // en BankV6, 10.000 en BankV7 desde v0.519—; el pendiente
    // de mejoras pasaba de 2.700). Ahora: saldo
    // releído fresco, trozos de máx. 1.000 con refId único
    // por firma y progreso parcial si choca el tope diario.
    setBurnBusy(kind);
    setBurnMsg(null);
    let bankBalance = chain?.bankBalance ?? 0;
    try {
      bankBalance = Math.max(
        bankBalance, (await fetchBankBalance(walletAddress)) ?? 0,
      );
    } catch { /* se sigue con la lectura del panel */ }
    // Solo se liquida contra el saldo único del Banco.
    const amount = Math.min(pending, bankBalance);
    if (amount <= 0.000001) {
      setBurnBusy(null);
      setBurnMsg(t(lang, "econBurnNoGgold"));
      return;
    }
    const chunks: number[] = [];
    for (let left = amount; left > 0.000001;) {
      const chunk = Math.min(1000, Math.round(left * 100) / 100);
      chunks.push(chunk);
      left = Math.round((left - chunk) * 100) / 100;
    }
    // Ventana emergente centrada (v0.186) antes de firmar.
    const ok = await onRequestTxConfirm({
      title: t(lang, "txBurnOldTitle"),
      confirmColor: "#e04a5a",
      lines: [
        {
          label: t(lang, "txWhatSign"),
          value: t(lang, "txBurnSignLine", {
            fn: "spendGold",
            n: fmtGold(amount),
          }) + (chunks.length > 1
            ? (lang === "es"
              ? ` · ${chunks.length} firmas (máx. 1.000 por firma)`
              : ` · ${chunks.length} signatures (max 1,000 each)`)
            : ""),
        },
        {
          label: t(lang, "txCost"),
          value: `${fmtGold(amount)} ${t(lang, "txGoldUnit")}`,
          color: "#ffcd75",
        },
        {
          label: t(lang, "txBalanceAfter"),
          value: `${fmtGold(bankBalance - amount)} ${t(lang, "txGoldUnit")}`,
        },
        {
          label: t(lang, "txPendingAfter"),
          value: `${fmtGold(pending - amount)} ${t(lang, "txGoldUnit")}`,
        },
      ],
    });
    if (!ok) {
      setBurnBusy(null);
      return;
    }
    let settled = 0;
    try {
      for (const chunk of chunks) {
        const refId = typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now().toString(16)}${Math.floor(Math.random() * 0xffffffff).toString(16)}`;
        const hash = await burnGoldOnChain(kind, chunk, walletAddress, {
          refId,
        });
        await waitForReceipt(hash);
        const serverEconomy = await verifyEconomyTx(hash).catch(() => null);
        settled = Math.round((settled + chunk) * 100) / 100;
        // La cola local incluye la del servidor (v0.183): lo
        // quemado sale entero de la cola local, trozo a trozo.
        onBurned(kind, chunk, serverEconomy);
      }
      setBurnMsg(t(lang, "econBurnDone", { n: fmtGold(settled) }));
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (settled > 0.000001) {
        // Parcial (tope diario del Banco o rechazo en un
        // trozo): lo ya liquidado queda hecho; el resto,
        // mañana. Con BankV7 el tope diario es 10.000.
        setBurnMsg(t(lang, "econBurnPartial", {
          n: fmtGold(settled),
          left: fmtGold(pending - settled),
          cap: fmtGoldAmount(spendDailyCapGold(), lang),
        }));
      } else {
        setBurnMsg(
          message.startsWith("signing_rejected")
            ? t(lang, "buyGoldSigningRejected")
            : clearErrorText(lang, e),
        );
      }
    } finally {
      setBurnBusy(null);
      void loadChain();
    }
  };
  // Vender desde el saldo único del Banco (v0.232): si pide
  // más que el saldo, la cantidad se ajusta al máximo y se
  // avisa; cotización 0 o ilegible nunca sin explicación.
  const walletGgold = chain ? chain.bankBalance : null;
  // Nivel mínimo para vender oro GANADO (v0.315, orden del
  // usuario): el oro comprado se vende a cualquier nivel. Lo
  // comprado vendible es lo comprado en paquetes del Banco
  // menos lo ya vendido, capado por el saldo real (el gasto
  // en juego consume primero el oro inicial/ganado).
  const sellPlayerLevel = playerLevel(game);
  const sellEarnedLocked = sellPlayerLevel < SELL_GOLD_MIN_PLAYER_LEVEL;
  const purchasedSellable = economy
    ? Math.max(0, economy.bankPurchasedGold - economy.soldOnChain)
    : null;
  const sellCap = sellEarnedLocked
    ? (purchasedSellable === null
        ? null
        : walletGgold === null
          ? purchasedSellable
          : Math.min(purchasedSellable, walletGgold))
    : walletGgold;
  const requestedSellAmount = Math.min(
    Math.max(0, Number(sellAmount.replace(",", ".")) || 0),
    240,
  );
  const sellGoldAmount = sellCap === null
    ? (sellEarnedLocked ? 0 : requestedSellAmount)
    : Math.min(requestedSellAmount, sellCap);
  const sellOverWallet = walletGgold !== null &&
    requestedSellAmount > walletGgold + 0.000001;
  const sellOverPurchased = sellEarnedLocked && sellCap !== null &&
    requestedSellAmount > sellCap + 0.000001 && !sellOverWallet;
  const sellQuoteZero = sellQuote !== null && sellGoldAmount > 0 &&
    !(sellQuote.gross > 0);
  useEffect(() => {
    if (!(sellGoldAmount > 0)) {
      setSellQuote(null);
      setSellQuoteError(false);
      return;
    }
    let alive = true;
    setSellQuoteError(false);
    // Desglose exacto de cadena (quoteSellDetailed del
    // Banco) sobre la cantidad ajustada al saldo, con
    // debounce (v0.312): teclear la cantidad ya no dispara
    // un RPC por tecla. Antes de firmar se re-cotiza fresco.
    const timer = window.setTimeout(() => {
      (sellCurrency === "usdc"
        ? quoteSellDetailedUsdcGold(sellGoldAmount).then((q) => ({
            gross: q.grossUsdc, fee: q.feeUsdc, net: q.netUsdc,
          }))
        : quoteSellDetailedGold(sellGoldAmount).then((q) => ({
            gross: q.grossEth, fee: q.feeEth, net: q.netEth,
          })))
        .then((quote) => { if (alive) setSellQuote(quote); })
        .catch(() => {
          if (alive) {
            setSellQuote(null);
            setSellQuoteError(true);
          }
        });
    }, 350);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [sellGoldAmount, sellCurrency]);
  // Desglose de retiro V6 (v0.208, Banco abierto sobre el
  // token nuevo): bruto acotado por respaldo real pro-rata,
  // comisión 30% a tesorería y neto 70%, leídos exactos de
  // quoteSellDetailed en la cadena.
  const withdrawPaused = GOLD_PURCHASE_CONFIG.bankWithdrawPausedUntilV6;
  const withdrawBreakdown = (
    quote: { gross: number; fee: number; net: number } | null,
  ) => quote;
  const sellUnit = sellCurrency === "usdc" ? "USDC" : "ETH";
  const fmtSellAmount = (n: number) => sellCurrency === "usdc"
    ? fmtUsdcAmount(n, lang) : fmtEthAmount(n, lang);
  const onSell = async () => {
    if (withdrawPaused) return;
    if (sellEarnedLocked && !(sellGoldAmount > 0)) {
      setBurnMsg(t(lang, "econSellLevelLocked", {
        req: SELL_GOLD_MIN_PLAYER_LEVEL, level: sellPlayerLevel,
        n: fmtGold(sellCap ?? 0),
      }));
      return;
    }
    if (!walletAddress || sellBusy || !(sellGoldAmount > 0)) return;
    const amount = sellGoldAmount;
    if (amount <= 0.000001) {
      setBurnMsg(t(lang, "econSellNoGgold", {
        game: fmtGold(displayGold(game)),
      }));
      return;
    }
    // Ventana emergente centrada (v0.186) con cotización
    // exacta fresca antes de firmar la venta. Cotización 0 o
    // ilegible: se explica y no se abre la confirmación
    // (v0.222, nunca un 0 sin explicación).
    let quote = sellQuote;
    try {
      quote = sellCurrency === "usdc"
        ? await quoteSellDetailedUsdcGold(amount).then((q) => ({
            gross: q.grossUsdc, fee: q.feeUsdc, net: q.netUsdc,
          }))
        : await quoteSellDetailedGold(amount).then((q) => ({
            gross: q.grossEth, fee: q.feeEth, net: q.netEth,
          }));
      setSellQuote(quote);
      setSellQuoteError(false);
    } catch {
      setSellQuoteError(true);
      setBurnMsg(t(lang, "econSellQuoteUnavailable"));
      return;
    }
    if (!quote || !(quote.gross > 0)) {
      setBurnMsg(t(lang, "econSellQuoteZero"));
      return;
    }
    const ok = await onRequestTxConfirm({
      title: t(lang, "txSellTitle", { n: fmtGold(amount) }),
      confirmColor: "#f2b83b",
      lines: [
        {
          label: t(lang, "txWhatSign"),
          value: t(lang, sellCurrency === "usdc"
            ? "txSellSignLineUsdc" : "txSellSignLine",
            { n: fmtGold(amount) }),
        },
        {
          label: t(lang, "txCost"),
          value: `${fmtGold(amount)} ${t(lang, "txGoldUnit")}`,
          color: "#ffcd75",
        },
        ...(() => {
          const breakdown = withdrawBreakdown(quote);
          return breakdown
            ? [
                {
                  label: t(lang, "withdrawGross"),
                  value: `${fmtSellAmount(breakdown.gross)} ${sellUnit}`,
                },
                {
                  label: t(lang, "withdrawFee"),
                  value: `${fmtSellAmount(breakdown.fee)} ${sellUnit}`,
                  color: "#ff8fa3",
                },
                {
                  label: t(lang, "withdrawNet"),
                  value: `${fmtSellAmount(breakdown.net)} ${sellUnit}`,
                  color: "#a7f070",
                },
              ]
            : [];
        })(),
        {
          label: t(lang, "txBalanceAfter"),
          value: `${fmtGold(Math.max(0, displayGold(game) - amount))} ${t(lang, "txGoldUnit")}`,
        },
      ],
    });
    if (!ok) return;
    setSellBusy(true);
    setBurnMsg(null);
    try {
      const sold = sellCurrency === "usdc"
        ? await sellGoldUsdcOnChain(amount, quote.net).then((r) => ({
            hash: r.hash, out: r.usdcOut,
          }))
        : await sellGoldOnChain(amount, walletAddress, quote.net).then((r) => ({
            hash: r.hash, out: r.ethOut,
          }));
      await waitForReceipt(sold.hash);
      const serverEconomy = await verifyEconomyTx(sold.hash)
        .catch(() => null);
      onSold(amount, serverEconomy);
      setBurnMsg(sellCurrency === "usdc"
        ? t(lang, "econSellDoneUsdc", {
            n: fmtGold(amount), usdc: fmtUsdcAmount(sold.out, lang),
          })
        : t(lang, "econSellDone", {
            n: fmtGold(amount), eth: fmtEthAmount(sold.out, lang),
          }));
      void loadChain();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setBurnMsg(
        message.startsWith("signing_rejected")
          ? t(lang, "buyGoldSigningRejected")
          : clearErrorText(lang, e),
      );
    } finally {
      setSellBusy(false);
    }
  };
  const migrationClaimable = chain
    ? Math.max(0, chain.bankMigrationRemaining)
    : 0;
  const walletGgoldMigratable = chain
    ? Math.max(0, chain.walletGgold)
    : 0;
  const onClaimMigration = async () => {
    if (!walletAddress || claimBusy || migrationClaimable <= 0.000001) return;
    const ok = await onRequestTxConfirm({
      title: t(lang, "txClaimTitle"),
      lines: [
        {
          label: t(lang, "txWhatSign"),
          value: t(lang, "txClaimSignLine", {
            n: fmtGold(migrationClaimable),
          }),
        },
        {
          label: t(lang, "txReceive"),
          value: `${fmtGold(migrationClaimable)} ${t(lang, "txGoldUnit")}`,
          color: "#a7f070",
        },
        {
          label: t(lang, "txBalanceAfter"),
          value: `${fmtGold(displayGold(game) + migrationClaimable)} ${t(lang, "txGoldUnit")}`,
        },
      ],
    });
    if (!ok) return;
    setClaimBusy(true);
    setBurnMsg(null);
    try {
      // claimMigration acredita el oro en juego registrado
      // (p. ej. 16) al saldo único, una sola vez (v0.232).
      const hash = await claimMigrationOnChain(migrationClaimable, walletAddress);
      await waitForReceipt(hash);
      const serverEconomy = await verifyEconomyTx(hash).catch(() => null);
      if (serverEconomy) onSold(0, serverEconomy);
      setBurnMsg(t(lang, "econClaimMigrationDone", {
        n: fmtGold(migrationClaimable),
      }));
      void loadChain();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setBurnMsg(
        message.startsWith("signing_rejected")
          ? t(lang, "buyGoldSigningRejected")
          : clearErrorText(lang, e),
      );
    } finally {
      setClaimBusy(false);
    }
  };
  const onMigrateWalletGold = async () => {
    if (!walletAddress || claimBusy || walletGgoldMigratable <= 0.000001)
      return;
    const amount = walletGgoldMigratable;
    const ok = await onRequestTxConfirm({
      title: t(lang, "txMigrateTitle"),
      lines: [
        {
          label: t(lang, "txWhatSign"),
          value: t(lang, "txMigrateSignLine", { n: fmtGold(amount) }),
        },
        {
          label: t(lang, "txReceive"),
          value: `${fmtGold(amount)} ${t(lang, "txGoldUnit")}`,
          color: "#a7f070",
        },
        {
          label: t(lang, "txBalanceAfter"),
          value: `${fmtGold(displayGold(game) + amount)} ${t(lang, "txGoldUnit")}`,
        },
      ],
    });
    if (!ok) return;
    setClaimBusy(true);
    setBurnMsg(null);
    try {
      const hash = await migrateWalletGoldOnChain(amount, walletAddress);
      await waitForReceipt(hash);
      const serverEconomy = await verifyEconomyTx(hash).catch(() => null);
      if (serverEconomy) onSold(0, serverEconomy);
      setBurnMsg(t(lang, "bankMigrateWalletDone", {
        n: fmtGold(amount),
      }));
      void loadChain();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setBurnMsg(
        message.startsWith("signing_rejected")
          ? t(lang, "buyGoldSigningRejected")
          : clearErrorText(lang, e),
      );
    } finally {
      setClaimBusy(false);
    }
  };
  const btn =
    "px-btn font-pixel flex-1 px-2 py-2.5 text-[8px] leading-4 text-[#100c26]";
  // Banco (v0.196): sin panel de economía ni información
  // innecesaria. En Depositar solo aparece el reclamo si hay
  // oro pendiente de reclamar; en Retirar, la cantidad, lo
  // que recibes y la quema pendiente antigua si existe.
  if (mode === "deposit") {
    // /migration siempre visible en Depositar (v0.336).
    return (
      <div className="mt-3">
        <a href="/migration"
          className="px-btn font-pixel mt-3 block bg-[#2b7fd4] px-3 py-2.5 text-center text-[9px] text-white">
          {pxText(lang === "en" ? "MIGRATION STATUS" : "ESTADO DE MIGRACIÓN")}
        </a>
        {(migrationClaimable > 0.000001 ||
          walletGgoldMigratable > 0.000001) && (
          <div className="flex flex-wrap gap-2">
            {migrationClaimable > 0.000001 && (
              <button
                type="button"
                className={`${btn} bg-[#38b764]`}
                disabled={!walletAddress || claimBusy}
                aria-label={t(lang, "econClaimMigrationBtn", { n: fmtGold(migrationClaimable) })}
                onClick={() => void onClaimMigration()}
              >
                {pxText(t(lang, "econClaimMigrationBtn", { n: fmtGold(migrationClaimable) }))}
              </button>
            )}
            {walletGgoldMigratable > 0.000001 && (
              <button
                type="button"
                className={`${btn} bg-[#5ce1ff]`}
                disabled={!walletAddress || claimBusy}
                aria-label={t(lang, "bankMigrateWalletBtn", { n: fmtGold(walletGgoldMigratable) })}
                onClick={() => void onMigrateWalletGold()}
              >
                {pxText(t(lang, "bankMigrateWalletBtn", { n: fmtGold(walletGgoldMigratable) }))}
              </button>
            )}
          </div>
        )}
        {burnMsg && (
          <p className="mt-1.5 text-lg leading-5 text-[#a7f070]" role="status">
            {burnMsg}
          </p>
        )}
      </div>
    );
  }
  return (
    <div>
      {withdrawPaused && (
        <div className="mt-1 border-[3px] border-black bg-[#3d2c14] px-3 py-2.5" role="status">
          <p className="font-pixel text-[9px] leading-4 text-[#ffcd75]">
            {pxText(t(lang, "bankPausedTitle"))}
          </p>
          <p className="mt-1 text-lg leading-5 text-[#e6defc]">
            {t(lang, "bankWithdrawPaused")}
          </p>
        </div>
      )}
      <div className="mt-1.5 grid grid-cols-2 gap-2" role="group"
        aria-label={t(lang, "bankTabWithdraw")}>
        <button type="button" aria-pressed={sellCurrency === "eth"}
          aria-label={t(lang, "sellForEth")}
          onClick={() => setSellCurrency("eth")}
          className="px-btn font-pixel px-2 py-2.5 text-[8px] leading-4"
          style={{
            backgroundColor: sellCurrency === "eth" ? "#f2b83b" : "#3b2d7a",
            color: sellCurrency === "eth" ? "#100c26" : "#cdbcf5",
          }}>
          {pxText(t(lang, "sellForEth"))}
        </button>
        <button type="button" aria-pressed={sellCurrency === "usdc"}
          aria-label={bankUsdcActive()
            ? t(lang, "sellForUsdc") : t(lang, "usdcSoon")}
          disabled={!bankUsdcActive()}
          onClick={() => setSellCurrency("usdc")}
          className="px-btn font-pixel px-2 py-2.5 text-[8px] leading-4"
          style={{
            backgroundColor: sellCurrency === "usdc" ? "#2b7fd4" : "#3b2d7a",
            color: sellCurrency === "usdc" ? "#ffffff" : "#cdbcf5",
          }}>
          {pxText(bankUsdcActive()
            ? t(lang, "sellForUsdc") : t(lang, "usdcSoon"))}
        </button>
      </div>
      {purchasesUsdcOnly() && (
        <p className="mt-1 text-lg leading-5 text-[#ffcd75]" role="status">
          {lang === "es"
            ? "Compras solo en USDC por ahora; ETH desactivado."
            : "Purchases in USDC only for now; ETH disabled."}
        </p>
      )}
      {!bankUsdcActive() && (
        <p className="mt-1 text-lg leading-5 text-[#a8b8e8]">
          {t(lang, "usdcSoonLine")}
        </p>
      )}
      {sellEarnedLocked && (
        <p className="mt-1 border-[3px] border-black bg-[#3d2c14] px-3 py-2 text-lg leading-5 text-[#ffcd75]" role="alert">
          {t(lang, "econSellLevelLocked", {
            req: SELL_GOLD_MIN_PLAYER_LEVEL, level: sellPlayerLevel,
            n: fmtGold(sellCap ?? 0),
          })}
        </p>
      )}
      {sellOverPurchased && (
        <p className="mt-1 border-[3px] border-black bg-[#3d2c14] px-3 py-2 text-lg leading-5 text-[#ffcd75]" role="alert">
          {t(lang, "econSellOverPurchased", { n: fmtGold(sellCap ?? 0) })}
        </p>
      )}
      {sellOverWallet && walletGgold !== null && (
        <p className="mt-1 border-[3px] border-black bg-[#3d2c14] px-3 py-2 text-lg leading-5 text-[#ffcd75]" role="alert">
          {t(lang, "econSellOverWallet", { n: fmtGold(walletGgold) })}
        </p>
      )}
      {walletGgold !== null && walletGgold <= 0.000001 && (
        <p className="mt-1 text-lg leading-5 text-[#ffb3ba]" role="status">
          {t(lang, "econSellNoGgold", { game: fmtGold(displayGold(game)) })}
        </p>
      )}
      {sellGoldAmount > 0 && sellQuote === null && !sellQuoteError && (
        <p className="font-pixel px-blink mt-1.5 text-[9px] leading-4 text-[#5ce1ff]" role="status">
          {pxText(t(lang, "econChainLoading"))}
        </p>
      )}
      {sellQuoteZero && (
        <p className="mt-1.5 border-[3px] border-black bg-[#3d1420] px-3 py-2 text-lg leading-5 text-[#ffb3ba]" role="alert">
          {t(lang, "econSellQuoteZero")}
        </p>
      )}
      {sellGoldAmount > 0 && sellQuote === null && sellQuoteError && (
        <p className="mt-1.5 border-[3px] border-black bg-[#3d1420] px-3 py-2 text-lg leading-5 text-[#ffb3ba]" role="alert">
          {t(lang, "econSellQuoteUnavailable")}
        </p>
      )}
      {sellQuote !== null && !sellQuoteZero && sellGoldAmount > 0 && (() => {
        const breakdown = withdrawBreakdown(sellQuote);
        return breakdown ? (
          <div className="mt-1.5 border-2 border-black bg-[#100c26] px-3 py-2 text-lg leading-6">
            <p className="flex justify-between gap-3 text-[#e6defc]">
              <span>{t(lang, "withdrawGross")}</span>
              <span>{fmtSellAmount(breakdown.gross)} {sellUnit}</span>
            </p>
            <p className="flex justify-between gap-3 text-[#ff8fa3]">
              <span>{t(lang, "withdrawFee")}</span>
              <span>-{fmtSellAmount(breakdown.fee)} {sellUnit}</span>
            </p>
            <p className="flex justify-between gap-3 font-bold text-[#a7f070]">
              <span>{t(lang, "withdrawNet")}</span>
              <span>{fmtSellAmount(breakdown.net)} {sellUnit}</span>
            </p>
          </div>
        ) : null;
      })()}
      <div className="mt-1.5 flex flex-wrap items-stretch gap-2">
        <input
          type="number"
          inputMode="decimal"
          min="0"
          max={sellCap === null ? 240 : Math.min(240, sellCap)}
          step="1"
          value={sellAmount}
          onChange={(e) => setSellAmount(e.target.value)}
          onBlur={() => {
            // Ajuste visible al máximo vendible (v0.222/v0.315).
            if (sellOverWallet || sellOverPurchased) {
              setSellAmount(String(Math.round(sellGoldAmount * 100) / 100));
            }
          }}
          aria-label={t(lang, "econSellAmountAria")}
          className="font-pixel w-24 border-[3px] border-black bg-[#100c26] px-2 py-2 text-center text-[10px] text-[#ffcd75]"
        />
        <button
          type="button"
          className="px-btn font-pixel bg-[#4a5fc9] px-2 py-2.5 text-[8px] leading-4 text-white"
          disabled={sellCap === null || sellCap <= 0.000001}
          aria-label={t(lang, "bankMaxBtn")}
          onClick={() => {
            if (sellCap !== null) {
              setSellAmount(String(Math.min(240, Math.round(sellCap * 100) / 100)));
            }
          }}
        >
          {pxText(t(lang, "bankMaxBtn"))}
        </button>
        <button
          type="button"
          className={`${btn} bg-[#f2b83b]`}
          disabled={withdrawPaused || !walletAddress || sellBusy || !(sellGoldAmount > 0) || sellQuoteZero || sellQuoteError || sellQuote === null}
          aria-label={t(lang, "econSellBtn", { n: fmtGold(sellGoldAmount) })}
          onClick={() => void onSell()}
        >
          {pxText(t(lang, "econSellBtn", { n: fmtGold(sellGoldAmount) }))}
        </button>
      </div>
      {(pendingBurnItem > 0.000001 || pendingBurnUpgrade > 0.000001) && (
        <>
          <p className="mt-3 text-lg leading-5 text-[#cdbcf5]">
            {t(lang, "econPendingBurn", {
              item: fmtGold(pendingBurnItem),
              upgrade: fmtGold(pendingBurnUpgrade),
            })}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {pendingBurnItem > 0.000001 && (
              <button
                type="button"
                className={`${btn} bg-[#e04a5a]`}
                disabled={!walletAddress || burnBusy !== null}
                aria-label={t(lang, "econBurnItemBtn", { n: fmtGold(pendingBurnItem) })}
                onClick={() => void onBurn("item")}
              >
                {pxText(t(lang, "econBurnItemBtn", { n: fmtGold(pendingBurnItem) }))}
              </button>
            )}
            {pendingBurnUpgrade > 0.000001 && (
              <button
                type="button"
                className={`${btn} bg-[#e04a5a]`}
                disabled={!walletAddress || burnBusy !== null}
                aria-label={t(lang, "econBurnUpgradeBtn", { n: fmtGold(pendingBurnUpgrade) })}
                onClick={() => void onBurn("upgrade")}
              >
                {pxText(t(lang, "econBurnUpgradeBtn", { n: fmtGold(pendingBurnUpgrade) }))}
              </button>
            )}
          </div>
        </>
      )}
      {chainError && (
        <p className="mt-2 text-lg leading-5 text-[#ffb3ba]" role="alert">
          {t(lang, "econChainError", { error: chainError })}
        </p>
      )}
      {burnMsg && (
        <p className="mt-1.5 text-lg leading-5 text-[#a7f070]" role="status">
          {burnMsg}
        </p>
      )}
    </div>
  );
}

// Historial del Banco activo (v0.232): 10 transacciones
// por página. Compra, venta, gasto, consumo, ganancia,
// fundición y migración reales de la cadena (Banco + legacy
// V7/V6/V5) fusionados con las compras antiguas del
// servidor, sin duplicar por hash.
function BankHistory({
  lang, walletAddress, purchases, movements, ledger, game,
  historyError, historyBusy,
}: {
  lang: Lang;
  walletAddress: string;
  purchases: GoldPurchase[] | null;
  movements: GoldMovement[];
  ledger: PurchaseLedgerEntry[];
  game: GameState;
  historyError: string | null;
  historyBusy: boolean;
}) {
  const [chainTxs, setChainTxs] = useState<BankTransaction[] | null>(null);
  const [chainError, setChainError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  useEffect(() => {
    if (!walletAddress) {
      setChainTxs([]);
      return;
    }
    let alive = true;
    setChainTxs(null);
    setChainError(null);
    // v0.505: pintado progresivo (caché al instante y
    // tramos recientes primero); no esperar el escaneo
    // completo de las economías legacy.
    let gotPartial = false;
    fetchBankTransactions(walletAddress, (txs) => {
      gotPartial = true;
      if (alive) setChainTxs(txs);
    })
      .then((txs) => { if (alive) setChainTxs(txs); })
      .catch((e) => {
        if (alive) {
          // Con filas ya pintadas (caché/parcial) se quedan:
          // el error solo avisa, no borra el historial.
          if (!gotPartial) setChainTxs([]);
          setChainError(clearErrorText(lang, e));
        }
      });
    return () => { alive = false; };
  }, [walletAddress]);
  const fmtGold = (n: number) =>
    (Math.round(Math.max(0, n) * 100) / 100).toLocaleString(
      lang === "es" ? "es-ES" : "en-US",
      { maximumFractionDigits: 2 },
    );
  const chainHashes = new Set(
    (chainTxs ?? []).map((tx) => tx.txHash.toLowerCase()),
  );
  const legacy: BankTransaction[] = (purchases ?? [])
    .filter((purchase) => !chainHashes.has(purchase.txHash.toLowerCase()))
    .map((purchase) => ({
      kind: "compra" as const,
      gold: purchase.gold,
      eth: purchase.eth > 0 ? purchase.eth : null,
      usdc: purchase.usdc > 0 ? purchase.usdc : null,
      txHash: purchase.txHash,
      at: purchase.verifiedAt,
      blockNumber: 0,
      logIndex: 0,
    }));
  // Diario de oro (v0.350): cada gasto/ganancia ya quedó
  // registrado al momento con su concepto. Las filas de
  // cadena y los movimientos del servidor que ese diario ya
  // cubre no se repiten; si una tx en cadena coincide con
  // una entrada, su hash se adjunta a esa fila.
  type HistoryRow = BankTransaction & {
    labelKey?: string;
    label?: string;
    signed?: number;
    journalId?: number;
    subjectId?: string;
  };
  const journal = [...(game.goldJournal ?? [])]
    .sort((a, b) => b.at - a.at);
  const journalRows: HistoryRow[] = journal.map((e) => ({
    kind: e.amount > 0
      ? "ganancia" as const
      : e.concept === "upkeep" || e.concept === "steal"
        ? "consumo" as const
        : e.concept === "build" || e.concept === "upgrade"
          ? "gasto_mejora" as const
          : e.concept === "item" || e.concept === "tradeItem"
            ? "gasto_item" as const
            : "gasto_otro" as const,
    gold: Math.abs(e.amount),
    signed: e.amount,
    eth: null,
    txHash: "",
    at: e.at,
    blockNumber: 0,
    logIndex: 0,
    label: goldConceptLabel(lang, e.concept, e.detail),
    journalId: e.id,
  }));
  const coverage = journal.map((e) => ({
    entry: e,
    left: Math.abs(e.amount),
    row: journalRows.find((r) => r.journalId === e.id),
  }));
  const EARNED_CONCEPTS = new Set([
    "earned", "earnedBefore", "treasury", "loot", "recovered",
    "objective", "mission", "socialGold",
  ]);
  const compatible = (
    concept: string,
    amount: number,
    externalKind: string,
  ): boolean => {
    if (externalKind === "earned" || externalKind === "ganancia")
      return amount > 0 && EARNED_CONCEPTS.has(concept);
    if (externalKind === "start")
      return amount > 0 && concept === "start";
    if (externalKind === "fundicion")
      return amount > 0 && concept === "smeltery";
    if (amount >= 0) return false;
    if (externalKind === "upkeep" || externalKind === "consumo")
      return concept === "upkeep" || concept === "steal" ||
        concept === "spendBefore";
    if (externalKind === "steal")
      return concept === "steal" || concept === "spendBefore";
    if (externalKind === "spend_upgrade" || externalKind === "gasto_mejora")
      return concept === "build" || concept === "upgrade" ||
        concept === "spendBefore" || concept === "upkeep";
    if (externalKind === "spend_item" || externalKind === "gasto_item" ||
        externalKind === "gasto_premium" || externalKind === "gasto_otro" ||
        externalKind === "spend_other")
      return !["build", "upgrade", "upkeep"].includes(concept);
    return false;
  };
  const coverExternal = (
    externalKind: string,
    amount: number,
    at: number,
    txHash: string,
  ): number => {
    let need = Math.abs(amount);
    if (!(need > 0)) return 0;
    for (const c of coverage) {
      if (need <= 0.001) break;
      if (c.left <= 0.001) continue;
      if (!compatible(c.entry.concept, c.entry.amount, externalKind))
        continue;
      // La entrada del diario nace al gastar/ganar; la
      // liquidación (cadena o servidor) puede llegar días
      // después, y la quema en cadena minutos antes.
      if (c.entry.at > at + 2 * 86_400_000) continue;
      if (c.entry.at < at - 14 * 86_400_000) continue;
      const take = Math.min(need, c.left);
      c.left = Math.round((c.left - take) * 10000) / 10000;
      need = Math.round((need - take) * 10000) / 10000;
      if (txHash && c.row && !c.row.txHash &&
          Math.abs(Math.abs(c.entry.amount) - Math.abs(amount)) <= 0.011)
        c.row.txHash = txHash;
    }
    return Math.max(0, need);
  };
  // Nombre legible desde el subjectId guardado en BD
  // (v0.484): el ID no se muestra, solo qué fue.
  const subjectLabel = (l: Lang, subjectId: string): string => {
    const es = l === "es";
    const parts = subjectId.split(":");
    const head = parts[0] ?? "";
    const roomLabel = (type: string) =>
      type in ROOMS ? roomName(l, type as RoomType) : type;
    if (head === "upgrade")
      return `${es ? "Mejorar" : "Upgrade"} ${roomLabel(parts[1] ?? "")} NV${(parts[2] ?? "").split("-")[1] ?? ""}`.trim();
    if (head === "build")
      return `${es ? "Construir" : "Build"} ${roomLabel(parts[1] ?? "")}`;
    if (head === "floor_break")
      return `${es ? "Romper piso" : "Break floor"} ${parts[1] ?? ""}`;
    if (head === "accelerate_dig")
      return es ? "Acelerar excavación" : "Speed up digging";
    if (head === "item")
      return shopName(l, parts[1] ?? "");
    const service = parts[1] ?? "";
    const services: Record<string, [string, string]> = {
      reroll_missions: ["Renovar misiones", "Reroll missions"],
      rerollCandidates: ["Nuevos candidatos", "New candidates"],
      revive: ["Revivir orco", "Revive orc"],
      finish_train: ["Terminar entrenamiento", "Finish training"],
      templeBlessing: ["Bendición del templo", "Temple blessing"],
      renamePlayer: ["Cambiar nombre", "Rename"],
    };
    const known = services[service];
    if (known) return es ? known[0] : known[1];
    return es ? "Gasto de oro" : "Gold spend";
  };
  // Libro de compras/ventas con ID exacto (v0.483): qué
  // ítem o mejora fue, guardado en BD. Cubre su fila del
  // diario para no duplicar el mismo gasto.
  const ledgerRows: HistoryRow[] = [];
  const ledgerCoveredJournal = new Set<number>();
  for (const e of [...ledger].sort((a, b) => b.at - a.at)) {
    const sell = e.kind === "trade_sell";
    const signed = sell ? e.amount : -e.amount;
    const beforeLeft = coverage.map((c) => c.left);
    coverExternal(
      e.subjectId.startsWith("upgrade:") || e.subjectId.startsWith("build:")
        ? "spend_upgrade" : "spend_item",
      signed, e.at, e.txHash ?? "");
    coverage.forEach((c, i) => {
      if (c.left < (beforeLeft[i] ?? 0) - 0.001)
        ledgerCoveredJournal.add(c.entry.id);
    });
    // v0.484: el ID exacto queda en BD, nunca en pantalla;
    // la fila muestra el nombre legible de lo comprado.
    const label = e.itemId
      ? `${shopName(lang, e.itemId)}${e.qty > 1 ? ` x${e.qty}` : ""}`
      : subjectLabel(lang, e.subjectId);
    ledgerRows.push({
      kind: sell ? "ganancia" as const
        : e.subjectId.startsWith("upgrade:") || e.subjectId.startsWith("build:")
          ? "gasto_mejora" as const : "gasto_item" as const,
      gold: Math.abs(e.amount), signed, eth: null,
      txHash: e.txHash ?? "", at: e.at, blockNumber: 0, logIndex: 0,
      label, subjectId: e.subjectId,
    });
  }
  // Movimientos fuera de cadena (v0.313) no cubiertos por el
  // diario: oro inicial y liquidaciones anteriores a v0.350.
  const movementRows: HistoryRow[] = [];
  for (const m of [...movements].sort((a, b) => b.at - a.at)) {
    const left = coverExternal(m.kind, m.amount, m.at, "");
    if (left <= 0.001) continue;
    const signed = m.amount < 0 ? -left : left;
    movementRows.push({
      kind: m.kind === "earned" || m.kind === "start"
        ? "ganancia" as const
        : m.kind === "upkeep" || m.kind === "steal"
          ? "consumo" as const
          : m.kind === "spend_item"
            ? "gasto_item" as const
            : m.kind === "spend_upgrade"
              ? "gasto_mejora" as const
              : "gasto_otro" as const,
      gold: left,
      signed,
      eth: null,
      txHash: "",
      at: m.at,
      blockNumber: 0,
      logIndex: 0,
      labelKey: m.kind === "start"
        ? "bankTxStart"
        : m.kind === "earned"
          ? "bankTxGanancia"
          : m.kind === "upkeep"
            ? "bankTxUpkeep"
            : m.kind === "steal"
              ? "bankTxSteal"
              : undefined,
    });
  }
  const chainRows: HistoryRow[] = [];
  for (const tx of [...(chainTxs ?? [])].sort((a, b) => b.at - a.at)) {
    const signedAmount = tx.kind === "compra" || tx.kind === "migracion" ||
        tx.kind === "fundicion" || tx.kind === "ganancia"
      ? tx.gold : -tx.gold;
    const left = coverExternal(tx.kind, signedAmount, tx.at, tx.txHash);
    if (left <= 0.001) continue;
    chainRows.push({
      ...tx,
      gold: left,
      signed: signedAmount < 0 ? -left : left,
    });
  }
  const all: HistoryRow[] = [
    ...ledgerRows,
    ...journalRows.filter((r) =>
      r.journalId === undefined || !ledgerCoveredJournal.has(r.journalId)),
    ...chainRows, ...legacy, ...movementRows,
  ].sort(
    (a, b) => b.at - a.at || b.blockNumber - a.blockNumber,
  );
  const PAGE_SIZE = 10;
  const pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
  const safePage = Math.min(page, pages - 1);
  const rows = all.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const kindLabel = (kind: BankTransaction["kind"]) =>
    t(lang, kind === "compra"
      ? "bankTxCompra"
      : kind === "retiro"
        ? "bankTxRetiro"
          : kind === "migracion"
            ? "bankTxMigracion"
            : kind === "fundicion"
              ? "bankTxFundicion"
              : kind === "ganancia"
                ? "bankTxGanancia"
                : kind === "consumo"
                  ? "bankTxConsumo"
                  : kind === "gasto_premium"
                    ? "bankTxGastoPremium"
            : kind === "gasto_item"
          ? "bankTxGastoItem"
          : kind === "gasto_mejora"
            ? "bankTxGastoMejora"
            : "bankTxGastoOtro");
  const kindColor = (kind: BankTransaction["kind"]) =>
    kind === "compra" || kind === "migracion" || kind === "fundicion" ||
      kind === "ganancia"
      ? "#a7f070"
      : kind === "retiro"
        ? "#5ce1ff"
        : "#ff8fa3";
  const loading = chainTxs === null || (purchases === null && historyBusy);
  return (
    <div>
      {loading ? (
        <p className="font-pixel px-blink mt-2 text-[9px] leading-4 text-[#5ce1ff]" role="status">
          {pxText(t(lang, "bankHistoryLoading"))}
        </p>
      ) : all.length === 0 ? (
        <p className="mt-1 text-lg leading-5 text-[#cdbcf5]">
          {chainError || historyError
            ? t(lang, "bankHistoryError", {
                error: chainError ?? historyError ?? "",
              })
            : t(lang, "bankHistoryEmpty")}
        </p>
      ) : (
        <>
          <ul className="mt-1.5 space-y-1.5">
            {rows.map((tx) => (
              <li
                key={`${tx.journalId ?? ""}-${tx.txHash}-${tx.kind}-${tx.logIndex}-${tx.at}-${tx.labelKey ?? tx.label ?? ""}`}
                className="border-2 border-black bg-[#100c26] px-2.5 py-1.5 text-lg leading-5 text-[#e6defc]"
              >
                <div className="flex items-center gap-2">
                  <span className="font-pixel shrink-0 text-[8px] leading-4" style={{ color: kindColor(tx.kind) }}>
                    {pxText((tx.label ?? (tx.labelKey
                      ? t(lang, tx.labelKey as Parameters<typeof t>[1])
                      : kindLabel(tx.kind))).toUpperCase())}
                  </span>
                  {tx.at > 0 && (
                    <span className="shrink-0 text-[#cdbcf5]">
                      {new Date(tx.at).toLocaleDateString(
                        lang === "es" ? "es-ES" : "en-US",
                        { day: "numeric", month: "short", year: "numeric" },
                      )}
                    </span>
                  )}
                  {tx.txHash ? (
                  <a
                    href={explorerTxUrl(tx.txHash)}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={t(lang, "buyGoldTxAria", {
                      hash: shortAddress(tx.txHash),
                    })}
                    className="ml-auto shrink-0 text-[#5ce1ff] underline"
                  >
                    {shortAddress(tx.txHash)}
                  </a>
                  ) : null}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2">
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <PxIcon name="oro" size={16} />
                    {t(lang, "bankGoldLine", {
                      gold: `${tx.signed !== undefined
                        ? tx.signed < 0 ? "-" : "+"
                        : tx.kind === "compra" || tx.kind === "migracion" ||
                            tx.kind === "fundicion" || tx.kind === "ganancia"
                          ? "+" : "-"}${fmtGold(tx.gold)}`,
                    })}
                  </span>
                  {tx.eth !== null && (
                    <span className="whitespace-nowrap text-[#cdbcf5]">
                      · {t(lang, "bankEthLine", {
                        eth: fmtEthAmount(tx.eth, lang),
                      })}
                    </span>
                  )}
                  {typeof tx.usdc === "number" && (
                    <span className="whitespace-nowrap text-[#cdbcf5]">
                      · {t(lang, "bankUsdcLine", {
                        usdc: fmtUsdcAmount(tx.usdc, lang),
                      })}
                    </span>
                  )}
                  {tx.kind === "retiro" &&
                    typeof tx.feeUsdc === "number" &&
                    typeof tx.grossUsdc === "number" && (
                      <span className="whitespace-nowrap text-[#ff8fa3]">
                        · {t(lang, "withdrawFeeHistoryUsdc", {
                          fee: fmtUsdcAmount(tx.feeUsdc, lang),
                          gross: fmtUsdcAmount(tx.grossUsdc, lang),
                        })}
                      </span>
                    )}
                  {tx.kind === "retiro" &&
                    typeof tx.feeEth === "number" &&
                    typeof tx.grossEth === "number" && (
                      <span className="whitespace-nowrap text-[#ff8fa3]">
                        · {t(lang, "withdrawFeeHistory", {
                          fee: fmtEthAmount(tx.feeEth, lang),
                          gross: fmtEthAmount(tx.grossEth, lang),
                        })}
                      </span>
                    )}
                </div>
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <div className="mt-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={safePage <= 0}
                onClick={() => setPage(Math.max(0, safePage - 1))}
                aria-label={t(lang, "bankPrev")}
                className="px-btn font-pixel bg-[#4a5fc9] px-3 py-2.5 text-[8px] text-white"
              >
                {pxText(t(lang, "bankPrev"))}
              </button>
              <span className="text-lg leading-5 text-[#cdbcf5]" role="status">
                {t(lang, "bankPage", { page: safePage + 1, pages })}
              </span>
              <button
                type="button"
                disabled={safePage >= pages - 1}
                onClick={() => setPage(Math.min(pages - 1, safePage + 1))}
                aria-label={t(lang, "bankNext")}
                className="px-btn font-pixel bg-[#4a5fc9] px-3 py-2.5 text-[8px] text-white"
              >
                {pxText(t(lang, "bankNext"))}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Tarjeta del token Ghorzun Gold (GGOLD) con logo
 *  (v0.370; limpia v0.450 por orden del usuario): solo
 *  precio actual, última actualización y el botón de
 *  añadirlo a la wallet. Sin texto de pools ni curva. */
function GgoldTokenCard({ lang, walletAddress, refreshKey = "" }: {
  lang: Lang;
  walletAddress: string;
  /** Cambia tras comprar/vender o cambiar de pestaña: el
   *  precio actual se relee de cadena (v0.443: antes quedaba
   *  el de al abrir el Banco, «0,005 fijo»). */
  refreshKey?: string;
}) {
  const cfg = GOLD_PURCHASE_CONFIG;
  const active = bankV5Active();
  const [chain, setChain] = useState<EconomyChainState | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [addMsg, setAddMsg] = useState("");
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const load = () => {
      fetchEconomyChainState(walletAddress)
        .then((state) => {
          if (alive) { setChain(state); setUpdatedAt(new Date()); }
        })
        .catch(() => { /* sin cifras inventadas */ });
    };
    load();
    const timer = window.setInterval(load, 20_000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [active, walletAddress, refreshKey]);
  const onAdd = async () => {
    const ok = await addTokenToWallet({
      address: cfg.ggoldTokenAddress,
      symbol: cfg.ggoldTokenSymbol,
      decimals: cfg.ggoldTokenDecimals,
      image: cfg.ggoldLogoUrl,
    });
    setAddMsg(t(lang, ok ? "ggoldAdded" : "ggoldAddFailed"));
  };
  return (
    <div className="mt-2 flex items-center gap-3 border-2 border-black bg-[#100c26] px-3 py-2.5">
      <img
        src={ggoldLogo}
        alt={lang === "en"
          ? "Ghorzun Gold (GGOLD) token logo"
          : "Logo del token Ghorzun Gold (GGOLD)"}
        width={56}
        height={56}
        className="pixelated shrink-0 border-2 border-black"
      />
      <div className="min-w-0 flex-1">
        <p className="font-pixel flex flex-wrap items-center gap-2 text-[10px] leading-4 text-[#ffcd75]">
          {pxText("GHORZUN GOLD (GGOLD)")}
          {!active && (
            <span className="bg-[#3b2d7a] px-1.5 py-0.5 text-[7px] text-[#5ce1ff]">
              {pxText(t(lang, "ggoldSoonBadge"))}
            </span>
          )}
        </p>
        {active && chain?.spotUsdcPerGold != null && (
          <p className="mt-1 text-lg leading-5 text-[#a7f070]">
            {t(lang, "ggoldSpotLine", {
              price: fmtUsdcAmount(chain.spotUsdcPerGold, lang),
            })}
          </p>
        )}
        {active && updatedAt && (
          <p className="text-lg leading-5 text-[#a8b8e8]">
            {t(lang, "ggoldUpdatedLine", {
              time: updatedAt.toLocaleTimeString(
                lang === "es" ? "es-ES" : "en-US",
                { hour: "2-digit", minute: "2-digit", second: "2-digit" },
              ),
            })}
          </p>
        )}
        {active && walletAddress && (
          <button
            type="button"
            onClick={() => void onAdd()}
            aria-label={t(lang, "ggoldAddWallet")}
            className="px-btn font-pixel mt-2 bg-[#f2b83b] px-3 py-2.5 text-[8px] leading-4 text-[#100c26]"
          >
            {pxText(t(lang, "ggoldAddWallet"))}
          </button>
        )}
        {addMsg && (
          <p className="mt-1 text-lg leading-5 text-[#a7f070]" role="status">
            {addMsg}
          </p>
        )}
      </div>
    </div>
  );
}

function GoldShopSheet({
  game, lang, walletAddress, chainId, referrerAddress,
  onConnectWallet, onSwitchChain,
  purchases, movements, ledger, serverOffsetMs, historyError, historyBusy,
  onPurchases, onRefreshHistory, economy, onBurned, onSold,
  onRequestTxConfirm, onBankBalance,
}: {
  game: GameState;
  lang: Lang;
  walletAddress: string;
  chainId: number | null;
  referrerAddress: string;
  onConnectWallet: () => void;
  onSwitchChain: () => void;
  purchases: GoldPurchase[] | null;
  movements: GoldMovement[];
  ledger: PurchaseLedgerEntry[];
  /** Desfase reloj servidor − teléfono: día UTC y cuenta atrás. */
  serverOffsetMs: number;
  historyError: string | null;
  historyBusy: boolean;
  onPurchases: (purchases: GoldPurchase[]) => GoldPurchase[];
  onRefreshHistory: () => void;
  economy: GoldEconomyServerState | null;
  onBurned: (
    kind: "item" | "upgrade",
    amount: number,
    economy: GoldEconomyServerState | null,
  ) => void;
  onSold: (
    amount: number,
    economy: GoldEconomyServerState | null,
  ) => void;
  onRequestTxConfirm: RequestTxConfirm;
  /** Saldo del Banco leído en cadena (v0.278): se escribe en
   *  la partida para que el HUD muestre el mismo número. */
  onBankBalance: (value: number) => void;
}) {
  const cfg = GOLD_PURCHASE_CONFIG;
  // Paquetes y cotización exacta del Banco activo (v0.232):
  // se lee la cadena y, si la lectura falla, se pausa la
  // compra antes que cobrar un precio viejo.
  const [chainPackages, setChainPackages] = useState<GoldPackage[] | null>(null);
  const [packagesError, setPackagesError] = useState(false);
  const packagesLoading = Boolean(cfg.v6EconomyAddress) &&
    chainPackages === null && !packagesError;
  const packages = chainPackages ?? cfg.packages;
  const loadPackages = useCallback(async (fresh = false) => {
    if (!cfg.v6EconomyAddress) return;
    setPackagesError(false);
    try {
      const loaded = await fetchContractPackages(fresh);
      if (loaded && loaded.length > 0) setChainPackages(loaded);
      else setPackagesError(true);
    } catch {
      setPackagesError(true);
    }
  }, [cfg.v6EconomyAddress]);
  useEffect(() => {
    void loadPackages();
  }, [loadPackages]);
  const [bankTab, setBankTab] = useState<"deposit" | "withdraw" | "history">("deposit");
  const [selected, setSelected] = useState<GoldPackage | null>(null);
  const [phase, setPhase] = useState<GoldBuyPhase>("idle");
  const [payCurrency, setPayCurrency] = useState<"eth" | "usdc">(
    purchasesUsdcOnly() ? "usdc" : "eth");
  const [balances, setBalances] = useState<
    { ethWei: bigint; usdcUnits: bigint | null } | null
  >(null);
  const [balancesError, setBalancesError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorHash, setErrorHash] = useState<string | null>(null);
  const [creditedGold, setCreditedGold] = useState(0);
  const [canRetryBuy, setCanRetryBuy] = useState(false);
  const wrongChain = chainId !== null && chainId !== WALLET_CHAIN_ID;
  const busy = phase === "signing" || phase === "confirming" || phase === "verifying";
  void serverOffsetMs;
  // Sin limitación diaria de compra (v0.158): cualquier paquete,
  // las veces que quieras. El historial solo se muestra.
  const historyReady = purchases !== null;
  void historyReady;

  const loadBalances = useCallback(async () => {
    if (!walletAddress) return;
    try {
      setBalances(await fetchWalletBalances(walletAddress));
      setBalancesError(null);
    } catch (e) {
      setBalancesError(clearErrorText(lang, e));
    }
  }, [walletAddress]);

  useEffect(() => {
    void loadBalances();
  }, [loadBalances]);

  // Saldo único del Banco (v0.232) + GGOLD anterior en
  // wallet migrable. v0.301: se lee al montar y al cambiar de
  // pestaña, NO cuando cambia el oro visible: displayGold en
  // las dependencias refetcheaba RPC en cada tick y el saldo
  // rebotaba entre cadena y cadena+pendiente (auditoría
  // run-4). Las acciones del Banco ya refrescan historial y
  // la sync del libro mayor trae el saldo autoritativo.
  const [walletGgold, setWalletGgold] = useState<number | null>(null);
  const [walletGgoldError, setWalletGgoldError] = useState(false);
  const [bankBalance, setBankBalance] = useState<number | null>(null);
  const onBankBalanceRef = useRef(onBankBalance);
  onBankBalanceRef.current = onBankBalance;
  useEffect(() => {
    if (!walletAddress) {
      setWalletGgold(null);
      setWalletGgoldError(false);
      setBankBalance(null);
      return;
    }
    let alive = true;
    fetchGgoldBalance(walletAddress)
      .then((value) => {
        if (alive) {
          setWalletGgold(value);
          setWalletGgoldError(false);
        }
      })
      .catch(() => { if (alive) setWalletGgoldError(true); });
    fetchBankBalance(walletAddress)
      .then((value) => {
        if (alive) {
          setBankBalance(value);
          if (typeof value === "number") onBankBalanceRef.current(value);
        }
      })
      .catch(() => { if (alive) setBankBalance(null); });
    return () => { alive = false; };
  }, [walletAddress, bankTab]);

  const fail = (message: string, hash?: string | null) => {
    setError(message);
    setErrorHash(hash ?? null);
    setPhase("error");
    gameAudio.play("error");
  };

  const verifyAndCredit = async (txHash: string, pkg: GoldPackage) => {
    setPhase("verifying");
    const purchase = await verifyGoldPurchase(txHash, pkg.id);
    onPurchases([purchase, ...(purchases ?? []).filter(
      (p) => p.txHash.toLowerCase() !== purchase.txHash.toLowerCase(),
    )]);
    setCreditedGold(purchase.gold);
    setPhase("done");
    setSelected(null);
    void loadBalances();
    onRefreshHistory();
  };

  const depositPaused = cfg.bankDepositPausedUntilV6;
  const onConfirm = async (pkgArg?: GoldPackage) => {
    if (depositPaused) return;
    // Compras solo en USDC (v0.384): ninguna ruta compra en ETH.
    if (purchasesUsdcOnly() && payCurrency !== "usdc") return;
    if (!(pkgArg ?? selected) || !walletAddress || busy) return;
    let pkg = pkgArg ?? selected!;
    // Cotización exacta fresca antes de firmar (v0.173): si el
    // precio flotante se movió, se muestra la nueva y se pide
    // confirmar otra vez; nunca se cobra un precio no visto.
    try {
      const fresh = await fetchContractPackages(true);
      const quoted = fresh?.find(
        (p) => p.contractIndex === pkg.contractIndex,
      );
      // v0.460 (run-7 #94): menos oro o bonus distinto al
      // mismo precio también exige reconfirmar.
      if (quoted && (quoted.gold !== pkg.gold ||
          quoted.bonusPct !== pkg.bonusPct ||
          (payCurrency === "usdc"
            ? quoted.priceUsdc !== pkg.priceUsdc
            : quoted.priceWei !== pkg.priceWei))) {
        setChainPackages(fresh);
        setSelected(quoted);
        setPhase("preview");
        setError(t(lang, "buyGoldPriceMoved"));
        return;
      }
      if (quoted) pkg = quoted;
    } catch (e) {
      fail(clearErrorText(lang, e));
      return;
    }
    // Intención registrada en el servidor antes de firmar; sin
    // límite diario, solo valida paquete y sesión.
    const packageId = payCurrency === "usdc"
      ? `bank-usdc:${pkg.contractIndex ?? 0}` : pkg.id;
    try {
      await registerGoldIntent(packageId);
    } catch (e) {
      fail(clearErrorText(lang, e));
      return;
    }
    setError(null);
    setErrorHash(null);
    // Sin ETH para el paquete + gas: mensaje claro con faucet
    // y sin cobrar nada (ni siquiera se abre la firma).
    let current = balances;
    try {
      current = await fetchWalletBalances(walletAddress);
      setBalances(current);
    } catch (e) {
      fail(clearErrorText(lang, e));
      return;
    }
    if (payCurrency === "usdc") {
      const needUsdc = usdcAmountUnits(pkg);
      if (!current || current.usdcUnits === null ||
          current.usdcUnits < needUsdc || current.ethWei <= 0n) {
        fail(t(lang, "buyGoldNoUsdc", {
          have: fmtUsdcAmount(
            Number(current?.usdcUnits ?? 0n) / 1e6, lang),
          need: fmtUsdcAmount(pkg.usdc ?? 0, lang),
        }));
        return;
      }
    } else {
      const needWei = ethAmountWei(pkg);
      const gasWei = await estimateTransferGasWei(
        walletAddress, pkg, referrerAddress);
      if (!current || current.ethWei < needWei + (gasWei ?? 0n)) {
        fail(t(lang, "buyGoldNoEth", {
          have: fmtEthWei(current?.ethWei ?? 0n),
          need: fmtEthAmount(pkg.eth, lang),
        }));
        return;
      }
    }
    let txHash = "";
    try {
      setCanRetryBuy(false);
      setPhase("signing");
      txHash = payCurrency === "usdc"
        ? await payGoldPackageUsdc(pkg, walletAddress, referrerAddress)
        : await payGoldPackage(pkg, walletAddress, referrerAddress);
      setPhase("confirming");
      await waitForReceipt(txHash);
      await verifyAndCredit(txHash, { ...pkg, id: packageId });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      // Firma no disponible / cancelada: se puede reintentar
      // desde la vista previa sin volver a elegir paquete.
      if (
        message.startsWith("signing_timeout") ||
        message.startsWith("signing_unavailable") ||
        message.startsWith("signing_rejected")
      )
        setCanRetryBuy(true);
      fail(
        // Firma no disponible / cancelada / timeout: lenguaje
        // simple, sin códigos internos (v0.135/v0.136).
        message.startsWith("signing_timeout")
          ? t(lang, "buyGoldSigningTimeout")
          : message.startsWith("signing_unavailable")
          ? t(lang, "buyGoldSigningUnavailable")
          : message.startsWith("signing_rejected")
            ? t(lang, "buyGoldSigningRejected")
            : message.startsWith("bad_tx_hash")
              ? t(lang, "buyGoldSigningFailed")
              : message.startsWith("tx_too_old")
                    ? t(lang, "buyGoldTxTooOld")
                    : clearErrorText(lang, e),
        txHash || null,
      );
      onRefreshHistory();
    }
  };

  const onRetryVerify = async () => {
    if (!errorHash || busy) return;
    const pending = loadPendingGoldPurchase();
    const pendingIndex = pending?.packageId.startsWith("bank-usdc:")
      ? Number(pending.packageId.slice("bank-usdc:".length)) : null;
    const pkg = selected ??
      packages.find((p) => p.id === pending?.packageId) ??
      (pendingIndex !== null
        ? packages.find((p) => p.contractIndex === pendingIndex)
        : undefined) ??
      packages[0];
    if (!pkg) return;
    setError(null);
    try {
      await waitForReceipt(errorHash, 30_000);
      await verifyAndCredit(errorHash, pending?.packageId
        ? { ...pkg, id: pending.packageId } : pkg);
    } catch (e) {
      fail(clearErrorText(lang, e), errorHash);
    }
  };

  // Confirmación de compra de paquete en ventana emergente
  // centrada (v0.186): qué se firma, coste exacto en ETH,
  // reparto y saldos resultantes, sin subir ni hacer scroll.
  const onPackageClick = async (pkg: GoldPackage) => {
    if (depositPaused || busy) return;
    if (purchasesUsdcOnly() && payCurrency !== "usdc") return;
    setSelected(pkg);
    setPhase("preview");
    setError(null);
    setErrorHash(null);
    const ethAfter = balances
      ? balances.ethWei - ethAmountWei(pkg) : null;
    const usdcAfter = balances?.usdcUnits != null && pkg.priceUsdc
      ? balances.usdcUnits - BigInt(pkg.priceUsdc) : null;
    const ok = await onRequestTxConfirm({
      title: t(lang, "txPackageTitle", { gold: pkg.gold }),
      confirmLabel: t(lang, "buyGoldConfirm"),
      lines: [
        {
          label: t(lang, "txWhatSign"),
          value: t(lang, payCurrency === "usdc"
            ? "txPackageSignLineUsdc" : "txPackageSignLine",
            { gold: pkg.gold }),
        },
        {
          label: t(lang, "txReceive"),
          value: `${fmt(pkg.gold, lang)} ${t(lang, "txGoldUnit")}`,
          color: "#a7f070",
        },
        {
          label: t(lang, "txCost"),
          value: payCurrency === "usdc"
            ? `${fmtUsdcAmount(pkg.usdc ?? 0, lang)} USDC + gas`
            : `${fmtEthAmount(pkg.eth, lang)} ETH + gas`,
          color: "#ffcd75",
        },
        {
          label: t(lang, "txBalanceAfter"),
          value: `${fmtGoldAmount(displayGold(game) + pkg.gold, lang)} ${t(lang, "txGoldUnit")}`,
        },
        ...(payCurrency === "usdc"
          ? [
              ...(usdcAfter !== null && usdcAfter >= 0n
                ? [{
                    label: t(lang, "txUsdcAfter"),
                    value: `${fmtUsdcAmount(
                      Number(usdcAfter) / 1e6, lang)} USDC`,
                  }]
                : []),
              {
                label: t(lang, "txApproveLabel"),
                value: t(lang, "buyGoldUsdcApproveLine"),
              },
            ]
          : ethAfter !== null && ethAfter >= 0n
            ? [{
                label: t(lang, "txEthAfter"),
                value: `${fmtEthWei(ethAfter)} ETH`,
              }]
            : []),
      ],
    });
    if (ok) void onConfirm(pkg);
    else setPhase("idle");
  };

  return (
    <section
      className="px-frame mb-4 bg-[#241a52] px-3 py-3"
      style={{ ["--frame" as string]: "#f2b83b" }}
      aria-label={t(lang, "buyGoldTitle")}
    >
      <h3 className="font-pixel flex items-center gap-2 text-[11px] leading-5 text-[#ffcd75]">
        <PxIcon name="oro" size={22} />
        {pxText(t(lang, "buyGoldTitle"))}
        <span className="ml-auto text-[8px] text-[#5ce1ff]">
          {cfg.networkName.toUpperCase()} · TESTNET
        </span>
      </h3>
      <div className="mt-1.5 border-2 border-black bg-[#100c26] px-3 py-2">
        <p className="flex items-center gap-2 text-xl leading-6 text-[#cdbcf5]">
          <PxIcon name="oro" size={18} />
          <span>
            {t(lang, "bankGoldInGame", {
              // Cifra única (v0.311): la misma que el HUD y la
              // tienda (cadena + pendiente neto), nunca otra.
              n: fmtGoldAmount(displayGold(game), lang),
            })}
          </span>
        </p>
        {/* v0.316: el desglose solo sale si hay oro positivo
            fuera del Banco que explicar; un pendiente por
            liquidar no se muestra como saldo negativo. */}
        {bankBalance !== null &&
          displayGold(game) - bankBalance > 0.005 && (
          <p className="mt-1 text-lg leading-5 text-[#a8b8e8]">
            {t(lang, "bankGoldBreakdown", {
              bank: fmtGoldAmount(bankBalance, lang),
              pending: fmtGoldAmount(
                displayGold(game) - bankBalance, lang),
            })}
          </p>
        )}
        {walletAddress && (walletGgold === null || walletGgold > 0.000001) && (
          <>
            <p className="mt-1 flex items-center gap-2 text-xl leading-6 text-[#ffcd75]">
              <PxIcon name="oro" size={18} />
              <span>
                {walletGgold !== null
                  ? t(lang, "bankGgoldInWallet", {
                      n: fmtGoldAmount(walletGgold, lang),
                    })
                  : walletGgoldError
                    ? t(lang, "bankGgoldUnreadable")
                    : t(lang, "bankGgoldLoading")}
              </span>
            </p>
          </>
        )}
      </div>
      <GgoldTokenCard lang={lang} walletAddress={walletAddress} refreshKey={`${bankTab}-${purchases?.length ?? 0}-${movements.length}-${creditedGold}`} />
      {walletAddress ? (
        <p className="mt-1 text-lg leading-5 text-[#cdbcf5]">
          {t(lang, "buyGoldWallet", { address: shortAddress(walletAddress) })}
          {" · "}
          {balances
            ? payCurrency === "usdc" && balances.usdcUnits !== null
              ? t(lang, "buyGoldBalancesUsdc", {
                  usdc: fmtUsdcAmount(
                    Number(balances.usdcUnits) / 1e6, lang),
                  eth: fmtEthWei(balances.ethWei),
                })
              : t(lang, "buyGoldBalances", {
                  eth: fmtEthWei(balances.ethWei),
                })
            : balancesError
              ? balancesError
              : t(lang, "buyGoldBalancesLoading")}
        </p>
      ) : (
        <div className="mt-2">
          <p className="text-lg leading-5 text-[#ffcd75]">
            {t(lang, "buyGoldNoWallet")}
          </p>
          <button
            type="button"
            onClick={onConnectWallet}
            className="px-btn font-pixel mt-2 bg-[#38b764] px-3 py-2.5 text-[9px] text-[#100c26]"
          >
            {pxText(t(lang, "buyGoldCreateWallet"))}
          </button>
        </div>
      )}

      <div className="mt-3 grid grid-cols-3 gap-2" role="tablist" aria-label={t(lang, "buyGoldTitle")}>
        {([
          ["deposit", "bankTabDeposit", "#38b764"],
          ["withdraw", "bankTabWithdraw", "#f2b83b"],
          ["history", "bankTabHistory", "#4a5fc9"],
        ] as const).map(([id, labelKey, color]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={bankTab === id}
            aria-label={t(lang, labelKey)}
            onClick={() => setBankTab(id)}
            className="px-btn font-pixel px-2 py-2.5 text-[8px] leading-4 text-[#100c26]"
            style={{
              backgroundColor: bankTab === id ? color : "#3b2d7a",
              color: bankTab === id ? "#100c26" : "#cdbcf5",
              outline: bankTab === id ? "3px solid #ffcd75" : undefined,
              outlineOffset: -3,
            }}
          >
            {pxText(t(lang, labelKey))}
          </button>
        ))}
      </div>
      {bankTab === "deposit" && (
        <>
      {depositPaused && (
        <div className="mt-2 border-[3px] border-black bg-[#3d2c14] px-3 py-2.5" role="status">
          <p className="font-pixel text-[9px] leading-4 text-[#ffcd75]">
            {pxText(t(lang, "bankPausedTitle"))}
          </p>
          <p className="mt-1 text-lg leading-5 text-[#e6defc]">
            {t(lang, "bankDepositPaused")}
          </p>
        </div>
      )}
      {wrongChain && (
        <div className="mt-2 border-[3px] border-black bg-[#3d2c14] px-3 py-2.5" role="alert">
          <p className="text-lg leading-5 text-[#ffcd75]">
            {t(lang, "walletWrongChain")}
          </p>
          <button
            type="button"
            onClick={onSwitchChain}
            aria-label={t(lang, "walletSwitchChain")}
            className="px-btn font-pixel mt-2 bg-[#ffc21f] px-3 py-2.5 text-[9px] text-[#100c26]"
          >
            {pxText(t(lang, "walletSwitchChain"))}
          </button>
        </div>
      )}
      {packagesLoading && (
        <p className="font-pixel px-blink mt-2 text-[9px] leading-4 text-[#5ce1ff]" role="status">
          {pxText(t(lang, "buyGoldPackagesLoading"))}
        </p>
      )}
      {packagesError && (
        <div className="mt-2 border-[3px] border-black bg-[#3d2c14] px-3 py-2.5" role="alert">
          <p className="text-lg leading-5 text-[#ffcd75]">
            {t(lang, "buyGoldPackagesError")}
          </p>
          <button
            type="button"
            onClick={() => void loadPackages(true)}
            aria-label={t(lang, "buyGoldPackagesRetry")}
            className="px-btn font-pixel mt-2 bg-[#ffc21f] px-3 py-2.5 text-[9px] text-[#100c26]"
          >
            {pxText(t(lang, "buyGoldPackagesRetry"))}
          </button>
        </div>
      )}
      <div className="mt-2 grid grid-cols-2 gap-2" role="group"
        aria-label={t(lang, "bankTabDeposit")}>
        <button type="button" aria-pressed={payCurrency === "eth"}
          aria-label={purchasesUsdcOnly()
            ? (lang === "es" ? "ETH desactivado: compras solo en USDC" : "ETH disabled: purchases in USDC only")
            : t(lang, "payWithEth")}
          disabled={purchasesUsdcOnly()}
          onClick={() => setPayCurrency("eth")}
          className="px-btn font-pixel px-2 py-2.5 text-[8px] leading-4"
          style={{
            backgroundColor: payCurrency === "eth" ? "#38b764" : "#3b2d7a",
            color: payCurrency === "eth" ? "#100c26" : "#cdbcf5",
          }}>
          {pxText(purchasesUsdcOnly()
            ? (lang === "es" ? "ETH DESACTIVADO" : "ETH DISABLED")
            : t(lang, "payWithEth"))}
        </button>
        <button type="button" aria-pressed={payCurrency === "usdc"}
          aria-label={bankUsdcActive()
            ? t(lang, "payWithUsdc") : t(lang, "usdcSoon")}
          disabled={!bankUsdcActive()}
          onClick={() => setPayCurrency("usdc")}
          className="px-btn font-pixel px-2 py-2.5 text-[8px] leading-4"
          style={{
            backgroundColor: payCurrency === "usdc" ? "#2b7fd4" : "#3b2d7a",
            color: payCurrency === "usdc" ? "#ffffff" : "#cdbcf5",
          }}>
          {pxText(bankUsdcActive()
            ? t(lang, "payWithUsdc") : t(lang, "usdcSoon"))}
        </button>
      </div>
      {!bankUsdcActive() && (
        <p className="mt-1 text-lg leading-5 text-[#a8b8e8]">
          {t(lang, "usdcSoonLine")}
        </p>
      )}
      <ul className="mt-2 grid grid-cols-3 gap-2">
        {packages.map((pkg) => {
          return (
          <li key={pkg.id}>
            <button
              type="button"
              disabled={depositPaused || !walletAddress || wrongChain || busy || packagesLoading || packagesError ||
                (payCurrency === "usdc" && !pkg.priceUsdc)}
              onClick={() => void onPackageClick(pkg)}
              aria-label={payCurrency === "usdc"
                ? t(lang, "buyGoldPackageAriaUsdc", {
                    gold: pkg.gold,
                    usdc: fmtUsdcAmount(pkg.usdc ?? 0, lang),
                  })
                : t(lang, "buyGoldPackageAria", {
                    gold: pkg.gold,
                    eth: fmtEthAmount(pkg.eth, lang),
                  })}
              aria-pressed={selected?.id === pkg.id}
              className="px-btn flex w-full flex-col items-center gap-1 bg-[#3b2d7a] px-2 py-3 text-white"
              style={{
                outline: selected?.id === pkg.id ? "3px solid #ffcd75" : undefined,
                outlineOffset: -3,
              }}
            >
              <span className="flex items-center gap-1.5">
                <PxIcon name="oro" size={20} />
                <span className="font-pixel text-[12px] text-[#ffcd75]">
                  {pkg.gold}
                </span>
              </span>
              <span className="font-pixel text-[10px]">
                {payCurrency === "usdc"
                  ? `${fmtUsdcAmount(pkg.usdc ?? 0, lang)} USDC`
                  : `${fmtEthAmount(pkg.eth, lang)} ETH`}
              </span>
              {/* Sin precio por oro (v0.450, orden del
                  usuario): solo el bonus del paquete. */}
              {pkg.bonusPct > 0 && (
                <span className="text-base leading-4 text-[#cdbcf5]">
                  {t(lang, "buyGoldBonus", { n: pkg.bonusPct })}
                </span>
              )}
            </button>
          </li>
          );
        })}
      </ul>

      {busy && (
        <p className="font-pixel px-blink mt-3 text-center text-[10px] leading-5 text-[#5ce1ff]" role="status">
          {pxText(t(lang,
            phase === "signing"
              ? "buyGoldSigning"
              : phase === "confirming"
                ? "buyGoldConfirming"
                : "buyGoldVerifying",
          ))}
        </p>
      )}

      {phase === "done" && (
        <p className="mt-3 border-[3px] border-black bg-[#123524] px-3 py-2.5 text-center text-xl leading-6 text-[#a7f070]" role="status">
          {t(lang, "buyGoldCredited", { gold: creditedGold })}
        </p>
      )}

      {phase === "error" && error && (
        <div className="mt-3 border-[3px] border-black bg-[#3d1420] px-3 py-2.5" role="alert">
          <p className="text-xl leading-6 text-[#ffb3ba]">
            {t(lang, "buyGoldError", { error })}
          </p>
          {errorHash && (
            <p className="mt-1 break-all text-lg leading-5 text-[#e6defc]">
              {t(lang, "buyGoldErrorHash", { hash: errorHash })}{" "}
              <a
                href={explorerTxUrl(errorHash)}
                target="_blank"
                rel="noreferrer"
                aria-label={t(lang, "buyGoldTxAria", { hash: shortAddress(errorHash) })}
                className="text-[#5ce1ff] underline"
              >
                {shortAddress(errorHash)}
              </a>
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {canRetryBuy && selected && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setErrorHash(null);
                  setCanRetryBuy(false);
                  void onPackageClick(selected);
                }}
                className="px-btn font-pixel bg-[#38b764] px-3 py-2.5 text-[9px] text-[#100c26]"
              >
                {pxText(t(lang, "retry"))}
              </button>
            )}
            {errorHash && (
              <button
                type="button"
                onClick={() => void onRetryVerify()}
                className="px-btn font-pixel bg-[#f2b83b] px-3 py-2.5 text-[9px] text-[#100c26]"
              >
                {pxText(t(lang, "buyGoldRetryVerify"))}
              </button>
            )}
            <a
              href={cfg.ethFaucetUrl}
              target="_blank"
              rel="noreferrer"
              className="px-btn font-pixel bg-[#4a5fc9] px-3 py-2.5 text-[9px] text-white"
            >
              {pxText(t(lang, "buyGoldEthFaucet"))}
            </a>
          </div>
        </div>
      )}

      <BankActionsPanel
        mode="deposit"
        game={game}
        lang={lang}
        walletAddress={walletAddress}
        economy={economy}
        onBurned={onBurned}
        onSold={onSold}
        onRequestTxConfirm={onRequestTxConfirm}
      />
        </>
      )}
      {bankTab === "withdraw" && (
        <div className="mt-2">
          <BankActionsPanel
            mode="withdraw"
            game={game}
            lang={lang}
            walletAddress={walletAddress}
            economy={economy}
            onBurned={onBurned}
            onSold={onSold}
            onRequestTxConfirm={onRequestTxConfirm}
          />
        </div>
      )}
      {bankTab === "history" && (
        <div className="mt-2">
          <BankHistory
            lang={lang}
            walletAddress={walletAddress}
            purchases={purchases}
            movements={movements}
            ledger={ledger}
            game={game}
            historyError={historyError}
            historyBusy={historyBusy}
          />
        </div>
      )}
    </section>
  );
}

function TiendaSheet({
  game, lang, burnBusy, walletAddress, onBuy, onUse,
}: {
  game: GameState;
  lang: Lang;
  burnBusy: boolean;
  walletAddress: string;
  onBuy: (id: string, qty: number) => Promise<boolean>;
  onUse: (id: string) => void;
}) {
  const [category, setCategory] = useState<ShopCategory | "todo">("todo");
  const [query, setQuery] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  // Cantidad 1-5 por firma (v0.232) y saldo real del Banco
  // para mostrar el gasto exacto en la ventana emergente.
  const [qty, setQty] = useState(1);
  const [ggold, setGgold] = useState<number | null>(null);
  // 1 solo clic (v0.508): la ventana decía siempre «Firmas
  // spendGold» aunque el operador firmara spendGoldFor
  // (captura del usuario); ahora dice la verdad según el
  // interruptor y la autorización restante.
  const [oneClick, setOneClick] = useState<OneClickState | null>(null);
  useEffect(() => {
    if (!confirmId || !walletAddress) return;
    let alive = true;
    setGgold(null);
    fetchBankBalance(walletAddress)
      .then((value) => { if (alive) setGgold(value ?? 0); })
      .catch(() => { if (alive) setGgold(null); });
    fetchOneClick()
      .then((st) => { if (alive) setOneClick(st); })
      .catch(() => { if (alive) setOneClick(null); });
    return () => { alive = false; };
  }, [confirmId, walletAddress]);
  const gold = displayGold(game);
  const q = query.trim().toLowerCase();
  const items = SHOP.filter((item) =>
    !item.armoryOnly && !item.labOnly &&
    (category === "todo" || item.category === category) &&
    (!q || shopName(lang, item.id).toLowerCase().includes(q) ||
      shopDesc(lang, item.id).toLowerCase().includes(q)),
  );
  const confirmItem = confirmId ? SHOP.find((i) => i.id === confirmId) : undefined;
  const confirmPrice = confirmItem ? shopPriceTotal(game, confirmItem, qty) : 0;
  const confirmOwned = confirmItem?.kind === "mejora"
    ? (game.upgrades?.[confirmItem.id] ?? 0) : 0;
  const confirmMaxed = confirmItem?.kind === "mejora" &&
    confirmOwned + qty > (confirmItem.maxStacks ?? 1);
  const confirmOnChain = ggold === null
    ? null : Math.min(confirmPrice, Math.max(0, ggold));
  return (
    <div>
      <p className="mb-3 flex items-center gap-2 text-xl leading-6 text-[#cdbcf5]">
        {t(lang, "goldLabel")} <PxIcon name="oro" size={18} />
        <span className="font-pixel text-[11px] text-[#ffcd75]">{fmtGoldAmount(displayGold(game), lang)}</span>
      </p>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t(lang, "shopSearch")}
        aria-label={t(lang, "shopSearchAria")}
        className="mb-2.5 w-full border-[3px] border-black bg-[#100c26] px-3 py-2 text-xl text-white outline-none focus:border-[#ffcd75]"
      />
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label={t(lang, "shop")}>
        {SHOP_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategory(cat.id)}
            aria-pressed={category === cat.id}
            className="px-btn font-pixel px-2.5 py-2 text-[8px] text-white"
            style={{
              backgroundColor: cat.color,
              outline: category === cat.id ? "3px solid #ffcd75" : undefined,
              outlineOffset: -3,
              filter: category === cat.id ? undefined : "brightness(0.72)",
            }}
          >
            {pxText(t(lang, cat.labelKey))}
          </button>
        ))}
      </div>
      {/* Portal al body (v0.450): dentro del panel desplazado
          la confirmación salía arriba del contenido, no donde
          está la pantalla; centrada en el viewport siempre. */}
      {confirmItem && createPortal((
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0b0820]/75 px-3 py-3"
          role="alertdialog"
          aria-modal="true"
          aria-label={t(lang, "txBuyItemTitle", { item: shopName(lang, confirmItem.id) })}
        >
          <div
            className="px-frame px-rise flex max-h-[94dvh] w-full max-w-md flex-col bg-[#1e1845] px-4 py-4"
            style={{ ["--frame" as string]: "#ffcd75" }}
          >
            <h2 className="font-pixel shrink-0 text-center text-[11px] leading-5 text-white">
              {pxText(t(lang, "txBuyItemTitle", {
                item: shopName(lang, confirmItem.id).toUpperCase(),
              }))}
            </h2>
            <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
              <p className="flex items-center justify-center gap-2 text-xl leading-6 text-[#cdbcf5]">
                <PxIcon name={confirmItem.icon} size={26} animated glow={confirmItem.rarity ? RARITY_COLORS[confirmItem.rarity] : undefined} />
                {shopDesc(lang, confirmItem.id)}
              </p>
              <p className="mt-3 text-center text-lg leading-5 text-[#cdbcf5]">
                {t(lang, "shopQty")}
              </p>
              <div
                className="mt-1.5 flex justify-center gap-1.5"
                role="group"
                aria-label={t(lang, "shopQty")}
              >
                {Array.from({ length: MAX_BUY_QTY }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={burnBusy}
                    onClick={() => setQty(n)}
                    aria-label={t(lang, "shopQtyAria", { n })}
                    aria-pressed={qty === n}
                    className="px-btn font-pixel px-3.5 py-2.5 text-[11px] text-white"
                    style={{
                      backgroundColor: qty === n ? "#38b764" : "#3b2d7a",
                      color: qty === n ? "#100c26" : "#ffffff",
                      outline: qty === n ? "3px solid #ffcd75" : undefined,
                      outlineOffset: -3,
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <dl className="mt-3 space-y-1.5">
                <div className="flex items-baseline justify-between gap-3 border-b border-[#4a5fc9]/40 pb-1">
                  <dt className="shrink-0 text-lg leading-5 text-[#cdbcf5]">
                    {t(lang, "txWhatSign")}
                  </dt>
                  <dd className="text-right text-xl leading-6 text-white">
                    {confirmOnChain === null
                      ? t(lang, "shopConfirmBurn", { price: fmt(confirmPrice, lang) })
                      : confirmOnChain > 0.000001
                        ? oneClick?.enabled &&
                            (oneClick.allowance === null ||
                              oneClick.allowance + 0.001 >= confirmOnChain)
                          ? t(lang, "txOneClickLine", {
                              n: fmtGoldAmount(confirmOnChain, lang),
                            })
                          : t(lang, "txBurnSignLine", {
                              fn: "spendGold",
                              n: fmtGoldAmount(confirmOnChain, lang),
                            })
                        : t(lang, "txNoSignLine")}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 border-b border-[#4a5fc9]/40 pb-1">
                  <dt className="shrink-0 text-lg leading-5 text-[#cdbcf5]">
                    {t(lang, "txCost")}
                  </dt>
                  <dd className="text-right text-xl leading-6 text-[#ffcd75]">
                    {fmt(confirmPrice, lang)} {t(lang, "txGoldUnit")}
                    {qty > 1 ? ` (${qty} x ${shopName(lang, confirmItem.id)})` : ""}
                  </dd>
                </div>
                {confirmOnChain !== null &&
                  confirmPrice - confirmOnChain > 0.000001 && (
                  <div className="flex items-baseline justify-between gap-3 border-b border-[#4a5fc9]/40 pb-1">
                    <dt className="shrink-0 text-lg leading-5 text-[#cdbcf5]">
                      {t(lang, "txNettedLine")}
                    </dt>
                    <dd className="text-right text-xl leading-6 text-white">
                      {fmtGoldAmount(confirmPrice - confirmOnChain, lang)}{" "}
                      {t(lang, "txGoldUnit")}
                    </dd>
                  </div>
                )}
                <div className="flex items-baseline justify-between gap-3 border-b border-[#4a5fc9]/40 pb-1">
                  <dt className="shrink-0 text-lg leading-5 text-[#cdbcf5]">
                    {t(lang, "txBalanceAfter")}
                  </dt>
                  <dd className="text-right text-xl leading-6 text-white">
                    {fmtGoldAmount(displayGold(game) - confirmPrice, lang)}{" "}
                    {t(lang, "txGoldUnit")}
                  </dd>
                </div>
              </dl>
              {confirmMaxed && (
                <p className="mt-2 text-center text-lg leading-5 text-[#ff6b7a]" role="alert">
                  {t(lang, "shopInstalled", {
                    n: confirmOwned, max: confirmItem.maxStacks ?? 1,
                  })}
                </p>
              )}
            </div>
            <div className="mt-4 flex shrink-0 gap-2">
              <button
                type="button"
                disabled={
                  burnBusy || confirmMaxed ||
                  displayGold(game) < confirmPrice
                }
                onClick={() => {
                  void onBuy(confirmItem.id, qty).then((ok) => {
                    if (ok) setConfirmId(null);
                  });
                }}
                aria-label={t(lang, "buyAria", {
                  item: shopName(lang, confirmItem.id), price: confirmPrice,
                })}
                className="px-btn font-pixel flex-1 bg-[#e04a5a] py-3 text-[10px] text-[#100c26]"
              >
                {pxText(t(lang, "txConfirmBtn"))}
              </button>
              <button
                type="button"
                disabled={burnBusy}
                onClick={() => setConfirmId(null)}
                aria-label={t(lang, "cancel")}
                className="px-btn font-pixel flex-1 bg-[#4a5fc9] py-3 text-[10px] text-white"
              >
                {t(lang, "cancel")}
              </button>
            </div>
          </div>
        </div>
      ), document.body)}
      {items.length === 0 ? (
        <p className="py-6 text-center text-xl text-[#cdbcf5]">{t(lang, "shopNoResults")}</p>
      ) : (
      <ul className="grid gap-2 min-[640px]:grid-cols-2">
        {items.map((item) => {
          const price = shopPrice(game, item);
          const afford = gold >= price;
          const owned = item.kind === "mejora"
            ? (game.upgrades?.[item.id] ?? 0)
            : (game.inventory[item.id] ?? 0);
          const maxed = item.kind === "mejora" && owned >= (item.maxStacks ?? 1);
          const usableHere = (item.kind === "consumible" && !item.targetOrc) && owned > 0;
          return (
            <li key={item.id} className="flex items-center gap-3 border-[3px] border-black bg-[#100c26] px-2 py-2">
              <PxIcon name={item.icon} size={38} animated glow={item.rarity ? RARITY_COLORS[item.rarity] : undefined} />
              <div className="min-w-0 flex-1">
                <p className="font-pixel text-[9px] leading-4 text-white">
                  {pxText(shopName(lang, item.id).toUpperCase())}
                  {item.rarity && (
                    <span className="ml-2 px-1 py-px text-[7px]" style={{ backgroundColor: RARITY_COLORS[item.rarity], color: "#100c26" }}>
                      {pxText(rarityName(lang, item.rarity).toUpperCase())}
                    </span>
                  )}
                  {owned > 0 && (
                    <span className="ml-2 text-[#a7f070]">
                      {item.kind === "mejora"
                        ? t(lang, "shopInstalled", { n: owned, max: item.maxStacks ?? 1 })
                        : t(lang, "shopOwned", { n: owned })}
                    </span>
                  )}
                </p>
                <p className="text-lg leading-5 text-[#cdbcf5]">{shopDesc(lang, item.id)}</p>
                {!afford && !maxed && (
                  <p className="text-base leading-4 text-[#ff6b7a]">
                    {t(lang, "shopAffordNo", { n: fmt(price - gold, lang) })}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-col gap-1.5">
                <button
                  type="button"
                  disabled={!afford || maxed || burnBusy}
                  onClick={() => { setQty(1); setConfirmId(item.id); }}
                  aria-label={t(lang, "buyAria", { item: shopName(lang, item.id), price })}
                  className="px-btn font-pixel bg-[#38b764] px-2.5 py-2.5 text-[8px] leading-4 text-[#100c26]"
                >
                  {t(lang, "buy")}
                  <span className="mt-1 flex justify-center">
                    <GoldCost amount={price} game={game} lang={lang} />
                  </span>
                </button>
                {usableHere && (
                  <button
                    type="button"
                    onClick={() => onUse(item.id)}
                    aria-label={t(lang, "shopUseAria", { item: shopName(lang, item.id) })}
                    className="px-btn font-pixel bg-[#7c3aed] px-2.5 py-2 text-[8px] text-white"
                  >
                    {t(lang, "shopUse")} x{owned}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      )}
    </div>
  );
}

function MercadoSheet({
  game, lang, now, onSell,
}: {
  game: GameState;
  lang: Lang;
  now: number;
  onSell: (r: "comida" | "agua" | "energia" | "minerales", qty: number) => void;
}) {
  const resources = ["minerales", "comida", "agua", "energia"] as const;
  const nextHour = 60 - new Date(now).getMinutes();
  // Venta automática (v0.561): nivel, umbral y parte según el
  // Mercado y los mercaderes presentes; última venta si hubo.
  const auto = marketAutoInfo(game, now);
  const last = game.marketAutoLast;
  const dec = (v: number) =>
    v.toFixed(1).replace(".", lang === "es" ? "," : ".");
  const pctText = (v: number) =>
    `${v >= 0 ? "+" : "-"}${dec(Math.abs(v))}%`;
  const numText = (v: number) =>
    Number.isInteger(v) ? String(v) : dec(v);
  return (
    <div>
      <p className="mb-2 text-xl leading-6 text-[#cdbcf5]">
        {t(lang, "marketIntro", { min: nextHour })}{" "}
        <span className="inline-flex items-center gap-1.5 align-middle">
          <PxIcon name="hierro" size={18} />
          <span className="font-pixel text-[11px] text-[#dbe4ff]">{fmt(game.resources.hierro, lang)}</span>
        </span>
      </p>
      <p className="mb-3 text-lg leading-5 text-[#a7f070]">
        {auto.workers > 0
          ? t(lang, "marketAuto", {
              level: auto.level, min: auto.minPremiumPct,
              pct: numText(auto.surplusPct),
            })
          : t(lang, "marketAutoNoWorkers", {
              level: auto.level, min: auto.minPremiumPct,
            })}
        {last && (
          <span className="block text-[#cdbcf5]">
            {t(lang, "marketAutoLast", {
              qty: last.qty,
              resource: resourceName(lang, last.resource).toLowerCase(),
              iron: dec(last.iron),
              premium: Math.round(last.premiumPct),
            })}
          </span>
        )}
      </p>
      <ul className="space-y-2">
        {resources.map((r) => {
          const { price, trend, changePct, premiumPct } = marketPrice(r, now);
          const stock = Math.floor(game.resources[r]);
          const goodPrice = premiumPct >= auto.minPremiumPct;
          return (
            <li key={r} className="border-[3px] border-black bg-[#100c26] px-2 py-2">
              <div className="flex items-center gap-3">
                <PxIcon name={r} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="font-pixel text-[9px] leading-4 text-white">
                    {pxText(resourceName(lang, r).toUpperCase())} · {fmt(stock, lang)} {t(lang, "unitsShort")}
                  </p>
                  <p className="text-lg leading-5 text-[#cdbcf5]">
                    {t(lang, "priceLine")} <span className="text-[#dbe4ff]">{t(lang, "goldPerUnit", { price: price.toFixed(2) })}</span>{" "}
                    <span className={trend >= 0 ? "text-[#a7f070]" : "text-[#ef7d57]"}>
                      {t(lang, trend >= 0 ? "rising" : "falling")} {pctText(changePct)}
                    </span>
                    {goodPrice && (
                      <span className="text-[#ffcd75]">
                        {" "}· {t(lang, "marketGoodPrice")} ({pctText(premiumPct)})
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {[10, 50, stock].map((qty, idx) => {
                  const label = idx === 2 ? t(lang, "sellAll", { n: stock }) : t(lang, "sellQty", { n: qty });
                  const sellQty = idx === 2 ? stock : qty;
                  return (
                    <button
                      key={label}
                      type="button"
                      disabled={stock <= 0 || sellQty <= 0}
                      onClick={() => onSell(r, sellQty)}
                      aria-label={t(lang, "sellAria", { qty: sellQty, resource: resourceName(lang, r).toLowerCase(), gold: (Math.min(sellQty, stock) * price).toFixed(1) })}
                      className="px-btn font-pixel bg-[#ffcd75] px-1 py-2.5 text-[8px] leading-4 text-[#100c26]"
                    >
                      {label}
                      <span className="block text-[7px] text-[#5d275d]">
                        +{(Math.min(sellQty, stock) * price).toFixed(1)} {t(lang, "ironUpper")}
                      </span>
                    </button>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ObjetivosSheet({
  game, lang, onClaim, onClaimMission, onRerollMissions,
}: {
  game: GameState;
  lang: Lang;
  onClaim: (id: string) => void;
  onClaimMission: (period: MissionPeriod, id: string) => void;
  onRerollMissions: (period: MissionPeriod) => void;
}) {
  const [tab, setTab] = useState<MissionPeriod | "unique">("daily");
  // Reclamo con confirmación: primer toque pregunta, segundo cobra.
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const now = Date.now();
  const fmtLeft = (ms: number) => {
    const total = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(total / 86400);
    const h = Math.floor((total % 86400) / 3600);
    const m = Math.floor((total % 3600) / 60);
    const sec = total % 60;
    if (d > 0) return `${d}d ${h}h ${String(m).padStart(2, "0")}m`;
    if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
    return `${m}m ${String(sec).padStart(2, "0")}s`;
  };
  const tabs: { id: MissionPeriod | "unique"; label: string; badge: number }[] = [
    {
      id: "daily", label: t(lang, "tabDaily"),
      badge: activeMissions(game, "daily", now).filter((m) => m.done && !m.claimed).length,
    },
    {
      id: "weekly", label: t(lang, "tabWeekly"),
      badge: activeMissions(game, "weekly", now).filter((m) => m.done && !m.claimed).length,
    },
    {
      id: "unique", label: t(lang, "tabUnique"),
      badge: OBJECTIVES.filter(
        (o) => !game.objectivesClaimed.includes(o.id) && o.progress(game).cur >= o.progress(game).target,
      ).length,
    },
  ];
  const claimButton = (
    key: string, reward: number, text: string, onConfirm: () => void, goldReward = 0,
  ) => confirmId === key ? (
    <span className="flex shrink-0 flex-col gap-1.5">
      <span className="text-center text-base leading-4 text-[#ffcd75]">
        {t(lang, "claimConfirmQ", { n: fmt(reward, lang) })}
        {goldReward > 0 && <> {t(lang, "missionGoldExtra", { n: goldReward })}</>}
      </span>
      <span className="flex gap-1.5">
        <button
          type="button"
          onClick={() => { setConfirmId(null); onConfirm(); }}
          aria-label={t(lang, "claimAria", { n: reward, text })}
          className="px-btn font-pixel bg-[#a7f070] px-2 py-2 text-[8px] leading-4 text-[#100c26]"
        >
          {t(lang, "claimConfirmYes")}
        </button>
        <button
          type="button"
          onClick={() => setConfirmId(null)}
          aria-label={t(lang, "cancel")}
          className="px-btn font-pixel bg-[#3b5dc9] px-2 py-2 text-[8px] leading-4 text-white"
        >
          {t(lang, "cancel")}
        </button>
      </span>
    </span>
  ) : (
    <button
      type="button"
      onClick={() => setConfirmId(key)}
      aria-label={t(lang, "claimAria", { n: reward, text })}
      className="px-btn font-pixel px-blink shrink-0 bg-[#ffcd75] px-2.5 py-2.5 text-[8px] leading-4 text-[#100c26]"
    >
      {t(lang, "claimBtn")}
      <span className="mt-1 flex items-center justify-center gap-1.5">
        <IronCost amount={reward} game={game} lang={lang} />
        {goldReward > 0 && (
          <span className="flex items-center gap-1 text-[#ffcd75]">
            <PxIcon name="oro" size={16} />
            <span className="font-pixel text-[9px]">{goldReward}</span>
          </span>
        )}
      </span>
    </button>
  );
  return (
    <div>
      <div className="mb-3 flex gap-2" role="tablist" aria-label={t(lang, "questsTitle")}>
        {tabs.map(({ id, label, badge }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => { setTab(id); setConfirmId(null); }}
            className={`px-btn font-pixel relative flex-1 py-3 text-[9px] ${tab === id ? "bg-[#ffcd75] text-[#100c26]" : "bg-[#3b5dc9] text-white"}`}
            style={tab === id ? { outline: "3px solid #a7f070", outlineOffset: -3 } : undefined}
          >
            {pxText(label)}
            {badge > 0 && (
              <span className="font-pixel px-blink absolute -right-1.5 -top-1.5 z-10 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-white bg-[#c22e2e] px-1 text-[9px] text-white">
                {badge}
              </span>
            )}
          </button>
        ))}
      </div>
      <p className="mb-1 text-center text-lg leading-5 text-[#cdbcf5]">
        {tab === "daily"
          ? t(lang, "dailyReset", { time: fmtLeft(nextDailyReset(now) - now) })
          : tab === "weekly"
            ? t(lang, "weeklyReset", { time: fmtLeft(nextWeeklyReset(now) - now) })
            : t(lang, "uniqueHint")}
      </p>
      {tab !== "unique" && (
        <>
          <button
            type="button"
            disabled={
              displayGold(game) < REROLL_MISSIONS_GOLD_COST[tab] ||
              activeMissions(game, tab, now).every((m) => m.claimed)
            }
            onClick={() => { setConfirmId(null); onRerollMissions(tab); }}
            aria-label={t(lang, "rerollMissionsAria", { n: REROLL_MISSIONS_GOLD_COST[tab] })}
            className="px-btn font-pixel mb-3 flex w-full items-center justify-center gap-2 bg-[#8b2fc9] py-2.5 text-[9px] text-white"
          >
            <PxIcon name="oro" size={18} />
            {pxText(t(lang, "rerollMissionsBtn", { n: REROLL_MISSIONS_GOLD_COST[tab] }))}
          </button>
        </>
      )}
      {tab !== "unique" ? (
        <ul className="space-y-2">
          {activeMissions(game, tab, now).map(({ id, type, cur, target, reward, goldReward, claimed, done }) => (
            <li
              key={id}
              className={`border-[3px] border-black px-2 py-2 ${claimed ? "bg-[#100c26] opacity-55" : "bg-[#100c26]"}`}
            >
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xl leading-6 text-white">
                    {claimed ? "✓ " : ""}{missionText(lang, type, target, tab)}
                  </p>
                  <p className="text-lg leading-5 text-[#cdbcf5]">
                    {fmt(Math.min(cur, target), lang)}/{fmt(target, lang)} · {t(lang, "rewardLine", { n: fmt(reward, lang) })}
                    {goldReward > 0 && (
                      <span className="text-[#ffcd75]"> {t(lang, "missionGoldExtra", { n: goldReward })}</span>
                    )}
                  </p>
                  <div className="mt-1">
                    <Bar value={cur} max={target} color={done ? "#a7f070" : tab === "daily" ? "#41a6f6" : "#c084fc"} />
                  </div>
                </div>
                {done && !claimed && claimButton(
                  `${tab}:${id}`, reward, missionText(lang, type, target, tab),
                  () => onClaimMission(tab, id), goldReward,
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="space-y-2">
          {OBJECTIVES.map((obj) => {
            const p = obj.progress(game);
            const claimed = game.objectivesClaimed.includes(obj.id);
            const done = p.cur >= p.target;
            return (
              <li
                key={obj.id}
                className={`border-[3px] border-black px-2 py-2 ${claimed ? "bg-[#100c26] opacity-55" : "bg-[#100c26]"}`}
              >
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xl leading-6 text-white">
                      {claimed ? "✓ " : ""}{objectiveText(lang, obj.id)}
                    </p>
                    <p className="text-lg leading-5 text-[#cdbcf5]">
                      {fmt(Math.min(p.cur, p.target), lang)}/{fmt(p.target, lang)} · {t(lang, "objectiveReward", { n: fmt(obj.reward, lang), gold: objectiveGoldReward(obj) })}
                    </p>
                    <div className="mt-1">
                      <Bar value={p.cur} max={p.target} color={done ? "#a7f070" : "#41a6f6"} />
                    </div>
                  </div>
                  {done && !claimed && claimButton(
                    `unique:${obj.id}`, obj.reward, objectiveText(lang, obj.id),
                    () => onClaim(obj.id), objectiveGoldReward(obj),
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}


// ------------------------------------------------------------ anuncios
// Novedades del juego: cada actualización se describe aquí con su
// fecha y hora de lanzamiento. De ahora en adelante, cada
// actualización añade su entrada al principio de esta lista.
interface NewsEntry {
  date: string; // AAAA-MM-DD
  time: string; // HH:MM
  title: Record<Lang, string>;
  body: Record<Lang, string>;
}
const NEWS: NewsEntry[] = [
  {
    date: "2026-12-24", time: "19:41",
    title: { es: "v0.593 — Auditoría", en: "v0.593 — Audit" },
    body: {
      es: "Hallazgos corregidos.",
      en: "Findings fixed.",
    },
  },
  {
    date: "2026-12-24", time: "18:05",
    title: { es: "v0.583 — Combate", en: "v0.583 — Combat" },
    body: {
      es: "Patadas y defensores.",
      en: "Kicks and defenders.",
    },
  },
  {
    date: "2026-12-24", time: "17:45",
    title: { es: "v0.582 — Demo", en: "v0.582 — Demo" },
    body: {
      es: "Movimientos con demostración.",
      en: "Movements with a demo.",
    },
  },
  {
    date: "2026-12-24", time: "16:54",
    title: { es: "v0.581 — Salas", en: "v0.581 — Rooms" },
    body: {
      es: "Salas ajustadas.",
      en: "Rooms adjusted.",
    },
  },
  {
    date: "2026-12-24", time: "16:45",
    title: { es: "v0.571 — Salas", en: "v0.571 — Rooms" },
    body: {
      es: "Cargos con función real.",
      en: "Jobs with a real function.",
    },
  },
  {
    date: "2026-12-24", time: "16:38",
    title: { es: "v0.561 — Mercado", en: "v0.561 — Market" },
    body: {
      es: "Venta automática de recursos.",
      en: "Automatic resource sales.",
    },
  },
  {
    date: "2026-12-24", time: "16:25",
    title: { es: "v0.551 — Salas", en: "v0.551 — Rooms" },
    body: {
      es: "Orcos usando salas.",
      en: "Orcs using rooms.",
    },
  },
  {
    date: "2026-12-24", time: "14:35",
    title: { es: "v0.541 — Salas", en: "v0.541 — Rooms" },
    body: {
      es: "Logs de uso por sala.",
      en: "Room usage logs.",
    },
  },
  {
    date: "2026-12-24", time: "14:02",
    title: { es: "v0.531 — Cueva", en: "v0.531 — Cave" },
    body: {
      es: "Hongos y cadenas nuevos.",
      en: "New mushrooms and chains.",
    },
  },
  {
    date: "2026-12-24", time: "12:52",
    title: { es: "v0.530 — Estadísticas", en: "v0.530 — Statistics" },
    body: {
      es: "Datos corregidos.",
      en: "Data corrected.",
    },
  },
  {
    date: "2026-12-24", time: "12:40",
    title: { es: "v0.529 — Estadísticas", en: "v0.529 — Statistics" },
    body: {
      es: "Nueva página /statistics.",
      en: "New /statistics page.",
    },
  },
  {
    date: "2026-12-24", time: "11:32",
    title: { es: "v0.519 — Banco", en: "v0.519 — Bank" },
    body: {
      es: "Tope diario 10.000.",
      en: "Daily cap 10,000.",
    },
  },
  {
    date: "2026-12-24", time: "11:20",
    title: { es: "v0.509 — Tienda", en: "v0.509 — Shop" },
    body: {
      es: "Compra sin cuelgues.",
      en: "No more stuck purchases.",
    },
  },
  {
    date: "2026-12-24", time: "11:05",
    title: { es: "v0.508 — Tienda", en: "v0.508 — Shop" },
    body: {
      es: "Compra corregida.",
      en: "Purchase fixed.",
    },
  },
  {
    date: "2026-12-24", time: "10:40",
    title: { es: "v0.507 — Tienda", en: "v0.507 — Shop" },
    body: {
      es: "Compras seguidas corregidas.",
      en: "Back-to-back purchases fixed.",
    },
  },
  {
    date: "2026-12-24", time: "10:00",
    title: { es: "v0.506 — Banco", en: "v0.506 — Bank" },
    body: {
      es: "1 clic sin firmas.",
      en: "1-click, no signatures.",
    },
  },
  {
    date: "2026-12-24", time: "09:30",
    title: { es: "v0.505 — Banco", en: "v0.505 — Bank" },
    body: {
      es: "1 solo clic activo.",
      en: "1-click active.",
    },
  },
  {
    date: "2026-12-24", time: "09:19",
    title: { es: "v0.495 — Banco", en: "v0.495 — Bank" },
    body: {
      es: "Banco nuevo activo.",
      en: "New Bank active.",
    },
  },
  {
    date: "2026-12-24", time: "09:05",
    title: { es: "v0.494 — Banco", en: "v0.494 — Bank" },
    body: {
      es: "1 solo clic onchain.",
      en: "1-click on-chain.",
    },
  },
  {
    date: "2026-12-24", time: "09:00",
    title: { es: "v0.484 — Banco", en: "v0.484 — Bank" },
    body: {
      es: "Historial limpio.",
      en: "Clean history.",
    },
  },
  {
    date: "2026-12-24", time: "08:32",
    title: { es: "v0.483 — Mejoras", en: "v0.483 — Improvements" },
    body: {
      es: "Combate, expedición y 1 clic.",
      en: "Combat, expedition and 1-click.",
    },
  },
  {
    date: "2026-12-24", time: "07:48",
    title: { es: "v0.473 — Tienda", en: "v0.473 — Shop" },
    body: {
      es: "Compras y reclamo corregidos.",
      en: "Purchases and claim fixed.",
    },
  },
  {
    date: "2026-12-24", time: "00:10",
    title: { es: "v0.472 — Fundición", en: "v0.472 — Smeltery" },
    body: {
      es: "Reclamo completo.",
      en: "Complete claim.",
    },
  },
  {
    date: "2026-12-23", time: "23:42",
    title: { es: "v0.471 — Historial", en: "v0.471 — History" },
    body: {
      es: "Historial de hierro completo.",
      en: "Complete iron history.",
    },
  },
  {
    date: "2026-12-23", time: "22:39",
    title: { es: "v0.470 — Mayordomo", en: "v0.470 — Butler" },
    body: {
      es: "Nueva sala premium.",
      en: "New premium room.",
    },
  },
  {
    date: "2026-12-23", time: "19:07",
    title: { es: "v0.460 — Auditoría", en: "v0.460 — Audit" },
    body: {
      es: "Hallazgos corregidos.",
      en: "Findings fixed.",
    },
  },
  {
    date: "2026-12-23", time: "17:31",
    title: { es: "v0.450 — Banco", en: "v0.450 — Bank" },
    body: {
      es: "Confirmaciones y Banco limpios.",
      en: "Clean confirmations and Bank.",
    },
  },
  {
    date: "2026-12-23", time: "16:46",
    title: { es: "v0.443 — Banco", en: "v0.443 — Bank" },
    body: {
      es: "Etiquetas corregidas.",
      en: "Labels fixed.",
    },
  },
  {
    date: "2026-12-23", time: "16:36",
    title: { es: "v0.442 — Paquetes", en: "v0.442 — Packages" },
    body: {
      es: "Cinco paquetes activos.",
      en: "Five packages active.",
    },
  },
  {
    date: "2026-12-23", time: "16:33",
    title: { es: "v0.441 — Paquetes", en: "v0.441 — Packages" },
    body: {
      es: "Cinco paquetes de oro.",
      en: "Five gold packages.",
    },
  },
  {
    date: "2026-12-23", time: "16:20",
    title: { es: "v0.440 — Mejoras", en: "v0.440 — Improvements" },
    body: {
      es: "Avisos, filtros y animaciones.",
      en: "Alerts, filters and animations.",
    },
  },
  {
    date: "2026-12-23", time: "15:46",
    title: { es: "v0.430 — Combate", en: "v0.430 — Combat" },
    body: {
      es: "Animaciones de ataque mejoradas.",
      en: "Improved attack animations.",
    },
  },
  {
    date: "2026-12-23", time: "15:20",
    title: { es: "v0.420 — Efectos", en: "v0.420 — Effects" },
    body: {
      es: "Efectos pixel mejorados.",
      en: "Improved pixel effects.",
    },
  },
  {
    date: "2026-12-23", time: "15:14",
    title: { es: "v0.410 — Mejoras", en: "v0.410 — Improvements" },
    body: {
      es: "Rendimiento y jugabilidad mejorados.",
      en: "Performance and gameplay improved.",
    },
  },
  {
    date: "2026-12-23", time: "14:40",
    title: { es: "v0.400 — Jefe", en: "v0.400 — Boss" },
    body: {
      es: "Jefe sin tiempo libera la celda.",
      en: "A boss out of time frees the cell.",
    },
  },
  {
    date: "2026-12-23", time: "13:40",
    title: { es: "v0.399 — Piso", en: "v0.399 — Floor" },
    body: {
      es: "Piso pagado se rompe sin volver a cobrar.",
      en: "A paid floor breaks without charging again.",
    },
  },
  {
    date: "2026-12-23", time: "13:30",
    title: { es: "v0.398 — Piso", en: "v0.398 — Floor" },
    body: {
      es: "Orcos picando el piso visibles.",
      en: "Orcs picking the floor now visible.",
    },
  },
  {
    date: "2026-12-23", time: "13:20",
    title: { es: "v0.397 — Gastos", en: "v0.397 — Spending" },
    body: {
      es: "Gasto de oro corregido.",
      en: "Gold spending fixed.",
    },
  },
  {
    date: "2026-12-23", time: "13:07",
    title: { es: "v0.396 — Banco", en: "v0.396 — Bank" },
    body: {
      es: "Precio del oro corregido en cadena.",
      en: "Gold price fixed on-chain.",
    },
  },
  {
    date: "2026-12-23", time: "13:03",
    title: { es: "v0.395 — Precio", en: "v0.395 — Price" },
    body: {
      es: "Oro a 0,005 USDC base.",
      en: "Gold at 0.005 USDC base.",
    },
  },
  {
    date: "2026-12-23", time: "12:57",
    title: { es: "v0.394 — Banco nuevo", en: "v0.394 — New bank" },
    body: {
      es: "GGOLD y compras en USDC activas.",
      en: "GGOLD and USDC purchases live.",
    },
  },
  {
    date: "2026-12-23", time: "12:47",
    title: { es: "v0.384 — Hospital y cargos", en: "v0.384 — Hospital and roles" },
    body: {
      es: "Hospital premium, taberna y límites por sala.",
      en: "Premium hospital, tavern and room limits.",
    },
  },
  {
    date: "2026-12-23", time: "12:09",
    title: { es: "v0.374 — Imágenes", en: "v0.374 — Images" },
    body: {
      es: "Imágenes en AVIF, carga más rápido.",
      en: "Images in AVIF, faster loading.",
    },
  },
  {
    date: "2026-12-23", time: "12:06",
    title: { es: "v0.373 — Visual", en: "v0.373 — Visual" },
    body: {
      es: "Sin neblina amarilla.",
      en: "No yellow fog.",
    },
  },
  {
    date: "2026-12-23", time: "11:53",
    title: { es: "v0.372 — Mantenimiento", en: "v0.372 — Maintenance" },
    body: {
      es: "El juego está en mantenimiento.",
      en: "The game is under maintenance.",
    },
  },
  {
    date: "2026-12-23", time: "11:39",
    title: { es: "v0.371 — Guardado", en: "v0.371 — Saving" },
    body: {
      es: "Guardado corregido de verdad.",
      en: "Saving truly fixed.",
    },
  },
  {
    date: "2026-12-23", time: "11:22",
    title: { es: "v0.370 — Token nuevo", en: "v0.370 — New token" },
    body: {
      es: "Ghorzun Gold (GGOLD) con logo.",
      en: "Ghorzun Gold (GGOLD) with logo.",
    },
  },
  {
    date: "2026-12-23", time: "10:44",
    title: { es: "v0.360 — USDC", en: "v0.360 — USDC" },
    body: {
      es: "El Banco aceptará USDC además de ETH.",
      en: "The Bank will accept USDC as well as ETH.",
    },
  },
  {
    date: "2026-12-23", time: "10:34",
    title: { es: "v0.350 — Historial", en: "v0.350 — History" },
    body: {
      es: "Cada gasto de oro queda registrado.",
      en: "Every gold spend is recorded.",
    },
  },
  {
    date: "2026-12-23", time: "09:39",
    title: { es: "v0.349 — Salas nuevas", en: "v0.349 — New rooms" },
    body: {
      es: "Clanes, expedición y mercado en salas.",
      en: "Clans, expeditions and market in rooms.",
    },
  },
  {
    date: "2026-12-23", time: "09:13",
    title: { es: "v0.339 — Fundición", en: "v0.339 — Smeltery" },
    body: {
      es: "Fundición pide orcos nivel 10 y 3 habilidades en 8.",
      en: "The Smeltery needs LV 10 orcs with 3 skills at 8.",
    },
  },
  {
    date: "2026-12-23", time: "09:11",
    title: { es: "v0.338 — Orcos", en: "v0.338 — Orcs" },
    body: {
      es: "Los orcos piden más XP por nivel.",
      en: "Orcs need more XP per level.",
    },
  },
  {
    date: "2026-12-23", time: "09:10",
    title: { es: "v0.337 — Niveles", en: "v0.337 — Levels" },
    body: {
      es: "Subir de nivel cuesta más XP.",
      en: "Leveling up costs more XP.",
    },
  },
  {
    date: "2026-12-23", time: "08:30",
    title: { es: "v0.336 — Auditoría completa", en: "v0.336 — Full audit" },
    body: {
      es: "También los bajos corregidos.",
      en: "Low findings fixed too.",
    },
  },
  {
    date: "2026-12-23", time: "08:16",
    title: { es: "v0.326 — Auditoría corregida", en: "v0.326 — Audit fixed" },
    body: {
      es: "Altos y medios cerrados.",
      en: "High and medium findings closed.",
    },
  },
  {
    date: "2026-12-22", time: "20:42",
    title: { es: "v0.316 — Aceleración", en: "v0.316 — Speed-up" },
    body: {
      es: "Acelerar excavación funciona con tu saldo.",
      en: "Speeding up digging works with your balance.",
    },
  },
  {
    date: "2026-12-22", time: "19:23",
    title: { es: "v0.315 — Ataques offline", en: "v0.315 — Offline attacks" },
    body: {
      es: "Los enemigos también atacan mientras no estás.",
      en: "Enemies also attack while you're away.",
    },
  },
  {
    date: "2026-12-22", time: "19:16",
    title: { es: "v0.314 — Menos consumo", en: "v0.314 — Less usage" },
    body: {
      es: "Servidor optimizado para no pausarse.",
      en: "Server optimized so it does not pause.",
    },
  },
  {
    date: "2026-12-22", time: "18:55",
    title: { es: "v0.313 — Oro sin pérdidas", en: "v0.313 — No lost gold" },
    body: {
      es: "Cada gasto de oro queda registrado.",
      en: "Every gold spend is recorded.",
    },
  },
  {
    date: "2026-12-22", time: "18:31",
    title: { es: "v0.312 — Rendimiento", en: "v0.312 — Performance" },
    body: {
      es: "El juego ya no se queda pegado.",
      en: "The game no longer freezes.",
    },
  },
  {
    date: "2026-12-22", time: "17:45",
    title: { es: "v0.311 — Auditoría corregida", en: "v0.311 — Audit fixed" },
    body: {
      es: "Inventario verificable y comercio recuperable.",
      en: "Verifiable inventory and recoverable trade.",
    },
  },
  {
    date: "2026-12-22", time: "17:18",
    title: { es: "v0.301 — Auditoría corregida", en: "v0.301 — Audit fixed" },
    body: {
      es: "Comercio cerrado y Banco estable.",
      en: "Trade closed and a stable Bank.",
    },
  },
  {
    date: "2026-12-22", time: "16:20",
    title: { es: "v0.291 — Documentación nueva", en: "v0.291 — New documentation" },
    body: {
      es: "Guía clara con imágenes de salas y enemigos.",
      en: "A clear guide with pictures of rooms and enemies.",
    },
  },
  {
    date: "2026-12-22", time: "16:03",
    title: { es: "v0.290 — Cuenta de combate", en: "v0.290 — Combat timer" },
    body: {
      es: "La cuenta empieza al atacar, como pediste.",
      en: "The timer starts when the enemy attacks, as you asked.",
    },
  },
  {
    date: "2026-12-22", time: "15:56",
    title: { es: "v0.289 — Comercio corregido", en: "v0.289 — Trade fixed" },
    body: {
      es: "Tus ítems se pueden vender sin errores.",
      en: "Your items can be sold without errors.",
    },
  },
  {
    date: "2026-12-22", time: "15:44",
    title: { es: "v0.288 — Auditoría completa corregida", en: "v0.288 — Full audit fixed" },
    body: {
      es: "Economía cerrada, estados recuperables y saldo único.",
      en: "Closed economy, recoverable states and one balance.",
    },
  },
  {
    date: "2026-12-22", time: "15:25",
    title: { es: "v0.278 — Scroll fluido y paneles", en: "v0.278 — Smooth scrolling and panels" },
    body: {
      es: "Clan, comercio y ficha del orco rediseñados.",
      en: "Clan, trade and the orc card redesigned.",
    },
  },
  {
    date: "2026-12-22", time: "14:57",
    title: { es: "v0.268 — Patrullas, bebés y armería", en: "v0.268 — Patrols, babies and armory" },
    body: {
      es: "Vigilancia patrulla, tesorería con depósito y scroll suave.",
      en: "Watch patrols, treasury deposits and smooth scrolling.",
    },
  },
  {
    date: "2026-12-22", time: "14:06",
    title: { es: "v0.258 — Ascensor eliminado", en: "v0.258 — Elevator removed" },
    body: {
      es: "La sala Ascensor ya no existe; reembolso si la tenías.",
      en: "The Elevator room no longer exists; refund if you had it.",
    },
  },
  {
    date: "2026-12-22", time: "13:47",
    title: { es: "v0.257 — Aceleración corregida", en: "v0.257 — Speed-up fixed" },
    body: {
      es: "Acelerar excavación funciona con tu saldo del Banco.",
      en: "Speeding up digging works with your Bank balance.",
    },
  },
  {
    date: "2026-12-22", time: "13:37",
    title: { es: "v0.256 — Paneles compactos", en: "v0.256 — Compact panels" },
    body: {
      es: "Excavar y Banco sin texto innecesario; aceleración corregida.",
      en: "Digging and Bank without needless text; speed-up fixed.",
    },
  },
  {
    date: "2026-12-22", time: "13:10",
    title: { es: "v0.255 — Auditoría corregida y más profundidad", en: "v0.255 — Audit fixed and deeper floors" },
    body: {
      es: "Comercio seguro, salas optimizadas y pisos más profundos.",
      en: "Safe trading, optimized rooms and deeper floors.",
    },
  },
  {
    date: "2026-12-22", time: "11:34",
    title: { es: "v0.245 — Carga por wallet corregida", en: "v0.245 — Wallet save loading fixed" },
    body: {
      es: "Tu progreso de la BD manda sobre el guardado local.",
      en: "Your database progress wins over the local save.",
    },
  },
  {
    date: "2026-12-22", time: "11:26",
    title: { es: "v0.244 — Restauración de partida", en: "v0.244 — Save restored" },
    body: {
      es: "Progreso recuperado para cuentas afectadas.",
      en: "Progress recovered for affected accounts.",
    },
  },
  {
    date: "2026-12-22", time: "11:17",
    title: { es: "v0.243 — Partidas sincronizadas", en: "v0.243 — Saves in sync" },
    body: {
      es: "Tu partida se carga por wallet, sin empezar de cero.",
      en: "Your save loads by wallet, without starting from zero.",
    },
  },
  {
    date: "2026-12-22", time: "11:05",
    title: { es: "v0.242 — Excava hacia abajo", en: "v0.242 — Excava hacia abajo" },
    body: {
      es: "Vista vertical, excavación con orcos, pisos profundos, clanes y expediciones.",
      en: "Vista vertical, excavación con orcos, pisos profundos, clanes y expediciones.",
    },
  },
  {
    date: "2026-12-22", time: "10:22",
    title: { es: "v0.232 — Banco activo: un solo saldo", en: "v0.232 — Bank live: one balance" },
    body: {
      es: "Comprar, vender e historial en cadena. Reclama tu migración.",
      en: "Buy, sell and history on-chain. Claim your migration.",
    },
  },
  {
    date: "2026-12-22", time: "10:13",
    title: { es: "v0.223 — Contrato Banco listo", en: "v0.223 — Bank contract ready" },
    body: {
      es: "Un solo saldo de oro en cadena, pendiente de despliegue.",
      en: "One on-chain gold balance, pending deployment.",
    },
  },
  {
    date: "2026-12-22", time: "10:03",
    title: { es: "v0.222 — Banco más claro", en: "v0.222 — Clearer Bank" },
    body: {
      es: "Oro en juego y GGOLD en wallet separados.",
      en: "In-game gold and wallet GGOLD, separated.",
    },
  },
  {
    date: "2026-12-22", time: "08:11",
    title: { es: "v0.221 — V7 activo con token nuevo", en: "v0.221 — V7 live with a new token" },
    body: {
      es: "Reclama tu migración entregando el oro anterior.",
      en: "Claim your migration by handing over your old gold.",
    },
  },
  {
    date: "2026-12-22", time: "08:01",
    title: { es: "v0.220 — Auditoría de seguridad corregida", en: "v0.220 — Security audit fixed" },
    body: {
      es: "Doble gasto cerrado, sesiones seguras y fundición protegida.",
      en: "Double-spending closed, secure sessions and a protected smeltery.",
    },
  },
  {
    date: "2026-12-22", time: "06:05",
    title: { es: "v0.210 — Fundición: mint al reclamar", en: "v0.210 — Smeltery: mint on claim" },
    body: {
      es: "Al reclamar, tu oro se mintea en cadena y ves la transacción.",
      en: "Claiming mints your gold on-chain and shows the transaction.",
    },
  },
  {
    date: "2026-12-22", time: "02:02",
    title: { es: "v0.209 — Fundición: claim desde 1 oro", en: "v0.209 — Smeltery: claim from 1 gold" },
    body: {
      es: "Reclamar mintea tu oro. Mejorar la Fundición quema el oro al instante.",
      en: "Claiming mints your gold. Upgrading the Smeltery burns the gold instantly.",
    },
  },
  {
    date: "2026-12-22", time: "01:26",
    title: { es: "v0.208 — Banco abierto con el V6", en: "v0.208 — Bank open with V6" },
    body: {
      es: "Token nuevo: reclama tu migración. Retirar cobra 30% a tesorería.",
      en: "New token: claim your migration. Withdrawing charges 30% to treasury.",
    },
  },
  {
    date: "2026-12-22", time: "01:20",
    title: { es: "v0.207 — Contrato V6 desplegado", en: "v0.207 — V6 contract deployed" },
    body: {
      es: "Retirar cobrará 30% a tesorería. El Banco abre al activarse el minter.",
      en: "Withdrawing will charge 30% to treasury. The Bank opens when the minter activates.",
    },
  },
  {
    date: "2026-12-22", time: "00:30",
    title: { es: "v0.206 — Segunda auditoría corregida", en: "v0.206 — Second audit fixed" },
    body: {
      es: "Arbitraje cerrado, liquidez protegida, botín reequilibrado y sin colapso energético.",
      en: "Arbitrage closed, liquidity protected, loot rebalanced and no energy collapse.",
    },
  },
  {
    date: "2026-12-21", time: "23:27",
    title: { es: "v0.196 — Banco de oro", en: "v0.196 — Gold bank" },
    body: {
      es: "La tienda de oro ahora es el Banco: depositar, retirar e historial de 10 en 10. Orcos en descanso ya no animan trabajo.",
      en: "The gold shop is now the Bank: deposit, withdraw and history 10 at a time. Resting orcs no longer animate work.",
    },
  },
  {
    date: "2026-12-21", time: "23:01",
    title: { es: "v0.186 — Comprar quema el oro al instante", en: "v0.186 — Buying burns gold instantly" },
    body: {
      es: "Comprar quema el oro en la misma compra y se confirma en ventana emergente: hasta 5 ítems por transacción con una sola quema, entrega solo al confirmarse en cadena.",
      en: "Buying burns gold in the same purchase, confirmed in a pop-up window: up to 5 items per transaction with a single burn, delivered only once it confirms on-chain.",
    },
  },
  {
    date: "2026-12-21", time: "18:28",
    title: { es: "v0.185 — Compra de oro con el contrato V5", en: "v0.185 — Gold buying on the V5 contract" },
    body: {
      es: "Fuera el simulador: los paquetes se leen del contrato V5 con reintento de RPC y la compra mintea tu oro con reparto 60/30/10.",
      en: "Simulator removed: packages are read from the V5 contract with RPC retry and buying mints your gold with the 60/30/10 split.",
    },
  },
  {
    date: "2026-12-21", time: "18:06",
    title: { es: "v0.184 — Contrato V5 activo", en: "v0.184 — V5 contract live" },
    body: {
      es: "La economía pasa al V5: cap de supply, venta de oro, descuento en paquetes grandes y quema forzada al gastar.",
      en: "The economy moves to V5: supply cap, gold selling, big-package discount and forced burn when spending.",
    },
  },
  {
    date: "2026-12-21", time: "18:01",
    title: { es: "v0.183 — Auditoría corregida", en: "v0.183 — Audit fixed" },
    body: {
      es: "Cerrados los exploits de oro gratis y el doble gasto, nivel 15 alcanzable, pool con venta y descuento, misiones y XP reescaladas.",
      en: "Free-gold exploits and double spending closed, level 15 reachable, pool with selling and discount, missions and XP rescaled.",
    },
  },
  {
    date: "2026-12-21", time: "17:38",
    title: { es: "v0.173 — Economía del oro activa en testnet", en: "v0.173 — Gold economy live on testnet" },
    body: {
      es: "Comprar paquetes mintea oro y reparte 60/30/10, gastar quema y la Fundición mintea. Tu oro actual se convierte 1:1.",
      en: "Buying packages mints gold and splits 60/30/10, spending burns and the Smeltery mints. Your current gold converts 1:1.",
    },
  },
  {
    date: "2026-12-21", time: "17:33",
    title: { es: "v0.172 — Prototipo de economía del oro", en: "v0.172 — Gold economy prototype" },
    body: {
      es: "El oro se prepara como token en testnet: comprar mintea y reparte 60/30/10, gastar quema y la Fundición mintea con tope diario",
      en: "Gold is being prepared as a testnet token: buying mints and splits 60/30/10, spending burns and the Smeltery mints with a daily cap",
    },
  },
  {
    date: "2026-12-21", time: "17:15",
    title: { es: "v0.162 — Contrato configurable activo", en: "v0.162 — Configurable contract live" },
    body: {
      es: "Comprar oro pasa por el contrato V3: precios y paquetes se leen de la cadena y se pueden ajustar sin crear contratos nuevos.",
      en: "Buying gold now goes through the V3 contract: prices and packages are read from the chain and can be adjusted without creating new contracts.",
    },
  },
  {
    date: "2026-12-21", time: "17:03",
    title: { es: "v0.161 — Barra arreglada y paquetes con bonus", en: "v0.161 — Top bar fixed and bonus packages" },
    body: {
      es: "La barra superior ya no se solapa, la Fundición consume agua, minerales y hierro, y los paquetes grandes salen más baratos: 110 de oro por 0,5 ETH y 240 por 1,0 ETH",
      en: "The top bar no longer overlaps, the Smeltery uses water, minerals and iron, and the big packages are cheaper: 110 gold for 0.5 ETH and 240 for 1.0 ETH",
    },
  },
  {
    date: "2026-12-21", time: "16:48",
    title: { es: "v0.160 — Fundición más accesible", en: "v0.160 — Smeltery requirement lowered" },
    body: {
      es: "Ahora basta nivel 6 y mínimo 5 en 3 habilidades para trabajar en la Fundición. Su panel lista los orcos que cumplen y permite reasignarlos aunque estén en otra sala.",
      en: "Working in the Smeltery now takes LV 6 and at least 5 in 3 skills. Its panel lists the orcs who qualify and lets you reassign them even from another room.",
    },
  },
  {
    date: "2026-12-21", time: "16:28",
    title: { es: "v0.159 — Cobro por contrato sin límites", en: "v0.159 — Contract payments with no limits" },
    body: {
      es: "Comprar oro pasa por el contrato V2 en Base Sepolia, sin límite diario y con reparto de referidos en la misma transacción.",
      en: "Buying gold now goes through the V2 contract on Base Sepolia, with no daily limit and the referral share paid in the same transaction.",
    },
  },
  {
    date: "2026-12-21", time: "15:59",
    title: { es: "v0.158 — Compra de oro sin límite diario", en: "v0.158 — Gold purchases with no daily limit" },
    body: {
      es: "Por ahora puedes comprar paquetes de oro sin límite diario. La Fundición sigue con su tope diario de producción.",
      en: "For now you can buy gold packages with no daily limit. The Smeltery keeps its daily production cap.",
    },
  },
  {
    date: "2026-12-21", time: "15:57",
    title: { es: "v0.157 — Nueva sala: la Fundición", en: "v0.157 — New room: the Gold Smeltery" },
    body: {
      es: "Con jugador nivel 15 puedes comprar la Fundición: refina hierro y minerales en oro muy despacio, con tope diario. Cada subida cuesta hierro y oro, y solo trabajan orcos nivel 6+ con mínimo 8 en 3 habilidades.",
      en: "At player LV 15 you can buy the Gold Smeltery: it refines iron and minerals into gold very slowly, with a daily cap. Every upgrade costs iron and gold, and only orcs LV 6+ with at least 8 in 3 skills can work there.",
    },
  },
  {
    date: "2026-12-21", time: "15:08",
    title: { es: "v0.147 — Cobro por contrato activo", en: "v0.147 — Contract payments live" },
    body: {
      es: "Comprar oro ya pasa por el contrato en Base Sepolia, que cobra y reparte el 5% de referidos en la misma transacción.",
      en: "Buying gold now goes through the contract on Base Sepolia, which charges and pays the 5% referral share in the same transaction.",
    },
  },
  {
    date: "2026-12-21", time: "14:51",
    title: { es: "v0.146 — Sin Privy: tu wallet manda", en: "v0.146 — No Privy: your wallet rules" },
    body: {
      es: "Ya no hay login por email ni límite de usuarios. Conecta la wallet de tu navegador para jugar y comprar oro directo en cadena.",
      en: "No more email login and no user limit. Connect your browser wallet to play and buy gold straight on-chain.",
    },
  },
  {
    date: "2026-12-21", time: "14:39",
    title: { es: "v0.136 — Firma sin quedarse cargando", en: "v0.136 — Signing no longer hangs" },
    body: {
      es: "La ventana de firma al comprar oro ya no depende de cargar pantallas desde fuera: viene dentro del juego. Si no responde en 60 segundos, verás un aviso claro para reintentar, sin cobro.",
      en: "The signing window when buying gold no longer depends on loading screens from outside: it ships inside the game. If it does not answer within 60 seconds, you will see a clear notice to retry, with no charge.",
    },
  },
  {
    date: "2026-12-21", time: "14:25",
    title: { es: "v0.135 — Compra de oro corregida", en: "v0.135 — Gold purchase fixed" },
    body: {
      es: "La firma de la compra de oro ya funciona con tu wallet. Si algo falla, el aviso será claro y no se cobra nada.",
      en: "Signing a gold purchase now works with your wallet. If anything fails, the notice will be clear and nothing is charged.",
    },
  },
  {
    date: "2026-12-21", time: "14:14",
    title: { es: "v0.134 — Economía segura y justa", en: "v0.134 — Safe, fair economy" },
    body: {
      es: "Tu oro ahora se guarda en el servidor y comprar tiene tope de 240 al día. Cajas, salas nivel 5, botín temprano y referidos quedan rebalanceados sin perder tu partida ni saldos.",
      en: "Your gold is now kept on the server and buying is capped at 240 a day. Boxes, level-5 rooms, early loot and referrals are rebalanced without losing your game or balances.",
    },
  },
  {
    date: "2026-12-21", time: "14:05",
    title: { es: "v0.124 — Oro a 0,005 ETH, 1 paquete al día", en: "v0.124 — Gold at 0.005 ETH, 1 package a day" },
    body: {
      es: "El oro baja a 0,005 ETH: 20 por 0,1, 110 por 0,55, 240 por 1,2 y 650 por 3,25. Cada paquete se puede comprar 1 vez por día. La banda roja de ataque ya no tapa las salas superiores.",
      en: "Gold drops to 0.005 ETH: 20 for 0.1, 110 for 0.55, 240 for 1.2 and 650 for 3.25. Each package can be bought once per day. The red attack banner no longer covers the top rooms.",
    },
  },
  {
    date: "2026-12-21", time: "12:46",
    title: { es: "v0.123 — Tienda de oro aparte", en: "v0.123 — Separate gold shop" },
    body: {
      es: "Toca el icono de oro para abrir su tienda, ahora en ETH de Base Sepolia: cada oro vale 0,05 ETH. Tu perfil ya permite copiar la wallet. Sin radio ya no aparecen candidatos.",
      en: "Tap the gold icon to open its shop, now in Base Sepolia ETH: each gold coin is worth 0.05 ETH. Your profile now lets you copy your wallet. With no radio, candidates no longer appear.",
    },
  },
  {
    date: "2026-12-21", time: "12:27",
    title: { es: "v0.122 — Comprar oro con USDC", en: "v0.122 — Buy gold with USDC" },
    body: {
      es: "Ya puedes comprar monedas de oro: 20 por 1 USDC, 110 por 5, 240 por 10 y 650 por 25. Por ahora en Base Sepolia testnet, con confirmación antes de firmar y oro acreditado solo tras verificar el pago. Además, pociones, revivir y equipo bajan de precio en oro.",
      en: "You can now buy gold coins: 20 for 1 USDC, 110 for 5, 240 for 10 and 650 for 25. For now on Base Sepolia testnet, with confirmation before signing and gold credited only after the payment is verified. Potions, reviving and gear also cost less gold.",
    },
  },
  {
    date: "2026-12-21", time: "11:38",
    title: { es: "v0.112 — Dos monedas: hierro y oro", en: "v0.112 — Two coins: iron and gold" },
    body: {
      es: "Ahora hay monedas de hierro y de oro: el hierro paga excavar, salas y entrenamiento y se gana en forja, taller, mercado, botín y misiones; el oro es escaso, paga la tienda y solo lo dan misiones difíciles, jefes y logros. Tu oro anterior se convirtió sin perder nada. La barra de vida se queda hasta el 100% y los orcos conversan según su sala, con respuesta.",
      en: "Now there are iron coins and gold coins: iron pays for digging, rooms and training and comes from the forge, workshop, market, loot and quests; gold is scarce, pays for the shop and only hard quests, bosses and achievements give it. Your old gold was converted with nothing lost. Health bars stay until 100% and orcs chat about their room, with replies.",
    },
  },
  {
    date: "2026-12-21", time: "10:49",
    title: { es: "v0.102 — Enfermería, tribu y orcos con vida propia", en: "v0.102 — Infirmary, tribe and orcs with a life of their own" },
    body: {
      es: "La enfermería ahora dice CURÁNDOSE con barra y tiempo hasta el 100%. Los orcos hablan entre sí, toman breaks y trabajan según su vida y cansancio. La tribu muestra vida y equipo, ordenada por nivel.",
      en: "The infirmary now says HEALING, with a bar and time to 100%. Orcs chat with each other, take breaks and work according to their health and tiredness. The tribe shows health and gear, sorted by level.",
    },
  },
  {
    date: "2026-12-21", time: "10:17",
    title: { es: "Versión 0.101: aviso de actualización disponible", en: "Version 0.101: update-available notice" },
    body: {
      es: "Versión 0.101: tu versión se ve al final de Configuración. Si sale una nueva, aparece el banner «¡Actualización disponible!» y ACTUALIZAR guarda tu partida y recarga.",
      en: "Version 0.101: your version shows at the end of Settings. When a new one is out, the “Update available!” banner appears and UPDATE saves your game and reloads.",
    },
  },
  {
    date: "2026-12-21", time: "10:13",
    title: { es: "Misiones de verdad: 5 diarias y 7 semanales, más difíciles según tu nivel · v0.101", en: "Real quests: 5 daily and 7 weekly, harder as your level grows · v0.101" },
    body: {
      es: "Ahora son 5 misiones diarias y 7 semanales, con metas y recompensas según tu nivel y fortaleza. Ya no se completan en minutos.",
      en: "Now 5 daily and 7 weekly quests, with targets and rewards scaled to your level and strength. No more finishing them in minutes.",
    },
  },
  {
    date: "2026-12-21", time: "09:55",
    title: { es: "Combate de verdad: nadie duerme ni produce bajo ataque, heridos a la enfermería y golpes que se oyen", en: "Real combat: nobody sleeps or produces under attack, wounded run to the infirmary and hits you can hear" },
    body: {
      es: "Bajo ataque nadie duerme ni produce, y solo se produce al llegar al puesto. El herido grave corre a la enfermería; sin enfermería cae y revive con poción. Música nueva y golpes audibles.",
      en: "Under attack nobody sleeps or produces, and production starts only on arrival. The badly wounded run to the infirmary; with none, they fall and revive with a potion. New music and audible hits.",
    },
  },
  {
    date: "2026-12-21", time: "09:27",
    title: { es: "Cada enemigo se ve y ataca distinto según su nivel", en: "Every enemy looks and attacks differently by level" },
    body: {
      es: "Cada enemigo tiene aspecto y ataque especial propios en NV1, NV2 y NV3 JEFE. El nombre del ataque sale en la banda de invasión.",
      en: "Every enemy has its own look and special attack at LV1, LV2 and LV3 BOSS. The attack name shows on the invasion banner.",
    },
  },
  {
    date: "2026-12-21", time: "09:26",
    title: { es: "Enemigos con nivel de dificultad: NV2 élite y NV3 JEFE que daña varias salas", en: "Enemies with difficulty levels: LV2 elite and LV3 BOSS that damages several rooms" },
    body: {
      es: "Enemigos NV1, NV2 élite (doble vida y botín) y NV3 JEFE: 4 veces la vida, daño en la sala y las vecinas, y botín x4.",
      en: "LV1 enemies, LV2 elites (double health and loot) and LV3 BOSSES: 4x health, damage to the room and its neighbors, and 4x loot.",
    },
  },
  {
    date: "2026-12-21", time: "09:24",
    title: { es: "Barra superior sin rectángulos: estadísticas con divisiones sutiles", en: "Top bar without rectangles: stats with subtle dividers" },
    body: {
      es: "La barra superior ya no tiene rectángulos: una franja integrada con divisiones sutiles. El detalle sigue saliendo al dejar presionado.",
      en: "The top bar has no rectangles now: one integrated strip with subtle dividers. Long-press still shows the detail.",
    },
  },
  {
    date: "2026-12-21", time: "09:05",
    title: { es: "Auditoría corregida: partida por cuenta, offline sin trampas, entrenamiento justo, caja que vale lo que cuesta y más", en: "Audit fixed: save per account, honest offline gains, fair training, a crate worth its price and more" },
    body: {
      es: "Partida ligada a tu cuenta, offline limitado por insumos, fuera el tónico de XP, entrenamiento con coste por habilidad y referidos sin email. Caja sorpresa justa y radio más lenta.",
      en: "Save tied to your account, offline limited by inputs, XP tonic removed, training priced by skill and referrals without email. Fair mystery crate and slower radio.",
    },
  },
  {
    date: "2026-12-21", time: "08:52",
    title: { es: "Salas con fondos completos, ocultar compacto, sin reinicio, detalle al mantener presionado y tienda nueva con más ítems", en: "Full room backgrounds, compact hide mode, no reset, long-press rates and a new shop with more items" },
    body: {
      es: "Salas con fondos pixel completos, ocultar compacto, sin botón de reiniciar y tienda reorganizada con más ítems.",
      en: "Rooms with full pixel backgrounds, compact hide mode, no reset button and a reorganized shop with more items.",
    },
  },
  {
    date: "2026-12-21", time: "08:18",
    title: { es: "Pantalla completa de verdad, barra ocultable, oro en rojo, anuncios que caducan, XP solo trabajando, entrenamiento por nivel y salas con profundidad", en: "True full-screen board, hideable top bar, red gold, expiring news, XP only from work, level-gated training and rooms with depth" },
    body: {
      es: "Tablero a pantalla completa, barra ocultable, oro en rojo si genera poco, anuncios que caducan y XP solo trabajando.",
      en: "Full-screen board, hideable top bar, red gold when generation is low, expiring news and XP only from work.",
    },
  },
  {
    date: "2026-12-21", time: "07:27",
    title: { es: "Wallet creada, reclamo de referidos desbloqueado y barra inferior limpia", en: "Wallet creation fixed, referral claim unblocked and a cleaner bottom bar" },
    body: {
      es: "La wallet ya se crea, el reclamo de oro de referidos quedó desbloqueado y la barra inferior va limpia.",
      en: "Wallet creation works, referral gold claiming is unblocked and the bottom bar is clean.",
    },
  },
  {
    date: "2026-12-20", time: "22:41",
    title: { es: "Wallet sin CDN, pantalla que se adapta, referidos y niveles más lentos", en: "Wallet without CDN, adaptive screen, referrals and slower levels" },
    body: {
      es: "Wallet sin CDN, pantalla que se adapta a tu teléfono, referidos y subida de nivel más lenta.",
      en: "Wallet without CDN, screen that adapts to your phone, referrals and slower leveling.",
    },
  },
  {
    date: "2026-12-20", time: "22:10",
    title: { es: "Puerta de login arreglada: formulario al instante", en: "Sign-in gate fixed: form right away" },
    body: {
      es: "La puerta de login muestra el formulario al instante, sin esperar a que cargue nada.",
      en: "The sign-in gate shows the form right away, without waiting for anything to load.",
    },
  },
  {
    date: "2026-12-20", time: "21:47",
    title: { es: "Inicio de sesión obligatorio e invitaciones con referidos", en: "Mandatory sign-in and invite referrals" },
    body: {
      es: "Inicio de sesión obligatorio con tu correo e invitaciones con referidos: caja de bienvenida y 5% del oro que generen.",
      en: "Mandatory sign-in with your email and invite referrals: welcome crate plus 5% of the gold they generate.",
    },
  },
  {
    date: "2026-12-20", time: "21:15",
    title: { es: "Wallet arreglada: solo correo", en: "Wallet fixed: email only" },
    body: {
      es: "Wallet arreglada: entras solo con tu correo y código, sin Google.",
      en: "Wallet fixed: you sign in with just your email and a code, no Google.",
    },
  },
  {
    date: "2026-12-20", time: "20:52",
    title: { es: "Ghorzun y tu wallet", en: "Ghorzun and your wallet" },
    body: {
      es: "El juego se llama Ghorzun y tu wallet embebida de Base Sepolia se crea al entrar.",
      en: "The game is called Ghorzun and your Base Sepolia embedded wallet is created when you sign in.",
    },
  },
  {
    date: "2026-12-20", time: "19:40",
    title: { es: "Balance y salas con vida", en: "Balance and rooms with health" },
    body: {
      es: "Balance ajustado y salas con vida propia: un enemigo sin defensores las daña.",
      en: "Balance tuned and rooms have their own health: an enemy with no defenders damages them.",
    },
  },
  {
    date: "2026-12-20", time: "19:15",
    title: { es: "Guía completa en /docs", en: "Full guide at /docs" },
    body: {
      es: "Nueva página /docs con toda la información del juego: guía de inicio, recursos, las 13 salas con costes y producción por nivel, orcos y stats, tablas de entrenamiento y biblioteca, ítems de tienda y mercado, enemigos e invasiones, misiones, producción offline, estrategia y preguntas frecuentes. En español e inglés, con los números reales del juego. Enlace desde Configuración y desde tu perfil. Además, la barra inferior da más ancho a los botones (icono y nombre completo sin cortarse) y menos espacio al objetivo.",
      en: "New /docs page with everything about the game: quick-start guide, resources, all 13 rooms with costs and production by level, orcs and stats, training and library tables, shop and market items, enemies and invasions, quests, offline production, strategy and FAQ. In English and Spanish, with the game's real numbers. Linked from Settings and from your profile. The bottom bar also gives the buttons more width (full icon and name, nothing clipped) and less space to the objective.",
    },
  },
  {
    date: "2026-12-20", time: "18:55",
    title: { es: "Orden, pico, anuncios, destierro y profundidad", en: "Order, pickaxe, news, banishing and depth" },
    body: {
      es: "Excavar sala en el orden pedido (cocina → almacén), pico de minería redibujado, botones inferiores optimizados sin ENTRENA y con ANUNCIOS al final, aviso de girar el teléfono corto, desterrar orcos desde su ficha, salas con profundidad (orcos a distinta escala mirando a ambos lados, caminando entre puestos e interactuando con los muebles) y producción offline máxima de 3 h: si vuelves tras más de 3 h, todos los orcos se van a dormir y no se produce nada hasta mandarlos a trabajar.",
      en: "Dig-a-room in the requested order (kitchen → storage), redrawn mining pickaxe, optimized bottom buttons without TRAIN and with NEWS last, short rotate-phone notice, banish orcs from their card, rooms with depth (orcs at different scales facing both ways, walking between posts and interacting with furniture) and offline production capped at 3 h: return after more than 3 h and every orc has gone to sleep, producing nothing until you send them back to work.",
    },
  },
  {
    date: "2026-12-20", time: "18:20",
    title: { es: "Forja, entrenamiento bloqueado, perfil y rejilla 7×3", en: "Forge, locked training, profile and 7×3 grid" },
    body: {
      es: "La forja consume más minerales según nivel y orcos; entrenar se cobra por adelantado y el orco queda bloqueado 1 h; daño flotante y vida de defensores en combate; producción en flotante cada 5 s sin tablero fijo; perfil del jugador en el avatar; rejilla 7×3 con salas más grandes y migración segura; el enemigo entra caminando por las escaleras hasta la sala atacada.",
      en: "The forge uses more minerals by level and orcs; training is charged up front and locks the orc for 1 h; floating damage and defender health in combat; production as a 5-second floater with no fixed board; player profile on the avatar; 7×3 grid with bigger rooms and safe migration; enemies walk in and use the stairs to reach the attacked room.",
    },
  },
  {
    date: "2026-12-20", time: "17:50",
    title: { es: "Entrenamiento y biblioteca por nivel", en: "Training and library by level" },
    body: {
      es: "Cada hora completada hace una tirada según el nivel de la sala (FUE/AGI/Eficiencia en el gym; INT/CAR/SUE en la biblioteca), con coste en oro por nivel (10/20/35/55/80). Eficiencia es un stat nuevo: +2% de producción por punto. Tope de 20 por stat.",
      en: "Each completed hour rolls by room level (STR/AGI/Efficiency at the gym; INT/CHA/LCK at the library), costing gold by level (10/20/35/55/80). Efficiency is a new stat: +2% production per point. Cap of 20 per stat.",
    },
  },
  {
    date: "2026-12-20", time: "17:25",
    title: { es: "Enemigos, misiones diarias/semanales y cocina con agua", en: "Enemies, daily/weekly quests and kitchen water" },
    body: {
      es: "Anuncios de eventos que se van a los 5 s; solo ajustes arriba a la derecha; cocina nv3+ consume agua y sin agua produce a la mitad; forja requiere mina y consume minerales; sala sin orcos con luces apagadas; misiones diarias, semanales y únicas con reinicio 00:00 UTC; enemigos con aspecto, vida, ataque y recompensa propios, golpes según el equipo, daño flotante, música de invasión y sonido único por enemigo.",
      en: "Event banners fade after 5 s; only settings at top right; kitchen lv3+ uses water and produces at half rate without it; forge requires a mine and uses minerals; empty rooms have their lights off; daily, weekly and one-time quests resetting 00:00 UTC; enemies with their own look, health, attack and reward, gear-based strikes, floating damage, invasion music and a unique attack sound per enemy.",
    },
  },
  {
    date: "2026-12-20", time: "16:40",
    title: { es: "Música, sonidos, idioma y candidatos de radio", en: "Music, sounds, language and radio candidates" },
    body: {
      es: "Música chiptune, ambiente de cueva y efectos procedurales, con volúmenes en Configuración. Idioma English/Español (inglés por defecto). En el gym los orcos hacen sentadillas y flexión de bíceps. La radio deja candidatos en lista con 6 h para aceptarlos o se van.",
      en: "Chiptune music, cave ambience and procedural effects, with volumes in Settings. English/Spanish language (English by default). Gym orcs do squats and bicep curls. The radio lists candidates with 6 h to accept them before they leave.",
    },
  },
  {
    date: "2026-12-20", time: "15:40",
    title: { es: "Mina de minerales", en: "Mineral mine" },
    body: {
      es: "Nueva sala MINA: extrae minerales que se venden en el mercado por oro. Una sala sin orcos no consume recursos ni energía.",
      en: "New MINE room: extracts minerals to sell at the market for gold. A room with no orcs uses no resources or energy.",
    },
  },
  {
    date: "2026-12-20", time: "14:50",
    title: { es: "Demolición de salas (75%)", en: "Room demolition (75%)" },
    body: {
      es: "Al tocar una sala construida puedes demolerla y recuperar el 75% de lo gastado en construirla y mejorarla, con confirmación y avisos.",
      en: "Tap a built room to demolish it and recover 75% of what you spent building and upgrading it, with confirmation and warnings.",
    },
  },
  {
    date: "2026-12-20", time: "12:00",
    title: { es: "Lanzamiento de Ghorzun", en: "Ghorzun launch" },
    body: {
      es: "Refugio subterráneo neo-retro 16-bit en horizontal: excava salas, asigna orcos con habilidades, gestiona comida, agua, energía y oro, con tienda, mercado, incidentes y partida guardada.",
      en: "Neo-retro 16-bit underground shelter in landscape: dig rooms, assign orcs with abilities, manage food, water, energy and gold, with shop, market, incidents and a saved game.",
    },
  },
];

// Cada anuncio vive 24 horas desde su fecha/hora y luego
// desaparece solo de la lista (orden del usuario 2026-12-21:
// anuncios cortos, máximo 3-4 líneas con lo esencial). La insignia de ANUNCIOS cuenta los vigentes
// publicados después de la última vez que se abrió el panel
// (instante guardado en localStorage; abrirlo marca todo leído).
const NEWS_TTL_MS = 24 * 60 * 60 * 1000;
const NEWS_READ_KEY = "ghorzun-news-read-at";

function newsTimestamp(entry: NewsEntry): number {
  const [y = 2026, m = 1, d = 1] = entry.date.split("-").map(Number);
  const [hh = 0, mm = 0] = entry.time.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm).getTime();
}

function visibleNews(now: number): NewsEntry[] {
  return NEWS.filter((entry) => now - newsTimestamp(entry) < NEWS_TTL_MS);
}

function loadNewsReadAt(): number {
  try {
    const raw = window.localStorage.getItem(NEWS_READ_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveNewsReadAt(readAt: number) {
  try {
    window.localStorage.setItem(NEWS_READ_KEY, String(readAt));
  } catch {
    // Sin almacenamiento: la insignia vuelve al recargar.
  }
}

/** Historial de hierro (v0.440): se abre tocando el hierro
 *  de la barra superior. Ganancias, gastos y de qué fue cada
 *  movimiento, del más reciente al más viejo. */
function IronHistorySheet({
  game, lang, netPerMin,
}: {
  game: GameState;
  lang: Lang;
  netPerMin: number;
}) {
  const es = lang === "es";
  // Bloque en curso (v0.471): producción/consumo aún sin
  // asentar se ve arriba del todo, no se espera al bloque.
  const pending: { at: number; delta: number; reason: string }[] = [];
  if ((game.ironProdAcc ?? 0) >= 0.05) {
    pending.push({
      at: Date.now(), delta: game.ironProdAcc ?? 0,
      reason: "Producción de salas en curso (forja/taller y excedentes)",
    });
  }
  if ((game.ironUseAcc ?? 0) >= 0.05) {
    pending.push({
      at: Date.now(), delta: -(game.ironUseAcc ?? 0),
      reason: "Consumo de salas en curso (fundición)",
    });
  }
  const entries = [...pending, ...[...(game.ironLedger ?? [])].reverse()];
  const gained = entries.filter((e) => e.delta > 0)
    .reduce((a, e) => a + e.delta, 0);
  const spent = entries.filter((e) => e.delta < 0)
    .reduce((a, e) => a - e.delta, 0);
  const fmtDelta = (n: number) =>
    `${n > 0 ? "+" : "−"}${Math.abs(n).toLocaleString(es ? "es-ES" : "en-US", { maximumFractionDigits: 2 })}`;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xl leading-6 text-[#cdbcf5]">
        <span className="inline-flex items-center gap-1.5">
          <PxIcon name="hierro" size={20} />
          <span className="font-pixel text-[12px] text-[#dbe4ff]">
            {fmt(game.resources.hierro, lang)}
          </span>
        </span>
        <span className={netPerMin < 0 ? "text-[#ff8fa3]" : "text-[#a7f070]"}>
          {netPerMin >= 0 ? "+" : "−"}
          {Math.abs(netPerMin).toFixed(2)}/min
        </span>
        <span className="text-[#a7f070]">
          {es ? "Ganado" : "Earned"} {fmtDelta(gained)}
        </span>
        <span className="text-[#ff8fa3]">
          {es ? "Gastado" : "Spent"} −{fmt(spent, lang)}
        </span>
      </div>
      {entries.length === 0 ? (
        <p className="mt-3 border-[3px] border-black bg-[#100c26] px-3 py-4 text-center text-xl leading-6 text-[#cdbcf5]">
          {es
            ? "Todavía no hay movimientos registrados. Al ganar o gastar hierro aparecerán aquí con su motivo."
            : "No movements recorded yet. Iron you earn or spend will show here with its reason."}
        </p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {entries.map((e, i) => (
            <li
              key={`${e.at}-${i}`}
              className="flex items-center gap-2.5 border-[3px] border-black bg-[#100c26] px-2.5 py-1.5"
            >
              <PxIcon name="hierro" size={18} />
              <span
                className={`font-pixel w-20 shrink-0 text-right text-[10px] ${e.delta > 0 ? "text-[#a7f070]" : "text-[#ff8fa3]"}`}
              >
                {fmtDelta(e.delta)}
              </span>
              <span className="min-w-0 flex-1 text-lg leading-5 text-[#e6defc]">
                {engineText(lang, e.reason)}
              </span>
              <span className="shrink-0 text-right text-base leading-4 text-[#8fa3c9]">
                {new Date(e.at).toLocaleDateString(
                  es ? "es-ES" : "en-US",
                  { day: "numeric", month: "short" },
                )}
                {" "}
                {new Date(e.at).toLocaleTimeString(
                  es ? "es-ES" : "en-US",
                  { hour: "2-digit", minute: "2-digit" },
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AnunciosSheet({ lang }: { lang: Lang }) {
  const entries = visibleNews(Date.now());
  const fmtDate = (date: string, time: string) => {
    const [y = 2026, m = 1, d = 1] = date.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    const label = dt.toLocaleDateString(lang === "es" ? "es-ES" : "en-US", {
      day: "numeric", month: "short", year: "numeric",
    });
    return `${label} · ${time}`;
  };
  return (
    <div>
      <p className="mb-3 flex items-center gap-2 text-xl leading-6 text-[#cdbcf5]">
        <PxIcon name="megafono" size={24} />
        {t(lang, "newsIntro")}
      </p>
      {entries.length === 0 && (
        <p className="border-[3px] border-black bg-[#100c26] px-3 py-4 text-center text-xl leading-6 text-[#cdbcf5]">
          {t(lang, "newsEmpty")}
        </p>
      )}
      <ol className="space-y-2.5">
        {entries.map((entry) => (
          <li
            key={`${entry.date}-${entry.time}-${entry.title.en}`}
            className="border-[3px] border-black bg-[#100c26] px-3 py-2.5"
            style={{ boxShadow: "inset 0 0 0 2px rgba(139,47,201,0.45), inset 0 2px 0 rgba(255,255,255,0.12)" }}
          >
            <p className="font-pixel text-[8px] leading-4 text-[#5ce1ff]">
              {fmtDate(entry.date, entry.time)}
            </p>
            <h3 className="font-pixel mt-1 text-[10px] leading-5 text-white">
              {pxText(entry.title[lang].toUpperCase())}
            </h3>
            <p className="mt-1 text-lg leading-5 text-[#e6defc]">
              {entry.body[lang]}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}

// Enlace a la guía completa /docs (página estática generada desde
// las constantes del motor en build-web.ts). Se abre en pestaña nueva
// para no interrumpir la partida.
function DocsLink({ lang }: { lang: Lang }) {
  return (
    <div className="mt-6 space-y-3">
      <a
        href="/docs"
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t(lang, "docsBtn")}
        className="px-btn font-pixel flex w-full items-center justify-center gap-2 bg-[#6b2d8f] py-3 text-[10px] text-white"
      >
        <PxIcon name="pergamino" size={20} />
        {t(lang, "docsBtn")}
      </a>
      {/* /statistics (v0.529): jugadores y oro de todos,
          actualizado cada 10 min; pestaña nueva como /docs. */}
      <a
        href="/statistics"
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t(lang, "statsBtn")}
        className="px-btn font-pixel flex w-full items-center justify-center gap-2 bg-[#1e8a7d] py-3 text-[10px] text-white"
      >
        <PxIcon name="pergamino" size={20} />
        {t(lang, "statsBtn")}
      </a>
      {/* /demo (v0.582): demostración de movimientos con
          nombre, ms y dirección; pestaña nueva como /docs. */}
      <a
        href="/demo"
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t(lang, "demoBtn")}
        className="px-btn font-pixel flex w-full items-center justify-center gap-2 bg-[#b97e1e] py-3 text-[10px] text-white"
      >
        <PxIcon name="pergamino" size={20} />
        {t(lang, "demoBtn")}
      </a>
    </div>
  );
}


// Puerta de wallet obligatoria (v0.146): conectar la wallet de
// extensión del navegador directamente (EIP-1193/EIP-6963, sin
// WalletConnect ni servidor de terceros) y firmar el mensaje de
// acceso gratuito. Sin extensión (móvil) se dice claro: abrir
// el juego en el navegador de una app de wallet.
function LoginGate({
  lang, onLang, walletState, busy, error, pendingRef, onConnect,
}: {
  lang: Lang;
  onLang: (lang: Lang) => void;
  walletState: WalletState;
  busy: boolean;
  error: string | null;
  pendingRef: string | null;
  onConnect: (optionId?: string) => void;
}) {
  return (
    <div
      className="flex h-dvh-safe items-start justify-center overflow-y-auto px-4 pb-safe pt-6"
      style={{
        background:
          "radial-gradient(120% 70% at 50% 0%, #2a1e5e 0%, #171233 50%, #0b0820 100%)",
      }}
    >
      <div
        className="px-frame px-rise my-auto w-full max-w-md bg-[#1e1845] px-4 py-5"
        style={{ ["--frame" as string]: "#2b7fd4" }}
      >
        <p
          className="font-pixel text-center text-[20px] leading-7 text-[#a7f070]"
          style={{ textShadow: "3px 3px 0 #0b0820, 0 0 18px rgba(56,183,100,0.45)" }}
        >
          GHORZUN
        </p>
        <div className="mt-3 flex justify-center gap-2" role="group" aria-label={t(lang, "language")}>
          {([
            { code: "en" as Lang, label: "ENGLISH" },
            { code: "es" as Lang, label: "ESPANOL" },
          ]).map(({ code: c, label }) => (
            <button
              key={c}
              type="button"
              onClick={() => onLang(c)}
              aria-pressed={lang === c}
              className={`px-btn font-pixel px-3 py-2 text-[9px] ${lang === c ? "bg-[#ffcd75] text-[#100c26]" : "bg-[#3b5dc9] text-white"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <h1 className="font-pixel mt-4 text-center text-[12px] leading-6 text-white">
          {pxText(t(lang, "loginGateTitle"))}
        </h1>
        <p className="mt-2 text-center text-lg leading-5 text-[#cdbcf5]">
          {t(lang, "loginGateBody")}
        </p>
        {pendingRef && (
          <p className="mt-3 flex items-center justify-center gap-2 border-2 border-[#c026d3] bg-[#0b0820]/70 px-2.5 py-2 text-center text-lg leading-5 text-[#f0abfc]">
            <PxIcon name="regalo" size={20} />
            {t(lang, "loginGateRef", { code: pendingRef })}
          </p>
        )}
        {walletState.checking ? (
          <p className="font-pixel px-blink mt-4 text-center text-[10px] leading-5 text-[#a7f070]">
            {pxText(t(lang, "loginGateChecking"))}
          </p>
        ) : (
          <WalletPanel
            lang={lang}
            walletState={walletState}
            busy={busy}
            error={error}
            onConnect={onConnect}
            onDisconnect={() => undefined}
            onSwitchChain={() => undefined}
            compact
          />
        )}
        <DocsLink lang={lang} />
      </div>
    </div>
  );
}


// Panel de referidos: mi código y link para copiar, saldo
// reclamable con botón de reclamo y lista de referidos con
// nombre o wallet abreviada, fecha de registro y hierro generado.
function ReferidosSheet({
  lang, state, error, busy, onRetry, onClaim, onCopy,
}: {
  lang: Lang;
  state: ReferralState | null;
  error: string | null;
  busy: boolean;
  onRetry: () => void;
  onClaim: () => void;
  onCopy: (text: string) => void;
}) {
  if (!state) {
    return (
      <div className="text-center">
        {error ? (
          <>
            <p className="break-words text-lg leading-5 text-[#ef7d57]" role="alert">
              {t(lang, "refError")} {error}
            </p>
            <button
              type="button"
              onClick={onRetry}
              disabled={busy}
              className="px-btn font-pixel mt-4 w-full bg-[#ffc21f] py-3 text-[10px] text-[#100c26]"
            >
              {t(lang, "refRetry")}
            </button>
          </>
        ) : (
          <p className="font-pixel px-blink text-[10px] leading-5 text-[#a7f070]">
            {pxText(t(lang, "refLoading"))}
          </p>
        )}
      </div>
    );
  }
  const fmtDate = (ms: number) =>
    new Date(ms).toLocaleDateString(lang === "es" ? "es-ES" : "en-US", {
      day: "numeric", month: "short", year: "numeric",
    });
  return (
    <div>
      <p className="flex items-start gap-2 text-xl leading-6 text-[#cdbcf5]">
        <PxIcon name="regalo" size={26} />
        {t(lang, "refIntro")}
      </p>

      <div className="mt-4 grid gap-2.5 min-[560px]:grid-cols-2">
        <div className="border-[3px] border-black bg-[#100c26] px-3 py-2.5">
          <p className="font-pixel text-[8px] text-[#5ce1ff]">{pxText(t(lang, "refMyCode"))}</p>
          <p className="font-pixel mt-1.5 text-[18px] tracking-[0.2em] text-[#ffcd75]">
            {state.code}
          </p>
          <button
            type="button"
            onClick={() => onCopy(state.code)}
            aria-label={t(lang, "refCopyCode")}
            className="px-btn font-pixel mt-2.5 w-full bg-[#3b5dc9] py-2.5 text-[9px] text-white"
          >
            {t(lang, "refCopyCode")}
          </button>
        </div>
        <div className="border-[3px] border-black bg-[#100c26] px-3 py-2.5">
          <p className="font-pixel text-[8px] text-[#5ce1ff]">{pxText(t(lang, "refMyLink"))}</p>
          <p className="mt-1.5 break-all text-lg leading-5 text-white">
            {state.inviteUrl}
          </p>
          <button
            type="button"
            onClick={() => onCopy(state.inviteUrl)}
            aria-label={t(lang, "refCopyLink")}
            className="px-btn font-pixel mt-2.5 w-full bg-[#c026d3] py-2.5 text-[9px] text-white"
          >
            {t(lang, "refCopyLink")}
          </button>
        </div>
      </div>

      {state.referredByCode && (
        <p className="mt-2.5 text-lg leading-5 text-[#cdbcf5]">
          {t(lang, "refReferredBy", { code: state.referredByCode })}
        </p>
      )}

      <div
        className="mt-4 border-[3px] border-black bg-[#100c26] px-3 py-3 text-center"
        style={{ boxShadow: "inset 0 0 0 2px rgba(168,184,232,0.45)" }}
      >
        <p className="font-pixel text-[8px] leading-4 text-[#5ce1ff]">
          {pxText(t(lang, "refPending"))}
        </p>
        <p className="mt-1.5 flex items-center justify-center gap-2 text-3xl leading-8 text-[#dbe4ff]">
          <PxIcon name="hierro" size={28} />
          {fmt(state.pending, lang)}
        </p>
        <button
          type="button"
          onClick={onClaim}
          disabled={busy || state.pending <= 0}
          aria-label={t(lang, "refClaimBtn")}
          className="px-btn font-pixel mt-2.5 flex w-full items-center justify-center gap-2 bg-[#38b764] py-3.5 text-[10px] leading-4 text-[#100c26]"
        >
          <PxIcon name="hierro" size={20} />
          {busy ? t(lang, "refClaiming") : pxText(t(lang, "refClaimBtn"))}
        </button>
        {state.pending <= 0 && (
          <p className="mt-2 text-lg leading-5 text-[#cdbcf5]">
            {t(lang, "refNothing")}
          </p>
        )}
        <p className="mt-2 text-lg leading-5 text-[#8fa3c9]">
          {t(lang, "refTotalEarned", {
            gold: fmt(state.totalEarned, lang),
            claimed: fmt(state.totalClaimed, lang),
          })}
        </p>
      </div>

      {error && (
        <p className="mt-3 break-words text-lg leading-5 text-[#ef7d57]" role="alert">
          {t(lang, "refError")} {error}
        </p>
      )}

      <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#5ce1ff]">
        {pxText(t(lang, "refListTitle", { n: state.referrals.length }))}
      </h3>
      {state.referrals.length === 0 ? (
        <p className="text-xl leading-6 text-[#cdbcf5]">{t(lang, "refEmpty")}</p>
      ) : (
        <ol className="space-y-2">
          {state.referrals.map((ref, i) => (
            <li
              key={`${ref.name}-${ref.registeredAt}-${i}`}
              className="flex items-center gap-3 border-[3px] border-black bg-[#100c26] px-3 py-2.5"
            >
              <PxIcon name="orco" size={28} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xl leading-6 text-white">
                  {ref.name || "—"}
                </p>
                <p className="text-lg leading-5 text-[#cdbcf5]">
                  {t(lang, "refRegistered", { date: fmtDate(ref.registeredAt) })}
                  {" · "}
                  {t(lang, "refGenerated", { gold: fmt(ref.generated, lang) })}
                </p>
              </div>
              <p className="flex shrink-0 items-center gap-1.5 text-xl text-[#a7f070]">
                <PxIcon name="hierro" size={18} />
                +{fmt(ref.earned, lang)}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// Panel de wallet (Base Sepolia testnet): conectar la extensión
// del navegador, dirección abreviada con copiar, red con aviso
// y cambio a Base Sepolia, y desconectar. En la puerta de
// acceso (compact) solo conectar; en perfil/ajustes, todo.
function WalletPanel({
  lang, walletState, busy, error,
  onConnect, onDisconnect, onSwitchChain, compact = false,
}: {
  lang: Lang;
  walletState: WalletState;
  busy: boolean;
  error: string | null;
  onConnect: (optionId?: string) => void;
  onDisconnect: () => void;
  onSwitchChain: () => void;
  compact?: boolean;
}) {
  const session = walletState.session;
  const wrongChain =
    walletState.chainId !== null && walletState.chainId !== WALLET_CHAIN_ID;
  // Copiar la wallet completa con un toque (perfil, orden
  // 2026-12-21): confirmación visual COPIADA unos segundos.
  const [walletCopied, setWalletCopied] = useState(false);
  const [walletCopyFail, setWalletCopyFail] = useState(false);
  const copyWallet = async (address: string) => {
    try {
      await navigator.clipboard.writeText(address);
    } catch {
      // Portapapeles bloqueado (iframe): vía clásica de respaldo.
      try {
        const ta = document.createElement("textarea");
        ta.value = address;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (!ok) throw new Error("copy_failed");
      } catch {
        setWalletCopyFail(true);
        window.setTimeout(() => setWalletCopyFail(false), 3000);
        return;
      }
    }
    setWalletCopyFail(false);
    setWalletCopied(true);
    gameAudio.play("objective");
    window.setTimeout(() => setWalletCopied(false), 2500);
  };
  return (
    <div className={compact ? "mt-4" : "mt-6"}>
      {!compact && (
        <h3 className="font-pixel mb-2 text-[9px] text-[#5ce1ff]">
          {t(lang, "walletTitle")}
        </h3>
      )}
      <div
        className="border-[3px] border-black bg-[#100c26] px-3 py-3"
        style={{ boxShadow: "inset 0 0 0 2px rgba(92,225,255,0.35), inset 0 2px 0 rgba(255,255,255,0.12)" }}
      >
        {session ? (
          <>
            <p className="flex items-center gap-2 text-xl leading-6 text-[#a7f070]">
              <PxIcon name="pergamino" size={20} />
              {t(lang, "walletConnected")}
              {session.providerName && (
                <span className="text-lg text-[#cdbcf5]">· {session.providerName}</span>
              )}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <p className="font-pixel break-all text-[11px] leading-5 text-white" title={session.address}>
                {shortAddress(session.address)}
              </p>
              <button
                type="button"
                onClick={() => void copyWallet(session.address)}
                aria-label={t(lang, "copyWalletAria")}
                aria-live="polite"
                className={`px-btn font-pixel px-2.5 py-2 text-[8px] leading-4 ${walletCopied ? "bg-[#38b764] text-[#100c26]" : "bg-[#2b7fd4] text-white"}`}
              >
                {pxText(t(lang, walletCopied ? "walletCopied" : "copyWallet"))}
              </button>
              {walletCopyFail && (
                <span className="text-lg leading-5 text-[#ff8fa3]" role="alert">
                  {t(lang, "copyWalletFail")}
                </span>
              )}
            </div>
            <p className="mt-1 text-lg leading-5 text-[#cdbcf5]">
              {t(lang, "walletNetwork")}: {WALLET_NETWORK_NAME}
              {wrongChain && (
                <span className="text-[#ffcd75]">
                  {" "}· {t(lang, "walletWrongChain")}
                </span>
              )}
            </p>
            {wrongChain && (
              <button
                type="button"
                onClick={onSwitchChain}
                disabled={busy}
                aria-label={t(lang, "walletSwitchChain")}
                className="px-btn font-pixel mt-2 w-full bg-[#ffc21f] py-2.5 text-[9px] text-[#100c26]"
              >
                {pxText(t(lang, "walletSwitchChain"))}
              </button>
            )}
            <p className="mt-1 text-lg leading-5 text-[#cdbcf5]">
              {t(lang, "walletLinked")}
            </p>
            <button
              type="button"
              onClick={onDisconnect}
              disabled={busy}
              aria-label={t(lang, "walletDisconnect")}
              className="px-btn font-pixel mt-3 flex w-full items-center justify-center gap-2 bg-[#b13e53] py-3 text-[10px] text-white"
            >
              {busy ? t(lang, "walletConnecting") : t(lang, "walletDisconnect")}
            </button>
          </>
        ) : (
          <>
            {!compact && (
              <p className="text-lg leading-5 text-[#cdbcf5]">
                {t(lang, "walletHint")}
              </p>
            )}
            {!walletState.hasProvider ? (
              <p className="mt-2 text-lg leading-5 text-[#ffcd75]" role="alert">
                {t(lang, isMobileBrowser() ? "walletNoProviderMobile" : "walletNoProvider")}
              </p>
            ) : walletState.options.length > 1 ? (
              <>
                <p className="mt-2 text-lg leading-5 text-[#cdbcf5]">
                  {t(lang, "walletChoose")}
                </p>
                <div className="mt-2 flex flex-col gap-2">
                  {walletState.options.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      disabled={busy}
                      onClick={() => onConnect(option.id)}
                      aria-label={`${t(lang, "walletConnect")}: ${option.name}`}
                      className="px-btn font-pixel flex w-full items-center justify-center gap-2 bg-[#2b7fd4] py-3 text-[10px] text-white"
                    >
                      {option.icon && (
                        <img src={option.icon} alt="" width={20} height={20} />
                      )}
                      {busy
                        ? t(lang, "walletConnecting")
                        : `${pxText(t(lang, "walletConnect"))} · ${option.name.toUpperCase()}`}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => onConnect()}
                aria-label={t(lang, "walletConnect")}
                className="px-btn font-pixel mt-3 flex w-full items-center justify-center gap-2 bg-[#38b764] py-3 text-[10px] text-[#100c26]"
              >
                <PxIcon name="pergamino" size={20} />
                {busy ? t(lang, "walletConnecting") : pxText(t(lang, "walletConnect"))}
              </button>
            )}
            {walletState.hasProvider && (
              <p className="mt-2 text-base leading-5 text-[#cdbcf5]">
                {t(lang, "walletSignHint")}
              </p>
            )}
            {error && (
              <p
                className="mt-2 break-words text-lg leading-5 text-[#ef7d57]"
                role="alert"
              >
                {error === "user_rejected"
                  ? t(lang, "walletErrorRejected")
                  : error === "request_pending"
                    ? t(lang, "walletErrorPending")
                    : `${t(lang, "walletError")} ${error}`}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

type WalletPanelProps = {
  walletState: WalletState;
  walletBusy: boolean;
  walletError: string | null;
  onConnectWallet: (optionId?: string) => void;
  onDisconnectWallet: () => void;
  onSwitchChain: () => void;
};


// 1 solo clic (v0.494, Banco nuevo con operador): autorizas
// una vez onchain (setSpendAllowance) eligiendo el tope
// entre 1.000, 2.000, 5.000 y 10.000 (v0.519, orden del
// usuario; BankV7 solo acepta esos importes) y el operador
// firma tus gastos de oro (spendGoldFor). Sin Banco con
// operador activo se muestra pendiente, sin cobrar nada.
function OneClickPanel({ lang }: { lang: Lang }) {
  const [state, setState] = useState<OneClickState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [cap, setCap] = useState<number>(() => chosenOneClickCap());
  useEffect(() => {
    let alive = true;
    fetchOneClick()
      .then((st) => { if (alive) setState(st); })
      .catch(() => { if (alive) setState(null); });
    return () => { alive = false; };
  }, []);
  const active = operatorBankActive() && state?.bankV6Active === true;
  const enabled = active && state?.enabled === true;
  const toggle = async () => {
    if (busy || !active) return;
    setBusy(true);
    setMsg(null);
    try {
      if (!enabled) {
        setMsg(t(lang, "oneClickSignAuth"));
        saveOneClickCap(cap);
        const hash = await setSpendAllowanceOnChain(cap);
        await waitForReceipt(hash);
        setState(await setOneClickEnabled(true));
        setMsg(t(lang, "oneClickDone"));
      } else {
        setMsg(t(lang, "oneClickSignAuth"));
        const hash = await setSpendAllowanceOnChain(0);
        await waitForReceipt(hash);
        setState(await setOneClickEnabled(false));
        setMsg(t(lang, "oneClickRevoked"));
      }
    } catch {
      setMsg(t(lang, "oneClickFailed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h3 className="font-pixel mb-2 mt-6 text-[9px] text-[#5ce1ff]">
        {pxText(t(lang, "oneClickTitle"))}
      </h3>
      <div className="border-[3px] border-black bg-[#100c26] px-3 py-3">
        <p className="text-lg leading-5 text-[#cdbcf5]">
          {active
            ? t(lang, state?.bankV6MinterPending
                ? "oneClickMinterPending" : "oneClickBody", {
                cap: fmtGoldAmount(spendDailyCapGold(), lang),
              })
            : t(lang, "oneClickPending")}
        </p>
        {active && (
          <>
            <p className="mt-2 text-lg leading-5 text-[#cdbcf5]">
              {t(lang, "oneClickCapLabel")}
            </p>
            <div className="mt-1 flex gap-2" role="group"
              aria-label={t(lang, "oneClickCapLabel")}>
              {ONE_CLICK_CAP_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  disabled={busy}
                  aria-pressed={cap === option}
                  aria-label={fmtGoldAmount(option, lang)}
                  onClick={() => { setCap(option); saveOneClickCap(option); }}
                  className={`px-btn font-pixel flex-1 py-2.5 text-[9px] ${cap === option ? "bg-[#38b764] text-[#100c26]" : "bg-[#2a1e5e] text-white"}`}
                >
                  {pxText(fmtGoldAmount(option, lang))}
                </button>
              ))}
            </div>
          </>
        )}
        {enabled && state?.allowance !== null && state?.allowance !== undefined && (
          <p className="mt-1 text-lg leading-5 text-[#ffcd75]">
            {t(lang, "oneClickAllowance", {
              n: fmtGoldAmount(state.allowance, lang),
            })}
          </p>
        )}
        <button
          type="button"
          disabled={busy || !active}
          onClick={() => void toggle()}
          aria-pressed={enabled}
          aria-label={t(lang, enabled ? "oneClickOn" : "oneClickOff")}
          className={`px-btn font-pixel mt-2.5 flex w-full items-center justify-center gap-2 py-2.5 text-[9px] ${enabled ? "bg-[#38b764] text-[#100c26]" : "bg-[#3b5dc9] text-white"}`}
        >
          {pxText(t(lang, enabled ? "oneClickOn" : "oneClickOff"))}
        </button>
        {/* Tope (v0.508, orden del usuario): con la
            autorización por debajo del tope elegido se puede
            volver a firmar para aumentarlo sin apagar el
            1 solo clic; al llegar al tope en una compra el
            juego también pide esta firma solo. */}
        {enabled && typeof state?.allowance === "number" &&
          state.allowance < cap && (
          <button
            type="button"
            disabled={busy}
            aria-label={t(lang, "oneClickTopUpBtn")}
            onClick={() => void (async () => {
              setBusy(true);
              setMsg(t(lang, "oneClickSignAuth"));
              try {
                saveOneClickCap(cap);
                const hash = await setSpendAllowanceOnChain(cap);
                await waitForReceipt(hash);
                setState(await setOneClickEnabled(true));
                setMsg(t(lang, "oneClickTopUpDone", {
                  cap: fmtGoldAmount(cap, lang),
                }));
              } catch {
                setMsg(t(lang, "oneClickFailed"));
              } finally {
                setBusy(false);
              }
            })()}
            className="px-btn font-pixel mt-2 flex w-full items-center justify-center gap-2 bg-[#f2b83b] py-2.5 text-[9px] text-[#100c26]"
          >
            {pxText(t(lang, "oneClickTopUpBtn"))}
          </button>
        )}
        {msg && (
          <p className="mt-2 text-lg leading-5 text-[#cdbcf5]" role="status">
            {msg}
          </p>
        )}
      </div>
    </>
  );
}


// Panel del engranaje: Configuración/Ajustes (pausa, rendimiento
// y registro). Sin reinicio de partida: no se puede borrar desde
// la UI (orden del usuario 2026-12-21).
function AjustesSheet({
  game, lang, settings, onSettings, perf, paused, onTogglePause, onRoomLogs,
  walletState, walletBusy, walletError,
  onConnectWallet, onDisconnectWallet, onSwitchChain,
}: {
  game: GameState;
  lang: Lang;
  settings: Settings;
  onSettings: (patch: Partial<Settings>) => void;
  perf: PerfInfo | null;
  paused: boolean;
  onTogglePause: () => void;
  onRoomLogs: () => void;
} & WalletPanelProps) {
  const sliders: { key: "music" | "sfx"; label: string; icon: string }[] = [
    { key: "music", label: t(lang, "musicVol"), icon: "sonido" },
    { key: "sfx", label: t(lang, "sfxVol"), icon: "martillo" },
  ];
  return (
    <div>
      <p className="flex items-center justify-center gap-2 border-[3px] border-black bg-[#100c26] px-2 py-2.5 text-center text-xl leading-6 text-[#cdbcf5]">
        <PxIcon name={paused ? "play" : "pausa"} size={20} />
        {t(lang, paused ? "settingsPaused" : "settingsWorking")}
      </p>
      <button
        type="button"
        onClick={onTogglePause}
        aria-label={t(lang, paused ? "resume" : "pause")}
        aria-pressed={paused}
        className={`px-btn font-pixel mt-2.5 flex w-full items-center justify-center gap-2 py-3 text-[10px] ${paused ? "bg-[#38b764] text-[#100c26]" : "bg-[#2b9df4] text-white"}`}
      >
        <PxIcon name={paused ? "play" : "pausa"} size={20} />
        {t(lang, paused ? "resumeBtn" : "pauseBtn")}
      </button>

      <h3 className="font-pixel mb-2 mt-6 text-[9px] text-[#5ce1ff]">{t(lang, "audioTitle")}</h3>
      <div className="space-y-3 border-[3px] border-black bg-[#100c26] px-3 py-3">
        {sliders.map(({ key, label, icon }) => (
          <div key={key} className="flex items-center gap-3">
            <PxIcon name={icon} size={24} />
            <label
              htmlFor={`vol-${key}`}
              className="font-pixel w-28 shrink-0 text-[8px] leading-4 text-white"
            >
              {pxText(label.toUpperCase())}
            </label>
            <input
              id={`vol-${key}`}
              type="range"
              min={0}
              max={100}
              step={1}
              value={settings[key]}
              disabled={settings.muted}
              aria-label={label}
              onChange={(e) => onSettings({ [key]: Number(e.target.value) })}
              onPointerUp={() => {
                if (key === "sfx") gameAudio.play("assign");
              }}
              className="px-range min-w-0 flex-1"
            />
            <span className="font-pixel w-10 shrink-0 text-right text-[10px] text-[#ffcd75]">
              {settings[key]}
            </span>
          </div>
        ))}
        <button
          type="button"
          onClick={() => onSettings({ muted: !settings.muted })}
          aria-pressed={settings.muted}
          className={`px-btn font-pixel flex w-full items-center justify-center gap-2 py-2.5 text-[9px] ${settings.muted ? "bg-[#b13e53] text-white" : "bg-[#3b5dc9] text-white"}`}
        >
          <PxIcon name={settings.muted ? "silencio" : "sonido"} size={20} />
          {pxText(t(lang, "masterMute").toUpperCase())}: {settings.muted ? "ON" : "OFF"}
        </button>
      </div>

      <h3 className="font-pixel mb-2 mt-6 text-[9px] text-[#5ce1ff]">
        {pxText(t(lang, "language").toUpperCase())}
      </h3>
      <div className="flex gap-2" role="group" aria-label={t(lang, "language")}>
        {([
          { code: "en" as Lang, label: "ENGLISH" },
          { code: "es" as Lang, label: "ESPANOL" },
        ]).map(({ code, label }) => (
          <button
            key={code}
            type="button"
            onClick={() => onSettings({ lang: code })}
            aria-pressed={settings.lang === code}
            className={`px-btn font-pixel flex-1 py-3 text-[10px] ${settings.lang === code ? "bg-[#ffcd75] text-[#100c26]" : "bg-[#3b5dc9] text-white"}`}
            style={settings.lang === code ? { outline: "3px solid #a7f070", outlineOffset: -3 } : undefined}
          >
            {label}
          </button>
        ))}
      </div>

      <WalletPanel
        lang={lang}
        walletState={walletState}
        busy={walletBusy}
        error={walletError}
        onConnect={onConnectWallet}
        onDisconnect={onDisconnectWallet}
        onSwitchChain={onSwitchChain}
      />

      <OneClickPanel lang={lang} />

      <DocsLink lang={lang} />

      {perf && (
        <p className="font-pixel mt-6 border-[3px] border-black bg-[#100c26] px-2 py-2 text-center text-[8px] leading-4 text-[#cdbcf5]">
          {t(lang, "perfLine", {
            fps: perf.fps > 0 ? `${perf.fps} FPS` : t(lang, "noMotion"),
            w: perf.canvasW, h: perf.canvasH, dpr: perf.dpr,
            quality: t(lang, perf.quality === "high" ? "qualityHigh" : perf.quality === "medium" ? "qualityMedium" : perf.quality === "low" ? "qualityLow" : "noMotion"),
          })}
        </p>
      )}

      <button
        type="button"
        onClick={onRoomLogs}
        aria-label={lang === "es" ? "Ver logs de uso de cada sala" : "See usage logs for each room"}
        className="px-btn font-pixel mt-6 flex w-full items-center justify-center gap-2 bg-[#3b5dc9] py-3 text-[10px] text-white"
      >
        <PxIcon name="pergamino" size={20} />
        {pxText(lang === "es" ? "LOGS DE SALAS" : "ROOM LOGS")}
      </button>

      <h3 className="font-pixel mb-2 mt-6 text-[9px] text-[#5ce1ff]">{t(lang, "tribeLog")}</h3>
      <ul className="space-y-1">
        {game.log.slice(0, 10).map((line, i) => (
          <li key={i} className="text-lg leading-5 text-[#cdbcf5]">· {engineText(lang, line)}</li>
        ))}
      </ul>

      <p className="font-pixel mt-6 border-[3px] border-black bg-[#100c26] px-2 py-2.5 text-center text-[9px] leading-4 text-[#a8b8e8]">
        {pxText(t(lang, "gameVersion", { version: GAME_VERSION }).toUpperCase())}
      </p>

    </div>
  );
}

// Perfil del jugador (avatar superior izquierdo): nombre de usuario
// editable y guardado, nivel del refugio y datos de la partida.
function PerfilSheet({
  game, lang, frame, onSaveName, onTribe, onInvite,
  walletState, walletBusy, walletError,
  onConnectWallet, onDisconnectWallet, onSwitchChain,
}: {
  game: GameState;
  lang: Lang;
  frame: number;
  onSaveName: (name: string) => void;
  onTribe: () => void;
  onInvite: () => void;
} & WalletPanelProps) {
  const [name, setName] = useState(game.playerName ?? "");
  const d = derived(game);
  const chief = [...game.orcs].sort((a, b) => b.level - a.level)[0];
  const roomsBuilt = game.cells.filter(Boolean).length;
  const playMs = Math.max(0, Date.now() - game.startedAt);
  const playDays = Math.floor(playMs / 86_400_000);
  const playHours = Math.floor((playMs % 86_400_000) / 3_600_000);
  const playMins = Math.floor((playMs % 3_600_000) / 60_000);
  const playTime = playDays > 0
    ? `${playDays}${t(lang, "dayShort")} ${playHours}${t(lang, "hourShort")}`
    : playHours > 0
      ? `${playHours}${t(lang, "hourShort")} ${playMins}${t(lang, "minShort")}`
      : `${playMins}${t(lang, "minShort")}`;
  const stats: { label: string; value: string; icon: string }[] = [
    { label: t(lang, "shelterLevel"), value: String(playerLevel(game)), icon: "pergamino" },
    { label: t(lang, "population"), value: `${game.orcs.length}/${d.cap}`, icon: "poblacion" },
    { label: t(lang, "roomsBuilt"), value: `${roomsBuilt}/${game.cells.length}`, icon: "martillo" },
    { label: t(lang, "recruited"), value: fmt(game.counters.recruited, lang), icon: "orco" },
    { label: t(lang, "enemiesDefeated"), value: fmt(game.counters.incidentsWon, lang), icon: "espadas" },
    { label: t(lang, "objectivesDone"), value: `${game.objectivesClaimed.length}/${OBJECTIVES.length}`, icon: "pergamino" },
    { label: t(lang, "goldProduced"), value: fmt(game.counters.produced.hierro ?? 0, lang), icon: "hierro" },
    { label: t(lang, "mineralsExtracted"), value: fmt(game.counters.produced.minerales ?? 0, lang), icon: "minerales" },
    { label: t(lang, "happiness"), value: `${Math.round(d.happinessAvg)}%`, icon: "corazon" },
    { label: t(lang, "candidatesWaiting"), value: String(game.candidates?.length ?? 0), icon: "sonido" },
    { label: t(lang, "playTime"), value: playTime, icon: "hoguera" },
    {
      label: t(lang, "strongestOrc"),
      value: chief ? `${chief.name} · ${t(lang, "levelShort")} ${chief.level}` : "—",
      icon: "orco",
    },
  ];
  void frame;
  return (
    <div>
      <p className="font-pixel mb-3 text-center text-[16px] leading-6 text-[#a7f070]" style={{ textShadow: "3px 3px 0 #0b0820, 0 0 18px rgba(56,183,100,0.45)" }}>
        GHORZUN
      </p>
      <div className="flex items-center gap-3">
        <img
          src={orcPortrait(chief?.skin ?? 0, chief?.hair ?? 2)}
          alt=""
          width={72}
          height={72}
          className="pixelated shrink-0 rounded-full border-4 border-[#f2b83b] bg-[#241a4d]"
          style={{ boxShadow: "0 0 0 2px #0b0820, 0 0 14px rgba(242,184,59,0.45)" }}
          draggable={false}
        />
        <div className="min-w-0 flex-1">
          <p className="font-pixel truncate text-[12px] leading-5 text-white">
            {pxText((game.playerName?.trim() || t(lang, "chiefFallback")).toUpperCase())}
          </p>
          <p className="text-xl leading-6 text-[#ffcd75]">
            {t(lang, "shelterLevel")} {playerLevel(game)} · {game.orcs.length}/{d.cap} {t(lang, "population").toLowerCase()}
          </p>
        </div>
      </div>

      {/* Barra de nivel (v0.257): XP del tramo actual y la
          que falta para el siguiente nivel. */}
      {(() => {
        const prog = playerLevelProgress(game);
        return (
          <div className="mt-4 border-[3px] border-black bg-[#100c26] px-3 py-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-pixel text-[10px] leading-4 text-[#a7f070]">
                {pxText(`${t(lang, "shelterLevel")} ${prog.level}`.toUpperCase())}
              </p>
              <p className="text-lg leading-5 text-white">
                {t(lang, "profileXp", {
                  current: fmt(prog.current, lang),
                  needed: fmt(prog.needed, lang),
                })}
              </p>
            </div>
            <div
              className="mt-2"
              role="progressbar"
              aria-valuenow={Math.round(prog.pct)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={t(lang, "profileXpMissing", {
                missing: fmt(prog.missing, lang),
                level: prog.level + 1,
              })}
            >
              <Bar value={prog.current} max={prog.needed} color="#38b764" />
            </div>
            <p className="mt-1.5 text-lg leading-5 text-[#cdbcf5]">
              {t(lang, "profileXpMissing", {
                missing: fmt(prog.missing, lang),
                level: prog.level + 1,
              })}
            </p>
          </div>
        );
      })()}

      <label
        htmlFor="player-name"
        className="font-pixel mb-2 mt-5 block text-[9px] text-[#5ce1ff]"
      >
        {pxText(t(lang, "username").toUpperCase())}
      </label>
      <div className="flex gap-2">
        <input
          id="player-name"
          type="text"
          value={name}
          maxLength={24}
          placeholder={t(lang, "usernamePlaceholder")}
          aria-label={t(lang, "username")}
          onChange={(e) => setName(e.target.value)}
          className="min-w-0 flex-1 border-[3px] border-black bg-[#100c26] px-3 py-2.5 text-xl text-white outline-none focus:border-[#ffcd75]"
        />
        <button
          type="button"
          onClick={() => onSaveName(name.trim())}
          disabled={!name.trim() || name.trim() === game.playerName ||
            (nameChangeState(game, Date.now()).nextAt != null)}
          aria-label={t(lang, "saveNameAria")}
          className="px-btn font-pixel shrink-0 bg-[#38b764] px-3 py-2.5 text-[9px] leading-4 text-[#100c26]"
        >
          {t(lang, "saveName")}
        </button>
      </div>
      {(() => {
        const st = nameChangeState(game, Date.now());
        return (
          <p className="mt-1.5 text-lg leading-5 text-[#cdbcf5]" role="status">
            {st.cost === 0
              ? (lang === "en" ? "Your first username is free." : "Tu primer nombre de usuario es gratis.")
              : st.nextAt
                ? (lang === "en"
                    ? `Changing it costs ${st.cost} gold, once every 7 days. Next change: ${new Date(st.nextAt).toLocaleDateString("en-GB")}.`
                    : `Cambiarlo cuesta ${st.cost} de oro, una vez cada 7 días. Próximo cambio: ${new Date(st.nextAt).toLocaleDateString("es-ES")}.`)
                : (lang === "en"
                    ? `Changing it costs ${st.cost} gold (burned in the Bank), once every 7 days.`
                    : `Cambiarlo cuesta ${st.cost} de oro (quemado en el Banco), una vez cada 7 días.`)}
          </p>
        );
      })()}

      <WalletPanel
        lang={lang}
        walletState={walletState}
        busy={walletBusy}
        error={walletError}
        onConnect={onConnectWallet}
        onDisconnect={onDisconnectWallet}
        onSwitchChain={onSwitchChain}
      />

      <div className="mt-5 grid grid-cols-2 gap-1.5 min-[640px]:grid-cols-3">
        {stats.map((stat) => (
          <div key={stat.label} className="border-[3px] border-black bg-[#100c26] px-2 py-2">
            <p className="flex items-center gap-1.5 text-lg leading-5 text-[#cdbcf5]">
              <PxIcon name={stat.icon} size={18} />
              <span className="truncate">{stat.label}</span>
            </p>
            <p className="font-pixel mt-1 truncate text-[12px] text-white">{stat.value}</p>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={onInvite}
        className="px-btn font-pixel mt-4 flex w-full items-center justify-center gap-2 bg-[#c026d3] py-3 text-[10px] text-white"
      >
        <PxIcon name="regalo" size={20} />
        {pxText(t(lang, "refProfileBtn"))}
      </button>

      <button
        type="button"
        onClick={onTribe}
        className="px-btn font-pixel mt-2.5 flex w-full items-center justify-center gap-2 bg-[#f2760a] py-3 text-[10px] text-white"
      >
        <PxIcon name="orco" size={20} />
        {t(lang, "viewTribe")}
      </button>

      <DocsLink lang={lang} />
    </div>
  );
}
