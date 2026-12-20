import { useCallback, useEffect, useRef, useState } from "react";
// Versión estática: la partida se guarda en localStorage del navegador.
const SAVE_KEY = "orc-shelter-partida-v1";
function loadSavedGame(): string | null {
  try {
    return window.localStorage.getItem(SAVE_KEY);
  } catch {
    return null;
  }
}
function persistGame(state: string) {
  try {
    window.localStorage.setItem(SAVE_KEY, state);
  } catch {
    // Almacenamiento no disponible (modo privado/cuota): el juego sigue.
  }
}
function clearSavedGame() {
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch {
    // Ídem.
  }
}
import {
MAX_WORKERS, OBJECTIVES, RESOURCE_NAMES, ROOMS, ROOM_TYPES,
SHOP, STATS, STAT_NAMES, applyOffline, assignOrc, buildCost, buildRoom,
buyItem, claimObjective, demolishRefund, demolishRoom, demolishWarnings,
derived, effectiveStat, ensureState, equipItem, marketPrice, pxText, roomEnergyUse, roomInvested,
newGame, roomProduction, roomWorkers, sellResource, tick, upgradeCost,
upgradeRoom, usePotion, xpForLevel,
type GameState, type OfflineSummary, type Orc, type Resource, type RoomType,
} from "./game/engine";
import {
iconSprite, orcPortrait, orcSprite, roomIcon, roomScene,
} from "./game/sprites";
import {
Shelter, type Burst, type PerfInfo, type Walker,
} from "./game/Shelter";

type Sheet =
  | { kind: "build"; cell: number }
  | { kind: "room"; cell: number }
  | { kind: "orc"; id: number }
  | { kind: "orcos" }
  | { kind: "tienda" }
  | { kind: "mercado" }
  | { kind: "objetivos" }
  | { kind: "entrenamiento" }
  | { kind: "ajustes" }
  | null;

