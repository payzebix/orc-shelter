// Orc Shelter — motor del juego.
// Constantes EXACTAS de ~/workspace/orc-shelter/constants.json (diseño +
// economía + auditoría 2026-12-20). No cambiar números sin rehacer la
// auditoría: inicio neto comida/agua +0.15/min, energía +0.45/min, sin
// arbitraje tienda/mercado (venta máx 0.81 < compra 0.90).

export type Stat = "FUE" | "AGI" | "INT" | "CAR" | "SUE";
export type Resource = "comida" | "agua" | "energia" | "oro" | "minerales";
export type RoomType =
  | "cocina" | "destileria" | "generador" | "granja" | "forja" | "taller"
  | "dormitorio" | "entrenamiento" | "biblioteca" | "enfermeria" | "radio"
  | "almacen" | "mina";

export const STATS: Stat[] = ["FUE", "AGI", "INT", "CAR", "SUE"];
export const STAT_NAMES: Record<Stat, string> = {
  FUE: "Fuerza", AGI: "Agilidad", INT: "Inteligencia", CAR: "Carisma", SUE: "Suerte",
};
export const RESOURCE_NAMES: Record<Resource, string> = {
  comida: "Comida", agua: "Agua", energia: "Energía", oro: "Oro", minerales: "Minerales",
};

/**
 * Texto para la fuente pixel (Press Start 2P): sus glifos acentuados
 * (Í, É, Ñ…) se dibujan rotos a tamaño pequeño («DESTILERîA»), así que
 * las etiquetas arcade van sin diacríticos, como en los arcades
 * clásicos. El texto corrido (VT323) conserva el español correcto.
 */
