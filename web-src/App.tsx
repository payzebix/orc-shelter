import { useCallback, useEffect, useRef, useState } from "react";
// Versión estática: el libro de partidas se guarda en
// localStorage del navegador (una partida por cuenta Privy,
// {v:2, saves:{userId: partida}}; el formato anterior de una
// sola partida se migra a __legacy__ y se vincula a la primera
// cuenta que entra, sin perder nada).
const SAVE_KEY = "orc-shelter-partida-v1";
// Respaldo del libro tal como estaba al abrir el juego: si el
// principal se corrompe o desaparece, se restaura este en vez de
// empezar de cero y pisar lo que hubiera. Nunca se borra al
// iniciar o cerrar sesión.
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
      (parsed.cells.length === 21 || parsed.cells.length === 24);
  } catch {
    return false;
  }
}
function loadSavedGame(): string | null {
  try {
    const main = window.localStorage.getItem(SAVE_KEY);
    if (validSave(main)) {
      window.localStorage.setItem(SAVE_BACKUP_KEY, main);
      return main;
    }
    const backup = window.localStorage.getItem(SAVE_BACKUP_KEY);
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
    window.localStorage.setItem(SAVE_KEY, state);
  } catch {
    // Almacenamiento no disponible (modo privado/cuota): el juego sigue.
  }
}
import {
BUILD_ORDER, FLEE_SPEED_MULT, MAX_CANDIDATES, MAX_WORKERS, OBJECTIVES, RADIO_THRESHOLD,
RECOVER_HEALTH_FRAC, REVIVE_GREATER_FRAC, REVIVE_HEALTH_FRAC, ROOMS, STORAGE_PER_LEVEL,
SHOP, STATS, acceptCandidate, banishOrc, activeMissions, applyOffline, assignOrc, buildCost, buildRoom, canTrain,
buyItem, claimMission, claimObjective, claimableMissions, cocinaWaterPerWorker,
demolishRefund, demolishRoom, demolishWarnings, digRequiredLevel,
derived, effectiveStat, enemyOf, ensureMissions, ensureState, equipItem, forjaMineralPerWorker,
isTrainingRoom, marketPrice, nextDailyReset, nextWeeklyReset, orcLocked, playerLevel, pxText,
rebuildCost, rebuildRoom, rejectCandidate, repairCost, repairRoom, roomEnergyUse, roomInvested, roomMaxHp,
newGame, orcArrived, radioEtaSec, roomOrcs, roomStatus, roomUnderAttack,
roomWorkers, sellResource, shopPrice, tick, trainCostFor, trainCostFactor,
trainCostForSkill, trainDurationMin, trainingGate, trainingOutcomes, upgradeCost,
upgradeRoom, useItem, usePotion, xpForLevel,
type GameState, type MissionPeriod, type OfflineSummary, type Orc, type Resource, type RoomType,
type ShopCategory,
} from "./game/engine";
import {
iconSprite, orcPortrait, orcSprite,
} from "./game/sprites";
import { ROOM_BG_URL } from "./game/roomImages";
import {
Shelter, type Burst, type PerfInfo, type Walker,
} from "./game/Shelter";
import {
enemyAttackName, engineText, incidentName, loadSettings, missionText, objectiveText, resourceName,
roomDesc, roomName, saveSettings, shopDesc, shopName, statCode, statName, t,
type Lang, type Settings,
} from "./game/i18n";
import { gameAudio, type SfxKind } from "./game/audio";
import { GAME_VERSION, isNewerVersion } from "./game/version";
import {
  disconnectPrivy, ensureWallet, getPrivyAccessToken, isPrivyConfigured, sendPrivyCode,
  shortAddress, startPrivy, storedPrivySession, subscribePrivyAuth,
  verifyPrivyCode, type PrivyAuthState, type PrivySession,
} from "./game/privy";
import { PRIVY_NETWORK_NAME } from "./game/privy-config";
import {
  capturePendingRef, claimReferralGold, clearPendingRef,
  confirmClaimApplied, confirmWelcomeClaimed, fetchReferralState,
  reportGoldGenerated, type ReferralState,
} from "./game/referrals";

type Sheet =
  | { kind: "build"; cell: number }
  | { kind: "room"; cell: number }
  | { kind: "orc"; id: number }
  | { kind: "orcos" }
  | { kind: "tienda" }
  | { kind: "mercado" }
  | { kind: "objetivos" }
  | { kind: "anuncios" }
  | { kind: "ajustes" }
  | { kind: "perfil" }
  | { kind: "referidos" }
  | null;

