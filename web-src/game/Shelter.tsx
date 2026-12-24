// Refugio en un solo lienzo (canvas) con capas:
//  - Capa estática cacheada: cueva + decoración de las 21 celdas se
//    dibuja una vez en un canvas fuera de pantalla y se reutiliza;
//    solo se reconstruye si cambia el tamaño o una sala/nivel.
//  - Capa dinámica por frame: orcos trabajando/caminando, llamas,
//    humo, cristales, luciérnagas, bocadillos y polvo. Solo se
//    redibuja la franja visible en pantalla.
// Optimización: DPR limitado a 2 (y a ~4 Mpx de lienzo), bucle
// pausado con la pestaña oculta o el juego en pausa, y calidad
// adaptativa: si el FPS cae se reducen partículas y resolución.

import { memo, useEffect, useRef, useState, type CSSProperties } from "react";
import {
ROOMS, FLOOR_CELLS, SHOP, armoryIdle, enemyLevelOf, enemyOf, floorOfCell, floorRequiredLevel, hospitalPatientCount, isFloorBroken, labIdleReason, incidentCells, isLongRangeWeapon, neighborCells, orcArrived, orcLocked, orcMothering, orcOnBreak, orcSleeping, roomMaxHp, roomWorkerCap, visibleFloorCount, weaponKind,
type GameState, type Orc, type RoomBlock, type RoomType, type ShopItem,
} from "./engine";
import {
enemySpriteCanvas, iconCanvas, iconSprite, orcSpriteCanvas, rockSceneCanvas, roomSceneCanvas,
} from "./sprites";
import { CHAT_DIALOGUES, CHAT_PHRASES, RARITY_COLORS, enemyAttackName, engineText, roomName, roomShort, statCode, t, t as tr, type Lang } from "./i18n";
import { ROCK_BG_URL, ROOM_BG_URL, onRoomBgLoaded, roomBgImage } from "./roomImages";
import { createPixelfx, type PixelfxEffect } from "./fxPixelfx";

export interface Walker {
  id: number; // id del orco
  fromCell: number | null;
  toCell: number | null;
  fromIndex: number;
  toIndex: number;
  skin: number;
  hair: number;
  shirt: string;
  /** Multiplicador de velocidad (el herido corre a la enfermería). */
  speed?: number;
}

export interface Burst {
  id: number;
  cell: number;
  kind: "build" | "upgrade" | "demolish";
}

export interface PerfInfo {
  fps: number;
  canvasW: number;
  canvasH: number;
  dpr: number;
  quality: string;
}

interface Props {
  game: GameState;
  lang: Lang;
  powered: Set<number>;
  /** v0.312: derivados ya calculados por App (una vez por
   *  tick); el lienzo y los overlays no recalculan por sala. */
  roomBlocks: Map<number, RoomBlock>;
  roomProd: Map<number, number>;
  attacked: Set<number>;
  /** Sube en cada tick: con memo, el refugio solo se
   *  re-renderiza cuando cambia el juego, no con cada
   *  toast/frame de panel (v0.312). */
  version: number;
  assigning: number | null;
  paused: boolean;
  walkers: Walker[];
  bursts: Burst[];
  onCellTap: (cell: number) => void;
  onOrcTap: (orc: Orc) => void;
  onWalkDone: (orcId: number) => void;
  onPerf: (perf: PerfInfo) => void;
}

// v0.255: 210 celdas (7x30, diez pisos) con scroll vertical.
// El tablero ya NO es un canvas gigante: el lienzo es pegajoso
// (solo la ventana visible), la capa estática cachea una banda
// de filas y los overlays DOM se virtualizan por filas. Así el
// móvil no paga 210 celdas ni un bitmap de miles de píxeles.

// Constantes de dibujo a nivel de módulo (v0.312): antes se
// creaban objetos nuevos por sala/orco en cada fotograma.
const ROOM_SMOKE_AT: Record<string, [number, number]> = {
  cocina: [68, 44], forja: [28, 16], destileria: [70, 14],
  fundicion: [25, 12],
};
const ORC_FRAME_MS: Record<string, number> = {
  forja: 230, taller: 250, entrenamiento: 320, cocina: 380, mina: 240,
  granja: 340, biblioteca: 520, radio: 420, dormitorio: 700,
  destileria: 360, generador: 260, enfermeria: 400, hospital: 380, almacen: 330,
  estar: 560, torre: 620, armeria: 260, invernadero: 420,
  laboratorio: 380, tesoreria: 460, guarderia: 440, templo: 600,
  prision: 480, cerveceria: 320, fundicion: 300, mayordomo: 420,
};

// v0.430 (combate): ítem equipado que manda la animación de
// ataque. Antes solo se veían el hacha y las botas al golpear;
// el cetro, el amuleto, el collar, el tambor, el escudo, los
// guantes y el colmillo no aparecían nunca en la sala.
const ITEM_BY_ID = new Map<string, ShopItem>(SHOP.map((i) => [i.id, i]));
const RARITY_RANK: Record<string, number> = {
  comun: 0, poco_comun: 1, raro: 2, epico: 3, legendario: 4, mitico: 5,
};
/** Ítem que se ve en la mano al atacar: el del arma que manda
 *  (FUE/INT/AGI/CAR) o, si no lleva ninguno, el de SUE/EFI. */
function attackItem(orc: Orc): ShopItem | null {
  const id = orc.equip.FUE ?? orc.equip.INT ?? orc.equip.AGI ??
    orc.equip.CAR ?? orc.equip.SUE ?? orc.equip.EFI;
  return id ? ITEM_BY_ID.get(id) ?? null : null;
}
/** Suavizado 0..1 con extremos blandos (anticipación/recuperación). */
const smooth01 = (v: number) => {
  const k = Math.max(0, Math.min(1, v));
  return k * k * (3 - 2 * k);
};
// v0.531 (orden del usuario: «esos hongos y esas cadenas no
// tienen el diseño correcto»): los hongos de la roca eran una
// «T» magenta plana y las cadenas elipses finas de un solo
// trazo, muy por debajo del arte detallado de la cueva. Ahora
// son pixel art de verdad, con la paleta de la cueva (índigo,
// magenta bioluminiscente, hierro azulado): hongo con sombrero
// abovedado por pasos, manchas, láminas bajo el sombrero, tallo
// sombreado y una cría al lado; cadena de eslabones gruesos de
// hierro alternos (de frente y de canto) con contorno oscuro,
// luz, sombra, óxido, placa con remaches y gancho.
const MUSHROOM_MAP = [
  ".....KKKKKK.....",
  "...KKLLLLLLKK...",
  "..KLLWMMMMDDK...",
  ".KLLMMMMMMDDDK..",
  "KMMMMWMMMMMDDDK.",
  "KDDDDDDDDDDDDDK.",
  ".KGGgGGgGGgGGK..",
  "......KSSsK.....",
  "......KSSsK.....",
  "......KSssK.....",
  ".....KSSSSsK....",
  "....KKKKKKKK....",
];
const MUSHROOM_PALS = [
  { L: "#f472d0", M: "#c026d3", D: "#701a75", W: "#fdf4ff", G: "#86198f", g: "#e879f9" },
  { L: "#c084fc", M: "#9333ea", D: "#581c87", W: "#f5f3ff", G: "#6b21a8", g: "#d8b4fe" },
  { L: "#fda4af", M: "#e11d78", D: "#881337", W: "#fff1f2", G: "#9f1239", g: "#fda4af" },
] as const;
function drawCaveMushroom(
  ctx: CanvasRenderingContext2D, x: number, y: number, u: number,
  pulse: number, variant: number,
) {
  const pal = MUSHROOM_PALS[variant % MUSHROOM_PALS.length] ?? MUSHROOM_PALS[0];
  // Resplandor bioluminiscente suave (antes: círculo sólido).
  const glow = ctx.createRadialGradient(x, y - 8 * u, 1, x, y - 8 * u, 15 * u);
  glow.addColorStop(0, `rgba(217,70,239,${0.30 * pulse})`);
  glow.addColorStop(1, "rgba(217,70,239,0)");
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y - 8 * u, 15 * u, 0, Math.PI * 2); ctx.fill();
  // Sombra de contacto sobre la roca.
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = "#0b0820";
  ctx.beginPath(); ctx.ellipse(x, y + 0.5 * u, 9 * u, 1.8 * u, 0, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  const paint = (ox: number, oy: number, s: number) => {
    for (let r = 0; r < MUSHROOM_MAP.length; r++) {
      const row = MUSHROOM_MAP[r] ?? "";
      for (let col = 0; col < row.length; col++) {
        const ch = row[col];
        if (!ch || ch === ".") continue;
        ctx.fillStyle =
          ch === "K" ? "#2a0a3a" :
          ch === "S" ? "#f2e4c8" :
          ch === "s" ? "#c9a8c8" :
          pal[ch as keyof typeof pal] ?? pal.M;
        ctx.fillRect(
          Math.round(ox + (col - 8) * s), Math.round(oy + (r - 12) * s),
          Math.ceil(s), Math.ceil(s),
        );
      }
    }
  };
  paint(x, y, u);
  // Cría pequeña creciendo al lado, como en la roca de fondo.
  paint(x + 9.5 * u, y + 0.5 * u, u * 0.52);
  paint(x - 9 * u, y + 0.5 * u, u * 0.38);
}

/** Eslabón de hierro pixelado: anillo grueso con contorno,
 *  luz arriba-izquierda y sombra abajo-derecha. */
function drawChainLink(
  ctx: CanvasRenderingContext2D, cx: number, cy: number,
  w: number, h: number, u: number, rust: boolean,
) {
  const ring = (ox: number, oy: number, ww: number, hh: number, col: string) => {
    ctx.fillStyle = col;
    const t = Math.max(1.6 * u, 1.5); // grosor del hierro
    // Barras con esquinas recortadas (pasos pixel, no elipse suave).
    ctx.fillRect(cx + ox - ww / 2 + t * 0.6, cy + oy - hh / 2, ww - t * 1.2, t);
    ctx.fillRect(cx + ox - ww / 2 + t * 0.6, cy + oy + hh / 2 - t, ww - t * 1.2, t);
    ctx.fillRect(cx + ox - ww / 2, cy + oy - hh / 2 + t * 0.6, t, hh - t * 1.2);
    ctx.fillRect(cx + ox + ww / 2 - t, cy + oy - hh / 2 + t * 0.6, t, hh - t * 1.2);
  };
  ring(0, 0, w + 1.6 * u, h + 1.6 * u, "#120e2e"); // contorno
  ring(0, 0, w, h, "#5a6a7a"); // hierro
  // Luz arriba-izquierda y sombra abajo-derecha sobre el hierro,
  // dejando el hueco del eslabón abierto (se ve la roca detrás).
  const t = Math.max(1.6 * u, 1.5);
  ctx.fillStyle = "#c9d9e6";
  ctx.fillRect(cx - w / 2 + t * 0.6, cy - h / 2, w - t * 1.2, t * 0.45);
  ctx.fillRect(cx - w / 2, cy - h / 2 + t * 0.6, t * 0.45, h - t * 1.2);
  ctx.fillStyle = "#2e3a47";
  ctx.fillRect(cx - w / 2 + t * 0.6, cy + h / 2 - t * 0.45, w - t * 1.2, t * 0.45);
  ctx.fillRect(cx + w / 2 - t * 0.45, cy - h / 2 + t * 0.6, t * 0.45, h - t * 1.2);
  if (rust) {
    ctx.fillStyle = "#8a4a20";
    ctx.fillRect(cx + w / 2 - 2 * u, cy + h / 4, 1.6 * u, 1.6 * u);
    ctx.fillRect(cx - w / 2 + 0.6 * u, cy - h / 5, 1.3 * u, 1.3 * u);
  }
}

/** Cadena colgando de una placa remachada, con gancho al final.
 *  Se balancea desde la placa (pivote arriba). */
function drawIronChain(
  ctx: CanvasRenderingContext2D, x: number, topY: number,
  links: number, u: number, sway: number, seed: number,
) {
  // Placa de anclaje clavada en la roca, con remaches.
  ctx.fillStyle = "#120e2e";
  ctx.fillRect(x - 6 * u, topY - 1 * u, 12 * u, 5.5 * u);
  ctx.fillStyle = "#48596a";
  ctx.fillRect(x - 5 * u, topY, 10 * u, 4 * u);
  ctx.fillStyle = "#9fb4c4";
  ctx.fillRect(x - 5 * u, topY, 10 * u, 1.2 * u);
  ctx.fillStyle = "#2e3a47";
  ctx.fillRect(x - 5 * u, topY + 3 * u, 10 * u, 1 * u);
  for (const bx of [-3.6, 3.6]) {
    ctx.fillStyle = "#c9d9e6";
    ctx.fillRect(x + bx * u - 0.8 * u, topY + 1.4 * u, 1.6 * u, 1.6 * u);
    ctx.fillStyle = "#33424f";
    ctx.fillRect(x + bx * u + 0.2 * u, topY + 2.2 * u, 0.8 * u, 0.8 * u);
  }
  ctx.save();
  ctx.translate(x, topY + 4 * u);
  ctx.rotate(sway);
  let cy = 4.5 * u;
  for (let i = 0; i < links; i++) {
    // Eslabones alternos: de frente (ancho) y de canto (estrecho).
    const front = i % 2 === 0;
    drawChainLink(ctx, 0, cy, (front ? 7 : 4.2) * u, 9.5 * u, u, (i + seed) % 3 === 1);
    cy += 7.2 * u;
  }
  // Gancho grueso de hierro con punta hacia arriba.
  const hy = cy + 1 * u;
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * (0.15 + (i / 10) * 1.35);
    const hx = Math.cos(a) * 4.2 * u;
    const hyy = hy + Math.sin(a) * 4.6 * u;
    ctx.fillStyle = "#120e2e";
    ctx.fillRect(hx - 1.7 * u, hyy - 1.7 * u, 3.4 * u, 3.4 * u);
    ctx.fillStyle = i > 7 ? "#9fb4c4" : "#5a6a7a";
    ctx.fillRect(hx - 1.1 * u, hyy - 1.1 * u, 2.2 * u, 2.2 * u);
  }
  ctx.restore();
}

/** Fase del ciclo de golpe anclada al último impacto real
 *  (combatFx/enemyFx): p=0 justo al impactar y p→1 en el
 *  siguiente golpe, así la anticipación y el tajo caen sobre
 *  el número de daño y no en un ciclo decorativo desfasado.
 *  Sin impacto reciente, ciclo libre desfasado por id. */
function strikePhase(now: number, lastHitAt: number | null, cycleMs: number, seed: number): number {
  if (lastHitAt != null && now - lastHitAt < cycleMs * 2.2) {
    return (((now - lastHitAt) % cycleMs) + cycleMs) % cycleMs / cycleMs;
  }
  return (((now + seed * 170) % cycleMs) + cycleMs) % cycleMs / cycleMs;
}

function colsForWidth(w: number): number {
  return w >= 900 ? 7 : 3;
}

/**
 * Columnas según el aspecto disponible para que el refugio completo
 * (21 celdas 4:3) quepa sin scroll: aspecto total = cols²/15.75.
 * En horizontal salen 7 columnas (salas más grandes que con 8) y en
 * vertical 3 columnas x 7 filas.
 */
function colsForAspect(w: number, h: number): number {
  if (!w) return 3;
  if (!h) return colsForWidth(w);
  return w / h >= 1.35 ? 7 : 3;
}

/**
 * Puesto de un orco dentro de su celda (fracciones) CON PROFUNDIDAD:
 * cada puesto vive en una capa distinta del suelo (fondo/medio/
 * frente), con su escala: los del fondo se ven más pequeños y con
 * los pies más arriba; los del frente, más grandes y abajo.
 */
const POST_DEPTH = [
  { feet: 0.815, scale: 0.84 }, // fondo, junto a los muebles
  { feet: 0.885, scale: 1.02 }, // frente
  { feet: 0.845, scale: 0.92 }, // medio-fondo
  { feet: 0.905, scale: 1.10 }, // primer plano
];
function postFrac(index: number): { x: number; feet: number; scale: number } {
  // Más de 4 ocupantes (v0.384: hospital con personal y
  // pacientes, taberna con tabernero y clientes): segunda
  // fila al fondo, más pequeña, sin salirse de la celda.
  if (index >= 4) {
    const i = index - 4;
    return {
      x: 0.155 + (i % 4) * 0.23,
      feet: 0.775 + Math.floor(i / 4) * 0.03,
      scale: 0.72,
    };
  }
  const depth = POST_DEPTH[Math.max(0, Math.min(3, index))] ?? POST_DEPTH[1]!;
  return { x: 0.155 + index * 0.23, feet: depth.feet, scale: depth.scale };
}