export function pxText(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export interface RoomDef {
  name: string;
  stat: Stat | null;
  prod: Resource | null;
  base: number; // producción/min por trabajador (stat 5 => factor 0.75)
  cost: number;
  energy: number; // peso: consumo = 0.35 * energy * nivel /min
  wall: string;
  frame: string;
  desc: string;
}

export const ROOMS: Record<RoomType, RoomDef> = {
  cocina:        { name: "Cocina",          stat: "AGI", prod: "comida",  base: 1.3, cost: 100, energy: 1, wall: "#7a2d12", frame: "#ef7d57", desc: "Produce comida. Rinde con AGI." },
  destileria:    { name: "Destilería",      stat: "INT", prod: "agua",    base: 1.3, cost: 100, energy: 1, wall: "#14524a", frame: "#41a6f6", desc: "Produce agua. Rinde con INT." },
  generador:     { name: "Generador",       stat: "FUE", prod: "energia", base: 1.0, cost: 120, energy: 0, wall: "#5a4314", frame: "#ffcd75", desc: "Produce energía. Rinde con FUE. No consume." },
  granja:        { name: "Granja de hongos",stat: "AGI", prod: "comida",  base: 0.9, cost: 80,  energy: 1, wall: "#2d5a1e", frame: "#a7f070", desc: "Hongos comestibles. Rinde con AGI." },
  forja:         { name: "Forja",           stat: "FUE", prod: "oro",     base: 0.9, cost: 170, energy: 2, wall: "#6e2018", frame: "#ffcd75", desc: "Forja armas y gana oro. Rinde con FUE." },
  taller:        { name: "Taller",          stat: "INT", prod: "oro",     base: 0.7, cost: 150, energy: 2, wall: "#43306e", frame: "#73eff7", desc: "Artilugios que se venden. Rinde con INT." },
  dormitorio:    { name: "Dormitorio",      stat: null,  prod: null,      base: 0,   cost: 90,  energy: 1, wall: "#55295e", frame: "#d8b98a", desc: "+4 de cupo por nivel. Descansar cura y alegra." },
  entrenamiento: { name: "Entrenamiento",   stat: "FUE", prod: null,      base: 0,   cost: 150, energy: 1, wall: "#6e3416", frame: "#ef7d57", desc: "Sube la FUE de quien entrena." },
  biblioteca:    { name: "Biblioteca",      stat: "INT", prod: null,      base: 0,   cost: 150, energy: 1, wall: "#2c4478", frame: "#ffcd75", desc: "Sube la INT de quien estudia." },
  enfermeria:    { name: "Enfermería",      stat: "CAR", prod: null,      base: 0,   cost: 160, energy: 1, wall: "#4f5a2c", frame: "#e04a4a", desc: "Cura a los orcos asignados. Rinde con CAR." },
  radio:         { name: "Radio",           stat: "CAR", prod: null,      base: 0,   cost: 200, energy: 2, wall: "#14524a", frame: "#73eff7", desc: "Atrae candidatos a la tribu. Rinde con CAR." },
  almacen:       { name: "Almacén",         stat: null,  prod: null,      base: 0,   cost: 70,  energy: 0, wall: "#5a4314", frame: "#a7f070", desc: "+200 de almacenamiento por nivel. Sin puestos." },
  mina:          { name: "Mina",            stat: "FUE", prod: "minerales", base: 1.0, cost: 250, energy: 2, wall: "#2e2440", frame: "#5ce1ff", desc: "Extrae minerales. Rinde con FUE. Véndelos en el mercado por oro." },
};
export const ROOM_TYPES = Object.keys(ROOMS) as RoomType[];

export const GRID_COLS = 4;
export const GRID_ROWS = 6;
export const MAX_WORKERS = 4;
export const ROOM_MAX_LEVEL = 5;
export const ORC_MAX_LEVEL = 50;

// Cupo base 4 + dormitorio inicial (+4) = cupo 8 al empezar (especificación).
const START = { comida: 60, agua: 60, energia: 40, oro: 600, minerales: 0, cap: 4 };
const CONSUMPTION = 0.3; // comida y agua por orco/min
const ENERGY_PER_LEVEL = 0.35;
const STORAGE_BASE: Record<"comida" | "agua" | "energia" | "minerales", number> = {
  comida: 200, agua: 200, energia: 150, minerales: 200,
};

export interface ShopItem {
  id: string;
  name: string;
  price: number;
  desc: string;
  kind: "recurso" | "pocion" | "equipo" | "sorpresa";
  stat?: Stat;
  resource?: Resource;
  amount?: number;
}

export const SHOP: ShopItem[] = [
  { id: "caja_comida", name: "Caja de comida", price: 45, desc: "+50 de comida al instante", kind: "recurso", resource: "comida", amount: 50 },
  { id: "caja_agua", name: "Caja de agua", price: 45, desc: "+50 de agua al instante", kind: "recurso", resource: "agua", amount: 50 },
  { id: "pocion_salud", name: "Poción de salud", price: 60, desc: "+50 de salud a un orco (desde su tarjeta)", kind: "pocion" },
  { id: "hacha_hierro", name: "Hacha de hierro", price: 150, desc: "+2 FUE al orco que la lleve", kind: "equipo", stat: "FUE" },
  { id: "amuleto_chaman", name: "Amuleto de chamán", price: 150, desc: "+2 INT al orco que lo lleve", kind: "equipo", stat: "INT" },
  { id: "botas_rapidas", name: "Botas rápidas", price: 150, desc: "+2 AGI al orco que las lleve", kind: "equipo", stat: "AGI" },
  { id: "collar_jefe", name: "Collar de jefe", price: 150, desc: "+2 CAR al orco que lo lleve", kind: "equipo", stat: "CAR" },
  { id: "caja_sorpresa", name: "Caja sorpresa", price: 300, desc: "Equipo, poción, recursos u oro… a la suerte", kind: "sorpresa" },
];

export const MARKET_BASE: Record<"comida" | "agua" | "energia" | "minerales", number> = {
  comida: 0.6, agua: 0.6, energia: 0.5, minerales: 1.5,
};

const ORC_NAMES = [
  "Ghorza", "Brakk", "Urzog", "Mokna", "Thokk", "Zarga", "Grubnak", "Shagra",
  "Durotan", "Morgra", "Karguk", "Yubba", "Snaga", "Ruknar", "Olga", "Varguk",
  "Nazgrel", "Burzum", "Lagduf", "Mauhur", "Ugluk", "Sharku", "Gorbag", "Radbug",
  "Torgra", "Wulfak", "Zogzog", "Branka", "Krimpa", "Dregor", "Hulda", "Skabrat",
  "Morvain", "Ghazka", "Urzula", "Bolgash", "Snorri", "Yagmur", "Krogar", "Vexna",
  "Dumag", "Ragash", "Olbrum", "Zimra", "Thraka", "Gulda", "Mozgrok", "Harza",
];

export interface Orc {
  id: number;
  name: string;
  level: number;
  xp: number;
  health: number;
  maxHealth: number;
  happiness: number;
  stats: Record<Stat, number>;
  room: number | null; // índice de celda
  equip: Partial<Record<Stat, string>>; // stat -> item id
  skin: number;
  hair: number;
  train: number; // progreso de entrenamiento/estudio
}

export interface Room {
  type: RoomType;
  level: number;
  /** Oro total pagado por esta sala (construcción + mejoras).
   *  Ausente en partidas anteriores a la demolición: se estima. */
  invested?: number;
}

/** Candidato captado por la radio: espera en lista hasta ser
 *  aceptado/rechazado o hasta que expira su plazo (6 horas reales). */
export interface Candidate {
  id: number;
  name: string;
  level: number;
  stats: Record<Stat, number>;
  skin: number;
  hair: number;
  expiresAt: number;
}
export const CANDIDATE_TTL_MS = 6 * 60 * 60_000;
export const MAX_CANDIDATES = 8;

export type IncidentType = "incendio" | "aranas" | "invasion";
export interface Incident {
  type: IncidentType;
  cell: number;
  hp: number;
  maxHp: number;
  deadline: number;
}
export const INCIDENT_NAMES: Record<IncidentType, string> = {
  incendio: "¡Incendio!",
  aranas: "¡Arañas de cueva!",
  invasion: "¡Invasión!",
};

export interface GameState {
  version: 1;
  resources: Record<Resource, number>;
  cells: (Room | null)[];
  orcs: Orc[];
  inventory: Record<string, number>;
  counters: {
    produced: Record<Resource, number>;
    builtTypes: RoomType[];
    soldUnits: number;
    incidentsWon: number;
    equipped: number;
    recruited: number;
  };
  objectivesClaimed: string[];
  incident: Incident | null;
  nextIncidentAt: number;
  radioProgress: number;
  radioReadyWarned: boolean;
  candidates?: Candidate[];
  nextOrcId: number;
  lastSeen: number;
  startedAt: number;
  log: string[];
  /** Ajustes de audio/idioma guardados con la partida (la UI también
   *  los guarda en localStorage). Ausente en partidas anteriores. */
  settings?: {
    lang: "en" | "es";
    music: number;
    sfx: number;
    ambience: number;
    muted: boolean;
  };
}

function logEvent(s: GameState, msg: string) {
  s.log = [msg, ...s.log].slice(0, 30);
}

function makeOrc(
  id: number,
  name: string,
  stats: Record<Stat, number>,
  room: number | null,
): Orc {
  return {
    id, name, level: 1, xp: 0, health: 100, maxHealth: 100, happiness: 75,
    stats, room, equip: {}, skin: id % 3, hair: id % 4, train: 0,
  };
}

export function randomOrc(id: number, usedNames: Set<string>): Orc {
  const free = ORC_NAMES.filter((n) => !usedNames.has(n));
  const name = free.length
    ? (free[Math.floor(Math.random() * free.length)] ?? `Orco ${id}`)
    : `Orco ${id}`;
  const roll = () => 2 + Math.floor(Math.random() * 6); // 2-7
  const stats: Record<Stat, number> = {
    FUE: roll(), AGI: roll(), INT: roll(), CAR: roll(), SUE: roll(),
  };
  const specialty = STATS[Math.floor(Math.random() * STATS.length)] ?? "FUE";
  stats[specialty] = Math.min(9, stats[specialty] + 2);
  return makeOrc(id, name, stats, null);
}

export function newGame(now: number): GameState {
  const cells: (Room | null)[] = Array.from(
    { length: GRID_COLS * GRID_ROWS },
    () => null,
  );
  cells[0] = { type: "cocina", level: 1, invested: ROOMS.cocina.cost };
  cells[1] = { type: "destileria", level: 1, invested: ROOMS.destileria.cost };
  cells[2] = { type: "generador", level: 1, invested: ROOMS.generador.cost };
  cells[3] = { type: "dormitorio", level: 1, invested: ROOMS.dormitorio.cost };
  const orcs: Orc[] = [
    makeOrc(1, "Ghorza", { FUE: 5, AGI: 6, INT: 3, CAR: 4, SUE: 5 }, 0),
    makeOrc(2, "Brakk", { FUE: 7, AGI: 5, INT: 2, CAR: 3, SUE: 4 }, 0),
    makeOrc(3, "Urzog", { FUE: 4, AGI: 3, INT: 6, CAR: 5, SUE: 6 }, 1),
    makeOrc(4, "Mokna", { FUE: 3, AGI: 4, INT: 5, CAR: 6, SUE: 5 }, 1),
    makeOrc(5, "Thokk", { FUE: 6, AGI: 4, INT: 3, CAR: 3, SUE: 5 }, 2),
    makeOrc(6, "Zarga", { FUE: 5, AGI: 5, INT: 4, CAR: 4, SUE: 7 }, 2),
  ];
  return {
    version: 1,
    resources: { comida: START.comida, agua: START.agua, energia: START.energia, oro: START.oro, minerales: START.minerales },
    cells,
    orcs,
    inventory: {},
    counters: {
      produced: { comida: 0, agua: 0, energia: 0, oro: 0, minerales: 0 },
      builtTypes: ["cocina", "destileria", "generador", "dormitorio"],
      soldUnits: 0, incidentsWon: 0, equipped: 0, recruited: 0,
    },
    objectivesClaimed: [],
    incident: null,
    nextIncidentAt: now + 4 * 60_000,
    radioProgress: 0,
    radioReadyWarned: false,
    candidates: [],
    nextOrcId: 7,
    lastSeen: now,
    startedAt: now,
    log: ["La tribu excava su refugio. ¡A trabajar!"],
  };
}

/** Rellena campos nuevos en partidas guardadas anteriores (p. ej.
 *  minerales, añadido con la mina) para que no queden undefined. */
export function ensureState(s: GameState): GameState {
  s.resources.minerales ??= 0;
  s.counters.produced.minerales ??= 0;
  s.candidates ??= [];
  return s;
}

export function effectiveStat(orc: Orc, stat: Stat): number {
  return orc.stats[stat] + (orc.equip[stat] ? 2 : 0);
}

export function xpForLevel(level: number): number {
  return Math.round(60 * Math.pow(level, 1.6));
}

export interface Derived {
  cap: number;
  storage: Record<"comida" | "agua" | "energia" | "minerales", number>;
  roomsBuilt: number;
  workersByCell: Map<number, Orc[]>;
  prod: Record<Resource, number>; // por minuto
  net: Record<Resource, number>; // por minuto (producción - consumo)
  energyUse: number;
  powered: Set<number>;
  happinessAvg: number;
}

export function roomWorkers(s: GameState, cell: number): Orc[] {
  return s.orcs.filter((o) => o.room === cell);
}

/** Producción/min de una sala si tuviera energía (0 si no produce). */
export function roomProduction(s: GameState, cell: number): number {
  const room = s.cells[cell];
  if (!room) return 0;
  const def = ROOMS[room.type];
  if (!def.prod || !def.stat) return 0;
  const workers = roomWorkers(s, cell);
  const sum = workers.reduce(
    (acc, o) => acc + (0.5 + 0.05 * effectiveStat(o, def.stat as Stat)),
    0,
  );
  return def.base * Math.pow(1.4, room.level - 1) * sum;
}

/** Energía/min que consume una sala: 0 si no tiene ningún orco
 *  asignado (una sala vacía no consume nada; el cupo del dormitorio
 *  y el almacenamiento del almacén son estructurales y se mantienen). */
export function roomEnergyUse(s: GameState, cell: number): number {
  const room = s.cells[cell];
  if (!room) return 0;
  if (roomWorkers(s, cell).length === 0) return 0;
  return ENERGY_PER_LEVEL * ROOMS[room.type].energy * room.level;
}

export function derived(s: GameState): Derived {
  ensureState(s);
  let cap = START.cap;
  const storage = { ...STORAGE_BASE };
  let roomsBuilt = 0;
  let energyUse = 0;

  const workersByCell = new Map<number, Orc[]>();
  for (const o of s.orcs) {
    if (o.room === null) continue;
    const list = workersByCell.get(o.room) ?? [];
    list.push(o);
    workersByCell.set(o.room, list);
  }

  s.cells.forEach((room, i) => {
    if (!room) return;
    roomsBuilt++;
    // Solo consumen energía las salas con al menos un orco trabajando.
    if ((workersByCell.get(i)?.length ?? 0) > 0) {
      energyUse += ENERGY_PER_LEVEL * ROOMS[room.type].energy * room.level;
    }
    if (room.type === "dormitorio") cap += 4 * room.level;
    if (room.type === "almacen") {
      storage.comida += 200 * room.level;
      storage.agua += 200 * room.level;
      storage.energia += 200 * room.level;
      storage.minerales += 200 * room.level;
    }
  });

  // Sin energía almacenada y con balance negativo, las salas que
  // consumen se pausan (el generador sigue produciendo).
  const grossProd: Record<Resource, number> = { comida: 0, agua: 0, energia: 0, oro: 0, minerales: 0 };
  s.cells.forEach((room, i) => {
    if (!room) return;
    const def = ROOMS[room.type];
    if (def.prod) grossProd[def.prod] += roomProduction(s, i);
  });
  const starved = s.resources.energia <= 0.01 && grossProd.energia < energyUse;

  const prod: Record<Resource, number> = { comida: 0, agua: 0, energia: 0, oro: 0, minerales: 0 };
  const powered = new Set<number>();
  s.cells.forEach((room, i) => {
    if (!room) return;
    const def = ROOMS[room.type];
    const occupied = (workersByCell.get(i)?.length ?? 0) > 0;
    const isPowered = !(starved && def.energy > 0 && occupied);
    if (isPowered) {
      powered.add(i);
      if (def.prod) prod[def.prod] += roomProduction(s, i);
    }
  });

  const pop = s.orcs.length;
  const net: Record<Resource, number> = {
    comida: prod.comida - CONSUMPTION * pop,
    agua: prod.agua - CONSUMPTION * pop,
    energia: prod.energia - energyUse,
    oro: prod.oro,
    minerales: prod.minerales,
  };
  const happinessAvg = pop
    ? s.orcs.reduce((a, o) => a + o.happiness, 0) / pop
    : 0;
  return { cap, storage, roomsBuilt, workersByCell, prod, net, energyUse, powered, happinessAvg };
}

/** Coste de construir: base x1.12^(salas-1) — reproduce la auditoría
 *  (granja 112, dormitorio 142, forja 300 en la ruta inicial). */
export function buildCost(s: GameState, type: RoomType): number {
  const rooms = s.cells.filter(Boolean).length;
  return Math.round(ROOMS[type].cost * Math.pow(1.12, Math.max(0, rooms - 1)));
}

/** Coste de mejorar desde el nivel actual: base x1.9^(nivel-1). */
export function upgradeCost(room: Room): number {
  return Math.round(ROOMS[room.type].cost * Math.pow(1.9, room.level - 1));
}

/** Fracción de lo invertido que se recupera al demoler una sala. */
export const DEMOLISH_REFUND = 0.75;

/** Oro invertido en la sala. Si la partida es anterior al registro de
 *  inversión, se estima desde el coste base y las mejoras hasta su
 *  nivel (sin el recargo x1.12 de construcción, que no se guardó). */
export function roomInvested(room: Room): number {
  if (room.invested !== undefined && room.invested > 0) return room.invested;
  let total = ROOMS[room.type].cost;
  for (let lvl = 1; lvl < room.level; lvl++) {
    total += Math.round(ROOMS[room.type].cost * Math.pow(1.9, lvl - 1));
  }
  return total;
}

/** Oro exacto que devuelve demoler esta sala (75% de lo invertido). */
export function demolishRefund(room: Room): number {
  return Math.floor(roomInvested(room) * DEMOLISH_REFUND);
}

/** Avisos para la confirmación de demolición (no bloquean: demoler
 *  siempre se permite, también las salas iniciales). */
export function demolishWarnings(s: GameState, cell: number): string[] {
  const room = s.cells[cell];
  if (!room) return [];
  const def = ROOMS[room.type];
  const warnings: string[] = [];
  if (def.prod) {
    const producers = s.cells.filter(
      (r) => r && ROOMS[r.type].prod === def.prod,
    ).length;
    if (producers <= 1) {
      warnings.push(
        `Es tu única fuente de ${RESOURCE_NAMES[def.prod].toLowerCase()}: la tribu se quedará sin producción de ${RESOURCE_NAMES[def.prod].toLowerCase()}.`,
      );
    }
  }
  if (room.type === "dormitorio") {
    const d = derived(s);
    const newCap = d.cap - 4 * room.level;
    if (s.orcs.length > newCap) {
      warnings.push(
        `El cupo bajará a ${newCap} con ${s.orcs.length} orcos: no podrás reclutar hasta construir dormitorios.`,
      );
    }
  }
  if (room.type === "almacen") {
    const d = derived(s);
    const loss = 200 * room.level;
    const over = (["comida", "agua", "energia", "minerales"] as const).some(
      (r) => s.resources[r] > d.storage[r] - loss,
    );
    if (over) {
      warnings.push(
        "El almacenamiento bajará y perderás los recursos que excedan el nuevo límite.",
      );
    }
  }
  return warnings;
}

/** Precio de mercado determinista por hora: base ±35%. */
export function marketPrice(
  resource: "comida" | "agua" | "energia" | "minerales",
  now: number,
): { price: number; trend: number } {
  const seed = resource === "comida" ? 1 : resource === "agua" ? 2 : resource === "energia" ? 3 : 4;
  const factor = (hour: number) => {
    const x = Math.sin(hour * 12.9898 + seed * 78.233) * 43758.5453;
    const frac = x - Math.floor(x);
    return 1 + (frac * 2 - 1) * 0.35;
  };
  const hour = Math.floor(now / 3_600_000);
  const price = MARKET_BASE[resource] * factor(hour);
  const prev = MARKET_BASE[resource] * factor(hour - 1);
  return { price, trend: price - prev };
}

// ---------------------------------------------------------------- tick

const RADIO_THRESHOLD = 240;
const TRAIN_THRESHOLD = 150;

function gainXp(s: GameState, orc: Orc, amount: number) {
  if (orc.level >= ORC_MAX_LEVEL) return;
  orc.xp += amount;
  while (orc.level < ORC_MAX_LEVEL && orc.xp >= xpForLevel(orc.level)) {
    orc.xp -= xpForLevel(orc.level);
    orc.level++;
    orc.maxHealth += 8;
    orc.health = Math.min(orc.maxHealth, orc.health + 25);
    orc.happiness = Math.min(100, orc.happiness + 10);
    logEvent(s, `${orc.name} sube al nivel ${orc.level}.`);
  }
}

/** Avanza la simulación dt segundos (mutando el estado). */
export function tick(s: GameState, dt: number, now: number) {
  const d = derived(s);
  const min = dt / 60;

  // Recursos
  (Object.keys(d.prod) as Resource[]).forEach((r) => {
    s.counters.produced[r] += d.prod[r] * min;
  });
  s.resources.comida = clamp(s.resources.comida + d.net.comida * min, 0, d.storage.comida);
  s.resources.agua = clamp(s.resources.agua + d.net.agua * min, 0, d.storage.agua);
  s.resources.energia = clamp(s.resources.energia + d.net.energia * min, 0, d.storage.energia);
  s.resources.oro = Math.max(0, s.resources.oro + d.net.oro * min);
  s.resources.minerales = clamp(s.resources.minerales + d.net.minerales * min, 0, d.storage.minerales);

  const hungry = s.resources.comida <= 0.01;
  const thirsty = s.resources.agua <= 0.01;
  const dormLevels = s.cells.reduce(
    (a, r) => a + (r?.type === "dormitorio" ? r.level : 0), 0,
  );

  for (const orc of s.orcs) {
    const room = orc.room !== null ? s.cells[orc.room] : null;
    const def = room ? ROOMS[room.type] : null;
    const powered = orc.room !== null && d.powered.has(orc.room);

    // XP por trabajar
    if (room && powered) gainXp(s, orc, min * 5);
    else if (!room) gainXp(s, orc, min * 1);

    // Entrenamiento / biblioteca
    if (room && powered && (room.type === "entrenamiento" || room.type === "biblioteca")) {
      const stat: Stat = room.type === "entrenamiento" ? "FUE" : "INT";
      if (orc.stats[stat] < 10) {
        orc.train += dt * (0.5 + 0.05 * effectiveStat(orc, stat));
        if (orc.train >= TRAIN_THRESHOLD) {
          orc.train = 0;
          orc.stats[stat]++;
          logEvent(s, `${orc.name} sube ${stat} a ${orc.stats[stat]}.`);
        }
      }
    }

    // Enfermería y descanso
    if (room && powered && room.type === "enfermeria") {
      orc.health = Math.min(
        orc.maxHealth,
        orc.health + min * 3 * (0.5 + 0.05 * effectiveStat(orc, "CAR")),
      );
    }
    if (room?.type === "dormitorio") {
      orc.health = Math.min(orc.maxHealth, orc.health + min * 0.8);
    }

    // Hambre / sed / regeneración
    if (hungry) orc.health -= min * 0.8;
    if (thirsty) orc.health -= min * 0.8;
    if (!hungry && !thirsty && orc.happiness > 60) {
      orc.health = Math.min(orc.maxHealth, orc.health + min * 0.4);
    }
    orc.health = clamp(orc.health, 1, orc.maxHealth);

    // Felicidad hacia su objetivo
    let target = 65 + Math.min(15, dormLevels * 2);
    if (!room) target -= 15;
    else if (def?.stat && effectiveStat(orc, def.stat) >= 7) target += 15;
    else if (def?.stat && effectiveStat(orc, def.stat) <= 3) target -= 10;
    if (hungry) target -= 35;
    if (thirsty) target -= 35;
    if (!powered && room && def && def.energy > 0) target -= 10;
    target = clamp(target, 0, 100);
    const step = 2 * min;
    orc.happiness += clamp(target - orc.happiness, -step, step);
    orc.happiness = clamp(orc.happiness, 0, 100);
  }

  // Radio: genera candidatos que esperan en lista (6 h para aceptar).
  // Ya no entran solos: el jugador acepta o rechaza desde la Radio.
  ensureState(s);
  const beforeExpiry = s.candidates!.length;
  s.candidates = s.candidates!.filter((cand) => cand.expiresAt > now);
  if (s.candidates.length < beforeExpiry) {
    logEvent(s, "Un candidato se cansó de esperar y se marchó.");
  }
  const radioWorkers = s.orcs.filter((o) => {
    const r = o.room !== null ? s.cells[o.room] : null;
    return r?.type === "radio" && o.room !== null && d.powered.has(o.room);
  });
  if (radioWorkers.length && s.candidates.length < MAX_CANDIDATES) {
    s.radioProgress +=
      dt * radioWorkers.reduce((a, o) => a + 0.5 + 0.05 * effectiveStat(o, "CAR"), 0);
    if (s.radioProgress >= RADIO_THRESHOLD) {
      s.radioProgress = 0;
      const used = new Set([
        ...s.orcs.map((o) => o.name),
        ...s.candidates.map((cand) => cand.name),
      ]);
      const orc = randomOrc(s.nextOrcId++, used);
      s.candidates.push({
        id: orc.id, name: orc.name, level: orc.level, stats: orc.stats,
        skin: orc.skin, hair: orc.hair, expiresAt: now + CANDIDATE_TTL_MS,
      });
      logEvent(s, `${orc.name} captó la señal de la radio y espera ser aceptado.`);
    }
  }

  // Incidentes
  if (!s.incident && now >= s.nextIncidentAt) {
    const built = s.cells
      .map((r, i) => (r ? i : -1))
      .filter((i) => i >= 0 && s.cells[i]?.type !== "almacen");
    if (built.length && s.orcs.length >= 4) {
      const cell = built[Math.floor(Math.random() * built.length)] ?? 0;
      const types: IncidentType[] = ["incendio", "aranas", "invasion"];
      const type = types[Math.floor(Math.random() * types.length)] ?? "aranas";
      const hp = 40 + s.orcs.length * 6;
      s.incident = { type, cell, hp, maxHp: hp, deadline: now + 60_000 };
      const roomName = s.cells[cell] ? ROOMS[s.cells[cell]!.type].name : "una sala";
      logEvent(s, `${INCIDENT_NAMES[type]} en ${roomName}. ¡Defiende la sala!`);
    } else {
      s.nextIncidentAt = now + 60_000;
    }
  }

  if (s.incident) {
    const inc = s.incident;
    const defenders = roomWorkers(s, inc.cell).filter((o) => o.health > 5);
    const dps = defenders.reduce((a, o) => a + effectiveStat(o, "FUE") * 0.35, 0);
    inc.hp -= dps * dt;
    if (defenders.length) {
      const dmg = ((0.25 + s.orcs.length * 0.02) * dt) / defenders.length;
      for (const o of defenders) {
        o.health = Math.max(1, o.health - dmg);
        if (o.health <= 5) {
          o.room = null;
          logEvent(s, `${o.name} huye herido del incidente.`);
        }
      }
    }
    if (inc.hp <= 0) {
      const luck = defenders.reduce((a, o) => a + effectiveStat(o, "SUE"), 0);
      const reward = Math.round(40 + s.orcs.length * 4 + luck * 2 + Math.random() * 30);
      s.resources.oro += reward;
      s.counters.incidentsWon++;
      logEvent(s, `Incidente resuelto. Botín: +${reward} de oro.`);
      s.incident = null;
      s.nextIncidentAt = now + (3 + Math.random() * 4) * 60_000;
    } else if (now >= inc.deadline) {
      const stolenFood = Math.round(s.resources.comida * 0.15);
      const stolenGold = Math.round(s.resources.oro * 0.1);
      s.resources.comida -= stolenFood;
      s.resources.oro -= stolenGold;
      for (const o of s.orcs) o.happiness = Math.max(0, o.happiness - 8);
      logEvent(s, `El incidente causó daños: -${stolenFood} comida, -${stolenGold} oro.`);
      s.incident = null;
      s.nextIncidentAt = now + (3 + Math.random() * 4) * 60_000;
    }
  }

  s.lastSeen = now;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

// ------------------------------------------------------------- offline

export interface OfflineSummary {
  minutes: number;
  gains: Record<Resource, number>;
}

/** Ganancias offline: producción neta, tope 8h al 50%. */
export function applyOffline(s: GameState, now: number): OfflineSummary | null {
  const awayMin = (now - s.lastSeen) / 60_000;
  if (awayMin < 2) {
    s.lastSeen = now;
    return null;
  }
  const minutes = Math.min(awayMin, 8 * 60);
  const d = derived(s);
  const gains: Record<Resource, number> = { comida: 0, agua: 0, energia: 0, oro: 0, minerales: 0 };
  (Object.keys(gains) as Resource[]).forEach((r) => {
    const raw = d.net[r] * minutes * 0.5;
    const before = s.resources[r];
    if (r === "oro") s.resources.oro = Math.max(0, before + raw);
    else s.resources[r] = clamp(before + raw, 0, d.storage[r]);
    gains[r] = s.resources[r] - before;
    s.counters.produced[r] += d.prod[r] * minutes * 0.5;
  });
  s.lastSeen = now;
  ensureState(s);
  s.candidates = s.candidates!.filter((cand) => cand.expiresAt > now);
  if (s.nextIncidentAt < now) s.nextIncidentAt = now + 2 * 60_000;
  if (s.incident) s.incident = null;
  return { minutes, gains };
}

// ------------------------------------------------------------- acciones

export type ActionResult = { ok: boolean; msg: string };

export function buildRoom(s: GameState, cell: number, type: RoomType): ActionResult {
  if (s.cells[cell]) return { ok: false, msg: "Esa celda ya está excavada." };
  const cost = buildCost(s, type);
  if (s.resources.oro < cost) return { ok: false, msg: `Faltan ${cost - Math.floor(s.resources.oro)} de oro.` };
  s.resources.oro -= cost;
  s.cells[cell] = { type, level: 1, invested: cost };
  if (!s.counters.builtTypes.includes(type)) s.counters.builtTypes.push(type);
  logEvent(s, `Construida: ${ROOMS[type].name} (-${cost} oro).`);
  return { ok: true, msg: `${ROOMS[type].name} construida.` };
}

export function upgradeRoom(s: GameState, cell: number): ActionResult {
  const room = s.cells[cell];
  if (!room) return { ok: false, msg: "No hay sala ahí." };
  if (room.level >= ROOM_MAX_LEVEL) return { ok: false, msg: "Nivel máximo alcanzado." };
  const cost = upgradeCost(room);
  if (s.resources.oro < cost) return { ok: false, msg: `Faltan ${cost - Math.floor(s.resources.oro)} de oro.` };
  s.resources.oro -= cost;
  room.invested = roomInvested(room) + cost;
  room.level++;
  logEvent(s, `${ROOMS[room.type].name} mejorada a nivel ${room.level}.`);
  return { ok: true, msg: `${ROOMS[room.type].name} nivel ${room.level}.` };
}

/** Demuele la sala: devuelve el 75% de lo invertido, libera a sus
 *  orcos y la celda vuelve a roca excavable. */
export function demolishRoom(s: GameState, cell: number, now: number): ActionResult {
  const room = s.cells[cell];
  if (!room) return { ok: false, msg: "No hay sala ahí." };
  const refund = demolishRefund(room);
  const name = ROOMS[room.type].name;
  let freed = 0;
  for (const orc of s.orcs) {
    if (orc.room === cell) {
      orc.room = null;
      orc.train = 0;
      freed++;
    }
  }
  if (s.incident && s.incident.cell === cell) {
    s.incident = null;
    s.nextIncidentAt = now + 3 * 60_000;
  }
  s.cells[cell] = null;
  s.resources.oro += refund;
  logEvent(
    s,
    `${name} demolida: +${refund} de oro (75% de lo invertido)${freed ? `, ${freed} orco${freed > 1 ? "s" : ""} sin sala` : ""}.`,
  );
  return { ok: true, msg: `${name} demolida. +${refund} de oro.` };
}

export function assignOrc(s: GameState, orcId: number, cell: number | null): ActionResult {
  const orc = s.orcs.find((o) => o.id === orcId);
  if (!orc) return { ok: false, msg: "Orco no encontrado." };
  if (cell === null) {
    orc.room = null;
    orc.train = 0;
    return { ok: true, msg: `${orc.name} queda sin asignar.` };
  }
  const room = s.cells[cell];
  if (!room) return { ok: false, msg: "Excava una sala primero." };
  if (room.type === "almacen") return { ok: false, msg: "El almacén no tiene puestos." };
  if (orc.room !== cell && roomWorkers(s, cell).length >= MAX_WORKERS) {
    return { ok: false, msg: `${ROOMS[room.type].name} está llena (${MAX_WORKERS} orcos).` };
  }
  orc.room = cell;
  orc.train = 0;
  return { ok: true, msg: `${orc.name} trabaja en ${ROOMS[room.type].name}.` };
}

/** Acepta un candidato de la radio: entra a la tribu si hay cupo;
 *  sin cupo sigue esperando hasta que expire su plazo. */
export function acceptCandidate(s: GameState, candidateId: number, now: number): ActionResult {
  ensureState(s);
  const idx = s.candidates!.findIndex((cand) => cand.id === candidateId);
  if (idx < 0) return { ok: false, msg: "Ese candidato ya no está." };
  const cand = s.candidates![idx]!;
  if (cand.expiresAt <= now) {
    s.candidates!.splice(idx, 1);
    return { ok: false, msg: `${cand.name} se cansó de esperar y se marchó.` };
  }
  const d = derived(s);
  if (s.orcs.length >= d.cap) {
    return {
      ok: false,
      msg: `Sin cupo para ${cand.name}. Construye dormitorios; seguirá esperando.`,
    };
  }
  s.candidates!.splice(idx, 1);
  const orc = makeOrc(cand.id, cand.name, cand.stats, null);
  orc.level = cand.level;
  orc.skin = cand.skin;
  orc.hair = cand.hair;
  s.orcs.push(orc);
  s.counters.recruited++;
  logEvent(s, `${cand.name} se une a la tribu.`);
  return { ok: true, msg: `${cand.name} se une a la tribu.` };
}

export function rejectCandidate(s: GameState, candidateId: number): ActionResult {
  ensureState(s);
  const idx = s.candidates!.findIndex((cand) => cand.id === candidateId);
  if (idx < 0) return { ok: false, msg: "Ese candidato ya no está." };
  const cand = s.candidates![idx]!;
  s.candidates!.splice(idx, 1);
  logEvent(s, `${cand.name} fue rechazado y se marchó.`);
  return { ok: true, msg: `${cand.name} rechazado.` };
}

export function buyItem(s: GameState, itemId: string): ActionResult {
  const item = SHOP.find((i) => i.id === itemId);
  if (!item) return { ok: false, msg: "Ítem no encontrado." };
  if (s.resources.oro < item.price) {
    return { ok: false, msg: `Faltan ${item.price - Math.floor(s.resources.oro)} de oro.` };
  }
  const d = derived(s);
  if (item.kind === "recurso" && item.resource && item.amount) {
    const r = item.resource as "comida" | "agua";
    if (s.resources[r] >= d.storage[r]) {
      return { ok: false, msg: `Almacén de ${RESOURCE_NAMES[r].toLowerCase()} lleno.` };
    }
    s.resources.oro -= item.price;
    const before = s.resources[r];
    s.resources[r] = clamp(before + item.amount, 0, d.storage[r]);
    const gained = Math.floor(s.resources[r] - before);
    return { ok: true, msg: `+${gained} de ${RESOURCE_NAMES[r].toLowerCase()}.` };
  }
  s.resources.oro -= item.price;
  if (item.kind === "sorpresa") {
    const roll = Math.random();
    if (roll < 0.3) {
      const gear = SHOP.filter((i) => i.kind === "equipo");
      const got = gear[Math.floor(Math.random() * gear.length)] ?? gear[0]!;
      s.inventory[got.id] = (s.inventory[got.id] ?? 0) + 1;
      logEvent(s, `Caja sorpresa: ¡${got.name}!`);
      return { ok: true, msg: `¡La caja traía ${got.name}!` };
    }
    if (roll < 0.5) {
      s.inventory["pocion_salud"] = (s.inventory["pocion_salud"] ?? 0) + 2;
      return { ok: true, msg: "¡La caja traía 2 pociones de salud!" };
    }
    if (roll < 0.8) {
      const r = Math.random() < 0.5 ? "comida" : "agua";
      const before = s.resources[r];
      s.resources[r] = clamp(before + 100, 0, d.storage[r]);
      return { ok: true, msg: `¡La caja traía +${Math.floor(s.resources[r] - before)} de ${r}!` };
    }
    const gold = 150 + Math.round(Math.random() * 250);
    s.resources.oro += gold;
    return { ok: true, msg: `¡La caja traía ${gold} de oro!` };
  }
  s.inventory[item.id] = (s.inventory[item.id] ?? 0) + 1;
  return { ok: true, msg: `${item.name} guardado en el inventario.` };
}

export function sellResource(
  s: GameState,
  resource: "comida" | "agua" | "energia" | "minerales",
  qty: number,
  now: number,
): ActionResult {
  const available = Math.floor(s.resources[resource]);
  const sell = Math.min(qty, available);
  if (sell <= 0) return { ok: false, msg: `No tienes ${RESOURCE_NAMES[resource].toLowerCase()} para vender.` };
  const { price } = marketPrice(resource, now);
  const gold = sell * price;
  s.resources[resource] -= sell;
  s.resources.oro += gold;
  s.counters.soldUnits += sell;
  return {
    ok: true,
    msg: `Vendidas ${sell} u. de ${RESOURCE_NAMES[resource].toLowerCase()} por ${gold.toFixed(1)} de oro.`,
  };
}

export function equipItem(s: GameState, orcId: number, itemId: string): ActionResult {
  const orc = s.orcs.find((o) => o.id === orcId);
  const item = SHOP.find((i) => i.id === itemId);
  if (!orc || !item || item.kind !== "equipo" || !item.stat) {
    return { ok: false, msg: "No se puede equipar eso." };
  }
  if ((s.inventory[itemId] ?? 0) <= 0) return { ok: false, msg: "No tienes ese ítem." };
  const previous = orc.equip[item.stat];
  if (previous) s.inventory[previous] = (s.inventory[previous] ?? 0) + 1;
  s.inventory[itemId] = (s.inventory[itemId] ?? 0) - 1;
  orc.equip[item.stat] = itemId;
  s.counters.equipped++;
  return { ok: true, msg: `${orc.name} equipa ${item.name} (+2 ${item.stat}).` };
}

export function usePotion(s: GameState, orcId: number): ActionResult {
  const orc = s.orcs.find((o) => o.id === orcId);
  if (!orc) return { ok: false, msg: "Orco no encontrado." };
  if ((s.inventory["pocion_salud"] ?? 0) <= 0) return { ok: false, msg: "No tienes pociones. Compra en la tienda." };
  if (orc.health >= orc.maxHealth) return { ok: false, msg: `${orc.name} ya está a plena salud.` };
  s.inventory["pocion_salud"] = (s.inventory["pocion_salud"] ?? 0) - 1;
  orc.health = Math.min(orc.maxHealth, orc.health + 50);
  return { ok: true, msg: `${orc.name} recupera salud.` };
}

// ------------------------------------------------------------- objetivos

export interface Objective {
  id: string;
  text: string;
  reward: number;
  progress: (s: GameState) => { cur: number; target: number };
}

export const OBJECTIVES: Objective[] = [
  { id: "granja", text: "Construye una granja de hongos", reward: 80,
    progress: (s) => ({ cur: s.counters.builtTypes.includes("granja") ? 1 : 0, target: 1 }) },
  { id: "pop8", text: "Llega a 8 orcos", reward: 100,
    progress: (s) => ({ cur: s.orcs.length, target: 8 }) },
  { id: "comida300", text: "Produce 300 de comida en total", reward: 100,
    progress: (s) => ({ cur: Math.floor(s.counters.produced.comida), target: 300 }) },
  { id: "forja", text: "Construye una forja", reward: 150,
    progress: (s) => ({ cur: s.counters.builtTypes.includes("forja") ? 1 : 0, target: 1 }) },
  { id: "mina", text: "Construye una mina", reward: 200,
    progress: (s) => ({ cur: s.counters.builtTypes.includes("mina") ? 1 : 0, target: 1 }) },
  { id: "minerales100", text: "Extrae 100 minerales en total", reward: 150,
    progress: (s) => ({ cur: Math.floor(s.counters.produced.minerales ?? 0), target: 100 }) },
  { id: "sala3", text: "Mejora una sala a nivel 3", reward: 150,
    progress: (s) => ({ cur: Math.max(0, ...s.cells.map((r) => r?.level ?? 0)), target: 3 }) },
  { id: "vender100", text: "Vende 100 unidades en el mercado", reward: 120,
    progress: (s) => ({ cur: s.counters.soldUnits, target: 100 }) },
  { id: "incidente1", text: "Gana 1 incidente", reward: 150,
    progress: (s) => ({ cur: s.counters.incidentsWon, target: 1 }) },
  { id: "equipar1", text: "Equipa un ítem a un orco", reward: 100,
    progress: (s) => ({ cur: s.counters.equipped, target: 1 }) },
  { id: "pop14", text: "Llega a 14 orcos", reward: 200,
    progress: (s) => ({ cur: s.orcs.length, target: 14 }) },
  { id: "agua1000", text: "Produce 1.000 de agua en total", reward: 200,
    progress: (s) => ({ cur: Math.floor(s.counters.produced.agua), target: 1000 }) },
  { id: "radio", text: "Construye la radio", reward: 200,
    progress: (s) => ({ cur: s.counters.builtTypes.includes("radio") ? 1 : 0, target: 1 }) },
  { id: "pop20", text: "Llega a 20 orcos", reward: 300,
    progress: (s) => ({ cur: s.orcs.length, target: 20 }) },
  { id: "sala5", text: "Mejora una sala a nivel 5", reward: 400,
    progress: (s) => ({ cur: Math.max(0, ...s.cells.map((r) => r?.level ?? 0)), target: 5 }) },
  { id: "incidente5", text: "Gana 5 incidentes", reward: 400,
    progress: (s) => ({ cur: s.counters.incidentsWon, target: 5 }) },
  { id: "orco10", text: "Sube un orco a nivel 10", reward: 300,
    progress: (s) => ({ cur: Math.max(0, ...s.orcs.map((o) => o.level)), target: 10 }) },
];

export function claimObjective(s: GameState, id: string): ActionResult {
  const obj = OBJECTIVES.find((o) => o.id === id);
  if (!obj) return { ok: false, msg: "Objetivo no encontrado." };
  if (s.objectivesClaimed.includes(id)) return { ok: false, msg: "Ya reclamado." };
  const p = obj.progress(s);
  if (p.cur < p.target) return { ok: false, msg: "Objetivo aún no cumplido." };
  s.objectivesClaimed.push(id);
  s.resources.oro += obj.reward;
  logEvent(s, `Objetivo cumplido: ${obj.text} (+${obj.reward} oro).`);
  return { ok: true, msg: `+${obj.reward} de oro por el objetivo.` };
}