const fmt = (n: number, lang: Lang = "en") =>
  Math.floor(n).toLocaleString(lang === "es" ? "es-ES" : "en-US");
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
// Umbral de «oro generando poco» (corrección 2026-12-21: antes
// 1/min y el oro estaba en rojo casi toda la partida temprana,
// porque un taller inicial da ~0,5-1,0/min). Rojo solo si el neto
// es menor de 0,25/min (menos de 15/hora: prácticamente parado);
// con un taller trabajando ya va en verde.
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
  // Anuncios: instante en que se abrió ANUNCIOS por última vez
  // (persistido); los publicados después cuentan como no leídos.
  const [newsReadAt, setNewsReadAt] = useState<number>(() => loadNewsReadAt());
  // Banner de actualización: versión desplegada mayor que la
  // embebida (GAME_VERSION), detectada contra /version.json sin
  // caché. Se puede cerrar por esta sesión (sessionStorage).
  const [updateVersion, setUpdateVersion] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<number | null>(null);
  const [toast, setToast] = useState("");
  const [toastFading, setToastFading] = useState(false);
  const [logBanner, setLogBanner] = useState("");
  const [logFading, setLogFading] = useState(false);
  const [offline, setOffline] = useState<OfflineSummary | null>(null);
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
  // Privy (Base Sepolia testnet): sesión de wallet embebida. Sin
  // configurar no se carga el SDK y el juego funciona igual.
  const [privySession, setPrivySession] = useState<PrivySession | null>(
    () => storedPrivySession(),
  );
  const [privyBusy, setPrivyBusy] = useState(false);
  const [privyError, setPrivyError] = useState<string | null>(null);
  // Login headless por correo: paso correo -> código, UI del juego.
  const [privyStep, setPrivyStep] = useState<"email" | "code">("email");
  const [privyEmail, setPrivyEmail] = useState("");
  const [privyCode, setPrivyCode] = useState("");
  // Puerta de login obligatorio: sin sesión Privy confirmada no se
  // juega. La partida se carga detrás y se vincula a la cuenta.
  const [authState, setAuthState] = useState<PrivyAuthState>({
    ready: false, checking: true, authenticated: false, session: null,
    mountError: null, walletError: null, walletPending: false,
  });
  const [gateError, setGateError] = useState<string | null>(null);
  // La identidad es la cuenta Privy: se entra en cuanto la sesión
  // está confirmada, aunque la wallet embebida aún se esté
  // creando en segundo plano (nunca bloquea el juego).
  const authenticated =
    authState.authenticated && !!authState.session?.userId;
  // Referidos: estado del backend compartido + caja de bienvenida.
  const [referrals, setReferrals] = useState<ReferralState | null>(null);
  const [referralsError, setReferralsError] = useState<string | null>(null);
  const [referralsBusy, setReferralsBusy] = useState(false);
  const [welcomeBox, setWelcomeBox] = useState<
    { gold: number; itemId: string } | null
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
  const currentUserId = authState.session?.userId ?? "";
  pausedRef.current =
    paused || portraitPhone || !authenticated ||
    boundUserRef.current !== currentUserId;

  const gameRef = useRef<GameState | null>(null);
  const dirtyRef = useRef(false);
  // Libro de partidas por cuenta Privy (2026-12-21): cada cuenta
  // tiene SU partida (clave = userId). Antes había una sola
  // partida compartida: otra cuenta en el mismo navegador la
  // heredaba y podía cobrar su caja de bienvenida encima
  // (farmeable con cuentas alternas). La partida anterior sin
  // dueño (__legacy__) se vincula a la primera cuenta que entra
  // —la del jugador, con su sesión ya guardada— sin perder nada.
  const saveBookRef = useRef<Record<string, string>>({});
  const [bookLoaded, setBookLoaded] = useState(false);
  // Cuenta para la que ya cargó el libro: al cambiar de cuenta no
  // se vincula (ni se crea partida nueva) hasta que loadGame de
  // ESA cuenta termina, o se sobrescribiría su partida guardada.
  // "__local__" = libro local completo (versión web).
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  // Persistencia en servidor con identidad verificada: cada
  // llamada lleva el token de Privy y el servidor solo devuelve /
  // acepta la partida de ESA cuenta (nunca el libro entero).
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
  gameRef.current = game;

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
    setGame({ ...g });
  }, []);

  const privyFail = useCallback((error: unknown) => {
    // Detalle real (código/mensaje de Privy o del CDN) para
    // diagnosticar desde el teléfono sin adivinar.
    setPrivyError(error instanceof Error ? error.message : String(error));
    gameAudio.play("error");
  }, []);

  const onSendPrivyCode = useCallback(async () => {
    const email = privyEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setPrivyError(t(settingsRef.current.lang, "privyInvalidEmail"));
      gameAudio.play("error");
      return;
    }
    setPrivyBusy(true);
    setPrivyError(null);
    try {
      await sendPrivyCode(email);
      setPrivyStep("code");
      setPrivyCode("");
      gameAudio.play("objective");
    } catch (error) {
      privyFail(error);
    } finally {
      setPrivyBusy(false);
    }
  }, [privyEmail, privyFail]);

  const onVerifyPrivyCode = useCallback(async () => {
    if (!/^\d{6}$/.test(privyCode.trim())) {
      setPrivyError(t(settingsRef.current.lang, "privyInvalidCode"));
      gameAudio.play("error");
      return;
    }
    setPrivyBusy(true);
    setPrivyError(null);
    try {
      const session = await verifyPrivyCode(privyEmail, privyCode);
      setPrivySession(session);
      linkWallet(session.address);
      setPrivyStep("email");
      setPrivyCode("");
      gameAudio.play("objective");
      showToastRef.current(t(settingsRef.current.lang, "privyConnectedToast"));
    } catch (error) {
      privyFail(error);
    } finally {
      setPrivyBusy(false);
    }
  }, [privyCode, privyEmail, linkWallet, privyFail]);

  const onDisconnectPrivy = useCallback(async () => {
    setPrivyBusy(true);
    try {
      await disconnectPrivy();
    } catch {
      // Aunque el logout falle en red, la sesión local se limpia.
    } finally {
      setPrivySession(null);
      setReferrals(null);
      referralsInitForRef.current = "";
      setPrivyStep("email");
      setPrivyCode("");
      setPrivyBusy(false);
      showToastRef.current(t(settingsRef.current.lang, "privyDisconnectedToast"));
    }
  }, [linkWallet]);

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
        oro: "#ffcd75", comida: "#a7f070", agua: "#5ce1ff", energia: "#ffcd3b", minerales: "#c084fc",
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
      const result = fn(s);
      if (result) {
        showToast(engineText(settingsRef.current.lang, result.msg));
        if (result.ok && opts?.sfx) gameAudio.play(opts.sfx);
        if (!result.ok) gameAudio.play("error");
      } else if (opts?.sfx) {
        gameAudio.play(opts.sfx);
      }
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

  // Carga del libro de partidas (una por cuenta Privy). El
  // formato anterior (una sola partida JSON) se migra a
  // __legacy__ y se vincula a la primera cuenta que entre.
  const initSaveBook = useCallback((raw: string | null, forUserId?: string) => {
    const saves: Record<string, string> = {};
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as {
          v?: unknown; saves?: unknown; version?: unknown; cells?: unknown;
        };
        if (parsed.v === 2 && parsed.saves && typeof parsed.saves === "object") {
          for (const [k, v] of Object.entries(parsed.saves as Record<string, unknown>)) {
            if (typeof v === "string") saves[k] = v;
          }
        } else if (
          parsed.version === 1 && Array.isArray(parsed.cells) &&
          (parsed.cells.length === 21 || parsed.cells.length === 24)
        ) {
          saves["__legacy__"] = raw;
        }
      } catch {
        // Libro corrupto: se empieza vacío, sin pisar nada más.
      }
    }
    saveBookRef.current = { ...saveBookRef.current, ...saves };
    setBookLoaded(true);
    setLoadedFor(forUserId ?? "__local__");
  }, []);

  useEffect(() => {
    initSaveBook(loadSavedGame());
  }, [initSaveBook]);

  // Vincula la partida de la cuenta que entró: la suya si existe;
  // si no, la partida anterior sin dueño (la del jugador) pasa a
  // ser suya sin perder nada; si tampoco, partida nueva. Al
  // cambiar de cuenta se guarda la anterior en su clave y se
  // carga la de la nueva: nunca se mezclan.
  useEffect(() => {
    if (!bookLoaded || !authenticated || !currentUserId) return;
    if (loadedFor !== currentUserId && loadedFor !== "__local__") return;
    if (boundUserRef.current === currentUserId && gameRef.current) return;
    const saves = saveBookRef.current;
    const prevGame = gameRef.current;
    if (prevGame && boundUserRef.current && boundUserRef.current !== currentUserId) {
      saves[boundUserRef.current] = JSON.stringify(prevGame);
    }
    let raw = saves[currentUserId] ?? null;
    let claimedLegacy = false;
    if (!raw && saves["__legacy__"]) {
      raw = saves["__legacy__"];
      claimedLegacy = true;
      delete saves["__legacy__"];
    }
    const now = Date.now();
    let state: GameState | null = null;
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as GameState;
        if (
          parsed.version === 1 && Array.isArray(parsed.cells) &&
          (parsed.cells.length === 21 || parsed.cells.length === 24) &&
          (!parsed.ownerUserId || parsed.ownerUserId === currentUserId || claimedLegacy)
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
      const summary = applyOffline(state, now);
      if (summary && summary.minutes >= 5) setOffline(summary);
    }
    state.ownerUserId = currentUserId;
    if (authState.session?.address) state.walletAddress = authState.session.address;
    if (!initialSettingsRef.current?.stored && state.settings) {
      const merged: Settings = { hudHidden: false, ...state.settings };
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
  }, [bookLoaded, loadedFor, authenticated, currentUserId, authState.session, showToast]);

  // Puerta de login: el formulario de correo se muestra AL
  // INSTANTE y la sesión guardada se comprueba en segundo plano
  // por REST (sin esperar a que cargue ningún SDK). Si hay sesión
  // válida se entra solo; si no, el jugador ya puede escribir su
  // correo. El error, si lo hay, se muestra con su detalle real
  // encima del formulario, nunca en su lugar.
  useEffect(() => {
    const unsubscribe = subscribePrivyAuth((state) => {
      setAuthState(state);
      if (state.session) {
        setPrivySession(state.session);
        if (state.session.address) linkWallet(state.session.address);
      } else if (state.ready && !state.authenticated) {
        setPrivySession(null);
      }
      setGateError(state.mountError);
    });
    void startPrivy();
    return unsubscribe;
  }, [linkWallet]);

  // REINTENTAR reintenta de verdad: vuelve a comprobar la sesión
  // por REST y, si la wallet falta, remonta el SDK desde cero.
  const retryGate = useCallback(() => {
    setGateError(null);
    void startPrivy(true).then(() => {
      if (!storedPrivySession()?.address)
        void ensureWallet().catch(() => undefined);
    });
  }, []);

  const onRetryWallet = useCallback(() => {
    setPrivyError(null);
    ensureWallet()
      .then((session) => {
        setPrivySession(session);
        linkWallet(session.address);
      })
      .catch((error: unknown) => privyFail(error));
  }, [linkWallet, privyFail]);

  // Referidos: al backend solo va el nombre de usuario visible.
  // La identidad la toma el servidor del JWT verificado de Privy
  // (nunca del body) y el correo ya no viaja ni se expone.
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
        if (g.referralWelcomeId !== welcome.id) {
          update((s) => {
            s.resources.oro += welcome.gold;
            s.inventory[welcome.itemId] =
              (s.inventory[welcome.itemId] ?? 0) + 1;
            s.referralWelcomeId = welcome.id;
          }, { sfx: "objective" });
          setWelcomeBox({ gold: welcome.gold, itemId: welcome.itemId });
        }
        void confirmWelcomeClaimed(referralProfile(), welcome.id)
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
          s.resources.oro += total;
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
      setReferralsError(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setReferralsBusy(false);
    }
  }, [applyReferralPending, referralProfile, showToast]);

  // Al confirmar sesión (y con la partida cargada): vincular
  // cuenta, aplicar código pendiente y traer el estado de
  // referidos. Una vez por cuenta; el panel refresca al abrirse.
  useEffect(() => {
    if (!authenticated || !game) return;
    const userId = authState.session?.userId ?? authState.session?.address ?? "";
    if (!userId || referralsInitForRef.current === userId) return;
    referralsInitForRef.current = userId;
    void refreshReferrals();
  }, [authenticated, game, authState.session, refreshReferrals]);

  // Reporte del oro generado cada minuto jugando (acredita el 5%
  // a quien refirió) y al abrir el panel de referidos.
  useEffect(() => {
    if (!authenticated) return;
    const report = () => {
      const g = gameRef.current;
      if (!g) return;
      void reportGoldGenerated(
        referralProfile(),
        g.goldGeneratedTotal ?? 0,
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
      setReferralsError(
        error instanceof Error ? error.message : String(error),
      );
      gameAudio.play("error");
    } finally {
      setReferralsBusy(false);
    }
  }, [applyReferralPending, referralProfile]);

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
        speed: orc.medical === "toInfirmary" ? FLEE_SPEED_MULT : 1,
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

  // Ambiente según salas activas + sonidos de eventos del tick
  // (incidente, candidato nuevo, recluta aceptado, objetivo listo).
  const prevEventsRef = useRef<{ incident: boolean; orcs: number; candidates: number; claimable: number; trainFxId: number; down: number } | null>(null);
  const lastCombatFxRef = useRef<number | null>(null);
  const lastEnemyFxRef = useRef<number | null>(null);
  const lastEnemySoundRef = useRef(0);
  const lastAttackSoundRef = useRef(0);
  useEffect(() => {
    if (!game) return;
    let fire = 0, hum = 0, water = 0;
    game.cells.forEach((room, i) => {
      if (!room || roomWorkers(game, i).length === 0) return;
      if (room.type === "forja" || room.type === "cocina") fire = Math.min(1, fire + 0.6);
      if (room.type === "generador") hum = 1;
      if (room.type === "destileria") water = 1;
    });
    gameAudio.setLayers({ fire, hum, water });

    const claimableNow = OBJECTIVES.filter(
      (o) => !game.objectivesClaimed.includes(o.id) && o.progress(game).cur >= o.progress(game).target,
    ).length + claimableMissions(game, Date.now());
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
  }, [game]);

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
      // Solo se guarda la partida vinculada a su cuenta, en su
      // clave del libro; las demás cuentas quedan intactas.
      if (!boundUserRef.current || s.ownerUserId !== boundUserRef.current) return;
      dirtyRef.current = false;
      saveBookRef.current[boundUserRef.current] = JSON.stringify(s);
      persistGame(JSON.stringify({ v: 2, saves: saveBookRef.current }));
    };
    const schedule = () => {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(doSave, 12000);
    };
    const t = window.setInterval(schedule, 12000);
    const onVis = () => {
      if (document.visibilityState === "hidden") doSave();
    };
    flushSaveRef.current = doSave;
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

  // Comprobación de actualización: consulta /version.json del
  // mismo dominio sin caché al abrir, cada 5 min y al volver a
  // primer plano. Solo avisa si la versión desplegada es mayor
  // que la embebida (sin falsos positivos si coinciden) y no se
  // cerró ya en esta sesión. Si el archivo no existe (p. ej. en
  // el Space) no pasa nada.
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const res = await fetch(`version.json?t=${Date.now()}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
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
    void check();
    const timer = window.setInterval(() => void check(), 5 * 60_000);
    const onVis = () => {
      if (document.visibilityState === "visible") void check();
    };
    const onFocus = () => void check();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onFocus);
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
        update((s) => assignOrc(s, assigningId, cell), { sfx: "assign" });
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

  if (!bookLoaded) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#100c26] px-6">
        <p className="font-pixel px-blink text-xs text-[#a7f070]">{t(lang, "loading")}</p>
      </div>
    );
  }

  // Puerta de login obligatorio con Privy: sin sesión confirmada
  // no se entra a jugar. Al entrar se carga la partida DE ESA
  // cuenta (la anterior sin dueño se vincula a la primera cuenta
  // que entra, sin perderse).
  if (!authenticated) {
    return (
      <LoginGate
        lang={lang}
        onLang={(code) => updateSettings({ lang: code })}
        checking={authState.checking}
        gateError={gateError}
        onRetry={retryGate}
        pendingRef={pendingRefRef.current || null}
        busy={privyBusy}
        error={privyError}
        step={privyStep}
        email={privyEmail}
        code={privyCode}
        onEmail={setPrivyEmail}
        onCode={setPrivyCode}
        onSendCode={onSendPrivyCode}
        onVerifyCode={onVerifyPrivyCode}
        onChangeEmail={() => {
          setPrivyStep("email");
          setPrivyCode("");
          setPrivyError(null);
        }}
      />
    );
  }

  if (!game) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#100c26] px-6">
        <p className="font-pixel px-blink text-xs text-[#a7f070]">{t(lang, "loading")}</p>
      </div>
    );
  }

  const d = derived(game);
  const now = Date.now();
  const claimable = OBJECTIVES.filter(
    (o) => !game.objectivesClaimed.includes(o.id) && o.progress(game).cur >= o.progress(game).target,
  ).length + claimableMissions(game, now);
  const unassigned = game.orcs.filter((o) => o.room === null && !o.down && !o.medical);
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
  // Oro en rojo si genera poco: neto < 1/min (menos de 60/hora; una
  // sala cuesta 150+, así que por debajo de eso el oro no da para
  // construir). En verde cuando genera 1/min o más. Ver /docs.
  const goldLow = d.net.oro < GOLD_LOW_PER_MIN;
  const healthAvg = game.orcs.length
    ? game.orcs.reduce((a, o) => a + (o.maxHealth > 0 ? (o.health / o.maxHealth) * 100 : 100), 0) / game.orcs.length
    : 100;
  const hudHidden = settings.hudHidden === true;
  // Anuncios vigentes (3 días) y sin leer para la insignia.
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
          /* Modo ocultar: SOLO oro (con su +/min en rojo/verde) y
             vida %, sin rectángulos y con la misma división sutil,
             más el ojo como icono. El tablero gana el alto. */
          <div className="mx-auto flex max-w-[1600px] items-center justify-end px-2 py-0.5">
            <HudChip compact icon="oro" label={resourceName(lang, "oro")} accent={goldLow ? "#e04a5a" : "#f2b83b"} value={fmt(game.resources.oro, lang)} rate={d.net.oro} raw={game.resources.oro} rateAlways valueColor={goldLow ? "#ff6b7a" : "#a7f070"} ariaExtra={goldLow ? t(lang, "goldLowAria") : undefined} onDetail={() => openRateDetail("oro")} />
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
              al dejar presionado el chip. Oro en rojo si genera
              poco (<1/min neto), verde si genera bien. */}
          <HudChip grow={0.7} icon="oro" label={resourceName(lang, "oro")} accent={goldLow ? "#e04a5a" : "#f2b83b"} value={fmt(game.resources.oro, lang)} rate={d.net.oro} raw={game.resources.oro} valueColor={goldLow ? "#ff6b7a" : "#a7f070"} ariaExtra={goldLow ? t(lang, "goldLowAria") : undefined} onDetail={() => openRateDetail("oro")} />
          <span className="mx-0.5 hidden h-7 w-[2px] shrink-0 bg-white/30 min-[760px]:block" aria-hidden />
          <HudChip grow={1.25} icon="comida" label={resourceName(lang, "comida")} accent="#ef7d57" value={`${fmt(game.resources.comida, lang)}/${d.storage.comida}`} rate={d.net.comida} danger={game.resources.comida <= 0.01} capacity={[game.resources.comida, d.storage.comida]} raw={game.resources.comida} onDetail={() => openRateDetail("comida")} />
          <HudChip grow={1.25} icon="agua" label={resourceName(lang, "agua")} accent="#41a6f6" value={`${fmt(game.resources.agua, lang)}/${d.storage.agua}`} rate={d.net.agua} danger={game.resources.agua <= 0.01} badge={kitchenNoWater ? t(lang, "kitchenWaterBadge") : undefined} capacity={[game.resources.agua, d.storage.agua]} raw={game.resources.agua} onDetail={() => openRateDetail("agua")} />
          <HudChip grow={1.25} icon="energia" label={resourceName(lang, "energia")} accent="#ffcd3b" value={`${fmt(game.resources.energia, lang)}/${d.storage.energia}`} rate={d.net.energia} danger={game.resources.energia <= 0.01 && d.net.energia < 0} capacity={[game.resources.energia, d.storage.energia]} raw={game.resources.energia} onDetail={() => openRateDetail("energia")} />
          <HudChip grow={1.25} icon="minerales" label={resourceName(lang, "minerales")} accent="#c084fc" value={`${fmt(game.resources.minerales, lang)}/${d.storage.minerales}`} rate={d.net.minerales} badge={forgeBlock ? t(lang, forgeBlock === "sin_mina" ? "forgeMineBadge" : "forgeMineralsBadge") : undefined} capacity={[game.resources.minerales, d.storage.minerales]} raw={game.resources.minerales} onDetail={() => openRateDetail("minerales")} />
          <span className="mx-0.5 hidden h-7 w-[2px] shrink-0 bg-white/30 min-[760px]:block" aria-hidden />
          <HudChip grow={0.85} icon="poblacion" label={t(lang, "population")} accent="#38b764" value={`${game.orcs.length}/${d.cap}`} badge={downCount ? (downCount === 1 ? t(lang, "downBadge") : t(lang, "downBadgeN", { n: downCount })) : candidatesCount ? t(lang, candidatesCount === 1 ? "candidateBadge" : "candidatesBadge", { n: candidatesCount }) : unassigned.length ? t(lang, "noRoomBadge", { n: unassigned.length }) : undefined} capacity={[game.orcs.length, d.cap]} onDetail={() => openRateDetail("poblacion")} />
          <HudChip grow={0.9} icon="corazon" label={t(lang, "happiness")} accent="#ff6b8a" value={`${Math.round(d.happinessAvg)}%`} capacity={[d.happinessAvg, 100]} onDetail={() => openRateDetail("felicidad")} />
          {/* Objetivo actual integrado en la misma fila (pantallas anchas) */}
          <div className="mx-1 hidden min-w-0 flex-1 items-center gap-2 border-l-2 border-white/15 pl-3 min-[1100px]:flex">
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
        <div
          role="alert"
          className="px-frame px-rise fixed left-1/2 top-16 z-50 w-[min(92vw,480px)] -translate-x-1/2 bg-[#1e1845] px-3 py-2.5"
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
              onClick={onDismissUpdate}
              aria-label={t(lang, "updateDismissAria")}
              className="px-btn font-pixel shrink-0 bg-[#b13e53] px-2 py-1.5 text-[9px] text-white"
            >
              X
            </button>
          </div>
          <button
            type="button"
            onClick={onUpdateGame}
            aria-label={t(lang, "updateBtn")}
            className="px-btn font-pixel px-blink mt-2 w-full bg-[#38b764] py-2.5 text-[10px] text-[#100c26]"
          >
            {t(lang, "updateBtn")} · {updateVersion}
          </button>
        </div>
      )}

      {/* Refugio: corte lateral de la cueva, salas grandes decoradas */}
      <main className="relative flex min-h-0 w-full flex-1 flex-col px-1.5 pb-1 pt-1.5">
        <Shelter
          game={game}
          lang={lang}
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
        {/* Banda de invasión/incendio y aviso de asignación:
            SUPERPUESTOS sobre el tablero. Antes vivían en el flujo
            de la cabecera y al aparecer desplazaban y comprimían
            toda la cuadrícula en el teléfono. */}
        {(game.incident || assigningOrc) && (
          <div className="pointer-events-none absolute inset-x-1.5 top-1.5 z-30 flex flex-col gap-1">
            {game.incident && (
              <div className={`border-2 border-black px-3 py-1.5 text-center ${game.incident.level === 3 ? "bg-[#7a1f2b]/95" : "bg-[#b13e53]/92"}`} role="alert" style={{ boxShadow: "inset 0 2px 0 rgba(255,255,255,0.35), 3px 3px 0 rgba(0,0,0,0.55)" }}>
                <span className="font-pixel px-blink text-[9px] leading-4 text-white">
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
                </span>
              </div>
            )}
            {assigningOrc && (
              <div className="pointer-events-auto flex items-center justify-between gap-2 border-2 border-black bg-[#2c2360]/94 px-3 py-1.5" style={{ boxShadow: "inset 0 2px 0 rgba(255,255,255,0.25), 3px 3px 0 rgba(0,0,0,0.55)" }}>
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
        {logBanner && (
          <p
            className={`pointer-events-none absolute bottom-2 left-1/2 z-20 max-w-[92%] -translate-x-1/2 truncate border border-[#ffcd75]/50 bg-[#0d1226]/78 px-2.5 py-0.5 text-center text-lg leading-5 text-[#ffcd75] transition-opacity duration-500 ${logFading ? "opacity-0" : "opacity-100"}`}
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
          <NavBtn icon="hoguera" label={t(lang, "navMarket")} color="#e02424" active={sheet?.kind === "mercado"} onClick={() => setSheet({ kind: "mercado" })} />
          <NavBtn icon="regalo" label={t(lang, "navInvite")} color="#c026d3" badge={referrals && referrals.pending >= 1 ? Math.floor(referrals.pending) : undefined} active={sheet?.kind === "referidos"} onClick={() => setSheet({ kind: "referidos" })} />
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
          className={`px-frame font-pixel fixed inset-x-4 bottom-40 z-40 min-[480px]:bottom-28 mx-auto max-w-md bg-[#2c2360] px-3 py-3 text-center text-[9px] leading-4 text-white transition-opacity duration-500 ${toastFading ? "opacity-0" : "opacity-100"}`}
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
              {t(lang, "whileAway")}
            </h2>
            <p className="mt-2 text-center text-xl leading-6 text-[#cdbcf5]">
              {t(lang, "awayWork", {
                time: offline.minutes >= 60
                  ? `${Math.floor(offline.minutes / 60)} h ${Math.round(offline.minutes % 60)} min`
                  : `${Math.round(offline.minutes)} min`,
              })}
            </p>
            {offline.slept && (
              <p className="mt-3 border-2 border-[#ffcd75]/70 bg-[#0b0820]/60 px-2.5 py-2 text-center text-lg leading-5 text-[#ffcd75]" role="alert">
                {t(lang, "offlineSlept")}
              </p>
            )}
            <p className="mt-1.5 text-center text-base leading-5 text-[#8fa3c9]">
              {t(lang, "offlineCapNote")}
            </p>
            <ul className="mt-3 space-y-1.5">
              {(Object.keys(offline.gains) as Resource[]).map((r) => (
                <li key={r} className="flex items-center justify-between text-xl">
                  <span className="flex items-center gap-2">
                    <PxIcon name={r} size={20} /> {resourceName(lang, r)}
                  </span>
                  <span className={offline.gains[r] >= 0 ? "text-[#a7f070]" : "text-[#b13e53]"}>
                    {offline.gains[r] >= 0 ? "+" : "−"}{fmt(Math.abs(offline.gains[r]), lang)}
                  </span>
                </li>
              ))}
            </ul>
            {offline.xpGained > 0 && (
              <p className="mt-2 text-center text-lg leading-5 text-[#cdbcf5]">
                {t(lang, "offlineXp", { xp: fmt(offline.xpGained, lang) })}
                {offline.levelUps.length > 0 &&
                  ` · ${offline.levelUps.map((u) => `${u.name} → ${t(lang, "levelShort")} ${u.level}`).join(", ")}`}
              </p>
            )}
            {offline.notes.length > 0 && (
              <ul className="mt-2 space-y-1">
                {offline.notes.map((note, i) => (
                  <li key={i} className="border-2 border-[#ffcd75]/70 bg-[#0b0820]/60 px-2.5 py-1.5 text-lg leading-5 text-[#ffcd75]">
                    {engineText(lang, note)}
                  </li>
                ))}
              </ul>
            )}
            {offline.trained.length > 0 && (
              <div className="mt-3 border-t-2 border-[#4a5fc9] pt-2">
                <p className="text-center text-lg leading-5 text-[#cdbcf5]">
                  {t(lang, "offlineTrained")}
                </p>
                <ul className="mt-1 space-y-0.5">
                  {offline.trained.map((tr, i) => (
                    <li key={i} className="flex items-center justify-between text-xl">
                      <span>{tr.name}</span>
                      <span className="text-[#a7f070]">
                        +{tr.amount} {statCode(lang, tr.stat)}
                        {tr.cost > 0 && <span className="text-[#ffcd75]"> −{tr.cost}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <button
              type="button"
              onClick={() => setOffline(null)}
              className="px-btn font-pixel mt-4 w-full bg-[#38b764] py-3 text-[10px] text-[#100c26]"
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
              <PxIcon name="oro" size={24} />
              +{fmt(welcomeBox.gold, lang)}
            </p>
            <p className="mt-1 text-xl leading-6 text-[#cdbcf5]">
              {t(lang, "refWelcomeBody", {
                gold: fmt(welcomeBox.gold, lang),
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
        <SheetShell title={sheetTitle(sheet, game, lang)} lang={lang} onClose={() => setSheet(null)}>
          {sheet.kind === "build" && (
            <BuildSheet game={game} lang={lang} cell={sheet.cell} onBuild={(type) => {
              update((s) => buildRoom(s, sheet.cell, type), {
                burstCell: sheet.cell, burstKind: "build", sfx: "build",
              });
              setSheet(null); // cerrar para ver el feedback en la sala
            }} />
          )}
          {sheet.kind === "room" && (
            <RoomSheet
              game={game}
              lang={lang}
              cell={sheet.cell}
              frame={frame}
              onUpgrade={() =>
                update((s) => upgradeRoom(s, sheet.cell), {
                  burstCell: sheet.cell, burstKind: "upgrade", sfx: "upgrade",
                })
              }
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
                setSheet(null); // cerrar para ver los escombros y el oro
              }}
              onOrc={(id) => setSheet({ kind: "orc", id })}
              onAssign={(orcId) => update((s) => assignOrc(s, orcId, sheet.cell), { sfx: "assign" })}
              onUnassign={(orcId) => update((s) => assignOrc(s, orcId, null), { sfx: "unassign" })}
              onAcceptCandidate={(id) => update((s) => acceptCandidate(s, id, Date.now()))}
              onRejectCandidate={(id) => update((s) => rejectCandidate(s, id), { sfx: "unassign" })}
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
                update((s) => assignOrc(s, sheet.id, cell), { sfx: "assign" });
                setSheet(null);
              }}
              onUnassign={() => update((s) => assignOrc(s, sheet.id, null), { sfx: "unassign" })}
              onEquip={(itemId) => update((s) => equipItem(s, sheet.id, itemId), { sfx: "equip" })}
              onPotion={() => update((s) => usePotion(s, sheet.id), { sfx: "potion" })}
              onUseItem={(itemId) => update((s) => useItem(s, itemId, sheet.id, Date.now()), { sfx: "potion" })}
              onBanish={() => {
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
            <TiendaSheet game={game} lang={lang} onBuy={(id) => update((s) => buyItem(s, id), { sfx: "buy" })} onUse={(id) => update((s) => useItem(s, id, undefined, Date.now()), { sfx: "potion" })} />
          )}
          {sheet.kind === "mercado" && (
            <MercadoSheet
              game={game}
              lang={lang}
              now={now}
              onSell={(r, qty) => update((s) => sellResource(s, r, qty, Date.now()), { sfx: "sell" })}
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
            />
          )}
          {sheet.kind === "anuncios" && <AnunciosSheet lang={lang} />}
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
                update((s) => {
                  s.playerName = name.slice(0, 24);
                  return { ok: true, msg: t(lang, "nameSaved") };
                });
              }}
              onTribe={() => setSheet({ kind: "orcos" })}
              onInvite={() => setSheet({ kind: "referidos" })}
              privySession={privySession}
              privyBusy={privyBusy}
              privyError={privyError}
              privyStep={privyStep}
              privyEmail={privyEmail}
              privyCode={privyCode}
              onPrivyEmail={setPrivyEmail}
              onPrivyCode={setPrivyCode}
              onSendPrivyCode={onSendPrivyCode}
              onVerifyPrivyCode={onVerifyPrivyCode}
              onPrivyChangeEmail={() => { setPrivyStep("email"); setPrivyCode(""); setPrivyError(null); }}
              onDisconnectPrivy={onDisconnectPrivy}
              privyWalletError={authState.walletError}
              privyWalletPending={authState.walletPending}
              onRetryWallet={onRetryWallet}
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
              privySession={privySession}
              privyBusy={privyBusy}
              privyError={privyError}
              privyStep={privyStep}
              privyEmail={privyEmail}
              privyCode={privyCode}
              onPrivyEmail={setPrivyEmail}
              onPrivyCode={setPrivyCode}
              onSendPrivyCode={onSendPrivyCode}
              onVerifyPrivyCode={onVerifyPrivyCode}
              onPrivyChangeEmail={() => { setPrivyStep("email"); setPrivyCode(""); setPrivyError(null); }}
              onDisconnectPrivy={onDisconnectPrivy}
              privyWalletError={authState.walletError}
              privyWalletPending={authState.walletPending}
              onRetryWallet={onRetryWallet}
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
    case "mercado": return t(lang, "market");
    case "objetivos": return t(lang, "questsTitle");
    case "anuncios": return t(lang, "newsTitle");
    case "ajustes": return t(lang, "settingsTitle");
    case "perfil": return t(lang, "profile");
    case "referidos": return t(lang, "refTitle");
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
  rateAlways, valueColor, ariaExtra, compact, onDetail,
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
          {value.includes("/") && value.length >= 6 ? (
            <>{value.split("/")[0]}<span className="hud-cap">/{value.split("/")[1]}</span></>
          ) : value}
        </span>
        {(rate !== undefined || badge) && (
          <span
            className={`font-pixel whitespace-nowrap text-[7px] leading-3 ${badge ? "hud-badge px-blink text-[#ffcd75]" : `${rateAlways ? "hud-rate-always" : "hud-rate"} ${rate !== undefined && rate >= 0 ? "text-[#a7f070]" : "text-[#ef7d57]"}`}`}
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
  title, lang, onClose, children,
}: {
  title: string;
  lang: Lang;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-40">
      <button
        type="button"
        aria-label={t(lang, "closePanel")}
        onClick={onClose}
        className="px-backdrop absolute inset-0 h-full w-full bg-[#0b0820]/75"
      />
      <section
        className="px-frame px-rise sheet-shell absolute inset-x-0 bottom-0 mx-auto w-full max-w-3xl overflow-y-auto bg-[#1e1845] pb-safe"
        style={{ ["--frame" as string]: "#2b7fd4" }}
        aria-label={title}
      >
        <div className="modal-header sticky top-0 z-10 flex items-center justify-between border-b-[3px] border-black px-3 py-2.5">
          <h2 className="font-pixel px-1 text-[11px] text-white" style={{ textShadow: "2px 2px 0 #0b0820" }}>{pxText(title)}</h2>
          <button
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

function GoldCost({ amount, game, lang }: { amount: number; game: GameState; lang: Lang }) {
  const afford = game.resources.oro >= amount;
  return (
    <span className={`flex items-center gap-1 ${afford ? "text-[#ffcd75]" : "text-[#b13e53]"}`}>
      <PxIcon name="oro" size={16} />
      <span className="font-pixel text-[9px]">{fmt(amount, lang)}</span>
    </span>
  );
}

function BuildSheet({
  game, lang, cell, onBuild,
}: {
  game: GameState;
  lang: Lang;
  cell: number;
  onBuild: (type: RoomType) => void;
}) {
  void cell;
  const required = digRequiredLevel(game);
  const level = playerLevel(game);
  const locked = level < required;
  return (
    <div>
      <p className="mb-1 text-xl leading-6 text-[#cdbcf5]">
        {t(lang, "goldAvailable", { gold: fmt(game.resources.oro, lang) })}
      </p>
      <p
        className={`mb-3 flex items-center gap-1.5 text-xl leading-6 ${locked ? "text-[#ff6b7a]" : "text-[#a7f070]"}`}
        role={locked ? "alert" : undefined}
      >
        <PxIcon name="pergamino" size={18} />
        {t(lang, locked ? "digLevelReq" : "digLevelOk", { req: required, level })}
      </p>
      <ul className="space-y-2">
        {BUILD_ORDER.map((type) => {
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
              <img src={ROOM_BG_URL[type]} alt="" width={64} height={48} loading="lazy" className="h-12 w-16 shrink-0 border-2 border-black object-cover" draggable={false} />
              <div className="min-w-0 flex-1">
                <p className="font-pixel text-[9px] leading-4 text-white">{pxText(roomName(lang, type).toUpperCase())}</p>
                <p className="text-lg leading-5 text-[#f4f4f4]/85">{roomDesc(lang, type)}</p>
              </div>
              <button
                type="button"
                disabled={!afford || locked}
                onClick={() => onBuild(type)}
                aria-label={locked
                  ? t(lang, "digLevelReq", { req: required, level })
                  : t(lang, "buildAria", { room: roomName(lang, type), cost })}
                className="px-btn font-pixel shrink-0 bg-[#38b764] px-2.5 py-2.5 text-[8px] leading-4 text-[#100c26]"
              >
                {locked ? pxText(t(lang, "digLockedBtn", { req: required })) : t(lang, "buildBtn")}
                <span className="mt-1 flex justify-center">
                  <GoldCost amount={cost} game={game} lang={lang} />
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
  game, lang, orc, frame, onTap, action,
}: {
  game: GameState;
  lang: Lang;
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
        aria-label={t(lang, "orcCardAria", { name: orc.name })}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
      >
        <img src={orcSprite(orc.skin, orc.hair, shirt, frame, room?.type ?? null, orc.id)} alt="" width={40} height={47} className="pixelated shrink-0" draggable={false} />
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
                {t(lang, "patientBadge")}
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
          </span>
        </span>
      </button>
      {action}
    </li>
  );
}

function RoomSheet({
  game, lang, cell, frame, onUpgrade, onRebuild, onRepair, onDemolish, onOrc, onAssign, onUnassign,
  onAcceptCandidate, onRejectCandidate,
}: {
  game: GameState;
  lang: Lang;
  cell: number;
  frame: number;
  onUpgrade: () => void;
  onRebuild: () => void;
  onRepair: () => void;
  onDemolish: () => void;
  onOrc: (id: number) => void;
  onAssign: (orcId: number) => void;
  onUnassign: (orcId: number) => void;
  onAcceptCandidate?: (id: number) => void;
  onRejectCandidate?: (id: number) => void;
}) {
  const [confirmDemolish, setConfirmDemolish] = useState(false);
  const room = game.cells[cell];
  if (!room) return <p className="text-xl">{t(lang, "unexcavatedRock")}</p>;
  const def = ROOMS[room.type];
  const workers = roomWorkers(game, cell);
  const occupants = roomOrcs(game, cell);
  const presentWorkers = workers.filter((o) => orcArrived(o));
  const onTheWay = occupants.filter((o) => !orcArrived(o) && !o.down).length;
  const underAttack = roomUnderAttack(game, cell);
  const status = roomStatus(game, cell);
  const prod = status.prod;
  const cost = upgradeCost(room);
  const maxed = room.level >= 5;
  const idle = game.orcs.filter((o) => o.room === null && !o.down && !o.medical);
  const d = derived(game);
  const invested = roomInvested(room);
  const refund = demolishRefund(room);
  const warnings = demolishWarnings(game, cell);

  return (
    <div>
      <div className="flex items-start gap-3">
        <img src={ROOM_BG_URL[room.type]} alt="" width={96} height={72} loading="lazy" className="h-[72px] w-24 shrink-0 border-[3px] border-black object-cover" draggable={false} />
        <div className="min-w-0 flex-1">
          <p className="font-pixel text-[10px] leading-5 text-white">
            {t(lang, "levelOf", { level: room.level })}
          </p>
          <p className="text-xl leading-6 text-[#cdbcf5]">{roomDesc(lang, room.type)}</p>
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
              <span className="font-pixel px-blink text-[9px] leading-4 text-[#ff6b7a]">
                {pxText(t(lang, "underAttackBadge"))}
              </span>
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
          {room.type === "forja" && workers.length > 0 && (
            <p className="flex items-center gap-1.5 text-xl leading-6">
              <PxIcon name="minerales" size={18} />
              {status.block ? (
                <span className="font-pixel px-blink text-[9px] text-[#ff6b7a]">
                  {pxText(t(lang, status.block === "sin_mina" ? "forgeNeedsMine" : "forgeNoMinerals"))}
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
            <p className="text-xl leading-6 text-[#a7f070]">{t(lang, "capPlus", { n: 4 * room.level })}</p>
          )}
          {room.type === "almacen" && (
            <p className="text-xl leading-6 text-[#a7f070]">{t(lang, "storagePlus", { n: STORAGE_PER_LEVEL * room.level })}</p>
          )}
          {room.type === "radio" && (
            <div className="mt-1">
              <p className="text-lg leading-5 text-[#cdbcf5]">
                {t(lang, "recruitSignal")} {game.orcs.length >= d.cap ? t(lang, "noCap") : ""}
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
              disabled={game.resources.oro < rebuildCost(room.level)}
              onClick={onRebuild}
              aria-label={t(lang, "rebuildAria", { room: roomName(lang, room.type), cost: rebuildCost(room.level) })}
              className="px-btn font-pixel mt-2 flex w-full items-center justify-center gap-3 bg-[#f2760a] py-3 text-[10px] text-[#100c26]"
            >
              <PxIcon name="martillo" size={18} />
              {t(lang, "rebuildBtn")}
              <GoldCost amount={rebuildCost(room.level)} game={game} lang={lang} />
            </button>
          </>
        ) : repairCost(room) > 0 ? (
          <button
            type="button"
            disabled={game.resources.oro < repairCost(room)}
            onClick={onRepair}
            aria-label={t(lang, "repairAria", { room: roomName(lang, room.type), cost: repairCost(room) })}
            className="px-btn font-pixel mt-2 flex w-full items-center justify-center gap-3 bg-[#f2760a] py-2.5 text-[10px] text-[#100c26]"
          >
            <PxIcon name="martillo" size={18} />
            {t(lang, "repairBtn")}
            <GoldCost amount={repairCost(room)} game={game} lang={lang} />
          </button>
        ) : null}
      </div>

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
            <PxIcon name="oro" size={16} />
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
        />
      )}

      <button
        type="button"
        disabled={maxed || room.ruined || game.resources.oro < cost}
        onClick={onUpgrade}
        aria-label={maxed ? t(lang, "maxLevelAria") : t(lang, "upgradeAria", { room: roomName(lang, room.type), level: room.level + 1, cost })}
        className="px-btn font-pixel mt-3 flex w-full items-center justify-center gap-3 bg-[#3b5dc9] py-3 text-[10px] text-white"
      >
        {maxed ? t(lang, "upgradeMax") : t(lang, "upgradeTo", { level: room.level + 1 })}
        {!maxed && <GoldCost amount={cost} game={game} lang={lang} />}
      </button>
      {!maxed && def.prod && (
        <p className="mt-1.5 text-center text-lg leading-5 text-[#cdbcf5]">
          {t(lang, "prodUpgrade")}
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
          <span className="flex items-center gap-1 text-[#ffcd75]">
            <PxIcon name="oro" size={16} />
            <span className="font-pixel text-[9px]">{fmt(refund, lang)}</span>
          </span>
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
            <span className="text-[#ffcd75]">{t(lang, "goldAmount", { n: fmt(invested, lang) })}</span>.
            <br />
            {t(lang, "recoverLine")}{" "}
            <span className="font-pixel text-[11px] text-[#a7f070]">
              +{fmt(refund, lang)} {t(lang, "goldUpper")}
            </span>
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

      {!room.ruined && room.type !== "almacen" && (
        <>
          <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#5ce1ff]">
            {t(lang, "working", { n: presentWorkers.length, max: MAX_WORKERS })}
          </h3>
          {occupants.length === 0 ? (
            <p className="text-xl leading-6 text-[#ffcd75]">{t(lang, "nobodyWorking")}</p>
          ) : (
            <ul className="space-y-2">
              {occupants.map((orc) => (
                <OrcRow
                  key={orc.id}
                  game={game}
                  lang={lang}
                  orc={orc}
                  frame={frame}
                  onTap={() => onOrc(orc.id)}
                  action={
                    orc.down ? (
                      <span className="font-pixel px-blink shrink-0 bg-[#b13e53] px-2 py-2 text-[7px] leading-3 text-white">
                        {t(lang, "downBadge")}
                      </span>
                    ) : orc.medical ? (
                      <span className="font-pixel shrink-0 bg-[#1e8a7d] px-2 py-2 text-[7px] leading-3 text-white">
                        {t(lang, "patientBadge")}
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
                            disabled={game.resources.oro < trainCostFor(orc, room.type, room.level) || !canTrain(orc, room.type, room.level)}
                            onClick={() => onAssign(orc.id)}
                            aria-label={t(lang, room.type === "biblioteca" ? "studyStartAria" : "trainStartAria", { name: orc.name, cost: trainCostFor(orc, room.type, room.level) })}
                            className="px-btn font-pixel bg-[#8b2fc9] px-2 py-2 text-[8px] text-white"
                          >
                            {t(lang, room.type === "biblioteca" ? "studyStart" : "trainStart")}
                            <span className="mt-0.5 flex justify-center">
                              <GoldCost amount={trainCostFor(orc, room.type, room.level)} game={game} lang={lang} />
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onUnassign(orc.id)}
                          aria-label={t(lang, "removeFromAria", { name: orc.name, room: roomName(lang, room.type) })}
                          className="px-btn font-pixel bg-[#b13e53] px-2 py-2 text-[8px] text-white"
                        >
                          {t(lang, "remove")}
                        </button>
                      </span>
                    )
                  }
                />
              ))}
            </ul>
          )}
          {occupants.length < MAX_WORKERS && idle.length > 0 && (
            <>
              <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#5ce1ff]">{t(lang, "idleOrcs")}</h3>
              {isTrainingRoom(room.type) && (
                <p className="mb-2 flex items-center gap-1.5 text-lg leading-5 text-[#ffcd75]">
                  <PxIcon name="oro" size={16} />
                  {t(lang, "assignTrainHint2", { min: trainDurationMin(room.level) })}
                </p>
              )}
              <ul className="space-y-2">
                {idle.map((orc) => (
                  <OrcRow
                    key={orc.id}
                    game={game}
                    lang={lang}
                    orc={orc}
                    frame={frame}
                    onTap={() => onOrc(orc.id)}
                    action={
                      <button
                        type="button"
                        disabled={isTrainingRoom(room.type) && !canTrain(orc, room.type, room.level)}
                        onClick={() => onAssign(orc.id)}
                        aria-label={t(lang, "assignAria", { name: orc.name, room: roomName(lang, room.type) })}
                        className="px-btn font-pixel shrink-0 bg-[#38b764] px-2 py-2 text-[8px] text-[#100c26]"
                      >
                        {t(lang, "assign")}
                      </button>
                    }
                  />
                ))}
              </ul>
            </>
          )}
          {occupants.length < MAX_WORKERS && idle.length === 0 && (
            <p className="mt-3 text-lg leading-5 text-[#cdbcf5]">
              {t(lang, "allAssigned")}
            </p>
          )}
        </>
      )}
    </div>
  );
}

// Candidatos captados por la radio: esperan hasta 6 horas reales a
// ser aceptados; si el plazo vence, se marchan (también offline).
function CandidatesList({
  game, lang, frame, onAccept, onReject,
}: {
  game: GameState;
  lang: Lang;
  frame: number;
  onAccept?: (id: number) => void;
  onReject?: (id: number) => void;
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
  game, lang, orcId, frame, onAssignMode, onAssignRoom, onUnassign, onEquip, onPotion, onUseItem, onBanish,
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
}) {
  const [confirmBanish, setConfirmBanish] = useState(false);
  const [confirmRevive, setConfirmRevive] = useState<string | null>(null);
  const orc = game.orcs.find((o) => o.id === orcId);
  if (!orc) return <p className="text-xl">{t(lang, "orcGone")}</p>;
  const room = orc.room !== null ? game.cells[orc.room] : null;
  const shirt = room ? ROOMS[room.type].frame : "#4a5fc9";
  const potions = game.inventory["pocion_salud"] ?? 0;
  const gearInBag = SHOP.filter((i) => i.kind === "equipo" && (game.inventory[i.id] ?? 0) > 0);
  const consumablesInBag = SHOP.filter(
    (i) => i.targetOrc && i.id !== "pocion_salud" && (game.inventory[i.id] ?? 0) > 0,
  );
  const roomsWithSpace = game.cells
    .map((r, i) => ({ r, i }))
    .filter(({ r, i }) => r && !r.ruined && r.type !== "almacen" && i !== orc.room && roomOrcs(game, i).length < MAX_WORKERS);

  return (
    <div>
      <div className="flex items-start gap-3">
        <img
          src={orcSprite(orc.skin, orc.hair, shirt, frame, room?.type ?? null, orc.id)}
          alt={t(lang, "spriteAlt", { name: orc.name })}
          width={84}
          height={98}
          className="pixelated border-[3px] border-black bg-[#2c2360] p-1"
          draggable={false}
        />
        <div className="min-w-0 flex-1">
          <p className="font-pixel text-[10px] leading-5 text-white">
            {t(lang, "levelWord")} {orc.level} <span className="text-[#cdbcf5]">· {room ? roomName(lang, room.type) : t(lang, "noRoomUpper")}</span>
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
        </div>
      )}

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
            <PxIcon name="oro" size={16} />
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
          {!orcLocked(orc, Date.now()) && canTrain(orc, room.type, room.level) && game.resources.oro < trainCostFor(orc, room.type, room.level) && (
            <p className="font-pixel px-blink mt-1 text-[8px] leading-4 text-[#ff6b7a]" role="alert">
              {pxText(t(lang, "trainNoGoldWarn2", { cost: trainCostFor(orc, room.type, room.level) }).toUpperCase())}
            </p>
          )}
        </div>
      )}

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={onAssignMode}
          disabled={orcLocked(orc, Date.now()) || !!orc.down || !!orc.medical}
          className="px-btn font-pixel flex-1 bg-[#38b764] py-3 text-[9px] leading-4 text-[#100c26]"
        >
          {t(lang, "assignToRoom")}
        </button>
        {orc.room !== null && (
          <button
            type="button"
            onClick={onUnassign}
            disabled={orcLocked(orc, Date.now()) || !!orc.down || !!orc.medical}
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
            disabled={orcLocked(orc, Date.now()) || !!orc.down || !!orc.medical}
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
                <PxIcon name={item.icon} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="font-pixel text-[9px] leading-4 text-white">
                    {pxText(shopName(lang, item.id).toUpperCase())} x{game.inventory[item.id]}
                  </p>
                  <p className="text-lg leading-5 text-[#cdbcf5]">{shopDesc(lang, item.id)}</p>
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
                <PxIcon name={item.icon} size={32} />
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

      {roomsWithSpace.length > 0 && (
        <>
          <h3 className="font-pixel mb-2 mt-5 text-[9px] text-[#5ce1ff]">{t(lang, "moveTo")}</h3>
          <div className="flex flex-wrap gap-2">
            {roomsWithSpace.map(({ r, i }) => (
              <button
                key={i}
                type="button"
                disabled={orcLocked(orc, Date.now()) || !!orc.down || !!orc.medical}
                onClick={() => onAssignRoom(i)}
                aria-label={t(lang, "assignAria", { name: orc.name, room: roomName(lang, r!.type) })}
                className="px-btn font-pixel px-2.5 py-2.5 text-[8px] text-white"
                style={{ background: ROOMS[r!.type].wall }}
              >
                {pxText(roomName(lang, r!.type).toUpperCase())} {roomOrcs(game, i).length}/{MAX_WORKERS}
              </button>
            ))}
          </div>
        </>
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
  const sorted = [...game.orcs].sort((a, b) => {
    if ((a.room === null) !== (b.room === null)) return a.room === null ? -1 : 1;
    return b.level - a.level;
  });
  return (
    <div>
      <p className="mb-3 text-xl leading-6 text-[#cdbcf5]">
        {t(lang, "tribeSummary", { n: game.orcs.length, cap: d.cap, happiness: Math.round(d.happinessAvg) })}
      </p>
      <ul className="space-y-2">
        {sorted.map((orc) => (
          <OrcRow
            key={orc.id}
            game={game}
            lang={lang}
            orc={orc}
            frame={frame}
            onTap={() => onOrc(orc.id)}
            action={
              orc.room === null ? (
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

function TiendaSheet({
  game, lang, onBuy, onUse,
}: {
  game: GameState;
  lang: Lang;
  onBuy: (id: string) => void;
  onUse: (id: string) => void;
}) {
  const [category, setCategory] = useState<ShopCategory | "todo">("todo");
  const [query, setQuery] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const gold = Math.floor(game.resources.oro);
  const q = query.trim().toLowerCase();
  const items = SHOP.filter((item) =>
    (category === "todo" || item.category === category) &&
    (!q || shopName(lang, item.id).toLowerCase().includes(q) ||
      shopDesc(lang, item.id).toLowerCase().includes(q)),
  );
  const confirmItem = confirmId ? SHOP.find((i) => i.id === confirmId) : undefined;
  const confirmPrice = confirmItem ? shopPrice(game, confirmItem) : 0;
  return (
    <div>
      <p className="mb-3 flex items-center gap-2 text-xl leading-6 text-[#cdbcf5]">
        {t(lang, "goldLabel")} <PxIcon name="oro" size={18} />
        <span className="font-pixel text-[11px] text-[#ffcd75]">{fmt(game.resources.oro, lang)}</span>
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
      {confirmItem && (
        <div
          className="px-frame mb-3 bg-[#2c2360] px-3 py-3 text-center"
          style={{ ["--frame" as string]: "#ffcd75" }}
          role="alertdialog"
          aria-label={t(lang, "shopConfirmQ", { item: shopName(lang, confirmItem.id).toUpperCase() })}
        >
          <p className="font-pixel text-[10px] leading-5 text-white">
            {pxText(t(lang, "shopConfirmQ", { item: shopName(lang, confirmItem.id).toUpperCase() }))}
          </p>
          <p className="mt-1 text-xl leading-6 text-[#cdbcf5]">
            {shopDesc(lang, confirmItem.id)}
          </p>
          <p className="mt-1 flex items-center justify-center gap-2 text-xl leading-6 text-[#ffcd75]">
            <PxIcon name="oro" size={18} />
            {t(lang, "shopConfirmBody", {
              price: fmt(confirmPrice, lang),
              gold: fmt(gold, lang),
              after: fmt(gold - confirmPrice, lang),
            })}
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                onBuy(confirmItem.id);
                setConfirmId(null);
              }}
              aria-label={t(lang, "buyAria", { item: shopName(lang, confirmItem.id), price: confirmPrice })}
              className="px-btn font-pixel flex-1 bg-[#38b764] py-3 text-[10px] text-[#100c26]"
            >
              {pxText(t(lang, "shopConfirmYes"))}
            </button>
            <button
              type="button"
              onClick={() => setConfirmId(null)}
              className="px-btn font-pixel flex-1 bg-[#4a5fc9] py-3 text-[10px] text-white"
            >
              {t(lang, "cancel")}
            </button>
          </div>
        </div>
      )}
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
              <PxIcon name={item.icon} size={38} />
              <div className="min-w-0 flex-1">
                <p className="font-pixel text-[9px] leading-4 text-white">
                  {pxText(shopName(lang, item.id).toUpperCase())}
                  {owned > 0 && (
                    <span className="ml-2 text-[#a7f070]">
                      {item.kind === "mejora"
                        ? t(lang, "shopInstalled", { n: owned, max: item.maxStacks ?? 1 })
                        : t(lang, "shopOwned", { n: owned })}
                    </span>
                  )}
                </p>
                <p className="text-lg leading-5 text-[#cdbcf5]">{shopDesc(lang, item.id)}</p>
                {item.id === "caja_sorpresa" && (
                  <p className="text-base leading-4 text-[#8fa3c9]">
                    {t(lang, "cajaTable")}
                  </p>
                )}
                {!afford && !maxed && (
                  <p className="text-base leading-4 text-[#ff6b7a]">
                    {t(lang, "shopAffordNo", { n: fmt(price - gold, lang) })}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-col gap-1.5">
                <button
                  type="button"
                  disabled={!afford || maxed}
                  onClick={() => setConfirmId(item.id)}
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
      <p className="mt-3 text-lg leading-5 text-[#cdbcf5]">
        {t(lang, "shopHint")}
      </p>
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
  return (
    <div>
      <p className="mb-3 text-xl leading-6 text-[#cdbcf5]">
        {t(lang, "marketIntro", { min: nextHour })}{" "}
        <span className="font-pixel text-[11px] text-[#ffcd75]">{fmt(game.resources.oro, lang)}</span>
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
                    {pxText(resourceName(lang, r).toUpperCase())} · {fmt(stock, lang)} {t(lang, "unitsShort")}
                  </p>
                  <p className="text-lg leading-5 text-[#cdbcf5]">
                    {t(lang, "priceLine")} <span className="text-[#ffcd75]">{t(lang, "goldPerUnit", { price: price.toFixed(2) })}</span>{" "}
                    <span className={trend >= 0 ? "text-[#a7f070]" : "text-[#ef7d57]"}>
                      {t(lang, trend >= 0 ? "rising" : "falling")}
                    </span>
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
                        +{(Math.min(sellQty, stock) * price).toFixed(1)} {t(lang, "goldUpper")}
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
  game, lang, onClaim, onClaimMission,
}: {
  game: GameState;
  lang: Lang;
  onClaim: (id: string) => void;
  onClaimMission: (period: MissionPeriod, id: string) => void;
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
    key: string, reward: number, text: string, onConfirm: () => void,
  ) => confirmId === key ? (
    <span className="flex shrink-0 flex-col gap-1.5">
      <span className="text-center text-base leading-4 text-[#ffcd75]">
        {t(lang, "claimConfirmQ", { n: fmt(reward, lang) })}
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
      <span className="mt-1 flex justify-center">
        <GoldCost amount={reward} game={game} lang={lang} />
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
        <p className="mb-3 text-center text-base leading-5 text-[#a8b8e8]">
          {t(lang, "missionScaleHint", {
            level: playerLevel(game),
            orcs: game.orcs.length,
            rooms: game.cells.filter(Boolean).length,
          })}
        </p>
      )}
      {tab !== "unique" ? (
        <ul className="space-y-2">
          {activeMissions(game, tab, now).map(({ id, type, cur, target, reward, claimed, done }) => (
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
                  </p>
                  <div className="mt-1">
                    <Bar value={cur} max={target} color={done ? "#a7f070" : tab === "daily" ? "#41a6f6" : "#c084fc"} />
                  </div>
                </div>
                {done && !claimed && claimButton(
                  `${tab}:${id}`, reward, missionText(lang, type, target, tab),
                  () => onClaimMission(tab, id),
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
                      {fmt(Math.min(p.cur, p.target), lang)}/{fmt(p.target, lang)} · {t(lang, "rewardLine", { n: fmt(obj.reward, lang) })}
                    </p>
                    <div className="mt-1">
                      <Bar value={p.cur} max={p.target} color={done ? "#a7f070" : "#41a6f6"} />
                    </div>
                  </div>
                  {done && !claimed && claimButton(
                    `unique:${obj.id}`, obj.reward, objectiveText(lang, obj.id),
                    () => onClaim(obj.id),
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
    date: "2026-12-21", time: "10:17",
    title: { es: "Versión 0.101: aviso de actualización disponible", en: "Version 0.101: update-available notice" },
    body: {
      es: "El juego ahora tiene número de versión (esta actualización es la 0.101; cada actualización normal sube +0,001 y cada una grande +0,01). Lo ves al final de Configuración: «Versión del juego: 0.101». Si tu teléfono tiene cargada una versión antigua y ya salió una nueva, aparece un banner emergente «¡Actualización disponible!» con la versión nueva y la tuya: toca ACTUALIZAR y el juego guarda tu partida y se recarga ya actualizado, sin perder nada; también puedes cerrar el banner por esa sesión con la X. El aviso se comprueba al abrir, cada 5 minutos y al volver al juego, y no sale si ya estás en la última versión.",
      en: "The game now has a version number (this update is 0.101; every normal update adds +0.001 and every big one +0.01). You can see it at the end of Settings: \u201cGame version: 0.101\u201d. If your phone is running an old version and a new one is out, a pop-up banner \u201cUpdate available!\u201d appears with the new version and yours: tap UPDATE and the game saves your progress and reloads already updated, losing nothing; you can also dismiss the banner for that session with the X. It checks on open, every 5 minutes and when you return to the game, and never shows if you are already on the latest version.",
    },
  },
  {
    date: "2026-12-21", time: "10:13",
    title: { es: "Misiones de verdad: 5 diarias y 7 semanales, más difíciles según tu nivel · v0.101", en: "Real quests: 5 daily and 7 weekly, harder as your level grows · v0.101" },
    body: {
      es: "De tu orden: ya no se completan «en cada momento y rápido». 1) MÁS MISIONES: 5 diarias (antes 4) y 7 semanales (antes 3), con reinicio diario 00:00 UTC y semanal el lunes 00:00 UTC, cuenta atrás visible en el panel MISIONES y progreso exacto (actual/meta). Las de una sola vez quedan como estaban. 2) DIFICULTAD SEGÚN TU FORTALEZA: al empezar cada periodo, las metas y recompensas se fijan según tu nivel de jugador, tus orcos y tus salas, y quedan fijas todo el periodo (el panel te dice con qué nivel/orcos/salas se calcularon). Una misión diaria de producción tarda ~30 min en nivel 1 y ~3 horas de producción normal en nivel 26 con 61 orcos (ejemplo: producir 4.950 de comida en el día o 24.800 en la semana, derrotar 15 enemigos hoy y 75 en la semana, 2 jefes NV3 hoy y 8 en la semana). El set diario completo en nivel 26 es ~3 horas equivalentes y el semanal ~14,8 horas repartidas en varios días; en nivel 10, ~2,9 y ~14,5 horas; en nivel 1, ~1 hora y ~2,8 horas para no frustrar al empezar. La tabla completa por tipo y nivel está en /docs. 3) VARIEDAD: 16 tipos (producir comida/agua/energía/minerales/oro, ganar oro con producción+mercado+botín, vender, derrotar enemigos, élites NV2, jefes NV3, entrenar/estudiar, reclutar, construir, mejorar, equipar y curar vida) y nunca se repite el mismo tipo dentro del mismo set. Solo salen tipos completables en tu partida: sin radio no hay reclutar, sin jefes posibles no hay misión de jefe, sin roca libre no hay construir. 4) RECOMPENSA ACORDE: escala con la dificultad sin dominar la economía: valor esperado si completas todo ~279 oro/día en nivel 1 (referencia de la auditoría ~298), ~1.015 en nivel 10 y ~1.650 en nivel 26, una fracción pequeña de lo que ya generan tu botín y tu producción. Reclamar ahora pide confirmación. 5) MIGRACIÓN SIN PÉRDIDAS: tus misiones en curso conservan su meta, recompensa y progreso exactos, lo ya reclamado sigue reclamado, y el set se completa hasta 5/7 con misiones nuevas sin progreso retroactivo ni recompensas duplicadas.",
      en: "From your order: no more finishing them \u201cevery moment, fast\u201d. 1) MORE QUESTS: 5 daily (was 4) and 7 weekly (was 3), resetting daily at 00:00 UTC and weekly on Monday 00:00 UTC, with a visible countdown in the QUESTS panel and exact progress (current/target). One-time quests stay as they were. 2) DIFFICULTY BY YOUR STRENGTH: when each period starts, targets and rewards are set from your player level, orcs and rooms, and stay fixed all period (the panel shows the level/orcs/rooms they were calculated with). A daily production quest takes ~30 min at level 1 and ~3 hours of normal production at level 26 with 61 orcs (for example: produce 4,950 food today or 24,800 this week, defeat 15 foes today and 75 this week, 2 LV3 bosses today and 8 this week). The full daily set at level 26 is ~3 equivalent hours and the weekly ~14.8 hours spread over several days; at level 10, ~2.9 and ~14.5 hours; at level 1, ~1 hour and ~2.8 hours so starting out is not frustrating. The full table by type and level is in /docs. 3) VARIETY: 16 types (produce food/water/energy/minerals/gold, earn gold from production+market+loot, sell, defeat foes, LV2 elites, LV3 bosses, train/study, recruit, build, upgrade, equip and heal health) and the same type never repeats inside one set. Only completable types appear: no radio means no recruit quest, no possible bosses means no boss quest, no free rock means no build quest. 4) MATCHING REWARDS: they scale with difficulty without dominating the economy: expected value if you clear everything ~279 gold/day at level 1 (audit reference ~298), ~1,015 at level 10 and ~1,650 at level 26, a small fraction of what your loot and production already generate. Claiming now asks for confirmation. 5) LOSSLESS MIGRATION: your quests in progress keep their exact target, reward and progress, claimed stays claimed, and the set is topped up to 5/7 with new quests, with no retroactive progress and no duplicated rewards.",
    },
  },
  {
    date: "2026-12-21", time: "09:55",
    title: { es: "Combate de verdad: nadie duerme ni produce bajo ataque, heridos a la enfermería y golpes que se oyen", en: "Real combat: nobody sleeps or produces under attack, wounded run to the infirmary and hits you can hear" },
    body: {
      es: "Tus 7 correcciones. 1) DORMITORIO BAJO ATAQUE: los orcos ya no aparecen durmiendo con Zzz mientras les pegan; se levantan y pelean como en cualquier sala, también en las vecinas de un jefe NV3. 2) SALA BAJO ATAQUE NO PRODUCE: mientras el enemigo golpea, la sala (y las vecinas del jefe) deja de producir y de consumir insumos porque los orcos están luchando; los flotantes, la tasa del panel y el detalle al dejar presionado lo muestran, con cartel BAJO ATAQUE en la sala. Al terminar el incidente reanuda. 3) PRODUCCIÓN SOLO AL LLEGAR: un orco no produce hasta que llega físicamente a su puesto; mientras camina por escaleras y pasillos aporta 0 (cartel EN CAMINO en su ficha y en la sala), y al cambiar de sala deja de producir en la anterior al salir. 4) BARRA DE SEÑAL: la barra de la radio ahora es el avance real hasta el próximo candidato (umbral de 900 puntos) con porcentaje y tiempo estimado según el personal presente; si cambias el personal no salta, solo cambia la velocidad, y si se pausa lo dice (lista llena, bajo ataque o sin personal). 5) HERIDOS Y CAÍDOS: si un orco baja al 20% de vida por golpes de enemigo, deja de pelear y corre a la enfermería (si hay una construida, con cupo y energía), se tumba en camilla y vuelve a su sala al llegar al 70% de vida. La enfermería cura según su nivel (6/8/10/12/14 por minuto) más el bono de cada médico presente. Si no hay enfermería disponible, sigue peleando hasta caer: queda tirado en el piso de su sala con cartel CAIDO, sin producir ni contar como trabajador y sin curarse solo, hasta que uses una poción de vida en ese orco desde su ficha o tocándolo, con confirmación: revive con el 15% de vida (30% con la poción mayor) y corre a la enfermería si para entonces existe; si no, queda con poca vida y vulnerable. En un incidente normal no cae la tribu; un jefe NV3 sí puede tumbar orcos. 6) MÚSICA NUEVA: chiptune de cueva rehecho, 8 compases con melodía y armonía coherentes y eco de caverna, sin disonancias ni bucle evidente; la invasión suena tensa pero musical, y el ambiente (viento, goteo, fuego) baja para equilibrarse. Los sliders de música/efectos/ambiente y el silencio general quedan igual. 7) GOLPES AUDIBLES: cada golpe de orco suena según su equipo (hacha, magia, patada, grito o puño) sincronizado con la animación y el daño flotante, con volumen que se ajusta si pelean varios para no saturar; los golpes del enemigo a tus orcos también se oyen, más graves. Umbrales y números en /docs.",
      en: "Your 7 fixes. 1) DORMITORY UNDER ATTACK: orcs no longer show sleeping with Zzz while being hit; they get up and fight like in any room, including a LV3 boss's neighboring rooms. 2) A ROOM UNDER ATTACK DOES NOT PRODUCE: while the enemy is hitting, the room (and the boss's neighbors) stops producing and consuming inputs because the orcs are fighting; floaters, the panel rate and the long-press detail reflect the stop, with an UNDER ATTACK badge on the room. Production resumes when the incident ends. 3) PRODUCTION ONLY ON ARRIVAL: an orc produces nothing until it physically reaches its post; while walking stairs and corridors it contributes 0 (ON THE WAY badge on its card and in the room), and when switching rooms it stops producing in the old one as it leaves. 4) SIGNAL BAR: the radio bar is now the real progress toward the next candidate (900-point threshold) with a percentage and an estimated time based on the crew present; changing staff never makes it jump, only its speed changes, and if it pauses it says why (list full, under attack, or no crew). 5) WOUNDED AND DOWNED: if enemy hits drop an orc to 20% health, it stops fighting and runs to the infirmary (if one is built, has space and power), lies on a bed and returns to its room at 70% health. The infirmary heals by level (6/8/10/12/14 per minute) plus each present medic's bonus. With no infirmary available it keeps fighting until it falls: it lies on the floor of its room with a DOWN badge, producing nothing, not counting as a worker and not healing on its own, until you use a health potion on that orc from its card or by tapping it, with confirmation: it revives at 15% health (30% with the greater potion) and runs to the infirmary if one exists by then; if not, it stays at low health and vulnerable. A normal incident will not down the tribe; a LV3 boss can. 6) NEW MUSIC: the cave chiptune is redone, 8 bars with a coherent melody and harmony and cavern echo, no dissonance or obvious loop; invasions sound tense but musical, and ambience (wind, drips, fire) is lowered to balance. The music/effects/ambience sliders and master mute stay as they are. 7) AUDIBLE HITS: every orc hit sounds by weapon (axe, magic, kick, shout or fist), synced with the animation and floating damage, with volume that adjusts when several fight so it never saturates; enemy hits on your orcs are audible too, deeper. Thresholds and numbers in /docs.",
    },
  },
  {
    date: "2026-12-21", time: "09:27",
    title: { es: "Cada enemigo se ve y ataca distinto según su nivel", en: "Every enemy looks and attacks differently by level" },
    body: {
      es: "Aspecto y ataques propios por tipo y nivel. ASPECTO: el NV2 es más grande y oscuro con rasgos extra (incendio con llamas laterales y punta azul, arañas con más enjambre y veneno verde, rata con púas rojas y cicatriz, goblin con parche y pañuelo rojo, murciélago con membranas rojizas y colmillos largos, troll con pinchos y pintura de guerra); el NV3 JEFE es mucho más grande con corona/cuernos, paleta especial, anillo de entrada y piezas de su tipo (núcleo blanco-azul, saco de huevos, jauría detrás, bomba con mecha, mini murciélagos, runas brillantes). ATAQUES: cada 4º golpe es el especial con nombre de su tipo/nivel, con animación, sonido y efecto real, y la banda lo muestra al caer: Incendio Quemadura/Llamarada/Infierno, Arañas Mordida/Veneno/Red que inmoviliza 4 s, Rata Mordida rápida/Embestida/Jauría, Goblin Puñalada/Robo de oro recuperable/Bomba, Murciélago Chillido/Drenaje que se cura/Enjambre, Troll Garrotazo/Golpe sísmico/Terremoto. Los estados se ven en los orcos: red blanca, estrellas de aturdido, tinte verde de veneno y naranja de quemadura. Cada ataque con sus números está en /docs.",
      en: "Distinct look and attacks per type and level. LOOK: LV2 is bigger and darker with extra traits (fire with side flames and a blue tip, spiders with more swarm and green venom, rat with red spikes and a scar, goblin with eye patch and red bandana, bat with reddish membranes and long fangs, troll with spikes and war paint); the LV3 BOSS is much bigger with crown/horns, a special palette, entrance ring and type-specific pieces (blue-white core, egg sac, pack behind it, lit bomb, mini bats, glowing runes). ATTACKS: every 4th hit is the named special for its type/level, with its own animation, sound and real effect, shown in the banner as it lands: Fire Burn/Flare-up/Inferno, Spiders Bite/Venom/Web that immobilizes for 4 s, Rat Quick bite/Charge/Pack, Goblin Stab/gold Steal you can win back/Bomb, Bat Screech/Drain that heals it/Swarm, Troll Club smash/Seismic slam/Earthquake. Statuses show on orcs: white web, stun stars, green venom tint and orange burn tint. Every attack with its numbers is in /docs.",
    },
  },
  {
    date: "2026-12-21", time: "09:26",
    title: { es: "Enemigos con nivel de dificultad: NV2 élite y NV3 JEFE que daña varias salas", en: "Enemies with difficulty levels: LV2 elite and LV3 BOSS that damages several rooms" },
    body: {
      es: "Cada enemigo (incendio, arañas, rata, goblin, murciélago y troll) ahora tiene nivel de dificultad según el avance de tu partida. Al principio todo es nivel 1; con 7+ salas u 10+ orcos empieza a salir el NV2 (élite: x2 vida, x1,6 daño, x2 botín, más grande y oscuro con marca roja, hasta ~45% en partida avanzada); y con 12+ salas y 16+ orcos puede salir el NV3 JEFE de cada tipo (hasta ~18%): x4 vida, x2,5 daño, x4 botín, más plazo para matarlo, sprite mucho más grande con corona dorada, aura y ojos brillantes, y sonido propio de rugido y tambores. La banda de invasión y la barra del enemigo muestran el nivel (TROLL NV3 JEFE). El JEFE además ataca en área: cada golpe daña la sala objetivo aunque tenga defensores y también las salas vecinas (izquierda, derecha, arriba y abajo, marcadas en rojo): a los defensores de las vecinas si los hay —que también pueden golpearlo, así que tener las vecinas con orcos es la forma de tumbarlo— o a esas salas si están vacías. Topes por incidente: nivel 1/2 y salas vecinas 40% de la vida de la sala; la sala objetivo de un jefe 70%, así un jefe ignorado puede arruinar una sala ya dañada pero no tumba una sana de un solo incidente. La tabla completa con tiempos de muerte y daño por tipo y nivel está en /docs.",
      en: "Every enemy (fire, spiders, rat, goblin, bat and troll) now has a difficulty level based on your game's progress. Early on everything is level 1; from 7+ rooms or 10+ orcs the LV2 starts appearing (elite: x2 health, x1.6 damage, x2 loot, bigger and darker with a red mark, up to ~45% in a late game); and from 12+ rooms and 16+ orcs the LV3 BOSS of each type can appear (up to ~18%): x4 health, x2.5 damage, x4 loot, a longer deadline to kill it, a much bigger sprite with a golden crown, aura and glowing eyes, and its own roar-and-drums sound. The invasion banner and the enemy's health bar show the level (TROLL LV3 BOSS). The BOSS also attacks in an area: every hit damages the target room even if it has defenders, plus the neighboring rooms (left, right, up and down, marked in red): their defenders if any — who can also hit it back, so keeping neighbors staffed is how you bring it down — or those rooms themselves if empty. Per-incident caps: level 1/2 and neighboring rooms 40% of the room's health; a boss's target room 70%, so an ignored boss can ruin an already damaged room but cannot take down a healthy one in a single incident. The full table with kill times and damage by type and level is in /docs.",
    },
  },
  {
    date: "2026-12-21", time: "09:24",
    title: { es: "Barra superior sin rectángulos: estadísticas con divisiones sutiles", en: "Top bar without rectangles: stats with subtle dividers" },
    body: {
      es: "De tu captura: las estadísticas superiores ya no van cada una en su rectángulo grande de color. Ahora es una sola franja integrada al marco del juego: tu retrato y nivel a la izquierda, cada recurso como icono y cantidad en orden (oro, comida, agua, energía, minerales, orcos y vida) separados por divisiones sutiles, y el ojo y el engranaje a la derecha como iconos sin caja. La barrita de capacidad queda como una línea fina bajo cada número. Todo lo demás sigue igual: en pantallas pequeñas solo icono y cantidad, al dejar presionado un recurso se muestra cuánto genera y consume por minuto y por hora y se cierra a los 10 segundos o al tocar otra cosa, el oro sigue en rojo si genera menos de 0,25/min, y el modo ocultar deja solo oro y vida con el mismo estilo limpio.",
      en: "From your screenshot: the top stats no longer sit each in its own big colored rectangle. It is now a single strip integrated into the game frame: your portrait and level on the left, each resource as icon and amount in order (gold, food, water, energy, minerals, orcs and health) separated by subtle dividers, and the eye and gear on the right as icons without boxes. The capacity bar stays as a thin line under each number. Everything else is unchanged: on small screens only icon and amount, long-pressing a resource shows how much it generates and consumes per minute and per hour and closes after 10 seconds or when you tap anything else, gold still turns red under 0.25/min, and hide mode keeps only gold and health in the same clean style.",
    },
  },
  {
    date: "2026-12-21", time: "09:05",
    title: { es: "Auditoría corregida: partida por cuenta, offline sin trampas, entrenamiento justo, caja que vale lo que cuesta y más", en: "Audit fixed: save per account, honest offline gains, fair training, a crate worth its price and more" },
    body: {
      es: "Correcciones de la auditoría completa. 1) PARTIDA POR CUENTA: tu partida queda vinculada a tu cuenta Privy (la actual se conserva entera y se vincula sola al entrar); otra cuenta en el mismo navegador ya no hereda tu partida ni puede cobrar la caja de bienvenida encima: la caja es solo para cuentas recién creadas que entran con un código. Los saldos de referidos no cambian. 2) OFFLINE HONESTO: la producción sin conexión (máx. 3 h al 50%) se limita por los insumos: la forja para al quedarse sin minerales, la cocina produce a la mitad sin agua y sin energía las salas se apagan; el resumen te dice qué se paró y cuándo. Los orcos que trabajan también ganan XP offline al 50% y hambre, sed, salud y felicidad se simulan igual que en línea. 3) TÓNICO DE XP RETIRADO: rompía «XP solo trabajando»; si tenías alguno en el inventario se convierte en 180 de oro por unidad, sin perder valor. 4) ENTRENAMIENTO JUSTO: el coste depende del valor de la habilidad (subir 1→2 cuesta ~15 de oro en sala nivel 1; 19→20 cuesta ~321) y mejorar la sala ahora abarata y acorta la sesión (60/50/42/35/30 min según nivel) en vez de encarecerla. Sigue siendo +1 exacto al azar con las mismas probabilidades y la puerta de nivel. La tabla completa está en /docs. 5) REFERIDOS SIN EMAIL: el panel ya no muestra correos de tus referidos, solo nombre de usuario o identificador enmascarado, y la identidad se toma solo del token verificado. 6) ORO EN ROJO SOLO SI GENERA CASI NADA: el umbral baja de 1/min a 0,25/min, así no está rojo casi toda la partida temprana. 7) BALANCE TEMPRANO: producción un poco más alta y recompensas de misiones más bajas, para que producir importe desde el inicio (un taller con 2 orcos pasa de ~0,73 a ~0,99 oro/min; las misiones bajan de ~469 a ~299 oro/día de valor esperado). 8) PARTIDA AVANZADA: mejoras caras con precio creciente (Decoración de la cueva, Almacén reforzado, Sala de trofeos y Corazón de la montaña) como sumideros de oro tardíos, y el excedente sobre el almacén ya no se pierde en silencio: se convierte en oro al 25% del precio base de mercado, con aviso. 9) CAJA SORPRESA JUSTA: cuesta 390 y su valor esperado pasa de ~166 a ~380; la tabla de premios se ve en la tienda y en /docs (30% equipo +3, 25% 300–600 oro, 20% equipo +2, 15% 3 pociones mayores, 10% recursos grandes). 10) RADIO MÁS LENTA: un orco CAR 5 atrae un candidato cada ~20 min (antes cada ~5), así la lista de 5 tarda ~100 min en llenarse. 11) ENEMIGOS DE VERDAD: pegan más fuerte y escalan más, el combate con defensores dura más y hiere, el botín sube, pero un solo incidente ignorado ya no arruina una sala: el daño a la sala tiene tope del 40% de su vida por ataque y te avisa que mandes defensores antes de que roben. 12) TU NIVEL NUNCA BAJA: demoler salas ya no te quita el nivel alcanzado. 13) FONDOS DE SALA NÍTIDOS: la escena completa ya no se recorta ni se suaviza (pixel art nítido, sin recorte de laterales en pantallas anchas), sobre un telón oscurecido de la misma imagen.",
      en: "Fixes from the full audit. 1) SAVE PER ACCOUNT: your game is now linked to your Privy account (your current save is kept whole and links itself when you sign in); another account in the same browser no longer inherits your game or collects the welcome box on top of it: the box is only for brand-new accounts joining with a code. Referral balances are unchanged. 2) HONEST OFFLINE: offline production (max 3 h at 50%) is limited by supplies: the forge stops when minerals run out, the kitchen produces at half rate without water, and rooms shut down without energy; the summary tells you what stopped and when. Working orcs also gain XP offline at 50%, and hunger, thirst, health and happiness are simulated as online. 3) XP TONIC REMOVED: it broke “XP only from work”; any you held in inventory converts into 180 gold each, losing no value. 4) FAIR TRAINING: cost depends on the skill's value (raising 1→2 costs ~15 gold in a level 1 room; 19→20 costs ~321) and upgrading the room now makes the session cheaper and shorter (60/50/42/35/30 min by level) instead of dearer. Still exactly +1 at random with the same chances and the level gate. Full table in /docs. 5) REFERRALS WITHOUT EMAIL: the panel no longer shows your referrals' emails, only a username or masked id, and identity comes only from the verified token. 6) RED GOLD ONLY WHEN IT BARELY GENERATES: the threshold drops from 1/min to 0.25/min, so it is not red for most of the early game. 7) EARLY BALANCE: slightly higher production and lower mission rewards, so producing matters from the start (a workshop with 2 orcs goes from ~0.73 to ~0.99 gold/min; missions drop from ~469 to ~299 gold/day expected). 8) LATE GAME: expensive upgrades with rising prices (Cave Decoration, Reinforced Storage, Trophy Room and Heart of the Mountain) as late gold sinks, and excess over storage is no longer lost silently: it converts to gold at 25% of the base market price, with a notice. 9) FAIR MYSTERY CRATE: it costs 390 and its expected value goes from ~166 to ~380; the prize table is visible in the shop and /docs (30% +3 gear, 25% 300–600 gold, 20% +2 gear, 15% 3 greater potions, 10% big resources). 10) SLOWER RADIO: one CHA 5 orc attracts a candidate every ~20 min (was ~5), so the list of 5 takes ~100 min to fill. 11) REAL ENEMIES: they hit harder and scale more, fights with defenders last longer and wound, loot is higher, but one ignored incident no longer ruins a room: room damage is capped at 40% of its health per attack and you are warned to send defenders before they steal. 12) YOUR LEVEL NEVER DROPS: demolishing rooms no longer takes away the level you reached. 13) SHARP ROOM BACKGROUNDS: the full scene is no longer cropped or smoothed (sharp pixel art, no side cropping on wide screens), over a darkened backdrop of the same image.",
    },
  },
  {
    date: "2026-12-21", time: "08:52",
    title: { es: "Salas con fondos completos, ocultar compacto, sin reinicio, detalle al mantener presionado y tienda nueva con más ítems", en: "Full room backgrounds, compact hide mode, no reset, long-press rates and a new shop with more items" },
    body: {
      es: "De tu reporte con capturas. 1) SALAS REHECHAS: cada sala tiene ahora un fondo completo en pixel art detallado estilo neo-retro 16-bit (13 fondos, uno por tipo, sin texto ni personajes): Cocina con fogón y ollas, Alquimia con alambiques y matraces brillantes, Generador con bobinas y chispas, Dormitorio con literas, Mina con túnel y vagoneta de cristales, Forja incandescente con yunque, Taller con banco de herramientas, Radio con consola y antena, Granja de hongos luminosos, Entrenamiento con pesas y saco, Biblioteca con estanterías, Enfermería con camas y Almacén con cajas y barriles; la roca sin excavar también es nueva. Los orcos animados trabajan encima sobre el suelo libre del fondo, la etiqueta y el nivel se leen igual, la sala vacía se apaga sobre el mismo fondo y la arruinada muestra escombros y grietas. Cada fondo pesa unos 38 KB y solo se descarga el de las salas que tienes. 2) OCULTAR ARREGLADO: ya no hay dos barras enormes casi vacías; quedan solo dos chips compactos en una esquina (oro con su +/min en rojo si genera menos de 1/min y en verde si genera bien, y vida %) más el botón de ojo, y el tablero gana casi todo el alto. 3) SIN REINICIO: fuera el botón REINICIAR PARTIDA de Configuración; la partida no se puede borrar desde la interfaz. 4) ESTADÍSTICAS AL MANTENER PRESIONADO: en pantallas pequeñas cada recurso muestra solo el icono y la cantidad que posees; si dejas presionado un recurso se muestra una tarjeta con cuánto se genera por minuto y por hora, cuánto se consume y el neto, y desaparece a los 10 segundos o al tocar cualquier otra cosa de la pantalla. En pantallas grandes la tasa sigue visible y el mantener presionado funciona igual. 5) TIENDA REORGANIZADA Y CON MÁS ÍTEMS: categorías (Equipo, Consumibles, Recursos, Cajas y Mejoras), buscador, y tarjetas con icono, nombre, efecto exacto, precio y cantidad que ya tienes; comprar pide confirmación mostrando tu saldo resultante. Ítems nuevos con efectos reales: equipo +2 de Suerte y Eficiencia, Escudo de hueso (+1 FUE y +40 de vida máxima), Tambor de guerra (+1 CAR y +10 de felicidad), equipo superior +3 (Hacha de guerra, Cetro arcano, Botas del viento, Manto de jefe), Poción mayor, Tónico de experiencia (+150 XP), Festín de la tribu, Kit de reparación de salas, Antena imán de candidatos, batería de energía, saco de minerales, banquete y barril grandes, Caja de provisiones, Cofre de guerra y mejoras permanentes del refugio (Antorchas eternas, Estandarte del clan y Cristales de luz). Precios auditados contra el mercado: nada comprable en la tienda se puede vender en el mercado por más. La guía /docs trae el catálogo completo con precios en inglés y español.",
      en: "From your report with screenshots. 1) ROOMS REDONE: every room now has a complete detailed neo-retro 16-bit pixel art background (13 backgrounds, one per type, no text and no characters): Kitchen with stove and pots, Distillery with glowing stills and flasks, Generator with coils and sparks, Dormitory with bunk beds, Mine with tunnel and crystal cart, glowing Forge with anvil, Workshop with tool bench, Radio with console and antenna, glowing Mushroom Farm, Training with weights and punching bag, Library with bookshelves, Infirmary with beds and Storage with crates and barrels; unexcavated rock is new too. The animated orcs work on top over the background's open floor, the label and level read as before, an empty room goes dark over the same background and a ruined one shows rubble and cracks. Each background weighs about 38 KB and only the ones for rooms you own are downloaded. 2) HIDE MODE FIXED: no more two huge nearly-empty bars; only two compact chips in a corner (gold with its +/min in red under 1/min and green when generating well, and health %) plus the eye button, and the board gains almost all the height. 3) NO RESET: the RESET GAME button is gone from Settings; the save cannot be deleted from the interface. 4) LONG-PRESS STATS: on small screens each resource shows only its icon and the amount you own; long-press a resource to see a card with how much is generated per minute and per hour, how much is consumed and the net, and it disappears after 10 seconds or when you tap anything else on screen. On large screens the rate stays visible and long-press works the same. 5) SHOP REORGANIZED WITH MORE ITEMS: categories (Gear, Consumables, Resources, Crates and Upgrades), search, and cards with icon, name, exact effect, price and how many you own; buying asks for confirmation showing your resulting balance. New items with real effects: +2 Luck and Efficiency gear, Bone Shield (+1 STR and +40 max health), War Drum (+1 CHA and +10 happiness), superior +3 gear (War Axe, Arcane Scepter, Wind Boots, Chief's Mantle), Greater Potion, Experience Tonic (+150 XP), Tribe Feast, room Repair Kit, candidate Magnet Antenna, energy battery, mineral sack, large banquet and barrel, Supply Crate, War Chest and permanent shelter upgrades (Eternal Torches, Clan Banner and Light Crystals). Prices audited against the market: nothing buyable in the shop can be sold at the market for more. The /docs guide has the full catalog with prices in English and Spanish.",
    },
  },
  {
    date: "2026-12-21", time: "08:18",
    title: { es: "Pantalla completa de verdad, barra ocultable, oro en rojo, anuncios que caducan, XP solo trabajando, entrenamiento por nivel y salas con profundidad", en: "True full-screen board, hideable top bar, red gold, expiring news, XP only from work, level-gated training and rooms with depth" },
    body: {
      es: "De tu reporte con capturas. 1) PANTALLA: la cuadrícula 7×3 ahora ocupa todo el ancho y alto disponibles en cualquier pantalla, sin márgenes muertos a los lados ni encogerse; las etiquetas de sala (GENERADOR, DORMITORIO, ALQUIMIA…) escalan con el ancho real de cada celda y ya no se cortan a mitad de palabra; y la banda roja de incendio/invasión (y el aviso de asignar orco) va superpuesta sobre el tablero: ya no desplaza ni comprime la cuadrícula cuando aparece. 2) BARRA SUPERIOR OCULTABLE: nuevo botón de ojo arriba a la derecha; al tocarlo se oculta toda la información y quedan solo ORO y VIDA (salud %), el tablero gana ese espacio, y al tocarlo de nuevo vuelve la barra completa. La preferencia se guarda. 3) ORO EN ROJO: si tu generación neta de oro es baja (menos de 1/min), el oro y su tasa se muestran en rojo; en verde cuando genera 1/min o más. Vale en la barra completa y en el modo oculto, y la tasa del oro ahora se ve siempre. 4) ANUNCIOS: el botón ANUNCIOS muestra una insignia con la cantidad de anuncios nuevos sin leer; al abrirlo se marcan leídos y la insignia desaparece. Cada anuncio dura 3 días desde su fecha y hora y luego desaparece solo. 5) XP SOLO TRABAJANDO: un orco solo gana XP (5/min) trabajando en una sala con energía; sin sala asignada, en sala apagada o descansando en el dormitorio gana 0 XP y no sube de nivel. 6) ENTRENAMIENTO POR NIVEL: cada +1 de habilidad exige que el nivel del orco sea mayor que esa habilidad (requerido = habilidad + 1), así no quedan entrenando siempre: un orco nivel 2 solo puede subir una habilidad que esté en 1 (y tras subirla a 2 necesita nivel 3 para seguir), y un orco nivel 1 no entrena nada hasta subir de nivel trabajando. Las habilidades iniciales altas no se reducen, pero no se entrenan hasta que el nivel las supere. Si ninguna habilidad de la sala puede subir, no se manda ni se cobra; si la tirada cae en una bloqueada, se devuelve el oro y se avisa qué nivel hace falta. El panel muestra «requiere nivel X». Y sigue siendo AL AZAR, con probabilidades reajustadas y exactamente +1 por sesión (nunca +2/+3): Entrenamiento nv1 FUE 100%; nv2 FUE 80/AGI 20; nv3 70/20/Eficiencia 10; nv4 60/25/15; nv5 50/30/20. Biblioteca espejo con INT/CAR/SUE. Solo entran en la tirada las habilidades elegibles por nivel, con probabilidades renormalizadas entre ellas. 7) SALAS CON PROFUNDIDAD: cada sala tiene plano lejano en sombra, plano de trabajo con muchos más detalles propios (fogón y cuchillos en Cocina, alambique con burbujas, medidores en Generador, espantapájaros y surcos en Granja, fuelle y lingotes en Forja, velas y pergaminos en Biblioteca, cortina en Enfermería, etiquetas en Almacén…), primer plano con barriles, sacos, cristales, libros o pesas según la sala tapando la base, y luz propia cálida o fría por sala.",
      en: "From your report with screenshots. 1) SCREEN: the 7×3 grid now fills all the available width and height on every screen, with no dead side margins and no shrinking; room labels (GENERATOR, DORMITORY, DISTILL.…) scale with each cell's real width and are never cut mid-word; and the red fire/invasion banner (and the assign-orc prompt) now overlays the board instead of pushing and squeezing the grid when it appears. 2) HIDEABLE TOP BAR: new eye button at the top right; tap it to hide all the information and keep only GOLD and HEALTH (%), giving the board that space back, and tap it again to bring the full bar back. The preference is saved. 3) RED GOLD: when your net gold generation is low (under 1/min), the gold and its rate show in red; green when it generates 1/min or more. It applies to the full bar and the hidden mode, and the gold rate is now always visible. 4) NEWS: the NEWS button shows a badge with how many new announcements are unread; opening it marks them read and the badge disappears. Each announcement lasts 3 days from its date and time, then disappears on its own. 5) XP ONLY FROM WORK: an orc only gains XP (5/min) while working in a powered room; with no room assigned, in an unpowered room, or resting in the dormitory it gains 0 XP and does not level up. 6) LEVEL-GATED TRAINING: each +1 to a skill requires the orc's level to be above that skill (required = skill + 1), so they cannot train forever: a level 2 orc can only raise a skill sitting at 1 (and after raising it to 2 needs level 3 to continue), and a level 1 orc trains nothing until it levels up working. High starting skills are not reduced, but cannot be trained until the level passes them. If no skill in the room can go up, the orc is not sent and nothing is charged; if the roll lands on a blocked skill, the gold is refunded and the needed level is shown. The panel shows “requires level X”. And it stays RANDOM, with rebalanced chances and exactly +1 per session (never +2/+3): Training lv1 STR 100%; lv2 STR 80/AGI 20; lv3 70/20/Efficiency 10; lv4 60/25/15; lv5 50/30/20. Library mirrors it with INT/CHA/LCK. Only level-eligible skills enter the roll, with chances renormalized among them. 7) ROOMS WITH DEPTH: every room now has a shadowed far plane, a work plane with many more room-specific details (stove and knives in the Kitchen, bubbling still, gauges in the Generator, scarecrow and furrows in the Farm, bellows and ingots in the Forge, candles and scrolls in the Library, curtain in the Infirmary, labels in Storage…), a foreground of barrels, sacks, crystals, books or weights per room overlapping the base, and its own warm or cool light.",
    },
  },
  {
    date: "2026-12-21", time: "07:27",
    title: { es: "Wallet creada, reclamo de referidos desbloqueado y barra inferior limpia", en: "Wallet creation fixed, referral claim unblocked and a cleaner bottom bar" },
    body: {
      es: "Tres arreglos de tu reporte. 1) WALLET: la sesión por correo se guardaba en el formato equivocado para el SDK de Privy (token crudo donde él espera JSON), así que su proveedor moría al inicializar y nunca creaba la wallet (privy_sdk_not_ready) ni con el archivo del mismo dominio. Ahora la sesión se espeja en el formato exacto del SDK y se repara sola al abrir el juego, sin volver a iniciar sesión: tu wallet embebida de Base Sepolia se crea en segundo plano y aparece abreviada en tu perfil; mientras tanto el perfil dice la verdad («Sesión activa · wallet pendiente») en vez de «Wallet conectada». 2) RECLAMO DE REFERIDOS: un reclamo anterior sin confirmar bloqueaba el saldo nuevo y el botón no completaba (por reclamar quedaba fijo). Ahora reclamar siempre mueve todo el saldo a tu partida y lo deja en cero, re-confirmando reclamos viejos ya aplicados, sin perder totales: ganado, reclamado y por reclamar se conservan. 3) BARRA INFERIOR: fuera la tira de misión/objetivo del centro; los botones (CONSTRUIR, ORCOS, MISIONES, TIENDA, MERCADO, INVITAR, ANUNCIOS) quedan con más espacio en todas las pantallas y las misiones siguen en su botón MISIONES.",
      en: "Three fixes from your report. 1) WALLET: the email session was stored in the wrong format for the Privy SDK (a raw token where it expects JSON), so its provider died while initializing and never created the wallet (privy_sdk_not_ready), even with the same-domain bundle. The session is now mirrored in the SDK's exact format and repairs itself when you open the game, with no need to sign in again: your Base Sepolia embedded wallet is created in the background and shows shortened in your profile; until then the profile tells the truth (“Session active · wallet pending”) instead of “Wallet connected”. 2) REFERRAL CLAIM: an earlier unconfirmed claim was blocking the new balance and the button never completed (the claimable amount stayed stuck). Claiming now always moves the whole balance into your game and leaves it at zero, re-confirming old claims already applied, without losing totals: earned, claimed and claimable are preserved. 3) BOTTOM BAR: the mission/objective strip in the middle is gone; the buttons (BUILD, ORCS, QUESTS, SHOP, MARKET, INVITE, NEWS) get more room on every screen and quests stay under their QUESTS button.",
    },
  },
  {
    date: "2026-12-20", time: "22:41",
    title: { es: "Wallet sin CDN, pantalla que se adapta, referidos y niveles más lentos", en: "Wallet without CDN, adaptive screen, referrals and slower levels" },
    body: {
      es: "Cuatro arreglos de esta noche. 1) WALLET: crear tu wallet embebida ya no depende del CDN de jsDelivr (124 módulos en cadena que en el teléfono no llegaban a estar listos ni en 90 s, error privy_sdk_not_ready): el SDK de Privy va ahora en un archivo propio servido desde el dominio del juego, precargado mientras tu código viaja al correo, y tu wallet se muestra abreviada en tu perfil; si algo falla, detalle real y REINTENTAR que remonta de verdad. 2) PANTALLA: el juego se optimiza automáticamente para cada tamaño de pantalla: la barra inferior (CONSTRUIR, ORCOS, MISIONES, TIENDA, MERCADO, INVITAR, ANUNCIOS) y el HUD superior escalan con el ancho disponible, sin etiquetas solapadas ni cortadas en horizontal, vertical, tablet o escritorio, y la tira de objetivo ya no aplasta los botones. 3) INVITAR: el panel ya no puede fallar con blob_conflict al abrirlo (las escrituras del backend reintentan solas) y el almacenamiento de referidos se está migrando a Supabase. 4) NIVELES: subir de nivel de refugio ahora es bastante más lento y progresivo — cada nivel pide más puntos que el anterior (nivel 5: 80 puntos acumulados en vez de 52; nivel 10: 210 en vez de 102; nivel 15: 390 en vez de 152) y excavar pide nivel cada 3 salas (7ª–9ª nivel 2, 10ª–12ª nivel 3, hasta la 19ª–21ª nivel 6). Tu nivel actual se conserva tal cual; solo el siguiente nivel pide los puntos nuevos. Tu partida guardada se vincula a tu cuenta y no se pierde, con copia de respaldo automática.",
      en: "Four fixes tonight. 1) WALLET: creating your embedded wallet no longer depends on the jsDelivr CDN (124 chained modules that on a phone never became ready within 90 s, privy_sdk_not_ready): the Privy SDK now ships as our own file served from the game's domain, preloaded while your code travels to your inbox, and your wallet shows shortened in your profile; if anything fails, real detail and a RETRY that truly remounts. 2) SCREEN: the game now adapts automatically to every screen size: the bottom bar (BUILD, ORCS, QUESTS, SHOP, MARKET, INVITE, NEWS) and the top HUD scale with the available width, with no overlapping or clipped labels in landscape, portrait, tablet or desktop, and the objective strip no longer crushes the buttons. 3) INVITE: the panel can no longer fail with blob_conflict when opened (backend writes retry on their own) and referral storage is migrating to Supabase. 4) LEVELS: shelter levels are now much slower and progressive — each level needs more points than the previous one (level 5: 80 cumulative points instead of 52; level 10: 210 instead of 102; level 15: 390 instead of 152) and digging asks for a level every 3 rooms (rooms 7–9 level 2, 10–12 level 3, up to 19–21 level 6). Your current level is kept exactly as is; only the next level asks for the new points. Your saved game stays linked to your account and is not lost, with an automatic backup copy.",
    },
  },
  {
    date: "2026-12-20", time: "22:10",
    title: { es: "Puerta de login arreglada: formulario al instante", en: "Sign-in gate fixed: form right away" },
    body: {
      es: "La puerta de inicio se quedaba en «COMPROBANDO TU SESIÓN…» y luego solo mostraba REINTENTAR, sin formulario de correo: esperaba a que el SDK de Privy cargara entero desde el CDN (133 módulos) y en el teléfono el proveedor explotaba antes de mostrar nada. Arreglado de raíz: el formulario de correo aparece al instante, el código se envía y se verifica por la API REST de Privy sin esperar a ningún SDK, y tu sesión guardada se comprueba en segundo plano (si sigue válida, entras solo). Si algo falla, el error se muestra con su detalle real encima del formulario y REINTENTAR vuelve a comprobar la sesión de verdad. La wallet embebida se crea en segundo plano tras entrar, con reintentos y detalle en tu perfil si Privy la rechaza, sin bloquear el juego.",
      en: "The sign-in gate was stuck on “CHECKING YOUR SESSION…” and then only showed RETRY, with no email form: it waited for the whole Privy SDK to load from the CDN (133 modules) and on the phone the provider crashed before showing anything. Fixed at the root: the email form appears right away, the code is sent and verified through Privy's REST API without waiting for any SDK, and your saved session is checked in the background (if it is still valid, you enter automatically). If anything fails, the error shows with its real detail above the form and RETRY truly re-checks the session. The embedded wallet is created in the background after you enter, with retries and the real detail in your profile if Privy rejects it, without blocking the game.",
    },
  },
  {
    date: "2026-12-20", time: "21:47",
    title: { es: "Inicio de sesión obligatorio e invitaciones con referidos", en: "Mandatory sign-in and invite referrals" },
    body: {
      es: "Ghorzun ahora empieza con tu cuenta Privy: al abrir el juego inicias sesión o te registras solo con tu correo (código de 6 dígitos, sin Google) antes de jugar; tu partida guardada se vincula a tu cuenta y no se pierde, y puedes cerrar sesión en Configuración o en tu perfil. Si la wallet embebida no se crea sola al entrar, el juego la crea explícitamente con reintentos y muestra el detalle real si Privy lo rechaza. Nuevo sistema de invitaciones: cada jugador tiene un código único de 6 caracteres (letras y números) y un link de invitación en el botón INVITAR. Quien entra con tu código recibe una caja de bienvenida aleatoria de 100 a 2.500 de oro y un ítem raro del equipo (hacha de hierro, amuleto de chamán, botas rápidas o collar de jefe), una sola vez por cuenta y sin poder usar tu propio código. Tú ganas el 5% de todo el oro que generen tus referidos (producción de forja/taller, ventas en el mercado, recompensas de misiones/objetivos y botín de enemigos): se acumula en el panel INVITAR, donde ves cada referido con su nombre o correo, su fecha de registro y el oro que te ha generado, y lo cobras con el botón RECLAMAR ORO DE REFERIDOS.",
      en: "Ghorzun now starts with your Privy account: when you open the game you sign in or register with email only (6-digit code, no Google) before playing; your saved game is linked to your account and is not lost, and you can log out in Settings or your profile. If the embedded wallet does not appear on sign-in, the game creates it explicitly with retries and shows the real detail if Privy rejects it. New invite system: every player gets a unique 6-character code (letters and numbers) and an invite link under the INVITE button. Whoever joins with your code gets a random welcome box of 100–2,500 gold plus a rare gear item (iron axe, shaman amulet, swift boots or chief collar), once per account and never with their own code. You earn 5% of all the gold your referrals generate (forge/workshop production, market sales, quest/objective rewards and enemy loot): it piles up in the INVITE panel, where you see each referral with their name or email, join date and the gold they have earned you, and you collect it with the CLAIM REFERRAL GOLD button.",
    },
  },
  {
    date: "2026-12-20", time: "21:15",
    title: { es: "Wallet Privy arreglada: solo correo", en: "Privy wallet fixed: email only" },
    body: {
      es: "CONECTAR WALLET fallaba con «Privy no pudo conectar»: el CDN del SDK de Privy cargaba varias copias de React a la vez y el proveedor explotaba al abrir, y su modal tampoco renderizaba desde el CDN. Arreglado: import map que deja una sola copia de React y login con UI propia del juego, solo con correo (Google no es obligatorio ni hace falta activarlo): escribes tu correo en tu perfil, te llega un código, lo verificas aquí mismo y Privy crea tu wallet embebida en Base Sepolia. Verificado contra la API real de Privy. Si algo falla, el panel ahora muestra el detalle real del error (código/mensaje) para diagnosticarlo sin adivinar.",
      en: "CONNECT WALLET was failing with “Privy could not connect”: the Privy SDK CDN was loading several copies of React at once, the provider crashed on open, and its modal would not render from the CDN either. Fixed with an import map that keeps a single React copy plus sign-in with the game's own UI, email only (Google is not required and does not need enabling): type your email in your profile, get a code, verify it right here, and Privy creates your embedded wallet on Base Sepolia. Verified against Privy's real API. If anything fails, the panel now shows the real error detail (code/message) so it can be diagnosed without guessing.",
    },
  },
  {
    date: "2026-12-20", time: "20:52",
    title: { es: "Ghorzun y wallet Privy", en: "Ghorzun and Privy wallet" },
    body: {
      es: "El juego se renombra a GHORZUN en todas partes (tu partida guardada no cambia). Nueva wallet con Privy: botón CONECTAR WALLET en tu perfil y en Configuración para iniciar sesión con tu correo; Privy crea tu wallet embebida en Base Sepolia (testnet), con la partida y tu nombre de usuario vinculados a la wallet y sesión persistente. Sin minteo, sin transacciones y sin tocar la economía del juego; se juega igual sin conectar.",
      en: "The game is renamed to GHORZUN everywhere (your saved game is unchanged). New Privy wallet: a CONNECT WALLET button in your profile and in Settings to sign in with your email; Privy creates your embedded wallet on Base Sepolia testnet, with your save and username linked to the wallet and a persistent session. No minting, no transactions, and the game economy is untouched; it plays the same without connecting.",
    },
  },
  {
    date: "2026-12-20", time: "19:40",
    title: { es: "Balance y salas con vida", en: "Balance and rooms with health" },
    body: {
      es: "El Almacén suma +50 de almacenamiento por nivel. La radio admite máximo 5 candidatos en espera. Producción de todas las salas -20% y precios +30% (construir, mejorar, tienda y entrenamiento; la venta en el mercado no cambia). Excavar pide nivel de usuario creciente: hasta 6 salas sin requisito, la 7ª pide nivel 2, la 8ª nivel 3 y así. Enemigos con +15% de vida y +20% de daño. Cada sala tiene vida según su nivel: si un enemigo ataca una sala sin orcos defensores, cada golpe baja la vida de la sala y puede arruinarla; reconstruirla cuesta oro según su nivel (50/100/175/275/400) desde su panel, y una sala dañada se puede reparar. Un orco solo empieza a pegarle al enemigo cuando entra físicamente a la sala, nunca desde fuera.",
      en: "Storage adds +50 storage per level. The radio holds at most 5 waiting candidates. All room production -20% and prices +30% (building, upgrading, shop and training; market selling is unchanged). Digging requires a growing user level: up to 6 rooms with no extra requirement, the 7th needs level 2, the 8th level 3, and so on. Enemies have +15% health and +20% damage. Every room has health by level: if an enemy attacks a room with no orc defenders inside, each hit lowers the room's health and can ruin it; rebuilding costs gold by level (50/100/175/275/400) from its panel, and a damaged room can be repaired. An orc only starts hitting the enemy once it has physically entered the room, never from outside.",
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

// Cada anuncio vive 3 días desde su fecha/hora y luego desaparece
// solo de la lista. La insignia de ANUNCIOS cuenta los vigentes
// publicados después de la última vez que se abrió el panel
// (instante guardado en localStorage; abrirlo marca todo leído).
const NEWS_TTL_MS = 3 * 24 * 60 * 60 * 1000;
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
    <div className="mt-6">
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
      <p className="mt-1.5 text-center text-lg leading-5 text-[#cdbcf5]">
        {t(lang, "docsHint")}
      </p>
    </div>
  );
}


// Puerta de login obligatorio: pantalla de inicio/registro con
// Privy (solo correo, código de 6 dígitos, UI propia) antes de
// jugar. Si Privy no carga: mensaje claro con reintentar.
function LoginGate({
  lang, onLang, checking, gateError, onRetry, pendingRef,
  busy, error, step, email, code,
  onEmail, onCode, onSendCode, onVerifyCode, onChangeEmail,
}: {
  lang: Lang;
  onLang: (lang: Lang) => void;
  checking: boolean;
  gateError: string | null;
  onRetry: () => void;
  pendingRef: string | null;
  busy: boolean;
  error: string | null;
  step: "email" | "code";
  email: string;
  code: string;
  onEmail: (email: string) => void;
  onCode: (code: string) => void;
  onSendCode: () => void;
  onVerifyCode: () => void;
  onChangeEmail: () => void;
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
        {/* El formulario va SIEMPRE visible: la comprobación de
            sesión corre en segundo plano y el error, si lo hay,
            se muestra encima con su detalle real + REINTENTAR. */}
        {checking && (
          <p className="font-pixel px-blink mt-4 text-center text-[10px] leading-5 text-[#a7f070]">
            {pxText(t(lang, "loginGateChecking"))}
          </p>
        )}
        {gateError && (
          <div className="mt-4 text-center">
            <p className="break-words text-lg leading-5 text-[#ef7d57]" role="alert">
              {t(lang, "loginGateError")} {gateError}
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="px-btn font-pixel mt-3 w-full bg-[#ffc21f] py-3 text-[10px] text-[#100c26]"
            >
              {t(lang, "loginGateRetry")}
            </button>
          </div>
        )}
        <PrivyPanel
            lang={lang}
            session={null}
            busy={busy}
            error={error}
            step={step}
            email={email}
            code={code}
            onEmail={onEmail}
            onCode={onCode}
            onSendCode={onSendCode}
            onVerifyCode={onVerifyCode}
            onChangeEmail={onChangeEmail}
            onDisconnect={() => undefined}
            walletError={null}
            walletPending={false}
            onRetryWallet={() => undefined}
            compact
          />
      </div>
    </div>
  );
}

// Panel de referidos: mi código y link para copiar, saldo
// reclamable con botón de reclamo y lista de referidos con
// nombre/correo, fecha de registro y oro generado.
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
        style={{ boxShadow: "inset 0 0 0 2px rgba(242,184,59,0.45)" }}
      >
        <p className="font-pixel text-[8px] leading-4 text-[#5ce1ff]">
          {pxText(t(lang, "refPending"))}
        </p>
        <p className="mt-1.5 flex items-center justify-center gap-2 text-3xl leading-8 text-[#ffcd75]">
          <PxIcon name="oro" size={28} />
          {fmt(state.pending, lang)}
        </p>
        <button
          type="button"
          onClick={onClaim}
          disabled={busy || state.pending <= 0}
          aria-label={t(lang, "refClaimBtn")}
          className="px-btn font-pixel mt-2.5 flex w-full items-center justify-center gap-2 bg-[#38b764] py-3.5 text-[10px] leading-4 text-[#100c26]"
        >
          <PxIcon name="oro" size={20} />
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
                <PxIcon name="oro" size={18} />
                +{fmt(ref.earned, lang)}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// Privy (Base Sepolia testnet): login headless por correo (UI del
// juego, sin modal de Privy) desde el perfil y Configuración. Sin configurar se
// muestra deshabilitado con el aviso; conectado muestra la wallet
// abreviada, la red y el botón de desconectar. Sin transacciones.
function PrivyPanel({
  lang, session, busy, error, step, email, code,
  onEmail, onCode, onSendCode, onVerifyCode, onChangeEmail, onDisconnect,
  walletError, walletPending, onRetryWallet, compact = false,
}: {
  lang: Lang;
  session: PrivySession | null;
  busy: boolean;
  error: string | null;
  step: "email" | "code";
  email: string;
  code: string;
  onEmail: (email: string) => void;
  onCode: (code: string) => void;
  onSendCode: () => void;
  onVerifyCode: () => void;
  onChangeEmail: () => void;
  onDisconnect: () => void;
  walletError: string | null;
  walletPending: boolean;
  onRetryWallet: () => void;
  /** Puerta de login: sin título ni texto secundario, para que el
   *  formulario se vea sin scroll en vertical. */
  compact?: boolean;
}) {
  const configured = isPrivyConfigured();
  const inputClass =
    "w-full border-[3px] border-black bg-[#0b0820] px-3 py-2.5 text-xl text-white outline-none focus:border-[#ffcd75] disabled:opacity-60";
  return (
    <div className={compact ? "mt-4" : "mt-6"}>
      {!compact && (
        <h3 className="font-pixel mb-2 text-[9px] text-[#5ce1ff]">
          {t(lang, "privyTitle")}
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
              {session.address
                ? t(lang, "privyConnected")
                : t(lang, "privySessionPending")}
            </p>
            {session.address ? (
              <p className="font-pixel mt-2 break-all text-[11px] leading-5 text-white" title={session.address}>
                {shortAddress(session.address)}
              </p>
            ) : (
              <>
                <p className="font-pixel px-blink mt-2 text-[10px] leading-5 text-[#ffcd75]">
                  {pxText(t(lang, "privyWalletCreating"))}
                </p>
                {walletError && (
                  <p className="mt-1.5 break-words text-lg leading-5 text-[#ef7d57]" role="alert">
                    {t(lang, "privyError")} {walletError}
                  </p>
                )}
                <button
                  type="button"
                  onClick={onRetryWallet}
                  disabled={walletPending}
                  aria-label={t(lang, "loginGateRetry")}
                  className="px-btn font-pixel mt-2.5 w-full bg-[#ffc21f] py-2.5 text-[10px] text-[#100c26]"
                >
                  {t(lang, "loginGateRetry")}
                </button>
              </>
            )}
            {session.email && (
              <p className="mt-1 break-all text-lg leading-5 text-[#cdbcf5]">{session.email}</p>
            )}
            <p className="mt-1 text-lg leading-5 text-[#cdbcf5]">
              {t(lang, "privyNetwork")}: {PRIVY_NETWORK_NAME}
            </p>
            <p className="mt-1 text-lg leading-5 text-[#cdbcf5]">
              {session.address
                ? t(lang, "privyLinked")
                : t(lang, "privyLinkedPending")}
            </p>
            <button
              type="button"
              onClick={onDisconnect}
              disabled={busy}
              aria-label={t(lang, "privyDisconnect")}
              className="px-btn font-pixel mt-3 flex w-full items-center justify-center gap-2 bg-[#b13e53] py-3 text-[10px] text-white"
            >
              {busy ? t(lang, "privyConnecting") : t(lang, "privyDisconnect")}
            </button>
          </>
        ) : (
          <>
            {!compact && (
              <p className="text-lg leading-5 text-[#cdbcf5]">
                {t(lang, configured ? "privyHint" : "privyNotConfiguredHint")}
              </p>
            )}
            {!configured && (
              <p className="font-pixel mt-2.5 text-center text-[8px] leading-4 text-[#ffcd75]">
                {pxText(t(lang, "privyNotConfigured").toUpperCase())}
              </p>
            )}
            {step === "email" ? (
              <form
                className="mt-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (configured && !busy) onSendCode();
                }}
              >
                <label
                  htmlFor="privy-email"
                  className="font-pixel mb-1.5 block text-[9px] text-[#5ce1ff]"
                >
                  {pxText(t(lang, "privyEmailLabel"))}
                </label>
                <input
                  id="privy-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  maxLength={254}
                  placeholder={t(lang, "privyEmailPlaceholder")}
                  aria-label={t(lang, "privyEmailLabel")}
                  disabled={!configured || busy}
                  onChange={(e) => onEmail(e.target.value)}
                  className={inputClass}
                />
                <button
                  type="submit"
                  disabled={!configured || busy}
                  aria-label={t(lang, "privySendCode")}
                  className="px-btn font-pixel mt-2.5 flex w-full items-center justify-center gap-2 bg-[#2b7fd4] py-3 text-[10px] text-white"
                >
                  <PxIcon name="pergamino" size={20} />
                  {busy ? t(lang, "privySendingCode") : t(lang, "privySendCode")}
                </button>
              </form>
            ) : (
              <form
                className="mt-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!busy) onVerifyCode();
                }}
              >
                <p className="text-lg leading-5 text-[#a7f070]">
                  {t(lang, "privyCodeSent", { email })}
                </p>
                <label
                  htmlFor="privy-code"
                  className="font-pixel mb-1.5 mt-3 block text-[9px] text-[#5ce1ff]"
                >
                  {pxText(t(lang, "privyCodeLabel"))}
                </label>
                <input
                  id="privy-code"
                  type="text"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  value={code}
                  maxLength={6}
                  placeholder={t(lang, "privyCodePlaceholder")}
                  aria-label={t(lang, "privyCodeLabel")}
                  disabled={busy}
                  onChange={(e) => onCode(e.target.value.replace(/\D/g, ""))}
                  className={`${inputClass} text-center tracking-[0.4em]`}
                />
                <button
                  type="submit"
                  disabled={busy}
                  aria-label={t(lang, "privyVerify")}
                  className="px-btn font-pixel mt-2.5 flex w-full items-center justify-center gap-2 bg-[#38b764] py-3 text-[10px] text-[#100c26]"
                >
                  <PxIcon name="pergamino" size={20} />
                  {busy ? t(lang, "privyVerifying") : t(lang, "privyVerify")}
                </button>
                <div className="mt-2.5 flex gap-2">
                  <button
                    type="button"
                    onClick={onSendCode}
                    disabled={busy}
                    aria-label={t(lang, "privyResendCode")}
                    className="px-btn font-pixel flex-1 bg-[#3b5dc9] py-2.5 text-[9px] text-white"
                  >
                    {t(lang, "privyResendCode")}
                  </button>
                  <button
                    type="button"
                    onClick={onChangeEmail}
                    disabled={busy}
                    aria-label={t(lang, "privyChangeEmail")}
                    className="px-btn font-pixel flex-1 bg-[#3b5dc9] py-2.5 text-[9px] text-white"
                  >
                    {t(lang, "privyChangeEmail")}
                  </button>
                </div>
              </form>
            )}
            {error && (
              <p
                className="mt-2 break-words text-lg leading-5 text-[#ef7d57]"
                role="alert"
              >
                {error === t(lang, "privyInvalidEmail") ||
                error === t(lang, "privyInvalidCode")
                  ? error
                  : error.includes("exited_auth_flow")
                    ? t(lang, "privyErrorCancelled")
                    : `${t(lang, "privyError")} ${error}`}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

type PrivyPanelProps = {
  privySession: PrivySession | null;
  privyBusy: boolean;
  privyError: string | null;
  privyStep: "email" | "code";
  privyEmail: string;
  privyCode: string;
  onPrivyEmail: (email: string) => void;
  onPrivyCode: (code: string) => void;
  onSendPrivyCode: () => void;
  onVerifyPrivyCode: () => void;
  onPrivyChangeEmail: () => void;
  onDisconnectPrivy: () => void;
  privyWalletError: string | null;
  privyWalletPending: boolean;
  onRetryWallet: () => void;
};

// Panel del engranaje: Configuración/Ajustes (pausa, rendimiento
// y registro). Sin reinicio de partida: no se puede borrar desde
// la UI (orden del usuario 2026-12-21).
function AjustesSheet({
  game, lang, settings, onSettings, perf, paused, onTogglePause,
  privySession, privyBusy, privyError, privyStep, privyEmail, privyCode,
  onPrivyEmail, onPrivyCode, onSendPrivyCode, onVerifyPrivyCode,
  onPrivyChangeEmail, onDisconnectPrivy,
  privyWalletError, privyWalletPending, onRetryWallet,
}: {
  game: GameState;
  lang: Lang;
  settings: Settings;
  onSettings: (patch: Partial<Settings>) => void;
  perf: PerfInfo | null;
  paused: boolean;
  onTogglePause: () => void;
} & PrivyPanelProps) {
  const sliders: { key: "music" | "sfx" | "ambience"; label: string; icon: string }[] = [
    { key: "music", label: t(lang, "musicVol"), icon: "sonido" },
    { key: "sfx", label: t(lang, "sfxVol"), icon: "martillo" },
    { key: "ambience", label: t(lang, "ambienceVol"), icon: "hoguera" },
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

      <PrivyPanel
        lang={lang}
        session={privySession}
        busy={privyBusy}
        error={privyError}
        step={privyStep}
        email={privyEmail}
        code={privyCode}
        onEmail={onPrivyEmail}
        onCode={onPrivyCode}
        onSendCode={onSendPrivyCode}
        onVerifyCode={onVerifyPrivyCode}
        onChangeEmail={onPrivyChangeEmail}
        onDisconnect={onDisconnectPrivy}
        walletError={privyWalletError}
        walletPending={privyWalletPending}
        onRetryWallet={onRetryWallet}
      />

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
  privySession, privyBusy, privyError, privyStep, privyEmail, privyCode,
  onPrivyEmail, onPrivyCode, onSendPrivyCode, onVerifyPrivyCode,
  onPrivyChangeEmail, onDisconnectPrivy,
  privyWalletError, privyWalletPending, onRetryWallet,
}: {
  game: GameState;
  lang: Lang;
  frame: number;
  onSaveName: (name: string) => void;
  onTribe: () => void;
  onInvite: () => void;
} & PrivyPanelProps) {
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
    { label: t(lang, "goldProduced"), value: fmt(game.counters.produced.oro, lang), icon: "oro" },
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
          aria-label={t(lang, "saveNameAria")}
          className="px-btn font-pixel shrink-0 bg-[#38b764] px-3 py-2.5 text-[9px] leading-4 text-[#100c26]"
        >
          {t(lang, "saveName")}
        </button>
      </div>

      <PrivyPanel
        lang={lang}
        session={privySession}
        busy={privyBusy}
        error={privyError}
        step={privyStep}
        email={privyEmail}
        code={privyCode}
        onEmail={onPrivyEmail}
        onCode={onPrivyCode}
        onSendCode={onSendPrivyCode}
        onVerifyCode={onVerifyPrivyCode}
        onChangeEmail={onPrivyChangeEmail}
        onDisconnect={onDisconnectPrivy}
        walletError={privyWalletError}
        walletPending={privyWalletPending}
        onRetryWallet={onRetryWallet}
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
