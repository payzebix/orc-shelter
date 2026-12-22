// Genera la versión ESTÁTICA autocontenida de Ghorzun para Vercel.
//
// Toma el cliente del Space (~/workspace/ts-spaces/orc-shelter/client/src),
// sustituye la persistencia en servidor (acciones loadGame/saveGame)
// por localStorage, embebe las fuentes pixel (Press Start 2P + VT323) en
// base64 y empaqueta JS+CSS+fuentes en un único web/index.html sin
// dependencias de servidor ni de la plataforma.
//
// Uso: bun ~/workspace/orc-shelter/build-web.ts
// Salida: ~/workspace/orc-shelter/web/index.html + web/docs.html
//         + web/rooms/*.webp (fondos de sala, carga perezosa)
//         (cleanUrls sirve /docs) + web/version.json + funciones
//         web/api/{referrals,gold}.js. Sin SDK de terceros
//         (v0.146): la wallet es la extensión del navegador
//         (EIP-1193/EIP-6963, sin WalletConnect) y conectar o
//         firmar no depende de ningún servidor ajeno.
// (/docs: guía completa generada desde las constantes reales del
// motor, así los números de la guía son siempre los del juego).

import { cp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
// @ts-expect-error ruta absoluta al plugin ya instalado en el Space
import tailwindPlugin from "/home/hatch/workspace/ts-spaces/orc-shelter/node_modules/bun-plugin-tailwind/index.js";
// Constantes reales del juego para generar /docs sin números a mano.
// @ts-expect-error ruta absoluta al cliente del Space
import {
  BUILD_COST_GROWTH, BUILD_ORDER, CAJA_SORPRESA_EV, CAJA_SORPRESA_TABLE,
  CANDIDATE_TTL_MS, CONSUMPTION,
  MISSION_ARCHETYPES, MISSION_DAILY_COUNT, MISSION_POOL, MISSION_REWARD_GROWTH,
  MISSION_STRENGTH, MISSION_WEEKLY_COUNT, MISSION_WEEKLY_REWARD_MULT,
  DEMOLISH_REFUND, ENEMIES, ENEMY_ATTACKS, ENEMY_LEVELS, ENEMY_SPECIAL_EVERY, ENERGY_PER_LEVEL, GRID_COLS, GRID_ROWS, MARKET_BASE,
  MARKET_FLUCTUATION, MAX_CANDIDATES, MAX_WORKERS, OBJECTIVES, OFFLINE_CAP_MIN, ORC_XP_PER_MIN,
  OFFLINE_RATE, ORC_MAX_LEVEL, OVERFLOW_GOLD_RATE, PRICE_MULT, PROD_MULT, RADIO_THRESHOLD, RARE_ITEM_IDS,
  REBUILD_COST, REFERRAL_RATE, REFERRAL_WELCOME_GOLD_MAX, REFERRAL_WELCOME_GOLD_MIN,
  ENEMY_GOLD_DROP, FINISH_TRAIN_GOLD_COST, GOLD_UPKEEP_LV5,
  FUNDICION_PLAYER_LEVEL, FUNDICION_ORC_LEVEL, FUNDICION_SKILL_MIN, FUNDICION_SKILLS_NEEDED,
  FUNDICION_CLAIM_MIN, FUNDICION_GOLD_BUILD_COST, FUNDICION_IRON_PER_GOLD, FUNDICION_MINERALS_PER_GOLD, FUNDICION_WATER_PER_GOLD, level5GoldCost,
  REFERRAL_WELCOME_GOLD_CHANCE, REFERRAL_WELCOME_GOLD_MAX_BONUS, REFERRAL_WELCOME_GOLD_MIN_BONUS,
  REROLL_CANDIDATES_GOLD_COST, REROLL_MISSIONS_GOLD_COST, REVIVE_GOLD_COST, REVIVE_GOLD_FRAC,
  FLEE_SPEED_MULT, LOW_HEALTH_FRAC, RECOVER_HEALTH_FRAC, REVIVE_GREATER_FRAC, REVIVE_HEALTH_FRAC,
  ROOM_DAMAGE_CAP_FRAC, ROOM_DAMAGE_MULT,
  ROOM_HP, ROOMS, ROOM_MAX_LEVEL, SHOP,
  START, STATS, STAT_CAP, STORAGE_BASE, STORAGE_PER_LEVEL, TOTAL_CELLS,
  TRAIN_TABLE, TRAIN_TIME_MIN, TRAIN_XP_PER_MIN,
  CHAT_HAPPINESS, CHAT_INTERVAL_MAX_SEC, CHAT_INTERVAL_MIN_SEC, CHAT_TARGET_BONUS, CHAT_TARGET_MIN,
  FATIGUE_GAIN_PER_MIN, FATIGUE_RECOVER, FATIGUE_STUDY_PER_MIN, FATIGUE_TRAIN_PER_MIN,
  WAKE_COOLDOWN_MIN, WAKE_HAPPINESS_PENALTY, WORK_CYCLE_SEC,
  UPGRADE_COST_MULT, UPGRADE_PROD_MULT, cocinaWaterPerWorker,
  coinMigrationSplit, derived, enemyLevelChances, forjaMineralPerWorker, infirmaryHealBase, levelPointsRequired, missionReward, objectiveGoldReward,
  missionSimulation, missionTarget, newGame, fundicionSimulation,
  trainCostFactor, trainCostForSkill, trainDurationMin, xpForLevel,
  type EnemyType, type MissionType, type RoomType,
} from "/home/hatch/workspace/ts-spaces/orc-shelter/client/src/game/engine.ts";
// @ts-expect-error ruta absoluta al cliente del Space
import {
  enemyName, missionText, objectiveText, resourceName, roomDesc, roomName,
  shopDesc, shopName, statCode, statName, type Lang,
} from "/home/hatch/workspace/ts-spaces/orc-shelter/client/src/game/i18n.ts";
// @ts-expect-error ruta absoluta al cliente del Space
import { GOLD_PURCHASE_CONFIG } from "/home/hatch/workspace/ts-spaces/orc-shelter/client/src/game/gold-config.ts";
// @ts-expect-error ruta absoluta al cliente del Space
import {
  GOLD_BANK, GOLD_ECONOMY_PROTOTYPE, GOLD_ECONOMY_V5, GOLD_ECONOMY_V6, GOLD_ECONOMY_V7, initialPoolState, quotePackage,
  simulateBurn, simulateBuyPackage, simulateSellGold,
  simulateSmelteryMint, spotPriceEth,
} from "/home/hatch/workspace/ts-spaces/orc-shelter/client/src/game/economy.ts";
// @ts-expect-error ruta absoluta al cliente del Space
import { GAME_VERSION } from "/home/hatch/workspace/ts-spaces/orc-shelter/client/src/game/version.ts";

const HOME = "/home/hatch";
const SPACE_SRC = join(HOME, "workspace/ts-spaces/orc-shelter/client/src");
const SPACE_MODULES = join(HOME, "workspace/ts-spaces/orc-shelter/node_modules");
const ROOT = join(HOME, "workspace/orc-shelter");
const STAGE = join(ROOT, "web-src");
const OUT_DIR = join(ROOT, "web");

function patch(source: string, from: string | RegExp, to: string, label: string): string {
  const next = source.replace(from, to);
  if (next === source) throw new Error(`Parche no aplicado: ${label}`);
  return next;
}

async function embeddedFonts(): Promise<string> {
  // v0.220 (auditoría): el CSS remoto ya no se incrusta tal
  // cual. Timeout, topes de tamaño, solo fonts.gstatic.com,
  // magic wOF2 verificado y @font-face reconstruido localmente
  // desde family/style/weight parseados.
  const cssUrl =
    "https://fonts.googleapis.com/css2?family=Press+Start+2P&family=VT323&display=swap";
  const cssRes = await fetch(cssUrl, {
    signal: AbortSignal.timeout(10_000),
    headers: {
      "User-Agent":
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
    },
  });
  if (!cssRes.ok) throw new Error(`Fuentes HTTP ${cssRes.status}`);
  const css = await cssRes.text();
  if (css.length > 100_000) throw new Error("CSS de fuentes demasiado grande");
  const blocks = css.match(/\/\* latin \*\/\s*@font-face \{[^}]+\}/g) ?? [];
  if (blocks.length !== 2) throw new Error(`Fuentes inesperadas: ${blocks.length} bloques`);
  const allowedFamilies = new Set(["'Press Start 2P'", "'VT323'"]);
  let out = "";
  for (const block of blocks) {
    const family = block.match(/font-family:\s*('[^']+')/)?.[1];
    const style = block.match(/font-style:\s*(normal|italic)/)?.[1] ?? "normal";
    const weight = block.match(/font-weight:\s*(\d{3})/)?.[1] ?? "400";
    const url = block.match(/url\((https:[^)]+\.woff2)\)/)?.[1];
    if (!family || !allowedFamilies.has(family) || !url)
      throw new Error("Bloque de fuente no permitido");
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" ||
        parsed.hostname !== "fonts.gstatic.com")
      throw new Error(`Host de fuente no permitido: ${parsed.hostname}`);
    const fontRes = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!fontRes.ok) throw new Error(`Fuente HTTP ${fontRes.status}`);
    const bytes = Buffer.from(await fontRes.arrayBuffer());
    if (bytes.length > 200_000) throw new Error("Fuente demasiado grande");
    if (bytes.subarray(0, 4).toString("ascii") !== "wOF2")
      throw new Error("La fuente no es woff2");
    out += `@font-face { font-family: ${family}; font-style: ${style}; ` +
      `font-weight: ${weight}; font-display: swap; ` +
      `src: url(data:font/woff2;base64,${bytes.toString("base64")}) ` +
      `format('woff2'); }\n`;
    console.log(`fuente embebida: ${url.split("/").pop()} (${bytes.length} bytes)`);
  }
  return out;
}

async function main() {
  // 1. Copia fresca del cliente del Space a la zona de trabajo.
  await rm(STAGE, { recursive: true, force: true });
  await mkdir(join(STAGE, "game"), { recursive: true });
  for (const f of ["App.tsx", "theme.css"]) {
    await cp(join(SPACE_SRC, f), join(STAGE, f));
  }
  for (const f of ["Shelter.tsx", "engine.ts", "sprites.ts", "i18n.ts", "audio.ts", "wallet.ts", "referrals.ts", "gold.ts", "gold-config.ts", "economy.ts", "roomImages.ts", "version.ts", "social.ts"]) {
    await cp(join(SPACE_SRC, "game", f), join(STAGE, "game", f));
  }
  // Fondos de sala (webp ~38 KB, carga perezosa por tipo presente).
  await mkdir(join(STAGE, "assets"), { recursive: true });
  await cp(join(SPACE_SRC, "assets", "rooms"), join(STAGE, "assets", "rooms"), { recursive: true });
  if (!existsSync(join(STAGE, "node_modules"))) {
    await symlink(SPACE_MODULES, join(STAGE, "node_modules"), "dir");
  }

  // 2. App.tsx: servidor -> localStorage (misma partida, mismas ganancias
  //    offline: el motor ya las calcula desde lastSeen al cargar).
  let app = await readFile(join(STAGE, "App.tsx"), "utf8");
  app = patch(
    app,
    `import { useMutation, useQuery } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { api } from "./api";
`,
    `// Versión estática: el libro de partidas se guarda en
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
      [21, 24, 63, 210].includes(parsed.cells.length);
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
        ![21, 24, 63, 210].includes(parsed.cells.length) ||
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
// v0.245: ningún autoguardado sube a la BD hasta que la carga
// de la BD de esta wallet se resolvió. Antes el autoguardado
// de la partida local fresca podía ganar la carrera, crear su
// fila en minúsculas y tapar la restaurada con clave checksum.
let serverSaveGateWallet = "";
const serverSaveVersionByWallet: Record<string, number> = {};
function saveHash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return text.length + ":" + h;
}
async function flushServerSave() {
  const pending = pendingServerSave;
  if (!pending) return;
  // v0.288: nunca enviar la partida de A con el token de B.
  if (currentWalletAddress().toLowerCase() !== pending.wallet) return;
  pendingServerSave = null;
  const token = getWalletToken();
  if (!token) { pendingServerSave = pending; return; }
  try {
    const res = await fetch("api/save", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + token,
      },
      body: JSON.stringify({ action: "save", state: pending.state,
        expectedVersion: serverSaveVersionByWallet[pending.wallet] }),
      keepalive: true,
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
      const data = (await res.json().catch(() => null)) as
        { version?: unknown; wallet?: unknown } | null;
      if (data && typeof data.version === "number" &&
          (typeof data.wallet !== "string" ||
           data.wallet.toLowerCase() === pending.wallet))
        serverSaveVersionByWallet[pending.wallet] = data.version;
    }
  } catch {
    // Sin red: la copia local queda y el próximo autoguardado
    // con cambios reintenta; nunca se pierde la partida.
  }
}
function scheduleServerSave(bookJson: string) {
  try {
    const parsed = JSON.parse(bookJson) as { saves?: Record<string, string> };
    const wallet = currentWalletAddress().toLowerCase();
    const own = wallet ? parsed.saves?.[wallet] : undefined;
    if (!wallet || !own) return;
    if (serverSaveGateWallet !== wallet) return;
    if (saveHash(own) === lastSentSaveHash) return;
    pendingServerSave = { wallet, state: own };
    window.clearTimeout(saveSyncTimer);
    saveSyncTimer = window.setTimeout(() => void flushServerSave(), 2500);
  } catch { /* libro ilegible: no se sube nada */ }
}
async function loadServerSave(rawWallet: string): Promise<string | null> {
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
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as
      { state?: unknown; version?: unknown; wallet?: unknown } | null;
    if (!data || typeof data.wallet !== "string" ||
        data.wallet.toLowerCase() !== wallet) return null;
    if (currentWalletAddress().toLowerCase() !== wallet) return null;
    if (typeof data.version === "number")
      serverSaveVersionByWallet[wallet] = data.version;
    serverSaveGateWallet = wallet;
    if (typeof data.state !== "string") return null;
    lastSentSaveHash = saveHash(data.state);
    return JSON.stringify({ v: 2, saves: { [wallet]: data.state } });
  } catch {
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
function persistGame(state: string) {
  try {
    const current = window.localStorage.getItem(SAVE_KEY);
    const merged = mergeSaveBooks(current, state);
    // Solo se escribe si cambió (v0.243).
    if (merged !== current) {
      window.localStorage.setItem(SAVE_KEY, merged);
      const backup = window.localStorage.getItem(SAVE_BACKUP_KEY);
      const mergedBackup = mergeSaveBooks(backup, merged);
      if (mergedBackup !== backup)
        window.localStorage.setItem(SAVE_BACKUP_KEY, mergedBackup);
    }
  } catch {
    // Almacenamiento no disponible (modo privado/cuota): el juego sigue.
  }
  scheduleServerSave(state);
}
`,
    "imports de plataforma",
  );
  app = patch(
    app,
    `  const load = useQuery({
    queryKey: ["game", currentUserId],
    enabled: authenticated,
    queryFn: async () =>
      api.loadGame({
        token: getWalletToken() ?? "",
        legacyUserId: legacyClaim()?.userId ?? "",
        legacyProof: legacyClaim()?.proof ?? "",
      }),
  });
  const save = useMutation({
    mutationFn: async (state: string) =>
      api.saveGame({
        token: getWalletToken() ?? "",
        state,
        legacyUserId: legacyClaim()?.userId ?? "",
        legacyProof: legacyClaim()?.proof ?? "",
      }),
  });
`,
    "",
    "hooks de servidor",
  );
  app = patch(
    app,
    `  const lastLoadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!load.data || load.data.error || !load.data.state) return;
    if (lastLoadedRef.current === load.data.state) return;
    lastLoadedRef.current = load.data.state;
    initSaveBook(load.data.state, load.data.userId ?? undefined);
  }, [load.data, initSaveBook]);`,
    `  useEffect(() => {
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
  }, [authenticated, currentUserId, initSaveBook]);`,
    "carga del libro de partidas",
  );
  app = patch(
    app,
    "  disconnectWallet, ensureWalletChain, getWalletToken,",
    "  currentWalletAddress, disconnectWallet, ensureWalletChain, getWalletToken,",
    "import currentWalletAddress para /api/save",
  );
  app = patch(
    app,
    "      if (token) await api.revokeSession({ token }).catch(() => undefined);",
    "      // Web estática: disconnectWallet revoca en /api/gold y /api/referrals.",
    "revocación de sesión del Space",
  );
  app = patch(
    app,
    "      save.mutate(JSON.stringify({ v: 2, saves: saveBookRef.current }));",
    "      persistGame(JSON.stringify({ v: 2, saves: saveBookRef.current }));",
    "autoguardado del libro",
  );
  app = patch(
    app,
    /  if \(authenticated && loadedFor !== currentUserId && loadedFor !== "__local__"\) \{[\s\S]*?\n  \}\n/,
    `  if (!bookLoaded) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#100c26] px-6">
        <p className="font-pixel px-blink text-xs text-[#a7f070]">{t(lang, "loading")}</p>
      </div>
    );
  }
`,
    "pantalla de carga",
  );
  for (const token of [
    "@tanstack",
    "@hatch",
    "api.",
    "load.data",
    "load.isPending",
    "load.error",
    "save.mutate",
    "resetGame",
    "doReset",
    "SafeAreaTopScrim",
  ]) {
    if (app.includes(token)) throw new Error(`Queda dependencia de plataforma: ${token}`);
  }
  await writeFile(join(STAGE, "App.tsx"), app);

  // 3. theme.css: fuera el @import de Google Fonts, dentro @font-face base64.
  const fontsCss = await embeddedFonts();
  let theme = await readFile(join(STAGE, "theme.css"), "utf8");
  theme = patch(
    theme,
    /^@import url\('https:\/\/fonts\.googleapis\.com[^']+'\);\n/m,
    fontsCss,
    "@import de fuentes",
  );
  await writeFile(join(STAGE, "theme.css"), theme);

  // 4. Entrada estática sin SDK ni QueryClient.
  await writeFile(
    join(STAGE, "main.tsx"),
    `import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme.css";

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("missing root element");
createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
`,
  );

  // 5. Bundle en memoria (JS + CSS minificados).
  const result = await Bun.build({
    entrypoints: [join(STAGE, "main.tsx")],
    minify: true,
    target: "browser",
    format: "iife",
    naming: { asset: "rooms/[name]-[hash].[ext]" },
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    plugins: [tailwindPlugin],
  });
  if (!result.success) {
    for (const log of result.logs) console.error(log);
    throw new Error("Bun.build falló");
  }
  let js = "";
  let css = "";
  // Fondos de sala: archivos sueltos en web/rooms/ (el JS los
  // referencia como rooms/<nombre>-<hash>.webp y se descargan solo
  // los de las salas presentes; deploy-vercel.py los sube).
  await rm(join(OUT_DIR, "rooms"), { recursive: true, force: true });
  await mkdir(join(OUT_DIR, "rooms"), { recursive: true });
  let roomImages = 0;
  for (const output of result.outputs) {
    if (output.path.endsWith(".js")) js = await output.text();
    else if (output.path.endsWith(".css")) css = await output.text();
    else if (output.path.endsWith(".webp")) {
      const name = output.path.split("/").pop() ?? "";
      if (!name) throw new Error(`Asset sin nombre: ${output.path}`);
      await writeFile(join(OUT_DIR, "rooms", name), Buffer.from(await output.arrayBuffer()));
      roomImages++;
    } else throw new Error(`Salida inesperada del bundle: ${output.path}`);
  }
  if (roomImages !== 25) throw new Error(`Fondos de sala esperados 25 (24 salas + roca, sin Ascensor v0.258), salieron ${roomImages}`);
  console.log(`OK ${join(OUT_DIR, "rooms")}: ${roomImages} fondos de sala webp`);
  if (!js || !css) throw new Error("Bundle sin JS o sin CSS");
  js = js.replaceAll("</script", "<\\/script");
  css = css.replaceAll("</style", "<\\/style");
  // v0.134 (peso de carga): JS y CSS salen del index a archivos
  // con hash en el nombre y caché inmutable (deploy-vercel.py
  // los sube igual que rooms/): el index pasa de ~770 KB a unos
  // pocos KB, las recargas y el banner de actualización solo
  // descargan lo que cambió y el navegador cachea el resto.
  const { createHash: hashOf } = await import("node:crypto");
  const jsName = `app-${hashOf("sha256").update(js).digest("hex").slice(0, 10)}.js`;
  const cssName = `app-${hashOf("sha256").update(css).digest("hex").slice(0, 10)}.css`;
  for (const f of await (await import("node:fs/promises")).readdir(OUT_DIR)) {
    if (/^app-.*\.(js|css)$/.test(f) && f !== jsName && f !== cssName)
      await rm(join(OUT_DIR, f), { force: true });
  }
  await writeFile(join(OUT_DIR, jsName), js);
  await writeFile(join(OUT_DIR, cssName), css);
  console.log(`OK ${join(OUT_DIR, jsName)}: ${Buffer.byteLength(js)} bytes JS externo`);
  console.log(`OK ${join(OUT_DIR, cssName)}: ${Buffer.byteLength(css)} bytes CSS externo`);

  // 6. Un único index.html autocontenido.
  const favicon =
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#100c26"/><rect x="3" y="4" width="10" height="9" fill="#38b764"/><rect x="2" y="5" width="1" height="3" fill="#38b764"/><rect x="13" y="5" width="1" height="3" fill="#38b764"/><rect x="5" y="7" width="2" height="2" fill="#0b0820"/><rect x="9" y="7" width="2" height="2" fill="#0b0820"/><rect x="5" y="11" width="1" height="2" fill="#f4f4f4"/><rect x="10" y="11" width="1" height="2" fill="#f4f4f4"/></svg>`,
    );
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="color-scheme" content="dark" />
    <meta name="theme-color" content="#100c26" />
    <meta name="description" content="Ghorzun: gestiona un refugio subterráneo de orcos en pixel art neo-retro 16-bit. Construye salas, asigna oficios, comercia en la tienda y el mercado. La partida se guarda en tu navegador." />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <link rel="icon" href="${favicon}" />
    <title>Ghorzun</title>
    <!-- Sin SDK de terceros: wallet de extensión del navegador
         (EIP-1193), sin WalletConnect ni servidor ajeno. -->
    <link rel="stylesheet" href="/${cssName}" />
  </head>
  <body>
    <div id="root"></div>
    <noscript>Ghorzun necesita JavaScript para jugar.</noscript>
    <script defer src="/${jsName}"></script>
  </body>
