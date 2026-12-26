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
//         + web/rooms/*.avif (fondos de sala, carga perezosa)
//         (cleanUrls sirve /docs) + web/version.json + funciones
//         web/api/{referrals,gold}.js. Sin SDK de terceros
//         (v0.146): la wallet es la extensión del navegador
//         (EIP-1193/EIP-6963, sin WalletConnect) y conectar o
//         firmar no depende de ningún servidor ajeno.
// (/docs: documentación estilo GitBook generada desde las
// constantes reales del motor, con imágenes del juego.)

import { cp, mkdir, readFile, readdir, rename, rm, stat, symlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { acquireBuildLock, releaseBuildLock } from "./build-lock.ts";
// @ts-expect-error ruta absoluta al plugin ya instalado en el Space
import tailwindPlugin from "/home/hatch/workspace/ts-spaces/orc-shelter/node_modules/bun-plugin-tailwind/index.js";
// Constantes reales del juego para generar /docs sin números a mano.
// @ts-expect-error ruta absoluta al cliente del Space
import {
  BUILD_ORDER, buildGoldCost, ENEMY_ATTACKS, MARKET_AUTO_MIN_PREMIUM_PCT,
  MARKET_AUTO_SURPLUS_PCT, MAX_WORKERS, MAYORDOMO_IRON_COST,
  OFFLINE_CAP_MIN, PRICE_MULT,
  ROOMS, ROOM_MAX_LEVEL, SHOP, START, STATS,
  type EnemyType, type RoomType,
} from "/home/hatch/workspace/ts-spaces/orc-shelter/client/src/game/engine.ts";
// @ts-expect-error ruta absoluta al cliente del Space
import {
  resourceName, roomName, roomShortDesc, shopDesc, shopName,
  statCode, statName, type Lang,
} from "/home/hatch/workspace/ts-spaces/orc-shelter/client/src/game/i18n.ts";
// @ts-expect-error ruta absoluta al cliente del Space
import { GOLD_PURCHASE_CONFIG } from "/home/hatch/workspace/ts-spaces/orc-shelter/client/src/game/gold-config.ts";
// @ts-expect-error ruta absoluta al cliente del Space
import { GAME_VERSION } from "/home/hatch/workspace/ts-spaces/orc-shelter/client/src/game/version.ts";

const HOME = "/home/hatch";
const SPACE_SRC = join(HOME, "workspace/ts-spaces/orc-shelter/client/src");
const SPACE_MODULES = join(HOME, "workspace/ts-spaces/orc-shelter/node_modules");
const ROOT = join(HOME, "workspace/orc-shelter");
// Stage único por pid: antes web-src/ compartido, dos
// builds simultáneos se borraban el stage entre sí.
const STAGE = join(ROOT, `.web-src-${process.pid}`);
const FINAL_DIR = join(ROOT, "web");
// Build atómico: todo se genera en un temporal hermano y solo
// al final, con el manifiesto verificado, se intercambia por
// web/ (rename). Un fallo a mitad (fuentes, bundle, docs) ya
// no deja web/ borrado o mezclando hashes viejos y nuevos.
const OUT_DIR = join(ROOT, `.web-build-${process.pid}`);
// Recuperación de backup huérfano (crash entre rename del
// swap): con el lock tomado ningún build vivo usa esos
// directorios. Si el destino falta, se restaura el backup
// más reciente; si el destino existe, el backup quedó
// superado por el swap completo y se limpia.
async function recoverOrphanBackups(
  target: string, prefix: string,
): Promise<void> {
  const orphans = (await readdir(ROOT)).filter((f) => f.startsWith(prefix));
  if (!orphans.length) return;
  if (!existsSync(target)) {
    const withTime = await Promise.all(orphans.map(async (f) => ({
      f, mtime: (await stat(join(ROOT, f))).mtimeMs,
    })));
    withTime.sort((a, b) => b.mtime - a.mtime);
    await rename(join(ROOT, withTime[0]!.f), target);
    console.log(`recuperado backup huérfano ${withTime[0]!.f} -> ${target}`);
    for (const { f } of withTime.slice(1))
      await rm(join(ROOT, f), { recursive: true, force: true });
  } else {
    for (const f of orphans)
      await rm(join(ROOT, f), { recursive: true, force: true });
    console.log(`limpiados backups huérfanos superados: ${orphans.join(", ")}`);
  }
}
async function cleanupStaleDirs(prefixes: string[]): Promise<void> {
  for (const f of await readdir(ROOT)) {
    if (prefixes.some((p) => f.startsWith(p)) &&
        !f.endsWith(`-${process.pid}`))
      await rm(join(ROOT, f), { recursive: true, force: true });
  }
}


function patch(source: string, from: string | RegExp, to: string, label: string): string {
  const next = source.replace(from, to);
  if (next === source) throw new Error(`Parche no aplicado: ${label}`);
  return next;
}
// v0.603: el bucle de auditoría corrigió el cliente en
// web-src/ (la copia estática ya parcheada) y ese código se
// sincronizó tal cual al Space, así que App.tsx ya trae la
// cabecera localStorage//api/save y no los imports de
// plataforma. Los parches de App solo se aplican si su
// patrón sigue presente; la comprobación final de tokens
// de plataforma sigue siendo obligatoria.
function patchOpt(source: string, from: string | RegExp, to: string, label: string): string {
  const present = typeof from === "string" ? source.includes(from) : from.test(source);
  if (!present) return source;
  return patch(source, from, to, label);
}

async function readCapped(res: Response, cap: number): Promise<Buffer> {
  // v0.336 (bajo 88): cap DURANTE la lectura, no tras bufferizar.
  const declared = Number(res.headers.get("content-length") || 0);
  if (declared > cap) throw new Error("Respuesta demasiado grande");
  if (!res.body) {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > cap) throw new Error("Respuesta demasiado grande");
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > cap) { await reader.cancel(); throw new Error("Respuesta demasiado grande"); }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

async function embeddedFonts(): Promise<string> {
  // v0.220 (auditoría): el CSS remoto ya no se incrusta tal
  // cual. Timeout, topes de tamaño, solo fonts.gstatic.com,
  // magic wOF2 verificado y @font-face reconstruido localmente
  // desde family/style/weight parseados.
  const cssUrl =
    "https://fonts.googleapis.com/css2?family=Press+Start+2P&family=VT323&display=swap";
  const cssRes = await fetch(cssUrl, {
    redirect: "error", // v0.336 bajo 87
    signal: AbortSignal.timeout(10_000),
    headers: {
      "User-Agent":
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
    },
  });
  if (!cssRes.ok) throw new Error(`Fuentes HTTP ${cssRes.status}`);
  const css = (await readCapped(cssRes, 100_000)).toString("utf8");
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
        parsed.hostname !== "fonts.gstatic.com" ||
        parsed.username || parsed.password ||
        (parsed.port && parsed.port !== "443"))
      throw new Error(`Host de fuente no permitido: ${parsed.hostname}`);
    const fontRes = await fetch(url, {
      redirect: "error", signal: AbortSignal.timeout(10_000) });
    if (!fontRes.ok) throw new Error(`Fuente HTTP ${fontRes.status}`);
    const bytes = await readCapped(fontRes, 200_000);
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
  await rm(OUT_DIR, { recursive: true, force: true });
  await mkdir(OUT_DIR, { recursive: true });
  // 1. Copia fresca del cliente del Space a la zona de trabajo.
  await rm(STAGE, { recursive: true, force: true });
  await mkdir(join(STAGE, "game"), { recursive: true });
  for (const f of ["App.tsx", "theme.css"]) {
    await cp(join(SPACE_SRC, f), join(STAGE, f));
  }
  for (const f of ["Shelter.tsx", "engine.ts", "sprites.ts", "i18n.ts", "audio.ts", "wallet.ts", "referrals.ts", "gold.ts", "gold-config.ts", "economy.ts", "roomImages.ts", "version.ts", "fxPixelfx.ts", "social.ts", "MigrationPage.tsx", "StatisticsPage.tsx", "DemoPage.tsx"]) {
    await cp(join(SPACE_SRC, "game", f), join(STAGE, "game", f));
  }
  // v0.420: efectos pixelfx (núcleo + collect-burst/torch).
  await cp(join(SPACE_SRC, "game", "pixelfx"), join(STAGE, "game", "pixelfx"), { recursive: true });
  // Fondos de sala (AVIF ~22 KB, carga perezosa por tipo presente).
  await mkdir(join(STAGE, "assets"), { recursive: true });
  await cp(join(SPACE_SRC, "assets", "rooms"), join(STAGE, "assets", "rooms"), { recursive: true });
  // Logo del token GGOLD (v0.370): App.tsx lo importa y el
  // bundle lo emite como asset; además sale en /token/ con
  // URL estable para logoURI/wallets.
  await cp(join(SPACE_SRC, "assets", "ggold-logo.png"), join(STAGE, "assets", "ggold-logo.png"));
  if (!existsSync(join(STAGE, "node_modules"))) {
    await symlink(SPACE_MODULES, join(STAGE, "node_modules"), "dir");
  }

  // 2. App.tsx: servidor -> localStorage (misma partida, mismas ganancias
  //    offline: el motor ya las calcula desde lastSeen al cargar).
  let app = await readFile(join(STAGE, "App.tsx"), "utf8");
  app = patchOpt(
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
`,
    "imports de plataforma",
  );
  app = patchOpt(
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
  app = patchOpt(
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
  // v0.336: App ya importa currentWalletAddress (#110).
  if (!app.includes("currentWalletAddress, disconnectWallet")) {
    app = patchOpt(
      app,
      "  disconnectWallet, ensureWalletChain, getWalletToken,",
      "  currentWalletAddress, disconnectWallet, ensureWalletChain, getWalletToken,",
      "import currentWalletAddress para /api/save",
    );
  }
  app = patchOpt(
    app,
    "      if (token) await api.revokeSession({ token }).catch(() => undefined);",
    "      // Web estática: disconnectWallet revoca en /api/gold y /api/referrals.",
    "revocación de sesión del Space",
  );
  app = patchOpt(
    app,
    `      const book = JSON.stringify({ v: 2, saves: saveBookRef.current });
      save.mutate(book, {
        onSuccess: () => {
          saveFailuresRef.current = 0;
          setSaveError(false);
        },
        onError: () => {
          // v0.311 (run-5 UI): el pendiente NO se pierde al
          // fallar el flush; vuelve a dirty, se avisa y se
          // reintenta solo con backoff (5s..60s).
          dirtyRef.current = true;
          setSaveError(true);
          const delay = Math.min(
            60_000, 5_000 * 2 ** saveFailuresRef.current);
          saveFailuresRef.current += 1;
          window.clearTimeout(saveRetryTimerRef.current);
          saveRetryTimerRef.current = window.setTimeout(
            () => flushSaveRef.current(), delay);
        },
      });`,
    `      const book = JSON.stringify({ v: 2, saves: saveBookRef.current });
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
      }`,
    "autoguardado del libro",
  );
  app = patchOpt(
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
  // referencia como rooms/<nombre>-<hash>.avif y se descargan solo
  // los de las salas presentes; deploy-vercel.py los sube).
  await rm(join(OUT_DIR, "rooms"), { recursive: true, force: true });
  await mkdir(join(OUT_DIR, "rooms"), { recursive: true });
  let roomImages = 0;
  for (const output of result.outputs) {
    if (output.path.endsWith(".js")) js = await output.text();
    else if (output.path.endsWith(".css")) css = await output.text();
    else if (output.path.endsWith(".avif") || output.path.endsWith(".png")) {
      const name = output.path.split("/").pop() ?? "";
      if (!name) throw new Error(`Asset sin nombre: ${output.path}`);
      await writeFile(join(OUT_DIR, "rooms", name), Buffer.from(await output.arrayBuffer()));
      if (output.path.endsWith(".avif")) roomImages++;
    } else throw new Error(`Salida inesperada del bundle: ${output.path}`);
  }
  if (roomImages !== 30) throw new Error(`Fondos de sala esperados 30 (29 salas + roca, v0.470 mayordomo), salieron ${roomImages}`);
  console.log(`OK ${join(OUT_DIR, "rooms")}: ${roomImages} fondos de sala AVIF`);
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
  // v0.614 (orden del usuario): favicon e información del
  // sitio mejorados — título, descripción, Open Graph,
  // Twitter, JSON-LD, manifest, robots y sitemap. Los
  // archivos viven en assets/ (make-site-assets.py) y se
  // copian tal cual; deploy-vercel.py los sube.
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="color-scheme" content="dark" />
    <meta name="theme-color" content="#100c26" />
    <title>Ghorzun (Beta) — Neo-Retro Orc Shelter Game</title>
    <meta name="description" content="Ghorzun is a neo-retro 16-bit pixel art shelter management game: dig rooms underground, assign orcs with different skills, manage food, water, energy and gold, trade in the shop and market, and defend your tribe. Beta phase — play in your browser with your extension wallet (Base Sepolia testnet). / Gestiona tu refugio subterráneo de orcos en pixel art neo-retro 16-bit. Fase Beta." />
    <meta name="keywords" content="Ghorzun, orc shelter, pixel art game, 16-bit, management game, idle game, browser game, Base Sepolia, GGOLD" />
    <meta name="author" content="Ghorzun" />
    <meta name="robots" content="index, follow" />
    <meta name="application-name" content="Ghorzun" />
    <link rel="canonical" href="https://orc-shelter.vercel.app/" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png" />
    <link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/site.webmanifest" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Ghorzun" />
    <meta property="og:title" content="Ghorzun (Beta) — Neo-Retro Orc Shelter Game" />
    <meta property="og:description" content="Dig rooms underground, assign orcs with different skills, manage food, water, energy and gold, and defend your tribe in neo-retro 16-bit pixel art. Beta phase." />
    <meta property="og:url" content="https://orc-shelter.vercel.app/" />
    <meta property="og:image" content="https://orc-shelter.vercel.app/og-image.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="Ghorzun — neo-retro orc shelter rooms in pixel art" />
    <meta property="og:locale" content="en_US" />
    <meta property="og:locale:alternate" content="es_ES" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="Ghorzun (Beta) — Neo-Retro Orc Shelter Game" />
    <meta name="twitter:description" content="Dig rooms underground, assign orcs, manage resources and gold, and defend your tribe in neo-retro 16-bit pixel art. Beta phase." />
    <meta name="twitter:image" content="https://orc-shelter.vercel.app/og-image.png" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="Ghorzun" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"VideoGame","name":"Ghorzun","alternateName":"Ghorzun — Orc Shelter","url":"https://orc-shelter.vercel.app/","image":"https://orc-shelter.vercel.app/og-image.png","description":"Neo-retro 16-bit pixel art shelter management game: dig rooms underground, assign orcs with different skills, manage food, water, energy and gold. Beta phase.","genre":["Management","Simulation","Idle"],"gamePlatform":"Web browser","applicationCategory":"Game","operatingSystem":"Any","inLanguage":["en","es"],"offers":{"@type":"Offer","price":"0","priceCurrency":"USD","availability":"https://schema.org/InStock"}}</script>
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

  // 7. /docs: documentación estilo GitBook (EN/ES) con imágenes
  //    del juego; el JS va externo en /docs.js (CSP script-src self).
  // /migration (v0.336): misma app, ruta /migration.
  const migrationPath = join(OUT_DIR, "migration.html");
  await writeFile(migrationPath,
    html.replace("<title>Ghorzun (Beta) — Neo-Retro Orc Shelter Game</title>", "<title>Ghorzun — Migration</title>"));
  console.log(`OK ${migrationPath}: página /migration`);
  // /statistics (v0.529): misma app, ruta /statistics.
  const statisticsPath = join(OUT_DIR, "statistics.html");
  await writeFile(statisticsPath,
    html.replace("<title>Ghorzun (Beta) — Neo-Retro Orc Shelter Game</title>", "<title>Ghorzun — Statistics</title>"));
  console.log(`OK ${statisticsPath}: página /statistics`);
  // /demo (v0.582): misma app, ruta /demo (demostración de
  // movimientos con nombre, ms y dirección de cada actor).
  const demoPath = join(OUT_DIR, "demo.html");
  await writeFile(demoPath,
    html.replace("<title>Ghorzun (Beta) — Neo-Retro Orc Shelter Game</title>", "<title>Ghorzun — Demo</title>"));
  console.log(`OK ${demoPath}: página /demo`);
  const docs = buildDocsHtml(fontsCss);
  const docsPath = join(OUT_DIR, "docs.html");
  await writeFile(docsPath, docs.html);
  console.log(`OK ${docsPath}: ${Buffer.byteLength(docs.html)} bytes`);
  const docsJsPath = join(OUT_DIR, "docs.js");
  await writeFile(docsJsPath, docs.js);
  console.log(`OK ${docsJsPath}: ${Buffer.byteLength(docs.js)} bytes`);

  // 7a. /version.json: versión desplegada para el banner de
  // actualización del juego (se sirve sin caché desde
  // deploy-vercel.py; el cliente la compara con su GAME_VERSION
  // embebida y avisa si hay una mayor).
  const versionPath = join(OUT_DIR, "version.json");
  await writeFile(versionPath, JSON.stringify({ version: GAME_VERSION }) + "\n");
  console.log(`OK ${versionPath}: versión ${GAME_VERSION}`);

  // 7a3. Favicon e información del sitio (v0.614): iconos,
  // imagen OG, manifest, robots y sitemap desde assets/.
  for (const name of ["favicon.svg", "favicon.ico", "favicon-32.png",
      "apple-touch-icon.png", "icon-192.png", "icon-512.png",
      "og-image.png"]) {
    await cp(join(ROOT, "assets", name), join(OUT_DIR, name));
  }
  await writeFile(join(OUT_DIR, "site.webmanifest"),
    JSON.stringify({
      name: "Ghorzun — Neo-Retro Orc Shelter Game",
      short_name: "Ghorzun",
      description:
        "Neo-retro 16-bit pixel art orc shelter management game. Beta phase.",
      lang: "en",
      start_url: "/",
      scope: "/",
      display: "standalone",
      background_color: "#100c26",
      theme_color: "#100c26",
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/apple-touch-icon.png", sizes: "180x180",
          type: "image/png" },
      ],
    }, null, 2) + "\n");
  await writeFile(join(OUT_DIR, "robots.txt"),
    "User-agent: *\nAllow: /\n" +
    "Sitemap: https://orc-shelter.vercel.app/sitemap.xml\n");
  await writeFile(join(OUT_DIR, "sitemap.xml"),
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    "  <url><loc>https://orc-shelter.vercel.app/</loc></url>\n" +
    "  <url><loc>https://orc-shelter.vercel.app/docs</loc></url>\n" +
    "  <url><loc>https://orc-shelter.vercel.app/statistics</loc></url>\n" +
    "</urlset>\n");
  console.log("OK favicon/OG/manifest/robots/sitemap copiados");

  // 7a2. Token GGOLD (v0.370): logo y metadatos con URL
  // estable (/token/ggold-logo.png y /token/ggold.json), los
  // que apuntan logoURI/contractURI del contrato y leen las
  // wallets al añadir el token.
  await mkdir(join(OUT_DIR, "token"), { recursive: true });
  await cp(
    join(SPACE_SRC, "assets", "ggold-logo.png"),
    join(OUT_DIR, "token", "ggold-logo.png"),
  );
  await writeFile(
    join(OUT_DIR, "token", "ggold.json"),
    JSON.stringify({
      name: "Ghorzun Gold",
      symbol: "GGOLD",
      decimals: 18,
      description:
        "Ghorzun Gold (GGOLD) is the gold token of Ghorzun, " +
        "the neo-retro 16-bit pixel orc shelter game. It backs " +
        "the in-game Bank gold balance 1:1 on Base Sepolia testnet.",
      image: "https://orc-shelter.vercel.app/token/ggold-logo.png",
      external_url: "https://orc-shelter.vercel.app",
    }, null, 2) + "\n",
  );
  console.log(`OK ${join(OUT_DIR, "token")}: logo y metadatos GGOLD`);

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
  // atómica en el servidor). Supabase única fuente (v0.473).
  await cp(join(ROOT, "api", "social.js"), join(OUT_DIR, "api", "social.js"));
  console.log(`OK ${join(OUT_DIR, "api", "social.js")}: función social copiada`);
  // 7b4. Partidas por wallet v0.243: /api/save guarda/carga la
  // partida solo en Supabase (ghorzun_saves, v0.473).
  await cp(join(ROOT, "api", "save.js"), join(OUT_DIR, "api", "save.js"));
  console.log(`OK ${join(OUT_DIR, "api", "save.js")}: función de partidas copiada`);
  // 7b5. Estadísticas v0.529: /api/statistics agrega cadena
  // (contadores/eventos de los Bancos) + partidas de Supabase
  // con caché de 10 min para la página /statistics.
  await cp(join(ROOT, "api", "statistics.js"), join(OUT_DIR, "api", "statistics.js"));
  console.log(`OK ${join(OUT_DIR, "api", "statistics.js")}: función de estadísticas copiada`);

  // 7c. Sin bundle de SDK de terceros (v0.146): se borran los
  // bundles anteriores para que el despliegue no suba ninguno.
  const { readdir } = await import("node:fs/promises");
  for (const f of await readdir(OUT_DIR)) {
    if (/^privy-sdk-.*\.js$/.test(f))
      await rm(join(OUT_DIR, f), { force: true });
  }
  // 8. Manifiesto + intercambio atómico con web/. Se verifica
  // que el temporal está completo ANTES de tocar web/: si
  // falta algo, web/ anterior queda intacto y se aborta.
  const manifest: string[] = [];
  async function collect(dir: string, prefix: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await collect(join(dir, entry.name), rel);
      else if (entry.isFile()) manifest.push(rel);
      else throw new Error(`Entrada no regular en el build: ${rel}`);
    }
  }
  await collect(OUT_DIR, "");
  manifest.sort();
  const required = [
    "index.html", "docs.html", "migration.html", "statistics.html",
    "demo.html", "docs.js", "version.json",
    "api/referrals.js", "api/gold.js", "api/social.js",
    "api/save.js", "api/statistics.js",
    "token/ggold-logo.png", "token/ggold.json",
    "favicon.svg", "favicon.ico", "favicon-32.png",
    "apple-touch-icon.png", "icon-192.png", "icon-512.png",
    "og-image.png", "site.webmanifest", "robots.txt",
    "sitemap.xml",
    jsName, cssName,
  ];
  for (const f of required) {
    if (!manifest.includes(f))
      throw new Error(`Build incompleto, falta ${f}: web/ no se toca`);
  }
  const roomCount = manifest.filter(
    (f) => /^rooms\/[a-z0-9-]+\.avif$/.test(f)).length;
  if (roomCount !== 30)
    throw new Error(`Build incompleto: ${roomCount} fondos de sala, web/ no se toca`);
  await writeFile(join(OUT_DIR, "build-manifest.json"),
    JSON.stringify({ version: GAME_VERSION, files: manifest }, null, 2) + "\n");
  const backup = join(ROOT, `.web-old-${process.pid}`);
  await rm(backup, { recursive: true, force: true });
  let moved = false;
  try {
    await rename(FINAL_DIR, backup);
    moved = true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  try {
    await rename(OUT_DIR, FINAL_DIR);
  } catch (err) {
    if (moved) await rename(backup, FINAL_DIR); // restaurar anterior
    throw err;
  }
  await rm(backup, { recursive: true, force: true });
  console.log(
    `OK ${FINAL_DIR}: intercambio atómico, ${manifest.length + 1} archivos (manifiesto build-manifest.json)`,
  );
  console.log(
    `Banco activo: BankV8 ${GOLD_PURCHASE_CONFIG.bankV8Address} bloque ${GOLD_PURCHASE_CONFIG.bankV8DeployBlock} (wallet por jugador v0.647; factory ${GOLD_PURCHASE_CONFIG.walletFactoryAddress}; GGOLD ${GOLD_PURCHASE_CONFIG.ggoldTokenAddress})`,
  );
}



// ------------------------------------------------------------------
// /docs — documentación estilo GitBook (v0.291, orden del
// usuario: «la documentación creala con gitbook, trata de no
// colocar información innecesaria que no necesiten saber los
// usuarios, agrega las imágenes de las cosas»).
//
// Menú lateral por secciones, buscador y páginas cortas solo con
// lo que el jugador necesita: nada de contratos, economía
// interna, probabilidades ni tablas de balance. Imágenes reales
// del juego: fondos de sala (web/rooms/*.avif, ya desplegados),
// enemigos NV1/NV2/NV3, iconos de ítems y orcos (PNG en
// docs-assets/, exportados de sprites.ts con
// export-docs-sprites.ts y embebidos en base64).
// EN/ES en el mismo archivo; el JS va en /docs.js externo
// porque la CSP del despliegue es script-src 'self' (el script
// inline anterior quedaba bloqueado en producción).
// ------------------------------------------------------------------

import { readFileSync, readdirSync } from "node:fs";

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

/** Sprite PNG embebido (docs-assets/<nombre>.png). */
const spriteCache = new Map<string, string>();
function sprite(name: string): string {
  const hit = spriteCache.get(name);
  if (hit) return hit;
  const bytes = readFileSync(join(ROOT, "docs-assets", `${name}.png`));
  const url = `data:image/png;base64,${bytes.toString("base64")}`;
  spriteCache.set(name, url);
  return url;
}
const img = (name: string, alt: string, cls = "") =>
  `<img class="px ${cls}" src="${sprite(name)}" alt="${esc(alt)}" loading="lazy">`;
const icon = (name: string, alt = "") => img(`icon-${name}`, alt, "ico");

/** Fondo de sala ya desplegado en /rooms/<tipo>-<hash>.avif. */
let roomFiles: string[] | null = null;
function roomImg(type: RoomType, alt: string): string {
  roomFiles ??= readdirSync(join(OUT_DIR, "rooms"));
  const file = roomFiles.find((f) => f.startsWith(`${type}-`));
  if (!file) throw new Error(`Falta el fondo de sala ${type} en web/rooms/`);
  return `<img class="roomimg" src="/rooms/${file}" alt="${esc(alt)}" loading="lazy">`;
}

interface DocPage {
  id: string;
  group: { en: string; es: string };
  title: { en: string; es: string };
}
const G_START = { en: "Getting started", es: "Empezar" };
const G_SHELTER = { en: "Your shelter", es: "Tu refugio" };
const G_COMBAT = { en: "Combat", es: "Combate" };
const G_ECONOMY = { en: "Economy", es: "Economía" };
const G_MORE = { en: "More", es: "Más" };
const DOC_PAGES: DocPage[] = [
  { id: "welcome", group: G_START, title: { en: "Welcome to Ghorzun", es: "Bienvenido a Ghorzun" } },
  { id: "start", group: G_START, title: { en: "First steps", es: "Primeros pasos" } },
  { id: "resources", group: G_START, title: { en: "Resources", es: "Recursos" } },
  { id: "rooms", group: G_SHELTER, title: { en: "Rooms", es: "Salas" } },
  { id: "orcs", group: G_SHELTER, title: { en: "Orcs & skills", es: "Orcos y habilidades" } },
  { id: "enemies", group: G_COMBAT, title: { en: "Enemies", es: "Enemigos" } },
  { id: "defense", group: G_COMBAT, title: { en: "Defending your shelter", es: "Defender tu refugio" } },
  { id: "coins", group: G_ECONOMY, title: { en: "Iron & gold", es: "Hierro y oro" } },
  { id: "items", group: G_ECONOMY, title: { en: "Shop & items", es: "Tienda e ítems" } },
  { id: "market", group: G_ECONOMY, title: { en: "Market, trade & clan", es: "Mercado, comercio y clan" } },
  { id: "bank", group: G_ECONOMY, title: { en: "The Bank", es: "El Banco" } },
  { id: "missions", group: G_MORE, title: { en: "Quests", es: "Misiones" } },
  { id: "invites", group: G_MORE, title: { en: "Invite friends", es: "Invitar amigos" } },
  { id: "offline", group: G_MORE, title: { en: "While you're away", es: "Sin conexión" } },
  { id: "faq", group: G_MORE, title: { en: "FAQ", es: "Preguntas frecuentes" } },
];

const p = (html: string) => `<p>${html}</p>`;
const ul = (items: string[]) =>
  `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`;
const h3 = (text: string) => `<h3>${esc(text)}</h3>`;
const callout = (html: string) => `<div class="callout">${html}</div>`;

/** Nota corta extra por sala (solo donde la línea corta no basta). */
const ROOM_NOTES: Partial<Record<RoomType, { en: string; es: string }>> = {
  forja: {
    en: "Needs a Mine built first and uses minerals while it works.",
    es: "Necesita una Mina construida y consume minerales al trabajar.",
  },
  entrenamiento: {
    en: "Send an orc for 30–60 min: it comes back with +1 Strength, Agility or Efficiency, at random.",
    es: "Manda un orco 30–60 min: vuelve con +1 de Fuerza, Agilidad o Eficiencia, al azar.",
  },
  biblioteca: {
    en: "Send an orc for 30–60 min: it comes back with +1 Intelligence, Charisma or Luck, at random.",
    es: "Manda un orco 30–60 min: vuelve con +1 de Inteligencia, Carisma o Suerte, al azar.",
  },
  armeria: {
    en: "Crafts a random gear piece over time (common, uncommon or rare). At lv5 there is a very small chance of epic or legendary. Epic and above are otherwise gold-shop only.",
    es: "Fabrica una pieza de equipo al azar con tiempo (común, no común o rara). En nv5 hay una probabilidad muy baja de épico o legendario. De épico en adelante, si no, solo en la tienda por oro.",
  },
  laboratorio: {
    en: "Brews potions on its own: vigor, joy, production and guard. They go to your inventory.",
    es: "Produce pociones sola: vigor, alegría, producción y guardia. Van a tu inventario.",
  },
  tesoreria: {
    en: "Deposit iron from its panel: it is safe from theft and earns slow interest. You can withdraw it whenever you want.",
    es: "Deposita hierro desde su panel: queda protegido del robo y genera interés lento. Puedes retirarlo cuando quieras.",
  },
  guarderia: {
    en: "Orcs are mammals. Pregnancy is rare and cannot be forced: two orcs flirt, go to a dormitory, and maybe she gets pregnant — or maybe not. The mother rests until the baby is old enough, and the baby inherits skills from its parents. Nannies present make pregnancy more likely (+6% each), gestation and care shorter (-15% with 1, -30% with 2) and the baby stronger (+1 in 2 skills per nanny).",
    es: "Los orcos son mamíferos. El embarazo es raro y no se puede forzar: dos orcos se coquetean, van a un dormitorio y puede que ella quede embarazada… o puede que no. La madre descansa hasta que el bebé tenga edad adecuada, y el bebé hereda habilidades de sus padres. Con niñeras presentes el embarazo es más probable (+6% por niñera), la gestación y la crianza tardan menos (-15% con 1, -30% con 2) y el bebé nace con mejores habilidades (+1 en 2 por niñera).",
  },
  torre: {
    en: "Lookouts patrol corridors and rooms. If a room with no defenders is attacked, they run there armed to defend it.",
    es: "Los vigías patrullan pasillos y salas. Si atacan una sala sin defensores, salen corriendo con sus armas a defenderla.",
  },
  prision: {
    en: "Defeated goblin and orc raiders are captured here: recruit them into your tribe or sell them for iron. Each police orc present raises capture (+8%), raises the sale price (+15%) and cuts escapes (3%/h per prisoner with no police, 1%/h with 1, none with 2).",
    es: "Los goblins y orcos saqueadores derrotados quedan capturados aquí: únelos a tu tribu o véndelos por hierro. Cada policía presente sube la captura (+8%), encarece la venta (+15%) y reduce las fugas (3%/h por prisionero sin policías, 1%/h con 1, ninguna con 2).",
  },
  estar: {
    en: "Not a job: orcs on break come here on their own to sit, chat and recover faster.",
    es: "No es un trabajo: los orcos de break vienen solos a sentarse, charlar y recuperarse más rápido.",
  },
  templo: {
    en: "Orcs come to confess, pray or attend mass and leave happier. With the priest present visits are more frequent and happier (+4), and the blessing gives +20 plus 4 per temple level.",
    es: "Los orcos vienen a confesarse, pedir o asistir a misa y salen más felices. Con el padre presente las visitas son más frecuentes y dan +4 de felicidad, y la bendición da +20 más 4 por nivel del templo.",
  },
  clanes: {
    en: "With the Herald present, ally defense gains +2% per hall level and the weekly clan quest pays +10% more iron per level when claimed.",
    es: "Con el Heraldo presente, la defensa aliada suma +2% por nivel de la sala y la misión semanal de clan rinde +10% de hierro por nivel al reclamarla.",
  },
  expedicion: {
    en: "With the Guide present at departure, expeditions bring +10% loot per hall level and have fewer wounds (-10% chance per level).",
    es: "Con el Guía presente al salir, las expediciones traen +10% de botín por nivel de la sala y tienen menos heridos (-10% de probabilidad por nivel).",
  },
  mayordomo: {
    en: "Unique premium room: 1,000 iron + 50 gold to build, 1 gold per active day. The butler auto-assigns orcs by skill, watches food, water, sleep and health, brings defenders and makes the wounded flee at the health % you choose. Set priorities in its panel. Staff: 1 orc LV 5+ with INT and CHA at least 5.",
    es: "Sala premium única: 1.000 de hierro + 50 de oro al construirla, 1 de oro por día activo. El mayordomo auto-asigna orcos según su habilidad, cuida comida, agua, sueño y salud, trae defensores y hace huir a los heridos según la vida que elijas. Prioridades en su panel. Personal: 1 orco nivel 5+ con INT y CAR mínimo 5.",
  },
  fundicion: {
    en: "One per shelter, player LV 15+. Only orcs LV 10+ with at least 8 in 3 skills can work here. It slowly refines iron, minerals and water into gold; claim it from 1 gold.",
    es: "Solo una por refugio, jugador nivel 15+. Solo trabajan orcos nivel 10+ con mínimo 8 en 3 habilidades. Refina hierro, minerales y agua en oro muy despacio; reclámalo desde 1 de oro.",
  },
};

function roomsPage(lang: Lang): string {
  const cards = BUILD_ORDER.map((type) => {
    const def = ROOMS[type];
    const name = roomName(lang, type);
    // Mayordomo (v0.470): hierro fijo, sin "desde".
    const cost = type === "mayordomo"
      ? MAYORDOMO_IRON_COST
      : Math.round(def.cost * PRICE_MULT);
    const goldCost = buildGoldCost(type);
    const meta = [
      // v0.301: precio real = "desde": buildCost sube con cada
      // sala construida; la Fundición además cuesta oro.
      `${icon("hierro")} ${type === "mayordomo" ? "" : `${T(lang, "from", "desde")} `}${fmt(lang, cost, 0)} ${T(lang, "iron", "de hierro")}${goldCost ? ` + ${icon("oro")} ${fmt(lang, goldCost, 0)} ${T(lang, "gold", "de oro")}` : ""}`,
      def.stat ? `${T(lang, "Best with", "Rinde con")} ${statName(lang, def.stat)}` : "",
    ].filter(Boolean).join(" · ");
    const note = ROOM_NOTES[type];
    return `<article class="card roomcard">${roomImg(type, name)}
      <div class="cardbody"><h4>${esc(name)}</h4>
      <p class="short">${esc(roomShortDesc(lang, type))}</p>
      ${note ? `<p>${esc(note[lang])}</p>` : ""}
      <p class="meta">${meta}</p></div></article>`;
  }).join("");
  return [
    p(T(lang,
      `Tap the rock to dig a new room and tap a built room to assign orcs, upgrade or demolish it. Each room holds up to <b>${MAX_WORKERS} orcs</b> and goes up to <b>level ${ROOM_MAX_LEVEL}</b>: higher level, more production. Upgrading to level 5 also costs some gold and requires a built Treasury.`,
      `Toca la roca para excavar una sala nueva y toca una sala construida para asignar orcos, mejorarla o demolerla. Cada sala admite hasta <b>${MAX_WORKERS} orcos</b> y sube hasta <b>nivel ${ROOM_MAX_LEVEL}</b>: a más nivel, más producción. Subir a nivel 5 también cuesta algo de oro y requiere la Tesorería construida.`)),
    p(T(lang,
      "The more rooms you have, the more the next one costs, so build in a sensible order. Demolishing refunds most of what you invested.",
      "Cuantas más salas tengas, más cuesta la siguiente, así que construye en un orden sensato. Demoler devuelve la mayor parte de lo invertido.")),
    `<div class="grid rooms">${cards}</div>`,
  ].join("");
}

const ENEMY_ORDER: EnemyType[] = [
  "rata", "aranas", "incendio", "escorpion", "goblin",
  "babosa", "murcielago", "saqueador", "espectro", "troll",
];
const ENEMY_NAMES: Record<EnemyType, { en: string; es: string }> = {
  incendio: { en: "Fire", es: "Incendio" },
  aranas: { en: "Cave spiders", es: "Arañas de cueva" },
  rata: { en: "Cave rat", es: "Rata de cueva" },
  goblin: { en: "Goblin raider", es: "Goblin saqueador" },
  saqueador: { en: "Orc raider", es: "Orco saqueador" },
  murcielago: { en: "Giant bat", es: "Murciélago gigante" },
  troll: { en: "Cavern troll", es: "Troll de las cavernas" },
  escorpion: { en: "Crystal scorpion", es: "Escorpión de cristal" },
  babosa: { en: "Acid slug", es: "Babosa ácida" },
  espectro: { en: "Mine specter", es: "Espectro de la mina" },
};

function enemiesPage(lang: Lang): string {
  const cards = ENEMY_ORDER.map((type) => {
    const name = ENEMY_NAMES[type][lang];
    const levels = ([1, 2, 3] as const).map((lvl) => {
      const atk = ENEMY_ATTACKS[type][lvl];
      const label = lvl === 3
        ? T(lang, "LV3 BOSS", "NV3 JEFE")
        : T(lang, `LV${lvl}`, `NV${lvl}`);
      return `<div class="lvl">${img(`enemy-${type}-${lvl}`, `${name} ${label}`, "enemyimg")}
        <div><b>${label} · ${esc(atk.name[lang])}</b><br>${esc(atk.desc[lang])}</div></div>`;
    }).join("");
    return `<article class="card enemycard"><h4>${esc(name)}</h4>${levels}</article>`;
  }).join("");
  return [
    p(T(lang,
      "Enemies walk into your shelter and attack a room. <b>4 to 8 appear a day, at different hours</b> (one every 3 to 6 hours). Each one comes in <b>three levels</b>: LV1, LV2 (elite) and LV3 (boss, much tougher and its attacks also hit neighboring rooms). Every level has its own special attack. Defeating them gives iron, and sometimes gold.",
      "Los enemigos entran caminando a tu refugio y atacan una sala. <b>Aparecen de 4 a 8 por día, en horas distintas</b> (uno cada 3 a 6 horas). Cada uno viene en <b>tres niveles</b>: NV1, NV2 (élite) y NV3 (jefe, mucho más duro y sus ataques también alcanzan las salas vecinas). Cada nivel tiene su ataque especial. Derrotarlos da hierro y, a veces, oro.")),
    p(T(lang,
      "New enemy types appear as your shelter grows, and the deeper you dig, the tougher they get.",
      "Los tipos nuevos aparecen según crece tu refugio, y cuanto más profundo excaves, más duros se vuelven.")),
    `<div class="grid enemies">${cards}</div>`,
  ].join("");
}

/** Descripciones cortas de caja/cofre (sin valor esperado interno). */
const ITEM_DESC_OVERRIDE: Record<string, { en: string; es: string }> = {
  caja_sorpresa: {
    en: "A surprise: gear, iron, potions or resources.",
    es: "Una sorpresa: equipo, hierro, pociones o recursos.",
  },
  cofre_guerra: {
    en: "A random +3 gear item, a greater potion and some iron.",
    es: "Un equipo +3 al azar, una poción mayor y algo de hierro.",
  },
};
const RARITY_LABEL: Record<string, { en: string; es: string }> = {
  comun: { en: "Common", es: "Común" },
  poco_comun: { en: "Uncommon", es: "No común" },
  raro: { en: "Rare", es: "Raro" },
  epico: { en: "Epic", es: "Épico" },
  legendario: { en: "Legendary", es: "Legendario" },
  mitico: { en: "Mythic", es: "Mítico" },
};

function itemsPage(lang: Lang): string {
  const cats: { id: string; title: { en: string; es: string } }[] = [
    { id: "equipo", title: { en: "Gear", es: "Equipo" } },
    { id: "consumibles", title: { en: "Consumables", es: "Consumibles" } },
    { id: "recursos", title: { en: "Resources", es: "Recursos" } },
    { id: "cajas", title: { en: "Crates", es: "Cajas" } },
    { id: "mejoras", title: { en: "Permanent upgrades", es: "Mejoras permanentes" } },
  ];
  const sections = cats.map((cat) => {
    const items = SHOP.filter((i) => i.category === cat.id).map((item) => {
      const name = shopName(lang, item.id);
      const desc = ITEM_DESC_OVERRIDE[item.id]?.[lang] ?? shopDesc(lang, item.id);
      const source = item.armoryOnly
        ? T(lang, "Armory", "Armería")
        : item.labOnly
          ? T(lang, "Laboratory", "Laboratorio")
          : item.id === "festin_tribu"
            // Precio real según tamaño de tribu: 4 + 1/8 orcos.
            ? `${icon("oro")} ${T(lang, "5–12 gold, by tribe size", "5–12 de oro, según el tamaño de la tribu")}`
            : item.priceGrowth
              ? `${icon("oro")} ${T(lang, "from", "desde")} ${fmt(lang, item.price, 0)} ${T(lang, "gold, rises each purchase", "de oro, sube cada compra")}`
              : `${icon("oro")} ${fmt(lang, item.price, 0)} ${T(lang, "gold", "de oro")}`;
      const rarity = item.rarity
        ? ` <span class="rarity r-${item.rarity}">${esc(RARITY_LABEL[item.rarity]?.[lang] ?? item.rarity)}</span>`
        : "";
      return `<article class="card itemcard">${icon(item.icon, name)}
        <div><h4>${esc(name)}${rarity}</h4><p>${esc(desc)}</p>
        <p class="meta">${source}</p></div></article>`;
    }).join("");
    return `${h3(cat.title[lang])}<div class="grid items">${items}</div>`;
  }).join("");
  return [
    p(T(lang,
      "The shop sells gear, potions, resources, crates and permanent upgrades for <b>gold</b>. Gear is equipped on an orc from its card and boosts one skill. Potions for a single orc are used from that orc's card.",
      "La tienda vende equipo, pociones, recursos, cajas y mejoras permanentes por <b>oro</b>. El equipo se pone a un orco desde su ficha y sube una habilidad. Las pociones para un orco se usan desde su ficha.")),
    p(T(lang,
      "Common, uncommon and rare gear is crafted in the <b>Armory</b>; lab potions come from the <b>Laboratory</b>. Epic, legendary and mythic gear is sold in the shop.",
      "El equipo común, no común y raro se fabrica en la <b>Armería</b>; las pociones de laboratorio salen del <b>Laboratorio</b>. El equipo épico, legendario y mítico se vende en la tienda.")),
    sections,
  ].join("");
}

function pageBody(lang: Lang, id: string): string {
  switch (id) {
    case "welcome": return [
      `<div class="hero">${roomImg("cocina", T(lang, "An orc kitchen", "Una cocina de orcos"))}
        <div class="heroorcs">${img("orc-cocina", T(lang, "Orc cook", "Orco cocinero"))}${img("orc-forja", T(lang, "Orc smith", "Orco herrero"))}${img("orc-mina", T(lang, "Orc miner", "Orco minero"))}${img("orc-entrenamiento", T(lang, "Orc fighter", "Orco luchador"))}</div></div>`,
      p(T(lang,
        "You lead a tribe of orcs digging an underground shelter. Build rooms, give every orc a job that fits its skills, keep food, water and energy flowing, and defend the cave when something nasty walks in.",
        "Lideras una tribu de orcos que excava un refugio subterráneo. Construye salas, da a cada orco un trabajo acorde a sus habilidades, mantén comida, agua y energía en positivo y defiende la cueva cuando entre algo desagradable.")),
      p(T(lang,
        "There is no final boss: grow your tribe, dig deeper, complete quests and make your shelter stronger.",
        "No hay jefe final: haz crecer tu tribu, excava más profundo, completa misiones y haz tu refugio más fuerte.")),
      callout(T(lang,
        "<b>Landscape is recommended</b> on a phone, but portrait works too: just scroll down.",
        "<b>Horizontal es lo recomendado</b> en el teléfono, pero en vertical también se juega: desplázate hacia abajo.")),
    ].join("");
    case "start": return [
      p(T(lang,
        `You start with <b>6 orcs</b>, <b>${fmt(lang, START.hierro, 0)} iron</b>, <b>${fmt(lang, START.oro, 0)} gold</b> and four rooms already dug: Kitchen, Distillery, Generator and Dormitory.`,
        `Empiezas con <b>6 orcos</b>, <b>${fmt(lang, START.hierro, 0)} de hierro</b>, <b>${fmt(lang, START.oro, 0)} de oro</b> y cuatro salas ya excavadas: Cocina, Destilería, Generador y Dormitorio.`)),
      `<ol class="steps">${[
        T(lang, "<b>Assign orcs by skill.</b> Tap a room and put orcs whose best skill matches the room (the room card tells you which).",
          "<b>Asigna orcos por habilidad.</b> Toca una sala y pon orcos cuya mejor habilidad coincida con la sala (su tarjeta te dice cuál)."),
        T(lang, "<b>Watch the top bar.</b> Food, water and energy must stay positive. Long-press a resource to see what you produce and consume.",
          "<b>Vigila la barra superior.</b> Comida, agua y energía deben quedar en positivo. Deja presionado un recurso para ver cuánto produces y consumes."),
        T(lang, "<b>Dig new rooms</b> by tapping the rock. A Workshop earns iron early; a Radio brings new orcs.",
          "<b>Excava salas nuevas</b> tocando la roca. Un Taller gana hierro pronto; una Radio trae orcos nuevos."),
        T(lang, "<b>Claim quests and objectives</b> for iron and gold, and check ANNOUNCEMENTS for what's new.",
          "<b>Reclama misiones y objetivos</b> por hierro y oro, y mira ANUNCIOS para ver las novedades."),
        T(lang, "<b>When an enemy attacks</b>, make sure the room has defenders — or lookouts who can run to help.",
          "<b>Cuando ataque un enemigo</b>, asegúrate de que la sala tenga defensores, o vigías que puedan correr a ayudar."),
      ].map((s) => `<li>${s}</li>`).join("")}</ol>`,
    ].join("");
    case "resources": {
      const res: { icon: string; id: "comida" | "agua" | "energia" | "minerales"; desc: { en: string; es: string } }[] = [
        { icon: "comida", id: "comida", desc: { en: "Every orc eats. Kitchen, Mushroom Farm and Greenhouse produce it.", es: "Cada orco come. Lo producen la Cocina, la Granja de hongos y el Invernadero." } },
        { icon: "agua", id: "agua", desc: { en: "Every orc drinks. The Distillery produces it; some rooms use it too.", es: "Cada orco bebe. La produce la Destilería; algunas salas también la consumen." } },
        { icon: "energia", id: "energia", desc: { en: "Rooms use it while orcs work in them. The Generator produces it.", es: "Las salas la consumen mientras trabajan orcos en ellas. La produce el Generador." } },
        { icon: "minerales", id: "minerales", desc: { en: "From the Mine. The Forge and Armory need them; you can also sell them.", es: "De la Mina. Los necesitan la Forja y la Armería; también puedes venderlos." } },
      ];
      return [
        `<div class="grid items">${res.map((r) =>
          `<article class="card itemcard">${icon(r.icon, resourceName(lang, r.id))}
            <div><h4>${esc(resourceName(lang, r.id))}</h4><p>${esc(r.desc[lang])}</p></div></article>`).join("")}</div>`,
        p(T(lang,
          "Each resource has a storage cap: Storage rooms raise it. If you produce over the cap, the excess is sold automatically for a little iron — selling it yourself at the market pays better.",
          "Cada recurso tiene un tope de almacenamiento: los Almacenes lo suben. Si produces por encima del tope, el excedente se vende solo por un poco de hierro; venderlo tú en el mercado paga mejor.")),
        p(T(lang,
          "If energy runs out, rooms switch off by priority — essentials first — until your Generators catch up. Build another Generator or empty a room to switch it off.",
          "Si se acaba la energía, las salas se apagan por prioridad —primero las esenciales— hasta que tus Generadores alcancen. Construye otro Generador o vacía una sala para apagarla.")),
      ].join("");
    }
    case "rooms": return roomsPage(lang);
    case "orcs": {
      const statDesc: Record<string, { en: string; es: string }> = {
        FUE: { en: "Generator, Forge, Mine, Training, Prison. Hits hardest with an axe.", es: "Generador, Forja, Mina, Entrenamiento, Prisión. Golpea más fuerte con hacha." },
        AGI: { en: "Kitchen, Mushroom Farm, Greenhouse.", es: "Cocina, Granja de hongos, Invernadero." },
        INT: { en: "Distillery, Workshop, Library, Laboratory, Smeltery.", es: "Destilería, Taller, Biblioteca, Laboratorio, Fundición." },
        CAR: { en: "Infirmary, Radio, Watch Station, Treasury, Nursery, Temple, Brewery.", es: "Enfermería, Radio, Vigilancia, Tesorería, Guardería, Templo, Cervecería." },
        SUE: { en: "More loot when defeating enemies.", es: "Más botín al derrotar enemigos." },
        EFI: { en: "A little extra production in any room.", es: "Un poco de producción extra en cualquier sala." },
      };
      return [
        `<div class="orcsrow">${img("orc-biblioteca", T(lang, "Orc scholar", "Orco erudito"))}${img("orc-radio", T(lang, "Orc broadcaster", "Orco de radio"))}${img("orc-bebe", T(lang, "Baby orc", "Bebé orco"))}${img("orc-retrato", T(lang, "Chief portrait", "Retrato del jefe"))}</div>`,
        p(T(lang,
          "Every orc has six skills. Put each orc where its best skill counts: a high-skill orc produces much more in the right room. Orcs gain levels by working, and you can raise skills in Training and the Library, or with gear.",
          "Cada orco tiene seis habilidades. Pon cada orco donde cuente su mejor habilidad: un orco con habilidad alta produce mucho más en la sala correcta. Los orcos suben de nivel trabajando, y puedes subir habilidades en Entrenamiento y Biblioteca, o con equipo.")),
        `<div class="grid items">${STATS.map((s) =>
          `<article class="card itemcard"><div><h4>${esc(statName(lang, s))} <span class="meta">(${esc(statCode(lang, s))})</span></h4>
            <p>${esc(statDesc[s]?.[lang] ?? "")}</p></div></article>`).join("")}</div>`,
        h3(T(lang, "Health, happiness, rest", "Salud, felicidad y descanso")),
        ul([
          T(lang, "Orcs get tired and sleepy: they take breaks and sleep in Dormitories, then return to their post.",
            "Los orcos se cansan y les da sueño: toman breaks y duermen en los Dormitorios, y luego vuelven a su puesto."),
          T(lang, "Happy orcs work better. The Lounge, Temple and Brewery help; hunger, thirst and injuries hurt.",
            "Los orcos felices trabajan mejor. Ayudan la Sala de estar, el Templo y la Cervecería; el hambre, la sed y las heridas perjudican."),
          T(lang, "Wounded orcs heal in the Infirmary or with potions. A downed orc can be revived with a health potion.",
            "Los orcos heridos se curan en la Enfermería o con pociones. Un orco caído se revive con una poción de salud."),
          T(lang, "New orcs arrive through the Radio. Accept the ones you like if you have capacity (Dormitories).",
            "Los orcos nuevos llegan por la Radio. Acepta los que te gusten si tienes cupo (Dormitorios)."),
        ]),
        h3(T(lang, "Babies", "Bebés")),
        p(T(lang,
          "Orcs are mammals, and pregnancy is rare and unpredictable: two orcs flirt, go to a dormitory, and maybe she gets pregnant. The mother rests until the baby is old enough to join the tribe, inheriting skills from its parents.",
          "Los orcos son mamíferos y el embarazo es raro e impredecible: dos orcos se coquetean, van a un dormitorio y puede que ella quede embarazada. La madre descansa hasta que el bebé tenga edad de unirse a la tribu, heredando habilidades de sus padres.")),
      ].join("");
    }
    case "enemies": return enemiesPage(lang);
    case "defense": return [
      `<div class="orcsrow">${img("enemy-aranas-3", T(lang, "Boss cave spiders", "Arañas de cueva jefe"))}${img("orc-entrenamiento", T(lang, "Orc fighter", "Orco luchador"))}${img("enemy-escorpion-1", T(lang, "Crystal scorpion", "Escorpión de cristal"))}</div>`,
      ul([
        T(lang, "<b>Orcs in the attacked room fight back.</b> An empty room takes damage until the enemy leaves.",
          "<b>Los orcos de la sala atacada se defienden.</b> Una sala vacía recibe daño hasta que el enemigo se va."),
        T(lang, "<b>The combat timer starts when the enemy starts attacking</b> your orcs or the room — not while it walks in. Defeat it before the timer ends or it steals and damages.",
          "<b>La cuenta de combate empieza cuando el enemigo empieza a atacar</b> a tus orcos o a la sala, no mientras camina. Derrótalo antes de que acabe la cuenta o robará y dañará."),
        T(lang, "<b>Watch Station:</b> lookouts patrol and, if a room has no defenders, run there armed. They also warn you earlier.",
          "<b>Vigilancia:</b> los vigías patrullan y, si una sala no tiene defensores, corren allá con sus armas. También te avisan antes."),
        T(lang, "<b>Prison:</b> defeated goblin and orc raiders are captured — recruit them or sell them for iron.",
          "<b>Prisión:</b> los goblins y orcos saqueadores derrotados quedan capturados: únelos a tu tribu o véndelos por hierro."),
        T(lang, "<b>Damaged rooms</b> can be repaired; a ruined room must be rebuilt. A repair kit fixes every damaged room at once.",
          "<b>Las salas dañadas</b> se reparan; una arruinada hay que reconstruirla. Un kit de reparación arregla todas las dañadas de una vez."),
        T(lang, "<b>Every 9 rooms is a floor.</b> Each floor requires a shelter level to break it (floor 2 = level 3, floor 3 = 5, +2 per floor): send orcs with picks to break its slab, and once broken you can dig its rooms. Deeper floors have better minerals, tougher enemies and a guardian boss.",
          "<b>Cada 9 salas es un piso.</b> Cada piso requiere un nivel de refugio para romperlo (piso 2 = nivel 3, piso 3 = 5, +2 por piso): manda orcos con picos a romper su losa y, una vez roto, ya se excavan sus salas. Más profundo hay mejores minerales, enemigos más duros y un jefe guardián."),
        T(lang, "<b>If your orcs fall</b>, the enemy destroys the room and, with attack time left, moves on to another room. When the attack ends, lookouts return to their Watch Station post.",
          "<b>Si tus orcos caen</b>, el enemigo destruye la sala y, si le queda tiempo de ataque, busca otra sala. Al terminar el ataque, los vigilantes vuelven a su puesto en la Estación de vigilancia."),
        T(lang, "<b>Premium rooms</b> (Watch Station, Armory, Greenhouse, Laboratory, Treasury, Nursery, Temple, Prison, Tavern, Hospital and Butler) cost iron <b>and gold</b> to build and to upgrade. The Butler also uses 1 gold per active day.",
          "<b>Las salas premium</b> (Estación de vigilancia, Armería, Invernadero, Laboratorio, Tesorería, Guardería, Templo, Prisión, Taberna, Hospital y Mayordomo) cuestan hierro <b>y oro</b> al construirlas y al mejorarlas. El Mayordomo además consume 1 de oro por día activo."),
      ]),
    ].join("");
    case "coins": return [
      `<div class="grid items">
        <article class="card itemcard">${icon("hierro", T(lang, "Iron", "Hierro"))}<div>
          <h4>${T(lang, "Iron coins", "Monedas de hierro")}</h4>
          <p>${T(lang,
            "Your work currency: digging, building, upgrading, training and repairing are paid in iron. Earn it in the Forge and Workshop, selling at the market, from quests and enemy loot.",
            "Tu moneda de trabajo: excavar, construir, mejorar, entrenar y reparar se paga en hierro. Gánalo en la Forja y el Taller, vendiendo en el mercado, con misiones y botín de enemigos.")}</p></div></article>
        <article class="card itemcard">${icon("oro", T(lang, "Gold", "Oro"))}<div>
          <h4>${T(lang, "Gold", "Oro")}</h4>
          <p>${T(lang,
            "Scarce and valuable: it pays for the shop and premium services. Earn a little from hard quests, bosses and the Smeltery, or buy packages in the Bank.",
            "Escaso y valioso: paga la tienda y los servicios premium. Gana un poco con misiones difíciles, jefes y la Fundición, o compra paquetes en el Banco.")}</p></div></article>
      </div>`,
      p(T(lang,
        "Keep some iron in reserve for rooms and training, and save gold for gear and upgrades that really help.",
        "Guarda algo de hierro para salas y entrenamiento, y reserva el oro para equipo y mejoras que de verdad ayuden.")),
    ].join("");
    case "items": return itemsPage(lang);
    case "market": return [
      h3(T(lang, "Market", "Mercado")),
      p(T(lang,
        "Resources are traded in the <b>Market room</b>: build it and sell surplus food, water, energy and minerals for iron there. Prices change every hour (the panel shows the % change next to rising/falling), so sell when the price is good. Minerals usually pay best.",
        "Los recursos se comercializan en la <b>sala de Mercado</b>: constrúyela y vende allí el excedente de comida, agua, energía y minerales por hierro. Los precios cambian cada hora (el panel enseña el % que cambió al lado de subiendo/bajando), así que vende cuando el precio esté bueno. Los minerales suelen pagar mejor.")),
      p(T(lang,
        `Merchants also sell on their own: with orcs working in the Market, they sell part of the surplus when the price is good, by Market level — from +${MARKET_AUTO_MIN_PREMIUM_PCT[0]}% over base price selling ${MARKET_AUTO_SURPLUS_PCT[0]}% of the surplus at LV1, down to +${MARKET_AUTO_MIN_PREMIUM_PCT[4]}% selling ${MARKET_AUTO_SURPLUS_PCT[4]}% at LV5 (half again as much with 2 merchants), once per hour and resource. They never touch the tribe reserve (food/water for ~8 min of consumption, energy for 10 min, 30 minerals) and never sell a resource that is being consumed faster than it is produced. It also works offline, at half the share.`,
        `Los mercaderes también venden solos: con orcos trabajando en el Mercado, venden parte del excedente cuando el precio está bueno, según el nivel del Mercado: desde +${MARKET_AUTO_MIN_PREMIUM_PCT[0]}% sobre el precio base vendiendo el ${MARKET_AUTO_SURPLUS_PCT[0]}% del excedente en nv1, hasta +${MARKET_AUTO_MIN_PREMIUM_PCT[4]}% vendiendo el ${MARKET_AUTO_SURPLUS_PCT[4]}% en nv5 (mitad más con 2 mercaderes), una vez por hora y recurso. Nunca tocan la reserva de la tribu (comida/agua para ~8 min de consumo, energía para 10 min, 30 minerales) ni venden un recurso que se consume más de lo que se produce. También funciona sin conexión, a mitad de parte.`)),
      h3(T(lang, "Trade with players", "Comercio entre jugadores")),
      p(T(lang,
        "The TRADE button is only for trading: list your items for gold and buy other players' items. A 10% commission is burned on each sale, and the game shows what you will receive before you confirm.",
        "El botón COMERCIO es solo para comercio: pon tus ítems a la venta por oro y compra los de otros jugadores. En cada venta se quema una comisión del 10%, y el juego te muestra cuánto recibes antes de confirmar.")),
      h3(T(lang, "Clan & expeditions", "Clan y expediciones")),
      ul([
        T(lang, "Clans live in the <b>Clan Hall</b>: create or join a clan there and see the members' shelters, the clan level, its resources and its medals. Members add defense and complete a weekly clan quest for iron together. With the Herald present, ally defense gains +2% per hall level and the quest pays +10% more iron per level when claimed.",
          "Los clanes viven en la <b>Sala de clanes</b>: crea o únete a un clan allí y ve los refugios de los miembros, el nivel del clan, sus recursos y sus medallas. Los miembros suman defensa y completan juntos una misión semanal de clan por hierro. Con el Heraldo presente, la defensa aliada suma +2% por nivel de la sala y la misión rinde +10% de hierro por nivel al reclamarla."),
        T(lang, "Expeditions leave from the <b>Expedition Hall</b>: send orcs out for loot and track where they went, how long they have been out, how long is left, what they have found and their health. They take food for the trip. With the Guide present at departure, loot is +10% per hall level and wounds are less likely (-10% per level).",
          "Las expediciones salen de la <b>Sala de expedición</b>: manda orcos por botín y sigue a dónde fueron, cuánto llevan, cuánto les falta, qué han conseguido y su vida. Llevan comida para el viaje. Con el Guía presente al salir, el botín sube +10% por nivel de la sala y los heridos bajan (-10% por nivel)."),
      ]),
    ].join("");
    case "bank": {
      const packs = GOLD_PURCHASE_CONFIG.packages.map((pkg) =>
        `<article class="card itemcard">${icon("oro", T(lang, "Gold", "Oro"))}<div>
          <h4>${fmt(lang, pkg.gold, 0)} ${T(lang, "gold", "de oro")}</h4>
          <p class="meta">≈ ${fmt(lang, pkg.eth, 3)} ETH${pkg.bonusPct ? ` · +${pkg.bonusPct}% ${T(lang, "extra gold", "de oro extra")}` : ""}</p></div></article>`).join("");
      return [
        p(T(lang,
          "The Bank is where gold packages are bought and sold. It runs on <b>Base Sepolia testnet</b>: the ETH there is test money with no real value.",
          "El Banco es donde se compran y venden los paquetes de oro. Funciona en la <b>testnet Base Sepolia</b>: el ETH de ahí es dinero de prueba, sin valor real.")),
        `<div class="grid items">${packs}</div>`,
        p(T(lang,
          "Package prices float with the Bank's curve: the exact ETH quote is shown in the Bank before you sign.",
          "Los precios de los paquetes flotan con la curva del Banco: la cotización exacta en ETH se muestra en el Banco antes de firmar.")),
        p(T(lang,
          "Gold is backed by the <b>Ghorzun Gold (GGOLD)</b> token, with its own logo in the Bank. Its base price is <b>0.005 USDC per gold</b> and floats with the curve; ETH amounts convert at the ETH/USD rate. The Bank keeps separate ETH and USDC liquidity pools: each sale is paid from its own pool.",
          "El oro está respaldado por el token <b>Ghorzun Gold (GGOLD)</b>, con su logo en el Banco. Su precio base es <b>0,005 USDC por oro</b> y flota con la curva; los importes en ETH se convierten con el cambio ETH/USD. El Banco mantiene liquidez separada en ETH y en USDC: cada venta se paga de su pool.")),
        ul([
          T(lang, "<b>Buy</b> a package with your browser wallet; the gold lands in your Bank balance.",
            "<b>Compra</b> un paquete con tu wallet del navegador; el oro llega a tu saldo del Banco."),
          T(lang, "<b>Sell / withdraw:</b> withdrawing charges a 30% commission — you receive 70%. The breakdown is always shown before you confirm. <b>Earned gold needs player level 15 to sell; gold you bought can be sold at any level.</b>",
            "<b>Vender / retirar:</b> retirar cobra una comisión del 30%: recibes el 70%. El desglose siempre se muestra antes de confirmar. <b>El oro ganado exige nivel 15 de jugador para venderlo; el oro que compraste se vende a cualquier nivel.</b>"),
          T(lang, "<b>History</b> shows your purchases, sales and spends.",
            "<b>Historial</b> muestra tus compras, ventas y gastos."),
          T(lang, "Your gold balance is the same everywhere in the game: top bar, shop and Bank.",
            "Tu saldo de oro es el mismo en todo el juego: barra superior, tienda y Banco."),
        ]),
      ].join("");
    }
    case "missions": return [
      `<div class="orcsrow">${icon("pergamino", T(lang, "Quest scroll", "Pergamino de misión"))}</div>`,
      ul([
        T(lang, "<b>Daily quests</b> (5) and <b>weekly quests</b> (7): produce, sell, defeat enemies… Claim them for iron, and gold on the harder ones.",
          "<b>Misiones diarias</b> (5) y <b>semanales</b> (7): producir, vender, derrotar enemigos… Reclámalas por hierro, y oro en las más difíciles."),
        T(lang, "<b>Objectives</b> are one-time goals that guide your growth and raise your shelter level.",
          "<b>Los objetivos</b> son metas únicas que guían tu crecimiento y suben tu nivel de refugio."),
        T(lang, "Your shelter level rises as you build, upgrade, recruit, win fights and claim objectives. Some rooms need a minimum level.",
          "Tu nivel de refugio sube al construir, mejorar, reclutar, ganar combates y reclamar objetivos. Algunas salas piden un nivel mínimo."),
      ]),
    ].join("");
    case "invites": return [
      `<div class="orcsrow">${icon("regalo", T(lang, "Gift", "Regalo"))}</div>`,
      ul([
        T(lang, "Share your invite link from INVITE. Whoever joins with it gets a welcome crate of iron and a rare item.",
          "Comparte tu enlace de invitación desde INVITAR. Quien entre con él recibe una caja de bienvenida de hierro y un ítem raro."),
        T(lang, "You earn <b>5% of the iron your invited friends generate</b>, claimable in the game.",
          "Tú ganas el <b>5% del hierro que generen tus invitados</b>, reclamable en el juego."),
      ]),
    ].join("");
    case "offline": return [
      p(T(lang,
        `While you're away, your shelter keeps producing at <b>half rate for up to ${OFFLINE_CAP_MIN / 60} hours</b>. After that, everyone goes to sleep and nothing is produced until you return and send them back to work.`,
        `Mientras no estás, tu refugio sigue produciendo a <b>mitad de tasa hasta ${OFFLINE_CAP_MIN / 60} horas</b>. Después, todos se van a dormir y no se produce nada hasta que vuelvas y los mandes a trabajar.`)),
      p(T(lang,
        "Before leaving, make sure food, water and energy are positive — a shelter in the red produces little.",
        "Antes de salir, deja comida, agua y energía en positivo: un refugio en rojo produce poco.")),
      p(T(lang,
        "<b>Enemies also attack while you're away</b>, at the same pace (4 to 8 a day, one every 3 to 6 hours) in that same 3-hour window. Your orcs defend their rooms on their own (watchtower guards run to empty rooms): repelled enemies drop half loot, and if the timer runs out they steal and damage rooms — with caps, so your cave is never wiped out while you're gone. Wounded defenders stop fighting, so long absences get looted: <b>check in often</b>. When you return, a summary shows every attack, the loot, what was stolen and the room damage.",
        "<b>Los enemigos también atacan mientras no estás</b>, con el mismo ritmo (de 4 a 8 por día, uno cada 3 a 6 horas) en esa misma ventana de 3 horas. Tus orcos defienden sus salas solos (los vigías corren a las salas vacías): los repelidos dejan medio botín y si vence el plazo roban y dañan salas, con topes para que tu cueva nunca quede destruida. Los defensores heridos dejan de pelear, así que las ausencias largas se saquean: <b>entra seguido</b>. Al volver, un resumen muestra cada ataque, el botín, lo robado y el daño a las salas.")),
    ].join("");
    case "faq": {
      const faqs: [string, string][] = [
        [T(lang, "How do I connect my wallet?", "¿Cómo conecto mi wallet?"),
         T(lang, "With a browser-extension wallet (no WalletConnect). On a phone, open the game inside your wallet app's browser. Your save and username are linked to your wallet.",
                "Con una wallet de extensión del navegador (sin WalletConnect). En el teléfono, abre el juego en el navegador de tu app de wallet. Tu partida y tu nombre de usuario van ligados a tu wallet.")],
        [T(lang, "Is the ETH real money?", "¿El ETH es dinero real?"),
         T(lang, "No. The game runs on the Base Sepolia testnet; that ETH is for testing and has no real value.",
                "No. El juego corre en la testnet Base Sepolia; ese ETH es de prueba y no tiene valor real.")],
        [T(lang, "Can I change my username?", "¿Puedo cambiar mi nombre de usuario?"),
         T(lang, "Your first username is free. Changing it later costs 5 gold and can be done every 7 days.",
                "Tu primer nombre de usuario es gratis. Cambiarlo después cuesta 5 de oro y se puede cada 7 días.")],
        [T(lang, "Why did production stop?", "¿Por qué se paró la producción?"),
         T(lang, "Usually energy ran out, a room is empty, its orcs are on break, or an input is missing (minerals for the Forge, water for the Kitchen at high level). Long-press the resource in the top bar to see the balance.",
                "Suele ser que se acabó la energía, la sala está vacía, sus orcos están de break o falta un insumo (minerales para la Forja, agua para la Cocina en nivel alto). Deja presionado el recurso en la barra superior para ver el balance.")],
        [T(lang, "Where is my gold?", "¿Dónde está mi oro?"),
         T(lang, "One balance everywhere: top bar, shop and Bank all show your Bank gold.",
                "Un solo saldo en todas partes: barra superior, tienda y Banco muestran tu oro del Banco.")],
        [T(lang, "How do I get more orcs?", "¿Cómo consigo más orcos?"),
         T(lang, "Build a Radio and assign orcs with good Charisma; candidates will arrive. You need Dormitory capacity to accept them.",
                "Construye una Radio y asigna orcos con buen Carisma; llegarán candidatos. Necesitas cupo en Dormitorios para aceptarlos.")],
      ];
      return faqs.map(([q, a]) =>
        `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("");
    }
    default: return "";
  }
}

function docsLang(lang: Lang): string {
  let lastGroup = "";
  const nav = DOC_PAGES.map((page) => {
    const group = page.group[lang];
    const head = group !== lastGroup
      ? `<div class="navgroup">${esc(group)}</div>` : "";
    lastGroup = group;
    return `${head}<a class="navlink" data-nav="${page.id}" href="#/${page.id}">${esc(page.title[lang])}</a>`;
  }).join("");
  const pages = DOC_PAGES.map((page) =>
    `<section class="page" data-page="${page.id}" data-title="${esc(page.title[lang])}">
       <h1>${esc(page.title[lang])}</h1>${pageBody(lang, page.id)}
     </section>`).join("");
  return `<div class="lang lang-${lang}">
    <aside class="sidebar" aria-label="${T(lang, "Documentation menu", "Menú de la documentación")}">
      <div class="sidebrand">${img("orc-retrato", "Ghorzun", "brandimg")}<span>GHORZUN<br><small>${T(lang, "Player guide", "Guía del jugador")}</small></span></div>
      <nav>${nav}</nav>
      <a class="backgame" href="/">${T(lang, "← Back to the game", "← Volver al juego")}</a>
    </aside>
    <div class="content">${pages}
      <footer class="prevnext">
        <a id="prev-${lang}" class="pn" href="#/welcome"></a>
        <a id="next-${lang}" class="pn" href="#/start"></a>
      </footer>
    </div>
  </div>`;
}

/** JS del cliente de /docs (va a web/docs.js; sin tipos TS). */
function docsClient(): void {
  var OLD = {
    start: "start", resources: "resources", coins: "coins", rooms: "rooms",
    orcs: "orcs", training: "orcs", items: "items", "buy-gold": "bank",
    "gold-economy": "bank", enemies: "enemies", deep: "defense",
    missions: "missions", offline: "offline", strategy: "start",
    wallet: "faq", referrals: "invites", faq: "faq",
  } as Record<string, string>;
  function lang(): string {
    return document.documentElement.dataset.lang === "es" ? "es" : "en";
  }
  function pages(): HTMLElement[] {
    return Array.prototype.slice.call(
      document.querySelectorAll(".lang-" + lang() + " .page"),
    ) as HTMLElement[];
  }
  function currentId(): string {
    var h = location.hash.replace(/^#\/?/, "").replace(/-(en|es)$/, "");
    var ids = pages().map(function (s) { return s.dataset.page; });
    if (ids.indexOf(h) >= 0) return h;
    // Object.hasOwn: #constructor/#toString heredados de
    // Object.prototype no son alias de página.
    if (Object.hasOwn(OLD, h)) return OLD[h] as string;
    return "welcome";
  }
  function show(): void {
    var id = currentId();
    var list = pages();
    var idx = 0;
    list.forEach(function (s, i) {
      var on = s.dataset.page === id;
      s.classList.toggle("on", on);
      if (on) idx = i;
    });
    document.querySelectorAll(".lang-" + lang() + " .navlink")
      .forEach(function (a) {
        a.classList.toggle(
          "active",
          (a as HTMLElement).dataset.nav === id,
        );
      });
    var prev = document.getElementById("prev-" + lang()) as HTMLAnchorElement | null;
    var next = document.getElementById("next-" + lang()) as HTMLAnchorElement | null;
    function fill(el: HTMLAnchorElement | null, page: HTMLElement | undefined, arrow: string): void {
      if (!el) return;
      if (!page) { el.style.visibility = "hidden"; return; }
      el.style.visibility = "visible";
      el.href = "#/" + page.dataset.page;
      el.textContent = arrow + " " + (page.dataset.title || "");
    }
    fill(prev, list[idx - 1], "←");
    fill(next, list[idx + 1], "→");
    document.body.classList.remove("menu-open");
    window.scrollTo(0, 0);
  }
  function apply(l: string): void {
    document.documentElement.dataset.lang = l;
    document.documentElement.lang = l;
    document.title = l === "es" ? "Ghorzun — Guía del jugador" : "Ghorzun — Player guide";
    var search = document.getElementById("search") as HTMLInputElement | null;
    if (search) search.placeholder = l === "es" ? "Buscar en la guía…" : "Search the guide…";
    ["en", "es"].forEach(function (c) {
      var b = document.getElementById("lang-" + c);
      if (b) b.setAttribute("aria-pressed", c === l ? "true" : "false");
    });
    hideResults();
    show();
  }
  function choose(l: string): void {
    apply(l);
    try {
      var s: Record<string, unknown> = {};
      try { s = JSON.parse(localStorage.getItem("orc-shelter-settings-v1") || "{}") || {}; } catch (e) { s = {}; }
      s.lang = l;
      localStorage.setItem("orc-shelter-settings-v1", JSON.stringify(s));
    } catch (e) { /* sin almacenamiento */ }
  }
  function norm(s: string): string {
    return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }
  function hideResults(): void {
    var box = document.getElementById("results");
    if (box) box.replaceChildren();
  }
  function search(q: string): void {
    var box = document.getElementById("results");
    if (!box) return;
    var needle = norm(q.trim());
    if (needle.length < 2) { hideResults(); return; }
    var hits = pages().filter(function (s) {
      return norm((s.dataset.title || "") + " " + (s.textContent || ""))
        .indexOf(needle) >= 0;
    }).slice(0, 8);
    // Sin innerHTML: títulos y href por DOM/textContent, un
    // título con < o comillas nunca se interpreta como HTML.
    box.replaceChildren();
    if (!hits.length) {
      var none = document.createElement("div");
      none.className = "noresult";
      none.textContent = lang() === "es" ? "Sin resultados" : "No results";
      box.appendChild(none);
      return;
    }
    hits.forEach(function (s) {
      var a = document.createElement("a");
      a.className = "result";
      a.href = "#/" + (s.dataset.page || "");
      a.textContent = s.dataset.title || "";
      box.appendChild(a);
    });
  }
  var initial = "en";
  try {
    var q = new URLSearchParams(location.search).get("lang");
    var saved: { lang?: string } | null = null;
    try { saved = JSON.parse(localStorage.getItem("orc-shelter-settings-v1") || "null"); } catch (e) { saved = null; }
    initial = q === "es" || q === "en" ? q : saved && saved.lang === "es" ? "es" : "en";
  } catch (e) { initial = "en"; }
  var enBtn = document.getElementById("lang-en");
  var esBtn = document.getElementById("lang-es");
  if (enBtn) enBtn.addEventListener("click", function () { choose("en"); });
  if (esBtn) esBtn.addEventListener("click", function () { choose("es"); });
  var burger = document.getElementById("burger");
  if (burger) burger.addEventListener("click", function () {
    document.body.classList.toggle("menu-open");
  });
  var input = document.getElementById("search") as HTMLInputElement | null;
  if (input) {
    input.addEventListener("input", function () { search(input.value); });
    input.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") {
        var first = document.querySelector("#results .result") as HTMLAnchorElement | null;
        if (first) { location.hash = first.getAttribute("href") || ""; hideResults(); input.blur(); }
      }
      if (ev.key === "Escape") hideResults();
    });
  }
  document.addEventListener("click", function (ev) {
    var t = ev.target as HTMLElement;
    if (t.closest && t.closest("#results .result")) hideResults();
    if (t.closest && !t.closest(".searchwrap")) hideResults();
  });
  window.addEventListener("hashchange", show);
  apply(initial);
}

function buildDocsHtml(fontsCss: string): { html: string; js: string } {
  const css = `
${fontsCss}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
html[data-lang="es"] .lang-en{display:none}
html:not([data-lang="es"]) .lang-es{display:none}
body{margin:0;overflow-x:hidden;color:#f4f4f4;font-family:"VT323","Courier New",monospace;font-size:21px;line-height:1.4;background:#100c26}
.px{image-rendering:pixelated}
header{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:10px;padding:8px 14px;
  background:linear-gradient(180deg,#3b5dc9 0 34%,#2b4ab0 34% 67%,#1a2a5e 67% 100%);
  border-bottom:3px solid #0b0820;box-shadow:inset 0 3px 0 rgba(255,255,255,.4),0 4px 0 rgba(0,0,0,.5)}
.brand{font-family:"Press Start 2P",monospace;font-size:11px;color:#ffcd75;text-shadow:2px 2px 0 #0b0820;white-space:nowrap}
.btn{font-family:"Press Start 2P",monospace;font-size:10px;color:#fff;text-decoration:none;cursor:pointer;
  background:#1a2a5e;border:3px solid #0b0820;padding:9px 11px;box-shadow:inset 0 4px 0 rgba(255,255,255,.35),inset 0 -5px 0 rgba(0,0,0,.4),3px 3px 0 rgba(0,0,0,.6)}
.btn:active{transform:translate(2px,2px)}
.langbtn{color:#a8b8e8}
.langbtn[aria-pressed="true"]{background:#ffcd75;color:#100c26}
#burger{display:none}
.searchwrap{position:relative;flex:1;max-width:520px;margin:0 auto}
#search{width:100%;font-family:"VT323",monospace;font-size:21px;color:#fff;background:#100c26;
  border:3px solid #0b0820;box-shadow:inset 0 0 0 2px #4a5fc9;padding:6px 12px;outline:none}
#search:focus{box-shadow:inset 0 0 0 2px #ffcd75}
#search::placeholder{color:#a8b8e8}
#results{position:absolute;top:calc(100% + 6px);left:0;right:0;background:#1e1845;border:3px solid #0b0820;
  box-shadow:inset 0 0 0 2px #4a5fc9,5px 5px 0 rgba(0,0,0,.55);z-index:40}
#results:empty{display:none}
.result{display:block;padding:9px 14px;color:#e6defc;text-decoration:none;border-bottom:1px solid rgba(74,95,201,.4)}
.result:hover,.result:focus{background:#4a2d8f;color:#fff}
.noresult{padding:9px 14px;color:#a8b8e8}
.lang{display:flex;align-items:flex-start;max-width:1240px;margin:0 auto}
.sidebar{position:sticky;top:57px;width:272px;flex:none;height:calc(100dvh - 57px);overflow-y:auto;
  padding:18px 14px 28px;border-right:3px solid #0b0820;background:#171233}
.sidebrand{display:flex;gap:12px;align-items:center;font-family:"Press Start 2P",monospace;
  font-size:12px;color:#a7f070;line-height:1.7;margin-bottom:18px}
.sidebrand small{font-family:"VT323",monospace;font-size:18px;color:#cdbcf5}
.brandimg{width:52px;height:52px}
.navgroup{font-family:"Press Start 2P",monospace;font-size:8px;color:#5ce1ff;margin:18px 4px 7px;letter-spacing:1px}
.navlink{display:block;padding:6px 10px;color:#e6defc;text-decoration:none;font-size:21px;border-left:4px solid transparent}
.navlink:hover{background:rgba(74,45,143,.55);color:#fff}
.navlink.active{background:#2a1e5e;border-left-color:#ffcd75;color:#ffcd75}
.backgame{display:block;margin-top:24px;padding:9px 10px;color:#a7f070;text-decoration:none;
  border:3px solid #0b0820;background:#1e1845;box-shadow:inset 0 0 0 2px #38b764;text-align:center}
.content{flex:1;min-width:0;max-width:820px;padding:26px 30px 50px}
.page{display:none}
.page.on{display:block}
.page h1{font-family:"Press Start 2P",monospace;font-size:clamp(16px,3.4vw,24px);line-height:1.6;
  color:#fff;margin:4px 0 18px;text-shadow:3px 3px 0 #0b0820}
.page h3{font-family:"Press Start 2P",monospace;font-size:11px;line-height:1.7;color:#ffcd75;margin:26px 0 10px}
p{margin:0 0 13px;color:#e6defc}
b{color:#ffcd75}
ul,ol{margin:0 0 14px;padding-left:24px;color:#e6defc}
li{margin-bottom:8px}
.steps li{margin-bottom:12px}
.callout{border:3px solid #0b0820;background:#1e1845;box-shadow:inset 0 0 0 2px #38b764;
  padding:12px 16px;margin:16px 0;color:#e6defc}
.hero{margin-bottom:18px}
.hero .roomimg{width:100%;display:block;border:3px solid #0b0820;box-shadow:5px 5px 0 rgba(0,0,0,.55)}
.heroorcs{display:flex;gap:8px;justify-content:center;margin-top:-34px;position:relative}
.heroorcs img,.orcsrow img{width:84px;height:auto}
.orcsrow{display:flex;gap:14px;justify-content:center;align-items:flex-end;margin:6px 0 18px;flex-wrap:wrap}
.orcsrow .ico{width:64px;height:64px}
.grid{display:grid;gap:14px;margin-bottom:16px}
.grid.rooms{grid-template-columns:1fr}
@media(min-width:640px){.grid.rooms{grid-template-columns:1fr 1fr}}
.grid.items{grid-template-columns:1fr}
@media(min-width:640px){.grid.items{grid-template-columns:1fr 1fr}}
.grid.enemies{grid-template-columns:1fr}
.card{background:#1e1845;border:3px solid #0b0820;box-shadow:inset 0 0 0 2px rgba(74,95,201,.65),4px 4px 0 rgba(0,0,0,.5)}
.card h4{font-family:"Press Start 2P",monospace;font-size:10px;line-height:1.7;color:#fff;margin:0 0 7px}
.card p{font-size:20px;margin:0 0 8px}
.roomcard .roomimg{width:100%;display:block;aspect-ratio:16/10;object-fit:cover}
.cardbody{padding:12px 14px 6px}
.short{color:#5ce1ff}
.meta{color:#a8b8e8;font-size:19px}
.meta .ico{width:18px;height:18px;vertical-align:-3px}
.itemcard{display:flex;gap:13px;padding:12px 14px 5px;align-items:flex-start}
.itemcard>.ico{width:44px;height:44px;flex:none;margin-top:2px}
.rarity{font-family:"VT323",monospace;font-size:17px;padding:0 7px;border:2px solid #0b0820;color:#100c26;vertical-align:2px}
.r-comun{background:#c9d9e6}.r-poco_comun{background:#38b764}.r-raro{background:#41a6f6}
.r-epico{background:#c026d3;color:#fff}.r-legendario{background:#ffcd75}.r-mitico{background:#e04a4a;color:#fff}
.enemycard{padding:14px 16px 8px}
.lvl{display:flex;gap:14px;align-items:center;padding:8px 0;border-top:1px solid rgba(74,95,201,.4);color:#e6defc}
.lvl:first-of-type{border-top:none}
.enemyimg{width:96px;height:auto;flex:none}
details{border:3px solid #0b0820;background:#1e1845;margin-bottom:10px;box-shadow:inset 0 0 0 2px rgba(74,95,201,.6)}
summary{cursor:pointer;padding:11px 15px;color:#ffcd75;font-size:22px}
details p{padding:0 15px 8px}
.prevnext{display:flex;justify-content:space-between;gap:14px;margin-top:34px;border-top:3px solid #0b0820;padding-top:18px}
.pn{font-family:"Press Start 2P",monospace;font-size:9px;line-height:1.7;color:#fff;text-decoration:none;
  background:#2a1e5e;border:3px solid #0b0820;box-shadow:inset 0 0 0 2px #4a5fc9,3px 3px 0 rgba(0,0,0,.55);padding:10px 13px}
.pn:hover{background:#4a2d8f}
@media(max-width:860px){
  #burger{display:block}
  .brand{display:none}
  .sidebar{position:fixed;top:57px;left:0;bottom:0;z-index:25;transform:translateX(-105%);
    transition:transform .22s ease;box-shadow:6px 0 0 rgba(0,0,0,.45)}
  body.menu-open .sidebar{transform:none}
  .content{padding:20px 16px 44px}
  .enemyimg{width:76px}
  .heroorcs img,.orcsrow img{width:64px}
}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}.sidebar{transition:none}}
`;
  const html = `<!doctype html>
<html lang="en" data-lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="color-scheme" content="dark" />
    <meta name="theme-color" content="#100c26" />
    <title>Ghorzun — Player Guide / Guía del jugador</title>
    <meta name="description" content="Ghorzun player guide / guía del jugador: rooms, orcs, enemies, items, quests and the Bank, with pictures. Salas, orcos, enemigos, ítems, misiones y el Banco, con imágenes. Beta phase / Fase Beta." />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="https://orc-shelter.vercel.app/docs" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png" />
    <link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/site.webmanifest" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="Ghorzun" />
    <meta property="og:title" content="Ghorzun — Player Guide / Guía del jugador" />
    <meta property="og:description" content="Rooms, orcs, enemies, items, quests and the Bank, with pictures. Salas, orcos, enemigos, ítems, misiones y el Banco, con imágenes." />
    <meta property="og:url" content="https://orc-shelter.vercel.app/docs" />
    <meta property="og:image" content="https://orc-shelter.vercel.app/og-image.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:locale" content="en_US" />
    <meta property="og:locale:alternate" content="es_ES" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="Ghorzun — Player Guide / Guía del jugador" />
    <meta name="twitter:description" content="Rooms, orcs, enemies, items, quests and the Bank, with pictures." />
    <meta name="twitter:image" content="https://orc-shelter.vercel.app/og-image.png" />
    <style>${css}</style>
  </head>
  <body>
    <header>
      <button id="burger" class="btn" type="button" aria-label="Menu">☰</button>
      <span class="brand">GHORZUN · DOCS</span>
      <div class="searchwrap">
        <input id="search" type="search" autocomplete="off"
          placeholder="Search the guide…" aria-label="Search the guide">
        <div id="results"></div>
      </div>
      <button id="lang-en" class="btn langbtn" type="button" aria-pressed="true" aria-label="English">EN</button>
      <button id="lang-es" class="btn langbtn" type="button" aria-pressed="false" aria-label="Español">ES</button>
    </header>
    <main>
      ${docsLang("en")}
      ${docsLang("es")}
    </main>
    <script src="/docs.js" defer></script>
  </body>
</html>
`;
  return { html, js: `(${docsClient.toString()})();\n` };
}

try {
  await acquireBuildLock("build-web");
  await recoverOrphanBackups(FINAL_DIR, ".web-old-");
  await cleanupStaleDirs([".web-build-", ".web-src-"]);
  await main();
} catch (err) {
  // web/ anterior intacto; fuera el temporal incompleto.
  await rm(OUT_DIR, { recursive: true, force: true });
  throw err;
} finally {
  await rm(STAGE, { recursive: true, force: true }).catch(() => {});
  await releaseBuildLock();
}