const fmt = (n: number) => Math.floor(n).toLocaleString("es-ES");
const fmtRate = (n: number) =>
  `${n >= 0 ? "+" : "−"}${Math.abs(n) >= 10 ? Math.abs(n).toFixed(0) : Math.abs(n).toFixed(2)}/min`;

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  return (
    <div className="h-3.5 w-full border-2 border-black bg-[#0b0820]" style={{ boxShadow: "inset 0 0 0 1px #2b7fd4" }} aria-hidden>
      <div className="h-full" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

function PxIcon({ name, size = 20, alt = "", className = "" }: { name: string; size?: number; alt?: string; className?: string }) {
  return (
    <img
      src={iconSprite(name)}
      alt={alt}
      width={size}
      height={size}
      className={`pixelated shrink-0 ${className}`}
      draggable={false}
    />
  );
}

export function App() {
  const [game, setGame] = useState<GameState | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [assigning, setAssigning] = useState<number | null>(null);
  const [toast, setToast] = useState("");
  const [offline, setOffline] = useState<OfflineSummary | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [frame, setFrame] = useState(0);
  const [paused, setPaused] = useState(false);
  const [walkers, setWalkers] = useState<Walker[]>([]);
  const [bursts, setBursts] = useState<Burst[]>([]);
  const [floaters, setFloaters] = useState<
    { id: number; text: string; color: string; icon: string; offset: number }[]
  >([]);
  const [perf, setPerf] = useState<PerfInfo | null>(null);
  const [portraitPhone, setPortraitPhone] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused || portraitPhone;

  const gameRef = useRef<GameState | null>(null);
  const dirtyRef = useRef(false);
  const initRef = useRef(false);
  const toastTimer = useRef<number | undefined>(undefined);
  const prevRoomsRef = useRef<Map<number, number | null> | null>(null);
  const saveTimerRef = useRef<number | undefined>(undefined);
  const floaterIdRef = useRef(0);
  const burstIdRef = useRef(0);
  const assigningRef = useRef<number | null>(null);
  assigningRef.current = assigning;
  gameRef.current = game;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3600);
  }, []);

  const spawnFloaters = useCallback(
    (before: GameState["resources"], after: GameState["resources"]) => {
      const colors: Record<string, string> = {
        oro: "#ffcd75", comida: "#a7f070", agua: "#5ce1ff", energia: "#ffcd3b", minerales: "#c084fc",
      };
      const news: typeof floaters = [];
      (Object.keys(after) as (keyof typeof after)[]).forEach((r, i) => {
        const delta = Math.round(after[r] - before[r]);
        if (Math.abs(delta) >= 1) {
          news.push({
            id: ++floaterIdRef.current,
            text: `${delta > 0 ? "+" : "−"}${Math.abs(delta).toLocaleString("es-ES")}`,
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
      opts?: { burstCell?: number; burstKind?: "build" | "upgrade" | "demolish" },
    ) => {
      const prev = gameRef.current;
      if (!prev) return;
      const before = { ...prev.resources };
      const s = structuredClone(prev);
      const result = fn(s);
      if (result) showToast(result.msg);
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

  // Carga inicial + ganancias offline
  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;
    const now = Date.now();
    let state: GameState | null = null;
    const saved = loadSavedGame();
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as GameState;
        if (parsed.version === 1 && Array.isArray(parsed.cells) && parsed.cells.length === 24) {
          state = ensureState(parsed); // partidas viejas: minerales = 0
        }
      } catch {
        state = null;
      }
    }
    if (!state) {
      state = newGame(now);
      showToast("Nueva partida: 6 orcos, 600 de oro. ¡Excava y construye!");
    } else {
      const summary = applyOffline(state, now);
      if (summary && summary.minutes >= 5) setOffline(summary);
    }
    setGame(state);
    dirtyRef.current = true;
  }, [showToast]);

  // Tick de simulación (1s, con dt real acotado). La animación del
  // refugio va en el lienzo; aquí solo se animan los paneles abiertos.
  useEffect(() => {
    let last = Date.now();
    const t = window.setInterval(() => {
      const now = Date.now();
      const dt = Math.min(10, Math.max(0, (now - last) / 1000));
      last = now;
      if (!gameRef.current || pausedRef.current || dt <= 0) return;
      const s = structuredClone(gameRef.current);
      tick(s, dt, now);
      gameRef.current = s;
      setGame(s);
      dirtyRef.current = true;
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!sheet || paused) return;
    const f = window.setInterval(() => setFrame((v) => (v + 1) % 4), 300);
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
      });
    }
    if (news.length) {
      setWalkers((prevWalkers) => [
        ...prevWalkers.filter((w) => !news.some((n) => n.id === w.id)),
        ...news,
      ]);
    }
  }, [game]);

  // Orientación: en teléfono vertical se pide girar a horizontal
  // (en escritorio nunca). Se intenta bloquear a horizontal tras la
  // primera interacción, sin romper si el navegador no lo permite.
  useEffect(() => {
    const mq = window.matchMedia(
      "(orientation: portrait) and (max-width: 820px) and (pointer: coarse)",
    );
    const apply = () => setPortraitPhone(mq.matches);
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

  const onWalkDone = useCallback((orcId: number) => {
    setWalkers((prev) => prev.filter((w) => w.id !== orcId));
  }, []);
  const onPerf = useCallback((info: PerfInfo) => {
    setPerf((prev) =>
      prev && prev.fps === info.fps && prev.canvasW === info.canvasW &&
      prev.quality === info.quality
        ? prev
        : info,
    );
  }, []);

  // Autoguardado con debounce: no en cada tick, sino agrupado
  // (cada 12 s si hay cambios, y al ocultar/cerrar la pestaña).
  useEffect(() => {
    const doSave = () => {
      const s = gameRef.current;
      if (!s || !dirtyRef.current) return;
      dirtyRef.current = false;
      persistGame(JSON.stringify(s));
    };
    const schedule = () => {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(doSave, 12000);
    };
    const t = window.setInterval(schedule, 12000);
    const onVis = () => {
      if (document.visibilityState === "hidden") doSave();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", doSave);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(saveTimerRef.current);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", doSave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onCellTap = useCallback(
    (cell: number) => {
      const g = gameRef.current;
      if (!g) return;
      const room = g.cells[cell];
      const assigningId = assigningRef.current;
      if (assigningId !== null) {
        if (!room) {
          showToast("Ahí solo hay roca. Toca una sala construida.");
          return;
        }
        update((s) => assignOrc(s, assigningId, cell));
        setAssigning(null);
        return;
      }
      setSheet(room ? { kind: "room", cell } : { kind: "build", cell });
    },
    [showToast, update],
  );

  const onOrcTap = useCallback((orc: Orc) => {
    if (assigningRef.current !== null) {
      setAssigning(orc.id);
      return;
    }
    setSheet({ kind: "orc", id: orc.id });
  }, []);

  if (!game) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#100c26] px-6">
        <p className="font-pixel px-blink text-xs text-[#a7f070]">CARGANDO REFUGIO…</p>
      </div>
    );
  }

  const d = derived(game);
  const now = Date.now();
  const claimable = OBJECTIVES.filter(
    (o) => !game.objectivesClaimed.includes(o.id) && o.progress(game).cur >= o.progress(game).target,
  ).length;
  const unassigned = game.orcs.filter((o) => o.room === null);
  const assigningOrc = assigning !== null ? game.orcs.find((o) => o.id === assigning) : undefined;
  const tribeLevel = game.orcs.reduce((m, o) => Math.max(m, o.level), 1);
  const chief = game.orcs[0];
  const nextObjective = OBJECTIVES.find((o) => !game.objectivesClaimed.includes(o.id));
  const nextProgress = nextObjective ? nextObjective.progress(game) : null;
  const firstEmpty = game.cells.findIndex((r) => r === null);
  const trainingCell = game.cells.findIndex((r) => r?.type === "entrenamiento");

  const togglePause = () => {
    setPaused((p) => {
      showToast(p ? "¡A trabajar!" : "Pausa. La tribu descansa.");
      return !p;
    });
  };
  const openBuild = () => {
    if (firstEmpty >= 0) setSheet({ kind: "build", cell: firstEmpty });
    else showToast("No queda roca por excavar.");
  };
  // ENTRENA abre siempre Entrenamiento, nunca EXCAVAR SALA: si aún no
  // hay sala, el propio panel lo explica y ofrece construirla allí.
  const openTraining = () => setSheet({ kind: "entrenamiento" });

  const doReset = () => {
    clearSavedGame();
    const fresh = newGame(Date.now());
    prevRoomsRef.current = null;
    setWalkers([]);
    setBursts([]);
    setFloaters([]);
    gameRef.current = fresh;
    setGame(fresh);
    setSheet(null);
    setAssigning(null);
    setConfirmReset(false);
    dirtyRef.current = true;
    persistGame(JSON.stringify(fresh));
    showToast("Partida nueva. La tribu vuelve a excavar.");
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#100c26] text-[#f4f4f4]">
      {/* HUD compacto en una sola fila: retrato del jefe, chips de
          pizarra semitransparente a medida (sin espacio vacío) con
          borde fino brillante por recurso, objetivo integrado y
          pausa/ajustes azules. Agrupados: oro | comida/agua/energía
          | población/felicidad. */}
      <header className="z-30 shrink-0 border-b-[3px] border-black pt-safe" style={{ background: "linear-gradient(180deg,rgba(59,93,201,0.92) 0%,rgba(26,42,94,0.94) 55%,rgba(16,23,54,0.96) 100%)", boxShadow: "inset 0 2px 0 rgba(255,255,255,0.4), inset 0 -2px 0 rgba(0,0,0,0.5)" }}>
        <div className="flex flex-wrap items-center gap-1.5 px-2 py-1.5 min-[760px]:flex-nowrap">
          <button
            type="button"
            onClick={() => setSheet({ kind: "orcos" })}
            aria-label={`La tribu, nivel ${tribeLevel}. Ver orcos`}
            className="relative shrink-0"
          >
            <img
              src={orcPortrait(chief?.skin ?? 0, chief?.hair ?? 2)}
              alt=""
              width={44}
              height={44}
              className="pixelated block h-11 w-11 rounded-full border-[3px] border-[#f2b83b] bg-[#241a4d]" style={{ boxShadow: "0 0 0 2px #0b0820, 0 0 10px rgba(242,184,59,0.45)" }}
              draggable={false}
            />
            <span className="font-pixel absolute -bottom-1 -right-1 border-2 border-black bg-[#2b7fd4] px-1 py-px text-[9px] text-white" style={{ boxShadow: "inset 0 2px 0 rgba(255,255,255,0.5)" }}>
              {tribeLevel}
            </span>
          </button>
          <HudChip icon="oro" label="Oro" accent="#f2b83b" value={fmt(game.resources.oro)} rate={d.net.oro} raw={game.resources.oro} />
          <span className="hidden h-8 w-px shrink-0 bg-white/20 min-[900px]:block" aria-hidden />
          <HudChip icon="comida" label="Comida" accent="#ef7d57" value={`${fmt(game.resources.comida)}/${d.storage.comida}`} rate={d.net.comida} danger={game.resources.comida <= 0.01} capacity={[game.resources.comida, d.storage.comida]} raw={game.resources.comida} />
          <HudChip icon="agua" label="Agua" accent="#41a6f6" value={`${fmt(game.resources.agua)}/${d.storage.agua}`} rate={d.net.agua} danger={game.resources.agua <= 0.01} capacity={[game.resources.agua, d.storage.agua]} raw={game.resources.agua} />
          <HudChip icon="energia" label="Energía" accent="#ffcd3b" value={`${fmt(game.resources.energia)}/${d.storage.energia}`} rate={d.net.energia} danger={game.resources.energia <= 0.01 && d.net.energia < 0} capacity={[game.resources.energia, d.storage.energia]} raw={game.resources.energia} />
          <HudChip icon="minerales" label="Minerales" accent="#c084fc" value={`${fmt(game.resources.minerales)}/${d.storage.minerales}`} rate={d.net.minerales} capacity={[game.resources.minerales, d.storage.minerales]} raw={game.resources.minerales} />
          <span className="hidden h-8 w-px shrink-0 bg-white/20 min-[900px]:block" aria-hidden />
          <HudChip icon="poblacion" label="Población" accent="#38b764" value={`${game.orcs.length}/${d.cap}`} badge={unassigned.length ? `${unassigned.length} SIN SALA` : undefined} capacity={[game.orcs.length, d.cap]} />
          <HudChip icon="corazon" label="Felicidad" accent="#ff6b8a" value={`${Math.round(d.happinessAvg)}%`} capacity={[d.happinessAvg, 100]} />
          {/* Objetivo actual integrado en la misma fila (pantallas anchas;
              en horizontal móvil vive en la barra inferior) */}
          <div className="mx-1 hidden min-w-0 flex-1 items-center gap-2 min-[1100px]:flex">
            <PxIcon name="pergamino" size={18} />
            <div className="min-w-0 flex-1">
              <p className="font-pixel truncate text-[8px] leading-3 text-[#cdbcf5]">
                {nextObjective ? pxText(nextObjective.text.toUpperCase()) : "¡TODO HECHO!"}
              </p>
              <div
                className="mt-1 h-2.5 border border-[#a8ecff]/80 bg-[#0b0820]/85"
                role="progressbar"
                aria-label={nextObjective ? `Objetivo: ${nextObjective.text}` : "Todos los objetivos completados"}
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
                ¡RECLAMAR! x{claimable}
              </span>
            ) : (
              <span className="font-pixel shrink-0 text-[8px] text-white">
                {nextProgress ? `${fmt(Math.min(nextProgress.cur, nextProgress.target))}/${fmt(nextProgress.target)}` : ""}
              </span>
            )}
          </div>
          <div className="ml-auto flex shrink-0 gap-1.5 min-[1100px]:ml-0">
            {/* Único botón de pausa/reanudar: || corriendo, ▶ pausado */}
            <button
              type="button"
              onClick={togglePause}
              aria-label={paused ? "Reanudar el juego" : "Pausar el juego"}
              aria-pressed={paused}
              className="px-btn flex h-11 w-11 items-center justify-center bg-[#2b9df4]"
            >
              <PxIcon name={paused ? "play" : "pausa"} size={22} />
            </button>
            <button
              type="button"
              onClick={() => setSheet({ kind: "ajustes" })}
              aria-label="Configuración"
              className="px-btn flex h-11 w-11 items-center justify-center bg-[#2b9df4]"
            >
              <PxIcon name="ajustes" size={24} />
            </button>
          </div>
        </div>
        {game.incident && (
          <div className="border-t-2 border-black bg-[#b13e53] px-3 py-1.5 text-center" role="alert">
            <span className="font-pixel px-blink text-[9px] text-white">
              {game.incident.type === "incendio" ? "¡INCENDIO!" : game.incident.type === "aranas" ? "¡ARANAS DE CUEVA!" : "¡INVASION!"}
              {" EN "}
              {game.cells[game.incident.cell] ? pxText(ROOMS[game.cells[game.incident.cell]!.type].name.toUpperCase()) : "UNA SALA"}
              {" — LOS ORCOS DE LA SALA DEFIENDEN"}
            </span>
          </div>
        )}
        {assigningOrc && (
          <div className="flex items-center justify-between gap-2 border-t-2 border-black bg-[#2c2360] px-3 py-1.5">
            <span className="font-pixel text-[9px] leading-4 text-[#5ce1ff]">
              TOCA UNA SALA PARA ASIGNAR A {pxText(assigningOrc.name.toUpperCase())}
            </span>
            <button
              type="button"
              onClick={() => setAssigning(null)}
              className="px-btn font-pixel shrink-0 bg-[#b13e53] px-2 py-1.5 text-[8px] text-white"
            >
              CANCELAR
            </button>
          </div>
        )}
      </header>

      {/* Refugio: corte lateral de la cueva, salas grandes decoradas */}
      <main className="relative flex min-h-0 w-full flex-1 flex-col px-1.5 pb-1 pt-1.5">
        <Shelter
          game={game}
          powered={d.powered}
          assigning={assigning}
          paused={paused || portraitPhone}
          walkers={walkers}
          bursts={bursts}
          onCellTap={onCellTap}
          onOrcTap={onOrcTap}
          onWalkDone={onWalkDone}
          onPerf={onPerf}
        />
        {game.log[0] && (
          <p
            className="pointer-events-none absolute bottom-2 left-1/2 z-20 max-w-[92%] -translate-x-1/2 truncate border border-[#ffcd75]/50 bg-[#0d1226]/78 px-2.5 py-0.5 text-center text-lg leading-5 text-[#ffcd75]"
            aria-live="polite"
          >
            {game.log[0]}
          </p>
        )}
      </main>

      {/* Barra inferior como la referencia: botones cuadrados de colores,
          barra de progreso larga y botón amarillo de play */}
      <nav
        className="z-30 shrink-0 border-t-4 border-black pb-safe" style={{ background: "linear-gradient(180deg,#241a4d 0%,#171233 40%,#0b0820 100%)", boxShadow: "inset 0 3px 0 rgba(92,225,255,0.35)" }}
        aria-label="Secciones del juego"
      >
        <div className="flex flex-wrap items-stretch gap-1.5 px-1.5 py-1.5 [@media(orientation:landscape)_and_(max-height:540px)]:flex-nowrap [@media(orientation:landscape)_and_(max-height:540px)]:py-1">
          <NavBtn icon="martillo" label="Construir" color="#2ecc40" badge={firstEmpty >= 0 ? 1 : undefined} onClick={openBuild} />
          <NavBtn icon="orco" label="Orcos" color="#f2760a" badge={unassigned.length || undefined} active={sheet?.kind === "orcos"} onClick={() => setSheet({ kind: "orcos" })} />
          <NavBtn icon="espadas" label="Entrena" color="#8b2fc9" active={sheet?.kind === "entrenamiento"} onClick={openTraining} />
          <NavBtn icon="pergamino" label="Misiones" color="#1e9be0" badge={claimable || undefined} active={sheet?.kind === "objetivos"} onClick={() => setSheet({ kind: "objetivos" })} />
          <NavBtn icon="cofre" label="Tienda" color="#22b14c" active={sheet?.kind === "tienda"} onClick={() => setSheet({ kind: "tienda" })} />
          <NavBtn icon="hoguera" label="Mercado" color="#e02424" active={sheet?.kind === "mercado"} onClick={() => setSheet({ kind: "mercado" })} />
          <div
            aria-label={nextObjective ? `Objetivo actual: ${nextObjective.text}` : "Objetivos completados"}
            className="order-1 flex h-12 min-w-0 basis-full items-center gap-2 border-2 border-[#2b7fd4]/80 bg-[#0d1226]/88 px-2.5 min-[640px]:order-none min-[640px]:h-auto min-[640px]:basis-auto min-[640px]:flex-1 [@media(orientation:landscape)_and_(max-height:540px)]:order-none [@media(orientation:landscape)_and_(max-height:540px)]:h-auto [@media(orientation:landscape)_and_(max-height:540px)]:basis-auto [@media(orientation:landscape)_and_(max-height:540px)]:flex-1"
            style={{ boxShadow: "0 0 8px rgba(43,127,212,0.35), inset 0 2px 0 rgba(255,255,255,0.25), inset 0 -3px 0 rgba(0,0,0,0.45)" }}
          >
            <PxIcon name="pergamino" size={22} />
            <span className="flex min-w-0 flex-1 flex-col justify-center gap-1">
              <span className="font-pixel truncate text-left text-[8px] leading-3 text-white">
                {nextObjective ? pxText(nextObjective.text.toUpperCase()) : "¡TODO HECHO!"}
                {nextProgress && (
                  <span className="text-[#a7f070]"> {fmt(Math.min(nextProgress.cur, nextProgress.target))}/{fmt(nextProgress.target)}</span>
                )}
              </span>
              <span className="block h-3 border-2 border-black bg-black" aria-hidden>
                <span
                  className="block h-full"
                  style={{
                    width: `${nextProgress ? Math.min(100, (nextProgress.cur / Math.max(1, nextProgress.target)) * 100) : 100}%`,
                    background: "linear-gradient(180deg,#a7f070,#38b764 60%,#1e8a4d)",
                  }}
                />
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <PxIcon name="oro" size={20} />
              <span className="font-pixel text-[9px] text-[#ffcd75]">
                {nextObjective ? `+${nextObjective.reward}` : ""}
              </span>
            </span>
          </div>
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
          className="px-frame font-pixel fixed inset-x-4 bottom-40 z-40 min-[480px]:bottom-28 mx-auto max-w-md bg-[#2c2360] px-3 py-3 text-center text-[9px] leading-4 text-white"
          style={{ ["--frame" as string]: "#5ce1ff" }}
          role="status"
        >
          {pxText(toast.toUpperCase())}
        </div>
      )}

      {offline && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b0820]/80 px-4">
          <div className="px-frame px-rise w-full max-w-sm bg-[#1e1845] p-4" style={{ ["--frame" as string]: "#ffcd75" }}>
            <h2 className="font-pixel text-center text-[11px] leading-5 text-[#ffcd75]">
              MIENTRAS NO ESTABAS
            </h2>
            <p className="mt-2 text-center text-xl leading-6 text-[#cdbcf5]">
              {offline.minutes >= 60
                ? `${Math.floor(offline.minutes / 60)} h ${Math.round(offline.minutes % 60)} min`
                : `${Math.round(offline.minutes)} min`}{" "}
              de trabajo al 50%
            </p>
            <ul className="mt-3 space-y-1.5">
              {(Object.keys(offline.gains) as Resource[]).map((r) => (
                <li key={r} className="flex items-center justify-between text-xl">
                  <span className="flex items-center gap-2">
                    <PxIcon name={r} size={20} /> {RESOURCE_NAMES[r]}
                  </span>
                  <span className={offline.gains[r] >= 0 ? "text-[#a7f070]" : "text-[#b13e53]"}>
                    {offline.gains[r] >= 0 ? "+" : "−"}{fmt(Math.abs(offline.gains[r]))}
                  </span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setOffline(null)}
              className="px-btn font-pixel mt-4 w-full bg-[#38b764] py-3 text-[10px] text-[#100c26]"
            >
              ¡A TRABAJAR!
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
          aria-label="Gira tu teléfono a horizontal para jugar"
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
              GIRA TU TELEFONO
            </h2>
            <p className="mt-3 text-xl leading-6 text-[#cdbcf5]">
              Orc Shelter se juega en horizontal: así ves todo el refugio
              en corte, con el HUD arriba y los botones abajo, como en
              la referencia.
            </p>
            <button
              type="button"
              onClick={() => void tryLandscapeLock(true)}
              className="px-btn font-pixel mt-5 w-full bg-[#ffc21f] py-3.5 text-[10px] leading-4 text-[#100c26]"
            >
              JUGAR EN HORIZONTAL
            </button>
            <p className="mt-3 text-lg leading-5 text-[#cdbcf5]">
              Si no gira solo, desactiva el bloqueo de rotación de tu teléfono.
            </p>
          </div>
        </div>
      )}

      {sheet && (
        <SheetShell title={sheetTitle(sheet, game)} onClose={() => setSheet(null)}>
          {sheet.kind === "build" && (
            <BuildSheet game={game} cell={sheet.cell} onBuild={(type) => {
              update((s) => buildRoom(s, sheet.cell, type), {
                burstCell: sheet.cell, burstKind: "build",
              });
              setSheet(null); // cerrar para ver el feedback en la sala
            }} />
          )}
          {sheet.kind === "room" && (
            <RoomSheet
              game={game}
              cell={sheet.cell}
              frame={frame}
              onUpgrade={() =>
                update((s) => upgradeRoom(s, sheet.cell), {
                  burstCell: sheet.cell, burstKind: "upgrade",
                })
              }
              onDemolish={() => {
                update((s) => demolishRoom(s, sheet.cell, Date.now()), {
                  burstCell: sheet.cell, burstKind: "demolish",
                });
                setSheet(null); // cerrar para ver los escombros y el oro
              }}
              onOrc={(id) => setSheet({ kind: "orc", id })}
              onAssign={(orcId) => update((s) => assignOrc(s, orcId, sheet.cell))}
              onUnassign={(orcId) => update((s) => assignOrc(s, orcId, null))}
            />
          )}
          {sheet.kind === "orc" && (
            <OrcSheet
              game={game}
              orcId={sheet.id}
              frame={frame}
              onAssignMode={() => {
                setAssigning(sheet.id);
                setSheet(null);
              }}
              onAssignRoom={(cell) => {
                update((s) => assignOrc(s, sheet.id, cell));
                setSheet(null);
              }}
              onUnassign={() => update((s) => assignOrc(s, sheet.id, null))}
              onEquip={(itemId) => update((s) => equipItem(s, sheet.id, itemId))}
              onPotion={() => update((s) => usePotion(s, sheet.id))}
            />
          )}
          {sheet.kind === "orcos" && (
            <OrcosSheet game={game} frame={frame} onOrc={(id) => setSheet({ kind: "orc", id })} />
          )}
          {sheet.kind === "tienda" && (
            <TiendaSheet game={game} onBuy={(id) => update((s) => buyItem(s, id))} />
          )}
          {sheet.kind === "mercado" && (
            <MercadoSheet
              game={game}
              now={now}
              onSell={(r, qty) => update((s) => sellResource(s, r, qty, Date.now()))}
            />
          )}
          {sheet.kind === "objetivos" && (
            <ObjetivosSheet
              game={game}
              onClaim={(id) => update((s) => claimObjective(s, id))}
            />
          )}
          {sheet.kind === "entrenamiento" && (
            <EntrenamientoSheet
              game={game}
              cell={trainingCell}
              frame={frame}
              onBuild={() => {
                if (firstEmpty < 0) return;
                update((s) => buildRoom(s, firstEmpty, "entrenamiento"), {
                  burstCell: firstEmpty, burstKind: "build",
                });
              }}
              onUpgrade={() =>
                update((s) => upgradeRoom(s, trainingCell), {
                  burstCell: trainingCell, burstKind: "upgrade",
                })
              }
              onDemolish={() => {
                update((s) => demolishRoom(s, trainingCell, Date.now()), {
                  burstCell: trainingCell, burstKind: "demolish",
                });
                setSheet(null);
              }}
              onOrc={(id) => setSheet({ kind: "orc", id })}
              onAssign={(orcId) => update((s) => assignOrc(s, orcId, trainingCell))}
              onUnassign={(orcId) => update((s) => assignOrc(s, orcId, null))}
            />
          )}
          {sheet.kind === "ajustes" && (
            <AjustesSheet
              game={game}
              perf={perf}
              paused={paused}
              confirmReset={confirmReset}
              setConfirmReset={setConfirmReset}
              onReset={doReset}
            />
          )}
        </SheetShell>
      )}
    </div>
  );
}