</html>
`;
  await mkdir(OUT_DIR, { recursive: true });
  const outPath = join(OUT_DIR, "index.html");
  await writeFile(outPath, html);
  console.log(
    `OK ${outPath}: ${Buffer.byteLength(html)} bytes (JS ${js.length}, CSS ${css.length})`,
  );

  // 7. /docs: guía completa autocontenida (EN/ES) generada desde las
  //    constantes del motor importadas arriba.
  const docsHtml = buildDocsHtml(fontsCss, favicon);
  const docsPath = join(OUT_DIR, "docs.html");
  await writeFile(docsPath, docsHtml);
  console.log(`OK ${docsPath}: ${Buffer.byteLength(docsHtml)} bytes`);

  // 7a. /version.json: versión desplegada para el banner de
  // actualización del juego (se sirve sin caché desde
  // deploy-vercel.py; el cliente la compara con su GAME_VERSION
  // embebida y avisa si hay una mayor).
  const versionPath = join(OUT_DIR, "version.json");
  await writeFile(versionPath, JSON.stringify({ version: GAME_VERSION }) + "\n");
  console.log(`OK ${versionPath}: versión ${GAME_VERSION}`);

  // 7b. Backend de referidos: función serverless /api/referrals
  // (fuente en ~/workspace/orc-shelter/api/referrals.js, se copia a
  // web/api/ para que el despliegue la suba junto al juego).
  await mkdir(join(OUT_DIR, "api"), { recursive: true });
  await cp(join(ROOT, "api", "referrals.js"), join(OUT_DIR, "api", "referrals.js"));
  console.log(`OK ${join(OUT_DIR, "api", "referrals.js")}: función de referidos copiada`);
  // 7b2. Backend de compra de oro: /api/gold verifica la
  // transferencia nativa de ETH Sepolia on-chain antes de
  // acreditar (idempotente por hash).
  await cp(join(ROOT, "api", "gold.js"), join(OUT_DIR, "api", "gold.js"));
  console.log(`OK ${join(OUT_DIR, "api", "gold.js")}: función de compra de oro copiada`);
  // 7b3. Backend social v0.242: /api/social (comercio entre
  // jugadores y clanes, sesión firmada por wallet, venta única
  // atómica en el servidor). Mismo store Blob privado.
  await cp(join(ROOT, "api", "social.js"), join(OUT_DIR, "api", "social.js"));
  console.log(`OK ${join(OUT_DIR, "api", "social.js")}: función social copiada`);
  // 7b4. Partidas por wallet v0.243: /api/save guarda/carga la
  // partida en Supabase (ghorzun_saves), Blob solo de respaldo.
  await cp(join(ROOT, "api", "save.js"), join(OUT_DIR, "api", "save.js"));
  console.log(`OK ${join(OUT_DIR, "api", "save.js")}: función de partidas copiada`);

  // 7c. Sin bundle de SDK de terceros (v0.146): se borran los
  // bundles anteriores para que el despliegue no suba ninguno.
  const { readdir } = await import("node:fs/promises");
  for (const f of await readdir(OUT_DIR)) {
    if (/^privy-sdk-.*\.js$/.test(f))
      await rm(join(OUT_DIR, f), { force: true });
  }
  console.log(
    `Banco activo un solo saldo: GhorzunBank ${GOLD_PURCHASE_CONFIG.bankAddress} bloque ${GOLD_PURCHASE_CONFIG.bankDeployBlock} (Comprar/Vender/Historial en cadena, migración 16 registrada bloque ${GOLD_PURCHASE_CONFIG.bankMigrationRegisterBlock}; V7 legacy)`,
  );
}



// ------------------------------------------------------------------
// /docs — guía completa del juego, generada desde las constantes
// reales del motor (engine.ts + i18n.ts). Si cambian los números del
// juego, regenerar con este script actualiza la guía. EN/ES en el
// mismo archivo: por defecto el idioma guardado del juego
// (localStorage orc-shelter-settings-v1) o inglés; selector EN/ES.
// ------------------------------------------------------------------

const esc = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
/** Texto bilingüe: T(lang, inglés, español). */
const T = (lang: Lang, en: string, es: string) => (lang === "es" ? es : en);
/** Número con formato local (1.5 en EN, 1,5 en ES). */
const fmt = (lang: Lang, n: number, digits = 2) =>
  n.toLocaleString(lang === "es" ? "es-ES" : "en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
const signed = (lang: Lang, n: number, digits = 2) =>
  `${n >= 0 ? "+" : "−"}${fmt(lang, Math.abs(n), digits)}`;

/** Producción/min de UN trabajador con stat 5 (factor 0,75) sin Eficiencia. */
const prodPerWorker = (type: RoomType, level: number) =>
  ROOMS[type].base * PROD_MULT * Math.pow(UPGRADE_PROD_MULT, level - 1) * (0.5 + 0.05 * 5);
const energyUseAt = (type: RoomType, level: number) =>
  ENERGY_PER_LEVEL * ROOMS[type].energy * level;
const upgradeCostFrom = (type: RoomType, level: number) =>
  Math.round(ROOMS[type].cost * PRICE_MULT * Math.pow(UPGRADE_COST_MULT, level - 1));
const baseCostOf = (type: RoomType) => Math.round(ROOMS[type].cost * PRICE_MULT);

const DOC_SECTIONS: { id: string; en: string; es: string }[] = [
  { id: "start", en: "Quick start", es: "Inicio rápido" },
  { id: "resources", en: "Resources", es: "Recursos" },
  { id: "coins", en: "Iron & gold coins", es: "Monedas de hierro y oro" },
  { id: "rooms", en: "Rooms", es: "Salas" },
  { id: "orcs", en: "Orcs & stats", es: "Orcos y stats" },
  { id: "training", en: "Training & library", es: "Entrenamiento y biblioteca" },
  { id: "items", en: "Shop & market", es: "Tienda y mercado" },
  { id: "buy-gold", en: "Buy gold (ETH Sepolia)", es: "Comprar oro (ETH Sepolia)" },
  { id: "gold-economy", en: "Gold economy (v0.208)", es: "Economía del oro (v0.208)" },
  { id: "enemies", en: "Enemies", es: "Enemigos" },
  { id: "deep", en: "Digging down (v0.242)", es: "Excavar hacia abajo (v0.242)" },
  { id: "missions", en: "Quests", es: "Misiones" },
  { id: "offline", en: "Offline", es: "Sin conexión" },
  { id: "strategy", en: "Strategy", es: "Estrategia" },
  { id: "wallet", en: "Browser wallet", es: "Wallet del navegador" },
  { id: "referrals", en: "Invites & referrals", es: "Invitaciones y referidos" },
  { id: "faq", en: "FAQ", es: "Preguntas frecuentes" },
];

function docsBody(lang: Lang): string {
  const missionSim = missionSimulation();
  const start = newGame(0);
  const d0 = derived(start);
  const startCap = d0.cap;
  const nextBuildMult = Math.pow(BUILD_COST_GROWTH, 3); // 4 salas iniciales
  const sec = (id: string, title: string, inner: string) =>
    `<section id="${id}-${lang}" class="card"><h2>${esc(title)}</h2>${inner}</section>`;
  const p = (html: string) => `<p>${html}</p>`;
  const ul = (items: string[]) =>
    `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`;
  const table = (head: string[], rows: string[][]) =>
    `<div class="twrap"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead>` +
    `<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  const res = (r: "comida" | "agua" | "energia" | "oro" | "hierro" | "minerales") =>
    esc(resourceName(lang, r));
  const stat = (s: (typeof STATS)[number]) => esc(statCode(lang, s));

  // ---------------------------------------------------------- inicio
  const startSec = sec("start", T(lang, "Quick start", "Inicio rápido"), [
    p(T(lang,
      `You lead a tribe of orcs digging an underground shelter on a ${GRID_COLS}×${GRID_ROWS} grid (${TOTAL_CELLS} cells). There is no final boss: the goal is to grow the tribe, keep food, water and energy in the green, earn iron coins (and scarce gold), complete quests and survive invasions. Your shelter level (on your avatar, top left) rises as you build, upgrade, recruit, win fights and claim objectives.`,
      `Lideras una tribu de orcos que excava un refugio subterráneo en una rejilla de ${GRID_COLS}×${GRID_ROWS} (${TOTAL_CELLS} celdas). No hay jefe final: el objetivo es hacer crecer la tribu, mantener comida, agua y energía en positivo, ganar monedas de hierro (y oro escaso), completar misiones y sobrevivir a las invasiones. Tu nivel de refugio (en tu avatar, arriba a la izquierda) sube al construir, mejorar, reclutar, ganar combates y reclamar objetivos.`)),
    p(T(lang,
      `You start with <b>6 orcs</b> (capacity ${startCap}), <b>${fmt(lang, START.hierro, 0)} iron coins</b>, <b>${fmt(lang, START.oro, 0)} gold</b>, ${fmt(lang, START.comida, 0)} food, ${fmt(lang, START.agua, 0)} water and ${fmt(lang, START.energia, 0)} energy, and four rooms already dug: Kitchen, Distillery, Generator and Dormitory, with two orcs working in each production room. At the start your net rates are about <b>${signed(lang, d0.net.comida)}/min food</b>, <b>${signed(lang, d0.net.agua)}/min water</b> and <b>${signed(lang, d0.net.energia)}/min energy</b> — positive, but tight: every new orc eats and drinks ${fmt(lang, CONSUMPTION)} food and ${fmt(lang, CONSUMPTION)} water per minute.`,
      `Empiezas con <b>6 orcos</b> (cupo ${startCap}), <b>${fmt(lang, START.hierro, 0)} monedas de hierro</b>, <b>${fmt(lang, START.oro, 0)} de oro</b>, ${fmt(lang, START.comida, 0)} de comida, ${fmt(lang, START.agua, 0)} de agua y ${fmt(lang, START.energia, 0)} de energía, y cuatro salas ya excavadas: Cocina, Destilería, Generador y Dormitorio, con dos orcos trabajando en cada sala de producción. Al inicio tus tasas netas son de unos <b>${signed(lang, d0.net.comida)}/min de comida</b>, <b>${signed(lang, d0.net.agua)}/min de agua</b> y <b>${signed(lang, d0.net.energia)}/min de energía</b>: positivas, pero justas; cada orco nuevo come y bebe ${fmt(lang, CONSUMPTION)} de comida y ${fmt(lang, CONSUMPTION)} de agua por minuto.`)),
    `<h3>${T(lang, "Controls", "Controles")}</h3>`,
    ul([
      T(lang, "<b>Play in landscape.</b> On a phone held upright the game asks you to rotate it so the whole shelter fits on screen.",
        "<b>Juega en horizontal.</b> Con el teléfono en vertical el juego te pide girarlo para que todo el refugio quepa en pantalla."),
      T(lang, "<b>Tap rock</b> (the pickaxe cells) to dig and build a room there. <b>Tap a built room</b> to assign orcs, upgrade it or demolish it.",
        "<b>Toca la roca</b> (las celdas con pico) para excavar y construir una sala. <b>Toca una sala construida</b> para asignar orcos, mejorarla o demolerla."),
      T(lang, "<b>Top bar:</b> your avatar (player profile), resource chips and the gear (settings: pause, audio, language, this guide). On small screens each resource shows only its icon and the amount you own; <b>long-press</b> a resource to see how much is generated per minute and per hour, how much is consumed and the net — the card disappears after 10 seconds or when you tap anything else. On large screens the net rate stays visible and long-press works the same.",
        "<b>Barra superior:</b> tu avatar (perfil del jugador), los recursos y el engranaje (configuración: pausa, audio, idioma, esta guía). En pantallas pequeñas cada recurso muestra solo el icono y la cantidad que posees; <b>deja presionado</b> un recurso para ver cuánto se genera por minuto y por hora, cuánto se consume y el neto: la tarjeta desaparece a los 10 segundos o al tocar cualquier otra cosa. En pantallas grandes la tasa neta sigue visible y el dejar presionado funciona igual."),
      T(lang, "<b>Bottom buttons:</b> BUILD, ORCS, QUESTS, SHOP, MARKET, INVITE and NEWS, plus the current one-time objective and its progress.",
        "<b>Botones inferiores:</b> CONSTRUIR, ORCOS, MISIONES, TIENDA, MERCADO, INVITAR y ANUNCIOS, más el objetivo único actual y su progreso."),
      T(lang, `Each room holds up to <b>${MAX_WORKERS} orcs</b>. Orcs walk to their post; a room with nobody in it has its lights off and uses no energy.`,
        `Cada sala admite hasta <b>${MAX_WORKERS} orcos</b>. Los orcos caminan hasta su puesto; una sala sin nadie tiene las luces apagadas y no consume energía.`),
    ]),
    `<h3>${T(lang, "First steps", "Primeros pasos")}</h3>`,
    ul([
      T(lang, "1. Check the net rates in the top bar. If food or water goes red, you have too many mouths for your production: add workers to the Kitchen/Distillery or build a Mushroom Farm before recruiting more orcs.",
        "1. Vigila las tasas netas de la barra superior. Si comida o agua se ponen en rojo, hay demasiadas bocas para tu producción: añade trabajadores a la Cocina/Destilería o construye una Granja de hongos antes de reclutar más orcos."),
      T(lang, "2. Spend your first iron on production: a Mushroom Farm (cheap food) and a Workshop (iron coins) are the classic openers. Follow the one-time objectives — they pay iron (and a little gold) for things you wanted to do anyway. Save your scarce gold for the shop.",
        "2. Gasta tu primer hierro en producción: una Granja de hongos (comida barata) y un Taller (monedas de hierro) son la apertura clásica. Sigue los objetivos únicos: pagan hierro (y un poco de oro) por cosas que ibas a hacer de todos modos. Guarda el oro escaso para la tienda."),
      T(lang, "3. Match orcs to rooms by their best stat (see Orcs & stats). A stat-7 orc produces far more than a stat-3 one in the same room.",
        "3. Asigna cada orco a la sala de su mejor stat (ver Orcos y stats). Un orco con stat 7 produce mucho más que uno con stat 3 en la misma sala."),
      T(lang, "4. When energy goes negative, rooms that use energy stop working (the Generator keeps running). Build or upgrade a Generator, or empty a room to switch it off.",
        "4. Si la energía entra en negativo, las salas que consumen energía dejan de trabajar (el Generador sigue). Construye o mejora un Generador, o vacía una sala para apagarla."),
      T(lang, "5. Build a Radio to recruit, a Mine to sell minerals, and only then a Forge — the Forge needs the Mine. Keep some iron in reserve for rooms and training, and your gold for the shop.",
        "5. Construye una Radio para reclutar, una Mina para vender minerales y solo después una Forja: la Forja necesita la Mina. Guarda algo de hierro de reserva para salas y entrenamiento, y el oro para la tienda."),
    ]),
    p(T(lang,
      `<b>Game version ${GAME_VERSION}.</b> The current version is shown at the end of Settings (gear icon). Every normal update adds +0.001 and every big update +0.01. If your phone is running an older version and a new one is out, an <b>\u201cUpdate available!\u201d</b> banner pops up with the new version and yours: tap <b>UPDATE</b> and the game saves your progress and reloads already updated, losing nothing; the X dismisses it for that session. It checks on open (with short retries), every 5 minutes, when you return to the game, when the page is restored from the phone's back-forward cache and when the network comes back — also over the sign-in screen — and never shows if you are already on the latest version.`,
      `<b>Versión del juego ${GAME_VERSION}.</b> La versión actual se ve al final de Configuración (icono del engranaje). Cada actualización normal sube +0,001 y cada una grande +0,01. Si tu teléfono tiene cargada una versión antigua y ya salió una nueva, aparece un banner emergente <b>«¡Actualización disponible!»</b> con la versión nueva y la tuya: toca <b>ACTUALIZAR</b> y el juego guarda tu partida y se recarga ya actualizado, sin perder nada; la X lo cierra por esa sesión. Se comprueba al abrir (con reintentos cortos), cada 5 minutos, al volver al juego, al restaurarse la página desde la caché del teléfono y al recuperar la red, también sobre la pantalla de inicio de sesión, y no sale si ya estás en la última versión.`)),
    p(T(lang,
      `<b>Security (v0.288, full audit fixed).</b> Concurrent gold credit/debit uses a single flight lease, burns are bound to intent/category/refId, starting gold cannot become sellable through trade, box/chest prizes are fair-value, treasury/patrol/prison/expeditions/armory/laboratory are capped, floor bosses never lose the paid room, clan kills cannot be forged by spam, trade states recover, saves use expected-version, split-brain imports fail closed, and one Bank balance is shown everywhere. Legacy contracts stay paused/legacy; Bank V2 is corrected and tested but not deployed. <b>Security (v0.220, Cloudflare audit: high and medium findings fixed).</b> Sessions: the server issues the login nonce and dates (challenge), the signed domain must be on the server allow-list (never Origin/Referer), the token lives in sessionStorage and disconnecting revokes every session. Legacy migration: no new entitlement is created from an unburned old-token balance — claiming in the Bank first burns the old GGOLD and the server verifies that consumption; a drop in your old-token balance debits the unminted entitlement, on-chain claimed amounts are reconciled on every sync, and in-game spending never nets against entitlement still claimable on-chain. Smeltery: without a verified build burn (or a pre-v0.220 account with history) claims are capped at 1/day per wallet and 12/day shared across unverified wallets, so fabricated wallets cannot drain the 240/day global cap; earned gold no longer starts with an instant allowance. Burn intents carry server-side prices and coverage, and delivery happens only after the server confirms the claim. Welcome-box caps (3/referrer/day, 50/day global) hold under concurrency. The deployed V6/V5 contracts are immutable and were not modified: since <b>v0.232 the Bank contract is live with one balance</b> (buy/sell/spend/earn/consume/history on-chain, migration claimed once and wallet GGOLD handed over and locked, 240/day sell caps), deployed at the owner's express order; the V7/V6 economies stay legacy.`,
      `<b>Seguridad (v0.288, auditoría completa corregida).</b> Crédito/débito concurrente con lease único, quema ligada a intención/categoría/refId, oro inicial no convertible por comercio, caja/cofre con valor justo, tesorería/patrulla/prisión/expediciones/armería/laboratorio con límites, jefes de piso sin perder la sala pagada, kills de clan no forjables, comercio recuperable, guardado con expected-version, split-brain fail-closed y un solo saldo del Banco en todas partes. Los legacy quedan pausados/legacy; Banco V2 corregido y probado sin desplegar. <b>Seguridad (v0.220, auditoría Cloudflare: altos y medios corregidos).</b> Sesiones: el servidor emite el nonce y las fechas de login (challenge), el dominio firmado debe estar en la allow-list del servidor (nunca Origin/Referer), el token vive en sessionStorage y desconectar revoca todas las sesiones. Migración legacy: ya no se crea derecho nuevo desde un saldo del token viejo sin quemar: reclamar en el Banco quema primero el GGOLD viejo y el servidor verifica ese consumo; si tu saldo viejo baja, el derecho sin mintear se debita en la misma medida, lo reclamado en cadena se reconcilia en cada sincronización y el gasto en juego nunca netea contra derecho aún reclamable en cadena. Fundición: sin quema verificada de construirla (o cuenta anterior a v0.220 con historial) el reclamo se capa a 1/día por wallet y 12/día compartidos entre wallets no verificadas, así las wallets fabricadas no agotan el global de 240/día; el oro ganado ya no nace con allowance instantáneo. Las intenciones de quema llevan precio y cobertura del servidor, y la entrega ocurre solo tras confirmar el reclamo en el servidor. Los topes de caja de bienvenida (3/referidor/día, 50/día global) aguantan concurrencia. Los contratos V6/V5 desplegados son inmutables y no se modificaron: desde la <b>v0.232 el contrato Banco está activo con un solo saldo</b> (comprar/vender/gastar/ganar/consumir/historial en cadena, migración reclamada una vez y GGOLD en wallet entregado y bloqueado, topes de venta 240/día), desplegado por orden expresa del dueño; las economías V7/V6 quedan legacy.`)),
  ].join(""));

  // -------------------------------------------------------- recursos
  const marketRows = (Object.keys(MARKET_BASE) as (keyof typeof MARKET_BASE)[]).map((r) => [
    res(r),
    `${fmt(lang, MARKET_BASE[r])} ${T(lang, "iron", "hierro")}`,
    `${fmt(lang, MARKET_BASE[r] * (1 - MARKET_FLUCTUATION))} – ${fmt(lang, MARKET_BASE[r] * (1 + MARKET_FLUCTUATION))}`,
  ]);
  const resourcesSec = sec("resources", T(lang, "Resources", "Recursos"), [
    p(T(lang,
      `Production formula for every producing room, per worker: <b>base × ${fmt(lang, PROD_MULT)} × ${fmt(lang, UPGRADE_PROD_MULT)}<sup>level−1</sup> × (0.5 + 0.05 × stat) × (1 + 0.02 × ${stat("EFI")})</b> per minute. A stat-5 worker has factor 0.75; a stat-10 worker, 1.0; a stat-20 worker, 1.5. The floating number over a room every 5 seconds is what it produced in those 5 seconds.`,
      `Fórmula de producción de toda sala productora, por trabajador: <b>base × ${fmt(lang, PROD_MULT)} × ${fmt(lang, UPGRADE_PROD_MULT)}<sup>nivel−1</sup> × (0,5 + 0,05 × stat) × (1 + 0,02 × ${stat("EFI")})</b> por minuto. Un trabajador con stat 5 tiene factor 0,75; con stat 10, 1,0; con stat 20, 1,5. El número flotante sobre una sala cada 5 segundos es lo que produjo en esos 5 segundos.`)),
    table(
      [T(lang, "Resource", "Recurso"), T(lang, "Start", "Inicio"), T(lang, "Storage cap", "Almacenamiento"), T(lang, "Produced by", "Lo produce"), T(lang, "Spent on", "Se gasta en")],
      [
        [res("comida"), fmt(lang, START.comida, 0), fmt(lang, STORAGE_BASE.comida, 0),
          T(lang, "Kitchen, Mushroom Farm", "Cocina, Granja de hongos"),
          T(lang, `${fmt(lang, CONSUMPTION)}/min per orc; stolen in failed invasions; sellable`, `${fmt(lang, CONSUMPTION)}/min por orco; lo roban en invasiones perdidas; vendible`)],
        [res("agua"), fmt(lang, START.agua, 0), fmt(lang, STORAGE_BASE.agua, 0),
          T(lang, "Distillery", "Destilería"),
          T(lang, `${fmt(lang, CONSUMPTION)}/min per orc + Kitchen lv3+; sellable`, `${fmt(lang, CONSUMPTION)}/min por orco + Cocina nv3+; vendible`)],
        [res("energia"), fmt(lang, START.energia, 0), fmt(lang, STORAGE_BASE.energia, 0),
          T(lang, "Generator", "Generador"),
          T(lang, `Occupied rooms: ${fmt(lang, ENERGY_PER_LEVEL)} × room weight × level per min; sellable`, `Salas ocupadas: ${fmt(lang, ENERGY_PER_LEVEL)} × peso de sala × nivel por min; vendible`)],
        [res("hierro"), fmt(lang, START.hierro, 0), T(lang, "No cap", "Sin tope"),
          T(lang, "Workshop, Forge, market sales, quests, enemy loot, referrals", "Taller, Forja, ventas en el mercado, misiones, botín de enemigos, referidos"),
          T(lang, "Digging, building, upgrading, training, repairs", "Excavar, construir, mejorar, entrenar, reparaciones")],
        [res("oro"), fmt(lang, START.oro, 0), T(lang, "No cap", "Sin tope"),
          T(lang, "Hard quests, one-time objectives, boss/elite drops", "Misiones difíciles, objetivos únicos, botín de jefes/élites"),
          T(lang, "Shop, premium services, lv5 room upkeep", "Tienda, servicios premium, mantenimiento de salas nv5")],
        [res("minerales"), fmt(lang, START.minerales, 0), fmt(lang, STORAGE_BASE.minerales, 0),
          T(lang, "Mine", "Mina"),
          T(lang, "Forge fuel; sellable (best market price)", "Combustible de la Forja; vendible (mejor precio de mercado)")],
        [T(lang, "Happiness", "Felicidad"), "75%", "0–100%",
          T(lang, "Good room fit, dormitories, being fed", "Buen encaje en su sala, dormitorios, estar alimentado"),
          T(lang, "Hunger, thirst, no room, no power, lost invasions", "Hambre, sed, sin sala, sin energía, invasiones perdidas")],
      ]),
    p(T(lang,
      `Storage caps are base values: each Storage room level adds <b>+${STORAGE_PER_LEVEL}</b> to food, water, energy and minerals. Anything produced over the cap is <b>not lost silently</b> (since 2026-12-21): the excess converts to iron at <b>${fmt(lang, OVERFLOW_GOLD_RATE * 100, 0)}% of the base market price</b> (food/water ${fmt(lang, MARKET_BASE.comida * OVERFLOW_GOLD_RATE)} iron per unit, energy ${fmt(lang, MARKET_BASE.energia * OVERFLOW_GOLD_RATE)}, minerals ${fmt(lang, MARKET_BASE.minerales * OVERFLOW_GOLD_RATE)}), with a notice in the log — selling the surplus yourself at a good market hour still pays far more, and the Reinforced Storage upgrade adds +100 cap per purchase. Iron and gold have no cap. Since v0.206 energy degrades by priority instead of collapsing: if stored energy runs out and generation is below total use, essential rooms (Generator, Kitchen, Distillery, Infirmary, Dormitory, Farm, Storage) stay powered first, then Mine/Forge/Workshop, then Radio/Training/Library/Smeltery. A complete shelter can feed itself (test: 37.3/min generated vs 25.0/min consumed), and if you are truly ruined an <b>emergency salvage</b> (150 iron, 60 food, 60 water, 60 energy, 30 minerals, no gold, once every 24 h) appears so no save is unrecoverable.`,
      `Los topes de almacenamiento son los base: cada nivel de Almacén suma <b>+${STORAGE_PER_LEVEL}</b> a comida, agua, energía y minerales. Lo que se produce por encima del tope <b>ya no se pierde en silencio</b> (desde el 2026-12-21): el excedente se convierte en hierro al <b>${fmt(lang, OVERFLOW_GOLD_RATE * 100, 0)}% del precio base de mercado</b> (comida/agua ${fmt(lang, MARKET_BASE.comida * OVERFLOW_GOLD_RATE)} de hierro por unidad, energía ${fmt(lang, MARKET_BASE.energia * OVERFLOW_GOLD_RATE)}, minerales ${fmt(lang, MARKET_BASE.minerales * OVERFLOW_GOLD_RATE)}), con aviso en el registro; vender el excedente tú mismo en una buena hora de mercado sigue pagando mucho más, y la mejora Almacén reforzado suma +100 de tope por compra. El hierro y el oro no tienen tope. Desde la v0.206 la energía se degrada por prioridad en vez de colapsar: si se agota la almacenada y la generación no cubre el consumo total, se alimentan primero las salas esenciales (Generador, Cocina, Destilería, Enfermería, Dormitorio, Granja, Almacén), después Mina/Forja/Taller y por último Radio/Entrenamiento/Biblioteca/Fundición. Un refugio completo puede alimentarse (prueba: 37,3/min generados contra 25,0/min consumidos), y si estás realmente en ruina aparece un <b>salvamento de emergencia</b> (150 de hierro, 60 de comida, 60 de agua, 60 de energía, 30 minerales, sin oro, una vez cada 24 h) para que ninguna partida sea irrecuperable.`)),
    p(T(lang,
      `Happiness drifts toward a target: base 65, +2 per Dormitory level (up to +15), +15 if the orc's stat fits its room (7+), −10 if it is a bad fit (3 or less), −15 with no room, −35 hungry and −35 thirsty, −10 in an unpowered room. Above 60% happiness, fed and watered orcs slowly regenerate health.`,
      `La felicidad se mueve hacia un objetivo: base 65, +2 por nivel de Dormitorio (hasta +15), +15 si el stat del orco encaja con su sala (7+), −10 si encaja mal (3 o menos), −15 sin sala, −35 con hambre y −35 con sed, −10 en sala sin energía. Con felicidad mayor del 60%, los orcos alimentados e hidratados regeneran salud poco a poco.`)),
    `<h3>${T(lang, "Market prices (per unit)", "Precios de mercado (por unidad)")}</h3>`,
    table([T(lang, "Resource", "Recurso"), T(lang, "Base price", "Precio base"), T(lang, `Hourly range (±${fmt(lang, MARKET_FLUCTUATION * 100, 0)}%)`, `Rango por hora (±${fmt(lang, MARKET_FLUCTUATION * 100, 0)}%)`)], marketRows),
  ].join(""));

  // ------------------------------------------------- dos monedas
  const coinsSec = sec("coins", T(lang, "Iron & gold coins (v0.112)", "Monedas de hierro y oro (v0.112)"), [
    p(T(lang,
      `Since v0.112 there are <b>two coins</b>, each with its own top-bar icon and long-press detail. <b>Iron coins</b> are the work currency: digging, building and upgrading rooms, training/library, repairing and rebuilding are paid in iron, and demolishing refunds ${fmt(lang, DEMOLISH_REFUND * 100, 0)}% in iron. <b>Gold</b> is scarce and valuable: it pays for the <b>shop</b> and premium services, and only hard quests, one-time objectives, bosses/elites give it. A new player starts with <b>${fmt(lang, START.hierro, 0)} iron</b> (enough for the first rooms) and only <b>${fmt(lang, START.oro, 0)} gold</b>.`,
      `Desde la v0.112 hay <b>dos monedas</b>, cada una con su icono en la barra superior y su detalle al dejar presionado. Las <b>monedas de hierro</b> son la moneda de trabajo: excavar, construir y mejorar salas, entrenamiento/biblioteca, reparar y reconstruir se pagan en hierro, y demoler devuelve el ${fmt(lang, DEMOLISH_REFUND * 100, 0)}% en hierro. El <b>oro</b> es escaso y valioso: paga la <b>tienda</b> y los servicios premium, y solo lo dan las misiones difíciles, los objetivos únicos, los jefes/élites. Un jugador nuevo empieza con <b>${fmt(lang, START.hierro, 0)} de hierro</b> (suficiente para las primeras salas) y solo <b>${fmt(lang, START.oro, 0)} de oro</b>.`)),
    table(
      [T(lang, "Coin", "Moneda"), T(lang, "Earned from", "Se gana con"), T(lang, "Spent on", "Se gasta en")],
      [
        [T(lang, "<b>Iron</b>", "<b>Hierro</b>"),
          T(lang, "Forge and Workshop production, selling minerals/resources at the market, enemy loot, quest and objective rewards, welcome box (100–2,500), 5% referral share, storage overflow (25% of base market price), Mystery Crate 100–250, War Chest 50–150",
            "Producción de Forja y Taller, venta de minerales/recursos en el mercado, botín de enemigos, recompensas de misiones y objetivos, caja de bienvenida (100–2.500), 5% de referidos, excedente de almacén (25% del precio base de mercado), Caja sorpresa 100–250, Cofre de guerra 50–150"),
          T(lang, "Digging/building/upgrading rooms, training & library, repairing/rebuilding",
            "Excavar/construir/mejorar salas, entrenamiento y biblioteca, reparar/reconstruir")],
        [T(lang, "<b>Gold</b>", "<b>Oro</b>"),
          T(lang, `Hard quests only (table below), one-time objectives (max(1, iron reward/50) gold each, 66 total), LV3 boss ${fmt(lang, ENEMY_GOLD_DROP.p3 * 100, 0)}% chance of ${ENEMY_GOLD_DROP.min3}–${ENEMY_GOLD_DROP.max3}, LV2 elite ${fmt(lang, ENEMY_GOLD_DROP.p2 * 100, 0)}% chance of ${ENEMY_GOLD_DROP.min2}–${ENEMY_GOLD_DROP.max2}, welcome box ${fmt(lang, REFERRAL_WELCOME_GOLD_CHANCE * 100, 0)}% chance of ${REFERRAL_WELCOME_GOLD_MIN_BONUS}–${REFERRAL_WELCOME_GOLD_MAX_BONUS}, and since v0.157 the late-game <b>Gold Smeltery</b> (player lv${FUNDICION_PLAYER_LEVEL}+, daily-capped — see Rooms)`,
            `Solo misiones difíciles (tabla abajo), objetivos únicos (máx(1, recompensa de hierro/50) de oro c/u, 66 en total), jefe NV3 ${fmt(lang, ENEMY_GOLD_DROP.p3 * 100, 0)}% de ${ENEMY_GOLD_DROP.min3}–${ENEMY_GOLD_DROP.max3}, élite NV2 ${fmt(lang, ENEMY_GOLD_DROP.p2 * 100, 0)}% de ${ENEMY_GOLD_DROP.min2}–${ENEMY_GOLD_DROP.max2}, caja de bienvenida ${fmt(lang, REFERRAL_WELCOME_GOLD_CHANCE * 100, 0)}% de ${REFERRAL_WELCOME_GOLD_MIN_BONUS}–${REFERRAL_WELCOME_GOLD_MAX_BONUS} y, desde v0.157, la <b>Fundición</b> tardía (jugador nv${FUNDICION_PLAYER_LEVEL}+, con tope diario: ver Salas)`),
          T(lang, `Shop, lv5 upkeep, revive without potion (${REVIVE_GOLD_COST}), finish training instantly (${FINISH_TRAIN_GOLD_COST}), re-roll radio candidates (${REROLL_CANDIDATES_GOLD_COST}), re-roll quests (${REROLL_MISSIONS_GOLD_COST.daily} daily / ${REROLL_MISSIONS_GOLD_COST.weekly} weekly), exclusive decorations, building/upgrading the Gold Smeltery (v0.157)`,
            `Tienda, mantenimiento nv5, revivir sin poción (${REVIVE_GOLD_COST}), terminar entrenamiento al instante (${FINISH_TRAIN_GOLD_COST}), re-tirar candidatos de radio (${REROLL_CANDIDATES_GOLD_COST}), re-tirar misiones (${REROLL_MISSIONS_GOLD_COST.daily} diarias / ${REROLL_MISSIONS_GOLD_COST.weekly} semanales), decoraciones exclusivas, construir/mejorar la Fundición (v0.157)`)],
      ]),
    `<h3>${T(lang, "Gold from quests (only the hard ones)", "Oro de misiones (solo las difíciles)")}</h3>`,
    p(T(lang,
      `Quest rewards are paid in <b>iron</b>; gold is added only on hard quests, scaled by strength S (see Quests): <b>daily</b> boss round(3×S<sup>0.3</sup>) (~3–6) and elite round(2×S<sup>0.3</sup>) (~2–4), everything else 0; <b>weekly</b> boss round(8×S<sup>0.3</sup>) (~8–15), elite round(5×S<sup>0.3</sup>) (~5–10), enemies round(3×S<sup>0.3</sup>) (~3–5), build/upgrade round(2×S<sup>0.3</sup>) (~2–4) and recruit ~2–3, everything else 0. Simulation (clearing everything): expected iron/day ~279 at level 1, ~1,015 at level 10 and ~1,650 at level 26; expected <b>gold/day ~0.8 / ~5.7 / ~7.1</b> — scarce but reachable. There is <b>no gold commission on market sales</b>: the market pays only iron, and nothing bought with gold can be sold back for gold, so there is no arbitrage.`,
      `Las recompensas de misiones se pagan en <b>hierro</b>; el oro se suma solo en las misiones difíciles, según la fortaleza S (ver Misiones): <b>diarias</b> jefe round(3×S<sup>0,3</sup>) (~3–6) y élite round(2×S<sup>0,3</sup>) (~2–4), el resto 0; <b>semanales</b> jefe round(8×S<sup>0,3</sup>) (~8–15), élite round(5×S<sup>0,3</sup>) (~5–10), enemigos round(3×S<sup>0,3</sup>) (~3–5), construir/mejorar round(2×S<sup>0,3</sup>) (~2–4) y reclutar ~2–3, el resto 0. Simulación (completando todo): hierro/día esperado ~279 en nivel 1, ~1.015 en nivel 10 y ~1.650 en nivel 26; <b>oro/día esperado ~0,8 / ~5,7 / ~7,1</b>: escaso pero alcanzable. <b>No hay comisión en oro al vender en el mercado</b>: el mercado paga solo hierro y nada comprado con oro se revende por oro, así que no hay arbitraje.`)),
    `<h3>${T(lang, "Level-5 rooms that consume gold", "Salas nivel 5 que consumen oro")}</h3>`,
    table(
      [T(lang, "Room (lv5)", "Sala (nv5)"), T(lang, "Gold/min while working", "Oro/min trabajando"), T(lang, "With no gold", "Sin oro")],
      (["forja", "taller", "radio", "enfermeria"] as RoomType[]).map((type) => [
        esc(roomName(lang, type)),
        fmt(lang, GOLD_UPKEEP_LV5[type] ?? 0, 3),
        type === "radio"
          ? T(lang, "Signal advances at half speed", "La señal avanza a mitad de velocidad")
          : type === "enfermeria"
            ? T(lang, "Healing at half rate", "Cura a mitad de ritmo")
            : T(lang, "Produces at half rate", "Produce a mitad de ritmo"),
      ])),
    p(T(lang,
      `Upkeep is charged only while the lv5 room has orcs present and power. All four working at once cost 0.0165 gold/min (~1 gold/hour, halved in v0.134 against ~7 gold/day from hard quests). At zero gold the room warns <b>NO GOLD: HALF RATE</b> and the gold chip turns red; the iron chip turns red when net iron generation is under 0.25/min. Hiding the top bar (eye) now leaves compact <b>iron, gold and health</b> chips.`,
      `El mantenimiento se cobra solo mientras la sala nv5 tiene orcos presentes y energía. Las cuatro trabajando a la vez cuestan 0,0165 de oro/min (~1 de oro/hora, la mitad desde v0.134 contra ~7 de oro/día de misiones difíciles). Con el oro a cero la sala avisa <b>SIN ORO: MITAD DE RENDIMIENTO</b> y el chip de oro se pone en rojo; el chip de hierro se pone en rojo si la generación neta de hierro baja de 0,25/min. Ocultar la barra superior (ojo) ahora deja chips compactos de <b>hierro, oro y vida</b>.`)),
    `<h3>${T(lang, "Migration of existing saves", "Migración de partidas existentes")}</h3>`,
    p(T(lang,
      `Nobody lost progress or value: saved gold up to 10 stayed gold; above that, <b>min(100, 10 + 5% of the total)</b> stayed gold and the rest became iron 1:1 (189 gold → ${coinMigrationSplit(189).gold} gold + ${coinMigrationSplit(189).iron} iron; 600 → ${coinMigrationSplit(600).gold} + ${coinMigrationSplit(600).iron}; 5,000 → ${coinMigrationSplit(5000).gold} + ${coinMigrationSplit(5000).iron}), shown once in game. Referral balances already earned claim 1:1 as iron, and quests in progress kept their target and progress (their nominal reward now pays in iron).`,
      `Nadie perdió progreso ni valor: el oro guardado hasta 10 quedó en oro; por encima, <b>mín(100, 10 + 5% del total)</b> quedó en oro y el resto pasó a hierro 1:1 (189 de oro → ${coinMigrationSplit(189).gold} de oro + ${coinMigrationSplit(189).iron} de hierro; 600 → ${coinMigrationSplit(600).gold} + ${coinMigrationSplit(600).iron}; 5.000 → ${coinMigrationSplit(5000).gold} + ${coinMigrationSplit(5000).iron}), con aviso único en el juego. Los saldos de referidos ya ganados se reclaman 1:1 en hierro, y las misiones en curso conservaron meta y progreso (su recompensa nominal ahora se paga en hierro).`)),
  ].join(""));

  // ----------------------------------------------------------- salas
  const roomNotes: Record<RoomType, { en: string; es: string }> = {
    cocina: {
      en: `From lv3 it also drinks water: ${[3, 4, 5].map((l) => `lv${l} ${fmt(lang, cocinaWaterPerWorker(l))}/min per worker`).join(", ")}. With no water it produces at half rate.`,
      es: `Desde nv3 también bebe agua: ${[3, 4, 5].map((l) => `nv${l} ${fmt(lang, cocinaWaterPerWorker(l))}/min por trabajador`).join(", ")}. Sin agua produce a la mitad.`,
    },
    destileria: { en: "Your only water source. Keep its net rate above the Kitchen's thirst.", es: "Tu única fuente de agua. Mantén su tasa neta por encima de la sed de la Cocina." },
    generador: { en: "Uses no energy itself and never pauses, even at zero energy.", es: "No consume energía y nunca se pausa, ni con la energía a cero." },
    granja: { en: "Cheaper food than the Kitchen and no water use at any level.", es: "Comida más barata que la Cocina y sin consumo de agua a ningún nivel." },
    forja: {
      en: `Requires a built Mine. Burns minerals per worker by level: ${[1, 2, 3, 4, 5].map((l) => `lv${l} ${fmt(lang, forjaMineralPerWorker(l))}/min`).join(", ")} (times assigned orcs). With no mine or no minerals it produces nothing.`,
      es: `Requiere una Mina construida. Quema minerales por trabajador según nivel: ${[1, 2, 3, 4, 5].map((l) => `nv${l} ${fmt(lang, forjaMineralPerWorker(l))}/min`).join(", ")} (por los orcos asignados). Sin mina o sin minerales no produce nada.`,
    },
    taller: { en: "Steady iron coins with no inputs. The early-game iron engine. At lv5 it consumes a little gold per minute (see Iron & gold coins).", es: "Monedas de hierro constantes sin insumos. El motor de hierro del inicio. A nv5 consume un poco de oro por minuto (ver Monedas de hierro y oro)." },
    dormitorio: { en: "+4 capacity per level. Orcs assigned here rest: +0.8 health/min and happier tribe. If the Dormitory is attacked (or a LV3 boss hits it as a neighbor), nobody sleeps through it: they get up and fight, and rest healing pauses until the incident ends.", es: "+4 de cupo por nivel. Los orcos asignados descansan: +0,8 de salud/min y tribu más feliz. Si atacan el Dormitorio (o un jefe NV3 lo golpea como vecina), nadie sigue durmiendo: se levantan y pelean, y la curación de descanso se pausa hasta que termina el incidente." },
    entrenamiento: { en: "See Training & library: prepaid sessions priced by skill value, 60–30 min by room level, locked orc, stat roll by level.", es: "Ver Entrenamiento y biblioteca: sesiones pagadas por adelantado según el valor de la habilidad, 60–30 min según nivel de sala, orco bloqueado, tirada según nivel." },
    biblioteca: { en: "See Training & library: prepaid sessions priced by skill value, 60–30 min by room level, locked orc, stat roll by level.", es: "Ver Entrenamiento y biblioteca: sesiones pagadas por adelantado según el valor de la habilidad, 60–30 min según nivel de sala, orco bloqueado, tirada según nivel." },
    enfermeria: {
      en: `Medics heal themselves by 3 × (0.5 + 0.05 × own CHA) × Efficiency health/min. Wounded orcs at ${fmt(lang, LOW_HEALTH_FRAC * 100, 0)}% health or less run here on their own (if it has space and power), lie on a bed and heal at ${[1, 2, 3, 4, 5].map((l) => `lv${l} ${fmt(lang, infirmaryHealBase(l), 0)}`).join(" · ")} health/min plus 2 × (0.5 + 0.05 × CHA) × Efficiency per present medic, returning to their room at ${fmt(lang, RECOVER_HEALTH_FRAC * 100, 0)}% health.`,
      es: `Los médicos se curan a sí mismos 3 × (0,5 + 0,05 × su CAR) × Eficiencia de salud/min. Los orcos heridos al ${fmt(lang, LOW_HEALTH_FRAC * 100, 0)}% de vida o menos corren aquí solos (si hay cupo y energía), se tumban en camilla y se curan a ${[1, 2, 3, 4, 5].map((l) => `nv${l} ${fmt(lang, infirmaryHealBase(l), 0)}`).join(" · ")} de salud/min más 2 × (0,5 + 0,05 × CAR) × Eficiencia por médico presente, y vuelven a su sala al ${fmt(lang, RECOVER_HEALTH_FRAC * 100, 0)}% de vida.`,
    },
    radio: {
      en: `Fills a signal bar (${fmt(lang, RADIO_THRESHOLD, 0)} points; each worker PRESENT in the room adds (0.5 + 0.05 × CHA) × Efficiency points per second — one CHA-5 orc needs about ${fmt(lang, RADIO_THRESHOLD / 0.75 / 60, 0)} min per candidate, a CHA-9 orc about ${fmt(lang, RADIO_THRESHOLD / 0.95 / 60, 0)} min). The bar is the real progress toward the next candidate: the panel shows the percentage and the estimated time with the current crew, changing staff never makes it jump (only its speed changes), overflow past a full bar carries into the next candidate, and it pauses — saying why — when the candidate list is full, the Radio is under attack, or nobody is present. Each full bar brings one candidate (max ${MAX_CANDIDATES} waiting).`,
      es: `Llena una barra de señal (${fmt(lang, RADIO_THRESHOLD, 0)} puntos; cada trabajador PRESENTE en la sala suma (0,5 + 0,05 × CAR) × Eficiencia puntos por segundo: un orco con CAR 5 tarda unos ${fmt(lang, RADIO_THRESHOLD / 0.75 / 60, 0)} min por candidato y uno con CAR 9 unos ${fmt(lang, RADIO_THRESHOLD / 0.95 / 60, 0)} min). La barra es el avance real hasta el próximo candidato: el panel muestra el porcentaje y el tiempo estimado con el personal actual, cambiar el personal no la hace saltar (solo cambia su velocidad), el excedente al llenarla pasa al siguiente candidato, y se pausa —diciendo por qué— si la lista de candidatos está llena, la Radio está bajo ataque o no hay nadie presente. Cada barra completa trae un candidato (máx. ${MAX_CANDIDATES} esperando).`,
    },
    almacen: { en: `+${STORAGE_PER_LEVEL} storage per level for food, water, energy and minerals. No work posts, no energy use.`, es: `+${STORAGE_PER_LEVEL} de almacenamiento por nivel para comida, agua, energía y minerales. Sin puestos y sin consumo de energía.` },
    mina: { en: "Minerals sell for the best market price and fuel the Forge. Build it before the Forge.", es: "Los minerales se venden al mejor precio de mercado y alimentan la Forja. Constrúyela antes que la Forja." },
    fundicion: { en: `Late-game gold room (v0.157): player lv${FUNDICION_PLAYER_LEVEL}+ to build, only one at a time, build and every upgrade cost iron AND gold. Workers need orc lv${FUNDICION_ORC_LEVEL}+ and ${FUNDICION_SKILL_MIN}+ in ${FUNDICION_SKILLS_NEEDED} skills; its panel lists the orcs who qualify and can reassign them from another room. Burns ${FUNDICION_IRON_PER_GOLD} iron + ${FUNDICION_MINERALS_PER_GOLD} minerals + ${FUNDICION_WATER_PER_GOLD} water per gold, daily-capped; with no water it stops too (v0.161). Gold accumulates in the room: claim it from 1 gold in its panel and it mints on-chain to your wallet in that same request, with the transaction shown (v0.210). Daily cap reviewed in v0.210 and kept: 3/4.5/6.5/9/12 by level, 240/day global. Full simulation below.`, es: `Sala tardía de oro (v0.157): jugador nv${FUNDICION_PLAYER_LEVEL}+ para construirla, solo una a la vez, construir y cada mejora cuestan hierro Y oro. Los trabajadores necesitan orco nv${FUNDICION_ORC_LEVEL}+ y ${FUNDICION_SKILL_MIN}+ en ${FUNDICION_SKILLS_NEEDED} habilidades; su panel lista los orcos que cumplen y permite reasignarlos desde otra sala. Quema ${FUNDICION_IRON_PER_GOLD} de hierro + ${FUNDICION_MINERALS_PER_GOLD} minerales + ${FUNDICION_WATER_PER_GOLD} de agua por oro, con tope diario; sin agua también se para (v0.161). El oro se acumula en la sala: reclámalo desde 1 de oro en su panel y se mintea en cadena a tu wallet en esa misma petición, con la transacción visible (v0.210). Tope diario revisado en v0.210 y mantenido: 3/4,5/6,5/9/12 por nivel, global 240/día. Simulación completa abajo.` },
    estar: { en: "Not a job and orcs cannot be assigned here: orcs on break walk here on their own, sit and chat, recovering fatigue and happiness faster by level (capacity lv1: 4, lv5: 12). When the break ends they return to their previous post; if it is gone, full or unpowered, they stay unassigned.", es: "No es un trabajo y no se asignan orcos: los de break vienen solos, se sientan y dialogan, recuperando cansancio y felicidad más rápido según el nivel (capacidad nv1: 4, nv5: 12). Al terminar vuelven a su puesto anterior; si ya no está, está lleno o sin energía, quedan sin trabajo." },
    torre: { en: "Lookouts patrol corridors and rooms searching for hidden enemies (sometimes finding a raider stash of iron), add +4s of invasion warning per level, and if a room with no defenders is attacked they run armed to defend it; otherwise they help from the station.", es: "Los vigías patrullan pasillos y salas buscando enemigos ocultos (a veces encuentran un escondite de saqueadores con hierro), suman +4s de aviso de invasión por nivel y, si atacan una sala sin defensores, corren armados a defenderla; si ya hay defensores, ayudan desde la estación." },
    armeria: { en: "Crafts random gear with iron and minerals, taking time by level (lv1: 30 min, lv5: 10 min; each level above 1 is 8% cheaper). Rarity is rolled: common, uncommon or rare, with better odds at higher levels. Epic, legendary and mythic are gold-shop only, except at lv5 with a very low chance (1% epic, 0.1% legendary).", es: "Fabrica equipo al azar con hierro y minerales, tardando según el nivel (nv1: 30 min, nv5: 10 min; cada nivel sobre 1 abarata un 8%). La rareza se tira: común, no común o raro, con mejores probabilidades al subir de nivel. Épico, legendario y mítico solo en la tienda en oro, salvo a nv5 con probabilidad muy baja (1% épico, 0,1% legendario)." },
    invernadero: { en: "Food under crystal light; uses 0.3 water/min per worker and drops to half rate with no water.", es: "Comida con luz de cristal; consume 0,3 de agua/min por trabajador y baja a la mitad sin agua." },
    laboratorio: { en: "Brews varied potions into your inventory every so often by level (lv1: every 60 min, lv5: every 25 min) while an orc works here: vigor (-50 fatigue, -30 sleepiness), joy (+30 happiness), production (+20% for 30 min) and guard elixir (defenders +25% damage for 30 min), plus health potions at higher levels.", es: "Produce pociones variadas al inventario cada cierto tiempo según el nivel (nv1: cada 60 min, nv5: cada 25 min) mientras un orco trabaja aquí: vigor (-50 cansancio, -30 sueño), alegría (+30 felicidad), producción (+20% durante 30 min) y elixir de guardia (defensores +25% de daño durante 30 min), además de pociones de salud a niveles altos." },
    tesoreria: { en: "Deposit and withdraw iron from its panel: deposited iron cannot be stolen and earns slow interest (0.2% per day per level, up to 1% at lv5). Also slow interest on stored gold and 20% goblin-theft protection per level.", es: "Panel para depositar y retirar hierro: el depositado no se puede robar y genera interés lento (0,2% diario por nivel, hasta 1% a nv5). También interés lento sobre el oro guardado y 20% de protección anti-robo goblin por nivel." },
    guarderia: { en: "Orcs are mammals and pregnancy cannot be predicted or forced: rarely, two orcs flirt, go together to a bedroom and, after a while, she may get pregnant or may not. If there is a baby, the mother cannot work until she gives birth and cares for it in the crib until it is old enough, then returns to her post (or becomes available). The baby inherits each skill at random: from the mother, the father, both, or its own. A pregnancy uses 100 food and needs dormitory capacity; total time by level (lv1: 180 min, lv5: 60 min).", es: "Los orcos son mamíferos y el embarazo no se puede predecir ni forzar: rara vez dos orcos se coquetean, van juntos a un dormitorio y, tras un tiempo, puede que ella quede embarazada o puede que no. Si hay bebé, la madre no trabaja hasta dar a luz y cuidarlo en la cuna hasta que tenga edad adecuada; luego vuelve a su puesto (o queda disponible). El bebé hereda cada habilidad al azar: de la madre, del padre, de ambos o una propia. El embarazo consume 100 de comida y necesita cupo de dormitorio; tiempo total según nivel (nv1: 180 min, nv5: 60 min)." },
    templo: { en: "Orcs come every so often to confess, pray or attend mass and return to their post happier (more by level). Blessing from its panel: 5 gold burned in the Bank, +20 happiness for every orc.", es: "Los orcos vienen cada cierto tiempo a confesarse, pedir o asistir a misa y vuelven a su puesto más felices (más según el nivel). Bendición desde su panel: 5 de oro quemado en el Banco, +20 de felicidad para todos." },
    prision: { en: "Defeated enemies can be captured (25% + 10% per level): convert them into orcs or sell them for iron from its panel.", es: "Los enemigos derrotados pueden ser capturados (25% + 10% por nivel): conviértelos en orcos o véndelos por hierro desde su panel." },
    cerveceria: { en: "Happiness for the whole tribe and breaks 8% shorter per level; uses food and water while staffed.", es: "Felicidad para toda la tribu y breaks un 8% más cortos por nivel; consume comida y agua con personal." },
  };
  const roomCards = BUILD_ORDER.map((type) => {
    const def = ROOMS[type];
    const prodTxt = def.prod && def.stat
      ? `${stat(def.stat)} → ${res(def.prod)}<br>${T(lang, "per worker (stat 5)", "por trabajador (stat 5)")}: lv1 <b>${fmt(lang, prodPerWorker(type, 1))}/min</b> · lv${ROOM_MAX_LEVEL} <b>${fmt(lang, prodPerWorker(type, ROOM_MAX_LEVEL))}/min</b>`
      : def.stat
        ? `${T(lang, "Scales with", "Rinde con")} ${stat(def.stat)}`
        : T(lang, "Structural (works empty)", "Estructural (funciona vacía)");
    const energyTxt = def.energy === 0
      ? T(lang, "No energy use", "Sin consumo de energía")
      : `${T(lang, "Energy", "Energía")} ${fmt(lang, energyUseAt(type, 1))}/min (lv1) – ${fmt(lang, energyUseAt(type, ROOM_MAX_LEVEL))}/min (lv${ROOM_MAX_LEVEL}) ${T(lang, "when occupied", "con orcos")}`;
    const upgrades = [1, 2, 3, 4].map((l) => fmt(lang, upgradeCostFrom(type, l), 0)).join(" / ");
    return `<article class="room" style="--frame:${def.frame}">
      <h3>${esc(roomName(lang, type))}</h3>
      <p>${esc(roomDesc(lang, type))}</p>
      <div class="grid">
        <span>${T(lang, "Base cost", "Coste base")}<b>${fmt(lang, baseCostOf(type), 0)} ${T(lang, "iron", "hierro")}</b></span>
        <span>${prodTxt}</span>
        <span>${energyTxt}</span>
        <span>${T(lang, "Upgrades to lv2/3/4/5 (iron; lv5 also +gold, burned instantly)", "Mejoras a nv2/3/4/5 (hierro; nv5 también +oro, quemado al instante)")}<b>${upgrades} + ${fmt(lang, level5GoldCost(type), 0)} ${T(lang, "gold at lv5", "de oro en nv5")}</b></span>
      </div>
      <p class="note">${roomNotes[type][lang]}</p>
    </article>`;
  }).join("");
  const fundSim = fundicionSimulation();
  const roomsSec = sec("rooms", T(lang, `Rooms (all ${BUILD_ORDER.length})`, `Salas (las ${BUILD_ORDER.length})`), [
    p(T(lang,
      `Rooms go from level 1 to ${ROOM_MAX_LEVEL}. Upgrading multiplies production by <b>${fmt(lang, UPGRADE_PROD_MULT)}</b> per level (lv1 ×1, lv2 ×${fmt(lang, UPGRADE_PROD_MULT)}, lv3 ×${fmt(lang, Math.pow(UPGRADE_PROD_MULT, 2))}, lv4 ×${fmt(lang, Math.pow(UPGRADE_PROD_MULT, 3))}, lv5 ×${fmt(lang, Math.pow(UPGRADE_PROD_MULT, 4))}) and also raises energy use, which is ${fmt(lang, ENERGY_PER_LEVEL)} × room weight × level per minute <b>only while at least one orc is physically present in it</b>. An empty room (or one whose orcs are still walking there) uses no energy and shows its lights off (Storage and Dormitory keep their structural bonus while empty).`,
      `Las salas van del nivel 1 al ${ROOM_MAX_LEVEL}. Mejorar multiplica la producción por <b>${fmt(lang, UPGRADE_PROD_MULT)}</b> por nivel (nv1 ×1, nv2 ×${fmt(lang, UPGRADE_PROD_MULT)}, nv3 ×${fmt(lang, Math.pow(UPGRADE_PROD_MULT, 2))}, nv4 ×${fmt(lang, Math.pow(UPGRADE_PROD_MULT, 3))}, nv5 ×${fmt(lang, Math.pow(UPGRADE_PROD_MULT, 4))}) y también sube el consumo de energía, que es ${fmt(lang, ENERGY_PER_LEVEL)} × peso de sala × nivel por minuto <b>solo mientras haya al menos un orco físicamente presente</b>. Una sala vacía (o con sus orcos aún caminando hacia ella) no consume energía y se ve con las luces apagadas (Almacén y Dormitorio mantienen su bono estructural vacíos).`)),
    p(T(lang,
      `<b>Build cost</b> = base cost × ${fmt(lang, PRICE_MULT)} × ${fmt(lang, BUILD_COST_GROWTH)}<sup>rooms already built − 1</sup>, rounded (the base costs below already include the ×${fmt(lang, PRICE_MULT)}). With your 4 starting rooms, the next room costs base × ${fmt(lang, nextBuildMult)}; every extra room makes the next one ${fmt(lang, (BUILD_COST_GROWTH - 1) * 100, 0)}% dearer, so build order matters. <b>Upgrade cost</b> from level L = base × ${fmt(lang, PRICE_MULT)} × ${fmt(lang, UPGRADE_COST_MULT)}<sup>L−1</sup> (listed per room below). <b>Since v0.209 upgrading ANY room to lv5 costs iron AND gold</b> (gold = base cost/10, listed per room; the iron is deducted in game and the gold burns on-chain instantly in the same transaction, confirmed in the pop-up; rooms already at lv5 are untouched). <b>Digging requires user level</b>: up to 6 rooms with no extra requirement; rooms 7–9 require level 2, 10–12 level 3, 13–15 level 4, 16–18 level 5 and 19–21 level 6. Your shelter level grows with <b>progress points</b>: rooms (2 each), room levels (1 each), recruits (2 each), defeated enemies (1 each) and claimed objectives (3 each); you start with 12. The curve rises (since 2026-12-20; it used to be a flat 10 points per level and levels came too fast): level 2 needs ${levelPointsRequired(2)} cumulative points, level 5 needs ${levelPointsRequired(5)}, level 10 needs ${levelPointsRequired(10)}, level 15 needs ${levelPointsRequired(15)}, level 20 needs ${levelPointsRequired(20)} and level 25 needs ${levelPointsRequired(25)} — each level costs 1 point more than the previous one (level 15 proven with the real engine in v0.206 across 4 seeds: 20.4 / 18.2 / 19.9 / 12.0 active hours, mean 17.6; points count peaks and unique equipped items, so accept+banish, equip-swapping and demolish+rebuild no longer farm points; your level never drops). Your level never drops: a level earned under the old curve is kept, only the next level asks for the new points, and <b>demolishing rooms never lowers the level you already reached</b> (the maximum reached is stored; since 2026-12-21). The dig list shows the requirement and locks if you do not meet it. <b>Demolishing</b> any room (tap it → DEMOLISH) refunds <b>${fmt(lang, DEMOLISH_REFUND * 100, 0)}%</b> of everything invested in it (build + upgrades), frees its orcs and returns the cell to diggable rock. It warns you first if it is your only source of a resource, your only mine with a Forge, or if capacity/storage would drop below what you hold. A room with a locked training orc cannot be demolished until the hour ends.`,
      `<b>Coste de construir</b> = coste base × ${fmt(lang, PRICE_MULT)} × ${fmt(lang, BUILD_COST_GROWTH)}<sup>salas ya construidas − 1</sup>, redondeado (los costes base de abajo ya incluyen el ×${fmt(lang, PRICE_MULT)}). Con tus 4 salas iniciales, la siguiente cuesta base × ${fmt(lang, nextBuildMult)}; cada sala extra encarece la siguiente un ${fmt(lang, (BUILD_COST_GROWTH - 1) * 100, 0)}%, así que el orden importa. <b>Coste de mejorar</b> desde el nivel N = base × ${fmt(lang, PRICE_MULT)} × ${fmt(lang, UPGRADE_COST_MULT)}<sup>N−1</sup> (listado en cada sala). <b>Desde la v0.209 subir CUALQUIER sala a nivel 5 cuesta hierro Y oro</b> (oro = coste base/10, listado en cada sala; el hierro se descuenta del juego y el oro se quema en cadena al instante en la misma transacción, con su ventana emergente de confirmación; las salas ya a nivel 5 no se tocan). <b>Excavar requiere nivel de usuario</b>: hasta 6 salas sin requisito extra; la 7ª–9ª pide nivel 2, la 10ª–12ª nivel 3, la 13ª–15ª nivel 4, la 16ª–18ª nivel 5 y la 19ª–21ª nivel 6. Tu nivel de refugio crece con <b>puntos de progreso</b>: salas (2 c/u), niveles de sala (1 c/u), reclutas (2 c/u), enemigos derrotados (1 c/u) y objetivos reclamados (3 c/u); empiezas con 12. La curva es creciente (desde el 2026-12-20, antes eran 10 puntos planos por nivel y se subía demasiado rápido): llegar al nivel 2 pide ${levelPointsRequired(2)} puntos acumulados, al 5 pide ${levelPointsRequired(5)}, al 10 pide ${levelPointsRequired(10)}, al 15 pide ${levelPointsRequired(15)}, al 20 pide ${levelPointsRequired(20)} y al 25 pide ${levelPointsRequired(25)} — cada nivel cuesta 2 puntos más que el anterior. Tu nivel nunca baja: si ya tenías un nivel con la curva vieja, lo conservas, solo el siguiente nivel pide los puntos nuevos, y <b>demoler salas nunca baja el nivel que ya alcanzaste</b> (se guarda el máximo alcanzado; desde el 2026-12-21). La lista de excavar muestra el requisito y bloquea si no lo cumples. <b>Demoler</b> cualquier sala (tócala → DEMOLER) devuelve el <b>${fmt(lang, DEMOLISH_REFUND * 100, 0)}%</b> de todo lo invertido (construcción + mejoras), libera a sus orcos y la celda vuelve a roca excavable. Antes avisa si es tu única fuente de un recurso, tu única mina con una Forja, o si el cupo/almacenamiento bajaría de lo que tienes. Una sala con un orco bloqueado entrenando no se puede demoler hasta que acabe la hora.`)),
    p(T(lang,
      `<b>Production needs presence:</b> an orc produces <b>only once it has physically arrived</b> at its post. While it walks stairs and corridors it contributes 0 (ON THE WAY badge), and when it switches rooms it stops producing in the old one the moment it leaves and starts in the new one on arrival; rates, floaters and the long-press detail all reflect this. <b>A room under attack does not produce:</b> while an enemy is hitting it — including a LV3 boss's neighboring rooms — its orcs are fighting, so production and input consumption (water, minerals) stop until the incident ends, and no XP is gained there either.`,
      `<b>Producir exige estar presente:</b> un orco produce <b>solo cuando ha llegado físicamente</b> a su puesto. Mientras camina por escaleras y pasillos aporta 0 (cartel EN CAMINO), y al cambiar de sala deja de producir en la anterior al salir y empieza en la nueva al llegar; las tasas, los flotantes y el detalle al dejar presionado lo reflejan. <b>Una sala bajo ataque no produce:</b> mientras un enemigo la golpea —incluidas las vecinas de un jefe NV3— sus orcos están luchando, así que la producción y el consumo de insumos (agua, minerales) se detienen hasta que termina el incidente, y tampoco se gana XP ahí.`)),
    `<div class="rooms">${roomCards}</div>`,
    `<h3>${T(lang, "Gold Smeltery simulation (v0.157)", "Simulación de la Fundición (v0.157)")}</h3>`,
    p(T(lang,
      `The <b>Gold Smeltery</b> is the late-game gold room. <b>Requirements:</b> player level <b>${FUNDICION_PLAYER_LEVEL}+</b> to build it (it sits last in the dig order; only <b>one</b> can exist at a time — demolish it and you may buy it again). Building costs iron (the usual dig formula) <b>+ ${FUNDICION_GOLD_BUILD_COST} gold</b>, and <b>every upgrade costs iron AND gold</b> (table below). To work in it an orc needs <b>level ${FUNDICION_ORC_LEVEL}+</b> and <b>${FUNDICION_SKILL_MIN}+ in ${FUNDICION_SKILLS_NEEDED} skills</b> (any ${FUNDICION_SKILLS_NEEDED} of the 6, base skills without gear); its panel lists every orc who qualifies (level, skills and current room) with a REASSIGN button that moves them here even if they work in another room, says exactly what each unqualified orc is missing, and unqualified orcs cannot be assigned. Production scales with <b>${stat("INT")}</b> and burns <b>${FUNDICION_IRON_PER_GOLD} iron + ${FUNDICION_MINERALS_PER_GOLD} minerals + ${FUNDICION_WATER_PER_GOLD} water per gold</b> produced (water since v0.161): with no iron, no minerals or no water it produces nothing and consumes nothing, and its panel shows all three inputs and which one is missing. Only qualified orcs physically present count, it stops under attack like every room, and offline it follows the usual input rules (50%, 3 h cap) respecting inputs and the daily cap. The <b>daily cap</b> (reset 00:00 UTC, shown in its panel with today's production) cannot be beaten by adding orcs — better orcs and higher room levels only reach it faster and raise it. Demolishing refunds ${fmt(lang, DEMOLISH_REFUND * 100, 0)}% of the iron AND gold invested. <b>Claim (v0.209 minimum, v0.210 real mint):</b> produced gold <b>accumulates in the room</b> and is not in your balance until you claim it in its panel; the <b>minimum claim is ${FUNDICION_CLAIM_MIN} gold</b> — below that it cannot be claimed, it just keeps accumulating. Claiming now <b>mints on-chain in that same request</b>: the server validates with the existing caps (daily cap by level, time allowance, 240/day global), signs <b>creditSmeltery</b> to the live Bank contract with the operator key from its server environment, waits for confirmation and only then credits your balance; the panel shows the confirmed mint with a link to the transaction, and the Bank HISTORY lists it as <b>Smeltery mint</b>. If the transaction fails, nothing is credited and the accumulated gold is not deducted — it stays claimable and the error is shown. Retrying a claim never mints twice (idempotent claim id), and any gold accepted in earlier claims but never minted is minted together on the next claim. Every Smeltery upgrade also burns its gold instantly in the same transaction, with the confirmation pop-up.`,
      `La <b>Fundición</b> es la sala tardía de oro. <b>Requisitos:</b> jugador nivel <b>${FUNDICION_PLAYER_LEVEL}+</b> para construirla (va última en el orden de excavación; solo puede existir <b>una</b> a la vez: si la demueles, puedes volver a comprarla). Construirla cuesta hierro (la fórmula habitual de excavar) <b>+ ${FUNDICION_GOLD_BUILD_COST} de oro</b>, y <b>cada mejora cuesta hierro Y oro</b> (tabla abajo). Para trabajar en ella un orco necesita <b>nivel ${FUNDICION_ORC_LEVEL}+</b> y <b>${FUNDICION_SKILL_MIN}+ en ${FUNDICION_SKILLS_NEEDED} habilidades</b> (cualesquiera ${FUNDICION_SKILLS_NEEDED} de las 6, habilidades base sin equipo); su panel lista todos los orcos que cumplen (nivel, habilidades y sala actual) con botón REASIGNAR que los trae aquí aunque estén trabajando en otra sala, dice exactamente qué le falta a cada orco que no cumple y los no cualificados no se pueden asignar. La producción rinde con <b>${stat("INT")}</b> y quema <b>${FUNDICION_IRON_PER_GOLD} de hierro + ${FUNDICION_MINERALS_PER_GOLD} minerales + ${FUNDICION_WATER_PER_GOLD} de agua por oro</b> producido (el agua desde v0.161): sin hierro, sin minerales o sin agua no produce nada y no consume nada, y su panel muestra los tres insumos y cuál falta. Solo cuentan los orcos cualificados físicamente presentes, se detiene bajo ataque como toda sala y sin conexión sigue las reglas de insumos habituales (50%, tope 3 h) respetando insumos y tope diario. El <b>tope diario</b> (reinicio 00:00 UTC, visible en su panel con lo producido hoy) no se supera añadiendo orcos: mejores orcos y más nivel de sala solo lo alcanzan antes y lo suben. Demoler devuelve el ${fmt(lang, DEMOLISH_REFUND * 100, 0)}% del hierro Y del oro invertidos. <b>Claim (v0.209 mínimo, v0.210 mint real):</b> el oro producido <b>se acumula en la sala</b> y no está en tu saldo hasta reclamarlo en su panel; el <b>mínimo de claim es ${FUNDICION_CLAIM_MIN} de oro</b> —por debajo no se puede reclamar, solo se acumula—. Al reclamar ahora <b>se mintea en cadena en esa misma petición</b>: el servidor valida con los topes existentes (tope diario por nivel, allowance de tiempo, global 240/día), firma <b>creditSmeltery</b> al contrato Banco activo con la clave del operator de su entorno de servidor, espera la confirmación y solo entonces acredita tu saldo; el panel muestra el mint confirmado con enlace a la transacción y el HISTORIAL del Banco lo lista como <b>Fundición</b>. Si la transacción falla, no se acredita nada ni se descuenta el acumulado: queda reclamable y se muestra el error. Reintentar un claim nunca mintea dos veces (id de claim idempotente), y el oro aceptado en reclamos anteriores aún sin mintear se mintea junto en el siguiente reclamo. Cada mejora de la Fundición también quema su oro al instante en la misma transacción, con su ventana emergente de confirmación.`)),
    p(T(lang,
      `<b>Base case</b> = room at that level, <b>1 qualified orc</b> present working 24 h (${stat("INT")} 8, ${stat("EFI")} 0, healthy and rested), inputs and energy available, no bonuses. At lv1 that is <b>${fmt(lang, fundSim[0].basePerDay, 2)} gold/day</b> (the daily cap), so recovering the <b>${FUNDICION_GOLD_BUILD_COST} gold</b> purchase price takes <b>${fmt(lang, fundSim[0].daysToRecoverPurchaseBase, 1)} days</b> of base production — slow on purpose. Upgrading the room and improving the orc (${stat("INT")} 12 / ${stat("EFI")} 5 in the table) cut that to ${fmt(lang, fundSim[4].daysToRecoverPurchaseStrong, 1)} days at lv5, which is the incentive to level both.`,
      `<b>Caso base</b> = sala a ese nivel, <b>1 orco cualificado</b> presente trabajando 24 h (${stat("INT")} 8, ${stat("EFI")} 0, sano y descansado), con insumos y energía, sin bonos. A nv1 son <b>${fmt(lang, fundSim[0].basePerDay, 2)} de oro/día</b> (el tope diario), así que recuperar los <b>${FUNDICION_GOLD_BUILD_COST} de oro</b> de la compra tarda <b>${fmt(lang, fundSim[0].daysToRecoverPurchaseBase, 1)} días</b> de producción base: lento a propósito. Subir la sala y mejorar el orco (${stat("INT")} 12 / ${stat("EFI")} 5 en la tabla) lo baja a ${fmt(lang, fundSim[4].daysToRecoverPurchaseStrong, 1)} días a nv5; ese es el incentivo para subir ambos.`)),
    p(T(lang,
      `<b>Daily cap review (v0.210): kept as is.</b> One base orc (INT 8) working a full 24 h would produce <b>${fundSim.map((r) => fmt(lang, ROOMS.fundicion.base * PROD_MULT * Math.pow(UPGRADE_PROD_MULT, r.level - 1) * 0.9 * 1440, 1)).join(" / ")}</b> gold/day at lv1–5 before the cap, so the cap (<b>${fundSim.map((r) => fmt(lang, r.dailyCap, 1)).join(" / ")}</b>) is about half of round-the-clock production: it only bites after roughly <b>12 h with 1 orc</b> (about <b>3 h with 4 orcs</b>). In real sessions (2 h active + offline) one base orc makes <b>${fundSim.map((r) => fmt(lang, r.sessionPerDay, 1)).join(" / ")}</b> gold/day — below the cap at every level — so the cap does not throttle normal play; it bounds free minting to <b>12 gold/day per player</b> at lv5 (a 240 package worth in 20 days, after investing ${fmt(lang, fundSim[4].goldInvested, 0)} gold to max the room; payback at the cap is ${fmt(lang, fundSim[4].daysToRecoverInvestedCap, 0)} days, and in real sessions about ${fmt(lang, fundSim[0].daysToRecoverPurchaseSession, 0)} days just to recover the ${FUNDICION_GOLD_BUILD_COST} build gold at lv1) and to <b>240/day across all wallets</b> (20 maxed smelters at cap), also enforced on-chain by the V7 contract. Raising it would mostly reward 24/7 farming and drain sell liquidity faster; lowering it would punish the late-game room it exists for. Verdict: the cap is right.`,
      `<b>Revisión del tope diario (v0.210): se mantiene.</b> Un orco base (INT 8) trabajando 24 h produciría <b>${fundSim.map((r) => fmt(lang, ROOMS.fundicion.base * PROD_MULT * Math.pow(UPGRADE_PROD_MULT, r.level - 1) * 0.9 * 1440, 1)).join(" / ")}</b> de oro/día a nv1–5 antes del tope, así que el tope (<b>${fundSim.map((r) => fmt(lang, r.dailyCap, 1)).join(" / ")}</b>) es ~la mitad de la producción continua: solo muerde tras unas <b>12 h con 1 orco</b> (unas <b>3 h con 4 orcos</b>). En sesiones reales (2 h activas + offline) un orco base hace <b>${fundSim.map((r) => fmt(lang, r.sessionPerDay, 1)).join(" / ")}</b> de oro/día —por debajo del tope en todos los niveles—, así que el tope no frena el juego normal; acota el mint gratuito a <b>12 de oro/día por jugador</b> a nv5 (un paquete de 240 en 20 días, tras invertir ${fmt(lang, fundSim[4].goldInvested, 0)} de oro en maxear la sala; el payback al tope es de ${fmt(lang, fundSim[4].daysToRecoverInvestedCap, 0)} días, y en sesiones reales unos ${fmt(lang, fundSim[0].daysToRecoverPurchaseSession, 0)} días solo para recuperar los ${FUNDICION_GOLD_BUILD_COST} de oro de construirla a nv1) y a <b>240/día entre todas las wallets</b> (20 fundiciones maxeadas al tope), aplicado también en cadena por el contrato V7. Subirlo premiaría sobre todo el farmeo 24/7 y drenaría antes la liquidez de venta; bajarlo castigaría la sala tardía para la que existe. Veredicto: el tope está bien.`)),
    table(
      [T(lang, "Room lv", "Sala nv"), T(lang, "Upgrade to next (iron + gold)", "Mejora al siguiente (hierro + oro)"), T(lang, "Base gold/day", "Oro/día base"), T(lang, "Daily cap", "Tope diario"), T(lang, "Improved orc gold/day", "Oro/día orco mejorado"), T(lang, "Days to recover purchase (base / improved)", "Días para recuperar la compra (base / mejorado)"), T(lang, "Gold invested (total)", "Oro invertido (total)"), T(lang, "Days to recover all invested (base)", "Días para recuperar todo lo invertido (base)"), T(lang, "Inputs/day at base (iron + minerals + water)", "Insumos/día en base (hierro + minerales + agua)")],
      fundSim.map((r) => [
        `lv${r.level}`,
        r.level < 5 ? `${fmt(lang, r.ironUpgradeCost, 0)} + ${fmt(lang, r.goldUpgradeCost, 0)}` : "—",
        fmt(lang, r.basePerDay, 2),
        fmt(lang, r.dailyCap, 1),
        fmt(lang, r.strongPerDay, 2),
        `${fmt(lang, r.daysToRecoverPurchaseBase, 1)} / ${fmt(lang, r.daysToRecoverPurchaseStrong, 1)}`,
        fmt(lang, r.goldInvested, 0),
        fmt(lang, r.daysToRecoverInvestedBase, 1),
        `${fmt(lang, r.ironPerDayBase, 0)} + ${fmt(lang, r.mineralsPerDayBase, 0)} + ${fmt(lang, r.waterPerDayBase, 0)}`,
      ])),
  ].join(""));

  // ----------------------------------------------------------- orcos
  const statUses: Record<(typeof STATS)[number], { en: string; es: string }> = {
    FUE: { en: "Generator, Forge, Mine; fist/axe damage; Training rolls", es: "Generador, Forja, Mina; daño de puño/hacha; tiradas del Entrenamiento" },
    AGI: { en: "Kitchen, Mushroom Farm; kick damage; Training rolls", es: "Cocina, Granja de hongos; daño de patada; tiradas del Entrenamiento" },
    INT: { en: "Distillery, Workshop, Gold Smeltery (v0.157); magic damage; Library rolls", es: "Destilería, Taller, Fundición (v0.157); daño mágico; tiradas de la Biblioteca" },
    CAR: { en: "Infirmary, Radio; shout damage; Library rolls", es: "Enfermería, Radio; daño de grito; tiradas de la Biblioteca" },
    SUE: { en: "Enemy loot: +2 iron per point summed over defenders; Library rolls", es: "Botín de enemigos: +2 de hierro por punto sumado entre defensores; tiradas de la Biblioteca" },
    EFI: { en: "+2% production per point in ANY room (also healing and radio speed). Starts at 0; only from Training lv3+", es: "+2% de producción por punto en CUALQUIER sala (también curación y velocidad de radio). Empieza en 0; solo del Entrenamiento nv3+" },
  };
  const orcsSec = sec("orcs", T(lang, "Orcs & stats", "Orcos y stats"), [
    table(
      [T(lang, "Stat", "Stat"), T(lang, "Used for", "Sirve para")],
      STATS.map((s) => [`<b>${stat(s)}</b> ${esc(statName(lang, s))}`, statUses[s][lang]])),
    p(T(lang,
      `New orcs (radio candidates) roll 2–7 in each of ${stat("FUE")}/${stat("AGI")}/${stat("INT")}/${stat("CAR")}/${stat("SUE")}, with one specialty +2 (max 9); ${stat("EFI")} starts at 0. Stats cap at <b>${STAT_CAP}</b> (gear adds +2 on top). Orcs gain XP <b>only while working</b> (${fmt(lang, ORC_XP_PER_MIN, 0)} XP/min in a powered work room; <b>0 XP</b> with no room assigned, in an unpowered room, or resting in the Dormitory — no work, no level-up) up to level ${ORC_MAX_LEVEL}; XP to next level = round(60 × level<sup>1.6</sup>) — level 1→2 needs ${fmt(lang, xpForLevel(1), 0)} XP, 5→6 needs ${fmt(lang, xpForLevel(5), 0)}, 10→11 needs ${fmt(lang, xpForLevel(10), 0)}. Offline, working orcs also gain XP at 50% inside the 3-hour cap (see Offline). Each level: +8 max health, +25 health and +10 happiness. Health starts at 100. Hunger and thirst floor health at 1, but <b>enemy hits can down an orc</b> (see Wounded &amp; downed orcs under Enemies).`,
      `Los orcos nuevos (candidatos de radio) tiran 2–7 en cada stat de ${stat("FUE")}/${stat("AGI")}/${stat("INT")}/${stat("CAR")}/${stat("SUE")}, con una especialidad +2 (máx. 9); ${stat("EFI")} empieza en 0. Los stats tienen tope <b>${STAT_CAP}</b> (el equipo suma +2 encima). Los orcos ganan XP <b>solo trabajando</b> (${fmt(lang, ORC_XP_PER_MIN, 0)} XP/min en una sala de trabajo con energía; <b>0 XP</b> sin sala asignada, en sala sin energía o descansando en el Dormitorio: sin trabajo no hay subida de nivel) hasta el nivel ${ORC_MAX_LEVEL}; XP al siguiente nivel = redondeo(60 × nivel<sup>1,6</sup>): de 1→2 son ${fmt(lang, xpForLevel(1), 0)} XP, de 5→6 son ${fmt(lang, xpForLevel(5), 0)}, de 10→11 son ${fmt(lang, xpForLevel(10), 0)}. Sin conexión, los orcos que trabajan también ganan XP al 50% dentro del tope de 3 horas (ver Sin conexión). Cada nivel: +8 de salud máxima, +25 de salud y +10 de felicidad. La salud empieza en 100. El hambre y la sed dejan la salud como mínimo en 1, pero <b>los golpes de enemigo sí pueden tumbar a un orco</b> (ver Orcos heridos y caídos en Enemigos).`)),
    `<h3>${T(lang, "Recruiting (Radio)", "Reclutar (Radio)")}</h3>`,
    p(T(lang,
      `Assign orcs to the Radio: each full signal bar adds a <b>candidate</b> to the list in the Radio panel (name, level and stats visible before you decide; up to ${MAX_CANDIDATES} waiting — with the list full the radio attracts no more until you accept, reject or one expires). You have <b>${fmt(lang, CANDIDATE_TTL_MS / 3_600_000, 0)} real hours</b> to accept or reject each one — the clock runs offline too, and expired candidates leave. Accepting needs free capacity (base 4 + 4 per Dormitory level); without capacity the candidate keeps waiting until the deadline. Rejecting is free and instant. New orcs arrive unassigned: send them to work or they only eat.`,
      `Asigna orcos a la Radio: cada barra de señal completa añade un <b>candidato</b> a la lista del panel de la Radio (nombre, nivel y stats visibles antes de decidir; hasta ${MAX_CANDIDATES} esperando: con la lista llena la radio no atrae más hasta aceptar, rechazar o que expire alguno). Tienes <b>${fmt(lang, CANDIDATE_TTL_MS / 3_600_000, 0)} horas reales</b> para aceptar o rechazar a cada uno: el plazo corre también sin conexión y los candidatos vencidos se marchan. Aceptar requiere cupo libre (base 4 + 4 por nivel de Dormitorio); sin cupo, el candidato sigue esperando hasta el plazo. Rechazar es gratis e instantáneo. Los orcos nuevos llegan sin asignar: mándalos a trabajar o solo comerán.`)),
    `<h3>${T(lang, "Gear & banishing", "Equipo y destierro")}</h3>`,
    p(T(lang,
      `Gear from the shop gives <b>+2 or +3</b> to one stat (some pieces also add max health or happiness), one item per orc; equipping a replacement returns the old item to your inventory. Gear also decides how the orc fights (see Enemies). From an orc's card you can <b>banish</b> it forever: it frees capacity and its gear returns to inventory. You cannot banish an orc locked in a training session, nor your last orc. There is no undo.`,
      `El equipo de la tienda da <b>+2 o +3</b> a un stat (algunas piezas también dan vida máxima o felicidad), un ítem por orco; equipar un reemplazo devuelve el ítem anterior a tu inventario. El equipo también decide cómo pelea el orco (ver Enemigos). Desde la ficha de un orco puedes <b>desterrarlo</b> para siempre: libera cupo y su equipo vuelve al inventario. No puedes desterrar a un orco bloqueado en una sesión de entrenamiento ni a tu último orco. No hay deshacer.`)),
  ].join(""));

  // Velocidad/cansancio/breaks/charlas/enfermería (v0.102) van
  // dentro de la sección de orcos: se añaden al final de orcsSec
  // reconstruyéndola con los párrafos nuevos.
  const orcsSecFull = orcsSec.replace(
    "</section>",
    [
      `<h3>${T(lang, "Work speed, fatigue and progress bar", "Velocidad de trabajo, cansancio y barra de progreso")}</h3>`,
      p(T(lang,
        `Every orc works at its own <b>speed</b>, shown in its room and card as <b>×speed · cycle ~time · %</b>, with a thin progress bar at its feet on the board. Speed is relative to a skill-5 orc, fresh and healthy (×1.00): <b>skill factor</b> (0.5 + 0.05 × effective skill) ÷ 0.75, times Efficiency (+2% per point), times <b>health factor</b> 0.55 + 0.45 × (health/max) — 100% health ×1.00, 70% ×0.87, 50% ×0.78, 20% ×0.64 — times <b>fatigue factor</b> 1 − 0.35 × (fatigue/100) — fatigue 0 ×1.00, 50 ×0.83, 100 ×0.65. The same factors multiply what the orc produces (and radio signal and medic healing), so a tired, hurt orc literally produces less and its cycle takes longer: skill 9 fresh ×1.27; skill 5 at 50% health and fatigue 50 ×0.64; skill 2 at 20% health and fatigue 100 ×0.33 (cycle three times longer). Base cycles at ×1.00: Kitchen/Distillery/Mine ${WORK_CYCLE_SEC.cocina}s, Generator ${WORK_CYCLE_SEC.generador}s, Mushroom Farm ${WORK_CYCLE_SEC.granja}s, Forge/Workshop ${WORK_CYCLE_SEC.forja}s, Radio ${WORK_CYCLE_SEC.radio}s, Infirmary ${WORK_CYCLE_SEC.enfermeria}s, Dormitory ${WORK_CYCLE_SEC.dormitorio}s.`,
        `Cada orco trabaja a su propia <b>velocidad</b>, visible en su sala y en su ficha como <b>x velocidad · ciclo ~tiempo · %</b>, con una barra fina de progreso a sus pies en el tablero. La velocidad es relativa a un orco de habilidad 5 fresco y sano (x1,00): <b>factor habilidad</b> (0,5 + 0,05 x habilidad efectiva) / 0,75, por Eficiencia (+2% por punto), por <b>factor vida</b> 0,55 + 0,45 x (vida/máxima) — vida 100% x1,00, 70% x0,87, 50% x0,78, 20% x0,64 — por <b>factor cansancio</b> 1 − 0,35 x (cansancio/100) — cansancio 0 x1,00, 50 x0,83, 100 x0,65. Esos mismos factores multiplican lo que el orco produce (y la señal de radio y la curación de los médicos), así que un orco cansado y herido produce literalmente menos y su ciclo tarda más: habilidad 9 fresco x1,27; habilidad 5 al 50% de vida y cansancio 50 x0,64; habilidad 2 al 20% de vida y cansancio 100 x0,33 (ciclo el triple de largo). Ciclos base a x1,00: Cocina/Destilería/Mina ${WORK_CYCLE_SEC.cocina} s, Generador ${WORK_CYCLE_SEC.generador} s, Granja ${WORK_CYCLE_SEC.granja} s, Forja/Taller ${WORK_CYCLE_SEC.forja} s, Radio ${WORK_CYCLE_SEC.radio} s, Enfermería ${WORK_CYCLE_SEC.enfermeria} s, Dormitorio ${WORK_CYCLE_SEC.dormitorio} s.`)),
      p(T(lang,
        `<b>Fatigue</b> (0–100, bar on the orc card) rises while working: +${fmt(lang, FATIGUE_GAIN_PER_MIN)}/min in a production/service room, +${fmt(lang, FATIGUE_TRAIN_PER_MIN)}/min training, +${fmt(lang, FATIGUE_STUDY_PER_MIN)}/min studying. It falls while resting: Dormitory −${fmt(lang, FATIGUE_RECOVER.dormitorio, 1)}/min, break −${fmt(lang, FATIGUE_RECOVER.break, 1)}/min, no room −${fmt(lang, FATIGUE_RECOVER.sinSala, 1)}/min, patient −${fmt(lang, FATIGUE_RECOVER.paciente, 1)}/min. After 3 hours of work fatigue is about 40 (×0.86); after 6 hours about 79 (×0.72) and the orc takes a break on its own.`,
        `El <b>cansancio</b> (0-100, barra en la ficha del orco) sube trabajando: +${fmt(lang, FATIGUE_GAIN_PER_MIN)}/min en sala de producción o servicio, +${fmt(lang, FATIGUE_TRAIN_PER_MIN)}/min entrenando, +${fmt(lang, FATIGUE_STUDY_PER_MIN)}/min estudiando. Baja descansando: Dormitorio −${fmt(lang, FATIGUE_RECOVER.dormitorio, 1)}/min, break −${fmt(lang, FATIGUE_RECOVER.break, 1)}/min, sin sala −${fmt(lang, FATIGUE_RECOVER.sinSala, 1)}/min, paciente −${fmt(lang, FATIGUE_RECOVER.paciente, 1)}/min. A las 3 horas de trabajo el cansancio va por ~40 (x0,86); a las 6 horas por ~79 (x0,72) y el orco se toma un break solo.`)),
      `<h3>${T(lang, "Breaks and chatting", "Breaks y charlas")}</h3>`,
      p(T(lang,
        `At its fatigue threshold (80–94 depending on the orc, 15 less if very unhappy) an orc takes a <b>break</b> in its room (ON BREAK badge): it stops producing, gains no XP, sits still with no work animation or work progress bar, recovers fatigue at −${fmt(lang, FATIGUE_RECOVER.break, 1)}/min and happiness (+0.6/min and +10 target) for 8–25 min, until fatigue drops to about 25. You can also send one on a break from its card. <b>Tap a break orc on the board</b> (or use BACK TO WORK on its card) to send it back to work at once, but its happiness drops <b>${WAKE_HAPPINESS_PENALTY} points</b> and it will not take another break for ${WAKE_COOLDOWN_MIN} min — it keeps working tired, at its reduced speed. Under attack the break is interrupted with no penalty: it gets up and fights. The production lost on a break is paid back by the recovered speed and happiness.`,
        `Al llegar a su umbral de cansancio (80-94 según el orco, 15 menos si está muy infeliz) el orco se toma un <b>break</b> en su sala (cartel DE BREAK): deja de producir, no gana XP, se sienta quieto sin animación ni barra de trabajo, recupera cansancio a −${fmt(lang, FATIGUE_RECOVER.break, 1)}/min y felicidad (+0,6/min y +10 de objetivo) durante 8-25 min, hasta bajar el cansancio a unos 25. También puedes mandarlo de break desde su ficha. <b>Toca a un orco de break en el tablero</b> (o usa A TRABAJAR en su ficha) para mandarlo a trabajar al instante, pero su felicidad baja <b>${WAKE_HAPPINESS_PENALTY} puntos</b> y no se tomará otro break en ${WAKE_COOLDOWN_MIN} min: seguirá trabajando cansado, a su velocidad reducida. Bajo ataque el break se interrumpe sin penalización: se levanta y lucha. La producción perdida en el break se recupera con la velocidad y la felicidad recuperadas.`)),
      p(T(lang,
        `Orcs also <b>chat with each other</b>: every ${CHAT_INTERVAL_MIN_SEC}–${CHAT_INTERVAL_MAX_SEC} seconds, if a room has 2+ orcs present (break orcs count, dormitory and rooms under attack do not), two of them exchange short speech bubbles in your language, <b>about their room</b> (kitchen talks food, mine talks minerals, infirmary talks wounded) with the second orc <b>replying</b> to the first: <b>+${CHAT_HAPPINESS} happiness</b> each and <b>+${CHAT_TARGET_BONUS} happiness target for ${CHAT_TARGET_MIN} min</b>. Not always just working.`,
        `Los orcos también <b>hablan entre sí</b>: cada ${CHAT_INTERVAL_MIN_SEC}-${CHAT_INTERVAL_MAX_SEC} segundos, si una sala tiene 2+ orcos presentes (los de break cuentan; el dormitorio y las salas bajo ataque no), dos intercambian burbujas cortas en tu idioma, <b>sobre su sala</b> (la cocina habla de comida, la mina de minerales, la enfermería de heridos), con el segundo orco <b>respondiendo</b> al primero: <b>+${CHAT_HAPPINESS} de felicidad</b> a cada uno y <b>+${CHAT_TARGET_BONUS} de felicidad objetivo durante ${CHAT_TARGET_MIN} min</b>. No siempre solo trabajando.`)),
      `<h3>${T(lang, "Infirmary: HEALING with bar and time to 100%", "Enfermería: CURÁNDOSE con barra y tiempo hasta el 100%")}</h3>`,
      p(T(lang,
        `The Infirmary panel separates <b>HEALING</b> patients from <b>MEDICS</b>. Each patient shows its health bar, %, health/max, the real healing rate and the estimated time to return at 70% and to reach <b>100%</b> at the current rate (room base 6/8/10/12/14 health/min by level plus each present medic: (0.5 + 0.05 × Charisma) × Efficiency × health factor × fatigue factor × 2). A hurt medic shows its own self-healing rate and time to 100%. If healing is paused (no energy or under attack) the panel says so instead of showing a fake time. The same estimate is on the orc card. The Tribe panel lists every orc <b>sorted by level</b> (ties: XP, then health %, then name) with health bar/% and equipped gear.`,
        `El panel de la Enfermería separa <b>CURÁNDOSE</b> (pacientes) de <b>MÉDICOS</b>. Cada paciente muestra su barra de vida, %, vida/máxima, la tasa real de curación y el tiempo estimado para volver al 70% y para llegar al <b>100%</b> a la tasa actual (base de sala 6/8/10/12/14 de vida/min según nivel más cada médico presente: (0,5 + 0,05 x Carisma) x Eficiencia x factor vida x factor cansancio x 2). Un médico herido muestra su autocuración y su tiempo hasta el 100%. Si la curación está en pausa (sin energía o bajo ataque) el panel lo dice en vez de mostrar un tiempo falso. La misma estimación sale en la ficha del orco. El panel LA TRIBU lista cada orco <b>ordenado por nivel</b> (desempate: XP, luego % de vida, luego nombre) con barra/% de vida y equipo equipado.`)),
      p(T(lang,
        `<b>Demolishing the Radio:</b> if it was your only built Radio, the waiting candidates leave too and the signal resets to 0 (the demolish confirmation warns you first). If another Radio remains built — even ruined, to be rebuilt — the candidates stay waiting.`,
        `<b>Demoler la Radio:</b> si era tu única Radio construida, los candidatos en espera se marchan también y la señal vuelve a 0 (la confirmación de demolición te avisa antes). Si queda otra Radio construida, aunque esté arruinada y haya que reconstruirla, los candidatos se quedan esperando.`)),
    ].join("") + "</section>",
  );

  // --------------------------------------------------- entrenamiento
  const trainTable = (type: "entrenamiento" | "biblioteca") =>
    table(
      [T(lang, "Room level", "Nivel de sala"), T(lang, "Session", "Sesión"), T(lang, "Cost discount", "Descuento"), T(lang, "Roll at the end (+1 exactly)", "Tirada al acabar (+1 exacto)")],
      [1, 2, 3, 4, 5].map((l) => [
        `lv${l}`,
        `${fmt(lang, trainDurationMin(l), 0)} min`,
        `×${fmt(lang, trainCostFactor(l))}`,
        (TRAIN_TABLE[type][l] ?? []).map((o) =>
          `${fmt(lang, o.chance, 0)}% ${stat(o.stat)}`).join(" · "),
      ]));
  const trainCostRows = [1, 5, 10, 15, 19].map((h) => [
    `${fmt(lang, h, 0)} → ${fmt(lang, h + 1, 0)}`,
    ...[1, 2, 3, 4, 5].map((l) =>
      fmt(lang, Math.round(trainCostForSkill(h) * trainCostFactor(l)), 0)),
  ]);
  const trainingSec = sec("training", T(lang, "Training & library", "Entrenamiento y biblioteca"), [
    p(T(lang,
      `Sending an orc to the Training room or the Library <b>charges the iron up front</b> and <b>locks the orc in that room for the session</b> (${[1, 2, 3, 4, 5].map((l) => `lv${l} ${TRAIN_TIME_MIN[l]} min`).join(" · ")} of real time): it cannot be reassigned, removed or banished, and the room cannot be demolished. When the session ends, the orc rolls on the table for the room level at payment time and becomes free; another session means sending (and paying) again. <b>Cost by skill value (2026-12-21):</b> the price depends on the current value of the skill that can go up — raising 1→2 is cheap, 19→20 is dear — as the chance-weighted average over the eligible skills (the roll is random), and <b>upgrading the room makes it cheaper and shorter</b> (before, cost depended only on room level, 13/26/46/72/104 gold per hour, so improving the gym punished you: STR in a lv1 gym cost 13 at 100%, in a lv5 gym 104 at 50%). Base cost for skill h is 8 + 6h + 0.55h², times the room discount (lv1 ×1 … lv5 ×${fmt(lang, trainCostFactor(5))}). The button for each orc shows its exact price.`,
      `Mandar un orco al Entrenamiento o a la Biblioteca <b>cobra el hierro por adelantado</b> y <b>bloquea al orco en esa sala durante la sesión</b> (${[1, 2, 3, 4, 5].map((l) => `nv${l} ${TRAIN_TIME_MIN[l]} min`).join(" · ")} de tiempo real): no se puede reasignar, sacar ni desterrar, y la sala no se puede demoler. Al acabar la sesión, el orco tira en la tabla del nivel de sala al pagar y queda libre; otra sesión es mandarlo (y pagar) de nuevo. <b>Coste según el valor de la habilidad (2026-12-21):</b> el precio depende del valor actual de la habilidad que puede subir —subir 1→2 es barato, 19→20 es caro— como media ponderada por probabilidades entre las habilidades elegibles (la tirada es al azar), y <b>mejorar la sala lo abarata y lo acorta</b> (antes el coste dependía solo del nivel de sala, 13/26/46/72/104 de oro por hora, así que mejorar el gimnasio castigaba: FUE en gym nv1 costaba 13 con 100% y en nv5 costaba 104 con 50%). El coste base para la habilidad h es 8 + 6h + 0,55h², por el descuento de la sala (nv1 ×1 … nv5 ×${fmt(lang, trainCostFactor(5))}). El botón de cada orco muestra su precio exacto.`)),
    `<h3>${T(lang, "Cost in iron by skill value × room level", "Coste en hierro según habilidad × nivel de sala")}</h3>`,
    table(
      [T(lang, "Skill", "Habilidad"), "lv1 · 60 min", "lv2 · 50 min", "lv3 · 42 min", "lv4 · 35 min", "lv5 · 30 min"],
      trainCostRows),
    p(T(lang,
      `<b>Level gate:</b> each +1 requires the orc's level to be above the skill's current value (required level = skill + 1), so a skill can never exceed the orc's level by training — a level 2 orc can raise a skill from 1 to 2, then needs level 3 to continue, and a <b>level 1 orc cannot train at all</b> (level it up working first; there is no XP tonic anymore — it was removed on 2026-12-21 because it broke “XP only from work”, and any in inventory converted into 180 iron each). High starting skills are not reduced, but they cannot be trained until the orc's level passes them. If no skill in the room can go up, the orc cannot be sent and nothing is charged. Without enough iron you cannot send the orc at all. The paid session runs in real time even while you are away: if it finishes offline, the roll is applied when you return. Up to ${MAX_WORKERS} orcs can train in one room, each paying their own fee.`,
      `<b>Puerta de nivel:</b> cada +1 exige que el nivel del orco sea mayor que el valor actual de la habilidad (nivel requerido = habilidad + 1), así una habilidad nunca supera el nivel del orco entrenando: un orco nivel 2 puede subir una habilidad de 1 a 2 y luego necesita nivel 3 para seguir, y un <b>orco nivel 1 no entrena nada</b> (primero sube de nivel trabajando; ya no hay tónico de XP: se retiró el 2026-12-21 porque rompía «XP solo trabajando», y los que quedaran en inventario se convirtieron en 180 de hierro cada uno). Las habilidades iniciales altas no se reducen, pero no se pueden entrenar hasta que el nivel del orco las supere. Si ninguna habilidad de la sala puede subir, no se puede mandar al orco y no se cobra nada. Sin hierro suficiente ni siquiera puedes mandarlo. La sesión pagada corre en tiempo real aunque no estés: si termina sin conexión, la tirada se aplica al volver. Hasta ${MAX_WORKERS} orcos pueden entrenar en una sala, cada uno pagando lo suyo.`)),
    `<h3>${esc(roomName(lang, "entrenamiento"))} (${stat("FUE")} / ${stat("AGI")} / ${stat("EFI")})</h3>`,
    trainTable("entrenamiento"),
    `<h3>${esc(roomName(lang, "biblioteca"))} (${stat("INT")} / ${stat("CAR")} / ${stat("SUE")})</h3>`,
    trainTable("biblioteca"),
    p(T(lang,
      `Each completed session gives <b>exactly +1 in one random skill</b> (never +2/+3): the tables above are the chance per skill by room level. Only skills eligible under the level gate enter the roll, with chances renormalized among them (e.g. with STR blocked in a lv5 gym, AGI 30% and EFF 20% become 60%/40%). Higher room levels unlock the third skill (${stat("EFI")} at Training lv3+, ${stat("SUE")} at Library lv3+) and make every session cheaper and faster. Training a stat from 5 to 10 raises that orc's output factor from 0.75 to 1.0 (+33%) in every room using it — but the level gate means the orc must first reach level 11 working.`,
      `Cada sesión completada da <b>exactamente +1 en una habilidad al azar</b> (nunca +2/+3): las tablas de arriba son la probabilidad por habilidad según el nivel de sala. Solo entran en la tirada las habilidades elegibles por la puerta de nivel, con probabilidades renormalizadas entre ellas (p. ej. con FUE bloqueada en un gym nv5, AGI 30% y EFI 20% pasan a 60%/40%). Los niveles altos de sala desbloquean la tercera habilidad (${stat("EFI")} en Entrenamiento nv3+, ${stat("SUE")} en Biblioteca nv3+) y hacen cada sesión más barata y rápida. Subir un stat de 5 a 10 eleva el factor de producción de ese orco de 0,75 a 1,0 (+33%) en toda sala que lo use, pero la puerta de nivel exige que el orco llegue antes al nivel 11 trabajando.`)),
  ].join(""));

  const trainingSecFull = trainingSec.replace(
    "</section>",
    p(T(lang,
      `<b>Training gives little orc XP:</b> ${fmt(lang, TRAIN_XP_PER_MIN, 1)} XP/min while training/studying (a full 30–60 min session is 15–30 XP), ten times less than the ${fmt(lang, ORC_XP_PER_MIN, 0)} XP/min from working in a production room. The panel header says <b>TRAINING</b> / <b>STUDYING</b>, not WORKING. Levels go up by working — that is what the level gate is for. Offline training XP is also at half rate.`,
      `<b>Entrenar da poco XP de orco:</b> ${fmt(lang, TRAIN_XP_PER_MIN, 1)} XP/min entrenando/estudiando (una sesión completa de 30-60 min son 15-30 XP), diez veces menos que los ${fmt(lang, ORC_XP_PER_MIN, 0)} XP/min de trabajar en una sala de producción. El encabezado del panel dice <b>ENTRENANDO</b> / <b>ESTUDIANDO</b>, no TRABAJANDO. El nivel sube trabajando: para eso está la puerta de nivel. El XP de entrenamiento sin conexión también va a mitad de tasa.`)) + "</section>",
  );

  // ------------------------------------------------------------ ítems
  const itemsSec = sec("items", T(lang, "Shop & market", "Tienda y mercado"), [
    `<h3>${T(lang, "Shop", "Tienda")}</h3>`,
    p(T(lang,
      `The shop is organized in <b>categories</b> (Gear, Consumables, Resources, Crates and Upgrades) with a <b>search</b> box. Each card shows the icon, name, exact effect, price and how many you already own; buying asks for <b>confirmation showing your resulting balance</b>. Orc consumables (potions) are used from each orc's card; tribe consumables (feast, repair kit, magnet antenna) are used with the USE button right in the shop. Upgrades are permanent shelter improvements with a stack cap; the late-game ones (Cave Decoration, Reinforced Storage, Trophy Room, Heart of the Mountain) have a <b>rising price</b>: each purchase costs base × growth<sup>already owned</sup>, as a gold sink for advanced shelters — the card always shows the price you would pay now. The Experience Tonic was removed on 2026-12-21 (XP only from work); any left in inventory converted into 180 iron each. Gear rarity (v0.268): common, uncommon and rare come from the Armory and are not sold; epic, legendary (42 gold) and mythic (95 gold) are shop-only. Prices are audited against the market: nothing buyable in the shop can be sold at the market for more than it cost.`,
      `La tienda está organizada en <b>categorías</b> (Equipo, Consumibles, Recursos, Cajas y Mejoras) con <b>buscador</b>. Cada tarjeta muestra el icono, el nombre, el efecto exacto, el precio y cuántos tienes ya; comprar pide <b>confirmación mostrando tu saldo resultante</b>. Los consumibles de orco (pociones) se usan desde la ficha de cada orco; los de la tribu (festín, kit de reparación, antena imán) se usan con el botón USAR en la propia tienda. Las mejoras son permanentes del refugio con tope de niveles; las de partida avanzada (Decoración de la cueva, Almacén reforzado, Sala de trofeos, Corazón de la montaña) tienen <b>precio creciente</b>: cada compra cuesta base × crecimiento<sup>ya compradas</sup>, como sumidero de oro para refugios avanzados; la tarjeta siempre muestra el precio que pagarías ahora. El Tónico de experiencia se retiró el 2026-12-21 (XP solo trabajando); los que quedaran en inventario se convirtieron en 180 de hierro cada uno. Rareza del equipo (v0.268): común, no común y raro salen de la armería y no se venden; épico, legendario (42 de oro) y mítico (95 de oro) solo están en la tienda. Los precios están auditados contra el mercado: nada comprable en la tienda se puede vender en el mercado por más de lo que costó.`)),
    table(
      [T(lang, "Item", "Ítem"), T(lang, "Price", "Precio"), T(lang, "Effect", "Efecto")],
      SHOP.filter((i) => !i.armoryOnly && !i.labOnly).map((i) => [
        `<b>${esc(shopName(lang, i.id))}</b>`,
        `${i.id === "festin_tribu" ? T(lang, "4 + 1 per 8 orcs", "4 + 1 por cada 8 orcos") : fmt(lang, i.price, 0)} ${T(lang, "gold", "oro")}${i.priceGrowth ? ` ${T(lang, `(rising ×${fmt(lang, i.priceGrowth)} per purchase, max ${i.maxStacks})`, `(creciente ×${fmt(lang, i.priceGrowth)} por compra, máx. ${i.maxStacks})`)}` : ""}`,
        esc(shopDesc(lang, i.id)),
      ])),
    `<h3>${T(lang, "Mystery Crate prize table", "Tabla de premios de la Caja sorpresa")}</h3>`,
    table(
      [T(lang, "Chance", "Probabilidad"), T(lang, "Prize", "Premio"), T(lang, "Shop value", "Valor en tienda")],
      CAJA_SORPRESA_TABLE.map((r) => {
        const prize: Record<string, { en: string; es: string }> = {
          equipo_mas3: { en: "A random +3 gear item", es: "Un equipo +3 al azar" },
          hierro_100_250: { en: "100–250 iron coins", es: "100–250 monedas de hierro" },
          equipo_mas2: { en: "A random +2 gear item", es: "Un equipo +2 al azar" },
          pociones_mayores: { en: "3 Greater Potions", es: "3 Pociones mayores" },
          recursos_grandes: { en: "+150 food, +150 water, +75 energy", es: "+150 de comida, +150 de agua, +75 de energía" },
        };
        return [`${fmt(lang, r.chance, 0)}%`, prize[r.prize][lang], fmt(lang, r.value, 0)];
      })),
    p(T(lang,
      `The <b>Mystery Crate</b> costs ${fmt(lang, SHOP.find((i) => i.id === "caja_sorpresa")?.price ?? 390, 0)} gold and it converts scarce gold into gear, potions, resources and iron (direct iron averages 112.5; the rest is worth roughly 11.1 gold at shop prices). The table is also shown on its shop card. It is still a gamble, and nothing in it can be sold back for gold. Resource crates cannot be bought when that storage is already full; any overflow over the cap converts to iron at ${fmt(lang, OVERFLOW_GOLD_RATE * 100, 0)}% of the base market price instead of being lost. The Supply Crate adds food, water and energy at once, and the War Chest always gives a superior +3 gear piece, a Greater Potion and 100–300 iron.`,
      `La <b>Caja sorpresa</b> cuesta ${fmt(lang, SHOP.find((i) => i.id === "caja_sorpresa")?.price ?? 390, 0)} de oro y convierte oro escaso en equipo, pociones, recursos y hierro (el hierro directo promedia 112,5; el resto vale unos 11,1 de oro a precios de tienda). La tabla también se ve en su tarjeta de la tienda. Sigue siendo una apuesta, y nada de lo que trae se puede revender por oro. Las cajas de recursos no se pueden comprar con ese almacenamiento ya lleno; lo que exceda el tope se convierte en hierro al ${fmt(lang, OVERFLOW_GOLD_RATE * 100, 0)}% del precio base de mercado en vez de perderse. La Caja de provisiones suma comida, agua y energía de una vez, y el Cofre de guerra siempre da una pieza de equipo superior +3, una Poción mayor y 100–300 de hierro.`)),
    `<h3>${T(lang, "Prices in v0.122 (gold review)", "Precios en v0.122 (revisión en oro)")}</h3>`,
    p(T(lang,
      `The shop is paid in <b>gold</b> at scarce-gold prices, reviewed in v0.122 against gold income (~0.78/day at level 1, ~5.69 at level 10, ~7.06 at level 26) and the ETH Sepolia price (1 gold = 0.005 ETH since v0.124): health potion 2 (revives at 15%), greater potion 4 (revives at 30%), +2 gear 7–10 (classic +2 is 8, so a new player with 10 gold can already buy one piece), +3 gear 18, resource crates 3–8, Mystery Crate 18 (expected value ~11 gold in items + ~44 iron, below the price), War Chest 35 (EV ~22 gold in items + ~100 iron, below the price: buying direct is better than opening boxes), permanent upgrades 18–28 and late-game decorations 40–180 with rising prices. The full gold/ETH table is in Buy gold (ETH Sepolia). The market pays <b>iron</b> only, so there is <b>no arbitrage</b>: nothing bought with gold can be sold back for gold, and resource crates cost gold while their contents resell only for iron. Premium gold services: revive without a potion ${REVIVE_GOLD_COST} (back at ${fmt(lang, REVIVE_GOLD_FRAC * 100, 0)}% health — convenience pricing: cheaper than carrying a greater potion, better than the old 5 gold at 15%), finish a training/study session instantly ${FINISH_TRAIN_GOLD_COST}, re-roll radio candidates ${REROLL_CANDIDATES_GOLD_COST}, re-roll quests ${REROLL_MISSIONS_GOLD_COST.daily} (daily) / ${REROLL_MISSIONS_GOLD_COST.weekly} (weekly) — claimed quests stay claimed.`,
      `La tienda se paga en <b>oro</b> a precios de oro escaso, revisados en v0.122 contra el ingreso de oro (~0,78/día en nivel 1, ~5,69 en nivel 10, ~7,06 en nivel 26) y el precio en ETH Sepolia (1 oro = 0,005 ETH desde v0.124): poción de salud 2 (revive al 15%), poción mayor 4 (revive al 30%), equipo +2 7–10 (el +2 clásico cuesta 8, así un jugador nuevo con 10 de oro ya puede comprar una pieza), equipo +3 18, cajas de recursos 3–8, Caja sorpresa 18 (valor esperado ~11 de oro en ítems + ~44 de hierro, por debajo del precio), Cofre de guerra 35 (EV ~22 de oro en ítems + ~100 de hierro, por debajo del precio: comprar directo sale mejor que abrir cajas), mejoras permanentes 18–28 y decoraciones de partida avanzada 40–180 con precio creciente. La tabla completa oro/ETH está en Comprar oro (ETH Sepolia). El mercado paga solo <b>hierro</b>, así que <b>no hay arbitraje</b>: nada comprado con oro se revende por oro, y las cajas de recursos cuestan oro mientras su contenido solo se revende por hierro. Servicios premium en oro: revivir sin poción ${REVIVE_GOLD_COST} (vuelve al ${fmt(lang, REVIVE_GOLD_FRAC * 100, 0)}% de vida; precio de conveniencia: más barato que llevar una poción mayor y mejor que los antiguos 5 de oro al 15%), terminar una sesión de entrenamiento/estudio al instante ${FINISH_TRAIN_GOLD_COST}, re-tirar candidatos de radio ${REROLL_CANDIDATES_GOLD_COST}, re-tirar misiones ${REROLL_MISSIONS_GOLD_COST.daily} (diarias) / ${REROLL_MISSIONS_GOLD_COST.weekly} (semanales): las ya reclamadas se quedan reclamadas.`)),
    `<h3>${T(lang, "Market (selling)", "Mercado (vender)")}</h3>`,
    p(T(lang,
      `You can sell food, water, energy and minerals for <b>iron coins</b>. Each price moves every hour within ±${fmt(lang, MARKET_FLUCTUATION * 100, 0)}% of its base (table in Resources) and the market shows the trend versus last hour: sell minerals on a green hour, not a red one. Selling is instant and there is no fee, but you cannot buy resources back at the market — only shop crates — and selling food/water you still need is the fastest way to starve the tribe. Minerals are the best export: base ${fmt(lang, MARKET_BASE.minerales)} iron each, up to ${fmt(lang, MARKET_BASE.minerales * (1 + MARKET_FLUCTUATION))} on a good hour.`,
      `Puedes vender comida, agua, energía y minerales por <b>monedas de hierro</b>. Cada precio se mueve cada hora dentro de ±${fmt(lang, MARKET_FLUCTUATION * 100, 0)}% de su base (tabla en Recursos) y el mercado muestra la tendencia frente a la hora anterior: vende minerales en hora verde, no en roja. Vender es instantáneo y sin comisión, pero no puedes recomprar recursos en el mercado (solo cajas en la tienda) y vender la comida/agua que aún necesitas es la forma más rápida de matar de hambre a la tribu. Los minerales son la mejor exportación: base ${fmt(lang, MARKET_BASE.minerales)} de hierro cada uno, hasta ${fmt(lang, MARKET_BASE.minerales * (1 + MARKET_FLUCTUATION))} en una buena hora.`)),
  ].join(""));

  // ---------------------------------------------------------- enemigos
  const enemyRows = (Object.keys(ENEMIES) as EnemyType[]).map((type) => {
    const e = ENEMIES[type];
    const unlock = e.minRooms === 0 && e.minPop <= 4
      ? T(lang, "From the start", "Desde el inicio")
      : `${fmt(lang, e.minRooms, 0)}+ ${T(lang, "rooms", "salas")} · ${fmt(lang, e.minPop, 0)}+ ${T(lang, "orcs", "orcos")}`;
    return [
      `<b>${esc(enemyName(lang, type).replaceAll("!", "").replaceAll("¡", ""))}</b>`,
      fmt(lang, e.hp, 0),
      `${fmt(lang, e.attack)}/s`,
      `${fmt(lang, e.reward, 0)}+`,
      `${fmt(lang, e.deadlineSec, 0)}s`,
      unlock,
      fmt(lang, e.weight, 0),
    ];
  });
  const enemiesSec = sec("enemies", T(lang, "Enemies & invasions", "Enemigos e invasiones"), [
    p(T(lang,
      `Incidents strike a random built room (never Storage) while you have at least 4 orcs: the first about 4 minutes into a new game, then 3–7 minutes after each victory. The enemy walks in and uses the stairs to reach the room — <b>the fight and its deadline start when it arrives</b>, and the compact attack pill tells you where it is heading. Only the orcs assigned to that room defend it (health above 5), so an empty room cannot fight back: quickly assign your strongest orcs there. Each defender hits every ~0.9 s; the enemy hits one defender (rotating) every ~1.2 s. Floating numbers show every hit both ways, with health bars over the enemy and each defender.`,
      `Los incidentes atacan una sala construida al azar (nunca el Almacén) si tienes al menos 4 orcos: el primero a los ~4 minutos de partida nueva y luego 3–7 minutos después de cada victoria. El enemigo entra caminando y usa las escaleras hasta la sala: <b>el combate y su plazo empiezan al llegar</b>, y el anuncio te dice hacia dónde va. Solo defienden los orcos asignados a esa sala (con salud mayor de 5), así que una sala vacía no puede defenderse: asigna rápido a tus orcos más fuertes. Cada defensor golpea cada ~0,9 s; el enemigo golpea a un defensor (rotando) cada ~1,2 s. Los números flotantes muestran cada golpe en ambos sentidos, con barras de vida sobre el enemigo y cada defensor.`)),
    table(
      [T(lang, "Enemy (base stats)", "Enemigo (stats base)"), T(lang, "Health", "Vida"), T(lang, "Attack", "Ataque"), T(lang, "Loot (iron)", "Botín (hierro)"), T(lang, "Deadline", "Plazo"), T(lang, "Appears from", "Aparece desde"), T(lang, "Weight", "Peso")],
      enemyRows),
    `<h3>${T(lang, "Difficulty levels (since 2026-12-21)", "Niveles de dificultad (desde el 2026-12-21)")}</h3>`,
    p(T(lang,
      `Every enemy also rolls a <b>difficulty level</b> based on your progress (rooms, orcs and player level). Early on everything is <b>level 1</b>. From <b>7+ rooms or 10+ orcs</b> the <b>LV2 elite</b> appears (bigger, darker, red mark; chance grows with progress up to ~45%). From <b>12+ rooms and 16+ orcs</b> the <b>LV3 BOSS</b> of each type can appear (up to ~18%): much bigger sprite with golden crown, pulsing aura, glowing eyes and its own roar-and-drums sound. A compact translucent pill at the top shows the enemy type and level (e.g. TROLL LV3 BOSS), the room, its special attack name when it lands and the time left, without covering the fight in the top rooms (v0.124); the enemy health bar shows the level too. A <b>BOSS attacks in an area</b>: every hit also damages the <b>target room even with defenders inside</b> (half the hit) and the <b>neighboring rooms</b> (left/right/up/down, marked in red) — one defender in each neighbor if present, or the room itself if empty. In exchange, <b>orcs in neighboring rooms can also hit the boss</b>: keeping the neighbors staffed is how you bring it down. Per-incident room-damage caps: level 1/2 and boss neighbors ${fmt(lang, ENEMY_LEVELS[1].roomCapFrac * 100, 0)}% of the room's max health; a boss's target room ${fmt(lang, ENEMY_LEVELS[3].roomCapFrac * 100, 0)}% — an ignored boss can ruin an already damaged room, but not a healthy one in a single incident.`,
      `Cada enemigo además tira un <b>nivel de dificultad</b> según tu avance (salas, orcos y nivel de jugador). Al principio todo es <b>nivel 1</b>. Desde <b>7+ salas u 10+ orcos</b> aparece el <b>NV2 élite</b> (más grande, oscuro, marca roja; su probabilidad crece con el avance hasta ~45%). Desde <b>12+ salas y 16+ orcos</b> puede salir el <b>NV3 JEFE</b> de cada tipo (hasta ~18%): sprite mucho más grande con corona dorada, aura pulsante, ojos brillantes y sonido propio de rugido y tambores. Una pastilla compacta semitransparente arriba muestra el tipo y nivel del enemigo (p. ej. TROLL NV3 JEFE), la sala, el nombre de su ataque especial al caer y el tiempo restante, sin tapar la pelea de las salas superiores (v0.124); la barra de vida del enemigo también muestra el nivel. El <b>JEFE ataca en área</b>: cada golpe daña también la <b>sala objetivo aunque tenga defensores</b> (mitad del golpe) y las <b>salas vecinas</b> (izquierda/derecha/arriba/abajo, marcadas en rojo): a un defensor de cada vecina si lo hay, o a la sala misma si está vacía. A cambio, <b>los orcos de las salas vecinas también pueden golpear al jefe</b>: tener las vecinas con orcos es la forma de tumbarlo. Topes de daño a sala por incidente: nivel 1/2 y vecinas del jefe ${fmt(lang, ENEMY_LEVELS[1].roomCapFrac * 100, 0)}% de la vida máxima de la sala; la sala objetivo de un jefe ${fmt(lang, ENEMY_LEVELS[3].roomCapFrac * 100, 0)}%: un jefe ignorado puede arruinar una sala ya dañada, pero no una sana en un solo incidente.`)),
    table(
      [T(lang, "Level", "Nivel"), T(lang, "Health", "Vida"), T(lang, "Attack", "Ataque"), T(lang, "Loot", "Botín"), T(lang, "Deadline", "Plazo"), T(lang, "Room cap", "Tope a sala"), T(lang, "Area", "Área")],
      ([1, 2, 3] as const).map((lv) => {
        const L = ENEMY_LEVELS[lv];
        return [
          lv === 3 ? T(lang, "<b>LV3 BOSS</b>", "<b>NV3 JEFE</b>") : lv === 2 ? T(lang, "LV2 elite", "NV2 élite") : T(lang, "Level 1", "Nivel 1"),
          `×${fmt(lang, L.hpMult)}`, `×${fmt(lang, L.attackMult)}`, `×${fmt(lang, L.rewardMult)}`,
          `×${fmt(lang, L.deadlineMult)}`, `${fmt(lang, L.roomCapFrac * 100, 0)}%`,
          L.areaFrac > 0 ? T(lang, `Neighbors at ${fmt(lang, L.areaFrac * 100, 0)}% of the hit`, `Vecinas al ${fmt(lang, L.areaFrac * 100, 0)}% del golpe`) : "—",
        ];
      })),
    `<h3>${T(lang, "Special attack per type and level", "Ataque especial por tipo y nivel")}</h3>`,
    p(T(lang,
      `Every ${fmt(lang, ENEMY_SPECIAL_EVERY, 0)}th hit is the enemy's <b>named special attack</b> for its type and level: the compact pill shows its name as it lands, with its own animation burst, floating name and sound. Percentages are of that enemy's normal hit. Appearance also changes per level: LV2 is bigger, darker and gains extra traits (spikes, scars, glowing eyes, more flames or swarm members); the LV3 BOSS is much bigger with crown/horns, a special palette, entrance ring and type-specific pieces (pack rats, bomb, egg sac, mini bats, glowing runes, blue-white fire core).`,
      `Cada ${fmt(lang, ENEMY_SPECIAL_EVERY, 0)}º golpe es el <b>ataque especial con nombre</b> de su tipo y nivel: la pastilla compacta muestra su nombre al caer, con su estallido de animación, nombre flotante y sonido propios. Los porcentajes son sobre el golpe normal de ese enemigo. El aspecto también cambia por nivel: el NV2 es más grande, oscuro y gana rasgos extra (pinchos, cicatrices, ojos brillantes, más llamas o miembros del enjambre); el NV3 JEFE es mucho más grande con corona/cuernos, paleta especial, anillo de entrada y piezas propias de su tipo (jauría, bomba, saco de huevos, mini murciélagos, runas brillantes, núcleo de fuego blanco-azul).`)),
    table(
      [T(lang, "Enemy", "Enemigo"), T(lang, "Level 1", "Nivel 1"), T(lang, "LV2 elite", "NV2 élite"), T(lang, "LV3 BOSS", "NV3 JEFE")],
      (Object.keys(ENEMIES) as EnemyType[]).map((type) => [
        `<b>${esc(enemyName(lang, type).replaceAll("!", "").replaceAll("¡", ""))}</b>`,
        ...([1, 2, 3] as const).map((lv) =>
          `<b>${esc(ENEMY_ATTACKS[type][lv].name[lang])}</b>: ${esc(ENEMY_ATTACKS[type][lv].desc[lang])}`),
      ])),
    p(T(lang,
      `Chance by progress (power = rooms + 0.5 × orcs + 1.5 × player level): mid game (10 rooms, 20 orcs, player lv8) LV2 ${fmt(lang, enemyLevelChances(10, 20, 8).p2 * 100, 0)}%, BOSS ${fmt(lang, enemyLevelChances(10, 20, 8).p3 * 100, 0)}%; late game (19 rooms, 61 orcs, player lv26) LV2 ${fmt(lang, enemyLevelChances(19, 61, 26).p2 * 100, 0)}%, BOSS ${fmt(lang, enemyLevelChances(19, 61, 26).p3 * 100, 0)}%. Simulated kill time and damage per defender (4 defenders with axe; against a BOSS, 8 more orcs in neighboring rooms also hit it):`,
      `Probabilidad según avance (poder = salas + 0,5 × orcos + 1,5 × nivel de jugador): partida media (10 salas, 20 orcos, jugador nv8) NV2 ${fmt(lang, enemyLevelChances(10, 20, 8).p2 * 100, 0)}%, JEFE ${fmt(lang, enemyLevelChances(10, 20, 8).p3 * 100, 0)}%; partida avanzada (19 salas, 61 orcos, jugador nv26) NV2 ${fmt(lang, enemyLevelChances(19, 61, 26).p2 * 100, 0)}%, JEFE ${fmt(lang, enemyLevelChances(19, 61, 26).p3 * 100, 0)}%. Tiempo de muerte y daño por defensor simulados (4 defensores con hacha; contra un JEFE, 8 orcos más de las salas vecinas también lo golpean):`)),
    table(
      [T(lang, "Scenario", "Escenario"), T(lang, "Enemy", "Enemigo"), T(lang, "Health", "Vida"), T(lang, "Kill time", "Tiempo de muerte"), T(lang, "Damage/defender", "Daño/defensor"), T(lang, "Loot", "Botín")],
      (() => {
        const scenarios = [
          { label: T(lang, "Early (5 rooms, 8 orcs)", "Temprana (5 salas, 8 orcos)"), rooms: 5, pop: 8, maxOrc: 5, fue: 5, nDef: 0 },
          { label: T(lang, "Mid (10 rooms, 20 orcs)", "Media (10 salas, 20 orcos)"), rooms: 10, pop: 20, maxOrc: 12, fue: 9, nDef: 4 },
          { label: T(lang, "Late (19 rooms, 61 orcs)", "Avanzada (19 salas, 61 orcos)"), rooms: 19, pop: 61, maxOrc: 25, fue: 15, nDef: 8 },
        ];
        const rows: string[][] = [];
        for (const sc of scenarios) {
          const scale = 1 + sc.rooms * 0.1 + sc.pop * 0.06 + sc.maxOrc * 0.05;
          const dpsOrc = (4 + sc.fue * 1.3) / 0.9;
          for (const type of Object.keys(ENEMIES) as EnemyType[]) {
            const e = ENEMIES[type];
            if (sc.rooms < e.minRooms || sc.pop < e.minPop) continue;
            for (const lv of [1, 2, 3] as const) {
              const ch = enemyLevelChances(sc.rooms, sc.pop, sc.rooms >= 19 ? 26 : sc.rooms >= 10 ? 8 : 3);
              if (lv === 2 && ch.p2 === 0) continue;
              if (lv === 3 && ch.p3 === 0) continue;
              const L = ENEMY_LEVELS[lv];
              const hp = Math.round(e.hp * scale * L.hpMult);
              const atk = e.attack * (1.2 + scale * 0.45) * L.attackMult;
              const attackers = 4 + (lv === 3 ? sc.nDef : 0);
              const ttk = hp / (dpsOrc * attackers);
              rows.push([
                sc.label,
                `${esc(enemyName(lang, type).replaceAll("!", "").replaceAll("¡", ""))} ${lv === 3 ? T(lang, "LV3 BOSS", "NV3 JEFE") : lv === 2 ? "NV2" : "NV1"}`,
                fmt(lang, hp, 0),
                `${fmt(lang, ttk, 0)}s / ${fmt(lang, e.deadlineSec * L.deadlineMult, 0)}s`,
                fmt(lang, atk * ttk / 4, 0),
                fmt(lang, Math.round(e.reward * (0.85 + scale * 0.3) * L.rewardMult), 0),
              ]);
            }
          }
        }
        return rows;
      })()),
    p(T(lang,
      `Base stats scale with your progress: <b>scale = 1 + 0.10 × rooms + 0.06 × orcs + 0.05 × highest orc level</b>. Health = base × scale; attack = base × (1.2 + 0.45 × scale); loot = base × loot factor (0.5 up to scale 2, +0.5 per scale point after, cap 3.1; v0.134: early loot ~35 iron per enemy instead of ~70, so producing and selling matter from the start; late-game loot unchanged) + 2 × defenders' total ${stat("SUE")} + 0–20 random. (Hardened on 2026-12-21: with defenders the fight now lasts about 8–16 s and truly wounds — a Troll leaves roughly 18 damage on each of 4 defenders — instead of melting in 6–12 s.) The weight is its relative chance among the enemies currently unlocked. If the deadline runs out, the enemy steals 15% of your food and 10% of your iron and the tribe loses 8 happiness.`,
      `Los stats base escalan con tu progreso: <b>escala = 1 + 0,10 × salas + 0,06 × orcos + 0,05 × nivel del orco más alto</b>. Vida = base × escala; ataque = base × (1,2 + 0,45 × escala); botín = base × factor de botín (0,5 hasta escala 2, +0,5 por punto después, tope 3,1; v0.134: botín temprano ~35 de hierro por enemigo en vez de ~70, así producir y vender importan desde el inicio; el botín tardío no cambia) + 2 × ${stat("SUE")} total de los defensores + 0–20 al azar. (Endurecido el 2026-12-21: con defensores el combate dura ahora unos 8–16 s y hiere de verdad —un Troll deja unos 18 de daño a cada uno de 4 defensores— en vez de derretirse en 6–12 s.) El peso es su probabilidad relativa entre los enemigos desbloqueados. Si vence el plazo, el enemigo roba el 15% de tu comida y el 10% de tu hierro y la tribu pierde 8 de felicidad.`)),
    p(T(lang,
      `<b>Rooms have health</b> by level: ${[1, 2, 3, 4, 5].map((l) => `lv${l} ${fmt(lang, ROOM_HP[l] ?? 0, 0)}`).join(" · ")}. If the attacked room has <b>no orc defenders inside</b>, every enemy hit lowers the <b>room's health</b> instead, at ×${fmt(lang, ROOM_DAMAGE_MULT)} of the damage it would do to an orc (health bar and floating damage over the room) — but since 2026-12-21 <b>one incident can take at most ${fmt(lang, ROOM_DAMAGE_CAP_FRAC * 100, 0)}% of the room's max health</b>: an ignored incident damages the room and steals when the deadline passes, it no longer ruins it in one go (the log warns you to send defenders). A room already worn down by earlier incidents can still reach 0 and become <b>RUINED</b>: it produces nothing, gives no capacity/storage and cannot be used until you <b>rebuild it from its panel</b> for ${[1, 2, 3, 4, 5].map((l) => `lv${l} ${fmt(lang, REBUILD_COST[l] ?? 0, 0)}`).join(" · ")} iron, keeping its type and level. A damaged (not ruined) room can be repaired to full health from its panel for a proportional cost. With defenders inside, the enemy hits the orcs, not the room — and an orc only starts fighting once it has <b>physically entered</b> the room: while it walks there, the enemy keeps hitting the room, so send defenders early.`,
      `<b>Las salas tienen vida</b> según su nivel: ${[1, 2, 3, 4, 5].map((l) => `nv${l} ${fmt(lang, ROOM_HP[l] ?? 0, 0)}`).join(" · ")}. Si la sala atacada no tiene <b>orcos defensores dentro</b>, cada golpe del enemigo baja la <b>vida de la sala</b>, a ×${fmt(lang, ROOM_DAMAGE_MULT)} del daño que haría a un orco (barra de vida y daño flotante sobre la sala); pero desde el 2026-12-21 <b>un solo incidente puede quitar como máximo el ${fmt(lang, ROOM_DAMAGE_CAP_FRAC * 100, 0)}% de la vida máxima de la sala</b>: un incidente ignorado daña la sala y roba al vencer el plazo, ya no la arruina de una vez (el registro te avisa de que mandes defensores). Una sala ya desgastada por incidentes anteriores sí puede llegar a 0 y quedar <b>ARRUINADA</b>: no produce nada, no da cupo ni almacenamiento y no se puede usar hasta <b>reconstruirla desde su panel</b> por ${[1, 2, 3, 4, 5].map((l) => `nv${l} ${fmt(lang, REBUILD_COST[l] ?? 0, 0)}`).join(" · ")} de hierro, conservando tipo y nivel. Una sala dañada (sin arruinar) se puede reparar a vida completa desde su panel por un coste proporcional. Con defensores dentro, el enemigo golpea a los orcos, no a la sala; y un orco solo empieza a pelear cuando ha <b>entrado físicamente</b> a la sala: mientras camina hacia ella, el enemigo sigue golpeando la sala, así que manda defensores pronto.`)),
    `<h3>${T(lang, "Damage by gear", "Daño según el equipo")}</h3>`,
    table(
      [T(lang, "Equipped", "Equipado"), T(lang, "Attack", "Ataque"), T(lang, "Damage per hit (±15%)", "Daño por golpe (±15%)")],
      [
        [T(lang, "Iron Axe", "Hacha de hierro"), T(lang, "Axe slash", "Tajo de hacha"), `4 + 1.3 × ${stat("FUE")}`],
        [T(lang, "Shaman Amulet", "Amuleto de chamán"), T(lang, "Magic bolt", "Rayo mágico"), `3 + 1.2 × ${stat("INT")}`],
        [T(lang, "Swift Boots", "Botas rápidas"), T(lang, "Kick", "Patada"), `3 + 1.1 × ${stat("AGI")}`],
        [T(lang, "Chief's Collar", "Collar de jefe"), T(lang, "War shout", "Grito de guerra"), `2 + 1.0 × ${stat("CAR")}`],
        [T(lang, "Nothing", "Nada"), T(lang, "Punches", "Puñetazos"), `2 + 0.8 × ${stat("FUE")}`],
      ]),
    p(T(lang,
      `If an orc wears several items, the attack type follows priority: axe &gt; magic &gt; kick &gt; shout &gt; fists. Gear's +2 already counts in the stat used. Four defenders with decent stats melt early enemies; a Troll needs geared, trained defenders and the full deadline. Heal wounded defenders in the Infirmary or with potions before the next invasion, and keep at least one strong orc free to rush to the attacked room.`,
      `Si un orco lleva varios ítems, el tipo de ataque sigue la prioridad: hacha &gt; magia &gt; patada &gt; grito &gt; puños. El +2 del equipo ya cuenta en el stat usado. Cuatro defensores con stats decentes derriten a los enemigos tempranos; un Troll exige defensores con equipo y entrenamiento y todo el plazo. Cada golpe de orco se oye según su equipo (hacha, magia, patada, grito o puño) sincronizado con la animación, y los golpes del enemigo a tus orcos también suenan, más graves. Cura a los defensores heridos en la Enfermería o con pociones antes de la siguiente invasión y mantén al menos un orco fuerte libre para correr a la sala atacada.`)),
    `<h3>${T(lang, "Wounded & downed orcs", "Orcos heridos y caídos")}</h3>`,
    p(T(lang,
      `When enemy damage drops an orc to <b>${fmt(lang, LOW_HEALTH_FRAC * 100, 0)}% of its max health or less</b>, it stops fighting and <b>runs to the Infirmary</b> at ×${fmt(lang, FLEE_SPEED_MULT)} walking speed — if an Infirmary is built, not ruined, has space (medics + patients under ${MAX_WORKERS}) and power. It lies on a bed healing at ${[1, 2, 3, 4, 5].map((l) => `lv${l} ${fmt(lang, infirmaryHealBase(l), 0)}`).join(" · ")} health/min by Infirmary level plus 2 × (0.5 + 0.05 × CHA) × Efficiency per present medic, and <b>returns to its original room at ${fmt(lang, RECOVER_HEALTH_FRAC * 100, 0)}% health</b> (unassigned if that room no longer has space). While fleeing or recovering it does not produce, fight or count as a worker. If <b>no Infirmary is available</b>, the orc keeps fighting desperately and can be <b>downed at 0 health</b>: it lies on the floor of the room where it fell (DOWN badge), producing nothing, not counting as a worker, unable to be assigned, equipped or banished, and it does not heal on its own — not even offline. The only way up is a <b>health potion used on that orc</b> (tap it or open its card; it asks for confirmation): it revives at <b>${fmt(lang, REVIVE_HEALTH_FRAC * 100, 0)}% health</b> (${fmt(lang, REVIVE_GREATER_FRAC * 100, 0)}% with the greater potion) and immediately runs to the Infirmary if one is available by then; if not, it stays in that room at low health and vulnerable. An orc locked in training cannot flee and can be downed (the paid training is refunded). Balance: a normal incident will not down your tribe — defenders flee or the enemy dies first — but a LV3 boss, a full/unpowered Infirmary, or sending wounded orcs back in can down orcs.`,
      `Cuando el daño enemigo deja a un orco al <b>${fmt(lang, LOW_HEALTH_FRAC * 100, 0)}% de su vida máxima o menos</b>, deja de pelear y <b>corre a la Enfermería</b> a ×${fmt(lang, FLEE_SPEED_MULT)} la velocidad de caminar, si hay una Enfermería construida, sin arruinar, con cupo (médicos + pacientes bajo ${MAX_WORKERS}) y energía. Se tumba en camilla curándose a ${[1, 2, 3, 4, 5].map((l) => `nv${l} ${fmt(lang, infirmaryHealBase(l), 0)}`).join(" · ")} de salud/min según el nivel de la Enfermería más 2 × (0,5 + 0,05 × CAR) × Eficiencia por médico presente, y <b>vuelve a su sala original al ${fmt(lang, RECOVER_HEALTH_FRAC * 100, 0)}% de vida</b> (sin asignar si esa sala ya no tiene cupo). Mientras huye o se recupera no produce, no pelea ni cuenta como trabajador. Si <b>no hay Enfermería disponible</b>, el orco sigue peleando a la desesperada y puede <b>caer al llegar a 0 de vida</b>: queda tirado en el piso de la sala donde cayó (cartel CAIDO), sin producir, sin contar como trabajador, sin poder asignarse, equiparse ni desterrarse, y no se cura solo, ni siquiera sin conexión. La única forma de levantarlo es una <b>poción de vida usada en ese orco</b> (tócalo o abre su ficha; pide confirmación): revive con el <b>${fmt(lang, REVIVE_HEALTH_FRAC * 100, 0)}% de vida</b> (${fmt(lang, REVIVE_GREATER_FRAC * 100, 0)}% con la poción mayor) y corre enseguida a la Enfermería si para entonces hay una disponible; si no, queda en esa sala con poca vida y vulnerable. Un orco bloqueado entrenando no puede huir y puede caer (se devuelve lo pagado por el entrenamiento). Balance: un incidente normal no tumba a tu tribu —los defensores huyen o el enemigo muere antes—, pero un jefe NV3, una Enfermería llena o sin energía, o volver a mandar orcos heridos sí puede tumbar orcos.`)),
  ].join(""));

  // ---------------------------------------------------------- misiones
  // 5 diarias / 7 semanales escaladas por fortaleza (nivel +
  // orcos + salas), fijadas al empezar el periodo. Las tablas se
  // calculan desde MISSION_POOL/missionSimulation del motor.
  const simByLevel = (level: number) =>
    missionSim.find((r) => r.level === level) ?? missionSim[0]!;
  const archByLevel = (level: number) =>
    MISSION_ARCHETYPES.find((a) => a.level === level) ?? MISSION_ARCHETYPES[0]!;
  const missionTypeRows = MISSION_POOL.map((def) => {
    const cell = (level: number, period: "daily" | "weekly") => {
      const row = simByLevel(level)[period][def.type];
      if (!row) return T(lang, "not yet", "aún no");
      const reward = missionReward(def, period, simByLevel(level).strength);
      return `${fmt(lang, row.target, 0)} · ~${fmt(lang, row.hours, 1)} h · +${fmt(lang, reward, 0)}`;
    };
    return [
      esc(missionText(lang, def.type, missionTarget(def, "daily", simByLevel(26).strength, archByLevel(26).caps), "daily")),
      cell(1, "daily"), cell(10, "daily"), cell(26, "daily"),
      cell(1, "weekly"), cell(10, "weekly"), cell(26, "weekly"),
    ];
  });
  const missionSimRows = missionSim.map((r) => [
    `${T(lang, "Level", "Nivel")} ${r.level} · ${r.orcs} ${T(lang, "orcs", "orcos")} · ${r.rooms} ${T(lang, "rooms", "salas")}`,
    fmt(lang, r.strength, 1),
    `~${fmt(lang, r.dailySetHours, 1)} h`,
    `~${fmt(lang, r.weeklySetHours, 1)} h`,
    `~${fmt(lang, r.expectedGoldPerDay, 0)}`,
  ]);
  const missionsSec = sec("missions", T(lang, "Quests", "Misiones"), [
    p(T(lang,
      `Three kinds, all paid in <b>iron</b> (hard ones add a little gold — see Iron &amp; gold coins) and claimed manually from the QUESTS panel with a confirmation tap (a badge shows how many are ready, and the panel shows the exact countdown): <b>${MISSION_DAILY_COUNT} daily</b> quests (reset 00:00 UTC), <b>${MISSION_WEEKLY_COUNT} weekly</b> quests (reset Monday 00:00 UTC) and <b>one-time objectives</b> (never reset). Progress counts only what you do inside the current period (offline production counts too), with exact current/target numbers. Unclaimed rewards are lost when the period resets, so claim before 00:00 UTC.`,
      `Tres tipos, todos pagan <b>hierro</b> (las difíciles suman un poco de oro: ver Monedas de hierro y oro) y se reclaman a mano desde el panel MISIONES con confirmación (un badge muestra cuántas están listas y el panel muestra la cuenta atrás exacta): <b>${MISSION_DAILY_COUNT} misiones diarias</b> (reinicio 00:00 UTC), <b>${MISSION_WEEKLY_COUNT} semanales</b> (reinicio el lunes 00:00 UTC) y <b>objetivos únicos</b> (nunca se reinician). El progreso cuenta solo lo que haces dentro del periodo actual (la producción offline también cuenta), con números exactos actual/meta. Las recompensas sin reclamar se pierden al reiniciar el periodo: reclama antes de las 00:00 UTC.`)),
    p(T(lang,
      `<b>Difficulty scales with your strength.</b> When each period starts, targets and rewards are fixed from a snapshot of your shelter: <b>strength S = 1 + ${fmt(lang, MISSION_STRENGTH.perLevel)}×(player level−1) + ${fmt(lang, MISSION_STRENGTH.perOrc)}×max(0, orcs−6) + ${fmt(lang, MISSION_STRENGTH.perRoom)}×max(0, rooms−4)</b>. Level 1 with 6 orcs and 4 rooms is S = 1; level 10 with 24 orcs and 12 rooms is S ≈ ${fmt(lang, simByLevel(10).strength, 1)}; level 26 with 61 orcs and 19 rooms is S ≈ ${fmt(lang, simByLevel(26).strength, 1)}. Levelling up mid-period does not change quests already running — the next period simply comes out harder. Production targets grow as S<sup>1.42</sup> because production capacity grows far faster than level (food goes from ~2/min at the start to ~30/min late game); action targets (foes, elites, bosses, training, recruiting) grow gently with S because their pace is set by incidents and sessions. Rewards grow as S<sup>${fmt(lang, MISSION_REWARD_GROWTH)}</sup> (weekly ×${fmt(lang, MISSION_WEEKLY_REWARD_MULT)} the daily reward), so expected quest iron if you clear everything is ~${fmt(lang, simByLevel(1).expectedGoldPerDay, 0)} iron/day at level 1, ~${fmt(lang, simByLevel(10).expectedGoldPerDay, 0)} at level 10 and ~${fmt(lang, simByLevel(26).expectedGoldPerDay, 0)} at level 26, plus expected gold/day ~${fmt(lang, simByLevel(1).expectedRealGoldPerDay, 1)} / ~${fmt(lang, simByLevel(10).expectedRealGoldPerDay, 1)} / ~${fmt(lang, simByLevel(26).expectedRealGoldPerDay, 1)} from the hard quests only — always a small fraction of what loot and production already generate, so quests never dominate the economy.`,
      `<b>La dificultad escala con tu fortaleza.</b> Al empezar cada periodo, las metas y recompensas se fijan con una foto de tu refugio: <b>fortaleza S = 1 + ${fmt(lang, MISSION_STRENGTH.perLevel)}×(nivel de jugador−1) + ${fmt(lang, MISSION_STRENGTH.perOrc)}×máx(0, orcos−6) + ${fmt(lang, MISSION_STRENGTH.perRoom)}×máx(0, salas−4)</b>. Nivel 1 con 6 orcos y 4 salas es S = 1; nivel 10 con 24 orcos y 12 salas es S ≈ ${fmt(lang, simByLevel(10).strength, 1)}; nivel 26 con 61 orcos y 19 salas es S ≈ ${fmt(lang, simByLevel(26).strength, 1)}. Subir de nivel a mitad de periodo no cambia las misiones en curso: el siguiente periodo sale más duro. Las metas de producción crecen como S<sup>1,42</sup> porque la capacidad de producción crece mucho más rápido que el nivel (la comida pasa de ~2/min al inicio a ~30/min en partida avanzada); las metas de acción (enemigos, élites, jefes, entrenar, reclutar) crecen suave con S porque su ritmo lo marcan los incidentes y las sesiones. La recompensa crece como S<sup>${fmt(lang, MISSION_REWARD_GROWTH)}</sup> (la semanal, ×${fmt(lang, MISSION_WEEKLY_REWARD_MULT)} la diaria), así el hierro esperado si completas todo es ~${fmt(lang, simByLevel(1).expectedGoldPerDay, 0)} hierro/día en nivel 1, ~${fmt(lang, simByLevel(10).expectedGoldPerDay, 0)} en nivel 10 y ~${fmt(lang, simByLevel(26).expectedGoldPerDay, 0)} en nivel 26, más oro/día esperado ~${fmt(lang, simByLevel(1).expectedRealGoldPerDay, 1)} / ~${fmt(lang, simByLevel(10).expectedRealGoldPerDay, 1)} / ~${fmt(lang, simByLevel(26).expectedRealGoldPerDay, 1)} solo de las misiones difíciles: siempre una fracción pequeña de lo que ya generan el botín y la producción, para que las misiones no dominen la economía.`)),
    p(T(lang,
      `<b>Variety:</b> ${MISSION_POOL.length} quest types — produce food, water, energy, minerals or iron; earn iron (production + market + loot; quest rewards themselves do not count, so claiming never feeds the next quest); sell at the market; defeat foes, LV2 elites or LV3 bosses; finish training/study sessions; recruit radio candidates; build; upgrade; equip items; and heal health on your orcs. The same type never repeats inside one daily or weekly set, and only completable types are offered: no radio or no dormitory capacity means no recruit quest, no possible LV3 bosses means no boss quest, no free rock or dig level means no build quest, no infirmary means no heal quest. Build/upgrade/recruit targets are also capped by the free rock, possible upgrades and capacity you actually have.`,
      `<b>Variedad:</b> ${MISSION_POOL.length} tipos de misión: producir comida, agua, energía, minerales o hierro; ganar hierro (producción + mercado + botín; las recompensas de misiones no cuentan, así reclamar nunca alimenta la siguiente misión); vender en el mercado; derrotar enemigos, élites NV2 o jefes NV3; terminar entrenamientos o estudios; reclutar candidatos de la radio; construir; mejorar; equipar ítems; y curar vida a tus orcos. Nunca se repite el mismo tipo dentro del mismo set diario o semanal, y solo salen tipos completables: sin radio o sin cupo no hay misión de reclutar, sin jefes NV3 posibles no hay misión de jefe, sin roca libre o nivel para excavar no hay construir, sin enfermería no hay curar. Las metas de construir/mejorar/reclutar además se topan por la roca libre, las mejoras posibles y el cupo que tengas de verdad.`)),
    `<h3>${T(lang, "Simulation: how long the sets take with normal production", "Simulación: cuánto tardan los sets con producción normal")}</h3>`,
    p(T(lang,
      `All quests in a set progress <b>in parallel</b>, so a set takes as long as its slowest quest. Hours are active-equivalent hours (offline production counts: 3 h away at 50% = 1.5 equivalent hours). ${archByLevel(1).desc.en} ${archByLevel(10).desc.en} ${archByLevel(26).desc.en}`,
      `Todas las misiones de un set avanzan <b>en paralelo</b>, así que el set tarda lo que su misión más lenta. Las horas son equivalentes de juego activo (la producción offline cuenta: 3 h fuera al 50% = 1,5 horas equivalentes). ${archByLevel(1).desc.es} ${archByLevel(10).desc.es} ${archByLevel(26).desc.es}`)),
    table(
      [T(lang, "Player", "Jugador"), T(lang, "Strength S", "Fortaleza S"),
       T(lang, `Daily set (${MISSION_DAILY_COUNT})`, `Set diario (${MISSION_DAILY_COUNT})`),
       T(lang, `Weekly set (${MISSION_WEEKLY_COUNT})`, `Set semanal (${MISSION_WEEKLY_COUNT})`),
       T(lang, "Expected iron/day if cleared", "Hierro/día esperado si completas todo")],
      missionSimRows),
    p(T(lang,
      `So a new player clears the daily set in about an hour of normal play and the weekly in a couple of days as production grows; a level 26 player needs a real chunk of the day (~${fmt(lang, simByLevel(26).dailySetHours, 1)} equivalent hours) for the dailies and several days (~${fmt(lang, simByLevel(26).weeklySetHours, 1)} equivalent hours, about 2 h/day) for the weeklies. Boss quests carry variance: at level 26 a LV3 boss appears in ~18% of incidents, so 2 bosses today is ~1.1 h expected but can take longer on an unlucky day.`,
      `Así, un jugador nuevo completa el set diario en ~1 hora de juego normal y el semanal en un par de días según crece su producción; un jugador nivel 26 necesita una parte real del día (~${fmt(lang, simByLevel(26).dailySetHours, 1)} horas equivalentes) para las diarias y varios días (~${fmt(lang, simByLevel(26).weeklySetHours, 1)} horas equivalentes, unas 2 h/día) para las semanales. Las misiones de jefe tienen varianza: en nivel 26 un jefe NV3 sale en ~18% de los incidentes, así que 2 jefes hoy son ~1,1 h esperadas pero un día con mala suerte puede tardar más.`)),
    `<h3>${T(lang, "Every quest type: target · estimated time · reward by player level", "Cada tipo de misión: meta · tiempo estimado · recompensa por nivel de jugador")}</h3>`,
    p(T(lang,
      `The quest name shows the level 26 daily target as an example. “Not yet” means that type cannot appear at that stage (not completable yet).`,
      `El nombre de la misión muestra como ejemplo la meta diaria de nivel 26. «Aún no» significa que ese tipo no puede salir en esa etapa (todavía no es completable).`)),
    table(
      [T(lang, "Quest (example: daily lv26)", "Misión (ejemplo: diaria nv26)"),
       T(lang, "Daily lv1", "Diaria nv1"), T(lang, "Daily lv10", "Diaria nv10"), T(lang, "Daily lv26", "Diaria nv26"),
       T(lang, "Weekly lv1", "Semanal nv1"), T(lang, "Weekly lv10", "Semanal nv10"), T(lang, "Weekly lv26", "Semanal nv26")],
      missionTypeRows),
    `<h3>${T(lang, "One-time objectives", "Objetivos únicos")}</h3>`,
    table([T(lang, "Objective", "Objetivo"), T(lang, "Target", "Meta"), T(lang, "Reward", "Recompensa")],
      OBJECTIVES.map((o) => [esc(objectiveText(lang, o.id)), fmt(lang, o.progress(newGame(0)).target, 0), `+${fmt(lang, o.reward, 0)} ${T(lang, "iron", "hierro")} + ${fmt(lang, objectiveGoldReward(o), 0)} ${T(lang, "gold", "oro")}`])),
  ].join(""));


  // ------------------------------------------------- v0.242 excavar
  const deepSec = sec("deep", T(lang, "Digging down, clans & expeditions (v0.242)", "Excavar hacia abajo, clanes y expediciones (v0.242)"), [
    p(T(lang,
      `<b>Vertical view:</b> the shelter now plays in portrait and landscape. Scroll down to dig deeper: there are <b>10 floors (210 cells)</b> under each other, with the HUD and buttons always on screen. Existing saves keep every room and orc; the new floors start as rock.`,
      `<b>Vista vertical:</b> el refugio se juega en vertical y en horizontal. Desliza hacia abajo para excavar más hondo: hay <b>10 pisos (210 celdas)</b> uno bajo otro, con el HUD y los botones siempre visibles. Las partidas existentes conservan salas y orcos; los pisos nuevos empiezan como roca.`)),
    p(T(lang,
      `<b>Digging takes time:</b> building a room is no longer instant. Pick 1-4 orcs to dig (you see them pickaxing with a progress bar); speed depends on how many dig and their STR/efficiency, health, fatigue and sleepiness. The iron cost is the same as before. You can <b>speed it up with gold</b> (burned in the Bank, 1-10 by remaining work) or <b>cancel for half the iron back</b>. Digging advances offline within the usual 3-hour cap, and the diggers stay as workers in the finished room.`,
      `<b>Excavar lleva tiempo:</b> construir una sala ya no es instantáneo. Elige 1-4 orcos para excavar (se les ve picando con barra de progreso); la velocidad depende de cuántos pican y su FUE/eficiencia, vida, cansancio y sueño. El coste en hierro es el de antes. Puedes <b>acelerarlo con oro</b> (quemado en el Banco, 1-10 según lo que falte) o <b>cancelar recuperando la mitad del hierro</b>. La excavación avanza offline dentro del tope de 3 horas, y los excavadores se quedan trabajando en la sala terminada.`)),
    p(T(lang,
      `<b>Deep floors:</b> a Mine digs <b>+75% minerals per floor</b> below the first, but enemies scale stronger (+45% per open floor). The first room dug on a new floor wakes its <b>floor boss</b>: defeat the guardian (neighbors can help) before building anything else there; the pending room is built the moment it falls.`,
      `<b>Pisos profundos:</b> una Mina extrae <b>+75% de minerales por piso</b> bajo el primero, pero los enemigos escalan más fuerte (+45% por piso abierto). La primera sala excavada en un piso nuevo despierta a su <b>jefe de piso</b>: derrota al guardián (los vecinos pueden ayudar) antes de construir nada más ahí; la sala pendiente se construye al caer.`)),
    p(T(lang,
      `<b>Lounge & sleep:</b> orcs on break walk to the <b>Lounge</b> if there is room, sit, chat and recover fatigue/happiness faster by level, then walk back to their post (if it is gone or full, they stay unassigned). Orcs also get <b>sleepy</b> while working: at very high sleepiness they leave their post and sleep in the Dormitory (Zzz, sleep bar on their card), working slower before that; waking them by tapping costs -8 happiness, like interrupting a break.`,
      `<b>Sala de estar y sueño:</b> los orcos de break caminan a la <b>Sala de estar</b> si hay sitio, se sientan, dialogan y recuperan cansancio/felicidad más rápido según el nivel, y vuelven caminando a su puesto (si ya no está o está lleno, quedan sin trabajo). Los orcos también acumulan <b>sueño</b> trabajando: con sueño muy alto dejan su puesto y duermen en el Dormitorio (Zzz y barra de sueño en su ficha), rindiendo menos antes de irse; despertarlos tocándolos cuesta -8 de felicidad, como interrumpir el break.`)),
    p(T(lang,
      `<b>New rooms:</b> Watchtower (earlier invasion warning, lookouts attack from above), Armory (craft gear with iron+minerals), Greenhouse (food, uses water), Laboratory (+20% production potion), Treasury (slow gold interest, goblin-theft protection), Nursery (a pup with inherited stats, once a day), Temple (blessing for burned gold), Prison (capture enemies: convert or sell) and Brewery (happiness, shorter breaks). All level 1-5; level 5 costs iron+gold burned in the Bank, like the rest.`,
      `<b>Salas nuevas:</b> Torre de guardia (aviso de invasión antes, vigías que atacan desde arriba), Armería (fabrica equipo con hierro+minerales), Invernadero (comida, consume agua), Laboratorio (poción +20% producción), Tesorería (interés lento del oro, protección anti-robo goblin), Guardería (cría con stats heredados, 1 al día), Templo (bendición por oro quemado), Prisión (captura enemigos: convertir o vender) y Cervecería (felicidad, breaks más cortos). Todas nivel 1-5; el nivel 5 cuesta hierro+oro quemado en el Banco, como las demás.`)),
    p(T(lang,
      `<b>Trade & clans (CLAN button):</b> list gear/consumables for gold and buy from other wallets; the server settles each listing exactly once (no double-spend) and the <b>10% commission is burned in the Bank</b>. Create or join a clan: members are visible, allied defense adds +1% defender damage per extra member (cap +20%), and the weekly clan quest (50 enemies defeated together) pays 500 iron to each member.`,
      `<b>Comercio y clanes (botón CLAN):</b> publica equipo/consumibles por oro y compra a otras wallets; el servidor liquida cada anuncio una sola vez (sin doble gasto) y la <b>comisión del 10% se quema en el Banco</b>. Crea o únete a un clan: los miembros son visibles, la defensa aliada suma +1% de daño defensor por miembro extra (tope +20%) y la misión semanal de clan (50 enemigos entre todos) paga 500 de hierro a cada miembro.`)),
    p(T(lang,
      `<b>Expeditions:</b> send 1-4 orcs out for loot (30 min / 2 h / 6 h tiers). Rewards scale with level, gear and LCK; the deeper tier risks injuries. They return on their own, tired, ready to reassign.`,
      `<b>Expediciones:</b> manda 1-4 orcos fuera por botín (niveles de 30 min / 2 h / 6 h). La recompensa escala con nivel, equipo y SUE; el nivel más hondo arriesga heridos. Vuelven solos, cansados, listos para reasignar.`)),
  ].join(""));

  // ----------------------------------------------------------- offline
  const offlineSec = sec("offline", T(lang, "Offline production", "Producción sin conexión"), [
    p(T(lang,
      `While you are away the shelter keeps producing at <b>${fmt(lang, OFFLINE_RATE * 100, 0)}% for up to ${fmt(lang, OFFLINE_CAP_MIN / 60, 0)} hours</b>, respecting storage caps — and since 2026-12-21 it is <b>limited by supplies, simulated in stretches</b>: the Forge stops when the minerals run out (no more forging iron for 3 hours on 0.02 minerals), the Kitchen drops to half rate when the water runs out, and rooms that use energy shut down when energy hits zero, exactly as online. The return summary tells you what stopped and at which minute. <b>Working orcs also gain XP offline at 50%</b> (${fmt(lang, ORC_XP_PER_MIN * OFFLINE_RATE)} XP/min inside the cap; no room, dormitory or unpowered room still means 0 XP), and hunger, thirst, health and happiness are simulated as online. Excess over storage converts to iron at ${fmt(lang, OVERFLOW_GOLD_RATE * 100, 0)}% of the base market price instead of being wasted.`,
      `Mientras no estás, el refugio sigue produciendo al <b>${fmt(lang, OFFLINE_RATE * 100, 0)}% hasta ${fmt(lang, OFFLINE_CAP_MIN / 60, 0)} horas</b>, respetando los topes de almacenamiento; y desde el 2026-12-21 está <b>limitado por los insumos, simulado por tramos</b>: la Forja para al quedarse sin minerales (nada de forjar hierro 3 horas con 0,02 minerales), la Cocina baja a la mitad al quedarse sin agua y las salas que consumen energía se apagan cuando la energía llega a cero, igual que en línea. El resumen de vuelta te dice qué se paró y en qué minuto. <b>Los orcos que trabajan también ganan XP offline al 50%</b> (${fmt(lang, ORC_XP_PER_MIN * OFFLINE_RATE)} XP/min dentro del tope; sin sala, en dormitorio o en sala sin energía sigue siendo 0 XP), y el hambre, la sed, la salud y la felicidad se simulan como en línea. El excedente sobre el almacén se convierte en hierro al ${fmt(lang, OVERFLOW_GOLD_RATE * 100, 0)}% del precio base de mercado en vez de perderse.`)),
    p(T(lang,
      `Return after more than ${fmt(lang, OFFLINE_CAP_MIN / 60, 0)} hours and production still stops at the ${fmt(lang, OFFLINE_CAP_MIN / 60, 0)}-hour mark — the orcs slept, and since v0.183 <b>they return to their previous posts on their own</b> when you come back (no 64 manual assignments). A summary on return shows exactly what was gained, the XP earned and any level-ups. Paid training/library sessions still finish in real time and their roll is applied on return (even after the ${fmt(lang, OFFLINE_CAP_MIN / 60, 0)}-hour cap). Radio candidates keep expiring while you are away, and an invasion in progress when you left is gone when you return (no loot, no theft). Short absences under 2 minutes apply no offline gains.`,
      `Si vuelves tras más de ${fmt(lang, OFFLINE_CAP_MIN / 60, 0)} horas, la producción igual se corta a las ${fmt(lang, OFFLINE_CAP_MIN / 60, 0)} horas y los orcos durmieron; desde la v0.183 <b>vuelven solos a sus puestos anteriores</b> al regresar (sin 64 asignaciones manuales). Un resumen al volver muestra exactamente lo ganado, la XP obtenida y las subidas de nivel. Las sesiones pagadas de entrenamiento/biblioteca terminan en tiempo real y su tirada se aplica al volver (incluso tras el tope de ${fmt(lang, OFFLINE_CAP_MIN / 60, 0)} horas). Los candidatos de radio siguen venciendo sin ti, y una invasión en curso al salir ya no está al volver (sin botín ni robo). Las ausencias cortas de menos de 2 minutos no aplican ganancias offline.`)),
    p(T(lang,
      `Practical tip: before leaving for hours, stock the inputs — minerals for the Forge, water for a lv3+ Kitchen, energy headroom — because offline production now stops when they run out, and make sure storage has room (overflow only converts at ${fmt(lang, OVERFLOW_GOLD_RATE * 100, 0)}% of base price). If you will be away more than ${fmt(lang, OFFLINE_CAP_MIN / 60, 0)} hours, production still caps at 3 hours, but the tribe returns to its posts on its own.`,
      `Consejo práctico: antes de irte por horas, deja insumos en reserva —minerales para la Forja, agua para una Cocina nv3+, margen de energía— porque la producción offline ahora para cuando se acaban, y asegúrate de que haya espacio en el almacenamiento (el excedente solo se convierte al ${fmt(lang, OVERFLOW_GOLD_RATE * 100, 0)}% del precio base). Si estarás fuera más de ${fmt(lang, OFFLINE_CAP_MIN / 60, 0)} horas, la producción igual se corta a las 3 horas, pero la tribu vuelve sola a sus puestos.`)),
  ].join(""));

  // -------------------------------------------------------- estrategia
  const strategySec = sec("strategy", T(lang, "Strategy tips", "Consejos de estrategia"), [
    ul([
      T(lang, "<b>Food and water first, always.</b> Each orc costs 0.6/min combined. Never accept a candidate if it pushes food or water negative — build capacity and production first, recruit second.",
        "<b>Comida y agua primero, siempre.</b> Cada orco cuesta 0,6/min combinados. Nunca aceptes un candidato si pone la comida o el agua en negativo: primero capacidad y producción, después reclutar."),
      T(lang, "<b>Specialize.</b> A stat-8 orc in the right room beats two stat-3 orcs. Check candidate stats before accepting; reject bad rolls — the radio will bring more.",
        "<b>Especializa.</b> Un orco con stat 8 en la sala correcta supera a dos con stat 3. Revisa los stats del candidato antes de aceptar; rechaza las tiradas malas: la radio traerá más."),
      T(lang, "<b>Upgrade vs build:</b> upgrading multiplies one room by 1.4 and raises its energy use; building adds a new room but makes every future room 12% dearer. Early, cheap new rooms (Farm, Workshop) win; later, upgrading your best-staffed rooms wins.",
        "<b>Mejorar vs construir:</b> mejorar multiplica una sala por 1,4 y sube su consumo de energía; construir añade una sala nueva pero encarece todas las futuras un 12%. Al inicio ganan las salas nuevas baratas (Granja, Taller); después, mejorar tus salas con mejor personal."),
      T(lang, "<b>Watch energy before upgrading.</b> A lv5 Forge with 4 orcs uses 3.5 energy/min by itself. Pair every big upgrade with Generator capacity, or empty rooms you are not using — empty rooms are free.",
        "<b>Vigila la energía antes de mejorar.</b> Una Forja nv5 con 4 orcos consume 3,5 de energía/min ella sola. Acompaña cada mejora grande con capacidad de Generador, o vacía las salas que no uses: las salas vacías son gratis."),
      T(lang, "<b>Mine → sell → Forge.</b> Minerals sold at a good hour often beat feeding them to a low-level Forge. Run the Forge only when mineral stock is high or the market price is low.",
        "<b>Mina → vender → Forja.</b> Los minerales vendidos en buena hora suelen superar a quemarlos en una Forja de nivel bajo. Enciende la Forja solo con mucho mineral acumulado o precio de mercado bajo."),
      T(lang, "<b>Kitchen lv3+ drinks.</b> Before upgrading the Kitchen past lv2, secure water surplus: at lv5 with 4 cooks it drinks 6 water/min on top of the tribe's thirst.",
        "<b>La Cocina nv3+ bebe.</b> Antes de subir la Cocina de nv2, asegura excedente de agua: a nv5 con 4 cocineros bebe 6 de agua/min además de la sed de la tribu."),
      T(lang, "<b>Train your stars.</b> Each session is exactly +1 in a random eligible skill, priced by skill value and faster/cheaper in a high-level room (lv5: 30 min at 64% of the lv1 price) — but the level gate means the orc must out-level the skill first, so keep your stars working to unlock training. Training your best miner/forger pays back every minute they work; training a bench orc does not.",
        "<b>Entrena a tus estrellas.</b> Cada sesión es exactamente +1 en una habilidad elegible al azar, con precio según el valor de la habilidad y más rápida/barata en una sala de nivel alto (nv5: 30 min al 64% del precio de nv1); pero la puerta de nivel exige que el orco supere la habilidad en nivel, así que mantén a tus estrellas trabajando para desbloquear el entrenamiento. Entrenar a tu mejor minero/herrero se paga cada minuto que trabaja; entrenar a un orco de banca, no."),
      T(lang, "<b>Gear is cheap power.</b> +2 stat for 10–14 gold also upgrades the orc's attack type. Axe for your strongest, amulet for your smartest — and keep defenders healed.",
        "<b>El equipo es poder barato.</b> +2 de stat por 10–14 de oro y además mejora el tipo de ataque del orco. Hacha para el más fuerte, amuleto para el más listo, y defensores siempre curados."),
      T(lang, `<b>Claim everything, but produce.</b> Objectives and daily/weekly quests pay expected iron that scales with your strength (~${fmt(lang, missionSim[0]!.expectedGoldPerDay, 0)} iron/day at level 1 up to ~${fmt(lang, missionSim[2]!.expectedGoldPerDay, 0)}/day at level 26, plus a little gold from hard quests if you clear them all — see Quests), but production carries the economy: a Workshop with 2 orcs makes about 0.99 iron/min from the start. Check QUESTS before the 00:00 UTC reset.`,
        `<b>Reclama todo, pero produce.</b> Los objetivos y las misiones diarias/semanales pagan un hierro esperado que escala con tu fortaleza (~${fmt(lang, missionSim[0]!.expectedGoldPerDay, 0)} hierro/día en nivel 1 hasta ~${fmt(lang, missionSim[2]!.expectedGoldPerDay, 0)}/día en nivel 26, más un poco de oro de las misiones difíciles si las completas todas; ver Misiones), pero la producción manda en la economía: un Taller con 2 orcos hace unos 0,99 hierro/min desde el inicio. Revisa MISIONES antes del reinicio de las 00:00 UTC.`),
      T(lang, "<b>Demolish without fear.</b> 75% back means a misplaced room is a small tuition fee, not a disaster. Rebuild the layout as your strategy changes.",
        "<b>Demuele sin miedo.</b> Recuperar el 75% hace que una sala mal puesta sea una pequeña lección, no un desastre. Rehace la distribución cuando cambie tu estrategia."),
    ]),
  ].join(""));

  // --------------------------------------------------------------- FAQ
  const faqItems: [string, string][] = [
    [T(lang, "Why is a room dark and not producing?", "¿Por qué una sala está oscura y no produce?"),
     T(lang, "Either it has no orcs assigned (empty rooms switch their lights off and use no energy), or energy hit zero with a negative net rate and every energy-using room paused. Assign orcs and/or raise Generator output; production resumes by itself.",
        "O no tiene orcos asignados (las salas vacías apagan las luces y no consumen energía), o la energía llegó a cero con tasa neta negativa y toda sala que consume energía se pausó. Asigna orcos y/o sube la producción del Generador; la producción se reanuda sola.")],
    [T(lang, "Why does my Forge produce 0 iron?", "¿Por qué mi Forja produce 0 de hierro?"),
     T(lang, "The Forge needs a built Mine and a stock of minerals. Without a mine, or with minerals at zero, it produces nothing (the room panel says which). Build a Mine, assign miners, and keep minerals in stock.",
        "La Forja necesita una Mina construida y reservas de minerales. Sin mina, o con minerales a cero, no produce nada (el panel de la sala dice cuál es el caso). Construye una Mina, asigna mineros y mantén minerales en reserva.")],
    [T(lang, "Why is my Kitchen only producing half?", "¿Por qué mi Cocina produce solo la mitad?"),
     T(lang, "From level 3 the Kitchen drinks water per cook. If water is at zero it produces at half rate. Add Distillery workers, upgrade the Distillery, or move a cook out until water recovers.",
        "Desde el nivel 3 la Cocina bebe agua por cocinero. Si el agua está a cero produce a la mitad. Añade trabajadores a la Destilería, mejórala o saca un cocinero hasta que el agua se recupere.")],
    [T(lang, "How do I get more orcs?", "¿Cómo consigo más orcos?"),
     T(lang, "Build a Radio, assign high-CHA orcs, and accept candidates from the Radio panel within 6 hours. You also need free capacity: build or upgrade Dormitories (+4 per level).",
        "Construye una Radio, asigna orcos con CAR alto y acepta candidatos desde el panel de la Radio dentro de las 6 horas. También necesitas cupo libre: construye o mejora Dormitorios (+4 por nivel).")],
    [T(lang, "A candidate expired / I cannot accept one. Why?", "Un candidato venció / no puedo aceptar uno. ¿Por qué?"),
     T(lang, "Candidates wait 6 real hours, including offline time, then leave. If your tribe is at capacity, accepting is blocked but the candidate keeps waiting until the deadline — build a Dormitory quickly or let them go.",
        "Los candidatos esperan 6 horas reales, incluido el tiempo sin conexión, y luego se van. Si tu tribu está al cupo, aceptar está bloqueado pero el candidato sigue esperando hasta el plazo: construye un Dormitorio rápido o déjalo ir.")],
    [T(lang, "Why can't I move or banish an orc?", "¿Por qué no puedo mover ni desterrar un orco?"),
     T(lang, "It is locked in a paid training/library hour. Wait for the countdown to finish; then it is free. The same lock protects its room from demolition.",
        "Está bloqueado en una hora pagada de entrenamiento/biblioteca. Espera a que acabe la cuenta atrás; luego queda libre. El mismo bloqueo protege su sala de la demolición.")],
    [T(lang, "What happens if I demolish a room?", "¿Qué pasa si demuelo una sala?"),
     T(lang, "You recover 75% of all iron invested in it (build + upgrades), its orcs become unassigned and the cell returns to rock you can dig again. Warnings appear first if it is your only source of something or capacity/storage would drop too far.",
        "Recuperas el 75% de todo el hierro invertido en ella (construcción + mejoras), sus orcos quedan sin asignar y la celda vuelve a roca excavable. Antes aparecen avisos si es tu única fuente de algo o si el cupo/almacenamiento bajaría demasiado.")],
    [T(lang, "Why did all my orcs stop working while I was away?", "¿Por qué todos mis orcos dejaron de trabajar mientras no estaba?"),
     T(lang, "Offline production caps at 3 hours at 50% and is limited by supplies: the Forge stops without minerals, the Kitchen halves without water, rooms shut down without energy — and working orcs gain XP at 50% meanwhile. If you return after more than 3 hours, the orcs went to sleep and wake unassigned. Reassign them room by room; the return summary shows what was produced, what stopped and the XP earned.",
        "La producción offline tiene tope de 3 horas al 50% y está limitada por los insumos: la Forja para sin minerales, la Cocina baja a la mitad sin agua, las salas se apagan sin energía, y los orcos que trabajan ganan XP al 50% mientras tanto. Si vuelves tras más de 3 horas, los orcos durmieron pero vuelven solos a sus puestos anteriores; el resumen de vuelta muestra lo producido, lo que se paró y la XP ganada.")],
    [T(lang, "When do market prices change?", "¿Cuándo cambian los precios del mercado?"),
     T(lang, "Every hour, within ±35% of base. The arrow shows the trend versus last hour. Minerals are worth waiting for a green hour; food and water you urgently need are worth selling now.",
        "Cada hora, dentro de ±35% de la base. La flecha muestra la tendencia frente a la hora anterior. Los minerales vale la pena esperarlos a una hora verde; la comida y el agua urgentes vale la pena venderlas ya.")],
    [T(lang, "Can orcs die?", "¿Los orcos pueden morir?"),
     T(lang, `Enemy hits can down them: at ${fmt(lang, LOW_HEALTH_FRAC * 100, 0)}% health or less an orc runs to the Infirmary if one is available and returns at ${fmt(lang, RECOVER_HEALTH_FRAC * 100, 0)}%; with no Infirmary it keeps fighting and falls at 0, lying on the floor until you use a health potion on it (revives at ${fmt(lang, REVIVE_HEALTH_FRAC * 100, 0)}%, ${fmt(lang, REVIVE_GREATER_FRAC * 100, 0)}% with the greater potion). Hunger and thirst alone never down anyone: health floors at 1.`,
        `Los golpes de enemigo sí pueden tumbarlos: al ${fmt(lang, LOW_HEALTH_FRAC * 100, 0)}% de vida o menos un orco corre a la Enfermería si hay una disponible y vuelve al ${fmt(lang, RECOVER_HEALTH_FRAC * 100, 0)}%; sin Enfermería sigue peleando y cae al llegar a 0, quedando tirado en el piso hasta que uses una poción de vida en él (revive al ${fmt(lang, REVIVE_HEALTH_FRAC * 100, 0)}%, ${fmt(lang, REVIVE_GREATER_FRAC * 100, 0)}% con la poción mayor). El hambre y la sed solos nunca tumban a nadie: la salud tiene mínimo 1.`)],
    [T(lang, "Where is my save? What if I clear my browser?", "¿Dónde está mi partida? ¿Y si limpio el navegador?"),
     T(lang, "On the web version your saves and settings are stored in this browser's local storage on this device, <b>one save per wallet</b> (since 2026-12-21): connecting another wallet loads that wallet's own game, never yours, and your previous save linked itself to your wallet without losing anything. Clearing site data deletes the saves; a different browser or device starts fresh. There is no reset button in the game: a save cannot be deleted from the interface.",
        "En la versión web tus partidas y ajustes se guardan en el almacenamiento local de este navegador en este dispositivo, <b>una partida por wallet</b> (desde el 2026-12-21): conectar otra wallet carga la partida de esa wallet, nunca la tuya, y tu partida anterior se vinculó sola a tu wallet sin perder nada. Borrar los datos del sitio elimina las partidas; otro navegador o dispositivo empieza de cero. No hay botón de reinicio en el juego: una partida no se puede borrar desde la interfaz.")],
    [T(lang, "How do I pause, change language or mute?", "¿Cómo pauso, cambio el idioma o silencio?"),
     T(lang, "The gear at the top right opens Settings: pause/resume, music/sound/ambience volumes, master mute, English/Español, this guide. Your language choice also applies here in /docs. The cave music is an 8-bar chiptune loop with cavern echo (tense minor-key version during invasions), ambience stays under it, and combat hits sound by weapon: axe, magic, kick, shout and fist, plus deeper enemy hits.",
        "El engranaje arriba a la derecha abre Configuración: pausa/reanudar, volúmenes de música/sonidos/ambiente, silencio general, English/Español, esta guía. Tu elección de idioma también se aplica aquí en /docs. La música de cueva es un bucle chiptune de 8 compases con eco de caverna (versión tensa en menor durante invasiones), el ambiente queda por debajo, y los golpes de combate suenan según el equipo: hacha, magia, patada, grito y puño, más los golpes graves del enemigo.")],
    [T(lang, "How do I hide the top bar? Why is my iron/gold red?", "¿Cómo oculto la barra superior? ¿Por qué mi hierro/oro está en rojo?"),
     T(lang, "Tap the <b>eye button</b> at the top right: the whole top bar hides and only compact chips stay in a corner — <b>iron with its +/min</b>, <b>gold</b> and <b>health (%)</b> — so the board gains almost all the height; tap the eye again to bring the full bar back. The choice is saved. Iron shows in <b>red</b> when your net iron generation is almost nothing — <b>under 0.25/min</b>; gold only turns red when lv5 rooms consume it and the balance hits zero (half rate) (less than 15/hour; lowered on 2026-12-21 from 1/min, when it was red for most of the early game) — and in <b>green</b> at 0.25/min or more. On small screens the full bar shows only icon and amount per resource; <b>long-press</b> any resource for its generated/consumed/net per minute and per hour (the card closes after 10 seconds or when you tap anything else).",
        "Toca el <b>botón de ojo</b> arriba a la derecha: se oculta toda la barra superior y quedan solo chips compactos en una esquina —el <b>hierro con su +/min</b>, el <b>oro</b> y la <b>vida (%)</b>— y el tablero gana casi todo el alto; toca el ojo de nuevo para que vuelva la barra completa. La elección se guarda. El hierro se muestra en <b>rojo</b> cuando tu generación neta de hierro es casi nada —<b>menos de 0,25/min</b>; el oro solo se pone en rojo si las salas nv5 lo consumen y el saldo llega a cero (mitad de rendimiento) (menos de 15/hora; bajado el 2026-12-21 desde 1/min, cuando estaba rojo casi toda la partida temprana)— y en <b>verde</b> con 0,25/min o más. En pantallas pequeñas la barra completa muestra solo el icono y la cantidad de cada recurso; <b>deja presionado</b> cualquier recurso para ver su generado/consumido/neto por minuto y por hora (la tarjeta se cierra a los 10 segundos o al tocar cualquier otra cosa).")],
    [T(lang, "Why does every room look different now?", "¿Por qué cada sala se ve distinta ahora?"),
     T(lang, "Every room type has its own <b>complete detailed pixel-art background</b> (13 backgrounds, side cross-section, warm torch/forge light against indigo shadows): Kitchen with stove and pots, Distillery with glowing stills, Generator with coils, Dormitory with bunk beds, Mine with tunnel and cart, glowing Forge, Workshop bench, Radio console, glowing Mushroom Farm, Training weights, Library shelves, Infirmary beds and Storage crates; unexcavated rock has its own too. The animated orcs work on top over the open floor. Since 2026-12-21 the full scene is drawn <b>uncropped and unsmoothed</b> (sharp pixel art, no side cropping on wide screens) over a darkened, blurred backdrop of the same image. Empty rooms go dark over the same background and ruined rooms show rubble and cracks until rebuilt. Each background weighs about 38 KB and only the ones for rooms you own are downloaded.",
        "Cada tipo de sala tiene su <b>fondo completo en pixel art detallado</b> (25 fondos, corte transversal lateral, luz cálida de antorcha/forja contra sombras índigo): Cocina con fogón y ollas, Alquimia con alambiques brillantes, Generador con bobinas, Dormitorio con literas, Mina con túnel y vagoneta, Forja incandescente, banco del Taller, consola de Radio, Granja de hongos luminosos, pesas de Entrenamiento, estanterías de Biblioteca, camas de Enfermería y cajas del Almacén; la roca sin excavar también tiene el suyo. Los orcos animados trabajan encima sobre el suelo libre. Desde el 2026-12-21 la escena completa se dibuja <b>sin recorte y sin suavizado</b> (pixel art nítido, sin recorte de laterales en pantallas anchas) sobre un telón oscurecido y difuminado de la misma imagen. Las salas vacías se apagan sobre el mismo fondo y las arruinadas muestran escombros y grietas hasta reconstruirlas. Cada fondo pesa unos 38 KB y solo se descargan los de las salas que tienes.")],
    [T(lang, "What is the number on the NEWS button? How long do announcements last?", "¿Qué es el número en el botón ANUNCIOS? ¿Cuánto duran los anuncios?"),
     T(lang, "It is how many <b>new announcements you have not read yet</b>. Opening NEWS marks them all read and the badge disappears. Each announcement is short (3–4 lines with the essentials) and stays for <b>24 hours</b> from its date and time, then disappears from the list on its own — NEWS is for recent updates, not a permanent archive.",
        "Es la cantidad de <b>anuncios nuevos que aún no has leído</b>. Al abrir ANUNCIOS se marcan todos como leídos y la insignia desaparece. Cada anuncio es corto (3-4 líneas con lo esencial) y se queda <b>24 horas</b> desde su fecha y hora y luego desaparece solo de la lista: ANUNCIOS es para novedades recientes, no un archivo permanente.")],
    [T(lang, "Why is my orc not leveling up?", "¿Por qué mi orco no sube de nivel?"),
     T(lang, `Orcs gain XP <b>only while working</b>: ${fmt(lang, ORC_XP_PER_MIN, 0)} XP/min in a powered work room. Training/studying gives only <b>0.5 XP/min</b> (a full session is 15–30 XP, ten times less than working). An orc with no room assigned, in a room without energy, on a break, or resting in the Dormitory gains <b>0 XP</b> — assign it to a working room to level it up.`,
        `Los orcos ganan XP <b>solo trabajando</b>: ${fmt(lang, ORC_XP_PER_MIN, 0)} XP/min en una sala de trabajo con energía. Entrenar/estudiar solo da <b>0,5 XP/min</b> (una sesión completa son 15-30 XP, diez veces menos que trabajar). Un orco sin sala asignada, en una sala sin energía, de break o descansando en el Dormitorio gana <b>0 XP</b>: asígnalo a una sala de trabajo para que suba de nivel.`)],
  ];
  const walletSec = sec("wallet", T(lang, "Browser wallet — connect to play (Base Sepolia testnet)", "Wallet del navegador: conecta para jugar (Base Sepolia, testnet)"), [
    p(T(lang,
      "Since <b>v0.146</b> Ghorzun has <b>no email login and no user limit</b>: your identity is your <b>browser extension wallet</b> (MetaMask, Rabby, Trust…), connected directly through the standard <b>EIP-1193</b> provider with <b>EIP-6963</b> discovery when several wallets are installed — <b>no WalletConnect and no third-party server</b> to connect or sign. <b>Playing requires a connected wallet</b>: tap CONNECT WALLET, pick your wallet if there are several, and sign the free login message it shows you (it moves no funds and costs no gas). The session lasts up to 7 days and is only restored while that account stays authorized in your extension.",
      "Desde la <b>v0.146</b> Ghorzun no tiene <b>login por correo ni límite de usuarios</b>: tu identidad es la <b>wallet de extensión de tu navegador</b> (MetaMask, Rabby, Trust…), conectada directamente por el proveedor estándar <b>EIP-1193</b> con descubrimiento <b>EIP-6963</b> si hay varias wallets instaladas: <b>sin WalletConnect y sin servidor de terceros</b> para conectar ni firmar. <b>Jugar exige wallet conectada</b>: toca CONECTAR WALLET, elige tu wallet si hay varias y firma el mensaje gratuito de acceso que te muestra (no mueve fondos ni cuesta gas). La sesión dura hasta 7 días y solo se restaura mientras esa cuenta siga autorizada en tu extensión.")),
    ul([
      T(lang, "<b>Your save, gold balance and referrals belong to your wallet address</b> (one save per wallet). If you played before with the email account, connecting your wallet in the same browser <b>adopts your current game</b> and migrates your gold balance, purchases and referral record to the wallet — nothing is lost, the migration happens once, and the server first verifies the previous session token stored in your browser so nobody else can claim your old account.",
        "<b>Tu partida, tu saldo de oro y tus referidos pertenecen a la dirección de tu wallet</b> (una partida por wallet). Si jugabas antes con la cuenta de correo, conectar tu wallet en el mismo navegador <b>adopta tu partida actual</b> y migra tu saldo de oro, tus compras y tu registro de referidos a la wallet: no se pierde nada, la migración ocurre una sola vez y el servidor verifica antes el token de tu sesión anterior guardado en tu navegador, para que nadie más pueda reclamar tu cuenta vieja."),
      T(lang, "<b>Network:</b> the game uses <b>Base Sepolia (chainId 84532)</b>, a testnet. If your wallet is on another network you can still play, and the profile/bank offer a button to switch (or add) Base Sepolia; buying gold requires that network. The profile and settings show your shortened address, a copy button for the full address, the current network and DISCONNECT.",
        "<b>Red:</b> el juego usa <b>Base Sepolia (chainId 84532)</b>, una testnet. Si tu wallet está en otra red puedes jugar igual, y el perfil/el banco ofrecen un botón para cambiar a (o añadir) Base Sepolia; comprar oro exige esa red. El perfil y los ajustes muestran tu dirección abreviada, un botón para copiar la dirección completa, la red actual y DESCONECTAR."),
      T(lang, "<b>Account or network changes are detected:</b> switching account in the extension ends the session and returns to the connect screen (your save is kept, tied to its wallet); disconnecting clears the local session. Nobody can act as your wallet without its key: the game's own backend only accepts the signed session message, verified by recovering the signer address.",
        "<b>Los cambios de cuenta o red se detectan:</b> cambiar de cuenta en la extensión cierra la sesión y vuelve a la pantalla de conectar (tu partida se conserva, ligada a su wallet); desconectar limpia la sesión local. Nadie puede actuar como tu wallet sin su clave: el backend propio del juego solo acepta el mensaje de sesión firmado, verificado recuperando la dirección que firmó."),
      T(lang, "<b>On a phone without an extension</b> there is no wallet to connect to: open Ghorzun inside your wallet app's built-in browser (MetaMask, Trust…) and connect there. On desktop, install a wallet extension and reload.",
        "<b>En un móvil sin extensión</b> no hay wallet a la que conectar: abre Ghorzun dentro del navegador integrado de tu app de wallet (MetaMask, Trust…) y conecta ahí. En escritorio, instala una extensión de wallet y recarga."),
    ]),
  ].join(""));

  const rareNames = RARE_ITEM_IDS.map((id) => esc(shopName(lang, id))).join(", ");
  const referralsSec = sec("referrals", T(lang, "Invites & referrals", "Invitaciones y referidos"), [
    p(T(lang,
      `Every player has a unique <b>6-character invite code</b> (letters and numbers) and an invite link (<b>https://orc-shelter.vercel.app/?ref=CODE</b>) in the <b>INVITE</b> panel (bottom button, or from your profile), with copy buttons for both.`,
      `Cada jugador tiene un <b>código de invitación único de 6 caracteres</b> (letras y números) y un link de invitación (<b>https://orc-shelter.vercel.app/?ref=CODIGO</b>) en el panel <b>INVITAR</b> (botón inferior, o desde tu perfil), con botones para copiar ambos.`)),
    ul([
      T(lang, `<b>Welcome box:</b> whoever <b>registers a brand-new wallet</b> after arriving with your link (or code) gets a random box of <b>${fmt(lang, REFERRAL_WELCOME_GOLD_MIN, 0)}–${fmt(lang, REFERRAL_WELCOME_GOLD_MAX, 0)} iron coins</b> (rarely, 10% of boxes, plus 2–5 gold) plus <b>one rare item</b> — the shop gear (${rareNames}), each +2 to a stat. The box opening shows the exact amount. Once per wallet, never with your own code, and the code you joined with cannot be changed later. Since 2026-12-21 the box is <b>only for newly registered wallets</b> that set the code when registering (1-hour grace from registration): an older wallet pasting a code gets no box, so it cannot be farmed with alternate wallets — and each wallet plays its own save anyway.`,
        `<b>Caja de bienvenida:</b> quien <b>registra una wallet nueva</b> tras llegar con tu link (o código) recibe una caja aleatoria de <b>${fmt(lang, REFERRAL_WELCOME_GOLD_MIN, 0)} a ${fmt(lang, REFERRAL_WELCOME_GOLD_MAX, 0)} monedas de hierro</b> (rara vez, 10% de las cajas, más 2–5 de oro) y <b>un ítem raro</b>: el equipo de la tienda (${rareNames}), cada uno +2 a un stat. Desde v0.134 la caja se libera por tramos ligados a progreso real (20% al instante, +40% a las 24 h con 500 de hierro generado acreditado y el resto a las 72 h con 2.000), máximo 3 cajas de bienvenida por referidor y día, y el 5% acredita como máximo 2.000 de hierro generado por referido y día (máx. 100 de hierro/día por referido). La apertura de la caja muestra el monto exacto. Una sola vez por wallet, nunca con tu propio código, y el código con el que entraste no se puede cambiar después. Desde el 2026-12-21 la caja es <b>solo para wallets recién registradas</b> que fijan el código al registrarse (gracia de 1 hora desde el alta): una wallet vieja que pegue un código no cobra caja, así no se puede farmear con wallets alternas, y cada wallet juega además su propia partida.`),
      T(lang, `<b>You earn ${fmt(lang, REFERRAL_RATE * 100, 0)}%</b> of all the iron your referrals <b>generate</b>: forge/workshop production (including offline), market sales, one-time objective and daily/weekly quest rewards, and enemy loot. Refunds (demolition, training), the surprise box, welcome boxes and referral claims themselves do not count. The ${fmt(lang, REFERRAL_RATE * 100, 0)}% piles up as a claimable balance — it is not added automatically.`,
        `<b>Ganas el ${fmt(lang, REFERRAL_RATE * 100, 0)}%</b> de todo el hierro que <b>generen</b> tus referidos: producción de forja/taller (incluida la offline), ventas en el mercado, recompensas de objetivos únicos y misiones diarias/semanales, y botín de enemigos. No cuentan los reembolsos (demolición, entrenamiento), la caja sorpresa, las cajas de bienvenida ni los propios reclamos de referidos. El ${fmt(lang, REFERRAL_RATE * 100, 0)}% se acumula como saldo reclamable: no se suma solo.`),
      T(lang, "<b>Panel:</b> INVITE shows your code and link, the iron waiting to claim, and your referral list with each player's username or masked id (never their email, since 2026-12-21), their join date, the iron they have generated and what they have earned you. <b>CLAIM REFERRAL IRON</b> adds the whole balance to your iron (balances earned before v0.112 claim 1:1 as iron) and leaves it at zero; double-tapping cannot duplicate it. Fixed 2026-12-21: an earlier claim whose confirmation was lost used to block the new balance (the claimable amount stayed stuck and the button never completed); claiming now always moves the full balance, re-confirming old claims already applied to your game, and any failure shows its real detail in the panel.",
        "<b>Panel:</b> INVITAR muestra tu código y tu link, el hierro esperando reclamo y tu lista de referidos con el nombre de usuario o identificador enmascarado de cada jugador (nunca su correo, desde el 2026-12-21), su fecha de registro, el hierro que ha generado y lo que te ha generado a ti. <b>RECLAMAR HIERRO DE REFERIDOS</b> suma todo el saldo a tu hierro (los saldos ganados antes de la v0.112 se reclaman 1:1 en hierro) y lo deja en cero; el doble toque no lo duplica. Arreglado el 2026-12-21: un reclamo anterior cuya confirmación se perdió bloqueaba el saldo nuevo (el monto por reclamar quedaba fijo y el botón no completaba); ahora reclamar siempre mueve todo el saldo, re-confirmando reclamos viejos ya aplicados a tu partida, y cualquier fallo muestra su detalle real en el panel."),
      T(lang, "<b>Backend (real, shared between players):</b> a serverless function on the game's own Vercel deployment (<b>/api/referrals</b>). Storage lives in <b>Supabase</b> (tables for wallets/codes, referral links, claimable balance and claim log, row-level security on with no public policies, and one atomic SQL function per action so simultaneous requests — iron report plus opening the panel — can never overwrite each other or fail with a conflict). The tables and the <b>SUPABASE_SERVICE_ROLE_KEY</b> environment variable are already set up in Vercel (the service key lives only on the server, never in the game); the private Vercel Blob store (<b>ghorzun-referrals</b>) remains only as a fallback if Supabase is unreachable, with bounded retries so a write conflict never reaches your screen, and each wallet's old Blob record is imported into Supabase once, keeping its code and balances. The claim fix of 2026-12-21 works against the deployed SQL function as-is (the server confirms an old claim only when your game declares it already applied); re-pasting the updated <b>supabase-referrals.sql</b> is optional and makes the SQL function itself move the balance unconditionally. Your identity is only your wallet address, verified on the server from your signed session message — the server takes nothing about who you are from the request body (no email is accepted, stored or returned), and nobody can act as your wallet without its key.",
        "<b>Backend (real, compartido entre jugadores):</b> una función serverless en el propio despliegue de Vercel del juego (<b>/api/referrals</b>). El almacenamiento vive en <b>Supabase</b> (tablas de wallets/códigos, relaciones de referido, saldo reclamable y registro de reclamos, con RLS activado sin políticas públicas y una función SQL atómica por acción, así peticiones simultáneas — reporte de hierro + abrir el panel — nunca se pisan ni fallan por conflicto). Las tablas y la variable <b>SUPABASE_SERVICE_ROLE_KEY</b> ya están puestas en Vercel (la service key vive solo en el servidor, nunca en el juego); el almacén privado de Vercel Blob (<b>ghorzun-referrals</b>) queda solo como respaldo si Supabase no responde, con reintentos acotados para que un conflicto de escritura nunca llegue a tu pantalla, y el registro viejo de cada wallet se importa a Supabase una sola vez, conservando su código y saldos. El arreglo del reclamo del 2026-12-21 funciona con la función SQL ya desplegada (el servidor confirma un reclamo viejo solo cuando tu partida declara haberlo aplicado); volver a pegar el <b>supabase-referrals.sql</b> actualizado es opcional y hace que la propia función SQL mueva el saldo sin condiciones. Tu identidad es solo la dirección de tu wallet, verificada en el servidor desde tu mensaje de sesión firmado: el servidor no toma nada de quién eres del cuerpo de la petición (no se acepta, guarda ni devuelve ningún correo) y nadie puede actuar como tu wallet sin su clave."),
      T(lang, "<b>Anti-abuse limits, honestly:</b> one code per wallet, no self-referral, welcome box once and only for newly registered wallets, the joined-with code is immutable, claims are idempotent (unique claim id applied once), the first iron report only sets the baseline (the past is never credited), and credited generation is capped by elapsed time so a tampered client cannot mint referral iron out of thin air. Iron generation itself is reported by the game client (the simulation runs on your device), so treat the 5% as a friendly bonus system, not a bank.",
        "<b>Límites anti-abuso, con honestidad:</b> un código por cuenta, sin auto-referido, caja de bienvenida una sola vez y solo para cuentas recién creadas, el código de entrada es inmutable, los reclamos son idempotentes (id único aplicado una vez), el primer reporte de hierro solo fija la base (el pasado nunca se acredita) y la generación acreditada tiene tope por tiempo transcurrido, así que un cliente manipulado no puede acuñar hierro de referidos de la nada. La generación de hierro la reporta el cliente del juego (la simulación corre en tu dispositivo), así que trata el 5% como un bonus amistoso, no como un banco."),
    ]),
  ].join(""));


  // ------------------------------------------ comprar oro ETH Sepolia
  const goldCfg = GOLD_PURCHASE_CONFIG;
  const ethEq = (gold: number) => fmt(lang, gold * goldCfg.pricePerGoldEth, 3);
  const buyGoldSec = sec("buy-gold", T(lang, "Buy gold with ETH Sepolia (v0.173, testnet)", "Comprar oro con ETH Sepolia (v0.173, testnet)"), [
    p(T(lang,
      `<b>Bank live: one balance (v0.232).</b> Since v0.123 gold has its <b>Bank, separate from the item shop</b>, with <b>BUY / SELL / HISTORY</b> tabs: <b>tap the gold icon</b> in the top bar to open it. The <b>GhorzunBank</b> contract <a href="${goldCfg.explorerUrl}/address/${goldCfg.bankAddress}"><b>${goldCfg.bankAddress}</b></a> (block <b>${goldCfg.bankDeployBlock}</b>, spot <b>0.00509 ETH/gold</b>, pricing reserves inherited from V7) custodies <b>one single gold balance</b> per player: buying, selling, spending, earning and history all move that balance, with no in-game gold / wallet GGOLD split. Packages are <b>20 / 110 / 240 gold</b> at the exact floating quote read from the chain before signing, with the <b>big-package discount</b> (110 pays like 100, 240 like 200); the gold is <b>credited to your Bank balance</b> and the payment splits <b>60% liquidity / 30% treasury / 10% founder</b> (a valid referrer gets 5% from the treasury share; liquidity grows with every purchase). <b>Selling charges a 30% treasury fee and you receive 70%</b> of the gross quote capped by real backing, with the <b>gross / fee / net breakdown shown before confirming</b> (max 240 gold/day per player and 240/day global). <b>Claim your migration</b> in the BUY tab: the registered in-game gold (for the player wallet, <b>16 gold</b> registered in block <b>${goldCfg.bankMigrationRegisterBlock}</b>) is credited to your balance with claimMigration, once; any old GGOLD still in your wallet migrates there too, handed over and locked in the Bank 1:1, with no double right. The V7 economy stays legacy: new purchases, sales, spends and migration run on the Bank, and HISTORY still shows the legacy movements. The payment must be verified <b>within one hour</b>. Works on <b>${goldCfg.networkName} testnet</b> (chainId ${goldCfg.chainId}): faucet ETH with no real value, paid from your <b>browser extension wallet</b>. Nothing is charged until you see the preview and confirm explicitly. Mainnet is <b>not</b> enabled.`,
      `<b>Banco activo: un solo saldo (v0.232).</b> Desde v0.123 el oro tiene su <b>Banco, separado de la tienda de ítems</b>, con pestañas <b>COMPRAR / VENDER / HISTORIAL</b>: <b>toca el icono de oro</b> de la barra superior para abrirlo. El contrato <b>GhorzunBank</b> <a href="${goldCfg.explorerUrl}/address/${goldCfg.bankAddress}"><b>${goldCfg.bankAddress}</b></a> (bloque <b>${goldCfg.bankDeployBlock}</b>, spot <b>0,00509 ETH/oro</b>, reservas heredadas de la V7) custodia <b>un solo saldo de oro</b> por jugador: comprar, vender, gastar, ganar e historial mueven ese saldo, sin separación oro en juego / GGOLD en wallet. Los paquetes son <b>20 / 110 / 240 de oro</b> a la cotización flotante exacta que se lee de la cadena antes de firmar, con <b>descuento de paquete grande</b> (110 paga como 100 y 240 como 200); el oro se <b>acredita a tu saldo del Banco</b> y el pago se reparte <b>60% liquidez / 30% tesorería / 10% fundador</b> (un referidor válido se lleva 5% desde la parte de tesorería; la liquidez crece con cada compra). <b>Vender cobra 30% a tesorería y recibes el 70%</b> de la cotización bruta acotada por el respaldo real, con el <b>desglose bruto / comisión / neto visible antes de confirmar</b> (máx. 240 de oro/día por jugador y 240/día global). <b>Reclama tu migración</b> en la pestaña COMPRAR: el oro en juego registrado (para la wallet del jugador, <b>16 de oro</b> registrados en el bloque <b>${goldCfg.bankMigrationRegisterBlock}</b>) se acredita a tu saldo con claimMigration, una sola vez; el GGOLD anterior que aún tengas en wallet se migra ahí también, entregado y bloqueado en el Banco 1:1, sin doble derecho. La economía V7 queda legacy: compras, ventas, gastos y migración nuevas van por el Banco, y el HISTORIAL sigue mostrando los movimientos legacy. El pago debe verificarse <b>en la hora siguiente</b> a hacerse. Funciona en <b>${goldCfg.networkName} testnet</b> (chainId ${goldCfg.chainId}): ETH de faucet sin valor real, pagado desde tu <b>wallet de extensión del navegador</b>. No se cobra nada hasta que ves la vista previa y confirmas explícitamente. Mainnet <b>no</b> está activado.`)),
    table(
      [T(lang, "Package", "Paquete"), T(lang, "Initial exact quote (floats)", "Cotización inicial exacta (flota)"), T(lang, "ETH per gold", "ETH por oro")],
      [[20, 0.100100], [110, 0.553042], [240, 1.214575]].map(([gold, eth]) => [
        `<b>${fmt(lang, gold, 0)} ${T(lang, "gold", "oro")}</b>`,
        `${fmt(lang, eth, 4)} ETH`,
        fmt(lang, eth / gold, 4),
      ])),
    `<h3>${T(lang, "How verification works (gold only after the server checks)", "Cómo funciona la verificación (oro solo tras comprobar el servidor)")}</h3>`,
    ul([
      T(lang, "<b>How to buy:</b> connect your extension wallet on <b>Base Sepolia</b>, tap the gold icon, pick a package (20 / 110 / 240 gold), check the preview and confirm. Your wallet asks you to sign the payment; cancelling charges nothing. The game then waits for the on-chain receipt and the server credits the gold after checking it.",
        "<b>Cómo comprar:</b> conecta tu wallet de extensión en <b>Base Sepolia</b>, toca el icono de oro, elige un paquete (20 / 110 / 240 de oro), revisa la vista previa y confirma. Tu wallet te pide firmar el pago; cancelar no cobra nada. Luego el juego espera el recibo on-chain y el servidor acredita el oro tras comprobarlo."),
      T(lang, `<b>New token + V7 economy live (v0.221):</b> buying goes through <b>GhorzunGoldEconomyV7</b> at <a href="${goldCfg.explorerUrl}/address/${goldCfg.v7EconomyAddress}"><b>${goldCfg.v7EconomyAddress}</b></a> (deployment tx <a href="${goldCfg.explorerUrl}/tx/${goldCfg.v7EconomyDeployTx}">${goldCfg.v7EconomyDeployTx}</a>, block <b>${goldCfg.v7EconomyDeployBlock}</b>) with the <b>new GGOLD token</b> at <a href="${goldCfg.explorerUrl}/address/${goldCfg.v7TokenAddress}"><b>${goldCfg.v7TokenAddress}</b></a> (tx <a href="${goldCfg.explorerUrl}/tx/${goldCfg.v7TokenDeployTx}">${goldCfg.v7TokenDeployTx}</a>, block <b>${goldCfg.v7TokenDeployBlock}</b>; setMinter tx <a href="${goldCfg.explorerUrl}/tx/${goldCfg.v7SetMinterTx}">${goldCfg.v7SetMinterTx}</a>, block <b>${goldCfg.v7SetMinterBlock}</b>, minter verified = V7 economy; supply cap 10,000,000, spot 0.00509 ETH/gold, withdraw fee 3,000 bps, 240/day global sell cap): the Bank reads the <b>exact floating quote with the big-package discount</b> from the chain, <b>buyPackage</b> mints the gold to your wallet and splits <b>60/30/10</b> with <b>no daily purchase limit</b>, and <b>sellGold</b> withdraws GGOLD for real pool ETH charging <b>30% to treasury (you receive 70%)</b>. Migration of <b>66.1 GGOLD</b> is registered for <b>${goldCfg.v7MigrationWallet}</b> (tx <a href="${goldCfg.explorerUrl}/tx/${goldCfg.v7MigrationRegisterTx}">${goldCfg.v7MigrationRegisterTx}</a>, block <b>${goldCfg.v7MigrationRegisterBlock}</b>) and is claimed in the Bank <b>by handing over the previous token</b> (approve + claimMigration locks the legacy). The V6 economy (<b>${goldCfg.v6EconomyAddress}</b>) and the first V7 deployed that day (<b>${goldCfg.v7AbandonedEconomyAddress}</b>) stay <b>legacy/abandoned</b>: only pre-activation purchases are honored, with no double right. Older V5/V4/V3/V2/shop contracts are long retired legacy.`,
        `<b>Token nuevo + economía V7 activa (v0.221):</b> la compra va por <b>GhorzunGoldEconomyV7</b> en <a href="${goldCfg.explorerUrl}/address/${goldCfg.v7EconomyAddress}"><b>${goldCfg.v7EconomyAddress}</b></a> (tx de despliegue <a href="${goldCfg.explorerUrl}/tx/${goldCfg.v7EconomyDeployTx}">${goldCfg.v7EconomyDeployTx}</a>, bloque <b>${goldCfg.v7EconomyDeployBlock}</b>) con el <b>token GGOLD nuevo</b> en <a href="${goldCfg.explorerUrl}/address/${goldCfg.v7TokenAddress}"><b>${goldCfg.v7TokenAddress}</b></a> (tx <a href="${goldCfg.explorerUrl}/tx/${goldCfg.v7TokenDeployTx}">${goldCfg.v7TokenDeployTx}</a>, bloque <b>${goldCfg.v7TokenDeployBlock}</b>; setMinter tx <a href="${goldCfg.explorerUrl}/tx/${goldCfg.v7SetMinterTx}">${goldCfg.v7SetMinterTx}</a>, bloque <b>${goldCfg.v7SetMinterBlock}</b>, minter verificado = economía V7; cap de supply 10.000.000, spot 0,00509 ETH/oro, comisión de retiro 3000 bps, tope global de venta 240/día): el Banco lee la <b>cotización flotante exacta con descuento de paquete grande</b> de la cadena, <b>buyPackage</b> mintea el oro a tu wallet y reparte <b>60/30/10</b> <b>sin límite diario de compra</b>, y <b>sellGold</b> retira GGOLD por ETH real del pool cobrando <b>30% a tesorería (recibes el 70%)</b>. La migración de <b>66,1 GGOLD</b> está registrada para <b>${goldCfg.v7MigrationWallet}</b> (tx <a href="${goldCfg.explorerUrl}/tx/${goldCfg.v7MigrationRegisterTx}">${goldCfg.v7MigrationRegisterTx}</a>, bloque <b>${goldCfg.v7MigrationRegisterBlock}</b>) y se reclama en el Banco <b>entregando el token anterior</b> (approve + claimMigration bloquea el legacy). La economía V6 (<b>${goldCfg.v6EconomyAddress}</b>) y la primera V7 desplegada ese día (<b>${goldCfg.v7AbandonedEconomyAddress}</b>) quedan <b>legacy/abandonadas</b>: solo se honran compras anteriores a la activación, sin doble derecho. Los contratos V5/V4/V3/V2/tienda anteriores son legacy retirado.`),
      T(lang, `The server (<b>/api/gold</b> on the game's deployment, identity from your signed wallet session) checks the transaction itself: <b>successful receipt</b> on Base Sepolia, <b>sender = your connected wallet</b>, <b>destination = the active V7 contract</b> with its exact <b>PackagePurchased event</b> (buyer, package, gold minted and the 60/30/10 split plus any referral summing the cost; earlier V4/V3/V2/direct purchases verify against their own events/amounts only from before their cuts). Only then is the purchase recorded and the gold credited to your game — with <b>no daily limit</b> since v0.158.`,
        `El servidor (<b>/api/gold</b> en el despliegue del juego, identidad desde tu sesión firmada por la wallet) comprueba la transacción: <b>recibo exitoso</b> en Base Sepolia, <b>remitente = tu wallet conectada</b>, <b>destino = el contrato V7 activo</b> con su <b>evento PackagePurchased</b> exacto (comprador, paquete, oro minteado y reparto 60/30/10 más el referido que suma el coste; compras anteriores V4/V3/V2/directas se verifican contra sus eventos/montos solo si son anteriores a sus cortes). Solo entonces se registra la compra y se acredita el oro a tu partida, <b>sin límite diario</b> desde v0.158.`),
      T(lang, "<b>No daily limit (v0.158):</b> the same package can be bought again the same day and there is no 240 gold/day cap; the server no longer rejects purchases with <b>daily_limit</b> or <b>daily_cap</b>. The only freshness rule left: a payment over 1 hour old (or from the future) is rejected (<b>tx_too_old</b>), whatever UTC day it falls on.",
        "<b>Sin límite diario (v0.158):</b> el mismo paquete se puede volver a comprar el mismo día y no hay tope de 240 de oro/día; el servidor ya no rechaza compras con <b>daily_limit</b> ni <b>daily_cap</b>. La única regla de frescura que queda: un pago de más de 1 hora (o del futuro) se rechaza (<b>tx_too_old</b>), caiga en el día UTC que caiga."),
      T(lang, "<b>Idempotent by transaction hash:</b> the same hash can never credit twice — the server stores the purchase by hash and your save notes the hashes already applied. If verification fails, nothing is credited and the panel shows the real error with the transaction hash for support, plus a retry button. Closing the game after signing loses nothing: the pending payment is verified when you return.",
        "<b>Idempotente por hash de transacción:</b> el mismo hash nunca acredita dos veces; el servidor guarda la compra por hash y tu partida anota los hashes ya aplicados. Si la verificación falla, no se acredita nada y el panel muestra el error real con el hash de la transacción para soporte, más un botón de reintento. Cerrar el juego tras firmar no pierde nada: el pago pendiente se verifica al volver."),
      T(lang, "Your <b>Bank history</b> lives in the HISTORY tab: <b>10 transactions per page</b> with pagination — deposits, gold spends (items/upgrades) and withdrawals, each with date, type, gold amount, ETH when it applies and the shortened hash linked to the Base Sepolia explorer. Old purchases from before the V5 contract show there too.",
        "Tu <b>historial del Banco</b> vive en la pestaña HISTORIAL: <b>10 transacciones por página</b> con paginación — depósitos, gastos de oro (ítems/mejoras) y retiros, cada una con fecha, tipo, cantidad de oro, ETH cuando aplica y el hash abreviado con enlace al explorador de Base Sepolia. Las compras antiguas anteriores al contrato V5 también salen ahí."),
      T(lang, `No test ETH for the package plus gas? Nothing is charged and the panel links the <a href="${goldCfg.ethFaucetUrl}">Base Sepolia ETH faucet</a>. Your wallet ETH balance is shown in the panel before you buy, and your profile lets you copy your full wallet address.`,
        `¿Sin ETH de prueba para el paquete más el gas? No se cobra nada y el panel enlaza el <a href="${goldCfg.ethFaucetUrl}">faucet ETH de Base Sepolia</a>. Tu saldo de ETH se muestra en el panel antes de comprar, y tu perfil permite copiar la dirección completa de tu wallet.`),
    ]),
    `<h3>${T(lang, "Shop prices in gold and ETH Sepolia equivalent (v0.124)", "Precios de la tienda en oro y equivalente ETH Sepolia (v0.124)")}</h3>`,
    p(T(lang,
      `Reviewed against gold income (~0.78/day at level 1, ~5.69 at level 10, ~7.06 at level 26) and 1 gold = ${fmt(lang, goldCfg.pricePerGoldEth, 3)} ETH Sepolia. The inconsistency fixed in v0.122: reviving without a potion cost 5 gold at 15% health — worse than carrying a health potion. Now: <b>health potion 2 gold</b> (revives at 15%, +50 health), <b>revive premium ${REVIVE_GOLD_COST} gold</b> (back at ${fmt(lang, REVIVE_GOLD_FRAC * 100, 0)}%, paying for convenience), <b>greater potion 4 gold</b> (revives at 30%, +120 health and +20 happiness). Classic <b>+2 gear dropped 12 → 8 gold</b> (a new player starts with 10) and <b>+3 gear 25 → 18</b>.`,
      `Revisados contra el ingreso de oro (~0,78/día en nivel 1, ~5,69 en nivel 10, ~7,06 en nivel 26) y 1 oro = ${fmt(lang, goldCfg.pricePerGoldEth, 3)} ETH Sepolia. La inconsistencia corregida en v0.122: revivir sin poción costaba 5 de oro al 15% de vida, peor compra que llevar una poción de salud. Ahora: <b>poción de salud 2 de oro</b> (revive al 15%, +50 de salud), <b>revivir premium ${REVIVE_GOLD_COST} de oro</b> (vuelve al ${fmt(lang, REVIVE_GOLD_FRAC * 100, 0)}%, pagas la conveniencia), <b>poción mayor 4 de oro</b> (revive al 30%, +120 de salud y +20 de felicidad). El <b>equipo +2 clásico bajó 12 → 8 de oro</b> (un jugador nuevo empieza con 10) y el <b>+3 de 25 → 18</b>.`)),
    table(
      [T(lang, "Item / service", "Ítem / servicio"), T(lang, "Gold", "Oro"), T(lang, "ETH Sepolia equivalent", "Equivalente ETH Sepolia")],
      [
        ...SHOP.filter((i) => !i.armoryOnly && !i.labOnly).map((i) => [
          `<b>${esc(shopName(lang, i.id))}</b>${i.priceGrowth ? ` ${T(lang, `(rising, max ${i.maxStacks})`, `(creciente, máx. ${i.maxStacks})`)}` : ""}`,
          i.id === "festin_tribu"
            ? T(lang, "4 + 1 per 8 orcs", "4 + 1 por cada 8 orcos")
            : fmt(lang, i.price, 0),
          i.id === "festin_tribu" ? "—" : ethEq(i.price),
        ]),
        [T(lang, "<b>Revive without potion (premium)</b>", "<b>Revivir sin poción (premium)</b>"), fmt(lang, REVIVE_GOLD_COST, 0), ethEq(REVIVE_GOLD_COST)],
        [T(lang, "<b>Finish training/study instantly</b>", "<b>Terminar entrenamiento/estudio al instante</b>"), fmt(lang, FINISH_TRAIN_GOLD_COST, 0), ethEq(FINISH_TRAIN_GOLD_COST)],
        [T(lang, "<b>Re-roll radio candidates</b>", "<b>Re-tirar candidatos de radio</b>"), fmt(lang, REROLL_CANDIDATES_GOLD_COST, 0), ethEq(REROLL_CANDIDATES_GOLD_COST)],
        [T(lang, "<b>Re-roll quests (daily / weekly)</b>", "<b>Re-tirar misiones (diarias / semanales)</b>"), `${REROLL_MISSIONS_GOLD_COST.daily} / ${REROLL_MISSIONS_GOLD_COST.weekly}`, `${ethEq(REROLL_MISSIONS_GOLD_COST.daily)} / ${ethEq(REROLL_MISSIONS_GOLD_COST.weekly)}`],
      ]),
  ].join(""));

  // Economía del oro V5 (v0.184): números desde
  // game/economy.ts, la misma matemática del contrato.
  const eco = GOLD_ECONOMY_PROTOTYPE;
  const ecoV5 = GOLD_ECONOMY_V5;
  const ecoV6 = GOLD_ECONOMY_V6;
  const ecoV7 = GOLD_ECONOMY_V7;
  const bank = GOLD_BANK;
  const ecoPool0 = initialPoolState();
  const ecoQuotes = eco.packagesGold.map((g) => quotePackage(ecoPool0, g));
  const ecoAfterBuy = simulateBuyPackage(ecoPool0, 110);
  const ecoAfterBurn = simulateBurn(ecoAfterBuy, 18);
  const ecoAfterMint = simulateSmelteryMint(ecoAfterBurn, 3);
  const economySec = sec("gold-economy", T(lang,
    "Gold economy: Buy/Sell/History, Bank live (v0.232, testnet)",
    "Economía del oro: Comprar/Vender/Historial en el Banco (v0.288, testnet)"), [
    p(T(lang,
      `Design (2026-12-21): gold is an <b>ERC-20 token (Ghorzun Gold, GGOLD, 18 decimals, 1 token = 1 gold coin)</b> with a <b>gold/ETH liquidity pool</b> on <b>Base Sepolia testnet</b> (chainId ${eco.chainId}; no real money, no mainnet) and a <b>floating price</b> that moves with package purchases. Since <b>v0.221</b> the live contracts are the <b>new GGOLD token</b> at <a href="${goldCfg.explorerUrl}/address/${ecoV7.tokenAddress}"><b>${ecoV7.tokenAddress}</b></a> (tx <a href="${goldCfg.explorerUrl}/tx/${ecoV7.tokenDeployTx}">${ecoV7.tokenDeployTx}</a>, block <b>${ecoV7.tokenDeployBlock}</b>, supply cap 10,000,000) + <b>GhorzunGoldEconomyV7</b> at <a href="${goldCfg.explorerUrl}/address/${ecoV7.economyAddress}"><b>${ecoV7.economyAddress}</b></a> (tx <a href="${goldCfg.explorerUrl}/tx/${ecoV7.economyDeployTx}">${ecoV7.economyDeployTx}</a>, block <b>${ecoV7.economyDeployBlock}</b>, seeded with <b>2 ETH real liquidity</b>; setMinter tx <a href="${goldCfg.explorerUrl}/tx/${ecoV7.setMinterTx}">${ecoV7.setMinterTx}</a>, block <b>${ecoV7.setMinterBlock}</b>, minter verified). <b>Bank open: buy and sell are open now</b>; selling charges <b>30% to treasury, you receive 70%</b>. Claim your registered 1:1 migration in the BUY tab by handing over the old gold (66.1 GGOLD registered for the player wallet, block <b>${ecoV7.migrationRegisterBlock}</b>). The V6 economy and the first V7 deployed that day stay legacy/abandoned with no double right. The Bank shows only what you need to operate: <b>BUY</b> (packages at the exact quote with discount, plus migration claim), <b>SELL</b> (gold to ETH with gross/fee/net breakdown, plus any pending burn from before v0.186) and <b>HISTORY</b> (10 transactions per page, on the new token plus legacy).`,
      `Diseño (2026-12-21): el oro es un <b>token ERC-20 (Ghorzun Gold, GGOLD, 18 decimales, 1 token = 1 moneda de oro)</b> con <b>pool de liquidez oro/ETH</b> en <b>Base Sepolia testnet</b> (chainId ${eco.chainId}; sin dinero real ni mainnet) y <b>precio flotante</b> que se mueve según las compras de paquetes. Desde la <b>v0.221</b> los contratos activos son el <b>token GGOLD nuevo</b> en <a href="${goldCfg.explorerUrl}/address/${ecoV7.tokenAddress}"><b>${ecoV7.tokenAddress}</b></a> (tx <a href="${goldCfg.explorerUrl}/tx/${ecoV7.tokenDeployTx}">${ecoV7.tokenDeployTx}</a>, bloque <b>${ecoV7.tokenDeployBlock}</b>, cap de supply 10.000.000) + <b>GhorzunGoldEconomyV7</b> en <a href="${goldCfg.explorerUrl}/address/${ecoV7.economyAddress}"><b>${ecoV7.economyAddress}</b></a> (tx <a href="${goldCfg.explorerUrl}/tx/${ecoV7.economyDeployTx}">${ecoV7.economyDeployTx}</a>, bloque <b>${ecoV7.economyDeployBlock}</b>, setMinter tx <a href="${goldCfg.explorerUrl}/tx/${ecoV7.setMinterTx}">${ecoV7.setMinterTx}</a>, bloque <b>${ecoV7.setMinterBlock}</b>, minter verificado). <b>Banco abierto: comprar y vender están abiertos ya</b>; vender cobra <b>30% a tesorería, recibes el 70%</b>. Reclama tu migración 1:1 registrada en la pestaña COMPRAR entregando el oro anterior (66,1 GGOLD registrados para la wallet del jugador, bloque <b>${ecoV7.migrationRegisterBlock}</b>). La economía V6 y la primera V7 desplegada ese día quedan legacy/abandonadas sin doble derecho. El Banco muestra solo lo necesario para operar: <b>COMPRAR</b> (paquetes a la cotización exacta con descuento, más el reclamo de migración), <b>VENDER</b> (oro a ETH con desglose bruto/comisión/neto, más la quema pendiente anterior a la v0.186) e <b>HISTORIAL</b> (10 transacciones por página, sobre el token nuevo más el legacy).`)),
    p(T(lang,
      `<b>Bank live: one balance (v0.232).</b> <b>GhorzunBank</b> <a href="${goldCfg.explorerUrl}/address/${bank.address}"><b>${bank.address}</b></a> (block <b>${bank.deployBlock}</b>, seeded with <b>${bank.seededLiquidityEth} ETH</b> from treasury; liquidity grows with every purchase) custodies <b>one single on-chain gold balance</b> per player. <b>BUY</b> pays ETH for the ${bank.packages.map((pkg) => pkg.gold).join(" / ")} gold packages at the same floating curve and discounts (split ${bank.split.liquidityPct}/${bank.split.treasuryPct}/${bank.split.founderPct}) and credits your Bank balance; <b>SELL</b> pays ETH from that balance minus the ${bank.withdrawFeeBps / 100}% treasury fee (you receive ${bank.withdrawPlayerPct}%, caps ${bank.sellDailyCapGold}/day per player and ${bank.sellDailyCapGlobalGold}/day global, gross capped by your pro-rata share of real liquidity); <b>spending</b> in the shop (up to ${bank.maxItemsPerSpend} items per signature), upgrades/lv5 and premium services debits that balance with one signature and the confirmation pop-up, and the spend burns; <b>earning</b> credits the same sellable balance — Smeltery claims from ${bank.smelteryClaimMinGold} gold (caps ${bank.smelteryDailyCapGold}/day per player, ${bank.smelteryDailyCapGlobalGold}/day global) and mission/enemy gold (${bank.earnedDailyCapGold}/day per player, ${bank.earnedDailyCapGlobalGold}/day global), server/operator-validated with idempotent credit ids — while lv5 upkeep and theft debit as consumption with hard caps. <b>HISTORY</b> reads ${bank.historyPageSize} movements per page from on-chain events: purchase, sale, spend, consumption, earnings, Smeltery and migration, plus legacy V7/V6/V5 movements. Migration has no double spending: in-game gold registered once (snapshot cap ${bank.migrationSnapshotCapGold}, ${bank.migrationWindowDays}-day window) is claimed into the balance, and wallet GGOLD is handed over and locked in the Bank. Separate owner/treasury/founder/operator roles, timelocks and the audit anti-arbitrage/anti-Sybil caps stay. The V7 economy is legacy.`,
      `<b>Banco activo: un solo saldo (v0.232).</b> <b>GhorzunBank</b> <a href="${goldCfg.explorerUrl}/address/${bank.address}"><b>${bank.address}</b></a> (bloque <b>${bank.deployBlock}</b>, sembrado con <b>${bank.seededLiquidityEth} ETH</b> desde tesorería; la liquidez crece con cada compra) custodia <b>un solo saldo de oro en cadena</b> por jugador. <b>COMPRAR</b> paga ETH por los paquetes de ${bank.packages.map((pkg) => pkg.gold).join(" / ")} de oro con la misma curva flotante y descuentos (reparto ${bank.split.liquidityPct}/${bank.split.treasuryPct}/${bank.split.founderPct}) y acredita tu saldo en el Banco; <b>VENDER</b> paga ETH desde ese saldo menos el ${bank.withdrawFeeBps / 100}% de comisión a tesorería (recibes el ${bank.withdrawPlayerPct}%, topes ${bank.sellDailyCapGold}/día por jugador y ${bank.sellDailyCapGlobalGold}/día global, bruto capado a tu parte proporcional de la liquidez real); <b>gastar</b> en la tienda (hasta ${bank.maxItemsPerSpend} ítems por firma), mejoras/nivel 5 y servicios premium debita ese saldo con una firma y la ventana de confirmación, y el gasto quema; <b>ganar</b> acredita al mismo saldo vendible — reclamos de Fundición desde ${bank.smelteryClaimMinGold} de oro (topes ${bank.smelteryDailyCapGold}/día por jugador, ${bank.smelteryDailyCapGlobalGold}/día global) y oro de misiones/enemigos (${bank.earnedDailyCapGold}/día por jugador, ${bank.earnedDailyCapGlobalGold}/día global), validado por servidor/operator con ids de crédito idempotentes — y el mantenimiento nv5 y el robo debitan como consumo con topes duros. <b>HISTORIAL</b> lee ${bank.historyPageSize} movimientos por página desde eventos en cadena: compra, venta, gasto, consumo, ganancia, fundición y migración, más los movimientos legacy V7/V6/V5. La migración no tiene doble gasto: el oro en juego registrado una vez (cap de snapshot ${bank.migrationSnapshotCapGold}, ventana de ${bank.migrationWindowDays} días) se reclama al saldo, y el GGOLD en wallet se entrega y queda bloqueado en el Banco. Se mantienen roles separados owner/tesorería/fundador/operator, timelocks y los topes anti-arbitraje/anti-Sybil de la auditoría. La economía V7 queda legacy.`)),
    ul([
      T(lang, `<b>Buy a package = mint + 60/30/10 split.</b> The gold is <b>minted</b> to the buyer and the ETH payment is split in the same transaction: <b>60% to the gold/ETH pool liquidity</b> (stays in the contract as pool reserve by default), <b>30% treasury</b> (${eco.treasuryWallet}) and <b>10% founder</b> (${eco.founderWallet}). Split and wallets change only with a <b>2-day timelock</b> and bounded ranges; packages can be added, edited or deactivated by the owner, and there is <b>no daily purchase limit</b>. A valid referrer takes <b>5% of the cost from the treasury share</b> on-chain (60/25/10/5 with referrer, 60/30/10 without).`,
        `<b>Comprar un paquete = mint + reparto 60/30/10.</b> El oro se <b>mintea</b> al comprador y el pago en ETH se reparte en la misma transacción: <b>60% a la liquidez del pool oro/ETH</b> (queda en el contrato como reserva del pool por defecto), <b>30% tesorería</b> (${eco.treasuryWallet}) y <b>10% fundador</b> (${eco.founderWallet}). Reparto y wallets solo cambian con <b>timelock de 2 días</b> y rangos acotados; los paquetes se pueden añadir, editar o desactivar por el dueño, y <b>no hay límite diario de compra</b>. Un referidor válido se lleva el <b>5% del coste desde la parte de tesorería</b> en cadena (60/25/10/5 con referidor, 60/30/10 sin él).`),
      T(lang, `<b>Floating price, transparent curve.</b> Virtual AMM pricing anchor seeded at <b>${fmt(lang, ecoV7.pricingReserveEth, 3)} virtual ETH / ${fmt(lang, ecoV7.pricingReserveGold, 0)} gold</b>, so the spot price is <b>${fmt(lang, ecoV7.spotPriceEthPerGold, 5)} ETH per gold</b>. Spot price = reserveEth / reserveGold; the exact quote for a package of G gold is <b>reserveEth × G / (reserveGold − G)</b> minus the <b>big-package discount</b> (110: 9.09%, 240: 16.67%, so at the anchor they pay like 100 and 200 gold), shown in the Bank <b>before signing</b> as the exact ETH cost, and the buyer sets a maximum cost so a price move between preview and signature can never overcharge. Each purchase adds its 60% liquidity to the ETH reserve and takes the gold out of the virtual reserve: <b>every purchase pushes the price up</b>.`,
        `<b>Precio flotante, curva transparente.</b> Ancla de precio virtual estilo AMM sembrada en <b>${fmt(lang, ecoV7.pricingReserveEth, 3)} ETH virtuales / ${fmt(lang, ecoV7.pricingReserveGold, 0)} de oro</b>, así el precio spot es <b>${fmt(lang, ecoV7.spotPriceEthPerGold, 5)} ETH por oro</b> (el precio base actual). Precio spot = reserveEth / reserveGold; la cotización exacta de un paquete de G de oro es <b>reserveEth × G / (reserveGold − G)</b> menos el <b>descuento de paquete grande</b> (110: 9,09%, 240: 16,67%, así al ancla pagan como 100 y 200 de oro), visible en la tienda <b>antes de firmar</b> con el desglose 60/30/10 y el precio resultante, y el comprador fija un coste máximo para que un movimiento de precio entre la vista previa y la firma nunca le cobre de más. Cada compra suma su 60% de liquidez a la reserva ETH y saca el oro de la reserva virtual: <b>cada compra sube el precio</b>.`),
      T(lang, `<b>Items and upgrades spend gold from your Bank balance.</b> Buying items in the game shop, premium services and building/upgrading rooms (since v0.209 upgrading any room to lv5 costs iron AND gold — gold = base cost/10 — with the iron deducted in game and the gold spent from your Bank balance instantly; including the Smeltery: ${FUNDICION_GOLD_BUILD_COST} gold to build, ${[1, 2, 3, 4].map((l) => fundicionSimulation()[l - 1]?.goldUpgradeCost ?? 0).join("/")} to upgrade) <b>burns</b> the gold spent: supply drops, gold gets scarcer and the price rises. Lv5 upkeep and goblin theft debit the same balance as consumption. Buying spends <b>right in the same purchase</b>: on confirm you sign <b>spendGold</b> (shop up to 5 items per signature, upgrades/lv5, premium) for the part backed by your Bank balance, and the item or upgrade is delivered <b>only once it confirms on-chain</b>; rejecting it charges and delivers nothing. The part covered by uncredited entitlement (starting/earned/Smeltery gold not yet credited) nets against that entitlement when syncing; any pending spend from before is settled once with its button in the Bank SELL tab. Spending does not touch the pricing reserve. Every transaction is confirmed in a <b>centered pop-up window</b> showing what you sign, the exact cost and the resulting balance.`,
        `<b>Ítems y mejoras gastan oro de tu saldo del Banco.</b> Comprar ítems en la tienda del juego, los servicios premium y construir/mejorar salas (desde la v0.209 subir cualquier sala a nivel 5 cuesta hierro Y oro —oro = coste base/10— con el hierro descontado del juego y el oro gastado de tu saldo del Banco al instante; incluida la Fundición: ${FUNDICION_GOLD_BUILD_COST} de oro construirla, ${[1, 2, 3, 4].map((l) => fundicionSimulation()[l - 1]?.goldUpgradeCost ?? 0).join("/")} mejorarla) <b>quema</b> el oro gastado: el supply baja, el oro se vuelve más escaso y el precio sube. El mantenimiento nv5 y el robo del goblin debitan el mismo saldo como consumo. Comprar gasta <b>de una vez en la misma compra</b>: al confirmar firmas <b>spendGold</b> (tienda hasta 5 ítems por firma, mejoras/nivel 5, premium) por la parte que respalda tu saldo del Banco, y el ítem o la mejora se entrega <b>solo si se confirma en cadena</b>; si lo rechazas no se cobra ni se entrega nada. La parte cubierta por derecho sin acreditar (oro inicial/ganado/de Fundición aún sin acreditar) netea contra ese derecho al sincronizar; el gasto pendiente de antes se liquida una vez con su botón en la pestaña VENDER del Banco. Gastar no toca la reserva de precio. Cada transacción se confirma en una <b>ventana emergente centrada</b> con qué se firma, el coste exacto y el saldo resultante.`),
      T(lang, `<b>The Smeltery credits your Bank balance.</b> Since <b>v0.209</b> its gold accumulates in the room and you <b>claim it from 1 gold</b> in its panel (below 1 it cannot be claimed, it keeps accumulating); claiming <b>credits it on-chain in that same request</b> (the server signs <b>creditSmeltery</b> to the Bank with the operator key, waits for confirmation and shows you the transaction) with the <b>daily cap</b> per player and UTC day, also enforced on-chain (${fundicionSimulation().map((r) => r.dailyCap).join("/")} gold/day by room level, hard max ${eco.smelteryMaxDailyGold}/day, 240/day global). Earned gold credits bounded too (<b>creditEarned</b>: 15/day per player, 500/day global) to the same sellable balance, and migration claims credit only up to the registered entitlement. Supply, total credited and total spent are public on-chain with events for every purchase, sale, spend, consumption, earning and migration.`,
        `<b>La Fundición acredita tu saldo del Banco.</b> Desde la <b>v0.209</b> su oro se acumula en la sala y se <b>reclama desde 1 de oro</b> en su panel (por debajo de 1 no se puede reclamar, se acumula); al reclamar <b>se acredita en cadena en esa misma petición</b> (el servidor firma <b>creditSmeltery</b> al Banco con la clave del operator, espera la confirmación y te muestra la transacción) con el <b>tope diario</b> por jugador y día UTC, aplicado también en cadena (${fundicionSimulation().map((r) => r.dailyCap).join("/")} de oro/día según nivel de sala, máximo duro ${eco.smelteryMaxDailyGold}/día, 240/día global). El oro ganado también acredita acotado (<b>creditEarned</b>: 15/día por jugador, 500/día global) al mismo saldo vendible, y el reclamo de migración acredita solo hasta el derecho registrado. Supply, total acreditado y total gastado son públicos en cadena, con eventos de cada compra, venta, gasto, consumo, ganancia y migración.`),
    ]),
    `<h3>${T(lang, "Exact quotes at the starting price (pool freshly seeded)", "Cotizaciones exactas al precio inicial (pool recién sembrado)")}</h3>`,
    table(
      [T(lang, "Package", "Paquete"), T(lang, "Exact cost", "Coste exacto"), T(lang, "60% liquidity", "60% liquidez"), T(lang, "30% treasury", "30% tesorería"), T(lang, "10% founder", "10% fundador"), T(lang, "Price after", "Precio después")],
      ecoQuotes.map((q) => [
        `<b>${fmt(lang, q.gold, 0)} ${T(lang, "gold", "oro")}</b>`,
        `${fmt(lang, q.costEth, 4)} ETH`,
        `${fmt(lang, q.liquidityEth, 4)} ETH`,
        `${fmt(lang, q.treasuryEth, 4)} ETH`,
        `${fmt(lang, q.founderEth, 4)} ETH`,
        `${fmt(lang, q.priceAfterEth, 5)} ETH/${T(lang, "gold", "oro")}`,
      ])),
    p(T(lang,
      `<b>One balance, no double spending (v0.232).</b> Your gold is <b>your Bank balance</b> plus, only in transition, old GGOLD still in your wallet and uncredited entitlement (registered migration, earned gold and accepted Smeltery, each capped), minus pending spend; the server ledger never exceeds that claim, so editing your save creates no gold. Spending signs spendGold in the same purchase and delivers only once confirmed; Smeltery and mission/enemy gold are credited to the same sellable balance by the operator with idempotent ids and hard daily caps, and upkeep/theft debit as consumption. Earned gold credits with a time allowance (1.25/hour, bank max 30, global 500/day), the 10 starting gold is play-only and non-redeemable, and the starting balance is only that plus verified purchases. The pricing reserve is an <b>index, not deposited ETH</b>: real liquidity grows with purchases (60% of each package) and selling is capped by your pro-rata share of it. Legacy economies (V7/V6/V5 and older) no longer credit new purchases or movements; their history stays visible.`,
      `<b>Un solo saldo, sin doble gasto (v0.232).</b> Tu oro es <b>tu saldo del Banco</b> más, solo en transición, el GGOLD anterior aún en tu wallet y el derecho sin acreditar (migración registrada, oro ganado y Fundición aceptada, cada uno con tope), menos el gasto pendiente; el libro del servidor nunca supera ese reclamo, así que editar la partida no crea oro. Gastar firma spendGold en la misma compra y entrega solo al confirmarse; el oro de Fundición y de misiones/enemigos se acredita al mismo saldo vendible por el operator con ids idempotentes y topes diarios duros, y el mantenimiento/robo debitan como consumo. El oro ganado se acredita con allowance por tiempo (1,25/hora, banco máx. 30, global 500/día), los 10 de oro inicial son solo de juego y no redimibles, y el saldo inicial es solo eso más compras verificadas. La reserva de precio es un <b>índice, no ETH depositado</b>: la liquidez real crece con las compras (60% de cada paquete) y vender se capa a tu parte proporcional. Las economías legacy (V7/V6/V5 y anteriores) ya no acreditan compras ni movimientos nuevos; su historial sigue visible.`)),
    p(T(lang,
      `<b>v0.208 — Bank open with V6 on the new token.</b> New GGOLD token <a href="${goldCfg.explorerUrl}/address/${ecoV6.tokenAddress}"><b>${ecoV6.tokenAddress}</b></a> (block <b>${ecoV6.tokenDeployBlock}</b>) + <b>GhorzunGoldEconomyV6</b> <a href="${goldCfg.explorerUrl}/address/${ecoV6.economyAddress}"><b>${ecoV6.economyAddress}</b></a> (block <b>${ecoV6.economyDeployBlock}</b>), seeded with <b>2 ETH real liquidity</b>, setMinter block <b>${ecoV6.setMinterBlock}</b> with minter verified = V6 economy, spot <b>0.00511 ETH/gold</b>, withdraw fee <b>3,000 bps</b>. <b>Deposit and withdraw are open now</b>: withdrawing charges <b>30% to treasury, you receive 70%</b> of the gross quote capped by pro-rata real backing, breakdown shown before confirming. <b>New token: claim your migration</b> — 319.1 GGOLD registered for the player wallet (block <b>${ecoV6.migrationRegisterBlock}</b>), claimed in the Bank and minted on the new token. Burning, HISTORY and migration run on the new token. The previous V6 on the old token (<b>${ecoV6.abandonedEconomyAddress}</b>) is abandoned; the old token and its <b>3.636 ETH</b> stay as paused legacy. The V6 keeps the visible <b>60/30/10</b> split, global daily caps (sell 2,400, Smeltery mint 240, earned mint 500), 2-day timelocks for package/config changes, distinct owner/operator/treasury/founder roles, and liquidity withdrawal only from excess above 100% of net redeemable liability. Buying 240 gold and withdrawing instantly is a <b>loss</b>, never arbitrage. Historical withdrawals in HISTORY show their real fee; V6 withdrawals show gross, 30% fee and net.`,
      `<b>v0.208 — Banco abierto con el V6 en el token nuevo.</b> Token GGOLD nuevo <a href="${goldCfg.explorerUrl}/address/${ecoV6.tokenAddress}"><b>${ecoV6.tokenAddress}</b></a> (bloque <b>${ecoV6.tokenDeployBlock}</b>) + <b>GhorzunGoldEconomyV6</b> <a href="${goldCfg.explorerUrl}/address/${ecoV6.economyAddress}"><b>${ecoV6.economyAddress}</b></a> (bloque <b>${ecoV6.economyDeployBlock}</b>), sembrada con <b>2 ETH de liquidez real</b>, setMinter bloque <b>${ecoV6.setMinterBlock}</b> con minter verificado = economía V6, spot <b>0,00511 ETH/oro</b>, comisión de retiro <b>3000 bps</b>. <b>Depositar y retirar están abiertos ya</b>: retirar cobra <b>30% a tesorería, recibes el 70%</b> de la cotización bruta acotada por el respaldo real prorrateado, con desglose visible antes de confirmar. <b>Token nuevo: reclama tu migración</b>: 319,1 GGOLD registrados para la wallet del jugador (bloque <b>${ecoV6.migrationRegisterBlock}</b>), se reclaman en el Banco y mintea sobre el token nuevo. Quemar, el HISTORIAL y la migración van sobre el token nuevo. La V6 anterior sobre el token viejo (<b>${ecoV6.abandonedEconomyAddress}</b>) queda abandonada; el token viejo y sus <b>3,636 ETH</b> quedan como legacy pausado. El V6 mantiene el reparto visible <b>60/30/10</b>, topes globales diarios (venta 2.400, mint de Fundición 240, mint ganado 500), timelocks de 2 días para paquetes/configuración, roles owner/operator/tesorería/fundador separados y retirada de liquidez solo del excedente sobre el 100% del pasivo redimible neto. Comprar 240 de oro y retirar al instante da <b>pérdida</b>, nunca arbitraje. Los retiros históricos del HISTORIAL muestran su comisión real; los retiros V6 muestran bruto, comisión del 30% y neto.`)),
    p(T(lang,
      `<b>v0.221 — V7 live with a new token.</b> At the owner's order ("ya hazlo con la v7" + "Token nuevo y V7 activo ya") the <b>new GGOLD token</b> <a href="${goldCfg.explorerUrl}/address/${ecoV7.tokenAddress}"><b>${ecoV7.tokenAddress}</b></a> (block <b>${ecoV7.tokenDeployBlock}</b>) and the <b>GhorzunGoldEconomyV7</b> <a href="${goldCfg.explorerUrl}/address/${ecoV7.economyAddress}"><b>${ecoV7.economyAddress}</b></a> (block <b>${ecoV7.economyDeployBlock}</b>) are <b>live now</b>, with the previous token (<b>${ecoV7.legacyTokenAddress}</b>) as legacy, setMinter block <b>${ecoV7.setMinterBlock}</b> verified, spot <b>0.00509 ETH/gold</b>, pricing reserves inherited from V6 (<b>${fmt(lang, ecoV7.pricingReserveEth, 3)} virtual ETH / ${fmt(lang, ecoV7.pricingReserveGold, 0)} gold</b>), withdraw fee <b>3,000 bps</b> and a <b>240/day global sell cap</b>. <b>The Bank is open with V7</b>: deposit, withdraw (30% to treasury, you receive 70%), burn, Smeltery mint and HISTORY all run on the new token/economy. <b>Claim your migration by handing over the old gold</b>: 66.1 GGOLD registered for the player wallet (block <b>${ecoV7.migrationRegisterBlock}</b>); claiming signs <b>approve</b> of the previous token to the V7 plus <b>claimMigration</b>, which pulls and locks the legacy forever while minting the new token — claiming and selling the old gold at once is impossible on-chain. Migration registration is owner-only inside a <b>90-day window</b> with a <b>10,000 gold snapshot cap</b>. The first V7 deployed that day (<b>${ecoV7.abandonedEconomyAddress}</b>) and the V6 economy stay legacy/abandoned, and HISTORY still shows their transactions.`,
      `<b>v0.221 — V7 activo con token nuevo.</b> Por orden del dueño («ya hazlo con la v7» + «Token nuevo y V7 activo ya») el <b>token GGOLD nuevo</b> <a href="${goldCfg.explorerUrl}/address/${ecoV7.tokenAddress}"><b>${ecoV7.tokenAddress}</b></a> (bloque <b>${ecoV7.tokenDeployBlock}</b>) y la <b>GhorzunGoldEconomyV7</b> <a href="${goldCfg.explorerUrl}/address/${ecoV7.economyAddress}"><b>${ecoV7.economyAddress}</b></a> (bloque <b>${ecoV7.economyDeployBlock}</b>) están <b>activos ya</b>, con el token anterior (<b>${ecoV7.legacyTokenAddress}</b>) como legacy, setMinter bloque <b>${ecoV7.setMinterBlock}</b> verificado, spot <b>0,00509 ETH/oro</b>, reservas de precio heredadas del V6 (<b>${fmt(lang, ecoV7.pricingReserveEth, 3)} ETH virtuales / ${fmt(lang, ecoV7.pricingReserveGold, 0)} de oro</b>), comisión de retiro <b>3000 bps</b> y <b>tope global de venta de 240/día</b>. <b>El Banco está abierto con el V7</b>: depositar, retirar (30% a tesorería, recibes el 70%), quemar, mint de Fundición e HISTORIAL van sobre el token/economía nuevos. <b>Reclama tu migración entregando el oro anterior</b>: 66,1 GGOLD registrados para la wallet del jugador (bloque <b>${ecoV7.migrationRegisterBlock}</b>); reclamar firma <b>approve</b> del token anterior a la V7 más <b>claimMigration</b>, que retira y bloquea el legacy para siempre mientras mintea el token nuevo: reclamar y vender el oro viejo a la vez es imposible en cadena. El registro de migración es solo del dueño dentro de una <b>ventana de 90 días</b> con <b>cap de snapshot de 10.000 de oro</b>. La primera V7 desplegada ese día (<b>${ecoV7.abandonedEconomyAddress}</b>) y la economía V6 quedan legacy/abandonadas, y el HISTORIAL sigue mostrando sus transacciones.`)),
    p(T(lang,
      `Worked example with the simulator: starting at ${fmt(lang, spotPriceEth(ecoPool0), 5)} ETH/gold, buying the 110 package mints 110 gold (supply ${fmt(lang, ecoAfterBuy.supply, 0)}), adds ${fmt(lang, ecoAfterBuy.liquidityEth, 4)} ETH of liquidity and lifts the price to ${fmt(lang, spotPriceEth(ecoAfterBuy), 5)} ETH/gold; then burning 18 gold on an item (supply ${fmt(lang, ecoAfterBurn.supply, 0)}, burned ${fmt(lang, ecoAfterBurn.totalBurned, 0)}) leaves the anchor price at ${fmt(lang, spotPriceEth(ecoAfterBurn), 5)} (burning does not move the reserve); then the Smeltery minting 3 gold (supply ${fmt(lang, ecoAfterMint.supply, 0)}) also leaves it at ${fmt(lang, spotPriceEth(ecoAfterMint), 5)}. Selling gold back to the pool is what moves the anchor down. Your deposits, spends and withdrawals show in the Bank's HISTORY tab, 10 per page.`,
      `Ejemplo con el simulador: partiendo de ${fmt(lang, spotPriceEth(ecoPool0), 5)} ETH/oro, comprar el paquete de 110 mintea 110 de oro (supply ${fmt(lang, ecoAfterBuy.supply, 0)}), añade ${fmt(lang, ecoAfterBuy.liquidityEth, 4)} ETH de liquidez y sube el precio a ${fmt(lang, spotPriceEth(ecoAfterBuy), 5)} ETH/oro; luego quemar 18 de oro en un ítem (supply ${fmt(lang, ecoAfterBurn.supply, 0)}, quemado ${fmt(lang, ecoAfterBurn.totalBurned, 0)}) deja el precio del ancla en ${fmt(lang, spotPriceEth(ecoAfterBurn), 5)} (quemar no mueve la reserva); y la Fundición minteando 3 de oro (supply ${fmt(lang, ecoAfterMint.supply, 0)}) también lo deja en ${fmt(lang, spotPriceEth(ecoAfterMint), 5)}. Vender oro al pool es lo que baja el ancla. Tus depósitos, gastos y retiros salen en la pestaña HISTORIAL del Banco, de 10 en 10.`)),
  ].join(""));

  const faqSec = sec("faq", T(lang, "Frequently asked questions", "Preguntas frecuentes"),
    faqItems.map(([q, a]) =>
      `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join(""));

  const nav = `<nav class="index" aria-label="${T(lang, "Guide index", "Índice de la guía")}">${
    DOC_SECTIONS.map((s) => `<a href="#${s.id}-${lang}">${esc(s[lang])}</a>`).join("")
  }</nav>`;
  const hero = `<div class="hero">
    <h1>GHORZUN</h1>
    <p class="sub">${T(lang, "THE COMPLETE GUIDE — rooms, items, enemies, training tables and strategy, with the game's real numbers.",
      "LA GUÍA COMPLETA: salas, ítems, enemigos, tablas de entrenamiento y estrategia, con los números reales del juego.")}</p>
  </div>`;
  return `<div class="lang lang-${lang}">${hero}${nav}${startSec}${resourcesSec}${coinsSec}${roomsSec}${orcsSecFull}${trainingSecFull}${itemsSec}${enemiesSec}${missionsSec}${deepSec}${offlineSec}${strategySec}${walletSec}${referralsSec}${buyGoldSec}${economySec}${faqSec}
  <footer><a class="backfoot" href="/">${T(lang, "← BACK TO THE GAME", "← VOLVER AL JUEGO")}</a>
  <p>${T(lang, "Numbers generated from the game engine: if the game changes, this guide changes with it.",
    "Números generados desde el motor del juego: si el juego cambia, esta guía cambia con él.")}</p></footer></div>`;
}

function buildDocsHtml(fontsCss: string, favicon: string): string {
  const css = `
${fontsCss}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
html[data-lang="es"] .lang-en{display:none}
html:not([data-lang="es"]) .lang-es{display:none}
body{margin:0;color:#f4f4f4;font-family:"VT323","Courier New",monospace;font-size:21px;line-height:1.35;
  background:radial-gradient(120% 50% at 50% 0%,#2a1e5e 0%,#171233 45%,#0b0820 100%);background-attachment:fixed}
header{position:sticky;top:0;z-index:10;display:flex;align-items:center;gap:10px;padding:10px 14px;
  background:linear-gradient(180deg,#3b5dc9 0 34%,#2b4ab0 34% 67%,#1a2a5e 67% 100%);
  border-bottom:3px solid #0b0820;box-shadow:inset 0 3px 0 rgba(255,255,255,.4),0 4px 0 rgba(0,0,0,.5)}
header .brand{font-family:"Press Start 2P",monospace;font-size:11px;color:#ffcd75;text-shadow:2px 2px 0 #0b0820;flex:1;min-width:0}
.btn{font-family:"Press Start 2P",monospace;font-size:10px;color:#fff;text-decoration:none;cursor:pointer;
  background:#38b764;border:3px solid #0b0820;padding:9px 12px;box-shadow:inset 0 4px 0 rgba(255,255,255,.45),inset 0 -5px 0 rgba(0,0,0,.4),3px 3px 0 rgba(0,0,0,.6)}
.btn:active{transform:translate(2px,2px);box-shadow:inset 0 4px 0 rgba(0,0,0,.35),1px 1px 0 rgba(0,0,0,.6)}
.langbtn{background:#1a2a5e;color:#a8b8e8}
.langbtn[aria-pressed="true"]{background:#ffcd75;color:#100c26}
main{max-width:880px;margin:0 auto;padding:18px 14px 60px}
.hero{text-align:center;padding:22px 10px 8px}
.hero h1{font-family:"Press Start 2P",monospace;font-size:clamp(22px,6vw,40px);margin:0;color:#a7f070;text-shadow:4px 4px 0 #0b0820,0 0 24px rgba(56,183,100,.45)}
.hero .sub{color:#ffcd75;font-size:23px;margin:12px auto 4px;max-width:640px}
.index{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:16px 0 22px}
.index a{font-family:"Press Start 2P",monospace;font-size:9px;line-height:1.5;color:#fff;text-decoration:none;
  background:#2a1e5e;border:3px solid #0b0820;padding:8px 10px;box-shadow:inset 0 0 0 2px #4a5fc9,3px 3px 0 rgba(0,0,0,.55)}
.index a:hover{background:#4a2d8f}
.card{background:rgba(30,24,69,.92);border:3px solid #0b0820;margin:0 0 22px;padding:18px 18px 8px;scroll-margin-top:76px;
  box-shadow:inset 0 0 0 2px #4a5fc9,inset 0 3px 0 rgba(255,255,255,.18),6px 6px 0 rgba(0,0,0,.55)}
.card h2{font-family:"Press Start 2P",monospace;font-size:clamp(13px,3.4vw,18px);line-height:1.6;color:#5ce1ff;margin:2px 0 12px;text-shadow:2px 2px 0 #0b0820}
.card h3{font-family:"Press Start 2P",monospace;font-size:11px;line-height:1.7;color:#ffcd75;margin:20px 0 8px}
p{margin:0 0 12px;color:#e6defc}
b{color:#ffcd75}
ul{margin:0 0 12px;padding-left:22px;color:#e6defc}
li{margin-bottom:7px}
.twrap{overflow-x:auto;margin:0 0 14px;border:3px solid #0b0820;background:#100c26}
table{border-collapse:collapse;width:100%;min-width:520px}
th{font-family:"Press Start 2P",monospace;font-size:8px;line-height:1.6;text-align:left;color:#5ce1ff;background:#1a2a5e;padding:9px 10px;border-bottom:3px solid #0b0820}
td{padding:7px 10px;border-bottom:1px solid rgba(74,95,201,.45);color:#e6defc;vertical-align:top}
tr:last-child td{border-bottom:none}
.rooms{display:grid;grid-template-columns:1fr;gap:14px;margin-bottom:14px}
@media(min-width:700px){.rooms{grid-template-columns:1fr 1fr}}
.room{background:#100c26;border:3px solid #0b0820;padding:12px 14px 4px;box-shadow:inset 0 0 0 2px var(--frame,#566c9e),4px 4px 0 rgba(0,0,0,.5)}
.room h3{margin:0 0 8px;color:#fff}
.room .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px}
.room .grid span{background:rgba(42,30,94,.65);border:2px solid #0b0820;padding:7px 9px;font-size:19px;line-height:1.25;color:#cdbcf5}
.room .grid b{display:block;color:#fff}
.room .note{color:#a8b8e8;font-size:20px}
details{border:3px solid #0b0820;background:#100c26;margin-bottom:10px;box-shadow:inset 0 0 0 2px rgba(74,95,201,.6)}
summary{cursor:pointer;padding:10px 14px;color:#ffcd75;font-size:22px}
details p{padding:0 14px 6px}
footer{text-align:center;padding:10px 0 30px;color:#a8b8e8}
.backfoot{display:inline-block;margin-bottom:14px}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
`;
  // Idioma inicial: ?lang= > idioma guardado del juego > inglés.
  // Se aplica antes de pintar para no mostrar el idioma equivocado.
  const headScript = `<script>(function(){try{var q=new URLSearchParams(location.search).get("lang");var s=null;try{s=JSON.parse(localStorage.getItem("orc-shelter-settings-v1")||"null")}catch(e){}var lang=q==="es"||q==="en"?q:(s&&s.lang==="es"?"es":"en");document.documentElement.dataset.lang=lang;document.documentElement.lang=lang;}catch(e){document.documentElement.dataset.lang="en";}})();</` + `script>`;
  const bodyScript = `<script>(function(){
function apply(lang){
  document.documentElement.dataset.lang=lang;
  document.documentElement.lang=lang;
  document.title=lang==="es"?"Ghorzun — Guía completa (/docs)":"Ghorzun — Complete guide (/docs)";
  var back=document.getElementById("back-btn");
  if(back)back.textContent=lang==="es"?"\\u2190 JUEGO":"\\u2190 GAME";
  ["en","es"].forEach(function(c){
    var b=document.getElementById("lang-"+c);
    if(b)b.setAttribute("aria-pressed",c===lang?"true":"false");
  });
}
function choose(lang){
  apply(lang);
  try{
    var s={};try{s=JSON.parse(localStorage.getItem("orc-shelter-settings-v1")||"{}")||{}}catch(e){}
    s.lang=lang;localStorage.setItem("orc-shelter-settings-v1",JSON.stringify(s));
  }catch(e){}
}
document.getElementById("lang-en").addEventListener("click",function(){choose("en")});
document.getElementById("lang-es").addEventListener("click",function(){choose("es")});
apply(document.documentElement.dataset.lang==="es"?"es":"en");
})();</` + `script>`;
  return `<!doctype html>
<html lang="en" data-lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="color-scheme" content="dark" />
    <meta name="theme-color" content="#100c26" />
    <meta name="description" content="Ghorzun complete guide / guía completa: rooms, items, enemies, training tables, quests, offline rules and strategy with the game's real numbers. Salas, ítems, enemigos, entrenamiento, misiones y estrategia." />
    <link rel="icon" href="${favicon}" />
    <title>Ghorzun — Complete guide (/docs)</title>
    ${headScript}
    <style>${css}</style>
  </head>
  <body>
    <header>
      <a id="back-btn" class="btn" href="/">← GAME</a>
      <span class="brand">GHORZUN · DOCS</span>
      <button id="lang-en" class="btn langbtn" type="button" aria-pressed="true" aria-label="English">EN</button>
      <button id="lang-es" class="btn langbtn" type="button" aria-pressed="false" aria-label="Español">ES</button>
    </header>
    <main>
      ${docsBody("en")}
      ${docsBody("es")}
    </main>
    ${bodyScript}
  </body>
</html>
`;
}

await main();
