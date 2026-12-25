// Ghorzun — motor del juego.
// Constantes en ~/workspace/orc-shelter/constants.json. Balance
// 2026-12-20 (pedido del jugador): producción -20% (PROD_MULT 0.8),
// precios que paga el jugador +30% (PRICE_MULT 1.3 en construir,
// mejorar, tienda y entrenamiento; la venta en mercado no cambia),
// almacén +50/nivel, radio máx. 5 candidatos, enemigos +15% vida y
// +20% daño, salas con vida propia que pueden quedar arruinadas.
// Inicio neto con los stats iniciales ajustados: comida/agua
// ≈ +0.07/min, energía ≈ +0.54/min (positivo, verificado por prueba).

export type Stat = "FUE" | "AGI" | "INT" | "CAR" | "SUE" | "EFI";
export type Resource = "comida" | "agua" | "energia" | "oro" | "hierro" | "minerales";
export type RoomType =
  | "cocina" | "destileria" | "generador" | "granja" | "forja" | "taller"
  | "dormitorio" | "entrenamiento" | "biblioteca" | "enfermeria" | "hospital" | "radio"
  | "almacen" | "mina" | "fundicion" | "estar"
  | "torre" | "armeria" | "invernadero" | "laboratorio" | "tesoreria"
  | "guarderia" | "templo" | "prision" | "cerveceria"
  | "clanes" | "expedicion" | "mercado" | "mayordomo";

export const STATS: Stat[] = ["FUE", "AGI", "INT", "CAR", "SUE", "EFI"];
export const STAT_NAMES: Record<Stat, string> = {
  FUE: "Fuerza", AGI: "Agilidad", INT: "Inteligencia", CAR: "Carisma", SUE: "Suerte", EFI: "Eficiencia",
};
export const RESOURCE_NAMES: Record<Resource, string> = {
  comida: "Comida", agua: "Agua", energia: "Energía", oro: "Oro", hierro: "Hierro", minerales: "Minerales",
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
  energy: number; // peso: consumo = 0,20 * energy * nivel /min (v0.206)
  wall: string;
  frame: string;
  desc: string;
}

export const ROOMS: Record<RoomType, RoomDef> = {
  cocina:        { name: "Cocina",          stat: "AGI", prod: "comida",  base: 1.45, cost: 100, energy: 1, wall: "#7a2d12", frame: "#ef7d57", desc: "Produce comida. Rinde con AGI. Desde nv3 consume agua (0,5/min por orco; nv4: 1,0; nv5: 1,5)." },
  destileria:    { name: "Destilería",      stat: "INT", prod: "agua",    base: 1.45, cost: 100, energy: 1, wall: "#14524a", frame: "#41a6f6", desc: "Produce agua. Rinde con INT." },
  generador:     { name: "Generador",       stat: "FUE", prod: "energia", base: 1.5, cost: 120, energy: 0, wall: "#5a4314", frame: "#ffcd75", desc: "Produce energía. Rinde con FUE. No consume." },
  granja:        { name: "Granja de hongos",stat: "AGI", prod: "comida",  base: 1.0, cost: 80,  energy: 1, wall: "#2d5a1e", frame: "#a7f070", desc: "Hongos comestibles. Rinde con AGI." },
  forja:         { name: "Forja",           stat: "FUE", prod: "hierro",     base: 1.6, cost: 170, energy: 2, wall: "#6e2018", frame: "#ffcd75", desc: "Forja armas y gana monedas de hierro. Rinde con FUE. Requiere una mina construida y consume minerales por orco según su nivel (nv1: 0,4/min; nv2: 0,6; nv3: 0,8; nv4: 1,0; nv5: 1,2)." },
  taller:        { name: "Taller",          stat: "INT", prod: "hierro",     base: 1.5, cost: 150, energy: 2, wall: "#43306e", frame: "#73eff7", desc: "Artilugios que se venden por monedas de hierro. Rinde con INT." },
  dormitorio:    { name: "Dormitorio",      stat: null,  prod: null,      base: 0,   cost: 90,  energy: 1, wall: "#55295e", frame: "#d8b98a", desc: "+4 de cupo por nivel. No tiene puestos: nadie se asigna despierto; los orcos con sueño vienen solos a dormir (se reparten entre todos los dormitorios) y descansar cura y alegra." },
  entrenamiento: { name: "Entrenamiento",   stat: "FUE", prod: null,      base: 0,   cost: 150, energy: 1, wall: "#6e3416", frame: "#ef7d57", desc: "Manda un orco: paga monedas de hierro por adelantado según su habilidad y queda bloqueado 30-60 min según el nivel de la sala; al acabar, tirada al azar: FUE, AGI o Eficiencia (+1 exacto). Los orcos sin sala también se apuntan solos si sobra hierro." },
  biblioteca:    { name: "Biblioteca",      stat: "INT", prod: null,      base: 0,   cost: 150, energy: 1, wall: "#2c4478", frame: "#ffcd75", desc: "Manda un orco: paga monedas de hierro por adelantado según su habilidad y queda bloqueado 30-60 min según el nivel de la sala; al acabar, tirada al azar: INT, CAR o SUE (+1 exacto)." },
  enfermeria:    { name: "Enfermería",      stat: "CAR", prod: null,      base: 0,   cost: 160, energy: 1, wall: "#4f5a2c", frame: "#e04a4a", desc: "Cura a los orcos heridos que llegan a sus camillas solo si hay personal presente (médicos o enfermeros del hospital); sin personal no cura. Rinde con CAR." },
  // Hospital (v0.384, orden del usuario): sala premium que
  // cura mucho más rápido que la enfermería consumiendo más
  // recursos; su personal (médico y enfermeros/as) busca a
  // los caídos y los lleva en camilla (máx. 3 caídos por
  // hospital) y atiende también en la enfermería. Personal:
  // orcos nivel 10+ con AGI, INT y CAR mínimo 6.
  hospital:      { name: "Hospital",        stat: "INT", prod: null,      base: 0,   cost: 260, energy: 2, wall: "#1e4a4a", frame: "#e04a4a", desc: "Sala premium: cura mucho más rápido que la enfermería solo si hay personal presente; sin personal no cura, y consume más comida, agua y minerales por paciente. El médico y los enfermeros/as buscan a los orcos caídos y los llevan al hospital (máx. 3 caídos por hospital) si están de humor, y también atienden a los heridos de la enfermería. Personal: orcos nivel 10+ con AGI, INT y CAR mínimo 6. Construirla y mejorarla cuesta hierro y oro." },
  radio:         { name: "Radio",           stat: "CAR", prod: null,      base: 0,   cost: 200, energy: 2, wall: "#14524a", frame: "#73eff7", desc: "Atrae candidatos a la tribu (máx. 5 esperando; un orco CAR 5 tarda ~20 min por candidato en nv1 y ~5 min en nv5: cada nivel acelera la señal x1,4). Rinde con CAR. Solo puede haber 1 radio." },
  almacen:       { name: "Almacén",         stat: null,  prod: null,      base: 0,   cost: 70,  energy: 0, wall: "#5a4314", frame: "#a7f070", desc: "+50 de almacenamiento por nivel. Sin puestos." },
  mina:          { name: "Mina",            stat: "FUE", prod: "minerales", base: 1.6, cost: 250, energy: 2, wall: "#2e2440", frame: "#5ce1ff", desc: "Extrae minerales. Rinde con FUE. Véndelos en el mercado por monedas de hierro." },
  // Fundición (v0.157, orden del usuario): sala tardía y única que
  // refina hierro + minerales en oro, muy despacio y con tope
  // diario. v0.206 (segunda auditoría): base 0,0026 -> 0,0052 y
  // payback HONESTO en /docs con sesiones reales: un orco
  // cualificado (INT 8, EFI 0) en nv1 produce 0,004212/min; el
  // tope diario nv1 (3) manda a las ~12 h, así que 24 h dan 3 de
  // oro y recuperar la compra (30) tarda 10 días SOLO si trabaja
  // al tope cada día. Con sesiones reales de 2 h/día + offline
  // (3 h al 50% = 1,5 h equivalentes) produce ~0,88 de oro/día y
  // el payback real es ~34 días (antes se anunciaban ~10 sin
  // decir que era trabajando 24 h; a 2 h/día eran ~70).
  // Sala de estar (v0.242, orden del usuario): los orcos de
  // break caminan aquí, se sientan, dialogan y recuperan
  // cansancio/felicidad más rápido; al terminar vuelven a su
  // puesto anterior o quedan sin trabajo si ya no está.
  estar:         { name: "Sala de estar",   stat: "CAR", prod: null,      base: 0,   cost: 110, energy: 1, wall: "#4a2438", frame: "#ff9e64", desc: "No es un trabajo y no se asignan orcos: los de break y los sin sala vienen solos aquí a sentarse y dialogar (se reparten con la taberna): recuperan cansancio y felicidad más rápido según el nivel y caben más orcos (nv1: 4, nv5: 12). Al terminar el break vuelven a su puesto anterior; si ya no está disponible, quedan sin trabajo." },
  // Salas v0.242 (orden del usuario «todas»): cada una con mecánica
  // propia en su panel o en el tick; coste en hierro, nv5 hierro+oro.
  torre:         { name: "Estación de vigilancia",stat: "CAR", prod: null,      base: 0,   cost: 140, energy: 1, wall: "#2c3a5e", frame: "#ffcd75", desc: "Los vigías patrullan pasillos y salas buscando enemigos ocultos y detectan invasiones antes (más aviso según nivel). Su CAR mejora la patrulla: más probabilidad de hallar escondites, más hierro por hallazgo y rondas más seguidas. Si atacan una sala sin defensores, salen corriendo con sus armas a defenderla; si ya hay defensores, ayudan desde la estación Sala premium: construirla y mejorarla cuesta hierro y oro." },
  armeria:       { name: "Armería",         stat: "FUE", prod: null,      base: 0,   cost: 180, energy: 1, wall: "#4a2c1e", frame: "#c8c8d8", desc: "Fabrica equipo al azar con hierro y minerales: tiempo base según el nivel con 1 trabajador (nv1: 24 h; nv2: 18 h; nv3: 12 h; nv4: 9 h; nv5: 6 h; máx. 3/día) y cada trabajador presente con buena FUE acelera la fabricación; sin personal se pausa sin perder el avance. Sale común, no común o raro. Avisa cuando un ítem está listo y cuando queda libre para seguir fabricando. Épico, legendario y mítico solo se venden en la tienda por oro, salvo en nv5, donde hay una probabilidad muy baja de épico o legendario Sala premium: construirla y mejorarla cuesta hierro y oro." },
  invernadero:   { name: "Invernadero",     stat: "AGI", prod: "comida",  base: 1.1, cost: 130, energy: 1, wall: "#1e4a2e", frame: "#a7f070", desc: "Cultiva comida e hierbas con luz de cristal. Rinde con AGI y consume agua (0,3/min por orco) Sala premium: construirla y mejorarla cuesta hierro y oro." },
  laboratorio:   { name: "Laboratorio",     stat: "INT", prod: null,      base: 0,   cost: 200, energy: 2, wall: "#2e5a4a", frame: "#73eff7", desc: "Produce pociones variadas con tiempo base según el nivel con 1 trabajador (nv1: cada 24 h; nv2: 18 h; nv3: 12 h; nv4: 9 h; nv5: 6 h; consume minerales y comida, máx. 4/día) y cada trabajador presente con buen INT acelera la producción; sin personal se pausa sin perder el avance. Las guarda en el inventario: vigor, alegría, producción y guardia. Solo trabajan orcos nivel 15+ con INT mínimo 8. Avisa cuando una poción está lista y cuando queda libre para seguir produciendo Sala premium: construirla y mejorarla cuesta hierro y oro." },
  tesoreria:     { name: "Tesorería",       stat: "CAR", prod: null,      base: 0,   cost: 220, energy: 1, wall: "#5a4a14", frame: "#ffcd75", desc: "Deposita y retira hierro desde su panel: el depositado está protegido del robo y genera interés lento. También interés sobre tu oro guardado y protección contra el robo goblin (20% por nivel). Solo trabaja 1 orco: el banquero. Solo puede haber 1 tesorería Sala premium: construirla y mejorarla cuesta hierro y oro." },
  guarderia:     { name: "Guardería",       stat: "CAR", prod: null,      base: 0,   cost: 160, energy: 1, wall: "#5e2c4a", frame: "#ffb3d9", desc: "Los orcos son mamíferos y el embarazo no se puede predecir ni forzar: rara vez dos orcos se coquetean, van juntos a un dormitorio y, tras un tiempo, puede que ella quede embarazada o puede que no. Si hay bebé, la madre no trabaja hasta dar a luz y cuidarlo en la cuna hasta que tenga edad adecuada. El bebé hereda cada habilidad al azar: de la madre, del padre, de ambos o una propia. Con niñeras presentes el embarazo es más probable (+6% por niñera), la gestación y la crianza tardan menos (-15% con 1, -30% con 2) y el bebé nace con mejores habilidades (+1 en 2 habilidades por niñera). Solo trabajan 2 niñeras. Sala premium: construirla y mejorarla cuesta hierro y oro." },
  templo:        { name: "Templo",          stat: "CAR", prod: null,      base: 0,   cost: 170, energy: 1, wall: "#3a2c5e", frame: "#d8b98a", desc: "Los orcos vienen cada cierto tiempo a confesarse, pedir o asistir a misa y salen más felices. Bendición por oro quemado en el Banco: +20 de felicidad a todos, y con el padre presente +4 más por nivel del templo. Con el padre, las visitas son más frecuentes y salen más felices (+4). Solo trabaja 1 orco: el padre. Sala premium: construirla y mejorarla cuesta hierro y oro." },
  prision:       { name: "Prisión",         stat: "FUE", prod: null,      base: 0,   cost: 150, energy: 1, wall: "#2e2e3e", frame: "#8a8aa8", desc: "Captura saqueadores que entran a robar (goblin u orco saqueador) al derrotarlos: conviértelos en orcos o véndelos por hierro desde su panel. Cada policía presente sube la captura (+8%), encarece la venta (+15%) y reduce las fugas (sin policías 3%/h por prisionero, con 1 el 1%/h, con 2 no se fuga nadie). Solo trabajan 2 policías y los orcos sin sala ocupan los puestos libres solos. Sala premium: construirla y mejorarla cuesta hierro y oro." },
  // v0.384: la cervecería ahora es la Taberna (mismo id
  // interno «cerveceria» para no romper partidas): 1
  // tabernero y hasta 3 orcos de break tomando y
  // divirtiéndose; si toman mucho se emborrachan y se caen
  // unos segundos.
  cerveceria:    { name: "Taberna",         stat: "CAR", prod: null,      base: 0,   cost: 140, energy: 1, wall: "#4a3414", frame: "#ff9e64", desc: "Cerveza de cueva: felicidad para todos y breaks más cortos. Solo trabaja 1 tabernero (un orco sin sala ocupa el puesto si está libre) y caben 3 orcos de break tomando y divirtiéndose; si toman mucho se emborrachan y se caen unos segundos. Consume comida y agua Sala premium: construirla y mejorarla cuesta hierro y oro." },
  // Salas v0.349 (orden del usuario): clanes, expedición y
  // mercado viven en salas propias; los botones CLAN y MERCADO
  // salen de la barra (el botón queda solo para comercio).
  clanes:        { name: "Sala de clanes",  stat: "CAR", prod: null,      base: 0,   cost: 160, energy: 1, wall: "#3a2c5e", frame: "#c026d3", desc: "Toda la gestión de clanes en esta sala: crea un clan o únete a uno, ve los refugios de los miembros, el nivel del clan, sus recursos y sus medallas. Los miembros suman defensa aliada y completan juntos la misión semanal de clan por hierro. Con el Heraldo presente la defensa aliada suma +2% por nivel de la sala y la misión semanal rinde +10% de hierro por nivel al reclamarla. Solo trabaja 1 orco: el Heraldo del clan (un orco sin sala ocupa el puesto si está libre). Solo puede haber 1 sala de clanes." },
  expedicion:    { name: "Sala de expedición",stat: "SUE", prod: null,    base: 0,   cost: 150, energy: 1, wall: "#2e4a3a", frame: "#a7f070", desc: "Desde aquí salen las expediciones: manda hasta 4 orcos fuera por botín y sigue en su panel a dónde fueron, cuánto llevan, cuánto les falta, qué han conseguido y su vida. Sin esta sala no salen expediciones. Con el Guía presente al salir, la expedición trae +10% de botín por nivel de la sala y tiene menos heridos (-10% de probabilidad por nivel). Solo trabaja 1 orco: el Guía. Solo puede haber 1 sala de expedición." },
  mercado:       { name: "Mercado",         stat: "CAR", prod: null,      base: 0,   cost: 130, energy: 1, wall: "#5e3414", frame: "#ffcd75", desc: "Aquí se comercializan los recursos: vende minerales, comida, agua y energía por hierro al precio de la hora. Los mercaderes venden solos parte del excedente cuando el precio está bueno: según el nivel, desde +25% sobre el precio base en nv1 hasta +5% en nv5, y venden del 10% al 30% del excedente (más con 2 mercaderes), una vez por hora y recurso, sin tocar la reserva de la tribu. Sin esta sala no se venden recursos; el comercio de ítems entre jugadores sigue en su botón. Solo trabajan 2 orcos. Solo puede haber 1 mercado." },
  fundicion:     { name: "Fundición",       stat: "INT", prod: "oro",       base: 0.0052, cost: 400, energy: 2, wall: "#6e3410", frame: "#ffcd75", desc: "Refina hierro, minerales y agua en oro, muy despacio y con tope diario. Solo con jugador nivel 15+. Cada subida cuesta hierro y oro. Solo trabajan orcos nivel 10+ con mínimo 8 en 3 habilidades. Rinde con INT. Consume 150 de hierro + 75 minerales + 50 de agua por oro." },
  // Mayordomo (v0.470, orden del usuario): sala premium única
  // de automatización. cost=500 solo alimenta el oro premium
  // genérico (500/10=50); el hierro de construir/mejorar es
  // tabla fija (MAYORDOMO_*), sin crecimiento por salas.
  mayordomo:     { name: "Mayordomo",       stat: "CAR", prod: null,      base: 0,   cost: 500, energy: 1, wall: "#2a1e5e", frame: "#ffcd75", desc: "Sala premium única: construirla cuesta 1.000 de hierro + 50 de oro y, activa, consume 1 de oro/día. El mayordomo auto-asigna orcos según su habilidad, cuida comida, agua, sueño y salud, trae defensores y hace huir a los heridos según la vida que elijas. Prioridades y ajustes en su panel. Solo trabaja 1 orco nivel 5+ con INT y CAR mínimo 5. Solo puede haber 1 mayordomo." },
};
export const ROOM_TYPES = Object.keys(ROOMS) as RoomType[];

/** Orden de la lista EXCAVAR SALA, fijado por el jugador:
 *  cocina, destilería, dormitorio, generador, taller, radio, granja,
 *  mina, gym (entrenamiento), forja, biblioteca, enfermería, almacén. */
export const BUILD_ORDER: RoomType[] = [
  "cocina", "destileria", "dormitorio", "generador", "taller", "radio",
  "granja", "mina", "entrenamiento", "forja", "biblioteca", "enfermeria", "hospital",
  "estar", "torre", "armeria", "invernadero", "laboratorio",
  "tesoreria", "guarderia", "templo", "prision", "cerveceria",
  "clanes", "expedicion", "mercado", "mayordomo",
  "almacen", "fundicion",
];

/** Rejilla del refugio: 7 columnas x 3 filas = 21 celdas (antes
 *  8x3 = 24; se eliminó la columna lateral para agrandar las salas).
 *  Las partidas de 24 celdas se migran en ensureState. */
export const GRID_COLS = 7;
/** v0.255: mucha más profundidad: 30 filas = 10 pisos de 3
 *  filas (210 celdas). Las partidas de 21/63 celdas se migran
 *  rellenando roca debajo: ninguna sala ni orco cambia de
 *  celda. Cada piso nuevo tiene su jefe guardián, minerales
 *  mejores en la mina y enemigos más duros. */
export const GRID_ROWS = 31;
/** v0.349 (orden del usuario): cada 9 salas es un piso. 24
 *  pisos x 9 = 216 celdas. Cada piso nuevo exige un nivel de
 *  refugio y romper su losa a pico antes de excavar en él. */
export const FLOOR_CELLS = 9;
export const TOTAL_CELLS = 216;
/** Tamaños de rejilla que una partida guardada puede traer:
 *  24 (8x3 antigua), 21 (7x3), 63 (7x9, v0.242), 210
 *  (7x30, v0.255) y 216 (24 pisos x 9, v0.349). v0.243:
 *  la carga aceptaba solo 21/24, así que una partida ya
 *  migrada a 63 se rechazaba, nacía una nueva y el
 *  autoguardado pisaba la buena. v0.371: lo mismo pasó con
 *  las 216 en los validadores del servidor/web/Space (listas
 *  sueltas sin actualizar) y el guardado falló en el
 *  teléfono desde la v0.349. Toda validación de partida usa
 *  esta lista, nunca tamaños sueltos; si TOTAL_CELLS cambia,
 *  hay que tocar también api/save.js, api/gold.js,
 *  build-web.ts y server/src/actions.ts. */
export const VALID_CELL_COUNTS = [21, 24, 63, 210, TOTAL_CELLS] as const;
export function isValidCellCount(n: unknown): boolean {
  return typeof n === "number" &&
    (VALID_CELL_COUNTS as readonly number[]).includes(n);
}

export interface SaveProgress {
  level: number;
  orcs: number;
  rooms: number;
  roomLevelSum: number;
  lastSeen: number;
  /** Partida recién creada sin progreso (nivel 1, 6 orcos,
   *  4 salas iniciales, nada construido ni reclutado). */
  fresh: boolean;
  score: number;
}

/** Progreso de una partida guardada (JSON u objeto), sin
 *  mutarla. Sirve para elegir la partida buena entre claves
 *  y para que un autoguardado vacío nunca pise una con
 *  progreso (v0.243). Null si no es una partida válida. */
export function saveProgress(raw: unknown): SaveProgress | null {
  type RawSave = {
    version?: unknown; cells?: unknown; orcs?: unknown;
    levelFloor?: unknown; lastSeen?: unknown;
    counters?: { built?: unknown; recruited?: unknown; upgraded?: unknown };
  };
  let parsed: RawSave | null = null;
  try {
    parsed = (typeof raw === "string"
      ? JSON.parse(raw) as unknown
      : raw) as RawSave | null;
  } catch {
    return null;
  }
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.cells) ||
      !isValidCellCount(parsed.cells.length) || !Array.isArray(parsed.orcs))
    return null;
  const rooms = parsed.cells.filter(Boolean) as { level?: unknown }[];
  const roomLevelSum = rooms.reduce(
    (a, r) => a + (typeof r?.level === "number" ? r.level : 1), 0);
  const level = typeof parsed.levelFloor === "number" &&
    Number.isFinite(parsed.levelFloor)
    ? Math.max(1, Math.floor(parsed.levelFloor)) : 1;
  const orcs = parsed.orcs.length;
  const built = Number(parsed.counters?.built) || 0;
  const recruited = Number(parsed.counters?.recruited) || 0;
  const upgraded = Number(parsed.counters?.upgraded) || 0;
  const fresh = level <= 1 && orcs <= 6 && rooms.length <= 4 &&
    built <= 0 && recruited <= 0 && upgraded <= 0 && roomLevelSum <= 4;
  return {
    level, orcs, rooms: rooms.length, roomLevelSum,
    lastSeen: typeof parsed.lastSeen === "number" ? parsed.lastSeen : 0,
    fresh,
    score: level * 100_000 + orcs * 1_000 + rooms.length * 100 +
      roomLevelSum * 10 + built + recruited,
  };
}

/** True si guardar `incoming` pisaría una partida con
 *  progreso con una recién creada vacía (v0.243). */
export function wouldOverwriteProgress(
  existing: unknown, incoming: unknown,
): boolean {
  const prev = saveProgress(existing);
  if (!prev || prev.fresh) return false;
  const next = saveProgress(incoming);
  if (!next || next.fresh) return true;
  // v0.244: tampoco pisa una partida MUCHO mejor (la
  // restaurada nivel 26 frente al autoguardado de la vacía ya
  // jugada un rato, que ya no cuenta como «fresh»). El nivel
  // nunca baja en juego normal, así que un salto de score así
  // solo puede ser una partida vieja/borrada tapando la buena.
  return prev.score > next.score + 50_000;
}
export const FLOOR_COUNT = TOTAL_CELLS / FLOOR_CELLS;
/** Piso de una celda: cada 9 salas es un piso (0 = el primero). */
export function floorOfCell(cell: number): number {
  return Math.floor(cell / FLOOR_CELLS);
}
/** Nivel de refugio requerido para ROMPER el piso (v0.384,
 *  orden del usuario): cada piso pide 5 niveles más que el
 *  anterior: piso 2 = nivel 5, piso 3 = 10, piso 4 = 15,
 *  piso 5 = 20, piso 6 = 25, piso 7 = 30… Los pisos ya
 *  rotos o construidos en partidas anteriores se quedan. */
export function floorRequiredLevel(floor: number): number {
  return floor <= 0 ? 1 : floor * 5;
}
/** Hierro para romper la losa de un piso (v0.384): cada piso
 *  cuesta más hierro que el anterior. */
export function floorBreakIronCost(floor: number): number {
  return floor <= 0 ? 0 : 150 + floor * 100;
}
/** Oro para romper la losa (v0.384): desde el piso 5
 *  (índice 4) pide oro además de hierro, y sube por piso. */
export function floorBreakGoldCost(floor: number): number {
  return floor < 4 ? 0 : 5 + (floor - 3) * 5;
}
/** Pisos VISIBLES en el tablero (v0.384, orden del usuario):
 *  no se muestran pisos que el nivel ni alcanza y el
 *  deslizamiento se detiene donde el nivel alcanza: se ve
 *  hasta el primer piso aún sin desbloquear (p. ej. refugio
 *  nivel 30: pisos 1-7 desbloqueables y se muestra hasta el
 *  8, el que no ha desbloqueado; nada de 16 pisos de roca
 *  inalcanzable debajo). Los pisos ya rotos/construidos en
 *  partidas anteriores siempre se ven, y también el
 *  siguiente a ellos si aún no se veía. */
export function visibleFloorCount(s: GameState): number {
  const level = playerLevel(s);
  let count = 1;
  while (count < FLOOR_COUNT && level >= floorRequiredLevel(count)) count++;
  // count = primer piso sin desbloquear por nivel (se muestra).
  let deepest = 0;
  s.cells.forEach((r, i) => { if (r) deepest = Math.max(deepest, floorOfCell(i)); });
  for (const f of s.brokenFloors ?? []) deepest = Math.max(deepest, f);
  if (s.floorBreak) deepest = Math.max(deepest, s.floorBreak.floor);
  count = Math.max(count + 1, deepest + 2);
  return Math.max(1, Math.min(FLOOR_COUNT, count));
}
/** ¿Está roto el piso? El primero siempre; los demás, cuando
 *  los orcos rompieron su losa a pico. Una sala ya construida
 *  en el piso (partidas anteriores a v0.349) también lo abre. */
export function isFloorBroken(s: GameState, floor: number): boolean {
  if (floor <= 0) return true;
  if ((s.brokenFloors ?? []).includes(floor)) return true;
  return s.cells.some((r, i) => r && floorOfCell(i) === floor);
}
/** Minerales mejores en profundidad (v0.288, auditoría run-3):
 *  +25% por piso bajo el primero (piso 10: x3,25). El x7,75
 *  anterior no tenía contrapeso y rompía la economía profunda. */
export const DEPTH_MINERAL_PER_FLOOR = 0.1;
export function depthMineralMult(cell: number): number {
  return 1 + DEPTH_MINERAL_PER_FLOOR * floorOfCell(cell);
}
/** Piso más profundo con sala construida (enemigos más fuertes). */
export function deepestFloor(s: GameState): number {
  let deep = 0;
  s.cells.forEach((r, i) => { if (r) deep = Math.max(deep, floorOfCell(i)); });
  return deep;
}
export const MAX_WORKERS = 4;
export const ROOM_MAX_LEVEL = 5;
export const ORC_MAX_LEVEL = 50;

// Cupo base 4 + dormitorio inicial (+4) = cupo 8 al empezar (especificación).
// Exportadas para que /docs (build-web.ts) se genere con los números
// reales del juego: si cambian aquí, la guía se actualiza al regenerar.
// Dos monedas (orden del usuario 2026-12-21, v0.112): el HIERRO
// es la moneda de trabajo (excavar, construir, mejorar,
// entrenar, reparar/reconstruir; se gana en forja/taller,
// mercado, botín y misiones) y el ORO es el recurso valioso y
// escaso (tienda y servicios premium; solo algunas misiones
// difíciles, jefes y logros dan un poco). Un usuario nuevo
// empieza con solo 10 de oro y 600 de hierro: con 600 alcanza
// para las primeras salas (la 5ª cuesta ~182 de hierro, la 6ª
// ~204 y la 7ª ~228 según el tipo; simulación en /docs).
export const START = { comida: 60, agua: 60, energia: 40, oro: 10, hierro: 600, minerales: 0, cap: 4 };
export const CONSUMPTION = 0.26; // comida y agua por orco/min
/** Consumo de energía por nivel y peso de sala. v0.206
 *  (crítico de la segunda auditoría): 0,35 -> 0,20 y generador
 *  base 1,0 -> 1,5. Antes un refugio completo consumía
 *  ~38,5/min y dos generadores daban ~24,9: al llegar a 0 se
 *  apagaba TODO y la partida podía quedar irrecuperable. Ahora
 *  el refugio completo se alimenta (consumo ~22/min frente a
 *  ~37/min de dos generadores nv5) y, si aun así falta energía,
 *  derived() degrada por prioridad sin soft-lock. */
export const ENERGY_PER_LEVEL = 0.2;
export const STORAGE_BASE: Record<"comida" | "agua" | "energia" | "minerales", number> = {
  comida: 200, agua: 200, energia: 150, minerales: 200,
};
/** Multiplicadores de economía (producción por nivel, coste de
 *  construir según salas ya excavadas y coste de mejorar). */
export const UPGRADE_PROD_MULT = 1.4;
export const BUILD_COST_GROWTH = 1.045; // v0.288: 210 celdas alcanzables
export const UPGRADE_COST_MULT = 1.9;
/** Balance 2026-12-20: producción de todas las salas productoras
 *  -20% y precios que paga el jugador +30% (construir, mejorar,
 *  tienda, entrenamiento/biblioteca). La venta en el mercado y las
 *  recompensas no cambian. */
/** Corrección de auditoría 2026-12-21 (balance temprano): la
 *  producción sube de x0,8 a x0,9 y el taller de 0,7 a 0,85 de
 *  base, mientras las recompensas de misiones bajan (diarias
 *  x0,6, semanales x0,7): producir importa desde el principio
 *  (inicio neto comida/agua +0,31/min en vez de +0,07; taller con
 *  2 orcos INT 3 ~0,99 oro/min en vez de 0,73; misiones ~299 oro/día de
 *  valor esperado en vez de ~469). */
export const PROD_MULT = 0.9;
export const PRICE_MULT = 1.3;
/** Almacenamiento extra por nivel de Almacén (antes 200). */
export const STORAGE_PER_LEVEL = 50;
/** Fluctuación horaria del mercado: precio base ±35%. */
export const MARKET_FLUCTUATION = 0.35;
/** Tasa de producción offline (50% de la neta, tope OFFLINE_CAP_MIN). */
export const OFFLINE_RATE = 0.5;

export type ShopCategory = "equipo" | "consumibles" | "recursos" | "cajas" | "mejoras";

/** Rareza del equipo (v0.268): común, no común y raro salen de
 *  la armería; épico, legendario y mítico solo de la tienda en
 *  oro (salvo el % muy bajo de épico/legendario en armería nv5). */
export type Rarity = "comun" | "poco_comun" | "raro" | "epico" | "legendario" | "mitico";
export const RARITY_NAMES: Record<Rarity, string> = {
  comun: "Común", poco_comun: "No común", raro: "Raro",
  epico: "Épico", legendario: "Legendario", mitico: "Mítico",
};

export interface ShopItem {
  id: string;
  name: string;
  price: number;
  desc: string;
  kind: "recurso" | "pocion" | "equipo" | "sorpresa" | "consumible" | "mejora";
  category: ShopCategory;
  icon: string;
  stat?: Stat;
  /** Bono de habilidad del equipo (por defecto +2). */
  bonus?: number;
  /** Vida máxima extra mientras el equipo está puesto. */
  maxHealthBonus?: number;
  /** Felicidad objetivo extra mientras el equipo está puesto. */
  happinessBonus?: number;
  resource?: Resource;
  amount?: number;
  /** Mejora permanente: máximo de veces que se puede comprar. */
  maxStacks?: number;
  /** Mejora con precio creciente: cada compra cuesta
   *  price x priceGrowth^(ya compradas) (sumidero de oro tardío). */
  priceGrowth?: number;
  /** Ítem raro de la caja de bienvenida de referidos. */
  rare?: boolean;
  /** Consumible que se usa sobre UN orco (desde su ficha). */
  targetOrc?: boolean;
  /** Rareza (solo equipo). */
  rarity?: Rarity;
  /** No se vende en la tienda: sale de la armería (v0.268). */
  armoryOnly?: boolean;
  /** No se vende en la tienda: lo produce el laboratorio. */
  labOnly?: boolean;
}

/**
 * Catálogo de la tienda (reorganizado 2026-12-21 con más ítems).
 * Precios auditados contra el mercado: vender en el mercado paga
 * como máximo base x1,35 (comida/agua 0,81, energía 0,675,
 * minerales 2,025 por unidad), así que todo recurso comprable
 * cuesta más por unidad que ese máximo (comida/agua 59/50 = 1,18;
 * energía 65/50 = 1,30; minerales 78/25 = 3,12; banquete/barril
 * 130/120 = 1,08): no hay arbitraje tienda -> mercado. El equipo
 * y los consumibles no se pueden vender, y ninguna caja devuelve
 * en oro directo más de su precio en valor esperado (la sorpresa:
 * EV ~377 en valor de tienda por 390, oro directo esperado 112,5).
 *
 * Revisión de precios 2026-12-21 (orden del usuario, simulación
 * en /docs y constants.json): el Cofre de guerra valía ~740 en
 * valor de tienda por 590 (dominaba comprar equipo +3 y poción
 * por separado) y sube a 700; las Provisiones valían ~241 por
 * 200 y suben a 225; la Antena imán (candidato al instante)
 * sube 260 -> 350; el Festín pasa a precio según tribu
 * (100 + 5/orco: con 64 orcos costaba lo mismo que con 6). A la
 * baja, equipo flojo frente al +2 clásico (195, ~+13% de
 * producción en su sala): Guantes 260 -> 170 (+4% en cualquier
 * sala), Escudo 260 -> 220, Tambor 240 -> 190 y Colmillo
 * 195 -> 160 (SUE solo suma +2 de oro por punto y enemigo).
 */
// Revisión de precios v0.122 (contra ingreso ~0,78 oro/día nv1,
// ~5,69 nv10, ~7,06 nv26 y 1 oro = 0,05 ETH Sepolia desde
// v0.123): equipo +2 de 12 a 8 de oro (0,40 ETH; un usuario
// nuevo con 10 de oro ya puede comprar una pieza), +3 de 25
// a 18 (0,90 ETH), poción de salud
// 3->2, poción mayor 6->4, caja de provisiones 10->8 (valía
// menos que las cajas sueltas), caja sorpresa 20->15 y cofre de
// guerra 35->28 (su contenido en oro bajó con el equipo). El
// resto (recursos de emergencia, mejoras permanentes y
// sumideros tardíos) se mantiene: son compras ocasionales o
// permanentes, no gasto diario. Tabla final oro/ETH en /docs.
export const SHOP: ShopItem[] = [
  // Equipo +2 (clásico) y variantes con efectos distintos
  { id: "hacha_hierro", name: "Hacha de hierro", price: 8, desc: "+2 FUE al orco que la lleve", kind: "equipo", category: "equipo", icon: "hacha", stat: "FUE", rare: true , rarity: "poco_comun", armoryOnly: true },
  { id: "amuleto_chaman", name: "Amuleto de chamán", price: 8, desc: "+2 INT al orco que lo lleve", kind: "equipo", category: "equipo", icon: "amuleto", stat: "INT", rare: true , rarity: "poco_comun", armoryOnly: true },
  { id: "botas_rapidas", name: "Botas rápidas", price: 8, desc: "+2 AGI al orco que las lleve", kind: "equipo", category: "equipo", icon: "botas", stat: "AGI", rare: true , rarity: "poco_comun", armoryOnly: true },
  { id: "collar_jefe", name: "Collar de jefe", price: 8, desc: "+2 CAR al orco que lo lleve", kind: "equipo", category: "equipo", icon: "collar", stat: "CAR", rare: true , rarity: "poco_comun", armoryOnly: true },
  { id: "colmillo_suerte", name: "Colmillo de la suerte", price: 7, desc: "+2 SUE al orco que lo lleve (más botín al derrotar enemigos)", kind: "equipo", category: "equipo", icon: "colmillo", stat: "SUE" , rarity: "poco_comun", armoryOnly: true },
  { id: "guantes_obrero", name: "Guantes de obrero", price: 8, desc: "+2 Eficiencia al orco que los lleve (+4% de producción en cualquier sala)", kind: "equipo", category: "equipo", icon: "guantes", stat: "EFI" , rarity: "poco_comun", armoryOnly: true },
  { id: "escudo_hueso", name: "Escudo de hueso", price: 10, desc: "+1 FUE y +40 de vida máxima mientras lo lleve puesto", kind: "equipo", category: "equipo", icon: "escudo", stat: "FUE", bonus: 1, maxHealthBonus: 40 , rarity: "raro", armoryOnly: true },
  { id: "tambor_guerra", name: "Tambor de guerra", price: 8, desc: "+1 CAR y +10 de felicidad al orco que lo lleve", kind: "equipo", category: "equipo", icon: "tambor", stat: "CAR", bonus: 1, happinessBonus: 10 , rarity: "raro", armoryOnly: true },
  // Equipo superior +3
  { id: "hacha_guerra", name: "Hacha de guerra", price: 18, desc: "+3 FUE al orco que la lleve", kind: "equipo", category: "equipo", icon: "hacha", stat: "FUE", bonus: 3 , rarity: "epico" },
  { id: "cetro_arcano", name: "Cetro arcano", price: 18, desc: "+3 INT al orco que lo lleve", kind: "equipo", category: "equipo", icon: "cetro", stat: "INT", bonus: 3 , rarity: "epico" },
  { id: "botas_viento", name: "Botas del viento", price: 18, desc: "+3 AGI al orco que las lleve", kind: "equipo", category: "equipo", icon: "botas", stat: "AGI", bonus: 3 , rarity: "epico" },
  { id: "manto_jefe", name: "Manto de jefe", price: 18, desc: "+3 CAR al orco que lo lleve", kind: "equipo", category: "equipo", icon: "collar", stat: "CAR", bonus: 3 , rarity: "epico" },
  // Equipo común +1 (solo armería, v0.268)
  { id: "hacha_tosca", name: "Hacha tosca", price: 4, desc: "+1 FUE al orco que la lleve", kind: "equipo", category: "equipo", icon: "hacha", stat: "FUE", bonus: 1, rarity: "comun", armoryOnly: true },
  { id: "amuleto_hueso", name: "Amuleto de hueso", price: 4, desc: "+1 INT al orco que lo lleve", kind: "equipo", category: "equipo", icon: "amuleto", stat: "INT", bonus: 1, rarity: "comun", armoryOnly: true },
  { id: "botas_cuero", name: "Botas de cuero", price: 4, desc: "+1 AGI al orco que las lleve", kind: "equipo", category: "equipo", icon: "botas", stat: "AGI", bonus: 1, rarity: "comun", armoryOnly: true },
  { id: "collar_dientes", name: "Collar de dientes", price: 4, desc: "+1 CAR al orco que lo lleve", kind: "equipo", category: "equipo", icon: "collar", stat: "CAR", bonus: 1, rarity: "comun", armoryOnly: true },
  { id: "colmillo_roto", name: "Colmillo roto", price: 4, desc: "+1 SUE al orco que lo lleve (más botín al derrotar enemigos)", kind: "equipo", category: "equipo", icon: "colmillo", stat: "SUE", bonus: 1, rarity: "comun", armoryOnly: true },
  { id: "guantes_remendados", name: "Guantes remendados", price: 4, desc: "+1 Eficiencia al orco que los lleve (+2% de producción en cualquier sala)", kind: "equipo", category: "equipo", icon: "guantes", stat: "EFI", bonus: 1, rarity: "comun", armoryOnly: true },
  // Equipo raro con extra (solo armería, v0.268)
  { id: "hacha_reforzada", name: "Hacha reforzada", price: 12, desc: "+2 FUE y +25 de vida máxima mientras la lleve puesta", kind: "equipo", category: "equipo", icon: "hacha", stat: "FUE", bonus: 2, maxHealthBonus: 25, rarity: "raro", armoryOnly: true },
  { id: "cetro_cristal", name: "Cetro de cristal", price: 12, desc: "+2 INT y +10 de felicidad al orco que lo lleve", kind: "equipo", category: "equipo", icon: "cetro", stat: "INT", bonus: 2, happinessBonus: 10, rarity: "raro", armoryOnly: true },
  { id: "botas_sombra", name: "Botas de sombra", price: 12, desc: "+2 AGI y +10 de felicidad al orco que las lleve", kind: "equipo", category: "equipo", icon: "botas", stat: "AGI", bonus: 2, happinessBonus: 10, rarity: "raro", armoryOnly: true },
  { id: "manto_piel", name: "Manto de piel", price: 12, desc: "+2 CAR y +25 de vida máxima mientras lo lleve puesto", kind: "equipo", category: "equipo", icon: "collar", stat: "CAR", bonus: 2, maxHealthBonus: 25, rarity: "raro", armoryOnly: true },
  // Equipo legendario +4 y mítico +5 (solo tienda en oro, v0.268)
  { id: "hacha_ancestral", name: "Hacha ancestral", price: 42, desc: "+4 FUE al orco que la lleve", kind: "equipo", category: "equipo", icon: "hacha", stat: "FUE", bonus: 4, rarity: "legendario" },
  { id: "cetro_vacio", name: "Cetro del vacío", price: 42, desc: "+4 INT al orco que lo lleve", kind: "equipo", category: "equipo", icon: "cetro", stat: "INT", bonus: 4, rarity: "legendario" },
  { id: "botas_tormenta", name: "Botas de tormenta", price: 42, desc: "+4 AGI al orco que las lleve", kind: "equipo", category: "equipo", icon: "botas", stat: "AGI", bonus: 4, rarity: "legendario" },
  { id: "corona_jefe", name: "Corona del jefe", price: 42, desc: "+4 CAR al orco que la lleve", kind: "equipo", category: "equipo", icon: "collar", stat: "CAR", bonus: 4, rarity: "legendario" },
  { id: "guantes_titan", name: "Guantes de titán", price: 42, desc: "+4 Eficiencia al orco que los lleve (+8% de producción en cualquier sala)", kind: "equipo", category: "equipo", icon: "guantes", stat: "EFI", bonus: 4, rarity: "legendario" },
  { id: "colmillo_dragon", name: "Colmillo de dragón", price: 42, desc: "+4 SUE al orco que lo lleve (más botín al derrotar enemigos)", kind: "equipo", category: "equipo", icon: "colmillo", stat: "SUE", bonus: 4, rarity: "legendario" },
  { id: "hacha_montana", name: "Hacha de la montaña", price: 95, desc: "+5 FUE y +40 de vida máxima mientras la lleve puesta", kind: "equipo", category: "equipo", icon: "hacha", stat: "FUE", bonus: 5, maxHealthBonus: 40, rarity: "mitico" },
  { id: "cetro_estrella", name: "Cetro de estrella", price: 95, desc: "+5 INT y +15 de felicidad al orco que lo lleve", kind: "equipo", category: "equipo", icon: "cetro", stat: "INT", bonus: 5, happinessBonus: 15, rarity: "mitico" },
  { id: "botas_vacio", name: "Botas del vacío", price: 95, desc: "+5 AGI y +15 de felicidad al orco que las lleve", kind: "equipo", category: "equipo", icon: "botas", stat: "AGI", bonus: 5, happinessBonus: 15, rarity: "mitico" },
  { id: "manto_rey", name: "Manto del rey orco", price: 95, desc: "+5 CAR y +40 de vida máxima mientras lo lleve puesto", kind: "equipo", category: "equipo", icon: "collar", stat: "CAR", bonus: 5, maxHealthBonus: 40, rarity: "mitico" },
  // Consumibles (inventario; se usan desde la ficha del orco o la tienda)
  { id: "pocion_salud", name: "Poción de salud", price: 2, desc: "+50 de salud a un orco (desde su ficha). Revive a un orco caído con el 15% de vida", kind: "pocion", category: "consumibles", icon: "pocion", targetOrc: true },
  { id: "pocion_mayor", name: "Poción mayor", price: 4, desc: "+120 de salud y +20 de felicidad a un orco (desde su ficha). Revive a un caído con el 30% de vida", kind: "consumible", category: "consumibles", icon: "pocion", targetOrc: true },
  // Pociones del laboratorio (v0.268): no se venden, las produce
  // la sala cada cierto tiempo y quedan en el inventario.
  { id: "pocion_vigor", name: "Poción de vigor", price: 3, desc: "Un orco pierde 50 de cansancio y 30 de sueño (desde su ficha)", kind: "consumible", category: "consumibles", icon: "pocion", targetOrc: true, labOnly: true },
  { id: "pocion_alegria", name: "Poción de alegría", price: 3, desc: "+30 de felicidad a un orco (desde su ficha)", kind: "consumible", category: "consumibles", icon: "pocion", targetOrc: true, labOnly: true },
  { id: "pocion_produccion", name: "Poción de producción", price: 5, desc: "+20% de producción de todas las salas durante 30 min (se usa desde la tienda)", kind: "consumible", category: "consumibles", icon: "pocion", labOnly: true },
  { id: "elixir_guardia", name: "Elixir de guardia", price: 5, desc: "Los defensores hacen +25% de daño a los enemigos durante 30 min (se usa desde la tienda)", kind: "consumible", category: "consumibles", icon: "pocion", labOnly: true },
  // Tónico de XP retirado 2026-12-21: rompía la regla del jugador
  // «XP solo trabajando». Los que queden en inventarios se
  // convierten en 180 de oro en ensureState, sin perder valor.
  { id: "festin_tribu", name: "Festín de la tribu", price: 8, desc: "Toda la tribu: +25 de felicidad y +15 de salud (se usa desde la tienda). Precio en oro según el tamaño de la tribu: 4 + 1 por cada 8 orcos", kind: "consumible", category: "consumibles", icon: "comida" },
  { id: "kit_reparacion", name: "Kit de reparación", price: 10, desc: "Reparte 80 de vida en total entre las salas dañadas, sin reconstruir las arruinadas (se usa desde la tienda)", kind: "consumible", category: "consumibles", icon: "martillo" },
  { id: "antena_imant", name: "Antena imán", price: 15, desc: "Atrae un candidato de radio al instante si hay radio y hueco en la lista (se usa desde la tienda)", kind: "consumible", category: "consumibles", icon: "antena" },
  // Recursos instantáneos
  { id: "caja_comida", name: "Caja de comida", price: 3, desc: "+50 de comida al instante", kind: "recurso", category: "recursos", icon: "comida", resource: "comida", amount: 50 },
  { id: "caja_agua", name: "Caja de agua", price: 3, desc: "+50 de agua al instante", kind: "recurso", category: "recursos", icon: "agua", resource: "agua", amount: 50 },
  { id: "caja_energia", name: "Batería de energía", price: 3, desc: "+50 de energía al instante", kind: "recurso", category: "recursos", icon: "energia", resource: "energia", amount: 50 },
  { id: "caja_minerales", name: "Saco de minerales", price: 4, desc: "+25 minerales al instante (para la forja)", kind: "recurso", category: "recursos", icon: "minerales", resource: "minerales", amount: 25 },
  { id: "banquete", name: "Banquete de hongos", price: 6, desc: "+120 de comida al instante", kind: "recurso", category: "recursos", icon: "comida", resource: "comida", amount: 120 },
  { id: "barril_agua", name: "Barril de agua", price: 6, desc: "+120 de agua al instante", kind: "recurso", category: "recursos", icon: "agua", resource: "agua", amount: 120 },
  // Cajas
  { id: "caja_recursos", name: "Caja de provisiones", price: 8, desc: "+80 de comida, +80 de agua y +40 de energía al instante", kind: "sorpresa", category: "cajas", icon: "cofre" },
  { id: "caja_sorpresa", name: "Caja sorpresa", price: 18, desc: "30% equipo +3 · 25% 100-250 de hierro · 20% equipo +2 · 15% 3 pociones mayores · 10% recursos grandes. Valor esperado ~11 de oro en ítems + ~44 de hierro: por debajo del precio, comprar directo sale mejor", kind: "sorpresa", category: "cajas", icon: "sorpresa" },
  { id: "cofre_guerra", name: "Cofre de guerra", price: 35, desc: "Un equipo +3 al azar, una poción mayor y 50–150 de hierro. Valor esperado ~22 de oro en ítems + ~100 de hierro: por debajo del precio, comprar directo sale mejor", kind: "sorpresa", category: "cajas", icon: "cofre" },
  // Mejoras permanentes del refugio (con tope de compras)
  { id: "antorchas_eternas", name: "Antorchas eternas", price: 18, desc: "Permanente: +5 de felicidad objetivo para toda la tribu (máx. 3)", kind: "mejora", category: "mejoras", icon: "llama", maxStacks: 3 },
  { id: "estandarte_clan", name: "Estandarte del clan", price: 28, desc: "Permanente: +5% de producción de hierro (forja y taller) (máx. 2)", kind: "mejora", category: "mejoras", icon: "estandarte", maxStacks: 2 },
  { id: "cristales_luz", name: "Cristales de luz", price: 22, desc: "Permanente: −10% de consumo de energía de las salas (máx. 2)", kind: "mejora", category: "mejoras", icon: "minerales", maxStacks: 2 },
  // Sumideros de oro de partida avanzada (auditoría 2026-12-21):
  // precio creciente por compra, topes altos.
  { id: "decoracion_cueva", name: "Decoración de la cueva", price: 40, desc: "Permanente: +3 de felicidad objetivo para toda la tribu (máx. 8, precio creciente)", kind: "mejora", category: "mejoras", icon: "estandarte", maxStacks: 8, priceGrowth: 1.45 },
  { id: "almacen_reforzado", name: "Almacén reforzado", price: 60, desc: "Permanente: +100 de almacenamiento de cada recurso (máx. 5, precio creciente)", kind: "mejora", category: "mejoras", icon: "cofre", maxStacks: 5, priceGrowth: 1.7 },
  { id: "sala_trofeos", name: "Sala de trofeos", price: 75, desc: "Permanente: +2% de producción de hierro (forja y taller) (máx. 5, precio creciente)", kind: "mejora", category: "mejoras", icon: "colmillo", maxStacks: 5, priceGrowth: 1.8 },
  { id: "corazon_montana", name: "Corazón de la montaña", price: 180, desc: "Permanente: +10% de producción de todas las salas (máx. 3, precio creciente)", kind: "mejora", category: "mejoras", icon: "minerales", maxStacks: 3, priceGrowth: 2.2 },
];

/** Precio real de un ítem para esta partida: las mejoras con
 *  precio creciente encarecen cada compra (sumidero tardío) y el
 *  Festín cuesta según el tamaño de la tribu (100 + 5 por orco:
 *  6 orcos = 130, 24 = 220, 64 = 420; antes 220 fijos y con una
 *  tribu grande era casi gratis para lo que da). */
export function shopPrice(s: GameState, item: ShopItem): number {
  if (item.id === "festin_tribu") return 4 + Math.ceil(s.orcs.length / 8);
  if (item.kind !== "mejora" || !item.priceGrowth) return item.price;
  const owned = s.upgrades?.[item.id] ?? 0;
  return Math.round(item.price * Math.pow(item.priceGrowth, owned));
}

/** Máximo de ítems por transacción (v0.186, orden del
 *  usuario): una sola quema por el total y entrega de todos. */
export const MAX_BUY_QTY = 5;

/** Precio total exacto de comprar `qty` ítems de una vez: las
 *  mejoras con crecimiento encarecen cada unidad sucesiva. */
export function shopPriceTotal(
  s: GameState, item: ShopItem, qty: number,
): number {
  const n = Math.max(1, Math.min(MAX_BUY_QTY, Math.floor(qty) || 1));
  if (item.kind !== "mejora" || !item.priceGrowth)
    return shopPrice(s, item) * n;
  const owned = s.upgrades?.[item.id] ?? 0;
  let total = 0;
  for (let i = 0; i < n; i++)
    total += Math.round(item.price * Math.pow(item.priceGrowth, owned + i));
  return total;
}

/**
 * Tabla de la caja sorpresa (390 de oro), visible en tienda y
 * /docs. Valor esperado en valor de tienda ~378 (antes ~166: se
 * sentía como estafa). Sin arbitraje: el oro directo esperado es
 * 112,5 y lo vendible en mercado de la mejor tirada de recursos
 * vale como mucho ~293 al precio máximo del mercado.
 */
/** Tabla de la caja sorpresa (v0.122): cuesta 15 de oro;
 *  `value` es el valor en tienda del premio (el de hierro es
 *  hierro, no oro: EV ~112,5 de hierro + ~11,1 de oro en
 *  ítems, tras bajar equipo +3 a 18, +2 a 8 y la poción mayor
 *  a 4; antes 20 de oro con EV ~15 en ítems). */
export const CAJA_SORPRESA_TABLE = [
  { chance: 30, prize: "equipo_mas3", value: 18 },
  { chance: 25, prize: "hierro_100_250", value: 175 },
  { chance: 20, prize: "equipo_mas2", value: 8 },
  { chance: 15, prize: "pociones_mayores", value: 12 },
  { chance: 10, prize: "recursos_grandes", value: 23 },
] as const;
/** EV en valor de tienda SOLO de los premios en ítems de oro
 *  (el hierro va aparte): ~11,1 de oro frente a precio 18. */
export const CAJA_SORPRESA_EV_ITEMS =
  0.3 * 18 + 0.2 * 8 + 0.15 * 12 + 0.1 * 23;
/** EV de hierro de la caja sorpresa: 25% de 100-250 = ~43,75. */
export const CAJA_SORPRESA_EV_IRON = 0.25 * 175;
export const CAJA_SORPRESA_EV = Math.round(
  CAJA_SORPRESA_TABLE.reduce((a, r) => a + (r.chance / 100) * r.value, 0),
);
/** Cofre de guerra (v0.134): precio 35; EV ~22 de oro en ítems
 *  (equipo +3 = 18 + poción mayor = 4) + ~100 de hierro
 *  (50-150). Por debajo del precio: no domina comprar directo
 *  (antes 28 con ~22 en ítems + ~200 de hierro). */
export const COFRE_GUERRA_EV_ITEMS = 18 + 4;
export const COFRE_GUERRA_EV_IRON = 100;

/** Excedente sobre el almacén: no se pierde en silencio, se
 *  convierte en monedas de hierro a este % del precio base de
 *  mercado. */
export const OVERFLOW_IRON_RATE = 0.25;
/** Alias histórico (el excedente ya no da oro). */
export const OVERFLOW_GOLD_RATE = OVERFLOW_IRON_RATE;

export const MARKET_BASE: Record<"comida" | "agua" | "energia" | "minerales", number> = {
  comida: 0.6, agua: 0.6, energia: 0.5, minerales: 1.5,
};

/** Referidos (v0.112): quien invita gana este % del HIERRO que
 *  generen sus referidos (ver goldGeneratedTotal, que ahora
 *  cuenta hierro generado); quien entra con un código recibe
 *  una caja de hierro aleatoria entre min y max + UN ítem raro
 *  sin oro gratis (v0.206, anti-alt). Los saldos ya
 *  ganados se conservan 1:1 como hierro al reclamar.
 *  Ítems raros = el equipo +2 de la tienda. */
export const REFERRAL_RATE = 0.05;
export const REFERRAL_WELCOME_IRON_MIN = 100;
export const REFERRAL_WELCOME_IRON_MAX = 2500;
/** Alias históricos: el servidor sigue enviando el importe en
 *  el campo `gold`, pero ya es hierro. */
export const REFERRAL_WELCOME_GOLD_MIN = REFERRAL_WELCOME_IRON_MIN;
export const REFERRAL_WELCOME_GOLD_MAX = REFERRAL_WELCOME_IRON_MAX;
export const REFERRAL_WELCOME_GOLD_CHANCE = 0;
export const REFERRAL_WELCOME_GOLD_MIN_BONUS = 0;
export const REFERRAL_WELCOME_GOLD_MAX_BONUS = 0;

/** Sin oro de bienvenida (v0.206, anti-alt): una wallet alterna
 *  no recibe oro gratis vendible/minteable; la caja es hierro
 *  por tramos + ítem raro. Se conserva la función para no
 *  romper importaciones antiguas. */
export function welcomeGoldBonus(_welcomeId: string): number {
  return 0;
}

/** Salas nivel 5 que consumen un poco de ORO por minuto para
 *  funcionar a pleno rendimiento (v0.112). Sin oro rinden a la
 *  mitad (forja/taller producen la mitad, la radio capta a
 *  mitad de velocidad y la enfermería cura la mitad) y el HUD
 *  y el panel de la sala lo avisan. Solo consumen con orcos
 *  presentes trabajando, como la energía. */
export const GOLD_UPKEEP_LV5: Partial<Record<RoomType, number>> = {
  forja: 0.005,
  taller: 0.005,
  radio: 0.004,
  enfermeria: 0.0025,
  hospital: 0.005,
};
/** Upkeep total con las 4 salas nv5 ocupadas (v0.134, alto 5):
 *  0,0165 oro/min = ~0,99 oro/h, la mitad que antes (~1,98/h),
 *  contra un ingreso de ~7 oro/día de misiones difíciles: unas
 *  7 h de juego con todo a nv5 consumen el ingreso de un día,
 *  no 3,5 h como antes. Sin oro rinden a la mitad igual. */
export const GOLD_UPKEEP_LV5_TOTAL_PER_HOUR =
  Object.values(GOLD_UPKEEP_LV5).reduce((a, b) => a + (b ?? 0), 0) * 60;
/** Fundición (v0.157; requisito subido en v0.339 por orden del
 *  usuario): requisitos y economía exacta. El
 *  jugador necesita nivel 15 para comprarla; cada orco necesita
 *  nivel 10+ y mínimo 8 en 3 habilidades (valores base, sin
 *  contar equipo; antes nivel 6+ y mínimo 5).
 *  Construir y cada subida cuestan hierro (fórmula normal de
 *  salas) Y oro (tabla fija). Consume hierro, minerales Y agua
 *  por oro producido (v0.161, orden del usuario: el agua enfría
 *  la fundición); sin cualquiera de los tres insumos no
 *  produce. Tope diario de oro por
 *  nivel de sala (día UTC): ni con 4 orcos se pasa del tope. */
export const FUNDICION_PLAYER_LEVEL = 15;
/** Nivel mínimo de jugador para VENDER oro en el Banco
 *  (v0.315, orden del usuario). Comprar y gastar no cambian. */
export const SELL_GOLD_MIN_PLAYER_LEVEL = 15;
export const FUNDICION_ORC_LEVEL = 10;
export const FUNDICION_SKILL_MIN = 8;
export const FUNDICION_SKILLS_NEEDED = 3;
export const FUNDICION_GOLD_BUILD_COST = 30;
/** Oro para subir DESDE cada nivel: nv1->2, 2->3, 3->4, 4->5. */
export const FUNDICION_GOLD_UPGRADE_COST: Record<number, number> = {
  1: 10, 2: 15, 3: 25, 4: 40,
};
/** Tope de oro generado por día UTC según nivel de la sala. */
export const FUNDICION_DAILY_CAP: Record<number, number> = {
  1: 3, 2: 4.5, 3: 6.5, 4: 9, 5: 12,
};
/** Insumos por cada oro producido (v0.161: también agua). */
export const FUNDICION_IRON_PER_GOLD = 150;
export const FUNDICION_MINERALS_PER_GOLD = 75;
export const FUNDICION_WATER_PER_GOLD = 50;
export function fundicionDailyCap(level: number): number {
  return FUNDICION_DAILY_CAP[Math.max(1, Math.min(5, level))] ?? 3;
}
export function fundicionGoldUpgradeCost(level: number): number {
  return FUNDICION_GOLD_UPGRADE_COST[level] ?? 0;
}
/** Salas premium (v0.349, orden del usuario): estación de
 *  vigilancia, armería, invernadero, laboratorio, tesorería,
 *  guardería, templo, prisión y cervecería. Construirlas y
 *  mejorarlas cuesta hierro Y oro (coste base / 10 de oro,
 *  quemado al instante como el resto de gastos en oro). */
/** Mayordomo (v0.470, orden del usuario): construir cuesta
 *  1.000 de hierro + 50 de oro fijos (sin crecimiento por
 *  salas) y activo consume 1 de oro/día prorrateado. Solo
 *  trabaja 1 orco nivel 5+ con INT y CAR mínimo 5 (base).
 *  Mejorar: decide más seguido y gestiona más orcos. */
export const MAYORDOMO_IRON_COST = 1000;
export const MAYORDOMO_GOLD_COST = 50;
export const MAYORDOMO_GOLD_PER_DAY = 1;
export const MAYORDOMO_ORC_LEVEL = 5;
export const MAYORDOMO_SKILL_MIN = 5;
/** Hierro para subir DESDE cada nivel: nv1->2 ... nv4->5. */
export const MAYORDOMO_IRON_UPGRADE_COST: Record<number, number> = {
  1: 600, 2: 900, 3: 1400, 4: 2000,
};
/** Oro para subir DESDE cada nivel: nv1->2 ... nv4->5. */
export const MAYORDOMO_GOLD_UPGRADE_COST: Record<number, number> = {
  1: 15, 2: 25, 3: 40, 4: 60,
};
/** Segundos entre revisiones según nivel de la sala. */
export const MAYORDOMO_INTERVAL_SEC: Record<number, number> = {
  1: 60, 2: 45, 3: 30, 4: 20, 5: 10,
};
/** Orcos que gestiona según nivel (nv5: toda la tribu). */
export const MAYORDOMO_MANAGED_CAP: Record<number, number> = {
  1: 24, 2: 40, 3: 64, 4: 96, 5: 9999,
};
export function mayordomoIntervalSec(level: number): number {
  return MAYORDOMO_INTERVAL_SEC[Math.max(1, Math.min(5, level))] ?? 60;
}
export function mayordomoManagedCap(level: number): number {
  return MAYORDOMO_MANAGED_CAP[Math.max(1, Math.min(5, level))] ?? 24;
}
export const PREMIUM_ROOMS: RoomType[] = [
  "torre", "armeria", "invernadero", "laboratorio", "tesoreria",
  "guarderia", "templo", "prision", "cerveceria", "hospital", "mayordomo",
];
export function isPremiumRoom(type: RoomType): boolean {
  return PREMIUM_ROOMS.includes(type);
}
export function premiumGoldCost(type: RoomType): number {
  return Math.ceil(ROOMS[type].cost / 10);
}
/** Oro que cuesta construir esta sala: la Fundición (tabla
 *  fija) y las salas premium (v0.349). */
export function buildGoldCost(type: RoomType): number {
  if (type === "mayordomo") return MAYORDOMO_GOLD_COST;
  if (type === "fundicion") return FUNDICION_GOLD_BUILD_COST;
  return isPremiumRoom(type) ? premiumGoldCost(type) : 0;
}
/** Límites de trabajadores por sala (v0.384, orden del
 *  usuario): taberna 1 tabernero (+3 clientes de break),
 *  prisión 2 policías, tesorería 1 banquero, guardería 2
 *  niñeras, templo 1 padre, clanes 1 Heraldo del clan,
 *  expedición 1 Guía, mercado 2. El resto, MAX_WORKERS. */
export const ROOM_WORKER_CAP: Partial<Record<RoomType, number>> = {
  cerveceria: 1,
  prision: 2,
  tesoreria: 1,
  guarderia: 2,
  templo: 1,
  clanes: 1,
  expedicion: 1,
  mercado: 2,
  mayordomo: 1,
};
export function roomWorkerCap(type: RoomType): number {
  return ROOM_WORKER_CAP[type] ?? MAX_WORKERS;
}
/** Cargo del trabajador de cada sala con límite (v0.384). */
export const ROOM_ROLE: Partial<Record<RoomType, string>> = {
  cerveceria: "Tabernero",
  prision: "Policía",
  tesoreria: "Banquero",
  guarderia: "Niñera",
  templo: "Padre",
  clanes: "Heraldo del clan",
  expedicion: "Guía",
  mercado: "Mercader",
  hospital: "Médico / Enfermero/a",
  enfermeria: "Médico",
  torre: "Vigía",
  mayordomo: "Mayordomo",
};
/** Salas de las que solo puede haber 1 (v0.384): expedición,
 *  clanes, mercado, tesorería y radio (la Fundición ya era
 *  única). Las duplicadas de partidas anteriores se quedan,
 *  pero no se puede excavar otra. */
export const UNIQUE_ROOMS: RoomType[] = [
  "expedicion", "clanes", "mercado", "tesoreria", "radio", "fundicion",
  "mayordomo",
];
export function isUniqueRoom(type: RoomType): boolean {
  return UNIQUE_ROOMS.includes(type);
}
/** ¿Ya existe esta sala única (construida o excavándose)? */
export function uniqueRoomExists(s: GameState, type: RoomType): boolean {
  return s.cells.some((r) => r?.type === type) ||
    (s.digs ?? []).some((d) => d.type === type) ||
    (s.pendingFloorRooms ?? []).some((q) => q.type === type) ||
    s.pendingFloorRoom?.type === type;
}
/** Requisitos del personal del hospital (v0.384): orco nivel
 *  10+ y AGI, INT y CAR mínimo 6 (valores base, sin equipo). */
export const HOSPITAL_ORC_LEVEL = 10;
export const HOSPITAL_SKILL_MIN = 6;
export const HOSPITAL_SKILLS: Stat[] = ["AGI", "INT", "CAR"];
export function hospitalOrcCheck(orc: Orc): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  if (orc.level < HOSPITAL_ORC_LEVEL)
    missing.push(`nivel ${HOSPITAL_ORC_LEVEL} (es nivel ${orc.level})`);
  for (const stat of HOSPITAL_SKILLS) {
    if ((orc.stats[stat] ?? 0) < HOSPITAL_SKILL_MIN)
      missing.push(`${stat} ${HOSPITAL_SKILL_MIN} (tiene ${orc.stats[stat] ?? 0})`);
  }
  return { ok: missing.length === 0, missing };
}
/** Requisitos del laboratorio (v0.384): orco nivel 15+ e INT
 *  mínimo 8 (base, sin equipo). */
export const LAB_ORC_LEVEL = 15;
export const LAB_INT_MIN = 8;
export function labOrcCheck(orc: Orc): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  if (orc.level < LAB_ORC_LEVEL)
    missing.push(`nivel ${LAB_ORC_LEVEL} (es nivel ${orc.level})`);
  if ((orc.stats.INT ?? 0) < LAB_INT_MIN)
    missing.push(`INT ${LAB_INT_MIN} (tiene ${orc.stats.INT ?? 0})`);
  return { ok: missing.length === 0, missing };
}
/** Requisitos del mayordomo (v0.470): orco nivel 5+ con INT
 *  y CAR mínimo 5 (valores base, sin equipo). */
export function mayordomoOrcCheck(orc: Orc): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  if (orc.level < MAYORDOMO_ORC_LEVEL)
    missing.push(`nivel ${MAYORDOMO_ORC_LEVEL} (es nivel ${orc.level})`);
  for (const stat of ["INT", "CAR"] as Stat[]) {
    if ((orc.stats[stat] ?? 0) < MAYORDOMO_SKILL_MIN)
      missing.push(`${stat} ${MAYORDOMO_SKILL_MIN} (tiene ${orc.stats[stat] ?? 0})`);
  }
  return { ok: missing.length === 0, missing };
}
/** ¿Puede este orco trabajar en esta sala por requisitos?
 *  Null si puede; si no, el motivo en español. */
export function roomRequirementMsg(type: RoomType, orc: Orc): string | null {
  if (type === "hospital") {
    const check = hospitalOrcCheck(orc);
    return check.ok ? null
      : `${orc.name} no puede trabajar en el Hospital: necesita ${check.missing.join(", ")}.`;
  }
  if (type === "mayordomo") {
    const check = mayordomoOrcCheck(orc);
    return check.ok ? null
      : `${orc.name} no puede ser Mayordomo: necesita ${check.missing.join(", ")}.`;
  }
  if (type === "laboratorio") {
    const check = labOrcCheck(orc);
    return check.ok ? null
      : `${orc.name} no puede trabajar en el Laboratorio: necesita ${check.missing.join(", ")}.`;
  }
  return null;
}

/** Mínimo para reclamar el oro de la Fundición (v0.209, orden
 *  del usuario): por debajo de 1 oro no se puede reclamar, se
 *  acumula en la sala; al reclamar (>= 1) el servidor valida
 *  con sus topes y ese oro se mintea a la wallet del jugador. */
export const FUNDICION_CLAIM_MIN = 1;
/** Oro acumulado en la Fundición sin reclamar (producción aún
 *  no acreditada ni minteada). */
export function fundicionAccumulated(s: GameState): number {
  return Math.max(0, s.goldPendingSmelteryMint ?? 0);
}
/** ¿Se puede reclamar ya el oro acumulado? Solo desde 1 oro. */
export function fundicionClaimable(s: GameState): boolean {
  return fundicionAccumulated(s) >= FUNDICION_CLAIM_MIN;
}
/** Oro que cuesta subir CUALQUIER sala a nivel 5 (v0.209, orden
 *  del usuario): coste base de la sala / 10, además del hierro,
 *  y se quema al instante como el resto de gastos. Para la
 *  Fundición coincide con su tabla (400/10 = 40 en nv4->5).
 *  Las salas que ya están a nivel 5 no se tocan. */
export function level5GoldCost(type: RoomType): number {
  return Math.round(ROOMS[type].cost / 10);
}
/** Oro que cuesta subir esta sala de nivel: la Fundición paga
 *  oro en cada subida (tabla fija) y cualquier sala paga oro
 *  al subir a nivel 5 (v0.209). El resto de subidas, solo
 *  hierro. */
export function upgradeGoldCost(room: Room): number {
  if (room.type === "mayordomo")
    return MAYORDOMO_GOLD_UPGRADE_COST[room.level] ?? 0;
  if (room.type === "fundicion") return fundicionGoldUpgradeCost(room.level);
  // Premium (v0.349): cada mejora cuesta oro, también la de nv5.
  if (isPremiumRoom(room.type)) return premiumGoldCost(room.type);
  return room.level === ROOM_MAX_LEVEL - 1 ? level5GoldCost(room.type) : 0;
}
export interface FundicionOrcCheck {
  ok: boolean;
  levelOk: boolean;
  /** Habilidades base en el mínimo (8) o más. */
  skillsAtMin: Stat[];
  /** Cuántas habilidades más en el mínimo le faltan (0 si cumple). */
  missingSkills: number;
}
/** ¿Puede este orco trabajar en la Fundición? Nivel 10+ y mínimo
 *  8 en 3 habilidades base (el equipo no cuenta: la puerta es
 *  del orco, no de su ropa). */
export function fundicionOrcCheck(orc: Orc): FundicionOrcCheck {
  const skillsAtMin = STATS.filter(
    (stat) => (orc.stats[stat] ?? 0) >= FUNDICION_SKILL_MIN,
  );
  const levelOk = orc.level >= FUNDICION_ORC_LEVEL;
  const missingSkills = Math.max(0, FUNDICION_SKILLS_NEEDED - skillsAtMin.length);
  return { ok: levelOk && missingSkills === 0, levelOk, skillsAtMin, missingSkills };
}
export interface FundicionToday {
  day: string;
  produced: number;
  cap: number;
  remaining: number;
  level: number;
}
/** Oro generado hoy por la Fundición y su tope (día UTC de
 *  `now`). Sin Fundición construida, tope de nivel 1. */
export function fundicionToday(s: GameState, now: number = Date.now()): FundicionToday {
  const day = utcDayKey(now);
  const room = s.cells.find((r) => r?.type === "fundicion");
  const level = room?.level ?? 1;
  const cap = fundicionDailyCap(level);
  // Ronda 11: un día futuro no pone el producido a cero.
  const produced = s.fundicionDay?.day === day
    ? Math.max(0, s.fundicionDay.produced)
    : isDayKey(s.fundicionDay?.day) && s.fundicionDay!.day > day
      ? cap
      : 0;
  return { day, produced, cap, remaining: Math.max(0, cap - produced), level };
}
/** Anota oro producido por la Fundición en el contador diario. */
export function recordFundicionGold(s: GameState, amount: number, now: number) {
  if (!(amount > 0)) return;
  // La Fundición mintea el oro que produce (v0.172/v0.173):
  // contador histórico y cola de mint pendiente para el
  // servidor/operador, con el tope diario ya aplicado antes.
  s.goldSmelteryMintedTotal = (s.goldSmelteryMintedTotal ?? 0) + amount;
  s.goldPendingSmelteryMint = (s.goldPendingSmelteryMint ?? 0) + amount;
  const day = utcDayKey(now);
  if (s.fundicionDay && day < s.fundicionDay.day) {
    s.fundicionDay.produced += amount; // reloj atrás: mismo día
  } else if (s.fundicionDay?.day === day) {
    s.fundicionDay.produced += amount;
  } else {
    s.fundicionDay = { day, produced: amount };
  }
}
/** Simulación de rentabilidad de la Fundición para /docs y
 *  constants.json: un orco cualificado base (INT 8, EFI 0, sano,
 *  descansado, sin mejoras de tienda) trabajando 24 h, y un
 *  orco mejorado (INT 12, EFI 5). Días para recuperar el oro de
 *  compra (30) y el oro total invertido hasta ese nivel. */
export function fundicionSimulation() {
  const baseFactor = 0.5 + 0.05 * 8; // INT 8 = 0,9
  const strongFactor = (0.5 + 0.05 * 12) * (1 + 0.02 * 5); // INT 12, EFI 5
  let goldInvested = FUNDICION_GOLD_BUILD_COST;
  return [1, 2, 3, 4, 5].map((level) => {
    if (level > 1) goldInvested += fundicionGoldUpgradeCost(level - 1);
    const perDay = (factor: number) => Math.min(
      fundicionDailyCap(level),
      ROOMS.fundicion.base * PROD_MULT *
        Math.pow(UPGRADE_PROD_MULT, level - 1) * factor * 1440,
    );
    const basePerDay = perDay(baseFactor);
    const strongPerDay = perDay(strongFactor);
    const capPerDay = fundicionDailyCap(level);
    return {
      level,
      ironUpgradeCost: level < 5
        ? Math.round(ROOMS.fundicion.cost * PRICE_MULT * Math.pow(UPGRADE_COST_MULT, level - 1))
        : 0,
      goldUpgradeCost: level < 5 ? fundicionGoldUpgradeCost(level) : 0,
      goldInvested,
      dailyCap: capPerDay,
      basePerDay,
      strongPerDay,
      daysToRecoverPurchaseBase: FUNDICION_GOLD_BUILD_COST / basePerDay,
      // Sesiones reales (v0.206): 2 h activas + offline 3 h al
      // 50% (1,5 h equivalentes) = 210 min efectivos/día.
      sessionPerDay: Math.min(
        capPerDay,
        ROOMS.fundicion.base * PROD_MULT *
          Math.pow(UPGRADE_PROD_MULT, level - 1) * baseFactor * 210,
      ),
      daysToRecoverPurchaseSession:
        FUNDICION_GOLD_BUILD_COST /
        Math.min(
          capPerDay,
          ROOMS.fundicion.base * PROD_MULT *
            Math.pow(UPGRADE_PROD_MULT, level - 1) * baseFactor * 210,
        ),
      daysToRecoverPurchaseStrong: FUNDICION_GOLD_BUILD_COST / strongPerDay,
      daysToRecoverInvestedBase: goldInvested / basePerDay,
      daysToRecoverInvestedCap: goldInvested / capPerDay,
      ironPerDayBase: basePerDay * FUNDICION_IRON_PER_GOLD,
      mineralsPerDayBase: basePerDay * FUNDICION_MINERALS_PER_GOLD,
      waterPerDayBase: basePerDay * FUNDICION_WATER_PER_GOLD,
    };
  });
}

export function goldUpkeepPerMin(room: Room): number {
  return room.level >= 5 && !room.ruined
    ? (GOLD_UPKEEP_LV5[room.type] ?? 0)
    : 0;
}

/** Servicios premium que se pagan solo con ORO (v0.112): darle
 *  valor al oro sin romper la economía de hierro. */
/** Revivir premium sin poción (v0.122, revisión de precios):
 *  3 de oro y revive al 25% de vida. Antes costaba 5 y revivía
 *  al 15%, peor compra que llevar una poción de salud (ahora 2
 *  de oro, revive al 15%) o una mayor (4 de oro, revive al
 *  30%): el premium paga la conveniencia de no tener poción,
 *  no un castigo. En ETH Sepolia (1 oro = 0,05): poción 0,10,
 *  premium 0,15, mayor 0,20. */
export const REVIVE_GOLD_COST = 3;
export const REVIVE_GOLD_FRAC = 0.25;
export const FINISH_TRAIN_GOLD_COST = 3;
export const REROLL_CANDIDATES_GOLD_COST = 2;
export const REROLL_MISSIONS_GOLD_COST = { daily: 3, weekly: 5 } as const;

/** Botín de oro raro al derrotar enemigos élite/jefe: NV2 5%
 *  de 1-2 de oro; JEFE NV3 15% de 3-8 de oro. El botín normal
 *  sigue siendo de hierro. Simulación v0.112: en partida
 *  avanzada (~10 enemigos/h, 45% élite, 18% jefe) el valor
 *  esperado es ~1,8 de oro/h activa; con 30%/4-12 serían
 *  ~5,8/h y el oro dejaría de ser escaso. */
export const ENEMY_GOLD_DROP = {
  p2: 0.05, min2: 1, max2: 2,
  p3: 0.15, min3: 3, max3: 8,
} as const;

/** Migración de monedas (v0.112): del oro guardado se conserva
 *  en oro 10 + 5% (tope 100) y el resto pasa a hierro 1:1.
 *  Nadie pierde valor nominal ni progreso: 189 de oro -> 19 de
 *  oro + 170 de hierro; 5.000 -> 100 de oro + 4.900 de hierro. */
export function coinMigrationSplit(oldGold: number): { gold: number; iron: number } {
  const total = Math.max(0, Math.floor(oldGold));
  if (total <= 10) return { gold: total, iron: 0 };
  const gold = Math.min(100, 10 + Math.floor(total * 0.05));
  return { gold, iron: total - gold };
}
export const RARE_ITEM_IDS: string[] = SHOP.filter(
  (i) => i.rare,
).map((i) => i.id);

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
  train: number; // legado: segundos acumulados (partidas anteriores)
  /** Sesión de entrenamiento/estudio en curso: se paga por adelantado
   *  al mandar al orco y queda BLOQUEADO en la sala hasta trainEndsAt.
   *  Al terminar se aplica la tirada y queda libre (hay que mandarlo
   *  de nuevo, pagando de nuevo, para otra hora). */
  trainEndsAt?: number | null;
  /** Sesiones completadas (v0.440): la sala de entrenamiento
   *  avisa si hay orcos que nunca entrenaron y la biblioteca
   *  si hay orcos que nunca estudiaron. Ausente = 0. */
  trainSessions?: number;
  studySessions?: number;
  trainPaid?: number; // hierro pagado por la sesión (reembolso si stat al tope)
  trainLevel?: number; // nivel de sala al pagar (manda la tirada)
  /** Momento en que el orco ENTRA físicamente a su sala tras caminar
   *  hasta ella. Hasta entonces no defiende: un enemigo en esa sala
   *  golpea la sala, no a él, y él no le pega desde fuera. */
  arrivesAt?: number | null;
  /** Daño en el tiempo de un ataque especial enemigo (veneno de
   *  arañas NV2, quemadura de incendio NV1): dps hasta dotUntil. */
  dotDps?: number;
  dotUntil?: number;
  dotKind?: "veneno" | "quemadura";
  /** Inmovilizado/aturdido por un ataque especial (red de arañas
   *  JEFE, golpe sísmico de troll NV2, embestida de rata NV2,
   *  chillido de murciélago NV1): no golpea hasta stunUntil. */
  stunUntil?: number;
  stunKind?: "red" | "aturdido";
  /** Caído en combate (orden del usuario 2026-12-21): quedó a 0 de
   *  vida por golpes de enemigo sin poder huir a una enfermería.
   *  Queda tirado en el piso de la sala donde cayó (room = esa
   *  sala), sin producir ni contar como trabajador, hasta que el
   *  jugador use una poción de vida sobre él: revive con poca
   *  vida (REVIVE_HEALTH_FRAC) y corre a la enfermería si existe. */
  down?: boolean;
  /** Paciente: "toInfirmary" corriendo hacia la enfermería tras
   *  quedar con vida muy baja (LOW_HEALTH_FRAC) o al revivir;
   *  "recovering" ya en la camilla curándose. No produce ni
   *  defiende; al llegar a RECOVER_HEALTH_FRAC vuelve a su sala. */
  medical?: "toInfirmary" | "recovering" | null;
  /** Sala a la que vuelve al recuperarse (la que defendía o
   *  donde cayó). Null si ya no existe o está llena al volver. */
  returnRoom?: number | null;
  /** Cansancio 0-100 (2026-12-21): sube trabajando y baja
   *  descansando. Un orco cansado y con poca vida trabaja menos
   *  y más lento (ver workSpeedFactor). Ausente en partidas
   *  anteriores = 0 (descansado). */
  fatigue?: number;
  /** De break: dejó de producir para recuperar cansancio y
   *  felicidad. Se lo toma solo al llegar a su umbral de
   *  cansancio; el jugador puede tocarlo para mandarlo a
   *  trabajar otra vez, pero eso le baja la felicidad. */
  onBreak?: boolean;
  /** Fin previsto del break (al llegar, vuelve a trabajar). */
  breakUntil?: number | null;
  /** Tras mandarlo a trabajar a la fuerza no se toma otro break
   *  hasta este instante (trabaja cansado, a su velocidad). */
  breakCooldownUntil?: number | null;
  /** Progreso 0-1 de su ciclo de trabajo actual (la barra que
   *  se ve en la sala y en su ficha). Avanza según su velocidad:
   *  habilidad, vida y cansancio. */
  workProgress?: number;
  /** Última charla con otro orco: sube la felicidad objetivo
   *  un rato (ver CHAT_HAPPINESS_BONUS). */
  lastChatAt?: number | null;
  /** Excavando esta celda (v0.242): room = la celda de roca,
   *  pica hasta que la excavación termina. No produce ni se
   *  puede reasignar hasta terminar/cancelar. */
  digCell?: number | null;
  /** De expedición (v0.242): fuera del refugio hasta que
   *  vuelva; room = null mientras tanto. */
  expeditionId?: number | null;
  /** Sueño 0-100 (v0.242): sube trabajando; muy alto, el orco
   *  deja su puesto y va a dormir hasta descansar. Con sueño
   *  alto trabaja más lento. */
  sleepiness?: number;
  /** Durmiendo ahora (en el dormitorio si hay sitio; si no,
   *  donde pueda). returnRoom guarda su puesto anterior. */
  sleeping?: boolean;
  /** Tras despertarlo a la fuerza no vuelve a dormirse hasta
   *  este instante (trabaja con sueño, más lento). */
  sleepCooldownUntil?: number | null;
  /** Patrulla de vigilancia (v0.268): el vigía sigue asignado a
   *  la estación (room) pero camina por pasillos y salas buscando
   *  enemigos ocultos. patrolCell = sala que revisa; los instantes
   *  marcan salir, llegar, marcharse y volver a la estación. */
  patrolCell?: number | null;
  patrolStartAt?: number | null;
  patrolArriveAt?: number | null;
  patrolLeaveAt?: number | null;
  patrolBackAt?: number | null;
  /** Próxima patrulla (descanso en la estación entre rondas). */
  patrolNextAt?: number | null;
  patrolSearched?: boolean;
  /** Corriendo a defender una sala atacada sin defensores
   *  (v0.268): returnRoom guarda la estación de vigilancia. */
  defending?: boolean;
  /** Puesto de vigilancia (v0.349): la estación de la que salió
   *  a defender. Al terminar el ataque vuelve a su puesto,
   *  también si cayó o huyó a la enfermería (al recuperarse). */
  guardPost?: number | null;
  /** Rompiendo la losa de este piso a pico (v0.349). */
  floorBreakFloor?: number | null;
  /** De visita en el templo (v0.268): confesarse, pedir o misa
   *  hasta templeVisitUntil; returnRoom guarda su puesto. */
  templeVisitUntil?: number | null;
  templeVisitKind?: "confesion" | "pedir" | "misa" | null;
  /** Embarazada (v0.268): no puede trabajar hasta dar a luz;
   *  está en la guardería y returnRoom guarda su puesto. */
  pregnantUntil?: number | null;
  /** Cuidando a su bebé en la guardería hasta que tenga edad
   *  adecuada (v0.268): tampoco trabaja; luego vuelve a su
   *  puesto anterior o queda disponible. */
  caringUntil?: number | null;
  /** Rescate del hospital (v0.384): personal del hospital que
   *  salió a buscar a un caído (rescueTargetId) y lo lleva en
   *  camilla al hospital (rescueHospitalCell). Mientras tanto
   *  room sigue siendo el hospital: no produce en él. */
  rescueTargetId?: number | null;
  rescueHospitalCell?: number | null;
  /** Caído que está siendo llevado al hospital por este orco
   *  (rescuedById): down sigue true hasta llegar a la camilla
   *  del hospital, donde pasa a paciente y se cura. */
  rescuedById?: number | null;
  /** Enfermero/a del hospital atendiendo temporalmente en una
   *  enfermería (v0.384): room = la enfermería mientras tanto
   *  y nurseHomeCell = su hospital, al que vuelve al terminar
   *  o si aparece un caído que rescatar. */
  nurseHomeCell?: number | null;
  /** Borracho de la taberna (v0.384): tomó de más, se cayó y
   *  queda tirado unos segundos (no es un caído de combate:
   *  no necesita poción ni rescate). */
  drunkUntil?: number | null;
  /** Minutos seguidos sin sitio para descansar (v0.384): de
   *  break o queriendo dormir sin dormitorio/sala de estar/
   *  taberna con sitio. Cuanto más, más molesto: pierde
   *  felicidad y vida poco a poco y consume más recursos. */
  restlessMin?: number;
  /** Sin sitio para descansar ahora mismo (v0.384). */
  noRestSpot?: boolean;
  /** Puesto del que salió a defender por orden del Mayordomo
   *  (v0.470): al terminar el ataque vuelve allí. */
  butlerPost?: number | null;
  /** Último traslado del Mayordomo (v0.470): enfriamiento
   *  para no mover al mismo orco una y otra vez. */
  butlerMovedAt?: number | null;
  /** Puesto del que salió a pelear cuerpo a cuerpo contra un
   *  JEFE NV3 (v0.483): los de puño/hacha/patada corren a la
   *  sala donde está el enemigo y vuelven aquí al terminar. */
  meleePost?: number | null;
  /** Última sala+actividad registrada en el log de uso de
   *  salas (v0.541): «celda:actividad». Sirve para contar
   *  entradas una sola vez y no repetirlas al recargar. */
  roomUseKey?: string | null;
  /** Break de ocio de un orco sin sala (v0.551): al terminar
   *  queda sin sala sin aviso de «puesto no disponible». */
  leisureBreak?: boolean;
  /** Enfriamiento del entrenamiento automático (v0.551): una
   *  sesión automática por orco cada 6 h como mucho. */
  autoTrainCooldownUntil?: number | null;
}

/** Vida muy baja (fracción de la máxima): al bajar a este nivel
 *  por golpes de enemigo, el orco deja de pelear y corre a la
 *  enfermería si hay una con cupo y energía. Sin enfermería
 *  disponible sigue peleando desesperado y solo cae si un golpe
 *  lo deja a 0: un incidente normal no tumba a la tribu, pero un
 *  jefe NV3 sí puede tumbar orcos ya heridos o con pocos
 *  defensores. */
export const LOW_HEALTH_FRAC = 0.2;
/** Al curarse hasta esta fracción en la enfermería, el paciente
 *  vuelve a su sala. */
export const RECOVER_HEALTH_FRAC = 0.7;
/** Vida con la que revive un orco caído al usar una poción de
 *  salud sobre él (fracción de la máxima); con poción mayor,
 *  REVIVE_GREATER_FRAC. Después corre a la enfermería si existe. */
export const REVIVE_HEALTH_FRAC = 0.15;
export const REVIVE_GREATER_FRAC = 0.3;
/** Curación de un paciente en camilla, vida/min: base según el
 *  nivel de la enfermería (nv1 6, nv2 8, nv3 10, nv4 12, nv5 14)
 *  más cada médico presente (0,5 + 0,05 × CAR) × Eficiencia × 2. */
export function infirmaryHealBase(level: number): number {
  return 4 + 2 * Math.max(1, Math.min(5, level));
}

export interface Room {
  type: RoomType;
  level: number;
  /** Hierro total pagado por esta sala (construcción + mejoras).
   *  Ausente en partidas anteriores a la demolición: se estima. */
  invested?: number;
  /** Oro total pagado por esta sala (solo la Fundición: compra +
   *  subidas). Al demoler se recupera el 75% también en oro. */
  investedGold?: number;
  /** Vida actual de la sala. Un enemigo que ataca una sala sin
   *  orcos defensores la golpea a ella; a 0 queda arruinada.
   *  Ausente en partidas anteriores = vida completa. */
  hp?: number;
  /** Arruinada: no produce ni funciona hasta reconstruirla (oro
   *  según nivel, desde su panel). */
  ruined?: boolean;
}

/** Vida máxima de una sala según su nivel (nv1..nv5). */
export const ROOM_HP: Record<number, number> = {
  1: 100, 2: 160, 3: 240, 4: 340, 5: 460,
};
export function roomMaxHp(level: number): number {
  return ROOM_HP[Math.max(1, Math.min(5, level))] ?? 100;
}
/** RONDA14: vida TOTAL que repara un kit de reparación,
 *  repartida entre todas las salas dañadas (no por sala).
 *  Alineado con la cota agregada de api/save.js: 80 HP por
 *  kit usado; si el motor diera +80 a cada sala, un uso
 *  legítimo multisala se cobraría/rechazaría en el guardado. */
export const REPAIR_KIT_TOTAL_HP = 80;
/** Hierro para reconstruir una sala arruinada según su nivel. */
export const REBUILD_COST: Record<number, number> = {
  1: 50, 2: 100, 3: 175, 4: 275, 5: 400,
};
export function rebuildCost(level: number): number {
  return REBUILD_COST[Math.max(1, Math.min(5, level))] ?? 50;
}
/** Hierro para reparar una sala dañada (sin arruinar): proporcional
 *  al daño, mínimo 5. 0 si está a vida completa. */
export function repairCost(room: Room): number {
  const max = roomMaxHp(room.level);
  const hp = room.hp ?? max;
  if (room.ruined || hp >= max) return 0;
  return Math.max(5, Math.ceil(rebuildCost(room.level) * (1 - hp / max)));
}
/** Un enemigo golpeando la sala (sin defensores) hace este múltiplo
 *  del daño que haría a un orco: demoler paredes es más rápido que
 *  herir orcos, y una sala vacía ignorada todo el plazo puede caer. */
export const ROOM_DAMAGE_MULT = 0.8;
/** Tope de daño a la sala en UN incidente sin defensores: 40% de
 *  su vida máxima. Un incidente ignorado no arruina la sala. */
export const ROOM_DAMAGE_CAP_FRAC = 0.4;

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
export const MAX_CANDIDATES = 5;

export type EnemyType =
  | "incendio" | "aranas" | "rata" | "goblin" | "saqueador" | "murcielago" | "troll"
  // 3 enemigos nuevos (v0.289), cada uno NV1/NV2/NV3 con su
  // ataque especial distinto por nivel.
  | "escorpion" | "babosa" | "espectro";
/** "invasion" solo aparece en partidas guardadas anteriores. */
export type IncidentType = EnemyType | "invasion";
export interface Incident {
  type: IncidentType;
  cell: number;
  hp: number;
  maxHp: number;
  deadline: number;
  /** "arriving": el enemigo entra caminando y baja/sube por las
   *  escaleras hasta la sala; el combate empieza al llegar.
   *  Ausente en partidas anteriores = ya está peleando. */
  phase?: "arriving" | "fighting";
  arriveStart?: number;
  arriveEnd?: number;
  /** Plazo de combate en ms y momento del PRIMER ataque
   *  (v0.290, orden del usuario): la cuenta regresiva no corre
   *  mientras el enemigo camina; arranca cuando empieza a
   *  atacar a los orcos o a la sala, y el deadline se fija en
   *  ese instante (combatStartedAt + combatMs). Antes del
   *  primer golpe el deadline es provisional y no se muestra. */
  combatMs?: number;
  combatStartedAt?: number;
  /** Acumulador y rotación de objetivo de los golpes del enemigo. */
  enemyHitAcc?: number;
  enemyTargetIdx?: number;
  /** Botín y daño/s a los defensores, fijados al aparecer (escalan
   *  con el progreso del refugio). Ausentes en partidas anteriores. */
  reward?: number;
  attack?: number;
  hitAcc?: number;
  /** Daño ya hecho a la sala en este incidente (tope 40% de su
   *  vida máxima: un solo incidente ignorado no la arruina). */
  roomDamage?: number;
  roomDamageWarned?: boolean;
  /** Nivel de dificultad 1/2/3 (3 = JEFE, orden del usuario
   *  2026-12-21). Ausente en partidas anteriores = nivel 1. */
  level?: EnemyLevel;
  /** Daño a sala ya hecho por celda en este incidente (jefe en
   *  área: sala objetivo y vecinas, cada una con su tope). */
  areaDamage?: Record<string, number>;
  /** Golpes dados: cada 4º es el ataque especial de su tipo/nivel. */
  hitCount?: number;
  /** Momento del último ataque especial (banda, animación, sonido). */
  lastAttackAt?: number;
  /** Hierro robado por un goblin NV2: se recupera entero al vencerlo. */
  stolenGold?: number;
  /** Jefe guardián de piso (v0.242): al abrir un piso nuevo
   *  aparece en la primera celda excavada; hasta derrotarlo no
   *  se construye en ese piso y la sala queda pendiente. */
  floorBoss?: number;
  /** v0.349: algún defensor cayó en este ataque. Si ya no
   *  queda quien defienda, el enemigo destruye la sala sin
   *  tope y, si le queda tiempo de ataque, busca otra sala. */
  orcsFell?: boolean;
  /** Próximo golpe de cada defensor (v0.440): los ataques se
   *  escalonan por orco, no golpean todos a la vez. */
  orcHitAt?: Record<string, number>;
  /** Salas que un JEFE NV3 está atacando (v0.483): conjunto
   *  fijo al empezar el combate. El enemigo se mueve entre
   *  ellas (cell = donde está ahora) sin que el área se
   *  desplace con él. Ausente en partidas anteriores. */
  cells?: number[];
  /** Traslado del JEFE entre salas atacadas (v0.483). */
  moveFromCell?: number | null;
  moveToCell?: number | null;
  moveStartAt?: number | null;
  moveEndAt?: number | null;
  nextMoveAt?: number | null;
}
export interface EnemyDef {
  name: string;
  hp: number;
  attack: number; // daño/s total repartido entre defensores
  reward: number;
  deadlineSec: number;
  minRooms: number;
  minPop: number;
  weight: number;
}
// Balance 2026-12-20: +15% de vida y +20% de daño en todos.
// Corrección de auditoría 2026-12-21: con defensores el combate
// duraba 6-12 s y apenas hería, y sin defensores un solo
// incidente ignorado arruinaba la sala (el castigo era no estar
// mirando). Ahora: ataque +50% y escala de vida/ataque más dura
// (con defensores dura ~8-16 s y hiere de verdad: un troll deja
// ~18 de daño a cada uno de 4 defensores), pero el daño a la
// sala sin defensores baja (x0,8 en vez de x4) y tiene tope por
// incidente (40% de la vida máxima de la sala): un incidente
// ignorado daña y roba al vencer el plazo, no arruina la sala.
// Botín ligeramente mayor, acorde al combate más duro.
export const ENEMIES: Record<EnemyType, EnemyDef> = {
  incendio:   { name: "¡Incendio!",             hp: 63,  attack: 0.54, reward: 45,  deadlineSec: 60,  minRooms: 0,  minPop: 4,  weight: 3 },
  aranas:     { name: "¡Arañas de cueva!",      hp: 81,  attack: 0.81, reward: 65,  deadlineSec: 75,  minRooms: 0,  minPop: 4,  weight: 3 },
  rata:       { name: "¡Rata de cueva!",        hp: 58,  attack: 0.63, reward: 55,  deadlineSec: 75,  minRooms: 0,  minPop: 4,  weight: 4 },
  goblin:     { name: "¡Goblin saqueador!",     hp: 127, attack: 1.17, reward: 120, deadlineSec: 90,  minRooms: 6,  minPop: 8,  weight: 3 },
  // Orco saqueador (v0.256): entra a robar como el goblin;
  // junto a él es el único enemigo que la Prisión captura.
  saqueador:  { name: "¡Orco saqueador!",       hp: 165, attack: 1.35, reward: 150, deadlineSec: 90,  minRooms: 8,  minPop: 10, weight: 2 },
  murcielago: { name: "¡Murciélago gigante!",   hp: 98,  attack: 0.99, reward: 110, deadlineSec: 80,  minRooms: 8,  minPop: 8,  weight: 2 },
  troll:      { name: "¡Troll de las cavernas!",hp: 299, attack: 2.07, reward: 320, deadlineSec: 120, minRooms: 10, minPop: 12, weight: 1 },
  // Nuevos (v0.289): escorpión de cristal (pinza/veneno),
  // babosa ácida (tanque que corroe la sala) y espectro de la
  // mina (tardío, drena y aterroriza). Botín acorde a su
  // dureza, como el resto: el factor de botín los acota igual.
  escorpion:  { name: "¡Escorpión de cristal!", hp: 110, attack: 0.90, reward: 95,  deadlineSec: 80,  minRooms: 4,  minPop: 6,  weight: 2 },
  babosa:     { name: "¡Babosa ácida!",         hp: 150, attack: 0.72, reward: 130, deadlineSec: 95,  minRooms: 6,  minPop: 8,  weight: 2 },
  espectro:   { name: "¡Espectro de la mina!",  hp: 180, attack: 1.50, reward: 190, deadlineSec: 100, minRooms: 12, minPop: 14, weight: 1 },
};
export const INCIDENT_NAMES: Record<IncidentType, string> = {
  incendio: ENEMIES.incendio.name,
  aranas: ENEMIES.aranas.name,
  rata: ENEMIES.rata.name,
  goblin: ENEMIES.goblin.name,
  saqueador: ENEMIES.saqueador.name,
  murcielago: ENEMIES.murcielago.name,
  troll: ENEMIES.troll.name,
  escorpion: ENEMIES.escorpion.name,
  babosa: ENEMIES.babosa.name,
  espectro: ENEMIES.espectro.name,
  invasion: ENEMIES.goblin.name,
};
export function enemyOf(inc: Incident): EnemyType {
  return inc.type === "invasion" ? "goblin" : inc.type;
}

/** Ritmo al caminar de cada enemigo (v0.289; exportado en
 *  v0.582 para la demostración /demo: una sola fuente, la demo
 *  enseña los mismos ms que usa el juego). Voladores y
 *  escurridizos corren; los pesados avanzan lento. */
export const ENEMY_WALK_SPEED: Record<EnemyType, number> = {
  incendio: 1.15, aranas: 1.35, rata: 1.5, goblin: 1.3,
  saqueador: 1.1, murcielago: 1.7, troll: 0.8,
  escorpion: 1.25, babosa: 0.75, espectro: 1.6,
};

/** Ms que tarda un enemigo en entrar caminando hasta la sala
 *  destino (fila/columna de la celda): base 700 + 240/fila +
 *  70/columna + 3.000/nivel de torre (aviso anticipado),
 *  dividido por su ritmo; mínimo 600 ms. */
export function enemyArriveMs(
  type: EnemyType, row: number, col: number, torreLevel: number,
): number {
  return Math.max(600, Math.round(
    (700 + row * 240 + col * 70 + torreLevel * 3000) /
      ENEMY_WALK_SPEED[type],
  ));
}

/** ¿Ya empezó la cuenta de combate? (v0.290) Solo tras el
 *  primer ataque a los orcos o a la sala; caminando no hay
 *  cuenta. Partidas anteriores sin combatStartedAt pero con
 *  golpes ya dados cuentan como empezadas. */
export function incidentCombatStarted(inc: Incident): boolean {
  return Boolean(inc.combatStartedAt) || (inc.hitCount ?? 0) > 0;
}

/** Nivel de dificultad de cada enemigo (orden del usuario
 *  2026-12-21): 1 normal, 2 élite y 3 JEFE de su tipo. El jefe
 *  tiene mucha más vida, golpea mucho más, da mucho más botín,
 *  da más plazo para matarlo y su ataque de área daña la sala
 *  objetivo y las vecinas (izquierda/derecha/arriba/abajo):
 *  a los defensores de las vecinas (que también pueden
 *  golpearlo) o a esas salas si están vacías. */
export type EnemyLevel = 1 | 2 | 3;
export interface EnemyLevelDef {
  hpMult: number;
  attackMult: number;
  rewardMult: number;
  deadlineMult: number;
  /** Tope de daño a la sala objetivo en un incidente (fracción
   *  de su vida máxima). Nivel 1/2: 40% (un incidente ignorado
   *  no arruina una sala sana). JEFE: 70% — puede arruinar una
   *  sala ya dañada si nadie defiende, pero tampoco tumba una
   *  sala a vida completa de un solo incidente. */
  roomCapFrac: number;
  /** Tope por sala vecina alcanzada por el área del jefe. */
  neighborCapFrac: number;
  /** Daño de área a cada vecina, como fracción del golpe. */
  areaFrac: number;
}
export const ENEMY_LEVELS: Record<EnemyLevel, EnemyLevelDef> = {
  1: { hpMult: 1, attackMult: 1, rewardMult: 1, deadlineMult: 1, roomCapFrac: ROOM_DAMAGE_CAP_FRAC, neighborCapFrac: 0, areaFrac: 0 },
  2: { hpMult: 2, attackMult: 1.4, rewardMult: 1.4, deadlineMult: 1.25, roomCapFrac: ROOM_DAMAGE_CAP_FRAC, neighborCapFrac: 0, areaFrac: 0 },
  3: { hpMult: 4, attackMult: 2.0, rewardMult: 2.0, deadlineMult: 1.75, roomCapFrac: 0.7, neighborCapFrac: ROOM_DAMAGE_CAP_FRAC, areaFrac: 0.5 },
};
/** Factor de botín de hierro según la escala de progreso
 *  (v0.134, alto 6). Antes 0,85 + 0,3·escala: al inicio
 *  (escala ~1,8) un enemigo daba ~76 de hierro y con uno cada
 *  ~5,5 min eran ~760-830/h, eclipsando producir/vender.
 *  Ahora: 0,5 hasta escala 2 y +0,5 por punto después, con
 *  tope 3,1. Simulación (media ponderada de enemigos
 *  elegibles, sin SUE): inicio escala 1,81: 76 -> 27 por
 *  enemigo (~300/h con el aleatorio +0-20, frente a ~760/h);
 *  media escala ~3,9: factor 1,45 (antes 2,02, -28%);
 *  avanzada escala ~7,1: factor 3,03 (antes 2,97, igual).
 *  Producir y vender importan desde el inicio y el botín
 *  tardío no se toca. */
export function enemyLootFactor(scale: number): number {
  // v0.206 (crítico de la segunda auditoría): el botín era el
  // 95% del ingreso a nivel 26 y taller/forja/mina eran
  // decoración. Factor con tope 3,1 -> 0,85, base 0,5 -> 0,35
  // y pendiente 0,5 -> 0,15; élite x2 -> x1,4 y jefe x4 ->
  // x2,0; y la producción de hierro/minerales sube (forja 0,9
  // -> 1,6, taller 0,85 -> 1,5, mina 1,0 -> 1,6). Simulación
  // por fuente en
  // incomeSimulation() y tests/engine-0.206.test.ts: a nivel 10
  // y 26, activo y AFK, producir importa a todos los niveles.
  // v0.288: el botín temprano no eclipsa producir (auditoría run-3).
  return Math.min(0.65, scale <= 2 ? 0.22 : 0.22 + (scale - 2) * 0.1);
}
export function enemyLevelOf(inc: Incident): EnemyLevel {
  return inc.level === 2 || inc.level === 3 ? inc.level : 1;
}
/** Probabilidades de nivel 2 y de JEFE según el avance de la
 *  partida (salas, orcos y nivel de jugador). Temprano todo es
 *  nivel 1; el nivel 2 entra con 7+ salas u 10+ orcos y crece
 *  hasta ~45%; el JEFE exige 12+ salas y 16+ orcos y crece
 *  hasta ~18% en partida avanzada. */
export function enemyLevelChances(
  roomsBuilt: number, pop: number, playerLvl: number,
): { p2: number; p3: number } {
  const power = roomsBuilt + pop * 0.5 + playerLvl * 1.5;
  const p2 = roomsBuilt >= 7 || pop >= 10
    ? Math.min(0.45, Math.max(0.08, (power - 10) / 60))
    : 0;
  const p3 = roomsBuilt >= 12 && pop >= 16
    ? Math.min(0.18, Math.max(0.03, (power - 28) / 120))
    : 0;
  return { p2, p3 };
}
export function rollEnemyLevel(
  roomsBuilt: number, pop: number, playerLvl: number,
  rand: () => number = Math.random,
): EnemyLevel {
  const { p2, p3 } = enemyLevelChances(roomsBuilt, pop, playerLvl);
  const roll = rand();
  if (roll < p3) return 3;
  if (roll < p3 + p2) return 2;
  return 1;
}
/** Celdas vecinas (izquierda/derecha/arriba/abajo) dentro de la
 *  cuadrícula: las que alcanza el área de un JEFE. */
export function neighborCells(cell: number): number[] {
  const col = cell % GRID_COLS;
  const row = Math.floor(cell / GRID_COLS);
  const out: number[] = [];
  if (col > 0) out.push(cell - 1);
  if (col < GRID_COLS - 1) out.push(cell + 1);
  if (row > 0) out.push(cell - GRID_COLS);
  if (row < GRID_ROWS - 1) out.push(cell + GRID_COLS);
  return out;
}
/** Salas atacadas por el incidente (v0.483): en un JEFE NV3
 *  el conjunto fijo guardado en inc.cells; en partidas
 *  anteriores se reconstruye como objetivo + vecinas. */
export function incidentCells(s: GameState, inc: Incident): number[] {
  if (enemyLevelOf(inc) !== 3) return [inc.cell];
  const stored = Array.isArray(inc.cells)
    ? inc.cells.filter((c) => Number.isInteger(c) && c >= 0 && c < s.cells.length)
    : [];
  const cells = [...new Set([inc.cell, ...stored])];
  if (cells.length > 1) return cells;
  return [inc.cell, ...neighborCells(inc.cell)
    .filter((c) => s.cells[c] && !s.cells[c]?.ruined)];
}
/** ¿Dos celdas están pegadas en alguna de las dos vistas
 *  (3 columnas en vertical, 7 en horizontal)? (v0.483: si el
 *  ataque está al lado de la vigilancia no hay que recorrer
 *  toda la escalera.) */
export function cellsAdjacent(a: number, b: number): boolean {
  if (a === b) return false;
  for (const cols of [3, GRID_COLS]) {
    const ax = a % cols, ay = Math.floor(a / cols);
    const bx = b % cols, by = Math.floor(b / cols);
    if (Math.abs(ax - bx) + Math.abs(ay - by) === 1) return true;
  }
  return false;
}
/** Ataque especial de cada tipo y nivel (orden del usuario
 *  2026-12-21): cada 4º golpe del enemigo es su ataque con
 *  nombre, animación y sonido propios y efecto real. Los
 *  porcentajes son sobre el golpe normal de ese enemigo. */
export interface EnemyAttackDef {
  name: { es: string; en: string };
  desc: { es: string; en: string };
}
export const ENEMY_SPECIAL_EVERY = 4;
export const ENEMY_ATTACKS: Record<EnemyType, Record<EnemyLevel, EnemyAttackDef>> = {
  incendio: {
    1: { name: { es: "Quemadura", en: "Burn" }, desc: { es: "Golpe + quemadura: 30% del golpe extra en 3 s sobre un defensor.", en: "Hit + burn: extra 30% of the hit over 3 s on one defender." } },
    2: { name: { es: "Llamarada", en: "Flare-up" }, desc: { es: "Hiere a TODOS los defensores de la sala al 45% del golpe.", en: "Hits ALL defenders in the room at 45% of the hit." } },
    3: { name: { es: "Infierno", en: "Inferno" }, desc: { es: "Todos los defensores de la sala y vecinas al 40% y daño a salas vecinas doble en ese golpe.", en: "All defenders in the room and neighbors at 40%, double room area damage on that hit." } },
  },
  aranas: {
    1: { name: { es: "Mordida", en: "Bite" }, desc: { es: "Golpe normal a un defensor.", en: "Normal hit on one defender." } },
    2: { name: { es: "Veneno", en: "Venom" }, desc: { es: "Golpe + veneno: 50% del golpe extra en 4 s sobre un defensor.", en: "Hit + venom: extra 50% of the hit over 4 s on one defender." } },
    3: { name: { es: "Red", en: "Web" }, desc: { es: "Inmoviliza a un defensor 4 s (no golpea) además del área de jefe.", en: "Immobilizes one defender for 4 s (cannot hit), on top of the boss area." } },
  },
  rata: {
    1: { name: { es: "Mordida rápida", en: "Quick bite" }, desc: { es: "Dos mordidas seguidas al 55% del golpe sobre el mismo defensor.", en: "Two quick bites at 55% of the hit on the same defender." } },
    2: { name: { es: "Embestida", en: "Charge" }, desc: { es: "Golpe al 180% y aturde al defensor 1,5 s.", en: "180% hit and stuns the defender for 1.5 s." } },
    3: { name: { es: "Jauría", en: "Pack" }, desc: { es: "Toda la jauría muerde: todos los defensores de la sala al 35%, además del área de jefe.", en: "The whole pack bites: all defenders in the room at 35%, on top of the boss area." } },
  },
  goblin: {
    1: { name: { es: "Puñalada", en: "Stab" }, desc: { es: "Golpe con 25% de crítico x2.", en: "Hit with 25% chance to crit x2." } },
    2: { name: { es: "Robo", en: "Steal" }, desc: { es: "Golpe y roba como máximo 3 de oro en todo el incidente; se recupera entero al vencerlo.", en: "Hit and steals at most 3 gold in the whole incident; fully recovered when you defeat it." } },
    3: { name: { es: "Bomba", en: "Bomb" }, desc: { es: "Explosión: todos los defensores de la sala al 50% y daño a la sala objetivo al 150% del área.", en: "Explosion: all defenders in the room at 50% and target-room damage at 150% of the area hit." } },
  },
  saqueador: {
    1: { name: { es: "Hachazo", en: "Axe chop" }, desc: { es: "Golpe con 25% de crítico x2.", en: "Hit with 25% chance to crit x2." } },
    2: { name: { es: "Robo", en: "Steal" }, desc: { es: "Golpe y roba como máximo 3 de oro en todo el incidente; se recupera entero al vencerlo.", en: "Hit and steals at most 3 gold in the whole incident; fully recovered when you defeat it." } },
    3: { name: { es: "Saqueo total", en: "Full plunder" }, desc: { es: "Todos los defensores de la sala al 50% y daño a la sala objetivo al 150% del área.", en: "All defenders in the room at 50% and target-room damage at 150% of the area hit." } },
  },
  murcielago: {
    1: { name: { es: "Chillido", en: "Screech" }, desc: { es: "Golpe y aturde al defensor 0,9 s.", en: "Hit and stuns the defender for 0.9 s." } },
    2: { name: { es: "Drenaje", en: "Drain" }, desc: { es: "Golpe y se cura el daño hecho.", en: "Hit and heals itself for the damage dealt." } },
    3: { name: { es: "Enjambre", en: "Swarm" }, desc: { es: "El enjambre ataca las vecinas al 75% del golpe (en vez de 50%) y se cura la mitad del daño total.", en: "The swarm hits neighbors at 75% of the hit (instead of 50%) and heals half the total damage." } },
  },
  troll: {
    1: { name: { es: "Garrotazo", en: "Club smash" }, desc: { es: "Golpe pesado al 130% a un defensor.", en: "Heavy 130% hit on one defender." } },
    2: { name: { es: "Golpe sísmico", en: "Seismic slam" }, desc: { es: "Golpe, aturde al defensor 2 s y daña la sala al 30% del golpe.", en: "Hit, stuns the defender 2 s and damages the room at 30% of the hit." } },
    3: { name: { es: "Terremoto", en: "Earthquake" }, desc: { es: "Todos los defensores de la sala al 50% y daño a sala objetivo y vecinas al 100% del área.", en: "All defenders in the room at 50% and target + neighbor room damage at 100% of the area hit." } },
  },
  escorpion: {
    1: { name: { es: "Pinzazo", en: "Pincer snap" }, desc: { es: "La pinza agarra a un defensor: golpe al 120% y lo aturde 0,7 s.", en: "The pincer grabs one defender: 120% hit and stuns them for 0.7 s." } },
    2: { name: { es: "Aguijón venenoso", en: "Venom sting" }, desc: { es: "Golpe + veneno de cristal: 60% del golpe extra en 4 s sobre un defensor.", en: "Hit + crystal venom: extra 60% of the hit over 4 s on one defender." } },
    3: { name: { es: "Cola de cristal", en: "Crystal tail" }, desc: { es: "La cola barre la sala: todos los defensores al 35% y veneno del 30% en 3 s, además del área de jefe.", en: "The tail sweeps the room: all defenders at 35% plus 30% venom over 3 s, on top of the boss area." } },
  },
  babosa: {
    1: { name: { es: "Escupitajo ácido", en: "Acid spit" }, desc: { es: "Golpe a un defensor y el ácido corroe la sala al 20% del golpe.", en: "Hit on one defender and the acid corrodes the room at 20% of the hit." } },
    2: { name: { es: "Charco ácido", en: "Acid pool" }, desc: { es: "Todos los defensores de la sala al 35% y daño a la sala al 30% del golpe.", en: "All defenders in the room at 35% and room damage at 30% of the hit." } },
    3: { name: { es: "Lluvia ácida", en: "Acid rain" }, desc: { es: "Defensores de la sala y vecinas al 35% y el área de jefe corroe al 150%.", en: "Defenders in the room and neighbors at 35%, boss area corrodes at 150%." } },
  },
  espectro: {
    1: { name: { es: "Toque helado", en: "Chilling touch" }, desc: { es: "Golpe y el frío espectral aturde al defensor 1,2 s.", en: "Hit and the spectral chill stuns the defender for 1.2 s." } },
    2: { name: { es: "Drenaje de alma", en: "Soul drain" }, desc: { es: "Golpe al 130% y se cura todo el daño hecho.", en: "130% hit and heals itself for all the damage dealt." } },
    3: { name: { es: "Grito espectral", en: "Spectral scream" }, desc: { es: "Todos los defensores de la sala al 40% y aturdidos 0,8 s, además del área de jefe.", en: "All defenders in the room at 40% and stunned for 0.8 s, on top of the boss area." } },
  },
};

/** Arma según el equipo equipado: manda la animación y el daño. */
export type WeaponKind = "hacha" | "magia" | "patada" | "grito" | "puno";
export function weaponKind(orc: Orc): WeaponKind {
  if (orc.equip.FUE) return "hacha";
  if (orc.equip.INT) return "magia";
  if (orc.equip.AGI) return "patada";
  if (orc.equip.CAR) return "grito";
  return "puno";
}
/** Ataque largo (v0.483): magia y grito alcanzan al JEFE
 *  desde otra sala atacada; puño, hacha y patada son cuerpo
 *  a cuerpo y el orco corre a la sala del enemigo. */
export function isLongRangeWeapon(kind: WeaponKind): boolean {
  return kind === "magia" || kind === "grito";
}
export function orcLongRange(orc: Orc): boolean {
  return isLongRangeWeapon(weaponKind(orc));
}
/** Daño por golpe de un orco según su equipo. */
export function orcDamage(orc: Orc): number {
  switch (weaponKind(orc)) {
    case "hacha": return 4 + effectiveStat(orc, "FUE") * 1.3;
    case "magia": return 3 + effectiveStat(orc, "INT") * 1.2;
    case "patada": return 3 + effectiveStat(orc, "AGI") * 1.1;
    case "grito": return 2 + effectiveStat(orc, "CAR") * 1.0;
    default: return 2 + effectiveStat(orc, "FUE") * 0.8;
  }
}
/** Golpe reciente para el número de daño flotante sobre el enemigo. */
export interface CombatFx {
  id: number;
  orcId: number;
  dmg: number;
  kind: WeaponKind;
  at: number;
}

/** Golpe reciente del enemigo a un orco defensor (daño flotante
 *  rojo sobre el orco golpeado). */
export interface EnemyFx {
  id: number;
  orcId: number;
  dmg: number;
  at: number;
}

/** Golpe reciente del enemigo a la SALA (sin defensores): daño
 *  flotante sobre la sala atacada. */
export interface RoomFx {
  id: number;
  cell: number;
  dmg: number;
  at: number;
}

/** Mejora reciente de entrenamiento/estudio para el flotante +N STAT. */
export interface TrainFx {
  id: number;
  orcId: number;
  stat: Stat;
  amount: number;
  at: number;
}

/** Burbuja de charla entre orcos (2026-12-21): diálogo
 *  coherente con la sala donde están (CHAT_DIALOGUES en i18n:
 *  la cocina habla de comida, la mina de minerales, la
 *  enfermería de heridos…). Un orco dice la primera frase y
 *  otro de la MISMA sala responde la segunda ~1,4 s después
 *  (reply=true), en el idioma del juego. */
export interface ChatFx {
  id: number;
  orcId: number;
  /** Índice del par de diálogo de su sala. */
  phrase: number;
  at: number;
  room?: RoomType;
  reply?: boolean;
  /** Texto literal (v0.483): la orden que el Mayordomo acaba
   *  de dar, dicha en su burbuja tal cual quedó en su log. */
  text?: string;
}
/** Pares de diálogo por sala en i18n CHAT_DIALOGUES. */
export const CHAT_DIALOGUES_PER_ROOM = 4;

/** Excavación con tiempo (v0.242): orcos picando una celda.
 *  progress/total en «puntos de pico»; cada orco aporta
 *  digPowerPerMin según FUE y Eficiencia. */
export interface DigJob {
  cell: number;
  type: RoomType;
  progress: number;
  total: number;
  orcIds: number[];
  ironCost: number;
  goldCost: number;
  startedAt: number;
}
/** Expedición (v0.242): orcos fuera por botín con riesgo. */
export interface Expedition {
  id: number;
  orcIds: number[];
  tier: number; // 1..3
  startedAt: number;
  endsAt: number;
  /** Nivel de la Sala de expedición con Guía presente al
   *  salir (v0.571): +10% de botín y -10% de heridos por
   *  nivel. 0/ausente = salió sin Guía. */
  guideLevel?: number;
}
/** Entrada del diario de oro (v0.350): cada gasto/ganancia se
 *  registra al momento con su concepto, sin esperar a que el
 *  servidor lo acredite o lo liquide. Importe con signo. */
export interface GoldJournalEntry {
  id: number;
  at: number;
  amount: number;
  concept: string;
  detail?: string;
}
/** Prioridad principal que el jugador da al Mayordomo
 *  (v0.470): manda en cómo reparte al personal. */
export type ButlerPriority =
  | "equilibrada" | "comida" | "hierro" | "defensa" | "salud"
  | "entrenamiento";
export interface ButlerLogEntry { at: number; text: string }
/** Ajustes del Mayordomo (v0.470), guardados con la partida. */
export interface ButlerSettings {
  enabled: boolean;
  priority: ButlerPriority;
  /** Huir del combate con vida por debajo de este % (20/35/50). */
  fleePct: number;
  autoAssign: boolean;
  optimize: boolean;
  care: boolean;
  lastRunAt: number;
  /** Día UTC del contador de oro pagado hoy. */
  day: string;
  goldPaidToday: number;
  log: ButlerLogEntry[];
}
export function defaultButlerSettings(now: number = Date.now()): ButlerSettings {
  return {
    enabled: true, priority: "equilibrada", fleePct: 35,
    autoAssign: true, optimize: true, care: true,
    lastRunAt: 0, day: utcDayKey(now), goldPaidToday: 0, log: [],
  };
}
const BUTLER_PRIORITIES: ButlerPriority[] = [
  "equilibrada", "comida", "hierro", "defensa", "salud", "entrenamiento",
];
/** Sanea los ajustes del Mayordomo en partidas viejas o con
 *  valores inválidos (v0.470). Nunca pisa ajustes válidos. */
export function sanitizeButler(s: GameState, now: number = Date.now()): ButlerSettings {
  const raw = (s.butler ?? {}) as Partial<ButlerSettings>;
  const d = defaultButlerSettings(now);
  const flee = [20, 35, 50].includes(raw.fleePct as number)
    ? (raw.fleePct as number) : d.fleePct;
  s.butler = {
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : d.enabled,
    priority: BUTLER_PRIORITIES.includes(raw.priority as ButlerPriority)
      ? (raw.priority as ButlerPriority) : d.priority,
    fleePct: flee,
    autoAssign: typeof raw.autoAssign === "boolean" ? raw.autoAssign : d.autoAssign,
    optimize: typeof raw.optimize === "boolean" ? raw.optimize : d.optimize,
    care: typeof raw.care === "boolean" ? raw.care : d.care,
    lastRunAt: Number.isFinite(raw.lastRunAt) ? Math.max(0, raw.lastRunAt as number) : 0,
    day: typeof raw.day === "string" && raw.day ? raw.day : d.day,
    goldPaidToday: Number.isFinite(raw.goldPaidToday)
      ? Math.max(0, raw.goldPaidToday as number) : 0,
    log: Array.isArray(raw.log)
      ? raw.log.filter((e) => e && Number.isFinite(e.at) &&
          typeof e.text === "string").slice(-12)
      : [],
  };
  return s.butler;
}

/** Actividad de un orco dentro de una sala (v0.541, orden del
 *  usuario: «debería haber logs de cada sala para saber
 *  realmente si los orcos la usan o no»). Cada orco presente
 *  en una sala se clasifica en UNA actividad por tick; el log
 *  acumula entradas y minutos-orco por sala y actividad. */
export type RoomUseKind =
  | "trabajo" | "descanso" | "durmiendo" | "taberna" | "borracho"
  | "templo" | "paciente" | "caido" | "embarazo" | "cuidado_bebe"
  | "encuentro" | "entrenamiento" | "estudio" | "patrulla"
  | "defensa" | "presente";
export const ROOM_USE_KINDS: RoomUseKind[] = [
  "trabajo", "descanso", "durmiendo", "taberna", "borracho",
  "templo", "paciente", "caido", "embarazo", "cuidado_bebe",
  "encuentro", "entrenamiento", "estudio", "patrulla",
  "defensa", "presente",
];
/** Hechos puntuales que también se cuentan por sala (v0.541):
 *  borracheras, encuentros, embarazos, partos, visitas al
 *  templo por tipo, sesiones completadas, pacientes
 *  recuperados, candidatos captados y charlas. */
export type RoomUseEvent =
  | "borrachera" | "encuentro" | "embarazo" | "parto" | "bebe_tribu"
  | "confesion" | "pedir" | "misa" | "sesion" | "recuperado"
  | "candidato" | "charla" | "fabricado" | "pocion";
export const ROOM_USE_EVENTS: RoomUseEvent[] = [
  "borrachera", "encuentro", "embarazo", "parto", "bebe_tribu",
  "confesion", "pedir", "misa", "sesion", "recuperado",
  "candidato", "charla", "fabricado", "pocion",
];
/** Uso acumulado de un tipo de sala desde que empezó el
 *  registro (roomUseSince). minutes = minutos-orco presentes
 *  (2 orcos durante 10 min = 20). */
export interface RoomUseStat {
  visits: number;
  minutes: number;
  firstAt: number;
  lastAt: number;
  byKind: Partial<Record<RoomUseKind, { visits: number; minutes: number }>>;
  events: Partial<Record<RoomUseEvent, number>>;
}
/** Entrada reciente del log de salas (últimas 300): una
 *  entrada de orco a una sala/actividad o un hecho puntual. */
export interface RoomUseEntry {
  at: number;
  cell: number;
  type: RoomType;
  kind: RoomUseKind | "evento";
  event?: RoomUseEvent;
  orcId?: number;
  orcName?: string;
}
export const ROOM_USE_LOG_MAX = 300;

export interface GameState {
  version: 1;
  resources: Record<Resource, number>;
  cells: (Room | null)[];
  orcs: Orc[];
  inventory: Record<string, number>;
  /** Mejoras permanentes compradas en la tienda (id -> veces).
   *  Ausente en partidas anteriores a 2026-12-21. */
  upgrades?: Record<string, number>;
  counters: {
    produced: Record<Resource, number>;
    builtTypes: RoomType[];
    soldUnits: number;
    incidentsWon: number;
    equipped: number;
    recruited: number;
    built?: number;
    upgraded?: number;
    banished?: number;
    /** Contadores de misiones (2026-12-21): oro ganado de verdad
     *  (producción forja/taller + mercado + botín; NO recompensas
     *  de misiones/objetivos, para que reclamar no alimente la
     *  misión de ganar oro), sesiones de entrenamiento/estudio
     *  completadas, vida curada en total y enemigos élite (NV2+)
     *  y jefes (NV3) derrotados. Ausentes en partidas anteriores:
     *  arrancan en 0 (las misiones usan base al empezar el
     *  periodo, así que no hay progreso retroactivo). */
    goldEarned?: number;
    trained?: number;
    healed?: number;
    elitesWon?: number;
    bossesWon?: number;
    digsDone?: number;
    expeditionsDone?: number;
    floorBossesWon?: number;
  };
  objectivesClaimed: string[];
  /** Picos históricos (v0.206, granjas de puntos cerradas):
   *  máximo de orcos/salas/niveles de sala alcanzados a la vez
   *  e ítems únicos equipados alguna vez. Los puntos y las
   *  misiones de reclutar/construir/mejorar/equipar cuentan
   *  picos, no acciones repetibles: aceptar+desterrar, equipar
   *  intercambiando y demoler+reconstruir ya no dan puntos ni
   *  misión infinitos. Ausentes en partidas anteriores:
   *  ensureState los inicializa desde el estado actual. */
  peakOrcs?: number;
  peakRooms?: number;
  peakRoomLevelSum?: number;
  equippedItemIds?: string[];
  /** Último salvamento de emergencia reclamado (ms). */
  emergencySalvageAt?: number;
  /** Intenciones de quema ya entregadas a esta partida
   *  (v0.206): se marcan en la misma actualización que entrega
   *  el ítem/mejora, así recuperar una quema confirmada tras
   *  cerrar el juego nunca entrega dos veces. */
  appliedBurnIntentIds?: string[];
  incident: Incident | null;
  nextIncidentAt: number;
  /** Último incidente aparecido/resuelto (ronda 11): el
   *  siguiente no puede adelantarse a lastIncidentAt+3 min
   *  editando nextIncidentAt en la partida guardada. */
  lastIncidentAt?: number;
  radioProgress: number;
  radioReadyWarned: boolean;
  candidates?: Candidate[];
  missions?: MissionsState;
  /** Libro de misiones ya reclamadas por periodo+tipo
   *  («daily:2026-12-24:comida»): aunque una entrada guardada
   *  vuelva con claimed=false o duplicada, no se paga dos
   *  veces en el mismo periodo. Se poda a periodos vigentes. */
  missionsClaimedKeys?: string[];
  combatFx?: CombatFx[];
  enemyFx?: EnemyFx[];
  roomFx?: RoomFx[];
  trainFx?: TrainFx[];
  chatFx?: ChatFx[];
  /** Próxima charla entre orcos (instante). Se programa cada
   *  20-45 s si hay una sala con 2+ orcos presentes. */
  nextChatAt?: number;
  /** Nombre de usuario del jugador (editable en su perfil).
   *  El primero es gratis; cambiarlo cuesta oro y solo se puede
   *  cada 7 días (v0.268). */
  playerName?: string;
  playerNameChangedAt?: number;
  /** Wallet del navegador (Base Sepolia testnet) vinculada a la partida.
   *  Solo identidad/prueba: no afecta a la economía. */
  walletAddress?: string;
  /** Wallet dueña de esta partida (dirección en minúsculas). Desde
   *  2026-12-21 cada cuenta tiene SU partida (clave por userId):
   *  otra cuenta en el mismo navegador no hereda esta ni puede
   *  cobrar su caja de bienvenida encima. La partida anterior sin
   *  dueño se vincula a la primera cuenta que entra (la del
   *  jugador, con su sesión ya guardada) sin perder nada. */
  ownerUserId?: string;
  /** Último aviso de excedente convertido en hierro (anti-spam). */
  lastOverflowLogAt?: number;
  /** Hierro por excedente acumulado desde el último aviso. */
  overflowGoldPending?: number;
  /** Aviso de la migración de monedas v0.112 pendiente de ver:
   *  cuánto oro tenía, cuánto quedó en oro y cuánto pasó a
   *  hierro. La UI lo muestra una vez y lo limpia al aceptar. */
  coinMigrationNotice?: { goldBefore: number; goldKept: number; iron: number } | null;
  /** Oro GENERADO acumulado (para el 5% de referidos): producción
   *  de forja/taller (tick y offline), ventas en el mercado,
   *  recompensas de objetivos/misiones y botín de enemigos. NO
   *  cuenta reembolsos (demolición/entrenamiento), la caja sorpresa,
   *  la caja de bienvenida ni reclamos de referidos. El servidor de
   *  referidos acredita el 5% del incremento desde el último
   *  reporte. Ausente en partidas anteriores: arranca en lo ya
   *  producido y el primer reporte fija la base sin acreditar el
   *  pasado. */
  goldGeneratedTotal?: number;
  /** Nivel de refugio ya alcanzado con la curva anterior: el
   *  nivel nunca baja aunque la curva nueva pida más puntos para
   *  el siguiente. Ausente en partidas anteriores a 2026-12-20:
   *  ensureState lo fija con la fórmula vieja para conservar el
   *  nivel que ya tenía el jugador. */
  levelFloor?: number;
  /** Crédito de puntos de la migración a la curva v0.337 (×5 XP
   *  por nivel): compensa lo ya subido con la curva anterior para
   *  que nadie baje de nivel ni pierda su progreso dentro del
   *  nivel (escalado ×5). 0 en partidas creadas desde v0.337. */
  levelPointsCredit?: number;
  /** La partida ya migró a la curva de nivel v0.337. Ausente en
   *  partidas anteriores: la migración corre una sola vez. */
  levelCurve337?: boolean;
  /** La partida ya migró a la curva de XP de orcos v0.338 (×3
   *  XP por nivel): la XP parcial de cada orco se escaló ×3 una
   *  sola vez para conservar su progreso dentro del nivel.
   *  Ausente en partidas anteriores. */
  orcXpCurve338?: boolean;
  /** Id de la caja de bienvenida de referidos ya aplicada a esta
   *  partida (idempotencia: nunca se suma dos veces). */
  referralWelcomeId?: string;
  /** Hierro de la caja de bienvenida ya aplicado (tramos
   *  v0.134: la caja se libera por progreso; esto evita sumar
   *  un tramo dos veces si la confirmación se pierde). */
  referralWelcomeApplied?: number;
  /** Id del último reclamo de oro de referidos ya aplicado. */
  referralClaimId?: string;
  /** Todos los reclamos de referidos ya aplicados a esta
   *  partida (idempotencia y re-confirmación al servidor: un
   *  reclamo aplicado pero sin confirmar bloqueaba el saldo
   *  nuevo, arreglo 2026-12-21). */
  referralClaimIds?: string[];
  /** Hashes de compras de oro (ETH Sepolia; antes USDC) ya aplicadas a esta
   *  partida (v0.122, idempotencia: el servidor verifica el
   *  pago y guarda la compra por hash; aquí se anota al sumar
   *  el oro para que el mismo hash nunca acredite dos veces,
   *  aunque la confirmación al servidor se pierda). */
  goldPurchaseTxHashes?: string[];
  /** Libro mayor de oro (v0.134, crítico 1): oro ganado/gastado
   *  en el cliente aún sin sincronizar con el saldo del servidor
   *  (/api/gold). El servidor acredita lo ganado con tope por
   *  tiempo y devuelve el saldo autoritativo; editar la partida
   *  ya no da oro gratis. Ausentes en partidas anteriores = 0 y
   *  la primera sincronización registra el saldo actual como
   *  inicial verificado, sin castigar. */
  goldPendingEarned?: number;
  goldPendingSpent?: number;
  /** El saldo ya se registró en el servidor (migración hecha). */
  goldLedgerSynced?: boolean;
  /** Oro generado por la Fundición en el día UTC guardado
   *  (tope diario). Ausente en partidas anteriores = 0 hoy. */
  fundicionDay?: { day: string; produced: number };
  /** Economía del oro (v0.172 diseño, v0.173 desplegada):
   *  oro quemado en total por este jugador (ítems de tienda,
   *  servicios premium y construir/mejorar salas) y oro minteado
   *  en total por su Fundición. Ausentes en partidas anteriores
   *  = 0; el saldo y el progreso no cambian. */
  goldBurnedTotal?: number;
  goldSmelteryMintedTotal?: number;
  /** Quema pendiente de firmar en cadena (v0.173): desde la
   *  v0.186 comprar ítems/mejoras quema el oro de una vez en la
   *  misma compra (firma + confirmación antes de entregar), así
   *  que aquí solo queda la pendiente anterior a la v0.186, el
   *  resto sin mintear que netea contra derecho en el servidor
   *  y los gastos automáticos (upkeep/robo, sin firma posible).
   *  El panel de economía la quema con burnForItem/
   *  burnForUpgrade; el servidor lleva la misma cola. */
  goldPendingBurnItem?: number;
  goldPendingBurnUpgrade?: number;
  /** Consumo automático pendiente de debitar del Banco
   *  (v0.232): upkeep de salas nv5 y robo del goblin. El
   *  servidor lo netea contra derecho sin acreditar o lo
   *  debita del saldo único vía operator (debitConsumption
   *  con topes duros). Ausentes en partidas anteriores = 0. */
  goldPendingConsumptionUpkeep?: number;
  goldPendingConsumptionSteal?: number;
  /** Restitución pendiente (v0.593): robo recuperado y
   *  reembolsos; el servidor la acredita solo hasta lo
   *  debitado, nunca como ganado nuevo. */
  goldPendingRestitution?: number;
  /** Oro de Fundición acumulado sin reclamar (v0.209): la
   *  producción se acumula aquí y NO entra en el saldo; desde
   *  1 oro se puede reclamar y el servidor lo valida con sus
   *  topes (diario por nivel, allowance de tiempo, global
   *  240/día) y lo mintea a la wallet vía el operador. */
  goldPendingSmelteryMint?: number;
  /** Derecho de migración 1:1 registrado en el servidor una
   *  sola vez (v0.173): saldo actual convertido a GGOLD
   *  pendiente de mint del operador, sin perder progreso. */
  goldMigrationEntitlement?: number;
  /** Saldo único real en el Banco según la última
   *  sincronización (v0.232; antes GGOLD en wallet v0.183).
   *  Gastar/vender lo baja en la misma cantidad confirmada. */
  ggoldBalance?: number;
  /** Componentes del saldo único conocidos del servidor
   *  (v0.313): oro inicial no redimible que queda y oro
   *  ganado ya acreditado pero aún sin entrar al Banco
   *  (se acredita en fracciones por allowance y solo pasa
   *  al Banco al juntar 1 entero). Sin sumarlos, la cifra
   *  visible bajaba sola en cada sync: lo acreditado salía
   *  del pendiente y no aparecía en ningún sitio (cuenta
   *  nueva: +3 de objetivo -> 2,63 -> 2,57 sin gastar). */
  goldStartCreditKnown?: number;
  goldEarnedUncreditedKnown?: number;
  /** Upkeep nv5 acumulado sin registrar en el log (v0.313):
   *  se anota en el registro de la tribu al juntar 0,10. */
  goldUpkeepLogAcc?: number;
  /** Diario de oro con concepto (v0.350), últimas 240
   *  entradas; el upkeep se agrega por día UTC. */
  goldJournal?: GoldJournalEntry[];
  goldJournalSeq?: number;
  /** Los pendientes anteriores a v0.350 ya entraron al diario. */
  goldJournal350?: boolean;
  /** Ajustes del Mayordomo (v0.470). Ausente en partidas
   *  anteriores: ensureState lo crea con valores por defecto. */
  butler?: ButlerSettings;
  nextOrcId: number;
  lastSeen: number;
  startedAt: number;
  log: string[];
  /** Ajustes de audio/idioma guardados con la partida (la UI también
   *  los guarda en localStorage). Ausente en partidas anteriores. */
  /** Excavaciones en curso (v0.242). */
  digs?: DigJob[];
  /** Expediciones fuera del refugio (v0.242). */
  expeditions?: Expedition[];
  /** Pisos profundos ya liberados de su jefe. */
  floorsCleared?: number[];
  /** Pisos con la losa rota a pico (v0.349): sin romper el
   *  piso no se excava ninguna sala en él. */
  brokenFloors?: number[];
  /** Orcos rompiendo la losa de un piso (v0.349). */
  floorBreak?: {
    floor: number; progress: number; total: number;
    orcIds: number[]; startedAt: number;
    /** Coste pagado al empezar (v0.384): hierro siempre y oro
     *  desde el piso 5; cancelar devuelve la mitad. */
    ironCost?: number; goldCost?: number;
  } | null;
  /** Sala esperando a que caiga el jefe de su piso. */
  pendingFloorRoom?: { cell: number; type: RoomType; ironCost: number; goldCost: number } | null;
  /** Cola de salas pagadas esperando jefe de piso (v0.288): ninguna se pierde. */
  pendingFloorRooms?: { cell: number; type: RoomType; ironCost: number; goldCost: number }[];
  /** Legado (hasta v0.399): tras vencer el plazo el jefe se
   *  retiraba 10 min y volvía, bloqueando la celda en bucle.
   *  Desde v0.400, si se le acaba el tiempo libera la celda
   *  para siempre; un valor >0 en una partida vieja marca que
   *  ya se le acabó el tiempo y ensureState libera al cargar. */
  floorBossCooldownUntil?: number;
  patrolDay?: string;
  patrolLootToday?: number;
  armoryDay?: string;
  armoryCraftsToday?: number;
  expeditionDay?: string;
  expeditionsToday?: number;
  labDay?: string;
  labPotionsToday?: number;
  labNextAtByCell?: Record<string, number>;
  /** Avance del laboratorio por celda (v0.581): minutos de
   *  trabajo base acumulados hacia la próxima poción. Sin
   *  personal se pausa y el avance no se pierde. */
  labProgressByCell?: Record<string, number>;
  treasuryIronDay?: string;
  treasuryIronPaidToday?: number;
  templeBlessingUntil?: number;
  /** Restauración v0.244 aplicada a esta partida (ms). Solo
   *  la wallet afectada la trae; marca que ya se recuperó. */
  restoreV244At?: number;
  /** Clan (v0.242): id/nombre y bonus de defensa aliada que
   *  manda el servidor social al abrir el panel. */
  clanId?: string;
  clanName?: string;
  clanDefensePct?: number;
  prisoners?: number;
  /** Historial de hierro (v0.440): ganancias y gastos con su
   *  motivo, últimos 120. Se ve tocando el hierro del HUD. */
  ironLedger?: { at: number; delta: number; reason: string }[];
  /** Producción bruta de hierro acumulada sin asentar aún en
   *  el historial (se asienta en bloques, no cada segundo;
   *  mientras tanto se ve como «en curso» en el historial). */
  ironProdAcc?: number;
  /** Consumo bruto de hierro de las salas (fundición) sin
   *  asentar aún; separado de la producción para que el
   *  historial enseñe ganancias y gastos, no solo el neto. */
  ironUseAcc?: number;
  /** Cuándo empezó a acumularse el bloque en curso. */
  ironAccSince?: number;
  /** Suma de todo lo asentado en el historial: la red de
   *  seguridad compara el saldo real contra lo asentado y
   *  asienta cualquier resto que se le escape a una fuente. */
  ironLedgerTotal?: number;
  /** Log de uso por sala (v0.541): uso acumulado por tipo de
   *  sala, entradas recientes y desde cuándo se registra.
   *  Ausente en partidas anteriores: arranca en cero al
   *  primer tick, sin inventar uso pasado. */
  roomUse?: Partial<Record<RoomType, RoomUseStat>>;
  /** Mismo registro por sala individual (v0.541): clave
   *  «celda:tipo». Con dos cocinas, una sin uso no queda
   *  oculta por la otra: cada sala tiene su propio log. */
  roomUseByCell?: Record<string, RoomUseStat>;
  roomUseLog?: RoomUseEntry[];
  roomUseSince?: number;
  /** Próxima revisión de la IA de orcos sin sala (v0.551). */
  nextIdleAiAt?: number;
  /** Venta automática del Mercado (v0.561): última hora de
   *  precio (epoch/3.600.000) en que los mercaderes ya
   *  vendieron cada recurso, para vender una sola vez por
   *  hora buena y no vaciar el almacén a trozos. Ausente en
   *  partidas anteriores. */
  marketAutoHour?: Partial<Record<"comida" | "agua" | "energia" | "minerales", number>>;
  /** Última venta automática (v0.561), para enseñarla en el
   *  panel del Mercado. */
  marketAutoLast?: {
    at: number;
    resource: "comida" | "agua" | "energia" | "minerales";
    qty: number;
    iron: number;
    premiumPct: number;
  };
  /** Cap diario de prisión (v0.311): capturas y ventas por día UTC. */
  prisonerDay?: string;
  prisonersCapturedToday?: number;
  prisonersSoldToday?: number;
  /** Próxima revisión horaria de fugas de prisioneros
   *  (v0.571). Ausente en partidas anteriores: arranca a
   *  una hora vista, sin fuga instantánea al actualizar. */
  prisonEscapeCheckAt?: number;
  labBoostUntil?: number;
  /** Elixir de guardia activo hasta este instante (+25% daño). */
  guardBoostUntil?: number;
  /** Próxima poción que produce el laboratorio (v0.268). */
  labNextAt?: number;
  nurseryReadyAt?: number;
  /** Romance en curso (v0.278): primero se coquetean donde
   *  estén y luego van juntos a un dormitorio; al terminar
   *  ese tiempo hay una probabilidad baja de embarazo. No se
   *  puede forzar ni predecir desde la guardería. */
  romance?: {
    stage: "flirting" | "bedroom";
    motherId: number;
    fatherId: number;
    stageEndsAt: number;
    bedroomCell: number | null;
  } | null;
  /** Próximo momento en que puede surgir un coqueteo (v0.278):
   *  horas al azar, nunca un reloj exacto visible. */
  nextRomanceAt?: number;
  /** Bebé orco en la cuna (v0.268, mamíferos): crece hasta
   *  readyAt y entonces se une a la tribu con stats heredados. */
  nurseryBaby?: {
    readyAt: number;
    bornAt?: number;
    born?: boolean;
    motherId?: number;
    parents: [string, string];
    stats: Record<Stat, number>;
    skin: number;
    hair: number;
  } | null;
  /** Fabricación en curso en la armería (v0.268): equipo al
   *  azar al terminar, rareza según el nivel guardado. */
  armoryJob?: {
    startedAt: number; endsAt: number; level: number;
    /** Avance acumulado (v0.581) en minutos de trabajo base;
     *  ausente en fabricaciones empezadas antes, que terminan
     *  a su endsAt como antes. */
    progressMin?: number;
    /** Tiempo base total de esta fabricación (v0.581). */
    baseMin?: number;
  } | null;
  /** Aviso «armería libre» ya dado (v0.384): no repetir el log
   *  cada tick; se rearma al empezar a fabricar. */
  armoryIdleWarned?: boolean;
  /** Aviso «laboratorio libre/parado» ya dado por celda
   *  (v0.384): no repetir el log cada tick. */
  labIdleWarnedByCell?: Record<string, boolean>;
  /** Hierro depositado en la tesorería (v0.268): protegido del
   *  robo y con interés lento; se retira desde su panel. */
  treasuryIron?: number;
  treasuryIronAcc?: number;
  /** Próxima visita de un orco al templo (v0.268). */
  nextTempleVisitAt?: number;
  treasuryAcc?: number;
  /** Día UTC y oro ya pagado hoy por interés de tesorería (v0.255). */
  treasuryDay?: string;
  treasuryPaidToday?: number;
  /** Entregas sociales ya aplicadas (comercio/clan, idempotencia). */
  socialAppliedIds?: string[];
  /** Entregas de ítem ya gastadas en servidor antes de
   *  aplicarlas a la mochila (v0.326, medio 53). */
  socialDeliveryConsumed?: Record<string, number>;
  settings?: {
    lang: "en" | "es";
    music: number;
    sfx: number;
    // v0.440: sin ambiente; opcional por partidas viejas.
    ambience?: number;
    muted: boolean;
    hudHidden?: boolean;
  };
}

function logEvent(s: GameState, msg: string) {
  s.log = [msg, ...s.log].slice(0, 30);
}

// ------------------------------------------------- log de uso de salas
// v0.541 (orden del usuario): cada sala registra si los orcos
// la usan de verdad. Por tipo de sala: entradas, minutos-orco
// presentes (en línea por tick; sin conexión, los minutos
// simulados con tope de 3 h), desglose por actividad, hechos
// puntuales y última vez usada. Más las últimas 300 entradas
// con orco, sala y actividad. El registro arranca en cero la
// primera vez: no se inventa uso anterior a la v0.541.

function roomUseStatFor(s: GameState, type: RoomType, now: number): RoomUseStat {
  if (!s.roomUse || typeof s.roomUse !== "object") s.roomUse = {};
  let stat = s.roomUse[type];
  if (!stat) {
    stat = { visits: 0, minutes: 0, firstAt: now, lastAt: now, byKind: {}, events: {} };
    s.roomUse[type] = stat;
  }
  if (!stat.byKind || typeof stat.byKind !== "object") stat.byKind = {};
  if (!stat.events || typeof stat.events !== "object") stat.events = {};
  return stat;
}

export function roomUseCellKey(cell: number, type: RoomType): string {
  return `${cell}:${type}`;
}

function roomUseCellStatFor(
  s: GameState, cell: number, type: RoomType, now: number,
): RoomUseStat {
  if (!s.roomUseByCell || typeof s.roomUseByCell !== "object")
    s.roomUseByCell = {};
  const key = roomUseCellKey(cell, type);
  let stat = s.roomUseByCell[key];
  if (!stat) {
    stat = { visits: 0, minutes: 0, firstAt: now, lastAt: now, byKind: {}, events: {} };
    s.roomUseByCell[key] = stat;
  }
  if (!stat.byKind || typeof stat.byKind !== "object") stat.byKind = {};
  if (!stat.events || typeof stat.events !== "object") stat.events = {};
  return stat;
}

function pushRoomUseEntry(s: GameState, entry: RoomUseEntry) {
  if (!Array.isArray(s.roomUseLog)) s.roomUseLog = [];
  s.roomUseLog.push(entry);
  if (s.roomUseLog.length > ROOM_USE_LOG_MAX)
    s.roomUseLog = s.roomUseLog.slice(-ROOM_USE_LOG_MAX);
}

/** Cuenta un hecho puntual en su sala y lo anota en el log
 *  reciente (borrachera, encuentro, embarazo, parto, visita
 *  al templo, sesión completada, paciente recuperado,
 *  candidato captado, charla, ítem fabricado, poción). */
export function recordRoomEvent(
  s: GameState, type: RoomType, event: RoomUseEvent, now: number,
  orc?: Orc | null, cell?: number,
) {
  // Si el hecho llega antes que el primer tick (una charla,
  // un embarazo offline…), el registro arranca igual de
  // limpio: siembra presencias sin contarlas como visitas.
  if (s.roomUseSince == null) initRoomUse(s, now);
  const stat = roomUseStatFor(s, type, now);
  stat.events[event] = (stat.events[event] ?? 0) + 1;
  stat.lastAt = Math.max(stat.lastAt, now);
  const atCell = cell ?? orc?.room ?? s.cells.findIndex((r) => r?.type === type);
  if (atCell >= 0 && s.cells[atCell]?.type === type) {
    const cellStat = roomUseCellStatFor(s, atCell, type, now);
    cellStat.events[event] = (cellStat.events[event] ?? 0) + 1;
    cellStat.lastAt = Math.max(cellStat.lastAt, now);
  }
  pushRoomUseEntry(s, {
    at: now, cell: atCell, type, kind: "evento", event,
    ...(orc ? { orcId: orc.id, orcName: orc.name } : {}),
  });
}

/** Dónde está un orco y qué hace allí, para el log de salas.
 *  Null si no está dentro de ninguna sala (caminando, de
 *  expedición, excavando, rescatando fuera…). «trabajo» solo
 *  si la sala está encendida y sin ataque: presente en una
 *  sala apagada o arruinada cuenta como «presente», no como
 *  uso productivo. */
export function roomUsePresence(
  s: GameState, orc: Orc, now: number,
  powered: Set<number>, attacked: Set<number>,
): { cell: number; type: RoomType; kind: RoomUseKind } | null {
  if (orc.expeditionId != null || orc.digCell != null ||
      orc.floorBreakFloor != null || orc.rescueTargetId != null) return null;
  // Vigía revisando otra sala en su patrulla.
  if (orc.patrolCell != null && !orc.defending &&
      (orc.patrolArriveAt ?? 0) <= now && now < (orc.patrolLeaveAt ?? 0)) {
    const room = s.cells[orc.patrolCell];
    if (room) return { cell: orc.patrolCell, type: room.type, kind: "patrulla" };
    return null;
  }
  if (orc.patrolCell != null && !orc.defending &&
      now < (orc.patrolBackAt ?? 0)) return null; // caminando de patrulla
  const cell = orc.room;
  if (cell === null || !orcArrived(orc, now)) return null;
  const room = s.cells[cell];
  if (!room) return null;
  const type = room.type;
  let kind: RoomUseKind;
  if (orc.down) kind = "caido";
  else if (orc.medical === "recovering") kind = "paciente";
  else if (orc.medical) return null; // corriendo a la enfermería
  else if (s.romance?.stage === "bedroom" &&
      s.romance.bedroomCell === cell &&
      (s.romance.motherId === orc.id || s.romance.fatherId === orc.id))
    kind = "encuentro";
  else if (orcPregnant(orc)) kind = "embarazo";
  else if (orcCaringBaby(orc)) kind = "cuidado_bebe";
  else if (orc.templeVisitUntil != null) kind = "templo";
  else if (orc.drunkUntil != null && now < orc.drunkUntil) kind = "borracho";
  else if (orcSleeping(orc)) kind = "durmiendo";
  else if (orcOnBreak(orc)) kind = type === "cerveceria" ? "taberna" : "descanso";
  else if (orcLocked(orc, now))
    kind = type === "biblioteca" ? "estudio" : "entrenamiento";
  else if (orc.defending || orc.meleePost != null) kind = "defensa";
  else if (type === "almacen") kind = "presente";
  else if (type === "estar" || type === "dormitorio") kind = "descanso";
  else if (room.ruined) kind = "presente";
  else if (attacked.has(cell)) kind = "defensa";
  else if (!powered.has(cell)) kind = "presente";
  else kind = "trabajo";
  return { cell, type, kind };
}

function accrueRoomUse(
  s: GameState, minutes: number, now: number, countVisits: boolean,
) {
  const d = derived(s, now);
  for (const orc of s.orcs) {
    const presence = roomUsePresence(s, orc, now, d.powered, d.attacked);
    if (!presence) {
      orc.roomUseKey = null;
      continue;
    }
    const { cell, type, kind } = presence;
    const key = `${cell}:${kind}`;
    const stats = [
      roomUseStatFor(s, type, now),
      roomUseCellStatFor(s, cell, type, now),
    ];
    if (minutes > 0) {
      for (const stat of stats) {
        stat.minutes = Math.round((stat.minutes + minutes) * 1e6) / 1e6;
        stat.lastAt = Math.max(stat.lastAt, now);
        const byKind = stat.byKind[kind] ?? { visits: 0, minutes: 0 };
        byKind.minutes = Math.round((byKind.minutes + minutes) * 1e6) / 1e6;
        stat.byKind[kind] = byKind;
      }
    }
    if (orc.roomUseKey !== key) {
      if (countVisits) {
        const prevCell = orc.roomUseKey
          ? Number(orc.roomUseKey.split(":")[0]) : null;
        for (const stat of stats) {
          if (prevCell !== cell) stat.visits++;
          const byKind = stat.byKind[kind] ?? { visits: 0, minutes: 0 };
          byKind.visits++;
          stat.byKind[kind] = byKind;
          stat.lastAt = Math.max(stat.lastAt, now);
        }
        pushRoomUseEntry(s, {
          at: now, cell, type, kind, orcId: orc.id, orcName: orc.name,
        });
      }
      orc.roomUseKey = key;
    }
  }
}

/** Registro por tick (v0.541): minutos-orco del tramo y una
 *  entrada cada vez que un orco entra en una sala o cambia
 *  de actividad dentro de ella. La primera vez solo fija el
 *  inicio y siembra dónde está cada orco, sin contar esas
 *  presencias como visitas nuevas. */
/** Primer arranque del registro: fija el inicio y siembra
 *  dónde está cada orco sin contar esas presencias como
 *  visitas nuevas (no se inventa uso pasado). */
function initRoomUse(s: GameState, now: number) {
  s.roomUseSince = now;
  if (!s.roomUse) s.roomUse = {};
  if (!s.roomUseByCell) s.roomUseByCell = {};
  if (!Array.isArray(s.roomUseLog)) s.roomUseLog = [];
  accrueRoomUse(s, 0, now, false);
}

export function trackRoomUse(s: GameState, dtSec: number, now: number) {
  if (s.roomUseSince == null) {
    initRoomUse(s, now);
    return;
  }
  // Si el registro arrancó dentro de este mismo tramo (un
  // hecho lo inicializó a mitad de tick), solo cuenta el
  // tiempo desde ese arranque, no el tramo entero.
  const minutes = Math.min(
    Math.max(0, dtSec) / 60,
    Math.max(0, (now - s.roomUseSince) / 60_000),
  );
  accrueRoomUse(s, minutes, now, true);
}

/** Uso sin conexión (v0.541): se suman los minutos simulados
 *  (tope 3 h, los mismos de la producción offline) de los
 *  orcos presentes en cada sala al volver, sin inventar
 *  entradas ni hechos que no se vieron. */
export function trackRoomUseOffline(s: GameState, minutes: number, now: number) {
  if (s.roomUseSince == null) {
    initRoomUse(s, now);
    return;
  }
  accrueRoomUse(s, Math.max(0, minutes), now, false);
}

export interface RoomUseSummaryRow {
  /** Celda de la sala individual (su log propio). */
  cell: number;
  type: RoomType;
  /** Nivel actual; 0 si la sala ya no está construida. */
  level: number;
  built: boolean;
  /** Orcos dentro ahora mismo (cualquier actividad). */
  present: number;
  visits: number;
  minutes: number;
  lastAt: number | null;
  byKind: Partial<Record<RoomUseKind, { visits: number; minutes: number }>>;
  events: Partial<Record<RoomUseEvent, number>>;
}

/** Resumen para la UI: una fila por SALA individual
 *  construida (con su piso), más las demolidas con uso
 *  registrado, ordenadas por minutos-orco. Una sala
 *  construida sin uso sale con ceros aunque otra del mismo
 *  tipo sí se use: eso también es la respuesta a «¿la usan
 *  o no?». El agregado por tipo sigue en s.roomUse. */
export function roomUseSummary(
  s: GameState, now: number = Date.now(),
): RoomUseSummaryRow[] {
  const d = derived(s, now);
  const present = new Map<number, number>();
  for (const orc of s.orcs) {
    const presence = roomUsePresence(s, orc, now, d.powered, d.attacked);
    if (presence)
      present.set(presence.cell, (present.get(presence.cell) ?? 0) + 1);
  }
  const rows: RoomUseSummaryRow[] = [];
  const seen = new Set<string>();
  const rowFor = (
    cell: number, type: RoomType, level: number, built: boolean,
  ): RoomUseSummaryRow => {
    const stat = s.roomUseByCell?.[roomUseCellKey(cell, type)];
    return {
      cell, type, level, built,
      present: built ? (present.get(cell) ?? 0) : 0,
      visits: stat?.visits ?? 0,
      minutes: stat?.minutes ?? 0,
      lastAt: stat && (stat.visits > 0 || stat.minutes > 0 ||
        Object.keys(stat.events).length > 0) ? stat.lastAt : null,
      byKind: stat?.byKind ?? {},
      events: stat?.events ?? {},
    };
  };
  s.cells.forEach((room, cell) => {
    if (!room) return;
    seen.add(roomUseCellKey(cell, room.type));
    rows.push(rowFor(cell, room.type, room.level, true));
  });
  for (const key of Object.keys(s.roomUseByCell ?? {})) {
    if (seen.has(key)) continue;
    const [cellText, type] = key.split(":") as [string, RoomType];
    const cell = Number(cellText);
    if (!Number.isFinite(cell) || !ROOM_TYPES.includes(type)) continue;
    const stat = s.roomUseByCell?.[key];
    if (!stat || (stat.visits === 0 && stat.minutes === 0 &&
        Object.keys(stat.events).length === 0)) continue;
    rows.push(rowFor(cell, type, 0, false));
  }
  return rows.sort((a, b) =>
    b.minutes - a.minutes || b.visits - a.visits ||
    ROOMS[a.type].name.localeCompare(ROOMS[b.type].name) ||
    a.cell - b.cell);
}

/** Sanea el log de salas de partidas viejas o manipuladas:
 *  solo tipos/actividades/hechos conocidos y números sanos. */
export function sanitizeRoomUse(s: GameState) {
  const num = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
  if (s.roomUseSince != null &&
      !(typeof s.roomUseSince === "number" && Number.isFinite(s.roomUseSince) &&
        s.roomUseSince > 0)) s.roomUseSince = undefined;
  const clean: Partial<Record<RoomType, RoomUseStat>> = {};
  if (s.roomUse && typeof s.roomUse === "object") {
    for (const type of ROOM_TYPES) {
      const raw = s.roomUse[type];
      if (!raw || typeof raw !== "object") continue;
      const byKind: RoomUseStat["byKind"] = {};
      for (const kind of ROOM_USE_KINDS) {
        const entry = raw.byKind?.[kind];
        if (entry && (num(entry.visits) > 0 || num(entry.minutes) > 0))
          byKind[kind] = {
            visits: Math.floor(num(entry.visits)),
            minutes: num(entry.minutes),
          };
      }
      const events: RoomUseStat["events"] = {};
      for (const event of ROOM_USE_EVENTS) {
        const n = Math.floor(num(raw.events?.[event]));
        if (n > 0) events[event] = n;
      }
      clean[type] = {
        visits: Math.floor(num(raw.visits)),
        minutes: num(raw.minutes),
        firstAt: num(raw.firstAt),
        lastAt: num(raw.lastAt),
        byKind, events,
      };
    }
  }
  s.roomUse = clean;
  const cleanByCell: Record<string, RoomUseStat> = {};
  if (s.roomUseByCell && typeof s.roomUseByCell === "object") {
    for (const [key, raw] of Object.entries(s.roomUseByCell)) {
      const [cellText, type] = key.split(":") as [string, RoomType];
      const cell = Number(cellText);
      if (!Number.isInteger(cell) || cell < 0 || cell >= 512 ||
          !ROOM_TYPES.includes(type) || !raw || typeof raw !== "object")
        continue;
      const byKind: RoomUseStat["byKind"] = {};
      for (const kind of ROOM_USE_KINDS) {
        const entry = raw.byKind?.[kind];
        if (entry && (num(entry.visits) > 0 || num(entry.minutes) > 0))
          byKind[kind] = {
            visits: Math.floor(num(entry.visits)),
            minutes: num(entry.minutes),
          };
      }
      const events: RoomUseStat["events"] = {};
      for (const event of ROOM_USE_EVENTS) {
        const n = Math.floor(num(raw.events?.[event]));
        if (n > 0) events[event] = n;
      }
      cleanByCell[roomUseCellKey(cell, type)] = {
        visits: Math.floor(num(raw.visits)),
        minutes: num(raw.minutes),
        firstAt: num(raw.firstAt),
        lastAt: num(raw.lastAt),
        byKind, events,
      };
    }
  }
  s.roomUseByCell = cleanByCell;
  s.roomUseLog = Array.isArray(s.roomUseLog)
    ? s.roomUseLog.filter((e) => e && typeof e === "object" &&
        Number.isFinite(e.at) && ROOM_TYPES.includes(e.type) &&
        (e.kind === "evento" || ROOM_USE_KINDS.includes(e.kind as RoomUseKind)))
        .slice(-ROOM_USE_LOG_MAX)
        .map((e) => ({
          at: e.at,
          cell: Number.isFinite(e.cell) ? e.cell : -1,
          type: e.type,
          kind: e.kind,
          ...(e.event && ROOM_USE_EVENTS.includes(e.event)
            ? { event: e.event } : {}),
          ...(Number.isFinite(e.orcId) ? { orcId: e.orcId } : {}),
          ...(typeof e.orcName === "string"
            ? { orcName: e.orcName.slice(0, 40) } : {}),
        }))
    : [];
}

export const GOLD_JOURNAL_MAX = 240;
/** Registra un movimiento de oro al momento (v0.350) con su
 *  concepto. El upkeep fraccionario se agrega por día UTC
 *  para no crear una entrada por tick. */
export function recordGoldJournal(
  s: GameState,
  amount: number,
  concept: string,
  detail?: string,
  at: number = Date.now(),
) {
  if (!Number.isFinite(amount) || Math.abs(amount) < 0.0005) return;
  if (!Array.isArray(s.goldJournal)) s.goldJournal = [];
  const when = Number.isFinite(at) && at > 0 ? at : Date.now();
  if (concept === "upkeep") {
    const day = new Date(when).toISOString().slice(0, 10);
    const existing = s.goldJournal.find(
      (e) => e.concept === "upkeep" &&
        new Date(e.at).toISOString().slice(0, 10) === day,
    );
    if (existing) {
      existing.amount = Math.round((existing.amount + amount) * 10000) / 10000;
      existing.at = Math.max(existing.at, when);
      return;
    }
  }
  s.goldJournalSeq = (s.goldJournalSeq ?? 0) + 1;
  s.goldJournal.push({
    id: s.goldJournalSeq,
    at: when,
    amount: Math.round(amount * 10000) / 10000,
    concept: String(concept || "earned").slice(0, 40),
    ...(detail ? { detail: String(detail).slice(0, 64) } : {}),
  });
  if (s.goldJournal.length > GOLD_JOURNAL_MAX)
    s.goldJournal = s.goldJournal.slice(-GOLD_JOURNAL_MAX);
}

/** Suma oro ganado jugando y lo anota para el libro mayor del
 *  servidor (v0.134). Todo el oro que entra por jugar pasa por
 *  aquí; el comprado lo acredita el servidor directamente.
 *  v0.183: la Fundición NO pasa por pendingEarned (su oro es
 *  derecho de mint validado aparte, goldPendingSmelteryMint);
 *  contar ambos duplicaba el derecho. */
export function addGold(
  s: GameState,
  amount: number,
  source: "earned" | "smeltery" = "earned",
  concept = "earned",
  detail?: string,
  at: number = Date.now(),
) {
  if (!(amount > 0)) return;
  recordGoldJournal(s, amount, concept, detail, at);
  // Saldo único de verdad (v0.288): se parte del saldo visible
  // y ambos campos quedan idénticos; una divergencia heredada
  // no se arrastra para siempre.
  const next = displayGold(s) + amount;
  s.resources.oro = next;
  if (typeof s.ggoldBalance === "number") s.ggoldBalance = next;
  if (source === "earned") {
    s.goldPendingEarned = (s.goldPendingEarned ?? 0) + amount;
  }
}
/** Oro visible en todo el juego (v0.278): el saldo del Banco
 *  en cadena cuando se conoce; si aún no se leyó, el saldo
 *  jugable. Nunca dos cifras distintas. */
export function displayGold(s: GameState): number {
  return Math.max(0,
    typeof s.ggoldBalance === "number" ? s.ggoldBalance : s.resources.oro);
}
/** Fija el saldo único tras leer el Banco (v0.288). */
export function setUnifiedGold(s: GameState, amount: number): number {
  const next = Math.max(0, Number.isFinite(amount) ? amount : 0);
  s.resources.oro = next;
  s.ggoldBalance = next;
  return next;
}
/** Gasta oro (tienda, premium, upkeep, robo) y lo anota para
 *  el libro mayor: el servidor lo descuenta de su saldo. */
export function spendGold(s: GameState, amount: number) {
  if (!(amount > 0)) return;
  const next = Math.max(0, displayGold(s) - amount);
  s.resources.oro = next;
  if (typeof s.ggoldBalance === "number") s.ggoldBalance = next;
  s.goldPendingSpent = (s.goldPendingSpent ?? 0) + amount;
}
/** Quema oro (v0.172): comprar ítems, servicios premium y
 *  construir/mejorar salas quema el oro gastado — sale de
 *  circulación para siempre, igual que burnForItem /
 *  burnForUpgrade del contrato prototipo. v0.183 (C3): el
 *  upkeep de salas nv5 y el robo del goblin TAMBIÉN queman
 *  (upkeep como mejora, robo como ítem en V4; razones propias
 *  en el contrato V5). v0.186 (orden del usuario): el gasto
 *  que inicia el jugador quema DE UNA VEZ en la misma compra
 *  —la UI firma approve+burn y solo entrega si la quema se
 *  confirma en cadena— y pasa aquí lo ya quemado en cadena
 *  (`paidOnChain`): esa parte no entra en la cola pendiente y
 *  el GGOLD conocido baja en la misma cantidad, así el saldo
 *  jugable queda coherente con la wallet. Solo el resto no
 *  quemado en cadena (saldo de derecho sin mintear, que el
 *  servidor netea contra ese derecho al sincronizar, o
 *  gastos automáticos sin firma posible) entra en la cola. */
export function burnGold(
  s: GameState,
  amount: number,
  reason: "item" | "upgrade" = "item",
  paidOnChain = 0,
  consumption?: "upkeep" | "steal",
  concept?: string,
  detail?: string,
  at: number = Date.now(),
) {
  if (!(amount > 0)) return;
  recordGoldJournal(
    s, -amount,
    concept ?? consumption ?? (reason === "upgrade" ? "upgrade" : "item"),
    detail, at,
  );
  spendGold(s, amount);
  s.goldBurnedTotal = (s.goldBurnedTotal ?? 0) + amount;
  const paid = Math.min(amount, Math.max(0, paidOnChain));
  // El espejo del Banco ya bajó el importe entero en spendGold
  // (v0.278); la parte no quemada en cadena la debita el
  // servidor al sincronizar, sin bajarlo dos veces.
  const rest = amount - paid;
  if (rest > 0) {
    if (reason === "upgrade") {
      s.goldPendingBurnUpgrade = (s.goldPendingBurnUpgrade ?? 0) + rest;
    } else {
      s.goldPendingBurnItem = (s.goldPendingBurnItem ?? 0) + rest;
    }
    // Consumo automático (v0.232): se anota aparte para que
    // el servidor lo debite del saldo del Banco vía operator
    // con su categoría (upkeep/robo) en el Historial.
    if (consumption === "upkeep") {
      s.goldPendingConsumptionUpkeep =
        (s.goldPendingConsumptionUpkeep ?? 0) + rest;
    } else if (consumption === "steal") {
      s.goldPendingConsumptionSteal =
        (s.goldPendingConsumptionSteal ?? 0) + rest;
    }
  }
}

/** Devuelve oro pagado (demoler la Fundición): primero cancela
 *  la quema pendiente y el gasto sin sincronizar; el resto
 *  cuenta como ganado para el libro mayor (v0.183: antes la
 *  cola de quema quedaba viva tras el reembolso). */
export function refundGold(
  s: GameState,
  amount: number,
  concept = "refund",
  detail?: string,
  at: number = Date.now(),
) {
  if (!(amount > 0)) return;
  recordGoldJournal(s, amount, concept, detail, at);
  const next = displayGold(s) + amount;
  s.resources.oro = next;
  if (typeof s.ggoldBalance === "number") s.ggoldBalance = next;
  let left = amount;
  const cancelBurnUpgrade = Math.min(s.goldPendingBurnUpgrade ?? 0, left);
  s.goldPendingBurnUpgrade = (s.goldPendingBurnUpgrade ?? 0) - cancelBurnUpgrade;
  left -= cancelBurnUpgrade;
  const cancelBurnItem = Math.min(s.goldPendingBurnItem ?? 0, left);
  s.goldPendingBurnItem = (s.goldPendingBurnItem ?? 0) - cancelBurnItem;
  left -= cancelBurnItem;
  const pendingSpent = s.goldPendingSpent ?? 0;
  const cancel = Math.min(pendingSpent, amount);
  s.goldPendingSpent = pendingSpent - cancel;
  if (left > 0)
    s.goldPendingRestitution =
      (s.goldPendingRestitution ?? 0) + left;
  // v0.206: el exceso de un reembolso (p. ej. demoler la
  // Fundición tras quemar su oro en cadena) NO crea derecho de
  // mint nuevo: el oro quemado salió de circulación y
  // reembolsarlo como "ganado" minteable era oro gratis
  // vendible. El saldo local sube y el servidor lo recorta a
  // GGOLD + derecho sin mintear - quema pendiente al
  // sincronizar; solo se cancela quema/gasto pendiente.
}

/** Registra el upkeep de salas nv5 en el log de la tribu
 *  (v0.313): es fraccionario por tick, así que se acumula y
 *  se anota al juntar 0,10 de oro. Ningún consumo de oro
 *  queda sin registro. */
export function noteGoldUpkeep(s: GameState, amount: number) {
  if (!(amount > 0)) return;
  s.goldUpkeepLogAcc = (s.goldUpkeepLogAcc ?? 0) + amount;
  if (s.goldUpkeepLogAcc >= 0.1) {
    const total = Math.round(s.goldUpkeepLogAcc * 100) / 100;
    s.goldUpkeepLogAcc = 0;
    logEvent(
      s,
      `Mantenimiento (salas nivel 5 y Mayordomo activo): -${total.toFixed(2)} de oro.`,
    );
  }
}

/** Quema pendiente total (ítems + mejoras/upkeep/robo). */
export function pendingBurnTotal(s: GameState): number {
  return (s.goldPendingBurnItem ?? 0) + (s.goldPendingBurnUpgrade ?? 0);
}

/** ¿Hay quema pendiente con GGOLD en la wallet? Hasta la
 *  v0.185 esto bloqueaba gastar más oro (gate C3); desde la
 *  v0.186 ya no bloquea: comprar quema el oro de una vez en
 *  la misma compra y la pendiente anterior se quema una vez
 *  con su botón en el panel de economía. Se conserva como
 *  consulta para la UI y las pruebas de regresión. */
export function burnGateBlocked(s: GameState): boolean {
  return pendingBurnTotal(s) > 0.01 && (s.ggoldBalance ?? 0) > 0.01;
}
export const BURN_GATE_MSG =
  "Quema primero el oro pendiente en el Banco (RETIRAR) para seguir gastando oro.";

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
    ? (free[Math.floor(Math.random() * free.length)] ?? ORC_NAMES[id % ORC_NAMES.length]!)
    : `${ORC_NAMES[id % ORC_NAMES.length]} ${Math.floor(id / ORC_NAMES.length) + 1}`;
  const roll = () => 2 + Math.floor(Math.random() * 6); // 2-7
  const stats: Record<Stat, number> = {
    FUE: roll(), AGI: roll(), INT: roll(), CAR: roll(), SUE: roll(), EFI: 0,
  };
  const specialty = STATS[Math.floor(Math.random() * 5)] ?? "FUE";
  stats[specialty] = Math.min(9, stats[specialty] + 2);
  return makeOrc(id, name, stats, null);
}

export function newGame(now: number): GameState {
  const cells: (Room | null)[] = Array.from(
    { length: TOTAL_CELLS },
    () => null,
  );
  const startRoom = (type: RoomType): Room => ({
    type, level: 1,
    invested: Math.round(ROOMS[type].cost * PRICE_MULT),
    hp: roomMaxHp(1),
  });
  cells[0] = startRoom("cocina");
  cells[1] = startRoom("destileria");
  cells[2] = startRoom("generador");
  cells[3] = startRoom("dormitorio");
  // Stats de cocina/destilería ajustados al bajar la producción un
  // 20%: sin esto el inicio sería neto negativo en comida y agua.
  const orcs: Orc[] = [
    makeOrc(1, "Ghorza", { FUE: 5, AGI: 9, INT: 3, CAR: 4, SUE: 5, EFI: 0 }, 0),
    makeOrc(2, "Brakk", { FUE: 7, AGI: 7, INT: 2, CAR: 3, SUE: 4, EFI: 0 }, 0),
    makeOrc(3, "Urzog", { FUE: 4, AGI: 3, INT: 9, CAR: 5, SUE: 6, EFI: 0 }, 1),
    makeOrc(4, "Mokna", { FUE: 3, AGI: 4, INT: 7, CAR: 6, SUE: 5, EFI: 0 }, 1),
    makeOrc(5, "Thokk", { FUE: 6, AGI: 4, INT: 3, CAR: 3, SUE: 5, EFI: 0 }, 2),
    makeOrc(6, "Zarga", { FUE: 5, AGI: 5, INT: 4, CAR: 4, SUE: 7, EFI: 0 }, 2),
  ];
  return {
    version: 1,
    resources: { comida: START.comida, agua: START.agua, energia: START.energia, oro: START.oro, hierro: START.hierro, minerales: START.minerales },
    cells,
    orcs,
    inventory: {},
    upgrades: {},
    counters: {
      produced: { comida: 0, agua: 0, energia: 0, oro: 0, hierro: 0, minerales: 0 },
      builtTypes: ["cocina", "destileria", "generador", "dormitorio"],
      soldUnits: 0, incidentsWon: 0, equipped: 0, recruited: 0, built: 0, upgraded: 0,
      goldEarned: 0, trained: 0, healed: 0, elitesWon: 0, bossesWon: 0,
      banished: 0, digsDone: 0, expeditionsDone: 0, floorBossesWon: 0,
    },
    objectivesClaimed: [],
    // Ronda 11 (omisión desde el primer save): la partida nueva
    // emite TODOS los campos de reclamo, cupo diario y libro
    // mayor desde el primer guardado. Omitirlos ya no es un
    // estado que el cliente honesto produzca: el servidor puede
    // rechazar la omisión o tratarla como cupo agotado sin
    // castigar a ningún jugador real.
    peakOrcs: 6,
    peakRooms: 4,
    peakRoomLevelSum: 4,
    equippedItemIds: [],
    emergencySalvageAt: 0,
    appliedBurnIntentIds: [],
    missionsClaimedKeys: [],
    referralClaimIds: [],
    goldPurchaseTxHashes: [],
    socialAppliedIds: [],
    socialDeliveryConsumed: {},
    goldPendingEarned: 0,
    goldPendingSpent: 0,
    goldPendingBurnItem: 0,
    goldPendingBurnUpgrade: 0,
    goldPendingConsumptionUpkeep: 0,
    goldPendingConsumptionSteal: 0,
    goldPendingRestitution: 0,
    goldPendingSmelteryMint: 0,
    goldBurnedTotal: 0,
    goldSmelteryMintedTotal: 0,
    treasuryIron: 0,
    treasuryIronAcc: 0,
    prisoners: 0,
    armoryJob: null,
    nurseryBaby: null,
    romance: null,
    pendingFloorRooms: [],
    labProgressByCell: {},
    labNextAtByCell: {},
    armoryDay: utcDayKey(now),
    armoryCraftsToday: 0,
    labDay: utcDayKey(now),
    labPotionsToday: 0,
    patrolDay: utcDayKey(now),
    patrolLootToday: 0,
    expeditionDay: utcDayKey(now),
    expeditionsToday: 0,
    prisonerDay: utcDayKey(now),
    prisonersCapturedToday: 0,
    prisonersSoldToday: 0,
    treasuryDay: utcDayKey(now),
    treasuryPaidToday: 0,
    treasuryIronDay: utcDayKey(now),
    treasuryIronPaidToday: 0,
    fundicionDay: { day: utcDayKey(now), produced: 0 },
    ironLedger: [],
    ironProdAcc: 0,
    ironUseAcc: 0,
    ironLedgerTotal: 0,
    lastIncidentAt: 0,
    incident: null,
    nextIncidentAt: now + 4 * 60_000,
    radioProgress: 0,
    radioReadyWarned: false,
    candidates: [],
    digs: [],
    expeditions: [],
    floorsCleared: [],
    brokenFloors: [0],
    floorBreak: null,
    pendingFloorRoom: null,
    nextOrcId: 7,
    lastSeen: now,
    startedAt: now,
    goldGeneratedTotal: 0,
    levelFloor: 1,
    levelPointsCredit: 0,
    levelCurve337: true,
    orcXpCurve338: true,
    goldJournal: [{
      id: 1, at: now, amount: START.oro, concept: "start",
    }],
    goldJournalSeq: 1,
    goldJournal350: true,
    roomUse: {},
    roomUseByCell: {},
    roomUseLog: [],
    roomUseSince: now,
    log: ["La tribu excava su refugio. ¡A trabajar!"],
  };
}

/** Asienta un movimiento de hierro en el historial (v0.440,
 *  completo desde v0.471): TODAS las fuentes pasan por aquí
 *  (addIron) o por los acumuladores de producción/consumo, y
 *  una red de seguridad en tick/offline/acciones asienta
 *  cualquier resto. Últimos 300 movimientos. */
export function recordIron(
  s: GameState, delta: number, reason: string, now: number = Date.now(),
) {
  if (!Number.isFinite(delta) || Math.abs(delta) < 0.005) return;
  const entry = {
    at: now,
    delta: Math.round(delta * 100) / 100,
    reason: reason.slice(0, 140),
  };
  if (entry.delta === 0) return;
  const prevTotal = Number.isFinite(s.ironLedgerTotal)
    ? (s.ironLedgerTotal ?? 0)
    : (s.ironLedger ?? []).reduce((a, e) => a + (e.delta || 0), 0);
  s.ironLedger = [...(s.ironLedger ?? []), entry].slice(-300);
  s.ironLedgerTotal = prevTotal + entry.delta;
}

/** Mueve el hierro suelto Y lo asienta en el historial con su
 *  motivo, de una vez: así ninguna fuente se queda fuera.
 *  Nunca baja de 0; asienta lo realmente movido. */
export function addIron(
  s: GameState, delta: number, reason: string, now: number = Date.now(),
): number {
  if (!Number.isFinite(delta) || delta === 0) return 0;
  const before = s.resources.hierro ?? 0;
  s.resources.hierro = Math.max(0, before + delta);
  const actual = s.resources.hierro - before;
  recordIron(s, actual, reason, now);
  return actual;
}

/** Red de seguridad del historial (v0.471): si el hierro
 *  cambió más de lo asentado (+ lo acumulado en curso) desde
 *  la foto inicial, el resto se asienta con el motivo dado.
 *  Garantiza que ningún movimiento quede fuera aunque una
 *  fuente futura olvide llamar a addIron. */
export function settleIronLedger(
  s: GameState,
  snap: { hierro: number; total: number; accNet: number },
  reason: string,
  now: number = Date.now(),
) {
  const accNet = (s.ironProdAcc ?? 0) - (s.ironUseAcc ?? 0);
  const residual = (s.resources.hierro - snap.hierro) -
    ((s.ironLedgerTotal ?? 0) - snap.total) - (accNet - snap.accNet);
  if (Math.abs(residual) >= 0.05) recordIron(s, residual, reason, now);
}

export function ironLedgerSnap(s: GameState) {
  return {
    hierro: s.resources.hierro ?? 0,
    total: Number.isFinite(s.ironLedgerTotal)
      ? (s.ironLedgerTotal ?? 0)
      : (s.ironLedger ?? []).reduce((a, e) => a + (e.delta || 0), 0),
    accNet: (s.ironProdAcc ?? 0) - (s.ironUseAcc ?? 0),
  };
}

/** Suma HIERRO generado al contador de referidos (solo
 *  ganancias reales: producción de forja/taller, ventas,
 *  recompensas de misiones/objetivos en hierro y botín). El
 *  campo conserva su nombre histórico goldGeneratedTotal para
 *  que el servidor de referidos mantenga la base ya reportada
 *  y el 5% siga acreditándose sin saltos. */
export function addGeneratedIron(s: GameState, amount: number) {
  // Ronda 11: monotónico y acotado por llamada; un importe no
  // finito o absurdo no infla el contador de referidos.
  if (Number.isFinite(amount) && amount > 0) {
    const base = Number.isFinite(s.goldGeneratedTotal)
      ? Math.max(0, s.goldGeneratedTotal ?? 0) : 0;
    s.goldGeneratedTotal = base + Math.min(amount, 250_000);
  }
}
/** Alias histórico. */
export const addGeneratedGold = addGeneratedIron;

/** Hierro ganado para la misión «gana hierro»: producción de
 *  forja/taller (incl. excedente convertido), ventas en el
 *  mercado y botín de enemigos. Las recompensas de misiones y
 *  objetivos NO cuentan: reclamar una misión no debe acercar
 *  la siguiente (sin bucle). El contador conserva su nombre
 *  histórico goldEarned para no romper las bases de las
 *  misiones ya en curso. */
export function addEarnedIron(s: GameState, amount: number) {
  if (amount > 0) {
    s.counters.goldEarned = (s.counters.goldEarned ?? 0) + amount;
  }
}
/** Alias histórico. */
export const addEarnedGold = addEarnedIron;

/** Cura a un orco contando la vida realmente restaurada para la
 *  misión de curar (enfermería, dormitorio, regeneración,
 *  pociones y festín). Devuelve lo curado de verdad. */
export function healOrc(s: GameState, orc: Orc, amount: number): number {
  if (amount <= 0 || orc.down) return 0;
  const actual = Math.min(Math.max(0, orc.maxHealth - orc.health), amount);
  if (actual <= 0) return 0;
  orc.health += actual;
  s.counters.healed = (s.counters.healed ?? 0) + actual;
  return actual;
}

/** Rellena campos nuevos en partidas guardadas anteriores (p. ej.
 *  minerales, añadido con la mina) para que no queden undefined. */
// v0.312 (rendimiento): estados ya normalizados por identidad.
// ensureState completo corre al cargar, sobre el clon de cada
// acción y al final de cada tick; derived() entre ticks usa la
// vía rápida (ensureStateCached) en vez de repetir las ~10
// pasadas por celdas/orcos en cada render y panel. Un clon
// (structuredClone) es un objeto nuevo: se normaliza entero.
const ensuredStates = new WeakSet<object>();

// ---------------------------------------------------------------
// Ronda 11 (engine/save, lado cliente): saneado de campos que
// una partida editada u omitida podía usar para cobrar sin
// jugar. ensureState corre al cargar y al final de cada tick,
// ANTES del recorte de cupo por sala, así ningún flag forjado
// sobrevive hasta producir. La defensa autoritativa sigue
// siendo el servidor (delta contra el save anterior); esto
// garantiza que el cliente honesto nunca emite ni acepta
// esos estados y que un save manipulado se normaliza al
// cargar en vez de pagar recompensas.
const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
function isDayKey(v: unknown): v is string {
  return typeof v === "string" && DAY_KEY_RE.test(v);
}
function finiteNonNeg(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
}

/** Ronda 19 (MEDIA) + ronda 20 (MEDIA/BAJA): ventana de
 *  reloj aceptada para TODA acción directa cuyo efecto
 *  depende de la hora (precio/clave del mercado, boosts
 *  con *Until, expiraciones, cooldowns, cupos diarios,
 *  periodos de misiones, llegadas/viajes). Un `now` editado
 *  no puede elegir una hora premium histórica, fabricar un
 *  boost de un año, saltarse un cooldown de 24 h/1 h/7 días,
 *  renovar un cupo diario o de misiones con un día futuro,
 *  ni acortar una sesión/expedición/candidato con un `now`
 *  pasado: se acota a ±5 min del reloj real (margen de
 *  desfase entre dispositivos). La simulación interna
 *  (tick/applyOffline/resolve/advance y los helpers *Sim)
 *  NO pasa por aquí: conserva las horas simuladas de la
 *  ausencia; cada acción directa con llamadores internos
 *  de simulación es un wrapper acotado sobre su *Sim. */
export const CLOCK_WINDOW_MS = 5 * 60_000;
function clampClockNow(now: number): number {
  const real = Date.now();
  return Number.isFinite(now)
    ? Math.min(real + CLOCK_WINDOW_MS, Math.max(real - CLOCK_WINDOW_MS, now))
    : real;
}

/** Duración legítima de los boosts de poción/elixir. */
export const BOOST_DURATION_MS = 30 * 60_000;

/** Ronda 19: sanea los campos de reloj que un save editado
 *  podía dejar permanentes. Un boost legítimo dura 30 min
 *  (con el margen de reloj, como mucho 35 desde ahora): lo
 *  que pase de ahí se recorta a ese techo, sin borrar el
 *  boost vigente. Las claves horarias de venta automática
 *  futuras más allá de la ventana se descartan (una clave
 *  pasada es inofensiva: la venta usa la hora acotada). */
function sanitizeClockFields(s: GameState, nowMs: number) {
  const boostCap = nowMs + BOOST_DURATION_MS + CLOCK_WINDOW_MS;
  for (const field of ["labBoostUntil", "guardBoostUntil"] as const) {
    const v = s[field];
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) {
      s[field] = undefined;
    } else if (v > boostCap) {
      s[field] = boostCap;
    }
  }
  if (s.marketAutoHour && typeof s.marketAutoHour === "object") {
    const maxHour = Math.floor((nowMs + CLOCK_WINDOW_MS) / 3_600_000);
    for (const resource of
      ["comida", "agua", "energia", "minerales"] as const) {
      const v = s.marketAutoHour[resource];
      if (v === undefined) continue;
      if (typeof v !== "number" || !Number.isInteger(v) ||
          v < 0 || v > maxHour) {
        delete s.marketAutoHour[resource];
      }
    }
  } else if (s.marketAutoHour !== undefined) {
    s.marketAutoHour = undefined;
  }
  if (s.marketAutoLast &&
      (!Number.isFinite(s.marketAutoLast.at) ||
        s.marketAutoLast.at > nowMs + CLOCK_WINDOW_MS)) {
    s.marketAutoLast = undefined;
  }
}

/** Cupo diario omitido/futuro: se materializa hoy. Si hay
 *  evidencia de uso previo de la función, el cupo de hoy se
 *  da por agotado (omitir el campo no lo resetea); sin
 *  evidencia (sala recién construida) arranca en 0 para no
 *  castigar el primer día legítimo. Un día pasado válido no
 *  se toca: el rollover normal lo resetea al usarlo. */
function materializeDailyCap(
  s: GameState,
  dayField: "armoryDay" | "labDay" | "patrolDay" | "expeditionDay" |
    "prisonerDay" | "treasuryDay" | "treasuryIronDay",
  countField: "armoryCraftsToday" | "labPotionsToday" |
    "patrolLootToday" | "expeditionsToday" |
    "prisonersCapturedToday" | "treasuryPaidToday" |
    "treasuryIronPaidToday",
  cap: number,
  evidenceOfUse: boolean,
  today: string,
) {
  const day = s[dayField];
  const count = s[countField];
  if (isDayKey(day) && day < today) return; // rollover legítimo
  if (isDayKey(day) && day === today &&
      typeof count === "number" && Number.isFinite(count)) {
    s[countField] = Math.max(0, count);
    return;
  }
  // Día ausente/corrupto/futuro o contador ausente: omisión.
  s[dayField] = today;
  s[countField] = evidenceOfUse ? cap : finiteNonNeg(count);
}

/** Pendientes de jefe de piso e incidente: un floor boss
 *  forjado (sin sala pendiente pagada, nivel/tipo falsos,
 *  botín/vida/ataque inflados o plazo eterno) no paga ni
 *  construye gratis; un incidente normal tampoco supera las
 *  fórmulas de aparición para el progreso actual. */
function sanitizeIncidentAndPending(s: GameState, nowMs: number) {
  const roomsBuilt = s.cells.filter(Boolean).length;
  // Pisos rotos/liberados forjados: sin nivel que los abra ni
  // salas dentro, no cuentan.
  const level = (() => {
    try { return playerLevel(s); } catch { return 1; }
  })();
  const floorHasRoom = (floor: number) =>
    s.cells.some((r, i) => r && floorOfCell(i) === floor) ||
    (s.digs ?? []).some((d) => d && floorOfCell(d.cell) === floor);
  if (Array.isArray(s.floorsCleared)) {
    s.floorsCleared = [...new Set(s.floorsCleared.filter((f) =>
      Number.isInteger(f) && f >= 0 && f < FLOOR_COUNT &&
      (floorHasRoom(f) || level >= floorRequiredLevel(f))))];
  } else s.floorsCleared = [];
  // Ronda 21 (hermana): borrar floorsCleared no reabre el
  // jefe de un piso ya abierto: una sala construida en un
  // piso profundo prueba que su jefe cayó o se retiró.
  s.cells.forEach((r, i) => {
    if (r && floorOfCell(i) > 0 &&
        !s.floorsCleared!.includes(floorOfCell(i)))
      s.floorsCleared!.push(floorOfCell(i));
  });
  if (Array.isArray(s.brokenFloors)) {
    s.brokenFloors = [...new Set(s.brokenFloors.filter((f) =>
      Number.isInteger(f) && f >= 0 && f < FLOOR_COUNT &&
      (f === 0 || floorHasRoom(f) ||
        (s.pendingFloorRooms ?? []).some(
          (q) => q && floorOfCell(q.cell) === f) ||
        level >= floorRequiredLevel(f))))];
    if (!s.brokenFloors.includes(0)) s.brokenFloors.unshift(0);
  }
  // Cola pendiente: solo salas pagadas de verdad (coste de
  // hierro al menos el base y oro exacto de la sala) en un
  // piso aún sin liberar y sin salas construidas.
  const rawQueue = Array.isArray(s.pendingFloorRooms)
    ? s.pendingFloorRooms
    : s.pendingFloorRoom ? [s.pendingFloorRoom] : [];
  const seenCells = new Set<number>();
  s.pendingFloorRooms = rawQueue.filter((q) => {
    if (!q || !Number.isInteger(q.cell) || q.cell < 0 ||
        q.cell >= TOTAL_CELLS || s.cells[q.cell] || !ROOMS[q.type] ||
        (q.type as string) === "ascensor" || seenCells.has(q.cell))
      return false;
    const floor = floorOfCell(q.cell);
    const minIron = q.type === "mayordomo"
      ? MAYORDOMO_IRON_COST
      : Math.ceil(ROOMS[q.type].cost * PRICE_MULT);
    const ok = floor > 0 && !(s.floorsCleared ?? []).includes(floor) &&
      !s.cells.some((r, i) => r && floorOfCell(i) === floor) &&
      Number.isFinite(q.ironCost) && q.ironCost >= minIron &&
      q.goldCost === buildGoldCost(q.type);
    if (ok) seenCells.add(q.cell);
    return ok;
  });
  s.pendingFloorRoom = s.pendingFloorRooms[0] ?? null;

  const inc = s.incident;
  if (!inc) return;
  const dropIncident = () => {
    s.incident = null;
    // Sin botín y sin reaparición inmediata tras el forjado.
    s.lastIncidentAt = nowMs;
    s.nextIncidentAt = Math.max(
      Number.isFinite(s.nextIncidentAt) ? s.nextIncidentAt : 0,
      nowMs + 3 * 60_000);
  };
  if (inc.type === "invasion") inc.type = "goblin";
  const def = ENEMIES[inc.type as EnemyType];
  if (!def || !Number.isInteger(inc.cell) || inc.cell < 0 ||
      inc.cell >= TOTAL_CELLS || !Number.isFinite(inc.hp) ||
      inc.hp <= 0) {
    dropIncident();
    return;
  }
  const isFloorBoss = inc.floorBoss != null;
  if (isFloorBoss) {
    const floor = inc.floorBoss!;
    const pending = s.pendingFloorRooms.find(
      (q) => q.cell === inc.cell);
    if (!Number.isInteger(floor) || floor <= 0 ||
        floor >= FLOOR_COUNT || inc.type !== "troll" ||
        enemyLevelOf(inc) !== 3 || !pending ||
        floorOfCell(inc.cell) !== floor ||
        s.floorsCleared.includes(floor) || s.cells[inc.cell]) {
      dropIncident();
      return;
    }
  } else {
    if (!s.cells[inc.cell] || s.cells[inc.cell]?.ruined ||
        s.cells[inc.cell]?.type === "almacen" ||
        roomsBuilt < def.minRooms || s.orcs.length < def.minPop) {
      dropIncident();
      return;
    }
    // Nivel élite/jefe solo si ya puede salir en esta partida.
    const chances = enemyLevelChances(roomsBuilt, s.orcs.length, level);
    const maxLevel = chances.p3 > 0 ? 3 : chances.p2 > 0 ? 2 : 1;
    if (enemyLevelOf(inc) > maxLevel) inc.level = maxLevel as EnemyLevel;
  }
  const lvl = ENEMY_LEVELS[enemyLevelOf(inc)];
  const maxOrcLevel = Math.max(1, ...s.orcs.map((o) => o.level || 1));
  const scale = 1 + roomsBuilt * 0.1 + s.orcs.length * 0.06 +
    maxOrcLevel * 0.05 +
    (isFloorBoss ? inc.floorBoss! * 0.28 : deepestFloor(s) * 0.18);
  const hpCap = Math.round(def.hp * scale * lvl.hpMult);
  inc.maxHp = Math.min(
    Number.isFinite(inc.maxHp) && inc.maxHp > 0 ? inc.maxHp : hpCap,
    hpCap);
  inc.hp = Math.min(inc.hp, inc.maxHp);
  const rewardCap = Math.round(
    def.reward * enemyLootFactor(scale) * lvl.rewardMult) +
    (isFloorBoss ? inc.floorBoss! * 70 : 0);
  inc.reward = Math.min(finiteNonNeg(inc.reward ?? rewardCap), rewardCap);
  const attackFormula = def.attack * (1.0 + scale * 0.3) * lvl.attackMult;
  inc.attack = Math.min(
    Math.max(finiteNonNeg(inc.attack ?? attackFormula),
      attackFormula * 0.9),
    attackFormula * 1.1);
  // Oro robado: solo goblin/saqueador NV2 y máximo 3 en total.
  inc.stolenGold = (inc.type === "goblin" || inc.type === "saqueador") &&
      enemyLevelOf(inc) === 2
    ? Math.min(3, finiteNonNeg(inc.stolenGold))
    : 0;
  const combatMs = isFloorBoss
    ? 5 * 60_000
    : def.deadlineSec * lvl.deadlineMult * 1000;
  inc.combatMs = combatMs;
  if (inc.phase === "arriving" && !isFloorBoss) {
    // Ronda 18 (BAJA): el aviso de la torre solo cuenta
    // con vigía presente y energía real (puerta estricta
    // con personal); una torre vacía/apagada no alarga la
    // llegada ni en el spawn ni en este saneado.
    const arriveCap = enemyArriveMs(
      inc.type as EnemyType, Math.floor(inc.cell / GRID_COLS),
      inc.cell % GRID_COLS,
      operativeStaffInfoStrict(s, "torre", nowMs).level);
    if (!Number.isFinite(inc.arriveEnd) ||
        (inc.arriveEnd ?? 0) > nowMs + arriveCap + 5_000)
      inc.arriveEnd = nowMs + arriveCap;
    inc.deadline = (inc.arriveEnd ?? nowMs) + combatMs;
  } else {
    inc.phase = "fighting";
    if (!Number.isFinite(inc.deadline) ||
        inc.deadline > nowMs + combatMs + 5_000)
      inc.deadline = nowMs + combatMs;
  }
  if (Array.isArray(inc.cells)) {
    const allowed = new Set([inc.cell, ...neighborCells(inc.cell)]);
    inc.cells = [...new Set(inc.cells.filter((c) => allowed.has(c)))];
    if (!inc.cells.includes(inc.cell)) inc.cells.unshift(inc.cell);
  }
}

/** Armería: fabricación legacy (sin progressMin/baseMin) o
 *  forjada. Sin armería, sin pago registrado hoy, con nivel
 *  superior a la sala o con avance imposible para el tiempo
 *  transcurrido, no entrega ítem instantáneo ni gratis. */
function sanitizeArmoryJob(s: GameState, nowMs: number) {
  const job = s.armoryJob;
  if (!job) { s.armoryJob = null; return; }
  const armoryLevels = s.cells
    .filter((r) => r?.type === "armeria")
    .map((r) => r!.level);
  // Reloj adelantado al empezar: se acota a ahora (el avance
  // queda igualmente limitado por el tiempo transcurrido y
  // cuenta como empezada hoy a efectos de pago/cupo).
  if (Number.isFinite(job.startedAt) && job.startedAt > nowMs)
    job.startedAt = nowMs;
  const today = utcDayKey(nowMs);
  const startedToday = Number.isFinite(job.startedAt) &&
    utcDayKey(job.startedAt) === today;
  const countedToday = s.armoryDay === today
    ? finiteNonNeg(s.armoryCraftsToday) : 0;
  if (!armoryLevels.length || !Number.isFinite(job.startedAt) ||
      job.startedAt <= 0 ||
      !Number.isInteger(job.level) || job.level < 1 ||
      job.level > Math.max(...armoryLevels) ||
      // Empezada hoy sin contar en el cupo de hoy = no se pagó
      // ni se registró al empezar (startArmoryCraft cuenta).
      (startedToday && countedToday < 1)) {
    s.armoryJob = null;
    return;
  }
  const baseMin = ARMORY_CRAFT_MIN[job.level] ?? 1440;
  // Velocidad máxima plausible: 4 trabajadores muy buenos.
  const MAX_CRAFT_SPEED = 16;
  if (job.progressMin == null || job.baseMin == null) {
    // Legacy: se convierte a avance, nunca a entrega inmediata.
    const durationMs = Number.isFinite(job.endsAt)
      ? job.endsAt - job.startedAt : 0;
    const minDurationMs = (baseMin / MAX_CRAFT_SPEED) * 60_000;
    const frac = durationMs >= minDurationMs
      ? Math.min(0.95, Math.max(0,
          (nowMs - job.startedAt) / durationMs))
      : 0;
    job.baseMin = baseMin;
    job.progressMin = baseMin * frac;
  } else {
    job.baseMin = baseMin;
    const elapsedMin = Math.max(0, (nowMs - job.startedAt) / 60_000);
    job.progressMin = Math.min(
      baseMin,
      finiteNonNeg(job.progressMin),
      elapsedMin * MAX_CRAFT_SPEED + 5);
  }
  if (!Number.isFinite(job.endsAt) || job.endsAt <= nowMs)
    job.endsAt = nowMs +
      Math.max(1, baseMin - (job.progressMin ?? 0)) * 60_000;
}

/** Laboratorio: avance solo en celdas con laboratorio y
 *  acotado a su tiempo base; sin laboratorio no queda avance
 *  que entregar al construirlo. */
function sanitizeLabProgress(s: GameState) {
  const clean = (
    raw: Record<string, number> | undefined,
    capByBase: boolean,
  ): Record<string, number> => {
    const out: Record<string, number> = {};
    if (!raw || typeof raw !== "object") return out;
    for (const [key, value] of Object.entries(raw)) {
      const cell = Number(key);
      const room = Number.isInteger(cell) ? s.cells[cell] : null;
      if (!room || room.type !== "laboratorio" ||
          !Number.isFinite(value)) continue;
      const baseMin = LAB_POTION_MIN[room.level] ?? 1440;
      out[key] = capByBase
        ? Math.min(baseMin, Math.max(0, value))
        : value;
    }
    return out;
  };
  const hadProgress = s.labProgressByCell != null &&
    typeof s.labProgressByCell === "object";
  s.labProgressByCell = clean(s.labProgressByCell, true);
  s.labNextAtByCell = clean(s.labNextAtByCell, false);
  if (!s.cells.some((r) => r?.type === "laboratorio")) {
    s.labProgressByCell = {};
    s.labNextAtByCell = {};
    s.labNextAt = undefined;
  } else if (hadProgress &&
      Object.keys(s.labProgressByCell).length > 0) {
    // Con avance moderno guardado, el reloj legacy ya no manda:
    // omitir el avance no resucita una poción lista.
    s.labNextAt = undefined;
  }
}

/** Flags de sobrepoblación: visita al templo solo en el
 *  templo, defensa solo en sala atacada y cuerpo a cuerpo
 *  solo contra un JEFE en su área. Sin incidente, defensores
 *  y cuerpo a cuerpo vuelven a su puesto ANTES del recorte
 *  de cupo (antes el recorte los excluía vía roomStaff y el
 *  flag se limpiaba después, dejando la sala sobrepoblada
 *  produciendo). */
function sanitizeOrcFlags(s: GameState, nowMs: number) {
  const inc = s.incident;
  const attacked = inc ? incidentCells(s, inc) : [];
  for (const orc of s.orcs) {
    if (orc.templeVisitUntil != null) {
      const room = orc.room !== null ? s.cells[orc.room] : null;
      if (!room || room.type !== "templo" || room.ruined ||
          !Number.isFinite(orc.templeVisitUntil) ||
          orc.templeVisitUntil <= 0) {
        orc.templeVisitUntil = null;
        orc.templeVisitKind = null;
      } else if (orc.templeVisitUntil > nowMs + 5 * 60_000) {
        orc.templeVisitUntil = nowMs + 5 * 60_000;
      }
    }
    if (orc.guardPost != null &&
        s.cells[orc.guardPost]?.type !== "torre")
      orc.guardPost = null;
    if (orc.butlerPost != null && orc.butlerPost !== -1 &&
        !s.cells[orc.butlerPost])
      orc.butlerPost = null;
    if (orc.patrolCell != null &&
        (orc.room === null || s.cells[orc.room]?.type !== "torre")) {
      orc.patrolCell = null; orc.patrolStartAt = null;
      orc.patrolArriveAt = null; orc.patrolLeaveAt = null;
      orc.patrolBackAt = null; orc.patrolSearched = false;
    }
    if (orc.meleePost != null) {
      const validMelee = inc && enemyLevelOf(inc) === 3 &&
        orc.room !== null && attacked.includes(orc.room) &&
        Number.isInteger(orc.meleePost) && !!s.cells[orc.meleePost];
      if (!validMelee) {
        const post = orc.meleePost;
        orc.meleePost = null;
        if (!inc && !orc.down && !orc.medical &&
            orc.expeditionId == null && orc.room !== post) {
          const postRoom = s.cells[post];
          if (postRoom && !postRoom.ruined &&
              roomStaff(s, post).filter((o) => o.id !== orc.id).length <
                roomWorkerCap(postRoom.type) &&
              !roomRequirementMsg(postRoom.type, orc)) {
            orc.room = post;
            orc.arrivesAt = null;
          }
        } else if (!inc && (orc.down || orc.medical)) {
          orc.returnRoom ??= post;
        }
      }
    }
    if (orc.defending) {
      const validDefense = inc && orc.room !== null &&
        attacked.includes(orc.room);
      if (!validDefense && !orc.down && !orc.medical) {
        const post = orc.guardPost ?? orc.returnRoom;
        orc.defending = false;
        orc.guardPost = null;
        if (!inc && post !== null && post !== undefined) {
          if (orc.returnRoom === post) orc.returnRoom = null;
          const postRoom = s.cells[post];
          if (postRoom && !postRoom.ruined &&
              postRoom.type === "torre" && orc.room !== post &&
              roomStaff(s, post).filter((o) => o.id !== orc.id).length <
                roomWorkerCap("torre")) {
            orc.room = post;
            orc.arrivesAt = null;
          }
        }
      }
    }
  }
}

/** Ronda 21 (MEDIA): borrar objectivesClaimed re-cobraba los
 *  18 objetivos (3.800 hierro + oro) en bucle. El diario de
 *  oro asienta cada cobro (concept "objective", detail = id)
 *  y el historial de hierro su motivo exacto: ambos son
 *  evidencia y reconstruyen el tombstone al materializar.
 *  Residual: si la entrada ya salió del diario (240) y del
 *  historial (300), no queda evidencia que reconstruir. */
function reconstructObjectivesClaimed(s: GameState): string[] {
  const claimed = new Set(
    (Array.isArray(s.objectivesClaimed) ? s.objectivesClaimed : [])
      .filter((id) => OBJECTIVES.some((o) => o.id === id)));
  for (const e of Array.isArray(s.goldJournal) ? s.goldJournal : []) {
    if (e && e.concept === "objective" &&
        OBJECTIVES.some((o) => o.id === e.detail))
      claimed.add(e.detail as string);
  }
  for (const e of Array.isArray(s.ironLedger) ? s.ironLedger : []) {
    if (!e || typeof e.reason !== "string") continue;
    const obj = OBJECTIVES.find(
      (o) => e.reason === `Objetivo cumplido: ${o.text}`);
    if (obj) claimed.add(obj.id);
  }
  return [...claimed];
}

/** Ronda 21 (hermana): borrar missionsClaimedKeys (y las
 *  entradas) regeneraba el set del periodo y re-cobraba tras
 *  rehacer la misión. Las misiones con oro quedan en el
 *  diario (concept "mission", detail "periodo:tipo", at =
 *  cobro): de ahí se reconstruye la clave del periodo
 *  vigente. Residual: misiones solo-hierro no dejan entrada
 *  en el diario y no se pueden reconstruir. */
function reconstructMissionClaimKeys(
  s: GameState, nowMs: number,
): string[] {
  const keys = new Set(
    (Array.isArray(s.missionsClaimedKeys) ? s.missionsClaimedKeys : [])
      .filter((k) => typeof k === "string" && k.length <= 64));
  const today = utcDayKey(nowMs);
  const week = utcWeekKey(nowMs);
  for (const e of Array.isArray(s.goldJournal) ? s.goldJournal : []) {
    if (!e || e.concept !== "mission" ||
        typeof e.detail !== "string" ||
        !Number.isFinite(e.at) || e.at <= 0) continue;
    const [period, type] = e.detail.split(":");
    if ((period !== "daily" && period !== "weekly") ||
        !MISSION_POOL.some((d) => d.type === type)) continue;
    const periodKey = period === "daily"
      ? utcDayKey(e.at) : utcWeekKey(e.at);
    // Solo el periodo vigente: los pasados ya no tienen
    // entradas que cobrar (pruneMissionClaimKeys igual).
    if (periodKey < (period === "daily" ? today : week)) continue;
    keys.add(`${period}:${periodKey}:${type}`);
  }
  return [...keys];
}

/** Ronda 21 (hermana): borrar playerNameChangedAt saltaba el
 *  cooldown de 7 días del cambio de nombre. El cambio pagado
 *  queda en el diario (concept "rename", at = cambio): se
 *  reconstruye el último. Residual: el primer nombre gratis
 *  no deja entrada, así que su cooldown no se reconstruye
 *  (el siguiente cambio sigue costando oro). */
function reconstructNameChangedAt(s: GameState): void {
  if (typeof s.playerNameChangedAt === "number" &&
      Number.isFinite(s.playerNameChangedAt) &&
      s.playerNameChangedAt > 0) return;
  let last = 0;
  for (const e of Array.isArray(s.goldJournal) ? s.goldJournal : []) {
    if (e && e.concept === "rename" &&
        Number.isFinite(e.at) && e.at > last) last = e.at;
  }
  if (last > 0) s.playerNameChangedAt = last;
}

/** Materializa campos de reclamo/cupo/libro y valida
 *  goldGeneratedTotal y el ritmo de incidentes. */
function materializeSaveFields(s: GameState, nowMs: number) {
  const today = utcDayKey(nowMs);
  const hasRoom = (type: RoomType) =>
    s.cells.some((r) => r?.type === type);
  const ownsItem = (pred: (i: ShopItem) => boolean) =>
    SHOP.some((i) => pred(i) && ((s.inventory?.[i.id] ?? 0) > 0 ||
      s.orcs.some((o) => Object.values(o.equip ?? {}).includes(i.id))));
  // Armería/laboratorio se sanean antes (evidencia de uso).
  sanitizeArmoryJob(s, nowMs);
  sanitizeLabProgress(s);
  materializeDailyCap(s, "armoryDay", "armoryCraftsToday",
    ARMORY_DAILY_CAP,
    !!s.armoryJob || ownsItem((i) => !!i.armoryOnly), today);
  materializeDailyCap(s, "labDay", "labPotionsToday",
    LAB_DAILY_CAP,
    Object.keys(s.labProgressByCell ?? {}).length > 0 ||
      s.labNextAt != null ||
      ownsItem((i) => i.id.startsWith("pocion_") ||
        i.id === "elixir_guardia"),
    today);
  materializeDailyCap(s, "patrolDay", "patrolLootToday",
    PATROL_DAILY_LOOT_CAP, hasRoom("torre"), today);
  materializeDailyCap(s, "expeditionDay", "expeditionsToday",
    EXPEDITION_DAILY_CAP,
    (s.counters.expeditionsDone ?? 0) > 0, today);
  const prisonerDayBad = !isDayKey(s.prisonerDay) ||
    s.prisonerDay > today;
  materializeDailyCap(s, "prisonerDay", "prisonersCapturedToday",
    PRISON_CAPTURE_DAILY_CAP,
    (s.prisoners ?? 0) > 0 || hasRoom("prision"), today);
  if (!isDayKey(s.prisonerDay) || s.prisonerDay > today)
    s.prisonerDay = today;
  if (prisonerDayBad ||
      typeof s.prisonersSoldToday !== "number" ||
      !Number.isFinite(s.prisonersSoldToday))
    s.prisonersSoldToday = (s.prisoners ?? 0) > 0
      ? PRISON_SELL_DAILY_CAP
      : finiteNonNeg(s.prisonersSoldToday);
  materializeDailyCap(s, "treasuryDay", "treasuryPaidToday",
    TREASURY_GOLD_DAILY_CAP,
    finiteNonNeg(s.treasuryAcc) > 0 ||
      (s.goldJournal ?? []).some((e) => e.concept === "treasury"),
    today);
  materializeDailyCap(s, "treasuryIronDay", "treasuryIronPaidToday",
    treasuryIronDailyCap(roomLevelOf(s, "tesoreria")),
    finiteNonNeg(s.treasuryIron) > 0 ||
      finiteNonNeg(s.treasuryIronAcc) > 0,
    today);
  // Fundición: omitir el día no resetea el tope si ya produjo.
  if (!s.fundicionDay || !isDayKey(s.fundicionDay.day) ||
      s.fundicionDay.day > today ||
      !Number.isFinite(s.fundicionDay.produced)) {
    const producedEvidence =
      finiteNonNeg(s.goldSmelteryMintedTotal) > 0 ||
      finiteNonNeg(s.goldPendingSmelteryMint) > 0;
    s.fundicionDay = {
      day: today,
      produced: producedEvidence
        ? fundicionDailyCap(roomLevelOf(s, "fundicion")) : 0,
    };
  }
  // Tombstones y libros: siempre presentes y saneados, sin
  // recorte por cantidad (recortar reabre la doble entrega).
  // Ronda 21: los tombstones omitidos se reconstruyen desde
  // el diario/historial, no arrancan vacíos (ver helpers).
  s.objectivesClaimed = reconstructObjectivesClaimed(s);
  s.missionsClaimedKeys = reconstructMissionClaimKeys(s, nowMs);
  reconstructNameChangedAt(s);
  // Ronda 21 (hermanas): builtTypes omitido rompía los
  // objetivos de construir (includes sobre undefined) y
  // nextOrcId omitido duplicaba ids de orco. Una sala en pie
  // prueba que su tipo se construyó; el siguiente id va tras
  // el mayor existente.
  s.counters.builtTypes = [...new Set([
    ...(Array.isArray(s.counters.builtTypes)
      ? s.counters.builtTypes.filter((t) => !!ROOMS[t]) : []),
    ...s.cells.flatMap((r) => r ? [r.type] : []),
  ])];
  const maxOrcId = s.orcs.reduce(
    (a, o) => Math.max(a, Number.isFinite(o?.id) ? o.id : 0), 0);
  if (!Number.isFinite(s.nextOrcId) || s.nextOrcId <= maxOrcId)
    s.nextOrcId = maxOrcId + 1;
  s.goldPurchaseTxHashes = [...new Set(
    (Array.isArray(s.goldPurchaseTxHashes)
      ? s.goldPurchaseTxHashes : [])
      .filter((h) => typeof h === "string" && h.length <= 128))];
  for (const field of [
    "goldPendingEarned", "goldPendingSpent", "goldPendingBurnItem",
    "goldPendingBurnUpgrade", "goldPendingConsumptionUpkeep",
    "goldPendingConsumptionSteal", "goldPendingRestitution",
    "goldPendingSmelteryMint", "goldBurnedTotal",
    "goldSmelteryMintedTotal",
  ] as const) {
    s[field] = finiteNonNeg(s[field]);
  }
  for (const field of [
    "banished", "digsDone", "expeditionsDone", "floorBossesWon",
    "goldEarned", "trained", "healed", "elitesWon", "bossesWon",
    "built", "upgraded",
    // Ronda 21: omitir estos dejaba NaN al incrementar y en
    // los suelos de picos/equipo que leen los contadores.
    "recruited", "equipped", "soldUnits", "incidentsWon",
  ] as const) {
    s.counters[field] = finiteNonNeg(s.counters[field]);
  }
  // Salvamento: omitirlo en una partida con progreso no lo
  // vuelve a habilitar al instante.
  if (typeof s.emergencySalvageAt !== "number" ||
      !Number.isFinite(s.emergencySalvageAt) ||
      s.emergencySalvageAt < 0) {
    const progressed = s.orcs.length > 6 ||
      s.cells.filter(Boolean).length > 4 ||
      (s.counters.built ?? 0) > 0;
    s.emergencySalvageAt = progressed ? nowMs : 0;
  }
  // goldGeneratedTotal (referidos): monotónico en juego y
  // acotado a lo que los contadores pueden explicar. Omitirlo
  // no lo resetea a cero: arranca en lo ya generado según
  // producción/ganado, y un valor inflado se recorta al tope.
  const producedIron = finiteNonNeg(s.counters.produced?.hierro);
  const goldEarned = finiteNonNeg(s.counters.goldEarned);
  if (typeof s.goldGeneratedTotal !== "number" ||
      !Number.isFinite(s.goldGeneratedTotal)) {
    s.goldGeneratedTotal = Math.max(producedIron, goldEarned);
  }
  const ageDays = Number.isFinite(s.startedAt) && s.startedAt > 0
    ? Math.max(0, (nowMs - s.startedAt) / 86_400_000) : 0;
  const generatedCap = 5_000 + producedIron + goldEarned +
    finiteNonNeg(s.counters.soldUnits) * 5 +
    finiteNonNeg(s.counters.incidentsWon) * 400 +
    s.objectivesClaimed.length * 500 + ageDays * 3_000;
  s.goldGeneratedTotal = Math.min(
    Math.max(0, s.goldGeneratedTotal), generatedCap);
  // Ritmo de incidentes: adelantar nextIncidentAt editando el
  // save no encadena incidentes; omitir lastIncidentAt en una
  // partida que ya ganó incidentes tampoco.
  if (typeof s.lastIncidentAt !== "number" ||
      !Number.isFinite(s.lastIncidentAt) || s.lastIncidentAt < 0) {
    s.lastIncidentAt = (s.counters.incidentsWon ?? 0) > 0 ? nowMs : 0;
  }
  if (!Number.isFinite(s.nextIncidentAt))
    s.nextIncidentAt = nowMs + 4 * 60_000;
  if (!s.incident && s.lastIncidentAt > 0)
    s.nextIncidentAt = Math.max(
      s.nextIncidentAt, s.lastIncidentAt + 3 * 60_000);
}

export function ensureState(s: GameState): GameState {
  // Ronda 21 (MEDIA x2 + hermana): las migraciones de curva
  // (nivel v0.337, XP de orco v0.338) se decidían solo por su
  // flag: borrarlo en una partida actual re-migraba en bucle
  // (XP parcial ×3 cada carga: 100→300→900; crédito de nivel
  // repetible). La evidencia de formato nuevo manda sobre la
  // omisión: goldJournal350/diario (v0.350, posterior a ambas
  // curvas) prueba que las dos ya migraron, y orcXpCurve338
  // prueba que la de nivel (anterior) también. Solo sin
  // ninguna evidencia es una partida antigua de verdad.
  // levelCurve337 a secas NO prueba la XP escalada: una
  // partida v0.337 legítima aún debe escalarla una vez.
  const post350Evidence = !!s.goldJournal350 ||
    (Array.isArray(s.goldJournal) && s.goldJournal.length > 0);
  if (post350Evidence) {
    s.levelCurve337 = true;
    s.orcXpCurve338 = true;
  } else if (s.orcXpCurve338) {
    s.levelCurve337 = true;
  }
  // v0.460 (run-7 #100): una partida abusiva no congela la
  // carga; arrays acotados a lo que el juego puede tener.
  const capArr = (v: unknown, n: number) =>
    Array.isArray(v) ? v.slice(0, n) : v;
  s.expeditions = capArr(s.expeditions, 32) as typeof s.expeditions;
  s.candidates = capArr(s.candidates, 32) as typeof s.candidates;
  s.digs = capArr(s.digs, 216) as typeof s.digs;
  s.log = capArr(s.log, 500) as typeof s.log;
  // objectivesClaimed, socialAppliedIds y appliedBurnIntentIds
  // NO se recortan por cantidad: son tombstones que impiden
  // re-cobrar/re-entregar; expulsar ids viejos (antes
  // slice(-500)/cap 500) reabría la doble entrega al recargar
  // con >500 aplicadas y una entrega sin confirmar. Se sanean
  // por validez y duplicados en materializeSaveFields /
  // más abajo, sin expulsar ninguno válido.
  sanitizeRoomUse(s);
  if (Array.isArray(s.orcs)) {
    s.orcs = s.orcs.slice(0, 512);
    for (const orc of s.orcs) {
      if (!orc || typeof orc !== "object") continue;
      for (const k of Object.keys(orc)) {
        const v = (orc as unknown as Record<string, unknown>)[k];
        if (Array.isArray(v) && v.length > 64)
          (orc as unknown as Record<string, unknown>)[k] = v.slice(0, 64);
      }
    }
  }
  // Ascensor eliminado (v0.258, orden del usuario: «es
  // realmente inútil»): ya no existe como sala. Si una partida
  // guardada lo tiene construido se demuele aquí, al cargar,
  // con reembolso del 75% del hierro invertido (el mismo de
  // demoler a mano); sus orcos quedan sin sala y la celda
  // vuelve a roca excavable. Una excavación de Ascensor en
  // curso se cancela devolviendo el 75% del hierro pagado, y
  // un Ascensor pendiente de jefe de piso se descarta con el
  // mismo reembolso. El coste base antiguo (190) solo estima
  // lo invertido en partidas sin el registro `invested`.
  if (Array.isArray(s.cells)) {
    let refundTotal = 0;
    let removed = 0;
    s.cells.forEach((room, cell) => {
      if (!room || (room.type as string) !== "ascensor") return;
      let invested = room.invested !== undefined && room.invested > 0
        ? room.invested
        : Math.round(190 * PRICE_MULT);
      if (!(room.invested !== undefined && room.invested > 0)) {
        for (let lvl = 1; lvl < room.level; lvl++) {
          invested += Math.round(
            190 * PRICE_MULT * Math.pow(UPGRADE_COST_MULT, lvl - 1),
          );
        }
      }
      refundTotal += Math.floor(invested * 0.75);
      removed++;
      s.cells[cell] = null;
      for (const orc of s.orcs ?? []) {
        if (orc.room === cell) {
          orc.room = null;
          orc.arrivesAt = null;
          orc.medical = null;
          orc.train = 0;
          orc.onBreak = false;
          orc.breakUntil = null;
          orc.returnRoom = null;
        }
        if (orc.returnRoom === cell) orc.returnRoom = null;
      }
      if (s.incident && s.incident.cell === cell) s.incident = null;
    });
    if (Array.isArray(s.digs)) {
      const kept = [];
      for (const dig of s.digs) {
        if (dig && (dig.type as string) === "ascensor") {
          refundTotal += Math.floor((dig.ironCost || 0) * 0.75);
          removed++;
          for (const orc of s.orcs ?? []) {
            if (orc.digCell === dig.cell) orc.digCell = null;
            if (orc.room === dig.cell && !s.cells[dig.cell]) {
              orc.room = null;
              orc.arrivesAt = null;
            }
          }
        } else {
          kept.push(dig);
        }
      }
      s.digs = kept;
    }
    if (s.pendingFloorRoom &&
        (s.pendingFloorRoom.type as string) === "ascensor") {
      refundTotal += Math.floor((s.pendingFloorRoom.ironCost || 0) * 0.75);
      removed++;
      s.pendingFloorRoom = null;
    }
    if (s.counters && Array.isArray(s.counters.builtTypes) &&
        s.counters.builtTypes.some((t) => (t as string) === "ascensor")) {
      s.counters.builtTypes = s.counters.builtTypes.filter(
        (t) => (t as string) !== "ascensor",
      );
    }
    if (removed > 0) {
      addIron(s, refundTotal, "Ascensor demolido automáticamente (75% de lo invertido)");
      logEvent(
        s,
        removed === 1
          ? `El Ascensor ya no existe: demolido automáticamente, +${refundTotal} de hierro (75% de lo invertido).`
          : `El Ascensor ya no existe: ${removed} demoliciones automáticas, +${refundTotal} de hierro (75% de lo invertido).`,
      );
    }
  }
  if (!s.orcXpCurve338) {
    // v0.338 (2026-12-23, orden del usuario «aumenta que pida
    // más XP por nivel»): cada nivel de orco cuesta ×3 XP
    // (120·nivel^1,2). Nadie baja del nivel ya ganado: el nivel
    // se guarda aparte y no se toca; la XP parcial dentro del
    // nivel se escala ×3 una sola vez para conservar la misma
    // proporción de progreso, así lo que faltaba para el
    // siguiente nivel cuesta ×3, ni más ni menos.
    for (const orc of s.orcs ?? []) {
      orc.xp = typeof orc.xp === "number" && Number.isFinite(orc.xp)
        ? Math.max(0, orc.xp) * ORC_XP_MULT : 0;
    }
    s.orcXpCurve338 = true;
  }
  if (typeof s.levelFloor !== "number" ||
      !Number.isFinite(s.levelFloor)) {
    // Ronda 21 (MEDIA): borrar levelFloor en una partida
    // actual (levelCurve337/goldJournal350 presentes desde el
    // primer save) no es antigüedad: la fórmula vieja inflaba
    // el nivel (338 puntos: nivel 5→33). Con evidencia de
    // formato nuevo el suelo arranca en 1 y refreshLevelFloor
    // lo deja en el nivel que dan los puntos; la fórmula
    // vieja (10 puntos por nivel) solo conserva el nivel de
    // partidas anteriores a la curva, sin evidencia.
    s.levelFloor = s.levelCurve337 ? 1 : legacyPlayerLevel(s);
  }
  // Migración de rejilla 8x3 (24 celdas) a 7x3 (21): se elimina la
  // columna lateral derecha (índices 7, 15 y 23 en la vista de 8).
  // Las salas de esa columna se reubican en celdas libres; si no hay
  // hueco se reembolsa el 100% de lo invertido y sus orcos quedan
  // sin sala. Nadie pierde salas ni oro.
  if (Array.isArray(s.cells) && s.cells.length === 24) {
    const old = s.cells;
    const next: (Room | null)[] = Array.from({ length: TOTAL_CELLS }, () => null);
    const remap = new Map<number, number>();
    for (let i = 0; i < 24; i++) {
      const col = i % 8;
      if (col === 7) continue;
      const ni = Math.floor(i / 8) * GRID_COLS + col;
      next[ni] = old[i] ?? null;
      remap.set(i, ni);
    }
    for (const i of [7, 15, 23]) {
      const room = old[i];
      if (!room) continue;
      const free = next.findIndex((r) => r === null);
      if (free >= 0) {
        next[free] = room;
        remap.set(i, free);
        logEvent(s, `${ROOMS[room.type].name} reubicada al estrechar el refugio.`);
      } else {
        const refund = roomInvested(room);
        addIron(s, refund, `${ROOMS[room.type].name} no cabía en el refugio estrechado (100% de lo invertido)`);
        logEvent(s, `${ROOMS[room.type].name} no cabía en el refugio estrechado: +${refund} de hierro (100% de lo invertido).`);
      }
    }
    s.cells = next;
    for (const orc of s.orcs) {
      if (orc.room !== null) orc.room = remap.get(orc.room) ?? null;
    }
    if (s.incident) {
      const ni = remap.get(s.incident.cell);
      if (ni === undefined) s.incident = null;
      else s.incident.cell = ni;
    }
  }
  // v0.242: pisos profundos. Partidas de 21 celdas (o la
  // migración de 24 de arriba) se rellenan con roca debajo
  // hasta 63: las salas y orcos de arriba no se mueven.
  if (Array.isArray(s.cells) && s.cells.length !== TOTAL_CELLS) {
    s.cells = Array.from({ length: TOTAL_CELLS }, (_, i) => s.cells[i] ?? null);
  }
  if (!Array.isArray(s.digs)) s.digs = [];
  else if (s.digs.some((d) => !d || s.cells[d.cell]))
    s.digs = s.digs.filter((d) => d && !s.cells[d.cell]);
  s.expeditions = Array.isArray(s.expeditions) ? s.expeditions : [];
  s.floorsCleared = Array.isArray(s.floorsCleared) ? s.floorsCleared : [];
  // v0.349: pisos de 9 salas. Partidas anteriores: todo piso
  // con una sala ya construida (o excavación/pendiente) cuenta
  // como roto; nadie pierde salas ni queda bloqueado dentro.
  if (!Array.isArray(s.brokenFloors)) {
    const open = new Set<number>([0]);
    s.cells.forEach((r, i) => { if (r) open.add(floorOfCell(i)); });
    for (const d of s.digs ?? []) if (d) open.add(floorOfCell(d.cell));
    for (const q of s.pendingFloorRooms ?? []) if (q) open.add(floorOfCell(q.cell));
    if (s.pendingFloorRoom) open.add(floorOfCell(s.pendingFloorRoom.cell));
    s.brokenFloors = [...open].sort((a, b) => a - b);
  }
  if (s.floorBreak && (isFloorBroken(s, s.floorBreak.floor) ||
      !Array.isArray(s.floorBreak.orcIds) || s.floorBreak.orcIds.length === 0)) {
    for (const orc of s.orcs) {
      if (orc.floorBreakFloor === s.floorBreak.floor) {
        orc.floorBreakFloor = null;
        if (orc.room !== null && !s.cells[orc.room]) orc.room = null;
      }
    }
    s.floorBreak = null;
  }
  for (const orc of s.orcs) {
    if (orc.floorBreakFloor != null &&
        (!s.floorBreak || s.floorBreak.floor !== orc.floorBreakFloor ||
         !s.floorBreak.orcIds.includes(orc.id))) {
      orc.floorBreakFloor = null;
      if (orc.room !== null && !s.cells[orc.room] && orc.digCell == null) {
        orc.room = null;
        orc.arrivesAt = null;
      }
    }
  }
  // v0.398: los picadores de una rotura ya en curso se reparten
  // por las 9 celdas de la losa (antes todos en la primera y,
  // sin sala construida, ni se dibujaban en el lienzo).
  if (s.floorBreak) {
    s.floorBreak.orcIds.forEach((id, index) => {
      const orc = s.orcs.find((o) => o.id === id);
      if (!orc || orc.down) return;
      orc.floorBreakFloor = s.floorBreak!.floor;
      orc.room = floorBreakCellFor(s.floorBreak!.floor, index);
    });
  }
  s.pendingFloorRoom ??= null;
  s.counters.digsDone ??= 0;
  s.counters.expeditionsDone ??= 0;
  s.counters.floorBossesWon ??= 0;
  if (!s.socialDeliveryConsumed ||
      typeof s.socialDeliveryConsumed !== "object")
    s.socialDeliveryConsumed = {};
  // Sin recorte a 500 (ver arriba): solo ids string acotados
  // y sin duplicados; ningún id válido se expulsa.
  s.socialAppliedIds = [...new Set(
    (Array.isArray(s.socialAppliedIds) ? s.socialAppliedIds : [])
      .filter((id) => typeof id === "string" &&
        id.length > 0 && id.length <= 128))];
  // Coherencia excavación/expedición: un orco solo excava si
  // su trabajo existe; si no, queda libre en su sala/celda.
  for (const orc of s.orcs) {
    if (orc.digCell != null && !(s.digs ?? []).some((d) => d.cell === orc.digCell && d.orcIds.includes(orc.id))) {
      orc.digCell = null;
      if (orc.room !== null && !s.cells[orc.room]) orc.room = null;
    }
    if (orc.expeditionId != null && !(s.expeditions ?? []).some((e) => e.id === orc.expeditionId)) {
      orc.expeditionId = null;
    }
  }
  s.resources.minerales ??= 0;
  s.counters.produced.minerales ??= 0;
  s.counters.produced.hierro ??= 0;
  // Migración de monedas v0.112: si la partida no tiene hierro,
  // su oro guardado se reparte (ver coinMigrationSplit): una
  // parte queda en oro y el resto pasa a hierro 1:1, con aviso
  // en el juego la primera vez. Solo ocurre una vez: en cuanto
  // existe el campo hierro, nunca se vuelve a tocar el oro.
  if (s.resources.hierro === undefined || s.resources.hierro === null) {
    const before = Math.max(0, s.resources.oro ?? 0);
    const split = coinMigrationSplit(before);
    s.resources.oro = split.gold + (before - Math.floor(before));
    s.resources.hierro = 0;
    addIron(s, split.iron, "Migración de monedas (oro convertido en hierro)");
    if (before > 10) {
      s.coinMigrationNotice = {
        goldBefore: Math.floor(before),
        goldKept: split.gold,
        iron: split.iron,
      };
      logEvent(
        s,
        `Nuevas monedas: tus ${Math.floor(before)} de oro ahora son ${split.gold} de oro y ${split.iron} de hierro. El hierro paga salas y entrenamiento; el oro, la tienda.`,
      );
    }
  }
  s.counters.built ??= 0;
  s.counters.upgraded ??= 0;
  s.counters.goldEarned ??= 0;
  s.counters.trained ??= 0;
  s.counters.healed ??= 0;
  s.counters.elitesWon ??= 0;
  s.counters.bossesWon ??= 0;
  s.candidates ??= [];
  // Sin radio no hay candidatos (corrección 2026-12-21): si no
  // queda ninguna radio construida, cualquier candidato en
  // espera desaparece, incluido el heredado de una partida
  // guardada anterior (p. ej. radio demolida o perdida en una
  // migración de rejilla). ensureState corre al cargar y en
  // cada tick, así que el invariante se mantiene siempre; la
  // demolición de la última radio ya los limpiaba, pero el
  // caso heredado seguía mostrando «1 candidato» sin radio.
  if (!s.cells.some((r) => r?.type === "radio")) {
    if (s.candidates.length > 0) {
      logEvent(s, s.candidates.length === 1 ? "Sin radio, el candidato en espera se marchó." : `Sin radio, los ${s.candidates.length} candidatos en espera se marcharon.`);
    }
    s.candidates = [];
    s.radioProgress = 0;
    s.radioReadyWarned = false;
  }
  s.fundicionDay ??= { day: utcDayKey(Date.now()), produced: 0 };
  // Fundición: solo orcos cualificados (nivel 10+ y mínimo 8 en
  // 3 habilidades) pueden estar asignados; cualquier otro queda
  // sin sala (p. ej. partida editada o regla nueva).
  for (const orc of s.orcs) {
    if (orc.room === null) continue;
    const room = s.cells[orc.room];
    if (room?.type === "fundicion" && !fundicionOrcCheck(orc).ok) {
      orc.room = null;
      orc.arrivesAt = null;
      logEvent(s, `${orc.name} no cumple los requisitos de la Fundición (nivel ${FUNDICION_ORC_LEVEL}+ y mínimo ${FUNDICION_SKILL_MIN} en ${FUNDICION_SKILLS_NEEDED} habilidades) y queda sin sala.`);
    }
  }
  // Dormitorio sin puestos (v0.581): un orco despierto
  // asignado a un dormitorio (partida anterior) queda sin
  // sala. Durmiendo, de break, en romance, defendiendo o
  // caído/paciente en la sala no se toca.
  for (const orc of s.orcs) {
    if (orc.room === null) continue;
    const room = s.cells[orc.room];
    if (room?.type !== "dormitorio") continue;
    if (orcSleeping(orc) || orcOnBreak(orc) || orc.down ||
        orc.medical || orcMothering(orc) || orc.defending ||
        orc.meleePost != null || orc.templeVisitUntil != null ||
        orc.patrolCell != null || orc.expeditionId != null ||
        orc.digCell != null || orcRomance(s, orc.id)) continue;
    orc.room = null;
    orc.arrivesAt = null;
    logEvent(s, `${orc.name} queda sin sala: el dormitorio es para dormir, no tiene puestos.`);
  }
  s.upgrades ??= {};
  // Mayordomo (v0.470): ajustes saneados y personal válido.
  sanitizeButler(s);
  for (const orc of s.orcs) {
    if (orc.room === null) continue;
    const room = s.cells[orc.room];
    if (room?.type === "mayordomo" && !mayordomoOrcCheck(orc).ok) {
      orc.room = null;
      orc.arrivesAt = null;
      logEvent(s, `${orc.name} no cumple los requisitos del Mayordomo (nivel ${MAYORDOMO_ORC_LEVEL}+ con INT y CAR mínimo ${MAYORDOMO_SKILL_MIN}) y queda sin sala.`);
    }
  }
  // Historial de hierro (v0.471): entradas válidas y
  // acumuladores finitos, venga la partida de donde venga.
  if (!Array.isArray(s.ironLedger)) s.ironLedger = [];
  else s.ironLedger = s.ironLedger
    .filter((e) => e && Number.isFinite(e.at) &&
      Number.isFinite(e.delta) && e.delta !== 0 &&
      typeof e.reason === "string")
    .slice(-300);
  if (!Number.isFinite(s.ironProdAcc)) s.ironProdAcc = 0;
  if (!Number.isFinite(s.ironUseAcc)) s.ironUseAcc = 0;
  if ((s.ironProdAcc ?? 0) < 0) {
    // Acumulador neto de v0.440: lo negativo era consumo.
    s.ironUseAcc = (s.ironUseAcc ?? 0) - (s.ironProdAcc ?? 0);
    s.ironProdAcc = 0;
  }
  if (!Number.isFinite(s.ironLedgerTotal)) {
    s.ironLedgerTotal = s.ironLedger.reduce((a, e) => a + e.delta, 0);
  }
  s.combatFx ??= [];
  s.enemyFx ??= [];
  s.roomFx ??= [];
  s.chatFx ??= [];
  s.nextChatAt ??= 0;
  // Vida de sala (nuevo): partidas anteriores empiezan a vida completa.
  for (const room of s.cells) {
    if (!room) continue;
    room.hp ??= roomMaxHp(room.level);
    room.ruined ??= room.hp <= 0;
    if (room.ruined) room.hp = 0;
  }
  s.trainFx ??= [];
  s.playerName ??= "";
  // v0.268: tesorería, armería, laboratorio, bebé y nombre.
  s.treasuryIron = Math.max(0, s.treasuryIron ?? 0);
  s.treasuryIronAcc = Math.max(0, s.treasuryIronAcc ?? 0);
  s.armoryJob ??= null;
  s.nurseryBaby ??= null;
  if (s.nurseryBaby && s.nurseryBaby.motherId != null &&
      !s.orcs.some((o) => o.id === s.nurseryBaby!.motherId)) {
    s.nurseryBaby = null;
  }
  // Romance impredecible (v0.278): partidas anteriores arrancan
  // sin coqueteo y con la primera oportunidad a horas vista.
  s.romance ??= null;
  if (s.romance && (!s.orcs.some((o) => o.id === s.romance!.motherId) ||
      !s.orcs.some((o) => o.id === s.romance!.fatherId) ||
      s.romance.motherId === s.romance.fatherId)) {
    s.romance = null;
  }
  s.nextRomanceAt ??= Date.now() + (2 + Math.random() * 4) * 60 * 60_000;
  s.walletAddress ??= "";
  // Oro generado (referidos): partidas anteriores arrancan en lo ya
  // producido por forja/taller; el servidor fija la base en el
  // primer reporte y no acredita el pasado.
  // Ronda 11: omitirlo no lo resetea a lo producido en oro
  // (moneda vieja); materializeSaveFields lo fija/acota.
  if (typeof s.goldGeneratedTotal !== "number" ||
      !Number.isFinite(s.goldGeneratedTotal))
    s.goldGeneratedTotal = Math.max(
      s.counters.produced.hierro ?? 0, s.counters.goldEarned ?? 0);
  s.referralClaimIds ??= s.referralClaimId ? [s.referralClaimId] : [];
  // Sesiones de entrenamiento legadas: el orco ya llevaba tiempo
  // acumulando sin pagar; termina esa hora bloqueado sin coste y
  // después rige el pago por adelantado.
  for (const orc of s.orcs) {
    if (orc.trainEndsAt === undefined && orc.room !== null && orc.train > 0) {
      const room = s.cells[orc.room];
      if (room && isTrainingRoom(room.type)) {
        orc.trainEndsAt = Date.now() + Math.max(0, TRAIN_HOUR_SEC - orc.train) * 1000;
        orc.trainPaid = 0;
        orc.trainLevel = room.level;
      }
    }
  }
  // Tónico de XP retirado de la tienda (2026-12-21, rompía «XP
  // solo trabajando»): los que queden en el inventario se
  // convierten en su precio en oro, sin perder valor.
  const tonicos = s.inventory?.["tonico_xp"] ?? 0;
  if (tonicos > 0) {
    delete s.inventory["tonico_xp"];
    addIron(s, 180 * tonicos, "Tónico de experiencia retirado, convertido en hierro");
    logEvent(
      s,
      `Tónico de experiencia retirado: ${tonicos} en inventario convertido${tonicos > 1 ? "s" : ""} en ${180 * tonicos} de hierro (la XP solo se gana trabajando).`,
    );
  }
  // Caídos/pacientes (2026-12-21): coherencia al cargar. Un orco
  // a 0 de vida está caído en su sala; un paciente solo puede
  // estar en una enfermería; un caído no entrena ni viaja.
  for (const orc of s.orcs) {
    orc.down ??= false;
    orc.medical ??= null;
    orc.returnRoom ??= null;
    // Cansancio/break/progreso (2026-12-21): partidas anteriores
    // arrancan descansadas y sin break.
    orc.fatigue = Math.max(0, Math.min(100, orc.fatigue ?? 0));
    orc.sleepiness = Math.max(0, Math.min(100, orc.sleepiness ?? 0));
    orc.sleeping ??= false;
    orc.sleepCooldownUntil ??= null;
    if (orc.down || orc.medical || orc.expeditionId != null) orc.sleeping = false;
    orc.onBreak ??= false;
    orc.breakUntil ??= null;
    orc.breakCooldownUntil ??= null;
    orc.workProgress = Math.max(0, Math.min(1, orc.workProgress ?? 0));
    orc.lastChatAt ??= null;
    if (orc.down || orc.medical || orc.room === null) {
      orc.onBreak = false;
      orc.breakUntil = null;
    }
    if (orc.health <= 0) orc.down = true;
    // Campos v0.384 en partidas anteriores.
    orc.rescueTargetId ??= null;
    orc.rescueHospitalCell ??= null;
    orc.rescuedById ??= null;
    orc.nurseHomeCell ??= null;
    orc.drunkUntil ??= null;
    orc.restlessMin = Math.max(0, orc.restlessMin ?? 0);
    orc.noRestSpot ??= false;
    if (orc.down) {
      orc.health = 0;
      orc.medical = null;
      // El caído que viene en camilla al hospital conserva su
      // llegada; el tirado en el piso no viaja.
      if (orc.rescuedById == null) orc.arrivesAt = null;
      orc.trainEndsAt = null;
      orc.trainPaid = 0;
      orc.dotDps = 0;
      orc.dotUntil = 0;
      orc.stunUntil = 0;
    } else if (orc.medical) {
      const room = orc.room !== null ? s.cells[orc.room] : null;
      if (!room || (room.type !== "enfermeria" && room.type !== "hospital") ||
          room.ruined) {
        orc.medical = null;
        orc.room = null;
        orc.arrivesAt = null;
      }
    }
    if (orc.returnRoom !== null && !s.cells[orc.returnRoom]) {
      orc.returnRoom = null;
    }
    // Rescate/enfermero coherentes (v0.384).
    if (orc.rescueTargetId != null &&
        !s.orcs.some((o) => o.id === orc.rescueTargetId && o.down)) {
      orc.rescueTargetId = null;
      orc.rescueHospitalCell = null;
    }
    if (orc.rescuedById != null &&
        !s.orcs.some((o) => o.id === orc.rescuedById &&
          o.rescueTargetId === orc.id)) {
      orc.rescuedById = null;
      if (orc.down) orc.arrivesAt = null;
    }
    if (orc.nurseHomeCell != null) {
      const home = s.cells[orc.nurseHomeCell];
      const here = orc.room !== null ? s.cells[orc.room] : null;
      if (!home || home.type !== "hospital" || home.ruined ||
          !here || here.type !== "enfermeria" || orc.down || orc.medical) {
        orc.nurseHomeCell = null;
      }
    }
    if (!orcOnBreak(orc) && !orcSleeping(orc)) {
      orc.noRestSpot = false;
      orc.restlessMin = 0;
    }
  }
  // Ronda 11: materializar cupos/reclamos omitidos, sanear
  // incidente/floor boss y flags de sobrepoblación ANTES del
  // recorte de cupo, para que ningún estado forjado produzca
  // ni cobre en el tick siguiente a la carga.
  materializeSaveFields(s, Date.now());
  sanitizeClockFields(s, Date.now());
  sanitizeIncidentAndPending(s, Date.now());
  sanitizeOrcFlags(s, Date.now());
  // Límites y requisitos por sala (v0.384): en partidas
  // anteriores sobra personal en taberna/prisión/tesorería/
  // guardería/templo/clanes/expedición/mercado o no cumple
  // hospital/laboratorio. Se desasigna el exceso (se quedan
  // los de mayor nivel) con aviso; ninguna sala se demuele,
  // ni siquiera las duplicadas que ahora son únicas.
  s.cells.forEach((room, cell) => {
    if (!room || room.ruined) return;
    const staff = roomStaff(s, cell);
    for (const orc of staff) {
      const req = roomRequirementMsg(room.type, orc);
      if (req) {
        orc.room = null;
        orc.arrivesAt = null;
        logEvent(s, `${req} Queda sin sala: mándalo a trabajar a otra.`);
      }
    }
    const remaining = roomStaff(s, cell)
      .sort((a, b) => b.level - a.level || a.id - b.id);
    const cap = roomWorkerCap(room.type);
    for (const orc of remaining.slice(cap)) {
      orc.room = null;
      orc.arrivesAt = null;
      const role = ROOM_ROLE[room.type];
      logEvent(s, `${orc.name} deja ${ROOMS[room.type].name}: ahora solo caben ${cap} ${cap === 1 ? "trabajador" : "trabajadores"}${role ? ` (${role})` : ""}. Queda sin sala: mándalo a trabajar a otra.`);
    }
  });
  // Eficiencia (stat nuevo): partidas anteriores empiezan en 0.
  for (const orc of s.orcs) orc.stats.EFI ??= 0;
  for (const cand of s.candidates) cand.stats.EFI ??= 0;
  if (s.incident) {
    // Partidas anteriores: "invasion" pasa a goblin y se rellenan
    // botín/ataque si no se guardaron.
    if (s.incident.type === "invasion") s.incident.type = "goblin";
    const def = ENEMIES[enemyOf(s.incident)];
    s.incident.reward ??= def.reward;
    s.incident.attack ??= def.attack;
    s.incident.level ??= 1;
  }
  // Picos anti-granja (v0.206): se inicializan desde el estado
  // actual en partidas anteriores y solo suben.
  // Ronda 21 (BAJA): borrar un pico lo reiniciaba al estado
  // actual y re-farmeaba la métrica de misión (y puntos).
  // Solo al omitirlo/invalidarlo se aplica el suelo que los
  // contadores prueban: población 6+reclutados, salas
  // 4+construidas (acotado a la rejilla) y niveles de sala
  // 4+construidas+mejoras (acotado a rejilla×nivel máximo).
  // Con el pico presente no se toca: reclutar/construir en
  // serie sin batir el pico sigue sin inflarlo en juego
  // normal. Residual: el suelo puede sobreestimar el pico
  // real si hubo ciclos en serie antes de borrar el campo.
  {
    let roomCount = 0;
    let levelSum = 0;
    for (const r of s.cells) {
      if (!r) continue;
      roomCount++;
      levelSum += r.level;
    }
    const validPeak = (v: unknown): number | null =>
      typeof v === "number" && Number.isFinite(v) && v >= 0
        ? Math.floor(v) : null;
    const built = finiteNonNeg(s.counters.built);
    s.peakOrcs = Math.max(
      validPeak(s.peakOrcs) ??
        6 + finiteNonNeg(s.counters.recruited),
      s.orcs.length);
    s.peakRooms = Math.min(TOTAL_CELLS, Math.max(
      validPeak(s.peakRooms) ?? 4 + built, roomCount));
    s.peakRoomLevelSum = Math.min(
      TOTAL_CELLS * ROOM_MAX_LEVEL, Math.max(
        validPeak(s.peakRoomLevelSum) ??
          4 + built + finiteNonNeg(s.counters.upgraded),
        levelSum));
  }
  if (!Array.isArray(s.equippedItemIds)) {
    // Ronda 21 (BAJA): borrar equippedItemIds dejaba solo lo
    // equipado ahora y re-equipar lo de antes re-farmeaba la
    // misión. Suelo desde counters.equipped (únicos desde
    // esta ronda) con placeholders hasta el contador,
    // acotado al total de equipo único de la tienda.
    // Residual: los placeholders no identifican qué ítems
    // fueron, así que borrar+re-equipar puede subir la
    // métrica hasta ese total único, nunca más.
    const ids = new Set<string>();
    for (const o of s.orcs) {
      for (const id of Object.values(o.equip ?? {})) {
        if (id) ids.add(id);
      }
    }
    const uniqueEquip = SHOP.filter((i) => i.kind === "equipo").length;
    const floor = Math.min(
      Math.floor(finiteNonNeg(s.counters.equipped)), uniqueEquip);
    for (let i = 0; ids.size < floor; i++)
      ids.add(`__equipped_floor_${i}`);
    s.equippedItemIds = [...ids];
  } else {
    s.equippedItemIds = [...new Set(
      s.equippedItemIds.filter(
        (id) => typeof id === "string" && id.length > 0 &&
          id.length <= 64))];
  }
  // Intenciones de quema ya entregadas (v0.206): tombstone
  // persistente SIN recorte por cantidad (solo ids string
  // acotados y sin duplicados), para no entregar dos veces
  // al recuperar aunque haya más de 500 quemas entregadas.
  if (!Array.isArray(s.appliedBurnIntentIds)) s.appliedBurnIntentIds = [];
  else
    s.appliedBurnIntentIds = [...new Set(
      s.appliedBurnIntentIds.filter(
        (id) => typeof id === "string" && id.length > 0 && id.length <= 128),
    )];
  // Diario de oro (v0.350): sanear entradas y registrar una
  // sola vez los pendientes anteriores (ganado sin acreditar
  // y gasto sin liquidar) para que dejen de verse como
  // pendientes eternos sin concepto.
  {
    const raw = Array.isArray(s.goldJournal) ? s.goldJournal : [];
    s.goldJournal = raw
      .filter((e) => e && typeof e === "object" &&
        Number.isFinite(e.at) && e.at > 0 &&
        Number.isFinite(e.amount) && e.amount !== 0 &&
        Math.abs(e.amount) <= 100_000 &&
        typeof e.concept === "string" && e.concept.length <= 40)
      .map((e, i) => ({
        id: Number.isFinite(e.id) ? Math.floor(e.id) : i + 1,
        at: e.at,
        amount: Math.round(e.amount * 10000) / 10000,
        concept: e.concept,
        ...(typeof e.detail === "string" && e.detail
          ? { detail: e.detail.slice(0, 64) } : {}),
      }))
      .slice(-GOLD_JOURNAL_MAX);
    s.goldJournalSeq = Math.max(
      Number.isFinite(s.goldJournalSeq) ? Math.floor(s.goldJournalSeq!) : 0,
      ...s.goldJournal.map((e) => e.id),
      0,
    );
    if (!s.goldJournal350) {
      // Ronda 21 (hermana): con diario ya presente la
      // migración ya corrió; borrar el flag no duplica las
      // entradas earnedBefore/spendBefore en cada carga.
      // Solo un diario vacío/ausente es pre-v0.350 de verdad.
      if (raw.length === 0) {
        const nowMs = Date.now();
        const pendingEarned = Math.max(0, s.goldPendingEarned ?? 0);
        const pendingSpend = Math.max(0,
          (s.goldPendingBurnItem ?? 0) + (s.goldPendingBurnUpgrade ?? 0));
        if (pendingEarned > 0.001)
          recordGoldJournal(s, pendingEarned, "earnedBefore", undefined, nowMs);
        if (pendingSpend > 0.001)
          recordGoldJournal(s, -pendingSpend, "spendBefore", undefined, nowMs);
      }
      s.goldJournal350 = true;
    }
  }
  // v0.288: cola de jefes de piso y estados derivados coherentes.
  {
    const queue = Array.isArray(s.pendingFloorRooms) ? s.pendingFloorRooms : [];
    const valid = queue.filter((q) => q && Number.isInteger(q.cell) && q.cell >= 0 &&
      q.cell < TOTAL_CELLS && !s.cells[q.cell] && ROOMS[q.type] &&
      (q.type as string) !== "ascensor");
    if (s.pendingFloorRoom && !valid.some((q) => q.cell === s.pendingFloorRoom!.cell) &&
        !s.cells[s.pendingFloorRoom.cell]) valid.unshift(s.pendingFloorRoom);
    const seen = new Set<number>();
    s.pendingFloorRooms = valid.filter((q) => !seen.has(q.cell) && seen.add(q.cell));
    s.pendingFloorRoom = s.pendingFloorRooms[0] ?? null;
    // v0.400 (jefe sin tiempo): en partidas de v0.399 o antes,
    // al jefe que se le acababa el tiempo se retiraba 10 min
    // (floorBossCooldownUntil > 0) y volvía a por la celda en
    // bucle, dejando caídos y la celda bloqueada para siempre
    // (captura del usuario: jefe del piso 5, 22 caídos). Si ya
    // se le acabó el tiempo una vez y no está peleando ahora,
    // libera la celda al cargar: la sala pagada se construye
    // y el piso queda abierto, sin botín.
    if (s.pendingFloorRooms.length > 0 &&
        (s.floorBossCooldownUntil ?? 0) > 0 &&
        s.incident?.floorBoss == null) {
      // Ronda 11: ya no se libera la celda solo por traer un
      // cooldown >0 (forjable: construía la sala pendiente sin
      // jefe). El jefe aparece en el tick y, si se le acaba el
      // tiempo peleando, libera la celda como en v0.400.
      s.floorBossCooldownUntil = 0;
    }
    // Ronda 17 (BAJA): sin prisión (o arruinada) el tope es
    // 0, no 2: demoler la prisión conservaba 2 prisioneros
    // vendibles/convertibles sin sala. prisonerCapacity(0)=0.
    s.prisoners = Math.max(0, Math.min(
      Math.floor(s.prisoners ?? 0),
      prisonerCapacity(roomLevelOf(s, "prision")),
    ));
    if (!s.cells.some((r) => r?.type === "laboratorio" && !r.ruined)) {
      s.labNextAt = undefined;
      s.labNextAtByCell = {};
      s.labProgressByCell = {};
    }
    if (!s.cells.some((r) => r?.type === "templo" && !r.ruined)) s.nextTempleVisitAt = undefined;
    const nowMs = Date.now();
    for (const orc of s.orcs) {
      if (orc.patrolCell != null && (orc.room === null || s.cells[orc.room]?.type !== "torre")) {
        orc.patrolCell = null; orc.patrolStartAt = null; orc.patrolArriveAt = null;
        orc.patrolLeaveAt = null; orc.patrolBackAt = null; orc.patrolSearched = false;
      }
      if (orc.templeVisitUntil != null &&
          (orc.room === null || s.cells[orc.room]?.type !== "templo")) {
        orc.templeVisitUntil = null; orc.templeVisitKind = null;
      }
      if (orc.defending && !s.incident && !orc.down && !orc.medical) {
        // v0.349: sin incidente, el vigía vuelve a su puesto
        // (antes solo se apagaba la marca y se quedaba asignado
        // a la sala defendida).
        const post = orc.guardPost ?? orc.returnRoom;
        orc.defending = false;
        orc.guardPost = null;
        if (post !== null && post !== undefined && orc.returnRoom === post) {
          orc.returnRoom = null;
        }
        const postRoom = post !== null && post !== undefined ? s.cells[post] : null;
        if (post !== null && post !== undefined && postRoom &&
            !postRoom.ruined && postRoom.type === "torre" && orc.room !== post) {
          orc.room = post;
          orc.arrivesAt = null;
        }
      }
      if (orc.meleePost != null && !s.incident && !orc.down && !orc.medical) {
        // v0.483: sin JEFE, el cuerpo a cuerpo vuelve a su puesto.
        const post = orc.meleePost;
        orc.meleePost = null;
        const postRoom = s.cells[post];
        if (postRoom && !postRoom.ruined && orc.room !== post &&
            roomStaff(s, post).filter((o) => o.id !== orc.id).length <
              roomWorkerCap(postRoom.type)) {
          orc.room = post;
          orc.arrivesAt = null;
        }
      }
      if (orc.caringUntil != null && orc.caringUntil <= nowMs && !s.nurseryBaby) {
        orc.caringUntil = null;
      }
      if (orc.pregnantUntil != null && orc.pregnantUntil <= nowMs && !s.nurseryBaby) {
        orc.pregnantUntil = null;
      }
    }
    if (s.romance && s.romance.stageEndsAt < nowMs - 60 * 60_000) s.romance = null;
    if (typeof s.ggoldBalance === "number" && Number.isFinite(s.ggoldBalance)) {
      // No se inventa saldo: el Banco manda y el jugable lo copia.
      s.resources.oro = Math.max(0, s.ggoldBalance);
    }
  }
  // El nivel de jugador nunca baja: el suelo se actualiza al
  // máximo alcanzado cada vez que se toca el estado.
  refreshLevelFloor(s);
  ensuredStates.add(s);
  return s;
}

/** Vía rápida de ensureState para derived() (v0.312): si este
 *  objeto ya se normalizó, solo se sincroniza lo que puede
 *  cambiar entre ticks sin pasar por tick/acción (saldo del
 *  Banco espejado y suelo de nivel). Todo lo demás lo deja
 *  coherente el ensureState completo del fin del tick. */
function ensureStateCached(s: GameState): void {
  if (!ensuredStates.has(s)) {
    ensureState(s);
    return;
  }
  if (typeof s.ggoldBalance === "number" && Number.isFinite(s.ggoldBalance)) {
    s.resources.oro = Math.max(0, s.ggoldBalance);
  }
  // Ronda 19: un boost/clave horaria forjado en memoria no
  // espera al ensureState completo del fin del tick.
  sanitizeClockFields(s, Date.now());
  refreshLevelFloor(s);
}

/**
 * Puntos de progreso del refugio: salas (2 c/u), niveles de sala
 * (1 c/u), reclutas (2 c/u), enemigos derrotados (1 c/u) y
 * objetivos reclamados (3 c/u). La partida inicial ya suma 12
 * (4 salas de nivel 1). */
export function playerPoints(s: GameState): number {
  // v0.206: puntos por PICOS, no por acciones repetibles.
  // Antes aceptar+desterrar sumaba 2 puntos por ciclo sin
  // límite (counters.recruited nunca bajaba) y demoler+
  // reconstruir retenía el nivel vía levelFloor. Ahora:
  // salas y niveles cuentan su pico simultáneo y los reclutas
  // cuentan el pico de población sobre los 6 iniciales.
  let roomCount = 0;
  let levelSum = 0;
  for (const r of s.cells) {
    if (!r) continue;
    roomCount++;
    levelSum += r.level;
  }
  // Ronda 21: omisiones/corrupción no dan NaN ni rompen la
  // carga (objectivesClaimed/picos/contadores ausentes).
  const peakRooms = Math.max(finiteNonNeg(s.peakRooms), roomCount);
  const peakLevels = Math.max(
    finiteNonNeg(s.peakRoomLevelSum), levelSum);
  const peakOrcs = typeof s.peakOrcs === "number" &&
    Number.isFinite(s.peakOrcs) ? s.peakOrcs : s.orcs.length;
  const peakRecruits = Math.max(0, peakOrcs - 6);
  return (
    peakRooms * 2 +
    peakLevels +
    peakRecruits * 2 +
    finiteNonNeg(s.counters.incidentsWon) +
    (Array.isArray(s.objectivesClaimed)
      ? s.objectivesClaimed.length : 0) * 3
  );
}

/** Fórmula vieja (hasta 2026-12-20): 10 puntos planos por nivel,
 *  se subía demasiado rápido (nivel 4 con 8 salas recién hechas).
 *  Solo se usa para conservar el nivel de las partidas guardadas. */
function legacyPlayerLevel(s: GameState): number {
  return 1 + Math.floor(Math.max(0, playerPoints(s) - 12) / 10);
}

/** Curva de nivel v0.337 (2026-12-23, orden del usuario «no se
 *  sube de nivel tan rápido»): cada tramo cuesta ×5 que en la
 *  curva v0.183. Llegar al nivel L cuesta 5 × (12 + (L−2)) =
 *  50 + 5L puntos sobre el anterior (L2: +60, L10: +100,
 *  L15: +125, L28: +190). Acumulados desde la base de 12:
 *  L2 = 72, L10 = 732, L15 = 1307, L28 = 3387.
 *  Nadie baja de nivel: las partidas anteriores migran una vez
 *  con un crédito de puntos (levelPointsCredit) que las deja
 *  en su nivel ya alcanzado y con su progreso dentro del nivel
 *  escalado ×5, así el siguiente nivel cuesta ×5 lo que
 *  faltaba y no hay que repagar los niveles ya subidos. */
export const LEVEL_POINTS_BASE = 12;
export const LEVEL_XP_MULT = 5;

/** Puntos (XP) del tramo para llegar al nivel `level` (≥2). */
export function levelStepRequired(level: number): number {
  if (level <= 1) return 0;
  return LEVEL_XP_MULT * (12 + (level - 2));
}

export function levelPointsRequired(level: number): number {
  // v0.593: forma cerrada; un save envenenado ya no hace
  // bucle cuadrático. Suma l=2..L de MULT*(12+l-2).
  const L = Math.min(10000, Math.max(1, Math.floor(level) || 1));
  if (L <= 1) return LEVEL_POINTS_BASE;
  const n = L - 1;
  return LEVEL_POINTS_BASE +
    LEVEL_XP_MULT * (12 * n + (n * (n - 1)) / 2);
}

/** Curva anterior a v0.337, solo para migrar partidas guardadas. */
function levelPointsRequiredPre337(level: number): number {
  const L = Math.min(10000, Math.max(1, Math.floor(level) || 1));
  if (L <= 1) return LEVEL_POINTS_BASE;
  const n = L - 1;
  return LEVEL_POINTS_BASE + 12 * n + (n * (n - 1)) / 2;
}

/** Puntos efectivos de nivel: los ganados jugando más el
 *  crédito de migración v0.337 (0 en partidas nuevas). */
export function effectivePlayerPoints(s: GameState): number {
  const credit = typeof s.levelPointsCredit === "number" &&
    Number.isFinite(s.levelPointsCredit)
    ? Math.max(0, s.levelPointsCredit) : 0;
  return playerPoints(s) + credit;
}

/** Migración única a la curva v0.337: conserva el nivel ya
 *  alcanzado (levelFloor o el que daban los puntos con la curva
 *  anterior) y el progreso dentro de ese nivel escalado ×5. */
function migrateLevelCurve337(s: GameState): void {
  // Ronda 21 (hermana): borrar levelCurve337 con evidencia
  // posterior (orcXpCurve338/goldJournal350/diario) no
  // re-migra ni re-otorga el crédito: ensureState ya marca
  // el flag, y esta guarda cubre playerLevel sin ensure.
  if (!s.levelCurve337 && (s.orcXpCurve338 || s.goldJournal350 ||
      (Array.isArray(s.goldJournal) && s.goldJournal.length > 0)))
    s.levelCurve337 = true;
  if (s.levelCurve337) {
    if (typeof s.levelPointsCredit !== "number" ||
        !Number.isFinite(s.levelPointsCredit) ||
        s.levelPointsCredit < 0)
      s.levelPointsCredit = 0;
    return;
  }
  const points = playerPoints(s);
  let level = 1;
  while (level < 1000 &&
      points >= levelPointsRequiredPre337(level + 1)) level++;
  const floorOk = typeof s.levelFloor === "number" &&
    Number.isFinite(s.levelFloor);
  if (!floorOk)
    level = Math.max(level, legacyPlayerLevel(s));
  level = Math.max(level, floorOk ? Math.floor(s.levelFloor!) : 1, 1);
  const oldStep = 12 + (level + 1 - 2);
  const progressOld = Math.max(0, Math.min(oldStep,
    points - levelPointsRequiredPre337(level)));
  const target = levelPointsRequired(level) +
    LEVEL_XP_MULT * progressOld;
  s.levelPointsCredit = Math.max(0, target - points);
  s.levelFloor = level;
  s.levelCurve337 = true;
}

/** Nivel que dan los puntos actuales, sin suelo. */
function pointsLevel(s: GameState): number {
  const points = effectivePlayerPoints(s);
  let level = 1;
  while (level < 1000 &&
      points >= levelPointsRequired(level + 1)) level++;
  return level;
}

/** Persiste el máximo nivel alcanzado: demoler salas o perder
 *  puntos ya no baja el nivel del jugador (auditoría 2026-12-21;
 *  antes levelFloor solo se fijaba al migrar la curva). */
export function refreshLevelFloor(s: GameState): number {
  migrateLevelCurve337(s);
  const floor = typeof s.levelFloor === "number" &&
    Number.isFinite(s.levelFloor) ? Math.max(1, s.levelFloor) : 1;
  const level = Math.max(pointsLevel(s), floor);
  s.levelFloor = level;
  return level;
}

/** Nivel del jugador/refugio con la curva creciente. Nunca baja
 *  del nivel ya alcanzado (levelFloor, actualizado al subir). */
export function playerLevel(s: GameState): number {
  return refreshLevelFloor(s);
}

/** Progreso de nivel del jugador para el perfil (v0.257):
 *  XP (puntos de progreso) dentro del nivel actual, XP que
 *  pide el tramo hasta el siguiente y XP que falta. Con
 *  levelFloor por encima de los puntos (partida restaurada)
 *  el tramo se muestra desde 0 y falta lo que reste hasta
 *  el umbral del siguiente nivel. */
export function playerLevelProgress(s: GameState): {
  level: number; points: number; current: number;
  needed: number; missing: number; pct: number;
} {
  const level = playerLevel(s);
  const points = effectivePlayerPoints(s);
  const floor = levelPointsRequired(level);
  const next = levelPointsRequired(level + 1);
  const needed = Math.max(1, next - floor);
  const current = Math.max(0, Math.min(needed, points - floor));
  const missing = Math.max(0, next - points);
  return {
    level, points, current, needed, missing,
    pct: Math.max(0, Math.min(100, (current / needed) * 100)),
  };
}

/** Salas comprometidas (ronda 17, MEDIA): construidas +
 *  excavándose (digs) + pendientes de jefe de piso
 *  (pendingFloorRooms y su espejo pendingFloorRoom, una vez
 *  por celda y sin contar celdas ya construidas/excavándose).
 *  El coste creciente y el nivel de excavación cuentan esto:
 *  antes solo contaban las construidas, así que excavar N
 *  salas en paralelo pagaba N veces el coste de la siguiente
 *  (y pedía el mismo nivel) en vez de escalar sala a sala. */
export function committedRoomCount(s: GameState): number {
  const cells = new Set<number>();
  s.cells.forEach((r, i) => { if (r) cells.add(i); });
  for (const d of s.digs ?? []) {
    if (d && Number.isInteger(d.cell)) cells.add(d.cell);
  }
  for (const q of [...(s.pendingFloorRooms ?? []),
    ...(s.pendingFloorRoom ? [s.pendingFloorRoom] : [])]) {
    if (q && Number.isInteger(q.cell)) cells.add(q.cell);
  }
  return cells.size;
}

/** Nivel de usuario requerido para excavar la SIGUIENTE sala.
 *  Con la curva nueva el requisito crece cada 3 salas para no
 *  bloquear la excavación (antes subía en cada sala y la 21ª
 *  pedía nivel 16): hasta 6 salas nivel 1, 7ª–9ª nivel 2,
 *  10ª–12ª nivel 3, 13ª–15ª nivel 4, 16ª–18ª nivel 5 y
 *  19ª–21ª nivel 6. El coste en oro sigue siendo la puerta
 *  principal; el nivel solo marca el ritmo. */
export function digRequiredLevel(s: GameState): number {
  // Ronda 17: la siguiente es tras las comprometidas
  // (construidas + digs + pendientes), no solo construidas.
  const next = committedRoomCount(s) + 1;
  if (next <= 6) return 1;
  // v0.288: una sala cada 6 por nivel; la 210 pide nivel 35.
  return 1 + Math.ceil((next - 6) / 6);
}

/** Tiempo (ms) que tarda un orco en caminar de una celda a otra y
 *  ENTRAR en la sala destino, a la velocidad de la animación del
 *  lienzo (0,95 celdas/s en horizontal, 0,8 s por fila en la
 *  escalera de la derecha). Sin sala de origen entra desde la
 *  izquierda de la fila destino. */
export function travelMs(fromCell: number | null, toCell: number): number {
  return travelMsRaw(fromCell, toCell);
}
function travelMsRaw(fromCell: number | null, toCell: number): number {
  const toCol = toCell % GRID_COLS;
  const toRow = Math.floor(toCell / GRID_COLS);
  const post = 0.4; // puesto medio dentro de la celda
  const speedCells = 0.95; // celdas por segundo
  if (fromCell === null) {
    return Math.round(((toCol + post) / speedCells) * 1000);
  }
  if (fromCell === toCell) return 0;
  // v0.483: sala pegada (al lado o justo encima/debajo en
  // cualquiera de las dos vistas) = paso directo corto, sin
  // recorrer toda la escalera de la derecha.
  if (cellsAdjacent(fromCell, toCell)) return 850;
  const fromCol = fromCell % GRID_COLS;
  const fromRow = Math.floor(fromCell / GRID_COLS);
  if (fromRow === toRow) {
    return Math.round((Math.abs(toCol - fromCol) / speedCells) * 1000);
  }
  const toShaft = GRID_COLS - (fromCol + post);
  const fromShaft = GRID_COLS - (toCol + post);
  const vertical = Math.abs(toRow - fromRow) * 0.8;
  return Math.round(((toShaft + fromShaft) / speedCells + vertical) * 1000);
}

/** ¿Está el orco bloqueado en una sesión de entrenamiento/estudio? */
export function orcLocked(orc: Orc, now: number): boolean {
  return orc.trainEndsAt != null && orc.trainEndsAt > now;
}

/** Ítem de equipo válido EN ESE slot: existe en la tienda,
 *  es equipo y su stat es la del slot. Un id desconocido o
 *  puesto en el slot incorrecto no da bono ni se materializa
 *  al desequipar/desterrar (defensa ante partidas editadas). */
export function validEquippedItem(
  stat: string, itemId: string | null | undefined,
): ShopItem | undefined {
  if (!itemId) return undefined;
  const item = SHOP.find((i) => i.id === itemId);
  return item && item.kind === "equipo" && item.stat === stat
    ? item : undefined;
}

export function effectiveStat(orc: Orc, stat: Stat): number {
  const item = validEquippedItem(stat, orc.equip?.[stat]);
  if (!item) return orc.stats[stat];
  return orc.stats[stat] + (item.bonus ?? 2);
}

/** Felicidad objetivo extra por el equipo puesto (tambor de guerra). */
export function equipHappinessBonus(orc: Orc): number {
  return Object.entries(orc.equip ?? {}).reduce((acc, [stat, itemId]) => {
    const item = validEquippedItem(stat, itemId);
    return acc + (item?.happinessBonus ?? 0);
  }, 0);
}

/** Eficiencia: +2% de producción por punto en cualquier sala. */
export function efficiencyFactor(orc: Orc): number {
  return 1 + 0.02 * effectiveStat(orc, "EFI");
}

// ------------------------------------------------ velocidad, cansancio,
// breaks y charlas (orden del usuario 2026-12-21)
//
// Cada orco trabaja a su velocidad según su habilidad de la sala,
// su nivel de vida y su cansancio: un orco cansado y con poca
// vida trabaja menos (produce menos) y más lento (su ciclo de
// trabajo tarda más). Números exactos:
//   factor habilidad = 0,5 + 0,05 x habilidad efectiva (como
//     siempre: habilidad 5 = 0,75, habilidad 9 = 0,95)
//   factor vida = 0,55 + 0,45 x (vida/vida máxima)
//     (100% = 1,00 · 70% = 0,87 · 50% = 0,78 · 20% = 0,64)
//   factor cansancio = 1 - 0,35 x (cansancio/100)
//     (0 = 1,00 · 50 = 0,83 · 100 = 0,65)
//   producción del orco = base x 1,4^(nivel-1) x habilidad x
//     Eficiencia x vida x cansancio. Fresco y sano = como antes.
// El cansancio (0-100) sube trabajando (+0,35/min: a las 2 h va
// por ~42) y baja descansando: dormitorio
// -2,0/min, break -2,5/min, sin sala -0,6/min, paciente
// -1,0/min. Al llegar a su umbral (48-68 según el orco, -8 si
// está muy infeliz; v0.551: antes 80-94 a +0,22/min eran más
// de 6 h sin break y la sala de estar y la taberna salían
// SIN USO en el log) el orco se toma un BREAK solo: deja de
// producir, recupera cansancio hasta ~25 y felicidad
// (+0,6/min y objetivo +10) durante 8-25 min. El jugador puede
// tocarlo para mandarlo a trabajar otra vez, pero eso le baja
// la felicidad 8 puntos y no se tomará otro break en 30 min
// (seguirá trabajando cansado, a su velocidad reducida).
// Las charlas: cada 20-45 s, si hay una sala con 2+ orcos
// presentes, dos conversan (burbujas cortas): +3 de felicidad
// a cada uno y +5 de felicidad objetivo durante 10 min.
/** Cansancio que suma por minuto trabajando (sala de producción
 *  o servicio, presente y con energía). */
export const FATIGUE_GAIN_PER_MIN = 0.35;
/** Cansancio por minuto entrenando (esfuerzo físico) y
 *  estudiando (esfuerzo mental, menor). */
export const FATIGUE_TRAIN_PER_MIN = 0.35;
export const FATIGUE_STUDY_PER_MIN = 0.15;
/** Recuperación de cansancio por minuto según dónde descanse. */
export const FATIGUE_RECOVER = {
  dormitorio: 2.0,
  break: 2.5,
  sinSala: 0.6,
  paciente: 1.0,
} as const;
/** Felicidad que pierde un orco si lo mandas a trabajar en
 *  mitad de su break, y minutos sin poder tomarse otro. */
export const WAKE_HAPPINESS_PENALTY = 8;
export const WAKE_COOLDOWN_MIN = 30;
/** Charlas: intervalo entre conversaciones, felicidad directa
 *  y bono de objetivo temporal. */
export const CHAT_INTERVAL_MIN_SEC = 20;
export const CHAT_INTERVAL_MAX_SEC = 45;
export const CHAT_HAPPINESS = 3;
export const CHAT_TARGET_BONUS = 5;
export const CHAT_TARGET_MIN = 10;
/** Número de frases del repertorio (i18n CHAT_PHRASES). */
export const CHAT_PHRASE_COUNT = 16;

/** Factor de vida: 0,55 + 0,45 x fracción de vida. */
export function healthFactor(orc: Orc): number {
  const frac = orc.maxHealth > 0
    ? Math.max(0, Math.min(1, orc.health / orc.maxHealth))
    : 1;
  return 0.55 + 0.45 * frac;
}

/** Factor de cansancio: 1 - 0,35 x (cansancio/100). */
export function fatigueFactor(orc: Orc): number {
  const fatigue = Math.max(0, Math.min(100, orc.fatigue ?? 0));
  return 1 - 0.35 * (fatigue / 100);
}

/**
 * Velocidad de trabajo del orco en una sala, relativa a un orco
 * de habilidad 5 fresco y sano (= 1,00). Habilidad 9 fresco:
 * x1,27. Habilidad 5 al 50% de vida y cansancio 50: x0,64.
 * Habilidad 2 al 20% de vida y cansancio 100: x0,33 (su ciclo
 * tarda el triple). Es el factor que multiplica su producción
 * y divide la duración de su ciclo de trabajo.
 */
export function workSpeedFactor(orc: Orc, stat: Stat): number {
  const skill = 0.5 + 0.05 * effectiveStat(orc, stat);
  return (skill / 0.75) * efficiencyFactor(orc) *
    healthFactor(orc) * fatigueFactor(orc);
}

/** Duración base (segundos) del ciclo de trabajo de cada sala
 *  para un orco a velocidad x1,00. La barra de progreso del
 *  orco avanza 1 ciclo en base/velocidad segundos. */
export const WORK_CYCLE_SEC: Record<RoomType, number> = {
  cocina: 60, destileria: 60, generador: 45, granja: 75,
  forja: 90, taller: 90, mina: 60, radio: 120,
  enfermeria: 60, hospital: 55, dormitorio: 120, entrenamiento: 60,
  biblioteca: 60, almacen: 60, fundicion: 120, estar: 90,
  torre: 120, armeria: 110, invernadero: 100, laboratorio: 130,
  tesoreria: 140, guarderia: 120, templo: 130, prision: 110,
  cerveceria: 100, clanes: 120, expedicion: 110, mercado: 100,
  mayordomo: 90,
};

/** Segundos que tarda este orco en completar un ciclo en esta
 *  sala con su velocidad actual (habilidad/vida/cansancio). */
export function workCycleSec(orc: Orc, roomType: RoomType): number {
  const stat = ROOMS[roomType].stat ?? "AGI";
  const speed = Math.max(0.05, workSpeedFactor(orc, stat));
  return WORK_CYCLE_SEC[roomType] / speed;
}

/** Umbral de cansancio al que este orco se toma un break solo
 *  (48-68 según el orco, escalonado para que no salgan todos a
 *  la vez; -8 si su felicidad es muy baja). v0.551. */
export function breakThreshold(orc: Orc): number {
  const base = 48 + ((orc.id * 7) % 21);
  return orc.happiness < 35 ? base - 8 : base;
}

/** ¿Está el orco de break ahora mismo? */
export function orcOnBreak(orc: Orc): boolean {
  return orc.onBreak === true && !orc.down && !orc.medical;
}

/** XP para subir del nivel `level` al siguiente: v0.338
 *  (2026-12-23, orden del usuario «aumenta que pida más XP por
 *  nivel») cuesta ×3 que en v0.183: 120·nivel^1,2 (antes
 *  40·nivel^1,2). Trabajando se ganan 5 XP/min (300/h) y
 *  entrenando/estudiando 0,5/min. Horas acumuladas trabajando
 *  (ver tests/engine-0.338.test.ts): nivel 6 ≈ 7,7 h, nivel 10
 *  ≈ 25,7 h, nivel 20 ≈ 125 h, nivel 50 ≈ 972 h. Los niveles
 *  ya ganados no bajan: ensureState escala la XP parcial
 *  guardada ×3 una sola vez (orcXpCurve338) para conservar la
 *  proporción de progreso dentro del nivel. */
export const ORC_XP_MULT = 3;
export function xpForLevel(level: number): number {
  return Math.round(40 * ORC_XP_MULT * Math.pow(level, 1.2));
}

export interface Derived {
  cap: number;
  storage: Record<"comida" | "agua" | "energia" | "minerales", number>;
  roomsBuilt: number;
  workersByCell: Map<number, Orc[]>;
  prod: Record<Resource, number>; // por minuto
  net: Record<Resource, number>; // por minuto (producción - consumo)
  energyUse: number;
  waterUse: number;
  mineralUse: number;
  /** Hierro/min que consume la Fundición como insumo. */
  ironUse: number;
  /** Oro/min que consumen las salas nivel 5 con orcos presentes
   *  (forja/taller/radio/enfermería). Si no hay oro, esas salas
   *  rinden a la mitad (bloqueo "sin_oro"). */
  goldUpkeep: number;
  /** Oro/min del Mayordomo activo (v0.470): 1/día prorrateado,
   *  ya incluido en goldUpkeep. 0 si pausado, sin personal,
   *  sin energía o sin oro. */
  butlerGoldUpkeep: number;
  roomBlocks: Map<number, RoomBlock>;
  powered: Set<number>;
  happinessAvg: number;
  /** Sin energía almacenada y generación insuficiente para
   *  todo: v0.206 degrada POR PRIORIDAD (esenciales primero)
   *  en vez de apagar todo en cascada. starved=true significa
   *  que alguna sala no esencial quedó sin energía; las
   *  esenciales (cocina, destilería, enfermería, dormitorio,
   *  granja) siguen con el presupuesto del generador. */
  starved: boolean;
  /** Consumo total si todo estuviera encendido (para HUD). */
  energyUseTotal: number;
  /** Salas bajo ataque ahora mismo (objetivo y, si es JEFE NV3,
   *  las vecinas): no producen mientras dure el combate. */
  attacked: Set<number>;
  /** Producción efectiva/min por sala (v0.312): el lienzo la
   *  lee de aquí en vez de recalcular roomStatus por fotograma. */
  roomProd: Map<number, number>;
}

/** Todos los orcos asignados a la sala, incluidos caídos,
 *  pacientes y los que aún caminan hacia ella (cupo y dibujo). */
export function roomOrcs(s: GameState, cell: number): Orc[] {
  return s.orcs.filter((o) => o.room === cell);
}

/** Trabajadores de la sala: asignados que no están caídos ni son
 *  pacientes. Un caído no cuenta como trabajador y un paciente
 *  no cura a otros: solo ocupa camilla. */
export function roomWorkers(s: GameState, cell: number): Orc[] {
  return s.orcs.filter((o) => o.room === cell && !o.down && !o.medical && !orcSleeping(o) && !orcMothering(o) &&
    o.rescueTargetId == null && o.nurseHomeCell == null);
}
/** Personal asignado a la sala (v0.384): trabajadores sin
 *  contar visitas al templo, clientes de break ni pacientes.
 *  Es quien ocupa el cupo de la sala (roomWorkerCap).
 *  v0.583: los defensores (vigías y refuerzos del Mayordomo)
 *  NO ocupan cupo de trabajador. Antes sí: en salas de cupo
 *  1-2 (Tesorería, Templo, Taberna…) el recorte de cupo de
 *  ensureState —que corre al final de cada tick— expulsaba
 *  a los defensores recién enviados («ahora solo caben 1
 *  trabajador»), dejándolos sin sala con defending=true, y
 *  ni los vigías ni el Mayordomo volvían a enviar a nadie:
 *  la sala quedaba SIN ORCOS recibiendo daño con la tribu
 *  disponible mirando. */
export function roomStaff(s: GameState, cell: number): Orc[] {
  return roomWorkers(s, cell).filter((o) =>
    !orcOnBreak(o) && o.templeVisitUntil == null &&
    !o.defending && o.meleePost == null);
}

/** ¿Ya entró físicamente a su sala? Mientras camina por pasillos
 *  y escaleras no produce, no defiende y no gana XP. */
export function orcArrived(orc: Orc, now: number = Date.now()): boolean {
  return (orc.arrivesAt ?? 0) <= now;
}

/** Salas que el enemigo está atacando AHORA (fase de combate, no
 *  mientras camina hacia la sala): la objetivo y, si es un JEFE
 *  NV3, también las vecinas que alcanza su área. Esas salas no
 *  producen: sus orcos están luchando. */
export function attackedCells(s: GameState): Set<number> {
  const out = new Set<number>();
  const inc = s.incident;
  if (!inc || inc.phase === "arriving") return out;
  // v0.483: el JEFE ataca un conjunto fijo de salas y se
  // mueve entre ellas; el área no se desplaza con él.
  for (const cell of incidentCells(s, inc)) out.add(cell);
  return out;
}

export function roomUnderAttack(s: GameState, cell: number): boolean {
  const inc = s.incident;
  if (!inc || inc.phase === "arriving") return false;
  if (cell === inc.cell) return true;
  if (enemyLevelOf(inc) !== 3) return false;
  if (Array.isArray(inc.cells) && inc.cells.length > 1)
    return inc.cells.includes(cell);
  const col = inc.cell % GRID_COLS;
  const row = Math.floor(inc.cell / GRID_COLS);
  return (col > 0 && cell === inc.cell - 1) ||
    (col < GRID_COLS - 1 && cell === inc.cell + 1) ||
    (row > 0 && cell === inc.cell - GRID_COLS) ||
    (row < GRID_ROWS - 1 && cell === inc.cell + GRID_COLS);
}

/** Vida/min que recupera un paciente en camilla en esta
 *  enfermería (0 si no es enfermería, está arruinada o bajo
 *  ataque: los médicos están luchando, no curando). */
export function infirmaryHealPerMin(
  s: GameState, cell: number, now: number = Date.now(),
): number {
  const room = s.cells[cell];
  if (!room || room.type !== "enfermeria" || room.ruined) return 0;
  if (roomUnderAttack(s, cell)) return 0;
  const medics = roomWorkers(s, cell).filter(
    (o) => orcArrived(o, now) && !orcOnBreak(o),
  );
  // Enfermeros/as del hospital atendiendo aquí (v0.384):
  // curan más que un médico de enfermería.
  const nurses = s.orcs.filter((o) =>
    o.room === cell && o.nurseHomeCell != null && !o.down &&
    !orcOnBreak(o) && orcArrived(o, now));
  // v0.581: sin personal presente la enfermería no cura; la
  // base por nivel solo suma cuando hay quien atienda.
  if (medics.length === 0 && nurses.length === 0) return 0;
  // Enfermería nivel 5 sin oro: cura a la mitad (mantenimiento).
  const goldFactor =
    goldUpkeepPerMin(room) > 0 && s.resources.oro <= 0.01 ? 0.5 : 1;
  return goldFactor * (infirmaryHealBase(room.level) + medics.reduce(
    (acc, o) => acc + (0.5 + 0.05 * effectiveStat(o, "CAR")) *
      efficiencyFactor(o) * healthFactor(o) * fatigueFactor(o) * 2,
    0,
  ) + nurses.reduce(
    (acc, o) => acc + (0.5 + 0.05 * effectiveStat(o, "CAR") +
      0.03 * effectiveStat(o, "INT")) *
      efficiencyFactor(o) * healthFactor(o) * fatigueFactor(o) * 3,
    0,
  ));
}

/** Base de curación del hospital por nivel (v0.384): mucho
 *  más rápida que la enfermería (nv1 14 frente a 6). */
export function hospitalHealBase(level: number): number {
  return 10 + 4 * Math.max(1, Math.min(5, level));
}
/** Máximo de caídos/pacientes por hospital (v0.384). */
export const HOSPITAL_MAX_PATIENTS = 3;
/** Pacientes de un hospital (v0.443): en camilla, caídos en
 *  él, heridos DE CAMINO a él y caídos con rescate ya
 *  asignado. Antes los de camino y los rescates asignados no
 *  contaban: varios heridos salían a la vez hacia un hospital
 *  con sitio para 3 y acababan 5/3 pacientes. */
export function hospitalPatientCount(s: GameState, cell: number): number {
  return s.orcs.filter((o) =>
    (o.room === cell &&
      (o.medical === "recovering" || o.medical === "toInfirmary" ||
        o.down)) ||
    (o.rescuedById != null && o.room === cell) ||
    s.orcs.some((r) => r.rescueTargetId === o.id &&
      r.rescueHospitalCell === cell)).length;
}
/** Vida/min que recupera un paciente en este hospital:
 *  base por nivel + personal presente. Sin comida, agua o
 *  minerales cura a menos de la mitad: consume más recursos
 *  que la enfermería (ver derived). */
export function hospitalHealPerMin(
  s: GameState, cell: number, now: number = Date.now(),
): number {
  const room = s.cells[cell];
  if (!room || room.type !== "hospital" || room.ruined) return 0;
  if (roomUnderAttack(s, cell)) return 0;
  const staff = roomWorkers(s, cell).filter(
    (o) => orcArrived(o, now) && !orcOnBreak(o),
  );
  // v0.581: sin personal presente el hospital no cura; la
  // base por nivel solo suma cuando hay quien atienda.
  if (staff.length === 0) return 0;
  const goldFactor =
    goldUpkeepPerMin(room) > 0 && s.resources.oro <= 0.01 ? 0.5 : 1;
  const supplyFactor =
    s.resources.comida <= 0.01 || s.resources.agua <= 0.01 ||
    s.resources.minerales <= 0.01 ? 0.4 : 1;
  return goldFactor * supplyFactor * (hospitalHealBase(room.level) +
    staff.reduce(
      (acc, o) => acc + (0.5 + 0.05 * effectiveStat(o, "INT") +
        0.03 * effectiveStat(o, "CAR")) *
        efficiencyFactor(o) * healthFactor(o) * fatigueFactor(o) * 3,
      0,
    ));
}
/** Tasa de curación de un paciente según su sala (hospital o
 *  enfermería); 0 si no está en ninguna. */
export function patientHealPerMin(
  s: GameState, cell: number, now: number = Date.now(),
): number {
  const room = s.cells[cell];
  if (!room) return 0;
  if (room.type === "hospital") return hospitalHealPerMin(s, cell, now);
  if (room.type === "enfermeria") return infirmaryHealPerMin(s, cell, now);
  return 0;
}

/** Vida/min que se cura a sí mismo un médico presente en la
 *  enfermería (más despacio que un paciente en camilla). */
export function medicSelfHealPerMin(orc: Orc): number {
  return 3 * (0.5 + 0.05 * effectiveStat(orc, "CAR")) *
    efficiencyFactor(orc) * healthFactor(orc) * fatigueFactor(orc);
}

/**
 * Segundos estimados para que un orco en la enfermería llegue
 * a la fracción de vida pedida (1 = 100%) a la tasa de curación
 * REAL de ahora: paciente en camilla = tasa de la sala (base
 * por nivel + médicos presentes); médico = su autocuración.
 * 0 si ya está ahí; Infinity si ahora no se cura (sin energía,
 * bajo ataque, de break o caminando hacia la enfermería).
 */
export function healEtaSec(
  s: GameState, orc: Orc, targetFrac: number, now: number = Date.now(),
): number {
  const target = orc.maxHealth * Math.max(0, Math.min(1, targetFrac));
  if (orc.health >= target) return 0;
  if (orc.down || orc.room === null || !orcArrived(orc, now)) return Infinity;
  const room = s.cells[orc.room];
  if (!room || (room.type !== "enfermeria" && room.type !== "hospital") ||
      room.ruined) return Infinity;
  if (roomUnderAttack(s, orc.room)) return Infinity;
  const d = derived(s, now);
  if (!d.powered.has(orc.room)) return Infinity;
  const rate = orc.medical === "recovering"
    ? patientHealPerMin(s, orc.room, now)
    : orc.medical
      ? 0
      : orcOnBreak(orc)
        ? 0
        : medicSelfHealPerMin(orc);
  if (rate <= 0) return Infinity;
  return ((target - orc.health) / rate) * 60;
}

/** Producción/min de una sala si tuviera energía (0 si no
 *  produce). Solo cuentan los orcos que YA LLEGARON a su puesto:
 *  mientras caminan hacia la sala aportan 0 (orden del usuario
 *  2026-12-21). Y una sala bajo ataque no produce nada: sus
 *  orcos están luchando, no trabajando. */
/** Trabajadores que producen de verdad (ronda 11): visita al
 *  templo, defensa y cuerpo a cuerpo no producen en la sala
 *  donde estén (la atacada ya produce 0) y nunca cuentan más
 *  que el cupo de la sala, aunque un save forjado meta más
 *  orcos con esos flags para saltarse roomStaff. */
export function productionWorkers(
  present: Orc[], type: RoomType,
): Orc[] {
  return present
    .filter((o) => o.templeVisitUntil == null && !o.defending &&
      o.meleePost == null)
    .slice(0, roomWorkerCap(type));
}

export function roomProduction(
  s: GameState, cell: number, now: number = Date.now(),
  // v0.312: trabajadores presentes precalculados por derived()
  // (una pasada por la tribu, no un filter de 68 orcos por sala).
  presentWorkers?: Orc[],
): number {
  const room = s.cells[cell];
  if (!room || room.ruined) return 0;
  const def = ROOMS[room.type];
  if (!def.prod || !def.stat) return 0;
  if (roomUnderAttack(s, cell)) return 0;
  const present = productionWorkers(
    presentWorkers ??
      roomWorkers(s, cell).filter(
        (o) => orcArrived(o, now) && !orcOnBreak(o),
      ),
    room.type,
  );
  const workers = room.type === "fundicion"
    ? present.filter((o) => fundicionOrcCheck(o).ok)
    : present;
  const sum = workers.reduce(
    (acc, o) =>
      acc + (0.5 + 0.05 * effectiveStat(o, def.stat as Stat)) *
        efficiencyFactor(o) * healthFactor(o) * fatigueFactor(o) * sleepFactor(o),
    0,
  );
  // Corazón de la montaña (mejora tardía): +10% por compra.
  const corazon = 1 + 0.1 * Math.min(3, s.upgrades?.["corazon_montana"] ?? 0);
  // Pisos profundos: la mina extrae minerales mejores
  // cuanto más abajo esté (+75% por piso, v0.255).
  const depth = room.type === "mina" ? depthMineralMult(cell) : 1;
  const lab = room.type !== "fundicion" && (s.labBoostUntil ?? 0) > now ? 1.2 : 1;
  return def.base * PROD_MULT * Math.pow(UPGRADE_PROD_MULT, room.level - 1) * sum * corazon * depth * lab;
}

/** Agua/min por trabajador de una cocina: nv1-2 no consume; nv3
 *  0,5, nv4 1,0, nv5 1,5. Sin agua produce a la mitad. */
export function cocinaWaterPerWorker(level: number): number {
  return level >= 3 ? 0.5 * (level - 2) : 0;
}
/** Minerales/min por trabajador de la forja según su nivel:
 *  nv1 0,4 · nv2 0,6 · nv3 0,8 · nv4 1,0 · nv5 1,2.
 *  El consumo total es por trabajador x orcos asignados. */
export function forjaMineralPerWorker(level: number): number {
  return Math.round((0.4 + 0.2 * (Math.max(1, Math.min(5, level)) - 1)) * 10) / 10;
}

export function hasMine(s: GameState): boolean {
  return s.cells.some((r) => r?.type === "mina" && !r.ruined);
}

export type RoomBlock =
  | "sin_mina" | "sin_minerales" | "sin_hierro" | "sin_agua" | "sin_oro"
  | "tope_diario" | "arruinada" | "bajo_ataque" | null;
export interface RoomStatus {
  /** Producción efectiva/min (cocina sin agua: mitad; forja
   *  bloqueada: 0). No descuenta la falta de energía. */
  prod: number;
  gross: number;
  waterUse: number;
  mineralUse: number;
  ironUse: number;
  block: RoomBlock;
}

export function roomStatus(
  s: GameState, cell: number, now: number = Date.now(),
  // v0.312: contexto precalculado por derived() (presentes por
  // sala + hay mina) para no re-escanear tribu y cueva por sala.
  calc?: { presentWorkers?: Orc[]; hasMine?: boolean },
): RoomStatus {
  const room = s.cells[cell];
  const gross = roomProduction(s, cell, now, calc?.presentWorkers);
  // Solo los presentes consumen insumos: el que camina hacia la
  // sala aún no trabaja ni gasta agua/minerales.
  const workers = room
    ? productionWorkers(
        calc?.presentWorkers ??
          roomWorkers(s, cell).filter(
            (o) => orcArrived(o, now) && !orcOnBreak(o),
          ),
        room.type,
      ).length
    : 0;
  if (room?.ruined) {
    return { prod: 0, gross: 0, waterUse: 0, mineralUse: 0, ironUse: 0, block: "arruinada" };
  }
  if (room && roomUnderAttack(s, cell)) {
    // Bajo ataque no produce ni consume insumos: a luchar.
    return { prod: 0, gross: 0, waterUse: 0, mineralUse: 0, ironUse: 0, block: "bajo_ataque" };
  }
  if (!room || workers === 0) {
    return { prod: gross, gross, waterUse: 0, mineralUse: 0, ironUse: 0, block: null };
  }
  if (room.type === "cocina") {
    const waterUse = cocinaWaterPerWorker(room.level) * workers;
    const block: RoomBlock =
      waterUse > 0 && s.resources.agua <= 0.01 ? "sin_agua" : null;
    return { prod: block ? gross / 2 : gross, gross, waterUse, mineralUse: 0, ironUse: 0, block };
  }
  if (room.type === "invernadero") {
    const waterUse = 0.3 * workers;
    const block: RoomBlock = s.resources.agua <= 0.01 ? "sin_agua" : null;
    return { prod: block ? gross / 2 : gross, gross, waterUse, mineralUse: 0, ironUse: 0, block };
  }
  if (room.type === "cerveceria") {
    return { prod: 0, gross: 0, waterUse: 0.2 * workers, mineralUse: 0, ironUse: 0, block: null };
  }
  if (room.type === "forja") {
    if (!(calc?.hasMine ?? hasMine(s))) {
      return { prod: 0, gross, waterUse: 0, mineralUse: 0, ironUse: 0, block: "sin_mina" };
    }
    if (s.resources.minerales <= 0.01) {
      return { prod: 0, gross, waterUse: 0, mineralUse: 0, ironUse: 0, block: "sin_minerales" };
    }
    const sinOro = goldUpkeepPerMin(room) > 0 && s.resources.oro <= 0.01;
    return {
      prod: sinOro ? gross / 2 : gross, gross, waterUse: 0, ironUse: 0,
      mineralUse: forjaMineralPerWorker(room.level) * workers,
      block: sinOro ? "sin_oro" : null,
    };
  }
  if (room.type === "fundicion") {
    // Tope diario alcanzado: parada hasta mañana (00:00 UTC),
    // sin consumir insumos.
    if (fundicionToday(s, now).remaining <= 0) {
      return { prod: 0, gross, waterUse: 0, mineralUse: 0, ironUse: 0, block: "tope_diario" };
    }
    if (s.resources.hierro <= 0.01) {
      return { prod: 0, gross, waterUse: 0, mineralUse: 0, ironUse: 0, block: "sin_hierro" };
    }
    if (s.resources.minerales <= 0.01) {
      return { prod: 0, gross, waterUse: 0, mineralUse: 0, ironUse: 0, block: "sin_minerales" };
    }
    // v0.161: sin agua tampoco funde (el agua enfría el metal).
    if (s.resources.agua <= 0.01) {
      return { prod: 0, gross, waterUse: 0, mineralUse: 0, ironUse: 0, block: "sin_agua" };
    }
    return {
      prod: gross, gross,
      waterUse: gross * FUNDICION_WATER_PER_GOLD,
      mineralUse: gross * FUNDICION_MINERALS_PER_GOLD,
      ironUse: gross * FUNDICION_IRON_PER_GOLD,
      block: null,
    };
  }
  // Sala nivel 5 con mantenimiento en oro (taller): sin oro
  // produce a la mitad y lo indica.
  if (goldUpkeepPerMin(room) > 0 && s.resources.oro <= 0.01 && gross > 0) {
    return { prod: gross / 2, gross, waterUse: 0, mineralUse: 0, ironUse: 0, block: "sin_oro" };
  }
  return { prod: gross, gross, waterUse: 0, mineralUse: 0, ironUse: 0, block: null };
}

/** Energía/min que consume una sala: 0 si no tiene ningún
 *  trabajador PRESENTE (una sala vacía no consume nada, y el que
 *  aún camina hacia ella tampoco enciende la sala; el cupo del
 *  dormitorio y el almacenamiento del almacén son estructurales
 *  y se mantienen). */
export function roomEnergyUse(
  s: GameState, cell: number, now: number = Date.now(),
): number {
  const room = s.cells[cell];
  if (!room || room.ruined) return 0;
  // Ronda 18: ocupan (y consumen) también quien descansa
  // en dormitorio/sala de estar y la enfermera atendiendo
  // en la enfermería, igual que en derived().
  const occupied = roomWorkers(s, cell).some((o) =>
      orcArrived(o, now) && !orcOnBreak(o) &&
      o.templeVisitUntil == null) ||
    s.orcs.some((o) => o.room === cell && !o.down &&
      orcArrived(o, now) &&
      (((room.type === "dormitorio" || room.type === "estar") &&
        (orcSleeping(o) || orcOnBreak(o))) ||
       (room.type === "enfermeria" && o.nurseHomeCell != null &&
        !o.medical)));
  if (!occupied) return 0;
  return ENERGY_PER_LEVEL * ROOMS[room.type].energy * room.level;
}

const ENERGY_PRIORITY: Record<RoomType, number> = {
  generador: 0, cocina: 1, destileria: 1, enfermeria: 1, hospital: 1,
  dormitorio: 1, granja: 1, almacen: 1, mina: 2, forja: 2,
  taller: 2, radio: 3, entrenamiento: 3, biblioteca: 3,
  fundicion: 3, estar: 3, torre: 2, armeria: 3, invernadero: 2,
  laboratorio: 3, tesoreria: 3, guarderia: 3, templo: 3, prision: 2,
  cerveceria: 3, clanes: 3, expedicion: 3, mercado: 2, mayordomo: 2,
};

export function derived(s: GameState, now: number = Date.now()): Derived {
  // v0.312: ensureState completo solo con estado nuevo (carga,
  // clon de acción) o al final de cada tick; entre ticks el
  // render y los paneles no repiten la normalización entera.
  ensureStateCached(s);
  let cap = START.cap;
  const storage = { ...STORAGE_BASE };
  let roomsBuilt = 0;
  let energyUse = 0;
  const attacked = attackedCells(s);

  // Trabajadores presentes por celda (llegados, ni caídos ni
  // pacientes): son los únicos que producen y encienden la sala.
  const workersByCell = new Map<number, Orc[]>();
  // Presentes según roomWorkers + llegados + sin break: es la
  // lista que roomStatus/roomProduction filtraban por sala.
  const presentByCell = new Map<number, Orc[]>();
  // Ronda 18 (BAJA): celdas que consumen energía aunque
  // quien las usa no sea «trabajador» de derived: quien
  // duerme o está de break en dormitorio/sala de estar y la
  // enfermera del hospital atendiendo en la enfermería.
  // Antes esas salas quedaban powered en standby con
  // energía 0 y sin generación, y sus bonos por nivel
  // (descanso, curación) rendían gratis. Ahora entran en
  // el consumo y en el reparto por prioridad como
  // cualquier sala ocupada: powered = energía real.
  const energyOccupiedCells = new Set<number>();
  let happinessSum = 0;
  for (const o of s.orcs) {
    happinessSum += o.happiness;
    if (o.room !== null && !o.down && orcArrived(o, now)) {
      const roomType = s.cells[o.room]?.type;
      if ((roomType === "dormitorio" || roomType === "estar") &&
          (orcSleeping(o) || orcOnBreak(o))) {
        energyOccupiedCells.add(o.room);
      } else if (roomType === "enfermeria" &&
          o.nurseHomeCell != null && !o.medical) {
        energyOccupiedCells.add(o.room);
      }
    }
    if (o.room === null || o.down || o.medical || orcSleeping(o) || orcMothering(o)) continue;
    // Personal del hospital fuera rescatando o atendiendo en
    // la enfermería (v0.384): no está presente en su sala.
    if (o.rescueTargetId != null || o.nurseHomeCell != null) continue;
    if (!orcArrived(o, now) || orcOnBreak(o)) continue;
    const present = presentByCell.get(o.room);
    if (present) present.push(o);
    else presentByCell.set(o.room, [o]);
    if (o.templeVisitUntil != null) continue;
    const list = workersByCell.get(o.room);
    if (list) list.push(o);
    else workersByCell.set(o.room, [o]);
  }

  let minePresent = false;
  s.cells.forEach((room, i) => {
    if (!room) return;
    roomsBuilt++;
    if (room.ruined) return; // arruinada: ni consume ni da bonos
    if (room.type === "mina") minePresent = true;
    // Solo consumen energía las salas ocupadas de verdad:
    // trabajadores presentes o usuarios de descanso/
    // enfermería (ronda 18, energyOccupiedCells).
    if ((workersByCell.get(i)?.length ?? 0) > 0 ||
        energyOccupiedCells.has(i)) {
      energyUse += ENERGY_PER_LEVEL * ROOMS[room.type].energy * room.level;
    }
    if (room.type === "dormitorio") cap += 4 * room.level;
    if (room.type === "almacen") {
      storage.comida += STORAGE_PER_LEVEL * room.level;
      storage.agua += STORAGE_PER_LEVEL * room.level;
      storage.energia += STORAGE_PER_LEVEL * room.level;
      storage.minerales += STORAGE_PER_LEVEL * room.level;
    }
  });

  // Almacén reforzado (mejora tardía): +100 por compra a todo.
  const reforzado = 100 * Math.min(5, s.upgrades?.["almacen_reforzado"] ?? 0);
  storage.comida += reforzado;
  storage.agua += reforzado;
  storage.energia += reforzado;
  storage.minerales += reforzado;

  // Cristales de luz (mejora de la tienda): -10% de consumo de
  // energía por compra, máx. 2. Se aplica antes de decidir qué
  // salas se apagan por falta de energía.
  energyUse *= 1 - 0.1 * Math.min(2, s.upgrades?.["cristales_luz"] ?? 0);

  // Sin energía almacenada y con balance negativo, las salas que
  // consumen se pausan (el generador sigue produciendo).
  const grossProd: Record<Resource, number> = { comida: 0, agua: 0, energia: 0, oro: 0, hierro: 0, minerales: 0 };
  // v0.312: el estado de cada sala se calcula UNA vez y se
  // reutiliza para producción bruta, neta, bloqueos y lienzo
  // (antes roomStatus corría dos veces por sala y derived).
  const statuses = new Map<number, RoomStatus>();
  s.cells.forEach((room, i) => {
    if (!room) return;
    const status = roomStatus(s, i, now, {
      presentWorkers: presentByCell.get(i) ?? [],
      hasMine: minePresent,
    });
    statuses.set(i, status);
    const def = ROOMS[room.type];
    if (def.prod) grossProd[def.prod] += status.prod;
  });
  const energyUseTotal = energyUse;
  const starved = s.resources.energia <= 0.01 && grossProd.energia < energyUse;
  // Degradación por prioridad (v0.206, crítico de cascada
  // energética): sin energía almacenada, el presupuesto es lo
  // que genera el generador AHORA y se reparte a las salas
  // esenciales primero. Antes se apagaba TODO lo que consumía
  // (cocina y destilería incluidas) y la partida podía quedar
  // irrecuperable sin oro ni hierro. El generador (energy 0)
  // siempre está encendido, así que la recuperación es
  // automática: en cuanto sobra generación, todo vuelve.
  const poweredCells = new Set<number>();
  if (!starved) {
    s.cells.forEach((room, i) => {
      if (room && !room.ruined) poweredCells.add(i);
    });
  } else {
    let budget = grossProd.energia;
    const order = s.cells
      .map((room, i) => ({ room, i }))
      .filter(({ room }) => room && !room.ruined)
      .sort((a, b) =>
        ENERGY_PRIORITY[a.room!.type] - ENERGY_PRIORITY[b.room!.type] ||
        a.i - b.i,
      );
    for (const { room, i } of order) {
      if (!room) continue;
      const def = ROOMS[room.type];
      const occupied = (workersByCell.get(i)?.length ?? 0) > 0 ||
        energyOccupiedCells.has(i);
      if (def.energy === 0 || !occupied) {
        poweredCells.add(i);
        continue;
      }
      const use = ENERGY_PER_LEVEL * def.energy * room.level *
        (1 - 0.1 * Math.min(2, s.upgrades?.["cristales_luz"] ?? 0));
      if (use <= budget + 1e-9) {
        budget -= use;
        poweredCells.add(i);
      }
    }
    // El consumo efectivo es solo el de las salas encendidas:
    // el balance de energía deja de hundirse en cascada.
    energyUse = energyUseTotal - budget > 0
      ? Math.max(0, grossProd.energia - budget)
      : energyUse;
  }

  const prod: Record<Resource, number> = { comida: 0, agua: 0, energia: 0, oro: 0, hierro: 0, minerales: 0 };
  const powered = new Set<number>();
  const roomBlocks = new Map<number, RoomBlock>();
  const roomProd = new Map<number, number>();
  let waterUse = 0;
  // Taberna (ronda 14): el agua de los clientes de break
  // (0,15/min, máx. 3) es AGUA y solo con la sala encendida
  // y sin ataque. Antes iba a net.comida y el tabernero se
  // descontaba dos veces (su 0,2 ya va en status.waterUse).
  let cerveceriaWater = 0;
  let mineralUse = 0;
  let ironUse = 0;
  let goldUpkeep = 0;
  let butlerGoldUpkeep = 0;
  s.cells.forEach((room, i) => {
    if (!room) return;
    const def = ROOMS[room.type];
    const status = statuses.get(i);
    if (!status) return;
    if (status.block) roomBlocks.set(i, status.block);
    roomProd.set(i, status.prod);
    const isPowered = poweredCells.has(i);
    // Ronda 17: el agua de los clientes solo si la taberna
    // sirve de verdad (operativa y con tabernero presente).
    if (isPowered && room.type === "cerveceria" && !room.ruined &&
        status.block !== "bajo_ataque" && tavernHasKeeper(s, i, now)) {
      const guests = Math.min(TAVERN_GUESTS, s.orcs.filter((o) =>
        o.room === i && orcOnBreak(o) && orcArrived(o, now)).length);
      cerveceriaWater += 0.15 * guests;
    }
    if (isPowered) {
      powered.add(i);
      if (def.prod) prod[def.prod] += status.prod;
      // Sin energía la sala no trabaja ni consume insumos.
      waterUse += status.waterUse;
      mineralUse += status.mineralUse;
      ironUse += status.ironUse;
      // Mantenimiento en oro de salas nivel 5 con orcos
      // presentes y con energía (misma pasada, v0.312).
      if (!room.ruined && (workersByCell.get(i)?.length ?? 0) > 0) {
        goldUpkeep += goldUpkeepPerMin(room);
        // Mayordomo activo (v0.470): 1 de oro/día prorrateado
        // solo con personal presente, energía y oro en caja.
        if (room.type === "mayordomo" && s.butler?.enabled &&
            s.resources.oro > 0.01) {
          butlerGoldUpkeep = MAYORDOMO_GOLD_PER_DAY / 1440;
          goldUpkeep += butlerGoldUpkeep;
        }
      }
    }
  });

  // Mejoras permanentes de la tienda: estandarte del clan (+5%
  // de producción de hierro por compra) y sala de trofeos (+2%).
  prod.hierro *= 1 + 0.05 * Math.min(2, s.upgrades?.["estandarte_clan"] ?? 0);
  prod.hierro *= 1 + 0.02 * Math.min(5, s.upgrades?.["sala_trofeos"] ?? 0);
  // Hospital (v0.384): cada paciente consume comida, agua y
  // minerales por minuto (cura más rápido, gasta más). Solo
  // con el hospital encendido.
  let hospitalFood = 0;
  s.cells.forEach((room, i) => {
    if (!room || room.type !== "hospital" || room.ruined || !powered.has(i)) return;
    const patients = s.orcs.filter((o) =>
      o.room === i && o.medical === "recovering" && !o.down).length;
    hospitalFood += 0.3 * patients;
    waterUse += 0.3 * patients;
    mineralUse += 0.1 * patients;
  });
  // Orcos sin sitio para descansar (v0.384): consumen comida
  // y agua extra mientras se molestan esperando sitio.
  const restlessUse = 0.1 * s.orcs.filter((o) => o.noRestSpot && !o.down).length;
  const pop = s.orcs.length;
  const net: Record<Resource, number> = {
    comida: prod.comida - CONSUMPTION * pop - hospitalFood - restlessUse,
    agua: prod.agua - CONSUMPTION * pop - waterUse - cerveceriaWater - restlessUse,
    energia: prod.energia - energyUse,
    // Oro: la Fundición produce (con tope diario e insumos) y
    // las salas nivel 5 consumen mantenimiento si hay oro.
    oro: prod.oro - (s.resources.oro > 0.01 ? goldUpkeep : 0),
    hierro: prod.hierro - ironUse,
    minerales: prod.minerales - mineralUse,
  };
  const happinessAvg = pop ? happinessSum / pop : 0;
  return { cap, storage, roomsBuilt, workersByCell, prod, net, energyUse, energyUseTotal, waterUse: waterUse + cerveceriaWater, mineralUse, ironUse, goldUpkeep, butlerGoldUpkeep, roomBlocks, roomProd, powered, happinessAvg, starved, attacked };
}

/** Contexto operativo (ronda 14): conjuntos de celdas con
 *  energía y bajo ataque ya calculados por el llamante
 *  (derived del tick) para no recalcularlos; si faltan se
 *  calculan aquí. excludeOrcIds saca orcos concretos del
 *  personal presente (el Guía que sale de expedición no se
 *  da su propio bono). */
export interface OperativeOpts {
  powered?: Set<number>;
  attacked?: Set<number>;
  excludeOrcIds?: Iterable<number>;
}
/** Celdas con energía / bajo ataque ahora, reutilizando
 *  los conjuntos pasados si vienen. */
export function operativeCells(
  s: GameState, now: number, opts?: OperativeOpts,
): { powered: Set<number>; attacked: Set<number> } {
  if (opts?.powered && opts?.attacked) {
    return { powered: opts.powered, attacked: opts.attacked };
  }
  const d = derived(s, now);
  return {
    powered: opts?.powered ?? d.powered,
    attacked: opts?.attacked ?? d.attacked,
  };
}
/** ¿La celda puede rendir ahora? Construida, no arruinada,
 *  con energía y sin ataque: la misma puerta que ya tenían
 *  radio, mercado y tesorería (ronda 14: cargos por
 *  presencia, armería/laboratorio y patrulla la comparten;
 *  sin energía o peleando no rinden). */
export function cellOperative(
  s: GameState, cell: number, now: number, opts?: OperativeOpts,
): boolean {
  const room = s.cells[cell];
  if (!room || room.ruined) return false;
  const { powered, attacked } = operativeCells(s, now, opts);
  return powered.has(cell) && !attacked.has(cell);
}

/** Puerta operativa ESTRICTA para iniciar un servicio
 *  (ronda 16, BAJA): cellOperative deja en standby (powered)
 *  las salas vacías porque no consumen, así que entrenar o
 *  mandar una expedición desde una sala vacía pasaba sin
 *  energía almacenada ni generación para ocuparla —al
 *  ocuparla quedaba apagada, starved o ni eso—. Aquí la
 *  sala tiene que tener energía REAL para estar ocupada:
 *  almacenada (> 0, el mismo umbral que derived) o
 *  generación que la cubra en el reparto por prioridad de
 *  derived contándola como ocupada. excludeOrcIds son los
 *  que dejan su puesto al iniciar el servicio (el que
 *  entra a entrenar, la partida que sale): no cuentan como
 *  ocupantes de su sala anterior ni como generación si
 *  eran del generador, y el consumo que liberan tampoco.
 *  No sustituye a cellOperative: los cargos por presencia
 *  (roleStaffInfo) y el resto de salas en standby siguen
 *  con la puerta de siempre. */
export interface StrictOperativeOpts {
  excludeOrcIds?: Iterable<number>;
}
export function cellOperativeStrict(
  s: GameState, cell: number, now: number,
  opts?: StrictOperativeOpts,
): boolean {
  const room = s.cells[cell];
  if (!room || room.ruined) return false;
  if (roomUnderAttack(s, cell)) return false;
  if (ROOMS[room.type].energy === 0) return true;
  if (s.resources.energia > 0.01) return true;
  const excluded = new Set(opts?.excludeOrcIds ?? []);
  const d = derived(s, now);
  // Generación hipotética sin los excluidos: el único del
  // generador que se va a entrenar/salir no alimenta la sala.
  let budget = 0;
  s.cells.forEach((r, i) => {
    if (!r || r.type !== "generador" || r.ruined) return;
    const present = roomWorkers(s, i).filter((o) =>
      orcArrived(o, now) && !orcOnBreak(o) && !excluded.has(o.id));
    budget += roomProduction(s, i, now, present);
  });
  const crystal =
    1 - 0.1 * Math.min(2, s.upgrades?.["cristales_luz"] ?? 0);
  // Reparto por prioridad de derived, con la candidata
  // ocupada y sin los puestos que liberan los excluidos.
  const loads = s.cells
    .map((r, i) => ({ r, i }))
    .filter(({ r, i }) =>
      r && !r.ruined && ROOMS[r.type].energy > 0 &&
      (i === cell ||
        (d.workersByCell.get(i) ?? []).some((o) => !excluded.has(o.id))))
    .sort((a, b) =>
      ENERGY_PRIORITY[a.r!.type] - ENERGY_PRIORITY[b.r!.type] ||
      a.i - b.i,
    );
  for (const { r, i } of loads) {
    const use = ENERGY_PER_LEVEL * ROOMS[r!.type].energy * r!.level *
      crystal;
    if (use <= budget + 1e-9) {
      if (i === cell) return true;
      budget -= use;
    } else if (i === cell) {
      return false;
    }
  }
  return false;
}

/** Celdas con carga energética real ahora (ronda 18): las
 *  de derived() —trabajadores presentes, quien descansa en
 *  dormitorio/sala de estar y la enfermera atendiendo en
 *  la enfermería— sin pasar por derived(). Hace falta una
 *  vía sin derived porque el saneado de ensureState (aviso
 *  de la torre) corre DENTRO de ensureState y derived()
 *  volvería a entrar en ensureState en bucle. */
function energyLoadCells(
  s: GameState, now: number, excluded: Set<number>,
): Set<number> {
  const loads = new Set<number>();
  for (const o of s.orcs) {
    if (o.room === null || o.down || excluded.has(o.id) ||
        !orcArrived(o, now)) continue;
    const room = s.cells[o.room];
    if (!room || room.ruined) continue;
    if ((room.type === "dormitorio" || room.type === "estar") &&
        (orcSleeping(o) || orcOnBreak(o))) {
      loads.add(o.room);
    } else if (room.type === "enfermeria" &&
        o.nurseHomeCell != null && !o.medical) {
      loads.add(o.room);
    } else if (!o.medical && !orcSleeping(o) && !orcMothering(o) &&
        o.rescueTargetId == null && o.nurseHomeCell == null &&
        !orcOnBreak(o) && o.templeVisitUntil == null) {
      loads.add(o.room);
    }
  }
  return loads;
}

/** Celdas con energía REAL según la puerta estricta
 *  (ronda 18): con energía almacenada, todas las no
 *  arruinadas (el consumo las irá drenando); sin ella, el
 *  reparto por prioridad de derived() sobre la generación
 *  actual, contando las cargas reales más `extraLoads`
 *  (las candidatas a prestar el servicio, como si ya
 *  estuvieran ocupadas) y sin los puestos/generación de
 *  los excluidos. No mira el ataque: eso lo pone cada
 *  llamante con roomUnderAttack. */
function strictPoweredCells(
  s: GameState, now: number,
  extraLoads: Iterable<number> = [],
  excludeOrcIds: Iterable<number> = [],
): Set<number> {
  const powered = new Set<number>();
  if (s.resources.energia > 0.01) {
    s.cells.forEach((room, i) => {
      if (room && !room.ruined) powered.add(i);
    });
    return powered;
  }
  const excluded = new Set(excludeOrcIds);
  let budget = 0;
  s.cells.forEach((room, i) => {
    if (!room || room.type !== "generador" || room.ruined) return;
    const present = roomWorkers(s, i).filter((o) =>
      orcArrived(o, now) && !orcOnBreak(o) && !excluded.has(o.id));
    budget += roomProduction(s, i, now, present);
  });
  const crystal =
    1 - 0.1 * Math.min(2, s.upgrades?.["cristales_luz"] ?? 0);
  const loads = energyLoadCells(s, now, excluded);
  for (const cell of extraLoads) loads.add(cell);
  const order = [...loads]
    .map((i) => ({ room: s.cells[i], i }))
    .filter(({ room }) => room && !room.ruined)
    .sort((a, b) =>
      ENERGY_PRIORITY[a.room!.type] - ENERGY_PRIORITY[b.room!.type] ||
      a.i - b.i);
  for (const { room, i } of order) {
    if (!room) continue;
    if (ROOMS[room.type].energy === 0) {
      powered.add(i);
      continue;
    }
    const use = ENERGY_PER_LEVEL * ROOMS[room.type].energy *
      room.level * crystal;
    if (use <= budget + 1e-9) {
      budget -= use;
      powered.add(i);
    }
  }
  // Sin carga y sin consumo (almacén, generador): encendida.
  s.cells.forEach((room, i) => {
    if (room && !room.ruined && ROOMS[room.type].energy === 0) {
      powered.add(i);
    }
  });
  return powered;
}

/** Personal presente en salas de un tipo que rinden de
 *  verdad (ronda 18): como roleStaffInfo pero con la
 *  puerta ESTRICTA (energía real para la sala ocupada, no
 *  standby) y sin derived(). Nivel = sala operativa con
 *  personal más alta; workers = personal presente en esas
 *  salas (tope por sala). Lo usan la captura de la prisión
 *  (policías) y el aviso de la torre (vigías): sin
 *  personal, sin energía real o bajo ataque, nivel 0. */
export function operativeStaffInfoStrict(
  s: GameState, type: RoomType, now: number = Date.now(),
  opts?: StrictOperativeOpts,
): RoleStaffInfo {
  const excluded = new Set(opts?.excludeOrcIds ?? []);
  const candidates: { cell: number; level: number; present: number }[] = [];
  s.cells.forEach((room, cell) => {
    if (!room || room.type !== type || room.ruined) return;
    const present = roomStaff(s, cell).filter((o) =>
      orcArrived(o, now) && !excluded.has(o.id)).length;
    if (present > 0) candidates.push({ cell, level: room.level, present });
  });
  if (candidates.length === 0) return { level: 0, workers: 0, cell: -1 };
  const powered = strictPoweredCells(
    s, now, candidates.map((c) => c.cell), excluded);
  let level = 0;
  let workers = 0;
  let cell = -1;
  for (const c of candidates) {
    if (!powered.has(c.cell) || roomUnderAttack(s, c.cell)) continue;
    workers += Math.min(c.present, roomWorkerCap(type));
    if (c.level > level) {
      level = c.level;
      cell = c.cell;
    }
  }
  return { level, workers, cell };
}

/** Nivel (y celda) de la sala de ese tipo operativa
 *  ESTRICTA más alta, sin exigir personal (ronda 18): la
 *  guardería que fija probabilidad/tiempo de embarazo y
 *  la que deja unirse al bebé. Vacía en standby sin
 *  energía real, arruinada o bajo ataque: no cuenta. */
export function strictOperativeRoomLevel(
  s: GameState, type: RoomType, now: number = Date.now(),
  opts?: StrictOperativeOpts,
): { level: number; cell: number } {
  const candidates: { cell: number; level: number }[] = [];
  s.cells.forEach((room, cell) => {
    if (room?.type === type && !room.ruined) {
      candidates.push({ cell, level: room.level });
    }
  });
  if (candidates.length === 0) return { level: 0, cell: -1 };
  const powered = strictPoweredCells(
    s, now, candidates.map((c) => c.cell), opts?.excludeOrcIds ?? []);
  let best = { level: 0, cell: -1 };
  for (const c of candidates) {
    if (powered.has(c.cell) && !roomUnderAttack(s, c.cell) &&
        c.level > best.level) {
      best = c;
    }
  }
  return best;
}

/** Suma de niveles de dormitorio que cuentan para la
 *  felicidad (ronda 18): solo dormitorios operativos
 *  estrictos y sin ataque; un dormitorio arruinado o
 *  apagado sin energía real ya no alegra a la tribu. El
 *  reparto es compartido: varios dormitorios vacíos no
 *  se dan la misma generación unos a otros. */
export function operativeDormLevels(
  s: GameState, now: number = Date.now(),
): number {
  const dorms: { cell: number; level: number }[] = [];
  s.cells.forEach((room, cell) => {
    if (room?.type === "dormitorio" && !room.ruined) {
      dorms.push({ cell, level: room.level });
    }
  });
  if (dorms.length === 0) return 0;
  const powered = strictPoweredCells(s, now, dorms.map((d) => d.cell));
  return dorms.reduce((acc, d) =>
    acc + (powered.has(d.cell) && !roomUnderAttack(s, d.cell)
      ? d.level : 0), 0);
}

/** ¿Hay quien atienda en esta enfermería/hospital ahora
 *  (ronda 18)? Personal de la sala llegado y en su puesto
 *  o enfermera del hospital atendiendo en la enfermería,
 *  sin contar al propio paciente que va a entrar. Sin
 *  personal la sala no cura (patientHealPerMin = 0), así
 *  que tampoco es destino válido de un herido. */
export function medicalStaffPresent(
  s: GameState, cell: number, now: number = Date.now(),
  excludeOrcId?: number,
): boolean {
  if (roomStaff(s, cell).some((o) =>
      o.id !== excludeOrcId && orcArrived(o, now))) return true;
  const room = s.cells[cell];
  return room?.type === "enfermeria" && s.orcs.some((o) =>
    o.room === cell && o.id !== excludeOrcId &&
    o.nurseHomeCell != null && !o.down && !o.medical &&
    !orcOnBreak(o) && orcArrived(o, now));
}

/** Destino médico válido (ronda 18): enfermería u
 *  hospital no arruinado, con personal presente, energía
 *  REAL (puerta estricta contando que el paciente deja su
 *  puesto) y sin ataque. Antes bastaba powered en
 *  standby: un herido se refugiaba de paciente en una
 *  sala apagada o peleando, donde nadie lo curaba pero
 *  el enemigo tampoco podía pegarle. */
export function medicalRoomOperative(
  s: GameState, cell: number, now: number = Date.now(),
  excludeOrcId?: number,
): boolean {
  const room = s.cells[cell];
  if (!room || room.ruined ||
      (room.type !== "enfermeria" && room.type !== "hospital")) {
    return false;
  }
  if (roomUnderAttack(s, cell)) return false;
  if (!medicalStaffPresent(s, cell, now, excludeOrcId)) return false;
  const powered = strictPoweredCells(
    s, now, [cell], excludeOrcId != null ? [excludeOrcId] : []);
  return powered.has(cell);
}

/** Salvamento de emergencia (v0.206, recuperación mínima
 *  garantizada): si la partida está realmente atascada (sin
 *  hierro para construir, sin energía y casi sin comida ni
 *  agua), la tribu rebusca entre los escombros una vez cada
 *  24 h. Nunca da oro y las cantidades son pequeñas: exige
 *  ruina líquida genuina (ronda 12: también cuentan el
 *  hierro de la Tesorería y el equipo puesto, no solo lo
 *  suelto y la mochila) y garantiza que ninguna partida
 *  quede irrecuperable sin oro ni hierro. */
export const EMERGENCY_SALVAGE = {
  hierro: 150, comida: 60, agua: 60, energia: 60, minerales: 30,
  cooldownMs: 24 * 60 * 60 * 1000,
} as const;
/** Máximo recuperable real de una excavación en curso
 *  (ronda 18, BAJA): cancelar devuelve el 50%, pero si la
 *  excavación puede completarse —excavadores en pie, o ya
 *  llegó al total— la sala se demuele por el 75%, y
 *  acelerar con oro (si hay saldo para pagarlo) también
 *  llega al 75% descontando el oro de acelerar. Valorar
 *  siempre al 50% dejaba reclamar el salvamento con un
 *  dig casi completo de coste 91 contado como 45 cuando
 *  completar+demoler recuperaba 68. Sin excavadores en
 *  pie ni oro para acelerar, solo queda cancelar: 50%.
 *  Si la celda ya tiene sala o sala pendiente de jefe
 *  (solape heredado), completeDig no sobrescribe y
 *  devuelve el coste entero: se valora al 100%. */
export function digRecoverable(
  s: GameState, dig: DigJob,
): { hierro: number; oro: number } {
  const pos = (v: unknown): number =>
    typeof v === "number" && v > 0 ? v : 0;
  const ironCost = pos(dig.ironCost);
  const goldCost = pos(dig.goldCost);
  const overlapped = Boolean(s.cells[dig.cell]) ||
    (s.pendingFloorRooms ?? []).some((q) => q?.cell === dig.cell) ||
    s.pendingFloorRoom?.cell === dig.cell;
  if (overlapped) {
    return { hierro: Math.floor(ironCost), oro: Math.floor(goldCost) };
  }
  let hierro = Math.floor(ironCost / 2);
  let oro = Math.floor(goldCost / 2);
  const completable =
    (Number.isFinite(dig.progress) && Number.isFinite(dig.total) &&
      dig.total > 0 && dig.progress >= dig.total) ||
    (dig.orcIds ?? []).some((id) =>
      s.orcs.some((o) => o.id === id && !o.down));
  if (completable) {
    hierro = Math.max(hierro, Math.floor(ironCost * DEMOLISH_REFUND));
    oro = Math.max(oro, Math.floor(goldCost * DEMOLISH_REFUND));
  } else {
    const accel = digAccelerateGoldCost(dig);
    const gold = displayGold(s);
    if (Number.isFinite(gold) && gold >= accel) {
      hierro = Math.max(hierro, Math.floor(ironCost * DEMOLISH_REFUND));
      oro = Math.max(oro,
        Math.floor(goldCost * DEMOLISH_REFUND) - accel);
    }
  }
  return { hierro, oro };
}
export function emergencySalvageAvailable(
  s: GameState, now: number = Date.now(),
): boolean {
  // v0.336 (bajo 111): ruina genuina, no vaciar comida/agua
  // y oro: todo bajo y sin inventario vendible apreciable.
  // Ronda 12: la riqueza LÍQUIDA oculta también cuenta.
  // Depositar el hierro en la Tesorería (retirable al 100%)
  // o equipar el equipo (sale de la mochila sin dejar de
  // ser del jugador) no es estar en la ruina: antes bastaba
  // vender bajo los umbrales, depositar/equipar y reclamar
  // el paquete cada 24 h sin estar arruinado.
  // Positivo o nada: un valor negativo/NaN no compensa
  // riqueza real y un Infinity sí bloquea (fail-closed).
  const liquid = (v: unknown): number =>
    typeof v === "number" && v > 0 ? v : 0;
  // Ronda 14 (MEDIA): el inventario y el equipo se valoran
  // por shopPrice, no por piezas: 2 míticos de 95 en la
  // mochila ya no pasan como «<=2 piezas». El umbral de
  // valor conserva el límite de la ronda 12 (2 piezas raras
  // de 8 = 16 aún es ruina; +1 poción de 2 ya no). Un id
  // desconocido en la mochila sigue contando por piezas
  // (fail-closed), el equipo inválido en su slot no cuenta
  // (no da bono ni se materializa, ronda 12).
  let inventoryValue = 0;
  let unknownCount = 0;
  for (const [itemId, n] of Object.entries(s.inventory ?? {})) {
    const qty = liquid(n);
    if (qty <= 0) continue;
    const item = SHOP.find((i) => i.id === itemId);
    if (item) inventoryValue += qty * shopPrice(s, item);
    else unknownCount += qty;
  }
  const equippedValue = (s.orcs ?? []).reduce((a, orc) =>
    a + Object.entries(orc.equip ?? {}).reduce((b, [stat, itemId]) => {
      const item = validEquippedItem(stat, itemId);
      return b + (item ? shopPrice(s, item) : 0);
    }, 0), 0);
  // Ronda 14 (MEDIA): la riqueza pagada y PENDIENTE también
  // cuenta, por lo recuperable de cada trabajo en curso.
  // Esconder el hierro/oro ahí (excavar y cancelar al 50%,
  // sala esperando jefe, romper piso, fabricar en armería,
  // entrenar, expedición fuera con botín por volver) ya no
  // deja reclamar el salvamento teniéndola.
  let pendingIron = 0;
  let pendingGold = 0;
  let pendingMinerals = 0;
  let pendingFood = 0;
  // Excavaciones: por su máximo recuperable real
  // (digRecoverable, ronda 18): completar+demoler rinde
  // el 75% si es alcanzable, no solo el 50% de cancelar.
  const digCells = new Set<number>();
  for (const dig of s.digs ?? []) {
    if (!dig || digCells.has(dig.cell)) continue;
    digCells.add(dig.cell);
    const rec = digRecoverable(s, dig);
    pendingIron += rec.hierro;
    pendingGold += rec.oro;
  }
  // Salas pagadas esperando jefe de piso: al construirse se
  // pueden demoler por el 75% (DEMOLISH_REFUND). La cola y
  // su espejo pendingFloorRoom cuentan una vez por celda.
  const pendingCells = new Set<number>();
  const pendingRooms = [
    ...(s.pendingFloorRooms ?? []),
    ...(s.pendingFloorRoom ? [s.pendingFloorRoom] : []),
  ];
  for (const q of pendingRooms) {
    if (!q || pendingCells.has(q.cell)) continue;
    pendingCells.add(q.cell);
    pendingIron += Math.floor(liquid(q.ironCost) * DEMOLISH_REFUND);
    pendingGold += Math.floor(liquid(q.goldCost) * DEMOLISH_REFUND);
  }
  // Romper el piso: cancelar devuelve la mitad.
  if (s.floorBreak) {
    pendingIron += Math.floor(liquid(s.floorBreak.ironCost) / 2);
    pendingGold += Math.floor(liquid(s.floorBreak.goldCost) / 2);
  }
  // Armería fabricando: el coste pagado vuelve entero si se
  // demuele la última armería (y si no, sale la pieza).
  if (s.armoryJob) {
    const cost = armoryCraftCost(s.armoryJob.level);
    pendingIron += cost.hierro;
    pendingMinerals += cost.minerales;
  }
  // Entrenamiento/estudio pagado por adelantado: la sesión
  // en curso es hierro ya gastado en progreso (y reembolsa
  // entero si cae o la habilidad está al tope).
  for (const orc of s.orcs ?? []) {
    if (orc.trainEndsAt != null) pendingIron += liquid(orc.trainPaid);
  }
  // Expediciones fuera: el botín nominal del tier vuelve
  // con la partida (hierro, minerales y comida).
  const expeditionIds = new Set<number>();
  for (const exp of s.expeditions ?? []) {
    if (!exp || expeditionIds.has(exp.id)) continue;
    expeditionIds.add(exp.id);
    const partyAlive = (exp.orcIds ?? []).some((id) =>
      (s.orcs ?? []).some((o) => o.id === id));
    if (!partyAlive) continue;
    const def = EXPEDITION_TIERS.find((t) => t.tier === exp.tier);
    if (!def) continue;
    pendingIron += def.iron;
    pendingMinerals += def.minerals;
    pendingFood += def.food;
  }
  // Ronda 15 (MEDIA): el refund demolible del invested por
  // ENCIMA de las salas iniciales sí es liquidez recuperable.
  // Antes bastaba esconder el hierro en una sala barata
  // (almacén invested ~136, refund ~102), bajar de 50,
  // cobrar el salvamento y demoler tras cobrar. La franquicia
  // es solo el refund inicial de UNA sala de cada tipo
  // inicial (cocina/destilería/generador/dormitorio, ~398 en
  // total) y no es fungible: demoler una inicial no crea
  // margen para esconder hierro en otra sala, una segunda
  // cocina cuenta entera y mejorar una inicial cuenta por el
  // exceso. Así la ruina genuina con solo las iniciales
  // (incluso arruinadas) sigue teniendo rescate, y quien
  // tiene refund recuperable de sobra puede demoler antes de
  // pedirlo: no está en la ruina ni queda irrecuperable.
  // El refund en oro del investedGold (sin franquicia: las
  // iniciales no pagaron oro) cuenta igual en pendingGold.
  const initialTypes: RoomType[] = [
    "cocina", "destileria", "generador", "dormitorio",
  ];
  const refundByType = new Map<RoomType, { total: number; max: number }>();
  for (const room of s.cells ?? []) {
    if (!room) continue;
    const known = !!ROOMS[room.type];
    const refund = known
      ? demolishRefund(room)
      : Math.floor(liquid(room.invested) * DEMOLISH_REFUND);
    const entry = refundByType.get(room.type) ?? { total: 0, max: 0 };
    entry.total += refund;
    entry.max = Math.max(entry.max, refund);
    refundByType.set(room.type, entry);
    pendingGold += known
      ? demolishRefundGold(room)
      : Math.floor(liquid(room.investedGold) * DEMOLISH_REFUND);
  }
  refundByType.forEach((entry, type) => {
    const allowance = initialTypes.includes(type)
      ? Math.floor(
          Math.round(ROOMS[type].cost * PRICE_MULT) * DEMOLISH_REFUND,
        )
      : 0;
    pendingIron += entry.total - Math.min(allowance, entry.max);
  });
  // Foto de la riqueza líquida tal cual entró: contar lo
  // reclamable pasa por ensureMissions/ensureState, que
  // normaliza (Infinity -> 0, prisioneros al cupo) y
  // borraría el fail-closed de la ronda 12/13 si los
  // umbrales leyeran el estado ya normalizado.
  const wealth = {
    hierro: s.resources.hierro, energia: s.resources.energia,
    comida: s.resources.comida, agua: s.resources.agua,
    minerales: s.resources.minerales, oro: s.resources.oro,
    treasuryIron: liquid(s.treasuryIron),
    treasuryIronAcc: liquid(s.treasuryIronAcc),
    treasuryAcc: liquid(s.treasuryAcc),
    goldPending: liquid(s.goldPendingSmelteryMint),
    prisoners: liquid(s.prisoners),
  };
  // Ronda 16 (MEDIA): las recompensas ya cumplidas y sin
  // reclamar de misiones diarias/semanales y objetivos
  // también son riqueza: antes se cobraba el paquete
  // teniendo el hierro/oro reclamable a un clic y se
  // cobraba después. Solo cuenta lo reclamable de verdad
  // (claimableQuestRewards: cumplida, sin reclamar, periodo
  // vigente y sala requerida en pie).
  const claimable = claimableQuestRewards(s, now);
  pendingIron += claimable.hierro;
  pendingGold += claimable.oro;
  // Ronda 13 (BAJA): los prisioneros son hierro vendible
  // (precio según nivel de prisión y policías presentes, el
  // mismo que paga prisonerSell) y el oro de la Fundición
  // pendiente de reclamar es oro reclamable; ninguno de los
  // dos contaba y se podía reclamar el salvamento teniéndolos.
  const prisonerValue = Math.floor(wealth.prisoners) *
    prisonerSellPrice(
      roomLevelOf(s, "prision"),
      roleStaffInfo(s, "prision", now).workers,
    );
  const stuck =
    wealth.hierro + wealth.treasuryIron +
      wealth.treasuryIronAcc + prisonerValue + pendingIron < 50 &&
    wealth.energia < 10 &&
    wealth.comida + pendingFood < 20 &&
    wealth.agua < 20 &&
    wealth.minerales + pendingMinerals < 20 &&
    wealth.oro + wealth.treasuryAcc +
      wealth.goldPending + pendingGold < 5 &&
    inventoryValue + equippedValue <= 16 && unknownCount <= 2;
  if (!stuck) return false;
  return now - (s.emergencySalvageAt ?? 0) >= EMERGENCY_SALVAGE.cooldownMs;
}
export function claimEmergencySalvage(
  s: GameState, now: number = Date.now(),
): ActionResult {
  // Ronda 20: now+24 h saltaba el cooldown y el paquete
  // (+150 hierro etc.) era repetible en el mismo instante.
  now = clampClockNow(now);
  if (!emergencySalvageAvailable(s, now)) {
    return { ok: false, msg: "La tribu no está en la ruina: no hay salvamento que reclamar." };
  }
  s.emergencySalvageAt = now;
  addIron(s, EMERGENCY_SALVAGE.hierro, "Salvamento de emergencia", now);
  s.resources.comida += EMERGENCY_SALVAGE.comida;
  s.resources.agua += EMERGENCY_SALVAGE.agua;
  s.resources.energia += EMERGENCY_SALVAGE.energia;
  s.resources.minerales += EMERGENCY_SALVAGE.minerales;
  logEvent(
    s,
    `Salvamento de emergencia: la tribu rebuscó entre los escombros (+${EMERGENCY_SALVAGE.hierro} de hierro, +${EMERGENCY_SALVAGE.comida} de comida, +${EMERGENCY_SALVAGE.agua} de agua, +${EMERGENCY_SALVAGE.energia} de energía, +${EMERGENCY_SALVAGE.minerales} minerales).`,
  );
  return { ok: true, msg: "Salvamento de emergencia reclamado." };
}

/** Ingreso de hierro por fuente (v0.206, crítico del botín):
 *  simulación determinista para /docs, constants.json y la
 *  prueba de regresión. Arquetipos nivel 10 y 26, activo (con
 *  incidentes cada ~5 min) y AFK (solo producción; el botín
 *  exige estar presente). Producción: forja + taller a plena
 *  plantilla y minerales de la mina vendidos a precio base.
 *  Botín: recompensa media de enemigos elegibles x factor de
 *  escala x mezcla élite/jefe x 12 incidentes/h. */
export interface IncomeSimulationRow {
  level: number;
  rooms: number;
  orcs: number;
  lootPerHourActive: number;
  productionPerHour: number;
  totalPerHourActive: number;
  lootShareActivePct: number;
  totalPerHourAfk: number;
}
export function incomeSimulation(): IncomeSimulationRow[] {
  const archetypes = [
    { level: 10, rooms: 14, orcs: 24, maxOrcLevel: 10,
      forge: { level: 3, workers: 3, stat: 7 },
      workshop: { level: 3, workers: 3, stat: 7 },
      mine: { level: 3, workers: 3, stat: 7 } },
    { level: 26, rooms: 21, orcs: 64, maxOrcLevel: 20,
      forge: { level: 5, workers: 4, stat: 10 },
      workshop: { level: 5, workers: 4, stat: 10 },
      mine: { level: 5, workers: 4, stat: 10 } },
  ];
  const roomPerHour = (
    type: RoomType, level: number, workers: number, stat: number,
  ) =>
    ROOMS[type].base * PROD_MULT *
    Math.pow(UPGRADE_PROD_MULT, level - 1) *
    workers * (0.5 + 0.05 * stat) * 60;
  return archetypes.map((a) => {
    const scale = 1 + a.rooms * 0.1 + a.orcs * 0.06 + a.maxOrcLevel * 0.05;
    const { p2, p3 } = enemyLevelChances(a.rooms, a.orcs, a.level);
    const mix =
      (1 - p2 - p3) * ENEMY_LEVELS[1].rewardMult +
      p2 * ENEMY_LEVELS[2].rewardMult +
      p3 * ENEMY_LEVELS[3].rewardMult;
    // Recompensa base media de los enemigos elegibles a ese
    // nivel (sin troll al principio, con todo al final).
    const eligible = Object.values(ENEMIES).filter(
      (e) => a.level >= 10 || e.reward <= 120,
    );
    const avgReward =
      eligible.reduce((acc, e) => acc + e.reward, 0) / eligible.length;
    const lootPerHourActive =
      (avgReward * enemyLootFactor(scale) * mix + 10) * 12;
    const productionPerHour =
      roomPerHour("forja", a.forge.level, a.forge.workers, a.forge.stat) +
      roomPerHour("taller", a.workshop.level, a.workshop.workers, a.workshop.stat) +
      // Minerales vendidos a precio base de mercado.
      roomPerHour("mina", a.mine.level, a.mine.workers, a.mine.stat) *
        MARKET_BASE.minerales;
    const totalPerHourActive = lootPerHourActive + productionPerHour;
    return {
      level: a.level,
      rooms: a.rooms,
      orcs: a.orcs,
      lootPerHourActive,
      productionPerHour,
      totalPerHourActive,
      lootShareActivePct: (lootPerHourActive / totalPerHourActive) * 100,
      totalPerHourAfk: productionPerHour,
    };
  });
}

/** Coste de construir: base x1.12^(salas-1) x1.3 (precios +30%).
 *  Ronda 17: «salas» son las comprometidas (construidas +
 *  excavándose + pendientes de jefe): cada excavación en
 *  paralelo encarece la siguiente igual que si ya estuviera
 *  construida. */
export function buildCost(s: GameState, type: RoomType): number {
  // Mayordomo (v0.470): 1.000 de hierro fijos, sin crecimiento.
  if (type === "mayordomo") return MAYORDOMO_IRON_COST;
  const rooms = committedRoomCount(s);
  return Math.round(
    ROOMS[type].cost * PRICE_MULT * Math.pow(BUILD_COST_GROWTH, Math.max(0, rooms - 1)),
  );
}

/** Coste de mejorar desde el nivel actual: base x1.9^(nivel-1) x1.3. */
export function upgradeCost(room: Room): number {
  if (room.type === "mayordomo")
    return MAYORDOMO_IRON_UPGRADE_COST[room.level] ?? 0;
  return Math.round(
    ROOMS[room.type].cost * PRICE_MULT * Math.pow(UPGRADE_COST_MULT, room.level - 1),
  );
}

/** Fracción de lo invertido que se recupera al demoler una sala. */
export const DEMOLISH_REFUND = 0.75;

/** Oro invertido en la sala. Si la partida es anterior al registro de
 *  inversión, se estima desde el coste base y las mejoras hasta su
 *  nivel (sin el recargo x1.12 de construcción, que no se guardó). */
export function roomInvested(room: Room): number {
  if (room.invested !== undefined && room.invested > 0) return room.invested;
  if (room.type === "mayordomo") {
    let total = MAYORDOMO_IRON_COST;
    for (let lvl = 1; lvl < room.level; lvl++)
      total += MAYORDOMO_IRON_UPGRADE_COST[lvl] ?? 0;
    return total;
  }
  let total = Math.round(ROOMS[room.type].cost * PRICE_MULT);
  for (let lvl = 1; lvl < room.level; lvl++) {
    total += Math.round(
      ROOMS[room.type].cost * PRICE_MULT * Math.pow(UPGRADE_COST_MULT, lvl - 1),
    );
  }
  return total;
}

/** Oro exacto que devuelve demoler esta sala (75% de lo invertido). */
export function demolishRefund(room: Room): number {
  return Math.floor(roomInvested(room) * DEMOLISH_REFUND);
}

/** Oro invertido en la sala: la Fundición en cada subida y
 *  cualquier sala al subir a nivel 5 (v0.209). Si no se guardó,
 *  la Fundición se estima desde su tabla; el resto devuelve 0
 *  (las salas ya a nivel 5 antes de la v0.209 no pagaron oro
 *  y no se les inventa inversión ni reembolso). */
export function roomInvestedGold(room: Room): number {
  if (room.investedGold !== undefined && room.investedGold > 0) {
    return room.investedGold;
  }
  if (room.type !== "fundicion") return 0;
  let total = FUNDICION_GOLD_BUILD_COST;
  for (let lvl = 1; lvl < room.level; lvl++) {
    total += fundicionGoldUpgradeCost(lvl);
  }
  return total;
}
/** Oro exacto que devuelve demoler esta sala (75% del oro
 *  invertido: Fundición y subida a nivel 5). */
export function demolishRefundGold(room: Room): number {
  return Math.floor(roomInvestedGold(room) * DEMOLISH_REFUND);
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
      (r) => r && !r.ruined && ROOMS[r.type].prod === def.prod,
    ).length;
    if (producers <= 1) {
      warnings.push(
        `Es tu única fuente de ${RESOURCE_NAMES[def.prod].toLowerCase()}: la tribu se quedará sin producción de ${RESOURCE_NAMES[def.prod].toLowerCase()}.`,
      );
    }
  }
  if (room.type === "mina" && !room.ruined && s.cells.some((r) => r?.type === "forja" && !r.ruined)) {
    const mines = s.cells.filter((r) => r?.type === "mina" && !r.ruined).length;
    if (mines <= 1) {
      warnings.push(
        "Es tu única mina: la forja dejará de producir hierro sin ella y la Fundición se quedará sin minerales.",
      );
    }
  }
  if (
    room.type === "radio" &&
    s.cells.filter((r) => r?.type === "radio").length <= 1 &&
    (s.candidates?.length ?? 0) > 0
  ) {
    const n = s.candidates?.length ?? 0;
    warnings.push(
      `Es tu única radio: al demolerla, ${n === 1 ? "el candidato en espera se marchará" : `los ${n} candidatos en espera se marcharán`}.`,
    );
  }
  if (room.type === "prision" && (s.prisoners ?? 0) > 0) {
    // Ronda 17: sin prisión que los guarde se liberan.
    const restLevel = Math.max(0, ...s.cells.map((r, i) =>
      i !== cell && r?.type === "prision" && !r.ruined ? r.level : 0));
    const freed = (s.prisoners ?? 0) - prisonerCapacity(restLevel);
    if (freed > 0) {
      warnings.push(
        `Se liberará${freed === 1 ? "" : "n"} ${freed} prisionero${freed === 1 ? "" : "s"}: sin prisión no hay dónde guardarlos.`,
      );
    }
  }
  if (room.type === "dormitorio" && !room.ruined) {
    const d = derived(s);
    const newCap = d.cap - 4 * room.level;
    if (s.orcs.length > newCap) {
      warnings.push(
        `El cupo bajará a ${newCap} con ${s.orcs.length} orcos: no podrás reclutar hasta construir dormitorios.`,
      );
    }
  }
  if (room.type === "almacen" && !room.ruined) {
    const d = derived(s);
    const loss = STORAGE_PER_LEVEL * room.level;
    const over = (["comida", "agua", "energia", "minerales"] as const).some(
      (r) => s.resources[r] > d.storage[r] - loss,
    );
    if (over) {
      warnings.push(
        "El almacenamiento bajará y el excedente sobre el nuevo límite se convertirá en hierro al 25% del precio base de mercado.",
      );
    }
  }
  return warnings;
}

export type MarketResource = "comida" | "agua" | "energia" | "minerales";
export const MARKET_RESOURCES: MarketResource[] = [
  "minerales", "comida", "agua", "energia",
];

/** Precio de mercado determinista por hora: base ±35%.
 *  trend = cambio absoluto contra la hora anterior;
 *  changePct = ese cambio en % (v0.561, se enseña al lado de
 *  «subiendo/bajando»); premiumPct = % sobre el precio base
 *  (lo que decide si es buen precio para vender solo). */
export function marketPrice(
  resource: MarketResource,
  now: number,
): { price: number; trend: number; changePct: number; premiumPct: number } {
  const seed = resource === "comida" ? 1 : resource === "agua" ? 2 : resource === "energia" ? 3 : 4;
  const factor = (hour: number) => {
    const x = Math.sin(hour * 12.9898 + seed * 78.233) * 43758.5453;
    const frac = x - Math.floor(x);
    return 1 + (frac * 2 - 1) * MARKET_FLUCTUATION;
  };
  const hour = Math.floor(now / 3_600_000);
  const price = MARKET_BASE[resource] * factor(hour);
  const prev = MARKET_BASE[resource] * factor(hour - 1);
  return {
    price,
    trend: price - prev,
    changePct: prev > 0 ? ((price - prev) / prev) * 100 : 0,
    premiumPct: (price / MARKET_BASE[resource] - 1) * 100,
  };
}

// ------------------------------------------------- venta automática
// v0.561 (orden del usuario: los trabajadores de mercado no
// hacían nada). Los mercaderes presentes venden solos PARTE
// del excedente cuando el precio está bueno, según el nivel
// del Mercado: a más nivel, detectan buen precio antes
// (umbral más bajo) y venden una parte mayor. Una venta por
// recurso y hora de precio, nunca por debajo de la reserva
// de la tribu y nunca si el recurso se está consumiendo más
// de lo que se produce (neto negativo): no dejan sin comida,
// agua ni energía por vender.
export const MARKET_AUTO_MIN_PREMIUM_PCT = [25, 20, 15, 10, 5];
export const MARKET_AUTO_SURPLUS_PCT = [10, 15, 20, 25, 30];
export const MARKET_AUTO_MIN_QTY = 5;

/** Reserva que los mercaderes nunca venden: comida/agua para
 *  ~8 min de consumo de toda la tribu (mín. 50), energía para
 *  10 min de consumo total (mín. 40) y 30 minerales para la
 *  forja/fundición. */
export function marketAutoReserve(
  s: GameState, resource: MarketResource, d: Derived,
): number {
  if (resource === "comida" || resource === "agua") {
    return Math.max(50, s.orcs.length * 2);
  }
  if (resource === "energia") return Math.max(40, d.energyUseTotal * 10);
  return 30;
}

export interface MarketAutoInfo {
  /** Nivel del Mercado (0 si no hay o está arruinado). */
  level: number;
  /** Mercaderes presentes y trabajando ahora. */
  workers: number;
  /** % mínimo sobre el precio base para vender solo. */
  minPremiumPct: number;
  /** % del excedente que venden por hora buena (con 2
   *  mercaderes, x1,5; tope 45%). */
  surplusPct: number;
  /** true si ahora mismo pueden vender (sala con energía,
   *  sin ataque y con al menos 1 mercader presente). */
  active: boolean;
}

export function marketAutoInfo(
  s: GameState, now: number, d: Derived = derived(s, now),
): MarketAutoInfo {
  const cell = s.cells.findIndex((r) => r?.type === "mercado" && !r.ruined);
  const level = cell >= 0 ? (s.cells[cell]?.level ?? 0) : 0;
  const idx = Math.max(0, Math.min(4, level - 1));
  const workers = cell >= 0
    ? roomWorkers(s, cell).filter((o) =>
        orcArrived(o, now) && !orcOnBreak(o) && o.templeVisitUntil == null,
      ).length
    : 0;
  const basePct = MARKET_AUTO_SURPLUS_PCT[idx] ?? 10;
  return {
    level,
    workers,
    minPremiumPct: MARKET_AUTO_MIN_PREMIUM_PCT[idx] ?? 25,
    surplusPct: Math.min(45, basePct * (workers >= 2 ? 1.5 : 1)),
    active: level > 0 && workers > 0 && d.powered.has(cell) &&
      !d.attacked.has(cell),
  };
}

export interface MarketAutoSale {
  resource: MarketResource;
  qty: number;
  iron: number;
  premiumPct: number;
}

/** Venta automática de los mercaderes (v0.561). rate < 1
 *  offline (como la producción, 50%). Devuelve las ventas
 *  hechas en esta revisión; cada una queda en el historial
 *  de hierro, en los contadores de venta y, en línea, en el
 *  registro de la tribu. */
export function marketAutoSell(
  s: GameState, now: number, d: Derived,
  rate = 1, opts: { log?: boolean } = {},
): MarketAutoSale[] {
  // Ronda 19 (MEDIA): la clave anti-repetición es la hora de
  // `now`; sin suelo, llamar con horas pasadas distintas
  // vendía una y otra vez en el mismo instante real (y a
  // precio premium histórico). La acción directa se acota a
  // la ventana de reloj; la simulación offline usa la
  // función interna con sus horas simuladas, no exportada.
  return marketAutoSellSim(s, clampClockNow(now), d, rate, opts);
}

function marketAutoSellSim(
  s: GameState, now: number, d: Derived,
  rate = 1, opts: { log?: boolean } = {},
): MarketAutoSale[] {
  const info = marketAutoInfo(s, now, d);
  if (!info.active) return [];
  const hour = Math.floor(now / 3_600_000);
  const sales: MarketAutoSale[] = [];
  for (const resource of MARKET_RESOURCES) {
    // Monotónica: una clave ya registrada en esta hora o en
    // una posterior (venta con el reloj adelantado dentro de
    // la ventana) no se reutiliza volviendo atrás.
    if ((s.marketAutoHour?.[resource] ?? -Infinity) >= hour) continue;
    const { price, premiumPct } = marketPrice(resource, now);
    if (premiumPct < info.minPremiumPct) continue;
    // Si se consume más de lo que se produce, no se vende:
    // ese excedente es la reserva de supervivencia.
    if (d.net[resource] < -0.01) continue;
    const surplus = Math.floor(
      s.resources[resource] - marketAutoReserve(s, resource, d),
    );
    if (surplus <= 0) continue;
    const qty = Math.min(
      Math.floor((surplus * info.surplusPct * rate) / 100),
      50 * info.level,
    );
    if (qty < MARKET_AUTO_MIN_QTY) continue;
    const iron = qty * price;
    s.resources[resource] -= qty;
    addIron(
      s, iron,
      `Venta automática del mercado: ${qty} de ${RESOURCE_NAMES[resource].toLowerCase()}`,
      now,
    );
    addGeneratedIron(s, iron);
    addEarnedIron(s, iron);
    s.counters.soldUnits += qty;
    if (!s.marketAutoHour) s.marketAutoHour = {};
    s.marketAutoHour[resource] = hour;
    s.marketAutoLast = { at: now, resource, qty, iron, premiumPct };
    if (opts.log !== false) {
      logEvent(
        s,
        `Los mercaderes vendieron ${qty} de ${RESOURCE_NAMES[resource].toLowerCase()} a buen precio (+${Math.round(premiumPct)}% sobre el precio base) por ${iron.toFixed(1)} de hierro.`,
      );
    }
    sales.push({ resource, qty, iron, premiumPct });
  }
  return sales;
}

// ------------------------------------------- cargos con función
// v0.571 (orden del usuario «hazlo» tras validar en código que
// Niñera, Padre, Policía, Heraldo y Guía solo ocupaban el
// puesto, como los mercaderes antes de la v0.561). Cada cargo
// actúa solo si está PRESENTE en su sala (llegado, sin break,
// sin visita al templo, ni caído/paciente/dormido), igual que
// los mercaderes; el nivel que cuenta es el de la sala con
// personal más alta de ese tipo.
// Ronda 14 (BAJA): y solo si la sala está OPERATIVA (con
// energía y sin ataque, cellOperative), como radio, mercado
// y tesorería. Sin energía o peleando, policías, Heraldo,
// Guía, Padre y niñeras no rinden. El llamante puede pasar
// powered/attacked ya calculados y excluir orcos concretos
// (la partida de expedición no se da el bono del Guía).
export interface RoleStaffInfo {
  /** Nivel de la sala con personal más alta (0 si nadie). */
  level: number;
  /** Trabajadores presentes en salas de ese tipo. */
  workers: number;
  /** Celda de esa sala (-1 si nadie). */
  cell: number;
}
export function roleStaffInfo(
  s: GameState, type: RoomType, now: number = Date.now(),
  opts?: OperativeOpts,
): RoleStaffInfo {
  let level = 0;
  let workers = 0;
  let cell = -1;
  const excluded = opts?.excludeOrcIds
    ? new Set(opts.excludeOrcIds) : null;
  let operative: { powered: Set<number>; attacked: Set<number> } | null = null;
  s.cells.forEach((room, i) => {
    if (!room || room.type !== type || room.ruined) return;
    const present = roomStaff(s, i).filter((o) =>
      orcArrived(o, now) && !excluded?.has(o.id)).length;
    if (present === 0) return;
    operative ??= operativeCells(s, now, opts);
    if (!operative.powered.has(i) || operative.attacked.has(i)) return;
    workers += Math.min(present, roomWorkerCap(type));
    if (room.level > level) {
      level = room.level;
      cell = i;
    }
  });
  return { level, workers, cell };
}

// Niñera (guardería, máx. 2): embarazo más probable,
// gestación+crianza más cortas y bebé con mejores habilidades.
export function nannyPregnancyChance(workers: number): number {
  return PREGNANCY_CHANCE + 0.06 * Math.min(2, Math.max(0, workers));
}
export function nannyGrowFactor(workers: number): number {
  return workers >= 2 ? 0.7 : workers >= 1 ? 0.85 : 1;
}
/** +1 en 2 habilidades al azar por niñera presente (topes:
 *  10, EFI 5). Muta y devuelve las stats del bebé. */
export function applyNannyStatBonus(
  stats: Record<Stat, number>, workers: number,
  rand: () => number = Math.random,
): Record<Stat, number> {
  const picks = 2 * Math.min(2, Math.max(0, workers));
  for (let n = 0; n < picks; n++) {
    // Reintenta si cae en una habilidad ya al tope.
    for (let attempt = 0; attempt < 8; attempt++) {
      const stat = STATS[Math.floor(rand() * STATS.length)]!;
      const cap = stat === "EFI" ? 5 : 10;
      if ((stats[stat] ?? 0) < cap) {
        stats[stat] = (stats[stat] ?? 0) + 1;
        break;
      }
    }
  }
  return stats;
}

// Padre (templo, 1): bendición más fuerte y visitas más
// frecuentes y con más felicidad.
export function priestBlessingHappiness(level: number, present: boolean): number {
  return 20 + (present ? 4 * Math.max(1, Math.min(5, level)) : 0);
}
export function priestVisitHappiness(level: number, present: boolean): number {
  return 8 + 2 * Math.max(1, Math.min(5, level)) + (present ? 4 : 0);
}
/** Con padre las visitas llegan cada 3-7 min x0,6. */
export const PRIEST_VISIT_INTERVAL_FACTOR = 0.6;

// Policía (prisión, máx. 2): más captura, venta más cara y
// menos fugas. Las fórmulas de captura/venta viven con las
// constantes de prisión (prisonCaptureChance/prisonerSellPrice
// con el nº de policías presentes).
/** Fuga por prisionero y hora según policías presentes. */
export function prisonerEscapeChancePerHour(police: number): number {
  return police >= 2 ? 0 : police >= 1 ? 0.01 : 0.03;
}
/** Revisión horaria de fugas (v0.571): solo en línea (el
 *  tick); sin conexión nadie se fuga. La primera revisión
 *  queda a una hora vista para no castigar al actualizar. */
export function updatePrisonEscapes(
  s: GameState, now: number, rand: () => number = Math.random,
): number {
  if ((s.prisoners ?? 0) < 1) {
    s.prisonEscapeCheckAt = undefined;
    return 0;
  }
  if (s.prisonEscapeCheckAt == null) {
    s.prisonEscapeCheckAt = now + 60 * 60_000;
    return 0;
  }
  if (now < s.prisonEscapeCheckAt) return 0;
  s.prisonEscapeCheckAt = now + 60 * 60_000;
  const police = roleStaffInfo(s, "prision", now).workers;
  const chance = prisonerEscapeChancePerHour(police);
  if (chance <= 0) return 0;
  let escaped = 0;
  for (let i = 0; i < (s.prisoners ?? 0); i++) {
    if (rand() < chance) escaped++;
  }
  if (escaped > 0) {
    s.prisoners = Math.max(0, (s.prisoners ?? 0) - escaped);
    logEvent(s, escaped === 1
      ? "¡Un prisionero se ha fugado de la prisión! Con policías presentes se fugan menos (con 2, nadie)."
      : `¡${escaped} prisioneros se han fugado de la prisión! Con policías presentes se fugan menos (con 2, nadie).`);
  }
  return escaped;
}

// Heraldo del clan (clanes, 1): defensa aliada más fuerte y
// misión semanal que rinde más hierro al reclamarla.
export function heraldDefenseBonusPct(level: number, present: boolean): number {
  return present ? 2 * Math.max(1, Math.min(5, level)) : 0;
}
/** Defensa aliada efectiva en combate: la del clan (tope
 *  +10%, como ya era) más el bono del Heraldo presente. */
export function effectiveClanDefensePct(
  s: GameState, now: number = Date.now(),
): number {
  const herald = roleStaffInfo(s, "clanes", now);
  return Math.min(10, Math.max(0, s.clanDefensePct ?? 0)) +
    heraldDefenseBonusPct(herald.level, herald.workers > 0);
}
export function heraldMissionBonusPct(level: number, present: boolean): number {
  return present ? 10 * Math.max(1, Math.min(5, level)) : 0;
}
/** Hierro extra al reclamar la misión semanal con Heraldo. */
export function heraldMissionBonusIron(
  s: GameState, missionIron: number, now: number = Date.now(),
): number {
  const herald = roleStaffInfo(s, "clanes", now);
  const pct = heraldMissionBonusPct(herald.level, herald.workers > 0);
  return Math.round(Math.max(0, missionIron) * pct / 100);
}

// Guía (expedición, 1): más botín y menos heridos según el
// nivel de la sala con Guía presente al salir.
export function guideLootBonusPct(guideLevel: number): number {
  return 10 * Math.max(0, Math.min(5, guideLevel));
}
export function guideInjuryFactor(guideLevel: number): number {
  return 1 - 0.1 * Math.max(0, Math.min(5, guideLevel));
}

// ------------------------------------------------- entrenamiento/estudio
// Al mandar un orco a entrenar/estudiar se cobra el oro DE UNA VEZ
// según el valor actual de sus habilidades elegibles (el nivel de
// sala descuenta coste y tiempo) y queda BLOQUEADO en la sala
// 60/50/42/35/30 min según el nivel (no se puede reasignar ni
// sacar). Al acabar, tirada según el nivel al pagar y queda
// libre; otra sesión = mandarlo y pagar de nuevo.
// Entrenamiento: FUE/AGI/EFI. Biblioteca: INT/CAR/SUE (mismo sistema).
// Tope 20 por stat: si la tirada cae en un stat al tope se devuelve
// el oro pagado.

export const TRAIN_HOUR_SEC = 3600;
export const STAT_CAP = 20;
/**
 * Coste y tiempo de entrenamiento/estudio (corrección de
 * auditoría 2026-12-21). Antes el coste dependía SOLO del nivel
 * de sala (13/26/46/72/104) y mejorar la sala castigaba: FUE en
 * gym nv1 costaba 13 con 100% y en nv5 costaba 104 con 50%, así
 * que lo óptimo era no mejorar el gimnasio. Ahora:
 * - El coste depende del valor actual de la habilidad que puede
 *   subir (media ponderada por las probabilidades renormalizadas
 *   entre las elegibles, porque la tirada es al azar): subir de
 *   1 a 2 es barato (~15 en sala nv1) y de 19 a 20 es caro
 *   (~320 en nv1). Fórmula: 8 + 6h + 0,55h² (h = habilidad).
 * - El nivel de sala REDUCE coste y tiempo: descuento del 9%
 *   por nivel (nv5 paga el 64%) y sesión de 60/50/42/35/30 min.
 * Se mantiene: +1 exacto, probabilidades 100 / 80-20 / 70-20-10 /
 * 60-25-15 / 50-30-20 renormalizadas entre elegibles y puerta de
 * nivel (nivel del orco > habilidad).
 * Tabla resultante (coste en oro, habilidad h -> h+1):
 *   h=1:  nv1 15 · nv2 13 · nv3 12 · nv4 11 · nv5 9   (60..30 min)
 *   h=5:  nv1 52 · nv2 47 · nv3 43 · nv4 38 · nv5 33
 *   h=10: nv1 123 · nv2 112 · nv3 101 · nv4 90 · nv5 79
 *   h=15: nv1 222 · nv2 202 · nv3 182 · nv4 162 · nv5 142
 *   h=19: nv1 321 · nv2 292 · nv3 263 · nv4 234 · nv5 205
 */
export const TRAIN_TIME_MIN: Record<number, number> = {
  1: 60, 2: 50, 3: 42, 4: 35, 5: 30,
};
export function trainDurationMin(level: number): number {
  return TRAIN_TIME_MIN[Math.max(1, Math.min(5, level))] ?? 60;
}
/** Coste base según el valor actual de la habilidad (sin el
 *  descuento por nivel de sala). */
export function trainCostForSkill(skill: number): number {
  const h = Math.max(0, Math.min(STAT_CAP, skill));
  return 8 + 6 * h + 0.55 * h * h;
}
/** Descuento de coste por nivel de sala: nv1 x1, nv5 x0,64. */
export function trainCostFactor(level: number): number {
  return 1 - 0.09 * (Math.max(1, Math.min(5, level)) - 1);
}
/** Coste de una sesión para este orco en esta sala: media
 *  ponderada (probabilidades renormalizadas) del coste de cada
 *  habilidad elegible, con el descuento por nivel de sala.
 *  0 si ninguna habilidad puede subir (no se cobra nada). */
export function trainCostFor(
  orc: Orc,
  type: "entrenamiento" | "biblioteca",
  level: number,
): number {
  const gate = trainingGate(orc, type, level).filter((g) => g.trainable);
  if (!gate.length) return 0;
  const outcomes = trainingOutcomes(type, level);
  let weight = 0;
  let weighted = 0;
  for (const g of gate) {
    const chance = outcomes.find((o) => o.stat === g.stat)?.chance ?? 0;
    weight += chance;
    weighted += chance * trainCostForSkill(g.current);
  }
  if (weight <= 0) return 0;
  return Math.max(1, Math.round((weighted / weight) * trainCostFactor(level)));
}

export interface TrainOutcome {
  stat: Stat;
  min: number;
  max: number;
  chance: number; // 0-100
}

/**
 * Tabla de entrenamiento/estudio (orden del usuario 2026-12-21):
 * cada sesión completada da EXACTAMENTE +1 en UNA habilidad al
 * azar (nunca +2/+3), con estas probabilidades por nivel de sala.
 * Solo entran en la tirada las habilidades elegibles por la puerta
 * de nivel (nivel del orco > habilidad actual y habilidad < 20);
 * las probabilidades se renormalizan entre las elegibles.
 */
export const TRAIN_TABLE: Record<
  "entrenamiento" | "biblioteca",
  Record<number, TrainOutcome[]>
> = {
  entrenamiento: {
    1: [{ stat: "FUE", min: 1, max: 1, chance: 100 }],
    2: [
      { stat: "FUE", min: 1, max: 1, chance: 80 },
      { stat: "AGI", min: 1, max: 1, chance: 20 },
    ],
    3: [
      { stat: "FUE", min: 1, max: 1, chance: 70 },
      { stat: "AGI", min: 1, max: 1, chance: 20 },
      { stat: "EFI", min: 1, max: 1, chance: 10 },
    ],
    4: [
      { stat: "FUE", min: 1, max: 1, chance: 60 },
      { stat: "AGI", min: 1, max: 1, chance: 25 },
      { stat: "EFI", min: 1, max: 1, chance: 15 },
    ],
    5: [
      { stat: "FUE", min: 1, max: 1, chance: 50 },
      { stat: "AGI", min: 1, max: 1, chance: 30 },
      { stat: "EFI", min: 1, max: 1, chance: 20 },
    ],
  },
  biblioteca: {
    1: [{ stat: "INT", min: 1, max: 1, chance: 100 }],
    2: [
      { stat: "INT", min: 1, max: 1, chance: 80 },
      { stat: "CAR", min: 1, max: 1, chance: 20 },
    ],
    3: [
      { stat: "INT", min: 1, max: 1, chance: 70 },
      { stat: "CAR", min: 1, max: 1, chance: 20 },
      { stat: "SUE", min: 1, max: 1, chance: 10 },
    ],
    4: [
      { stat: "INT", min: 1, max: 1, chance: 60 },
      { stat: "CAR", min: 1, max: 1, chance: 25 },
      { stat: "SUE", min: 1, max: 1, chance: 15 },
    ],
    5: [
      { stat: "INT", min: 1, max: 1, chance: 50 },
      { stat: "CAR", min: 1, max: 1, chance: 30 },
      { stat: "SUE", min: 1, max: 1, chance: 20 },
    ],
  },
};

export function isTrainingRoom(
  type: RoomType,
): type is "entrenamiento" | "biblioteca" {
  return type === "entrenamiento" || type === "biblioteca";
}

export function trainingOutcomes(
  type: "entrenamiento" | "biblioteca",
  level: number,
): TrainOutcome[] {
  return TRAIN_TABLE[type][Math.max(1, Math.min(5, level))] ?? TRAIN_TABLE[type][1]!;
}

/**
 * Una tirada de la tabla: exactamente +1 en una habilidad al azar.
 * Si se pasa `eligible`, solo entran esas habilidades y las
 * probabilidades se renormalizan entre ellas (p. ej. con FUE
 * bloqueada por nivel en un gym nv5, AGI 30 y EFI 20 pasan a
 * 60%/40%). Sin elegibles devuelve null.
 */
export function rollTraining(
  type: "entrenamiento" | "biblioteca",
  level: number,
  rng: () => number = Math.random,
  eligible?: ReadonlySet<Stat>,
): { stat: Stat; amount: number } | null {
  const outcomes = trainingOutcomes(type, level).filter(
    (o) => !eligible || eligible.has(o.stat),
  );
  if (outcomes.length === 0) return null;
  const total = outcomes.reduce((a, o) => a + o.chance, 0);
  let roll = rng() * total;
  let picked = outcomes[outcomes.length - 1]!;
  for (const outcome of outcomes) {
    roll -= outcome.chance;
    if (roll < 0) {
      picked = outcome;
      break;
    }
  }
  return { stat: picked.stat, amount: 1 };
}

export interface TrainResult {
  ok: boolean;
  stat?: Stat;
  amount?: number;
  cost: number;
  reason?: "gold" | "cap" | "level";
  requiredLevel?: number;
}

/**
 * Puerta de nivel para entrenar (orden del usuario 2026-12-21):
 * cada +1 de habilidad exige que el nivel del orco sea mayor que
 * el valor actual de esa habilidad (nivel requerido = habilidad
 * actual + 1), así una habilidad nunca supera el nivel del orco
 * entrenando y no quedan entrenando siempre. Un orco nivel 1 no
 * entrena nada: primero sube de nivel trabajando. Las habilidades
 * iniciales altas no se reducen, pero no se pueden entrenar hasta
 * que el nivel del orco supere su valor.
 */
export interface TrainGate {
  stat: Stat;
  current: number;
  requiredLevel: number;
  trainable: boolean;
}

export function trainingGate(
  orc: Orc,
  type: "entrenamiento" | "biblioteca",
  level: number,
): TrainGate[] {
  return trainingOutcomes(type, level).map((outcome) => {
    const current = orc.stats[outcome.stat] ?? 0;
    return {
      stat: outcome.stat,
      current,
      requiredLevel: Math.max(2, current + 1),
      trainable:
        orc.level >= 2 && current < orc.level && current < STAT_CAP,
    };
  });
}

/** ¿Puede este orco ganar algo entrenando en esta sala ahora? */
export function canTrain(
  orc: Orc,
  type: "entrenamiento" | "biblioteca",
  level: number,
): boolean {
  return trainingGate(orc, type, level).some((g) => g.trainable);
}

/** Resuelve el fin de una sesión de entrenamiento/estudio ya PAGADA
 *  por adelantado: tirada al azar según el nivel de sala al pagar,
 *  solo entre las habilidades elegibles por la puerta de nivel
 *  (probabilidades renormalizadas), y exactamente +1. Si al
 *  resolver ya no queda ninguna elegible, se devuelve el oro. El
 *  orco queda libre: otra hora exige mandarlo (y pagar) de nuevo. */
export function resolveTrainingHour(
  s: GameState,
  orc: Orc,
  roomType: "entrenamiento" | "biblioteca",
  level: number,
  paid: number,
  now: number,
  rng: () => number = Math.random,
  fx = true,
): TrainResult {
  const studying = roomType === "biblioteca";
  const gate = trainingGate(orc, roomType, level);
  const eligible = new Set(gate.filter((g) => g.trainable).map((g) => g.stat));
  const rolled = rollTraining(roomType, level, rng, eligible);
  if (!rolled) {
    const first = gate.slice().sort((a, b) => a.requiredLevel - b.requiredLevel)[0]!;
    if (paid > 0) addIron(s, paid, `Devolución: ${orc.name} no pudo ${studying ? "estudiar" : "entrenar"}`, now);
    logEvent(
      s,
      `${orc.name} necesita nivel ${first.requiredLevel} para subir ${first.stat} (nivel ${orc.level}, ${first.stat} en ${first.current}): no gana nada${paid > 0 ? ` y se le devuelven los ${paid} de hierro pagados` : ""}. Sube de nivel trabajando primero.`,
    );
    return {
      ok: false, stat: first.stat, amount: 0, cost: paid,
      reason: "level", requiredLevel: first.requiredLevel,
    };
  }
  const { stat } = rolled;
  const current = orc.stats[stat] ?? 0;
  const gain = 1;
  orc.stats[stat] = current + gain;
  s.counters.trained = (s.counters.trained ?? 0) + 1;
  if (studying) orc.studySessions = (orc.studySessions ?? 0) + 1;
  else orc.trainSessions = (orc.trainSessions ?? 0) + 1;
  recordRoomEvent(s, roomType, "sesion", now, orc, orc.room ?? undefined);
  logEvent(
    s,
    studying
      ? `${orc.name} termina de estudiar: +${gain} ${stat} (ahora ${orc.stats[stat]}).`
      : `${orc.name} termina de entrenar: +${gain} ${stat} (ahora ${orc.stats[stat]}).`,
  );
  if (fx) {
    s.trainFx = [
      ...(s.trainFx ?? []),
      {
        id: now * 100 + orc.id + Math.floor(Math.random() * 90),
        orcId: orc.id, stat, amount: gain, at: now,
      },
    ].slice(-16);
  }
  return { ok: true, stat, amount: gain, cost: paid };
}

/** Manda un orco a entrenar/estudiar: cobra el oro DE UNA VEZ según
 *  el nivel de la sala y lo deja bloqueado 1 hora en la sala. */
export function startTraining(
  s: GameState, orc: Orc, cell: number, now: number,
): ActionResult {
  // Ronda 20: `now` pasado dejaba trainEndsAt ya vencido y
  // la sesión se resolvía al instante en el tick siguiente.
  return startTrainingSim(s, orc, cell, clampClockNow(now));
}
function startTrainingSim(
  s: GameState, orc: Orc, cell: number, now: number,
): ActionResult {
  const room = s.cells[cell];
  if (!room || !isTrainingRoom(room.type)) {
    return { ok: false, msg: "Esa sala no es de entrenamiento." };
  }
  if (room.ruined) {
    return { ok: false, msg: `${ROOMS[room.type].name} está arruinada: reconstrúyela primero.` };
  }
  // Ronda 15 (BAJA): entrenar/estudiar exige la sala
  // operativa (con energía y sin ataque), como
  // armería/laboratorio desde la ronda 14. Sin eso se
  // cobraba y bloqueaba al orco en una sala apagada o
  // peleando. Ronda 16: puerta ESTRICTA — la sala vacía en
  // standby no basta, tiene que haber energía real para
  // ocuparla contando que el orco deja su puesto actual.
  if (!cellOperativeStrict(s, cell, now, { excludeOrcIds: [orc.id] })) {
    return {
      ok: false,
      msg: `${ROOMS[room.type].name} no está operativa (sin energía o bajo ataque): no se puede ${room.type === "biblioteca" ? "estudiar" : "entrenar"} ahora.`,
    };
  }
  if (orc.down) {
    return { ok: false, msg: `${orc.name} está caído: usa una poción de salud en su ficha para revivirlo primero.` };
  }
  if (orc.medical) {
    return { ok: false, msg: `${orc.name} está curándose en la enfermería o el hospital: volverá a su sala al recuperarse.` };
  }
  if (orcMothering(orc)) {
    return { ok: false, msg: orcPregnant(orc)
      ? `${orc.name} está embarazada: no puede trabajar hasta dar a luz y cuidar a su bebé en la guardería.`
      : `${orc.name} está cuidando a su bebé en la guardería: volverá a su puesto cuando tenga edad adecuada.` };
  }
  if (orcLocked(orc, now)) {
    return { ok: false, msg: `${orc.name} está bloqueado entrenando hasta que acabe la hora.` };
  }
  // Ronda 19 (MEDIA): la llamada directa saltaba la puerta
  // de ocupación de assignOrc: un orco de expedición (o
  // excavando, rompiendo el piso, durmiendo, de break,
  // defendiendo, en melee, rescatando, de enfermera fuera,
  // borracho, en el templo, de patrulla o en romance)
  // entrenaba en paralelo y cobraba la sesión y el botín.
  // Sin exenciones: por assignOrc la patrulla ya viene
  // cancelada limpiamente antes de llegar aquí.
  const busy = orcBusyReason(s, orc, now);
  if (busy) {
    return {
      ok: false,
      msg: `${orc.name} ${busy}: no puede ${room.type === "biblioteca" ? "estudiar" : "entrenar"} ahora.`,
    };
  }
  if (orc.room !== cell && roomStaff(s, cell).length >= roomWorkerCap(room.type)) {
    const cap = roomWorkerCap(room.type);
    const role = ROOM_ROLE[room.type];
    return {
      ok: false,
      msg: `${ROOMS[room.type].name} está llena: solo ${cap} ${cap === 1 ? "trabajador" : "trabajadores"}${role ? ` (${role})` : ""}.`,
    };
  }
  // Puerta de nivel: si ninguna habilidad de la sala puede subir,
  // no se manda ni se cobra nada.
  if (!canTrain(orc, room.type, room.level)) {
    const gate = trainingGate(orc, room.type, room.level)
      .slice()
      .sort((a, b) => a.requiredLevel - b.requiredLevel)[0]!;
    return {
      ok: false,
      msg: orc.level < 2
        ? `${orc.name} es nivel 1 y aún no puede entrenar: primero sube de nivel trabajando en una sala.`
        : `${orc.name} necesita nivel ${gate.requiredLevel} para subir ${gate.stat} (nivel ${orc.level}, ${gate.stat} en ${gate.current}). No se cobra nada: sube de nivel trabajando primero.`,
    };
  }
  const cost = trainCostFor(orc, room.type, room.level);
  const minutes = trainDurationMin(room.level);
  if (s.resources.hierro < cost) {
    return {
      ok: false,
      msg: room.type === "biblioteca"
        ? `Sin hierro para hacer estudiar a ${orc.name}: cuesta ${cost} de hierro por adelantado.`
        : `Sin hierro para entrenar a ${orc.name}: cuesta ${cost} de hierro por adelantado.`,
    };
  }
  addIron(s, -cost, room.type === "biblioteca" ? `Estudio de ${orc.name}` : `Entrenamiento de ${orc.name}`, now);
  orc.onBreak = false;
  orc.breakUntil = null;
  orc.arrivesAt = orc.room === cell ? null : now + travelMs(orc.room, cell);
  orc.room = cell;
  orc.train = 0;
  orc.trainEndsAt = now + minutes * 60_000;
  orc.trainPaid = cost;
  orc.trainLevel = room.level;
  logEvent(
    s,
    room.type === "biblioteca"
      ? `${orc.name} empieza a estudiar (-${cost} hierro), bloqueado ${minutes} min.`
      : `${orc.name} empieza a entrenar (-${cost} hierro), bloqueado ${minutes} min.`,
  );
  return {
    ok: true,
    msg: room.type === "biblioteca"
      ? `${orc.name} estudia ${minutes} min (-${cost} hierro). Queda bloqueado.`
      : `${orc.name} entrena ${minutes} min (-${cost} hierro). Queda bloqueado.`,
  };
}

// ---------------------------------------------------------------- tick

/** Umbral de la radio (corrección 2026-12-21: antes 240, un
 *  candidato cada ~5 min con un orco y la lista de 5 se llenaba
 *  en <30 min). Con 900: CAR 5 ~20 min/candidato (5 en ~100 min),
 *  CAR 9 ~16 min (5 en ~79 min), dos orcos CAR 5+7 ~9 min. */
export const RADIO_THRESHOLD = 900;
// XP de orco por minuto trabajando en una sala con energía
// (sin sala, sin energía, en dormitorio o de break: 0). Para /docs.
export const ORC_XP_PER_MIN = 5;
// XP por minuto entrenando/estudiando (orden del usuario
// 2026-12-21: entrenar no debe subir mucho XP). Antes el gym y
// la biblioteca daban los mismos 5/min que trabajar: una sesión
// de 30-60 min daba 150-300 XP. Ahora 0,5/min (10 veces menos
// que trabajar): una sesión completa da 15-30 XP y el nivel se
// sube trabajando, como manda la puerta de nivel.
export const TRAIN_XP_PER_MIN = 0.5;

/** Aceleración de la radio por nivel (v0.581): cada nivel
 *  multiplica la señal x1,4, igual que la producción
 *  (UPGRADE_PROD_MULT). Nv1 x1, nv5 x3,84: un orco CAR 5 pasa
 *  de ~20 min/candidato a ~5 min. */
export function radioLevelMult(level: number): number {
  return Math.pow(UPGRADE_PROD_MULT, Math.max(1, Math.min(5, level)) - 1);
}

/** Puntos de señal por segundo que suma la radio AHORA: solo los
 *  trabajadores que ya llegaron a la radio, con energía y sin
 *  estar bajo ataque. Es la misma tasa que usa el tick y la que
 *  muestra la barra: el progreso (radioProgress / RADIO_THRESHOLD)
 *  es el avance real hasta el próximo candidato, y si cambia el
 *  personal la barra no salta, solo cambia la velocidad. */
export function radioRatePerSec(
  s: GameState, now: number = Date.now(), powered?: Set<number>,
): number {
  const attacked = attackedCells(s);
  let rate = 0;
  s.cells.forEach((room, cell) => {
    if (!room || room.type !== "radio" || room.ruined) return;
    if (attacked.has(cell)) return;
    if (powered && !powered.has(cell)) return;
    // Radio nivel 5 sin oro: capta a mitad de velocidad.
    const goldFactor =
      goldUpkeepPerMin(room) > 0 && s.resources.oro <= 0.01 ? 0.5 : 1;
    for (const o of roomWorkers(s, cell)) {
      if (!orcArrived(o, now) || orcOnBreak(o)) continue;
      rate += goldFactor * radioLevelMult(room.level) *
        (0.5 + 0.05 * effectiveStat(o, "CAR")) *
        efficiencyFactor(o) * healthFactor(o) * fatigueFactor(o);
    }
  });
  return rate;
}

/** Segundos estimados hasta el próximo candidato con el personal
 *  actual (Infinity si la señal no avanza: sin trabajadores
 *  presentes, sin energía, bajo ataque o lista llena). */
export function radioEtaSec(
  s: GameState, now: number = Date.now(), powered?: Set<number>,
): number {
  if ((s.candidates?.length ?? 0) >= MAX_CANDIDATES) return Infinity;
  const rate = radioRatePerSec(s, now, powered);
  if (rate <= 0) return Infinity;
  return Math.max(0, (RADIO_THRESHOLD - s.radioProgress) / rate);
}

/** El herido corre: llega a la enfermería 1,6 veces más rápido
 *  que caminando a un puesto normal. */
export const FLEE_SPEED_MULT = 1.6;

/** Enfermería disponible para un herido: construida, no
 *  arruinada, con cupo (médicos + pacientes + caídos < 4) y
 *  operativa de verdad (ronda 18: médico presente, energía
 *  real y sin ataque, medicalRoomOperative; antes bastaba
 *  powered en standby y nadie curaba allí). La más cercana;
 *  a igual distancia, la de mayor nivel. Null si no hay.
 *  excludeOrcId: el herido que va a entrar no cuenta como
 *  médico ni alimenta la sala desde su puesto anterior. */
export function findInfirmary(
  s: GameState, fromCell: number | null, now: number,
  excludeOrcId?: number,
): number | null {
  let best: number | null = null;
  let bestScore = Infinity;
  s.cells.forEach((room, cell) => {
    if (!room || room.type !== "enfermeria" || room.ruined) return;
    if (!medicalRoomOperative(s, cell, now, excludeOrcId)) return;
    if (roomOrcs(s, cell).filter((o) => o.id !== excludeOrcId).length >=
        MAX_WORKERS + 2) return;
    const score = travelMs(fromCell, cell) - room.level * 1000;
    if (score < bestScore) {
      bestScore = score;
      best = cell;
    }
  });
  return best;
}

/** Hospital disponible para un herido o un caído (v0.384):
 *  operativo de verdad (ronda 18: personal presente,
 *  energía real y sin ataque) y menos de 3 pacientes. */
export function findHospital(
  s: GameState, fromCell: number | null, now: number,
  excludeOrcId?: number,
): number | null {
  let best: number | null = null;
  let bestScore = Infinity;
  s.cells.forEach((room, cell) => {
    if (!room || room.type !== "hospital" || room.ruined) return;
    if (!medicalRoomOperative(s, cell, now, excludeOrcId)) return;
    if (hospitalPatientCount(s, cell) >= HOSPITAL_MAX_PATIENTS) return;
    const score = travelMs(fromCell, cell) - room.level * 1000;
    if (score < bestScore) {
      bestScore = score;
      best = cell;
    }
  });
  return best;
}

/** Manda al orco herido a curarse: hospital si hay uno con
 *  personal y sitio (cura más rápido), si no enfermería.
 *  Devuelve true si salió corriendo (o ya estaba en ella y pasa
 *  a paciente). Sin enfermería disponible devuelve false y el
 *  orco sigue donde estaba. */
export function sendToInfirmary(
  s: GameState, orc: Orc, fromCell: number | null, now: number,
): boolean {
  return sendToInfirmarySim(s, orc, fromCell, clampClockNow(now));
}
function sendToInfirmarySim(
  s: GameState, orc: Orc, fromCell: number | null, now: number,
): boolean {
  if (orc.down || orc.medical) return false;
  // Ronda 18 (BAJA): solo un herido de verdad se hace
  // paciente. A vida completa, «curarse» era un refugio:
  // el paciente sale de los defensores y el enemigo no le
  // pega (hitOrc ignora a los medical).
  if (orc.health >= orc.maxHealth) return false;
  // Ronda 19 (MEDIA): puerta de ocupación. Un herido de
  // expedición/excavación/rotura (o entrenando bloqueado,
  // rescatando, de enfermera fuera, borracho, en el templo,
  // de patrulla, en romance o en la guardería) no se cura
  // en la enfermería en paralelo a esa actividad. Las
  // exenciones son las del diseño: huir del combate
  // (defensa/melee) y dejar el descanso (break/sueño) para
  // curarse; al salir se limpian esos estados.
  if (orcBusyReason(s, orc, now, {
    except: new Set(["defending", "melee", "break", "sleep"]),
  })) return false;
  const fleeCommit = () => {
    orc.defending = false;
    orc.meleePost = null;
    orc.sleeping = false;
  };
  // Ya está en enfermería u hospital (personal herido): paciente.
  const current = fromCell !== null ? s.cells[fromCell] : null;
  // Personal herido en un hospital LLENO (v0.443): no se suma
  // como paciente por encima del tope; va a la enfermería si
  // hay una con sitio, y si no, sigue en su puesto (caerá y
  // entrará por rescate cuando haya camilla libre).
  if (current?.type === "hospital" && !current.ruined &&
      fromCell !== null &&
      hospitalPatientCount(s, fromCell) - (orc.down ? 1 : 0) >=
        HOSPITAL_MAX_PATIENTS) {
    const inf = findInfirmary(s, fromCell, now, orc.id);
    if (inf === null) return false;
    orc.returnRoom = fromCell;
    orc.room = inf;
    orc.medical = "toInfirmary";
    orc.arrivesAt = now + Math.round(travelMs(fromCell, inf) / FLEE_SPEED_MULT);
    orc.dotDps = 0;
    orc.dotUntil = 0;
    orc.stunUntil = 0;
    orc.train = 0;
    orc.onBreak = false;
    orc.breakUntil = null;
    fleeCommit();
    logEvent(s, `${orc.name}, muy herido, corre a la enfermería a curarse: el hospital está lleno.`);
    return true;
  }
  // Ronda 18: hacerse paciente en la propia sala exige la
  // misma puerta que venir de fuera (otro personal que
  // cure, energía real y sin ataque); si no, sigue en su
  // puesto y defiende, no se refugia en la camilla.
  if ((current?.type === "enfermeria" || current?.type === "hospital") &&
      !current.ruined && fromCell !== null &&
      medicalRoomOperative(s, fromCell, now, orc.id)) {
    orc.returnRoom = fromCell;
    orc.room = fromCell;
    orc.medical = "recovering";
    orc.arrivesAt = null;
    orc.dotDps = 0;
    orc.dotUntil = 0;
    orc.stunUntil = 0;
    orc.onBreak = false;
    orc.breakUntil = null;
    fleeCommit();
    logEvent(s, `${orc.name}, muy herido, se tumba en una camilla ${current.type === "hospital" ? "del hospital" : "de la enfermería"}.`);
    return true;
  }
  const cell = findHospital(s, fromCell, now, orc.id) ??
    findInfirmary(s, fromCell, now, orc.id);
  if (cell === null) return false;
  orc.returnRoom = fromCell;
  orc.room = cell;
  orc.medical = "toInfirmary";
  orc.arrivesAt = now + Math.round(travelMs(fromCell, cell) / FLEE_SPEED_MULT);
  orc.dotDps = 0;
  orc.dotUntil = 0;
  orc.stunUntil = 0;
  orc.train = 0;
  orc.onBreak = false;
  orc.breakUntil = null;
  fleeCommit();
  const dest = s.cells[cell];
  logEvent(s, `${orc.name}, muy herido, corre ${dest?.type === "hospital" ? "al hospital" : "a la enfermería"} a curarse.`);
  return true;
}

/** Personal del hospital disponible y de humor (v0.384):
 *  presente, sin break, con felicidad 50+ y vida decente.
 *  Ordenado para que salga antes el enfermero/a (menor INT)
 *  y el médico se quede atendiendo. */
export function hospitalStaffAvailable(
  s: GameState, cell: number, now: number,
): Orc[] {
  return roomStaff(s, cell)
    .filter((o) => orcArrived(o, now) && o.happiness >= 50 &&
      o.health > o.maxHealth * 0.3 && !orcLocked(o, now))
    .sort((a, b) => (a.stats.INT ?? 0) - (b.stats.INT ?? 0));
}

/**
 * Hospital en marcha (v0.384, cada tick): el personal de
 * humor busca a los orcos caídos y los lleva en camilla al
 * hospital (máx. 3 pacientes por hospital); los enfermeros
 * atienden también a los heridos de la enfermería cuando no
 * hay caídos que rescatar. Sin hospital, personal o humor,
 * el caído sigue esperando una poción, como antes.
 */
export function hospitalTick(s: GameState, now: number, powered: Set<number>) {
  // 1) Rescates en curso: recoger al caído y llevarlo.
  for (const rescuer of s.orcs) {
    if (rescuer.rescueTargetId == null) continue;
    const target = s.orcs.find((o) => o.id === rescuer.rescueTargetId);
    const hospitalCell = rescuer.rescueHospitalCell ?? rescuer.room;
    const hospital = hospitalCell !== null ? s.cells[hospitalCell] : null;
    const cancel = () => {
      rescuer.rescueTargetId = null;
      rescuer.rescueHospitalCell = null;
      if (target && target.rescuedById === rescuer.id) {
        target.rescuedById = null;
        if (target.down) {
          target.room = rescuer.room;
          target.arrivesAt = null;
        }
      }
      rescuer.arrivesAt = null;
    };
    if (!target || rescuer.down || rescuer.medical || !hospital ||
        hospitalCell === null ||
        hospital.type !== "hospital" || hospital.ruined) {
      cancel();
      continue;
    }
    if (!target.down) {
      // Lo revivieron con una poción: el personal vuelve.
      logEvent(s, `${target.name} ya no está caído: ${rescuer.name} vuelve al hospital.`);
      cancel();
      continue;
    }
    if (!orcArrived(rescuer, now)) continue;
    if (target.rescuedById == null) {
      // Llegó junto al caído: lo carga en la camilla.
      target.rescuedById = rescuer.id;
      if (target.returnRoom == null) target.returnRoom = target.room;
      const travel = Math.round(travelMs(target.room ?? hospitalCell, hospitalCell) * 1.2);
      target.room = hospitalCell;
      target.arrivesAt = now + travel;
      rescuer.arrivesAt = now + travel;
      logEvent(s, `${rescuer.name} recogió a ${target.name} y lo lleva en camilla al hospital.`);
    } else {
      // Llegaron al hospital: a la camilla y a curarse.
      target.down = false;
      target.health = Math.max(1, Math.round(target.maxHealth * 0.05));
      target.medical = "recovering";
      target.rescuedById = null;
      target.arrivesAt = null;
      target.onBreak = false;
      target.breakUntil = null;
      target.noRestSpot = false;
      rescuer.rescueTargetId = null;
      rescuer.rescueHospitalCell = null;
      rescuer.arrivesAt = null;
      logEvent(s, `${target.name} ya está en una camilla del hospital: empieza a curarse.`);
    }
  }
  // 2) Enfermeros atendiendo en la enfermería: volver si ya
  // no hay pacientes, si el hospital se arruinó o si aparece
  // un caído que rescatar y nadie más puede ir.
  const downWaiting = s.orcs.filter((o) =>
    o.down && o.rescuedById == null &&
    !s.orcs.some((r) => r.rescueTargetId === o.id));
  for (const nurse of s.orcs) {
    if (nurse.nurseHomeCell == null) continue;
    const home = s.cells[nurse.nurseHomeCell];
    const here = nurse.room !== null ? s.cells[nurse.room] : null;
    const patientsHere = nurse.room !== null
      ? s.orcs.some((o) => o.room === nurse.room && o.medical === "recovering")
      : false;
    const neededForRescue = downWaiting.length > 0 && home &&
      hospitalPatientCount(s, nurse.nurseHomeCell) < HOSPITAL_MAX_PATIENTS &&
      hospitalStaffAvailable(s, nurse.nurseHomeCell, now).length === 0;
    if (nurse.down || nurse.medical || !home || home.ruined ||
        !here || here.type !== "enfermeria" || !patientsHere ||
        neededForRescue) {
      const backCell = nurse.nurseHomeCell;
      nurse.nurseHomeCell = null;
      if (!nurse.down && !nurse.medical && home && !home.ruined) {
        nurse.arrivesAt = now + travelMs(nurse.room, backCell);
        nurse.room = backCell;
        if (!patientsHere && !neededForRescue)
          logEvent(s, `${nurse.name} termina de atender en la enfermería y vuelve al hospital.`);
        else if (neededForRescue)
          logEvent(s, `${nurse.name} vuelve al hospital: hay un orco caído que rescatar.`);
      }
    }
  }
  // 3) Nuevos rescates: caídos sin nadie yendo a buscarlos.
  for (const down of downWaiting) {
    if (down.room === null) continue;
    const downRoom = s.cells[down.room];
    if (downRoom?.type === "hospital") continue;
    let bestRescuer: Orc | null = null;
    let bestCell: number | null = null;
    let bestScore = Infinity;
    s.cells.forEach((room, cell) => {
      if (!room || room.type !== "hospital" || room.ruined) return;
      if (!powered.has(cell) || roomUnderAttack(s, cell)) return;
      if (hospitalPatientCount(s, cell) >= HOSPITAL_MAX_PATIENTS) return;
      const staff = hospitalStaffAvailable(s, cell, now);
      if (staff.length === 0) return;
      const score = travelMs(cell, down.room ?? cell);
      if (score < bestScore) {
        bestScore = score;
        bestRescuer = staff[0] ?? null;
        bestCell = cell;
      }
    });
    if (bestRescuer && bestCell !== null) {
      const rescuer: Orc = bestRescuer;
      rescuer.rescueTargetId = down.id;
      rescuer.rescueHospitalCell = bestCell;
      rescuer.arrivesAt = now + travelMs(bestCell, down.room);
      logEvent(s, `${rescuer.name}, del hospital, va a buscar a ${down.name}, caído${downRoom ? ` en ${ROOMS[downRoom.type].name}` : ""}, para llevarlo al hospital.`);
    }
  }
  // 4) Enfermero/a a la enfermería: si hay heridos allí, no
  // hay caídos esperando rescate y el hospital no se queda
  // sin personal con pacientes.
  if (downWaiting.length > 0) return;
  s.cells.forEach((room, cell) => {
    if (!room || room.type !== "hospital" || room.ruined) return;
    if (!powered.has(cell) || roomUnderAttack(s, cell)) return;
    const staff = hospitalStaffAvailable(s, cell, now);
    if (staff.length === 0) return;
    if (hospitalPatientCount(s, cell) > 0 && staff.length < 2) return;
    for (let i = 0; i < s.cells.length; i++) {
      const inf = s.cells[i];
      if (!inf || inf.type !== "enfermeria" || inf.ruined) continue;
      if (!powered.has(i) || roomUnderAttack(s, i)) continue;
      const patients = s.orcs.some((o) =>
        o.room === i && o.medical === "recovering");
      if (!patients) continue;
      const already = s.orcs.some((o) =>
        o.room === i && o.nurseHomeCell === cell);
      if (already) continue;
      const nurse = staff[0]!;
      // Ronda 18: la enfermería de destino tiene que tener
      // energía REAL al ocuparla la enfermera; powered en
      // standby (solo pacientes, energía 0) no basta para
      // curar y la enfermera abandonaba el hospital gratis.
      if (!strictPoweredCells(s, now, [i], [nurse.id]).has(i)) continue;
      nurse.nurseHomeCell = cell;
      nurse.arrivesAt = now + travelMs(cell, i);
      nurse.room = i;
      logEvent(s, `${nurse.name}, enfermero/a del hospital, va a atender a los heridos de la enfermería.`);
      break;
    }
  });
}

/** El orco cae a 0 de vida: queda tirado en el piso de la sala
 *  donde estaba hasta que el jugador use una poción de vida. */
export function knockDownOrc(s: GameState, orc: Orc, cell: number | null) {
  if (orc.down) return;
  if (orc.trainEndsAt != null && (orc.trainPaid ?? 0) > 0) {
    addIron(s, orc.trainPaid ?? 0, `Devolución: ${orc.name} cayó entrenando/estudiando`);
  }
  orc.down = true;
  orc.health = 0;
  orc.medical = null;
  orc.returnRoom = cell;
  orc.room = cell;
  orc.arrivesAt = null;
  orc.trainEndsAt = null;
  orc.trainPaid = 0;
  orc.train = 0;
  orc.dotDps = 0;
  orc.dotUntil = 0;
  orc.stunUntil = 0;
  orc.onBreak = false;
  orc.breakUntil = null;
  orc.rescueTargetId = null;
  orc.rescueHospitalCell = null;
  orc.nurseHomeCell = null;
  orc.drunkUntil = null;
  orc.noRestSpot = false;
  orc.restlessMin = 0;
  for (const o of s.orcs) o.happiness = Math.max(0, o.happiness - 5);
  const room = cell !== null ? s.cells[cell] : null;
  logEvent(
    s,
    `¡${orc.name} cayó${room ? ` en ${ROOMS[room.type].name}` : ""}! Queda tirado en el piso: usa una poción de salud en su ficha para revivirlo.`,
  );
}

/** Tras un golpe de enemigo: si quedó a 0 cae; si quedó con vida
 *  muy baja (LOW_HEALTH_FRAC) y no está bloqueado entrenando,
 *  corre a la enfermería si hay una disponible. Sin enfermería
 *  sigue peleando (solo cae a 0). Devuelve qué pasó. */
export function afterEnemyDamage(
  s: GameState, orc: Orc, cell: number | null, now: number,
): "down" | "fled" | "stays" {
  if (orc.down) return "down";
  if (orc.health <= 0) {
    knockDownOrc(s, orc, cell);
    return "down";
  }
  if (
    orc.health <= orc.maxHealth * LOW_HEALTH_FRAC &&
    !orcLocked(orc, now) &&
    !orc.medical
  ) {
    if (sendToInfirmarySim(s, orc, cell, now)) return "fled";
  }
  return "stays";
}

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


/** Mayordomo (v0.470): estado para la UI. Activo solo si está
 *  activado, la sala no está arruinada, tiene energía, el
 *  mayordomo está presente trabajando y hay oro. Sin cumplir
 *  todo eso no cobra ni automatiza. */
export interface ButlerStatus {
  cell: number | null;
  room: Room | null;
  orc: Orc | null;
  active: boolean;
  reason: "active" | "paused" | "no_room" | "ruined" | "no_staff" |
    "no_energy" | "no_gold";
  settings: ButlerSettings;
}
export function butlerStatus(
  s: GameState, now: number = Date.now(), d?: Derived,
): ButlerStatus {
  const settings = sanitizeButler(s, now);
  const cell = s.cells.findIndex((r) => r?.type === "mayordomo");
  if (cell < 0) {
    return { cell: null, room: null, orc: null, active: false,
      reason: "no_room", settings };
  }
  const room = s.cells[cell]!;
  const derivedNow = d ?? derived(s, now);
  const orc = (derivedNow.workersByCell.get(cell) ?? [])[0] ?? null;
  const reason: ButlerStatus["reason"] = !settings.enabled ? "paused"
    : room.ruined ? "ruined"
    : !orc ? "no_staff"
    : !derivedNow.powered.has(cell) ? "no_energy"
    : s.resources.oro <= 0.01 ? "no_gold"
    : "active";
  return { cell, room, orc, active: reason === "active", reason, settings };
}

/** Anota la parte del upkeep que pagó el Mayordomo hoy. */
export function noteButlerGoldPaid(
  s: GameState, d: Derived, upkeep: number, now: number,
) {
  if (!(upkeep > 0) || d.butlerGoldUpkeep <= 0 || d.goldUpkeep <= 0) return;
  const settings = sanitizeButler(s, now);
  const day = utcDayKey(now);
  if (settings.day !== day) {
    settings.day = day;
    settings.goldPaidToday = 0;
  }
  settings.goldPaidToday += upkeep * (d.butlerGoldUpkeep / d.goldUpkeep);
}

function butlerLog(s: GameState, now: number, text: string) {
  const settings = sanitizeButler(s, now);
  settings.log = [...settings.log, { at: now, text }].slice(-12);
  // v0.483 (orden del usuario): el Mayordomo DICE en su
  // burbuja lo que mandó hacer, no solo lo anota en su panel.
  // Varias órdenes en el mismo tick se encolan de una en una
  // (máx. una en espera: la última manda).
  const butler = s.orcs.find((o) =>
    o.room !== null && s.cells[o.room]?.type === "mayordomo" &&
    !s.cells[o.room]?.ruined && !o.down && !o.medical);
  if (!butler) return;
  const mine = (s.chatFx ?? []).filter((fx) => fx.orcId === butler.id && fx.text);
  const lastAt = mine.reduce((a, fx) => Math.max(a, fx.at), 0);
  const at = Math.max(now, lastAt + 1800);
  const fx: ChatFx = {
    id: at * 100 + butler.id + 77, orcId: butler.id, phrase: 0,
    at: Math.min(at, now + 1800), room: "mayordomo", text,
  };
  s.chatFx = [...(s.chatFx ?? []).filter((f) =>
    !(f.orcId === butler.id && f.text && f.at > now)), fx].slice(-16);
}

/** Orcos que el Mayordomo puede gestionar según su nivel:
 *  primero los sin sala, luego por id (determinista). */
function butlerManaged(s: GameState, butlerId: number, level: number): Orc[] {
  return s.orcs
    .filter((o) => o.id !== butlerId)
    .sort((a, b) =>
      (a.room === null ? 0 : 1) - (b.room === null ? 0 : 1) || a.id - b.id)
    .slice(0, mayordomoManagedCap(level));
}

const BUTLER_SKIP_ROOMS: RoomType[] = [
  "almacen", "estar", "dormitorio", "mayordomo",
];
const BUTLER_ESSENTIAL: Partial<Record<RoomType, number>> = {
  generador: 90, cocina: 85, destileria: 85, granja: 70,
  invernadero: 70, enfermeria: 65, hospital: 65, mina: 60,
  forja: 55, taller: 55, torre: 50, radio: 45, fundicion: 40,
  // v0.551: clanes/prisión/tabernero/entrenamiento salían SIN
  // USO: el Mayordomo los puntúa como puestos de verdad.
  prision: 45, clanes: 45, cerveceria: 45, armeria: 35,
  entrenamiento: 35, biblioteca: 30,
};
/** Puestos de servicio que se ocupan aunque la sala esté sin
 *  energía (v0.551): sin tabernero la taberna no abre y sin
 *  Heraldo/policías esas salas no hacen nada; el orco espera
 *  en su puesto a que vuelva la energía. */
// v0.583: el Mayordomo también es puesto de servicio único:
// si se va de break o a dormir, la automatización (y la
// defensa) se apaga entera; solo descansa al límite.
const SERVICE_POST_ROOMS: RoomType[] = [
  "clanes", "prision", "cerveceria", "mayordomo",
];
/** ¿Es el único personal de un puesto de servicio (tabernero,
 *  Heraldo, policía solo)? v0.551: no abandona su puesto por
 *  break/sueño hasta estar al límite, o la taberna se cierra
 *  y clanes/prisión vuelven a quedar sin uso. */
export function soleServicePost(s: GameState, orc: Orc): boolean {
  if (orc.room === null) return false;
  const room = s.cells[orc.room];
  if (!room || !SERVICE_POST_ROOMS.includes(room.type)) return false;
  return roomStaff(s, orc.room).length <= 1;
}

/** Puntuación de una sala para recibir personal ahora. */
function butlerRoomScore(
  s: GameState, cell: number, d: Derived, priority: ButlerPriority,
): number {
  const room = s.cells[cell];
  if (!room || room.ruined) return -Infinity;
  const def = ROOMS[room.type];
  let score = BUTLER_ESSENTIAL[room.type] ?? 30;
  const staff = roomStaff(s, cell).length;
  const cap = roomWorkerCap(room.type);
  if (staff === 0) score += 35;
  score += Math.max(0, cap - staff) * 8 + room.level * 2;
  const stockFrac = (r: "comida" | "agua" | "energia" | "minerales") =>
    d.storage[r] > 0 ? s.resources[r] / d.storage[r] : 1;
  if (def.prod === "comida") {
    if (stockFrac("comida") < 0.4) score += 40;
    if (d.net.comida < 0) score += 30;
    if (stockFrac("comida") > 0.95 && d.net.comida > 0) score -= 35;
  }
  if (def.prod === "agua") {
    if (stockFrac("agua") < 0.4) score += 40;
    if (d.net.agua < 0) score += 30;
    if (stockFrac("agua") > 0.95 && d.net.agua > 0) score -= 35;
  }
  if (room.type === "generador") {
    if (d.net.energia < 0) score += 50;
    if (stockFrac("energia") < 0.3) score += 30;
  }
  if (room.type === "mina" && d.net.minerales < 0) score += 25;
  if ((room.type === "forja" || room.type === "taller") &&
      d.net.hierro < 0) score += 20;
  if (priority === "comida" &&
      ["cocina", "granja", "invernadero", "destileria"].includes(room.type))
    score += 45;
  if (priority === "hierro" &&
      ["mina", "forja", "taller", "fundicion"].includes(room.type))
    score += 45;
  if (priority === "defensa" &&
      ["torre", "prision", "armeria"].includes(room.type))
    score += 40;
  if (priority === "salud" &&
      ["enfermeria", "hospital", "guarderia", "cerveceria"].includes(room.type))
    score += 40;
  if (priority === "entrenamiento" && isTrainingRoom(room.type))
    score += 60;
  const block = d.roomBlocks.get(cell);
  if (block === "sin_minerales" || block === "sin_hierro" ||
      block === "sin_agua") score -= 60;
  if (block === "sin_oro") score -= 20;
  return score;
}

/** Encaje de un orco en una sala: habilidad, nivel y estado. */
function butlerOrcScore(orc: Orc, room: Room): number {
  const stat = ROOMS[room.type].stat;
  const skill = stat ? effectiveStat(orc, stat) * 10 : 0;
  return skill + orc.level * 1.5 + orc.happiness * 0.05 +
    (orc.maxHealth > 0 ? (orc.health / orc.maxHealth) * 10 : 0) -
    (orc.fatigue ?? 0) * 0.15 - (orc.sleepiness ?? 0) * 0.15;
}

function butlerCanMove(s: GameState, orc: Orc, now: number): boolean {
  return !orcBusyReason(s, orc, now) && orcArrived(orc, now) &&
    orc.health > orc.maxHealth * 0.35;
}

/** Defensa del Mayordomo (v0.470): en cada tick con combate,
 *  hace huir a quien baje del % elegido y trae defensores
 *  sanos y fuertes si la sala atacada está floja. */
function butlerDefense(
  s: GameState, now: number, d: Derived, status: ButlerStatus,
) {
  const settings = status.settings;
  const inc = s.incident;
  if (!inc || inc.phase === "arriving") {
    // Sin ataque: los defensores del Mayordomo vuelven a su puesto.
    for (const orc of s.orcs) {
      if (orc.butlerPost == null || orc.down || orc.medical) continue;
      const post = orc.butlerPost;
      orc.butlerPost = null;
      orc.defending = false;
      if (post < 0) {
        // Salió sin sala a defender: vuelve a quedar sin sala
        // y el Mayordomo lo reasigna en su revisión.
        orc.room = null;
        orc.arrivesAt = null;
        continue;
      }
      const postRoom = s.cells[post];
      if (postRoom && !postRoom.ruined && orc.room !== post &&
          roomStaff(s, post).length < roomWorkerCap(postRoom.type) &&
          !roomRequirementMsg(postRoom.type, orc)) {
        orc.arrivesAt = now + travelMs(orc.room, post);
        orc.room = post;
        butlerLog(s, now, `${orc.name} vuelve a ${ROOMS[postRoom.type].name} tras defender.`);
      } else if (orc.room !== post) {
        // Su puesto ya no tiene sitio o cayó: queda sin sala
        // (antes se quedaba en la defendida y el recorte de
        // cupo lo expulsaba con el aviso de «solo caben»).
        orc.room = null;
        orc.arrivesAt = null;
        if (orc.returnRoom === post) orc.returnRoom = null;
      }
    }
    return;
  }
  // Huida según la vida elegida por el jugador.
  for (const orc of s.orcs) {
    if (orc.room === null || !d.attacked.has(orc.room)) continue;
    if (orc.down || orc.medical || orcLocked(orc, now)) continue;
    if (orc.id === status.orc?.id && orc.room === status.cell) continue;
    const frac = orc.maxHealth > 0 ? (orc.health / orc.maxHealth) * 100 : 100;
    if (frac >= settings.fleePct) continue;
    const from = orc.room;
    orc.defending = false;
    if (sendToInfirmarySim(s, orc, from, now)) {
      butlerLog(s, now, `${orc.name} huye a curarse (${Math.round(frac)}% de vida).`);
      logEvent(s, `El Mayordomo retira a ${orc.name} del combate con ${Math.round(frac)}% de vida.`);
    } else if (settings.fleePct > 20) {
      // Sin enfermería con sitio: fuera de la sala atacada.
      orc.room = null;
      orc.arrivesAt = null;
      orc.butlerPost = null;
      butlerLog(s, now, `${orc.name} se retira del combate (${Math.round(frac)}% de vida).`);
      logEvent(s, `El Mayordomo retira a ${orc.name} del combate con ${Math.round(frac)}% de vida.`);
    }
  }
  // Refuerzos: defensores sanos y fuertes hasta el objetivo.
  const room = s.cells[inc.cell];
  if (!room || room.ruined) return;
  // v0.483: las salas de menos de 4 orcos son las más
  // vulnerables: se refuerzan por encima de su cupo hasta
  // 3 defensores (4 contra JEFE), contando a los vigías que
  // ya vienen de camino para no duplicar envíos.
  const target = (inc.level ?? 1) >= 3 ? 4 : 3;
  const defenders = roomWorkers(s, inc.cell).filter(
    (o) => o.health > o.maxHealth * (settings.fleePct / 100));
  // v0.583: el personal débil que queda en la sala no bloquea
  // refuerzos (antes la «vacante» por cupo dejaba la sala con
  // 1 defensor flojo y nadie más venía).
  const need = target - defenders.length;
  if (need <= 0) return;
  // v0.583 (orden del usuario: «habían orcos disponibles para
  // luchar y el mayordomo no los envio»): la defensa es una
  // emergencia y llama a TODA la tribu, no solo a los
  // gestionados por nivel (encima el tope se calculaba con el
  // nivel de la sala ATACADA, no el del Mayordomo). Y un orco
  // de break, durmiendo, de patrulla o de visita en el templo
  // SÍ está disponible: se le despierta/llama si no hay nadie
  // mejor, en vez de dejar la sala vacía recibiendo daño.
  // Orden: primero los libres y sanos; los demás, por coste.
  const callCost = (o: Orc): number | null => {
    if (o.id === status.orc?.id) return null;
    if (o.room === inc.cell) return null;
    if (o.down || o.medical || orcMothering(o)) return null;
    if (orcLocked(o, now) || o.digCell != null ||
        o.floorBreakFloor != null || o.expeditionId != null ||
        o.rescueTargetId != null || o.nurseHomeCell != null ||
        o.meleePost != null) return null;
    if (o.drunkUntil != null && now < o.drunkUntil) return null;
    if (orcRomance(s, o.id)) return null;
    // Ya defendiendo otra sala atacada: no se le quita de ahí.
    // Defendiendo pero sin sala = envío atascado de una versión
    // anterior: se le puede volver a mandar.
    if (o.defending && o.room !== null) return null;
    if (o.room !== null && d.attacked.has(o.room)) return null;
    // Por debajo del % de huida huiría al llegar: no sirve.
    if (o.health <= o.maxHealth * (settings.fleePct / 100)) return null;
    let cost = 0;
    if (o.health < o.maxHealth * 0.6) cost += 2;
    if (orcOnBreak(o) || orcSleeping(o)) cost += 1;
    if (o.patrolCell != null || o.templeVisitUntil != null) cost += 1;
    if (!orcArrived(o, now)) cost += 0.5;
    // Vaciar una sala esencial con un solo trabajador es lo
    // último, salvo prioridad defensa.
    if (settings.priority !== "defensa" && o.room !== null &&
        !orcOnBreak(o) && !orcSleeping(o)) {
      const from = s.cells[o.room];
      if (from && ["generador", "cocina", "destileria", "enfermeria",
          "hospital"].includes(from.type) &&
          roomStaff(s, o.room).length <= 1) cost += 3;
    }
    return cost;
  };
  const candidates = s.orcs
    .map((o) => ({ o, cost: callCost(o) }))
    .filter((x): x is { o: Orc; cost: number } => x.cost !== null)
    .sort((a, b) => a.cost - b.cost ||
      (effectiveStat(b.o, "FUE") + effectiveStat(b.o, "AGI") + b.o.level) -
      (effectiveStat(a.o, "FUE") + effectiveStat(a.o, "AGI") + a.o.level))
    .map((x) => x.o);
  const sent: string[] = [];
  for (const orc of candidates.slice(0, need)) {
    // Se le despierta y se corta lo que estuviera haciendo
    // (break, sueño, patrulla, visita al templo).
    orc.onBreak = false;
    orc.breakUntil = null;
    orc.sleeping = false;
    orc.patrolCell = null;
    orc.patrolStartAt = null;
    orc.patrolArriveAt = null;
    orc.patrolLeaveAt = null;
    orc.patrolBackAt = null;
    orc.templeVisitUntil = null;
    orc.templeVisitKind = null;
    orc.guardPost = null;
    // -1 = salió sin sala: al terminar vuelve a quedar sin
    // sala (si no, se quedaba en la defendida y el recorte
    // de cupo lo expulsaba con aviso).
    orc.butlerPost = orc.room ?? -1;
    orc.returnRoom = orc.room;
    orc.defending = true;
    orc.arrivesAt = now + Math.max(900, travelMs(orc.room, inc.cell) / 1.8);
    orc.room = inc.cell;
    orc.butlerMovedAt = now;
    sent.push(orc.name);
  }
  if (sent.length > 0) {
    butlerLog(s, now, `${sent.join(", ")} a defender ${ROOMS[room.type].name}.`);
    logEvent(s, `El Mayordomo manda a ${sent.join(", ")} a defender ${ROOMS[room.type].name}.`);
  }
}

/** Mayordomo en marcha (v0.470): defensa inmediata en cada
 *  tick y, según el nivel de la sala, revisión periódica de
 *  cuidados, auto-asignación por habilidad y optimización. */
export function butlerTick(s: GameState, now: number, d: Derived) {
  let status = butlerStatus(s, now, d);
  // v0.583: con un ataque en curso el Mayordomo no duerme ni
  // está de break: se le despierta para que mande defensores
  // (antes «no_staff» apagaba también la defensa).
  if (!status.active && status.reason === "no_staff" &&
      status.cell !== null && s.incident &&
      s.incident.phase !== "arriving") {
    const assigned = s.orcs.find((o) =>
      o.room === status.cell && !o.down && !o.medical &&
      (orcOnBreak(o) || orcSleeping(o)));
    if (assigned) {
      assigned.onBreak = false;
      assigned.breakUntil = null;
      assigned.sleeping = false;
      assigned.arrivesAt = null;
      status = butlerStatus(s, now, d);
    }
  }
  if (!status.active || !status.room || !status.orc) return;
  const settings = status.settings;
  butlerDefense(s, now, d, status);
  const intervalMs = mayordomoIntervalSec(status.room.level) * 1000;
  if (now - settings.lastRunAt < intervalMs) return;
  settings.lastRunAt = now;
  const managed = butlerManaged(s, status.orc.id, status.room.level);
  let moves = 0;
  const maxMoves = 4;

  // Cuidados: salud, sueño y cansancio antes que el trabajo.
  if (settings.care && !s.incident) {
    const healthFrac = settings.priority === "salud" ? 0.7 : 0.55;
    let cared = 0;
    for (const orc of managed) {
      if (cared >= 3) break;
      if (orc.down || orc.medical || orcMothering(orc) ||
          orcLocked(orc, now) || orc.digCell != null ||
          orc.expeditionId != null || orc.defending) continue;
      if (orc.health > 0 && orc.health < orc.maxHealth * healthFrac) {
        if (sendToInfirmarySim(s, orc, orc.room, now)) {
          butlerLog(s, now, `${orc.name} a curarse (${Math.round((orc.health / orc.maxHealth) * 100)}% de vida).`);
          cared++;
        }
      }
    }
    const sleepAt = settings.priority === "salud" ? 55 : 65;
    const fatigueAt = settings.priority === "salud" ? 42 : 48;
    let rested = 0;
    for (const orc of managed) {
      if (rested >= 2) break;
      if (!butlerCanMove(s, orc, now) || orc.room === null) continue;
      const from = s.cells[orc.room];
      const soleEssential = from &&
        ["generador", "cocina", "destileria"].includes(from.type) &&
        roomStaff(s, orc.room).length <= 1;
      if ((orc.sleepiness ?? 0) >= sleepAt &&
          !(soleEssential && (orc.sleepiness ?? 0) < 90) &&
          !(soleServicePost(s, orc) && (orc.sleepiness ?? 0) < 92)) {
        goToSleepSim(s, orc, now);
        butlerLog(s, now, `${orc.name} a dormir (sueño ${Math.round(orc.sleepiness ?? 0)}).`);
        rested++;
      } else if ((orc.fatigue ?? 0) >= fatigueAt && !soleEssential &&
          !(soleServicePost(s, orc) && (orc.fatigue ?? 0) < 85)) {
        if (startBreakSim(s, orc, now).ok) {
          butlerLog(s, now, `${orc.name} de break (cansancio ${Math.round(orc.fatigue ?? 0)}).`);
          rested++;
        }
      }
    }
  }

  if (!settings.autoAssign || s.incident) return;
  // Salas con vacante, de más urgente a menos.
  const vacancies = s.cells
    .map((room, cell) => ({ room, cell }))
    .filter(({ room, cell }) => room && !room.ruined &&
      !BUTLER_SKIP_ROOMS.includes(room.type) &&
      (d.powered.has(cell) || SERVICE_POST_ROOMS.includes(room.type)) &&
      !d.attacked.has(cell) &&
      roomStaff(s, cell).length < roomWorkerCap(room.type))
    .sort((a, b) =>
      butlerRoomScore(s, b.cell, d, settings.priority) -
      butlerRoomScore(s, a.cell, d, settings.priority));

  const tryAssign = (orc: Orc, cell: number): boolean => {
    const room = s.cells[cell];
    if (!room) return false;
    if (roomRequirementMsg(room.type, orc)) return false;
    if (room.type === "fundicion" &&
        (!fundicionOrcCheck(orc).ok || s.resources.hierro < 200)) return false;
    // v0.551: entrenar/estudiar ya no exige la prioridad
    // «entrenamiento» (sin ella la sala salía SIN USO): basta
    // que sobre hierro de verdad para no dejar la tribu sin
    // construir. Con esa prioridad el listón baja.
    if (isTrainingRoom(room.type)) {
      const cost = trainCostFor(orc, room.type, room.level);
      const reserve = settings.priority === "entrenamiento" ? 300 : 500;
      const mult = settings.priority === "entrenamiento" ? 2 : 4;
      if (now < (orc.autoTrainCooldownUntil ?? 0) ||
          !canTrain(orc, room.type, room.level) || cost <= 0 ||
          cost > 220 || s.resources.hierro < reserve ||
          s.resources.hierro < cost * mult) return false;
    }
    const res = assignOrcSim(s, orc.id, cell, now);
    if (!res.ok) return false;
    if (isTrainingRoom(room.type))
      orc.autoTrainCooldownUntil = now + 6 * 3600_000;
    orc.butlerMovedAt = now;
    butlerLog(s, now, `${orc.name} → ${ROOMS[room.type].name}.`);
    return true;
  };

  // Primero los sin sala: emparejamiento global sala-orco
  // por urgencia + encaje, para que el de AGI alto no acabe
  // en el generador solo porque esa sala urgía más.
  while (moves < maxMoves) {
    let bestOrc: Orc | null = null;
    let bestCell = -1;
    let bestScore = -Infinity;
    for (const { room, cell } of vacancies) {
      if (!room) continue;
      if (roomStaff(s, cell).length >= roomWorkerCap(room.type)) continue;
      const roomScore = butlerRoomScore(s, cell, d, settings.priority);
      for (const orc of managed) {
        if (orc.room !== null || !butlerCanMove(s, orc, now)) continue;
        if (roomRequirementMsg(room.type, orc)) continue;
        if (room.type === "fundicion" && !fundicionOrcCheck(orc).ok) continue;
        const score = roomScore + butlerOrcScore(orc, room);
        if (score > bestScore) {
          bestScore = score;
          bestOrc = orc;
          bestCell = cell;
        }
      }
    }
    if (!bestOrc || bestCell < 0 || !tryAssign(bestOrc, bestCell)) break;
    moves++;
  }

  // Optimizar: mover colocados solo con ganancia clara.
  if (!settings.optimize || moves >= maxMoves) return;
  for (const orc of managed) {
    if (moves >= maxMoves) break;
    if (orc.room === null || !butlerCanMove(s, orc, now)) continue;
    if (now - (orc.butlerMovedAt ?? 0) < 5 * 60_000) continue;
    const from = s.cells[orc.room];
    if (!from || BUTLER_SKIP_ROOMS.includes(from.type)) continue;
    if (["generador", "cocina", "destileria"].includes(from.type) &&
        roomStaff(s, orc.room).length <= 1) continue;
    const current = butlerRoomScore(s, orc.room, d, settings.priority) +
      butlerOrcScore(orc, from);
    let bestCell = -1;
    let bestScore = -Infinity;
    for (const { room, cell } of vacancies) {
      if (!room || cell === orc.room) continue;
      if (roomStaff(s, cell).length >= roomWorkerCap(room.type)) continue;
      // Histéresis anti-traslados, salvo sala de servicio o de
      // entrenamiento VACÍA (v0.551): con +45 nadie se movía a
      // clanes/prisión/tabernero y quedaban SIN USO para siempre.
      const emptyPost = roomStaff(s, cell).length === 0 &&
        (SERVICE_POST_ROOMS.includes(room.type) || isTrainingRoom(room.type));
      const threshold = current + (emptyPost ? 0 : 45);
      const score = butlerRoomScore(s, cell, d, settings.priority) +
        butlerOrcScore(orc, room);
      if (score > threshold && score > bestScore) {
        bestScore = score;
        bestCell = cell;
      }
    }
    if (bestCell >= 0 && tryAssign(orc, bestCell)) moves++;
  }
}

/** Avanza la simulación dt segundos (mutando el estado). */
export function tick(s: GameState, dt: number, now: number) {
  const ironSnap = ironLedgerSnap(s);
  ensureMissionsSim(s, now);
  advanceDigs(s, dt / 60, now);
  advanceFloorBreak(s, dt / 60, now);
  resolveExpeditions(s, now);
  // Salas con reloj propio (v0.268): armería, laboratorio y bebé.
  resolveArmoryCraft(s, now, Math.random, dt / 60);
  armoryIdleTickSim(s, now);
  resolveLabProduction(s, now, Math.random, dt / 60);
  resolveNurseryBaby(s, now);
  resolveRomance(s, now);
  // Vigilancia patrulla / corre a defender y visitas al templo.
  updateGuardDefense(s, now);
  updatePatrols(s, now);
  updateTempleVisits(s, now);
  updatePrisonEscapes(s, now);
  s.combatFx = (s.combatFx ?? []).filter((fx) => now - fx.at < 2500);
  s.enemyFx = (s.enemyFx ?? []).filter((fx) => now - fx.at < 2500);
  s.roomFx = (s.roomFx ?? []).filter((fx) => now - fx.at < 2500);
  s.trainFx = (s.trainFx ?? []).filter((fx) => now - fx.at < 2500);
  s.chatFx = (s.chatFx ?? []).filter(
    (fx) => fx.at <= now + 2000 && now - fx.at < 4200,
  );
  const d = derived(s, now);
  const min = dt / 60;
  // Hospital (v0.384): rescate de caídos y enfermeros en la
  // enfermería, antes de curar pacientes en el bucle.
  hospitalTick(s, now, d.powered);
  // Mayordomo (v0.470): defensa inmediata + revisión periódica.
  butlerTick(s, now, d);
  // IA de orcos sin sala (v0.551): puestos de servicio,
  // entrenamiento y ocio, para que ninguna sala quede sin uso.
  idleRoomAi(s, now);
  // Tesorería: interés lento con TOPE DIARIO REAL (v0.255,
  // auditoría: antes el acumulador crecía sin cap y componía
  // hasta 0,25%/min). Máximo 1 oro/día UTC por nivel de sala;
  // el acumulador no pasa del resto del día ni se hereda entre
  // días por encima de 1.
  // Ronda 17 (BAJA): el interés exige banquero presente en
  // una tesorería OPERATIVA (con energía y SIN ataque:
  // antes rendía bajo ataque y un defensor en la celda
  // contaba de banquero) y el nivel es el de esa sala, no
  // el máximo construido. roleStaffInfo ya pone esa puerta.
  const treasuryStaff = roleStaffInfo(s, "tesoreria", now, {
    powered: d.powered, attacked: d.attacked,
  });
  const tesLevel = treasuryStaff.level;
  const treasuryStaffed = treasuryStaff.workers > 0;
  if (tesLevel > 0 && treasuryStaffed && displayGold(s) > 0) {
    const treasuryDay = new Date(now).toISOString().slice(0, 10);
    // Ronda 11: solo un día pasado válido resetea el cupo.
    if (isDayKey(s.treasuryDay) && treasuryDay > s.treasuryDay) {
      s.treasuryDay = treasuryDay;
      s.treasuryPaidToday = 0;
      s.treasuryAcc = Math.min(s.treasuryAcc ?? 0, 0.999999);
    } else if (s.treasuryDay !== treasuryDay) {
      s.treasuryDay = treasuryDay;
    }
    const treasuryRemaining = Math.max(0, TREASURY_GOLD_DAILY_CAP - (s.treasuryPaidToday ?? 0));
    s.treasuryAcc = treasuryRemaining > 0
      ? Math.min(treasuryRemaining,
          (s.treasuryAcc ?? 0) + displayGold(s) * TREASURY_GOLD_RATE_PER_MIN * tesLevel * min)
      : 0;
    if ((s.treasuryAcc ?? 0) >= 1 && treasuryRemaining >= 1) {
      const whole = Math.min(1, Math.floor(s.treasuryAcc ?? 0), Math.floor(treasuryRemaining));
      s.treasuryAcc = (s.treasuryAcc ?? 0) - whole;
      s.treasuryPaidToday = (s.treasuryPaidToday ?? 0) + whole;
      addGold(s, whole, "earned", "treasury", undefined, now);
      logEvent(s, `La tesorería genera ${whole} de oro de interés.`);
    }
  }
  if (tesLevel > 0 && treasuryStaffed && (s.treasuryIron ?? 0) > 0) {
    const day = new Date(now).toISOString().slice(0, 10);
    // Ronda 11: solo un día pasado válido resetea el cupo.
    if (isDayKey(s.treasuryIronDay) && day > s.treasuryIronDay) {
      s.treasuryIronDay = day;
      s.treasuryIronPaidToday = 0;
      s.treasuryIronAcc = Math.min(s.treasuryIronAcc ?? 0, 0.999999);
    } else if (s.treasuryIronDay !== day) {
      s.treasuryIronDay = day;
    }
    const cap = treasuryIronDailyCap(tesLevel);
    const remaining = Math.max(0, cap - (s.treasuryIronPaidToday ?? 0));
    s.treasuryIronAcc = remaining > 0 ? Math.min(remaining,
      (s.treasuryIronAcc ?? 0) +
      (s.treasuryIron ?? 0) * treasuryIronInterestPerDay(tesLevel) * (min / 1440)) : 0;
    if ((s.treasuryIronAcc ?? 0) >= 1 && remaining >= 1) {
      const whole = Math.min(Math.floor(s.treasuryIronAcc ?? 0), Math.floor(remaining));
      s.treasuryIronAcc = (s.treasuryIronAcc ?? 0) - whole;
      s.treasuryIronPaidToday = (s.treasuryIronPaidToday ?? 0) + whole;
      s.treasuryIron = (s.treasuryIron ?? 0) + whole;
    }
  }
  // Ronda 17 (BAJA): la felicidad de la taberna exige
  // taberna OPERATIVA (energía y sin ataque) con tabernero
  // presente continuo, y el nivel es el de esa taberna.
  const cervLevel = tavernOperativeLevel(s, now, {
    powered: d.powered, attacked: d.attacked,
  });
  if (cervLevel > 0) {
    for (const o of s.orcs) {
      if (!o.down) o.happiness = clamp(o.happiness + 0.15 * cervLevel * min, 0, 100);
    }
  }

  // Recursos. El excedente sobre el almacén no se pierde en
  // silencio: se convierte en oro al 25% del precio base de
  // mercado (con aviso en el registro, máximo uno cada 10 min).
  // Fundición: el oro del tramo no pasa del tope diario que
  // quedaba; si el tope corta, los insumos se devuelven en
  // proporción (no se consume hierro/minerales/agua por oro no
  // producido).
  // Ronda 13 (ALTA, bypass de insumos por clamp): roomStatus
  // solo bloquea con insumo <=0,01, así que con 0,02 de
  // hierro la Fundición producía el tick entero y el consumo
  // se clampaba a cero; con productores débiles el ciclo
  // on/off pagaba ~11% del hierro nominal. Como applyOffline,
  // el tramo se subdivide: cada subpaso se acorta hasta
  // agotar (a 0,01) el insumo que antes se acabe según su
  // neto —stock más producción simultánea del subpaso— y se
  // recalcula derived(), de modo que el resto del tick la
  // sala consumidora ya está parada (fundición/forja sin
  // insumo), a la mitad (cocina/invernadero sin agua, salas
  // nv5 sin oro para el upkeep) o apagada por la degradación
  // de energía. Sin escasez es un solo subpaso idéntico al
  // tick de antes (reutiliza el derived ya calculado).
  let overflowGold = 0;
  let ironGain = 0;
  let ironUse = 0;
  let generatedIron = 0;
  let remainingMin = min;
  let stepDerived = d;
  let stepGuard = 0;
  while (remainingMin > 1e-12 && stepGuard++ < 64) {
    if (stepGuard > 1) {
      // Residuo de coma flotante sobre el umbral: se fija a
      // 0,01 para que roomStatus bloquee de verdad y el
      // subpaso no se acorte a ~0 en bucle.
      for (const r of ["comida", "agua", "energia", "minerales",
        "hierro", "oro"] as const) {
        if (s.resources[r] > 0.01 && s.resources[r] <= 0.01 + 1e-9) {
          s.resources[r] = 0.01;
        }
      }
      stepDerived = derived(s, now);
    }
    const sd = stepDerived;
    let step = remainingMin;
    for (const r of ["comida", "agua", "energia", "minerales"] as const) {
      if (sd.net[r] < -1e-9 && s.resources[r] > 0.01) {
        step = Math.min(step, (s.resources[r] - 0.01) / -sd.net[r]);
      }
    }
    if (sd.net.hierro < -1e-9 && s.resources.hierro > 0.01) {
      step = Math.min(step, (s.resources.hierro - 0.01) / -sd.net.hierro);
    }
    // Upkeep en oro: el saldo solo baja por el upkeep (el oro
    // de la Fundición va a pendiente, no al saldo), así que
    // el agotamiento se mide contra goldUpkeep, no net.oro.
    if (sd.goldUpkeep > 0 && s.resources.oro > 0.01) {
      step = Math.min(step, (s.resources.oro - 0.01) / sd.goldUpkeep);
    }
    // Tope diario de la Fundición: al llegar, se para el
    // resto del tick en vez de producir y devolver insumos.
    if (sd.prod.oro > 0) {
      const capRemaining = fundicionToday(s, now).remaining;
      if (capRemaining > 0) {
        step = Math.min(step, capRemaining / sd.prod.oro);
      }
    }
    step = Math.min(step, remainingMin);
    if (!(step > 0)) break; // fail-closed: no producir gratis
    const goldBefore = s.resources.oro;
    const fundicionGold = Math.min(
      sd.prod.oro * step,
      fundicionToday(s, now).remaining,
    );
    const fundicionCut = Math.max(0, sd.prod.oro * step - fundicionGold);
    (Object.keys(sd.prod) as Resource[]).forEach((r) => {
      s.counters.produced[r] += r === "oro"
        ? fundicionGold
        : sd.prod[r] * step;
    });
    let stepOverflow = 0;
    for (const r of ["comida", "agua", "energia", "minerales"] as const) {
      const raw = s.resources[r] + sd.net[r] * step;
      if (raw > sd.storage[r]) {
        stepOverflow += (raw - sd.storage[r]) * MARKET_BASE[r] * OVERFLOW_GOLD_RATE;
      }
      s.resources[r] = clamp(raw, 0, sd.storage[r]);
    }
    const ironBeforeProd = s.resources.hierro;
    s.resources.hierro = Math.max(
      0,
      s.resources.hierro + sd.net.hierro * step + stepOverflow +
        fundicionCut * FUNDICION_IRON_PER_GOLD,
    );
    const ironProdDelta = s.resources.hierro - ironBeforeProd;
    if (fundicionCut > 0) {
      s.resources.minerales = Math.min(
        sd.storage.minerales,
        s.resources.minerales + fundicionCut * FUNDICION_MINERALS_PER_GOLD,
      );
      s.resources.agua = Math.min(
        sd.storage.agua,
        s.resources.agua + fundicionCut * FUNDICION_WATER_PER_GOLD,
      );
    }
    // Oro: lo de la Fundición (con tope) se ACUMULA sin reclamar
    // (v0.209): no entra en el saldo hasta reclamarlo desde 1 oro,
    // cuando el servidor lo valida y se mintea a la wallet.
    if (fundicionGold > 0) {
      recordFundicionGold(s, fundicionGold, now);
    }
    if (goldBefore > 0.01 && sd.goldUpkeep > 0) {
      // Nunca se consume más oro del que hay (v0.313) y queda
      // registrado en el log de la tribu y en el historial.
      const upkeep = Math.min(goldBefore, sd.goldUpkeep * step);
      burnGold(s, upkeep, "upgrade", 0, "upkeep", "upkeep", undefined, now); // upkeep: consumo del Banco (v0.232)
      noteGoldUpkeep(s, upkeep);
      noteButlerGoldPaid(s, sd, upkeep, now);
    }
    overflowGold += stepOverflow;
    generatedIron += sd.prod.hierro * step + stepOverflow;
    const stepIronGain = sd.prod.hierro * step + stepOverflow +
      fundicionCut * FUNDICION_IRON_PER_GOLD;
    ironGain += stepIronGain;
    ironUse += Math.max(0, stepIronGain - ironProdDelta);
    remainingMin -= step;
  }
  addGeneratedIron(s, generatedIron);
  addEarnedIron(s, generatedIron);
  // Historial de hierro (v0.471): producción y consumo
  // BRUTOS por separado (antes solo el neto en bloques de 10:
  // el consumo quedaba escondido y los bloques expulsaban los
  // gastos del historial). Se asientan en bloques de 25 o
  // cada 5 min; mientras tanto se ven «en curso».
  if (ironGain > 0 || ironUse > 0) {
    if (!s.ironAccSince) s.ironAccSince = now;
    s.ironProdAcc = (s.ironProdAcc ?? 0) + ironGain;
    s.ironUseAcc = (s.ironUseAcc ?? 0) + ironUse;
    const accAge = now - s.ironAccSince;
    if (s.ironProdAcc >= 25 || (accAge >= 5 * 60_000 && s.ironProdAcc >= 1)) {
      recordIron(s, s.ironProdAcc,
        "Producción de salas (forja/taller y excedentes)", now);
      s.ironProdAcc = 0;
    }
    if (s.ironUseAcc >= 25 || (accAge >= 5 * 60_000 && s.ironUseAcc >= 1)) {
      recordIron(s, -s.ironUseAcc, "Consumo de salas (fundición)", now);
      s.ironUseAcc = 0;
    }
    if ((s.ironProdAcc ?? 0) < 1 && (s.ironUseAcc ?? 0) < 1 &&
        accAge >= 5 * 60_000) {
      // Restos menores de 1 tras 5 min: se asientan igual,
      // ningún movimiento se pierde por pequeño.
      if ((s.ironProdAcc ?? 0) > 0) {
        recordIron(s, s.ironProdAcc,
          "Producción de salas (forja/taller y excedentes)", now);
        s.ironProdAcc = 0;
      }
      if ((s.ironUseAcc ?? 0) > 0) {
        recordIron(s, -s.ironUseAcc, "Consumo de salas (fundición)", now);
        s.ironUseAcc = 0;
      }
    }
    if ((s.ironProdAcc ?? 0) === 0 && (s.ironUseAcc ?? 0) === 0) {
      s.ironAccSince = undefined;
    }
  }
  s.overflowGoldPending = (s.overflowGoldPending ?? 0) + overflowGold;
  if (s.overflowGoldPending >= 1 && now - (s.lastOverflowLogAt ?? 0) > 10 * 60_000) {
    s.lastOverflowLogAt = now;
    logEvent(
      s,
      `Almacén lleno: el excedente se convierte en hierro al 25% del precio base de mercado (+${Math.floor(s.overflowGoldPending)} de hierro ahora). Amplía el almacén para no perder valor.`,
    );
    s.overflowGoldPending = 0;
  }
  // Mercaderes (v0.561): venden solos parte del excedente a
  // buen precio según el nivel del Mercado (una vez por
  // recurso y hora; la propia función pone los frenos).
  marketAutoSell(s, now, d);
  refreshLevelFloor(s);

  const hungry = s.resources.comida <= 0.01;
  const thirsty = s.resources.agua <= 0.01;
  // Ronda 18 (BAJA): la felicidad por dormitorios solo
  // cuenta los operativos estrictos; uno arruinado o sin
  // energía real ya no suma igual que uno sano.
  const dormLevels = operativeDormLevels(s, now);

  for (const orc of s.orcs) {
    const room = orc.room !== null ? s.cells[orc.room] : null;
    const def = room ? ROOMS[room.type] : null;
    const powered = orc.room !== null && d.powered.has(orc.room);
    const arrived = orcArrived(orc, now);
    const underAttack = orc.room !== null && d.attacked.has(orc.room);
    // Ronda 18: descanso con bono por nivel solo si la
    // sala de descanso está operativa de verdad. Quien
    // descansa consume energía en derived(), así que
    // powered ya es energía real (almacenada que drena o
    // generación que cubre el reparto), no standby. Sin
    // eso queda el descanso básico: se duerme igual, sin
    // el bono del nivel.
    const restOperative = Boolean(room) && !room!.ruined &&
      powered && !underAttack &&
      (room!.type === "dormitorio" || room!.type === "estar");

    // El paciente que llega a la enfermería pasa a la camilla.
    if (orc.medical === "toInfirmary" && arrived) {
      orc.medical = "recovering";
      orc.arrivesAt = null;
    }

    // XP solo trabajando de verdad: presente en su sala de trabajo
    // con energía, 5 XP/min. Entrenando/estudiando solo
    // TRAIN_XP_PER_MIN (0,5/min, 10 veces menos: la sesión da
    // 15-30 XP, no 150-300). Sin sala, en sala apagada,
    // descansando en el dormitorio, de break, caminando hacia la
    // sala, luchando contra un enemigo, caído o paciente: 0 XP.
    if (
      room && powered && arrived && !underAttack &&
      !orc.down && !orc.medical && !orcOnBreak(orc) &&
      !orcSleeping(orc) && !orcMothering(orc) &&
      orc.templeVisitUntil == null &&
      room.type !== "dormitorio" && room.type !== "estar"
    ) {
      gainXp(
        s, orc,
        min * (isTrainingRoom(room.type) ? TRAIN_XP_PER_MIN : ORC_XP_PER_MIN),
      );
    }

    // Entrenamiento / biblioteca: sesión pagada por adelantado con
    // el orco bloqueado; al cumplirse la hora, tirada y libre.
    // Ronda 18 (BAJA): la sesión solo avanza con la sala
    // operativa de verdad (energía real y sin ataque, como
    // armería/laboratorio). Antes bastaba iniciar con
    // energía y cortarla: al vencer el reloj la tirada se
    // resolvía gratis a oscuras o peleando. Ahora el reloj
    // se extiende lo que dure el tick sin rendir: pausa,
    // no se pierde lo pagado ni se completa gratis.
    if (orc.trainEndsAt != null) {
      const sessionOperative = Boolean(room) && !room!.ruined &&
        isTrainingRoom(room!.type) && !underAttack &&
        !orc.down && !orc.medical && !orcOnBreak(orc) &&
        !orcSleeping(orc) && orc.room !== null &&
        strictPoweredCells(s, now, [orc.room]).has(orc.room);
      if (!sessionOperative) {
        orc.trainEndsAt += dt * 1000;
      }
    }
    if (orc.trainEndsAt != null && now >= orc.trainEndsAt) {
      const roomType = room && isTrainingRoom(room.type) ? room.type : "entrenamiento";
      resolveTrainingHour(
        s, orc, roomType, orc.trainLevel ?? room?.level ?? 1,
        orc.trainPaid ?? 0, now,
      );
      orc.trainEndsAt = null;
      orc.trainPaid = 0;
      orc.train = 0;
    }

    // Enfermería: el paciente en camilla se cura a la tasa de la
    // sala (base por nivel + médicos presentes) si hay energía y
    // la sala no está bajo ataque; el médico presente se cura a
    // sí mismo más despacio, como antes. Al llegar al umbral de
    // vuelta (RECOVER_HEALTH_FRAC) el paciente regresa a su sala.
    if (!orc.down && room && (room.type === "enfermeria" || room.type === "hospital") && arrived && !underAttack) {
      if (orc.medical === "recovering") {
        if (powered && orc.room !== null) {
          healOrc(s, orc, min * patientHealPerMin(s, orc.room, now));
        }
        if (orc.health >= orc.maxHealth * RECOVER_HEALTH_FRAC) {
          recordRoomEvent(s, room.type, "recuperado", now, orc, orc.room ?? undefined);
          // v0.349: el vigía herido vuelve a su puesto.
          const back = orc.guardPost ?? orc.returnRoom;
          orc.guardPost = null;
          orc.defending = false;
          const backRoom = back !== null && back !== undefined ? s.cells[back] : null;
          orc.medical = null;
          orc.returnRoom = null;
          if (back !== null && back !== undefined && back === orc.room) {
            orc.arrivesAt = null;
            logEvent(s, `${orc.name} se recuperó y vuelve a trabajar en ${ROOMS[room.type].name}.`);
          } else if (
            back !== null && back !== undefined && backRoom && !backRoom.ruined &&
            backRoom.type !== "almacen" && backRoom.type !== "estar" &&
            roomStaff(s, back).length < roomWorkerCap(backRoom.type) &&
            !roomRequirementMsg(backRoom.type, orc)
          ) {
            orc.arrivesAt = now + travelMs(orc.room, back);
            orc.room = back;
            logEvent(s, `${orc.name} se recuperó y vuelve a ${ROOMS[backRoom.type].name}.`);
          } else {
            orc.room = null;
            orc.arrivesAt = null;
            logEvent(s, `${orc.name} se recuperó y queda sin sala: mándalo a trabajar.`);
          }
        }
      } else if (powered && !orc.medical && !orcOnBreak(orc)) {
        healOrc(s, orc, min * medicSelfHealPerMin(orc));
      }
    }
    // Descanso en el dormitorio: solo presente, sin ataque
    // (bajo ataque nadie duerme: se levantan a luchar) y
    // con el dormitorio operativo (ronda 18); apagado o
    // arruinado no cura, aunque dormir siga siendo básico.
    if (!orc.down && !orc.medical && !orcOnBreak(orc) && arrived && !underAttack && room?.type === "dormitorio" && restOperative) {
      healOrc(s, orc, min * 0.8);
    }

    // Hambre / sed / regeneración. El caído no se cura solo ni
    // empeora: sigue tirado hasta la poción. El paciente tampoco
    // pierde vida por hambre en la camilla.
    if (!orc.down && !orc.medical) {
      if (hungry) orc.health -= min * 0.5;
      if (thirsty) orc.health -= min * 0.5;
      if (!hungry && !thirsty && orc.happiness > 60) {
        healOrc(s, orc, min * 0.4);
      }
    }
    // Sin sitio para descansar (v0.384): si se libera un
    // sitio en la sala de estar, la taberna o un dormitorio,
    // el orco se mueve allí; si no, se molesta cada vez más:
    // pierde felicidad y vida poco a poco (y consume comida y
    // agua extra, ver derived) hasta que haya sitio.
    if ((orcOnBreak(orc) || orcSleeping(orc)) && arrived && !underAttack &&
        orc.noRestSpot) {
      const spot = findRestSpot(s, orc, now, orcSleeping(orc));
      if (spot !== null && spot !== orc.room) {
        if (orc.returnRoom == null) orc.returnRoom = orc.room;
        orc.arrivesAt = now + travelMs(orc.room, spot);
        orc.room = spot;
        orc.noRestSpot = false;
        orc.restlessMin = 0;
        const spotRoom = s.cells[spot];
        logEvent(s, `${orc.name} por fin encontró sitio para descansar ${spotRoom?.type === "cerveceria" ? "en la taberna" : spotRoom?.type === "dormitorio" ? "en un dormitorio" : "en la sala de estar"}.`);
      } else {
        orc.restlessMin = (orc.restlessMin ?? 0) + min;
        const r = orc.restlessMin;
        orc.happiness = clamp(orc.happiness - min * (0.5 + 0.1 * r), 0, 100);
        orc.health -= min * (0.05 + 0.01 * r);
      }
    }
    // Taberna (v0.384): el cliente de break toma y se
    // divierte (+felicidad); si toma mucho se emborracha y
    // se cae unos segundos (no es un caído de combate).
    if (orc.drunkUntil != null && now >= orc.drunkUntil) {
      orc.drunkUntil = null;
      logEvent(s, `${orc.name} se levantó de su borrachera en la taberna.`);
    }
    // Ronda 17: el cliente solo toma/divierte si la taberna
    // sigue operativa y con tabernero (continuo, no solo al
    // entrar); sin energía, arruinada o sin tabernero, no.
    if (orcOnBreak(orc) && room?.type === "cerveceria" && arrived &&
        powered && !room.ruined && !underAttack &&
        orc.room !== null && tavernHasKeeper(s, orc.room, now) &&
        orc.drunkUntil == null) {
      orc.happiness = clamp(orc.happiness + 1.2 * min, 0, 100);
      if (Math.random() < min * 0.015) {
        orc.drunkUntil = now + (8 + Math.random() * 10) * 1000;
        orc.happiness = clamp(orc.happiness + 5, 0, 100);
        orc.fatigue = clamp((orc.fatigue ?? 0) + 5, 0, 100);
        recordRoomEvent(s, "cerveceria", "borrachera", now, orc, orc.room ?? undefined);
        logEvent(s, `${orc.name} tomó de más en la taberna, se emborrachó y se cayó unos segundos.`);
      }
    }
    orc.health = orc.down ? 0 : clamp(orc.health, 1, orc.maxHealth);

    // Felicidad hacia su objetivo
    let target = 65 + Math.min(15, dormLevels * 2)
      + 5 * Math.min(3, s.upgrades?.["antorchas_eternas"] ?? 0)
      + 3 * Math.min(8, s.upgrades?.["decoracion_cueva"] ?? 0)
      + equipHappinessBonus(orc);
    if (orc.down) target -= 40;
    else if (orc.medical) target -= 10;
    else if (underAttack) target -= 15;
    if (orcOnBreak(orc)) target += 10;
    if (orc.noRestSpot) target -= 25;
    if (
      orc.lastChatAt != null &&
      now - orc.lastChatAt < CHAT_TARGET_MIN * 60_000
    ) {
      target += CHAT_TARGET_BONUS;
    }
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

    // Cansancio, progreso de ciclo y break (2026-12-21). El
    // cansancio sube trabajando y baja descansando; al llegar a
    // su umbral el orco se toma un break solo. Bajo ataque el
    // break se interrumpe: se levanta a luchar, sin penalización.
    if (orcOnBreak(orc) && (underAttack ||
      (room?.type === "estar" && orc.returnRoom != null && d.attacked.has(orc.returnRoom)))) {
      orc.onBreak = false;
      orc.breakUntil = null;
      if (room?.type === "estar" && orc.room !== null && !d.attacked.has(orc.room)) {
        returnFromBreakSim(s, orc, now, d.powered);
      }
      orc.breakCooldownUntil = now + 10 * 60_000;
    }
    let fatigueDelta = 0;
    if (orc.down) fatigueDelta = 0;
    else if (orc.medical === "recovering") {
      fatigueDelta = -FATIGUE_RECOVER.paciente * min;
    } else if (orc.medical) fatigueDelta = 0;
    else if (orcOnBreak(orc)) {
      // Ronda 18: el bono de la sala de estar (cansancio y
      // felicidad por nivel) solo con la sala operativa;
      // sin energía real queda el break básico.
      const loungeBoost = room?.type === "estar" && arrived && restOperative
        ? 1 + 0.35 * room.level
        : room?.type === "cerveceria" && arrived && powered &&
            !room.ruined && !underAttack && orc.room !== null &&
            tavernHasKeeper(s, orc.room, now) ? 1.2 : 1;
      fatigueDelta = orc.noRestSpot
        ? -0.8 * min
        : -FATIGUE_RECOVER.break * loungeBoost * min;
      orc.happiness = clamp(
        orc.happiness + (0.6 + (room?.type === "estar" && arrived && restOperative ? 0.5 * room.level : 0)) * min,
        0, 100,
      );
    } else if (!room) fatigueDelta = -FATIGUE_RECOVER.sinSala * min;
    else if (room.type === "dormitorio" && arrived && !underAttack) {
      // Operativo: recuperación de dormitorio; apagado o
      // arruinado: la básica de sin sala (ronda 18).
      fatigueDelta = -(restOperative
        ? FATIGUE_RECOVER.dormitorio
        : FATIGUE_RECOVER.sinSala) * min;
    } else if (arrived && powered && !underAttack) {
      fatigueDelta = min * (room.type === "entrenamiento"
        ? FATIGUE_TRAIN_PER_MIN
        : room.type === "biblioteca"
          ? FATIGUE_STUDY_PER_MIN
          : FATIGUE_GAIN_PER_MIN);
    } else if (arrived && !underAttack) {
      fatigueDelta = -0.3 * min;
    }
    orc.fatigue = clamp((orc.fatigue ?? 0) + fatigueDelta, 0, 100);

    // Fin del break: por tiempo o porque ya recuperó fuerzas.
    if (
      orcOnBreak(orc) &&
      ((orc.breakUntil != null && now >= orc.breakUntil) ||
        (orc.fatigue ?? 0) <= 20)
    ) {
      orc.onBreak = false;
      orc.breakUntil = null;
      returnFromBreakSim(s, orc, now, d.powered);
    }
    // Break automático al llegar al umbral de cansancio.
    if (
      !orcOnBreak(orc) && room && arrived && powered && !underAttack &&
      !orc.down && !orc.medical && !orcLocked(orc, now) &&
      room.type !== "dormitorio" && room.type !== "estar" &&
      orc.digCell == null && orc.expeditionId == null &&
      (orc.fatigue ?? 0) >= breakThreshold(orc) &&
      !(soleServicePost(s, orc) && (orc.fatigue ?? 0) < 85) &&
      now >= (orc.breakCooldownUntil ?? 0)
    ) {
      startBreakSim(s, orc, now);
    }

    // Sueño (v0.242): sube trabajando (también excavando),
    // baja durmiendo; muy alto, se va a dormir. Bajo ataque se
    // despierta y defiende su puesto.
    if (orcSleeping(orc) && (underAttack ||
      (orc.returnRoom != null && d.attacked.has(orc.returnRoom)))) {
      wakeFromSleepSim(s, orc, now, d.powered, true);
    } else if (orcSleeping(orc)) {
      if (arrived) {
        // Ronda 18: la tasa de dormitorio por nivel solo
        // con el dormitorio operativo; apagado/arruinado
        // duerme a la tasa básica de cualquier sitio.
        const inDorm = room?.type === "dormitorio" && restOperative;
        orc.sleepiness = clamp(
          (orc.sleepiness ?? 0) -
            (inDorm ? SLEEP_RECOVER_DORM + 0.3 * (room?.level ?? 1)
              : orc.noRestSpot ? SLEEP_RECOVER_OTHER / 2 : SLEEP_RECOVER_OTHER) * min,
          0, 100,
        );
        orc.happiness = clamp(orc.happiness + 0.5 * min, 0, 100);
        healOrc(s, orc, min * 0.5);
        if ((orc.sleepiness ?? 0) <= 5) wakeFromSleepSim(s, orc, now, d.powered);
      }
    } else if (!orc.down && !orc.medical && orc.expeditionId == null) {
      const working = (room && arrived && powered && !underAttack &&
        !orcOnBreak(orc) && room.type !== "dormitorio" && room.type !== "estar") ||
        orc.digCell != null;
      if (working) {
        orc.sleepiness = clamp((orc.sleepiness ?? 0) + SLEEP_GAIN_PER_MIN * min, 0, 100);
      } else if (orcOnBreak(orc) ||
          (room?.type === "dormitorio" && !room.ruined)) {
        // Descanso básico despierto/de break (sin bono por
        // nivel); en un dormitorio arruinado ni eso.
        orc.sleepiness = clamp((orc.sleepiness ?? 0) - 0.8 * min, 0, 100);
      }
      if (
        (orc.sleepiness ?? 0) >= sleepThreshold(orc) && room && arrived &&
        !underAttack && !orcLocked(orc, now) && orc.digCell == null &&
        room.type !== "dormitorio" &&
        !(soleServicePost(s, orc) && (orc.sleepiness ?? 0) < 92) &&
        now >= (orc.sleepCooldownUntil ?? 0)
      ) {
        goToSleepSim(s, orc, now);
      }
    }

    // Progreso del ciclo de trabajo: avanza según su velocidad
    // (habilidad, vida y cansancio). De break, caído, paciente o
    // luchando no avanza; el paciente muestra su fracción de vida.
    if (orc.medical === "recovering") {
      orc.workProgress = orc.maxHealth > 0
        ? clamp(orc.health / orc.maxHealth, 0, 1)
        : 0;
    } else if (
      room && arrived && powered && !underAttack &&
      !orc.down && !orc.medical && !orcOnBreak(orc)
    ) {
      const cycle = workCycleSec(orc, room.type);
      orc.workProgress = ((orc.workProgress ?? 0) + dt / cycle) % 1;
    }
  }

  // Charlas entre orcos (2026-12-21): cada 20-45 s, si hay una
  // sala con 2+ orcos presentes (de break también vale), dos
  // conversan con burbujas cortas: +3 de felicidad a cada uno y
  // +5 de objetivo durante 10 min. Sin charlas bajo ataque.
  if (now >= (s.nextChatAt ?? 0)) {
    const byCell = new Map<number, Orc[]>();
    for (const o of s.orcs) {
      if (o.room === null || o.down || o.medical || !orcArrived(o, now)) continue;
      const room = s.cells[o.room];
      if (!room || room.ruined || room.type === "dormitorio") continue;
      if (roomUnderAttack(s, o.room)) continue;
      const list = byCell.get(o.room) ?? [];
      list.push(o);
      byCell.set(o.room, list);
    }
    const eligible = [...byCell.values()].filter((list) => list.length >= 2);
    if (eligible.length > 0) {
      const list = eligible[Math.floor(Math.random() * eligible.length)]!;
      const a = list[Math.floor(Math.random() * list.length)]!;
      let b = list[Math.floor(Math.random() * list.length)]!;
      if (b.id === a.id) b = list.find((o) => o.id !== a.id) ?? a;
      if (b.id !== a.id) {
        // Diálogo coherente con su sala: un par pregunta/respuesta
        // del repertorio de ESA sala (cocina = comida, mina =
        // minerales, enfermería = heridos…). El compañero de la
        // misma sala responde acorde ~1,4 s después.
        const roomType = s.cells[a.room!]!.type;
        const pair = Math.floor(Math.random() * CHAT_DIALOGUES_PER_ROOM);
        s.chatFx = [
          ...(s.chatFx ?? []),
          { id: now * 100 + a.id, orcId: a.id, phrase: pair, at: now, room: roomType, reply: false },
          { id: now * 100 + b.id + 50, orcId: b.id, phrase: pair, at: now + 1400, room: roomType, reply: true },
        ];
        for (const o of [a, b]) {
          o.happiness = clamp(o.happiness + CHAT_HAPPINESS, 0, 100);
          o.lastChatAt = now;
        }
        recordRoomEvent(s, roomType, "charla", now, a, a.room ?? undefined);
      }
      s.nextChatAt = now +
        (CHAT_INTERVAL_MIN_SEC +
          Math.random() * (CHAT_INTERVAL_MAX_SEC - CHAT_INTERVAL_MIN_SEC)) * 1000;
    } else {
      s.nextChatAt = now + 15_000;
    }
  }

  // Radio: genera candidatos que esperan en lista (6 h para aceptar).
  // Ya no entran solos: el jugador acepta o rechaza desde la Radio.
  ensureState(s);
  const beforeExpiry = s.candidates!.length;
  s.candidates = s.candidates!.filter((cand) => cand.expiresAt > now);
  if (s.candidates.length < beforeExpiry) {
    logEvent(s, "Un candidato se cansó de esperar y se marchó.");
  }
  // La señal avanza a la tasa real de los trabajadores presentes
  // (radioRatePerSec: llegados, con energía, sin ataque). El
  // progreso acumulado no se pierde ni salta si cambia el
  // personal: solo cambia la velocidad, y la barra de la interfaz
  // es radioProgress / RADIO_THRESHOLD, el avance real.
  const radioRate = radioRatePerSec(s, now, d.powered);
  if (radioRate > 0 && s.candidates.length < MAX_CANDIDATES) {
    s.radioProgress += dt * radioRate;
    if (s.radioProgress >= RADIO_THRESHOLD) {
      // El excedente cuenta para el siguiente candidato.
      s.radioProgress = Math.max(0, s.radioProgress - RADIO_THRESHOLD);
      const used = new Set([
        ...s.orcs.map((o) => o.name),
        ...s.candidates.map((cand) => cand.name),
      ]);
      const orc = randomOrc(s.nextOrcId++, used);
      s.candidates.push({
        id: orc.id, name: orc.name, level: orc.level, stats: orc.stats,
        skin: orc.skin, hair: orc.hair, expiresAt: now + CANDIDATE_TTL_MS,
      });
      recordRoomEvent(s, "radio", "candidato", now, null,
        s.cells.findIndex((r) => r?.type === "radio"));
      logEvent(s, `${orc.name} captó la señal de la radio y espera ser aceptado.`);
    }
  }

  // Incidentes
  if (!s.incident && now >= s.nextIncidentAt) {
    const built = s.cells
      .map((r, i) => (r ? i : -1))
      .filter((i) => i >= 0 && s.cells[i]?.type !== "almacen" && !s.cells[i]?.ruined);
    if (built.length && s.orcs.length >= 4) {
      const cell = built[Math.floor(Math.random() * built.length)] ?? 0;
      const roomsBuilt = s.cells.filter(Boolean).length;
      const eligible = (Object.keys(ENEMIES) as EnemyType[]).filter(
        (type) =>
          roomsBuilt >= ENEMIES[type].minRooms &&
          s.orcs.length >= ENEMIES[type].minPop,
      );
      const totalWeight = eligible.reduce((a, type) => a + ENEMIES[type].weight, 0);
      let roll = Math.random() * totalWeight;
      let type: EnemyType = eligible[0] ?? "rata";
      for (const candidate of eligible) {
        roll -= ENEMIES[candidate].weight;
        if (roll <= 0) { type = candidate; break; }
      }
      const def = ENEMIES[type];
      const maxLevel = Math.max(1, ...s.orcs.map((o) => o.level));
      // Pisos profundos (v0.242): excavar hondo atrae enemigos
      // más fuertes (+45% de escala por piso abierto, v0.255).
      const scale = 1 + roomsBuilt * 0.1 + s.orcs.length * 0.06 + maxLevel * 0.05 + deepestFloor(s) * 0.18;
      // Nivel de dificultad según el avance (1/2/3 JEFE): multiplica
      // vida, ataque, botín y plazo sobre la escala de progreso.
      const level = rollEnemyLevel(roomsBuilt, s.orcs.length, playerLevel(s));
      const lvl = ENEMY_LEVELS[level];
      const hp = Math.round(def.hp * scale * lvl.hpMult);
      // El enemigo entra caminando y baja/sube por las escaleras
      // hasta la sala: el combate empieza al llegar y la cuenta
      // regresiva arranca con su primer ataque (v0.290).
      // v0.289: enemigos notablemente más rápidos al caminar
      // (antes 1500 + 500/fila: bajar 10 pisos tardaba ~7 s).
      // Cada tipo tiene su ritmo: voladores y escurridizos
      // corren, los pesados avanzan lento pero sin arrastrarse.
      // La torre sigue dando aviso anticipado. El daño y el
      // plazo de combate no cambian: solo llega antes.
      // Ronda 18 (BAJA): solo con vigía presente, energía
      // real y sin ataque (operativeStaffInfoStrict); una
      // torre nv5 vacía o apagada ya no regala 15 s.
      const arriveMs = enemyArriveMs(
        type, Math.floor(cell / GRID_COLS), cell % GRID_COLS,
        operativeStaffInfoStrict(s, "torre", now).level,
      );
      const combatMs = def.deadlineSec * lvl.deadlineMult * 1000;
      s.incident = {
        type, cell, hp, maxHp: hp, level,
        phase: "arriving",
        arriveStart: now,
        arriveEnd: now + arriveMs,
        // v0.290: sin cuenta mientras camina. El deadline es
        // provisional hasta el primer ataque, que lo refija a
        // combatStartedAt + combatMs.
        combatMs,
        deadline: now + arriveMs + combatMs,
        reward: Math.round(def.reward * enemyLootFactor(scale) * lvl.rewardMult),
        attack: def.attack * (1.0 + scale * 0.3) * lvl.attackMult,
        hitAcc: 0,
        enemyHitAcc: 0,
        enemyTargetIdx: 0,
        areaDamage: {},
        // v0.483: salas que ataca el JEFE (objetivo + vecinas
        // construidas); se moverá entre ellas.
        ...(level === 3 ? {
          cells: [cell, ...neighborCells(cell)
            .filter((c) => s.cells[c] && !s.cells[c]?.ruined)],
        } : {}),
      };
      s.lastIncidentAt = now;
      const roomName = s.cells[cell] ? ROOMS[s.cells[cell]!.type].name : "una sala";
      const lvlTag = level === 3 ? " NV3 JEFE" : level === 2 ? " NV2" : "";
      logEvent(s, `${def.name.replace(/!$/, "")}${lvlTag}! viene hacia ${roomName}. ¡Defiende la sala!${level === 3 ? " Su ataque de área también daña las salas vecinas." : ""}`);
    } else {
      s.nextIncidentAt = now + 60_000;
    }
  }

  if (s.incident && s.incident.phase === "arriving" && now >= (s.incident.arriveEnd ?? 0)) {
    s.incident.phase = "fighting";
  }
  if (s.incident && s.incident.phase !== "arriving") {
    const inc = s.incident;
    const enemy = enemyOf(inc);
    let room = s.cells[inc.cell];
    const level = enemyLevelOf(inc);
    const lvl = ENEMY_LEVELS[level];
    const isBoss = level === 3;
    // v0.483: salas que ataca el JEFE (conjunto fijo) y las
    // demás salas atacadas además de donde está ahora.
    if (isBoss && (!Array.isArray(inc.cells) || inc.cells.length <= 1))
      inc.cells = incidentCells(s, inc);
    const attacked = isBoss ? incidentCells(s, inc) : [inc.cell];
    let neighbors = attacked.filter((c) => c !== inc.cell);
    const roomHpFrac = (cell: number) => {
      const r = s.cells[cell];
      return r ? (r.hp ?? roomMaxHp(r.level)) / Math.max(1, roomMaxHp(r.level)) : 1;
    };
    const bossMoving = isBoss && (inc.moveEndAt ?? 0) > now;
    // El JEFE se mueve entre las salas que ataca (v0.483):
    // cada pocos segundos va a la de menos vida, y si destruye
    // la suya pasa a la siguiente con poca vida, hasta que se
    // le acabe el tiempo de atacar. El jefe de piso no abandona
    // la celda que guarda.
    if (isBoss && inc.floorBoss == null && !bossMoving &&
        incidentCombatStarted(inc)) {
      if (inc.nextMoveAt == null) inc.nextMoveAt = now + 6000;
      const here = s.cells[inc.cell];
      const mustMove = !here || here.ruined;
      if (mustMove || now >= inc.nextMoveAt) {
        const candidates = attacked
          .filter((c) => c !== inc.cell && s.cells[c] && !s.cells[c]?.ruined)
          .sort((a, b) => roomHpFrac(a) - roomHpFrac(b));
        const next = candidates[0];
        if (next !== undefined &&
            (mustMove || roomHpFrac(next) < roomHpFrac(inc.cell) - 0.08)) {
          const from = inc.cell;
          inc.moveFromCell = from;
          inc.moveToCell = next;
          inc.moveStartAt = now;
          inc.moveEndAt = now + Math.max(700, Math.min(2600,
            travelMs(from, next) * 0.7));
          inc.cell = next;
          inc.nextMoveAt = inc.moveEndAt + 6500;
          inc.roomDamage = inc.areaDamage?.[String(next)] ?? 0;
          inc.roomDamageWarned = false;
          logEvent(s, `¡El JEFE se mueve a ${ROOMS[s.cells[next]!.type].name}, la sala atacada con menos vida!`);
        } else {
          inc.nextMoveAt = now + 3500;
        }
      }
    }
    neighbors = attacked.filter((c) => c !== inc.cell);
    room = s.cells[inc.cell];
    // Cuerpo a cuerpo contra el JEFE (v0.483): puño, hacha y
    // patada corren a la sala donde está el enemigo (y lo
    // persiguen si se mueve); magia y grito le pegan desde su
    // sala atacada. Vigías y defensores del Mayordomo se
    // quedan protegiendo la sala que les tocó.
    if (isBoss) {
      for (const o of s.orcs) {
        if (o.meleePost == null || o.room === inc.cell || o.room === null ||
            o.down || o.medical || o.expeditionId != null) continue;
        o.arrivesAt = now + Math.max(650, travelMs(o.room, inc.cell) / 1.8);
        o.room = inc.cell;
      }
      for (const cell of neighbors) {
        for (const o of roomWorkers(s, cell)) {
          if (o.health <= 0 || !orcArrived(o, now) || orcLongRange(o) ||
              o.defending || o.guardPost != null || o.butlerPost != null ||
              orcLocked(o, now) || orcOnBreak(o) || o.digCell != null ||
              o.expeditionId != null || o.templeVisitUntil != null ||
              o.patrolCell != null) continue;
          o.meleePost ??= cell;
          o.arrivesAt = now + Math.max(650, travelMs(cell, inc.cell) / 1.8);
          o.room = inc.cell;
        }
      }
    }
    // Vida muy baja (<=20%): deja de pelear y corre a la
    // enfermería si hay una con cupo y energía (también los de
    // las vecinas contra un jefe, y también en el dormitorio:
    // nadie duerme bajo ataque). Sin enfermería disponible sigue
    // peleando y solo cae si un golpe lo deja a 0. El bloqueado
    // entrenando no puede huir.
    for (const cell of [inc.cell, ...neighbors]) {
      for (const o of roomWorkers(s, cell)) {
        if (
          orcArrived(o, now) &&
          o.health <= o.maxHealth * LOW_HEALTH_FRAC &&
          !orcLocked(o, now)
        ) {
          sendToInfirmarySim(s, o, cell, now);
        }
      }
    }
    // Solo defiende quien ya ENTRÓ físicamente a la sala: un orco
    // caminando hacia ella no pega desde fuera ni recibe golpes.
    // Caídos y pacientes tampoco defienden. Contra un JEFE, los
    // orcos de las salas vecinas también pueden golpearlo (su
    // área los alcanza a ellos).
    const defendersIn = (cell: number) =>
      roomWorkers(s, cell).filter(
        (o) => o.health > 0 && orcArrived(o, now),
      );
    // Daño en el tiempo (veneno/quemadura) sobre defensores de la
    // sala y vecinas; puede hacer huir a la enfermería o tumbar
    // igual que un golpe.
    for (const cell of [inc.cell, ...neighbors]) {
      for (const o of roomWorkers(s, cell)) {
        if ((o.dotUntil ?? 0) > now && (o.dotDps ?? 0) > 0) {
          o.health -= (o.dotDps ?? 0) * dt;
          if (afterEnemyDamage(s, o, cell, now) === "down") inc.orcsFell = true;
        }
      }
    }
    const defenders = defendersIn(inc.cell);
    const neighborDefenders = neighbors.flatMap((cell) => defendersIn(cell));
    // Inmovilizado/aturdido (red, sísmico…): no golpea mientras dure.
    // v0.483: desde otra sala atacada solo pegan los ataques
    // largos (magia/grito), siguiendo al enemigo hasta su
    // sala; el cuerpo a cuerpo pega solo ya dentro de ella.
    const attackerById = new Map<number, Orc>();
    for (const o of isBoss
      ? [...defenders, ...neighborDefenders.filter((x) => orcLongRange(x))]
      : defenders) {
      attackerById.set(o.id, o);
    }
    const attackers = [...attackerById.values()]
      .filter((o) => (o.stunUntil ?? 0) <= now);
    // Golpes escalonados por orco (v0.440, orden del usuario:
    // «los ataques de los orcos no deben ser todo al mismo
    // tiempo»): cada defensor tiene su propio reloj con fase
    // y cadencia propias (0,82-1,08 s según su id); el daño se
    // escala por su cadencia para que el DPS total no cambie.
    // El fx lleva la hora exacta de SU golpe, así la animación
    // y el número salen desfasados entre orcos.
    inc.orcHitAt ??= {};
    // Defensa aliada del clan + Heraldo presente (v0.571):
    // se calcula una vez por tick de combate, no por golpe.
    const clanDefenseMult = 1 + effectiveClanDefensePct(s, now) / 100;
    for (const o of attackers) {
      if (inc.hp <= 0) break;
      const period = 820 + ((o.id * 53) % 260);
      let next = inc.orcHitAt[String(o.id)];
      if (next === undefined) {
        // Primera fase repartida en el ciclo: nadie entra en
        // ráfaga sincronizada con los demás.
        next = now + ((o.id * 137) % period);
        inc.orcHitAt[String(o.id)] = next;
      }
      let guard = 0;
      while (next <= now && inc.hp > 0 && guard++ < 4) {
        const dmg = Math.max(
          1,
          Math.round(orcDamage(o) * (period / 900) *
            (0.85 + Math.random() * 0.3) *
            // Defensa aliada del clan (v0.242, tope +10% en
            // combate) + Heraldo presente (v0.571: +2%/nivel).
            clanDefenseMult *
            // Elixir de guardia del laboratorio (v0.268).
            ((s.guardBoostUntil ?? 0) > now ? 1.25 : 1)),
        );
        inc.hp -= dmg;
        s.combatFx = [
          ...(s.combatFx ?? []),
          {
            id: next * 100 + o.id + Math.floor(Math.random() * 90),
            orcId: o.id, dmg, kind: weaponKind(o), at: next,
          },
        ].slice(-24);
        next += period;
      }
      // Si el tick venía muy atrasado, no se acumula ráfaga.
      inc.orcHitAt[String(o.id)] = next <= now ? now + period : next;
    }
    // Golpe del enemigo a un orco: daño flotante rojo; si queda
    // con vida muy baja corre a la enfermería (si hay) y si queda
    // a 0 cae tirado en esa sala hasta usar una poción de vida.
    // Quien ya huyó o cayó en este mismo golpe de área no recibe
    // más daño.
    const hitOrc = (target: Orc, rawDmg: number) => {
      if (target.down || target.medical) return;
      const cell = target.room;
      const dmg = Math.max(1, Math.round(rawDmg));
      const before = target.health;
      target.health -= dmg;
      s.enemyFx = [
        ...(s.enemyFx ?? []),
        {
          id: now * 100 + target.id + Math.floor(Math.random() * 90),
          orcId: target.id, dmg, at: now,
        },
      ].slice(-24);
      const result = afterEnemyDamage(s, target, cell, now);
      if (result === "down") inc.orcsFell = true;
      if (
        result === "stays" &&
        before > target.maxHealth * LOW_HEALTH_FRAC &&
        target.health <= target.maxHealth * LOW_HEALTH_FRAC
      ) {
        logEvent(
          s,
          `¡${target.name} está muy herido y no hay enfermería disponible! Si cae, quedará tirado hasta usar una poción de salud.`,
        );
      }
    };
    // Daño a una sala con tope por incidente y por celda: nivel
    // 1/2 y vecinas del jefe 40% de su vida máxima; la sala
    // objetivo de un JEFE 70% (puede arruinar una ya dañada si
    // nadie defiende, nunca una sana de un solo incidente).
    // Devuelve true si la sala quedó arruinada.
    const damageRoom = (cell: number, rawDmg: number, capFrac: number): boolean => {
      const target = s.cells[cell];
      if (!target || target.ruined) return false;
      inc.areaDamage ??= {};
      const key = String(cell);
      const dealt = inc.areaDamage[key] ?? (cell === inc.cell ? inc.roomDamage ?? 0 : 0);
      const cap = roomMaxHp(target.level) * capFrac;
      const dmg = Math.min(
        Math.max(1, Math.round(rawDmg * ROOM_DAMAGE_MULT)),
        Math.max(0, Math.ceil(cap - dealt)),
      );
      if (dmg <= 0) {
        if (cell === inc.cell && !inc.roomDamageWarned) {
          inc.roomDamageWarned = true;
          logEvent(
            s,
            `${ROOMS[target.type].name} aguanta a duras penas: el enemigo ya no puede dañarla más en este ataque, pero robará si vence el plazo. ¡Manda defensores!`,
          );
        }
        return false;
      }
      inc.areaDamage[key] = dealt + dmg;
      if (cell === inc.cell) inc.roomDamage = dealt + dmg;
      target.hp = Math.max(0, (target.hp ?? roomMaxHp(target.level)) - dmg);
      s.roomFx = [
        ...(s.roomFx ?? []),
        {
          id: now * 100 + cell + Math.floor(Math.random() * 90),
          cell, dmg, at: now,
        },
      ].slice(-24);
      if (target.hp > 0) return false;
      target.ruined = true;
      target.hp = 0;
      // Quien quedara dentro (herido o bloqueado) sale; la
      // sesión de entrenamiento interrumpida se reembolsa. El
      // caído queda tirado entre los escombros de su sala hasta
      // la poción; el paciente sale de la enfermería arruinada.
      for (const o of roomOrcs(s, cell)) {
        if (o.down) continue;
        if (o.trainEndsAt != null && (o.trainPaid ?? 0) > 0) {
          addIron(s, o.trainPaid ?? 0,
            `Devolución: ${ROOMS[target.type].name} arruinada con ${o.name} entrenando/estudiando`, now);
        }
        o.room = null;
        o.arrivesAt = null;
        o.medical = null;
        o.trainEndsAt = null;
        o.trainPaid = 0;
        o.train = 0;
      }
      for (const o of s.orcs) o.happiness = Math.max(0, o.happiness - 8);
      logEvent(
        s,
        `${ROOMS[target.type].name} quedó arruinada por el enemigo. Reconstrúyela por ${rebuildCost(target.level)} de hierro desde su panel.`,
      );
      return true;
    };
    // Golpes del enemigo: cada ~1,2 s golpea a UN defensor (rota
    // entre ellos). Sin defensores en la sala objetivo, el golpe
    // baja la VIDA DE LA SALA. Un JEFE además reparte su área en
    // cada golpe: la sala objetivo recibe daño aunque haya
    // defensores (mitad del golpe) y cada vecina recibe la mitad
    // del golpe — a un defensor de esa sala si lo hay, o a la
    // sala misma si está vacía. Cada 4º golpe es el ATAQUE
    // ESPECIAL de su tipo/nivel (ENEMY_ATTACKS): nombre en la
    // banda, animación y sonido propios y efecto real.
    // Mientras el JEFE se traslada entre salas no golpea,
    // pero los ataques largos sí lo siguen (v0.483).
    if (inc.hp > 0 && s.incident && !bossMoving) {
      inc.enemyHitAcc = Math.min(3.6, (inc.enemyHitAcc ?? 0) + dt);
      while (inc.enemyHitAcc >= 1.2 && inc.hp > 0 && s.incident) {
        inc.enemyHitAcc -= 1.2;
        // v0.290 (orden del usuario): la cuenta regresiva
        // empieza cuando el enemigo empieza a atacar a los
        // orcos o a la sala, no al aparecer ni caminando. El
        // primer golpe fija el deadline de combate entero.
        if ((inc.hitCount ?? 0) === 0 && !inc.combatStartedAt) {
          inc.combatStartedAt = now;
          inc.deadline = now + (inc.combatMs ??
            (inc.floorBoss != null
              ? 5 * 60_000
              : ENEMIES[enemy].deadlineSec * lvl.deadlineMult * 1000));
        }
        inc.hitCount = (inc.hitCount ?? 0) + 1;
        const special = inc.hitCount % ENEMY_SPECIAL_EVERY === 0;
        if (special) inc.lastAttackAt = now;
        const baseDmg =
          (inc.attack ?? ENEMIES[enemy].attack) * 1.2 * (0.85 + Math.random() * 0.3);
        // Multiplicador del área de jefe en este golpe (especiales
        // de área lo suben: infierno x2, terremoto x2, enjambre x1,5).
        let areaMult = 1;
        let roomAreaDone = false;
        let healed = 0;
        const pickDefender = () => {
          const idx = (inc.enemyTargetIdx ?? 0) % defenders.length;
          inc.enemyTargetIdx = idx + 1;
          return defenders[idx]!;
        };
        const applyDot = (o: Orc, frac: number, secs: number, kind: "veneno" | "quemadura") => {
          o.dotDps = (baseDmg * frac) / secs;
          o.dotUntil = now + secs * 1000;
          o.dotKind = kind;
        };
        const applyStun = (o: Orc, secs: number, kind: "red" | "aturdido") => {
          o.stunUntil = Math.max(o.stunUntil ?? 0, now + secs * 1000);
          o.stunKind = kind;
        };
        if (defenders.length) {
          if (!special) {
            hitOrc(pickDefender(), baseDmg);
          } else if (enemy === "incendio" && level === 1) {
            const target = pickDefender();
            hitOrc(target, baseDmg);
            applyDot(target, 0.3, 3, "quemadura");
          } else if (enemy === "incendio" && level === 2) {
            for (const o of defenders) hitOrc(o, baseDmg * 0.45);
          } else if (enemy === "incendio" && level === 3) {
            areaMult = 2;
            for (const o of [...defenders, ...neighborDefenders]) hitOrc(o, baseDmg * 0.4);
          } else if (enemy === "aranas" && level === 2) {
            const target = pickDefender();
            hitOrc(target, baseDmg);
            applyDot(target, 0.5, 4, "veneno");
          } else if (enemy === "aranas" && level === 3) {
            const target = pickDefender();
            hitOrc(target, baseDmg * 0.5);
            applyStun(target, 4, "red");
            logEvent(s, `¡Red! ${target.name} queda inmovilizado 4 s.`);
          } else if (enemy === "rata" && level === 1) {
            const target = pickDefender();
            hitOrc(target, baseDmg * 0.55);
            hitOrc(target, baseDmg * 0.55);
          } else if (enemy === "rata" && level === 2) {
            const target = pickDefender();
            hitOrc(target, baseDmg * 1.8);
            applyStun(target, 1.5, "aturdido");
          } else if (enemy === "rata" && level === 3) {
            for (const o of defenders) hitOrc(o, baseDmg * 0.35);
          } else if ((enemy === "goblin" || enemy === "saqueador") && level === 1) {
            hitOrc(pickDefender(), baseDmg * (Math.random() < 0.25 ? 2 : 1));
          } else if ((enemy === "goblin" || enemy === "saqueador") && level === 2) {
            hitOrc(pickDefender(), baseDmg);
            // v0.134 (medio 9): el goblin NV2 roba como máximo
            // 3 de ORO en todo el incidente (antes hasta 15 por
            // golpe especial, repetido), acorde a la escasez del
            // oro. Se recupera entero al vencerlo.
            const stealRoom = Math.max(0, 3 - (inc.stolenGold ?? 0));
            const stolen = Math.min(
              // Ronda 17: la protección anti-robo solo con
              // tesorería operativa estricta.
              Math.max(0, 1 - 0.2 *
                operativeRoomLevelStrict(s, "tesoreria", now)) *
              Math.floor(displayGold(s)),
              stealRoom,
              Math.max(1, Math.round(1 + (inc.attack ?? ENEMIES[enemy].attack) * 0.25)),
            );
            if (stolen > 0) {
              burnGold(s, stolen, "item", 0, "steal", "steal", enemy, now); // robo: consumo del Banco (v0.232)
              inc.stolenGold = (inc.stolenGold ?? 0) + stolen;
              logEvent(s, `El saqueador roba ${stolen} de oro. Recupéralo derrotándolo.`);
            }
          } else if ((enemy === "goblin" || enemy === "saqueador") && level === 3) {
            for (const o of defenders) hitOrc(o, baseDmg * 0.5);
            damageRoom(inc.cell, baseDmg * lvl.areaFrac * 1.5, lvl.roomCapFrac);
            // v0.301: su especial ya dañó la sala; el daño de
            // área genérico de jefe no se suma otra vez (doble
            // área del saqueador NV3, auditoría run-4).
            roomAreaDone = true;
          } else if (enemy === "murcielago" && level === 1) {
            const target = pickDefender();
            hitOrc(target, baseDmg);
            applyStun(target, 0.9, "aturdido");
          } else if (enemy === "murcielago" && level === 2) {
            const target = pickDefender();
            const before = target.health;
            hitOrc(target, baseDmg);
            healed += Math.max(0, before - target.health);
          } else if (enemy === "murcielago" && level === 3) {
            areaMult = 1.5;
            hitOrc(pickDefender(), baseDmg);
          } else if (enemy === "troll" && level === 1) {
            hitOrc(pickDefender(), baseDmg * 1.3);
          } else if (enemy === "troll" && level === 2) {
            const target = pickDefender();
            hitOrc(target, baseDmg);
            applyStun(target, 2, "aturdido");
            damageRoom(inc.cell, baseDmg * 0.3, lvl.roomCapFrac);
          } else if (enemy === "troll" && level === 3) {
            areaMult = 2;
            for (const o of defenders) hitOrc(o, baseDmg * 0.5);
          } else if (enemy === "escorpion" && level === 1) {
            const target = pickDefender();
            hitOrc(target, baseDmg * 1.2);
            applyStun(target, 0.7, "aturdido");
          } else if (enemy === "escorpion" && level === 2) {
            const target = pickDefender();
            hitOrc(target, baseDmg);
            applyDot(target, 0.6, 4, "veneno");
          } else if (enemy === "escorpion" && level === 3) {
            for (const o of defenders) {
              hitOrc(o, baseDmg * 0.35);
              applyDot(o, 0.3, 3, "veneno");
            }
          } else if (enemy === "babosa" && level === 1) {
            hitOrc(pickDefender(), baseDmg);
            damageRoom(inc.cell, baseDmg * 0.2, lvl.roomCapFrac);
          } else if (enemy === "babosa" && level === 2) {
            for (const o of defenders) hitOrc(o, baseDmg * 0.35);
            damageRoom(inc.cell, baseDmg * 0.3, lvl.roomCapFrac);
          } else if (enemy === "babosa" && level === 3) {
            areaMult = 1.5;
            for (const o of [...defenders, ...neighborDefenders])
              hitOrc(o, baseDmg * 0.35);
          } else if (enemy === "espectro" && level === 1) {
            const target = pickDefender();
            hitOrc(target, baseDmg);
            applyStun(target, 1.2, "aturdido");
          } else if (enemy === "espectro" && level === 2) {
            const target = pickDefender();
            const before = target.health;
            hitOrc(target, baseDmg * 1.3);
            healed += Math.max(0, before - target.health);
          } else if (enemy === "espectro" && level === 3) {
            for (const o of defenders) {
              hitOrc(o, baseDmg * 0.4);
              applyStun(o, 0.8, "aturdido");
            }
          } else {
            hitOrc(pickDefender(), baseDmg);
          }
          if (isBoss && !roomAreaDone &&
              !((enemy === "goblin" || enemy === "saqueador") && special)) {
            damageRoom(inc.cell, baseDmg * lvl.areaFrac * areaMult, lvl.roomCapFrac);
          }
        } else if (room && !room.ruined) {
          // v0.349 (orden del usuario): si los orcos cayeron, el
          // enemigo destruye la sala sin tope de daño; si aún le
          // queda tiempo de ataque, busca otra sala y continúa.
          const fell = inc.orcsFell === true && inc.floorBoss == null;
          if (damageRoom(inc.cell, fell ? baseDmg * 3 : baseDmg,
              fell ? 1 : lvl.roomCapFrac)) {
            const leftMs = inc.deadline - now;
            // v0.483: el JEFE sigue dentro de las salas que
            // ataca y va a la de menos vida; el resto busca la
            // sala más cercana como antes.
            const nextCell = leftMs > 3000 && (fell || isBoss)
              ? (isBoss
                  ? attacked
                      .filter((c) => c !== inc.cell && s.cells[c] &&
                        !s.cells[c]?.ruined)
                      .sort((a, b) => roomHpFrac(a) - roomHpFrac(b))[0]
                  : s.cells
                      .map((r, i) => (r && !r.ruined && i !== inc.cell &&
                        r.type !== "almacen" ? i : -1))
                      .filter((i) => i >= 0)
                      .sort((a, b) =>
                        Math.abs(a - inc.cell) - Math.abs(b - inc.cell))[0])
              : undefined;
            if (nextCell !== undefined) {
              const nextRoom = s.cells[nextCell]!;
              logEvent(s, `¡${ROOMS[room.type].name} destruida! Al enemigo le queda tiempo de ataque y va a por ${ROOMS[nextRoom.type].name}. ¡Defiéndela!`);
              if (isBoss) {
                inc.moveFromCell = inc.cell;
                inc.moveToCell = nextCell;
                inc.moveStartAt = now;
                inc.moveEndAt = now + Math.max(700, Math.min(2600,
                  travelMs(inc.cell, nextCell) * 0.7));
                inc.cell = nextCell;
                inc.nextMoveAt = inc.moveEndAt + 6500;
                inc.roomDamage = inc.areaDamage?.[String(nextCell)] ?? 0;
              } else {
                inc.cell = nextCell;
                inc.phase = "arriving";
                inc.arriveStart = now;
                inc.arriveEnd = now + Math.max(900,
                  travelMs(null, nextCell) * 0.6);
                inc.roomDamage = 0;
                // Los vigías vuelven a su puesto; si la nueva sala
                // no tiene defensores saldrán corriendo otra vez.
                returnGuardsToPost(s, now);
              }
              inc.roomDamageWarned = false;
              inc.orcsFell = false;
            } else {
              s.incident = null;
              s.lastIncidentAt = now;
      s.nextIncidentAt = now + (3 + Math.random() * 4) * 60_000;
              returnGuardsToPost(s, now);
            }
            break;
          }
        }
        if (isBoss && s.incident) {
          for (const cell of neighbors) {
            const nRoom = s.cells[cell];
            if (!nRoom || nRoom.ruined) continue;
            const nDef = defendersIn(cell);
            if (nDef.length) {
              // Infierno/Lluvia ácida ya hirieron a los vecinos.
              if (special && (enemy === "incendio" || enemy === "babosa")) continue;
              const idx = (inc.enemyTargetIdx ?? 0) % nDef.length;
              inc.enemyTargetIdx = (inc.enemyTargetIdx ?? 0) + 1;
              const target = nDef[idx]!;
              const before = target.health;
              hitOrc(target, baseDmg * lvl.areaFrac * areaMult);
              if (special && enemy === "murcielago") {
                healed += Math.max(0, before - target.health) * 0.5;
              }
            } else {
              damageRoom(cell, baseDmg * lvl.areaFrac * areaMult, lvl.neighborCapFrac);
            }
          }
        }
        if (healed > 0) inc.hp = Math.min(inc.maxHp, inc.hp + healed);
      }
    }
    if (s.incident && isBoss && inc.floorBoss == null &&
        attacked.every((c) => !s.cells[c] || s.cells[c]?.ruined)) {
      // Destruyó todas las salas que atacaba: se va (v0.483).
      s.incident = null;
      s.lastIncidentAt = now;
      s.nextIncidentAt = now + (3 + Math.random() * 4) * 60_000;
      returnGuardsToPost(s, now);
    }
    if (s.incident && inc.hp <= 0) {
      const luck = attackers.reduce((a, o) => a + effectiveStat(o, "SUE"), 0);
      const reward = Math.round(
        (inc.reward ?? ENEMIES[enemy].reward) + luckLootBonus(luck) +
          Math.random() * 20,
      );
      // Oro robado por el goblin NV2: vuelve entero al vencerlo.
      if ((inc.stolenGold ?? 0) > 0) refundGold(s, inc.stolenGold ?? 0, "recovered", enemy, now);
      addIron(s, reward, `Botín: enemigo derrotado (${ENEMIES[enemy].name.replace(/[¡!]/g, "")})`, now);
      addGeneratedIron(s, reward);
      addEarnedIron(s, reward);
      // Botín de oro raro: élite NV2 10% de 1-3, JEFE NV3 30%
      // de 4-12. Es una de las pocas fuentes de oro.
      let goldDrop = 0;
      if (level === 3 && Math.random() < ENEMY_GOLD_DROP.p3) {
        goldDrop = ENEMY_GOLD_DROP.min3 +
          Math.floor(Math.random() * (ENEMY_GOLD_DROP.max3 - ENEMY_GOLD_DROP.min3 + 1));
      } else if (level === 2 && Math.random() < ENEMY_GOLD_DROP.p2) {
        goldDrop = ENEMY_GOLD_DROP.min2 +
          Math.floor(Math.random() * (ENEMY_GOLD_DROP.max2 - ENEMY_GOLD_DROP.min2 + 1));
      }
      if (goldDrop > 0) addGold(s, goldDrop, "earned", "loot", enemy, now);
      s.counters.incidentsWon++;
      // Prisión (v0.256): solo captura saqueadores que entran
      // a robar (goblin u orco saqueador), no incendios,
      // arañas, ratas, murciélagos, trolls ni jefes de piso.
      prisonerDayResetSim(s, now);
      // Ronda 18 (BAJA): captura y capacidad por el nivel
      // operativo ESTRICTO con policías presentes, como
      // vender/convertir desde la ronda 17. Una prisión
      // nv5 sin energía, sin policías o bajo ataque ya no
      // captura al 25% ni da capacidad 10.
      const prison = operativeStaffInfoStrict(s, "prision", now);
      if ((enemy === "goblin" || enemy === "saqueador") &&
          inc.floorBoss == null &&
          prison.level > 0 &&
          (s.prisonersCapturedToday ?? 0) < PRISON_CAPTURE_DAILY_CAP &&
          (s.prisoners ?? 0) < prisonerCapacity(prison.level) &&
          Math.random() < prisonCaptureChance(prison.level, prison.workers)) {
        s.prisoners = (s.prisoners ?? 0) + 1;
        s.prisonersCapturedToday = (s.prisonersCapturedToday ?? 0) + 1;
        logEvent(s, "¡Saqueador capturado! Está en la prisión: conviértelo en orco o véndelo por hierro.");
      }
      if (level >= 2) s.counters.elitesWon = (s.counters.elitesWon ?? 0) + 1;
      if (level === 3) s.counters.bossesWon = (s.counters.bossesWon ?? 0) + 1;
      // Jefe de piso derrotado (v0.242): el piso queda libre y
      // la sala pendiente se construye al instante.
      if (inc.floorBoss != null) {
        const floor = inc.floorBoss;
        s.floorsCleared = [...new Set([...(s.floorsCleared ?? []), floor])];
        s.counters.floorBossesWon = (s.counters.floorBossesWon ?? 0) + 1;
        const pending = (s.pendingFloorRooms ?? []).find((q) => q.cell === inc.cell) ?? s.pendingFloorRoom;
        if (pending && pending.cell === inc.cell && !s.cells[pending.cell]) {
          s.cells[pending.cell] = {
            type: pending.type, level: 1, invested: pending.ironCost,
            hp: roomMaxHp(1),
            ...(pending.goldCost > 0 ? { investedGold: pending.goldCost } : {}),
          };
          s.counters.built = (s.counters.built ?? 0) + 1;
          if (!s.counters.builtTypes.includes(pending.type)) {
            s.counters.builtTypes.push(pending.type);
          }
          logEvent(s, `¡Jefe del piso ${floor + 1} derrotado! ${ROOMS[pending.type].name} construida y el piso queda abierto.`);
        } else {
          logEvent(s, `¡Jefe del piso ${floor + 1} derrotado! Ya puedes construir en ese piso.`);
        }
        s.pendingFloorRooms = (s.pendingFloorRooms ?? []).filter((q) => q.cell !== inc.cell);
        s.pendingFloorRoom = s.pendingFloorRooms[0] ?? null;
        s.floorBossCooldownUntil = 0;
      }
      logEvent(
        s,
        `Enemigo derrotado: ${ENEMIES[enemy].name.replace(/[¡!]/g, "")}${level === 3 ? " NV3 JEFE" : level === 2 ? " NV2" : ""}. Botín: +${reward} de hierro${goldDrop > 0 ? ` y +${goldDrop} de oro` : ""}.`,
      );
      s.incident = null;
      s.lastIncidentAt = now;
      s.nextIncidentAt = now + (3 + Math.random() * 4) * 60_000;
      returnGuardsToPost(s, now);
    } else if (s.incident && now >= inc.deadline) {
      if (inc.floorBoss != null) {
        // v0.400 (jefe sin tiempo): si se le acaba el tiempo,
        // el jefe se retira PARA SIEMPRE y libera la celda: la
        // sala ya pagada se construye y el piso queda abierto,
        // sin botín ni contador de jefes derrotados. Antes
        // (v0.288-v0.399) se retiraba 10 min y volvía en bucle:
        // la celda quedaba bloqueada y cada vuelta dejaba más
        // caídos (captura del usuario: 22 caídos en el piso 5).
        releaseFloorBossTimeout(s, inc.floorBoss);
        s.incident = null;
        returnGuardsToPost(s, now);
        s.lastIncidentAt = now;
      s.nextIncidentAt = now + (3 + Math.random() * 4) * 60_000;
      } else {
      const stolenFood = Math.round(s.resources.comida * 0.15);
      const stolenGold = Math.round(s.resources.hierro * 0.1);
      s.resources.comida -= stolenFood;
      addIron(s, -stolenGold, "Robo: el enemigo venció el plazo y saqueó", now);
      for (const o of s.orcs) o.happiness = Math.max(0, o.happiness - 8);
      logEvent(s, `El incidente causó daños: -${stolenFood} comida, -${stolenGold} hierro.`);
      s.incident = null;
      s.lastIncidentAt = now;
      s.nextIncidentAt = now + (3 + Math.random() * 4) * 60_000;
      returnGuardsToPost(s, now);
      }
    }
  }

  if (!s.incident && (s.pendingFloorRooms?.length ?? 0) > 0 &&
      now >= (s.floorBossCooldownUntil ?? 0)) spawnFloorBossSim(s, now);
  s.lastSeen = Math.max(s.lastSeen || 0, now); // v0.336 bajo 138: nunca retrocede
  // v0.312: coherencia completa una vez por tick (defensores,
  // prisioneros, excavaciones, caídos…); el render posterior
  // ya no repite ensureState vía derived().
  ensureState(s);
  // Log de uso de salas (v0.541): con el estado ya coherente.
  trackRoomUse(s, dt, now);
  settleIronLedger(s, ironSnap, "Evento de la tribu", now);
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

// ------------------------------------------------------------- offline

export interface OfflineSummary {
  /** Minutos de producción offline aplicados (tope 3 h). */
  minutes: number;
  /** Minutos reales que estuvo fuera el jugador. */
  awayMinutes: number;
  /** True si volvió tras más de 3 h: la producción se cortó a
   *  las 3 h y los orcos durmieron; al volver se reasignan
   *  solos a sus puestos anteriores (v0.183, A8). */
  slept: boolean;
  /** Orcos reasignados automáticamente a su puesto anterior. */
  reassigned: number;
  gains: Record<Resource, number>;
  /** Mejoras de entrenamiento/estudio resueltas offline. */
  trained: { name: string; stat: Stat; amount: number; cost: number }[];
  /** XP total ganada trabajando offline (al 50%, como la
   *  producción) y orcos que subieron de nivel. */
  xpGained: number;
  levelUps: { name: string; level: number }[];
  /** Hierro por excedente sobre el almacén convertido (25% base). */
  overflowIron: number;
  /** Avisos: insumos agotados durante la ausencia. */
  notes: string[];
  /** Ataques enemigos resueltos mientras no estabas (v0.315). */
  attacks: OfflineAttacks;
}

/** Resumen de los ataques enemigos offline (v0.315, orden del
 *  usuario: «deberían de aparecer también, así incita a los
 *  jugadores a estar pendiente del juego»). */
export interface OfflineAttacks {
  total: number;
  /** Repelidos por los defensores (botín al 50%, como la
   *  producción offline). */
  won: number;
  /** Venció el plazo: robaron y dañaron. */
  lost: number;
  lootIron: number;
  goldDrop: number;
  stolenFood: number;
  stolenIron: number;
  /** Oro robado por saqueadores NV2 y no recuperado. */
  stolenGold: number;
  /** Daño total a salas (nunca arruina una sala offline). */
  roomDamage: number;
  roomsDamaged: { room: RoomType; damage: number }[];
  /** Orcos distintos heridos defendiendo (nunca caen offline). */
  orcsHurt: number;
  prisoners: number;
  bosses: number;
}

/** Cadencia de ataques offline: la misma que en línea, uno cada
 *  3-7 min, dentro de la ventana offline de 3 h. */
export const OFFLINE_ATTACK_MIN_MIN = 3;
export const OFFLINE_ATTACK_MAX_MIN = 7;
/** Suelo de vida de sala offline: un ataque sin conexión nunca
 *  arruina una sala ni destruye la cueva entera. */
export const OFFLINE_ROOM_HP_FLOOR_FRAC = 0.2;
/** Topes de robo acumulado en una ausencia (fracción del stock
 *  al salir, con mínimo): perder por no entrar, sin vaciar la
 *  cueva. */
export const OFFLINE_STEAL_FOOD_CAP_FRAC = 0.3;
export const OFFLINE_STEAL_IRON_CAP_FRAC = 0.2;
export const OFFLINE_STEAL_GOLD_CAP = 6;

/** Tope de generación offline: 3 horas. */
export const OFFLINE_CAP_MIN = 3 * 60;

interface OfflineAttackSpec {
  type: EnemyType;
  level: EnemyLevel;
  cell: number;
  hp: number;
  attack: number;
  reward: number;
  deadlineSec: number;
}

interface OfflineAttackAcc {
  total: number;
  won: number;
  lost: number;
  lootIron: number;
  goldDrop: number;
  stolenFood: number;
  stolenIron: number;
  stolenGold: number;
  roomDamage: number;
  rooms: Map<RoomType, number>;
  hurt: Set<number>;
  prisoners: number;
  bosses: number;
  foodCap: number;
  ironCap: number;
  happinessLost: number;
}

/** Tira un enemigo offline con las MISMAS reglas que el spawn en
 *  línea (sala al azar no almacén ni arruinada, elegibilidad por
 *  salas/población, escala de progreso y nivel 1/2/3 JEFE). */
function rollOfflineAttack(
  s: GameState, rand: () => number,
): OfflineAttackSpec | null {
  const built = s.cells
    .map((r, i) => (r ? i : -1))
    .filter((i) => i >= 0 && s.cells[i]?.type !== "almacen" && !s.cells[i]?.ruined);
  if (!built.length || s.orcs.length < 4) return null;
  const cell = built[Math.floor(rand() * built.length)] ?? 0;
  const roomsBuilt = s.cells.filter(Boolean).length;
  const eligible = (Object.keys(ENEMIES) as EnemyType[]).filter(
    (type) =>
      roomsBuilt >= ENEMIES[type].minRooms &&
      s.orcs.length >= ENEMIES[type].minPop,
  );
  if (!eligible.length) return null;
  const totalWeight = eligible.reduce((a, type) => a + ENEMIES[type].weight, 0);
  let roll = rand() * totalWeight;
  let type: EnemyType = eligible[0] ?? "rata";
  for (const candidate of eligible) {
    roll -= ENEMIES[candidate].weight;
    if (roll <= 0) { type = candidate; break; }
  }
  const def = ENEMIES[type];
  const maxLevel = Math.max(1, ...s.orcs.map((o) => o.level));
  const scale = 1 + roomsBuilt * 0.1 + s.orcs.length * 0.06 +
    maxLevel * 0.05 + deepestFloor(s) * 0.18;
  const level = rollEnemyLevel(roomsBuilt, s.orcs.length, playerLevel(s), rand);
  const lvl = ENEMY_LEVELS[level];
  return {
    type, level, cell,
    hp: Math.round(def.hp * scale * lvl.hpMult),
    attack: def.attack * (1.0 + scale * 0.3) * lvl.attackMult,
    reward: Math.round(def.reward * enemyLootFactor(scale) * lvl.rewardMult),
    deadlineSec: def.deadlineSec * lvl.deadlineMult,
  };
}

/**
 * Resuelve UN ataque offline según la defensa real (v0.315):
 * pelean los orcos de la sala atacada (y los de las vecinas
 * contra un JEFE); si la sala está vacía, los vigías de la
 * Estación de vigilancia corren a defenderla, igual que en
 * línea. El combate se simula a golpes de 1,2 s con el daño de
 * equipo de cada defensor: si lo matan antes del plazo hay
 * botín (hierro al 50%, como la producción offline; oro raro y
 * captura en prisión como en línea); si vence el plazo roban
 * comida/hierro con topes por ausencia. Guardarraíles para no
 * destruir la cueva entera: ningún orco cae offline (al bajar
 * al 20% de vida deja de pelear y se retira, así que una
 * ausencia larga desgasta la defensa y los ataques tardíos se
 * pierden), ninguna sala queda arruinada (suelo del 20% de su
 * vida máxima, además del tope por ataque en línea) y el robo
 * acumulado tiene tope. Entrar seguido evita el desgaste.
 */
function resolveOfflineAttack(
  s: GameState, spec: OfflineAttackSpec, simNow: number,
  rand: () => number, acc: OfflineAttackAcc,
) {
  const room = s.cells[spec.cell];
  if (!room || room.ruined) return;
  acc.total++;
  const lvl = ENEMY_LEVELS[spec.level];
  const isBoss = spec.level === 3;
  if (isBoss) acc.bosses++;
  const neighbors = isBoss ? neighborCells(spec.cell) : [];
  const canFight = (o: Orc) =>
    o.health > o.maxHealth * LOW_HEALTH_FRAC;
  const defendersOf = (cell: number) =>
    roomWorkers(s, cell).filter((o) => orcArrived(o, simNow) && canFight(o));
  let defenders = defendersOf(spec.cell);
  // v0.483: los vigías también refuerzan offline las salas
  // de menos de 4 orcos bajo ataque, no solo las vacías.
  const guardTarget = !defenders.length ? (isBoss ? 4 : 3)
    : roomWorkerCap(room.type) < 4 ? 4 : defenders.length;
  if (defenders.length < guardTarget) {
    const guards = s.cells.flatMap((r, cell) =>
      r?.type === "torre" && !r.ruined && cell !== spec.cell &&
        !neighbors.includes(cell)
        ? roomWorkers(s, cell).filter((o) =>
            canFight(o) && !orcOnBreak(o) && o.templeVisitUntil == null)
        : []);
    defenders = [...defenders,
      ...guards.slice(0, guardTarget - defenders.length)];
  }
  const neighborDefenders = neighbors.flatMap((cell) => defendersOf(cell));
  const attackers = [...new Map(
    [...defenders, ...neighborDefenders].map((o) => [o.id, o]),
  ).values()];
  // v0.483: el cuerpo a cuerpo vecino tarda en llegar a la
  // sala del JEFE (rinde 85%); el ataque largo pega entero.
  const neighborIds = new Set(neighborDefenders.map((o) => o.id));
  const dpsWeight = (o: Orc) =>
    neighborIds.has(o.id) && !orcLongRange(o) ? 0.85 : 1;
  const boost =
    (1 + Math.min(10, Math.max(0, s.clanDefensePct ?? 0)) / 100) *
    ((s.guardBoostUntil ?? 0) > simNow ? 1.25 : 1);
  const dpsOf = (o: Orc) => (orcDamage(o) / 0.9) * boost;

  const dealtByCell = new Map<number, number>();
  const damageRoomOffline = (cell: number, rawDmg: number, capFrac: number) => {
    const target = s.cells[cell];
    if (!target || target.ruined) return;
    const max = roomMaxHp(target.level);
    const hp = target.hp ?? max;
    const floorHp = Math.ceil(max * OFFLINE_ROOM_HP_FLOOR_FRAC);
    const dealt = dealtByCell.get(cell) ?? 0;
    const dmg = Math.min(
      Math.max(1, Math.round(rawDmg * ROOM_DAMAGE_MULT)),
      Math.max(0, Math.ceil(max * capFrac - dealt)),
      Math.max(0, hp - floorHp),
    );
    if (dmg <= 0) return;
    dealtByCell.set(cell, dealt + dmg);
    target.hp = hp - dmg;
    acc.roomDamage += dmg;
    acc.rooms.set(target.type, (acc.rooms.get(target.type) ?? 0) + dmg);
  };
  const hitDefender = (target: Orc, rawDmg: number) => {
    const floorHp = Math.max(1, target.maxHealth * LOW_HEALTH_FRAC);
    const dmg = Math.min(rawDmg, Math.max(0, target.health - floorHp));
    if (dmg <= 0) return;
    target.health -= dmg;
    acc.hurt.add(target.id);
  };

  let enemyHp = spec.hp;
  let elapsedSec = 0;
  let hitCount = 0;
  let targetIdx = 0;
  let stolenGoldThis = 0;
  while (enemyHp > 0 && elapsedSec < spec.deadlineSec) {
    elapsedSec += 1.2;
    hitCount++;
    const active = attackers.filter(canFight);
    enemyHp -= active.reduce((a, o) => a + dpsOf(o) * dpsWeight(o), 0) * 1.2;
    if (enemyHp <= 0) break;
    const special = hitCount % ENEMY_SPECIAL_EVERY === 0;
    const baseDmg = spec.attack * 1.2 * (0.85 + rand() * 0.3) *
      (special ? 1.3 : 1);
    const activeDef = defenders.filter(canFight);
    if (activeDef.length) {
      const target = activeDef[targetIdx % activeDef.length]!;
      targetIdx++;
      hitDefender(target, baseDmg);
      // Saqueador NV2: roba oro como en línea (tope 3 por
      // ataque y tope por ausencia); se recupera si lo vencen.
      if (special && spec.level === 2 &&
          (spec.type === "goblin" || spec.type === "saqueador")) {
        const stolen = Math.min(
          Math.max(0, 3 - stolenGoldThis),
          Math.max(0, OFFLINE_STEAL_GOLD_CAP - acc.stolenGold - stolenGoldThis),
          Math.max(0, 1 - 0.2 *
            operativeRoomLevelStrict(s, "tesoreria", simNow)) *
            Math.floor(displayGold(s)),
          Math.max(1, Math.round(1 + spec.attack * 0.25)),
        );
        if (stolen > 0) {
          burnGold(s, stolen, "item", 0, "steal", "steal", spec.type, simNow);
          stolenGoldThis += stolen;
        }
      }
      if (isBoss) damageRoomOffline(spec.cell, baseDmg * lvl.areaFrac, lvl.roomCapFrac);
    } else {
      damageRoomOffline(spec.cell, baseDmg, lvl.roomCapFrac);
    }
    if (isBoss) {
      for (const cell of neighbors) {
        const nRoom = s.cells[cell];
        if (!nRoom || nRoom.ruined) continue;
        const nDef = defendersOf(cell);
        if (nDef.length) {
          hitDefender(nDef[targetIdx % nDef.length]!, baseDmg * lvl.areaFrac);
          targetIdx++;
        } else {
          damageRoomOffline(cell, baseDmg * lvl.areaFrac, lvl.neighborCapFrac);
        }
      }
    }
  }

  if (enemyHp <= 0) {
    acc.won++;
    if (stolenGoldThis > 0) refundGold(s, stolenGoldThis, "recovered", spec.type, simNow);
    const luck = attackers.reduce((a, o) => a + effectiveStat(o, "SUE"), 0);
    const loot = Math.round(
      (spec.reward + luckLootBonus(luck) + rand() * 20) * OFFLINE_RATE,
    );
    if (loot > 0) {
      addIron(s, loot, `Botín sin conexión: enemigo repelido (${ENEMIES[spec.type].name.replace(/[¡!]/g, "")})`, simNow);
      addGeneratedIron(s, loot);
      addEarnedIron(s, loot);
      acc.lootIron += loot;
    }
    let goldDrop = 0;
    if (spec.level === 3 && rand() < ENEMY_GOLD_DROP.p3) {
      goldDrop = ENEMY_GOLD_DROP.min3 +
        Math.floor(rand() * (ENEMY_GOLD_DROP.max3 - ENEMY_GOLD_DROP.min3 + 1));
    } else if (spec.level === 2 && rand() < ENEMY_GOLD_DROP.p2) {
      goldDrop = ENEMY_GOLD_DROP.min2 +
        Math.floor(rand() * (ENEMY_GOLD_DROP.max2 - ENEMY_GOLD_DROP.min2 + 1));
    }
    if (goldDrop > 0) {
      addGold(s, goldDrop, "earned", "loot", spec.type, simNow);
      acc.goldDrop += goldDrop;
    }
    s.counters.incidentsWon++;
    if (spec.level >= 2) s.counters.elitesWon = (s.counters.elitesWon ?? 0) + 1;
    if (spec.level === 3) s.counters.bossesWon = (s.counters.bossesWon ?? 0) + 1;
    prisonerDayResetSim(s, simNow);
    // Ronda 18 (BAJA): idem en línea — captura/capacidad
    // por nivel operativo estricto con policías.
    const prison = operativeStaffInfoStrict(s, "prision", simNow);
    if ((spec.type === "goblin" || spec.type === "saqueador") &&
        prison.level > 0 &&
        (s.prisonersCapturedToday ?? 0) < PRISON_CAPTURE_DAILY_CAP &&
        (s.prisoners ?? 0) < prisonerCapacity(prison.level) &&
        rand() < prisonCaptureChance(prison.level, prison.workers)) {
      s.prisoners = (s.prisoners ?? 0) + 1;
      s.prisonersCapturedToday = (s.prisonersCapturedToday ?? 0) + 1;
      acc.prisoners++;
    }
  } else {
    acc.lost++;
    acc.stolenGold += stolenGoldThis;
    const stolenFood = Math.min(
      Math.round(s.resources.comida * 0.15),
      Math.max(0, acc.foodCap - acc.stolenFood),
      Math.floor(s.resources.comida),
    );
    const stolenIron = Math.min(
      Math.round(s.resources.hierro * 0.1),
      Math.max(0, acc.ironCap - acc.stolenIron),
      Math.floor(s.resources.hierro),
    );
    s.resources.comida -= stolenFood;
    addIron(s, -stolenIron, "Robo sin conexión: el enemigo saqueó", simNow);
    acc.stolenFood += stolenFood;
    acc.stolenIron += stolenIron;
    if (acc.happinessLost < 12) {
      const drop = Math.min(2, 12 - acc.happinessLost);
      acc.happinessLost += drop;
      for (const o of s.orcs) o.happiness = Math.max(0, o.happiness - drop);
    }
  }
}

/**
 * Ganancias offline coherentes (corrección de auditoría
 * 2026-12-21): producción neta al 50%, máximo 3 h, SIMULADA POR
 * TRAMOS limitados por el insumo disponible. Antes se multiplicaba
 * la tasa neta inicial por todo el tiempo: con 0,02 minerales la
 * forja producía oro las 3 h sin consumir minerales (exploit), la
 * cocina nv3-5 no se quedaba sin agua y la energía nunca apagaba
 * salas. Ahora cada tramo dura como mucho 1 min y se acorta hasta
 * el instante en que un insumo se agota (minutos = stock /
 * consumo neto), recalculando tasas en cada tramo: la forja se
 * para sin minerales, la cocina produce a la mitad sin agua y
 * sin energía las salas se apagan, igual que en línea.
 * Los orcos que trabajan ganan XP offline al 50% (2,5/min, tope
 * 3 h) y hambre/felicidad/salud se simulan con las mismas reglas
 * simples del tick. Si el jugador vuelve tras más de 3 h, la
 * producción se corta a las 3 h y los orcos duermen; al volver
 * se reasignan SOLOS a sus puestos anteriores (v0.183, A8:
 * antes 64 asignaciones manuales), si la sala sigue válida y
 * hay cupo. La producción offline sigue capada a 3 h al 50%.
 */
export function applyOffline(
  s: GameState, now: number, rand: () => number = Math.random,
): OfflineSummary | null {
  const awayMin = Math.max(0, (now - s.lastSeen) / 60_000);
  if (awayMin < 2) {
    s.lastSeen = Math.max(s.lastSeen || 0, now);
    return null;
  }
  const ironSnap = ironLedgerSnap(s);
  ensureState(s);
  // Armería/laboratorio offline (v0.581): avanzan con el
  // personal que había al salir, al mismo ritmo capado que
  // la producción (3 h al 50%). Se captura antes de simular,
  // porque al volver los orcos pueden estar durmiendo.
  const armorySpeed0 = armorySpeedInfo(s, s.lastSeen).speed;
  const labSpeed0: Record<string, number> = {};
  s.cells.forEach((room, cell) => {
    if (room?.type === "laboratorio" && !room.ruined)
      labSpeed0[String(cell)] = labSpeedInfo(s, cell, s.lastSeen).speed;
  });
  const slept = awayMin > OFFLINE_CAP_MIN;
  const minutes = Math.min(awayMin, OFFLINE_CAP_MIN);
  const before = { ...s.resources };
  const levelBefore = new Map(s.orcs.map((o) => [o.id, o.level]));
  let xpGained = 0;
  let overflowGold = 0;
  let offlineIronGain = 0;
  let offlineIronUse = 0;
  // Ventas automáticas de los mercaderes sin conexión (v0.561).
  let offlineAutoQty = 0;
  let offlineAutoIron = 0;
  const notes: string[] = [];
  const noted = new Set<string>();
  const note = (key: string, msg: string) => {
    if (noted.has(key)) return;
    noted.add(key);
    notes.push(msg);
  };

  // Ataques offline (v0.315): los enemigos también aparecen
  // mientras no estás, cada 3-7 min dentro de la ventana de
  // 3 h, y se resuelven según la defensa al volver (resumen en
  // el modal). Un incidente ya en curso al salir se resuelve
  // como primer ataque con su vida restante; el jefe de piso
  // sigue pausado (v0.288: conserva al menos un minuto).
  const attacksAcc: OfflineAttackAcc = {
    total: 0, won: 0, lost: 0, lootIron: 0, goldDrop: 0,
    stolenFood: 0, stolenIron: 0, stolenGold: 0, roomDamage: 0,
    rooms: new Map(), hurt: new Set(), prisoners: 0, bosses: 0,
    foodCap: Math.max(20, Math.round(before.comida * OFFLINE_STEAL_FOOD_CAP_FRAC)),
    ironCap: Math.max(30, Math.round(before.hierro * OFFLINE_STEAL_IRON_CAP_FRAC)),
    happinessLost: 0,
  };
  let pendingAttack: OfflineAttackSpec | null = null;
  let nextAttackMin = Infinity;
  if (s.incident && s.incident.floorBoss == null) {
    const inc = s.incident;
    pendingAttack = {
      type: enemyOf(inc), level: enemyLevelOf(inc), cell: inc.cell,
      hp: Math.max(1, inc.hp),
      attack: inc.attack ?? ENEMIES[enemyOf(inc)].attack,
      reward: inc.reward ?? ENEMIES[enemyOf(inc)].reward,
      deadlineSec: Math.max(10,
        (inc.combatMs ?? ENEMIES[enemyOf(inc)].deadlineSec * 1000) / 1000),
    };
    s.incident = null;
    nextAttackMin = 0;
  } else if (s.incident) {
    const remainingMs = Math.max(60_000, s.incident.deadline - s.lastSeen);
    s.incident.deadline = now + remainingMs;
  } else {
    nextAttackMin = Math.max(0, (s.nextIncidentAt - s.lastSeen) / 60_000);
  }
  let remaining = minutes;
  let elapsed = 0;
  let guard = 0;
  while (remaining > 1e-9 && guard++ < 5000) {
    const d = derived(s, s.lastSeen + elapsed * 60_000);
    // Tramo: máximo 1 min, acortado hasta agotar el insumo que
    // antes se acabe (solo recursos con neto negativo y stock).
    let step = Math.min(1, remaining);
    for (const r of ["comida", "agua", "energia", "minerales"] as const) {
      const net = d.net[r] * OFFLINE_RATE;
      if (net < -1e-9 && s.resources[r] > 0.01) {
        step = Math.min(step, (s.resources[r] - 0.01) / -net);
      }
    }
    // Hierro como insumo de la Fundición: si se agota, se para.
    if (d.net.hierro < -1e-9 && s.resources.hierro > 0.01) {
      step = Math.min(
        step,
        (s.resources.hierro - 0.01) / (-d.net.hierro * OFFLINE_RATE),
      );
    }
    // Fundición: el tramo no pasa del tope diario ni cruza el
    // 00:00 UTC (al cambiar el día, el tope se reinicia).
    const simStart = s.lastSeen + elapsed * 60_000;
    if (d.prod.oro > 0) {
      const remainingCap = fundicionToday(s, simStart).remaining;
      if (remainingCap > 0) {
        step = Math.min(step, remainingCap / (d.prod.oro * OFFLINE_RATE));
      }
      const nextMidnight = Date.UTC(
        new Date(simStart).getUTCFullYear(),
        new Date(simStart).getUTCMonth(),
        new Date(simStart).getUTCDate() + 1,
      );
      step = Math.min(step, Math.max(0.001, (nextMidnight - simStart) / 60_000));
    }
    step = Math.max(Math.min(step, remaining), Math.min(0.001, remaining));

    // Avisos de bloqueo por insumo en este tramo.
    for (const block of d.roomBlocks.values()) {
      if (block === "sin_minerales") {
        note("minerales", `La forja o la Fundición se paró a los ${Math.round(elapsed)} min: sin minerales.`);
      } else if (block === "sin_hierro") {
        note("hierro_fundicion", `La Fundición se paró a los ${Math.round(elapsed)} min: sin hierro.`);
      } else if (block === "tope_diario") {
        note("tope_fundicion", `La Fundición llegó a su tope diario de oro a los ${Math.round(elapsed)} min y se paró hasta el día siguiente.`);
      } else if (block === "sin_agua") {
        note("agua", s.cells.some((r) => r?.type === "fundicion")
          ? `Sin agua desde los ${Math.round(elapsed)} min: la cocina produjo a la mitad y la Fundición se paró.`
          : `La cocina produjo a la mitad desde los ${Math.round(elapsed)} min: sin agua.`);
      }
    }
    if (s.resources.energia <= 0.01 && d.net.energia < 0) {
      note("energia", `Sin energía desde los ${Math.round(elapsed)} min: las salas que consumen se apagaron.`);
    }

    const goldBeforeStep = s.resources.oro;
    const fundicionGoldStep = Math.min(
      d.prod.oro * step * OFFLINE_RATE,
      fundicionToday(s, simStart).remaining,
    );
    for (const r of Object.keys(d.prod) as Resource[]) {
      s.counters.produced[r] += r === "oro"
        ? fundicionGoldStep
        : d.prod[r] * step * OFFLINE_RATE;
    }
    for (const r of ["comida", "agua", "energia", "minerales"] as const) {
      const raw = s.resources[r] + d.net[r] * step * OFFLINE_RATE;
      if (raw > d.storage[r]) {
        overflowGold += (raw - d.storage[r]) * MARKET_BASE[r] * OVERFLOW_GOLD_RATE;
      }
      s.resources[r] = clamp(raw, 0, d.storage[r]);
    }
    const ironBeforeStep = s.resources.hierro;
    s.resources.hierro = Math.max(0, s.resources.hierro + d.net.hierro * step * OFFLINE_RATE);
    const stepGain = d.prod.hierro * step * OFFLINE_RATE;
    offlineIronGain += stepGain;
    offlineIronUse += Math.max(0, stepGain - (s.resources.hierro - ironBeforeStep));
    if (fundicionGoldStep > 0) {
      // Offline igual: se acumula sin reclamar (v0.209).
      recordFundicionGold(s, fundicionGoldStep, simStart);
    }
    if (goldBeforeStep > 0.01 && d.goldUpkeep > 0) {
      const upkeep = Math.min(
        goldBeforeStep, d.goldUpkeep * step * OFFLINE_RATE,
      );
      burnGold(s, upkeep, "upgrade", 0, "upkeep", "upkeep", undefined, simStart);
      noteGoldUpkeep(s, upkeep);
      noteButlerGoldPaid(s, d, upkeep, simStart);
    }
    addGeneratedIron(s, d.prod.hierro * step * OFFLINE_RATE);
    addEarnedIron(s, d.prod.hierro * step * OFFLINE_RATE);
    // Mercaderes sin conexión (v0.561): también venden solos a
    // buen precio, a la mitad de parte como la producción
    // offline; el resumen lo cuenta al volver (sin inundar el
    // registro de la tribu con una línea por venta).
    for (const sale of marketAutoSellSim(s, simStart, d, OFFLINE_RATE, { log: false })) {
      offlineAutoQty += sale.qty;
      offlineAutoIron += sale.iron;
    }

    // Orcos: XP solo trabajando (sala con energía, no dormitorio)
    // al 50%, hambre/sed, curación y felicidad como en el tick.
    const hungry = s.resources.comida <= 0.01;
    const thirsty = s.resources.agua <= 0.01;
    const simNow = s.lastSeen + elapsed * 60_000;
    // Ronda 18: como en línea, solo dormitorios operativos
    // estrictos suman a la felicidad offline.
    const dormLevels = operativeDormLevels(s, simNow);
    for (const orc of s.orcs) {
      const room = orc.room !== null ? s.cells[orc.room] : null;
      const def = room ? ROOMS[room.type] : null;
      const powered = orc.room !== null && d.powered.has(orc.room);
      const arrived = orcArrived(orc, simNow);
      // Ronda 18: bono de descanso por nivel solo con la
      // sala operativa (powered ya es energía real para
      // quien descansa, ver derived); si no, básico.
      const restOperative = Boolean(room) && !room!.ruined &&
        powered &&
        (room!.type === "dormitorio" || room!.type === "estar");
      if (orc.medical === "toInfirmary" && arrived) {
        orc.medical = "recovering";
        orc.arrivesAt = null;
      }
      if (
        room && powered && arrived && !orc.down && !orc.medical &&
        !orcOnBreak(orc) && !orcSleeping(orc) && !orcMothering(orc) &&
        orc.templeVisitUntil == null &&
        room.type !== "dormitorio" && room.type !== "estar"
      ) {
        const xp = step *
          (isTrainingRoom(room.type) ? TRAIN_XP_PER_MIN : ORC_XP_PER_MIN) *
          OFFLINE_RATE;
        xpGained += xp;
        gainXp(s, orc, xp);
      }
      // Ronda 18 (BAJA): la sesión de entrenamiento/estudio
      // también se pausa offline mientras la sala no rinde
      // (sin energía real o bajo ataque): el reloj se
      // extiende por tramo y no se completa gratis al
      // volver. Si ya venció rindiendo, no se toca.
      if (orc.trainEndsAt != null && orc.trainEndsAt > simNow) {
        const sessionOperative = Boolean(room) && !room!.ruined &&
          isTrainingRoom(room!.type) && powered &&
          orc.room !== null && !roomUnderAttack(s, orc.room) &&
          !orc.down && !orc.medical && !orcOnBreak(orc) &&
          !orcSleeping(orc);
        if (!sessionOperative) orc.trainEndsAt += step * 60_000;
      }
      // Paciente en camilla: se cura offline a la tasa de la sala
      // y vuelve a su sala al llegar al umbral, igual que en línea.
      if (!orc.down && room && (room.type === "enfermeria" || room.type === "hospital") && arrived) {
        if (orc.medical === "recovering") {
          if (powered && orc.room !== null) {
            healOrc(s, orc, step * patientHealPerMin(s, orc.room, simNow));
          }
          if (orc.health >= orc.maxHealth * RECOVER_HEALTH_FRAC) {
            const back = orc.guardPost ?? orc.returnRoom;
            orc.guardPost = null;
            orc.defending = false;
            const backRoom =
              back !== null && back !== undefined ? s.cells[back] : null;
            orc.medical = null;
            orc.returnRoom = null;
            if (back !== null && back !== undefined && back === orc.room) {
              orc.arrivesAt = null;
            } else if (
              back !== null && back !== undefined && backRoom &&
              !backRoom.ruined && backRoom.type !== "almacen" &&
              backRoom.type !== "estar" &&
              roomStaff(s, back).length < roomWorkerCap(backRoom.type) &&
              !roomRequirementMsg(backRoom.type, orc)
            ) {
              orc.room = back;
              orc.arrivesAt = simNow + travelMs(orc.room, back);
            } else {
              orc.room = null;
              orc.arrivesAt = null;
            }
          }
        } else if (powered && !orc.medical && !orcOnBreak(orc)) {
          healOrc(s, orc, step * medicSelfHealPerMin(orc));
        }
      }
      if (!orc.down && !orc.medical && !orcOnBreak(orc) && arrived && room?.type === "dormitorio" && restOperative) {
        healOrc(s, orc, step * 0.8);
      }
      if (!orc.down && !orc.medical) {
        if (hungry) orc.health -= step * 0.8;
        if (thirsty) orc.health -= step * 0.8;
        if (!hungry && !thirsty && orc.happiness > 60) {
          healOrc(s, orc, step * 0.4);
        }
      }
      orc.health = orc.down ? 0 : clamp(orc.health, 1, orc.maxHealth);
      let target = 65 + Math.min(15, dormLevels * 2)
        + 5 * Math.min(3, s.upgrades?.["antorchas_eternas"] ?? 0)
        + 3 * Math.min(8, s.upgrades?.["decoracion_cueva"] ?? 0)
        + equipHappinessBonus(orc);
      if (!room) target -= 15;
      else if (def?.stat && effectiveStat(orc, def.stat) >= 7) target += 15;
      else if (def?.stat && effectiveStat(orc, def.stat) <= 3) target -= 10;
      if (orcOnBreak(orc)) target += 10;
      if (hungry) target -= 35;
      if (thirsty) target -= 35;
      if (!powered && room && def && def.energy > 0) target -= 10;
      target = clamp(target, 0, 100);
      const happStep = 2 * step;
      orc.happiness += clamp(target - orc.happiness, -happStep, happStep);
      orc.happiness = clamp(orc.happiness, 0, 100);

      // Cansancio y break offline, igual que en línea (sin
      // charlas: nadie mira las burbujas). La producción del
      // tramo ya salió de derived(), que excluye a los de break
      // y aplica vida/cansancio a cada orco.
      if (!orc.down && !orc.medical && !orcMothering(orc)) {
        if (orcSleeping(orc) || room?.type === "dormitorio") {
          // Tasa de dormitorio solo operativo; si no, la
          // básica de dormir en cualquier sitio (ronda 18).
          const rate = room?.type === "dormitorio" && restOperative
            ? SLEEP_RECOVER_DORM : SLEEP_RECOVER_OTHER;
          orc.sleepiness = clamp((orc.sleepiness ?? 0) - rate * step, 0, 100);
        } else if (arrived && powered && room && room.type !== "estar") {
          orc.sleepiness = clamp((orc.sleepiness ?? 0) + SLEEP_GAIN_PER_MIN * step, 0, 100);
        }
      }
      let fatigueDelta = 0;
      if (orc.down) fatigueDelta = 0;
      else if (orc.medical === "recovering") {
        fatigueDelta = -FATIGUE_RECOVER.paciente * step;
      } else if (orc.medical) fatigueDelta = 0;
      else if (orcOnBreak(orc)) {
        const loungeBoost = room?.type === "estar" && arrived && restOperative
          ? 1 + 0.35 * room.level : 1;
        fatigueDelta = -FATIGUE_RECOVER.break * loungeBoost * step;
        orc.happiness = clamp(orc.happiness + (0.6 + (room?.type === "estar" && arrived && restOperative ? 0.5 * room.level : 0)) * step, 0, 100);
      } else if (!room) fatigueDelta = -FATIGUE_RECOVER.sinSala * step;
      else if (room.type === "dormitorio" && arrived) {
        fatigueDelta = -(restOperative
          ? FATIGUE_RECOVER.dormitorio
          : FATIGUE_RECOVER.sinSala) * step;
      } else if (arrived && powered) {
        fatigueDelta = step * (room.type === "entrenamiento"
          ? FATIGUE_TRAIN_PER_MIN
          : room.type === "biblioteca"
            ? FATIGUE_STUDY_PER_MIN
            : FATIGUE_GAIN_PER_MIN);
      } else if (arrived) fatigueDelta = -0.3 * step;
      orc.fatigue = clamp((orc.fatigue ?? 0) + fatigueDelta, 0, 100);
      if (
        orcOnBreak(orc) &&
        ((orc.breakUntil != null && simNow >= orc.breakUntil) ||
          (orc.fatigue ?? 0) <= 20)
      ) {
        orc.onBreak = false;
        orc.breakUntil = null;
        returnFromBreakSim(s, orc, simNow, d.powered);
      }
      if (
        !orcOnBreak(orc) && room && arrived && powered &&
        !orc.down && !orc.medical && !orcLocked(orc, simNow) &&
        room.type !== "dormitorio" && room.type !== "estar" &&
        orc.digCell == null && orc.expeditionId == null &&
        (orc.fatigue ?? 0) >= breakThreshold(orc) &&
        simNow >= (orc.breakCooldownUntil ?? 0)
      ) {
        startBreakSim(s, orc, simNow);
      }
      if (
        room && arrived && powered && !orc.down && !orc.medical &&
        !orcOnBreak(orc)
      ) {
        orc.workProgress =
          ((orc.workProgress ?? 0) + (step * 60) / workCycleSec(orc, room.type)) % 1;
      }
    }

    elapsed += step;
    remaining -= step;

    // Ataques que vencieron en este tramo (v0.315): se
    // resuelven con la defensa y la vida de ESTE momento, así
    // la curación/producción entre ataques cuenta y el
    // desgaste de una ausencia larga se nota.
    while (nextAttackMin <= elapsed && nextAttackMin <= minutes &&
           attacksAcc.total < 40) {
      const spec = pendingAttack ?? rollOfflineAttack(s, rand);
      pendingAttack = null;
      if (spec) {
        resolveOfflineAttack(
          s, spec, s.lastSeen + elapsed * 60_000, rand, attacksAcc,
        );
      }
      nextAttackMin += OFFLINE_ATTACK_MIN_MIN +
        rand() * (OFFLINE_ATTACK_MAX_MIN - OFFLINE_ATTACK_MIN_MIN);
    }
  }

  // Excavación offline (v0.242): avanza con el mismo tope de
  // 3 h que la producción; las expediciones vencidas vuelven.
  advanceDigs(s, minutes * OFFLINE_RATE, now);
  advanceFloorBreak(s, minutes * OFFLINE_RATE, now);
  resolveExpeditions(s, now, OFFLINE_RATE);
  // Armería y laboratorio avanzan offline con el personal
  // de al salir (v0.581); el bebé sigue su reloj (v0.268).
  resolveArmoryCraft(s, now, rand, minutes * OFFLINE_RATE, armorySpeed0);
  resolveLabProduction(s, now, rand, minutes * OFFLINE_RATE, labSpeed0);
  resolveNurseryBaby(s, now);
  // Un romance en curso se resuelve al volver; ninguno nuevo
  // empieza offline y la próxima oportunidad se reprograma.
  resolveRomance(s, now, Math.random, false);
  if (!s.romance && (s.nextRomanceAt ?? 0) < now)
    s.nextRomanceAt = now + (2 + Math.random() * 4) * 60 * 60_000;
  if (offlineIronGain > 0) {
    recordIron(s, offlineIronGain,
      "Producción de salas sin conexión (forja/taller)", now);
  }
  if (offlineIronUse > 0) {
    recordIron(s, -offlineIronUse,
      "Consumo de salas sin conexión (fundición)", now);
  }
  if (overflowGold > 0) {
    addIron(s, overflowGold,
      "Excedente sin conexión convertido en hierro", now);
    addGeneratedIron(s, overflowGold);
    addEarnedIron(s, overflowGold);
    note("excedente", `Excedente sobre el almacén convertido en +${Math.floor(overflowGold)} de hierro (25% del precio base).`);
  }
  const gains: Record<Resource, number> = {
    comida: s.resources.comida - before.comida,
    agua: s.resources.agua - before.agua,
    energia: s.resources.energia - before.energia,
    oro: s.resources.oro - before.oro,
    hierro: s.resources.hierro - before.hierro,
    minerales: s.resources.minerales - before.minerales,
  };
  const levelUps = s.orcs
    .filter((o) => o.level > (levelBefore.get(o.id) ?? o.level))
    .map((o) => ({ name: o.name, level: o.level }));

  // Entrenamiento/estudio offline: la sesión pagada corre en tiempo
  // real; si se cumplió mientras no estabas, la tirada se aplica
  // al volver (una sesión por orco, ya pagada por adelantado).
  const trained: OfflineSummary["trained"] = [];
  for (const orc of s.orcs) {
    if (orc.trainEndsAt == null || now < orc.trainEndsAt) continue;
    const room = orc.room !== null ? s.cells[orc.room] : null;
    const roomType = room && isTrainingRoom(room.type) ? room.type : "entrenamiento";
    const result = resolveTrainingHour(
      s, orc, roomType, orc.trainLevel ?? room?.level ?? 1,
      orc.trainPaid ?? 0, now, Math.random, false,
    );
    orc.trainEndsAt = null;
    orc.trainPaid = 0;
    orc.train = 0;
    if (result.ok && result.stat && result.amount) {
      trained.push({
        name: orc.name, stat: result.stat,
        amount: result.amount, cost: 0, // ya pagado al mandarlo
      });
    }
  }
  let reassigned = 0;
  if (slept) {
    // Puestos anteriores a la ausencia larga (A8): se guardan
    // antes de dormir a nadie y se restauran al volver.
    const previousRoom = new Map(s.orcs.map((o) => [o.id, o.room]));
    for (const orc of s.orcs) {
      // El caído sigue tirado en su sala tras la ausencia larga:
      // solo lo levanta una poción de vida. La madre embarazada
      // o cuidando a su bebé se queda en la guardería (v0.268).
      if (orc.down || orcMothering(orc)) continue;
      orc.patrolCell = null;
      orc.defending = false;
      orc.templeVisitUntil = null;
      orc.templeVisitKind = null;
      orc.room = null;
      orc.arrivesAt = null;
      orc.medical = null;
      // Ronda 18: una sesión que seguía en pausa al volver
      // de la ausencia larga (sala sin rendir) se cancela
      // devolviendo lo pagado; antes el reloj y el pago se
      // borraban sin más al dormir a la tribu.
      if (orc.trainEndsAt != null && (orc.trainPaid ?? 0) > 0) {
        addIron(s, orc.trainPaid ?? 0,
          `Devolución: sesión de ${orc.name} cancelada tras la ausencia larga`, now);
        note("entrenamiento_pausado",
          `La sesión de ${orc.name} seguía en pausa sin sala operativa y se canceló devolviendo ${orc.trainPaid} de hierro.`);
      }
      orc.train = 0;
      orc.trainEndsAt = null;
      orc.trainPaid = 0;
      // Durmieron de verdad: descansados y sin break pendiente.
      orc.fatigue = 0;
      orc.sleepiness = 0;
      orc.sleeping = false;
      orc.onBreak = false;
      orc.breakUntil = null;
      orc.workProgress = 0;
      orc.rescueTargetId = null;
      orc.rescueHospitalCell = null;
      orc.nurseHomeCell = null;
      orc.drunkUntil = null;
      orc.noRestSpot = false;
      orc.restlessMin = 0;
    }
    for (const orc of s.orcs) {
      if (orc.down || orcMothering(orc)) continue;
      const back = previousRoom.get(orc.id);
      if (back === null || back === undefined) continue;
      const room = s.cells[back];
      if (!room || room.ruined || room.type === "almacen" || room.type === "estar") continue;
      if (room.type === "fundicion" && !fundicionOrcCheck(orc).ok) continue;
      if (roomRequirementMsg(room.type, orc)) continue;
      if (roomStaff(s, back).length >= roomWorkerCap(room.type)) continue;
      orc.room = back;
      orc.arrivesAt = null;
      reassigned++;
    }
    logEvent(s, reassigned > 0
      ? `Pasaron más de 3 horas: los orcos durmieron y al volver ${reassigned} regresaron solos a sus puestos.`
      : "Pasaron más de 3 horas: los orcos se fueron a dormir y dejaron de producir.");
  }
  refreshLevelFloor(s);
  s.lastSeen = Math.max(s.lastSeen || 0, now);
  ensureMissionsSim(s, now);
  s.combatFx = [];
  s.enemyFx = [];
  s.roomFx = [];
  s.trainFx = [];
  s.chatFx = [];
  s.nextChatAt = now + 20_000;
  s.candidates = s.candidates!.filter((cand) => cand.expiresAt > now);
  if (attacksAcc.total > 0) {
    logEvent(s,
      `Mientras no estabas hubo ${attacksAcc.total} ataques enemigos: ` +
      `${attacksAcc.won} repelidos (+${attacksAcc.lootIron} de hierro de botín` +
      `${attacksAcc.goldDrop > 0 ? ` y +${attacksAcc.goldDrop} de oro` : ""}) y ` +
      `${attacksAcc.lost} saquearon (-${attacksAcc.stolenFood} comida, ` +
      `-${attacksAcc.stolenIron} hierro` +
      `${attacksAcc.stolenGold > 0 ? `, -${attacksAcc.stolenGold} de oro` : ""}).`);
  }
  // Al volver hay respiro: el próximo ataque en 3-7 min, como
  // tras cualquier incidente en línea.
  if (attacksAcc.total > 0) s.lastIncidentAt = now;
  if (attacksAcc.total > 0 || s.nextIncidentAt < now) {
    s.nextIncidentAt = now +
      (OFFLINE_ATTACK_MIN_MIN +
        rand() * (OFFLINE_ATTACK_MAX_MIN - OFFLINE_ATTACK_MIN_MIN)) * 60_000;
  }
  if (offlineAutoQty > 0) {
    notes.push(
      `Los mercaderes vendieron ${offlineAutoQty} u. de recursos a buen precio (+${offlineAutoIron.toFixed(1)} de hierro).`,
    );
    logEvent(
      s,
      `Mientras no estabas, los mercaderes vendieron ${offlineAutoQty} u. de recursos a buen precio por ${offlineAutoIron.toFixed(1)} de hierro.`,
    );
  }
  // Log de uso de salas (v0.541): minutos simulados offline.
  trackRoomUseOffline(s, minutes, now);
  settleIronLedger(s, ironSnap, "Movimiento sin conexión", now);
  return {
    minutes, awayMinutes: awayMin, slept, reassigned, gains, trained,
    xpGained: Math.round(xpGained), levelUps,
    overflowIron: Math.floor(overflowGold), notes,
    attacks: {
      total: attacksAcc.total, won: attacksAcc.won, lost: attacksAcc.lost,
      lootIron: attacksAcc.lootIron, goldDrop: attacksAcc.goldDrop,
      stolenFood: attacksAcc.stolenFood, stolenIron: attacksAcc.stolenIron,
      stolenGold: attacksAcc.stolenGold, roomDamage: attacksAcc.roomDamage,
      roomsDamaged: [...attacksAcc.rooms.entries()]
        .map(([room, damage]) => ({ room, damage }))
        .sort((a, b) => b.damage - a.damage),
      orcsHurt: attacksAcc.hurt.size,
      prisoners: attacksAcc.prisoners, bosses: attacksAcc.bosses,
    },
  };
}

// ------------------------------------------------------------- acciones

export type ActionResult = { ok: boolean; msg: string };

/** Puerta de piso (v0.349): sin romper la losa del piso no se
 *  excava ninguna sala en él. Null si se puede excavar. */
export function floorGateMsg(s: GameState, cell: number): string | null {
  const floor = floorOfCell(cell);
  if (isFloorBroken(s, floor)) return null;
  const req = floorRequiredLevel(floor);
  const iron = floorBreakIronCost(floor);
  const gold = floorBreakGoldCost(floor);
  const cost = `${iron} de hierro${gold > 0 ? ` y ${gold} de oro` : ""}`;
  return playerLevel(s) < req
    ? `El piso ${floor + 1} aún no está roto: romperlo requiere refugio nivel ${req} (vas por el ${playerLevel(s)}), ${cost} y orcos con picos. Toca una celda del piso para romperlo.`
    : `El piso ${floor + 1} aún no está roto: manda orcos con picos a romper su losa (${cost}) antes de excavar salas en él.`;
}

/** Puertas de celda/piso compartidas por excavar
 *  (startDig) y construir al instante (buildRoom).
 *  Ronda 18 (MEDIA): buildRoom solo miraba celda libre,
 *  losa rota, unicidad, nivel y coste: construía sobre
 *  una excavación en curso (que al completar sobrescribía
 *  la sala y contaba dos construidas), en la celda que
 *  guardaba un jefe de piso y la primera sala de un piso
 *  profundo sin jefe ni floorsCleared. Ahora exige las
 *  mismas puertas que startDig/completeDig; con
 *  `instant`, además, la primera sala de un piso profundo
 *  sin liberar nunca se construye al instante: se excava
 *  y despierta a su jefe guardián, como manda el diseño.
 *  Null si se puede. */
export function digCellGateMsg(
  s: GameState, cell: number, opts: { instant?: boolean } = {},
): string | null {
  if (s.cells[cell]) return "Esa celda ya está excavada.";
  const gate = floorGateMsg(s, cell);
  if (gate) return gate;
  if (digJobAt(s, cell)) return "Ya se está excavando esa celda.";
  if ((s.pendingFloorRooms ?? []).some((q) => q.cell === cell) ||
      s.pendingFloorRoom?.cell === cell) {
    return "El jefe de este piso guarda esa celda: derróbalo primero.";
  }
  const floor = floorOfCell(cell);
  if (floor > 0 && !(s.floorsCleared ?? []).includes(floor)) {
    if ((s.pendingFloorRooms?.length ?? 0) > 0) {
      return "Ya hay una sala esperando a su jefe de piso: derróbalo antes de abrir otro piso.";
    }
    const busy = (s.digs ?? []).some((d) => floorOfCell(d.cell) === floor);
    if (busy) {
      return `Primero abre el piso ${floor + 1} y derrota a su jefe guardián antes de construir más en ese piso.`;
    }
    if (opts.instant &&
        !s.cells.some((r, i) => r && floorOfCell(i) === floor)) {
      return `La primera sala del piso ${floor + 1} se excava y despierta a su jefe guardián: derróbalo para abrir el piso antes de construir en él.`;
    }
  }
  return null;
}

export function buildRoom(
  s: GameState, cell: number, type: RoomType, paidOnChain = 0,
): ActionResult {
  const gate = digCellGateMsg(s, cell, { instant: true });
  if (gate) return { ok: false, msg: gate };
  if (type === "fundicion") {
    if (playerLevel(s) < FUNDICION_PLAYER_LEVEL) {
      return {
        ok: false,
        msg: `La Fundición requiere jugador nivel ${FUNDICION_PLAYER_LEVEL} (tienes ${playerLevel(s)}).`,
      };
    }
  }
  // Ronda 15 (BAJA): la unicidad se mira completa
  // (uniqueRoomExists: construida, excavándose o pendiente
  // de jefe de piso) también para la Fundición, que antes
  // solo miraba las celdas y admitía una segunda si la
  // primera estaba en pendingFloorRooms.
  if (isUniqueRoom(type) && uniqueRoomExists(s, type)) {
    return {
      ok: false,
      msg: type === "fundicion"
        ? "Ya tienes una Fundición: solo puede haber una."
        : `Ya tienes ${ROOMS[type].name}: solo puede haber 1.`,
    };
  }
  const required = digRequiredLevel(s);
  if (playerLevel(s) < required) {
    return {
      ok: false,
      msg: `Excavar otra sala requiere nivel de usuario ${required} (tienes ${playerLevel(s)}). Sube de nivel construyendo, mejorando, reclutando y reclamando objetivos.`,
    };
  }
  const cost = buildCost(s, type);
  if (s.resources.hierro < cost) return { ok: false, msg: `Faltan ${cost - Math.floor(s.resources.hierro)} de hierro.` };
  const goldCost = buildGoldCost(type);
  if (displayGold(s) < goldCost) {
    return { ok: false, msg: `Faltan ${goldCost - Math.floor(displayGold(s))} de oro para ${ROOMS[type].name} (cuesta ${cost} de hierro y ${goldCost} de oro).` };
  }
  addIron(s, -cost, `Construir ${ROOMS[type].name}`);
  if (goldCost > 0) burnGold(s, goldCost, "upgrade", paidOnChain, undefined, "build", type); // construir la Fundición quema oro de una vez (v0.186)
  s.cells[cell] = {
    type, level: 1, invested: cost, hp: roomMaxHp(1),
    ...(goldCost > 0 ? { investedGold: goldCost } : {}),
  };
  s.counters.built = (s.counters.built ?? 0) + 1;
  if (!s.counters.builtTypes.includes(type)) s.counters.builtTypes.push(type);
  logEvent(s, goldCost > 0
    ? `Construida: ${ROOMS[type].name} (-${cost} hierro y -${goldCost} oro).`
    : `Construida: ${ROOMS[type].name} (-${cost} hierro).`);
  return { ok: true, msg: `${ROOMS[type].name} construida.` };
}

// -------------------------------------------------------------
// Excavación con tiempo + pisos profundos + jefe de piso +
// expediciones (v0.242). Excavar ya no es instantáneo: asignas
// orcos que pican la celda (se les ve en el lienzo con barra de
// progreso); el tiempo depende de cuántos son y de su FUE y
// Eficiencia. Coste en hierro como construir antes; acelerar
// con oro quema en el Banco (cola de quema) y cancelar
// devuelve la mitad. Offline avanza con el tope de 3 h.
// -------------------------------------------------------------

/** Puntos de pico por minuto de un orco excavando. */
export function digPowerPerMin(orc: Orc): number {
  return (6 + effectiveStat(orc, "FUE") * 1.2 + (orc.stats.EFI ?? 0) * 0.8) *
    efficiencyFactor(orc) * healthFactor(orc) * fatigueFactor(orc) * sleepFactor(orc);
}
/** Trabajo total para excavar una celda: más hondo, más duro. */
export function digTotalWork(s: GameState, cell: number, type: RoomType): number {
  const floor = floorOfCell(cell);
  return Math.round((120 + buildCost(s, type) * 0.25) * (1 + floor * 0.25));
}
export function digJobAt(s: GameState, cell: number): DigJob | null {
  return (s.digs ?? []).find((d) => d.cell === cell) ?? null;
}
/** Orcos DISPONIBLES para excavar (v0.256): sin trabajo
 *  asignado y fuera de break, sueño, curación, entrenamiento/
 *  estudio, expedición y otra excavación. Ordenados por FUE
 *  efectiva (desempate: potencia de pico). El selector de
 *  EXCAVAR muestra solo estos, no la tribu entera. */
export function availableDiggers(s: GameState, now: number): Orc[] {
  return s.orcs
    .filter((o) => !orcBusyReason(s, o, now, { requireUnassigned: true }))
    .sort((a, b) =>
      effectiveStat(b, "FUE") - effectiveStat(a, "FUE") ||
      digPowerPerMin(b) - digPowerPerMin(a) ||
      a.name.localeCompare(b.name));
}
export function digEtaMin(s: GameState, job: DigJob): number {
  const power = job.orcIds.reduce((acc, id) => {
    const orc = s.orcs.find((o) => o.id === id);
    return acc + (orc && !orc.down ? digPowerPerMin(orc) : 0);
  }, 0);
  return power > 0 ? Math.max(0, job.total - job.progress) / power : Infinity;
}
/** Oro para terminar ya una excavación (se quema en el Banco). */
export function digAccelerateGoldCost(job: DigJob): number {
  const frac = Math.max(0, 1 - job.progress / Math.max(1, job.total));
  return Math.max(1, Math.ceil(frac * 10));
}

export function startDig(
  s: GameState, cell: number, type: RoomType, orcIds: number[],
  now: number, paidOnChain = 0,
): ActionResult {
  // Ronda 20: llegada de excavadores y puerta de ocupación
  // en la ventana real, no en un `now` editado.
  now = clampClockNow(now);
  // Ronda 18: mismas puertas de celda/piso que buildRoom
  // (digCellGateMsg), una sola fuente para las dos vías.
  const gate = digCellGateMsg(s, cell);
  if (gate) return { ok: false, msg: gate };
  const floor = floorOfCell(cell);
  if (type === "fundicion") {
    if (playerLevel(s) < FUNDICION_PLAYER_LEVEL) {
      return { ok: false, msg: `La Fundición requiere jugador nivel ${FUNDICION_PLAYER_LEVEL} (tienes ${playerLevel(s)}).` };
    }
  }
  // Ronda 15 (BAJA): idem en startDig — la Fundición solo
  // miraba celdas y excavaciones, no pendingFloorRooms, y
  // se podía excavar una segunda mientras la primera
  // esperaba a su jefe de piso.
  if (isUniqueRoom(type) && uniqueRoomExists(s, type)) {
    return {
      ok: false,
      msg: type === "fundicion"
        ? "Ya tienes una Fundición: solo puede haber una."
        : `Ya tienes ${ROOMS[type].name}: solo puede haber 1.`,
    };
  }
  const required = digRequiredLevel(s);
  if (playerLevel(s) < required) {
    return { ok: false, msg: `Excavar otra sala requiere nivel de usuario ${required} (tienes ${playerLevel(s)}). Sube de nivel construyendo, mejorando, reclutando y reclamando objetivos.` };
  }
  const diggers = [...new Set(orcIds)]
    .map((id) => s.orcs.find((o) => o.id === id))
    .filter((o): o is Orc => !!o);
  if (diggers.length === 0) {
    return { ok: false, msg: "Asigna al menos un orco a excavar." };
  }
  if (diggers.length > MAX_WORKERS) {
    return { ok: false, msg: `Máximo ${MAX_WORKERS} orcos excavando la misma celda.` };
  }
  for (const orc of diggers) {
    const busy = orcBusyReason(s, orc, now, { requireUnassigned: true });
    if (busy) return { ok: false, msg: `${orc.name} no puede excavar ahora: ${busy}.` };
  }
  const cost = buildCost(s, type);
  if (s.resources.hierro < cost) return { ok: false, msg: `Faltan ${cost - Math.floor(s.resources.hierro)} de hierro.` };
  const goldCost = buildGoldCost(type);
  if (displayGold(s) < goldCost) {
    return { ok: false, msg: `Faltan ${goldCost - Math.floor(displayGold(s))} de oro para ${ROOMS[type].name} (cuesta ${cost} de hierro y ${goldCost} de oro).` };
  }
  addIron(s, -cost, `Excavar ${ROOMS[type].name}`, now);
  if (goldCost > 0) burnGold(s, goldCost, "upgrade", paidOnChain, undefined, "build", type, now);
  const job: DigJob = {
    cell, type, progress: 0, total: digTotalWork(s, cell, type),
    orcIds: diggers.map((o) => o.id), ironCost: cost, goldCost, startedAt: now,
  };
  s.digs = [...(s.digs ?? []), job];
  for (const orc of diggers) {
    orc.arrivesAt = now + travelMs(orc.room, cell);
    orc.room = cell;
    orc.digCell = cell;
    orc.returnRoom = null;
  }
  const eta = Math.ceil(digEtaMin(s, job));
  logEvent(s, goldCost > 0
    ? `Excavando ${ROOMS[type].name} en el piso ${floor + 1} con ${diggers.length} orco${diggers.length > 1 ? "s" : ""} (-${cost} hierro y -${goldCost} oro, ~${eta} min).`
    : `Excavando ${ROOMS[type].name} en el piso ${floor + 1} con ${diggers.length} orco${diggers.length > 1 ? "s" : ""} (-${cost} hierro, ~${eta} min).`);
  return { ok: true, msg: `Excavando ${ROOMS[type].name}: ~${eta} min con ${diggers.length} orco${diggers.length > 1 ? "s" : ""}.` };
}

function freeDiggers(s: GameState, job: DigJob) {
  for (const id of job.orcIds) {
    const orc = s.orcs.find((o) => o.id === id);
    if (orc && orc.digCell === job.cell) orc.digCell = null;
  }
}

function completeDig(s: GameState, job: DigJob, now: number) {
  s.digs = (s.digs ?? []).filter((d) => d.cell !== job.cell);
  freeDiggers(s, job);
  // Ronda 18 (MEDIA): nunca sobrescribir una sala ya
  // construida ni una pendiente de jefe en la misma celda
  // (solape heredado de cuando buildRoom no miraba la
  // excavación en curso, o estado forjado). La excavación
  // no entrega sala: se devuelve su coste entero de
  // hierro y oro, no cuenta como construida y los
  // excavadores quedan sin sala, como al cancelar.
  const overlapped = Boolean(s.cells[job.cell]) ||
    (s.pendingFloorRooms ?? []).some((q) => q.cell === job.cell) ||
    s.pendingFloorRoom?.cell === job.cell;
  if (overlapped) {
    for (const id of job.orcIds) {
      const orc = s.orcs.find((o) => o.id === id);
      if (orc && orc.room === job.cell) {
        orc.room = null;
        orc.arrivesAt = null;
      }
    }
    if (job.ironCost > 0) {
      addIron(s, job.ironCost,
        `Devolución: la celda de ${ROOMS[job.type].name} ya estaba ocupada`, now);
    }
    if (job.goldCost > 0) {
      refundGold(s, job.goldCost, "cancelDig", job.type, now);
    }
    logEvent(s, `La excavación de ${ROOMS[job.type].name} terminó en una celda ya ocupada: no se sobrescribe nada y se devuelve lo pagado (+${job.ironCost} de hierro${job.goldCost > 0 ? ` y +${job.goldCost} de oro` : ""}).`);
    return;
  }
  s.counters.digsDone = (s.counters.digsDone ?? 0) + 1;
  const floor = floorOfCell(job.cell);
  // Jefe de piso: la primera celda de un piso profundo abre
  // el piso y despierta a su guardián; la sala queda
  // pendiente hasta derrotarlo. Los excavadores se quedan en
  // la celda para defenderla.
  if (floor > 0 && !(s.floorsCleared ?? []).includes(floor) &&
    !s.cells.some((r, i) => r && floorOfCell(i) === floor)) {
    const pending = {
      cell: job.cell, type: job.type,
      ironCost: job.ironCost, goldCost: job.goldCost,
    };
    s.pendingFloorRooms = [...(s.pendingFloorRooms ?? []).filter((q) => q.cell !== job.cell), pending];
    s.pendingFloorRoom = s.pendingFloorRooms[0] ?? pending;
    logEvent(s, `¡La excavación abre el piso ${floor + 1} y despierta a su jefe guardián! Derróbalo para construir ${ROOMS[job.type].name} y abrir el piso.`);
    spawnFloorBossSim(s, now);
    return;
  }
  s.cells[job.cell] = {
    type: job.type, level: 1, invested: job.ironCost, hp: roomMaxHp(1),
    ...(job.goldCost > 0 ? { investedGold: job.goldCost } : {}),
  };
  s.counters.built = (s.counters.built ?? 0) + 1;
  if (!s.counters.builtTypes.includes(job.type)) s.counters.builtTypes.push(job.type);
  logEvent(s, `Excavación terminada: ${ROOMS[job.type].name} construida en el piso ${floor + 1}. Los excavadores se quedan trabajando en ella.`);
}

/** Jefe de piso sin tiempo (v0.400): se retira para siempre y
 *  libera la celda. La sala ya pagada que guardaba se construye
 *  al instante y el piso queda abierto (floorsCleared), igual
 *  que al derrotarlo pero SIN botín y sin contar como jefe
 *  derrotado: el premio de vencerlo sigue siendo el botín. */
function releaseFloorBossTimeout(s: GameState, floor: number) {
  s.floorsCleared = [...new Set([...(s.floorsCleared ?? []), floor])];
  const pending = (s.pendingFloorRooms ?? [])
    .filter((q) => floorOfCell(q.cell) === floor);
  const built: string[] = [];
  for (const p of pending) {
    if (s.cells[p.cell]) continue;
    s.cells[p.cell] = {
      type: p.type, level: 1, invested: p.ironCost,
      hp: roomMaxHp(1),
      ...(p.goldCost > 0 ? { investedGold: p.goldCost } : {}),
    };
    s.counters.built = (s.counters.built ?? 0) + 1;
    if (!s.counters.builtTypes.includes(p.type)) {
      s.counters.builtTypes.push(p.type);
    }
    built.push(ROOMS[p.type].name);
  }
  s.pendingFloorRooms = (s.pendingFloorRooms ?? [])
    .filter((q) => floorOfCell(q.cell) !== floor);
  s.pendingFloorRoom = s.pendingFloorRooms[0] ?? null;
  s.floorBossCooldownUntil = 0;
  logEvent(s, built.length
    ? `Se acabó el tiempo del jefe del piso ${floor + 1}: se retira y libera la celda. ${built.join(", ")} construida y el piso queda abierto.`
    : `Se acabó el tiempo del jefe del piso ${floor + 1}: se retira y libera la celda. El piso queda abierto.`);
}

/** Aparece el jefe guardián del piso pendiente (si no hay
 *  otro incidente en curso; si lo hay, espera a que acabe).
 *  Ronda 21 (BAJA): sin clamp, un now pasado dejaba el
 *  deadline ya vencido y el piso se liberaba sin pelear en
 *  el siguiente tick. Wrapper acotado; tick/advanceDigs/
 *  completeDig usan el *Sim con su reloj simulado. */
export function spawnFloorBoss(s: GameState, now: number): boolean {
  return spawnFloorBossSim(s, clampClockNow(now));
}
function spawnFloorBossSim(s: GameState, now: number): boolean {
  const pending = s.pendingFloorRooms?.[0] ?? s.pendingFloorRoom;
  if (!pending || s.incident || now < (s.floorBossCooldownUntil ?? 0)) return false;
  s.pendingFloorRoom = pending;
  const floor = floorOfCell(pending.cell);
  if ((s.floorsCleared ?? []).includes(floor)) return false;
  const roomsBuilt = s.cells.filter(Boolean).length;
  const maxLevel = Math.max(1, ...s.orcs.map((o) => o.level));
  const scale = 1 + roomsBuilt * 0.1 + s.orcs.length * 0.06 + maxLevel * 0.05 + floor * 0.28;
  const def = ENEMIES.troll;
  const lvl = ENEMY_LEVELS[3];
  const hp = Math.round(def.hp * scale * lvl.hpMult);
  s.incident = {
    type: "troll", cell: pending.cell, hp, maxHp: hp, level: 3,
    floorBoss: floor, phase: "fighting",
    // v0.290: la cuenta arranca con su primer ataque.
    combatMs: 5 * 60_000,
    deadline: now + 5 * 60_000,
    reward: Math.round(def.reward * enemyLootFactor(scale) * lvl.rewardMult) + floor * 70,
    attack: def.attack * (1.0 + scale * 0.3) * lvl.attackMult,
    hitAcc: 0, enemyHitAcc: 0, enemyTargetIdx: 0, areaDamage: {},
    cells: [pending.cell, ...neighborCells(pending.cell)
      .filter((c) => s.cells[c] && !s.cells[c]?.ruined)],
  };
  s.lastIncidentAt = now;
  logEvent(s, `¡El jefe guardián del piso ${floor + 1} aparece en la celda excavada! Tus orcos de esa celda y las vecinas pueden golpearlo.`);
  return true;
}

/** Avanza las excavaciones `minutes` (tick y offline). */
export function advanceDigs(s: GameState, minutes: number, now: number) {
  if (!(minutes > 0)) return;
  for (const job of [...(s.digs ?? [])]) {
    const power = job.orcIds.reduce((acc, id) => {
      const orc = s.orcs.find((o) => o.id === id);
      return acc + (orc && !orc.down && orcArrived(orc, now) ? digPowerPerMin(orc) : 0);
    }, 0);
    job.progress += power * minutes;
    for (const id of job.orcIds) {
      const orc = s.orcs.find((o) => o.id === id);
      if (orc && !orc.down) {
        orc.fatigue = clamp((orc.fatigue ?? 0) + FATIGUE_GAIN_PER_MIN * minutes, 0, 100);
        gainXp(s, orc, ORC_XP_PER_MIN * minutes);
      }
    }
    if (job.progress >= job.total) completeDig(s, job, now);
  }
  spawnFloorBossSim(s, now);
}

/** Cancelar devuelve la mitad del hierro (y del oro). */
export function cancelDig(s: GameState, cell: number): ActionResult {
  const job = digJobAt(s, cell);
  if (!job) return { ok: false, msg: "No hay excavación en esa celda." };
  s.digs = (s.digs ?? []).filter((d) => d.cell !== cell);
  freeDiggers(s, job);
  for (const id of job.orcIds) {
    const orc = s.orcs.find((o) => o.id === id);
    if (orc && orc.room === cell && !s.cells[cell]) {
      orc.room = null;
      orc.arrivesAt = null;
    }
  }
  const refund = Math.floor(job.ironCost / 2);
  addIron(s, refund, `Excavación de ${ROOMS[job.type].name} cancelada (mitad de lo pagado)`);
  if (job.goldCost > 0) refundGold(s, Math.floor(job.goldCost / 2), "cancelDig", job.type);
  logEvent(s, job.goldCost > 0
    ? `Excavación de ${ROOMS[job.type].name} cancelada: +${refund} de hierro y +${Math.floor(job.goldCost / 2)} de oro (mitad de lo pagado).`
    : `Excavación de ${ROOMS[job.type].name} cancelada: +${refund} de hierro (mitad de lo pagado).`);
  return { ok: true, msg: `Excavación cancelada: +${refund} de hierro.` };
}

// -------------------------------------------------------------
// Romper el piso a pico (v0.349, orden del usuario): cada 9
// salas es un piso; cada piso requiere un nivel de refugio
// para poder romperlo; los orcos usan picos para ir rompiendo
// la losa y, una vez roto el piso, se puede excavar la sala.
// -------------------------------------------------------------

/** Trabajo total (puntos de pico) para romper la losa
 *  (v0.384: cada piso tarda más que el anterior). */
export function floorBreakTotalWork(floor: number): number {
  return Math.round(450 * (1 + floor * 0.6));
}
export function floorBreakEtaMin(s: GameState): number {
  const job = s.floorBreak;
  if (!job) return Infinity;
  const power = job.orcIds.reduce((acc, id) => {
    const orc = s.orcs.find((o) => o.id === id);
    return acc + (orc && !orc.down ? digPowerPerMin(orc) : 0);
  }, 0);
  return power > 0 ? Math.max(0, job.total - job.progress) / power : Infinity;
}

/** Celdas de la losa donde pica cada orco (v0.398): repartidos
 *  por las 9 salas del piso (0, 2, 4, 6) en vez de amontonados
 *  en la primera celda; así se les ve picando todo el piso. */
export const FLOOR_BREAK_CELL_OFFSETS = [0, 2, 4, 6];
export function floorBreakCellFor(floor: number, index: number): number {
  const offset = FLOOR_BREAK_CELL_OFFSETS[
    Math.max(0, Math.min(FLOOR_BREAK_CELL_OFFSETS.length - 1, index))
  ] ?? 0;
  return floor * FLOOR_CELLS + offset;
}

export function startFloorBreak(
  s: GameState, floor: number, orcIds: number[], now: number,
  paidOnChain = 0,
  opts: { alreadyPaid?: boolean; allowAssigned?: boolean } = {},
): ActionResult {
  now = clampClockNow(now);
  if (floor <= 0 || floor >= FLOOR_COUNT) {
    return { ok: false, msg: "Ese piso no se puede romper." };
  }
  if (isFloorBroken(s, floor)) {
    // Entrega ya pagada (v0.398): si el piso ya se rompió, la
    // entrega está cumplida; no se cobra ni se bloquea otra vez.
    if (opts.alreadyPaid)
      return { ok: true, msg: `El piso ${floor + 1} ya estaba roto.` };
    return { ok: false, msg: `El piso ${floor + 1} ya está roto: excava salas en él.` };
  }
  if (s.floorBreak) {
    if (opts.alreadyPaid && s.floorBreak.floor === floor)
      return { ok: true, msg: `El piso ${floor + 1} ya se está rompiendo a pico.` };
    return { ok: false, msg: `Ya se está rompiendo el piso ${s.floorBreak.floor + 1}: termina ese primero.` };
  }
  if (!isFloorBroken(s, floor - 1)) {
    return { ok: false, msg: `Primero rompe el piso ${floor}: no se llega al ${floor + 1} sin abrir el anterior.` };
  }
  const req = floorRequiredLevel(floor);
  if (playerLevel(s) < req) {
    return { ok: false, msg: `Romper el piso ${floor + 1} requiere refugio nivel ${req} (vas por el ${playerLevel(s)}).` };
  }
  const diggers = [...new Set(orcIds)]
    .map((id) => s.orcs.find((o) => o.id === id))
    .filter((o): o is Orc => !!o);
  if (diggers.length === 0) {
    return { ok: false, msg: "Asigna al menos un orco con pico a romper el piso." };
  }
  if (diggers.length > MAX_WORKERS) {
    return { ok: false, msg: `Máximo ${MAX_WORKERS} orcos rompiendo el piso.` };
  }
  for (const orc of diggers) {
    // Recuperación ya pagada (v0.398/v0.399): el oro ya se
    // cobró, así que la entrega no puede fallar porque el
    // orco esté asignado, de break, durmiendo, de patrulla,
    // borracho o de visita: se le saca de ahí y pica. Solo
    // bloquea lo imposible (caído, en enfermería, cuidando
    // bebé/embarazada, excavando, rompiendo otro piso o de
    // expedición); la recuperación elige a otro si hace falta.
    if (opts.alreadyPaid) {
      const hard = orc.down || orc.medical || orcMothering(orc) ||
        orc.digCell != null || orc.floorBreakFloor != null ||
        orc.expeditionId != null;
      if (hard)
        return { ok: false, msg: `${orc.name} no puede picar ahora.` };
      continue;
    }
    const busy = orcBusyReason(s, orc, now, {
      requireUnassigned: !opts.allowAssigned,
    });
    if (busy) return { ok: false, msg: `${orc.name} no puede picar ahora: ${busy}.` };
  }
  // Coste (v0.384): hierro creciente por piso y, desde el
  // piso 5, también oro (se quema como gasto premium).
  const ironCostFull = floorBreakIronCost(floor);
  const goldCost = floorBreakGoldCost(floor);
  // Ya pagado (v0.399): si el hierro bajó desde que se pagó
  // el oro, se descuenta lo que haya (y eso es lo que se
  // devuelve si se cancela): el piso pagado se rompe sin
  // volver a cobrar ni quedar bloqueado por el hierro.
  const ironCost = opts.alreadyPaid
    ? Math.min(ironCostFull, Math.max(0, Math.floor(s.resources.hierro)))
    : ironCostFull;
  if (!opts.alreadyPaid && s.resources.hierro < ironCost) {
    return { ok: false, msg: `Faltan ${ironCost - Math.floor(s.resources.hierro)} de hierro para romper el piso ${floor + 1} (cuesta ${ironCost} de hierro${goldCost > 0 ? ` y ${goldCost} de oro` : ""}).` };
  }
  // Ya pagado (v0.398): el oro salió del Banco al firmar; no se
  // vuelve a exigir saldo para entregar lo cobrado.
  if (!opts.alreadyPaid && displayGold(s) < goldCost) {
    return { ok: false, msg: `Faltan ${goldCost - Math.floor(displayGold(s))} de oro para romper el piso ${floor + 1} (cuesta ${ironCost} de hierro y ${goldCost} de oro).` };
  }
  addIron(s, -ironCost, `Romper el piso ${floor + 1}`, now);
  if (goldCost > 0) burnGold(s, goldCost, "upgrade", paidOnChain, undefined, "floorBreak", undefined, now);
  s.floorBreak = {
    floor, progress: 0, total: floorBreakTotalWork(floor),
    orcIds: diggers.map((o) => o.id), startedAt: now,
    ironCost, goldCost,
  };
  diggers.forEach((orc, index) => {
    const cell = floorBreakCellFor(floor, index);
    orc.arrivesAt = now + travelMs(orc.room, cell);
    orc.room = cell;
    orc.floorBreakFloor = floor;
    orc.returnRoom = null;
    orc.onBreak = false;
    orc.breakUntil = null;
    orc.sleeping = false;
    orc.defending = false;
    orc.patrolCell = null;
    orc.drunkUntil = null;
    orc.templeVisitUntil = null;
    orc.rescueTargetId = null;
    orc.nurseHomeCell = null;
    orc.train = 0;
  });
  const eta = Math.ceil(floorBreakEtaMin(s));
  logEvent(s, `Rompiendo el piso ${floor + 1} a pico con ${diggers.length} orco${diggers.length > 1 ? "s" : ""} (-${ironCost} hierro${goldCost > 0 ? ` y -${goldCost} oro` : ""}, ~${eta} min). Al romperlo se podrán excavar sus 9 salas.`);
  return { ok: true, msg: `Rompiendo el piso ${floor + 1}: ~${eta} min con ${diggers.length} orco${diggers.length > 1 ? "s" : ""}.` };
}

function freeFloorBreakers(s: GameState) {
  const job = s.floorBreak;
  if (!job) return;
  for (const id of job.orcIds) {
    const orc = s.orcs.find((o) => o.id === id);
    if (orc && orc.floorBreakFloor === job.floor) {
      orc.floorBreakFloor = null;
      if (orc.room !== null && !s.cells[orc.room]) {
        orc.room = null;
        orc.arrivesAt = null;
      }
    }
  }
}

/** Avanza la rotura del piso `minutes` (tick y offline). */
export function advanceFloorBreak(s: GameState, minutes: number, now: number) {
  const job = s.floorBreak;
  if (!job || !(minutes > 0)) return;
  const power = job.orcIds.reduce((acc, id) => {
    const orc = s.orcs.find((o) => o.id === id);
    return acc + (orc && !orc.down && orcArrived(orc, now) ? digPowerPerMin(orc) : 0);
  }, 0);
  job.progress += power * minutes;
  for (const id of job.orcIds) {
    const orc = s.orcs.find((o) => o.id === id);
    if (orc && !orc.down) {
      orc.fatigue = clamp((orc.fatigue ?? 0) + FATIGUE_GAIN_PER_MIN * minutes, 0, 100);
      gainXp(s, orc, ORC_XP_PER_MIN * minutes);
    }
  }
  if (job.progress >= job.total) {
    const floor = job.floor;
    freeFloorBreakers(s);
    s.floorBreak = null;
    s.brokenFloors = [...new Set([...(s.brokenFloors ?? []), floor])].sort((a, b) => a - b);
    logEvent(s, `¡Piso ${floor + 1} roto! Ya se pueden excavar sus 9 salas.`);
  }
}

export function cancelFloorBreak(s: GameState): ActionResult {
  if (!s.floorBreak) return { ok: false, msg: "No se está rompiendo ningún piso." };
  const floor = s.floorBreak.floor;
  const ironRefund = Math.floor((s.floorBreak.ironCost ?? 0) / 2);
  const goldRefund = Math.floor((s.floorBreak.goldCost ?? 0) / 2);
  freeFloorBreakers(s);
  s.floorBreak = null;
  addIron(s, ironRefund, `Rotura del piso ${floor + 1} cancelada (mitad de lo pagado)`);
  if (goldRefund > 0) refundGold(s, goldRefund, "cancelFloorBreak");
  logEvent(s, ironRefund > 0
    ? `Rotura del piso ${floor + 1} cancelada: +${ironRefund} de hierro${goldRefund > 0 ? ` y +${goldRefund} de oro` : ""} (mitad de lo pagado).`
    : `Rotura del piso ${floor + 1} cancelada: los orcos dejan los picos.`);
  return { ok: true, msg: `Rotura del piso ${floor + 1} cancelada.` };
}

/** Acelerar con oro: termina ya y el oro se quema en el Banco
 *  como gasto premium (categoría 2 = intención burnItem, igual
 *  que bendición/revivir; v0.256: antes la intención era
 *  burnUpgrade y la quema premium nunca verificaba contra
 *  ella, así que se pagaba y la excavación no avanzaba).
 *  `paidTotal` es el precio ya pagado de la intención: si la
 *  entrega llega tarde (recuperación tras pagar) se completa
 *  sin volver a exigir saldo ni cobrar el coste recalculado. */
export function accelerateDig(
  s: GameState, cell: number, now: number, paidOnChain = 0,
  paidTotal?: number,
): ActionResult {
  // Ronda 20: completar con `now` pasado dejaba el plazo
  // del jefe de piso ya vencido (liberación sin pelear).
  now = clampClockNow(now);
  const job = digJobAt(s, cell);
  const alreadyPaid = typeof paidTotal === "number" && paidTotal > 0;
  if (!job) {
    // Pagado y la excavación ya terminó sola: entrega cumplida,
    // sin cobrar otra vez ni dejar la intención bloqueada.
    if (alreadyPaid && s.cells[cell]) {
      return { ok: true, msg: "La excavación ya estaba terminada." };
    }
    return { ok: false, msg: "No hay excavación en esa celda." };
  }
  const gold = digAccelerateGoldCost(job);
  if (!alreadyPaid && displayGold(s) < gold) {
    return { ok: false, msg: `Faltan ${gold - Math.floor(displayGold(s))} de oro para acelerar (cuesta ${gold} de oro, que se quema en el Banco).` };
  }
  burnGold(s, alreadyPaid ? paidTotal : gold, "item", paidOnChain, undefined, "accelerateDig", job.type);
  logEvent(
    s,
    `Excavación de ${ROOMS[job.type].name} acelerada (-${alreadyPaid ? paidTotal : gold} de oro).`,
  );
  job.progress = job.total;
  completeDig(s, job, now);
  return { ok: true, msg: `Excavación acelerada (-${alreadyPaid ? paidTotal : gold} de oro quemado en el Banco).` };
}

// Expediciones (v0.242): mandar orcos fuera por botín con
// riesgo de heridos; duración y recompensa según nivel/equipo.
// v0.301 (auditoría run-4, medio): el tier 1 dominaba
// (568 hierro/h sin cap diario). Rendimiento por hora ahora
// creciente con el tier y cap de salidas al día abajo.
export const EXPEDITION_TIERS = [
  { tier: 1, minutes: 30, iron: 45, minerals: 15, food: 25, injuryChance: 0.08 },
  { tier: 2, minutes: 120, iron: 260, minerals: 90, food: 80, injuryChance: 0.16 },
  { tier: 3, minutes: 360, iron: 900, minerals: 330, food: 200, injuryChance: 0.28 },
] as const;
export const EXPEDITION_DAILY_CAP = 6;
// Gate tier2/3 (v0.311, auditoría run-5 alto economía): sin
// gate, un orco nivel 1 volvía del tier 3 con ~1.100 de
// hierro y XP para saltar a nivel 5 de golpe. Ahora el tier
// exige nivel de jugador, nivel mínimo de CADA orco y sala
// de apoyo construida; la XP por expedición tiene tope.
export const EXPEDITION_GATES: Record<number, {
  playerLevel: number; orcLevel: number; room: RoomType | null;
  xpCap: number;
}> = {
  1: { playerLevel: 1, orcLevel: 1, room: null, xpCap: 30 },
  2: { playerLevel: 5, orcLevel: 3, room: "torre", xpCap: 60 },
  3: { playerLevel: 10, orcLevel: 6, room: "armeria", xpCap: 90 },
};
/** ¿Hay alguna sala de este tipo operativa ahora (con
 *  energía y sin ataque, cellOperative)? Con duplicadas
 *  heredadas basta una operativa. */
export function operativeRoomExists(
  s: GameState, type: RoomType, now: number = Date.now(),
): boolean {
  const opts = operativeCells(s, now);
  return s.cells.some((r, i) =>
    r?.type === type && cellOperative(s, i, now, opts));
}
/** Como operativeRoomExists pero con la puerta estricta
 *  (ronda 16): la sala vacía en standby sin energía real
 *  para ocuparla no cumple. Para iniciar servicios
 *  (expedición y su gate); con duplicadas basta una. */
export function operativeRoomExistsStrict(
  s: GameState, type: RoomType, now: number = Date.now(),
  opts?: StrictOperativeOpts,
): boolean {
  return s.cells.some((r, i) =>
    r?.type === type && cellOperativeStrict(s, i, now, opts));
}
/** Nivel de la sala de ese tipo operativa ESTRICTA más alta
 *  (ronda 17): 0 si ninguna rinde. Para servicios que se
 *  inician desde el panel sin ocupar la sala (bendición,
 *  vender/convertir prisioneros, depositar/retirar,
 *  protección de la tesorería, aceptar/re-tirar candidatos
 *  de radio): una sala vacía en standby sin energía real,
 *  arruinada o bajo ataque no presta el servicio, y el nivel
 *  que cuenta es el de la sala que sí rinde, no el máximo
 *  construido. */
export function operativeRoomLevelStrict(
  s: GameState, type: RoomType, now: number = Date.now(),
  opts?: StrictOperativeOpts,
): number {
  let best = 0;
  s.cells.forEach((r, i) => {
    if (r?.type === type && r.level > best &&
        cellOperativeStrict(s, i, now, opts)) best = r.level;
  });
  return best;
}
export function expeditionGate(
  s: GameState, tier: number, party: Orc[], now: number = Date.now(),
): string | null {
  const gate = EXPEDITION_GATES[tier];
  if (!gate) return "Expedición no válida.";
  if (playerLevel(s) < gate.playerLevel)
    return `La expedición nivel ${tier} pide refugio nivel ${gate.playerLevel} (vas por el ${playerLevel(s)}).`;
  if (gate.room && !roomLevelOf(s, gate.room))
    return `La expedición nivel ${tier} pide una sala de ${ROOMS[gate.room].name} construida.`;
  // Ronda 15 (BAJA): la sala del gate (torre nv2, armería
  // nv3) tiene que estar operativa, no solo construida:
  // arruinada ya la excluía roomLevelOf, pero sin energía o
  // bajo ataque también dejaba salir. Ronda 16: puerta
  // ESTRICTA — vacía en standby sin energía real tampoco
  // cumple el gate, contando que la partida deja sus
  // puestos al salir.
  if (gate.room && !operativeRoomExistsStrict(s, gate.room, now, {
    excludeOrcIds: party.map((o) => o.id),
  }))
    return `La expedición nivel ${tier} pide una sala de ${ROOMS[gate.room].name} operativa (con energía y sin ataque).`;
  const weak = party.find((o) => o.level < gate.orcLevel);
  if (weak)
    return `${weak.name} es nivel ${weak.level}: la expedición nivel ${tier} pide orcos nivel ${gate.orcLevel}+.`;
  return null;
}

export function startExpedition(
  s: GameState, orcIds: number[], tier: number, now: number,
): ActionResult {
  // Ronda 20: días pasados/futuros renovaban el cupo de
  // 6 salidas/día y endsAt pasado cobraba el botín ya.
  now = clampClockNow(now);
  const def = EXPEDITION_TIERS.find((t) => t.tier === tier);
  if (!def) return { ok: false, msg: "Expedición no válida." };
  // v0.349: las expediciones salen de su sala.
  if (!roomLevelOf(s, "expedicion")) {
    return { ok: false, msg: "Necesitas una Sala de expedición construida para mandar expediciones." };
  }
  // Ronda 15 (BAJA): y operativa (con energía y sin
  // ataque): sin eso salían expediciones desde una sala
  // apagada o peleando. Ronda 16: puerta ESTRICTA — vacía
  // en standby sin energía real tampoco deja salir,
  // contando que la partida deja sus puestos al salir (si
  // era el único del generador, su generación no cuenta).
  const party = [...new Set(orcIds)]
    .map((id) => s.orcs.find((o) => o.id === id))
    .filter((o): o is Orc => !!o);
  if (!operativeRoomExistsStrict(s, "expedicion", now, {
    excludeOrcIds: party.map((o) => o.id),
  })) {
    return { ok: false, msg: "La Sala de expedición no está operativa (sin energía o bajo ataque): no salen expediciones ahora." };
  }
  if (party.length === 0) return { ok: false, msg: "Elige al menos un orco para la expedición." };
  if (party.length > MAX_WORKERS) return { ok: false, msg: `Máximo ${MAX_WORKERS} orcos por expedición.` };
  const gateMsg = expeditionGate(s, tier, party, now);
  if (gateMsg) return { ok: false, msg: gateMsg };
  if ((s.expeditions?.length ?? 0) >= EXPEDITION_MAX_SIMULTANEOUS) {
    return { ok: false, msg: `Máximo ${EXPEDITION_MAX_SIMULTANEOUS} expediciones a la vez.` };
  }
  const expDay = new Date(now).toISOString().slice(0, 10);
  // Ronda 11: solo un día pasado válido resetea el cupo.
  if (isDayKey(s.expeditionDay) && expDay > s.expeditionDay) {
    s.expeditionDay = expDay;
    s.expeditionsToday = 0;
  } else if (s.expeditionDay !== expDay) {
    s.expeditionDay = expDay;
  }
  if ((s.expeditionsToday ?? 0) >= EXPEDITION_DAILY_CAP) {
    return { ok: false, msg: `La tribu ya hizo ${EXPEDITION_DAILY_CAP} expediciones hoy. Mañana más.` };
  }
  const foodCost = (EXPEDITION_FOOD_PER_ORC[tier] ?? 20) * party.length;
  if (s.resources.comida < foodCost) {
    return { ok: false, msg: `Faltan provisiones: la expedición necesita ${foodCost} de comida.` };
  }
  for (const orc of party) {
    const busy = orcBusyReason(s, orc, now);
    if (busy) return { ok: false, msg: `${orc.name} no puede salir de expedición ahora: ${busy}.` };
    if (orc.health < orc.maxHealth * 0.4) {
      return { ok: false, msg: `${orc.name} está demasiado herido para una expedición (mínimo 40% de vida).` };
    }
  }
  s.resources.comida -= foodCost;
  s.expeditionsToday = (s.expeditionsToday ?? 0) + 1;
  const id = now + Math.floor(Math.random() * 100000);
  // Guía presente al salir (v0.571): su nivel queda fijado
  // en la expedición (+10% botín, -10% heridos por nivel).
  // Ronda 14 (BAJA): si el Guía sale EN la partida no se da
  // su propio bono: los miembros del grupo quedan excluidos
  // del cálculo (puede salir, pero sin bono de Guía).
  const guide = roleStaffInfo(s, "expedicion", now, {
    excludeOrcIds: party.map((o) => o.id),
  });
  const exp: Expedition = {
    id, orcIds: party.map((o) => o.id), tier,
    startedAt: now, endsAt: now + def.minutes * 60_000,
    guideLevel: guide.workers > 0 ? guide.level : 0,
  };
  s.expeditions = [...(s.expeditions ?? []), exp];
  for (const orc of party) {
    orc.room = null;
    orc.arrivesAt = null;
    orc.returnRoom = null;
    orc.expeditionId = id;
  }
  logEvent(s, `Expedición nivel ${tier} en marcha con ${party.map((o) => o.name).join(", ")} (${def.minutes} min).`);
  return { ok: true, msg: `Expedición nivel ${tier} en marcha (${def.minutes} min).` };
}

/** Resuelve expediciones terminadas: botín según nivel y
 *  equipo de la partida, riesgo de heridos y XP. */
export function resolveExpeditions(s: GameState, now: number, lootFactor = 1) {
  for (const exp of [...(s.expeditions ?? [])]) {
    if (now < exp.endsAt) continue;
    s.expeditions = (s.expeditions ?? []).filter((e) => e.id !== exp.id);
    const def = EXPEDITION_TIERS.find((t) => t.tier === exp.tier) ?? EXPEDITION_TIERS[0];
    const party = exp.orcIds
      .map((id) => s.orcs.find((o) => o.id === id))
      .filter((o): o is Orc => !!o);
    const power = party.reduce(
      (acc, o) => acc + o.level * 0.06 + orcDamage(o) * 0.01 +
        effectiveStat(o, "SUE") * 0.01, 0,
    );
    if (party.length === 0) {
      logEvent(s, `Expedición nivel ${exp.tier} sin orcos: vuelve sin botín.`);
      continue;
    }
    const luck = 0.8 + Math.random() * 0.5;
    // Guía (v0.571): nivel fijado al salir; expediciones de
    // partidas anteriores usan el Guía presente al volver
    // (ronda 14: sin contar a los que vuelven en la partida).
    const guideLevel = exp.guideLevel ??
      (() => { const g = roleStaffInfo(s, "expedicion", now, {
          excludeOrcIds: exp.orcIds,
        });
        return g.workers > 0 ? g.level : 0; })();
    const guideMult = 1 + guideLootBonusPct(guideLevel) / 100;
    const mult = Math.min(EXPEDITION_POWER_MULT_CAP, 1 + power) * Math.max(0, Math.min(1, lootFactor)) * guideMult;
    const iron = Math.round(def.iron * mult * luck);
    const minerals = Math.round(def.minerals * mult * luck);
    const food = Math.round(def.food * luck * Math.max(0, Math.min(1, lootFactor)) * guideMult);
    addIron(s, iron, `Botín de expedición nivel ${exp.tier}`, now);
    addGeneratedIron(s, iron);
    addEarnedIron(s, iron);
    const d = derived(s, now);
    s.resources.minerales = Math.min(d.storage.minerales, s.resources.minerales + minerals);
    s.resources.comida = Math.min(d.storage.comida, s.resources.comida + food);
    s.counters.produced.minerales += minerals;
    s.counters.produced.comida += food;
    const hurt: string[] = [];
    for (const orc of party) {
      orc.expeditionId = null;
      orc.room = null;
      orc.fatigue = clamp((orc.fatigue ?? 0) + 25, 0, 100);
      // XP con tope por tier (v0.311): 288 XP de golpe
      // subían un orco nivel 1 a 5 en una salida.
      gainXp(s, orc, Math.min(
        def.minutes * 0.8,
        EXPEDITION_GATES[exp.tier]?.xpCap ?? 30,
      ));
      const gearGuard = Math.min(0.1, orcDamage(orc) * 0.004);
      if (Math.random() < Math.max(0.02, (def.injuryChance - gearGuard) * guideInjuryFactor(guideLevel))) {
        const dmg = Math.round(orc.maxHealth * (0.15 + Math.random() * 0.25));
        orc.health = Math.max(1, orc.health - dmg);
        hurt.push(`${orc.name} (-${dmg} vida)`);
      }
    }
    s.counters.expeditionsDone = (s.counters.expeditionsDone ?? 0) + 1;
    logEvent(s, `Expedición nivel ${exp.tier} de vuelta: +${iron} hierro, +${minerals} minerales, +${food} comida.${guideLevel > 0 ? ` El Guía sumó +${guideLootBonusPct(guideLevel)}% de botín y menos heridos.` : ""}${hurt.length ? ` Heridos: ${hurt.join(", ")}.` : " Sin heridos."} Los orcos quedan sin sala: reasígnalos.`);
  }
}

export function upgradeRoom(
  s: GameState, cell: number, paidOnChain = 0,
): ActionResult {
  const room = s.cells[cell];
  if (!room) return { ok: false, msg: "No hay sala ahí." };
  if (room.ruined) {
    return { ok: false, msg: `${ROOMS[room.type].name} está arruinada: reconstrúyela primero.` };
  }
  if (room.level >= ROOM_MAX_LEVEL) return { ok: false, msg: "Nivel máximo alcanzado." };
  const cost = upgradeCost(room);
  if (s.resources.hierro < cost) return { ok: false, msg: `Faltan ${cost - Math.floor(s.resources.hierro)} de hierro.` };
  const goldCost = upgradeGoldCost(room);
  if (displayGold(s) < goldCost) {
    return { ok: false, msg: `Faltan ${goldCost - Math.floor(displayGold(s))} de oro para subir ${ROOMS[room.type].name} a nivel ${room.level + 1} (cuesta ${cost} de hierro y ${goldCost} de oro, que se quema al instante).` };
  }
  addIron(s, -cost, `${ROOMS[room.type].name} nivel ${room.level + 1}`);
  if (goldCost > 0) {
    burnGold(s, goldCost, "upgrade", paidOnChain, undefined, "upgrade", `${room.type}:${room.level + 1}`); // mejorar quema el oro de una vez (v0.186; nivel 5 de cualquier sala desde v0.209)
    room.investedGold = roomInvestedGold(room) + goldCost;
  }
  room.invested = roomInvested(room) + cost;
  // La mejora suma la vida extra del nuevo nivel (el daño queda).
  room.hp = (room.hp ?? roomMaxHp(room.level)) +
    (roomMaxHp(room.level + 1) - roomMaxHp(room.level));
  room.level++;
  s.counters.upgraded = (s.counters.upgraded ?? 0) + 1;
  logEvent(s, goldCost > 0
    ? `${ROOMS[room.type].name} mejorada a nivel ${room.level} (-${cost} hierro y -${goldCost} oro).`
    : `${ROOMS[room.type].name} mejorada a nivel ${room.level}.`);
  return { ok: true, msg: `${ROOMS[room.type].name} nivel ${room.level}.` };
}

/** Reconstruye una sala arruinada por oro según su nivel: vuelve
 *  a funcionar a vida completa, conservando tipo y nivel. */
export function rebuildRoom(s: GameState, cell: number): ActionResult {
  const room = s.cells[cell];
  if (!room) return { ok: false, msg: "No hay sala ahí." };
  if (!room.ruined) return { ok: false, msg: "Esa sala no está arruinada." };
  const cost = rebuildCost(room.level);
  if (s.resources.hierro < cost) {
    return { ok: false, msg: `Faltan ${cost - Math.floor(s.resources.hierro)} de hierro para reconstruir.` };
  }
  addIron(s, -cost, `Reconstruir ${ROOMS[room.type].name}`);
  room.invested = roomInvested(room) + cost;
  room.ruined = false;
  room.hp = roomMaxHp(room.level);
  logEvent(s, `${ROOMS[room.type].name} reconstruida (-${cost} hierro).`);
  return { ok: true, msg: `${ROOMS[room.type].name} reconstruida.` };
}

/** Repara una sala dañada (sin arruinar) a vida completa. */
export function repairRoom(s: GameState, cell: number): ActionResult {
  const room = s.cells[cell];
  if (!room) return { ok: false, msg: "No hay sala ahí." };
  if (room.ruined) {
    return { ok: false, msg: `${ROOMS[room.type].name} está arruinada: hay que reconstruirla.` };
  }
  const cost = repairCost(room);
  if (cost <= 0) return { ok: false, msg: "La sala ya está a vida completa." };
  if (s.resources.hierro < cost) {
    return { ok: false, msg: `Faltan ${cost - Math.floor(s.resources.hierro)} de hierro para reparar.` };
  }
  addIron(s, -cost, `Reparar ${ROOMS[room.type].name}`);
  room.invested = roomInvested(room) + cost;
  room.hp = roomMaxHp(room.level);
  logEvent(s, `${ROOMS[room.type].name} reparada (-${cost} hierro).`);
  return { ok: true, msg: `${ROOMS[room.type].name} reparada.` };
}

/** Demuele la sala: devuelve el 75% de lo invertido, libera a sus
 *  orcos y la celda vuelve a roca excavable. */
export function demolishRoom(s: GameState, cell: number, now: number): ActionResult {
  // Ronda 20: futuro vencía el bloqueo de entrenamiento y
  // movía plazos del incidente redirigido.
  now = clampClockNow(now);
  const room = s.cells[cell];
  if (!room) return { ok: false, msg: "No hay sala ahí." };
  if (roomWorkers(s, cell).some((o) => orcLocked(o, now))) {
    return { ok: false, msg: "No se puede demoler: hay orcos bloqueados entrenando en esta sala." };
  }
  if (room.type === "guarderia" && (s.nurseryBaby || roomOrcs(s, cell).some((o) => orcMothering(o)))) {
    return { ok: false, msg: "No se puede demoler la guardería con una madre o un bebé dentro." };
  }
  const downHere = roomOrcs(s, cell).find((o) => o.down);
  if (downHere) {
    return {
      ok: false,
      msg: `No se puede demoler: ${downHere.name} está caído en esta sala. Revívelo con una poción de salud primero.`,
    };
  }
  const refund = demolishRefund(room);
  const refundGoldAmount = demolishRefundGold(room);
  const name = ROOMS[room.type].name;
  let freed = 0;
  for (const orc of s.orcs) {
    if (orc.returnRoom === cell) orc.returnRoom = null;
    if (orc.room === cell) {
      orc.room = null;
      orc.arrivesAt = null;
      orc.medical = null;
      orc.train = 0;
      orc.onBreak = false;
      orc.breakUntil = null;
      orc.returnRoom = null;
      orc.sleeping = false;
      orc.defending = false;
      orc.templeVisitUntil = null;
      orc.templeVisitKind = null;
      orc.patrolCell = null; orc.patrolStartAt = null; orc.patrolArriveAt = null;
      orc.patrolLeaveAt = null; orc.patrolBackAt = null; orc.patrolSearched = false;
      freed++;
    }
  }
  // Estados derivados de la sala demolida (v0.288): nada queda colgado.
  // Ronda 11: un job forjado no cobra devolución al demoler.
  sanitizeArmoryJob(s, now);
  if (room.type === "armeria" && s.armoryJob &&
      !s.cells.some((r, i) => i !== cell && r?.type === "armeria" && !r.ruined)) {
    const cost = armoryCraftCost(s.armoryJob.level);
    addIron(s, cost.hierro, "Devolución: fabricación de la armería cancelada al demoler", now);
    s.resources.minerales += cost.minerales;
    s.armoryJob = null;
  }
  if (room.type === "laboratorio" &&
      !s.cells.some((r, i) => i !== cell && r?.type === "laboratorio" && !r.ruined)) {
    s.labNextAt = undefined; s.labNextAtByCell = {};
    s.labProgressByCell = {};
  }
  if (room.type === "tesoreria" &&
      !s.cells.some((r, i) => i !== cell && r?.type === "tesoreria" && !r.ruined)) {
    addIron(s, Math.floor(s.treasuryIron ?? 0), "Hierro guardado devuelto al demoler la Tesorería", now);
    s.treasuryIron = 0; s.treasuryIronAcc = 0; s.treasuryAcc = 0;
  }
  if (room.type === "templo" &&
      !s.cells.some((r, i) => i !== cell && r?.type === "templo" && !r.ruined)) {
    s.nextTempleVisitAt = undefined;
  }
  // Ronda 17 (BAJA): demoler la prisión libera a los
  // prisioneros que ya no caben (sin otra prisión, todos).
  // Antes quedaban 2 guardados sin sala (ensureState) y se
  // podían vender/convertir tras demolerla.
  let prisonersFreed = 0;
  if (room.type === "prision") {
    const restLevel = Math.max(0, ...s.cells.map((r, i) =>
      i !== cell && r?.type === "prision" && !r.ruined ? r.level : 0));
    const cap = prisonerCapacity(restLevel);
    if ((s.prisoners ?? 0) > cap) {
      prisonersFreed = (s.prisoners ?? 0) - cap;
      s.prisoners = cap;
    }
  }
  // Ronda 14 (BAJA): demoler la sala objetivo ya no cancela
  // el incidente ni al JEFE sin robo. El enemigo se redirige
  // a otra sala como cuando destruye la suya (el JEFE, a la
  // atacada con menos vida de su conjunto; si no queda
  // ninguna, a la sala no almacén más cercana con conjunto
  // nuevo), y si no queda sala alguna roba como al vencer
  // el plazo. Demoler una vecina del JEFE solo la saca de
  // su conjunto: el ataque sigue.
  let retargetMsg = "";
  if (s.incident && s.incident.floorBoss == null &&
      (s.incident.cell === cell ||
        (enemyLevelOf(s.incident) === 3 &&
          incidentCells(s, s.incident).includes(cell)))) {
    const inc = s.incident;
    const isBoss = enemyLevelOf(inc) === 3;
    const roomHpFrac = (c: number) => {
      const r = s.cells[c];
      return r ? (r.hp ?? roomMaxHp(r.level)) /
        Math.max(1, roomMaxHp(r.level)) : 1;
    };
    if (isBoss && Array.isArray(inc.cells)) {
      inc.cells = inc.cells.filter((c) => c !== cell);
    }
    if (inc.cell !== cell) {
      // Vecina demolida: el JEFE sigue en su sala.
      retargetMsg = " El JEFE sigue atacando las demás salas.";
    } else {
      const inSet = isBoss
        ? (inc.cells ?? []).filter((c) =>
            c !== cell && s.cells[c] && !s.cells[c]?.ruined)
        : [];
      const nextCell = inSet.length
        ? inSet.sort((a, b) => roomHpFrac(a) - roomHpFrac(b))[0]
        : s.cells
            .map((r, i) => (r && !r.ruined && i !== cell &&
              r.type !== "almacen" ? i : -1))
            .filter((i) => i >= 0)
            .sort((a, b) => Math.abs(a - cell) - Math.abs(b - cell))[0];
      if (nextCell !== undefined) {
        const nextRoom = s.cells[nextCell]!;
        if (isBoss && inSet.length) {
          inc.moveFromCell = cell;
          inc.moveToCell = nextCell;
          inc.moveStartAt = now;
          inc.moveEndAt = now + Math.max(700, Math.min(2600,
            travelMs(cell, nextCell) * 0.7));
          inc.cell = nextCell;
          inc.nextMoveAt = inc.moveEndAt + 6500;
          inc.roomDamage = inc.areaDamage?.[String(nextCell)] ?? 0;
        } else {
          inc.cell = nextCell;
          inc.phase = "arriving";
          inc.arriveStart = now;
          inc.arriveEnd = now + Math.max(900,
            travelMs(null, nextCell) * 0.6);
          // Si el combate aún no empezó, el plazo provisional
          // se refija a la nueva llegada; si ya peleaba, el
          // plazo sigue corriendo como al destruir su sala.
          if (inc.combatStartedAt == null) {
            inc.deadline = inc.arriveEnd + (inc.combatMs ??
              ENEMIES[enemyOf(inc)].deadlineSec * 1000);
          }
          inc.roomDamage = 0;
          if (isBoss) {
            inc.cells = [nextCell, ...neighborCells(nextCell)
              .filter((c) => s.cells[c] && !s.cells[c]?.ruined)];
            inc.moveFromCell = undefined;
            inc.moveToCell = undefined;
            inc.moveStartAt = undefined;
            inc.moveEndAt = undefined;
          }
          returnGuardsToPost(s, now);
        }
        inc.roomDamageWarned = false;
        inc.orcsFell = false;
        retargetMsg = ` El enemigo va a por ${ROOMS[nextRoom.type].name}: ¡defiéndela!`;
        logEvent(s, `Demoliste la sala que atacaba el enemigo: va a por ${ROOMS[nextRoom.type].name}. ¡Defiéndela!`);
      } else {
        // Sin sala a la que ir: roba como al vencer el plazo.
        const stolenFood = Math.round(s.resources.comida * 0.15);
        const stolenIron = Math.round(s.resources.hierro * 0.1);
        s.resources.comida -= stolenFood;
        addIron(s, -stolenIron, "Robo: el enemigo saqueó al quedarse sin sala que atacar", now);
        for (const o of s.orcs) o.happiness = Math.max(0, o.happiness - 8);
        logEvent(s, `El enemigo se quedó sin sala que atacar y saqueó: -${stolenFood} comida, -${stolenIron} hierro.`);
        retargetMsg = ` El enemigo saqueó: -${stolenFood} comida, -${stolenIron} hierro.`;
        s.incident = null;
        s.lastIncidentAt = now;
        s.nextIncidentAt = now + 3 * 60_000;
        returnGuardsToPost(s, now);
      }
    }
  }
  s.cells[cell] = null;
  addIron(s, refund, `Demoler ${name} (75% de lo invertido)`, now);
  if (refundGoldAmount > 0) refundGold(s, refundGoldAmount, "demolish", room.type, now);
  // Sin radio no hay señal: si era la última radio construida,
  // los candidatos en espera se marchan también (orden del
  // usuario 2026-12-21). Si queda otra radio (aunque esté
  // arruinada y haya que reconstruirla), se quedan esperando.
  let candidatesLeft = 0;
  if (room.type === "radio" && !s.cells.some((r) => r?.type === "radio")) {
    candidatesLeft = s.candidates?.length ?? 0;
    s.candidates = [];
    s.radioProgress = 0;
    s.radioReadyWarned = false;
  }
  logEvent(
    s,
    `${name} demolida: +${refund} de hierro${refundGoldAmount > 0 ? ` y +${refundGoldAmount} de oro` : ""} (75% de lo invertido)${freed ? `, ${freed} orco${freed > 1 ? "s" : ""} sin sala` : ""}.`,
  );
  if (candidatesLeft > 0) {
    logEvent(
      s,
      `Sin radio, ${candidatesLeft === 1 ? "el candidato en espera se marchó" : `los ${candidatesLeft} candidatos en espera se marcharon`}.`,
    );
  }
  if (prisonersFreed > 0) {
    logEvent(
      s,
      `Sin prisión donde guardarlos, ${prisonersFreed === 1 ? "el prisionero se liberó" : `se liberaron ${prisonersFreed} prisioneros`}.`,
    );
  }
  const refundText = refundGoldAmount > 0
    ? `+${refund} de hierro y +${refundGoldAmount} de oro`
    : `+${refund} de hierro`;
  return {
    ok: true,
    msg: (candidatesLeft > 0
      ? `${name} demolida. ${refundText}. Sin radio, ${candidatesLeft === 1 ? "el candidato en espera se marchó" : `los ${candidatesLeft} candidatos en espera se marcharon`}.`
      : `${name} demolida. ${refundText}.`) +
      (prisonersFreed > 0
        ? ` ${prisonersFreed === 1 ? "El prisionero se liberó" : `Se liberaron ${prisonersFreed} prisioneros`} sin prisión donde guardarlos.`
        : "") + retargetMsg,
  };
}

/** Salas de doble propósito (v0.440): el orco puede ir a
 *  TRABAJAR o a USAR el servicio. Devuelve las dos opciones
 *  solo si ambas están disponibles ahora; si no, null y se
 *  asigna directo como antes. */
export interface DualPurpose {
  workLabel: string;
  serviceLabel: string;
}
export function dualPurposeOptions(
  s: GameState, orc: Orc, cell: number, now: number = Date.now(),
): DualPurpose | null {
  const room = s.cells[cell];
  if (!room || room.ruined || orc.down || orc.medical) return null;
  const staffFull = orc.room !== cell &&
    roomStaff(s, cell).length >= roomWorkerCap(room.type);
  const canWork = !staffFull && !roomRequirementMsg(room.type, orc);
  switch (room.type) {
    case "enfermeria":
    case "hospital":
      // Trabajar de médico o tumbarse de paciente (si está
      // herido y la sala puede curar de verdad, ronda 18:
      // personal presente, energía real y sin ataque).
      return canWork && orc.health < orc.maxHealth &&
          medicalRoomOperative(s, cell, now, orc.id)
        ? { workLabel: "Trabajar curando", serviceLabel: "Curarse como paciente" }
        : null;
    case "cerveceria":
      // Tabernero o cliente de break (con tabernero presente
      // y taberna operativa estricta, ronda 17).
      return canWork && tavernHasKeeper(s, cell, now, orc.id) &&
          cellOperativeStrict(s, cell, now, {
            excludeOrcIds: [orc.id],
          }) &&
          tavernGuests(s, cell, orc.id) < TAVERN_GUESTS
        ? { workLabel: "Trabajar de tabernero", serviceLabel: "Tomar algo de break" }
        : null;
    case "templo":
      // Ronda 17: visitar exige templo operativo estricto
      // (contando que el visitante deja su puesto).
      return canWork && cellOperativeStrict(s, cell, now, {
          excludeOrcIds: [orc.id],
        })
        ? { workLabel: "Trabajar de padre", serviceLabel: "Visitar el templo" }
        : null;
    case "dormitorio":
      // v0.581: el dormitorio no tiene puestos; asignar a un
      // orco aquí lo manda a dormir directamente (assignOrc),
      // sin opción de quedarse asignado despierto.
      return null;
    default:
      return null;
  }
}

/** Asigna con propósito elegido (v0.440): "work" es la
 *  asignación normal; "service" manda al orco a curarse,
 *  dormir, tomar algo o visitar el templo según la sala. */
export function assignOrcPurpose(
  s: GameState, orcId: number, cell: number,
  purpose: "work" | "service", now: number = Date.now(),
): ActionResult {
  // Ronda 20: llegada/break/visita se fijan desde `now`.
  return assignOrcPurposeSim(s, orcId, cell, purpose, clampClockNow(now));
}
function assignOrcPurposeSim(
  s: GameState, orcId: number, cell: number,
  purpose: "work" | "service", now: number = Date.now(),
): ActionResult {
  if (purpose === "work" && s.cells[cell]?.type === "dormitorio") {
    return { ok: false, msg: "El dormitorio no tiene puestos: los orcos vienen a dormir, no a trabajar." };
  }
  if (purpose === "work") return assignOrcSim(s, orcId, cell, now);
  const orc = s.orcs.find((o) => o.id === orcId);
  const room = s.cells[cell];
  if (!orc || !room) return { ok: false, msg: "Orco o sala no encontrados." };
  // Ronda 14 (BAJA): el servicio revalida como assignOrc.
  // Antes un caído, paciente, bloqueado entrenando, de
  // expedición/excavación o durmiendo se podía mandar de
  // paciente/cliente/visita y la sala podía estar arruinada
  // o llena: el propósito saltaba todas las puertas.
  if (orc.down) {
    return { ok: false, msg: `${orc.name} está caído: usa una poción de salud en su ficha para revivirlo primero.` };
  }
  if (orc.medical) {
    return { ok: false, msg: `${orc.name} está en la enfermería curándose: volverá a su sala al recuperarse.` };
  }
  if (orcMothering(orc)) {
    return { ok: false, msg: orcPregnant(orc)
      ? `${orc.name} está embarazada: no puede trabajar hasta dar a luz y cuidar a su bebé en la guardería.`
      : `${orc.name} está cuidando a su bebé en la guardería: volverá a su puesto cuando tenga edad adecuada.` };
  }
  if (orcLocked(orc, now)) {
    return { ok: false, msg: `${orc.name} está bloqueado entrenando hasta que acabe la hora.` };
  }
  if (orcRomance(s, orc.id)?.stage === "bedroom") {
    return { ok: false, msg: `${orc.name} está en el dormitorio con su pareja: déjalos tranquilos un rato.` };
  }
  if (orc.digCell != null) {
    return { ok: false, msg: `${orc.name} está excavando: termina o cancela la excavación primero.` };
  }
  if (orc.floorBreakFloor != null) {
    return { ok: false, msg: `${orc.name} está rompiendo el piso a pico: termina o cancela la rotura primero.` };
  }
  if (orc.expeditionId != null) {
    return { ok: false, msg: `${orc.name} está de expedición y volverá cuando termine.` };
  }
  if (orcSleeping(orc)) {
    return { ok: false, msg: `${orc.name} está durmiendo: tócalo para despertarlo (pierde ${SLEEP_WAKE_PENALTY} de felicidad).` };
  }
  if (orcOnBreak(orc)) {
    return { ok: false, msg: `${orc.name} está de break: despiértalo o espera a que vuelva a su puesto.` };
  }
  if (orc.rescueTargetId != null) {
    return { ok: false, msg: `${orc.name} está rescatando a un orco caído para el hospital.` };
  }
  if (orc.nurseHomeCell != null) {
    return { ok: false, msg: `${orc.name} está atendiendo heridos en la enfermería: volverá al hospital al terminar.` };
  }
  if (orc.drunkUntil != null && now < orc.drunkUntil) {
    return { ok: false, msg: `${orc.name} está borracho en la taberna: espera a que se levante.` };
  }
  if (orc.defending) return { ok: false, msg: `${orc.name} está defendiendo una sala.` };
  if (orc.meleePost != null) return { ok: false, msg: `${orc.name} está peleando cuerpo a cuerpo contra el JEFE.` };
  if (orc.templeVisitUntil != null) return { ok: false, msg: `${orc.name} está de visita en el templo.` };
  if (room.ruined) {
    return { ok: false, msg: `${ROOMS[room.type].name} está arruinada: reconstrúyela primero.` };
  }
  // Cupo del servicio según la sala.
  switch (room.type) {
    case "hospital":
    case "enfermeria": {
      // Ronda 18 (BAJA): paciente solo si está herido de
      // verdad y la sala puede curar (personal presente,
      // energía real y sin ataque). Antes solo se miraba
      // el cupo: a vida completa o en una sala apagada/
      // peleando, la camilla era un refugio del enemigo.
      if (orc.health >= orc.maxHealth) {
        return { ok: false, msg: `${orc.name} está a vida completa: no necesita curarse como paciente.` };
      }
      if (!medicalRoomOperative(s, cell, now, orc.id)) {
        return { ok: false, msg: `${ROOMS[room.type].name} no puede curar ahora (sin personal presente, sin energía o bajo ataque).` };
      }
      if (room.type === "hospital" &&
          hospitalPatientCount(s, cell) >= HOSPITAL_MAX_PATIENTS) {
        return { ok: false, msg: `Hospital lleno: ya hay ${HOSPITAL_MAX_PATIENTS} pacientes.` };
      }
      if (room.type === "enfermeria" &&
          roomOrcs(s, cell).filter((o) => o.id !== orc.id).length >=
            MAX_WORKERS + 2) {
        return { ok: false, msg: "Enfermería llena: no cabe otro paciente." };
      }
      break;
    }
    case "dormitorio":
      if (orc.room !== cell &&
          restOccupants(s, cell, orc.id) >= dormSleepSpots(s, cell)) {
        return { ok: false, msg: "Dormitorio lleno: no hay cama libre para dormir." };
      }
      break;
    case "cerveceria":
      if (tavernGuests(s, cell, orc.id) >= TAVERN_GUESTS) {
        return { ok: false, msg: `Taberna llena: ya hay ${TAVERN_GUESTS} clientes tomando.` };
      }
      if (!tavernHasKeeper(s, cell, now, orc.id)) {
        return { ok: false, msg: "La taberna necesita un tabernero presente para servir." };
      }
      // Ronda 17 (BAJA): cliente solo con taberna operativa
      // estricta (energía real y sin ataque).
      if (!cellOperativeStrict(s, cell, now, {
        excludeOrcIds: [orc.id],
      })) {
        return { ok: false, msg: "La taberna no está operativa (sin energía o bajo ataque): no puede servir." };
      }
      break;
    case "templo":
      if (roomOrcs(s, cell).filter((o) => o.id !== orc.id).length >=
          MAX_WORKERS) {
        return { ok: false, msg: "Templo lleno: espera a que salga alguien." };
      }
      // Ronda 17 (BAJA): la visita manual también exige el
      // templo operativo (energía real y sin ataque).
      if (!cellOperativeStrict(s, cell, now, {
        excludeOrcIds: [orc.id],
      })) {
        return { ok: false, msg: "El templo no está operativo (sin energía o bajo ataque): la visita no rinde." };
      }
      break;
    default:
      break;
  }
  if (orc.patrolCell != null) {
    // Mover a un vigía cancela su ronda limpiamente.
    orc.patrolCell = null; orc.patrolStartAt = null; orc.patrolArriveAt = null;
    orc.patrolLeaveAt = null; orc.patrolBackAt = null; orc.patrolSearched = false;
  }
  const from = orc.room;
  switch (room.type) {
    case "enfermeria":
    case "hospital": {
      orc.returnRoom = from !== cell ? from : orc.returnRoom ?? null;
      orc.room = cell;
      orc.medical = from === cell ? "recovering" : "toInfirmary";
      orc.arrivesAt = from === cell ? null : now + travelMs(from, cell);
      orc.onBreak = false;
      orc.breakUntil = null;
      logEvent(s, `${orc.name} va a ${room.type === "hospital" ? "el hospital" : "la enfermería"} a curarse como paciente.`);
      return { ok: true, msg: `${orc.name} se tumba como paciente a curarse.` };
    }
    case "dormitorio": {
      orc.sleeping = true;
      orc.onBreak = false;
      orc.breakUntil = null;
      orc.noRestSpot = false;
      orc.restlessMin = 0;
      if (from !== cell) {
        orc.returnRoom = from;
        orc.arrivesAt = now + travelMs(from, cell);
        orc.room = cell;
      }
      logEvent(s, `${orc.name} se va a dormir al dormitorio.`);
      return { ok: true, msg: `${orc.name} se va a dormir.` };
    }
    case "cerveceria": {
      orc.onBreak = true;
      orc.breakUntil = now + 15 * 60_000;
      orc.noRestSpot = false;
      orc.restlessMin = 0;
      if (from !== cell) {
        orc.returnRoom = from;
        orc.arrivesAt = now + travelMs(from, cell);
        orc.room = cell;
      }
      logEvent(s, `${orc.name} se toma un break en la taberna, a tomar y divertirse.`);
      return { ok: true, msg: `${orc.name} de break en la taberna.` };
    }
    case "templo": {
      const kinds = ["confesion", "pedir", "misa"] as const;
      orc.templeVisitKind = kinds[Math.floor(Math.random() * kinds.length)]!;
      orc.returnRoom = from;
      const travel = travelMs(from, cell);
      orc.arrivesAt = now + travel;
      orc.room = cell;
      orc.templeVisitUntil = now + travel + (60 + Math.random() * 45) * 1000;
      logEvent(s, `${orc.name} visita el templo.`);
      return { ok: true, msg: `${orc.name} visita el templo.` };
    }
    default:
      return assignOrcSim(s, orcId, cell, now);
  }
}

export function assignOrc(
  s: GameState, orcId: number, cell: number | null, now: number = Date.now(),
): ActionResult {
  // Ronda 20: `now` pasado = llegada instantánea y puerta
  // de bloqueo (entrenamiento/borracho) evaluada en el pasado;
  // futuro = bloqueo ya vencido. Mayordomo/IA usan el *Sim.
  return assignOrcSim(s, orcId, cell, clampClockNow(now));
}
function assignOrcSim(
  s: GameState, orcId: number, cell: number | null, now: number = Date.now(),
): ActionResult {
  const orc = s.orcs.find((o) => o.id === orcId);
  if (!orc) return { ok: false, msg: "Orco no encontrado." };
  if (orc.down) {
    return { ok: false, msg: `${orc.name} está caído: usa una poción de salud en su ficha para revivirlo primero.` };
  }
  if (orc.medical) {
    return { ok: false, msg: `${orc.name} está en la enfermería curándose: volverá a su sala al recuperarse.` };
  }
  if (orcMothering(orc)) {
    return { ok: false, msg: orcPregnant(orc)
      ? `${orc.name} está embarazada: no puede trabajar hasta dar a luz y cuidar a su bebé en la guardería.`
      : `${orc.name} está cuidando a su bebé en la guardería: volverá a su puesto cuando tenga edad adecuada.` };
  }
  if (orcLocked(orc, now)) {
    return { ok: false, msg: `${orc.name} está bloqueado entrenando hasta que acabe la hora.` };
  }
  if (orcRomance(s, orc.id)?.stage === "bedroom") {
    return { ok: false, msg: `${orc.name} está en el dormitorio con su pareja: déjalos tranquilos un rato.` };
  }
  if (orc.digCell != null) {
    return { ok: false, msg: `${orc.name} está excavando: termina o cancela la excavación primero.` };
  }
  if (orc.floorBreakFloor != null) {
    return { ok: false, msg: `${orc.name} está rompiendo el piso a pico: termina o cancela la rotura primero.` };
  }
  if (orc.expeditionId != null) {
    return { ok: false, msg: `${orc.name} está de expedición y volverá cuando termine.` };
  }
  if (orcSleeping(orc)) {
    return { ok: false, msg: `${orc.name} está durmiendo: tócalo para despertarlo (pierde ${SLEEP_WAKE_PENALTY} de felicidad).` };
  }
  if (orcOnBreak(orc)) {
    return { ok: false, msg: `${orc.name} está de break: despiértalo o espera a que vuelva a su puesto.` };
  }
  if (orc.rescueTargetId != null) {
    return { ok: false, msg: `${orc.name} está rescatando a un orco caído para el hospital.` };
  }
  if (orc.nurseHomeCell != null) {
    return { ok: false, msg: `${orc.name} está atendiendo heridos en la enfermería: volverá al hospital al terminar.` };
  }
  if (orc.drunkUntil != null && now < orc.drunkUntil) {
    return { ok: false, msg: `${orc.name} está borracho en la taberna: espera a que se levante.` };
  }
  if (orc.defending) return { ok: false, msg: `${orc.name} está defendiendo una sala.` };
  if (orc.meleePost != null) return { ok: false, msg: `${orc.name} está peleando cuerpo a cuerpo contra el JEFE.` };
  if (orc.templeVisitUntil != null) return { ok: false, msg: `${orc.name} está de visita en el templo.` };
  if (orc.patrolCell != null) {
    // Mover a un vigía cancela su ronda limpiamente.
    orc.patrolCell = null; orc.patrolStartAt = null; orc.patrolArriveAt = null;
    orc.patrolLeaveAt = null; orc.patrolBackAt = null; orc.patrolSearched = false;
  }
  if (cell === null) {
    orc.butlerPost = null;
    orc.room = null;
    orc.arrivesAt = null;
    orc.train = 0;
    orc.onBreak = false;
    orc.breakUntil = null;
    return { ok: true, msg: `${orc.name} queda sin asignar.` };
  }
  const room = s.cells[cell];
  if (!room) return { ok: false, msg: "Excava una sala primero." };
  if (room.ruined) {
    return { ok: false, msg: `${ROOMS[room.type].name} está arruinada: reconstrúyela primero.` };
  }
  if (room.type === "almacen") return { ok: false, msg: "El almacén no tiene puestos." };
  if (room.type === "estar") return { ok: false, msg: "La sala de estar es para los breaks: los orcos vienen solos a descansar." };
  if (room.type === "dormitorio") {
    // v0.581: sin puestos en el dormitorio. Mandar un orco
    // aquí es mandarlo a dormir (si hay cama libre); al
    // despertar vuelve a su puesto anterior.
    if (orc.room !== cell &&
        restOccupants(s, cell, orc.id) >= dormSleepSpots(s, cell)) {
      return { ok: false, msg: "Dormitorio lleno: no hay cama libre para dormir." };
    }
    return assignOrcPurposeSim(s, orcId, cell, "service", now);
  }
  if (room.type === "fundicion") {
    const check = fundicionOrcCheck(orc);
    if (!check.ok) {
      const parts: string[] = [];
      if (!check.levelOk) {
        parts.push(`necesita nivel ${FUNDICION_ORC_LEVEL} (es nivel ${orc.level})`);
      }
      if (check.missingSkills > 0) {
        parts.push(
          `necesita mínimo ${FUNDICION_SKILL_MIN} en ${FUNDICION_SKILLS_NEEDED} habilidades (tiene ${check.skillsAtMin.length}: ${check.skillsAtMin.join(", ") || "ninguna"})`,
        );
      }
      return {
        ok: false,
        msg: `${orc.name} no puede trabajar en la Fundición: ${parts.join(" y ")}.`,
      };
    }
  }
  const reqMsg = roomRequirementMsg(room.type, orc);
  if (reqMsg) return { ok: false, msg: reqMsg };
  // Mandarlo a entrenar/estudiar cobra de una vez y lo bloquea 1 h
  // (también si ya estaba en la sala libre tras una sesión anterior).
  if (isTrainingRoom(room.type)) return startTrainingSim(s, orc, cell, now);
  if (orc.room !== cell && roomStaff(s, cell).length >= roomWorkerCap(room.type)) {
    const cap = roomWorkerCap(room.type);
    const role = ROOM_ROLE[room.type];
    return {
      ok: false,
      msg: `${ROOMS[room.type].name} está llena: solo ${cap} ${cap === 1 ? "trabajador" : "trabajadores"}${role ? ` (${role})` : ""}.`,
    };
  }
  // Camina hasta la sala: no produce ni defiende hasta entrar.: no defiende (ni le pegan) hasta entrar.
  orc.arrivesAt = orc.room === cell ? null : now + travelMs(orc.room, cell);
  orc.room = cell;
  orc.butlerPost = null;
  orc.train = 0;
  orc.onBreak = false;
  orc.breakUntil = null;
  orc.workProgress = 0;
  return { ok: true, msg: `${orc.name} trabaja en ${ROOMS[room.type].name}.` };
}

/**
 * El orco se toma un break en su sala: deja de producir y
 * recupera cansancio (-2,5/min) y felicidad hasta que el
 * cansancio baja a ~25 (8-25 min según lo cansado que esté).
 * Automático al llegar a su umbral de cansancio, o manual desde
 * su ficha. No en dormitorio (ya descansa), ni entrenando
 * bloqueado, ni paciente/caído, ni bajo ataque.
 */
// Sueño (v0.242, orden del usuario): cada orco acumula sueño
// trabajando; si es muy alto deja su puesto y va a dormir al
// dormitorio (si hay sitio; si no, duerme donde pueda) hasta
// descansar, y vuelve caminando a su puesto anterior (si ya
// no está, queda sin trabajo). Tocarlo mientras duerme lo
// despierta y va a su puesto, pero pierde felicidad como al
// interrumpir el break (-8). Con sueño alto trabaja más lento.
export const SLEEP_GAIN_PER_MIN = 0.45;
/** Umbral de sueño de cada orco (70-85, escalonado; v0.551:
 *  antes 85 fijo a +0,35/min eran 4 h sin pisar un dormitorio
 *  y el dormitorio que no era el primero salía SIN USO). */
export function sleepThreshold(orc: Orc): number {
  return 70 + ((orc.id * 11) % 16);
}
export const SLEEP_THRESHOLD = 85;
export const SLEEP_RECOVER_DORM = 3;
export const SLEEP_RECOVER_OTHER = 2;
export const SLEEP_WAKE_PENALTY = 8;
export function orcSleeping(orc: Orc): boolean {
  return orc.sleeping === true && !orc.down && !orc.medical;
}
/** Embarazada o cuidando a su bebé (v0.268): no trabaja. */
export function orcPregnant(orc: Orc): boolean {
  return orc.pregnantUntil != null && !orc.down;
}
export function orcCaringBaby(orc: Orc): boolean {
  return orc.caringUntil != null && !orc.down;
}
export function orcMothering(orc: Orc): boolean {
  return orcPregnant(orc) || orcCaringBaby(orc);
}
/** Romance en curso de este orco (v0.278), si lo hay. */
export function orcRomance(s: GameState, orcId: number) {
  const r = s.romance ?? null;
  return r && (r.motherId === orcId || r.fatherId === orcId) ? r : null;
}
/** Tipos de ocupación de la puerta única (ronda 19): las
 *  acciones directas declaran solo las exenciones legítimas
 *  de su diseño (p. ej. huir a la enfermería sí puede
 *  interrumpir la defensa o el break, pero no una
 *  expedición) y el resto bloquea igual que en assignOrc. */
export type OrcBusyKind =
  | "down" | "medical" | "mothering" | "training" | "dig"
  | "floorBreak" | "expedition" | "sleep" | "break"
  | "defending" | "melee" | "rescue" | "nurse" | "drunk"
  | "temple" | "patrol" | "romance";

/** Puerta única de ocupación (v0.288): expedición, excavación,
 *  destierro, break, romance y templo consultan lo mismo. */
export function orcBusyReason(
  s: GameState, orc: Orc, now: number,
  opts: {
    requireUnassigned?: boolean;
    except?: ReadonlySet<OrcBusyKind>;
  } = {},
): string | null {
  const romance = orcRomance(s, orc.id);
  const checks: [OrcBusyKind, boolean, string][] = [
    ["down", Boolean(orc.down), "está caído"],
    ["medical", Boolean(orc.medical), "está en la enfermería"],
    ["mothering", orcMothering(orc),
      orcPregnant(orc) ? "está embarazada" : "está cuidando a su bebé"],
    ["training", orcLocked(orc, now), "está bloqueado entrenando"],
    ["dig", orc.digCell != null, "está excavando"],
    ["floorBreak", orc.floorBreakFloor != null,
      "está rompiendo el piso a pico"],
    ["expedition", orc.expeditionId != null, "está de expedición"],
    ["sleep", orcSleeping(orc), "está durmiendo"],
    ["break", orcOnBreak(orc), "está de break"],
    ["defending", Boolean(orc.defending), "está defendiendo una sala"],
    ["melee", orc.meleePost != null, "está peleando contra el JEFE"],
    ["rescue", orc.rescueTargetId != null,
      "está rescatando a un caído para el hospital"],
    ["nurse", orc.nurseHomeCell != null,
      "está atendiendo heridos en la enfermería"],
    ["drunk", orc.drunkUntil != null && now < orc.drunkUntil,
      "está borracho en la taberna"],
    ["temple", orc.templeVisitUntil != null,
      "está de visita en el templo"],
    ["patrol", orc.patrolCell != null, "está de patrulla"],
    ["romance", Boolean(romance),
      romance?.stage === "bedroom"
        ? "está en el dormitorio con su pareja" : "se está coqueteando"],
  ];
  for (const [kind, busy, reason] of checks) {
    if (busy && !opts.except?.has(kind)) return reason;
  }
  if (opts.requireUnassigned && orc.room !== null) return "ya tiene un puesto asignado";
  return null;
}
/** Factor de velocidad por sueño: a 100 rinde al 60%. */
export function sleepFactor(orc: Orc): number {
  return 1 - Math.max(0, Math.min(100, orc.sleepiness ?? 0)) / 250;
}
/** Sitios para dormir: cada dormitorio da 2 por nivel. */
export function dormSleepSpots(s: GameState, cell: number): number {
  const room = s.cells[cell];
  return room?.type === "dormitorio" ? 2 * room.level : 0;
}
/** Orcos descansando en una sala (durmiendo o de break):
 *  ocupan sitio de verdad (v0.384: los dormitorios no se
 *  saturan con el break; cada cama/sitio cuenta una vez). */
export function restOccupants(s: GameState, cell: number, excludeOrcId?: number): number {
  return s.orcs.filter((o) =>
    o.room === cell && o.id !== excludeOrcId && !o.down &&
    (orcSleeping(o) || orcOnBreak(o))).length;
}
/** Sala de descanso con sitio más vacía (v0.551): antes se
 *  devolvía SIEMPRE la primera con sitio, así que con dos
 *  dormitorios (o dos salas de estar) el segundo no se usaba
 *  nunca y salía SIN USO en el log. Ahora se reparte por
 *  fracción ocupada; empate: menos ocupantes y celda menor. */
function emptiestRestRoom(
  s: GameState, type: RoomType, capacity: (cell: number) => number,
  occupants: (cell: number) => number,
  prefer?: Set<number>,
): number | null {
  // Ronda 18: si hay salas de descanso operativas con
  // sitio, se prefiere una de ellas (el bono por nivel
  // solo rinde ahí); si ninguna rinde, se cae a cualquier
  // sala con sitio: descanso básico, nadie se queda sin
  // poder dormir por falta de energía.
  const pick = (onlyPreferred: boolean): number | null => {
    let best: number | null = null;
    let bestFrac = Infinity;
    let bestOcc = Infinity;
    for (let i = 0; i < s.cells.length; i++) {
      const room = s.cells[i];
      if (!room || room.type !== type || room.ruined) continue;
      if (onlyPreferred && !prefer?.has(i)) continue;
      const cap = capacity(i);
      if (cap <= 0) continue;
      const occ = occupants(i);
      if (occ >= cap) continue;
      const frac = occ / cap;
      if (frac < bestFrac || (frac === bestFrac && occ < bestOcc)) {
        best = i; bestFrac = frac; bestOcc = occ;
      }
    }
    return best;
  };
  if (prefer && prefer.size > 0) {
    const operative = pick(true);
    if (operative !== null) return operative;
  }
  return pick(false);
}

/** Salas de descanso operativas estrictas ahora (ronda
 *  18): energía real en reparto compartido y sin ataque.
 *  Para preferirlas al mandar a dormir/de break. */
function operativeRestCells(s: GameState, now: number): Set<number> {
  const rest: number[] = [];
  s.cells.forEach((room, cell) => {
    if (room && !room.ruined &&
        (room.type === "dormitorio" || room.type === "estar")) {
      rest.push(cell);
    }
  });
  if (rest.length === 0) return new Set();
  const powered = strictPoweredCells(s, now, rest);
  return new Set(rest.filter((cell) =>
    powered.has(cell) && !roomUnderAttack(s, cell)));
}
export function findDormToSleep(
  s: GameState, excludeOrcId?: number, now?: number,
): number | null {
  return emptiestRestRoom(s, "dormitorio",
    (i) => dormSleepSpots(s, i),
    (i) => restOccupants(s, i, excludeOrcId),
    now != null ? operativeRestCells(s, now) : undefined);
}
/** Clientes de la taberna (v0.384): orcos de break tomando;
 *  caben 3 por taberna y hace falta el tabernero presente. */
export const TAVERN_GUESTS = 3;
export function tavernGuests(s: GameState, cell: number, excludeOrcId?: number): number {
  return s.orcs.filter((o) =>
    o.room === cell && o.id !== excludeOrcId && orcOnBreak(o)).length;
}
export function tavernHasKeeper(
  s: GameState, cell: number, now: number, excludeOrcId?: number,
): boolean {
  // Ronda 17: tabernero de verdad (personal de la sala
  // llegado y en su puesto): un defensor, un borracho o un
  // visitante en la celda ya no cuentan de tabernero.
  return roomStaff(s, cell).some((o) =>
    o.id !== excludeOrcId && orcArrived(o, now) &&
    (o.drunkUntil == null || now >= o.drunkUntil));
}
/** ¿Esta taberna sirve ahora? Operativa (energía y sin
 *  ataque, cellOperative) y con tabernero presente
 *  (ronda 17). excludeOrcId: quien va a entrar de cliente
 *  o a tomarse el break no se da el servicio a sí mismo. */
export function tavernCellServing(
  s: GameState, cell: number, now: number,
  opts?: OperativeOpts & { excludeOrcId?: number },
): boolean {
  const room = s.cells[cell];
  return room?.type === "cerveceria" && !room.ruined &&
    tavernHasKeeper(s, cell, now, opts?.excludeOrcId) &&
    cellOperative(s, cell, now, opts);
}
/** Nivel de la taberna que sirve más alta (0 si ninguna). */
export function tavernOperativeLevel(
  s: GameState, now: number,
  opts?: OperativeOpts & { excludeOrcId?: number },
): number {
  const cells = operativeCells(s, now, opts);
  let best = 0;
  s.cells.forEach((room, i) => {
    if (room?.type === "cerveceria" && room.level > best &&
        tavernCellServing(s, i, now, { ...opts, ...cells })) {
      best = room.level;
    }
  });
  return best;
}
export function findTavern(s: GameState, now: number, excludeOrcId?: number): number | null {
  // Ronda 17: de break solo a una taberna que sirve
  // (operativa y con tabernero); apagada/bajo ataque no
  // recibe clientes aunque el tabernero siga dentro.
  const cells = operativeCells(s, now);
  return emptiestRestRoom(s, "cerveceria",
    (i) => tavernCellServing(s, i, now, { ...cells, excludeOrcId })
      ? TAVERN_GUESTS : 0,
    (i) => tavernGuests(s, i, excludeOrcId));
}
/** Sitio para descansar (v0.384, reparto v0.551): de break se
 *  reparte entre la sala de estar y la taberna según lo llena
 *  que esté cada una (antes la sala de estar iba primero y la
 *  taberna solo recibía clientes si aquella estaba llena:
 *  con capacidad 10-12 no pasaba nunca y la taberna salía
 *  SIN USO); por último, un dormitorio con cama libre. Para
 *  dormir, el dormitorio más vacío y si no la sala de estar.
 *  Null = sin sitio: el orco se molesta cada vez más. */
export function findRestSpot(
  s: GameState, orc: Orc, now: number, forSleep: boolean,
): number | null {
  if (forSleep) return findDormToSleep(s, orc.id, now) ?? findLounge(s, orc.id, now);
  const lounge = findLounge(s, orc.id, now);
  const tavern = findTavern(s, now, orc.id);
  if (lounge !== null && tavern !== null) {
    const loungeRoom = s.cells[lounge];
    const loungeFrac = restOccupants(s, lounge, orc.id) /
      Math.max(1, loungeCapacity(loungeRoom?.level ?? 1));
    const tavernFrac = tavernGuests(s, tavern, orc.id) / TAVERN_GUESTS;
    if (tavernFrac < loungeFrac) return tavern;
    if (loungeFrac < tavernFrac) return lounge;
    // Empate (ambas vacías): mitad a cada una según el orco.
    return orc.id % 2 === 0 ? lounge : tavern;
  }
  return lounge ?? tavern ?? findDormToSleep(s, orc.id, now);
}
/** El orco se va a dormir: dormitorio si hay sitio; si no,
 *  sala de estar si hay sitio; si no, en su propio puesto. */
export function goToSleep(s: GameState, orc: Orc, now: number) {
  goToSleepSim(s, orc, clampClockNow(now));
}
function goToSleepSim(s: GameState, orc: Orc, now: number) {
  // Ronda 19 (MEDIA): puerta de ocupación. Dormir no corre
  // en paralelo a expedición/excavación/rotura/entrenamiento/
  // defensa/melee/rescate/enfermera fuera/borracho/templo/
  // patrulla/romance/guardería ni siendo paciente o caído.
  // Única exención: pasar del break al sueño (el break se
  // corta, como ya hacía). Ya dormido: nada que hacer.
  if (orcSleeping(orc)) return;
  if (orcBusyReason(s, orc, now, {
    except: new Set(["break"]),
  })) return;
  orc.sleeping = true;
  orc.onBreak = false;
  orc.breakUntil = null;
  const dorm = findDormToSleep(s, orc.id, now);
  const target = dorm ?? findLounge(s, orc.id, now);
  if (target !== null && target !== orc.room) {
    orc.noRestSpot = false;
    orc.restlessMin = 0;
    orc.returnRoom = orc.room;
    orc.arrivesAt = now + travelMs(orc.room, target);
    orc.room = target;
    logEvent(s, `${orc.name} tiene demasiado sueño y se va a dormir ${dorm !== null ? "al dormitorio" : "a la sala de estar"}.`);
  } else if (target !== null) {
    orc.noRestSpot = false;
    orc.restlessMin = 0;
    logEvent(s, `${orc.name} tiene demasiado sueño y se duerme donde está.`);
  } else {
    // Sin dormitorio ni sala de estar con sitio (v0.384): se
    // duerme donde está, molesto, consumiendo recursos y
    // perdiendo vida poco a poco hasta que haya sitio.
    orc.noRestSpot = true;
    logEvent(s, `${orc.name} tiene demasiado sueño y no hay dormitorio ni sala de estar con sitio: se duerme donde está, molesto. Construye o mejora dormitorios y salas de estar.`);
  }
}
/** Despierta y vuelve a su puesto anterior (o queda sin
 *  trabajo si ya no está disponible). */
export function wakeFromSleep(
  s: GameState, orc: Orc, now: number, powered?: Set<number>, forced = false,
) {
  wakeFromSleepSim(s, orc, clampClockNow(now), powered, forced);
}
function wakeFromSleepSim(
  s: GameState, orc: Orc, now: number, powered?: Set<number>, forced = false,
) {
  orc.sleeping = false;
  if (forced) {
    orc.happiness = Math.max(0, orc.happiness - SLEEP_WAKE_PENALTY);
    orc.sleepCooldownUntil = now + 30 * 60_000;
    orc.sleepiness = Math.min(orc.sleepiness ?? 0, 70);
  }
  const room = orc.room !== null ? s.cells[orc.room] : null;
  if (room && (room.type === "dormitorio" || room.type === "estar") &&
    orc.returnRoom != null) {
    // Reutiliza la vuelta del break: mismo puesto o sin trabajo.
    const wasBreak = orc.onBreak;
    orc.onBreak = true;
    returnFromBreakSim(s, orc, now, powered);
    orc.onBreak = wasBreak;
  } else {
    orc.returnRoom = null;
    // v0.551: durmió sin puesto anterior (orco sin sala): al
    // despertar queda sin sala, no asignado al dormitorio.
    if (room && (room.type === "dormitorio" || room.type === "estar")) {
      orc.room = null;
      orc.arrivesAt = null;
    }
  }
  logEvent(s, forced
    ? `${orc.name} se despierta de golpe y vuelve a su puesto (-${SLEEP_WAKE_PENALTY} de felicidad).`
    : orc.room === null
      ? `${orc.name} despierta descansado.`
      : `${orc.name} despierta descansado y vuelve a su puesto.`);
}

/** Capacidad de la sala de estar según nivel (v0.242). */
/** Nivel máximo construido de un tipo de sala (0 si no hay). */
export function roomLevelOf(s: GameState, type: RoomType): number {
  let best = 0;
  for (const r of s.cells) {
    if (r && !r.ruined && r.type === type && r.level > best) best = r.level;
  }
  return best;
}
export function loungeCapacity(level: number): number {
  return 2 + 2 * Math.max(1, Math.min(5, level));
}
/** Sala de estar con sitio libre para un orco de break. */
export function findLounge(
  s: GameState, excludeOrcId?: number, now?: number,
): number | null {
  return emptiestRestRoom(s, "estar",
    (i) => loungeCapacity(s.cells[i]?.level ?? 1),
    (i) => restOccupants(s, i, excludeOrcId),
    now != null ? operativeRestCells(s, now) : undefined);
}
/** Fin del break (v0.242): si estaba en la sala de estar,
 *  vuelve caminando a su puesto anterior; si ese puesto ya no
 *  está (demolida/arruinada/llena/sin energía) queda sin
 *  trabajo asignado. Fuera de la sala de estar no se mueve. */
export function returnFromBreak(
  s: GameState, orc: Orc, now: number, powered?: Set<number>,
) {
  returnFromBreakSim(s, orc, clampClockNow(now), powered);
}
function returnFromBreakSim(
  s: GameState, orc: Orc, now: number, powered?: Set<number>,
) {
  orc.noRestSpot = false;
  orc.restlessMin = 0;
  orc.drunkUntil = null;
  const room = orc.room !== null ? s.cells[orc.room] : null;
  if (!room || (room.type !== "estar" && room.type !== "dormitorio" &&
      room.type !== "cerveceria")) { orc.returnRoom = null; return; }
  const back = orc.returnRoom;
  orc.returnRoom = null;
  if (back !== null && back !== undefined && back === orc.room) return;
  const backRoom = back !== null && back !== undefined ? s.cells[back] : null;
  const occupied = back !== null && back !== undefined
    ? s.orcs.filter((o) => o.room === back && o.id !== orc.id && !o.down &&
        !o.medical && !orcOnBreak(o) && !orcSleeping(o) &&
        o.rescueTargetId == null && o.nurseHomeCell == null).length
    : 99;
  const hasPower = !backRoom || ROOMS[backRoom.type].energy === 0 ||
    !powered || powered.has(back as number);
  if (
    back !== null && back !== undefined && backRoom && !backRoom.ruined &&
    backRoom.type !== "almacen" && backRoom.type !== "estar" &&
    backRoom.type !== "dormitorio" &&
    occupied < roomWorkerCap(backRoom.type) && hasPower &&
    !roomRequirementMsg(backRoom.type, orc)
  ) {
    orc.arrivesAt = now + travelMs(orc.room, back);
    orc.room = back;
    logEvent(s, `${orc.name} vuelve a ${ROOMS[backRoom.type].name}.`);
  } else {
    orc.room = null;
    orc.arrivesAt = null;
    if (!orc.leisureBreak)
      logEvent(s, `${orc.name} queda sin trabajo: su puesto anterior ya no está disponible.`);
  }
  orc.leisureBreak = false;
}

export function startBreak(
  s: GameState, orc: Orc, now: number, manual = false,
): ActionResult {
  // Ronda 20: break manual con `now` pasado nacía vencido.
  return startBreakSim(s, orc, clampClockNow(now), manual);
}
function startBreakSim(
  s: GameState, orc: Orc, now: number, manual = false,
): ActionResult {
  void manual;
  // Ronda 19: mismo patrón que las acciones directas de
  // arriba; faltaban sueño, melee, rescate, enfermera
  // fuera y borracho en esta puerta.
  if (orc.defending || orc.templeVisitUntil != null || orc.patrolCell != null || orcRomance(s, orc.id) ||
      orcSleeping(orc) || orc.meleePost != null ||
      orc.rescueTargetId != null || orc.nurseHomeCell != null ||
      (orc.drunkUntil != null && now < orc.drunkUntil)) {
    return { ok: false, msg: `${orc.name} está ocupado ahora y no puede tomarse un break.` };
  }
  if (orcMothering(orc)) return { ok: false, msg: `${orc.name} está en la guardería con su bebé: no necesita break.` };
  if (orc.down) return { ok: false, msg: `${orc.name} está caído.` };
  if (orc.medical) return { ok: false, msg: `${orc.name} está en la enfermería curándose.` };
  if (orcLocked(orc, now)) {
    return { ok: false, msg: `${orc.name} está bloqueado entrenando hasta que acabe la sesión.` };
  }
  if (orc.room === null) return { ok: false, msg: `${orc.name} no tiene sala: ya está descansando.` };
  const room = s.cells[orc.room];
  if (!room || room.ruined) return { ok: false, msg: `${orc.name} no puede tomarse un break aquí.` };
  if (room.type === "dormitorio") {
    return { ok: false, msg: `${orc.name} ya descansa en el dormitorio.` };
  }
  if (room.type === "estar") {
    return { ok: false, msg: `${orc.name} ya está en la sala de estar.` };
  }
  if (orc.digCell != null) {
    return { ok: false, msg: `${orc.name} está excavando: termina o cancela la excavación primero.` };
  }
  if (orc.floorBreakFloor != null) {
    return { ok: false, msg: `${orc.name} está rompiendo el piso a pico: termina o cancela la rotura primero.` };
  }
  if (orc.expeditionId != null) {
    return { ok: false, msg: `${orc.name} está de expedición.` };
  }
  if (roomUnderAttack(s, orc.room)) {
    return { ok: false, msg: `¡${ROOMS[room.type].name} está bajo ataque! Nadie se toma un break ahora.` };
  }
  if (orcOnBreak(orc)) return { ok: false, msg: `${orc.name} ya está de break.` };
  const fatigue = orc.fatigue ?? 0;
  // Ronda 17: el break solo se acorta si hay taberna que
  // sirve (operativa con tabernero, sin contar al propio
  // orco si era el tabernero que se va de break).
  const cerv = tavernOperativeLevel(s, now, { excludeOrcId: orc.id });
  const minutes = Math.max(
    5,
    Math.round(Math.max(
      8,
      Math.min(25, Math.ceil(Math.max(0, fatigue - 25) / FATIGUE_RECOVER.break)),
    ) * (1 - 0.08 * cerv)),
  );
  // Destino del break (v0.384): sala de estar, taberna a
  // tomar y divertirse o dormitorio con cama libre, sin
  // saturar ninguno. Sin sitio en ningún lado, descansa en
  // su puesto molesto: cada vez más infeliz, consumiendo
  // recursos y perdiendo vida poco a poco.
  const spot = findRestSpot(s, orc, now, false);
  orc.onBreak = true;
  orc.breakUntil = now + minutes * 60_000;
  if (spot !== null && spot !== orc.room) {
    orc.noRestSpot = false;
    orc.restlessMin = 0;
    orc.returnRoom = orc.room;
    orc.arrivesAt = now + travelMs(orc.room, spot);
    orc.room = spot;
    const spotRoom = s.cells[spot];
    const where = spotRoom?.type === "cerveceria"
      ? "en la taberna, a tomar y divertirse"
      : spotRoom?.type === "dormitorio"
        ? "en un dormitorio"
        : "en la sala de estar";
    logEvent(s, `${orc.name} se toma un break de ${minutes} min ${where}.`);
    return { ok: true, msg: `${orc.name} de break ${minutes} min ${where}.` };
  }
  if (spot !== null) {
    orc.noRestSpot = false;
    orc.restlessMin = 0;
    orc.returnRoom = null;
    logEvent(s, `${orc.name} se toma un break de ${minutes} min en la taberna.`);
    return { ok: true, msg: `${orc.name} de break ${minutes} min en la taberna.` };
  }
  orc.noRestSpot = true;
  orc.returnRoom = null;
  logEvent(
    s,
    `${orc.name} quiere descansar ${minutes} min pero no hay sitio en la sala de estar, la taberna ni los dormitorios: descansa en su puesto, molesto. Construye o mejora salas de estar y dormitorios.`,
  );
  return { ok: true, msg: `${orc.name} de break ${minutes} min sin sitio para descansar: está molesto.` };
}

/** IA de orcos sin sala (v0.551, orden del usuario con captura
 *  del log: Dormitorio, Entrenamiento, Prisión, Sala de
 *  clanes, Sala de estar y Taberna SIN USO). Causas: el break
 *  exigía >6 h de trabajo y la taberna solo recibía clientes
 *  si la sala de estar estaba llena; entrenar era solo manual
 *  (y el Mayordomo lo bloqueaba sin prioridad); clanes,
 *  prisión y tabernero solo se ocupaban a mano o si el
 *  Mayordomo encontraba un orco sin sala; y los orcos sin sala
 *  no hacían nada. Ahora, cada 15 s y como mucho 4 traslados:
 *  1) los puestos libres de tabernero, Heraldo del clan y
 *     policías los ocupa el orco sin sala que mejor encaja;
 *  2) un orco sin sala que puede entrenar se apunta solo a
 *     Entrenamiento si sobra hierro (reserva 500 y coste
 *     cubierto x4, máx. 220: nunca deja la tribu sin construir);
 *  3) los demás sin sala cansados, con sueño o infelices van
 *     de break a la sala de estar o la taberna (repartidos) o
 *     a dormir a un dormitorio, y al terminar quedan sin sala.
 *  Quien acabó una sesión y quedó libre en Entrenamiento
 *  también entra en este reparto en vez de quedarse allí. */
export const IDLE_AI_INTERVAL_MS = 15_000;
export const AUTO_TRAIN_IRON_RESERVE = 500;
export const AUTO_TRAIN_MAX_COST = 220;
export function idleRoomAi(s: GameState, now: number) {
  if (s.incident) return;
  if (now < (s.nextIdleAiAt ?? 0)) return;
  s.nextIdleAiAt = now + IDLE_AI_INTERVAL_MS;
  let moves = 0;
  const maxMoves = 4;
  const freeInGym = (o: Orc) => o.room !== null &&
    s.cells[o.room]?.type === "entrenamiento" &&
    !orcLocked(o, now) && o.trainEndsAt == null;
  const candidates = () => s.orcs.filter((o) =>
    (o.room === null || freeInGym(o)) &&
    !orcBusyReason(s, o, now) && orcArrived(o, now) &&
    o.health > o.maxHealth * 0.35);
  const fresh = (o: Orc) =>
    (o.fatigue ?? 0) < 70 && (o.sleepiness ?? 0) < 75;

  // 1) Puestos de servicio libres: tabernero, Heraldo, policías.
  for (const type of SERVICE_POST_ROOMS) {
    if (moves >= maxMoves) return;
    for (let cell = 0; cell < s.cells.length && moves < maxMoves; cell++) {
      const room = s.cells[cell];
      if (!room || room.type !== type || room.ruined) continue;
      while (roomStaff(s, cell).length < roomWorkerCap(type) &&
          moves < maxMoves) {
        const stat = ROOMS[type].stat;
        const pool = candidates().filter(fresh)
          .sort((a, b) =>
            ((stat ? effectiveStat(b, stat) : 0) + b.level * 0.5) -
            ((stat ? effectiveStat(a, stat) : 0) + a.level * 0.5) ||
            a.id - b.id);
        const orc = pool[0];
        if (!orc) break;
        const fromGym = freeInGym(orc);
        if (fromGym) { orc.room = null; orc.arrivesAt = null; }
        const res = assignOrcSim(s, orc.id, cell, now);
        if (!res.ok) break;
        moves++;
        logEvent(s, `${orc.name} ocupa solo el puesto libre de ${ROOM_ROLE[type] ?? ROOMS[type].name} en ${ROOMS[type].name}.`);
      }
    }
  }

  // 2) Entrenamiento: un orco sin sala se apunta solo si sobra
  // hierro. Una sesión por revisión para no vaciar la reserva.
  if (moves < maxMoves) {
    outer: for (let cell = 0; cell < s.cells.length; cell++) {
      const room = s.cells[cell];
      if (!room || room.type !== "entrenamiento" || room.ruined) continue;
      if (roomStaff(s, cell).length >= roomWorkerCap("entrenamiento"))
        continue;
      const pool = candidates().filter((o) => fresh(o) &&
        now >= (o.autoTrainCooldownUntil ?? 0) &&
        canTrain(o, "entrenamiento", room.level))
        .sort((a, b) => a.id - b.id);
      for (const orc of pool) {
        const cost = trainCostFor(orc, "entrenamiento", room.level);
        if (cost <= 0 || cost > AUTO_TRAIN_MAX_COST ||
            s.resources.hierro < AUTO_TRAIN_IRON_RESERVE ||
            s.resources.hierro < cost * 4) continue;
        if (freeInGym(orc)) { orc.room = null; orc.arrivesAt = null; }
        const res = startTrainingSim(s, orc, cell, now);
        if (res.ok) {
          orc.autoTrainCooldownUntil = now + 6 * 3600_000;
          moves++;
          logEvent(s, `${orc.name} se apunta solo a entrenar (-${cost} hierro).`);
          break outer;
        }
      }
    }
  }

  // 3) Ocio y sueño de los sin sala: sala de estar, taberna o
  // dormitorio, repartidos por ocupación (findRestSpot).
  for (const orc of candidates()) {
    if (moves >= maxMoves) return;
    const tired = (orc.fatigue ?? 0) >= 20 ||
      (orc.sleepiness ?? 0) >= 25 || orc.happiness <= 75;
    if (!tired) continue;
    if ((orc.sleepiness ?? 0) >= 50) {
      const spot = findRestSpot(s, orc, now, true);
      if (spot !== null) {
        orc.sleeping = true;
        orc.onBreak = false;
        orc.breakUntil = null;
        orc.noRestSpot = false;
        orc.restlessMin = 0;
        orc.returnRoom = null;
        orc.arrivesAt = now + travelMs(orc.room, spot);
        orc.room = spot;
        moves++;
        logEvent(s, `${orc.name} sin sala se va a dormir ${s.cells[spot]?.type === "dormitorio" ? "al dormitorio" : "a la sala de estar"}.`);
        continue;
      }
    }
    const spot = findRestSpot(s, orc, now, false);
    if (spot === null) continue;
    const minutes = Math.max(10, Math.min(18,
      Math.ceil(Math.max(0, (orc.fatigue ?? 0) - 20) /
        FATIGUE_RECOVER.break) + 8));
    orc.onBreak = true;
    orc.leisureBreak = true;
    orc.breakUntil = now + minutes * 60_000;
    orc.noRestSpot = false;
    orc.restlessMin = 0;
    orc.returnRoom = null;
    orc.arrivesAt = now + travelMs(orc.room, spot);
    orc.room = spot;
    moves++;
    const spotType = s.cells[spot]?.type;
    logEvent(s, `${orc.name} sin sala se toma un break de ${minutes} min ${spotType === "cerveceria" ? "en la taberna, a tomar y divertirse" : spotType === "dormitorio" ? "en un dormitorio" : "en la sala de estar"}.`);
  }
}

/**
 * Manda a trabajar otra vez a un orco de break (tocándolo en el
 * tablero o desde su ficha): vuelve a producir al instante,
 * pero su felicidad baja WAKE_HAPPINESS_PENALTY puntos y no se
 * tomará otro break en WAKE_COOLDOWN_MIN minutos.
 */
export function wakeOrc(
  s: GameState, orcId: number, now: number = Date.now(),
): ActionResult {
  // Ronda 20: pasado dejaba el cooldown de break vencido.
  now = clampClockNow(now);
  const orc = s.orcs.find((o) => o.id === orcId);
  if (!orc) return { ok: false, msg: "Orco no encontrado." };
  if (orcSleeping(orc)) {
    wakeFromSleepSim(s, orc, now, derived(s, now).powered, true);
    return { ok: true, msg: `${orc.name} se despierta y vuelve a su puesto (-${SLEEP_WAKE_PENALTY} de felicidad).` };
  }
  if (!orcOnBreak(orc)) return { ok: false, msg: `${orc.name} no está de break.` };
  orc.onBreak = false;
  orc.breakUntil = null;
  returnFromBreakSim(s, orc, now, derived(s, now).powered);
  orc.breakCooldownUntil = now + WAKE_COOLDOWN_MIN * 60_000;
  orc.happiness = Math.max(0, orc.happiness - WAKE_HAPPINESS_PENALTY);
  logEvent(
    s,
    `${orc.name} vuelve a trabajar antes de terminar su break (-${WAKE_HAPPINESS_PENALTY} de felicidad).`,
  );
  return {
    ok: true,
    msg: `${orc.name} vuelve a trabajar (-${WAKE_HAPPINESS_PENALTY} de felicidad).`,
  };
}

/**
 * Destierra a un orco: se va del refugio para siempre y libera su
 * cupo. Su equipo vuelve al inventario. No se puede desterrar si
 * está bloqueado en una sesión de entrenamiento/estudio.
 */
export function banishOrc(
  s: GameState, orcId: number, now: number = Date.now(),
): ActionResult {
  // Ronda 20: futuro vencía el bloqueo de entrenamiento.
  now = clampClockNow(now);
  const idx = s.orcs.findIndex((o) => o.id === orcId);
  if (idx < 0) return { ok: false, msg: "Orco no encontrado." };
  const orc = s.orcs[idx]!;
  if (orc.down) {
    return { ok: false, msg: `${orc.name} está caído: revívelo con una poción de salud antes de desterrarlo.` };
  }
  if (orc.medical) {
    return { ok: false, msg: `${orc.name} está en la enfermería curándose: no se puede desterrar ahora.` };
  }
  if (orcMothering(orc)) {
    return { ok: false, msg: `${orc.name} está ${orcPregnant(orc) ? "embarazada" : "cuidando a su bebé"} en la guardería: no se puede desterrar ahora.` };
  }
  if (orcLocked(orc, now)) {
    return { ok: false, msg: `${orc.name} está bloqueado entrenando hasta que acabe la hora.` };
  }
  const busy = orcBusyReason(s, orc, now);
  if (busy) return { ok: false, msg: `${orc.name} ${busy}: no se puede desterrar ahora.` };
  if (s.orcs.length <= 1) {
    return { ok: false, msg: "No puedes desterrar al último orco de la tribu." };
  }
  for (const [stat, itemId] of Object.entries(orc.equip ?? {})) {
    // Solo vuelve a la mochila el equipo válido en su slot;
    // un id desconocido o en slot incorrecto se descarta.
    if (validEquippedItem(stat, itemId))
      s.inventory[itemId!] = (s.inventory[itemId!] ?? 0) + 1;
  }
  s.orcs.splice(idx, 1);
  s.counters.banished = (s.counters.banished ?? 0) + 1;
  logEvent(s, `${orc.name} fue desterrado y abandonó el refugio para siempre.`);
  return { ok: true, msg: `${orc.name} fue desterrado.` };
}

/** Acepta un candidato de la radio: entra a la tribu si hay cupo;
 *  sin cupo sigue esperando hasta que expire su plazo. */
export function acceptCandidate(s: GameState, candidateId: number, now: number): ActionResult {
  // Ronda 20: `now` pasado unía a un candidato ya expirado.
  now = clampClockNow(now);
  ensureState(s);
  // Ronda 17 (BAJA): aceptar exige radio operativa
  // estricta; con la radio arruinada (o sin energía/bajo
  // ataque) el candidato sigue esperando, no entra.
  if (!operativeRoomLevelStrict(s, "radio", now)) {
    return { ok: false, msg: "La radio no está operativa (arruinada, sin energía o bajo ataque): no se puede aceptar candidatos." };
  }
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

/** Aplica el efecto de UN ítem ya pagado (sin cobrar): mejora,
 *  recurso, sorpresa o inventario. Devuelve el mensaje. */
function applyBoughtItem(
  s: GameState,
  item: (typeof SHOP)[number],
): string {
  const d = derived(s);
  if (item.kind === "mejora") {
    const owned = s.upgrades?.[item.id] ?? 0;
    s.upgrades = { ...(s.upgrades ?? {}), [item.id]: owned + 1 };
    logEvent(s, `Mejora instalada: ${item.name} (${owned + 1}/${item.maxStacks}).`);
    return `${item.name} instalada (${owned + 1}/${item.maxStacks}).`;
  }
  if (item.kind === "recurso" && item.resource && item.amount) {
    const r = item.resource as "comida" | "agua" | "energia" | "minerales";
    const before = s.resources[r];
    s.resources[r] = clamp(before + item.amount, 0, d.storage[r]);
    const gained = Math.floor(s.resources[r] - before);
    const excess = before + item.amount - s.resources[r];
    const back = excess > 0 ? Math.floor(excess * MARKET_BASE[r] * OVERFLOW_GOLD_RATE) : 0;
    if (back > 0) addIron(s, back, `Excedente de ${item.name} convertido en hierro`);
    return `+${gained} de ${RESOURCE_NAMES[r].toLowerCase()}${back > 0 ? ` (excedente convertido en +${back} de hierro)` : ""}.`;
  }
  if (item.kind === "sorpresa") {
    if (item.id === "caja_recursos") {
      const gains: string[] = [];
      let back = 0;
      for (const [r, amount] of [["comida", 80], ["agua", 80], ["energia", 40]] as const) {
        const before = s.resources[r];
        s.resources[r] = clamp(before + amount, 0, d.storage[r]);
        gains.push(`+${Math.floor(s.resources[r] - before)} ${r}`);
        const excess = before + amount - s.resources[r];
        if (excess > 0) back += excess * MARKET_BASE[r] * OVERFLOW_GOLD_RATE;
      }
      if (back >= 1) {
        addIron(s, Math.floor(back), "Excedente de provisiones convertido en hierro");
        gains.push(`+${Math.floor(back)} hierro por excedente`);
      }
      return `Provisiones: ${gains.join(", ")}.`;
    }
    if (item.id === "cofre_guerra") {
      const gear = surpriseGearPool(3);
      const got = gear[Math.floor(Math.random() * gear.length)] ?? gear[0]!;
      s.inventory[got.id] = (s.inventory[got.id] ?? 0) + 1;
      s.inventory["pocion_mayor"] = (s.inventory["pocion_mayor"] ?? 0) + 1;
      const gold = 50 + Math.round(Math.random() * 100);
      addIron(s, gold, "Cofre de guerra");
      logEvent(s, `Cofre de guerra: ${got.name}, poción mayor y ${gold} de hierro.`);
      return `¡El cofre traía ${got.name}, una poción mayor y ${gold} de hierro!`;
    }
    // Caja sorpresa: tabla visible en tienda y /docs
    // (CAJA_SORPRESA_TABLE): 20 de oro -> ítems/hierro.
    const roll = Math.random();
    if (roll < 0.3) {
      const gear = surpriseGearPool(3);
      const got = gear[Math.floor(Math.random() * gear.length)] ?? gear[0]!;
      s.inventory[got.id] = (s.inventory[got.id] ?? 0) + 1;
      logEvent(s, `Caja sorpresa: ¡${got.name}!`);
      return `¡La caja traía ${got.name}!`;
    }
    if (roll < 0.55) {
      const gold = 100 + Math.round(Math.random() * 150);
      addIron(s, gold, "Caja sorpresa");
      logEvent(s, `Caja sorpresa: ${gold} de hierro.`);
      return `¡La caja traía ${gold} de hierro!`;
    }
    if (roll < 0.75) {
      const gear = surpriseGearPool(2);
      const got = gear[Math.floor(Math.random() * gear.length)] ?? gear[0]!;
      s.inventory[got.id] = (s.inventory[got.id] ?? 0) + 1;
      logEvent(s, `Caja sorpresa: ¡${got.name}!`);
      return `¡La caja traía ${got.name}!`;
    }
    if (roll < 0.9) {
      s.inventory["pocion_mayor"] = (s.inventory["pocion_mayor"] ?? 0) + 3;
      logEvent(s, "Caja sorpresa: 3 pociones mayores.");
      return "¡La caja traía 3 pociones mayores!";
    }
    const gains: string[] = [];
    let back = 0;
    for (const [r, amount] of [["comida", 150], ["agua", 150], ["energia", 75]] as const) {
      const before = s.resources[r];
      s.resources[r] = clamp(before + amount, 0, d.storage[r]);
      gains.push(`+${Math.floor(s.resources[r] - before)} ${r}`);
      const excess = before + amount - s.resources[r];
      if (excess > 0) back += excess * MARKET_BASE[r] * OVERFLOW_GOLD_RATE;
    }
    if (back >= 1) {
      addIron(s, Math.floor(back), "Excedente de la caja sorpresa convertido en hierro");
      gains.push(`+${Math.floor(back)} hierro por excedente`);
    }
    logEvent(s, `Caja sorpresa: recursos grandes (${gains.join(", ")}).`);
    return `¡La caja traía recursos grandes: ${gains.join(", ")}!`;
  }
  s.inventory[item.id] = (s.inventory[item.id] ?? 0) + 1;
  return `${item.name} guardado en el inventario.`;
}


/** Compra 1-5 ítems en una sola transacción (v0.186): una
 *  sola quema por el total (`paidOnChain` es lo ya quemado en
 *  cadena antes de entregar) y entrega de todos al confirmarse.
 *  Si la firma se rechaza, la UI no llama aquí: nada se cobra
 *  ni se entrega. */
export function buyItem(
  s: GameState, itemId: string, paidOnChain = 0, qty = 1,
): ActionResult {
  const item = SHOP.find((i) => i.id === itemId);
  if (!item) return { ok: false, msg: "Ítem no encontrado." };
  if (item.armoryOnly) {
    return { ok: false, msg: `${item.name} (${item.rarity ? RARITY_NAMES[item.rarity].toLowerCase() : ""}) no se vende: sale de la armería.` };
  }
  if (item.labOnly) {
    return { ok: false, msg: `${item.name} no se vende: la produce el laboratorio.` };
  }
  ensureState(s);
  const n = Math.max(1, Math.min(MAX_BUY_QTY, Math.floor(qty) || 1));
  // Precio total real: las mejoras tardías encarecen cada compra.
  const price = shopPriceTotal(s, item, n);
  if (displayGold(s) < price) {
    return { ok: false, msg: `Faltan ${price - Math.floor(displayGold(s))} de oro.` };
  }
  if (item.kind === "mejora") {
    const owned = s.upgrades?.[item.id] ?? 0;
    if (owned + n > (item.maxStacks ?? 1)) {
      return {
        ok: false,
        msg: `${item.name}: máximo ${item.maxStacks} (tienes ${owned}).`,
      };
    }
  }
  if (item.kind === "recurso" && item.resource && item.amount) {
    const r = item.resource as "comida" | "agua" | "energia" | "minerales";
    if (s.resources[r] >= derived(s).storage[r]) {
      return { ok: false, msg: `Almacén de ${RESOURCE_NAMES[r].toLowerCase()} lleno.` };
    }
  }
  burnGold(s, price, "item", paidOnChain, undefined, "item", `${item.id}:${n}`);
  const msgs: string[] = [];
  for (let i = 0; i < n; i++) msgs.push(applyBoughtItem(s, item));
  if (n === 1) return { ok: true, msg: msgs[0]! };
  logEvent(s, `Comprados ${n} x ${item.name} (-${price} de oro).`);
  return {
    ok: true,
    msg: `${item.name} x${n} entregado (-${price} de oro).`,
  };
}

/**
 * Usa un consumible del inventario. Los de un orco (pociones)
 * piden orcId y se usan desde su ficha; los de tribu
 * (festín, kit, antena) se usan desde la tienda. Solo se consume
 * si el efecto se puede aplicar.
 */
export function useItem(
  s: GameState, itemId: string, orcId?: number, now: number = Date.now(),
): ActionResult {
  const item = SHOP.find((i) => i.id === itemId);
  if (!item || (item.kind !== "pocion" && item.kind !== "consumible")) {
    return { ok: false, msg: "Eso no se puede usar." };
  }
  ensureState(s);
  // Ronda 19 (MEDIA): un `now` futuro fabricaba boosts
  // permanentes (pocion_produccion/elixir_guardia con
  // *BoostUntil = now+30 min) y candidatos de antena que no
  // expiraban; uno pasado hacía llegar al revivido al
  // instante. Todo el efecto se calcula en la ventana de
  // reloj real ±5 min.
  now = clampClockNow(now);
  if ((s.inventory[itemId] ?? 0) <= 0) {
    return { ok: false, msg: `No tienes ${item.name}. Compra en la tienda.` };
  }
  const consume = () => {
    s.inventory[itemId] = (s.inventory[itemId] ?? 0) - 1;
  };
  if (item.targetOrc) {
    const orc = s.orcs.find((o) => o.id === orcId);
    if (!orc) return { ok: false, msg: "Orco no encontrado." };
    if (item.id === "pocion_salud" || item.id === "pocion_mayor") {
      // Orco caído: la poción lo revive con poca vida y corre a
      // la enfermería a curarse si existe una disponible; si no,
      // queda en su sala con poca vida y vulnerable.
      if (orc.down) {
        consume();
        const frac = item.id === "pocion_mayor" ? REVIVE_GREATER_FRAC : REVIVE_HEALTH_FRAC;
        orc.down = false;
        orc.rescuedById = null;
        orc.health = Math.max(1, Math.ceil(orc.maxHealth * frac));
        s.counters.healed = (s.counters.healed ?? 0) + orc.health;
        if (item.id === "pocion_mayor") {
          orc.happiness = Math.min(100, orc.happiness + 20);
        }
        const fellCell = orc.room;
        const went = sendToInfirmarySim(s, orc, fellCell, now);
        logEvent(
          s,
          went
            ? `${orc.name} revive con poca vida y corre a curarse.`
            : `${orc.name} revive con poca vida. Sin enfermería ni hospital disponible: sigue vulnerable.`,
        );
        return {
          ok: true,
          msg: went
            ? `¡${orc.name} revive y corre a curarse!`
            : `¡${orc.name} revive con poca vida! Sin enfermería ni hospital disponible: sigue vulnerable.`,
        };
      }
      if (orc.health >= orc.maxHealth) {
        return { ok: false, msg: `${orc.name} ya está a plena salud.` };
      }
      consume();
      healOrc(s, orc, item.id === "pocion_mayor" ? 120 : 50);
      if (item.id === "pocion_mayor") {
        orc.happiness = Math.min(100, orc.happiness + 20);
      }
      return { ok: true, msg: `${orc.name} recupera salud.` };
    }
    if (orc.down) {
      return { ok: false, msg: `${orc.name} está caído: solo una poción de salud puede revivirlo.` };
    }
    // Pociones del laboratorio sobre un orco (v0.268).
    if (item.id === "pocion_vigor") {
      consume();
      orc.fatigue = Math.max(0, (orc.fatigue ?? 0) - 50);
      orc.sleepiness = Math.max(0, (orc.sleepiness ?? 0) - 30);
      return { ok: true, msg: `${orc.name} recupera fuerzas: -50 cansancio y -30 sueño.` };
    }
    if (item.id === "pocion_alegria") {
      consume();
      orc.happiness = Math.min(100, orc.happiness + 30);
      return { ok: true, msg: `${orc.name} gana +30 de felicidad.` };
    }
    return { ok: false, msg: "Eso no se puede usar." };
  }
  // Pociones del laboratorio para toda la tribu (v0.268).
  if (item.id === "pocion_produccion") {
    if ((s.labBoostUntil ?? 0) > now) {
      return { ok: false, msg: "La poción de producción anterior aún hace efecto." };
    }
    consume();
    s.labBoostUntil = now + BOOST_DURATION_MS;
    logEvent(s, "Poción de producción: +20% de producción durante 30 min.");
    return { ok: true, msg: "+20% de producción durante 30 min." };
  }
  if (item.id === "elixir_guardia") {
    if ((s.guardBoostUntil ?? 0) > now) {
      return { ok: false, msg: "El elixir de guardia anterior aún hace efecto." };
    }
    consume();
    s.guardBoostUntil = now + BOOST_DURATION_MS;
    logEvent(s, "Elixir de guardia: los defensores hacen +25% de daño durante 30 min.");
    return { ok: true, msg: "Defensores +25% de daño durante 30 min." };
  }
  if (item.id === "festin_tribu") {
    consume();
    for (const orc of s.orcs) {
      if (orc.down) continue; // el festín no revive caídos
      orc.happiness = Math.min(100, orc.happiness + 25);
      healOrc(s, orc, 15);
    }
    logEvent(s, "Festín de la tribu: todos más felices y curados.");
    return { ok: true, msg: "¡Festín! Toda la tribu +25 de felicidad y +15 de salud." };
  }
  if (item.id === "kit_reparacion") {
    const damaged = s.cells.filter(
      (r) => r && !r.ruined && (r.hp ?? roomMaxHp(r.level)) < roomMaxHp(r.level),
    );
    if (!damaged.length) {
      return { ok: false, msg: "Ninguna sala está dañada." };
    }
    consume();
    // RONDA14: REPAIR_KIT_TOTAL_HP (80) es el total del kit,
    // no por sala (cota agregada de api/save.js). Reparto
    // equitativo determinista (water-filling en orden de
    // celda): cada sala dañada recibe la misma parte, sin
    // superar su maxHp; lo que una sala casi sana no puede
    // absorber se redistribuye entre las que aún les falta.
    // La suma reparada nunca pasa de 80 (ni del daño total).
    let budget = REPAIR_KIT_TOTAL_HP;
    let healedTotal = 0;
    const pending = damaged.map((room) => ({
      room: room!,
      missing: roomMaxHp(room!.level) - (room!.hp ?? 0),
    }));
    while (budget > 1e-9 && pending.length) {
      const share = budget / pending.length;
      const capped = pending.filter((p) => p.missing <= share);
      if (!capped.length) {
        for (const p of pending) {
          p.room.hp = Math.min(
            roomMaxHp(p.room.level), (p.room.hp ?? 0) + share);
          healedTotal += share;
        }
        budget = 0;
        break;
      }
      for (const p of capped) {
        p.room.hp = roomMaxHp(p.room.level);
        healedTotal += p.missing;
        budget -= p.missing;
        pending.splice(pending.indexOf(p), 1);
      }
    }
    const healedShown = Number(healedTotal.toFixed(1));
    logEvent(s, `Kit de reparación: ${damaged.length} sala(s) reparadas.`);
    return {
      ok: true,
      msg: `${damaged.length} sala(s) reparadas (+${healedShown} de vida en total).`,
    };
  }
  if (item.id === "antena_imant") {
    // Ronda 17: mismo servicio de radio, puerta estricta.
    if (!operativeRoomLevelStrict(s, "radio", now)) {
      return { ok: false, msg: "Necesitas una radio operativa (no arruinada, con energía y sin ataque) para atraer candidatos." };
    }
    if ((s.candidates?.length ?? 0) >= MAX_CANDIDATES) {
      return { ok: false, msg: `Lista de espera llena (${MAX_CANDIDATES}/${MAX_CANDIDATES}).` };
    }
    consume();
    const used = new Set([
      ...s.orcs.map((o) => o.name),
      ...(s.candidates ?? []).map((cand) => cand.name),
    ]);
    const orc = randomOrc(s.nextOrcId++, used);
    s.candidates = [
      ...(s.candidates ?? []),
      {
        id: orc.id, name: orc.name, level: orc.level, stats: orc.stats,
        skin: orc.skin, hair: orc.hair, expiresAt: now + CANDIDATE_TTL_MS,
      },
    ];
    s.radioProgress = 0;
    logEvent(s, `${orc.name} captó la señal de la antena imán y espera ser aceptado.`);
    return { ok: true, msg: `¡${orc.name} captó la señal y espera en la radio!` };
  }
  return { ok: false, msg: "Eso no se puede usar." };
}

export function sellResource(
  s: GameState,
  resource: "comida" | "agua" | "energia" | "minerales",
  qty: number,
  now: number,
): ActionResult {
  // v0.349: los recursos se comercializan en la sala de mercado.
  if (!roomLevelOf(s, "mercado")) {
    return { ok: false, msg: "Necesitas un Mercado construido para vender recursos." };
  }
  // Ronda 14 (BAJA): la venta manual exige lo mismo que la
  // automática de los mercaderes (marketAutoInfo): mercader
  // presente, mercado con energía y sin ataque. Antes se
  // vendía ilimitado sin personal, a oscuras o peleando.
  // Ronda 19 (MEDIA): ventana de reloj completa. Antes solo
  // se acotaba el futuro para el precio y un `now` pasado
  // elegía la hora premium histórica (y la puerta de
  // mercader presente se evaluaba en esa hora).
  const safeNow = clampClockNow(now);
  const market = marketAutoInfo(s, safeNow);
  if (!market.active) {
    return {
      ok: false,
      msg: market.workers === 0
        ? "Necesitas un mercader presente en el Mercado para vender."
        : "El Mercado no puede vender sin energía o bajo ataque.",
    };
  }
  const available = Math.floor(s.resources[resource]);
  const sell = Math.min(qty, available);
  if (sell <= 0) return { ok: false, msg: `No tienes ${RESOURCE_NAMES[resource].toLowerCase()} para vender.` };
  const { price } = marketPrice(resource, safeNow);
  const gold = sell * price;
  s.resources[resource] -= sell;
  addIron(s, gold, `Venta en el mercado: ${sell} de ${RESOURCE_NAMES[resource].toLowerCase()}`, safeNow);
  addGeneratedIron(s, gold);
  addEarnedIron(s, gold);
  s.counters.soldUnits += sell;
  return {
    ok: true,
    msg: `Vendidas ${sell} u. de ${RESOURCE_NAMES[resource].toLowerCase()} por ${gold.toFixed(1)} de hierro.`,
  };
}

export function equipItem(s: GameState, orcId: number, itemId: string): ActionResult {
  const orc = s.orcs.find((o) => o.id === orcId);
  const item = SHOP.find((i) => i.id === itemId);
  if (!orc || !item || item.kind !== "equipo" || !item.stat) {
    return { ok: false, msg: "No se puede equipar eso." };
  }
  if ((s.inventory[itemId] ?? 0) <= 0) return { ok: false, msg: "No tienes ese ítem." };
  if (orc.down) {
    return { ok: false, msg: `${orc.name} está caído: revívelo con una poción de salud primero.` };
  }
  const previous = orc.equip[item.stat];
  if (previous) {
    // Solo se materializa en la mochila el equipo válido en
    // su slot; un id desconocido o de otro slot se descarta
    // sin crear el ítem ni aplicar su bono de vida.
    const prevItem = validEquippedItem(item.stat, previous);
    if (prevItem)
      s.inventory[previous] = (s.inventory[previous] ?? 0) + 1;
    if (prevItem?.maxHealthBonus) {
      orc.maxHealth = Math.max(1, orc.maxHealth - prevItem.maxHealthBonus);
      orc.health = Math.min(orc.health, orc.maxHealth);
    }
  }
  s.inventory[itemId] = (s.inventory[itemId] ?? 0) - 1;
  orc.equip[item.stat] = itemId;
  if (item.maxHealthBonus) {
    // v0.326 (medio 36): subir la vida máxima NO cura.
    // Cambiar equipo de vida en bucle (incluso en combate)
    // curaba al orco a tope repetidamente.
    orc.maxHealth += item.maxHealthBonus;
    orc.health = Math.min(orc.health, orc.maxHealth);
  }
  // v0.206: la misión de equipar cuenta ítems ÚNICOS equipados
  // alguna vez; intercambiar el mismo ítem ya no la farmea.
  // Ronda 21: counters.equipped también cuenta únicos, para
  // que el suelo al borrar equippedItemIds (ensureState) no
  // crezca intercambiando el mismo equipo en bucle.
  s.equippedItemIds ??= [];
  if (!s.equippedItemIds.includes(itemId)) {
    s.equippedItemIds.push(itemId);
    s.counters.equipped = finiteNonNeg(s.counters.equipped) + 1;
  }
  return {
    ok: true,
    msg: `${orc.name} equipa ${item.name} (+${item.bonus ?? 2} ${item.stat}).`,
  };
}

export function usePotion(s: GameState, orcId: number): ActionResult {
  return useItem(s, "pocion_salud", orcId);
}

// ------------------------------------------------- servicios premium
// Se pagan solo con ORO (v0.112): revivir sin poción, terminar
// el entrenamiento al instante, re-tirar candidatos de radio y
// re-tirar misiones. Son el sumidero de oro junto a la tienda
// y el mantenimiento de salas nivel 5.

/** Revive a un orco caído pagando oro, sin poción: vuelve con
 *  el 25% de vida (REVIVE_GOLD_FRAC) y corre a la enfermería
 *  si existe. */
export function reviveWithGold(
  s: GameState, orcId: number, now: number = Date.now(), paidOnChain = 0,
): ActionResult {
  now = clampClockNow(now);
  const orc = s.orcs.find((o) => o.id === orcId);
  if (!orc) return { ok: false, msg: "Orco no encontrado." };
  if (!orc.down) return { ok: false, msg: `${orc.name} no está caído.` };
  if (s.resources.oro < REVIVE_GOLD_COST) {
    return { ok: false, msg: `Faltan ${REVIVE_GOLD_COST - Math.floor(displayGold(s))} de oro para revivir a ${orc.name}.` };
  }
  burnGold(s, REVIVE_GOLD_COST, "item", paidOnChain, undefined, "revive", orc.name, now);
  orc.down = false;
  orc.rescuedById = null;
  orc.health = Math.max(1, Math.ceil(orc.maxHealth * REVIVE_GOLD_FRAC));
  s.counters.healed = (s.counters.healed ?? 0) + orc.health;
  const went = sendToInfirmarySim(s, orc, orc.room, now);
  logEvent(
    s,
    went
      ? `${orc.name} revive por ${REVIVE_GOLD_COST} de oro y corre a curarse.`
      : `${orc.name} revive por ${REVIVE_GOLD_COST} de oro, con poca vida.`,
  );
  return {
    ok: true,
    msg: went
      ? `¡${orc.name} revive y corre a curarse! (-${REVIVE_GOLD_COST} de oro)`
      : `¡${orc.name} revive con poca vida! (-${REVIVE_GOLD_COST} de oro)`,
  };
}

/** Termina al instante la sesión de entrenamiento/estudio de
 *  un orco pagando oro: la tirada se resuelve ya. */
export function finishTrainingWithGold(
  s: GameState, orcId: number, now: number = Date.now(), paidOnChain = 0,
): ActionResult {
  now = clampClockNow(now);
  const orc = s.orcs.find((o) => o.id === orcId);
  if (!orc) return { ok: false, msg: "Orco no encontrado." };
  if (!orcLocked(orc, now)) {
    return { ok: false, msg: `${orc.name} no está entrenando ahora.` };
  }
  // Ronda 19: mismo patrón de ocupación; una sesión en
  // paralelo a expedición/excavación/etc. (estado forjado,
  // startTraining ya no lo crea) no se resuelve cobrando.
  const busy = orcBusyReason(s, orc, now, {
    except: new Set(["training"]),
  });
  if (busy) {
    return { ok: false, msg: `${orc.name} ${busy}: no se puede terminar su sesión ahora.` };
  }
  if (s.resources.oro < FINISH_TRAIN_GOLD_COST) {
    return { ok: false, msg: `Faltan ${FINISH_TRAIN_GOLD_COST - Math.floor(displayGold(s))} de oro para terminar la sesión de ${orc.name}.` };
  }
  const room = orc.room !== null ? s.cells[orc.room] : null;
  const roomType = room && isTrainingRoom(room.type) ? room.type : "entrenamiento";
  burnGold(s, FINISH_TRAIN_GOLD_COST, "item", paidOnChain, undefined, "finishTrain", orc.name, now);
  const result = resolveTrainingHour(
    s, orc, roomType, orc.trainLevel ?? room?.level ?? 1,
    orc.trainPaid ?? 0, now,
  );
  orc.trainEndsAt = null;
  orc.trainPaid = 0;
  orc.train = 0;
  if (!result.ok) {
    // Sin habilidad elegible: se devuelve el hierro de la sesión
    // (resolveTrainingHour) y también el oro premium.
    refundGold(s, FINISH_TRAIN_GOLD_COST, "refund", orc.name, now);
    return { ok: false, msg: `${orc.name} no podía subir ninguna habilidad: se devuelve el oro y el hierro.` };
  }
  logEvent(s, `${orc.name} termina su sesión al instante (-${FINISH_TRAIN_GOLD_COST} de oro).`);
  return {
    ok: true,
    msg: `¡${orc.name} termina al instante: +1 ${result.stat}! (-${FINISH_TRAIN_GOLD_COST} de oro)`,
  };
}

/** Re-tira los candidatos en espera de la radio pagando oro:
 *  los actuales se marchan y llegan otros tantos nuevos. */
export function rerollCandidates(
  s: GameState, now: number = Date.now(), paidOnChain = 0,
): ActionResult {
  ensureState(s);
  // Ronda 19: mismo patrón de reloj que useItem; un `now`
  // futuro dejaba candidatos que no expiraban.
  now = clampClockNow(now);
  // Ronda 17 (BAJA): re-tirar exige radio operativa
  // estricta y no cobra si no la hay.
  if (!operativeRoomLevelStrict(s, "radio", now)) {
    return { ok: false, msg: "La radio no está operativa (arruinada, sin energía o bajo ataque): no se puede re-tirar candidatos." };
  }
  const count = s.candidates!.length;
  if (count === 0) {
    return { ok: false, msg: "No hay candidatos en espera para re-tirar." };
  }
  if (s.resources.oro < REROLL_CANDIDATES_GOLD_COST) {
    return { ok: false, msg: `Faltan ${REROLL_CANDIDATES_GOLD_COST - Math.floor(displayGold(s))} de oro para re-tirar candidatos.` };
  }
  burnGold(s, REROLL_CANDIDATES_GOLD_COST, "item", paidOnChain, undefined, "rerollCandidates", undefined, now);
  const used = new Set(s.orcs.map((o) => o.name));
  const fresh: Candidate[] = [];
  for (let i = 0; i < count; i++) {
    const orc = randomOrc(s.nextOrcId++, used);
    used.add(orc.name);
    fresh.push({
      id: orc.id, name: orc.name, level: orc.level, stats: orc.stats,
      skin: orc.skin, hair: orc.hair, expiresAt: now + CANDIDATE_TTL_MS,
    });
  }
  s.candidates = fresh;
  logEvent(s, `Candidatos re-tirados por ${REROLL_CANDIDATES_GOLD_COST} de oro: llegan ${count} caras nuevas a la radio.`);
  return { ok: true, msg: `¡${count} candidato${count > 1 ? "s" : ""} nuevo${count > 1 ? "s" : ""} en la radio! (-${REROLL_CANDIDATES_GOLD_COST} de oro)` };
}

/** Re-tira las misiones no reclamadas de un periodo pagando
 *  oro: entran misiones nuevas con base en este momento. Las
 *  ya reclamadas se quedan reclamadas (no se puede farmear). */
export function rerollMissions(
  s: GameState, period: MissionPeriod, now: number = Date.now(),
  paidOnChain = 0,
): ActionResult {
  // Ronda 20: periodo futuro = misiones frescas repetibles.
  now = clampClockNow(now);
  const m = ensureMissionsSim(s, now);
  const cost = REROLL_MISSIONS_GOLD_COST[period];
  const pending = m[period].filter((e) => !e.claimed);
  if (pending.length === 0) {
    return { ok: false, msg: "No quedan misiones sin reclamar para re-tirar." };
  }
  if (s.resources.oro < cost) {
    return { ok: false, msg: `Faltan ${cost - Math.floor(displayGold(s))} de oro para re-tirar las misiones.` };
  }
  burnGold(s, cost, "item", paidOnChain, undefined, "rerollMissions", period, now);
  const claimedTypes = new Set(
    m[period].filter((e) => e.claimed)
      .map(entryType).filter((t): t is MissionType => t !== null),
  );
  const available = MISSION_POOL
    .map((d) => d.type)
    .filter((type) => !claimedTypes.has(type) && missionAvailable(s, type));
  const strength = missionStrength(s);
  const caps = missionCaps(s);
  const picked = pickMissionTypes(
    available, `${period}:reroll:${now}:${s.resources.oro}`,
    pending.length,
  );
  const fresh = picked.map((type) => makeEntry(s, period, type, strength, caps));
  m[period] = [...m[period].filter((e) => e.claimed), ...fresh];
  logEvent(
    s,
    `Misiones ${period === "daily" ? "diarias" : "semanales"} re-tiradas por ${cost} de oro.`,
  );
  return {
    ok: true,
    msg: `¡Misiones ${period === "daily" ? "diarias" : "semanales"} nuevas! (-${cost} de oro)`,
  };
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
  { id: "fundicion", text: "Construye la Fundición (jugador nivel 15)", reward: 500,
    progress: (s) => ({ cur: s.counters.builtTypes.includes("fundicion") ? 1 : 0, target: 1 }) },
];

/** Oro de una sola vez de cada logro/objetivo (v0.112):
 *  recompensa de hierro / 50, redondeado (80 -> 2, 400 -> 8). */
export function objectiveGoldReward(obj: Objective): number {
  return Math.max(1, Math.round(obj.reward / 50));
}

/** Sala que debe existir (no arruinada) para cobrar cada
 *  objetivo (ronda 11): builtTypes forjado no cobra sin la
 *  sala en pie. */
const OBJECTIVE_REQUIRED_ROOM: Record<string, RoomType> = {
  granja: "granja", forja: "forja", mina: "mina",
  radio: "radio", fundicion: "fundicion", vender100: "mercado",
};
export function objectiveRequiredRoomOk(
  s: GameState, id: string,
): boolean {
  const req = OBJECTIVE_REQUIRED_ROOM[id];
  return !req ||
    s.cells.some((r) => r && !r.ruined && r.type === req);
}

export function claimObjective(s: GameState, id: string): ActionResult {
  const obj = OBJECTIVES.find((o) => o.id === id);
  if (!obj) return { ok: false, msg: "Objetivo no encontrado." };
  // Tombstone exacto: solo ids de objetivos reales y sin
  // duplicados, para que ids basura no expulsen un reclamado
  // ni un objetivo pagado pueda reclamarse otra vez.
  // Ronda 21: y reconstruido desde diario/historial, para
  // que borrar objectivesClaimed no re-cobre ni llamando
  // aquí sin pasar por ensureState.
  s.objectivesClaimed = reconstructObjectivesClaimed(s);
  if (!Array.isArray(s.counters.builtTypes))
    s.counters.builtTypes = [...new Set(
      s.cells.flatMap((r) => r ? [r.type] : []))];
  if (s.objectivesClaimed.includes(id)) return { ok: false, msg: "Ya reclamado." };
  // Ronda 11: builtTypes forjado no cobra sin la sala en pie.
  const req = OBJECTIVE_REQUIRED_ROOM[id];
  if (req && !objectiveRequiredRoomOk(s, id))
    return { ok: false, msg: `Necesitas ${ROOMS[req].name} construida para cobrar este objetivo.` };
  const p = obj.progress(s);
  if (p.cur < p.target) return { ok: false, msg: "Objetivo aún no cumplido." };
  s.objectivesClaimed.push(id);
  const gold = objectiveGoldReward(obj);
  addIron(s, obj.reward, `Objetivo cumplido: ${obj.text}`);
  addGold(s, gold, "earned", "objective", id);
  addGeneratedIron(s, obj.reward);
  logEvent(s, `Objetivo cumplido: ${obj.text} (+${obj.reward} hierro y +${gold} de oro).`);
  return { ok: true, msg: `+${obj.reward} de hierro y +${gold} de oro por el objetivo.` };
}

// ------------------------------------------------------------- misiones
// Diarias (5, renuevan 00:00 UTC), semanales (7, lunes 00:00 UTC)
// y únicas (OBJECTIVES). Orden del usuario 2026-12-21: más
// misiones y más difíciles según el nivel del jugador, para no
// completarlas «en cada momento y rápido».
//
// Cómo escala: al empezar el periodo se fija una foto de la
// fortaleza del refugio (nivel de jugador + orcos + salas) y con
// ella la meta y la recompensa de cada misión (quedan guardadas
// en la entrada: subir de nivel a mitad de periodo no cambia las
// misiones en curso; el siguiente periodo ya sale más duro).
//   fortaleza S = 1 + 0,35·(nivel−1) + 0,12·máx(0, orcos−6)
//                   + 0,25·máx(0, salas−4)
//   Nivel 1 (6 orcos, 4 salas): S = 1
//   Nivel 10 (24 orcos, 12 salas): S ≈ 8,3
//   Nivel 26 (61 orcos, 19 salas): S ≈ 20,1
// Las metas de producción crecen como S^1,42 (la capacidad de
// producción crece mucho más rápido que el nivel: de ~2/min de
// comida al inicio a ~30/min en partida avanzada), así una misión
// diaria de producción pasa de ~30 min (nivel 1) a ~3 h de
// producción normal (nivel 26), y la semanal a ~15 h equivalentes
// repartidas en la semana. Las metas de acción (enemigos, élites,
// jefes, entrenar, reclutar…) crecen con S de forma lineal suave
// porque su ritmo lo marcan los incidentes y las sesiones, no la
// producción. La recompensa crece como S^0,55: el valor esperado
// total es ~279 oro/día en nivel 1 (referencia de la auditoría:
// ~298), ~1.014 en nivel 10 y ~1.654 en nivel 26, siempre una
// fracción pequeña del oro que ya genera la partida (botín +
// producción), para que las misiones no dominen la economía.
// Simulación completa por nivel en MISSION_ARCHETYPES / /docs.
//
// Variedad: 16 tipos y nunca se repite tipo dentro del mismo set
// (5 diarias y 7 semanales salen de tipos distintos). Un tipo
// solo entra en el repertorio si es completable ahora (p. ej.
// jefes NV3 solo si ya pueden salir, reclutar solo con radio y
// cupo, construir solo si queda roca y nivel para excavar).
// El progreso es el contador actual menos la base guardada al
// empezar el periodo (la producción offline cuenta, como antes).
//
// Migración: las entradas del sistema anterior (4 diarias / 3
// semanales, sin meta guardada) conservan su meta y recompensa
// originales (LEGACY_MISSIONS) y su progreso; el set se completa
// hasta 5/7 con misiones nuevas de tipos no repetidos, con base
// en el momento de la migración (sin progreso retroactivo ni
// recompensas duplicadas: lo ya reclamado sigue reclamado).

export const MISSION_DAILY_COUNT = 5;
export const MISSION_WEEKLY_COUNT = 7;
/** Coeficientes de la fortaleza S (ver cabecera). */
export const MISSION_STRENGTH = { perLevel: 0.35, perOrc: 0.12, perRoom: 0.25 };
/** La recompensa escala como S^este exponente. */
export const MISSION_REWARD_GROWTH = 0.55;
/** Multiplicador de recompensa semanal sobre la diaria. */
export const MISSION_WEEKLY_REWARD_MULT = 2.9;

export type MissionType =
  | "comida" | "agua" | "energia" | "minerales" | "oro_prod" | "oro_ganado"
  | "vendido" | "enemigos" | "elite" | "jefe" | "entrenar" | "reclutar"
  | "construir" | "mejorar" | "equipar" | "curar";
export type MissionPeriod = "daily" | "weekly";

export interface MissionDef {
  type: MissionType;
  /** Plantillas ES con {n} (meta) y {s} (plural). */
  textDaily: string;
  textWeekly: string;
  /** Meta diaria con S=1 (tipos de producción/venta/curación). */
  baseTarget: number;
  /** La meta diaria crece como S^growth. */
  growth: number;
  /** Meta semanal = meta diaria x este factor (tipos de escala). */
  weeklyMult: number;
  /** Recompensa diaria con S=1. */
  baseReward: number;
}

export const MISSION_POOL: MissionDef[] = [
  { type: "comida", textDaily: "Produce {n} de comida hoy", textWeekly: "Produce {n} de comida esta semana", baseTarget: 70, growth: 1.28, weeklyMult: 5, baseReward: 30 },
  { type: "agua", textDaily: "Produce {n} de agua hoy", textWeekly: "Produce {n} de agua esta semana", baseTarget: 70, growth: 1.28, weeklyMult: 5, baseReward: 30 },
  { type: "energia", textDaily: "Produce {n} de energía hoy", textWeekly: "Produce {n} de energía esta semana", baseTarget: 45, growth: 1.28, weeklyMult: 5, baseReward: 30 },
  { type: "minerales", textDaily: "Extrae {n} minerales hoy", textWeekly: "Extrae {n} minerales esta semana", baseTarget: 40, growth: 1.28, weeklyMult: 5, baseReward: 38 },
  { type: "oro_prod", textDaily: "Produce {n} de hierro (forja/taller) hoy", textWeekly: "Produce {n} de hierro (forja/taller) esta semana", baseTarget: 45, growth: 1.28, weeklyMult: 5, baseReward: 36 },
  { type: "oro_ganado", textDaily: "Gana {n} de hierro (producción, mercado y botín) hoy", textWeekly: "Gana {n} de hierro (producción, mercado y botín) esta semana", baseTarget: 140, growth: 1.28, weeklyMult: 5, baseReward: 38 },
  { type: "vendido", textDaily: "Vende {n} unidades en el mercado hoy", textWeekly: "Vende {n} unidades en el mercado esta semana", baseTarget: 45, growth: 1.20, weeklyMult: 5, baseReward: 28 },
  { type: "enemigos", textDaily: "Derrota {n} enemigo{s} hoy", textWeekly: "Derrota {n} enemigo{s} esta semana", baseTarget: 2, growth: 0, weeklyMult: 4, baseReward: 40 },
  { type: "elite", textDaily: "Derrota {n} enemigo{s} élite NV2 o jefe{s} NV3 hoy", textWeekly: "Derrota {n} enemigo{s} élite NV2 o jefe{s} NV3 esta semana", baseTarget: 2, growth: 0, weeklyMult: 4, baseReward: 55 },
  { type: "jefe", textDaily: "Derrota {n} jefe{s} NV3 hoy", textWeekly: "Derrota {n} jefe{s} NV3 esta semana", baseTarget: 1, growth: 0, weeklyMult: 4, baseReward: 70 },
  { type: "entrenar", textDaily: "Termina {n} entrenamiento{s} o estudio{s} hoy", textWeekly: "Termina {n} entrenamiento{s} o estudio{s} esta semana", baseTarget: 1, growth: 0, weeklyMult: 4, baseReward: 40 },
  { type: "reclutar", textDaily: "Acepta {n} candidato{s} de la radio hoy", textWeekly: "Acepta {n} candidato{s} de la radio esta semana", baseTarget: 1, growth: 0, weeklyMult: 3, baseReward: 50 },
  { type: "construir", textDaily: "Construye {n} sala{s} hoy", textWeekly: "Construye {n} sala{s} esta semana", baseTarget: 1, growth: 0, weeklyMult: 2, baseReward: 45 },
  { type: "mejorar", textDaily: "Mejora {n} sala{s} hoy", textWeekly: "Mejora {n} sala{s} esta semana", baseTarget: 1, growth: 0, weeklyMult: 2, baseReward: 45 },
  { type: "equipar", textDaily: "Equipa {n} ítem{s} hoy", textWeekly: "Equipa {n} ítem{s} esta semana", baseTarget: 1, growth: 0, weeklyMult: 2, baseReward: 32 },
  { type: "curar", textDaily: "Cura {n} de vida a tus orcos hoy", textWeekly: "Cura {n} de vida a tus orcos esta semana", baseTarget: 70, growth: 1.15, weeklyMult: 5, baseReward: 35 },
];

export function missionDef(type: MissionType): MissionDef {
  return MISSION_POOL.find((d) => d.type === type) ?? MISSION_POOL[0]!;
}

/** Texto ES de una misión con su meta ya fijada. */
export function formatMissionText(
  def: MissionDef, period: MissionPeriod, target: number,
): string {
  const template = period === "daily" ? def.textDaily : def.textWeekly;
  return template
    .replace("{n}", target.toLocaleString("es-ES"))
    .replaceAll("{s}", target === 1 ? "" : "s");
}

/** Fortaleza del refugio para escalar misiones (ver cabecera). */
export function missionStrengthFor(level: number, orcs: number, rooms: number): number {
  return (
    1 +
    MISSION_STRENGTH.perLevel * Math.max(0, level - 1) +
    MISSION_STRENGTH.perOrc * Math.max(0, orcs - 6) +
    MISSION_STRENGTH.perRoom * Math.max(0, rooms - 4)
  );
}
export function missionStrength(s: GameState): number {
  return missionStrengthFor(
    playerLevel(s), s.orcs.length, s.cells.filter(Boolean).length,
  );
}

/** Topes por disponibilidad real al fijar la meta (roca libre,
 *  mejoras posibles, cupo de dormitorio). */
export interface MissionCaps {
  emptyCells: number;
  possibleUpgrades: number;
  capHeadroom: number;
  /** Margen hasta un nuevo pico (v0.206): las misiones de
   *  reclutar/construir/mejorar/equipar cuentan picos/únicos,
   *  así que su meta nunca supera lo que falta para batir el
   *  pico ni los ítems únicos sin equipar. */
  peakOrcHeadroom?: number;
  peakRoomHeadroom?: number;
  peakLevelHeadroom?: number;
  unequippedUniqueItems?: number;
  /** Capacidad total de almacén (comida+agua+energía+minerales):
   *  la meta de vendido nunca exige vaciar varios almacenes. */
  storageTotal: number;
}
export function missionCaps(s: GameState): MissionCaps {
  const cap =
    START.cap +
    s.cells.reduce(
      (a, r) => a + (r && !r.ruined && r.type === "dormitorio" ? 4 * r.level : 0),
      0,
    );
  const levelSum = s.cells.reduce((a, r) => a + (r?.level ?? 0), 0);
  const possibleUpgrades = s.cells.reduce(
    (a, r) => a + (r && !r.ruined ? Math.max(0, ROOM_MAX_LEVEL - r.level) : 0),
    0,
  );
  return {
    emptyCells: s.cells.filter((r) => !r).length,
    possibleUpgrades,
    capHeadroom: Math.max(0, cap - s.orcs.length),
    peakOrcHeadroom: Math.max(0, cap - (s.peakOrcs ?? s.orcs.length)),
    peakRoomHeadroom: Math.max(
      0, TOTAL_CELLS - (s.peakRooms ?? s.cells.filter(Boolean).length),
    ),
    peakLevelHeadroom: Math.max(
      0, levelSum + possibleUpgrades - (s.peakRoomLevelSum ?? levelSum),
    ),
    unequippedUniqueItems: SHOP.filter(
      (i) => i.kind === "equipo" &&
        (s.inventory[i.id] ?? 0) > 0 &&
        !(s.equippedItemIds ?? []).includes(i.id),
    ).length,
    storageTotal: (() => {
      const st = derived(s).storage;
      return st.comida + st.agua + st.energia + st.minerales;
    })(),
  };
}

function roundMissionTarget(n: number): number {
  if (n >= 1000) return Math.round(n / 50) * 50;
  if (n >= 200) return Math.round(n / 10) * 10;
  if (n >= 50) return Math.round(n / 5) * 5;
  return Math.max(1, Math.round(n));
}

/** Meta de una misión según la fortaleza S al empezar el periodo.
 *  Producción/venta/curación: base x S^growth (semanal x5). Acción:
 *  fórmulas lineales suaves con S (el ritmo lo marcan incidentes,
 *  sesiones y cupo, no la producción). */
export function missionTarget(
  def: MissionDef, period: MissionPeriod, strength: number,
  caps?: MissionCaps,
): number {
  const S = Math.max(1, strength);
  const weekly = period === "weekly";
  switch (def.type) {
    // A7 (v0.183): metas de acción escaladas al ritmo real de
    // spawns (incidente cada 3-7 min, media ~5 min tras
    // resolver) y de sesiones, con techos. A S≈20 (nivel 26,
    // 61 orcos, 19 salas): enemigos 8/día ≈ 40 min de spawns
    // (antes 15 ≈ 75 min de espera pasiva), élites 5/día,
    // jefe 1/día, entrenar 4/día, reclutar 2/día.
    case "enemigos": {
      const daily = Math.min(8, Math.max(2, Math.round(1.5 + 0.45 * S)));
      return weekly ? daily * def.weeklyMult : daily;
    }
    case "elite": {
      // v0.206: 1/día al principio (con p2 ~8-20% pedir 2
      // exigía 10-25 incidentes); crece hasta 5 en avanzado.
      const daily = Math.min(5, Math.max(1, Math.round(0.5 + 0.25 * S)));
      return weekly ? daily * def.weeklyMult : daily;
    }
    case "jefe": {
      const daily = 1;
      return weekly ? daily * def.weeklyMult : daily;
    }
    case "entrenar": {
      const daily = Math.min(4, Math.max(1, Math.round(0.6 + 0.28 * S)));
      return weekly ? daily * def.weeklyMult : daily;
    }
    case "reclutar": {
      // v0.206: cuenta el PICO de población; la meta nunca
      // supera el margen hasta un nuevo pico (aceptar+desterrar
      // ya no la completa).
      const daily = Math.min(2, Math.max(1, Math.round(0.5 + 0.12 * S)));
      if (!weekly) {
        return caps ? Math.max(1, Math.min(daily, (caps.peakOrcHeadroom ?? caps.capHeadroom))) : daily;
      }
      const wanted = Math.min(6, daily * def.weeklyMult);
      return caps ? Math.max(1, Math.min(wanted, (caps.peakOrcHeadroom ?? caps.capHeadroom))) : wanted;
    }
    case "construir": {
      if (!weekly) return 1;
      const wanted = S >= 12 ? 3 : 2;
      return caps
        ? Math.max(1, Math.min(wanted, caps.emptyCells, (caps.peakRoomHeadroom ?? caps.emptyCells)))
        : wanted;
    }
    case "mejorar": {
      if (!weekly) return 1;
      const wanted = S >= 12 ? 3 : 2;
      return caps
        ? Math.max(1, Math.min(wanted, caps.possibleUpgrades, (caps.peakLevelHeadroom ?? caps.possibleUpgrades)))
        : wanted;
    }
    case "equipar": {
      // v0.206: ítems ÚNICOS; intercambiar no cuenta.
      const wanted = weekly ? (S >= 12 ? 3 : 2) : 1;
      return caps
        ? Math.max(1, Math.min(wanted, (caps.unequippedUniqueItems ?? 99)))
        : wanted;
    }
    default: {
      const daily = def.baseTarget * Math.pow(S, def.growth);
      let target = roundMissionTarget(weekly ? daily * def.weeklyMult : daily);
      if (def.type === "vendido") {
        // Nunca vender más de lo que cabe en el almacén x1,5 al
        // día (x6 a la semana): antes 2.690 unidades exigían
        // vaciar varios almacenes (A7).
        const storageCap = caps && caps.storageTotal > 0
          ? caps.storageTotal * (weekly ? 6 : 1.5)
          : weekly ? 6000 : 1200;
        target = Math.max(1, Math.min(target, Math.floor(storageCap)));
      }
      return target;
    }
  }
}

/** Oro extra de misión (v0.112): SOLO las misiones difíciles
 *  dan oro, y poco. Diarias: jefe 3-6 y élite 2-4 según la
 *  fortaleza. Semanales: jefe 8-15, élite 5-10, enemigos 3-5,
 *  construir/mejorar 2-4 y reclutar 2-3. El resto da solo
 *  hierro. Así el oro de misiones es ~5-15/día jugando fuerte,
 *  no la fuente principal de la economía. */
export function missionGoldReward(
  def: MissionDef, period: MissionPeriod, strength: number,
): number {
  const S = Math.max(1, strength);
  const scale = Math.pow(S, 0.3);
  if (period === "daily") {
    if (def.type === "jefe") return Math.round(3 * scale);
    if (def.type === "elite") return Math.round(2 * scale);
    return 0;
  }
  switch (def.type) {
    case "jefe": return Math.round(8 * scale);
    case "elite": return Math.round(5 * scale);
    case "enemigos": return Math.round(3 * scale);
    case "construir":
    case "mejorar": return Math.round(2 * scale);
    case "reclutar": return Math.max(2, Math.round(1.5 * scale));
    default: return 0;
  }
}

/** Recompensa de hierro según la fortaleza S: base x S^0,55
 *  (semanal x2,9). */
export function missionReward(
  def: MissionDef, period: MissionPeriod, strength: number,
): number {
  const S = Math.max(1, strength);
  const base = def.baseReward * Math.pow(S, MISSION_REWARD_GROWTH);
  return Math.max(1, Math.round(period === "weekly" ? base * MISSION_WEEKLY_REWARD_MULT : base));
}

/** ¿Es completable este tipo de misión en la partida actual?
 *  Solo los tipos completables entran en el repertorio del set. */
export function missionAvailable(s: GameState, type: MissionType): boolean {
  const hasRoom = (t: RoomType) =>
    s.cells.some((r) => r && !r.ruined && r.type === t);
  const roomsBuilt = s.cells.filter(Boolean).length;
  switch (type) {
    case "comida": return hasRoom("cocina") || hasRoom("granja");
    case "agua": return hasRoom("destileria");
    case "energia": return hasRoom("generador");
    case "minerales": return hasRoom("mina");
    case "oro_prod": return hasRoom("taller") || (hasRoom("forja") && hasRoom("mina"));
    case "enemigos": return s.orcs.length >= 4;
    case "elite":
      return enemyLevelChances(roomsBuilt, s.orcs.length, playerLevel(s)).p2 > 0;
    case "jefe":
      return enemyLevelChances(roomsBuilt, s.orcs.length, playerLevel(s)).p3 > 0;
    case "entrenar":
      return s.cells.some(
        (r) =>
          r && !r.ruined && isTrainingRoom(r.type) &&
          s.orcs.some((o) => !o.down && !o.medical && canTrain(o, r.type as "entrenamiento" | "biblioteca", r.level)),
      );
    case "reclutar":
      return hasRoom("radio") && (missionCaps(s).peakOrcHeadroom ?? 0) >= 1 &&
        missionCaps(s).capHeadroom >= 1;
    case "construir":
      return missionCaps(s).emptyCells >= 1 &&
        (missionCaps(s).peakRoomHeadroom ?? 0) >= 1 &&
        playerLevel(s) >= digRequiredLevel(s);
    case "mejorar":
      return missionCaps(s).possibleUpgrades >= 1 &&
        (missionCaps(s).peakLevelHeadroom ?? 0) >= 1;
    case "equipar":
      return (missionCaps(s).unequippedUniqueItems ?? 0) >= 1;
    case "curar":
      return hasRoom("enfermeria");
    default:
      return true; // oro_ganado, vendido: siempre
  }
}

function metricValue(s: GameState, type: MissionType): number {
  switch (type) {
    case "comida": return s.counters.produced.comida;
    case "agua": return s.counters.produced.agua;
    case "energia": return s.counters.produced.energia;
    case "minerales": return s.counters.produced.minerales ?? 0;
    case "oro_prod": return s.counters.produced.hierro ?? 0;
    case "oro_ganado": return s.counters.goldEarned ?? 0;
    case "vendido": return s.counters.soldUnits;
    case "enemigos": return s.counters.incidentsWon;
    case "elite": return s.counters.elitesWon ?? 0;
    case "jefe": return s.counters.bossesWon ?? 0;
    case "entrenar": return s.counters.trained ?? 0;
    // v0.206: picos/únicos, no acciones repetibles.
    case "reclutar": return s.peakOrcs ?? s.orcs.length;
    case "construir": return s.peakRooms ?? s.cells.filter(Boolean).length;
    case "mejorar":
      return s.peakRoomLevelSum ??
        s.cells.reduce((a, r) => a + (r?.level ?? 0), 0);
    case "equipar": return (s.equippedItemIds ?? []).length;
    case "curar": return s.counters.healed ?? 0;
  }
}

export interface MissionEntry {
  id: string;
  baseline: number;
  claimed: boolean;
  /** Tipo, meta y recompensa fijados al crear la entrada.
   *  Ausentes en entradas del sistema anterior (ver
   *  LEGACY_MISSIONS): conservan su meta/recompensa originales. */
  type?: MissionType;
  target?: number;
  reward?: number;
  /** Oro extra fijado al crear la entrada (solo misiones
   *  difíciles; ausente en entradas anteriores = 0). */
  goldReward?: number;
}
export interface MissionsState {
  dayKey: string;
  weekKey: string;
  daily: MissionEntry[];
  weekly: MissionEntry[];
}

/** Misiones del sistema anterior (hasta 2026-12-21): las que ya
 *  estén en curso conservan meta y recompensa exactas y su
 *  progreso; no se pierden ni se duplican al migrar. */
export const LEGACY_MISSIONS: Record<
  string, { type: MissionType; target: number; reward: number }
> = {
  d_comida: { type: "comida", target: 60, reward: 36 },
  d_agua: { type: "agua", target: 60, reward: 36 },
  d_vender: { type: "vendido", target: 20, reward: 30 },
  d_incidente: { type: "enemigos", target: 1, reward: 60 },
  d_construir: { type: "construir", target: 1, reward: 48 },
  d_mejorar: { type: "mejorar", target: 1, reward: 48 },
  d_minerales: { type: "minerales", target: 30, reward: 54 },
  d_oro: { type: "oro_prod", target: 40, reward: 42 },
  d_equipar: { type: "equipar", target: 1, reward: 36 },
  d_reclutar: { type: "reclutar", target: 1, reward: 60 },
  w_comida: { type: "comida", target: 600, reward: 245 },
  w_agua: { type: "agua", target: 600, reward: 245 },
  w_vender: { type: "vendido", target: 200, reward: 210 },
  w_incidentes: { type: "enemigos", target: 5, reward: 350 },
  w_construir: { type: "construir", target: 3, reward: 280 },
  w_mejorar: { type: "mejorar", target: 3, reward: 280 },
  w_minerales: { type: "minerales", target: 300, reward: 315 },
  w_oro: { type: "oro_prod", target: 400, reward: 280 },
  w_equipar: { type: "equipar", target: 3, reward: 210 },
  w_reclutar: { type: "reclutar", target: 2, reward: 350 },
};

function entryType(entry: MissionEntry): MissionType | null {
  return entry.type ?? LEGACY_MISSIONS[entry.id]?.type ?? null;
}
function entryTarget(entry: MissionEntry): number {
  return entry.target ?? LEGACY_MISSIONS[entry.id]?.target ?? 1;
}
function entryReward(entry: MissionEntry): number {
  return entry.reward ?? LEGACY_MISSIONS[entry.id]?.reward ?? 0;
}

/** Clave del día UTC (YYYY-MM-DD). */
export function utcDayKey(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}
/** Clave de la semana: fecha UTC del lunes (00:00 UTC). */
export function utcWeekKey(now: number): string {
  const d = new Date(now);
  const monday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
    - ((d.getUTCDay() + 6) % 7) * 86_400_000;
  return new Date(monday).toISOString().slice(0, 10);
}
export function nextDailyReset(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}
export function nextWeeklyReset(now: number): number {
  return Date.parse(`${utcWeekKey(now)}T00:00:00Z`) + 7 * 86_400_000;
}

/** Selección determinista del periodo entre los tipos
 *  completables: mismas misiones todo el día/semana, distintas
 *  al siguiente, y nunca dos del mismo tipo en el set. */
function pickMissionTypes(
  available: MissionType[], key: string, count: number,
): MissionType[] {
  let seed = 2166136261;
  for (let i = 0; i < key.length; i++) {
    seed ^= key.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const rand = () => {
    seed = Math.imul(seed ^ (seed >>> 15), 2246822519);
    seed ^= seed >>> 13;
    return (seed >>> 0) / 4294967296;
  };
  const copy = [...available];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy.slice(0, count);
}

function makeEntry(
  s: GameState, period: MissionPeriod, type: MissionType,
  strength: number, caps: MissionCaps,
): MissionEntry {
  const def = missionDef(type);
  return {
    id: `${period === "daily" ? "d" : "w"}_${type}`,
    type,
    baseline: metricValue(s, type),
    claimed: false,
    target: missionTarget(def, period, strength, caps),
    reward: missionReward(def, period, strength),
    goldReward: missionGoldReward(def, period, strength),
  };
}

function freshEntries(
  s: GameState, period: MissionPeriod, key: string, count: number,
): MissionEntry[] {
  const available = MISSION_POOL
    .map((d) => d.type)
    .filter((type) => missionAvailable(s, type));
  const strength = missionStrength(s);
  const caps = missionCaps(s);
  return pickMissionTypes(available, `${period}:${key}`, count).map((type) =>
    makeEntry(s, period, type, strength, caps),
  );
}

/** Completa el set hasta 5 diarias / 7 semanales con tipos no
 *  repetidos y completables. Es la migración del sistema
 *  anterior (4/3 -> 5/7 sin perder las en curso) y también
 *  cubre el caso de desbloquear tipos a mitad de periodo si el
 *  set quedó corto por falta de tipos completables. */
function topUpMissions(s: GameState, period: MissionPeriod, key: string) {
  const m = s.missions!;
  const wanted = period === "daily" ? MISSION_DAILY_COUNT : MISSION_WEEKLY_COUNT;
  const entries = m[period];
  if (entries.length >= wanted) return;
  const present = new Set(
    entries.map(entryType).filter((t): t is MissionType => t !== null),
  );
  const available = MISSION_POOL
    .map((d) => d.type)
    .filter((type) => !present.has(type) && missionAvailable(s, type));
  if (!available.length) return;
  const strength = missionStrength(s);
  const caps = missionCaps(s);
  for (const type of pickMissionTypes(available, `${period}:${key}:topup`, wanted - entries.length)) {
    entries.push(makeEntry(s, period, type, strength, caps));
  }
}

/** Clave del libro de reclamadas: periodo + clave del
 *  periodo + tipo (el tipo es único dentro del set). */
function missionClaimKey(
  period: MissionPeriod, periodKey: string, type: MissionType,
): string {
  return `${period}:${periodKey}:${type}`;
}

/** Sanea las entradas YA guardadas de un periodo (defensa
 *  secundaria ante partidas editadas o corruptas): máximo
 *  5 diarias / 7 semanales, tipos e ids únicos (si un tipo
 *  viene duplicado se queda la entrada reclamada, nunca una
 *  segunda oportunidad de cobrar), baseline finito y
 *  target/reward/goldReward acotados a lo que las fórmulas
 *  del juego pueden generar (fortaleza techo 60, muy por
 *  encima de la partida avanzada S≈20, o el valor legacy).
 *  Lo reclamado se anota en el libro missionsClaimedKeys y
 *  lo que el libro ya tenga se marca claimed: no repetible
 *  aunque la entrada vuelva con claimed=false. */
function sanitizeMissionEntries(
  s: GameState, period: MissionPeriod, periodKey: string,
) {
  const m = s.missions!;
  const wanted = period === "daily" ? MISSION_DAILY_COUNT : MISSION_WEEKLY_COUNT;
  const raw = Array.isArray(m[period]) ? m[period] : [];
  const ledger = new Set(
    (Array.isArray(s.missionsClaimedKeys) ? s.missionsClaimedKeys : [])
      .filter((k) => typeof k === "string" && k.length <= 64),
  );
  const byType = new Map<MissionType, MissionEntry>();
  const seenIds = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const type = entryType(entry);
    if (!type || !MISSION_POOL.some((d) => d.type === type)) continue;
    if (typeof entry.id !== "string" || !entry.id || entry.id.length > 64)
      continue;
    const def = missionDef(type);
    const legacy = LEGACY_MISSIONS[entry.id];
    const strength = missionStrength(s);
    // Ronda 11: los topes salen de la fortaleza máxima que la
    // partida ha tenido (nivel suelo + picos de orcos/salas),
    // no de una fortaleza techo 60 inalcanzable. Una entrada
    // legítima se creó con fortaleza <= esa, así que su
    // meta/recompensa/oro caben; inflar goldReward o reward
    // en el save se recorta a lo que la fórmula da aquí.
    const strengthCap = missionStrengthFor(
      Math.max(playerLevel(s), s.levelFloor ?? 1),
      Math.max(s.orcs.length, s.peakOrcs ?? 0),
      Math.max(s.cells.filter(Boolean).length, s.peakRooms ?? 0));
    const capTarget = Math.max(
      legacy?.target ?? 0, missionTarget(def, period, strengthCap));
    const capReward = Math.max(
      legacy?.reward ?? 0, missionReward(def, period, strengthCap));
    const capGold = missionGoldReward(def, period, strengthCap);
    // Meta mínima: bajarla a 1 en el save no completa la
    // misión. Tipos con meta acotada por cupo real
    // (reclutar/construir/mejorar/equipar) pueden valer 1
    // legítimamente; el resto nunca baja de su meta con S=1.
    const minTarget = ["reclutar", "construir", "mejorar", "equipar"]
      .includes(type)
      ? 1
      : Math.min(capTarget, missionTarget(def, period, 1));
    const clampNum = (
      v: unknown, fallback: number, lo: number, hi: number,
    ) => Number.isFinite(v)
      ? Math.min(hi, Math.max(lo, Math.round(v as number)))
      : fallback;
    const clean: MissionEntry = {
      id: entry.id,
      type,
      baseline: Number.isFinite(entry.baseline) && entry.baseline >= 0
        ? entry.baseline
        : metricValue(s, type),
      claimed: entry.claimed === true ||
        ledger.has(missionClaimKey(period, periodKey, type)),
      target: clampNum(entry.target,
        legacy?.target ?? missionTarget(def, period, strength),
        minTarget, Math.max(capTarget, minTarget)),
      reward: clampNum(entry.reward,
        legacy?.reward ?? missionReward(def, period, strength),
        0, capReward),
      goldReward: clampNum(entry.goldReward, 0, 0, capGold),
    };
    const prev = byType.get(type);
    if (prev) {
      // Duplicado del mismo tipo: manda la reclamada (y su
      // id); si ninguna lo está, se queda la primera.
      if (clean.claimed && !prev.claimed) {
        seenIds.delete(prev.id);
        if (!seenIds.has(clean.id)) {
          byType.set(type, clean);
          seenIds.add(clean.id);
        } else {
          prev.claimed = true;
        }
      }
      continue;
    }
    if (seenIds.has(clean.id)) continue;
    byType.set(type, clean);
    seenIds.add(clean.id);
  }
  let entries = [...byType.values()];
  if (entries.length > wanted) {
    // Al recortar a 5/7 se conservan primero las reclamadas:
    // expulsar una reclamada no debe abrir hueco a cobrarla
    // de nuevo vía topUp (el libro también lo impide).
    entries = [
      ...entries.filter((e) => e.claimed),
      ...entries.filter((e) => !e.claimed),
    ].slice(0, wanted);
  }
  m[period] = entries;
  for (const entry of entries) {
    if (entry.claimed && entry.type)
      ledger.add(missionClaimKey(period, periodKey, entry.type));
  }
  s.missionsClaimedKeys = [...ledger];
}

/** Poda el libro de reclamadas a los periodos vigentes o
 *  futuros (los pasados ya no tienen entradas que cobrar);
 *  nunca poda el periodo guardado, aunque el reloj retroceda. */
function pruneMissionClaimKeys(s: GameState) {
  const m = s.missions;
  if (!m || !Array.isArray(s.missionsClaimedKeys)) return;
  s.missionsClaimedKeys = [...new Set(s.missionsClaimedKeys)].filter((k) => {
    const [period, key] = k.split(":");
    if (period === "daily") return !!key && key >= m.dayKey;
    if (period === "weekly") return !!key && key >= m.weekKey;
    return false;
  });
}

/** Crea/renueva las misiones si cambió el día o la semana UTC
 *  (diarias 00:00 UTC, semanales lunes 00:00 UTC) y completa el
 *  set a 5/7 si viene del sistema anterior. */
export function ensureMissions(s: GameState, now: number): MissionsState {
  // Ronda 20: un periodo futuro renovaba misiones frescas
  // cobrables y repetibles. Tick/offline usan el *Sim con
  // su reloj simulado (la ausencia renueva al volver).
  return ensureMissionsSim(s, clampClockNow(now));
}
function ensureMissionsSim(s: GameState, now: number): MissionsState {
  ensureState(s);
  const dayKey = utcDayKey(now);
  const weekKey = utcWeekKey(now);
  if (!s.missions) {
    s.missions = {
      dayKey, weekKey,
      daily: freshEntries(s, "daily", dayKey, MISSION_DAILY_COUNT),
      weekly: freshEntries(s, "weekly", weekKey, MISSION_WEEKLY_COUNT),
    };
    sanitizeMissionEntries(s, "daily", dayKey);
    sanitizeMissionEntries(s, "weekly", weekKey);
    pruneMissionClaimKeys(s);
    return s.missions;
  }
  // Claves de periodo corruptas o futuras (reloj/partida
  // editados) se acotan a hoy sin renovar: renovar daría
  // misiones frescas cobrables y una clave futura dejaría
  // el set sin renovar nunca.
  const keyOk = (k: unknown, today: string) =>
    typeof k === "string" && /^\d{4}-\d{2}-\d{2}$/.test(k) && k <= today
      ? k : today;
  s.missions.dayKey = keyOk(s.missions.dayKey, dayKey);
  s.missions.weekKey = keyOk(s.missions.weekKey, weekKey);
  if (dayKey > s.missions.dayKey) {
    s.missions.dayKey = dayKey;
    s.missions.daily = freshEntries(s, "daily", dayKey, MISSION_DAILY_COUNT);
  }
  if (weekKey > s.missions.weekKey) {
    s.missions.weekKey = weekKey;
    s.missions.weekly = freshEntries(s, "weekly", weekKey, MISSION_WEEKLY_COUNT);
  }
  sanitizeMissionEntries(s, "daily", s.missions.dayKey);
  sanitizeMissionEntries(s, "weekly", s.missions.weekKey);
  pruneMissionClaimKeys(s);
  topUpMissions(s, "daily", dayKey);
  topUpMissions(s, "weekly", weekKey);
  return s.missions;
}

export interface ActiveMission {
  id: string;
  def: MissionDef;
  type: MissionType;
  cur: number;
  target: number;
  /** Recompensa en hierro. */
  reward: number;
  /** Oro extra (solo misiones difíciles). */
  goldReward: number;
  claimed: boolean;
  done: boolean;
}

export function activeMissions(
  s: GameState, period: MissionPeriod, now: number,
): ActiveMission[] {
  // Ronda 20: la consulta renueva el periodo (muta); un
  // periodo futuro no se materializa desde la UI directa.
  const m = ensureMissionsSim(s, clampClockNow(now));
  return m[period].flatMap((entry) => {
    const type = entryType(entry);
    if (!type) return [];
    const target = entryTarget(entry);
    const cur = Math.max(0, Math.floor(metricValue(s, type) - entry.baseline));
    return [{
      id: entry.id,
      def: missionDef(type),
      type,
      cur,
      target,
      reward: entryReward(entry),
      goldReward: entry.goldReward ?? 0,
      claimed: entry.claimed,
      done: cur >= target,
    }];
  });
}

/** Sala que debe existir (no arruinada) para cobrar una
 *  misión de este tipo (ronda 11): una entrada forjada o una
 *  sala demolida tras crearla no paga sin la sala requerida.
 *  No exige el resto de missionAvailable (cupos/headroom),
 *  que al completar la misión puede haber llegado a cero. */
export function missionRequiredRoomOk(
  s: GameState, type: MissionType,
): boolean {
  const hasRoom = (t: RoomType) =>
    s.cells.some((r) => r && !r.ruined && r.type === t);
  switch (type) {
    case "comida": return hasRoom("cocina") || hasRoom("granja");
    case "agua": return hasRoom("destileria");
    case "energia": return hasRoom("generador");
    case "minerales": return hasRoom("mina");
    case "oro_prod":
      return hasRoom("taller") || (hasRoom("forja") && hasRoom("mina"));
    case "entrenar":
      return s.cells.some((r) => r && !r.ruined &&
        isTrainingRoom(r.type));
    case "reclutar": return hasRoom("radio");
    case "curar": return hasRoom("enfermeria");
    case "vendido": return hasRoom("mercado");
    default: return true;
  }
}

export function claimMission(
  s: GameState, period: MissionPeriod, id: string, now: number,
): ActionResult {
  // Ronda 20: periodo futuro renovaba y pagaba repetido.
  now = clampClockNow(now);
  const m = ensureMissionsSim(s, now);
  const entry = m[period].find((e) => e.id === id);
  const type = entry ? entryType(entry) : null;
  if (!entry || !type) return { ok: false, msg: "Misión no encontrada." };
  // No repetible: claimed en la entrada O en el libro del
  // periodo (ensureMissions ya fusiona ambos; esto es la
  // segunda cerradura antes de pagar).
  const claimKey = missionClaimKey(
    period, period === "daily" ? m.dayKey : m.weekKey, type);
  if (entry.claimed || (s.missionsClaimedKeys ?? []).includes(claimKey)) {
    entry.claimed = true;
    return { ok: false, msg: "Ya reclamado." };
  }
  if (!missionRequiredRoomOk(s, type))
    return { ok: false, msg: "Necesitas la sala requerida de esta misión para cobrarla." };
  const target = entryTarget(entry);
  const reward = entryReward(entry);
  const cur = metricValue(s, type) - entry.baseline;
  if (cur < target) return { ok: false, msg: "Misión aún no cumplida." };
  entry.claimed = true;
  s.missionsClaimedKeys = [...new Set([
    ...(s.missionsClaimedKeys ?? []), claimKey,
  ])];
  const gold = entry.goldReward ?? 0;
  addIron(s, reward, `Misión cumplida: ${formatMissionText(missionDef(type), period, target)}`, now);
  if (gold > 0) addGold(s, gold, "earned", "mission", `${period}:${type}`, now);
  addGeneratedIron(s, reward);
  logEvent(
    s,
    `Misión cumplida: ${formatMissionText(missionDef(type), period, target)} (+${reward} hierro${gold > 0 ? ` y +${gold} de oro` : ""}).`,
  );
  return {
    ok: true,
    msg: gold > 0
      ? `+${reward} de hierro y +${gold} de oro por la misión.`
      : `+${reward} de hierro por la misión.`,
  };
}

/** Misiones diarias+semanales listas para reclamar. */
export function claimableMissions(s: GameState, now: number): number {
  now = clampClockNow(now);
  return (["daily", "weekly"] as const).reduce(
    (acc, period) =>
      acc + activeMissions(s, period, now).filter((m) => m.done && !m.claimed).length,
    0,
  );
}

/** Hierro/oro reclamables AHORA de misiones y objetivos
 *  cumplidos sin reclamar (ronda 16): lo mismo que
 *  pagarían claimMission/claimObjective a un clic —
 *  cumplida, sin reclamar (ni en el libro del periodo),
 *  periodo vigente (ensureMissions renueva y lo vencido
 *  deja de contar), sala requerida en pie y recompensas
 *  ya recortadas por sanitizeMissionEntries. El salvamento
 *  de emergencia lo suma a la riqueza: tenerlo reclamable
 *  no es estar en la ruina. */
export function claimableQuestRewards(
  s: GameState, now: number,
): { hierro: number; oro: number } {
  now = clampClockNow(now);
  ensureState(s);
  let hierro = 0;
  let oro = 0;
  const claimed = new Set(
    Array.isArray(s.objectivesClaimed) ? s.objectivesClaimed : [],
  );
  for (const obj of OBJECTIVES) {
    if (claimed.has(obj.id) || !objectiveRequiredRoomOk(s, obj.id))
      continue;
    const p = obj.progress(s);
    if (p.cur >= p.target) {
      hierro += obj.reward;
      oro += objectiveGoldReward(obj);
    }
  }
  for (const period of ["daily", "weekly"] as const) {
    for (const m of activeMissions(s, period, now)) {
      if (!m.done || m.claimed || !missionRequiredRoomOk(s, m.type))
        continue;
      hierro += Math.max(0, m.reward);
      oro += Math.max(0, m.goldReward);
    }
  }
  return { hierro, oro };
}

// ------------------------------------------------- simulación de misiones
// Arquetipos de producción normal para /docs y constants.json:
// cuánto tardaría un jugador de nivel 1, 10 y 26 en completar
// cada tipo de misión y el set completo (las misiones del set
// avanzan EN PARALELO, así que el set tarda lo que su misión más
// lenta; la producción offline cuenta como equivalente activo:
// 3 h al 50% = 1,5 h). Tasas por hora de juego activo con la
// partida típica de ese nivel (salas/orcos/stats normales, sin
// optimizar al extremo ni gastar reservas acumuladas).

export interface MissionArchetype {
  level: number;
  orcs: number;
  rooms: number;
  caps: MissionCaps;
  /** Tipos completables en ese arquetipo. */
  available: MissionType[];
  /** Ritmo normal por hora activa de cada tipo. */
  ratesPerHour: Partial<Record<MissionType, number>>;
  /** Descripción del arquetipo (ES/EN) para /docs. */
  desc: { es: string; en: string };
}

const ALL_MISSION_TYPES = MISSION_POOL.map((d) => d.type);

export const MISSION_ARCHETYPES: MissionArchetype[] = [
  {
    level: 1, orcs: 6, rooms: 4,
    caps: { emptyCells: 17, possibleUpgrades: 16, capHeadroom: 2, storageTotal: 750, peakOrcHeadroom: 2, peakRoomHeadroom: 17, peakLevelHeadroom: 16, unequippedUniqueItems: 2 },
    available: ["comida", "agua", "energia", "oro_ganado", "vendido", "enemigos", "construir", "mejorar", "equipar"],
    ratesPerHour: {
      comida: 127, agua: 127, energia: 122, oro_ganado: 420, vendido: 90,
      enemigos: 10, construir: 4, mejorar: 4, equipar: 4,
    },
    desc: {
      es: "Inicio: cocina, destilería, generador y dormitorio nv1, 6 orcos. Comida/agua ~2,1/min, energía ~2,0/min (v0.206), botín ~35 de hierro por enemigo cada ~5,5 min.",
      en: "Start: lv1 kitchen, distillery, generator and dormitory, 6 orcs. Food/water ~2.1/min, energy ~2.0/min (v0.206), ~35 iron loot per enemy every ~5.5 min.",
    },
  },
  {
    level: 10, orcs: 24, rooms: 12,
    caps: { emptyCells: 9, possibleUpgrades: 24, capHeadroom: 4, storageTotal: 1350, peakOrcHeadroom: 4, peakRoomHeadroom: 9, peakLevelHeadroom: 24, unequippedUniqueItems: 3 },
    available: ALL_MISSION_TYPES,
    ratesPerHour: {
      comida: 558, agua: 540, energia: 720, minerales: 480, oro_prod: 380,
      oro_ganado: 1900, vendido: 600, enemigos: 10, elite: 5.4, jefe: 0.92,
      entrenar: 4.3, reclutar: 6, construir: 2, mejorar: 2, equipar: 2,
      curar: 858,
    },
    desc: {
      es: "Media: 12 salas nv2-3, 24 orcos. Comida ~9,3/min, hierro de taller/forja ~6,3/min y botín medio ~115 por enemigo (v0.206: producir importa, el botín ya no domina).",
      en: "Mid game: 12 rooms lv2-3, 24 orcs. Food ~9.3/min, workshop/forge iron ~6.3/min and ~115 average loot per enemy (v0.206: production matters, loot no longer dominates).",
    },
  },
  {
    level: 26, orcs: 61, rooms: 19,
    caps: { emptyCells: 2, possibleUpgrades: 20, capHeadroom: 3, storageTotal: 2750, peakOrcHeadroom: 3, peakRoomHeadroom: 2, peakLevelHeadroom: 20, unequippedUniqueItems: 3 },
    available: ALL_MISSION_TYPES,
    ratesPerHour: {
      comida: 1800, agua: 1800, energia: 2160, minerales: 1190, oro_prod: 1310,
      oro_ganado: 5600, vendido: 1800, enemigos: 10, elite: 6.3, jefe: 1.8,
      entrenar: 5.1, reclutar: 10, construir: 1, mejorar: 1, equipar: 1,
      curar: 1300,
    },
    desc: {
      es: "Avanzada: 19 salas nv3-5, 61 orcos. Comida/agua ~30/min, hierro de forja/taller ~22/min y botín medio ~150 por enemigo (v0.206; antes ~730 y el 95% del ingreso).",
      en: "Late game: 19 rooms lv3-5, 61 orcs. Food/water ~30/min, forge/workshop iron ~22/min and ~150 average loot per enemy (v0.206; was ~730 and 95% of income).",
    },
  },
];

export interface MissionSimulationRow {
  level: number;
  orcs: number;
  rooms: number;
  strength: number;
  /** Meta y horas estimadas por tipo (solo tipos completables). */
  daily: Partial<Record<MissionType, { target: number; hours: number }>>;
  weekly: Partial<Record<MissionType, { target: number; hours: number }>>;
  /** Horas equivalentes del set completo (misión más lenta,
   *  porque todas avanzan en paralelo). */
  dailySetHours: number;
  weeklySetHours: number;
  /** Hierro/día esperado si se completa todo (diarias +
   *  semanales/7), con la recompensa media del repertorio. */
  expectedGoldPerDay: number;
  /** Oro/día esperado (solo misiones difíciles del repertorio). */
  expectedRealGoldPerDay: number;
}

export function missionSimulation(): MissionSimulationRow[] {
  return MISSION_ARCHETYPES.map((a) => {
    const strength = missionStrengthFor(a.level, a.orcs, a.rooms);
    const build = (period: MissionPeriod) => {
      const out: MissionSimulationRow["daily"] = {};
      for (const type of a.available) {
        const target = missionTarget(missionDef(type), period, strength, a.caps);
        const rate = a.ratesPerHour[type] ?? 1;
        out[type] = { target, hours: target / rate };
      }
      return out;
    };
    const daily = build("daily");
    const weekly = build("weekly");
    const setHours = (set: MissionSimulationRow["daily"]) =>
      Math.max(...Object.values(set).map((v) => v?.hours ?? 0));
    const avgReward = (period: MissionPeriod) =>
      a.available.reduce(
        (acc, type) => acc + missionReward(missionDef(type), period, strength),
        0,
      ) / a.available.length;
    return {
      level: a.level,
      orcs: a.orcs,
      rooms: a.rooms,
      strength,
      daily,
      weekly,
      dailySetHours: setHours(daily),
      weeklySetHours: setHours(weekly),
      expectedGoldPerDay:
        avgReward("daily") * MISSION_DAILY_COUNT + avgReward("weekly") * MISSION_WEEKLY_COUNT / 7,
      expectedRealGoldPerDay:
        (a.available.reduce(
          (acc, type) => acc + missionGoldReward(missionDef(type), "daily", strength), 0,
        ) / a.available.length) * MISSION_DAILY_COUNT +
        (a.available.reduce(
          (acc, type) => acc + missionGoldReward(missionDef(type), "weekly", strength), 0,
        ) / a.available.length) * MISSION_WEEKLY_COUNT / 7,
    };
  });
}

/** Botín extra por SUE de los atacantes (v0.301, auditoría
 *  run-4): +1 de hierro por punto, tope 25 por enemigo. Antes
 *  +2 sin tope sobre la suma de todos los atacantes (+56 o
 *  más por kill con tribu grande) y la simulación de ingresos
 *  no lo contaba. */
export function luckLootBonus(luck: number): number {
  return Math.min(25, Math.max(0, Math.round(luck)));
}

// v0.288 (auditoría run-3): límites económicos explícitos.
export const TREASURY_GOLD_RATE_PER_MIN = 0.000005;
export const TREASURY_GOLD_DAILY_CAP = 1;
export function treasuryIronDailyCap(level: number): number {
  return 20 + 10 * Math.max(0, Math.min(5, level));
}
export const PATROL_LOOT_CHANCE = 0.02;
export const PATROL_LOOT_MIN = 10;
export const PATROL_LOOT_MAX = 30;
export const PATROL_DAILY_LOOT_CAP = 200;
/** Patrulla con CAR (v0.581): antes el CAR del vigía no
 *  cambiaba nada. Ahora, con CAR 5 en nv1 todo queda como
 *  estaba (2% por sala revisada, 10-30 de hierro, ronda cada
 *  3-5 min); más CAR y más nivel de estación suben la
 *  probabilidad de hallazgo, el hierro por hallazgo (+1 por
 *  punto de CAR) y la frecuencia de las rondas. */
export function patrolLootChanceFor(orc: Orc, level: number): number {
  const car = Math.max(0, effectiveStat(orc, "CAR"));
  const lv = Math.max(1, Math.min(5, level));
  return PATROL_LOOT_CHANCE * (0.5 + 0.1 * car) * (1 + 0.1 * (lv - 1));
}
export function patrolLootFor(
  orc: Orc, rand: () => number = Math.random,
): number {
  const car = Math.max(0, Math.round(effectiveStat(orc, "CAR")));
  return PATROL_LOOT_MIN + car +
    Math.floor(rand() * (PATROL_LOOT_MAX - PATROL_LOOT_MIN + 1));
}
/** Espera entre rondas: CAR 5 = 3-5 min como antes; CAR 10
 *  patrulla ~30% más seguido y CAR 0 ~40% menos. */
export function patrolNextDelayMs(
  orc: Orc, rand: () => number = Math.random,
): number {
  const car = Math.max(0, effectiveStat(orc, "CAR"));
  return Math.round(((180 + rand() * 120) / (0.7 + 0.06 * car)) * 1000);
}
export function prisonCaptureChance(level: number, police = 0): number {
  // v0.571: cada policía presente +8% de captura (máx. 2).
  return level > 0
    ? 0.10 + 0.03 * Math.min(5, level) + 0.08 * Math.min(2, Math.max(0, police))
    : 0;
}
export function prisonerCapacity(level: number): number {
  return 2 * Math.max(0, Math.min(5, level));
}
// Cap diario de prisión (v0.311, run-5 medio): era un grifo
// de ~117 hierro/h sin tope. Capturas y ventas por día UTC.
export const PRISON_CAPTURE_DAILY_CAP = 6;
export const PRISON_SELL_DAILY_CAP = 4;
export function prisonerDayReset(s: GameState, now: number) {
  // Ronda 20: día futuro reseteaba capturas/ventas del día
  // y el cupo real quedaba a cero al volver al día real.
  prisonerDayResetSim(s, clampClockNow(now));
}
function prisonerDayResetSim(s: GameState, now: number) {
  const day = new Date(now).toISOString().slice(0, 10);
  // Ronda 11: solo un día pasado válido resetea los cupos.
  if (isDayKey(s.prisonerDay) && day > s.prisonerDay) {
    s.prisonerDay = day;
    s.prisonersCapturedToday = 0;
    s.prisonersSoldToday = 0;
  } else if (s.prisonerDay !== day) {
    s.prisonerDay = day;
  }
}
export function prisonerSellPrice(level: number, police = 0): number {
  // v0.301: la prisión rendía ~22% menos que su coste de
  // oportunidad; vender sube a 80+20/nivel.
  // v0.571: cada policía presente encarece la venta +15%.
  const base = level > 0 ? 80 + 20 * Math.min(5, level) : 40;
  return Math.round(base * (1 + 0.15 * Math.min(2, Math.max(0, police))));
}
export const EXPEDITION_MAX_SIMULTANEOUS = 2;
export const EXPEDITION_FOOD_PER_ORC: Record<number, number> = { 1: 20, 2: 50, 3: 120 };
export const EXPEDITION_POWER_MULT_CAP = 1.5;
// v0.301 (auditoría run-4, alto economía): armería+lab
// producían ~73,6 de oro/día nominal comerciable frente a
// 12/día de la Fundición. Topes a la mitad e insumos del
// laboratorio acordes al valor de la poción: ~37/día nominal
// entre ambas, con coste real de hierro/minerales/comida y
// el cupo de venta de comercio (15/día) por encima.
export const ARMORY_DAILY_CAP = 3;
export const LAB_DAILY_CAP = 4;
export const LAB_INPUT = { minerales: 30, comida: 40 } as const;
export const TEMPLE_BLESSING_COOLDOWN_MS = 60 * 60_000;
/** Pool exacto de caja/cofre: +3 solo épico, +2 solo no común. */
export function surpriseGearPool(bonus: 2 | 3): ShopItem[] {
  return SHOP.filter((i) => i.kind === "equipo" &&
    i.rarity === (bonus === 3 ? "epico" : "poco_comun"));
}
function dailyCounter(s: GameState, dayField: "patrolDay"|"armoryDay"|"labDay", countField: "patrolLootToday"|"armoryCraftsToday"|"labPotionsToday", now: number): number {
  const day = new Date(now).toISOString().slice(0, 10);
  // v0.336 (bajo 138): el día nunca retrocede. Ronda 11: solo
  // un día pasado válido resetea el contador; omitir el día o
  // ponerlo en el futuro conserva el contador (materializado
  // en ensureState), no lo pone a cero.
  const stored = s[dayField];
  if (isDayKey(stored) && day > stored) {
    s[dayField] = day; s[countField] = 0;
  } else if (stored !== day) {
    s[dayField] = day;
  }
  const count = s[countField];
  s[countField] = typeof count === "number" && Number.isFinite(count)
    ? Math.max(0, count) : 0;
  return s[countField];
}

/** Velocidad de fabricación de UN trabajador presente
 *  (v0.581): 1,0 exacto con habilidad 5, sano y descansado,
 *  así el tiempo base es el de 1 trabajador; cada trabajador
 *  presente suma lo suyo y mejor habilidad acelera más. */
export function craftWorkerFactor(orc: Orc, stat: Stat): number {
  return ((0.5 + 0.05 * effectiveStat(orc, stat)) / 0.75) *
    efficiencyFactor(orc) * healthFactor(orc) * fatigueFactor(orc) *
    sleepFactor(orc);
}
/** Velocidad total de una sala de fabricación ahora: suma de
 *  los trabajadores ya presentes y sin break (0 sin personal:
 *  el avance se pausa, no se pierde).
 *  Ronda 14 (MEDIA): también 0 si la celda no está operativa
 *  (sin energía o bajo ataque, cellOperative): armería y
 *  laboratorio fabricaban igual a oscuras o peleando, y el
 *  override offline capturaba esa velocidad al salir. Como
 *  la captura offline pasa por aquí (armorySpeedInfo /
 *  labSpeedInfo a lastSeen), salir sin energía ya captura 0. */
export function craftSpeedFactor(
  s: GameState, cell: number, stat: Stat, now: number = Date.now(),
  opts?: OperativeOpts,
): { speed: number; workers: number } {
  const room = s.cells[cell];
  const present = room && !room.ruined
    ? productionWorkers(
        roomWorkers(s, cell).filter(
          (o) => orcArrived(o, now) && !orcOnBreak(o),
        ),
        room.type,
      )
    : [];
  if (present.length === 0 || !cellOperative(s, cell, now, opts)) {
    return { speed: 0, workers: present.length };
  }
  return {
    speed: present.reduce((acc, o) => acc + craftWorkerFactor(o, stat), 0),
    workers: present.length,
  };
}
/** Armería que fabrica ahora (v0.581): la de mayor nivel con
 *  personal presente; a igual nivel, la más rápida. Sin
 *  personal, speed 0 y el nivel de la mejor armería.
 *  Ronda 14: una armería operativa (speed > 0) manda sobre
 *  otra mayor sin energía o bajo ataque (speed 0). */
export function armorySpeedInfo(
  s: GameState, now: number = Date.now(), opts?: OperativeOpts,
): { cell: number; level: number; speed: number; workers: number } {
  let best = { cell: -1, level: roomLevelOf(s, "armeria"), speed: 0, workers: 0 };
  const operative = s.cells.some((r) => r?.type === "armeria" && !r.ruined)
    ? operativeCells(s, now, opts) : opts;
  s.cells.forEach((room, cell) => {
    if (!room || room.type !== "armeria" || room.ruined) return;
    const { speed, workers } = craftSpeedFactor(s, cell, "FUE", now, operative);
    if (workers === 0) return;
    if (best.workers === 0 ||
        (speed > 0 && best.speed <= 0) ||
        (speed > 0) === (best.speed > 0) &&
          (room.level > best.level ||
            (room.level === best.level && speed > best.speed))) {
      best = { cell, level: room.level, speed, workers };
    }
  });
  return best;
}
/** Estado de producción de un laboratorio (v0.581) para su
 *  panel: velocidad con el personal presente, avance y
 *  minutos estimados hasta la próxima poción (null sin
 *  personal: pausado). */
export function labSpeedInfo(
  s: GameState, cell: number, now: number = Date.now(),
  opts?: OperativeOpts,
): { speed: number; workers: number; baseMin: number;
     progressMin: number; etaMin: number | null } {
  const room = s.cells[cell];
  const baseMin = LAB_POTION_MIN[room?.level ?? 1] ?? 1440;
  const { speed, workers } = room?.type === "laboratorio" && !room.ruined
    ? craftSpeedFactor(s, cell, "INT", now, opts)
    : { speed: 0, workers: 0 };
  const progressMin = Math.max(0, Math.min(baseMin,
    s.labProgressByCell?.[String(cell)] ?? 0));
  return {
    speed, workers, baseMin, progressMin,
    etaMin: speed > 0 ? Math.max(0, (baseMin - progressMin) / speed) : null,
  };
}
/** Duración de fabricación legible: «~45 min», «~5,5 h», «~24 h». */
export function craftDurationText(minutes: number): string {
  if (!Number.isFinite(minutes)) return "—";
  if (minutes < 120) return `~${Math.max(1, Math.round(minutes))} min`;
  const hours = minutes / 60;
  const text = hours >= 10
    ? String(Math.round(hours))
    : hours.toFixed(1).replace(".", ",").replace(/,0$/, "");
  return `~${text} h`;
}

/** Armería: fabricación aleatoria según el nivel. Una pieza
 *  cada vez; al terminar sale equipo al azar de rareza común,
 *  no común o raro (mejores probabilidades con el nivel).
 *  Épico, legendario y mítico quedan para la tienda en oro,
 *  salvo en nv5: 1% épico y 0,1% legendario.
 *  Tiempo base (v0.581, orden del usuario): nv1 24 h y nv5
 *  6 h con 1 trabajador; cada trabajador presente acelera
 *  (craftWorkerFactor) y sin personal el avance se pausa. */
export const ARMORY_CRAFT_MIN: Record<number, number> = {
  1: 1440, 2: 1080, 3: 720, 4: 540, 5: 360,
};
export function armoryCraftCost(level: number): { hierro: number; minerales: number } {
  const discount = 1 - 0.08 * (Math.max(1, Math.min(5, level)) - 1);
  return {
    hierro: Math.ceil(220 * discount),
    minerales: Math.ceil(80 * discount),
  };
}
/** Probabilidades de rareza por nivel de armería (suman 100). */
export function armoryRarityChances(level: number): Record<Rarity, number> {
  const lv = Math.max(1, Math.min(5, level));
  const table: Record<number, Record<Rarity, number>> = {
    1: { comun: 70, poco_comun: 25, raro: 5, epico: 0, legendario: 0, mitico: 0 },
    2: { comun: 60, poco_comun: 32, raro: 8, epico: 0, legendario: 0, mitico: 0 },
    3: { comun: 50, poco_comun: 38, raro: 12, epico: 0, legendario: 0, mitico: 0 },
    4: { comun: 42, poco_comun: 40, raro: 18, epico: 0, legendario: 0, mitico: 0 },
    5: { comun: 35, poco_comun: 40, raro: 23.9, epico: 1, legendario: 0.1, mitico: 0 },
  };
  return table[lv]!;
}
export function rollArmoryRarity(level: number, rand: () => number = Math.random): Rarity {
  const chances = armoryRarityChances(level);
  let roll = rand() * 100;
  for (const rarity of ["legendario", "epico", "raro", "poco_comun", "comun"] as Rarity[]) {
    roll -= chances[rarity];
    if (roll < 0) return rarity;
  }
  return "comun";
}
export function armoryPool(rarity: Rarity): ShopItem[] {
  return SHOP.filter((i) => i.kind === "equipo" && i.rarity === rarity);
}
export function startArmoryCraft(
  s: GameState, now: number = Date.now(),
): ActionResult {
  // Ronda 20: now+1 día reseteaba el tope diario de piezas.
  now = clampClockNow(now);
  const info = armorySpeedInfo(s, now);
  if (!roomLevelOf(s, "armeria")) return { ok: false, msg: "Necesitas una armería." };
  if (info.workers === 0) return { ok: false, msg: "La armería necesita un orco trabajando para fabricar." };
  if (info.speed <= 0) return { ok: false, msg: "La armería no puede fabricar sin energía o bajo ataque: el avance queda en pausa." };
  if (dailyCounter(s, "armoryDay", "armoryCraftsToday", now) >= ARMORY_DAILY_CAP) {
    return { ok: false, msg: `La armería ya fabricó ${ARMORY_DAILY_CAP} piezas hoy.` };
  }
  if (s.armoryJob) {
    return { ok: false, msg: "La armería ya está fabricando una pieza." };
  }
  const cost = armoryCraftCost(info.level);
  if (s.resources.hierro < cost.hierro || s.resources.minerales < cost.minerales) {
    return { ok: false, msg: `Faltan recursos: ${cost.hierro} hierro y ${cost.minerales} minerales.` };
  }
  addIron(s, -cost.hierro, "Fabricación en la armería", now);
  s.resources.minerales -= cost.minerales;
  const baseMin = ARMORY_CRAFT_MIN[info.level] ?? 1440;
  const etaMin = baseMin / Math.max(0.01, info.speed);
  s.armoryCraftsToday = (s.armoryCraftsToday ?? 0) + 1;
  s.armoryIdleWarned = false;
  s.armoryJob = {
    startedAt: now, endsAt: now + etaMin * 60_000, level: info.level,
    progressMin: 0, baseMin,
  };
  logEvent(s, `La armería empieza a fabricar una pieza al azar (-${cost.hierro} hierro, -${cost.minerales} minerales). Base ${craftDurationText(baseMin)} con 1 trabajador; con tu personal, ${craftDurationText(etaMin)}.`);
  return { ok: true, msg: `Fabricando… listo en ${craftDurationText(etaMin)} con el personal actual.` };
}
/** Avanza la fabricación dtMin minutos con el personal
 *  presente y la entrega al completar el tiempo base
 *  (v0.581). Sin personal se pausa sin perder avance.
 *  Fabricaciones empezadas antes de v0.581 (sin progressMin)
 *  terminan a su endsAt como antes. speedOverride es la
 *  velocidad capturada al salir para el avance offline. */
export function resolveArmoryCraft(
  s: GameState, now: number, rand: () => number = Math.random,
  dtMin = 0, speedOverride?: number,
): boolean {
  // Ronda 11: sanear antes de entregar (legacy sin avance,
  // nivel forjado, empezada hoy sin pagar/contar o avance
  // imposible se descarta o se convierte, nunca entrega
  // instantánea por un endsAt en el pasado).
  sanitizeArmoryJob(s, now);
  const job = s.armoryJob;
  if (!job) return false;
  const speed = speedOverride ?? armorySpeedInfo(s, now).speed;
  {
    job.progressMin ??= 0;
    job.baseMin ??= ARMORY_CRAFT_MIN[job.level] ?? 1440;
    if (speed > 0 && dtMin > 0) {
      job.progressMin = Math.min(job.baseMin,
        job.progressMin + dtMin * speed);
    }
    if (job.progressMin < job.baseMin) {
      if (speed > 0) {
        job.endsAt = now +
          ((job.baseMin - job.progressMin) / speed) * 60_000;
      }
      return false;
    }
    if (speed <= 0) return false; // lista, esperando personal
  }
  s.armoryJob = null;
  const rarity = rollArmoryRarity(job.level, rand);
  const pool = armoryPool(rarity);
  const item = pool[Math.floor(rand() * pool.length)] ?? pool[0];
  if (!item) return false;
  s.inventory[item.id] = (s.inventory[item.id] ?? 0) + 1;
  recordRoomEvent(s, "armeria", "fabricado", now, null,
    s.cells.findIndex((r) => r?.type === "armeria"));
  // Aviso de ítem listo y sala libre (v0.384).
  const capLeft = dailyCounter(s, "armoryDay", "armoryCraftsToday", now) < ARMORY_DAILY_CAP;
  s.armoryIdleWarned = true;
  logEvent(s, `¡Ítem listo en la armería: ${item.name} (${RARITY_NAMES[rarity].toLowerCase()}) al inventario!${capLeft ? " La armería queda libre para fabricar otra pieza." : " Ya fabricó su tope de hoy."}`);
  return true;
}
/** ¿Armería libre para seguir trabajando? (v0.384): con
 *  orcos, sin fabricación en curso y sin llegar al tope. */
export function armoryIdle(s: GameState, now: number = Date.now()): boolean {
  // Ronda 20: la consulta muta el contador diario
  // (dailyCounter); un día futuro lo reseteaba y la
  // fabricación real siguiente saltaba el tope diario.
  return armoryIdleSim(s, clampClockNow(now));
}
function armoryIdleSim(s: GameState, now: number = Date.now()): boolean {
  if (s.armoryJob) return false;
  if (dailyCounter(s, "armoryDay", "armoryCraftsToday", now) >= ARMORY_DAILY_CAP)
    return false;
  // Ronda 14: libre solo si de verdad puede fabricar
  // (personal presente, energía y sin ataque).
  return armorySpeedInfo(s, now).speed > 0;
}
/** Aviso «armería libre» una vez por parada (v0.384).
 *  Ronda 21 (MEDIA-BAJA): sin clamp, un now futuro reseteaba
 *  el cupo diario vía dailyCounter (igual que armoryIdle en
 *  ronda 20, pero esta vía quedó fuera). Wrapper acotado;
 *  tick usa el *Sim con su reloj simulado. */
export function armoryIdleTick(s: GameState, now: number) {
  armoryIdleTickSim(s, clampClockNow(now));
}
function armoryIdleTickSim(s: GameState, now: number) {
  if (!armoryIdleSim(s, now)) {
    if (s.armoryJob) s.armoryIdleWarned = false;
    return;
  }
  if (s.armoryIdleWarned) return;
  s.armoryIdleWarned = true;
  const level = roomLevelOf(s, "armeria");
  const cost = armoryCraftCost(level);
  const lacking = s.resources.hierro < cost.hierro ||
    s.resources.minerales < cost.minerales;
  logEvent(s, lacking
    ? `La armería está libre para seguir trabajando, pero faltan recursos (${cost.hierro} hierro y ${cost.minerales} minerales).`
    : "La armería está libre para seguir trabajando: entra en su sala para fabricar otra pieza.");
}
/** Compatibilidad: la fabricación ya no elige receta (v0.268). */
export const ARMORY_RECIPES = [] as const;
export function craftInArmory(s: GameState, _itemId?: string): ActionResult {
  return startArmoryCraft(s);
}

/** Laboratorio: produce pociones de varios tipos y las
 *  guarda en el inventario. Necesita personal presente.
 *  Tiempo base (v0.581, orden del usuario): nv1 cada 24 h y
 *  nv5 cada 6 h con 1 trabajador; cada trabajador presente
 *  acelera (craftWorkerFactor) y sin personal el avance se
 *  pausa sin perderse. */
export const LAB_POTION_MIN: Record<number, number> = {
  1: 1440, 2: 1080, 3: 720, 4: 540, 5: 360,
};
/** Intervalos anteriores a v0.581, solo para convertir el
 *  avance de una poción ya en curso al nuevo tiempo base. */
const LEGACY_LAB_POTION_MIN: Record<number, number> = {
  1: 90, 2: 75, 3: 60, 4: 50, 5: 40,
};
/** Pociones que puede producir según el nivel (se desbloquean). */
export function labPotionPool(level: number): string[] {
  const pool = ["pocion_vigor", "pocion_alegria"];
  if (level >= 2) pool.push("pocion_produccion");
  if (level >= 3) pool.push("elixir_guardia", "pocion_salud");
  if (level >= 5) pool.push("pocion_mayor");
  return pool;
}
/** Aviso «laboratorio libre/parado» una vez por parada. */
function labIdleWarn(s: GameState, cell: number, msg: string) {
  s.labIdleWarnedByCell ??= {};
  if (s.labIdleWarnedByCell[String(cell)]) return;
  s.labIdleWarnedByCell[String(cell)] = true;
  logEvent(s, msg);
}
/** Por qué está parado un laboratorio con orcos (v0.384):
 *  "tope" diario, "recursos" insuficientes o null si produce. */
export function labIdleReason(
  s: GameState, cell: number, now: number = Date.now(),
): "tope" | "recursos" | null {
  // Ronda 20: dailyCounter muta; día futuro reseteaba el
  // tope diario de pociones igual que en armoryIdle.
  now = clampClockNow(now);
  const room = s.cells[cell];
  if (!room || room.type !== "laboratorio" || room.ruined) return null;
  const workers = roomWorkers(s, cell).filter(
    (o) => orcArrived(o, now) && !orcOnBreak(o),
  );
  if (workers.length === 0) return null;
  // Ronda 14: sin energía o bajo ataque no está «libre»,
  // está parado por la sala, no por tope ni recursos.
  if (!cellOperative(s, cell, now)) return null;
  if (dailyCounter(s, "labDay", "labPotionsToday", now) >= LAB_DAILY_CAP)
    return "tope";
  if (s.resources.minerales < LAB_INPUT.minerales ||
      s.resources.comida < LAB_INPUT.comida) return "recursos";
  return null;
}
export function resolveLabProduction(
  s: GameState, now: number, rand: () => number = Math.random,
  dtMin = 0, speedByCellOverride?: Record<string, number>,
): boolean {
  s.labNextAtByCell ??= {};
  s.labProgressByCell ??= {};
  let produced = false;
  // Ronda 14: contexto operativo una sola vez para todas
  // las celdas (el override offline ya se capturó operativo
  // al salir, vía labSpeedInfo a lastSeen).
  const operative = s.cells.some((r) => r?.type === "laboratorio" && !r.ruined)
    ? operativeCells(s, now) : undefined;
  for (let cell = 0; cell < s.cells.length; cell++) {
    const room = s.cells[cell];
    if (!room || room.type !== "laboratorio" || room.ruined) continue;
    const key = String(cell);
    const baseMin = LAB_POTION_MIN[room.level] ?? 1440;
    if (s.labProgressByCell[key] == null) {
      // Conversión v0.581 acotada en ronda 11: omitir
      // labProgressByCell conservando un labNextAt en el
      // pasado ya no deja la poción lista al instante ni se
      // puede repetir. Solo convierte un reloj legacy aún
      // dentro de su intervalo y como máximo al 95% del
      // tiempo base: siempre queda trabajo real por hacer,
      // con personal, insumos y cupo diario.
      const legacyNext = s.labNextAtByCell[key] ?? s.labNextAt;
      const legacyMin = LEGACY_LAB_POTION_MIN[room.level] ?? 90;
      const legacyValid = legacyNext != null &&
        Number.isFinite(legacyNext) &&
        legacyNext > now - legacyMin * 60_000 &&
        legacyNext <= now + legacyMin * 60_000;
      s.labProgressByCell[key] = legacyValid
        ? baseMin * Math.max(0, Math.min(0.95,
            1 - (legacyNext - now) / (legacyMin * 60_000)))
        : 0;
      // El reloj legacy se consume al convertir.
      delete s.labNextAtByCell[key];
      if (s.labNextAt === legacyNext) s.labNextAt = undefined;
    }
    const info = labSpeedInfo(s, cell, now, operative);
    const speed = speedByCellOverride?.[key] ?? info.speed;
    let progress = Math.max(0, s.labProgressByCell[key] ?? 0);
    if (speed > 0 && dtMin > 0) progress += dtMin * speed;
    let guard = 0;
    while (progress >= baseMin && guard++ < 8) {
      if (speed <= 0) break; // lista, esperando personal
      if (dailyCounter(s, "labDay", "labPotionsToday", now) >= LAB_DAILY_CAP) {
        labIdleWarn(s, cell, "El laboratorio ya produjo su tope de pociones de hoy y queda libre hasta mañana.");
        break;
      }
      if (s.resources.minerales < LAB_INPUT.minerales || s.resources.comida < LAB_INPUT.comida) {
        labIdleWarn(s, cell, `El laboratorio está libre para seguir produciendo, pero faltan recursos (${LAB_INPUT.minerales} minerales y ${LAB_INPUT.comida} comida).`);
        break;
      }
      s.resources.minerales -= LAB_INPUT.minerales;
      s.resources.comida -= LAB_INPUT.comida;
      const pool = labPotionPool(room.level);
      const itemId = pool[Math.floor(rand() * pool.length)] ?? pool[0]!;
      s.inventory[itemId] = (s.inventory[itemId] ?? 0) + 1;
      s.labPotionsToday = (s.labPotionsToday ?? 0) + 1;
      recordRoomEvent(s, "laboratorio", "pocion", now,
        roomWorkers(s, cell).find((o) => orcArrived(o, now) && !orcOnBreak(o)) ?? null,
        cell);
      const item = SHOP.find((i) => i.id === itemId);
      if (s.labIdleWarnedByCell) delete s.labIdleWarnedByCell[key];
      logEvent(s, `¡Poción lista en el laboratorio: ${item?.name ?? itemId} al inventario (-${LAB_INPUT.minerales} minerales, -${LAB_INPUT.comida} comida)! Queda libre para seguir produciendo.`);
      progress -= baseMin;
      produced = true;
    }
    // Lista pero bloqueada (tope, recursos o sin personal):
    // el avance se queda en el tope, no se pierde ni crece.
    s.labProgressByCell[key] = Math.min(progress, baseMin);
    if (speed > 0) {
      s.labNextAtByCell[key] = now +
        Math.max(0, (baseMin - s.labProgressByCell[key]) / speed) * 60_000;
    } else {
      delete s.labNextAtByCell[key];
    }
  }
  const nextValues = Object.values(s.labNextAtByCell);
  s.labNextAt = nextValues.length ? Math.min(...nextValues) : undefined;
  return produced;
}
/** Compatibilidad: ya no se elabora a mano (v0.268). Solo
 *  entrega si la poción ya completó su tiempo base. */
export function brewLabPotion(s: GameState, now: number = Date.now()): ActionResult {
  // Ronda 20: la entrega directa no resuelve con un día
  // futuro (tope diario de pociones); la producción en
  // tick/offline sigue en resolveLabProduction (sim).
  now = clampClockNow(now);
  if (!roomLevelOf(s, "laboratorio")) return { ok: false, msg: "Necesitas un laboratorio." };
  if (resolveLabProduction(s, now)) {
    return { ok: true, msg: "Poción producida y guardada en el inventario." };
  }
  const cell = s.cells.findIndex((r) => r?.type === "laboratorio" && !r.ruined);
  const info = cell >= 0 ? labSpeedInfo(s, cell, now) : null;
  return {
    ok: false,
    msg: info && info.etaMin != null
      ? `La poción estará lista en ${craftDurationText(info.etaMin)} con el personal actual.`
      : info && info.workers > 0
        ? "El laboratorio no puede producir sin energía o bajo ataque: el avance queda en pausa."
        : "El laboratorio necesita un orco trabajando para producir pociones.",
  };
}

/** Templo (v0.242): bendición por oro quemado en el Banco. */
export function templeBlessing(s: GameState, paidOnChain = 0, now: number = Date.now()): ActionResult {
  // Ronda 20 (BAJA): now+2 h saltaba el cooldown de 1 h.
  now = clampClockNow(now);
  if (!roomLevelOf(s, "templo")) return { ok: false, msg: "Necesitas un templo." };
  // Ronda 17 (BAJA): bendición solo con templo operativo
  // estricto; vacío en standby sin energía o bajo ataque no.
  if (!operativeRoomLevelStrict(s, "templo", now)) {
    return { ok: false, msg: "El templo no está operativo (sin energía o bajo ataque): no puede bendecir." };
  }
  if (now < (s.templeBlessingUntil ?? 0)) {
    return { ok: false, msg: "La bendición anterior aún hace efecto: espera una hora." };
  }
  const cost = 5;
  if (displayGold(s) < cost) return { ok: false, msg: `La bendición cuesta ${cost} de oro.` };
  burnGold(s, cost, "item", paidOnChain, undefined, "templeBlessing", undefined, now);
  s.templeBlessingUntil = now + TEMPLE_BLESSING_COOLDOWN_MS;
  // Padre presente (v0.571): bendición más fuerte, +4 por
  // nivel del templo sobre los +20 de siempre.
  const priest = roleStaffInfo(s, "templo", now);
  const happiness = priestBlessingHappiness(priest.level, priest.workers > 0);
  for (const o of s.orcs) if (!o.down) o.happiness = clamp(o.happiness + happiness, 0, 100);
  logEvent(s, `Bendición del templo: +${happiness} de felicidad para toda la tribu (-${cost} de oro).${priest.workers > 0 ? " El padre la hizo más fuerte." : ""}`);
  return { ok: true, msg: `Toda la tribu gana +${happiness} de felicidad.` };
}

/** Guardería y romance (v0.278): los orcos son mamíferos y el
 *  embarazo NO se puede predecir ni forzar. Rara vez dos orcos
 *  se coquetean (siguen en sus puestos), luego van juntos a un
 *  dormitorio un tiempo y al final hay una probabilidad baja
 *  de que ella quede embarazada; lo normal es que no pase
 *  nada y cada uno vuelva a su puesto. Si hay embarazo, la
 *  madre no trabaja hasta dar a luz y cuidar al bebé en la
 *  cuna hasta que tenga edad adecuada. El bebé hereda cada
 *  habilidad al azar: de la madre, del padre, de ambos o una
 *  propia distinta; nunca siempre las mismas. */
export const NURSERY_GROW_MIN: Record<number, number> = {
  1: 180, 2: 150, 3: 120, 4: 90, 5: 60,
};
/** Probabilidad de embarazo tras el tiempo en el dormitorio. */
export const PREGNANCY_CHANCE = 0.18;
/** Comida que consume un embarazo y la crianza. */
export const PREGNANCY_FOOD_COST = 100;

function romanceDelayMs(rand: () => number): number {
  // Próxima oportunidad: entre 3 y 9 horas al azar.
  return (3 + rand() * 6) * 60 * 60_000;
}

function romanceEligible(s: GameState, o: Orc, now: number): boolean {
  // El romance en curso no bloquea a sus propios participantes al avanzar.
  const romance = orcRomance(s, o.id);
  return (!orcBusyReason(s, o, now) || Boolean(romance)) &&
    o.health >= o.maxHealth * 0.5 && o.happiness >= 35;
}

function returnToPost(s: GameState, orc: Orc, now: number): void {
  const back = orc.returnRoom;
  orc.returnRoom = null;
  const backRoom = back !== null && back !== undefined ? s.cells[back] : null;
  if (back !== null && back !== undefined && backRoom && !backRoom.ruined &&
      backRoom.type !== "almacen" && backRoom.type !== "estar" &&
      backRoom.type !== "dormitorio" &&
      roomStaff(s, back).filter((o) => o.id !== orc.id).length < roomWorkerCap(backRoom.type) &&
      !roomRequirementMsg(backRoom.type, orc) &&
      !(backRoom.type === "fundicion" && !fundicionOrcCheck(orc).ok)) {
    orc.arrivesAt = now + travelMs(orc.room, back);
    orc.room = back;
  } else if (orc.room === null ||
      s.cells[orc.room]?.type === "dormitorio" ||
      s.cells[orc.room]?.type === "guarderia") {
    orc.room = null;
    orc.arrivesAt = null;
  }
}

/** Herencia al azar por habilidad (v0.278): cada stat sale de
 *  la madre, del padre, de la media de ambos o de una tirada
 *  propia; dos bebés de los mismos padres no salen iguales.
 *  Ronda 14 (BAJA): hereda las stats BASE de los padres, no
 *  las efectivas: el equipo puesto (+5 mítico) ya no se
 *  duplica en el bebé sin perder la pieza. */
export function inheritBabyStats(
  mother: Orc, father: Orc, rand: () => number = Math.random,
): Record<Stat, number> {
  const baseStat = (orc: Orc, stat: Stat): number => {
    const v = orc.stats?.[stat];
    return Number.isFinite(v) ? v : stat === "EFI" ? 0 : 1;
  };
  const stats = {} as Record<Stat, number>;
  for (const stat of STATS) {
    const m = baseStat(mother, stat);
    const f = baseStat(father, stat);
    const roll = rand();
    let value: number;
    if (roll < 0.32) value = m;
    else if (roll < 0.64) value = f;
    else if (roll < 0.86) value = Math.round((m + f) / 2);
    else value = stat === "EFI"
      ? Math.floor(rand() * 3)
      : 2 + Math.floor(rand() * 7);
    if (rand() < 0.18) value += rand() < 0.5 ? 1 : -1;
    stats[stat] = stat === "EFI"
      ? Math.max(0, Math.min(5, value))
      : Math.max(1, Math.min(10, value));
  }
  return stats;
}

/** Semántica guardería (ronda 18, BAJA): sin guardería
 *  operativa ESTRICTA (energía real y sin ataque) no hay
 *  embarazo nuevo —ni la probabilidad base del 18% ni el
 *  tiempo por nivel máximo construido—; el nivel que
 *  fija NURSERY_GROW_MIN es el de la guardería operativa
 *  más alta y la madre se queda en esa. Las niñeras solo
 *  acortan/mejoran si están presentes en una guardería
 *  operativa. Un bebé ya en curso no se pierde si la
 *  guardería deja de rendir: su reloj no se acelera ni
 *  se retrasa, pero no se une a la tribu hasta que haya
 *  guardería operativa otra vez (resolveNurseryBaby). */
function startPregnancy(
  s: GameState, mother: Orc, father: Orc, now: number,
  rand: () => number,
): boolean {
  const nursery = strictOperativeRoomLevel(s, "guarderia", now);
  if (nursery.level <= 0) return false;
  const cell = nursery.cell;
  const level = nursery.level;
  // Niñeras presentes (v0.571): gestación y crianza más
  // cortas (-15% con 1, -30% con 2) y bebé con mejores
  // habilidades (+1 en 2 por niñera). Ronda 18: solo las
  // de una guardería operativa estricta.
  const nannies = operativeStaffInfoStrict(s, "guarderia", now).workers;
  const totalMin = Math.round(
    (NURSERY_GROW_MIN[level] ?? 180) * nannyGrowFactor(nannies));
  const pregnantMin = Math.round(totalMin / 2);
  const bornAt = now + pregnantMin * 60_000;
  const readyAt = now + totalMin * 60_000;
  s.resources.comida = Math.max(0, s.resources.comida - PREGNANCY_FOOD_COST);
  s.nurseryBaby = {
    readyAt,
    bornAt,
    born: false,
    motherId: mother.id,
    parents: [mother.name, father.name],
    stats: applyNannyStatBonus(inheritBabyStats(mother, father, rand), nannies, rand),
    skin: rand() < 0.5 ? mother.skin : father.skin,
    hair: rand() < 0.5 ? mother.hair : father.hair,
  };
  s.nurseryReadyAt = now + 24 * 60 * 60_000;
  // La madre deja su puesto y se queda en la guardería: primero
  // embarazada sin trabajar y luego cuidando al bebé. Su puesto
  // anterior ya quedó guardado al ir al dormitorio.
  if (cell >= 0) {
    mother.arrivesAt = now + travelMs(mother.room, cell);
    mother.room = cell;
  }
  mother.onBreak = false;
  mother.breakUntil = null;
  mother.sleeping = false;
  mother.pregnantUntil = bornAt;
  mother.caringUntil = readyAt;
  recordRoomEvent(s, "guarderia", "embarazo", now, mother,
    cell >= 0 ? cell : undefined);
  logEvent(s, `¡${mother.name} está embarazada de ${father.name}! Deja su puesto y se queda en la guardería hasta dar a luz (~${pregnantMin} min) y cuidar al bebé.${nannies > 0 ? ` Las niñeras acortan la espera y el bebé nacerá con mejores habilidades.` : ""}`);
  return true;
}

/** Avanza el romance (v0.278). Con allowStart=false (offline)
 *  solo se resuelve un romance ya en curso; ninguno nuevo
 *  empieza mientras no estás. */
export function resolveRomance(
  s: GameState, now: number, rand: () => number = Math.random,
  allowStart = true,
): boolean {
  const romance = s.romance ?? null;
  if (romance) {
    const mother = s.orcs.find((o) => o.id === romance.motherId);
    const father = s.orcs.find((o) => o.id === romance.fatherId);
    if (!mother || !father || mother.down || father.down ||
        mother.medical || father.medical) {
      s.romance = null;
      s.nextRomanceAt = now + romanceDelayMs(rand);
      if (mother && !mother.down && !orcMothering(mother)) returnToPost(s, mother, now);
      if (father && !father.down) returnToPost(s, father, now);
      return true;
    }
    if (now < romance.stageEndsAt) return false;
    if (romance.stage === "flirting") {
      if (!romanceEligible(s, mother, now) || !romanceEligible(s, father, now)) {
        s.romance = null;
        s.nextRomanceAt = now + romanceDelayMs(rand);
        logEvent(s, `El coqueteo entre ${mother.name} y ${father.name} se enfrió.`);
        return true;
      }
      const bedrooms = s.cells
        .map((r, i) => ({ r, i }))
        .filter(({ r, i }) => r?.type === "dormitorio" && !r.ruined &&
          roomOrcs(s, i).filter((o) => o.id !== mother.id && o.id !== father.id)
            .length <= MAX_WORKERS - 2);
      const bedroom = bedrooms[Math.floor(rand() * bedrooms.length)];
      if (!bedroom) {
        s.romance = null;
        s.nextRomanceAt = now + romanceDelayMs(rand);
        logEvent(s, `${mother.name} y ${father.name} se coquetearon, pero no había dormitorio libre.`);
        return true;
      }
      for (const orc of [mother, father]) {
        if (orc.room !== bedroom.i) orc.returnRoom = orc.room;
        orc.arrivesAt = now + travelMs(orc.room, bedroom.i);
        orc.room = bedroom.i;
        orc.onBreak = false;
        orc.breakUntil = null;
        orc.sleeping = false;
      }
      romance.stage = "bedroom";
      romance.bedroomCell = bedroom.i;
      recordRoomEvent(s, "dormitorio", "encuentro", now, mother, bedroom.i);
      // Un tiempo juntos: 10-25 minutos al azar.
      romance.stageEndsAt = now + (10 + rand() * 15) * 60_000;
      logEvent(s, `${mother.name} y ${father.name} se van juntos al dormitorio…`);
      return true;
    }
    // Fin del tiempo en el dormitorio: casi siempre no pasa
    // nada; rara vez, embarazo.
    s.romance = null;
    s.nextRomanceAt = now + romanceDelayMs(rand);
    // Ronda 18: concebir exige guardería operativa
    // estricta; la probabilidad base y el bono de niñera
    // solo existen con ella rindiendo.
    const nursery = strictOperativeRoomLevel(s, "guarderia", now).level > 0;
    const d = derived(s, now);
    const canConceive = nursery && !s.nurseryBaby &&
      now >= (s.nurseryReadyAt ?? 0) && s.orcs.length < d.cap &&
      s.resources.comida >= PREGNANCY_FOOD_COST;
    if (canConceive && rand() < nannyPregnancyChance(
        operativeStaffInfoStrict(s, "guarderia", now).workers) &&
        startPregnancy(s, mother, father, now, rand)) {
      returnToPost(s, father, now);
    } else {
      returnToPost(s, mother, now);
      returnToPost(s, father, now);
      logEvent(s, `${mother.name} y ${father.name} salen del dormitorio. Esta vez no hubo embarazo.`);
    }
    return true;
  }
  if (!allowStart || s.nurseryBaby) return false;
  if (s.nextRomanceAt == null) {
    s.nextRomanceAt = now + romanceDelayMs(rand);
    return false;
  }
  if (now < s.nextRomanceAt) return false;
  // Solo puede surgir si hay dormitorio y guardería
  // operativa (ronda 18: estricta, no solo en pie), cupo
  // en la tribu y comida para un posible embarazo.
  const hasBedroom = s.cells.some((r) => r?.type === "dormitorio" && !r.ruined);
  const hasNursery = strictOperativeRoomLevel(s, "guarderia", now).level > 0;
  const d = derived(s, now);
  const pool = s.orcs.filter((o) => romanceEligible(s, o, now));
  if (!hasBedroom || !hasNursery || s.orcs.length >= d.cap ||
      s.resources.comida < PREGNANCY_FOOD_COST || pool.length < 2 ||
      now < (s.nurseryReadyAt ?? 0)) {
    s.nextRomanceAt = now + (30 + rand() * 60) * 60_000;
    return false;
  }
  const first = pool[Math.floor(rand() * pool.length)]!;
  const rest = pool.filter((o) => o.id !== first.id);
  const second = rest[Math.floor(rand() * rest.length)]!;
  const motherFirst = rand() < 0.5;
  const mother = motherFirst ? first : second;
  const father = motherFirst ? second : first;
  s.romance = {
    stage: "flirting",
    motherId: mother.id,
    fatherId: father.id,
    // Coqueteo: 5-12 minutos al azar, sin dejar sus puestos.
    stageEndsAt: now + (5 + rand() * 7) * 60_000,
    bedroomCell: null,
  };
  mother.happiness = clamp(mother.happiness + 4, 0, 100);
  father.happiness = clamp(father.happiness + 4, 0, 100);
  logEvent(s, `${mother.name} y ${father.name} se están coqueteando…`);
  return true;
}

/** Compatibilidad (v0.278): ya no se puede forzar un embarazo
 *  desde la guardería; ocurre rara vez y al azar. */
export function nurseryBreed(s: GameState, now: number = Date.now()): ActionResult {
  void s; void now;
  return { ok: false, msg: "El embarazo no se puede forzar: rara vez dos orcos se coquetean, van al dormitorio y puede que ella quede embarazada o puede que no." };
}
/** Parto y crecimiento: al nacer, la madre pasa a cuidar al
 *  bebé en la cuna; cuando tiene edad adecuada se une a la
 *  tribu (si hay cupo) y la madre vuelve a su puesto. */
export function resolveNurseryBaby(s: GameState, now: number): boolean {
  const baby = s.nurseryBaby;
  if (!baby) return false;
  const mother = baby.motherId != null
    ? s.orcs.find((o) => o.id === baby.motherId)
    : undefined;
  if (!baby.born && baby.bornAt != null && now >= baby.bornAt) {
    baby.born = true;
    if (mother) mother.pregnantUntil = null;
    recordRoomEvent(s, "guarderia", "parto", now, mother ?? null,
      mother?.room ?? undefined);
    logEvent(s, `¡${baby.parents[0]} dio a luz en la guardería! Cuida a su bebé en la cuna hasta que tenga edad adecuada.`);
  }
  if (now < baby.readyAt) return false;
  // v0.288: la madre nunca queda atrapada cuidando para siempre.
  if (mother) {
    const wasMothering = mother.pregnantUntil != null || mother.caringUntil != null;
    mother.pregnantUntil = null;
    mother.caringUntil = null;
    if (wasMothering && !mother.down) returnToPost(s, mother, now);
  }
  const d = derived(s, now);
  if (s.orcs.length >= d.cap) return false;
  // Ronda 18 (BAJA): el bebé en curso no se pierde si la
  // guardería dejó de rendir (apagada, bajo ataque o
  // arruinada), pero tampoco se une sin guardería
  // operativa estricta. Como con el cupo lleno, la madre
  // ya quedó liberada arriba y el bebé espera en la cuna
  // hasta que la guardería vuelva a rendir: progreso
  // legítimo conservado, sin atajo.
  if (strictOperativeRoomLevel(s, "guarderia", now).level <= 0) {
    return false;
  }
  const used = new Set(s.orcs.map((o) => o.name));
  const orc = randomOrc(s.nextOrcId++, used);
  orc.stats = { ...baby.stats };
  orc.skin = baby.skin;
  orc.hair = baby.hair;
  s.orcs.push(orc);
  s.nurseryBaby = null;
  recordRoomEvent(s, "guarderia", "bebe_tribu", now, mother ?? null,
    mother?.room ?? undefined);
  logEvent(s, `¡${orc.name} ya tiene edad adecuada y se une a la tribu! Hereda los stats de ${baby.parents[0]} y ${baby.parents[1]}.`);
  if (mother && !mother.down) {
    logEvent(s, `${mother.name} queda disponible tras cuidar a su bebé.`);
  }
  return true;
}

/** Prisión (v0.242): convertir o vender prisioneros. */
export function prisonerConvert(s: GameState, now: number = Date.now()): ActionResult {
  now = clampClockNow(now);
  if ((s.prisoners ?? 0) < 1) return { ok: false, msg: "No hay prisioneros." };
  if (!roomLevelOf(s, "prision")) return { ok: false, msg: "Necesitas una prisión para convertir prisioneros." };
  // Ronda 17 (BAJA): convertir exige prisión operativa
  // estricta (energía real y sin ataque), no solo en pie.
  if (!operativeRoomLevelStrict(s, "prision", now)) {
    return { ok: false, msg: "La prisión no está operativa (sin energía o bajo ataque): no puede convertir prisioneros." };
  }
  const d = derived(s, now);
  if (s.orcs.length >= d.cap) return { ok: false, msg: "Sin cupo: construye o mejora un dormitorio." };
  s.prisoners = (s.prisoners ?? 0) - 1;
  const used = new Set(s.orcs.map((o) => o.name));
  const orc = randomOrc(s.nextOrcId++, used);
  orc.happiness = 50;
  s.orcs.push(orc);
  logEvent(s, `${orc.name}, antiguo prisionero, se une a la tribu.`);
  return { ok: true, msg: `${orc.name} se une a la tribu.` };
}
export function prisonerSell(
  s: GameState, now: number = Date.now(),
): ActionResult {
  // Ronda 20: días futuros saltaban el tope de 4 ventas/día.
  now = clampClockNow(now);
  if ((s.prisoners ?? 0) < 1) return { ok: false, msg: "No hay prisioneros." };
  // Ronda 14 (BAJA): vender exige prisión no arruinada,
  // como convertir. Antes demoler la prisión nv5 dejaba
  // vender 4/día a precio base sin sala.
  if (!roomLevelOf(s, "prision")) {
    return { ok: false, msg: "Necesitas una prisión para vender prisioneros." };
  }
  // Ronda 17 (BAJA): vender exige prisión operativa
  // estricta, y el precio sale del nivel de la prisión que
  // rinde (no de una arruinada/apagada de más nivel).
  const prisonLevel = operativeRoomLevelStrict(s, "prision", now);
  if (!prisonLevel) {
    return { ok: false, msg: "La prisión no está operativa (sin energía o bajo ataque): no puede vender prisioneros." };
  }
  prisonerDayResetSim(s, now);
  if ((s.prisonersSoldToday ?? 0) >= PRISON_SELL_DAILY_CAP)
    return { ok: false, msg: `La prisión ya vendió ${PRISON_SELL_DAILY_CAP} prisioneros hoy. Mañana más.` };
  s.prisoners = (s.prisoners ?? 0) - 1;
  s.prisonersSoldToday = (s.prisonersSoldToday ?? 0) + 1;
  const iron = prisonerSellPrice(prisonLevel, roleStaffInfo(s, "prision", now).workers);
  addIron(s, iron, "Prisionero vendido", now);
  addGeneratedIron(s, iron);
  addEarnedIron(s, iron);
  logEvent(s, `Prisionero vendido por ${iron} de hierro.`);
  return { ok: true, msg: `+${iron} de hierro.` };
}

/** Tesorería (v0.268): depositar y retirar hierro desde su
 *  panel. El hierro depositado no lo roban los enemigos (el
 *  robo al vencer el plazo solo toca el hierro suelto) y genera
 *  interés lento: 0,2% diario por nivel de sala, pagado en
 *  hierro entero al acumulador. El interés del oro y la
 *  protección anti-robo goblin ya existían y se mantienen. */
export function treasuryIronInterestPerDay(level: number): number {
  return 0.001 * Math.max(0, Math.min(5, level));
}
export function depositIron(
  s: GameState, amount: number, now: number = Date.now(),
): ActionResult {
  now = clampClockNow(now);
  if (!roomLevelOf(s, "tesoreria")) return { ok: false, msg: "Necesitas una tesorería." };
  // Ronda 17 (BAJA): depositar/retirar exigen tesorería
  // operativa estricta (energía real y sin ataque).
  if (!operativeRoomLevelStrict(s, "tesoreria", now)) {
    return { ok: false, msg: "La tesorería no está operativa (sin energía o bajo ataque): no puede recibir depósitos." };
  }
  const n = Math.floor(amount);
  if (!(n > 0)) return { ok: false, msg: "Escribe cuánto hierro quieres depositar." };
  if (s.resources.hierro < n) {
    return { ok: false, msg: `Solo tienes ${Math.floor(s.resources.hierro)} de hierro suelto.` };
  }
  addIron(s, -n, "Depósito en la tesorería");
  s.treasuryIron = (s.treasuryIron ?? 0) + n;
  logEvent(s, `Depositas ${n} de hierro en la tesorería (total guardado: ${Math.floor(s.treasuryIron)}).`);
  return { ok: true, msg: `${n} de hierro depositado y protegido.` };
}
export function withdrawIron(
  s: GameState, amount: number, now: number = Date.now(),
): ActionResult {
  now = clampClockNow(now);
  if (!roomLevelOf(s, "tesoreria")) return { ok: false, msg: "Necesitas una tesorería." };
  if (!operativeRoomLevelStrict(s, "tesoreria", now)) {
    return { ok: false, msg: "La tesorería no está operativa (sin energía o bajo ataque): no puede entregar retiros." };
  }
  const n = Math.floor(amount);
  if (!(n > 0)) return { ok: false, msg: "Escribe cuánto hierro quieres retirar." };
  if ((s.treasuryIron ?? 0) < n) {
    return { ok: false, msg: `Solo hay ${Math.floor(s.treasuryIron ?? 0)} de hierro guardado.` };
  }
  s.treasuryIron = (s.treasuryIron ?? 0) - n;
  addIron(s, n, "Retiro de la tesorería");
  logEvent(s, `Retiras ${n} de hierro de la tesorería (quedan ${Math.floor(s.treasuryIron)} guardados).`);
  return { ok: true, msg: `${n} de hierro retirado.` };
}

/** Nombre de usuario (v0.268): el primero es gratis; cambiarlo
 *  cuesta oro (quemado en el Banco) y solo se puede cada 7 días. */
export const NAME_CHANGE_GOLD_COST = 5;
export const NAME_CHANGE_COOLDOWN_MS = 7 * 24 * 60 * 60_000;
export function nameChangeState(
  s: GameState, now: number = Date.now(),
): { free: boolean; cost: number; nextAt: number | null } {
  const hasName = Boolean(s.playerName?.trim());
  if (!hasName) return { free: true, cost: 0, nextAt: null };
  const changedAt = s.playerNameChangedAt ?? 0;
  const nextAt = changedAt > 0 && changedAt + NAME_CHANGE_COOLDOWN_MS > now
    ? changedAt + NAME_CHANGE_COOLDOWN_MS
    : null;
  return { free: false, cost: NAME_CHANGE_GOLD_COST, nextAt };
}
export function renamePlayer(
  s: GameState, name: string, now: number = Date.now(), paidOnChain = 0,
): ActionResult {
  // Ronda 20: futuro saltaba el cooldown de 7 días y
  // pasado dejaba el siguiente cambio ya vencido.
  now = clampClockNow(now);
  const clean = name.trim().slice(0, 24);
  if (!clean) return { ok: false, msg: "Escribe un nombre de usuario." };
  if (clean === (s.playerName ?? "").trim()) {
    return { ok: true, msg: "Ese ya es tu nombre de usuario." };
  }
  const state = nameChangeState(s, now);
  if (!state.free) {
    if (state.nextAt !== null && now < state.nextAt) {
      const days = Math.ceil((state.nextAt - now) / 86_400_000);
      return {
        ok: false,
        msg: `Solo puedes cambiar tu nombre cada 7 días: espera ${days} día${days === 1 ? "" : "s"} más.`,
      };
    }
    if (displayGold(s) < state.cost) {
      return { ok: false, msg: `Cambiar tu nombre cuesta ${state.cost} de oro.` };
    }
    burnGold(s, state.cost, "item", paidOnChain, undefined, "rename", clean, now);
  }
  s.playerName = clean;
  s.playerNameChangedAt = now;
  logEvent(s, state.free
    ? `Nombre de usuario creado: ${clean}.`
    : `Nombre de usuario cambiado a ${clean} (-${state.cost} de oro).`);
  return {
    ok: true,
    msg: state.free
      ? "Nombre de usuario guardado."
      : `Nombre cambiado (-${state.cost} de oro). Podrás cambiarlo otra vez en 7 días.`,
  };
}

/** Patrulla de vigilancia (v0.268): los vigías caminan por
 *  pasillos y salas buscando enemigos ocultos. Siguen asignados
 *  a la estación; la patrulla es su ronda de trabajo. Al revisar
 *  una sala a veces encuentran un escondite de saqueadores. */
export function orcPatrolling(orc: Orc, now: number = Date.now()): boolean {
  return orc.patrolCell != null &&
    (orc.patrolBackAt ?? 0) > now && !orc.defending;
}
function clearPatrol(orc: Orc) {
  orc.patrolCell = null;
  orc.patrolStartAt = null;
  orc.patrolArriveAt = null;
  orc.patrolLeaveAt = null;
  orc.patrolBackAt = null;
}
export function updatePatrols(
  s: GameState, now: number, opts?: OperativeOpts,
) {
  // Ronda 14 (BAJA): la patrulla rinde solo con la torre
  // operativa (energía y sin ataque), como el resto de
  // cargos por presencia. Bajo ataque ya se cortaba por el
  // incidente; sin energía seguía saliendo y encontrando
  // botín. El contexto se calcula una vez si hay vigías.
  let operative: { powered: Set<number>; attacked: Set<number> } | null = null;
  for (const orc of s.orcs) {
    const torreCell = orc.room !== null && s.cells[orc.room]?.type === "torre" && !s.cells[orc.room]?.ruined
      ? orc.room : -1;
    const isGuard = torreCell >= 0 && orc.room === torreCell &&
      !orc.down && !orc.medical && !orcOnBreak(orc) && !orcSleeping(orc) &&
      !orc.defending && orc.digCell == null && orc.expeditionId == null &&
      orc.templeVisitUntil == null && !orcMothering(orc);
    if (!isGuard) {
      if (orc.patrolCell != null && orc.room !== torreCell) clearPatrol(orc);
      continue;
    }
    operative ??= operativeCells(s, now, opts);
    if (!operative.powered.has(torreCell) ||
        operative.attacked.has(torreCell)) {
      clearPatrol(orc);
      continue;
    }
    if (s.incident) {
      // Con enemigo en camino o peleando, la ronda se corta:
      // el vigía vuelve a su puesto (o corre a defender).
      clearPatrol(orc);
      continue;
    }
    if (orc.patrolCell != null) {
      // Llegó a la sala que revisa: buscar enemigos ocultos.
      if (
        orc.patrolArriveAt != null && now >= orc.patrolArriveAt &&
        orc.patrolLeaveAt != null && now < orc.patrolLeaveAt &&
        !orc.patrolSearched
      ) {
        orc.patrolSearched = true;
        const patrolToday = dailyCounter(s, "patrolDay", "patrolLootToday", now);
        const torreLevel = s.cells[torreCell]?.level ?? 1;
        if (patrolToday < PATROL_DAILY_LOOT_CAP &&
            Math.random() < patrolLootChanceFor(orc, torreLevel)) {
          const loot = Math.min(PATROL_DAILY_LOOT_CAP - patrolToday,
            patrolLootFor(orc));
          s.patrolLootToday = patrolToday + loot;
          addIron(s, loot, `Patrulla de ${orc.name}: escondite de saqueadores`, now);
          addGeneratedIron(s, loot);
          addEarnedIron(s, loot);
          const room = s.cells[orc.patrolCell];
          logEvent(s, `${orc.name} patrulla ${room ? ROOMS[room.type].name : "los pasillos"} y descubre un escondite de saqueadores: +${loot} de hierro.`);
        }
      }
      if (now >= (orc.patrolBackAt ?? 0)) {
        clearPatrol(orc);
        orc.patrolSearched = false;
        orc.patrolNextAt = now + patrolNextDelayMs(orc);
      }
      continue;
    }
    if (!orcArrived(orc, now)) continue;
    if (now < (orc.patrolNextAt ?? 0)) continue;
    const built = s.cells
      .map((r, i) => (r && !r.ruined && i !== torreCell ? i : -1))
      .filter((i) => i >= 0);
    if (built.length === 0) {
      orc.patrolNextAt = now + 20_000;
      continue;
    }
    const target = built[Math.floor(Math.random() * built.length)]!;
    const goMs = Math.max(1800, travelMs(torreCell, target) * 1.6);
    const searchMs = 7000 + Math.random() * 5000;
    orc.patrolCell = target;
    orc.patrolStartAt = now;
    orc.patrolArriveAt = now + goMs;
    orc.patrolLeaveAt = now + goMs + searchMs;
    orc.patrolBackAt = now + goMs * 2 + searchMs;
    orc.patrolSearched = false;
  }
}

/** Vuelta al puesto (v0.349, orden del usuario): al terminar
 *  el ataque los vigilantes vuelven a su estación. También si
 *  cayeron o huyeron a la enfermería: guardPost recuerda su
 *  puesto y al recuperarse/revivir vuelven allí, no a la sala
 *  que defendían. */
export function returnGuardsToPost(s: GameState, now: number) {
  // v0.483: el cuerpo a cuerpo que corrió a la sala del JEFE
  // vuelve a su puesto al terminar el ataque.
  for (const orc of s.orcs) {
    if (orc.meleePost == null) continue;
    const post = orc.meleePost;
    orc.meleePost = null;
    if (orc.down || orc.medical) {
      orc.returnRoom ??= post;
      continue;
    }
    if (orc.expeditionId != null || orc.room === post) continue;
    const postRoom = s.cells[post];
    if (postRoom && !postRoom.ruined &&
        roomStaff(s, post).filter((o) => o.id !== orc.id).length <
          roomWorkerCap(postRoom.type) &&
        !roomRequirementMsg(postRoom.type, orc)) {
      orc.arrivesAt = now + travelMs(orc.room, post);
      orc.room = post;
    } else if (orc.room !== null && s.cells[orc.room]?.ruined) {
      orc.room = null;
      orc.arrivesAt = null;
    }
  }
  for (const orc of s.orcs) {
    const post = orc.guardPost ??
      (orc.defending ? orc.returnRoom : null);
    if (post === null || post === undefined) continue;
    if (orc.down || orc.medical) continue; // al recuperarse
    orc.defending = false;
    orc.guardPost = null;
    if (orc.returnRoom === post) orc.returnRoom = null;
    const postRoom = s.cells[post];
    if (postRoom && !postRoom.ruined && postRoom.type === "torre" &&
        orc.room !== post &&
        roomStaff(s, post).filter((o) => o.id !== orc.id).length < roomWorkerCap("torre")) {
      orc.arrivesAt = now + travelMs(orc.room, post);
      orc.room = post;
      orc.patrolNextAt = now + 8000;
      logEvent(s, `${orc.name} vuelve a su puesto en la Estación de vigilancia.`);
    } else if (orc.room === post) {
      orc.patrolNextAt = now + 8000;
    }
  }
}

/** Defensa corrida (v0.268, ampliada v0.483): los vigías
 *  protegen toda sala atacada sin defensores Y las salas de
 *  menos de 4 orcos bajo ataque (las más vulnerables),
 *  reforzándolas por encima de su cupo hasta 4 defensores.
 *  Contra un JEFE se reparten entre las salas que ataca.
 *  Sala pegada a la vigilancia = paso directo (travelMs). */
export function updateGuardDefense(s: GameState, now: number) {
  const inc = s.incident;
  if (!inc) {
    returnGuardsToPost(s, now);
    return;
  }
  if (inc.phase === "arriving") return;
  const isBoss = enemyLevelOf(inc) === 3;
  const attacked = incidentCells(s, inc)
    .filter((c) => s.cells[c] && !s.cells[c]?.ruined);
  // Necesidad por sala: sin defensores, o cupo < 4 bajo ataque.
  const needs = attacked.map((cell) => {
    const room = s.cells[cell]!;
    const cap = roomWorkerCap(room.type);
    const present = roomWorkers(s, cell).filter(
      (o) => o.health > 0 && (orcArrived(o, now) || o.defending ||
        o.meleePost != null || o.butlerPost != null));
    const target = present.length === 0 ? (isBoss ? 4 : 3)
      : cap < 4 ? 4 : present.length;
    return { cell, cap, need: Math.max(0, target - present.length),
      empty: present.length === 0,
      hpFrac: (room.hp ?? roomMaxHp(room.level)) / Math.max(1, roomMaxHp(room.level)) };
  }).filter((n) => n.need > 0)
    .sort((a, b) => Number(b.empty) - Number(a.empty) ||
      a.cap - b.cap || a.hpFrac - b.hpFrac ||
      Number(b.cell === inc.cell) - Number(a.cell === inc.cell));
  if (!needs.length) return;
  // v0.583: solo cuentan los defensores que van de verdad a
  // una sala atacada. Un defending atascado sin sala (envío
  // expulsado por el recorte de cupo en versiones anteriores)
  // bloqueaba a los vigías para siempre: «ya hay 3 fuera» y
  // nadie llegaba nunca a la sala.
  const alreadyOut = s.orcs.filter((o) =>
    o.defending && o.room !== null && attacked.includes(o.room)).length;
  const maxOut = isBoss ? Number.POSITIVE_INFINITY : 3;
  if (alreadyOut >= maxOut) return;
  // Vigías disponibles: en su estación, o ya defendiendo una
  // sala que cayó (se redespliegan sin volver al puesto).
  const guards = s.orcs
    .filter((o) => o.health > 0 && !o.down && !o.medical &&
      !orcOnBreak(o) && !orcSleeping(o) && o.templeVisitUntil == null &&
      !orcMothering(o) && o.expeditionId == null && o.meleePost == null &&
      ((o.room !== null && s.cells[o.room]?.type === "torre" &&
        !s.cells[o.room]?.ruined && !o.defending &&
        !attacked.includes(o.room)) ||
       (o.defending && o.guardPost != null &&
        (o.room === null || s.cells[o.room]?.ruined))))
    .map((o) => ({ guard: o, torreCell: o.defending ? o.guardPost! : o.room! }));
  let sent = alreadyOut;
  for (const need of needs) {
    while (need.need > 0 && guards.length && sent < maxOut) {
      guards.sort((a, b) =>
        travelMs(a.torreCell, need.cell) - travelMs(b.torreCell, need.cell));
      const { guard, torreCell } = guards.shift()!;
      clearPatrol(guard);
      guard.defending = true;
      guard.guardPost = torreCell;
      guard.returnRoom = torreCell;
      guard.onBreak = false;
      guard.breakUntil = null;
      guard.arrivesAt = now + Math.max(650,
        travelMs(guard.room ?? torreCell, need.cell) / 1.8);
      guard.room = need.cell;
      need.need -= 1;
      sent += 1;
    }
  }
}

/** Templo (v0.268): cada cierto tiempo un orco va a confesarse,
 *  pedir o asistir a misa; vuelve a su puesto más feliz. */
export function updateTempleVisits(s: GameState, now: number) {
  const templeCells = s.cells.map((r, i) => ({ r, i }))
    .filter(({ r }) => r?.type === "templo" && !r.ruined)
    .sort((a, b) => roomOrcs(s, a.i).length - roomOrcs(s, b.i).length);
  const temploCell = templeCells[0]?.i ?? -1;
  for (const orc of s.orcs) {
    if (orc.templeVisitUntil == null) continue;
    if (now < orc.templeVisitUntil && !s.incident) continue;
    const kind = orc.templeVisitKind;
    const level = orc.room !== null ? (s.cells[orc.room]?.level ?? 1) : 1;
    // Ronda 17: la visita solo rinde si el templo sigue
    // operativo al terminar; arruinado/apagado a mitad,
    // vuelve sin el bono. Estricta: el visitante no cuenta
    // como ocupante en derived y un templo vacío quedaría
    // en standby powered sin energía real.
    const templeOperative = orc.room !== null &&
      s.cells[orc.room]?.type === "templo" &&
      cellOperativeStrict(s, orc.room, now);
    if (!s.incident && templeOperative && orcArrived(orc, now)) {
      // Padre presente (v0.571): la visita deja +4 extra.
      const priestHere = roleStaffInfo(s, "templo", now).workers > 0;
      orc.happiness = clamp(
        orc.happiness + priestVisitHappiness(level, priestHere), 0, 100);
      logEvent(s, kind === "confesion"
        ? `${orc.name} se confesó en el templo y vuelve más tranquilo.`
        : kind === "pedir"
          ? `${orc.name} fue al templo a pedir por la tribu y vuelve con ánimo.`
          : `${orc.name} asistió a misa en el templo y vuelve más feliz.`);
    }
    orc.templeVisitUntil = null;
    orc.templeVisitKind = null;
    const back = orc.returnRoom;
    const backRoom = back !== null && back !== undefined ? s.cells[back] : null;
    orc.returnRoom = null;
    if (back !== null && back !== undefined && backRoom && !backRoom.ruined &&
        backRoom.type !== "almacen" && backRoom.type !== "estar" &&
        roomStaff(s, back).length < roomWorkerCap(backRoom.type) &&
        !roomRequirementMsg(backRoom.type, orc)) {
      orc.arrivesAt = now + travelMs(orc.room, back);
      orc.room = back;
    } else if (orc.room !== null && s.cells[orc.room]?.type === "templo") {
      orc.room = null;
      orc.arrivesAt = null;
    }
  }
  if (temploCell < 0 || s.incident) return;
  // Padre presente (v0.571): visitas más frecuentes (x0,6).
  const priestFactor = roleStaffInfo(s, "templo", now).workers > 0
    ? PRIEST_VISIT_INTERVAL_FACTOR : 1;
  if (s.nextTempleVisitAt == null) {
    s.nextTempleVisitAt = now + (2 + Math.random() * 3) * 60_000 * priestFactor;
    return;
  }
  if (now < s.nextTempleVisitAt) return;
  // Sin ningún templo operativo no se busca visitante cada
  // tick: reintento corto hasta que vuelva la energía.
  if (!templeCells.some(({ i }) => cellOperativeStrict(s, i, now))) {
    s.nextTempleVisitAt = now + 15_000;
    return;
  }
  const eligible = s.orcs.filter((o) =>
    o.room !== null && s.cells[o.room]?.type !== "templo" &&
    !orcBusyReason(s, o, now) && orcArrived(o, now) &&
    s.cells[o.room]?.type !== "estar" && s.cells[o.room]?.type !== "dormitorio",
  );
  // Ronda 17 (BAJA): la visita automática solo sale hacia
  // un templo operativo estricto (energía real para
  // ocuparlo y sin ataque), contando que el visitante deja
  // su puesto. Sin templo operativo no se consume el turno:
  // se reintenta cuando vuelva la energía.
  const options = eligible.flatMap((o) => {
    const cell = templeCells.find(({ i }) =>
      roomOrcs(s, i).length < MAX_WORKERS &&
      cellOperativeStrict(s, i, now, { excludeOrcIds: [o.id] }))?.i;
    return cell === undefined ? [] : [{ orc: o, cell }];
  });
  if (options.length === 0) return;
  s.nextTempleVisitAt = now + (3 + Math.random() * 4) * 60_000 * priestFactor;
  const picked = options[Math.floor(Math.random() * options.length)]!;
  const orc = picked.orc;
  const targetTemple = picked.cell;
  const kinds = ["confesion", "pedir", "misa"] as const;
  orc.templeVisitKind = kinds[Math.floor(Math.random() * kinds.length)]!;
  orc.returnRoom = orc.room;
  clearPatrol(orc);
  const travel = travelMs(orc.room, targetTemple);
  orc.arrivesAt = now + travel;
  orc.room = targetTemple;
  orc.templeVisitUntil = now + travel + (60 + Math.random() * 45) * 1000;
  recordRoomEvent(s, "templo", orc.templeVisitKind ?? "misa", now, orc, targetTemple);
}