function sheetTitle(sheet: NonNullable<Sheet>, game: GameState): string {
  switch (sheet.kind) {
    case "build": return "EXCAVAR SALA";
    case "room": {
      const room = game.cells[sheet.cell];
      return room ? ROOMS[room.type].name.toUpperCase() : "SALA";
    }
    case "orc": {
      const orc = game.orcs.find((o) => o.id === sheet.id);
      return orc ? orc.name.toUpperCase() : "ORCO";
    }
    case "orcos": return "LA TRIBU";
    case "tienda": return "TIENDA";
    case "mercado": return "MERCADO";
    case "objetivos": return "MISIONES / OBJETIVOS";
    case "entrenamiento": return "ENTRENAMIENTO";
    case "ajustes": return "CONFIGURACION";
  }
}

function HudChip({
  icon, label, value, rate, danger, badge, accent, capacity, raw,
}: {
  icon: string;
  label: string;
  value: string;
  rate?: number;
  danger?: boolean;
  badge?: string;
  accent: string;
  capacity?: [number, number];
  raw?: number;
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
  return (
    <div
      className="hud-chip flex h-10 shrink-0 items-center gap-1.5 px-2 pb-1"
      style={{ ["--chip" as string]: accent }}
      aria-label={`${label} ${value}${rate !== undefined ? `, ${fmtRate(rate)}` : ""}${badge ? `, ${badge}` : ""}`}
    >
      <PxIcon name={icon} size={24} />
      <span className="flex flex-col justify-center">
        <span className={`font-pixel whitespace-nowrap text-[12px] leading-4 ${danger ? "px-blink text-[#ff6b7a]" : "text-white"} ${pop ? "px-chip-pop" : ""}`} style={{ textShadow: "2px 2px 0 #0b0820" }}>
          {value}
        </span>
        {(rate !== undefined || badge) && (
          <span className={`font-pixel whitespace-nowrap text-[7px] leading-3 max-[899px]:hidden ${badge ? "px-blink text-[#ffcd75]" : rate !== undefined && rate >= 0 ? "text-[#a7f070]" : "text-[#ef7d57]"}`}>
            {badge ?? (rate !== undefined ? fmtRate(rate) : "")}
          </span>
        )}
      </span>
      {capacity && (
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
    </div>
  );
}

function NavBtn({
  icon, label, color, active, badge, onClick,
}: {
  icon: string;
  label: string;
  color: string;
  active?: boolean;
  badge?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className="px-btn relative order-3 flex w-[64px] shrink-0 flex-col items-center justify-center gap-0.5 px-1.5 py-1.5 min-[640px]:order-none min-[640px]:w-[78px] [@media(orientation:landscape)_and_(max-height:540px)]:order-none [@media(orientation:landscape)_and_(max-height:540px)]:w-16 [@media(orientation:landscape)_and_(max-height:540px)]:px-1 [@media(orientation:landscape)_and_(max-height:540px)]:py-1"
      style={{
        backgroundColor: color,
        outline: active ? "3px solid #ffcd75" : undefined,
        outlineOffset: -3,
      }}
    >
      <PxIcon name={icon} size={32} className="[@media(orientation:landscape)_and_(max-height:540px)]:h-6 [@media(orientation:landscape)_and_(max-height:540px)]:w-6" />
      <span className="font-pixel whitespace-nowrap px-1 text-[7px] leading-3 text-white [@media(orientation:landscape)_and_(max-height:540px)]:text-[6px]" style={{ textShadow: "1px 1px 0 #000" }}>
        {pxText(label.toUpperCase())}
      </span>
      {badge !== undefined && (
        <span className="font-pixel absolute -right-1.5 -top-1.5 z-10 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-white bg-[#c22e2e] px-1 text-[9px] text-white" style={{ boxShadow: "2px 2px 0 rgba(0,0,0,0.6), inset 0 2px 0 rgba(255,255,255,0.45)" }}>
          {badge}
        </span>
      )}
    </button>
  );
}

// ------------------------------------------------------------ paneles

function SheetShell({
  title, onClose, children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-40">
      <button
        type="button"
        aria-label="Cerrar panel"
        onClick={onClose}
        className="px-backdrop absolute inset-0 h-full w-full bg-[#0b0820]/75"
      />
      <section
        className="px-frame px-rise absolute inset-x-0 bottom-0 mx-auto max-h-[86dvh] w-full max-w-3xl overflow-y-auto bg-[#1e1845] pb-safe"
        style={{ ["--frame" as string]: "#2b7fd4" }}
        aria-label={title}
      >
        <div className="modal-header sticky top-0 z-10 flex items-center justify-between border-b-[3px] border-black px-3 py-2.5">
          <h2 className="font-pixel px-1 text-[11px] text-white" style={{ textShadow: "2px 2px 0 #0b0820" }}>{pxText(title)}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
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

function GoldCost({ amount, game }: { amount: number; game: GameState }) {
  const afford = game.resources.oro >= amount;
  return (
    <span className={`flex items-center gap-1 ${afford ? "text-[#ffcd75]" : "text-[#b13e53]"}`}>
      <PxIcon name="oro" size={16} />
      <span className="font-pixel text-[9px]">{fmt(amount)}</span>
    </span>
  );
}

function BuildSheet({
  game, cell, onBuild,
}: {
  game: GameState;
  cell: number;
  onBuild: (type: RoomType) => void;
}) {
  void cell;
  return (
    <div>
      <p className="mb-3 text-xl leading-6 text-[#cdbcf5]">
        Oro disponible: <span className="text-[#ffcd75]">{fmt(game.resources.oro)}</span>.
        Cada sala nueva encarece la siguiente.
      </p>
      <ul className="space-y-2">
        {ROOM_TYPES.map((type) => {
          const def = ROOMS[type];
          const cost = buildCost(game, type);
          const afford = game.resources.oro >= cost;
          return (
            <li
              key={type}
              className="flex items-center gap-3 border-[3px] border-black px-2 py-2"
              style={{
                background: `linear-gradient(120deg, ${def.wall} 0%, #241a4d 78%, #171233 100%)`,
                boxShadow: "inset 0 2px 0 rgba(255,255,255,0.22), inset 0 -3px 0 rgba(0,0,0,0.45)",
              }}
            >
              <img src={roomIcon(type)} alt="" width={64} height={48} className="pixelated shrink-0 border-2 border-black" draggable={false} />
              <div className="min-w-0 flex-1">
                <p className="font-pixel text-[9px] leading-4 text-white">{pxText(def.name.toUpperCase())}</p>
                <p className="text-lg leading-5 text-[#f4f4f4]/85">{def.desc}</p>
              </div>
              <button
                type="button"
                disabled={!afford}
                onClick={() => onBuild(type)}
                aria-label={`Construir ${def.name} por ${cost} de oro`}
                className="px-btn font-pixel shrink-0 bg-[#38b764] px-2.5 py-2.5 text-[8px] leading-4 text-[#100c26]"
              >
                CONSTRUIR
                <span className="mt-1 flex justify-center">
                  <GoldCost amount={cost} game={game} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function OrcRow({
  game, orc, frame, onTap, action,
}: {
  game: GameState;
  orc: Orc;
  frame: number;
  onTap?: () => void;
  action?: React.ReactNode;
}) {
  const room = orc.room !== null ? game.cells[orc.room] : null;
  const shirt = room ? ROOMS[room.type].frame : "#4a5fc9";
  return (
    <li className="flex items-center gap-2.5 border-[3px] border-black bg-[#100c26] px-2 py-1.5">
      <button
        type="button"
        onClick={onTap}
        aria-label={`Ver tarjeta de ${orc.name}`}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
      >
        <img src={orcSprite(orc.skin, orc.hair, shirt, frame, room?.type ?? null, orc.id)} alt="" width={40} height={47} className="pixelated shrink-0" draggable={false} />
        <span className="min-w-0">
          <span className="font-pixel block truncate text-[9px] leading-4 text-white">
            {pxText(orc.name.toUpperCase())} <span className="text-[#5ce1ff]">NV {orc.level}</span>
          </span>
          <span className="block truncate text-lg leading-5 text-[#cdbcf5]">
            {room ? ROOMS[room.type].name : "Sin sala"} · FUE {effectiveStat(orc, "FUE")} AGI {effectiveStat(orc, "AGI")} INT {effectiveStat(orc, "INT")} CAR {effectiveStat(orc, "CAR")}
          </span>
        </span>
      </button>
      {action}
    </li>
  );
}

function RoomSheet({
  game, cell, frame, onUpgrade, onDemolish, onOrc, onAssign, onUnassign,
}: {
  game: GameState;
  cell: number;
  frame: number;
  onUpgrade: () => void;
  onDemolish: () => void;
  onOrc: (id: number) => void;
  onAssign: (orcId: number) => void;
  onUnassign: (orcId: number) => void;
}) {
  const [confirmDemolish, setConfirmDemolish] = useState(false);
  const room = game.cells[cell];
  if (!room) return <p className="text-xl">Roca sin excavar.</p>;
  const def = ROOMS[room.type];
  const workers = roomWorkers(game, cell);
  const prod = roomProduction(game, cell);
  const cost = upgradeCost(room);
  const maxed = room.level >= 5;
  const idle = game.orcs.filter((o) => o.room === null);
  const d = derived(game);
  const invested = roomInvested(room);
  const refund = demolishRefund(room);
  const warnings = demolishWarnings(game, cell);

  return (
    <div>
      <div className="flex items-start gap-3">
        <img src={roomScene(room.type, room.level, frame, cell)} alt="" width={96} height={72} className="pixelated shrink-0 border-[3px] border-black" draggable={false} />
        <div className="min-w-0 flex-1">
          <p className="font-pixel text-[10px] leading-5 text-white">
            NIVEL {room.level}/5
          </p>
          <p className="text-xl leading-6 text-[#cdbcf5]">{def.desc}</p>
          {def.prod && (
            <p className="flex items-center gap-1.5 text-xl leading-6">
              <PxIcon name={def.prod} size={18} />
              <span className="text-[#a7f070]">+{prod.toFixed(2)}/min</span>
              {room.type === "mina" && (
                <span className="text-[#cdbcf5]">· véndelos en el mercado</span>
              )}
            </p>
          )}
          {def.energy > 0 && (
            <p className="flex items-center gap-1.5 text-xl leading-6">
              <PxIcon name="energia" size={18} />
              {workers.length === 0 ? (
                <span className="text-[#a7f070]">
                  Sin orcos: consume 0 energía
                </span>
              ) : (
                <span className="text-[#cdbcf5]">
                  Consume {roomEnergyUse(game, cell).toFixed(2)} energía/min
                </span>
              )}
            </p>
          )}
          {room.type === "dormitorio" && (
            <p className="text-xl leading-6 text-[#a7f070]">Cupo +{4 * room.level} orcos</p>
          )}
          {room.type === "almacen" && (
            <p className="text-xl leading-6 text-[#a7f070]">Almacenamiento +{200 * room.level}</p>
          )}
          {room.type === "radio" && (
            <div className="mt-1">
              <p className="text-lg leading-5 text-[#cdbcf5]">
                Señal de reclutamiento {game.orcs.length >= d.cap ? "(sin cupo)" : ""}
              </p>
              <Bar value={game.radioProgress} max={240} color="#5ce1ff" />
            </div>
          )}
        </div>
      </div>

      <button
        type="button"
        disabled={maxed || game.resources.oro < cost}
        onClick={onUpgrade}
        aria-label={maxed ? "Sala a nivel máximo" : `Mejorar ${def.name} a nivel ${room.level + 1} por ${cost} de oro`}
        className="px-btn font-pixel mt-3 flex w-full items-center justify-center gap-3 bg-[#3b5dc9] py-3 text-[10px] text-white"
      >
        {maxed ? "NIVEL MAXIMO" : `MEJORAR A NV ${room.level + 1}`}
        {!maxed && <GoldCost amount={cost} game={game} />}
      </button>
      {!maxed && def.prod && (
        <p className="mt-1.5 text-center text-lg leading-5 text-[#cdbcf5]">
          Producción x1.4 al mejorar
        </p>
      )}

      {/* Demoler: recupera el 75% de lo invertido, con confirmación */}
      {!confirmDemolish ? (
        <button
          type="button"
          onClick={() => setConfirmDemolish(true)}
          aria-label={`Demoler ${def.name} y recuperar ${refund} de oro, el 75% de lo invertido`}
          className="px-btn font-pixel mt-2.5 flex w-full items-center justify-center gap-3 bg-[#b13e53] py-3 text-[10px] text-white"
        >
          <PxIcon name="martillo" size={18} />
          DEMOLER · RECUPERAR
          <span className="flex items-center gap-1 text-[#ffcd75]">
            <PxIcon name="oro" size={16} />
            <span className="font-pixel text-[9px]">{fmt(refund)}</span>
          </span>
        </button>
      ) : (
        <div
          className="px-frame mt-2.5 bg-[#2c1428] px-3 py-3"
          style={{ ["--frame" as string]: "#b13e53" }}
          role="alertdialog"
          aria-label={`Confirmar demolición de ${def.name}`}
        >
          <p className="font-pixel text-center text-[10px] leading-5 text-white">
            {pxText(`¿DEMOLER ${def.name.toUpperCase()} NV ${room.level}?`)}
          </p>
          <p className="mt-2 text-center text-xl leading-6 text-[#f4f4f4]">
            Invertido en esta sala:{" "}
            <span className="text-[#ffcd75]">{fmt(invested)} de oro</span>.
            <br />
            Recuperas el 75%:{" "}
            <span className="font-pixel text-[11px] text-[#a7f070]">
              +{fmt(refund)} ORO
            </span>
            .
          </p>
          <p className="mt-1.5 text-center text-lg leading-5 text-[#cdbcf5]">
            La celda volverá a roca excavable
            {workers.length > 0
              ? ` y ${workers.length === 1 ? "el orco que trabaja" : `los ${workers.length} orcos que trabajan`} aquí ${workers.length === 1 ? "quedará" : "quedarán"} sin sala.`
              : "."}
          </p>
          {warnings.map((w) => (
            <p
              key={w}
              className="mt-2 flex items-start gap-2 border-2 border-[#ffcd75]/70 bg-[#0b0820]/60 px-2.5 py-1.5 text-lg leading-5 text-[#ffcd75]"
              role="alert"
            >
              <span aria-hidden>⚠</span>
              <span>{w}</span>
            </p>
          ))}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={onDemolish}
              aria-label={`Sí, demoler ${def.name} y recuperar ${refund} de oro`}
              className="px-btn font-pixel flex-1 bg-[#e02424] py-3 text-[10px] text-white"
            >
              SI, DEMOLER
            </button>
            <button
              type="button"
              onClick={() => setConfirmDemolish(false)}
              className="px-btn font-pixel flex-1 bg-[#3b5dc9] py-3 text-[10px] text-white"
            >
              CANCELAR
            </button>
          </div>
        </div>
      )}

      {room.type !== "almacen" && (
        <>
          <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#5ce1ff]">
            TRABAJANDO ({workers.length}/{MAX_WORKERS})
          </h3>
          {workers.length === 0 ? (
            <p className="text-xl leading-6 text-[#ffcd75]">Nadie trabaja aquí. Asigna orcos:</p>
          ) : (
            <ul className="space-y-2">
              {workers.map((orc) => (
                <OrcRow
                  key={orc.id}
                  game={game}
                  orc={orc}
                  frame={frame}
                  onTap={() => onOrc(orc.id)}
                  action={
                    <button
                      type="button"
                      onClick={() => onUnassign(orc.id)}
                      aria-label={`Quitar a ${orc.name} de ${def.name}`}
                      className="px-btn font-pixel shrink-0 bg-[#b13e53] px-2 py-2 text-[8px] text-white"
                    >
                      QUITAR
                    </button>
                  }
                />
              ))}
            </ul>
          )}
          {workers.length < MAX_WORKERS && idle.length > 0 && (
            <>
              <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#5ce1ff]">ORCOS SIN SALA</h3>
              <ul className="space-y-2">
                {idle.map((orc) => (
                  <OrcRow
                    key={orc.id}
                    game={game}
                    orc={orc}
                    frame={frame}
                    onTap={() => onOrc(orc.id)}
                    action={
                      <button
                        type="button"
                        onClick={() => onAssign(orc.id)}
                        aria-label={`Asignar a ${orc.name} a ${def.name}`}
                        className="px-btn font-pixel shrink-0 bg-[#38b764] px-2 py-2 text-[8px] text-[#100c26]"
                      >
                        ASIGNAR
                      </button>
                    }
                  />
                ))}
              </ul>
            </>
          )}
          {workers.length < MAX_WORKERS && idle.length === 0 && (
            <p className="mt-3 text-lg leading-5 text-[#cdbcf5]">
              Todos los orcos tienen sala. Toca un orco en el refugio y pulsa
              «Asignar a una sala» para moverlo aquí.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function OrcSheet({
  game, orcId, frame, onAssignMode, onAssignRoom, onUnassign, onEquip, onPotion,
}: {
  game: GameState;
  orcId: number;
  frame: number;
  onAssignMode: () => void;
  onAssignRoom: (cell: number) => void;
  onUnassign: () => void;
  onEquip: (itemId: string) => void;
  onPotion: () => void;
}) {
  const orc = game.orcs.find((o) => o.id === orcId);
  if (!orc) return <p className="text-xl">Ese orco ya no está.</p>;
  const room = orc.room !== null ? game.cells[orc.room] : null;
  const shirt = room ? ROOMS[room.type].frame : "#4a5fc9";
  const potions = game.inventory["pocion_salud"] ?? 0;
  const gearInBag = SHOP.filter((i) => i.kind === "equipo" && (game.inventory[i.id] ?? 0) > 0);
  const roomsWithSpace = game.cells
    .map((r, i) => ({ r, i }))
    .filter(({ r, i }) => r && r.type !== "almacen" && i !== orc.room && roomWorkers(game, i).length < MAX_WORKERS);

  return (
    <div>
      <div className="flex items-start gap-3">
        <img
          src={orcSprite(orc.skin, orc.hair, shirt, frame, room?.type ?? null, orc.id)}
          alt={`Sprite de ${orc.name}`}
          width={84}
          height={98}
          className="pixelated border-[3px] border-black bg-[#2c2360] p-1"
          draggable={false}
        />
        <div className="min-w-0 flex-1">
          <p className="font-pixel text-[10px] leading-5 text-white">
            NIVEL {orc.level} <span className="text-[#cdbcf5]">· {room ? ROOMS[room.type].name : "SIN SALA"}</span>
          </p>
          <div className="mt-1.5">
            <p className="flex justify-between text-lg leading-5">
              <span className="text-[#cdbcf5]">Salud</span>
              <span>{Math.floor(orc.health)}/{orc.maxHealth}</span>
            </p>
            <Bar value={orc.health} max={orc.maxHealth} color="#38b764" />
          </div>
          <div className="mt-1.5">
            <p className="flex justify-between text-lg leading-5">
              <span className="text-[#cdbcf5]">Felicidad</span>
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
        </div>
      </div>

      <div className="mt-4 grid grid-cols-5 gap-1.5">
        {STATS.map((stat) => {
          const eff = effectiveStat(orc, stat);
          const bonus = eff - orc.stats[stat];
          return (
            <div key={stat} className="border-[3px] border-black bg-[#100c26] px-1 py-2 text-center">
              <p className="font-pixel text-[8px] text-[#5ce1ff]">{stat}</p>
              <p className="font-pixel mt-1 text-[13px] text-white">
                {eff}
                {bonus > 0 && <span className="text-[8px] text-[#a7f070]"> +{bonus}</span>}
              </p>
              <p className="mt-0.5 text-base leading-4 text-[#cdbcf5]">{STAT_NAMES[stat]}</p>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={onAssignMode}
          className="px-btn font-pixel flex-1 bg-[#38b764] py-3 text-[9px] leading-4 text-[#100c26]"
        >
          ASIGNAR A UNA SALA
        </button>
        {orc.room !== null && (
          <button
            type="button"
            onClick={onUnassign}
            aria-label={`Quitar a ${orc.name} de su sala`}
            className="px-btn font-pixel bg-[#b13e53] px-3 py-3 text-[9px] text-white"
          >
            QUITAR
          </button>
        )}
        <button
          type="button"
          onClick={onPotion}
          disabled={potions <= 0}
          aria-label={`Usar poción de salud en ${orc.name}, tienes ${potions}`}
          className="px-btn font-pixel flex items-center gap-1.5 bg-[#5d275d] px-3 py-3 text-[9px] text-white"
        >
          <PxIcon name="pocion" size={18} /> x{potions}
        </button>
      </div>

      {gearInBag.length > 0 && (
        <>
          <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#5ce1ff]">EQUIPO EN INVENTARIO</h3>
          <ul className="space-y-2">
            {gearInBag.map((item) => (
              <li key={item.id} className="flex items-center gap-3 border-[3px] border-black bg-[#100c26] px-2 py-2">
                <PxIcon name={item.id === "hacha_hierro" ? "hacha" : item.id === "amuleto_chaman" ? "amuleto" : item.id === "botas_rapidas" ? "botas" : "collar"} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="font-pixel text-[9px] leading-4 text-white">
                    {pxText(item.name.toUpperCase())} x{game.inventory[item.id]}
                  </p>
                  <p className="text-lg leading-5 text-[#cdbcf5]">{item.desc}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onEquip(item.id)}
                  aria-label={`Equipar ${item.name} a ${orc.name}`}
                  className="px-btn font-pixel shrink-0 bg-[#ffcd75] px-2.5 py-2.5 text-[8px] text-[#100c26]"
                >
                  EQUIPAR
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {roomsWithSpace.length > 0 && (
        <>
          <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#5ce1ff]">MOVER A…</h3>
          <div className="flex flex-wrap gap-2">
            {roomsWithSpace.map(({ r, i }) => (
              <button
                key={i}
                type="button"
                onClick={() => onAssignRoom(i)}
                aria-label={`Asignar a ${orc.name} a ${ROOMS[r!.type].name}`}
                className="px-btn font-pixel px-2.5 py-2.5 text-[8px] text-white"
                style={{ background: ROOMS[r!.type].wall }}
              >
                {pxText(ROOMS[r!.type].name.toUpperCase())} {roomWorkers(game, i).length}/{MAX_WORKERS}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function OrcosSheet({
  game, frame, onOrc,
}: {
  game: GameState;
  frame: number;
  onOrc: (id: number) => void;
}) {
  const d = derived(game);
  const sorted = [...game.orcs].sort((a, b) => {
    if ((a.room === null) !== (b.room === null)) return a.room === null ? -1 : 1;
    return b.level - a.level;
  });
  return (
    <div>
      <p className="mb-3 text-xl leading-6 text-[#cdbcf5]">
        {game.orcs.length} de {d.cap} orcos · felicidad media {Math.round(d.happinessAvg)}%.
        Recluta más con la radio y dormitorios.
      </p>
      <ul className="space-y-2">
        {sorted.map((orc) => (
          <OrcRow
            key={orc.id}
            game={game}
            orc={orc}
            frame={frame}
            onTap={() => onOrc(orc.id)}
            action={
              orc.room === null ? (
                <span className="font-pixel px-blink shrink-0 bg-[#ffcd75] px-1.5 py-1 text-[7px] text-[#100c26]">
                  SIN SALA
                </span>
              ) : undefined
            }
          />
        ))}
      </ul>
    </div>
  );
}

const SHOP_ICONS: Record<string, string> = {
  caja_comida: "comida",
  caja_agua: "agua",
  pocion_salud: "pocion",
  hacha_hierro: "hacha",
  amuleto_chaman: "amuleto",
  botas_rapidas: "botas",
  collar_jefe: "collar",
  caja_sorpresa: "sorpresa",
};

function TiendaSheet({
  game, onBuy,
}: {
  game: GameState;
  onBuy: (id: string) => void;
}) {
  const bag = SHOP.filter((i) => (game.inventory[i.id] ?? 0) > 0);
  return (
    <div>
      <p className="mb-3 flex items-center gap-2 text-xl leading-6 text-[#cdbcf5]">
        Oro: <PxIcon name="oro" size={18} />
        <span className="font-pixel text-[11px] text-[#ffcd75]">{fmt(game.resources.oro)}</span>
        {bag.length > 0 && (
          <span className="ml-2">
            Inventario: {bag.map((i) => `${i.name} x${game.inventory[i.id]}`).join(" · ")}
          </span>
        )}
      </p>
      <ul className="space-y-2">
        {SHOP.map((item) => {
          const afford = game.resources.oro >= item.price;
          return (
            <li key={item.id} className="flex items-center gap-3 border-[3px] border-black bg-[#100c26] px-2 py-2">
              <PxIcon name={SHOP_ICONS[item.id] ?? "caja"} size={38} />
              <div className="min-w-0 flex-1">
                <p className="font-pixel text-[9px] leading-4 text-white">{pxText(item.name.toUpperCase())}</p>
                <p className="text-lg leading-5 text-[#cdbcf5]">{item.desc}</p>
              </div>
              <button
                type="button"
                disabled={!afford}
                onClick={() => onBuy(item.id)}
                aria-label={`Comprar ${item.name} por ${item.price} de oro`}
                className="px-btn font-pixel shrink-0 bg-[#38b764] px-2.5 py-2.5 text-[8px] leading-4 text-[#100c26]"
              >
                COMPRAR
                <span className="mt-1 flex justify-center">
                  <GoldCost amount={item.price} game={game} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-lg leading-5 text-[#cdbcf5]">
        El equipo y las pociones se usan desde la tarjeta de cada orco.
      </p>
    </div>
  );
}

function MercadoSheet({
  game, now, onSell,
}: {
  game: GameState;
  now: number;
  onSell: (r: "comida" | "agua" | "energia" | "minerales", qty: number) => void;
}) {
  const resources = ["minerales", "comida", "agua", "energia"] as const;
  const nextHour = 60 - new Date(now).getMinutes();
  return (
    <div>
      <p className="mb-3 text-xl leading-6 text-[#cdbcf5]">
        Vende excedentes. Los precios fluctúan cada hora
        (nuevos en ~{nextHour} min). Oro:{" "}
        <span className="font-pixel text-[11px] text-[#ffcd75]">{fmt(game.resources.oro)}</span>
      </p>
      <ul className="space-y-2">
        {resources.map((r) => {
          const { price, trend } = marketPrice(r, now);
          const stock = Math.floor(game.resources[r]);
          return (
            <li key={r} className="border-[3px] border-black bg-[#100c26] px-2 py-2">
              <div className="flex items-center gap-3">
                <PxIcon name={r} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="font-pixel text-[9px] leading-4 text-white">
                    {pxText(RESOURCE_NAMES[r].toUpperCase())} · {fmt(stock)} U.
                  </p>
                  <p className="text-lg leading-5 text-[#cdbcf5]">
                    Precio: <span className="text-[#ffcd75]">{price.toFixed(2)} oro/u</span>{" "}
                    <span className={trend >= 0 ? "text-[#a7f070]" : "text-[#ef7d57]"}>
                      {trend >= 0 ? "▲ subiendo" : "▼ bajando"}
                    </span>
                  </p>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {[10, 50, stock].map((qty, idx) => {
                  const label = idx === 2 ? `TODO (${stock})` : `VENDER ${qty}`;
                  const sellQty = idx === 2 ? stock : qty;
                  return (
                    <button
                      key={label}
                      type="button"
                      disabled={stock <= 0 || sellQty <= 0}
                      onClick={() => onSell(r, sellQty)}
                      aria-label={`Vender ${sellQty} de ${RESOURCE_NAMES[r].toLowerCase()} por ${(Math.min(sellQty, stock) * price).toFixed(1)} de oro`}
                      className="px-btn font-pixel bg-[#ffcd75] px-1 py-2.5 text-[8px] leading-4 text-[#100c26]"
                    >
                      {label}
                      <span className="block text-[7px] text-[#5d275d]">
                        +{(Math.min(sellQty, stock) * price).toFixed(1)} ORO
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
  game, onClaim,
}: {
  game: GameState;
  onClaim: (id: string) => void;
}) {
  return (
    <div>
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
                    {claimed ? "✓ " : ""}{obj.text}
                  </p>
                  <p className="text-lg leading-5 text-[#cdbcf5]">
                    {fmt(Math.min(p.cur, p.target))}/{fmt(p.target)} · recompensa {obj.reward} oro
                  </p>
                  <div className="mt-1">
                    <Bar value={p.cur} max={p.target} color={done ? "#a7f070" : "#41a6f6"} />
                  </div>
                </div>
                {done && !claimed && (
                  <button
                    type="button"
                    onClick={() => onClaim(obj.id)}
                    aria-label={`Reclamar ${obj.reward} de oro por: ${obj.text}`}
                    className="px-btn font-pixel px-blink shrink-0 bg-[#ffcd75] px-2.5 py-2.5 text-[8px] leading-4 text-[#100c26]"
                  >
                    RECLAMAR
                    <span className="mt-1 flex justify-center">
                      <GoldCost amount={obj.reward} game={game} />
                    </span>
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

    </div>
  );
}

// Panel de ENTRENA: nunca es EXCAVAR SALA. Con sala construida muestra
// la sala de Entrenamiento (asignar/mejorar); sin sala, explica cómo
// funciona, ordena a los guerreros por FUE y ofrece construirla aquí.
function EntrenamientoSheet({
  game, cell, frame, onBuild, onUpgrade, onDemolish, onOrc, onAssign, onUnassign,
}: {
  game: GameState;
  cell: number;
  frame: number;
  onBuild: () => void;
  onUpgrade: () => void;
  onDemolish: () => void;
  onOrc: (id: number) => void;
  onAssign: (orcId: number) => void;
  onUnassign: (orcId: number) => void;
}) {
  if (cell >= 0) {
    return (
      <div>
        <p className="mb-3 flex items-center gap-2 text-xl leading-6 text-[#cdbcf5]">
          <PxIcon name="espadas" size={22} />
          Los orcos asignados suben su FUE entrenando aquí.
        </p>
        <RoomSheet
          game={game}
          cell={cell}
          frame={frame}
          onUpgrade={onUpgrade}
          onDemolish={onDemolish}
          onOrc={onOrc}
          onAssign={onAssign}
          onUnassign={onUnassign}
        />
      </div>
    );
  }
  const cost = buildCost(game, "entrenamiento");
  const afford = game.resources.oro >= cost;
  const hasRock = game.cells.some((c) => c === null);
  const warriors = [...game.orcs].sort(
    (a, b) => effectiveStat(b, "FUE") - effectiveStat(a, "FUE"),
  );
  return (
    <div>
      <p className="mb-3 flex items-start gap-2 text-xl leading-6 text-[#cdbcf5]">
        <PxIcon name="espadas" size={24} className="mt-0.5" />
        <span>
          Aún no hay sala de Entrenamiento. Cuando la construyas, los
          orcos asignados subirán su <span className="text-[#ffcd75]">FUE</span> golpeando
          el muñeco de práctica.
        </span>
      </p>
      <button
        type="button"
        disabled={!afford || !hasRock}
        onClick={onBuild}
        aria-label={`Construir sala de Entrenamiento por ${cost} de oro`}
        className="px-btn font-pixel flex w-full items-center justify-center gap-3 bg-[#8b2fc9] py-3 text-[10px] text-white"
      >
        {hasRock ? "CONSTRUIR ENTRENAMIENTO" : "NO QUEDA ROCA POR EXCAVAR"}
        {hasRock && <GoldCost amount={cost} game={game} />}
      </button>
      {!afford && hasRock && (
        <p className="mt-2 text-center text-lg leading-5 text-[#ef7d57]">
          Te faltan {fmt(cost - game.resources.oro)} de oro.
        </p>
      )}
      <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#5ce1ff]">
        GUERREROS POR FUE
      </h3>
      <ul className="space-y-2">
        {warriors.map((orc) => (
          <OrcRow key={orc.id} game={game} orc={orc} frame={frame} onTap={() => onOrc(orc.id)} />
        ))}
      </ul>
    </div>
  );
}

// Panel del engranaje: Configuración/Ajustes (pausa, rendimiento,
// registro y reinicio). Las misiones viven solo en el botón MISIONES.
function AjustesSheet({
  game, perf, paused, confirmReset, setConfirmReset, onReset,
}: {
  game: GameState;
  perf: PerfInfo | null;
  paused: boolean;
  confirmReset: boolean;
  setConfirmReset: (v: boolean) => void;
  onReset: () => void;
}) {
  return (
    <div>
      <p className="flex items-center justify-center gap-2 border-[3px] border-black bg-[#100c26] px-2 py-2.5 text-center text-xl leading-6 text-[#cdbcf5]">
        <PxIcon name={paused ? "play" : "pausa"} size={20} />
        {paused
          ? "La tribu está en pausa. Reanuda con el botón ▶ de arriba."
          : "La tribu está trabajando. Pausa con el botón || de arriba."}
      </p>

      {perf && (
        <p className="font-pixel mt-5 border-[3px] border-black bg-[#100c26] px-2 py-2 text-center text-[8px] leading-4 text-[#cdbcf5]">
          RENDIMIENTO: {perf.fps > 0 ? `${perf.fps} FPS` : "SIN MOVIMIENTO"} · LIENZO{" "}
          {perf.canvasW}×{perf.canvasH} · DPR {perf.dpr} · CALIDAD {perf.quality.toUpperCase()}
        </p>
      )}

      <h3 className="font-pixel mb-2 mt-6 text-[9px] text-[#5ce1ff]">REGISTRO DE LA TRIBU</h3>
      <ul className="space-y-1">
        {game.log.slice(0, 10).map((line, i) => (
          <li key={i} className="text-lg leading-5 text-[#cdbcf5]">· {line}</li>
        ))}
      </ul>

      <div className="mt-8 border-t-[3px] border-black pt-4">
        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="px-btn font-pixel w-full bg-[#b13e53] py-3 text-[9px] text-white"
          >
            REINICIAR PARTIDA
          </button>
        ) : (
          <div className="border-[3px] border-[#b13e53] bg-[#100c26] p-3 text-center">
            <p className="font-pixel text-[9px] leading-5 text-[#ef7d57]">
              ¿BORRAR LA PARTIDA Y EMPEZAR DE CERO?
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={onReset}
                className="px-btn font-pixel flex-1 bg-[#b13e53] py-3 text-[9px] text-white"
              >
                SI, REINICIAR
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-btn font-pixel flex-1 bg-[#4a5fc9] py-3 text-[9px] text-white"
              >
                CANCELAR
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