export const Shelter = memo(function Shelter({
  game, lang, powered, roomBlocks, roomProd, attacked, version,
  assigning, paused, walkers, bursts,
  onCellTap, onOrcTap, onWalkDone, onPerf,
}: Props) {
  void version; // solo invalida el memo en cada tick
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [avail, setAvail] = useState({ w: 0, h: 0 });
  const cols = colsForAspect(avail.w, avail.h);
  // Pisos visibles según nivel (v0.384): no se muestran pisos
  // que el nivel ni alcanza y el deslizamiento se detiene
  // donde el nivel alcanza (hasta el primer piso sin
  // desbloquear). Las celdas ocultas no se dibujan ni se tocan.
  const visibleCells = visibleFloorCount(game) * FLOOR_CELLS;
  const rows = Math.ceil(visibleCells / cols);
  const [scrollRow, setScrollRow] = useState(0);
  const scrollRowRef = useRef(0);
  const scrollRef = useRef(0);
  // Modo ligero mientras se desliza (v0.278): sin partículas,
  // halos, burbujas ni viñeta; solo fondo cacheado + orcos.
  const scrollUntilRef = useRef(0);
  // El tablero ocupa TODO el hueco disponible (ancho y alto) en
  // cualquier pantalla: antes el ancho se limitaba por el alto
  // (aspecto 4:3 por celda) y en el teléfono quedaban márgenes
  // muertos enormes a los lados con la cuadrícula encogida. Las
  // escenas de sala se dibujan por fracciones de celda, así que
  // estirar la celda estira la sala sin deformar la jugabilidad.
  const innerW = avail.w;
  // Alto de celda por aspecto legible (antes avail.h*3 repartido
  // entre todas las filas comprimía las salas en el teléfono).
  const cellWpx = avail.w ? avail.w / cols : 0;
  const cellHpx = cellWpx
    ? Math.round(Math.max(88, Math.min(176, cellWpx * 0.78)))
    : 0;
  const size = { w: avail.w, h: cellHpx * rows };
  const visibleRows = cellHpx && avail.h
    ? Math.ceil(avail.h / cellHpx) + 2
    : rows;
  const renderFirstRow = Math.max(0, scrollRow - 3);
  const renderLastRow = Math.min(rows - 1, scrollRow + visibleRows + 2);

  // Referencias vivas para el bucle (sin reiniciarlo en cada render).
  const stateRef = useRef({ game, lang, powered, roomBlocks, roomProd, attacked, assigning, paused, walkers, bursts });
  stateRef.current = { game, lang, powered, roomBlocks, roomProd, attacked, assigning, paused, walkers, bursts };
  const callbacksRef = useRef({ onWalkDone, onPerf });
  callbacksRef.current = { onWalkDone, onPerf };
  const sizeRef = useRef({ w: 0, h: 0, cols: 3 });
  sizeRef.current = { w: size.w, h: size.h, cols };

  const animTimeRef = useRef(0);
  // Scroll suave (v0.268): en táctil se empieza en calidad media
  // (DPR <= 1,5) en vez de alta; el adaptativo sigue bajando si
  // los fotogramas se resienten.
  const coarsePointer = typeof window !== "undefined" &&
    window.matchMedia("(pointer: coarse)").matches;
  const qualityRef = useRef(coarsePointer ? 1 : 2); // 2 alta, 1 media, 0 baja
  const [quality, setQuality] = useState(coarsePointer ? 1 : 2);
  // Caché de bandas estáticas (v0.268): varias bandas, no una,
  // para que al cruzar filas en scroll no se reconstruya con
  // blur en cada paso.
  const staticRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  // Telón oscurecido por tipo de sala y tamaño de celda
  // (v0.312): el filtro brightness se aplica una vez por tipo,
  // no por celda en cada reconstrucción de banda al deslizar.
  const backdropRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  // v0.410 (game-feel): trauma de sacudida (0..1) con
  // decaimiento temporal; la amplitud va con trauma² para
  // que los golpes pequeños apenas muevan la cueva.
  const traumaRef = useRef<{ value: number; at: number }>({ value: 0, at: 0 });
  const burstSeenRef = useRef<Set<number>>(new Set());
  const burstFxRef = useRef<{ cell: number; kind: string; start: number; seed: number; fx: PixelfxEffect }[]>([]);
  // v0.420 (pixelfx): antorchas en bucle por celda caliente,
  // estallidos de curación periódicos y golpes de combate.
  const torchFxRef = useRef<Map<number, PixelfxEffect>>(new Map());
  const ambientFxRef = useRef<{ cell: number; fx: PixelfxEffect }[]>([]);
  const healNextRef = useRef<Map<number, number>>(new Map());
  const hitFxRef = useRef<Map<string, PixelfxEffect>>(new Map());
  const lastFxTRef = useRef(0);
  const walkerStartRef = useRef<Map<number, number>>(new Map());
  const walkerDoneRef = useRef<Set<number>>(new Set());

  const reducedMotion = useRef(
    typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  ).current;

  // Medir el contenedor (las columnas dependen del ancho real).
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      setAvail((prev) =>
        Math.abs(prev.w - rect.width) > 1 || Math.abs(prev.h - rect.height) > 1
          ? { w: rect.width, h: rect.height }
          : prev,
      );
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const digPctByCell = new Map<number, number>();
  for (const job of game.digs ?? []) {
    digPctByCell.set(
      job.cell,
      Math.floor((job.progress / Math.max(1, job.total)) * 100),
    );
  }
  const workersByCell = new Map<number, number>();
  // Avisos v0.440/v0.450: orcos DE ESA SALA que nunca
  // entrenaron/estudiaron (antes contaba toda la tribu y el
  // aviso salía igual en cada sala de entrenamiento).
  const untrainedByCell = new Map<number, number>();
  const unstudiedByCell = new Map<number, number>();
  for (const o of game.orcs) {
    // v0.473: quien está en sesión (bloqueado estudiando/
    // entrenando) no cuenta como «sin estudiar/entrenar»:
    // el contador sube al terminar la sesión, no al empezar.
    if (o.room === null || o.down || orcLocked(o, Date.now())) continue;
    if ((o.trainSessions ?? 0) === 0)
      untrainedByCell.set(o.room, (untrainedByCell.get(o.room) ?? 0) + 1);
    if ((o.studySessions ?? 0) === 0)
      unstudiedByCell.set(o.room, (unstudiedByCell.get(o.room) ?? 0) + 1);
  }
  const postIndexByOrc = new Map<number, number>();
  {
    const countByCell = new Map<number, number>();
    for (const o of game.orcs) {
      if (o.room === null) continue;
      const idx = countByCell.get(o.room) ?? 0;
      postIndexByOrc.set(o.id, idx);
      countByCell.set(o.room, idx + 1);
      if (!o.down && !o.medical && !orcSleeping(o) && orcArrived(o))
        workersByCell.set(o.room, (workersByCell.get(o.room) ?? 0) + 1);
    }
  }

  // Fondos de sala cargados (carga perezosa): al llegar una imagen
  // se reconstruye la capa estática con el fondo real. v0.301:
  // bgVersion vive en un ref y cellsSig ya no existe como
  // dependencia del bucle: al cruzar una fila en scroll cambiaba
  // cellsSig, el efecto se desmontaba y canvas.width se
  // reiniciaba (parpadeo/reinicio del canvas, auditoría run-4).
  // buildStatic ya clavea su caché por la firma real de la
  // banda leída de stateRef, sin reiniciar el bucle.
  const bgVersionRef = useRef(0);
  useEffect(() => onRoomBgLoaded(() => { bgVersionRef.current += 1; }), []);

  // Bucle de animación.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.w < 10) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { w: W, h: H } = size;
    const viewH = Math.max(1, avail.h || H);
    const area = Math.max(1, W * viewH);
    const qualityCap = quality === 2 ? 2 : quality === 1 ? 1.25 : 1;
    const dpr = Math.max(
      1,
      Math.min(qualityCap, window.devicePixelRatio || 1, Math.sqrt(4_000_000 / area)),
    );
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(viewH * dpr);

    let raf = 0;
    const gradCache = new Map<string, CanvasGradient>();
    let running = true;
    let lastTs = performance.now();
    let frames = 0;
    let fpsWindowStart = performance.now();
    let slowFrames = 0;
    // v0.410 (performance-optimization): coste de dibujo
    // medido (EMA en ms) además de FPS, y recuperación de
    // calidad con histéresis: antes la calidad solo bajaba
    // y un tirón pasajero dejaba el juego en baja para
    // siempre. Sube tras ~4 s con margen amplio y con
    // enfriamiento entre cambios para no oscilar.
    let drawEmaMs = 0;
    let headroomWindows = 0;
    let lastQualityChangeAt = 0;
    const qualityCeiling = coarsePointer ? 1 : 2;

    const buildStatic = (bandTop: number, bandH: number): HTMLCanvasElement => {
      const cellW = W / cols;
      const cellH = H / rows;
      const bandFirst = Math.max(0, Math.floor(bandTop / cellH) * cols);
      const bandLast = Math.min(
        visibleCells,
        Math.ceil((bandTop + bandH) / cellH) * cols,
      );
      const { game: g } = stateRef.current;
      const bandSig = g.cells.slice(bandFirst, bandLast)
        .map((r) => (r ? `${r.type}:${r.level}` : "rock")).join("|");
      const key = `${Math.round(W)}x${Math.round(bandH)}@${dpr.toFixed(2)}:${bandFirst}:${bandSig}:bg${bgVersionRef.current}`;
      const cachedBand = staticRef.current.get(key);
      if (cachedBand) {
        // LRU sencillo: reinsertar marca la banda como reciente.
        staticRef.current.delete(key);
        staticRef.current.set(key, cachedBand);
        return cachedBand;
      }
      const off = document.createElement("canvas");
      off.width = Math.round(W * dpr);
      off.height = Math.round(bandH * dpr);
      const c = off.getContext("2d");
      if (c) {
        c.setTransform(dpr, 0, 0, dpr, 0, -bandTop * dpr);
        c.imageSmoothingEnabled = false;
        g.cells.slice(bandFirst, bandLast).forEach((room, offset) => {
          const cell = bandFirst + offset;
          const x = (cell % cols) * cellW;
          const y = Math.floor(cell / cols) * cellH;
          // Fondo completo de sala (imagen pixel art por tipo);
          // mientras carga, la escena procedural de respaldo.
          const bg = roomBgImage(room ? ROOM_BG_URL[room.type] : ROCK_BG_URL);
          if (bg) {
            // Fondo de sala SIN recorte ni borrón (corrección
            // 2026-12-21, probado con capturas ampliadas en celda
            // de teléfono 260x200 y de escritorio 274x273):
            // antes era cover con suavizado alto: en escritorio
            // (celda casi cuadrada) recortaba el 25-39% de los
            // laterales y el suavizado lo dejaba borroso.
            // Ahora: la escena completa en contain anclada abajo
            // (el suelo queda bajo los pies de los orcos) con
            // suavizado DESACTIVADO (pixel art nítido), sobre un
            // telón cover oscurecido y difuminado de la misma
            // imagen que rellena el hueco como cueva en sombra.
            const bgUrl = room ? ROOM_BG_URL[room.type] : ROCK_BG_URL;
            const backdropKey =
              `${bgUrl}|${Math.round(cellW)}x${Math.round(cellH)}@${dpr.toFixed(2)}`;
            let backdrop = backdropRef.current.get(backdropKey);
            if (!backdrop) {
              backdrop = document.createElement("canvas");
              backdrop.width = Math.max(1, Math.round(cellW * dpr));
              backdrop.height = Math.max(1, Math.round(cellH * dpr));
              const bc = backdrop.getContext("2d");
              if (bc) {
                bc.setTransform(dpr, 0, 0, dpr, 0, 0);
                const coverScale = Math.max(
                  cellW / bg.naturalWidth, cellH / bg.naturalHeight,
                );
                const csw = cellW / coverScale;
                const csh = cellH / coverScale;
                bc.imageSmoothingEnabled = true;
                bc.imageSmoothingQuality = "high";
                try {
                  bc.filter = "brightness(0.45)";
                } catch {
                  // Sin filtro: el velo oscuro de abajo hace el papel.
                }
                bc.drawImage(
                  bg,
                  (bg.naturalWidth - csw) / 2, bg.naturalHeight - csh,
                  csw, csh, -8, -8, cellW + 16, cellH + 16,
                );
                try {
                  bc.filter = "none";
                } catch {
                  // idem
                }
                bc.fillStyle = "rgba(11,8,32,0.45)";
                bc.fillRect(0, 0, cellW, cellH);
              }
              backdropRef.current.set(backdropKey, backdrop);
              while (backdropRef.current.size > 40) {
                const oldest = backdropRef.current.keys().next().value;
                if (oldest === undefined) break;
                backdropRef.current.delete(oldest);
              }
            }
            c.save();
            c.beginPath();
            c.rect(x, y, cellW, cellH);
            c.clip();
            c.imageSmoothingEnabled = false;
            c.drawImage(backdrop, x, y, cellW, cellH);
            const fit = Math.min(cellW / bg.naturalWidth, cellH / bg.naturalHeight);
            const dw = bg.naturalWidth * fit;
            const dh = bg.naturalHeight * fit;
            c.imageSmoothingEnabled = false;
            c.drawImage(bg, x + (cellW - dw) / 2, y + cellH - dh, dw, dh);
            c.restore();
            // Nivel alto: filo dorado interior tenue (además de los
            // puntos de la placa) para leer la mejora de un vistazo.
            if (room && room.level >= 4) {
              c.strokeStyle = "rgba(242,184,59,0.35)";
              c.lineWidth = 2;
              c.strokeRect(x + 1, y + 1, cellW - 2, cellH - 2);
            }
          } else {
            const img = room
              ? roomSceneCanvas(room.type, room.level, 0, cell)
              : rockSceneCanvas(cell);
            c.drawImage(img, x, y, cellW, cellH);
          }
        });
        // Costuras de roca oscuras entre celdas (nada de bordes cian):
        // la pared se lee continua, con sombra y un filo tenue.
        c.fillStyle = "rgba(11,8,32,0.55)";
        for (let i = 1; i < cols; i++) c.fillRect(i * cellW - 1, bandTop, 2, bandH);
        for (let i = Math.floor(bandTop / cellH); i < Math.ceil((bandTop + bandH) / cellH); i++) c.fillRect(0, i * cellH - 1, W, 2);
        c.fillStyle = "rgba(168,184,232,0.10)";
        for (let i = 1; i < cols; i++) c.fillRect(i * cellW + 1, bandTop, 1, bandH);
        for (let i = Math.floor(bandTop / cellH); i < Math.ceil((bandTop + bandH) / cellH); i++) c.fillRect(0, i * cellH + 1, W, 1);
        // Pozo de escalera a la derecha: por ahí suben y bajan los orcos.
        const shaftX = W - 15;
        c.globalAlpha = 0.85;
        c.fillStyle = "#141033";
        c.fillRect(shaftX - 3, bandTop, 18, bandH);
        c.globalAlpha = 1;
        c.fillStyle = "#7a4a20";
        c.fillRect(shaftX, bandTop, 3, bandH);
        c.fillRect(shaftX + 9, bandTop, 3, bandH);
        c.fillStyle = "#c08a44";
        for (let y = bandTop + 6; y < bandTop + bandH; y += 14) c.fillRect(shaftX, y, 12, 3);
      }
      staticRef.current.set(key, off);
      while (staticRef.current.size > 24) {
        const oldest = staticRef.current.keys().next().value;
        if (oldest === undefined) break;
        staticRef.current.delete(oldest);
      }
      return off;
    };

    const draw = (t: number) => {
      const { game: g, lang: drawLang, assigning: assigningId, walkers: walkerList, bursts: burstList, paused: drawPaused, powered: poweredSet, roomBlocks: blocksByCell, roomProd: prodByCell, attacked: attackedSet } =
        stateRef.current;
      const cellW = W / cols;
      const cellH = H / rows;
      const q = qualityRef.current;
      // v0.420: dt para avanzar los efectos pixelfx.
      const fxDt = Math.min(0.05, Math.max(0, (t - lastFxTRef.current) / 1000));
      lastFxTRef.current = t;
      // v0.440 (orden del usuario): al deslizar ya no desaparece
      // nada (antes el modo ligero apagaba partículas, halos,
      // burbujas, decoración y viñeta y volvían al parar). El
      // rendimiento lo sigue cuidando la calidad adaptativa.
      const lite = false;

      // Franja visible (con margen de una fila): el resto no se
      // redibuja ni se itera. El canvas es pegajoso y solo mide
      // la ventana; las coordenadas siguen siendo del tablero.
      const viewTop = Math.max(0, Math.min(scrollRef.current, Math.max(0, H - viewH)));
      const visTop = Math.max(0, viewTop - cellH);
      const visBot = Math.min(H, viewTop + viewH + cellH);
      if (visBot <= visTop) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, -viewTop * dpr);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, viewTop, W, viewH);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, visTop, W, visBot - visTop);
      ctx.clip();
      // Sacudida por trauma (v0.410): desplazamiento con
      // ruido senoidal decreciente, máx ~5px; fuera con
      // movimiento reducido o en pausa.
      if (!reducedMotion && !drawPaused && traumaRef.current.value > 0.01) {
        const age = (t - traumaRef.current.at) / 1000;
        const trauma = traumaRef.current.value * Math.exp(-age * 5);
        if (trauma > 0.01) {
          const amp = trauma * trauma * 5;
          ctx.translate(
            Math.sin(t * 0.09) * amp,
            Math.cos(t * 0.11) * amp * 0.7,
          );
        } else {
          traumaRef.current.value = 0;
        }
      }
      // v0.312: capa estática en bloques fijos de 4 filas. Al
      // deslizar se reutilizan los bloques ya construidos y
      // solo se construye uno nuevo cada 4 filas (antes la
      // banda visible entera se reconstruía en cada fila).
      const chunkH = cellH * 4;
      let chunkTop = Math.floor(visTop / chunkH) * chunkH;
      while (chunkTop < visBot) {
        const chunkBandH = Math.min(chunkH, H - chunkTop);
        if (chunkBandH <= 0) break;
        const layer = buildStatic(chunkTop, chunkBandH);
        ctx.drawImage(layer, 0, chunkTop, W, chunkBandH);
        chunkTop += chunkH;
      }

      const cellXY = (cell: number) => ({
        x: (cell % cols) * cellW,
        y: Math.floor(cell / cols) * cellH,
      });
      const inView = (y: number) => y > visTop - cellH && y < visBot + cellH;
      const sx = (cell: number, sceneX: number) => cellXY(cell).x + (sceneX / 128) * cellW;
      const sy = (cell: number, sceneY: number) => cellXY(cell).y + (sceneY / 96) * cellH;
      // Posición real del enemigo (v0.483): interpola su
      // traslado entre salas atacadas; los ataques largos
      // apuntan aquí, cruzando salas.
      const enemyPos = () => {
        const inc = g.incident;
        if (!inc) return null;
        const at = (cell: number) => {
          const { x, y } = cellXY(cell);
          return { x: x + cellW * 0.80, y: y + cellH * 0.62 };
        };
        const nowMs = Date.now();
        if (inc.moveFromCell != null && inc.moveStartAt != null &&
            inc.moveEndAt != null && nowMs < inc.moveEndAt) {
          const a = at(inc.moveFromCell);
          const b = at(inc.cell);
          const k = Math.max(0, Math.min(1,
            (nowMs - inc.moveStartAt) / Math.max(1, inc.moveEndAt - inc.moveStartAt)));
          return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
        }
        return at(inc.cell);
      };

      // Precalculo por fotograma (v0.268, scroll con 68 orcos):
      // orcos por celda, puesto de cada orco y fx por orco, una
      // sola vez; antes roomOrcs se llamaba dentro del comparador
      // de ordenación y los fx se recorrían por cada orco.
      const orcsByCell = new Map<number, Orc[]>();
      const orcIndex = new Map<number, number>();
      for (const o of g.orcs) {
        if (o.room === null) continue;
        const list = orcsByCell.get(o.room);
        if (list) { orcIndex.set(o.id, list.length); list.push(o); }
        else { orcIndex.set(o.id, 0); orcsByCell.set(o.room, [o]); }
      }
      // Mapas de fx solo si hay fx (v0.312): en reposo las
      // tres listas están vacías y no se asigna nada.
      const fxByOrc = <T extends { orcId: number }>(
        list: T[] | undefined,
      ): Map<number, T[]> | null => {
        if (!list || list.length === 0) return null;
        const map = new Map<number, T[]>();
        for (const fx of list) {
          const prev = map.get(fx.orcId);
          if (prev) prev.push(fx);
          else map.set(fx.orcId, [fx]);
        }
        return map;
      };
      const chatByOrc = fxByOrc(g.chatFx);
      const enemyFxByOrc = fxByOrc(g.enemyFx);
      const combatFxByOrc = fxByOrc(g.combatFx);
      const trainFxByOrc = fxByOrc(g.trainFx);

      // --- Ambiente por sala: solo filas visibles.
      const firstCell = Math.max(0, Math.floor(visTop / cellH) * cols);
      const lastCell = Math.min(visibleCells, Math.ceil(visBot / cellH) * cols);
      g.cells.slice(firstCell, lastCell).forEach((room, offset) => {
        const cell = firstCell + offset;
        const { y: cellY } = cellXY(cell);
        if (!inView(cellY)) return;
        // Presentes de verdad (llegados, incluidos caído/paciente):
        // quien aún camina hacia la sala no la enciende ni produce.
        const workers = (orcsByCell.get(cell) ?? []).filter((o) => orcArrived(o));
        const working = workers.length > 0;
        const phase = cell * 1.37;

        // Sala arruinada: escombros, velo de polvo y cartel. No
        // produce ni se enciende hasta reconstruirla desde su panel.
        if (room?.ruined) {
          const { x: cellX } = cellXY(cell);
          ctx.fillStyle = "rgba(10,6,18,0.72)";
          ctx.fillRect(cellX, cellY, cellW, cellH);
          // Grietas y montones de escombro deterministas por celda.
          ctx.strokeStyle = "rgba(0,0,0,0.8)";
          ctx.lineWidth = 2;
          for (let i = 0; i < 4; i++) {
            const gx = cellX + cellW * (0.14 + ((cell * 31 + i * 23) % 70) / 100);
            ctx.beginPath();
            ctx.moveTo(gx, cellY + cellH * 0.08);
            ctx.lineTo(gx + cellW * 0.05, cellY + cellH * 0.34);
            ctx.lineTo(gx - cellW * 0.03, cellY + cellH * 0.58);
            ctx.stroke();
          }
          for (let i = 0; i < 9; i++) {
            const rx = cellX + cellW * (0.06 + ((cell * 17 + i * 29) % 86) / 100);
            const rw = cellW * (0.07 + ((i * 13) % 8) / 100);
            const rh = cellH * (0.05 + ((i * 7) % 6) / 100);
            ctx.fillStyle = i % 2 ? "#3a3350" : "#2a2440";
            ctx.fillRect(rx, cellY + cellH * 0.9 - rh, rw, rh);
            ctx.fillStyle = "rgba(201,217,230,0.35)";
            ctx.fillRect(rx, cellY + cellH * 0.9 - rh, rw, 2);
          }
          // Humo tenue subiendo de los escombros.
          for (let i = 0; i < 4; i++) {
            const cyc = ((t * 0.00012 + i / 4 + phase * 0.1) % 1 + 1) % 1;
            ctx.globalAlpha = 0.22 * (1 - cyc);
            ctx.fillStyle = "#8fa3c9";
            ctx.beginPath();
            ctx.arc(
              cellX + cellW * (0.3 + i * 0.14) + Math.sin(cyc * 5 + i) * 4,
              cellY + cellH * (0.78 - cyc * 0.4),
              cellW * (0.03 + cyc * 0.05), 0, Math.PI * 2,
            );
            ctx.fill();
          }
          ctx.globalAlpha = 1;
          const label = tr(drawLang, "roomRuined");
          ctx.font = `${Math.max(9, Math.round(cellW * 0.062))}px "Press Start 2P", monospace`;
          const tw = ctx.measureText(label).width + 16;
          const lx = cellX + (cellW - tw) / 2;
          const ly = cellY + cellH * 0.42;
          ctx.fillStyle = "#1a0d14";
          ctx.fillRect(lx, ly, tw, 22);
          ctx.strokeStyle = "#b13e53";
          ctx.lineWidth = 2;
          ctx.strokeRect(lx, ly, tw, 22);
          ctx.textAlign = "center";
          ctx.fillStyle = "#ff6b7a";
          ctx.fillText(label, cellX + cellW / 2, ly + 15);
          ctx.textAlign = "left";
          return;
        }

        // Sala sin uso = luces apagadas: velo frío oscuro sobre toda
        // la celda, sin halo cálido ni antorchas. El almacén es
        // estructural (sin puestos) y se mantiene encendido.
        if (room && !working && room.type !== "almacen") {
          const { x: cellX } = cellXY(cell);
          ctx.fillStyle = "rgba(6,8,34,0.68)";
          ctx.fillRect(cellX, cellY, cellW, cellH);
          ctx.fillStyle = "rgba(38,58,140,0.20)";
          ctx.fillRect(cellX, cellY, cellW, cellH * 0.55);
          ctx.fillStyle = "rgba(2,3,16,0.35)";
          ctx.fillRect(cellX, cellY + cellH * 0.72, cellW, cellH * 0.28);
          // Rendija de luz fría bajo la plataforma: se lee "apagada".
          ctx.globalAlpha = 0.25 + 0.08 * Math.sin(t * 0.001 + phase);
          ctx.fillStyle = "#5ce1ff";
          ctx.fillRect(cellX + cellW * 0.18, cellY + cellH * 0.86, cellW * 0.64, 2);
          ctx.globalAlpha = 1;
          return;
        }

        if (lite) return;
        // v0.420 (procedural-gen + create-game-assets): decoración
        // de roca sembrada por celda (hongos luminosos y cristales
        // dibujados por código, deterministas: misma celda, mismo
        // dibujo en cada visita).
        if (!room) {
          const { x: rx } = cellXY(cell);
          for (let i = 0; i < 5; i++) {
            const h1 = Math.sin(cell * 127.1 + i * 311.7) * 43758.5453;
            const frac = h1 - Math.floor(h1);
            const h2 = Math.sin(cell * 269.5 + i * 183.3) * 28001.8384;
            const frac2 = h2 - Math.floor(h2);
            const mx = rx + cellW * (0.08 + frac * 0.84);
            const my = cellY + cellH * (0.72 + frac2 * 0.2);
            const pulse = 0.55 + 0.45 * Math.sin(t * 0.002 + cell + i * 1.7);
            if (i % 2 === 0) {
              // Hongo de cueva pixel art (v0.531): racimo con
              // sombrero abovedado, láminas y crías, a escala
              // de la celda y variante de color por posición.
              const mu = Math.max(1.05, Math.min(2.1, cellW * 0.0135));
              drawCaveMushroom(ctx, mx, my + 2, mu, pulse, cell + i);
            } else {
              // Cristal cian: rombo pixelado con filo claro.
              ctx.globalAlpha = 0.45 * pulse;
              ctx.fillStyle = "#2b7fd4";
              ctx.beginPath(); ctx.arc(mx, my - 6, 8, 0, Math.PI * 2); ctx.fill();
              ctx.globalAlpha = 1;
              ctx.fillStyle = "#41a6f6";
              ctx.beginPath();
              ctx.moveTo(mx, my - 14); ctx.lineTo(mx + 4, my - 5); ctx.lineTo(mx, my + 2); ctx.lineTo(mx - 4, my - 5);
              ctx.closePath(); ctx.fill();
              ctx.fillStyle = "#bdf3ff"; ctx.fillRect(mx - 1, my - 12, 2, 7);
            }
          }
          ctx.globalAlpha = 1;
          return;
        }
        // v0.420 (game-visuals): motas de polvo luminosas flotando
        // en salas encendidas (atmósfera sin halo que manche).
        if (working && q > 0) {
          const { x: mx0 } = cellXY(cell);
          for (let i = 0; i < 6; i++) {
            const cyc = ((t * 0.00006 * (1 + i * 0.23) + i / 6 + phase * 0.05) % 1 + 1) % 1;
            const px = mx0 + cellW * (0.1 + ((i * 37 + cell * 11) % 80) / 100) + Math.sin(t * 0.001 + i * 2.1) * 5;
            const py = cellY + cellH * (0.85 - cyc * 0.65);
            ctx.globalAlpha = 0.35 * Math.sin(cyc * Math.PI);
            ctx.fillStyle = "#ffedbe";
            ctx.fillRect(px, py, 2, 2);
          }
          ctx.globalAlpha = 1;
        }
        // Sin halo de luz por sala (v0.373, orden del usuario
        // «hay una neblina como amarilla quítala que se ve mal»):
        // el degradado radial cálido que se derramaba sobre las
        // celdas vecinas se leía como neblina amarilla sobre todo
        // el refugio. La iluminación queda en el arte de cada sala.
        if (!room) return;

        // Humo / vapor subiendo (cocina, forja, destilería).
        const smokePos = ROOM_SMOKE_AT[room.type];
        if (smokePos) {
          const puffs = working ? (q === 2 ? 8 : q === 1 ? 6 : 3) : 3;
          for (let i = 0; i < puffs; i++) {
            const cyc = ((t * 0.00016 + i / puffs + phase * 0.1) % 1 + 1) % 1;
            const px = sx(cell, smokePos[0]) + Math.sin(cyc * 6 + phase) * cellW * 0.03 * cyc;
            const py = sy(cell, smokePos[1]) - cyc * cellH * 0.34;
            const pr = cellW * (0.02 + cyc * 0.055);
            ctx.globalAlpha = 0.34 * (1 - cyc) * Math.min(1, cyc * 5);
            ctx.fillStyle = room.type === "forja" || room.type === "fundicion" ? "#9fb4c4" : "#f4f8ff";
            ctx.beginPath();
            ctx.arc(px, py, pr, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }

        if (room.type === "granja") {
          // Resplandor bioluminiscente magenta de los hongos.
          const gx = sx(cell, 62);
          const gy = sy(cell, 52);
          const gp = 0.13 + 0.06 * Math.sin(t * 0.003 + phase);
          const ggrad = ctx.createRadialGradient(gx, gy, 2, gx, gy, cellW * 0.42);
          ggrad.addColorStop(0, `rgba(217,70,239,${gp})`);
          ggrad.addColorStop(1, "rgba(217,70,239,0)");
          ctx.fillStyle = ggrad;
          ctx.beginPath();
          ctx.arc(gx, gy, cellW * 0.42, 0, Math.PI * 2);
          ctx.fill();
        }
        // Chispas del generador: salen aunque no haya orcos (menos).
        if (room.type === "generador") {
          const sparks = working ? (q === 0 ? 5 : 11) : 4;
          for (let i = 0; i < sparks; i++) {
            const cyc = ((t * 0.0013 + i * 0.37 + phase) % 1 + 1) % 1;
            const px = sx(cell, 52 + ((i * 29) % 38)) + Math.sin(cyc * 9 + i * 3) * 3;
            const py = sy(cell, 44) + cyc * cellH * 0.34;
            ctx.globalAlpha = 0.95 * (1 - cyc);
            ctx.fillStyle = i % 3 === 0 ? "#73eff7" : i % 3 === 1 ? "#ffcd3b" : "#fff3b0";
            ctx.fillRect(px, py, 2.5, 2.5);
          }
          ctx.globalAlpha = 1;
        }
        if (!working) return;
        // v0.420 (pixelfx): antorcha de pared en salas calientes
        // y estallido de curación periódico en enfermería/hospital.
        // Fuera en calidad baja (q=0) y deslizando (lite ya salió).
        if (q > 0 && !drawPaused) {
          if (room.type === "forja" || room.type === "fundicion" ||
              room.type === "cocina" || room.type === "destileria" ||
              room.type === "cerveceria") {
            let torchFx = torchFxRef.current.get(cell);
            if (!torchFx) {
              torchFx = createPixelfx("torch", cell * 7 + 3);
              torchFxRef.current.set(cell, torchFx);
            }
            torchFx.update(fxDt);
            torchFx.draw(ctx, sx(cell, 14), sy(cell, 62), cellW * 0.30);
          }
          if (room.type === "enfermeria" || room.type === "hospital") {
            const next = healNextRef.current.get(cell) ?? 0;
            if (t >= next) {
              healNextRef.current.set(cell, t + 2600 + (cell % 5) * 300);
              ambientFxRef.current.push({ cell, fx: createPixelfx("heal", cell * 13 + Math.floor(t / 1000)) });
            }
          }
        }
        const workFrame = Math.floor(t / 280 + cell) % 4;

        // Efectos de trabajo por oficio.
        if (room.type === "fundicion") {
          // Chorro y brasas doradas del crisol al verter.
          for (let i = 0; i < (q === 0 ? 5 : 12); i++) {
            const cyc = ((t * 0.0016 + i * 0.23 + phase) % 1 + 1) % 1;
            const px = sx(cell, 52 + (i % 4) * 3) + Math.sin(cyc * 7 + i) * 2;
            const py = sy(cell, 40) + cyc * cellH * 0.30;
            ctx.globalAlpha = 0.95 * (1 - cyc * 0.5);
            ctx.fillStyle = i % 3 === 0 ? "#fff3b0" : i % 3 === 1 ? "#ffcd3b" : "#ff8a3b";
            ctx.fillRect(px, py, 2.5, 4);
          }
          ctx.globalAlpha = 1;
        } else if ((room.type === "forja" || room.type === "taller") && workFrame === 2) {
          // Chispas del martillazo.
          const ox = sx(cell, room.type === "forja" ? 75 : 62);
          const oy = sy(cell, 62);
          for (let i = 0; i < (q === 0 ? 4 : 9); i++) {
            const a = (i / 9) * Math.PI - Math.PI;
            const dist = ((t * 0.09 + i * 37) % 26) * (cellW / 190);
            ctx.fillStyle = i % 2 ? "#ffcd3b" : "#fff3b0";
            ctx.fillRect(ox + Math.cos(a) * dist, oy + Math.sin(a) * dist * 0.7 - dist * 0.4, 3, 3);
          }
        } else if (room.type === "granja") {
          // Gotas de riego sobre los hongos.
          for (let i = 0; i < (q === 0 ? 6 : 14); i++) {
            const cyc = ((t * 0.0011 + i * 0.173) % 1 + 1) % 1;
            const px = sx(cell, 40 + ((i * 53) % 58));
            const py = sy(cell, 46) + cyc * cellH * 0.3;
            ctx.globalAlpha = 0.85 * (1 - cyc * 0.4);
            ctx.fillStyle = "#41a6f6";
            ctx.fillRect(px, py, 2.5, 5);
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "entrenamiento" && workFrame === 2) {
          // Impacto contra el muñeco.
          const ox = sx(cell, 61);
          const oy = sy(cell, 48);
          ctx.fillStyle = "#fff3b0";
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            const dist = cellW * 0.055;
            ctx.fillRect(ox + Math.cos(a) * dist - 2, oy + Math.sin(a) * dist - 2, 4, 4);
          }
        } else if (room.type === "generador") {
          // Arcos eléctricos entre las bobinas + núcleo pulsante.
          const pulse = 0.25 + 0.2 * Math.sin(t * 0.008 + phase);
          ctx.globalAlpha = pulse;
          ctx.fillStyle = "#ffcd3b";
          ctx.beginPath();
          ctx.arc(sx(cell, 70), sy(cell, 58), cellW * 0.11, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
          if (Math.floor(t / 240 + cell) % 3 !== 0) {
            ctx.strokeStyle = "#73eff7";
            ctx.lineWidth = 2;
            ctx.beginPath();
            let px = sx(cell, 56);
            let py = sy(cell, 18);
            ctx.moveTo(px, py);
            for (let i = 1; i <= 4; i++) {
              px = sx(cell, 56 + i * 7);
              py = sy(cell, 18) + Math.sin(t * 0.05 + i * 2.4) * cellH * 0.035;
              ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
        } else if (room.type === "radio") {
          // Ondas saliendo de la antena.
          const ax = sx(cell, 109);
          const ay = sy(cell, 13);
          for (let i = 0; i < 3; i++) {
            const cyc = ((t * 0.00045 + i / 3) % 1 + 1) % 1;
            ctx.globalAlpha = 0.65 * (1 - cyc);
            ctx.strokeStyle = "#2fb9ff";
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(ax, ay, 4 + cyc * cellW * 0.16, -0.9, 0.9);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "enfermeria") {
          // Cruces de curación flotando.
          for (let i = 0; i < 3; i++) {
            const cyc = ((t * 0.0004 + i / 3 + phase * 0.07) % 1 + 1) % 1;
            const px = sx(cell, 34 + i * 22);
            const py = sy(cell, 58) - cyc * cellH * 0.3;
            ctx.globalAlpha = 0.9 * (1 - cyc);
            ctx.fillStyle = "#a7f070";
            ctx.fillRect(px - 1.5, py - 5, 3, 10);
            ctx.fillRect(px - 5, py - 1.5, 10, 3);
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "biblioteca") {
          // Brillos de estudio sobre la mesa.
          for (let i = 0; i < 4; i++) {
            const cyc = ((t * 0.0006 + i * 0.29) % 1 + 1) % 1;
            const px = sx(cell, 52 + i * 9);
            const py = sy(cell, 58) - cyc * cellH * 0.22;
            ctx.globalAlpha = 0.9 * Math.sin(cyc * Math.PI);
            ctx.fillStyle = "#ffcd75";
            ctx.fillRect(px - 2, py, 4, 2);
            ctx.fillRect(px - 1, py - 2, 2, 6);
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "destileria") {
          // Goteo del alambique al barril.
          const cyc = ((t * 0.0009 + phase * 0.1) % 1 + 1) % 1;
          ctx.fillStyle = "#5ce1ff";
          ctx.fillRect(sx(cell, 101), sy(cell, 46) + cyc * cellH * 0.2, 3, 5);
        } else if (room.type === "cocina") {
          // Caldero burbujeante: burbujas que suben y estallan.
          for (let i = 0; i < (q === 0 ? 4 : 8); i++) {
            const cyc = ((t * 0.0016 + i * 0.31 + phase) % 1 + 1) % 1;
            const px = sx(cell, 58 + ((i * 37) % 20));
            const py = sy(cell, 50) - cyc * cellH * 0.09;
            ctx.globalAlpha = 0.9 * (1 - cyc * 0.5);
            ctx.fillStyle = i % 2 ? "#f2a65e" : "#ffe0b0";
            ctx.beginPath();
            ctx.arc(px, py, 1.5 + cyc * 2.5, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "forja") {
          // Brasas subiendo del horno entre martillazos.
          for (let i = 0; i < (q === 0 ? 5 : 11); i++) {
            const cyc = ((t * 0.0009 + i * 0.23 + phase) % 1 + 1) % 1;
            const px = sx(cell, 28) + Math.sin(cyc * 7 + i * 2) * cellW * 0.035;
            const py = sy(cell, 66) - cyc * cellH * 0.42;
            ctx.globalAlpha = 0.95 * (1 - cyc);
            ctx.fillStyle = i % 3 === 0 ? "#fff3b0" : i % 3 === 1 ? "#ffcd3b" : "#f28c28";
            ctx.fillRect(px, py, 2.5, 2.5);
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "mina") {
          // Polvo de roca y chispas de cristal al picar la veta.
          for (let i = 0; i < (q === 0 ? 5 : 11); i++) {
            const cyc = ((t * 0.0011 + i * 0.19 + phase) % 1 + 1) % 1;
            const px = sx(cell, 30 + ((i * 47) % 62)) + Math.sin(cyc * 6 + i * 2) * 4;
            const py = sy(cell, 72) - cyc * cellH * 0.3;
            ctx.globalAlpha = 0.4 * (1 - cyc);
            ctx.fillStyle = "#a898c9";
            ctx.beginPath();
            ctx.arc(px, py, 2 + cyc * 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 0.95 * (1 - cyc);
            ctx.fillStyle = i % 3 === 0 ? "#5ce1ff" : i % 3 === 1 ? "#e879f9" : "#fff3b0";
            ctx.fillRect(px + 3, py - 6 - cyc * 10, 2.5, 2.5);
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "entrenamiento") {
          // Polvo levantado alrededor del muñeco de práctica.
          for (let i = 0; i < (q === 0 ? 4 : 8); i++) {
            const cyc = ((t * 0.0007 + i * 0.29 + phase) % 1 + 1) % 1;
            const px = sx(cell, 44 + ((i * 41) % 36)) + Math.sin(cyc * 5 + i) * 4;
            const py = sy(cell, 76) - cyc * cellH * 0.16;
            ctx.globalAlpha = 0.30 * (1 - cyc);
            ctx.fillStyle = "#c9ae74";
            ctx.beginPath();
            ctx.arc(px, py, 2 + cyc * 4, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "almacen") {
          // Destellos en la pila de oro.
          for (let i = 0; i < 3; i++) {
            const cyc = ((t * 0.0008 + i * 0.37) % 1 + 1) % 1;
            ctx.globalAlpha = Math.sin(cyc * Math.PI);
            ctx.fillStyle = "#fff3b0";
            const px = sx(cell, 46 + i * 13);
            const py = sy(cell, 70);
            ctx.fillRect(px - 3, py, 6, 2);
            ctx.fillRect(px - 1, py - 2, 2, 6);
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "armeria") {
          // Chispas de la hoja al templarla + brillo del filo.
          for (let i = 0; i < (q === 0 ? 4 : 9); i++) {
            const cyc = ((t * 0.0014 + i * 0.21 + phase) % 1 + 1) % 1;
            const px = sx(cell, 66) + Math.sin(cyc * 8 + i * 2) * cellW * 0.05;
            const py = sy(cell, 60) - cyc * cellH * 0.26;
            ctx.globalAlpha = 0.95 * (1 - cyc);
            ctx.fillStyle = i % 3 === 0 ? "#ffffff" : i % 3 === 1 ? "#c9d9e6" : "#ffcd3b";
            ctx.fillRect(px, py, 2.5, 2.5);
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "invernadero") {
          // Gotas de riego + esporas brillantes de las plantas.
          for (let i = 0; i < (q === 0 ? 5 : 11); i++) {
            const cyc = ((t * 0.001 + i * 0.19) % 1 + 1) % 1;
            const px = sx(cell, 34 + ((i * 47) % 62));
            const py = sy(cell, 42) + cyc * cellH * 0.32;
            ctx.globalAlpha = 0.85 * (1 - cyc * 0.4);
            ctx.fillStyle = i % 3 === 0 ? "#a7f070" : "#41a6f6";
            ctx.fillRect(px, py, 2.5, i % 3 === 0 ? 2.5 : 5);
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "laboratorio") {
          // Burbujas de colores subiendo del matraz.
          for (let i = 0; i < (q === 0 ? 4 : 9); i++) {
            const cyc = ((t * 0.0012 + i * 0.23 + phase) % 1 + 1) % 1;
            const px = sx(cell, 58 + ((i * 29) % 18)) + Math.sin(cyc * 7 + i) * 3;
            const py = sy(cell, 56) - cyc * cellH * 0.3;
            ctx.globalAlpha = 0.9 * (1 - cyc);
            ctx.fillStyle = ["#38b764", "#e879f9", "#5ce1ff", "#a7f070"][i % 4]!;
            ctx.beginPath();
            ctx.arc(px, py, 1.5 + cyc * 2.5, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "tesoreria") {
          // Monedas contadas que saltan y brillan.
          for (let i = 0; i < 5; i++) {
            const cyc = ((t * 0.0011 + i * 0.2 + phase) % 1 + 1) % 1;
            const px = sx(cell, 48 + i * 7);
            const py = sy(cell, 64) - Math.sin(cyc * Math.PI) * cellH * 0.14;
            ctx.globalAlpha = 0.95;
            ctx.fillStyle = i % 2 ? "#ffcd3b" : "#fff3b0";
            ctx.beginPath();
            ctx.arc(px, py, 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#b97e1e";
            ctx.fillRect(px - 1, py - 1, 2, 2);
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "guarderia") {
          // Corazones suaves sobre la cuna.
          for (let i = 0; i < 3; i++) {
            const cyc = ((t * 0.0005 + i / 3 + phase * 0.05) % 1 + 1) % 1;
            const px = sx(cell, 52 + i * 14) + Math.sin(cyc * 6 + i) * 3;
            const py = sy(cell, 56) - cyc * cellH * 0.28;
            ctx.globalAlpha = 0.9 * Math.sin(cyc * Math.PI);
            ctx.fillStyle = "#ff8fb3";
            ctx.fillRect(px - 3, py - 2, 3, 3);
            ctx.fillRect(px + 1, py - 2, 3, 3);
            ctx.fillRect(px - 2, py + 1, 5, 3);
            ctx.fillRect(px - 1, py + 4, 3, 2);
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "templo") {
          // Humo de incienso y motas doradas de bendición.
          for (let i = 0; i < (q === 0 ? 4 : 8); i++) {
            const cyc = ((t * 0.0007 + i * 0.17 + phase) % 1 + 1) % 1;
            const px = sx(cell, 60) + Math.sin(cyc * 5 + i * 2) * cellW * 0.06;
            const py = sy(cell, 62) - cyc * cellH * 0.42;
            ctx.globalAlpha = 0.5 * (1 - cyc);
            ctx.fillStyle = i % 3 === 0 ? "#ffcd75" : "#cdbcf5";
            ctx.beginPath();
            ctx.arc(px, py, 2 + cyc * 4, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "prision") {
          // Llaves que tintinean: destellos en la puerta de la celda.
          for (let i = 0; i < 4; i++) {
            const cyc = ((t * 0.0009 + i * 0.27 + phase) % 1 + 1) % 1;
            ctx.globalAlpha = Math.sin(cyc * Math.PI);
            ctx.fillStyle = "#fff3b0";
            const px = sx(cell, 34 + i * 18);
            const py = sy(cell, 40 + (i % 2) * 14);
            ctx.fillRect(px - 3, py, 6, 2);
            ctx.fillRect(px - 1, py - 2, 2, 6);
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "mayordomo") {
          // Campana y llaves: destellos dorados sobre el escritorio.
          for (let i = 0; i < 4; i++) {
            const cyc = ((t * 0.0009 + i * 0.27 + phase) % 1 + 1) % 1;
            ctx.globalAlpha = Math.sin(cyc * Math.PI);
            ctx.fillStyle = "#ffcd75";
            const px = sx(cell, 52 + i * 14);
            const py = sy(cell, 44 + (i % 2) * 10);
            ctx.fillRect(px - 3, py, 6, 2);
            ctx.fillRect(px - 1, py - 2, 2, 6);
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "cerveceria") {
          // Espuma y burbujas de cerveza subiendo de las jarras.
          for (let i = 0; i < (q === 0 ? 4 : 8); i++) {
            const cyc = ((t * 0.0013 + i * 0.25 + phase) % 1 + 1) % 1;
            const px = sx(cell, 44 + ((i * 37) % 42));
            const py = sy(cell, 58) - cyc * cellH * 0.2;
            ctx.globalAlpha = 0.9 * (1 - cyc);
            ctx.fillStyle = i % 2 ? "#fff6e0" : "#f2b83b";
            ctx.beginPath();
            ctx.arc(px, py, 1.5 + cyc * 2, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "hospital") {
          // Cruces de curación flotando (como enfermería, más).
          for (let i = 0; i < 4; i++) {
            const cyc = ((t * 0.00045 + i / 4 + phase * 0.07) % 1 + 1) % 1;
            const px = sx(cell, 28 + i * 22);
            const py = sy(cell, 58) - cyc * cellH * 0.3;
            ctx.globalAlpha = 0.9 * (1 - cyc);
            ctx.fillStyle = "#7bf0a0";
            ctx.fillRect(px - 1.5, py - 5, 3, 10);
            ctx.fillRect(px - 5, py - 1.5, 10, 3);
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "torre") {
          // Barrido de vigilancia: haz tenue que recorre la sala.
          const sweep = ((t * 0.00022 + phase * 0.1) % 1 + 1) % 1;
          const bx = sx(cell, 16 + sweep * 96);
          ctx.globalAlpha = 0.16 + 0.1 * Math.sin(sweep * Math.PI);
          ctx.fillStyle = "#5ce1ff";
          ctx.fillRect(bx - 3, sy(cell, 12), 6, cellH * 0.72);
          ctx.globalAlpha = 1;
        } else if (room.type === "mercado" || room.type === "clanes" ||
            room.type === "expedicion") {
          // Monedas/puntos de ruta brillando sobre el mostrador/mapa.
          for (let i = 0; i < 5; i++) {
            const cyc = ((t * 0.0008 + i * 0.23 + phase) % 1 + 1) % 1;
            ctx.globalAlpha = Math.sin(cyc * Math.PI);
            ctx.fillStyle = room.type === "mercado" ? "#ffcd3b" : "#5ce1ff";
            const px = sx(cell, 36 + i * 13);
            const py = sy(cell, 58) - cyc * cellH * 0.16;
            ctx.fillRect(px - 2, py, 4, 2);
            ctx.fillRect(px - 1, py - 2, 2, 6);
          }
          ctx.globalAlpha = 1;
        } else if (room.type === "estar" || room.type === "dormitorio") {
          // Zzz suaves subiendo de quien descansa.
          for (let i = 0; i < 3; i++) {
            const cyc = ((t * 0.0004 + i / 3 + phase * 0.06) % 1 + 1) % 1;
            const px = sx(cell, 44 + i * 18) + cyc * cellW * 0.05;
            const py = sy(cell, 54) - cyc * cellH * 0.3;
            ctx.globalAlpha = 0.85 * Math.sin(cyc * Math.PI);
            ctx.fillStyle = "#a8b8e8";
            const z = 3 + cyc * 4;
            ctx.fillRect(px, py, z, 2);
            ctx.fillRect(px + z * 0.35, py + 2, 2, z * 0.6);
            ctx.fillRect(px, py + z * 0.75, z, 2);
          }
          ctx.globalAlpha = 1;
        }

        // Producción sin tablero fijo: cada 5 segundos aparece un
        // flotante con lo generado en esos 5 s, sube y desaparece.
        const def = ROOMS[room.type];
        if (def.prod && working && poweredSet.has(cell)) {
          const per5 = ((prodByCell.get(cell) ?? 0) * 5) / 60;
          if (per5 > 0.005 && !blocksByCell.get(cell)) {
            const cyc = ((t * 0.0002 + cell * 0.618) % 1 + 1) % 1; // ciclo de 5 s
            if (cyc < 0.44) { // visible ~2,2 s
              const k = cyc / 0.44;
              const bx = sx(cell, 104);
              const by = sy(cell, 58) - k * cellH * 0.16;
              const label = `+${per5 >= 1 ? per5.toFixed(1) : per5.toFixed(2)}`;
              ctx.globalAlpha = k < 0.14 ? k / 0.14 : 1 - Math.max(0, k - 0.62) / 0.38;
              const iconSize = Math.max(14, cellW * 0.11);
              ctx.drawImage(iconCanvas(def.prod), bx - iconSize * 1.15, by - iconSize / 2, iconSize, iconSize);
              ctx.font = `${Math.max(10, Math.round(cellW * 0.075))}px "Press Start 2P", monospace`;
              ctx.textAlign = "left";
              ctx.lineWidth = 4;
              ctx.strokeStyle = "#0b0820";
              ctx.strokeText(label, bx - iconSize * 0.05, by + iconSize * 0.34);
              ctx.fillStyle = "#a7f070";
              ctx.fillText(label, bx - iconSize * 0.05, by + iconSize * 0.34);
              ctx.globalAlpha = 1;
            }
          }
        }
      });

      // --- Luciérnagas / polvo flotando por la cueva
      const motes = lite ? 0 : q === 2 ? 26 : q === 1 ? 14 : 6;
      for (let i = 0; i < motes; i++) {
        const seedX = ((i * 137.5) % 100) / 100;
        const seedY = ((i * 89.3) % 100) / 100;
        const px = seedX * W + Math.sin(t * 0.0004 + i * 1.7) * 16;
        const py = visTop + seedY * (visBot - visTop) + Math.cos(t * 0.00031 + i * 2.3) * 12;
        if (py < visTop || py > visBot) continue;
        ctx.globalAlpha = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 0.003 + i * 2.1));
        ctx.fillStyle = i % 3 === 0 ? "#a7f070" : i % 3 === 1 ? "#ffcd75" : "#5ce1ff";
        ctx.fillRect(px, py, 2.5, 2.5);
      }
      ctx.globalAlpha = 1;

      // --- Sombra de contacto sobre el suelo del fondo (tras los
      // orcos): banda suave que asienta los pies sin tapar la sala.
      g.cells.slice(firstCell, lastCell).forEach((room, offset) => {
        const cell = firstCell + offset;
        if (!room) return;
        const { x: cellX, y: cellY } = cellXY(cell);
        if (!inView(cellY)) return;
        ctx.fillStyle = "rgba(5,4,24,0.20)";
        ctx.fillRect(cellX, cellY + cellH * 0.80, cellW, cellH * 0.20);
      });

      // --- Orcos en su puesto
      const walkingIds = new Set(walkerList.map((wk) => wk.id));
      const drawOrcAt = (
        skin: number, hair: number, shirt: string, frame: number,
        tool: RoomType | "paciente" | null,
        variant: number, pose: "work" | "walk" | "rest" | "kick",
        cx: number, feetY: number, flip: boolean, scale = 1,
        // v0.430: squash (agacharse/estirarse) e inclinación del
        // cuerpo para anticipación, golpe y retroceso en combate.
        squash = 0, lean = 0,
      ) => {
        const orcW = cellW * 0.205 * scale;
        const orcH = (orcW * 56) / 48;
        // Sombra de contacto (se ensancha al agacharse).
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = "#000000";
        ctx.beginPath();
        ctx.ellipse(cx, feetY + 2, orcW * (0.34 + Math.max(0, squash) * 0.10), orcH * 0.055, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        const img = orcSpriteCanvas(skin, hair, shirt, frame, tool, variant, pose);
        ctx.save();
        ctx.translate(cx, feetY);
        if (lean) ctx.rotate(lean);
        ctx.scale((flip ? -1 : 1) * (1 + squash * 0.45), 1 - squash);
        ctx.drawImage(img, -orcW / 2, -orcH, orcW, orcH);
        ctx.restore();
        return orcH;
      };

      // Orden de pintado por profundidad: primero los del fondo.
      // Solo orcos de celdas visibles (v0.312), desde el índice
      // por celda ya construido; no se filtra la tribu entera.
      const sortedOrcs: Orc[] = [];
      for (let cell = Math.max(0, firstCell - cols);
          cell < Math.min(visibleCells, lastCell + cols); cell++) {
        for (const o of orcsByCell.get(cell) ?? []) {
          if (o.patrolCell == null) sortedOrcs.push(o);
        }
      }
      sortedOrcs.sort((a, b) =>
        postFrac(orcIndex.get(a.id) ?? 0).feet - postFrac(orcIndex.get(b.id) ?? 0).feet);
      sortedOrcs.forEach((orc) => {
        if (orc.room === null || walkingIds.has(orc.id)) return;
        // v0.398: quien rompe el piso pica sobre roca sin sala
        // construida; sin este respaldo el lienzo lo saltaba y
        // no se veía ningún orco picando las 9 salas del piso.
        const room = g.cells[orc.room] ??
          (orc.digCell != null || orc.floorBreakFloor != null ||
              g.pendingFloorRoom?.cell === orc.room
            ? { type: "mina" as RoomType, level: 1 }
            : null);
        if (!room) return;
        const idx = orcIndex.get(orc.id) ?? 0;
        const { x: cellX, y: cellY } = cellXY(orc.room);
        if (!inView(cellY)) return;
        const post = postFrac(Math.max(0, idx));
        // Bajo ataque: la sala objetivo y las vecinas de un JEFE.
        // En el dormitorio nadie duerme mientras atacan: se
        // levantan y luchan como en cualquier sala (sin Zzz).
        const incidentHere = attackedSet.has(orc.room) &&
          orcArrived(orc) && !orc.down && !orc.medical;
        // v0.483: solo pega quien alcanza al enemigo: en su
        // sala, o con ataque largo desde otra sala atacada.
        const canStrike = incidentHere && g.incident != null &&
          (orc.room === g.incident.cell ||
            isLongRangeWeapon(weaponKind(orc)));
        const onBreak = orcOnBreak(orc) || orcSleeping(orc);
        // Interacción con la sala: cada orco trabaja en su puesto,
        // luego camina a un segundo punto (mueble/estantería/barril),
        // trabaja ahí mirando al otro lado y vuelve. Ciclo de 16 s
        // desfasado por orco; dormitorio y gym no se desplazan.
        const canRoam = !incidentHere && !reducedMotion && !orc.down && !orc.medical && !onBreak &&
          orc.digCell == null && orc.floorBreakFloor == null &&
          room.type !== "dormitorio" && room.type !== "entrenamiento";
        const roamDir = post.x < 0.5 ? 1 : -1; // hacia el centro/mueble
        const cycle = canRoam ? ((t / 16000 + orc.id * 0.37) % 1 + 1) % 1 : 0;
        let roamK = 0; // 0 = puesto, 1 = segundo punto
        let walkingInRoom = false;
        if (cycle >= 0.52 && cycle < 0.64) {
          roamK = (cycle - 0.52) / 0.12;
          walkingInRoom = true;
        } else if (cycle >= 0.64 && cycle < 0.88) {
          roamK = 1;
        } else if (cycle >= 0.88) {
          roamK = 1 - (cycle - 0.88) / 0.12;
          walkingInRoom = true;
        }
        const easeK = roamK * roamK * (3 - 2 * roamK);
        // Mirada: los puestos de la izquierda miran a la derecha y
        // los de la derecha a la izquierda (hacia los muebles del
        // centro); al caminar miran hacia donde van y en el segundo
        // punto se giran. No todos miran para el mismo lado.
        const baseFlip = post.x >= 0.5;
        const flip = walkingInRoom
          ? (cycle < 0.7 ? roamDir < 0 : roamDir > 0)
          : roamK > 0.5
            ? !baseFlip
            : baseFlip;
        // Movimiento propio de cada acción (además del brazo/herramienta
        // del sprite): remover en círculo, inclinarse al regar/curar,
        // cabeceo al leer, golpe seco al picar/forjar, etc.
        const ph = t * 0.001 + orc.id * 2.1;
        let sway = 0;
        let bob = 0;
        switch (room.type) {
          case "cocina": // remover el caldero en círculo lento
            sway = Math.sin(ph * 1.7) * 2.4;
            bob = Math.cos(ph * 1.7) * 1.2;
            break;
          case "destileria": // vigilar el goteo, cabeceo suave
            sway = Math.sin(ph * 0.9) * 1.2;
            bob = Math.abs(Math.sin(ph * 1.8)) * 1.0;
            break;
          case "generador": // girar la manivela: balanceo marcado
            sway = Math.sin(ph * 3.2) * 2.6;
            bob = Math.abs(Math.cos(ph * 3.2)) * 2.0;
            break;
          case "granja": // inclinarse a regar y enderezarse
            sway = Math.sin(ph * 1.3) * 1.6;
            bob = Math.max(0, Math.sin(ph * 1.3)) * 2.6;
            break;
          case "forja":
          case "mina": // golpe seco: se hunde al impactar
            sway = Math.sin(ph * 4.4) * 1.4;
            bob = Math.pow(Math.max(0, Math.sin(ph * 4.4)), 3) * 3.0;
            break;
          case "taller": // trabajo fino, casi quieto
            sway = Math.sin(ph * 2.2) * 0.8;
            bob = Math.abs(Math.sin(ph * 2.2)) * 0.7;
            break;
          case "biblioteca": // leer: balanceo muy lento
            sway = Math.sin(ph * 0.55) * 1.8;
            bob = Math.sin(ph * 0.55) * 0.8;
            break;
          case "enfermeria":
          case "hospital": // inclinarse sobre la camilla
            sway = Math.sin(ph * 1.1) * 2.0;
            bob = Math.max(0, Math.cos(ph * 1.1)) * 1.8;
            break;
          case "radio": // golpear la mesa al ritmo de la señal
            sway = Math.sin(ph * 2.6) * 1.2;
            bob = Math.abs(Math.sin(ph * 5.2)) * 1.4;
            break;
          case "almacen": // levantar cajas
            sway = Math.sin(ph * 1.5) * 1.0;
            bob = Math.abs(Math.sin(ph * 1.5)) * 2.2;
            break;
          case "dormitorio": // respirar dormido (no bajo ataque)
            bob = incidentHere ? 0 : Math.sin(ph * 0.7) * 0.8;
            break;
          case "armeria": // martillo fino sobre la hoja
            sway = Math.sin(ph * 3.6) * 1.2;
            bob = Math.pow(Math.max(0, Math.sin(ph * 3.6)), 3) * 2.4;
            break;
          case "invernadero": // regar en arco lento
            sway = Math.sin(ph * 1.1) * 2.2;
            bob = Math.max(0, Math.cos(ph * 1.1)) * 1.6;
            break;
          case "laboratorio": // agitar el matraz en círculo
            sway = Math.sin(ph * 2.4) * 1.8;
            bob = Math.cos(ph * 2.4) * 1.0;
            break;
          case "mayordomo": // revisar el libro y tocar la campana
            sway = Math.sin(ph * 1.3) * 1.4;
            bob = Math.abs(Math.sin(ph * 2.6)) * 0.7;
            break;
          case "tesoreria": // contar monedas, cabeceo
            sway = Math.sin(ph * 2.0) * 0.8;
            bob = Math.abs(Math.sin(ph * 4.0)) * 0.8;
            break;
          case "guarderia": // mecer al bebé
            sway = Math.sin(ph * 1.4) * 2.6;
            bob = Math.abs(Math.cos(ph * 1.4)) * 0.6;
            break;
          case "templo": // balanceo de rezo
            sway = Math.sin(ph * 0.8) * 1.4;
            bob = Math.max(0, Math.sin(ph * 0.8)) * 1.8;
            break;
          case "prision": // ronda: pasos cortos de ida y vuelta
            sway = Math.sin(ph * 1.9) * 3.0;
            bob = Math.abs(Math.sin(ph * 3.8)) * 1.2;
            break;
          case "cerveceria": // servir jarras, balanceo alegre
            sway = Math.sin(ph * 2.2) * 2.0;
            bob = Math.abs(Math.sin(ph * 2.2)) * 1.4;
            break;
          case "torre": // vigilar: giro lento de cabeza/cuerpo
            sway = Math.sin(ph * 0.6) * 2.4;
            bob = 0;
            break;
          case "mercado":
          case "clanes":
          case "expedicion": // pregonar / señalar el mapa
            sway = Math.sin(ph * 1.8) * 1.8;
            bob = Math.abs(Math.sin(ph * 3.6)) * 1.2;
            break;
          case "estar": // descansar meciéndose
            sway = Math.sin(ph * 0.9) * 1.2;
            bob = Math.sin(ph * 0.9) * 0.6;
            break;
          default:
            sway = Math.sin(ph * 1.6) * 1.6;
            bob = Math.abs(Math.sin(ph * 2.8)) * 1.8;
        }
        if (room.type === "entrenamiento") { sway = 0; bob = 0; }
        // En break (v0.196): quieto y sentado, sin balanceo de trabajo.
        if (onBreak) { sway = 0; bob = 0; }
        if (walkingInRoom) { sway = 0; bob = Math.abs(Math.sin(t * 0.018 + orc.id)) * 2.2; }
        const depthScale = post.scale + easeK * (roamDir > 0 ? -0.05 : 0.05);
        const cx = cellX + (post.x + easeK * roamDir * 0.105) * cellW + sway;
        const feetY = cellY + (post.feet + easeK * 0.018) * cellH - bob;
        // Entrenamiento: ciclo de 8 (sentadillas + flexión con pesa),
        // alternando el ejercicio inicial entre orcos vecinos.
        const frame = onBreak
          ? 0
          : incidentHere
          ? Math.floor(t / 150 + orc.id) % 4
          : walkingInRoom
            ? Math.floor(t / 130 + orc.id) % 4
            : room.type === "entrenamiento"
              ? (Math.floor(t / 300) + orc.id * 4) % 8
              : Math.floor(t / (ORC_FRAME_MS[room.type] ?? 300) + orc.id) % 4;
        // v0.430 (combate): ciclo de golpe de 0,9 s anclado al
        // último impacto real del orco (combatFx), con fases de
        // animación de verdad: recuperación tras el golpe
        // (p<0,28), guardia botando (0,28-0,62), anticipación
        // echándose atrás y agachándose (0,62-0,88) y tajo
        // rápido hacia el enemigo (0,88-1). Antes era un seno
        // continuo desfasado del daño: el orco «golpeaba» sin
        // que pasara nada y el número salía en otro momento.
        const nowMs = Date.now();
        const lastHitAt = incidentHere
          ? Math.max(0, ...(combatFxByOrc?.get(orc.id) ?? []).map((fx) => fx.at)) || null
          : null;
        const hitPhase = incidentHere
          ? strikePhase(nowMs, lastHitAt, 900, orc.id)
          : 0;
        // v0.583: con botas el ORCO patea (pose "kick" del
        // sprite), no sale una bota flotante: guardia botando,
        // rodilla recogida al cargar, pierna extendida en el
        // impacto y bajada en la recuperación, todo anclado a
        // la misma fase del golpe real.
        const kicking = canStrike && weaponKind(orc) === "patada";
        const kickFrame = hitPhase >= 0.88 ? 2
          : hitPhase >= 0.62 ? 1
          : hitPhase < 0.16 ? 2
          : hitPhase < 0.28 ? 3
          : 0;
        const windup = incidentHere ? smooth01((hitPhase - 0.62) / 0.26) : 0;
        const strikeK = incidentHere ? smooth01((hitPhase - 0.88) / 0.12) : 0;
        const recover = incidentHere && hitPhase < 0.28
          ? 1 - smooth01(hitPhase / 0.28)
          : 0;
        const guardBob = incidentHere && hitPhase >= 0.28 && hitPhase < 0.62
          ? Math.abs(Math.sin((hitPhase - 0.28) / 0.34 * Math.PI * 2)) * cellH * 0.012
          : 0;
        // Desplazamiento del cuerpo: atrás al cargar, embestida
        // al golpear y vuelta suave en la recuperación.
        const lunge = incidentHere
          ? (strikeK * 0.055 + recover * 0.055 - windup * (1 - strikeK) * 0.028) * cellW
          : 0;
        const squash = reducedMotion || !incidentHere
          ? 0
          : windup * (1 - strikeK) * 0.10 - strikeK * 0.06 - recover * 0.03;
        const lean = reducedMotion || !incidentHere
          ? 0
          : kicking
            // Al patear el tronco se echa atrás de contrapeso.
            ? -windup * (1 - strikeK) * 0.06 - strikeK * 0.10 - recover * 0.04
            : -windup * (1 - strikeK) * 0.10 + (strikeK + recover) * 0.12;
        // Retroceso al recibir el golpe del enemigo (enemyFx):
        // empujón hacia atrás que decae en ~0,3 s.
        const lastHurtAt = Math.max(
          0, ...(enemyFxByOrc?.get(orc.id) ?? []).map((fx) => fx.at),
        );
        const hurtAge = lastHurtAt ? nowMs - lastHurtAt : Infinity;
        const flinch = !reducedMotion && hurtAge < 320
          ? (1 - hurtAge / 320) ** 2
          : 0;
        // Caído en el piso o paciente en camilla: sprite tumbado
        // de lado, sin pose de trabajo ni de dormir. El caído
        // lleva cruz roja pulsante y cartel CAIDO; el paciente,
        // cruces verdes de curación subiendo.
        const drunk = orc.drunkUntil != null && Date.now() < orc.drunkUntil;
        const lying = orc.down === true || orc.medical === "recovering" || drunk;
        // Ropa (v0.440): el vigía que sale a defender otra sala
        // conserva su ropa de vigilante, y el paciente lleva su
        // bata propia, no el uniforme de la sala.
        const outfitTool = orc.medical
          ? "paciente" as const
          : orc.defending
            ? "torre" as const
            : room.type;
        const outfitShirt = orc.medical || outfitTool === "paciente"
          ? "#dfeef5"
          : ROOMS[outfitTool].frame;
        let orcH: number;
        if (lying) {
          const orcW = cellW * 0.205 * depthScale;
          orcH = (orcW * 56) / 48;
          ctx.globalAlpha = 0.42;
          ctx.fillStyle = "#000000";
          ctx.beginPath();
          ctx.ellipse(cx, feetY + 2, orcH * 0.42, orcH * 0.055, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = orc.down || drunk ? 0.92 : 1;
          const img = orcSpriteCanvas(
            orc.skin, orc.hair, outfitShirt, 0, outfitTool, orc.id, "work",
          );
          ctx.save();
          ctx.translate(cx, feetY - orcW * 0.42);
          ctx.rotate(-Math.PI / 2);
          ctx.drawImage(img, -orcW / 2, -orcH / 2, orcW, orcH);
          ctx.restore();
          ctx.globalAlpha = 1;
          if (orc.down || drunk) {
            const pulse = 0.65 + 0.35 * Math.sin(t * 0.01 + orc.id);
            ctx.globalAlpha = pulse;
            ctx.fillStyle = drunk ? "#f2b83b" : "#ff5a4e";
            const crossY = feetY - orcW - 10;
            ctx.fillRect(cx - 2, crossY - 7, 4, 14);
            ctx.fillRect(cx - 7, crossY - 2, 14, 4);
            ctx.globalAlpha = 1;
            ctx.font = `${Math.max(7, Math.round(cellW * 0.042))}px "Press Start 2P", monospace`;
            ctx.textAlign = "center";
            ctx.lineWidth = 3;
            ctx.strokeStyle = "#0b0820";
            const label = drunk
              ? (drawLang === "es" ? "BORRACHO" : "DRUNK")
              : tr(drawLang, "downBadge");
            ctx.strokeText(label, cx, crossY - 12);
            ctx.fillStyle = drunk ? "#ffcd75" : "#ff8fa3";
            ctx.fillText(label, cx, crossY - 12);
            ctx.textAlign = "left";
          } else {
            for (let i = 0; i < 3; i++) {
              const cyc = ((t * 0.0006 + i / 3 + orc.id * 0.17) % 1 + 1) % 1;
              ctx.globalAlpha = 0.9 * (1 - cyc);
              ctx.fillStyle = "#7bf0a0";
              const px = cx - cellW * 0.06 + i * cellW * 0.06;
              const py = feetY - orcW - 6 - cyc * cellH * 0.22;
              ctx.fillRect(px - 1.5, py - 5, 3, 10);
              ctx.fillRect(px - 5, py - 1.5, 10, 3);
            }
            ctx.globalAlpha = 1;
          }
        } else {
          orcH = drawOrcAt(
            orc.skin, orc.hair, outfitShirt,
            kicking ? kickFrame : frame, outfitTool,
            orc.id, kicking ? "kick"
              : onBreak && !incidentHere ? "rest" : walkingInRoom ? "walk" : "work",
            cx + (flip && !incidentHere ? -lunge : lunge) - flinch * cellW * 0.035,
            feetY - guardBob,
            incidentHere ? false : flip, depthScale,
            squash + flinch * 0.08, lean - flinch * 0.14,
          );
        }
        if (canStrike && g.incident) {
          // v0.430: el ítem equipado se ve en la mano durante
          // todo el combate (guardia, carga y golpe), cada uno
          // con su animación: tajo de hacha con estela, embestida
          // de escudo, doble puño con guantes, proyectil de
          // cetro/amuleto, patada con botas, onda de tambor,
          // rugido con collar y zarpazo de colmillo. La rareza
          // tiñe la estela y, de épico en adelante, deja chispas.
          const kind = weaponKind(orc);
          const item = attackItem(orc);
          const icon = item?.icon ?? null;
          const rank = item?.rarity ? RARITY_RANK[item.rarity] ?? 0 : 0;
          const trail = item?.rarity ? RARITY_COLORS[item.rarity] : "#fff3b0";
          const epos = enemyPos() ?? { x: cellX + cellW * 0.80, y: cellY + cellH * 0.62 };
          const ex = epos.x;
          const ey = epos.y;
          const bodyX = cx + lunge - flinch * cellW * 0.035;
          const hx = bodyX + cellW * 0.10;
          const hy = feetY - guardBob - orcH * 0.62;
          const striking = hitPhase >= 0.88;
          const k = strikeK;
          const ghosts = reducedMotion || q === 0 ? 0 : rank >= 3 ? 3 : 2;
          const drawItem = (
            x: number, y: number, size: number, rot: number, alpha: number,
          ) => {
            if (!icon) return;
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(x, y);
            ctx.rotate(rot);
            ctx.drawImage(iconCanvas(icon), -size / 2, -size / 2, size, size);
            ctx.restore();
          };
          // Chispas de rareza alta al cargar y al impactar.
          const sparkles = (x: number, y: number, spread: number, n: number) => {
            if (reducedMotion || q === 0 || rank < 3) return;
            ctx.fillStyle = trail;
            for (let i = 0; i < n; i++) {
              const a = t * 0.012 + i * 2.4 + orc.id;
              const r = spread * (0.5 + 0.5 * Math.sin(t * 0.02 + i * 1.7));
              ctx.globalAlpha = 0.55 + 0.4 * Math.sin(t * 0.03 + i * 2.1);
              ctx.fillRect(x + Math.cos(a) * r - 2, y + Math.sin(a) * r * 0.7 - 2, 4, 4);
            }
            ctx.globalAlpha = 1;
          };
          // Estrella de impacto donde pega el golpe (p≈0).
          const impactStar = (x: number, y: number) => {
            if (hitPhase >= 0.16 || reducedMotion) return;
            const ik = 1 - hitPhase / 0.16;
            ctx.save();
            ctx.globalAlpha = ik;
            ctx.fillStyle = trail;
            const r = cellW * (0.05 + (1 - ik) * 0.05) * (1 + rank * 0.08);
            for (let i = 0; i < 8; i++) {
              const a = (i / 8) * Math.PI * 2 + 0.4;
              ctx.fillRect(x + Math.cos(a) * r - 2, y + Math.sin(a) * r - 2, 5, 5);
            }
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(x - 3, y - 3, 6, 6);
            ctx.restore();
          };
          ctx.save();
          if (kind === "hacha" && icon === "escudo") {
            // Embestida de escudo: lo levanta al cargar y lo
            // estrella contra el enemigo con onda de choque.
            const ext = striking ? k : recover;
            const sx = hx + (windup * (1 - k) * -0.02 + ext * 0.17) * cellW;
            const sy = hy - windup * (1 - k) * cellH * 0.05;
            for (let gi = ghosts; gi >= 1; gi--) {
              drawItem(sx - gi * cellW * 0.035, sy, cellW * 0.16, -0.15 * ext, 0.16);
            }
            drawItem(sx, sy, cellW * 0.17, -0.15 * ext, 1);
            if (hitPhase < 0.22 && !reducedMotion) {
              ctx.globalAlpha = 0.7 * (1 - hitPhase / 0.22);
              ctx.strokeStyle = trail;
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.arc(sx + cellW * 0.09, sy, cellW * (0.06 + hitPhase * 0.5), -1.2, 1.2);
              ctx.stroke();
              ctx.globalAlpha = 1;
            }
            impactStar(sx + cellW * 0.10, sy);
          } else if (kind === "hacha") {
            // Tajo de hacha: levantada tras la cabeza al cargar,
            // barrido con estela de rareza y fantasmas al golpear.
            const baseA = -2.35 + windup * -0.35;
            const sweep = striking ? k : recover > 0 ? 1 : 0;
            const ang = baseA + sweep * 2.5;
            const radius = cellW * 0.19;
            if (striking || recover > 0.55) {
              ctx.strokeStyle = trail;
              ctx.lineWidth = Math.max(3, cellW * 0.026);
              ctx.globalAlpha = striking ? 0.85 : 0.4 * recover;
              ctx.beginPath();
              ctx.arc(hx, hy, radius, baseA + 0.5, ang + 0.5);
              ctx.stroke();
              ctx.strokeStyle = "#ffffff";
              ctx.lineWidth = Math.max(2, cellW * 0.012);
              ctx.beginPath();
              ctx.arc(hx, hy, radius * 0.92, baseA + 0.5, ang + 0.5);
              ctx.stroke();
              ctx.globalAlpha = 1;
            }
            for (let gi = ghosts; gi >= 1; gi--) {
              const ga = ang - gi * 0.32 * (striking ? 1 : 0);
              drawItem(
                hx + Math.cos(ga + 0.5) * radius, hy + Math.sin(ga + 0.5) * radius,
                cellW * 0.15, ga + 0.9, striking ? 0.20 : 0,
              );
            }
            const ax = hx + Math.cos(ang + 0.5) * radius;
            const ay = hy + Math.sin(ang + 0.5) * radius;
            drawItem(ax, ay, cellW * (0.15 + rank * 0.006), ang + 0.9, 1);
            sparkles(ax, ay, cellW * 0.09, 4);
            impactStar(hx + cellW * 0.20, hy + cellH * 0.06);
          } else if (kind === "magia") {
            // Cetro/amuleto en alto: el orbe crece al cargar y
            // sale como proyectil con estela en espiral que
            // estalla sobre el enemigo justo al impactar.
            const staffX = hx + cellW * 0.02;
            const staffY = hy - cellH * (0.10 + windup * 0.10);
            drawItem(staffX, staffY, cellW * 0.16, -0.25 - windup * 0.35 + k * 0.7, 1);
            const orbR = cellW * (0.026 + windup * 0.030) * (1 + rank * 0.07);
            if (!striking) {
              ctx.globalAlpha = 0.35 + 0.3 * windup;
              ctx.fillStyle = trail;
              ctx.beginPath();
              ctx.arc(staffX + cellW * 0.045, staffY - cellH * 0.07, orbR * 1.9, 0, Math.PI * 2);
              ctx.fill();
              ctx.globalAlpha = 1;
              ctx.fillStyle = "#e879f9";
              ctx.beginPath();
              ctx.arc(staffX + cellW * 0.045, staffY - cellH * 0.07, orbR, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = "#ffffff";
              ctx.fillRect(staffX + cellW * 0.045 - 2, staffY - cellH * 0.07 - 2, 4, 4);
              sparkles(staffX + cellW * 0.045, staffY - cellH * 0.07, cellW * 0.08, 5);
            } else {
              const sx0 = staffX + cellW * 0.045;
              const sy0 = staffY - cellH * 0.07;
              for (let i = 6; i >= 0; i--) {
                const tk = Math.max(0, k - i * 0.055);
                const px = sx0 + (ex - sx0) * tk;
                const py = sy0 + (ey - sy0) * tk -
                  Math.sin(tk * Math.PI) * cellH * 0.10 +
                  Math.sin(tk * 14 + orc.id) * cellH * 0.018 * (i > 0 ? 1 : 0);
                ctx.globalAlpha = i === 0 ? 1 : 0.75 - i * 0.11;
                ctx.fillStyle = i === 0 ? "#f0abfc" : i % 2 ? "#a855f7" : trail;
                ctx.beginPath();
                ctx.arc(px, py, cellW * (0.040 - i * 0.0045) * (1 + rank * 0.06), 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.globalAlpha = 1;
              ctx.fillStyle = "#ffffff";
              const px = sx0 + (ex - sx0) * k;
              const py = sy0 + (ey - sy0) * k - Math.sin(k * Math.PI) * cellH * 0.10;
              ctx.fillRect(px - 2, py - 2, 5, 5);
            }
            if (hitPhase < 0.20 && !reducedMotion) {
              ctx.globalAlpha = 0.8 * (1 - hitPhase / 0.20);
              ctx.strokeStyle = trail;
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.arc(ex, ey, cellW * (0.05 + hitPhase * 0.55), 0, Math.PI * 2);
              ctx.stroke();
              ctx.globalAlpha = 1;
            }
            impactStar(ex, ey);
          } else if (kind === "patada") {
            // Patada del orco (v0.583): la pierna del sprite se
            // recoge y se extiende; aquí solo va el arco de
            // viento siguiendo el pie, líneas de velocidad y la
            // bota equipada PEGADA a la punta del pie extendido.
            // Antes la bota volaba sola, despegada del cuerpo.
            const orcW = cellW * 0.205 * depthScale;
            const footX = bodyX + orcW * 0.44;
            const footY = feetY - guardBob - orcH * 0.45;
            const hipX = bodyX + orcW * 0.10;
            const hipY = feetY - guardBob - orcH * 0.29;
            if ((striking || hitPhase < 0.16) && !reducedMotion) {
              // Arco que barre la pierna desde la rodilla
              // recogida hasta la extensión completa.
              const sweep = striking ? k : 1;
              ctx.strokeStyle = trail;
              ctx.lineWidth = Math.max(2, cellW * 0.016);
              ctx.globalAlpha = 0.75;
              ctx.beginPath();
              ctx.arc(hipX, hipY, orcW * 0.42, -1.25, -1.25 + sweep * 0.85);
              ctx.stroke();
              ctx.strokeStyle = "#ffffff";
              ctx.lineWidth = Math.max(1.5, cellW * 0.009);
              ctx.beginPath();
              ctx.arc(hipX, hipY, orcW * 0.36, -1.25, -1.25 + sweep * 0.85);
              ctx.stroke();
              ctx.globalAlpha = 1;
              // Líneas de velocidad tras el pie.
              ctx.strokeStyle = trail;
              ctx.lineWidth = 2.5;
              ctx.globalAlpha = 0.7;
              for (let i = 0; i < 3; i++) {
                ctx.beginPath();
                ctx.moveTo(footX - cellW * 0.10, footY - 8 + i * 8);
                ctx.lineTo(footX - cellW * 0.035, footY - 8 + i * 8);
                ctx.stroke();
              }
              ctx.globalAlpha = 1;
            }
            // La bota equipada, en el pie, solo al extender y
            // al bajar (en guardia/carga se ve la del sprite).
            if (kickFrame === 2 || kickFrame === 3) {
              drawItem(
                kickFrame === 2 ? footX : footX - orcW * 0.04,
                kickFrame === 2 ? footY : footY + orcH * 0.20,
                cellW * (0.085 + rank * 0.004),
                kickFrame === 2 ? -0.45 : -0.2, 1,
              );
            }
            sparkles(footX, footY, cellW * 0.06, 4);
            impactStar(footX + cellW * 0.035, footY);
          } else if (kind === "grito" && icon === "tambor") {
            // Tambor de guerra: lo golpea al cargar y la onda
            // sónica sale en anillos con notas al impactar.
            const dx = bodyX + cellW * 0.11;
            const dy = feetY - orcH * 0.42 + Math.sin(t * 0.02 + orc.id) * 1.5;
            const beat = striking ? 1 - k : windup;
            drawItem(dx, dy, cellW * (0.17 + beat * 0.02), Math.sin(t * 0.015 + orc.id) * 0.12, 1);
            if ((striking || hitPhase < 0.3) && !reducedMotion) {
              const rk = striking ? k * 0.35 : 0.35 + hitPhase * 2.2;
              for (let i = 0; i < 3; i++) {
                const rr = Math.min(1, rk + i * 0.16);
                ctx.globalAlpha = 0.85 * (1 - rr);
                ctx.strokeStyle = i === 0 ? trail : "#5ce1ff";
                ctx.lineWidth = 3;
                ctx.beginPath();
                // v0.483: la onda viaja hasta la sala del enemigo.
                ctx.arc(dx + (ex - dx) * rr, dy + (ey - dy) * rr,
                  cellW * (0.06 + rr * 0.20), 0, Math.PI * 2);
                ctx.stroke();
              }
              ctx.globalAlpha = 1;
              ctx.fillStyle = trail;
              ctx.font = `${Math.max(10, Math.round(cellW * 0.07))}px "VT323", monospace`;
              ctx.fillText("♪", dx + (ex - dx) * Math.min(1, rk) + cellW * 0.04, dy + (ey - dy) * Math.min(1, rk) - cellH * 0.08);
            }
            sparkles(dx, dy, cellW * 0.09, 4);
          } else if (kind === "grito") {
            // Rugido con collar/manto: echa la cabeza atrás al
            // cargar (el collar brilla) y suelta anillos sónicos.
            const mx = bodyX + cellW * 0.075;
            const my = feetY - guardBob - orcH * 0.80;
            if (icon) {
              const glow = 0.55 + 0.45 * windup;
              ctx.globalAlpha = glow * 0.5;
              ctx.fillStyle = trail;
              ctx.beginPath();
              ctx.arc(bodyX + cellW * 0.03, feetY - orcH * 0.68, cellW * 0.075, 0, Math.PI * 2);
              ctx.fill();
              ctx.globalAlpha = 1;
              drawItem(bodyX + cellW * 0.03, feetY - orcH * 0.68, cellW * 0.11, Math.sin(t * 0.01 + orc.id) * 0.1, 0.95);
            }
            if ((striking || hitPhase < 0.3) && !reducedMotion) {
              const rk = striking ? k * 0.35 : 0.35 + hitPhase * 2.2;
              for (let i = 0; i < 3; i++) {
                const rr = Math.min(1, rk + i * 0.18);
                ctx.globalAlpha = 0.9 * (1 - rr);
                ctx.strokeStyle = i === 0 ? "#ffffff" : trail;
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(mx + (ex - mx) * rr, my + (ey - my) * rr,
                  cellW * (0.05 + rr * 0.18), 0, Math.PI * 2);
                ctx.stroke();
              }
              ctx.globalAlpha = 1;
            }
            sparkles(mx, my, cellW * 0.08, 4);
          } else if (icon === "colmillo") {
            // Zarpazo de colmillo: tres arcos paralelos con el
            // colmillo en la garra, cargado tras el hombro.
            const sweep = striking ? k : recover > 0 ? 1 : 0;
            const baseA = -2.1 - windup * 0.3;
            const ang = baseA + sweep * 2.2;
            const radius = cellW * 0.18;
            if (striking || recover > 0.55) {
              for (let i = 0; i < 3; i++) {
                ctx.strokeStyle = i === 1 ? "#ffffff" : trail;
                ctx.lineWidth = Math.max(2, cellW * 0.016);
                ctx.globalAlpha = striking ? 0.9 : 0.45 * recover;
                ctx.beginPath();
                ctx.arc(hx, hy, radius - i * cellW * 0.035, baseA + 0.5, ang + 0.5);
                ctx.stroke();
              }
              ctx.globalAlpha = 1;
            }
            drawItem(
              hx + Math.cos(ang + 0.5) * radius, hy + Math.sin(ang + 0.5) * radius,
              cellW * 0.13, ang + 1.1, 1,
            );
            sparkles(hx + cellW * 0.14, hy, cellW * 0.08, 4);
            impactStar(hx + cellW * 0.19, hy + cellH * 0.05);
          } else {
            // Puñetazos (con guantes si los lleva): puños que se
            // recogen al cargar y salen alternos con líneas de
            // velocidad; el guante se ve en cada puño.
            const ext = striking ? Math.sin(k * Math.PI * 0.8) : recover * 0.8;
            const alt = Math.floor(nowMs / 900 + orc.id) % 2 === 0 ? 1 : -1;
            for (const side of [1, -1]) {
              const lead = side === alt;
              const fx = hx + (lead ? ext * cellW * 0.15 - windup * (1 - k) * cellW * 0.03 : cellW * 0.015);
              const fy = hy + side * cellH * 0.055 - (lead ? ext * cellH * 0.02 : 0);
              if (lead && striking && !reducedMotion) {
                ctx.strokeStyle = trail;
                ctx.lineWidth = 2.5;
                ctx.globalAlpha = 0.75;
                for (let i = 0; i < 3; i++) {
                  ctx.beginPath();
                  ctx.moveTo(fx - cellW * 0.13, fy - 7 + i * 7);
                  ctx.lineTo(fx - cellW * 0.04, fy - 7 + i * 7);
                  ctx.stroke();
                }
                ctx.globalAlpha = 1;
              }
              if (icon === "guantes") {
                drawItem(fx, fy, cellW * (0.13 + (lead ? ext * 0.02 : 0)), side * 0.3, 1);
              } else {
                ctx.fillStyle = "#6fca3a";
                ctx.beginPath();
                ctx.arc(fx, fy, cellW * (0.042 + (lead ? ext * 0.012 : 0)), 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = "#b8f06e";
                ctx.beginPath();
                ctx.arc(fx - 2, fy - 2, cellW * 0.024, 0, Math.PI * 2);
                ctx.fill();
              }
            }
            sparkles(hx + cellW * 0.16, hy, cellW * 0.07, 3);
            impactStar(hx + cellW * 0.20, hy);
          }
          // Polvo en los pies al embestir.
          if (striking && !reducedMotion && q > 0) {
            ctx.fillStyle = "rgba(168,184,232,0.55)";
            for (let i = 0; i < 3; i++) {
              const dk = (k + i * 0.3) % 1;
              ctx.globalAlpha = 0.5 * (1 - dk);
              ctx.fillRect(
                bodyX - cellW * (0.06 + dk * 0.10), feetY - 3 - dk * cellH * 0.05,
                5, 4,
              );
            }
            ctx.globalAlpha = 1;
          }
          ctx.restore();
          ctx.globalAlpha = 1;
        }
        // Z flotantes al dormir: nunca bajo ataque (se levantan a
        // luchar), ni caído ni paciente.
        if ((room.type === "dormitorio" || orcSleeping(orc)) && !incidentHere && !lying) {
          for (let i = 0; i < 3; i++) {
            const cyc = ((t * 0.00035 + i / 3 + orc.id * 0.21) % 1 + 1) % 1;
            ctx.globalAlpha = 0.95 * (1 - cyc);
            ctx.fillStyle = "#ffffff";
            ctx.font = `${Math.round(cellW * (0.055 + cyc * 0.05))}px "Press Start 2P", monospace`;
            ctx.fillText(
              "Z",
              cx + cellW * 0.08 + cyc * cellW * 0.07,
              feetY - orcH * 0.92 - cyc * cellH * 0.22,
            );
          }
          ctx.globalAlpha = 1;
        }
        // Break: cartel sobre el orco (tocarlo lo manda a
        // trabajar otra vez, con bajada de felicidad).
        if (onBreak && !lying) {
          ctx.font = `${Math.max(7, Math.round(cellW * 0.042))}px "Press Start 2P", monospace`;
          ctx.textAlign = "center";
          ctx.lineWidth = 3;
          ctx.strokeStyle = "#0b0820";
          const label = tr(drawLang, "onBreakBadge");
          const ly = feetY - orcH - 8 + Math.sin(t * 0.004 + orc.id) * 2;
          ctx.strokeText(label, cx, ly);
          ctx.fillStyle = "#5ce1ff";
          ctx.fillText(label, cx, ly);
          ctx.textAlign = "left";
        }
        // Barra fina de progreso del ciclo de trabajo a los pies:
        // avanza según la velocidad del orco (habilidad, vida y
        // cansancio). En break no hay barra (v0.196).
        if (!lying && !incidentHere && !onBreak && orcArrived(orc) && room.type !== "almacen") {
          const bw = cellW * 0.18;
          const bx = cx - bw / 2;
          const by = feetY + 4;
          const frac = Math.max(0, Math.min(1, orc.workProgress ?? 0));
          ctx.fillStyle = "rgba(0,0,0,0.75)";
          ctx.fillRect(bx - 1, by - 1, bw + 2, 5);
          ctx.fillStyle = "#14213d";
          ctx.fillRect(bx, by, bw, 3);
          ctx.fillStyle = "#41a6f6";
          ctx.fillRect(bx, by, bw * frac, 3);
        }
        // Burbuja de charla con otro orco (frase corta, ~2,8 s).
        for (const fx of lite ? [] : chatByOrc?.get(orc.id) ?? []) {
          if (fx.orcId !== orc.id) continue;
          const age = Date.now() - fx.at;
          if (age < 0 || age > 2800) continue;
          // Diálogo de su sala con respuesta del compañero; las
          // burbujas de partidas anteriores caen al repertorio
          // general.
          const pair = fx.room
            ? CHAT_DIALOGUES[drawLang][fx.room]?.[fx.phrase % 4]
            : undefined;
          // v0.483: la orden del Mayordomo se dice tal cual.
          const text = fx.text
            ? engineText(drawLang, fx.text)
            : pair
              ? (fx.reply ? pair[1] : pair[0])
              : (CHAT_PHRASES[drawLang][fx.phrase % CHAT_PHRASES[drawLang].length] ?? "");
          if (!text) continue;
          const fontPx = fx.text
            ? Math.max(10, Math.round(cellW * 0.066))
            : Math.max(11, Math.round(cellW * 0.078));
          ctx.font = `${fontPx}px "VT323", monospace`;
          // Orden larga: se parte en dos líneas dentro de la celda.
          const maxTw = cellW * 0.94 - 12;
          const lines: string[] = [];
          let line = "";
          for (const word of text.split(" ")) {
            const next = line ? `${line} ${word}` : word;
            if (ctx.measureText(next).width > maxTw && line) {
              lines.push(line); line = word;
            } else line = next;
          }
          if (line) lines.push(line);
          const shown = lines.slice(0, 2);
          const tw = Math.max(...shown.map((l) => ctx.measureText(l).width));
          const bw = tw + 12;
          const bh = shown.length * (fontPx + 1) + 7;
          const bx = Math.max(cellX + 2, Math.min(cellX + cellW - bw - 2, cx - bw / 2));
          const by = Math.max(cellY + 2, feetY - orcH - bh - 10);
          ctx.globalAlpha = age < 150 ? age / 150 : age > 2400 ? 1 - (age - 2400) / 400 : 1;
          ctx.fillStyle = "#f4f4f4";
          ctx.fillRect(bx, by, bw, bh);
          ctx.strokeStyle = "#0b0820";
          ctx.lineWidth = 2;
          ctx.strokeRect(bx, by, bw, bh);
          ctx.beginPath();
          ctx.moveTo(cx - 4, by + bh);
          ctx.lineTo(cx + 4, by + bh);
          ctx.lineTo(cx, by + bh + 6);
          ctx.closePath();
          ctx.fillStyle = "#f4f4f4";
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#171233";
          ctx.textAlign = "center";
          shown.forEach((l, i) =>
            ctx.fillText(l, bx + bw / 2, by + (i + 1) * (fontPx + 1) + 1));
          ctx.textAlign = "left";
          ctx.globalAlpha = 1;
        }
        // Estados de ataques especiales: red blanca que inmoviliza,
        // estrellas de aturdido, tinte verde veneno / naranja quemadura.
        if ((orc.stunUntil ?? 0) > Date.now()) {
          if (orc.stunKind === "red") {
            ctx.strokeStyle = "rgba(244,244,244,0.9)";
            ctx.lineWidth = 2;
            for (let i = 0; i < 4; i++) {
              ctx.beginPath();
              ctx.moveTo(cx - cellW * 0.1, feetY - orcH + (orcH / 4) * i);
              ctx.lineTo(cx + cellW * 0.1, feetY - orcH + (orcH / 4) * (i + 1));
              ctx.stroke();
              ctx.beginPath();
              ctx.moveTo(cx + cellW * 0.1, feetY - orcH + (orcH / 4) * i);
              ctx.lineTo(cx - cellW * 0.1, feetY - orcH + (orcH / 4) * (i + 1));
              ctx.stroke();
            }
          } else {
            ctx.fillStyle = "#ffcd3b";
            for (let i = 0; i < 3; i++) {
              const a = t * 0.01 + (i * Math.PI * 2) / 3;
              ctx.fillRect(
                cx + Math.cos(a) * cellW * 0.09 - 2,
                feetY - orcH - 8 + Math.sin(a) * 3,
                4, 4,
              );
            }
          }
        }
        if ((orc.dotUntil ?? 0) > Date.now()) {
          ctx.globalAlpha = 0.28 + 0.14 * Math.sin(t * 0.02);
          ctx.fillStyle = orc.dotKind === "veneno" ? "#38b764" : "#f2760a";
          ctx.fillRect(cx - cellW * 0.1, feetY - orcH, cellW * 0.2, orcH);
          ctx.globalAlpha = 1;
        }
        // Barra de vida (orden del usuario 2026-12-21): visible
        // SIEMPRE que la vida no esté al 100%, también en la
        // enfermería, tras el combate y caminando herido. Solo
        // desaparece al llegar al 100%. Antes se ocultaba por
        // encima del 60% y parecía que ya estaba curado.
        if (incidentHere || lying || orc.health < orc.maxHealth - 0.01) {
          const bw = cellW * 0.2;
          const bx = cx - bw / 2;
          const by = feetY - orcH - (incidentHere ? 15 : 7);
          const frac = Math.max(0, Math.min(1, orc.health / orc.maxHealth));
          ctx.fillStyle = "#000000";
          ctx.fillRect(bx - 1, by - 1, bw + 2, 7);
          ctx.fillStyle = "#3a0d14";
          ctx.fillRect(bx, by, bw, 5);
          ctx.fillStyle = frac > 0.5 ? "#38b764" : frac > 0.25 ? "#f2b83b" : "#e03a2e";
          ctx.fillRect(bx, by, bw * frac, 5);
          if (incidentHere) {
            ctx.font = `${Math.max(7, Math.round(cellW * 0.04))}px "Press Start 2P", monospace`;
            ctx.textAlign = "center";
            ctx.lineWidth = 3;
            ctx.strokeStyle = "#0b0820";
            const hpLabel = `${Math.max(0, Math.ceil(orc.health))}/${orc.maxHealth}`;
            ctx.strokeText(hpLabel, cx, by - 3);
            ctx.fillStyle = "#ffffff";
            ctx.fillText(hpLabel, cx, by - 3);
            ctx.textAlign = "left";
          }
        }
        // Golpes del enemigo: destello y daño flotante rojo sobre el
        // orco golpeado.
        for (const fx of lite ? [] : enemyFxByOrc?.get(orc.id) ?? []) {
          if (fx.orcId !== orc.id) continue;
          const age = Date.now() - fx.at;
          if (age < 0 || age > 1300) continue;
          const k = age / 1300;
          if (age < 180) {
            ctx.globalAlpha = 0.4 * (1 - age / 180);
            ctx.fillStyle = "#e03a2e";
            ctx.fillRect(cx - cellW * 0.11, feetY - orcH, cellW * 0.22, orcH);
            ctx.globalAlpha = 1;
          }
          const fxY = feetY - orcH - 22 - k * cellH * 0.20;
          ctx.globalAlpha = k < 0.15 ? k / 0.15 : 1 - Math.max(0, k - 0.6) / 0.4;
          ctx.font = `${Math.max(10, Math.round(cellW * 0.075))}px "Press Start 2P", monospace`;
          ctx.textAlign = "center";
          ctx.lineWidth = 4;
          ctx.strokeStyle = "#0b0820";
          ctx.strokeText(`-${fx.dmg}`, cx, fxY);
          ctx.fillStyle = "#ff5a4e";
          ctx.fillText(`-${fx.dmg}`, cx, fxY);
          ctx.globalAlpha = 1;
          ctx.textAlign = "left";
        }
        // Flotante de mejora de entrenamiento/estudio: +N STAT
        // subiendo sobre el orco durante ~1,8 s.
        for (const fx of lite ? [] : trainFxByOrc?.get(orc.id) ?? []) {
          if (fx.orcId !== orc.id) continue;
          const age = Date.now() - fx.at;
          if (age < 0 || age > 1800) continue;
          const k = age / 1800;
          const STAT_COLOR: Record<string, string> = {
            FUE: "#ff9e3b", AGI: "#a7f070", EFI: "#ffcd75",
            INT: "#5ce1ff", CAR: "#e879f9", SUE: "#73eff7",
          };
          ctx.globalAlpha = k < 0.12 ? k / 0.12 : 1 - Math.max(0, k - 0.65) / 0.35;
          ctx.font = `${Math.max(10, Math.round(cellW * 0.07))}px "Press Start 2P", monospace`;
          ctx.textAlign = "center";
          ctx.lineWidth = 4;
          ctx.strokeStyle = "#0b0820";
          const label = `+${fx.amount} ${statCode(drawLang, fx.stat)}`;
          const fy = feetY - orcH - 12 - k * cellH * 0.30;
          ctx.strokeText(label, cx, fy);
          ctx.fillStyle = STAT_COLOR[fx.stat] ?? "#ffffff";
          ctx.fillText(label, cx, fy);
          ctx.globalAlpha = 1;
          ctx.textAlign = "left";
        }
        // Marco pulsante del orco en modo asignación.
        if (assigningId === orc.id) {
          ctx.strokeStyle = "#ffcd75";
          ctx.lineWidth = 3;
          const pad = 3 + Math.sin(t * 0.008) * 2;
          ctx.strokeRect(cx - cellW * 0.12 - pad, feetY - orcH - pad, cellW * 0.24 + pad * 2, orcH + pad * 2);
        }
      });

      // --- Vigías de patrulla (v0.268): caminan por pasillos y
      // escalera hasta la sala que revisan, buscan unos segundos
      // y vuelven a la estación. Pose de caminar con su arma.
      for (const orc of g.orcs) {
        if (orc.patrolCell == null || orc.room === null || orc.down) continue;
        const nowMs = Date.now();
        const from = cellXY(orc.room);
        const to = cellXY(orc.patrolCell);
        const fromX = from.x + cellW * 0.5;
        const fromY = from.y + cellH * 0.92;
        const toX = to.x + cellW * 0.5;
        const toY = to.y + cellH * 0.92;
        let k = 0;
        let searching = false;
        if (orc.patrolArriveAt != null && nowMs < orc.patrolArriveAt) {
          const span = Math.max(1, orc.patrolArriveAt - (orc.patrolStartAt ?? nowMs));
          k = Math.max(0, Math.min(1, 1 - (orc.patrolArriveAt - nowMs) / span));
        } else if (orc.patrolLeaveAt != null && nowMs < orc.patrolLeaveAt) {
          k = 1;
          searching = true;
        } else if (orc.patrolBackAt != null) {
          const span = Math.max(1, orc.patrolBackAt - (orc.patrolLeaveAt ?? nowMs));
          k = Math.max(0, Math.min(1, (orc.patrolBackAt - nowMs) / span));
        }
        // Ruta con escalera: sale a la derecha, baja/sube por el
        // pozo y entra en la sala revisada.
        const shaftX = W - 15;
        const seg = (a: number, b: number, u: number) => a + (b - a) * u;
        let px: number;
        let py: number;
        // v0.483: sala pegada en pantalla = paso directo.
        const patrolAdjacent =
          Math.abs((orc.room % cols) - (orc.patrolCell % cols)) +
          Math.abs(Math.floor(orc.room / cols) - Math.floor(orc.patrolCell / cols)) === 1;
        if (patrolAdjacent && k < 0.8) {
          px = seg(fromX, toX, k / 0.8); py = seg(fromY, toY, k / 0.8);
        } else if (k < 0.25) { px = seg(fromX, shaftX, k / 0.25); py = fromY; }
        else if (k < 0.55) { px = shaftX; py = seg(fromY, toY, (k - 0.25) / 0.3); }
        else if (k < 0.8) { px = seg(shaftX, toX, (k - 0.55) / 0.25); py = toY; }
        else { px = toX + Math.sin(t * 0.002 + orc.id) * cellW * 0.14; py = toY; }
        if (!inView(py - cellH)) continue;
        const frame = Math.floor(t / 150 + orc.id) % 4;
        const flip = k >= 0.55 && k < 0.8 ? toX > shaftX : searching
          ? Math.cos(t * 0.002 + orc.id) > 0
          : k < 0.25;
        drawOrcAt(
          orc.skin, orc.hair, ROOMS.torre.frame, searching ? 0 : frame,
          "torre", orc.id % 3, searching ? "work" : "walk", px, py, flip,
        );
        if (searching) {
          ctx.font = `${Math.max(10, Math.round(cellW * 0.07))}px "Press Start 2P", monospace`;
          ctx.textAlign = "center";
          ctx.lineWidth = 4;
          ctx.strokeStyle = "#0b0820";
          const label = "?";
          ctx.strokeText(label, px, py - cellH * 0.34);
          ctx.fillStyle = "#ffcd75";
          ctx.fillText(label, px, py - cellH * 0.34);
          ctx.textAlign = "left";
        }
      }

      // --- Guardería (v0.268): bebé orco mamífero en su cuna,
      // con su madre cerca cuidándolo tras el parto.
      if (g.nurseryBaby?.born) {
        const cell = g.cells.findIndex((r) => r?.type === "guarderia");
        if (cell >= 0) {
          const { x: cellX, y: cellY } = cellXY(cell);
          if (inView(cellY)) {
            const cx = cellX + cellW * 0.5;
            const baseY = cellY + cellH * 0.92;
            const cw = cellW * 0.34;
            const ch = cellH * 0.16;
            // Cuna de madera con barrotes.
            ctx.fillStyle = "#6b4423";
            ctx.fillRect(cx - cw / 2, baseY - ch, cw, ch * 0.72);
            ctx.fillStyle = "#8a5a2b";
            for (let i = 0; i <= 6; i++) {
              ctx.fillRect(cx - cw / 2 + (cw / 6) * i - 1.5, baseY - ch, 3, ch * 0.72);
            }
            ctx.fillStyle = "#4a2d12";
            ctx.fillRect(cx - cw / 2 - 3, baseY - ch - 3, cw + 6, 4);
            ctx.fillRect(cx - cw / 2 + 4, baseY - ch * 0.28, 4, ch * 0.28);
            ctx.fillRect(cx + cw / 2 - 8, baseY - ch * 0.28, 4, ch * 0.28);
            // Mantita y bebé asomando.
            ctx.fillStyle = "#ff8fb3";
            ctx.fillRect(cx - cw * 0.36, baseY - ch - 2, cw * 0.72, 5);
            const baby = g.nurseryBaby;
            drawOrcAt(
              baby.skin, baby.hair, "#ff8fb3", 0, null, 0, "rest",
              cx, baseY - ch + 4, false, 0.42,
            );
            ctx.font = `${Math.max(8, Math.round(cellW * 0.05))}px "Press Start 2P", monospace`;
            ctx.textAlign = "center";
            ctx.lineWidth = 3;
            ctx.strokeStyle = "#0b0820";
            const label = drawLang === "en" ? "BABY" : "BEBE";
            ctx.strokeText(label, cx, baseY - ch - cellH * 0.16);
            ctx.fillStyle = "#ffb3d9";
            ctx.fillText(label, cx, baseY - ch - cellH * 0.16);
            ctx.textAlign = "left";
          }
        }
      }

      // --- Enemigo del incidente: sprite propio, barra de vida con
      // cifras y números de daño flotantes por golpe.
      if (g.incident) {
        const inc = g.incident;
        const enemy = enemyOf(inc);
        const { x: cellX, y: cellY } = cellXY(inc.cell);
        // Llegada: entra caminando por la fila superior, baja/sube
        // por el pozo de escaleras de la derecha y camina hasta la
        // sala que va a atacar. Recién ahí empieza el combate.
        const arriving = inc.phase === "arriving";
        let ex = cellX + cellW * 0.80;
        let feet = cellY + cellH * 0.875;
        let enemyFlip = false;
        let enemyClimbing = false;
        let enemySquash = 0;
        let enemyLean = 0;
        if (arriving && inc.arriveStart && inc.arriveEnd) {
          const shaftX = W - 9;
          const entry = { x: cellW * 0.45, y: cellH * 0.875 };
          const target = { x: ex, y: feet };
          const points = Math.abs(target.y - entry.y) < 4
            ? [entry, target]
            : [entry, { x: shaftX, y: entry.y }, { x: shaftX, y: target.y }, target];
          const totalLen = points.reduce((acc, pt, i) =>
            i === 0 ? acc : acc + Math.hypot(pt.x - points[i - 1]!.x, pt.y - points[i - 1]!.y), 0);
          const k = Math.max(0, Math.min(1,
            (Date.now() - inc.arriveStart) / Math.max(1, inc.arriveEnd - inc.arriveStart)));
          let remain = k * totalLen;
          let pos = points[points.length - 1]!;
          for (let i = 1; i < points.length; i++) {
            const p0 = points[i - 1]!;
            const p1 = points[i]!;
            const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
            if (remain <= len) {
              const kk = len > 0 ? remain / len : 1;
              pos = { x: p0.x + (p1.x - p0.x) * kk, y: p0.y + (p1.y - p0.y) * kk };
              enemyFlip = p1.x > p0.x + 1;
              enemyClimbing = Math.abs(p1.y - p0.y) > Math.abs(p1.x - p0.x);
              break;
            }
            remain -= len;
          }
          ex = pos.x;
          feet = pos.y + (enemyClimbing ? Math.sin(t * 0.02) * 1.5 : 0);
        } else if (!arriving && inc.moveFromCell != null &&
            inc.moveStartAt != null && inc.moveEndAt != null &&
            Date.now() < inc.moveEndAt) {
          // v0.483: el JEFE camina de una sala atacada a otra.
          const from = cellXY(inc.moveFromCell);
          const k = Math.max(0, Math.min(1,
            (Date.now() - inc.moveStartAt) /
              Math.max(1, inc.moveEndAt - inc.moveStartAt)));
          ex = from.x + cellW * 0.80 + (ex - (from.x + cellW * 0.80)) * k;
          feet = from.y + cellH * 0.875 + (feet - (from.y + cellH * 0.875)) * k;
          enemyFlip = ex > from.x + cellW * 0.80;
        } else if (!arriving) {
          // v0.430: mismo lenguaje que los orcos — se echa atrás
          // y se agacha cargando el golpe (anticipación legible),
          // embiste de golpe y se recupera. Anclado a su último
          // impacto real (enemyFx/roomFx, cada ~1,2 s).
          const lastEnemyHit = Math.max(
            0,
            ...(g.enemyFx ?? []).map((fx) => fx.at),
            ...(g.roomFx ?? []).map((fx) => fx.at),
          ) || null;
          const phase = strikePhase(Date.now(), lastEnemyHit, 1200, 7);
          const eWindup = smooth01((phase - 0.62) / 0.26);
          const eStrike = smooth01((phase - 0.88) / 0.12);
          const eRecover = phase < 0.28 ? 1 - smooth01(phase / 0.28) : 0;
          ex += (eWindup * (1 - eStrike) * 0.030 -
            (eStrike + eRecover) * 0.055) * cellW;
          enemySquash = reducedMotion
            ? 0
            : eWindup * (1 - eStrike) * 0.10 - (eStrike + eRecover) * 0.05;
          enemyLean = reducedMotion
            ? 0
            : eWindup * (1 - eStrike) * 0.08 - (eStrike + eRecover) * 0.10;
        }
        if (inView(feet - cellH)) {
          const frame = Math.floor(t / (arriving ? 62 : 190)) % 4; // v0.289: patas a la velocidad de la llegada
          const eLevel = enemyLevelOf(inc);
          // Nivel 2 más grande; JEFE mucho más grande.
          const levelScale = eLevel === 3 ? 1.38 : eLevel === 2 ? 1.18 : 1;
          const ew = cellW * (enemy === "troll" || enemy === "babosa" ? 0.42 : enemy === "murcielago" || enemy === "escorpion" ? 0.40 : 0.35) * levelScale;
          const eh = (ew * 56) / 64;
          const hover = enemy === "murcielago" || enemy === "espectro" ? Math.sin(t * 0.008) * cellH * 0.05 + cellH * 0.10 : 0;
          // Sombra y resplandor de peligro.
          ctx.globalAlpha = 0.45;
          ctx.fillStyle = "#000000";
          ctx.beginPath();
          ctx.ellipse(ex, feet + 2, ew * 0.36, eh * 0.06, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 0.16 + 0.08 * Math.sin(t * 0.01);
          ctx.fillStyle = "#e03a2e";
          ctx.beginPath();
          ctx.arc(ex, feet - eh * 0.5 - hover, ew * 0.62, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
          // JEFE: aura dorada pulsante y salas vecinas marcadas en
          // rojo (su área las está dañando).
          if (eLevel === 3 && !arriving) {
            const pulse = 0.5 + 0.5 * Math.sin(t * 0.012);
            ctx.strokeStyle = `rgba(255,205,59,${0.55 + 0.35 * pulse})`;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(ex, feet - eh * 0.5 - hover, ew * (0.66 + 0.05 * pulse), 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = `rgba(224,58,46,${0.5 + 0.4 * pulse})`;
            ctx.lineWidth = 3;
            for (const cell of incidentCells(g, inc)) {
              if (!g.cells[cell] || g.cells[cell]?.ruined) continue;
              const { x: nx, y: ny } = cellXY(cell);
              ctx.strokeRect(nx + 3, ny + 3, cellW - 6, cellH - 6);
            }
          }
          // Destello blanco al recibir golpes recientes.
          const recentHit = (g.combatFx ?? []).some(
            (fx) => Date.now() - fx.at < 160,
          );
          if (arriving && !reducedMotion) {
            // Estelas de velocidad y polvo: se nota que corre.
            ctx.globalAlpha = 0.35;
            ctx.strokeStyle = "#a8b8e8";
            ctx.lineWidth = 2;
            for (let i = 0; i < 3; i++) {
              const ly = feet - eh * (0.25 + i * 0.25);
              const off = ((t * 0.35 + i * 17) % 26);
              ctx.beginPath();
              ctx.moveTo(ex + (enemyFlip ? -ew * 0.4 - off : ew * 0.4 + off), ly);
              ctx.lineTo(ex + (enemyFlip ? -ew * 0.4 - off - 16 : ew * 0.4 + off + 16), ly);
              ctx.stroke();
            }
            ctx.globalAlpha = 1;
          }
          const img = enemySpriteCanvas(enemy, frame, eLevel);
          if (recentHit && !arriving) ctx.filter = "brightness(1.9) saturate(0.4)";
          // v0.430: retroceso al recibir golpes — empujón hacia
          // atrás con squash que decae en ~0,28 s, además de la
          // anticipación/embestida de su propio ataque.
          const lastTakenAt = Math.max(
            0, ...(g.combatFx ?? []).map((fx) => fx.at),
          );
          const takenAge = lastTakenAt ? Date.now() - lastTakenAt : Infinity;
          const recoil = !arriving && !reducedMotion && takenAge < 280
            ? (1 - takenAge / 280) ** 2
            : 0;
          ctx.save();
          ctx.translate(ex + recoil * cellW * 0.030, feet - hover);
          ctx.rotate(enemyLean + recoil * 0.10);
          ctx.scale(
            (enemyFlip ? -1 : 1) * (1 + (enemySquash + recoil * 0.07) * 0.45),
            1 - enemySquash - recoil * 0.07,
          );
          ctx.drawImage(img, -ew / 2, -eh, ew, eh);
          ctx.restore();
          ctx.filter = "none";
          // v0.420 (pixelfx): estallido de golpe por cada impacto
          // de los defensores (uno por golpe, paleta roja).
          if (!arriving && !drawPaused && q > 0) {
            for (const cfx of g.combatFx ?? []) {
              const key = `${cfx.at}-${cfx.orcId}`;
              if (!hitFxRef.current.has(key) && Date.now() - cfx.at < 300) {
                hitFxRef.current.set(key, createPixelfx("hit", cfx.at % 100000));
              }
            }
            for (const [key, hfx] of hitFxRef.current) {
              if (hfx.done()) { hitFxRef.current.delete(key); continue; }
              hfx.update(fxDt);
              hfx.draw(ctx, ex, feet - hover, cellW * 0.62);
            }
          }
          // Ataque especial reciente: estallido de color del tipo
          // y nombre flotante sobre el enemigo.
          const attackAge = inc.lastAttackAt ? Date.now() - inc.lastAttackAt : Infinity;
          if (!arriving && attackAge < 900) {
            const k = attackAge / 900;
            const burstColor: Record<string, string> = {
              incendio: "#f2760a", aranas: "#a7f070", rata: "#e88bb0",
              goblin: "#ffcd3b", saqueador: "#a7f070", murcielago: "#c084fc", troll: "#5ce1ff",
              escorpion: "#5ce1ff", babosa: "#a7f070", espectro: "#a5f3fc",
            };
            ctx.globalAlpha = 0.55 * (1 - k);
            ctx.strokeStyle = burstColor[enemy] ?? "#ffffff";
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(ex, feet - eh * 0.5 - hover, ew * (0.35 + k * 0.55), 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 1;
            ctx.font = `${Math.max(8, Math.round(cellW * 0.05))}px "Press Start 2P", monospace`;
            ctx.textAlign = "center";
            ctx.lineWidth = 4;
            ctx.strokeStyle = "#0b0820";
            const atkLabel = enemyAttackName(drawLang, enemy, eLevel).toUpperCase() + "!";
            ctx.strokeText(atkLabel, ex, feet - eh - hover - 26 - k * 14);
            ctx.fillStyle = "#ffcd3b";
            ctx.fillText(atkLabel, ex, feet - eh - hover - 26 - k * 14);
            ctx.textAlign = "left";
          }
          if (arriving) {
            // Entrada del JEFE: anillo dorado expansivo y aviso.
            if (eLevel === 3) {
              const pulse = 0.5 + 0.5 * Math.sin(t * 0.016);
              ctx.strokeStyle = `rgba(255,205,59,${0.5 + 0.4 * pulse})`;
              ctx.lineWidth = 4;
              ctx.beginPath();
              ctx.ellipse(ex, feet + 2, ew * (0.5 + 0.18 * pulse), eh * 0.14, 0, 0, Math.PI * 2);
              ctx.stroke();
              ctx.font = `${Math.max(9, Math.round(cellW * 0.055))}px "Press Start 2P", monospace`;
              ctx.textAlign = "center";
              ctx.lineWidth = 4;
              ctx.strokeStyle = "#0b0820";
              const bossLabel = drawLang === "es" ? "¡JEFE!" : "BOSS!";
              ctx.strokeText(bossLabel, ex, feet - eh - hover - 30);
              ctx.fillStyle = "#ffcd3b";
              ctx.fillText(bossLabel, ex, feet - eh - hover - 30);
              ctx.textAlign = "left";
            }
            // Aviso de llegada sobre el enemigo en camino.
            const bounce = Math.abs(Math.sin(t * 0.008)) * cellH * 0.04;
            ctx.font = `${Math.max(12, Math.round(cellW * 0.09))}px "Press Start 2P", monospace`;
            ctx.textAlign = "center";
            ctx.lineWidth = 4;
            ctx.strokeStyle = "#0b0820";
            ctx.strokeText("!", ex, feet - eh - hover - 20 - bounce);
            ctx.fillStyle = "#ffcd3b";
            ctx.fillText("!", ex, feet - eh - hover - 20 - bounce);
            ctx.textAlign = "left";
          }
          // Nombre + barra de vida con cifras.
          const bw = cellW * (eLevel === 3 ? 0.64 : eLevel === 2 ? 0.54 : 0.46);
          const bx = Math.min(W - bw - 3, Math.max(3, ex - bw / 2));
          const by = Math.max(24, feet - eh - hover - 16);
          ctx.textAlign = "center";
          ctx.fillStyle = "#000000";
          ctx.fillRect(bx - 2, by - 2, bw + 4, 13);
          ctx.fillStyle = "#3a0d14";
          ctx.fillRect(bx, by, bw, 9);
          const frac = Math.max(0, Math.min(1, inc.hp / Math.max(1, inc.maxHp)));
          ctx.fillStyle = frac > 0.5 ? "#e03a2e" : frac > 0.25 ? "#f2760a" : "#ffcd3b";
          ctx.fillRect(bx, by, bw * frac, 9);
          ctx.fillStyle = "rgba(255,255,255,0.35)";
          ctx.fillRect(bx, by, bw * frac, 3);
          ctx.font = `${Math.max(7, Math.round(cellW * 0.04))}px "Press Start 2P", monospace`;
          ctx.fillStyle = "#ffffff";
          ctx.fillText(
            `${eLevel === 3 ? (drawLang === "es" ? "NV3 JEFE " : "LV3 BOSS ") : eLevel === 2 ? (drawLang === "es" ? "NV2 " : "LV2 ") : ""}${Math.max(0, Math.ceil(inc.hp))}/${inc.maxHp}`,
            bx + bw / 2, by + 8,
          );
          ctx.textAlign = "left";
          // v0.290 (orden del usuario): sin cuenta regresiva
          // mientras el enemigo camina; la cuenta de combate
          // (en la banda) arranca con su primer ataque.
          // Daño flotante por golpe, color según el arma.
          const KIND_COLOR: Record<string, string> = {
            hacha: "#fff3b0", magia: "#e879f9", patada: "#ff9e3b",
            grito: "#5ce1ff", puno: "#ffffff",
          };
          const nowMs = Date.now();
          for (const fx of g.combatFx ?? []) {
            const age = nowMs - fx.at;
            if (age < 0 || age > 1300) continue;
            const k = age / 1300;
            const off = ((fx.orcId * 37) % 5 - 2) * cellW * 0.055;
            const fxX = ex + off + Math.sin(k * Math.PI) * cellW * 0.02;
            const fxY = feet - eh - hover - 4 - k * cellH * 0.22;
            ctx.globalAlpha = k < 0.08 ? k / 0.08 : 1 - Math.max(0, k - 0.6) / 0.4;
            // v0.430: el número salta grande al impactar y se
            // asienta (pop), en vez de aparecer a tamaño fijo.
            const pop = reducedMotion ? 1 : 1 + 0.55 * Math.exp(-age / 110);
            ctx.font = `${Math.max(10, Math.round(cellW * 0.075 * pop))}px "Press Start 2P", monospace`;
            ctx.textAlign = "center";
            ctx.lineWidth = 4;
            ctx.strokeStyle = "#0b0820";
            ctx.strokeText(`-${fx.dmg}`, fxX, fxY);
            ctx.fillStyle = KIND_COLOR[fx.kind] ?? "#ffffff";
            ctx.fillText(`-${fx.dmg}`, fxX, fxY);
          }
          ctx.globalAlpha = 1;
          ctx.textAlign = "left";
          // Vida de la sala: visible mientras el enemigo la golpea
          // (sin defensores dentro). Con defensores, golpea orcos.
          const roomHere = g.cells[inc.cell];
          const defendersInside = (orcsByCell.get(inc.cell) ?? []).some(
            (o) => !o.down && !o.medical && !orcSleeping(o) &&
              !orcMothering(o) && o.health > 0 && orcArrived(o),
          );
          if (!arriving && roomHere && !defendersInside) {
            const maxHp = roomMaxHp(roomHere.level);
            const hp = Math.max(0, roomHere.hp ?? maxHp);
            const rbw = cellW * 0.62;
            const rbx = cellX + (cellW - rbw) / 2;
            const rby = cellY + cellH * 0.16;
            ctx.textAlign = "center";
            ctx.font = `${Math.max(7, Math.round(cellW * 0.04))}px "Press Start 2P", monospace`;
            ctx.lineWidth = 4;
            ctx.strokeStyle = "#0b0820";
            const hpLabel = `${roomShort(drawLang, roomHere.type)} ${Math.ceil(hp)}/${maxHp}`;
            ctx.strokeText(hpLabel, cellX + cellW / 2, rby - 4);
            ctx.fillStyle = "#ff8fa3";
            ctx.fillText(hpLabel, cellX + cellW / 2, rby - 4);
            ctx.fillStyle = "#000000";
            ctx.fillRect(rbx - 2, rby - 2, rbw + 4, 13);
            ctx.fillStyle = "#3a0d14";
            ctx.fillRect(rbx, rby, rbw, 9);
            const rfrac = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
            ctx.fillStyle = rfrac > 0.5 ? "#e04a4a" : rfrac > 0.25 ? "#f2760a" : "#ffcd3b";
            ctx.fillRect(rbx, rby, rbw * rfrac, 9);
            ctx.fillStyle = "rgba(255,255,255,0.35)";
            ctx.fillRect(rbx, rby, rbw * rfrac, 3);
            ctx.textAlign = "left";
            // Daño flotante sobre la sala en cada golpe.
            for (const fx of g.roomFx ?? []) {
              if (!attackedSet.has(fx.cell)) continue;
              const age = nowMs - fx.at;
              if (age < 0 || age > 1300) continue;
              const k = age / 1300;
              const off = ((fx.id * 37) % 5 - 2) * cellW * 0.06;
              ctx.globalAlpha = k < 0.15 ? k / 0.15 : 1 - Math.max(0, k - 0.6) / 0.4;
              ctx.font = `${Math.max(10, Math.round(cellW * 0.075))}px "Press Start 2P", monospace`;
              ctx.textAlign = "center";
              ctx.lineWidth = 4;
              ctx.strokeStyle = "#0b0820";
              const fxXY = cellXY(fx.cell);
              const fxY = fxXY.y + cellH * 0.34 - k * cellH * 0.2;
              ctx.strokeText(`-${fx.dmg}`, fxXY.x + cellW / 2 + off, fxY);
              ctx.fillStyle = "#ff6b7a";
              ctx.fillText(`-${fx.dmg}`, fxXY.x + cellW / 2 + off, fxY);
            }
            ctx.globalAlpha = 1;
            ctx.textAlign = "left";
          }
        }
      }

      // --- Orcos caminando: puesto -> escalera -> puesto
      const shaftX = W - 9;
      for (const wk of walkerList) {
        if (!walkerStartRef.current.has(wk.id)) {
          walkerStartRef.current.set(wk.id, t);
          walkerDoneRef.current.delete(wk.id);
        }
        const start = walkerStartRef.current.get(wk.id) ?? t;
        const from = wk.fromCell !== null
          ? {
              x: cellXY(wk.fromCell).x + postFrac(wk.fromIndex).x * cellW,
              y: cellXY(wk.fromCell).y + postFrac(wk.fromIndex).feet * cellH,
            }
          : null;
        const to = wk.toCell !== null
          ? {
              x: cellXY(wk.toCell).x + postFrac(wk.toIndex).x * cellW,
              y: cellXY(wk.toCell).y + postFrac(wk.toIndex).feet * cellH,
            }
          : null;
        const entry = { x: 14, y: (to ?? from)?.y ?? 0 };
        const a = from ?? entry;
        const b = to ?? entry;
        const sameRow = Math.abs(a.y - b.y) < 4;
        // v0.483: destino pegado en pantalla (al lado o justo
        // encima/debajo) = paso directo, sin toda la escalera.
        const adjacent = wk.fromCell !== null && wk.toCell !== null &&
          Math.abs((wk.fromCell % cols) - (wk.toCell % cols)) +
          Math.abs(Math.floor(wk.fromCell / cols) -
            Math.floor(wk.toCell / cols)) === 1;
        const points = sameRow || adjacent
          ? [a, b]
          : [a, { x: shaftX, y: a.y }, { x: shaftX, y: b.y }, b];
        // Longitudes y velocidad constante (sin deslizamiento).
        const speedH = cellW * 0.95 * (wk.speed ?? 1);
        const speedV = cellH * 1.25 * (wk.speed ?? 1);
        const segs: { p0: typeof a; p1: typeof a; len: number; dur: number; vertical: boolean }[] = [];
        let totalDur = 0;
        for (let i = 0; i < points.length - 1; i++) {
          const p0 = points[i]!;
          const p1 = points[i + 1]!;
          const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
          const vertical = Math.abs(p1.y - p0.y) > Math.abs(p1.x - p0.x);
          const dur = (len / (vertical ? speedV : speedH)) * 1000;
          segs.push({ p0, p1, len, dur, vertical });
          totalDur += dur;
        }
        const elapsed = reducedMotion ? totalDur : t - start;
        if (elapsed >= totalDur) {
          if (!walkerDoneRef.current.has(wk.id)) {
            walkerDoneRef.current.add(wk.id);
            walkerStartRef.current.delete(wk.id);
            callbacksRef.current.onWalkDone(wk.id);
          }
          continue;
        }
        let remain = elapsed;
        let pos = a;
        let flip = false;
        let climbing = false;
        let travelled = 0;
        for (const seg of segs) {
          if (remain <= seg.dur) {
            const k = seg.dur > 0 ? remain / seg.dur : 1;
            pos = {
              x: seg.p0.x + (seg.p1.x - seg.p0.x) * k,
              y: seg.p0.y + (seg.p1.y - seg.p0.y) * k,
            };
            flip = seg.p1.x < seg.p0.x - 1;
            climbing = seg.vertical;
            travelled += seg.len * k;
            break;
          }
          remain -= seg.dur;
          travelled += seg.len;
          pos = seg.p1;
        }
        if (!inView(pos.y - cellH)) continue;
        const toRoom = wk.toCell !== null ? g.cells[wk.toCell] : null;
        const walkFrame = Math.floor(travelled / (cellW * 0.09)) % 4;
        drawOrcAt(
          wk.skin, wk.hair, wk.shirt, walkFrame,
          toRoom?.type ?? null, wk.id, "walk",
          pos.x, pos.y + (climbing ? Math.sin(t * 0.02) * 1.5 : 0), flip,
        );
      }

      // --- Polvo al construir / mejorar; escombros al demoler.
      // En pausa el bucle duerme tras un frame: sin FX, o el destello
      // quedaría congelado sobre la celda.
      for (const burst of drawPaused ? [] : burstList) {
        if (!burstSeenRef.current.has(burst.id)) {
          burstSeenRef.current.add(burst.id);
          burstFxRef.current.push({ cell: burst.cell, kind: burst.kind, start: t, seed: burst.id, fx: createPixelfx(burst.kind, burst.id) });
          // Demoler sacude más que construir/mejorar.
          const kick = burst.kind === "demolish" ? 0.55 : 0.3;
          traumaRef.current = {
            value: Math.min(1, traumaRef.current.value + kick),
            at: t,
          };
        }
      }
      burstFxRef.current = burstFxRef.current.filter((fx) => t - fx.start < 1400 && !fx.fx.done());
      for (const fx of drawPaused ? [] : burstFxRef.current) {
        const k = Math.min(1, (t - fx.start) / 1100);
        const { x: cellX, y: cellY } = cellXY(fx.cell);
        const demolish = fx.kind === "demolish";
        const count = q === 0 ? 14 : 30;
        for (let i = 0; i < count; i++) {
          const rnd = Math.sin(fx.seed * 91.7 + i * 47.3) * 0.5 + 0.5;
          const rnd2 = Math.sin(fx.seed * 57.1 + i * 89.9) * 0.5 + 0.5;
          const px = cellX + (0.08 + rnd * 0.84) * cellW + (rnd2 - 0.5) * k * cellW * 0.2;
          // Construir/mejorar: el polvo sube. Demoler: los escombros
          // caen desde arriba y se acumulan abajo.
          const py = demolish
            ? cellY + cellH * (0.08 + rnd2 * 0.3 + k * k * (0.55 + rnd * 0.25))
            : cellY + cellH * (0.86 - k * (0.25 + rnd2 * 0.45));
          const pr = cellW * (0.015 + k * 0.045) * (0.6 + rnd);
          ctx.globalAlpha = 0.55 * (1 - k);
          ctx.fillStyle = demolish
            ? (i % 3 === 0 ? "#8a7a5c" : i % 3 === 1 ? "#566c9e" : "#a89880")
            : fx.kind === "upgrade" ? "#ffcd75" : "#c9ae74";
          if (demolish) {
            // Cascotes cuadrados pixelados, no círculos suaves.
            const side = Math.max(2, pr * 1.6);
            ctx.fillRect(px - side / 2, py - side / 2, side, side);
          } else {
            ctx.beginPath();
            ctx.arc(px, py, pr, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        // Destello de aparición (fuerte al principio, se apaga rápido);
        // al demoler es un velo de polvo grisáceo.
        ctx.globalAlpha = (demolish ? 0.35 : 0.45) * Math.max(0, 1 - k * 2.2);
        ctx.fillStyle = demolish ? "#b8a888" : "#fff3b0";
        ctx.fillRect(cellX, cellY, cellW, cellH);
        // Onda de polvo: anillo pixelado que se expande desde el centro
        // de la celda hasta cubrirla, en pasos duros (sin suavizado).
        const ringK = Math.min(1, k * 1.6);
        const inset = (1 - ringK) * 0.46;
        ctx.globalAlpha = 0.75 * (1 - ringK);
        ctx.strokeStyle = demolish ? "#c9b896" : fx.kind === "upgrade" ? "#ffcd75" : "#e8d9b0";
        ctx.lineWidth = Math.max(3, cellW * 0.03);
        ctx.strokeRect(
          cellX + inset * cellW, cellY + inset * cellH,
          cellW * (1 - inset * 2), cellH * (1 - inset * 2),
        );
        ctx.globalAlpha = 1;
        // v0.420 (pixelfx): estallido collect-burst recoloreado
        // (dorado construir, violeta/oro mejorar, polvo demoler).
        fx.fx.update(fxDt);
        fx.fx.draw(ctx, cellX + cellW * 0.5, cellY + cellH * 0.92, cellW * 1.05);
      }

      // v0.420 (pixelfx): estallidos ambientales (curación).
      ambientFxRef.current = ambientFxRef.current.filter((a) => !a.fx.done());
      for (const a of drawPaused ? [] : ambientFxRef.current) {
        const { x: ax, y: ay } = cellXY(a.cell);
        if (!inView(ay)) continue;
        a.fx.update(fxDt);
        a.fx.draw(ctx, ax + cellW * 0.5, ay + cellH * 0.88, cellW * 0.85);
      }

      // --- Primer plano (profundidad): estalactitas oscuras y cadenas
      // colgando por delante de cada fila, con balanceo lento.
      // En lite (deslizando) se salta entero.
      const rowCount = lite ? 0 : rows;
      for (let row = Math.max(0, Math.floor(visTop / cellH)); row < Math.min(rowCount, Math.ceil(visBot / cellH)); row++) {
        const topY = row * cellH;
        if (!inView(topY)) continue;
        // Solo sobre celdas de roca: las salas construidas (también en
        // las filas inferiores) mantienen su marco completo y su placa
        // sin estalactitas ni cadenas tapándolas.
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = "#0d0a24";
        for (let colI = 0; colI < cols; colI++) {
          const cellI = row * cols + colI;
          if (cellI >= visibleCells || g.cells[cellI]) continue;
          for (let i = 0; i < 3; i++) {
            const seedX = ((i * 197.3 + row * 89.7 + colI * 61.7) % 100) / 100;
            const px = colI * cellW + seedX * cellW;
            const len = cellH * (0.10 + ((i * 37 + row * 13 + colI * 7) % 10) / 10 * 0.16);
            const wdt = cellW * 0.09;
            ctx.beginPath();
            ctx.moveTo(px - wdt / 2, topY);
            ctx.lineTo(px + wdt / 2, topY);
            ctx.lineTo(px, topY + len);
            ctx.closePath();
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
        // Cadena con gancho balanceándose, sobre la primera roca de la fila.
        const rockCol = Array.from({ length: cols }, (_, cI) => cI)
          .find((cI) => row * cols + cI < visibleCells && !g.cells[row * cols + cI]);
        if (rockCol === undefined) continue;
        // Cadena de hierro pixel art (v0.531): placa remachada,
        // eslabones gruesos alternos y gancho, balanceándose
        // desde la placa en vez de deslizarse de lado.
        const chainX = (rockCol + 0.72) * cellW;
        const cu = Math.max(0.85, Math.min(1.5, cellW * 0.0095));
        drawIronChain(
          ctx, chainX, topY, 4, cu,
          Math.sin(t * 0.0011 + row * 2) * 0.055, row,
        );
      }
      // Excavaciones (v0.242): barra de progreso y pico sobre
      // la celda que se está picando, con el % y la sala que
      // saldrá. Los orcos excavando se dibujan picando (mina).
      for (const job of g.digs ?? []) {
        const { x: cellX, y: cellY } = cellXY(job.cell);
        if (!inView(cellY)) continue;
        const frac = Math.max(0, Math.min(1, job.progress / Math.max(1, job.total)));
        const bw = cellW * 0.72;
        const bx = cellX + (cellW - bw) / 2;
        const by = cellY + cellH * 0.10;
        ctx.fillStyle = "rgba(0,0,0,0.78)";
        ctx.fillRect(bx - 2, by - 2, bw + 4, 12);
        ctx.fillStyle = "#14213d";
        ctx.fillRect(bx, by, bw, 8);
        ctx.fillStyle = "#f2b83b";
        ctx.fillRect(bx, by, bw * frac, 8);
        const pickBounce = Math.abs(Math.sin(t * 0.012 + job.cell)) * 4;
        const pis = Math.min(34, cellW * 0.16);
        ctx.drawImage(iconCanvas("pico"), cellX + cellW / 2 - pis / 2, by + 12 - pickBounce, pis, pis);
        ctx.font = `${Math.max(8, Math.round(cellW * 0.05))}px "Press Start 2P", monospace`;
        ctx.textAlign = "center";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#0b0820";
        const label = `${roomShort(drawLang, job.type)} ${Math.floor(frac * 100)}%`;
        ctx.strokeText(label, cellX + cellW / 2, by + 24 + pis);
        ctx.fillStyle = "#ffcd75";
        ctx.fillText(label, cellX + cellW / 2, by + 24 + pis);
        ctx.textAlign = "left";
        // Polvo de roca cayendo mientras pican.
        for (let i = 0; i < 5; i++) {
          const cyc = ((t * 0.0011 + i / 5 + job.cell * 0.13) % 1 + 1) % 1;
          ctx.globalAlpha = 0.7 * (1 - cyc);
          ctx.fillStyle = "#c8b8a8";
          ctx.fillRect(
            cellX + cellW * (0.2 + ((i * 37 + job.cell * 11) % 60) / 100),
            cellY + cellH * (0.35 + cyc * 0.45), 3, 3,
          );
        }
        ctx.globalAlpha = 1;
      }
      // Romper el piso a pico (v0.398): las 9 celdas de la losa
      // se agrietan y sueltan polvo según el progreso, con barra
      // y % sobre la primera; los orcos se dibujan picando en
      // sus celdas (mina) repartidos por el piso.
      if (g.floorBreak) {
        const job = g.floorBreak;
        const frac = Math.max(0, Math.min(1, job.progress / Math.max(1, job.total)));
        for (let offset = 0; offset < FLOOR_CELLS; offset++) {
          const cell = job.floor * FLOOR_CELLS + offset;
          if (cell >= visibleCells || g.cells[cell]) continue;
          const { x: cellX, y: cellY } = cellXY(cell);
          if (!inView(cellY)) continue;
          // Grietas que crecen con el progreso (deterministas).
          const cracks = 1 + Math.floor(frac * 4);
          ctx.strokeStyle = "rgba(5,4,24,0.85)";
          ctx.lineWidth = 2;
          for (let i = 0; i < cracks; i++) {
            const gx = cellX + cellW * (0.16 + ((cell * 31 + i * 23) % 68) / 100);
            const gy = cellY + cellH * (0.14 + ((cell * 17 + i * 29) % 30) / 100);
            const len = cellH * (0.18 + frac * 0.42);
            ctx.beginPath();
            ctx.moveTo(gx, gy);
            ctx.lineTo(gx + cellW * 0.05, gy + len * 0.4);
            ctx.lineTo(gx - cellW * 0.04, gy + len * 0.75);
            ctx.lineTo(gx + cellW * 0.03, gy + len);
            ctx.stroke();
            ctx.strokeStyle = "rgba(201,217,230,0.35)";
            ctx.beginPath();
            ctx.moveTo(gx + 2, gy);
            ctx.lineTo(gx + cellW * 0.05 + 2, gy + len * 0.4);
            ctx.stroke();
            ctx.strokeStyle = "rgba(5,4,24,0.85)";
          }
          // Polvo de roca cayendo en cada celda de la losa.
          for (let i = 0; i < 4; i++) {
            const cyc = ((t * 0.0011 + i / 4 + cell * 0.13) % 1 + 1) % 1;
            ctx.globalAlpha = 0.65 * (1 - cyc);
            ctx.fillStyle = "#c8b8a8";
            ctx.fillRect(
              cellX + cellW * (0.18 + ((i * 37 + cell * 11) % 64) / 100),
              cellY + cellH * (0.3 + cyc * 0.5), 3, 3,
            );
          }
          ctx.globalAlpha = 1;
          if (offset === 0) {
            const bw = cellW * 0.72;
            const bx = cellX + (cellW - bw) / 2;
            const by = cellY + cellH * 0.16;
            ctx.fillStyle = "rgba(0,0,0,0.78)";
            ctx.fillRect(bx - 2, by - 2, bw + 4, 12);
            ctx.fillStyle = "#14213d";
            ctx.fillRect(bx, by, bw, 8);
            ctx.fillStyle = "#f2b83b";
            ctx.fillRect(bx, by, bw * frac, 8);
            const pickBounce = Math.abs(Math.sin(t * 0.012 + cell)) * 4;
            const pis = Math.min(34, cellW * 0.16);
            ctx.drawImage(iconCanvas("pico"), cellX + cellW / 2 - pis / 2, by + 12 - pickBounce, pis, pis);
            ctx.font = `${Math.max(8, Math.round(cellW * 0.05))}px "Press Start 2P", monospace`;
            ctx.textAlign = "center";
            ctx.lineWidth = 3;
            ctx.strokeStyle = "#0b0820";
            const label = `${drawLang === "es" ? "PISO" : "FLOOR"} ${job.floor + 1} ${Math.floor(frac * 100)}%`;
            ctx.strokeText(label, cellX + cellW / 2, by + 24 + pis);
            ctx.fillStyle = "#ffcd75";
            ctx.fillText(label, cellX + cellW / 2, by + 24 + pis);
            ctx.textAlign = "left";
          }
        }
      }
      // Viñeta de cueva profunda sobre los bordes (fuera en lite).
      if (!lite) {
      const vigKey = `vig-${Math.round(viewTop / 240)}`;
      let vig = gradCache.get(vigKey);
      if (!vig) {
        vig = ctx.createRadialGradient(W / 2, viewTop + viewH / 2, Math.min(W, viewH) * 0.42, W / 2, viewTop + viewH / 2, Math.max(W, viewH) * 0.72);
        vig.addColorStop(0, "rgba(11,8,32,0)");
        vig.addColorStop(1, "rgba(11,8,32,0.42)");
        gradCache.set(vigKey, vig);
      }
      ctx.fillStyle = vig;
      ctx.fillRect(0, visTop, W, visBot - visTop);
      }

      ctx.restore();
    };

    // v0.312 (rendimiento en el teléfono): en táctil el lienzo
    // dibuja a 30 fps (los sprites cambian cada 130-700 ms; a
    // 60 solo se duplicaba el coste de halos/partículas y el
    // hilo principal competía con el scroll). En escritorio,
    // 60. Con movimiento reducido se redibuja al deslizar y
    // una vez por segundo, no una sola vez para siempre.
    const targetFps = reducedMotion ? 0 : coarsePointer ? 30 : 60;
    const frameMs = targetFps ? 1000 / targetFps : 0;
    let lastDrawTs = 0;
    let lastDrawScroll = -1;
    let pausedDrawn = false;
    const loop = (ts: number) => {
      if (!running) return;
      raf = requestAnimationFrame(loop);
      const { paused: isPaused } = stateRef.current;
      if (isPaused || document.hidden) {
        // Un último frame y a dormir sin matar el bucle: al
        // cerrar el panel se reanuda solo (antes el RAF moría
        // en pausa y el lienzo quedaba congelado).
        if (!pausedDrawn) {
          pausedDrawn = true;
          draw(animTimeRef.current);
        }
        lastTs = ts;
        fpsWindowStart = ts;
        frames = 0;
        slowFrames = 0;
        return;
      }
      pausedDrawn = false;
      if (reducedMotion) {
        if (scrollRef.current === lastDrawScroll &&
            ts - lastDrawTs < 1000) return;
        lastDrawScroll = scrollRef.current;
        lastDrawTs = ts;
        draw(0);
        return;
      }
      if (ts - lastDrawTs < frameMs - 2) return;
      const dt = Math.min(100, ts - lastTs);
      lastTs = ts;
      lastDrawTs = ts;
      animTimeRef.current += dt;
      const drawStart = performance.now();
      draw(animTimeRef.current);
      const drawMs = performance.now() - drawStart;
      drawEmaMs = drawEmaMs === 0 ? drawMs : drawEmaMs * 0.85 + drawMs * 0.15;
      frames++;
      if (dt > frameMs * 1.6) slowFrames++;
      // Informe de FPS ~2 veces por segundo + calidad adaptativa
      // contra el objetivo real (30 en táctil, 60 en escritorio).
      if (ts - fpsWindowStart >= 500) {
        const fps = Math.round((frames * 1000) / (ts - fpsWindowStart));
        callbacksRef.current.onPerf({
          fps,
          canvasW: canvas.width,
          canvasH: canvas.height,
          dpr: Math.round(dpr * 100) / 100,
          quality: qualityRef.current === 2 ? "high" : qualityRef.current === 1 ? "medium" : "low",
        });
        const overloaded = fps < targetFps * 0.82 ||
          slowFrames > frames * 0.35 || drawEmaMs > frameMs * 0.8;
        if (overloaded && qualityRef.current > 0 && frames > 8 &&
            ts - lastQualityChangeAt > 1500) {
          qualityRef.current -= 1;
          lastQualityChangeAt = ts;
          headroomWindows = 0;
          setQuality(qualityRef.current);
        } else if (!overloaded && fps >= targetFps * 0.97 &&
            drawEmaMs < frameMs * 0.45 &&
            qualityRef.current < qualityCeiling) {
          headroomWindows++;
          if (headroomWindows >= 8 &&
              ts - lastQualityChangeAt > 4000) {
            qualityRef.current += 1;
            lastQualityChangeAt = ts;
            headroomWindows = 0;
            setQuality(qualityRef.current);
          }
        } else {
          headroomWindows = 0;
        }
        frames = 0;
        slowFrames = 0;
        fpsWindowStart = ts;
      }
    };

    raf = requestAnimationFrame(loop);
    const onVis = () => {
      // Al volver se reanuda sin salto de reloj (el bucle ya
      // no muere en pausa/oculto, v0.312).
      lastTs = performance.now();
      fpsWindowStart = lastTs;
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      running = false;
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
    };
    // El bucle lee el estado por refs (stateRef): ni scroll ni
    // pausa ni fondos cargados lo reinician (v0.301).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.w, size.h, avail.h, cols, quality, reducedMotion, visibleCells, rows]);

  // v0.420 (camera-systems): al llegar un enemigo la cámara
  // enfoca su sala una vez (scroll suave; instantáneo con
  // movimiento reducido). No roba el control después.
  const incidentKey = game.incident
    ? `${game.incident.type}-${game.incident.cell}-${game.incident.arriveStart ?? game.incident.deadline}`
    : null;
  const focusedIncidentRef = useRef<string | null>(null);
  useEffect(() => {
    if (!incidentKey || paused || !cellHpx) return;
    if (focusedIncidentRef.current === incidentKey) return;
    focusedIncidentRef.current = incidentKey;
    const el = wrapRef.current;
    if (!el || !game.incident) return;
    const row = Math.floor(game.incident.cell / cols);
    el.scrollTo({
      top: Math.max(0, row * cellHpx - avail.h / 3),
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }, [incidentKey, paused, cellHpx, cols, avail.h, game.incident, reducedMotion]);

  // v0.420 (input-systems): teclado para la cueva — flechas y
  // RePág/AvPág desplazan, Inicio/Fin van a los extremos y
  // «c» centra la sala atacada. Fuera si se escribe en un campo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      const el = wrapRef.current;
      if (!el) return;
      const step = cellHpx || 160;
      if (e.key === "ArrowDown") { el.scrollBy({ top: step, behavior: reducedMotion ? "auto" : "smooth" }); e.preventDefault(); }
      else if (e.key === "ArrowUp") { el.scrollBy({ top: -step, behavior: reducedMotion ? "auto" : "smooth" }); e.preventDefault(); }
      else if (e.key === "PageDown") { el.scrollBy({ top: el.clientHeight * 0.9 }); e.preventDefault(); }
      else if (e.key === "PageUp") { el.scrollBy({ top: -el.clientHeight * 0.9 }); e.preventDefault(); }
      else if (e.key === "Home") { el.scrollTo({ top: 0 }); e.preventDefault(); }
      else if (e.key === "End") { el.scrollTo({ top: el.scrollHeight }); e.preventDefault(); }
      else if ((e.key === "c" || e.key === "C") && stateRef.current.game.incident) {
        const row = Math.floor(stateRef.current.game.incident.cell / cols);
        el.scrollTo({ top: Math.max(0, row * step - el.clientHeight / 3), behavior: reducedMotion ? "auto" : "smooth" });
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [cellHpx, cols, reducedMotion]);

  // Listener de scroll pasivo (v0.312): React lo registraba
  // como no pasivo y el navegador esperaba al handler en cada
  // gesto; ahora el desplazamiento va por el compositor.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onScroll = () => {
      const top = el.scrollTop;
      scrollRef.current = top;
      scrollUntilRef.current = performance.now() + 160;
      (window as unknown as { __ghorzunScrollingUntil?: number })
        .__ghorzunScrollingUntil = performance.now() + 220;
      // Solo re-render cuando cambia la fila visible: con
      // overscan de 3 filas no se paga un render por píxel
      // ni se ven huecos al deslizar rápido con inercia.
      if (cellHpx) {
        const row = Math.floor(top / cellHpx);
        if (row !== scrollRowRef.current) {
          scrollRowRef.current = row;
          setScrollRow(row);
        }
      }
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [cellHpx]);

  // Burbuja de peligro (v0.440): si atacan una sala que no se
  // ve en pantalla, un botón con ⚠ flota sobre la cueva y al
  // tocarlo desliza hasta la sala atacada.
  const incidentCell = game.incident?.cell ?? null;
  const incidentRow = incidentCell !== null
    ? Math.floor(incidentCell / cols) : null;
  const incidentOffscreen = incidentRow !== null &&
    (incidentRow < scrollRow || incidentRow > scrollRow + visibleRows - 2);
  const scrollToIncident = () => {
    const el = wrapRef.current;
    if (!el || incidentRow === null) return;
    el.scrollTo({
      top: Math.max(0, incidentRow * cellHpx - avail.h / 3),
      behavior: reducedMotion ? "auto" : "smooth",
    });
  };

  return (
    <div
      ref={wrapRef}
      className="cave-scroll relative min-h-0 w-full flex-1 overflow-y-auto overflow-x-hidden"
    >
    {incidentOffscreen && (
      <button
        type="button"
        onClick={scrollToIncident}
        aria-label={lang === "es"
          ? "Ir a la sala que están atacando"
          : "Go to the room under attack"}
        className="px-btn font-pixel sticky top-2 z-40 float-right mr-2 flex items-center gap-1.5 bg-[#c22e2e] px-2.5 py-2 text-[10px] text-white"
        style={{ marginBottom: "-44px" }}
      >
        <span className="px-blink" aria-hidden>⚠</span>
        <span aria-hidden>{incidentRow !== null && incidentRow < scrollRow ? "▲" : "▼"}</span>
      </button>
    )}
    <div
      className="relative bg-[#141033]"
      style={{
        width: innerW ? `${innerW}px` : "100%",
        height: size.h ? `${size.h}px` : undefined,
        boxShadow: "inset 0 0 60px rgba(11,8,32,0.65), 0 0 0 3px #0b0820, 0 0 24px rgba(47,185,255,0.12)",
      }}
    >
      <canvas
        ref={canvasRef}
        className="pixelated pointer-events-none sticky top-0 block w-full"
        style={{ height: avail.h ? `${avail.h}px` : undefined,
          transform: "translateZ(0)", willChange: "transform" }}
        aria-hidden
      />
      <div
        className="absolute inset-0 z-10"
        role="group"
        aria-label={t(lang, "shelterAria")}
      >
        {game.cells
          .slice(renderFirstRow * cols,
            Math.min(visibleCells, (renderLastRow + 1) * cols))
          .map((room, offset) => {
            const cell = renderFirstRow * cols + offset;
            return (
          <CellOverlay
            key={cell}
            cell={cell}
            cols={cols}
            roomType={room?.type ?? null}
            level={room?.level ?? 0}
            workers={room ? (workersByCell.get(cell) ?? 0) : 0}
            block={room && (workersByCell.get(cell) ?? 0) > 0 ? (roomBlocks.get(cell) ?? null) : null}
            ruined={!!room?.ruined}
            powered={powered.has(cell)}
            incidentType={room && attacked.has(cell) ? (game.incident?.type ?? null) : null}
            digPct={digPctByCell.get(cell) ?? null}
            floor={floorOfCell(cell)}
            floorBroken={isFloorBroken(game, floorOfCell(cell))}
            floorBreakPct={game.floorBreak && game.floorBreak.floor === floorOfCell(cell)
              ? Math.floor((game.floorBreak.progress / Math.max(1, game.floorBreak.total)) * 100)
              : null}
            candidates={room?.type === "radio" ? (game.candidates?.length ?? 0) : 0}
            badge={room?.type === "prision" && (game.prisoners ?? 0) > 0
              ? `${lang === "es" ? "PRISIONEROS" : "PRISONERS"} ${game.prisoners}`
              : room?.type === "entrenamiento" && (untrainedByCell.get(cell) ?? 0) > 0
                ? `${lang === "es" ? "SIN ENTRENAR" : "UNTRAINED"} ${untrainedByCell.get(cell)}`
                : room?.type === "biblioteca" && (unstudiedByCell.get(cell) ?? 0) > 0
                  ? `${lang === "es" ? "SIN ESTUDIAR" : "UNSTUDIED"} ${unstudiedByCell.get(cell)}`
                  : room?.type === "armeria" && armoryIdle(game)
              ? (lang === "es" ? "LIBRE" : "FREE")
              : room?.type === "laboratorio" && labIdleReason(game, cell)
                ? (labIdleReason(game, cell) === "tope"
                  ? (lang === "es" ? "TOPE" : "CAP")
                  : (lang === "es" ? "LIBRE" : "FREE"))
                : room?.type === "hospital" && hospitalPatientCount(game, cell) > 0
                  ? `${lang === "es" ? "PAC" : "PAT"} ${hospitalPatientCount(game, cell)}/3`
                  : null}
            adjacent={
              // Adyacencia LÓGICA (7 columnas del motor), no la de
              // pantalla: en vertical se muestran 3 columnas y la
              // vecina visual no es la vecina excavable.
              !room && neighborCells(cell).some((n) => game.cells[n])
            }
            lang={lang}
            onTap={onCellTap}
            leftPct={((cell % cols) / cols) * 100}
            topPx={Math.floor(cell / cols) * cellHpx}
            widthPct={100 / cols}
            heightPx={cellHpx}
          />
            );
          })}
      </div>
      {/* Botones táctiles de los orcos sobre el lienzo */}
      {game.orcs
        .filter((orc) => orc.room !== null &&
          Math.floor(orc.room / cols) >= renderFirstRow &&
          Math.floor(orc.room / cols) <= renderLastRow)
        .map((orc) => {
          const cell = orc.room as number;
          const idx = postIndexByOrc.get(orc.id) ?? 0;
          const col = cell % cols;
          const row = Math.floor(cell / cols);
          const post = postFrac(idx);
          const cellWpx = size.w / cols;
          const cellHpx = size.h / rows;
          const orcHfrac = cellHpx ? (0.205 * post.scale * cellWpx * 56) / 48 / cellHpx : 0.35;
          return (
            <button
              key={orc.id}
              type="button"
              onClick={() => onOrcTap(orc)}
              aria-label={t(lang, "orcAria", { name: orc.name, level: orc.level, room: game.cells[cell] ? roomName(lang, game.cells[cell]!.type) : t(lang, "aRoomLower") }) + (orc.down ? `, ${t(lang, "downBadge")}` : orc.medical ? `, ${t(lang, game.cells[cell]?.type === "hospital" ? "hospitalPatientBadge" : "patientBadge")}` : orcOnBreak(orc) ? `, ${t(lang, "onBreakBadge")}` : "")}
              className="absolute z-20"
              style={{
                left: `${((col + post.x - 0.1025 * post.scale) / cols) * 100}%`,
                width: `${((0.205 * post.scale) / cols) * 100}%`,
                top: `${((row + post.feet - orcHfrac) / rows) * 100}%`,
                height: `${(orcHfrac / rows) * 100}%`,
              }}
            />
          );
        })}
    </div>
    </div>
  );
});

const CellOverlay = memo(function CellOverlay({
  cell, cols, roomType, level, workers, block, ruined, powered,
  incidentType, adjacent, candidates, badge, lang, onTap, digPct,
  floor, floorBroken, floorBreakPct,
  leftPct, topPx, widthPct, heightPx,
}: {
  leftPct: number;
  topPx: number;
  widthPct: number;
  heightPx: number;
  cell: number;
  candidates: number;
  badge: string | null;
  lang: Lang;
  cols: number;
  digPct: number | null;
  floor: number;
  floorBroken: boolean;
  floorBreakPct: number | null;
  roomType: string | null;
  level: number;
  workers: number;
  block: RoomBlock;
  ruined: boolean;
  powered: boolean;
  incidentType: string | null;
  adjacent: boolean;
  onTap: (cell: number) => void;
}) {
  const row = Math.floor(cell / cols) + 1;
  const col = (cell % cols) + 1;
  const style: CSSProperties = {
    left: `${leftPct}%`, top: `${topPx}px`,
    width: `${widthPct}%`, height: `${heightPx}px`,
  };

  if (!roomType) {
    // Sin botón sólido: la pared de roca se ve entera (estratos,
    // fósiles, vetas de cristal y pico grabado en el lienzo). La
    // celda solo insinúa un contorno pulsante y un velo semitrans-
    // parente al pasar el dedo/ratón por encima.
    return (
      <div className="cell-box absolute" style={style}>
        <button
          type="button"
          onClick={() => onTap(cell)}
          aria-label={digPct !== null
            ? `${t(lang, "digCellAria", { row, col })} ${digPct}%`
            : t(lang, "digCellAria", { row, col })}
          className={`${adjacent ? "px-dig" : ""} group absolute inset-0 flex items-center justify-center`}
          style={{ animationDelay: `${(cell % 6) * 0.43}s` }}
        >
          {!floorBroken && cell % FLOOR_CELLS === 0 && (
            <span className="iron-badge font-pixel cell-badge pointer-events-none absolute left-1 top-1 z-20 px-1.5 py-0.5 text-[#ffcd75]">
              {floorBreakPct !== null
                ? `${lang === "es" ? "ROMPIENDO" : "BREAKING"} ${floorBreakPct}%`
                : `${lang === "es" ? "PISO" : "FLOOR"} ${floor + 1} · NV${floorRequiredLevel(floor)} · ${"☠".repeat(Math.min(3, 1 + Math.floor(floor / 3)))}`}
            </span>
          )}
          {adjacent && floorBroken && (
            <img
              src={iconSprite("pico")}
              alt=""
              width={40}
              height={40}
              className="pixelated px-pick-pulse opacity-75 transition-opacity duration-150 group-hover:opacity-90 group-focus-visible:opacity-90"
              style={{ filter: "brightness(1.2) drop-shadow(0 0 6px rgba(255,205,117,0.9)) drop-shadow(2px 2px 0 rgba(11,8,32,0.8))" }}
              draggable={false}
            />
          )}
        </button>
      </div>
    );
  }

  const def = ROOMS[roomType as keyof typeof ROOMS];
  const noPower = !powered && def.energy > 0 && workers > 0;

  return (
    <div className="cell-box absolute" style={style}>
      <button
        type="button"
        onClick={() => onTap(cell)}
        aria-label={t(lang, "roomCellAria", { room: roomName(lang, roomType as RoomType), level, workers, max: roomWorkerCap(roomType as RoomType) }) + (ruined ? `, ${t(lang, "roomRuined").toLowerCase()}` : "") + (noPower ? t(lang, "noEnergySuffix") : "") + (incidentType ? t(lang, "incidentSuffix") : "")}
        className="absolute inset-0"
      />
      {/* Bajo ataque (objetivo y vecinas de jefe) la plaquita con
          el nombre de la sala se oculta para que se vea bien la
          pelea; vuelve al terminar el incidente. La banda
          superior de invasión se mantiene. */}
      {!incidentType && (
      <div
        className="room-plaque pointer-events-none absolute left-1/2 top-0 flex -translate-x-1/2 items-center"
        title={roomName(lang, roomType as RoomType)}
      >
        <span className="plaque-name font-pixel whitespace-nowrap text-[#ffe9b8]" style={{ textShadow: "1px 1px 0 #241407" }}>
          {roomShort(lang, roomType as RoomType)}
        </span>
        <span className="plaque-pips flex shrink-0" aria-hidden>
          {Array.from({ length: level }).map((_, i) => (
            <span key={i} className="plaque-pip block bg-[#f2b83b]" />
          ))}
        </span>
      </div>
      )}
      {candidates > 0 && (
        <span
          className="font-pixel px-blink pointer-events-none absolute right-1 top-7 z-20 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-white bg-[#c22e2e] px-1 text-[10px] text-white"
          style={{ boxShadow: "2px 2px 0 rgba(0,0,0,0.6)" }}
          aria-hidden
        >
          {candidates}
        </span>
      )}
      {!ruined && badge && (
        <span className="iron-badge font-pixel cell-badge px-blink pointer-events-none absolute right-1 top-7 z-20 px-1.5 py-0.5 text-[#a7f070]">
          {badge}
        </span>
      )}
      {!ruined && workers === 0 && roomType !== "almacen" && (
        <span className="iron-badge font-pixel cell-badge pointer-events-none absolute left-1 top-7 px-1.5 py-0.5 text-[#ffcd75]">
          {t(lang, "noOrcsBadge")}
        </span>
      )}
      {/* Sin etiqueta «BAJO ATAQUE» en la sala (orden 2026-12-21):
          la pelea y el marco rojo ya lo dicen, y la banda superior
          de invasión se mantiene. */}
      {/* Orco caído: solo la etiqueta CAIDO encima del orco
          (canvas); sin cartel de sala que lo repita. */}
      {block && block !== "arruinada" && block !== "bajo_ataque" && workers > 0 && (
        <span className="iron-badge pointer-events-none absolute left-1 top-7 flex items-center gap-1 px-1.5 py-0.5">
          <img
            src={iconSprite(block === "sin_agua" ? "agua" : block === "sin_hierro" ? "hierro" : block === "tope_diario" ? "oro" : "minerales")}
            alt=""
            width={16}
            height={16}
            className="pixelated px-blink"
            draggable={false}
          />
          <span className="font-pixel cell-badge text-[#ffcd75]">
            {t(lang, roomType === "fundicion" ? "smelteryBadge" : block === "sin_agua" ? "kitchenWaterBadge" : block === "sin_mina" ? "forgeMineBadge" : "forgeMineralsBadge")}
          </span>
        </span>
      )}
      {noPower && !ruined && (
        <span className="iron-badge pointer-events-none absolute left-1 top-7 flex items-center gap-1 px-1.5 py-0.5">
          <img
            src={iconSprite("energia")}
            alt=""
            width={16}
            height={16}
            className="pixelated px-blink"
            draggable={false}
          />
          <span className="font-pixel cell-badge text-[#ffcd75]">{t(lang, "noEnergyBadge")}</span>
        </span>
      )}
      {incidentType && (
        <div className="pointer-events-none absolute inset-0 z-30" aria-hidden>
          <div className="px-blink absolute inset-0 border-4 border-[#c22e2e]" />
        </div>
      )}
    </div>
  );
});
