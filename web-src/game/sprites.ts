// Arte pixel NEO-RETRO 16-bit dibujado por código en canvas, siguiendo
// la referencia aprobada (designs/media-generation-redesign-*.webp):
// sombras de cueva índigo/pizarra profundas en vez de negro plano,
// estratos de roca violeta, ladrillo tallado, vigas, tuberías y cadenas,
// halos cálidos ámbar de forja y antorchas, cristales azules brillantes,
// hongos magenta bioluminiscentes y orcos verde esmeralda con contorno
// oscuro y accesorio por oficio. Todo se rasteriza una vez y se cachea;
// en pantalla se escala con image-rendering: pixelated, sin blur.

import type { EnemyType, RoomType } from "./engine";

type Ctx = CanvasRenderingContext2D;

const cache = new Map<string, string>();
const canvasCache = new Map<string, HTMLCanvasElement>();

/** Canvas rasterizado una sola vez y reutilizado (capa estática). */
function cachedCanvas(
  key: string,
  w: number,
  h: number,
  draw: (c: Ctx) => void,
): HTMLCanvasElement {
  const hit = canvasCache.get(key);
  if (hit) return hit;
  // v0.593: caché acotada (claves de save envenenado).
  if (canvasCache.size >= 600) {
    const oldest = canvasCache.keys().next().value;
    if (oldest !== undefined) canvasCache.delete(oldest);
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx);
  canvasCache.set(key, canvas);
  return canvas;
}

function cached(
  key: string,
  w: number,
  h: number,
  draw: (c: Ctx) => void,
): string {
  const hit = cache.get(key);
  if (hit) return hit;
  if (cache.size >= 600) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  const url = cachedCanvas(key, w, h, draw).toDataURL("image/png");
  cache.set(key, url);
  return url;
}

// ------------------------------------------------------------ primitivas

function R(c: Ctx, x: number, y: number, w: number, h: number, col: string) {
  c.fillStyle = col;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function ell(c: Ctx, cx: number, cy: number, rx: number, ry: number, col: string) {
  c.fillStyle = col;
  for (let y = -ry; y <= ry; y++) {
    const t = 1 - (y * y) / (ry * ry);
    if (t < 0) continue;
    const w = Math.floor(rx * Math.sqrt(t));
    c.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2 + 1, 1);
  }
}

/** Línea gruesa pixelada entre dos puntos. */
function limb(c: Ctx, x0: number, y0: number, x1: number, y1: number, thick: number, col: string) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps;
    const y = y0 + ((y1 - y0) * i) / steps;
    R(c, x - thick / 2, y - thick / 2, thick, thick, col);
  }
}

/** Triángulo pixelado (estalactitas, orejas, colmillos, llamas). */
function tri(c: Ctx, x: number, y: number, w: number, h: number, col: string, down = true) {
  c.fillStyle = col;
  for (let i = 0; i < h; i++) {
    const t = down ? 1 - i / h : i / h;
    const ww = Math.max(1, Math.round(w * t));
    c.fillRect(Math.round(x + (w - ww) / 2), Math.round(y + i), ww, 1);
  }
}

function mulberry(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Paleta cálida de la referencia
const WOOD_D = "#3a1e0c";
const WOOD = "#7a4a20";
const WOOD_L = "#9a6530";
const WOOD_XL = "#c08a44";
const GOLD = "#f2b83b";
const GOLD_L = "#ffd75e";
const GOLD_D = "#b97e1e";
const BONE = "#efe3c8";
const TURQ = "#2fb9ff";
const TURQ_L = "#a8ecff";

// ---------------------------------------------------------------- iconos
// Iconos 16x16 hard-pixel: mapas de píxeles con contorno oscuro de
// 1px generado por silueta. Sin suavizado, sin brillo diagonal tipo
// emoji: cada píxel es un cuadrado duro que escala con pixelated.

interface IconDef {
  pal: Record<string, string>;
  rows: string[];
}

const ICON_DEFS: Record<string, IconDef> = {
  comida: {
    pal: { m: "#b6542a", M: "#8a3b1e", h: "#f2a65e", B: "#efe3c8", b: "#c9b896" },
    rows: [
      ".....mmmmmm.....",
      "...mmmmmmmmmm...",
      "..mmhhmmmmmmmm..",
      "..mhmmmmmmmmmm..",
      ".mmmmmmmmmmmmM..",
      ".mmmmmmmmmmmMM..",
      "..mmmmmmmmmM....",
      "...mmmmmmm......",
      "....mmmmm.......",
      "...BBmmm........",
      "..BBBB..........",
      ".BBBbb..........",
      ".BBBb...........",
      "..BB............",
      "................",
      "................",
    ],
  },
  agua: {
    pal: { d: "#2b7fd4", D: "#1668b5", l: "#41a6f6", h: "#bdeaff" },
    rows: [
      ".......dd.......",
      "......dddd......",
      "......dddd......",
      ".....dddddd.....",
      ".....dddddd.....",
      "....dddddddd....",
      "....ddhhdddd....",
      "...ddhhdddddd...",
      "...dhhhdddddd...",
      "...dhhhdddddd...",
      "...ddhhdddddd...",
      "....dddddddd....",
      "....dddddddd....",
      ".....dddddd.....",
      "................",
      "................",
    ],
  },
  energia: {
    pal: { y: "#ffcd3b", Y: "#e8a00c", h: "#ffe98a" },
    rows: [
      ".......yyyy.....",
      "......yhyyy.....",
      ".....yhyy.......",
      "....yhyy........",
      "...yyyyyyyyyy...",
      "..yyyyyyyyy.....",
      ".....yyyy.......",
      "....yyyy........",
      "...yyyy.........",
      "...yyy..........",
      "..yyy...........",
      "..yy............",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  oro: {
    pal: { g: "#f2b83b", G: "#b97e1e", l: "#ffd75e", h: "#fff3b0" },
    rows: [
      ".....gggggg.....",
      "...ggllllgggg...",
      "..glgggggggggg..",
      "..ggggGGGGgggg..",
      "..gggGGGGGGggg..",
      "..ggGGggggGGgg..",
      ".gggGGggggGGggg.",
      ".gggGGggggGGggg.",
      "..ggGGggggGGgg..",
      "..gggGGGGGGggg..",
      "..ggggGGGGgggg..",
      "...gggggggggg...",
      ".....gggggg.....",
      "................",
      "................",
      "................",
    ],
  },
  // Moneda de hierro: disco gris azulado con remache central,
  // distinta de la moneda de oro dorada.
  hierro: {
    pal: { g: "#94b0c2", G: "#566c86", l: "#d7e6f2", h: "#ffffff", d: "#334155" },
    rows: [
      ".....gggggg.....",
      "...ggllllgggg...",
      "..glgggggggggg..",
      "..ggggGGGGgggg..",
      "..gggGGddGGggg..",
      "..ggGGddddGGgg..",
      ".gggGGddddGGggg.",
      ".gggGGddddGGggg.",
      "..ggGGddddGGgg..",
      "..gggGGddGGggg..",
      "..ggggGGGGgggg..",
      "...gggggggggg...",
      ".....gggggg.....",
      "................",
      "................",
      "................",
    ],
  },
  minerales: {
    pal: { c: "#2fb9ff", C: "#1668b5", l: "#a8ecff", p: "#c026d3", P: "#7c3aed", h: "#ffffff", g: "#f2b83b", G: "#b97e1e" },
    rows: [
      ".......cc.......",
      "......clcc..pp..",
      "......clcc.pPp..",
      ".....cclcccPPp..",
      ".....clccccPp...",
      "....cclccccc....",
      "..ppclcccccc....",
      ".pPpccccccC.....",
      ".pPcccccCC..gg..",
      "..ccccCCC..gGg..",
      "...ccCCC....g...",
      "....CCC.........",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  corazon: {
    pal: { r: "#c22e3e", R: "#9e2233", h: "#ffb3ba", p: "#e04a5a" },
    rows: [
      "..rrr.....rrr...",
      ".rrrrr...rrrrr..",
      "rrhhrrrrrrrrrr..",
      "rhhprrrrrrrrrr..",
      "rrrrrrrrrrrrrR..",
      ".rrrrrrrrrrrR...",
      "..rrrrrrrrrR....",
      "...rrrrrrrR.....",
      "....rrrrrR......",
      ".....rrrR.......",
      "......rr........",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  poblacion: {
    pal: { g: "#5da832", G: "#3f7d22", l: "#8fd94f", k: "#201408", e: "#e03a2e", B: "#efe3c8" },
    rows: [
      ".kk...kkkk...kk.",
      ".kkk.kkkkkk.kkk.",
      "..gggggggggggg..",
      ".GggggggggggggG.",
      ".GgllgggggggggG.",
      "..gllgggggggg...",
      "..ggkkkggkkkg...",
      "..ggkekggeekg...",
      "...gggggggggg...",
      "...gggkkkkggg...",
      "...ggBggggBgg...",
      "....gBggggBg....",
      ".....gggggg.....",
      "................",
      "................",
      "................",
    ],
  },
  pico: {
    // Pico de minería reconocible: cabeza curva de acero con dos
    // puntas hacia abajo y mango diagonal de madera que la atraviesa.
    pal: { s: "#9fb4c4", S: "#5d7183", h: "#e6f2fb", w: "#b07a3a", W: "#7a4a20" },
    rows: [
      "................",
      ".....hhhhhh.....",
      "...hhsssssshh...",
      "..hss..wW..ssh..",
      ".sSS...wW...SSs.",
      "sSS...wW.....SSs",
      "SS....wW......SS",
      ".....wW.........",
      ".....wW.........",
      "....wW..........",
      "....wW..........",
      "...wW...........",
      "...wW...........",
      "..wW............",
      "..wW............",
      ".wW.............",
    ],
  },
  martillo: {
    pal: { s: "#9fb4c4", S: "#6b7f8f", h: "#d7e6f2", w: "#9a6530", W: "#7a4a20" },
    rows: [
      "....sssssssss...",
      "...shhhhhhhhS...",
      "...ssssssssSS...",
      "...ssssss.......",
      "......ww........",
      ".....wW.........",
      "....wW..........",
      "...wW...........",
      "..wW............",
      ".wW.............",
      "ww..............",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  espadas: {
    pal: { s: "#c9d9e6", S: "#9fb4c4", g: "#b97e1e", G: "#f2b83b" },
    rows: [
      ".ss..........ss.",
      ".sss........sss.",
      "..sss......sss..",
      "...sss....sss...",
      "....sss..sss....",
      ".....ssssss.....",
      "......ssss......",
      ".....ssssss.....",
      "....gg....gg....",
      "...ggg....ggg...",
      "..gg........gg..",
      ".GG..........GG.",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  pergamino: {
    pal: { p: "#e8d5a8", P: "#c9ae74", w: "#8a6a3a", r: "#c22e3e" },
    rows: [
      "...ppppppppp....",
      "..pPPPPPPPPPp...",
      "..pppppppppp....",
      "..ppwwwwwwpp....",
      "..pppppppppp....",
      "..ppwwwwwwpp....",
      "..pppppppppp....",
      "..ppwwwwwppp....",
      "..ppppppppprr...",
      "..pPPPPPPPPrrr..",
      "...ppppppppp....",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  cofre: {
    pal: { w: "#7a4a20", W: "#3a1e0c", l: "#c08a44", g: "#f2b83b", G: "#b97e1e" },
    rows: [
      "...wwwwwwwwww...",
      "..wllllllllllw..",
      "..wwwwwwwwwwww..",
      "..gggggggggggg..",
      "..wwwwwggwwwww..",
      "..wwwwwggwwwww..",
      "..wwwwwwwwwwww..",
      "..wWWwwwwwwWWw..",
      "..wwwwwwwwwwww..",
      "...wwwwwwwwww...",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  regalo: {
    pal: { p: "#c026d3", P: "#7c1d8f", g: "#f2b83b", G: "#b97e1e", l: "#ffd75e" },
    rows: [
      "....gg....gg....",
      "...gllg..gllg...",
      "...gllggggllg...",
      "....gggggggg....",
      "..ppppggggpppp..",
      ".ppppppggpppppp.",
      ".ppppppggpppppp.",
      "..pppppggppppp..",
      "..pppppggppppp..",
      "..PppppggppppP..",
      "..PppppggppppP..",
      "..PPpppGGpppPP..",
      "...PPPPPPPPPP...",
      "................",
      "................",
      "................",
    ],
  },
  hoguera: {
    pal: { f: "#e05a1e", o: "#f28c28", y: "#ffcd3b", w: "#7a4a20", W: "#3a1e0c", s: "#6b7f8f" },
    rows: [
      ".......ff.......",
      "......ffff......",
      ".....ffooof.....",
      "....fooooof.....",
      "....foyyoof.....",
      "...foyyyyof.....",
      "...foyyyyof.....",
      "....foyyof......",
      "..wwffffffww....",
      ".wwwwwwwwwwww...",
      "ss..wwwwww..ss..",
      ".ssss....ssss...",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  megafono: {
    pal: { o: "#f2760a", W: "#7a2d12", R: "#e02424", r: "#9e2233", y: "#ffcd3b", w: "#7a4a20" },
    rows: [
      "...........rr...",
      "..........rRRr.y",
      ".....oooooRRRr..",
      "....ooooooooRR.y",
      "...oooooooooR...",
      "..ooooooooooR.y.",
      "..ooWWooooooR...",
      "..ooWWooooooR.y.",
      "...oooooooooR...",
      "....ooooooooRR.y",
      ".....oooooRRRr..",
      "......ww..rRRr..",
      "......ww...rr...",
      ".....www........",
      ".....ww.........",
      "................",
    ],
  },
  llama: {
    pal: { f: "#c22e1e", o: "#e05a1e", y: "#ffcd3b", h: "#fff3b0" },
    rows: [
      ".......ff.......",
      "......ffff......",
      ".....ffooof.....",
      "....fooooof.....",
      "....fooooof.....",
      "...fooyyoof.....",
      "...foyyyyof.....",
      "...foyhh yof....".replace(" ", "y"),
      "....foyyof......",
      "....foooof......",
      ".....ffff.......",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  pocion: {
    pal: { r: "#c22e3e", p: "#e04a5a", h: "#ffb3ba", g: "#bdeaff", c: "#c9ae74" },
    rows: [
      "......cccc......",
      "......cccc......",
      "......gggg......",
      ".....gggggg.....",
      "....rrrrrrrr....",
      "...rrhhrrrrrr...",
      "..rrhhrrrrrrrr..",
      "..rhhrrrrrrrrr..",
      "..rrrrrrrrrrrr..",
      "...rrrrrrrrrr...",
      "....rrrrrrrr....",
      ".....rrrrrr.....",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  hacha: {
    pal: { s: "#9fb4c4", S: "#6b7f8f", h: "#d7e6f2", w: "#9a6530", W: "#7a4a20" },
    rows: [
      "..ssssss........",
      ".shhhhss........",
      "sshssssssww.....",
      ".sssssss.ww.....",
      "..sssss..wW.....",
      ".........wW.....",
      "........wW......",
      ".......wW.......",
      "......wW........",
      ".....wW.........",
      "....wW..........",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  amuleto: {
    pal: { g: "#b97e1e", x: "#6b2d8f", l: "#b57ed4", h: "#ffffff" },
    rows: [
      ".gg..........gg.",
      "..gg........gg..",
      "...gg......gg...",
      "....gg....gg....",
      ".....xxxxxx.....",
      "....xllxxxx.....",
      "....xlhxxxxx....",
      ".....xxxxxx.....",
      "......xxxx......",
      ".......xx.......",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  collar: {
    pal: { g: "#b97e1e", x: "#c22e3e", l: "#ff8a94", h: "#ffffff" },
    rows: [
      ".gg..........gg.",
      "..gg........gg..",
      "...gg......gg...",
      "....gg....gg....",
      ".....xxxxxx.....",
      "....xllxxxx.....",
      "....xlhxxxxx....",
      ".....xxxxxx.....",
      "......xxxx......",
      ".......xx.......",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  botas: {
    pal: { b: "#7a3018", B: "#5a2210", l: "#b6542a", W: "#3a1e0c" },
    rows: [
      "..bbbb....bbbb..",
      "..bllb....bllb..",
      "..bbbb....bbbb..",
      "..bbbb....bbbb..",
      "..bbbb....bbbb..",
      "..bbbb....bbbb..",
      "..bbbb....bbbb..",
      "..bbbbbb..bbbbbb",
      "..BBBBBB..BBBBBB",
      ".WWWWWWW..WWWWWW",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  sorpresa: {
    pal: { p: "#6b2d8f", P: "#53216e", g: "#f2b83b", l: "#ffd75e" },
    rows: [
      "...gg......gg...",
      "..gggg....gggg..",
      "...pppppppppp...",
      "..pPPPPPPPPPPp..",
      "..ppppggpppppp..",
      "..ppppggpppppp..",
      "..ppppggpppppp..",
      "..ppppggpppppp..",
      "...pppppppppp...",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  arana: {
    pal: { k: "#2a1538", p: "#53216e", e: "#e03a2e" },
    rows: [
      ".kk..........kk.",
      "..kk........kk..",
      "...kk..pp..kk...",
      "....kppppppk....",
      ".kk.ppepp epk.kk".replace(" ", "p"),
      "..k.pppppppp.k..",
      "...kppppppppk...",
      "..kk.pppppp.kk..",
      ".kk...pppp...kk.",
      "kk.....pp.....kk",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  invasor: {
    pal: { s: "#6b7f8f", S: "#48596a", k: "#10181f", e: "#e03a2e", B: "#efe3c8", r: "#c22e3e" },
    rows: [
      ".......rr.......",
      "......rrrr......",
      "....ssssssss....",
      "...ssssssssss...",
      "...sSSSSSSSSs...",
      "...sskksskkss...",
      "...sskessekss...",
      "....ssssssss....",
      "....sskkkkss....",
      "....sBssssBs....",
      ".....ssssss.....",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  // Engranaje de 8 dientes a 16x16 completo, con agujero central
  // vacío: se lee como rueda dentada, no como cara.
  ajustes: {
    pal: { s: "#e8f4ff", S: "#8fb8d8", h: "#ffffff" },
    rows: [
      "......hhhh......",
      "......hsss......",
      ".ss...hsss...ss.",
      ".ss.ssssssss.ss.",
      "...ssssssssss...",
      "..ssssssssssss..",
      "..ssss....ssss..",
      "ssssss....ssssss",
      "SSSSSS....SSSSSS",
      "..SSSS....SSSS..",
      "..SSSSSSSSSSSS..",
      "...SSSSSSSSSS...",
      ".SS.SSSSSSSS.SS.",
      ".SS...SSSS...SS.",
      "......SSSS......",
      "......SSSS......",
    ],
  },
  pausa: {
    pal: { w: "#ffffff", h: "#bdeaff" },
    rows: [
      "................",
      "....hhh...hhh...",
      "....www...www...",
      "....www...www...",
      "....www...www...",
      "....www...www...",
      "....www...www...",
      "....www...www...",
      "....www...www...",
      "....www...www...",
      "....www...www...",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  play: {
    pal: { y: "#fff3b0", Y: "#f2b83b" },
    rows: [
      "................",
      "....yy..........",
      "....yyyy........",
      "....yyyyyy......",
      "....yyyyyyyy....",
      "....yyyyyyyyyy..",
      "....yyyyyyyy....",
      "....yyyyyy......",
      "....yyyy........",
      "....yy..........",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  sonido: {
    pal: { w: "#f4f4f4", c: "#5ce1ff" },
    rows: [
      "................",
      ".....ww....c....",
      "....www...c.c...",
      "...wwww..c...c..",
      "..wwwwww.c...c..",
      ".wwwwwww.c...c..",
      ".wwwwwww.c...c..",
      ".wwwwwww.c...c..",
      ".wwwwwww.c...c..",
      "..wwwwww.c...c..",
      "...wwww..c...c..",
      "....www...c.c...",
      ".....ww....c....",
      "................",
      "................",
      "................",
    ],
  },
  silencio: {
    pal: { w: "#a8b8e8", r: "#e04a5a" },
    rows: [
      "................",
      ".....ww.........",
      "....www...r..r..",
      "...wwww....rr...",
      "..wwwwww....r...",
      ".wwwwwww...r.r..",
      ".wwwwwww..r...r.",
      ".wwwwwww.r.....r",
      ".wwwwwww..r...r.",
      "..wwwwww...r.r..",
      "...wwww.....r...",
      "....www....rr...",
      ".....ww...r..r..",
      "................",
      "................",
      "................",
    ],
  },

  colmillo: {
    pal: { B: "#efe3c8", b: "#c9b896", g: "#f2b83b" },
    rows: [
      "....BBBB........",
      "...BBBBBB...g...",
      "...BBBBBB..ggg..",
      "....BBBBB...g...",
      "....BBBB........",
      "....BBB.........",
      "....BBB.........",
      "....BB..........",
      "...BBB..........",
      "...BB...........",
      "..BBB...........",
      "..BB............",
      "..B.............",
      "................",
      "................",
      "................",
    ],
  },
  guantes: {
    pal: { m: "#8a5a2b", M: "#6b4423", h: "#c08a44" },
    rows: [
      "..mm....mm......",
      ".mmmm..mmmm.....",
      ".mmmm..mmmm.....",
      ".mhmm..mhmm.....",
      ".mmmm..mmmm.....",
      "..mmmmmmmm......",
      "..mmmmmmmm......",
      "..mMMMMMMm......",
      "..mmmmmmmm......",
      "..mmmmmmmm......",
      "...MMMMMM.......",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  escudo: {
    pal: { B: "#efe3c8", b: "#c9b896", r: "#c22e3e", g: "#f2b83b" },
    rows: [
      ".BBBBBBBBBBBB...",
      ".BbbbbbbbbbbB...",
      ".BbBrrrrrrBbB...",
      ".BbBrrrrrrBbB...",
      ".BbBrrggrrBbB...",
      ".BbBrrrrrrBbB...",
      ".BbBrrrrrrBbB...",
      "..BbBrrrrBbB....",
      "..BbBrrrrBbB....",
      "...BbBrrBbB.....",
      "...BbBBBBbB.....",
      "....BBBBBB......",
      ".....BBBB.......",
      "................",
      "................",
      "................",
    ],
  },
  tambor: {
    pal: { r: "#c22e3e", R: "#9e2233", B: "#efe3c8", m: "#8a5a2b" },
    rows: [
      "..BBBBBBBBBB....",
      ".BrrrrrrrrrrB...",
      ".BrBrBrBrBrRB...",
      ".BrrrrrrrrrrB...",
      ".BrBrBrBrBrRB...",
      ".BrrrrrrrrrrB...",
      "..BBBBBBBBBB....",
      "...m......m.....",
      "..mmm....mmm....",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  cetro: {
    pal: { p: "#c026d3", P: "#7c3aed", h: "#f0abfc", g: "#f2b83b", m: "#8a5a2b" },
    rows: [
      ".....pppp.......",
      "....phPPPPp.....",
      "....pPPPPPP.....",
      ".....pppp.......",
      "......gg........",
      "......mm........",
      ".....mmmm.......",
      "......mm........",
      "......mm........",
      "......mm........",
      "......mm........",
      ".....mmmm.......",
      "................",
      "................",
      "................",
      "................",
    ],
  },
  antena: {
    pal: { c: "#5ce1ff", w: "#c9d9e6", m: "#566c9e" },
    rows: [
      ".c....ww....c...",
      "..c...ww...c....",
      "...c..ww..c.....",
      "....c.ww.c......",
      ".....wwww.......",
      "......ww........",
      ".....mmmm.......",
      "......mm........",
      ".....mmmm.......",
      "......mm........",
      ".....mmmm.......",
      "....mmmmmm......",
      "...mmmmmmmm.....",
      "................",
      "................",
      "................",
    ],
  },
  estandarte: {
    pal: { m: "#8a5a2b", r: "#c22e3e", R: "#9e2233", g: "#f2b83b" },
    rows: [
      "..mm............",
      "..mmmmmmmmmmm...",
      "..mrrrrrrrrrR...",
      "..mrrgggggrr....",
      "..mrgggggggr....",
      "..mrrgggggrr....",
      "..mrrrrrrrrrR...",
      "..mrrrrrr.......",
      "..mrrrr.........",
      "..mrr...........",
      "..mm............",
      "..mm............",
      "..mm............",
      "................",
      "................",
      "................",
    ],
  },
};
ICON_DEFS.orco = ICON_DEFS.poblacion!;
ICON_DEFS.caja = ICON_DEFS.cofre!;

function drawIcon(c: Ctx, name: string) {
  const def = ICON_DEFS[name];
  if (!def) return;
  // Silueta desplazada 1px en 4 direcciones: contorno oscuro duro.
  const tmp = document.createElement("canvas");
  tmp.width = 16;
  tmp.height = 16;
  const tc = tmp.getContext("2d");
  if (!tc) return;
  def.rows.forEach((row, y) => {
    for (let x = 0; x < row.length && x < 16; x++) {
      const col = def.pal[row[x] ?? ""];
      if (col) R(tc, x, y, 1, 1, col);
    }
  });
  c.filter = "brightness(0)";
  c.globalAlpha = 0.92;
  for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    c.drawImage(tmp, ox, oy);
  }
  c.filter = "none";
  c.globalAlpha = 1;
  c.drawImage(tmp, 0, 0);
}

export function iconSprite(name: string): string {
  if (!ICON_DEFS[name]) return "";
  return cached(`icon5-${name}`, 16, 16, (c) => drawIcon(c, name));
}

/** Icono como canvas cacheado para dibujarlo en el lienzo del refugio. */
export function iconCanvas(name: string): HTMLCanvasElement {
  return cachedCanvas(`icon4-${name}`, 16, 16, (c) => drawIcon(c, name));
}

// ------------------------------------------------------------------ orco
// Orco grande y detallado (48x56): musculoso, colmillos, sombreado por
// capas, chaleco del color de su sala y herramienta según el oficio.
// 4 frames de trabajo: el brazo de la herramienta describe un arco.

const SKINS: [string, string, string, string][] = [
  ["#b8f06e", "#6fca3a", "#3f8a26", "#256b1e"],
  ["#d4f57a", "#8fd94f", "#548c2e", "#35631f"],
  ["#7ae8a8", "#2ecc71", "#1e8a4d", "#145c33"],
];
const HAIRS = ["#201408", "#c23b2e", "#6b2d8f", "#e8c04a"];

function drawTool(c: Ctx, tool: RoomType | "paciente" | null, hx: number, hy: number, frame: number) {
  // v0.440: el paciente no lleva herramienta, lleva su bata.
  if (tool === "paciente") return;
  switch (tool) {
    case "taller":
      // Destornillador con engranaje girando.
      limb(c, hx, hy, hx + 7, hy - 9, 3, "#c22e3e");
      limb(c, hx + 6, hy - 8, hx + 11, hy - 13, 2, "#c9d9e6");
      ell(c, hx + 12, hy - 14, 3, 3, GOLD_D);
      ell(c, hx + 12, hy - 14, 1, 1, "#241407");
      if (frame % 2 === 0) R(c, hx + 15, hy - 17, 2, 2, "#ffcd3b");
      break;
    case "forja":
      limb(c, hx, hy, hx + 5, hy - 7, 3, WOOD_L);
      R(c, hx + 1, hy - 12, 10, 5, "#6b7f8f");
      R(c, hx + 1, hy - 12, 10, 2, "#c9d9e6");
      if (frame === 2) R(c, hx + 8, hy - 6, 2, 2, "#ffcd3b");
      break;
    case "entrenamiento":
      limb(c, hx, hy, hx + 8, hy - 11, 3, "#c9d9e6");
      R(c, hx + 7, hy - 13, 3, 3, "#eef6fc");
      limb(c, hx - 2, hy + 1, hx + 3, hy - 3, 2, GOLD_D);
      break;
    case "cocina":
      limb(c, hx, hy, hx + 4, hy - 8, 2, WOOD_XL);
      ell(c, hx + 5, hy - 10, 3, 3, "#9fb4c4");
      ell(c, hx + 5, hy - 10, 2, 2, "#d97c3f");
      break;
    case "destileria":
      R(c, hx + 1, hy - 11, 5, 9, "#2b7fd4");
      R(c, hx + 2, hy - 14, 3, 4, "#41a6f6");
      R(c, hx + 2, hy - 9, 2, 5, "#bdeaff");
      break;
    case "generador":
      limb(c, hx, hy, hx + 6, hy - 6, 3, "#9fb4c4");
      ell(c, hx + 8, hy - 8, 3, 3, "#c9d9e6");
      ell(c, hx + 8, hy - 8, 1, 1, "#33424f");
      if (frame % 2 === 0) R(c, hx + 10, hy - 13, 2, 4, "#ffcd3b");
      break;
    case "granja":
      R(c, hx, hy - 6, 8, 7, "#6b7f8f");
      R(c, hx, hy - 6, 8, 2, "#9fb4c4");
      limb(c, hx + 8, hy - 4, hx + 13, hy - 8, 2, "#48596a");
      if (frame % 2 === 1) {
        R(c, hx + 13, hy - 4, 1, 3, "#41a6f6");
        R(c, hx + 15, hy - 1, 1, 3, "#41a6f6");
      }
      break;
    case "biblioteca":
      R(c, hx - 2, hy - 10, 11, 9, "#7a1e2e");
      R(c, hx - 1, hy - 9, 9, 7, "#efe3c8");
      R(c, hx + 3, hy - 9, 1, 7, "#c9ae74");
      break;
    case "enfermeria":
    case "hospital":
      ell(c, hx + 4, hy - 6, 4, 4, "#c22e3e");
      R(c, hx + 3, hy - 13, 3, 4, "#bdeaff");
      R(c, hx + 2, hy - 8, 2, 2, "#ffb3ba");
      break;
    case "radio":
      limb(c, hx, hy, hx + 7, hy - 12, 2, "#9fb4c4");
      ell(c, hx + 8, hy - 13, 2, 2, "#e03a2e");
      if (frame % 2 === 0) {
        R(c, hx + 11, hy - 15, 2, 2, TURQ);
        R(c, hx + 13, hy - 12, 2, 2, TURQ_L);
      }
      break;
    case "almacen":
      R(c, hx - 3, hy - 9, 11, 9, WOOD);
      R(c, hx - 3, hy - 9, 11, 2, WOOD_L);
      R(c, hx + 1, hy - 9, 2, 9, WOOD_D);
      break;
    case "mina": {
      // Pico de minero: mango de madera y cabeza curva de acero.
      limb(c, hx, hy, hx + 6, hy - 10, 3, WOOD_L);
      for (let i = 0; i <= 6; i++) {
        R(c, hx - 2 + i * 2.2, hy - 13 + Math.abs(i - 3) * 1.1, 3, 3, "#9fb4c4");
        R(c, hx - 2 + i * 2.2, hy - 14 + Math.abs(i - 3) * 1.1, 3, 1, "#d7e6f2");
      }
      if (frame === 2) {
        R(c, hx + 12, hy - 6, 2, 2, "#5ce1ff");
        R(c, hx + 9, hy - 3, 2, 2, "#c084fc");
      }
      break;
    }
    case "fundicion": {
      // Tenazas con crisol de oro fundido brillando.
      limb(c, hx, hy, hx + 7, hy - 9, 2, "#48596a");
      limb(c, hx + 2, hy + 2, hx + 9, hy - 6, 2, "#33424f");
      ell(c, hx + 11, hy - 9, 5, 4, "#2c1a08");
      ell(c, hx + 11, hy - 11, 4, 2, frame % 2 ? "#ffcd3b" : "#fff3b0");
      if (frame === 2) {
        R(c, hx + 14, hy - 4, 2, 3, "#ffcd3b");
        R(c, hx + 10, hy - 1, 1, 2, "#ff8a3b");
      }
      break;
    }
    case "estar": {
      // Jarra de la sala de estar, brindis suave.
      R(c, hx + 1, hy - 9, 7, 9, "#8a5a2a");
      R(c, hx + 1, hy - 11, 7, 3, "#f4e3c0");
      R(c, hx + 8, hy - 7, 3, 5, "#6b4423");
      if (frame === 1) R(c, hx + 3, hy - 14, 2, 2, "#fff6e0");
      break;
    }
    case "torre": {
      // Catalejo de vigía apuntando a la mirilla de roca.
      limb(c, hx - 2, hy + 2, hx + 9, hy - 8, 5, "#8a5a2a");
      limb(c, hx + 6, hy - 6, hx + 13, hy - 12, 4, GOLD_D);
      ell(c, hx + 14, hy - 13, 3, 3, "#5ce1ff");
      ell(c, hx + 14, hy - 13, 1, 1, "#eafcff");
      if (frame % 2 === 0) R(c, hx + 17, hy - 16, 2, 2, "#ffcd75");
      break;
    }
    case "armeria": {
      // Espada recién forjada, filo brillando.
      limb(c, hx, hy, hx + 3, hy - 5, 3, WOOD_D);
      R(c, hx + 1, hy - 7, 7, 2, GOLD_D);
      limb(c, hx + 4, hy - 7, hx + 9, hy - 17, 3, "#c9d9e6");
      tri(c, hx + 7, hy - 21, 5, 6, "#eef6fc", false);
      if (frame === 2) R(c, hx + 12, hy - 14, 2, 2, "#fff");
      break;
    }
    case "invernadero": {
      // Maceta con brote bajo luz de cristal.
      R(c, hx, hy - 6, 9, 7, "#a8542a");
      R(c, hx - 1, hy - 8, 11, 3, "#c96a3a");
      limb(c, hx + 4, hy - 8, hx + 4, hy - 14, 2, "#38b764");
      ell(c, hx + 1, hy - 15, 3, 2, "#a7f070");
      ell(c, hx + 8, hy - 16, 3, 2, "#38b764");
      if (frame % 2 === 1) R(c, hx + 11, hy - 10, 1, 3, "#41a6f6");
      break;
    }
    case "laboratorio": {
      // Matraz burbujeante.
      tri(c, hx + 1, hy - 13, 9, 12, "#bdeaff");
      R(c, hx + 4, hy - 16, 3, 4, "#8fd0f0");
      ell(c, hx + 5, hy - 4, 4, 3, "#38b764");
      R(c, hx + 3, hy - 8 - (frame % 2) * 2, 2, 2, "#a7f070");
      R(c, hx + 7, hy - 6 - ((frame + 1) % 2) * 2, 2, 2, "#e879f9");
      break;
    }
    case "tesoreria": {
      // Bolsa de oro con moneda brillando.
      ell(c, hx + 5, hy - 5, 6, 6, "#8a6a3a");
      R(c, hx + 2, hy - 12, 6, 3, "#6b5226");
      ell(c, hx + 5, hy - 5, 2, 2, GOLD_L);
      if (frame === 1) R(c, hx + 11, hy - 12, 2, 2, "#ffcd3b");
      break;
    }
    case "guarderia": {
      // Biberón para la cría.
      R(c, hx + 2, hy - 12, 6, 10, "#e8dcc0");
      R(c, hx + 2, hy - 9, 6, 7, "#fff6e0");
      tri(c, hx + 3, hy - 16, 4, 4, "#ffb3d9", false);
      R(c, hx + 3, hy - 6, 4, 1, "#c9ae74");
      break;
    }
    case "templo": {
      // Incensario colgando, humo subiendo.
      limb(c, hx, hy, hx + 5, hy - 8, 1, GOLD_D);
      ell(c, hx + 6, hy - 4, 5, 4, GOLD_D);
      ell(c, hx + 6, hy - 7, 3, 2, "#ff8a3b");
      R(c, hx + 5, hy - 12 - (frame % 2) * 2, 2, 3, "#cdbcf5");
      R(c, hx + 8, hy - 15 - ((frame + 1) % 2) * 2, 2, 3, "#8fa3c9");
      break;
    }
    case "prision": {
      // Aro de llaves del carcelero.
      ell(c, hx + 4, hy - 8, 4, 4, "#9fb4c4");
      R(c, hx + 2, hy - 5, 2, 6, GOLD_D);
      R(c, hx + 2, hy, 3, 2, GOLD_D);
      R(c, hx + 6, hy - 5, 2, 5, "#c9d9e6");
      R(c, hx + 6, hy - 1, 3, 2, "#c9d9e6");
      if (frame % 2 === 0) R(c, hx + 10, hy - 10, 2, 2, "#ffcd75");
      break;
    }
    case "cerveceria": {
      // Jarra de cerveza de cueva con espuma.
      R(c, hx + 1, hy - 10, 8, 10, "#d98a2a");
      R(c, hx + 1, hy - 10, 2, 10, "#f2b83b");
      ell(c, hx + 5, hy - 11, 5, 3, "#fff6e0");
      R(c, hx + 9, hy - 8, 3, 6, "#8a5a2a");
      if (frame === 1) R(c, hx + 3, hy - 15, 2, 2, "#fff");
      break;
    }
    case "mayordomo": {
      // Bandeja de plata con campana de servicio y libro mayor.
      R(c, hx - 4, hy - 4, 17, 3, "#c9d9e6");
      R(c, hx - 4, hy - 4, 17, 1, "#eef6fc");
      ell(c, hx + 4, hy - 8, 6, 4, GOLD_D);
      ell(c, hx + 4, hy - 10, 4, 2, GOLD_L);
      R(c, hx + 3, hy - 14, 2, 3, GOLD_D);
      if (frame % 2 === 0) R(c, hx + 12, hy - 14, 2, 2, "#ffcd75");
      break;
    }
    case "dormitorio":
      break;
    default:
      // Sin sala (excavando): pico. Ninguna sala usa este caso.
      limb(c, hx, hy, hx + 5, hy - 6, 3, WOOD_L);
      for (let i = 0; i <= 6; i++) {
        R(c, hx + i * 1.6, hy - 11 + Math.abs(i - 3) * 0.8, 3, 3, "#9fb4c4");
      }
      break;
  }
}

// v0.583: "kick" = patada del propio orco en combate (antes
// solo salía una bota flotante despegada del cuerpo, orden
// del usuario: «el ataque de botas está mal debe hacerse
// animaciones con patadas del orco»). Frames: 0 guardia,
// 1 carga con la rodilla recogida, 2 pierna extendida con
// la bota al final, 3 bajada/recuperación.
export type OrcPose = "work" | "walk" | "rest" | "kick";

const HAND_PATHS: Record<string, [number, number][]> = {
  forja: [[36, 9], [42, 15], [40, 28], [34, 17]],
  taller: [[36, 10], [41, 16], [39, 27], [34, 18]],
  entrenamiento: [[33, 7], [43, 13], [41, 27], [32, 15]],
  cocina: [[38, 19], [42, 23], [38, 28], [34, 23]],
  granja: [[36, 17], [40, 21], [41, 26], [37, 22]],
  biblioteca: [[35, 25], [36, 26], [35, 25], [34, 26]],
  radio: [[38, 11], [40, 14], [38, 11], [36, 14]],
  enfermeria: [[37, 19], [40, 23], [37, 27], [34, 22]],
  hospital: [[37, 19], [40, 23], [37, 27], [34, 22]],
  generador: [[38, 15], [43, 21], [38, 28], [33, 21]],
  destileria: [[37, 15], [40, 18], [37, 22], [34, 18]],
  almacen: [[35, 26], [36, 27], [35, 26], [34, 27]],
  mina: [[36, 8], [42, 14], [40, 28], [34, 16]],
  fundicion: [[36, 12], [41, 17], [39, 27], [34, 18]],
  dormitorio: [[40, 38], [40, 38], [40, 38], [40, 38]],
  estar: [[37, 24], [39, 20], [37, 24], [35, 26]],
  torre: [[36, 18], [37, 15], [36, 18], [35, 20]],
  armeria: [[37, 22], [40, 16], [38, 26], [35, 20]],
  invernadero: [[37, 24], [39, 26], [37, 28], [35, 25]],
  laboratorio: [[37, 22], [39, 20], [37, 22], [35, 24]],
  tesoreria: [[37, 24], [38, 22], [37, 24], [36, 26]],
  guarderia: [[37, 23], [38, 21], [37, 23], [36, 25]],
  templo: [[36, 22], [39, 24], [36, 26], [34, 24]],
  prision: [[37, 24], [38, 22], [37, 25], [36, 23]],
  cerveceria: [[37, 24], [39, 19], [37, 24], [35, 26]],
  mayordomo: [[37, 23], [39, 21], [37, 23], [35, 25]],
  none: [[37, 14], [40, 20], [38, 28], [35, 21]],
};

function drawOrc(
  c: Ctx,
  skin: number,
  hair: number,
  shirt: string,
  frame: number,
  tool: RoomType | "paciente" | null,
  variant: number,
  pose: OrcPose,
) {
  const f = ((frame % 4) + 4) % 4;
  const [light, base, dark, shadow] = SKINS[skin % SKINS.length] ?? SKINS[0]!;
  const hairCol = HAIRS[hair % HAIRS.length] ?? HAIRS[0]!;
  const sleeping = tool === "dormitorio" && pose === "work";
  const walking = pose === "walk";
  const kicking = pose === "kick";
  // Descanso (break, v0.196): sentado y quieto, sin herramienta
  // ni animación de trabajo; el frame se ignora.
  const resting = pose === "rest";
  // Entrenamiento: alterna sentadillas (frames 0-3) y flexión de
  // bíceps con pesa de piedra (frames 4-7).
  const training = tool === "entrenamiento" && pose === "work";
  const curling = training && ((frame % 8) + 8) % 8 >= 4;
  const squatDepth = training && !curling ? [0, 3, 6, 3][f] ?? 0 : 0;
  const dy = (resting ? 5 : sleeping ? 1
    : kicking ? [1, 3, 0, 1][f] ?? 0
    : walking ? [0, 1, 0, 1][f] ?? 0 : [0, 1, 1, 0][f] ?? 0) + squatDepth;
  // Al patear el tronco se echa atrás como contrapeso.
  const lean = kicking ? [0, -1, -2, -1][f] ?? 0 : walking ? 1 : 0;

  // Piernas: zancada con balanceo al caminar, firmes al trabajar.
  if (kicking) {
    // Patada (v0.583): pierna de apoyo flexionada y pierna
    // derecha que se recoge, se extiende hacia el enemigo
    // (+x) con la bota al final y baja. La bota va PEGADA a
    // la pierna, con suela y brillo, nunca flotando sola.
    const hipY = 40 + dy;
    // Apoyo izquierdo (detrás), rodilla flexionada.
    limb(c, 19 + lean, hipY, 15, 46, 8, "#4a3418");
    limb(c, 15, 46, 14, 50, 7, "#4a3418");
    limb(c, 19 + lean, hipY, 16, 45, 3, "#5f4522");
    R(c, 9, 49, 11, 5, "#241407");
    R(c, 9, 49, 11, 2, "#4a3418");
    // Pierna que patea según la fase.
    const knee: [number, number][] = [[34, 45], [41, 32], [38, 34], [37, 42]];
    const foot: [number, number][] = [[36, 49], [39, 42], [45, 31], [44, 47]];
    const [kx, ky] = knee[f] ?? knee[0]!;
    const [fx, fy] = foot[f] ?? foot[0]!;
    limb(c, 29 + lean, hipY - 1, kx, ky, 8, "#3d2a12");
    limb(c, kx, ky, fx, fy, 7, "#3d2a12");
    limb(c, 29 + lean, hipY - 2, kx, ky - 1, 3, "#5f4522");
    limb(c, kx, ky - 1, fx, fy - 1, 3, "#5f4522");
    // Bota al final de la pierna: caña, punta y suela gruesa.
    if (f === 2) {
      // Extendida: suela de frente hacia el enemigo.
      R(c, fx - 3, fy - 5, 6, 11, "#241407");
      R(c, fx - 3, fy - 5, 6, 3, "#4a3418");
      R(c, fx + 1, fy - 5, 2, 11, "#0f0802");
      R(c, fx - 2, fy - 3, 2, 2, "#8a5a2a");
      R(c, fx - 2, fy + 1, 2, 2, "#8a5a2a");
    } else if (f === 1) {
      // Rodilla recogida: bota colgando bajo la espinilla.
      R(c, fx - 4, fy - 2, 11, 5, "#241407");
      R(c, fx - 4, fy - 2, 11, 2, "#4a3418");
      R(c, fx + 4, fy - 2, 3, 5, "#0f0802");
    } else {
      R(c, fx - 5, fy - 1, 11, 5, "#241407");
      R(c, fx - 5, fy - 1, 11, 2, "#4a3418");
      R(c, fx + 3, fy - 1, 3, 5, "#0f0802");
    }
  } else if (walking) {
    const swing = [7, 2, -7, -2][f] ?? 0;
    const liftA = f === 1 ? 3 : 0;
    const liftB = f === 3 ? 3 : 0;
    limb(c, 20, 40 + dy, 19 + swing, 50 - liftA, 8, "#3d2a12");
    limb(c, 29, 40 + dy, 29 - swing, 50 - liftB, 8, "#2c1e0c");
    limb(c, 20, 40 + dy, 19 + swing, 49 - liftA, 3, "#5f4522");
    R(c, 14 + swing, 49 - liftA, 11, 5, "#241407");
    R(c, 24 - swing, 49 - liftB, 11, 5, "#1a0e04");
    R(c, 14 + swing, 49 - liftA, 11, 2, "#4a3418");
    R(c, 24 - swing, 49 - liftB, 11, 2, "#3d2a12");
  } else if (resting) {
    // Sentado en el suelo: muslos horizontales, botas al frente.
    limb(c, 19, 43, 10, 49, 9, "#4a3418");
    limb(c, 30, 43, 39, 49, 9, "#3d2a12");
    limb(c, 19, 42, 11, 48, 3, "#5f4522");
    R(c, 5, 49, 11, 5, "#241407");
    R(c, 33, 49, 11, 5, "#1a0e04");
    R(c, 5, 49, 11, 2, "#4a3418");
    R(c, 33, 49, 11, 2, "#3d2a12");
  } else if (squatDepth > 0) {
    // Sentadilla: muslos diagonales, rodillas fuera, pies firmes.
    const kneeY = 43 + squatDepth * 0.5;
    limb(c, 19, 40 + dy, 11, kneeY, 9, "#4a3418");
    limb(c, 30, 40 + dy, 38, kneeY, 9, "#3d2a12");
    limb(c, 11, kneeY, 15, 50, 7, "#4a3418");
    limb(c, 38, kneeY, 34, 50, 7, "#3d2a12");
    limb(c, 19, 40 + dy, 12, kneeY - 1, 3, "#5f4522");
    R(c, 10, 49, 11, 5, "#241407");
    R(c, 28, 49, 11, 5, "#1a0e04");
    R(c, 10, 49, 11, 2, "#4a3418");
    R(c, 28, 49, 11, 2, "#3d2a12");
  } else {
    R(c, 16, 40, 7, 10, "#4a3418");
    R(c, 26, 40, 7, 10, "#3d2a12");
    R(c, 16, 40, 7, 2, "#5f4522");
    R(c, 17, 43, 2, 6, "#5f4522");
    R(c, 14, 49, 10, 5, "#241407");
    R(c, 25, 49, 10, 5, "#1a0e04");
    R(c, 14, 49, 10, 2, "#4a3418");
    R(c, 25, 49, 10, 2, "#3d2a12");
  }

  // Torso musculoso con sombreado en 3 tonos + chaleco de la sala.
  R(c, 15 + lean, 24 + dy, 19, 15, base);
  R(c, 15 + lean, 24 + dy, 9, 15, light);
  R(c, 29 + lean, 24 + dy, 5, 15, dark);
  ell(c, 20 + lean, 29 + dy, 4, 3, light);
  ell(c, 29 + lean, 29 + dy, 4, 3, base);
  R(c, 24 + lean, 27 + dy, 1, 9, dark);
  R(c, 20 + lean, 33 + dy, 9, 1, dark);
  R(c, 20 + lean, 36 + dy, 9, 1, dark);
  R(c, 21 + lean, 30 + dy, 7, 1, shadow);
  R(c, 12 + lean, 23 + dy, 6, 16, shirt);
  R(c, 31 + lean, 23 + dy, 6, 16, shirt);
  R(c, 12 + lean, 23 + dy, 6, 3, "#00000055");
  R(c, 31 + lean, 23 + dy, 6, 3, "#00000055");
  R(c, 13 + lean, 26 + dy, 1, 12, "#ffffff33");
  R(c, 17 + lean, 23 + dy, 1, 16, GOLD_D);
  R(c, 31 + lean, 23 + dy, 1, 16, GOLD_D);

  // Ropa propia de cada oficio (en descanso, sin uniforme).
  if (resting) {
    // nada: solo el chaleco de la sala
  } else if (tool === "paciente") {
    // Bata de paciente (v0.440): blanca azulada, cruz roja,
    // bolsillo y ribete; distinta del uniforme de médico.
    R(c, 16 + lean, 24 + dy, 17, 15, "#dfeef5");
    R(c, 16 + lean, 24 + dy, 17, 2, "#ffffff");
    R(c, 16 + lean, 37 + dy, 17, 2, "#9fc6d8");
    R(c, 24 + lean, 26 + dy, 1, 11, "#b8d4e2");
    R(c, 27 + lean, 29 + dy, 3, 7, "#c22e3e");
    R(c, 25 + lean, 31 + dy, 7, 3, "#c22e3e");
    R(c, 18 + lean, 33 + dy, 4, 4, "#cfe4ee");
  } else if (tool === "cocina") {
    R(c, 18 + lean, 27 + dy, 13, 12, "#e8dcc0");
    R(c, 18 + lean, 27 + dy, 13, 2, "#fff6e0");
    R(c, 21 + lean, 32 + dy, 3, 3, "#b6542a");
    R(c, 26 + lean, 35 + dy, 2, 2, "#37955f");
  } else if (tool === "mina") {
    R(c, 17 + lean, 26 + dy, 15, 13, "#5a3a1a");
    R(c, 17 + lean, 26 + dy, 15, 2, "#7a5226");
    R(c, 19 + lean, 32 + dy, 4, 4, "#3d2810");
    R(c, 27 + lean, 32 + dy, 4, 4, "#3d2810");
    R(c, 20 + lean, 33 + dy, 2, 2, "#5ce1ff");
    R(c, 28 + lean, 33 + dy, 2, 2, "#c084fc");
  } else if (tool === "fundicion") {
    // Delantal oscuro con ribete y bolsillo de oro.
    R(c, 17 + lean, 26 + dy, 15, 13, "#3a2410");
    R(c, 17 + lean, 26 + dy, 15, 2, GOLD_D);
    R(c, 21 + lean, 32 + dy, 7, 5, "#241407");
    R(c, 23 + lean, 33 + dy, 3, 2, GOLD_L);
  } else if (tool === "forja") {
    R(c, 17 + lean, 26 + dy, 15, 13, "#4a2a16");
    R(c, 17 + lean, 26 + dy, 15, 2, "#6b3f1d");
    R(c, 22 + lean, 31 + dy, 5, 4, "#2c1a08");
  } else if (tool === "biblioteca" || tool === "radio") {
    limb(c, 18 + lean, 24 + dy, 24 + lean, 32 + dy, 2, GOLD);
    limb(c, 31 + lean, 24 + dy, 25 + lean, 32 + dy, 2, GOLD);
    ell(c, 24 + lean, 34 + dy, 2, 2, tool === "radio" ? TURQ : "#6b2d8f");
  } else if (tool === "enfermeria" || tool === "hospital") {
    limb(c, 16 + lean, 25 + dy, 33 + lean, 37 + dy, 5, "#e8e0cc");
    R(c, 23 + lean, 29 + dy, 3, 7, "#c22e3e");
    R(c, 21 + lean, 31 + dy, 7, 3, "#c22e3e");
  } else if (tool === "destileria") {
    R(c, 17 + lean, 23 + dy, 15, 4, "#2b7fd4");
    R(c, 28 + lean, 27 + dy, 4, 7, "#1e5a9e");
  } else if (tool === "taller" || tool === "almacen") {
    R(c, 15 + lean, 34 + dy, 5, 5, "#6b3f1d");
    R(c, 29 + lean, 34 + dy, 5, 5, "#6b3f1d");
    R(c, 16 + lean, 35 + dy, 3, 2, "#9fb4c4");
  } else if (tool === "torre") {
    // Capa oscura de vigía con broche de campana.
    R(c, 12 + lean, 23 + dy, 5, 15, "#2c2a4a");
    R(c, 32 + lean, 23 + dy, 5, 15, "#2c2a4a");
    ell(c, 24 + lean, 27 + dy, 2, 2, GOLD_L);
    R(c, 18 + lean, 31 + dy, 12, 2, "#3d3a63");
  } else if (tool === "armeria") {
    // Peto de placas con remaches.
    R(c, 17 + lean, 25 + dy, 15, 13, "#6b7f8f");
    R(c, 17 + lean, 25 + dy, 15, 3, "#9fb4c4");
    R(c, 17 + lean, 31 + dy, 15, 2, "#48596a");
    R(c, 19 + lean, 27 + dy, 2, 2, "#d7e6f2");
    R(c, 28 + lean, 27 + dy, 2, 2, "#d7e6f2");
    R(c, 23 + lean, 34 + dy, 3, 3, GOLD_D);
  } else if (tool === "invernadero" || tool === "granja") {
    // Delantal verde con bolsillo de semillas.
    R(c, 18 + lean, 27 + dy, 13, 12, "#2e6b34");
    R(c, 18 + lean, 27 + dy, 13, 2, "#38b764");
    R(c, 21 + lean, 33 + dy, 7, 4, "#1e4a24");
    R(c, 23 + lean, 34 + dy, 3, 2, "#a7f070");
  } else if (tool === "laboratorio") {
    // Bata blanca con bolsillo y frasco.
    R(c, 16 + lean, 24 + dy, 17, 15, "#e8e4da");
    R(c, 16 + lean, 24 + dy, 17, 2, "#fff");
    R(c, 24 + lean, 26 + dy, 1, 13, "#b8b2a4");
    R(c, 27 + lean, 32 + dy, 4, 5, "#38b764");
    R(c, 19 + lean, 33 + dy, 4, 1, "#c22e3e");
  } else if (tool === "tesoreria") {
    // Chaleco elegante con cadena de oro.
    R(c, 17 + lean, 25 + dy, 15, 13, "#4a2d6b");
    R(c, 17 + lean, 25 + dy, 15, 2, GOLD_D);
    limb(c, 19 + lean, 28 + dy, 24 + lean, 34 + dy, 2, GOLD);
    limb(c, 30 + lean, 28 + dy, 25 + lean, 34 + dy, 2, GOLD);
    ell(c, 24 + lean, 35 + dy, 2, 2, GOLD_L);
  } else if (tool === "guarderia") {
    // Delantal suave con corazón.
    R(c, 18 + lean, 27 + dy, 13, 12, "#e8c8d8");
    R(c, 18 + lean, 27 + dy, 13, 2, "#fff0f6");
    ell(c, 24 + lean, 32 + dy, 3, 3, "#e879a8");
    tri(c, 21 + lean, 33 + dy, 6, 5, "#e879a8");
  } else if (tool === "templo") {
    // Túnica morada con símbolo dorado.
    R(c, 16 + lean, 24 + dy, 17, 15, "#4a2d8f");
    R(c, 16 + lean, 24 + dy, 17, 2, "#6b2d8f");
    R(c, 23 + lean, 28 + dy, 3, 7, GOLD);
    R(c, 21 + lean, 30 + dy, 7, 3, GOLD);
  } else if (tool === "prision") {
    // Uniforme oscuro de carcelero con placa.
    R(c, 17 + lean, 25 + dy, 15, 13, "#2e2e3e");
    R(c, 17 + lean, 25 + dy, 15, 2, "#48596a");
    ell(c, 20 + lean, 29 + dy, 2, 2, GOLD_L);
    R(c, 26 + lean, 33 + dy, 5, 4, "#1a1a28");
  } else if (tool === "cerveceria") {
    // Delantal cervecero con jarra bordada.
    R(c, 18 + lean, 27 + dy, 13, 12, "#6b4423");
    R(c, 18 + lean, 27 + dy, 13, 2, "#8a5a2a");
    R(c, 22 + lean, 32 + dy, 5, 5, "#d98a2a");
    ell(c, 24 + lean, 31 + dy, 3, 2, "#fff6e0");
  } else if (tool === "estar") {
    // Bufanda de descanso.
    R(c, 17 + lean, 24 + dy, 15, 4, "#c96a3a");
    R(c, 27 + lean, 28 + dy, 4, 8, "#a8542a");
    R(c, 27 + lean, 34 + dy, 4, 2, "#ffcd75");
  } else if (tool === "mayordomo") {
    // Chaqué oscuro de mayordomo: camisa blanca, pajarita
    // negra, chaleco gris y cadena del reloj de bolsillo.
    R(c, 16 + lean, 24 + dy, 17, 15, "#1c1c2e");
    R(c, 16 + lean, 24 + dy, 17, 2, "#2e2e44");
    R(c, 21 + lean, 24 + dy, 7, 10, "#f4f4f4");
    R(c, 23 + lean, 27 + dy, 3, 7, "#8a8aa8");
    R(c, 20 + lean, 24 + dy, 3, 3, "#0b0820");
    R(c, 26 + lean, 24 + dy, 3, 3, "#0b0820");
    limb(c, 20 + lean, 32 + dy, 26 + lean, 37 + dy, 1, GOLD);
    ell(c, 27 + lean, 38 + dy, 2, 2, GOLD_L);
    R(c, 18 + lean, 35 + dy, 4, 3, "#f4f4f4");
  } else if (tool === "generador") {
    // Chaleco reflectante del electricista.
    R(c, 17 + lean, 26 + dy, 15, 12, "#d8a00c");
    R(c, 17 + lean, 29 + dy, 15, 2, "#e8e4da");
    R(c, 17 + lean, 34 + dy, 15, 2, "#e8e4da");
  }

  // Cinturón con hebilla.
  R(c, 14 + lean, 38 + dy, 21, 4, WOOD_D);
  R(c, 22 + lean, 38 + dy, 5, 4, GOLD);
  R(c, 23 + lean, 39 + dy, 3, 2, GOLD_D);

  // Brazo izquierdo: balanceo contrario al caminar.
  const curlHandL: [number, number][] = [[9, 41], [6, 35], [11, 29], [6, 35]];
  // Patada: puños en guardia y brazo izquierdo atrás como
  // contrapeso al extender la pierna.
  const kickHandL: [number, number][] = [[12, 27], [8, 33], [6, 28], [10, 29]];
  const leftHand: [number, number] = resting
    ? [11, 43]
    : kicking
    ? kickHandL[f]!
    : walking
    ? [10 + ([-6, -2, 6, 2][f] ?? 0), 37]
    : curling
      ? curlHandL[f]!
      : squatDepth > 0
        ? [5, 31]
        : [9, 37];
  limb(c, 14 + lean, 27 + dy, leftHand[0], leftHand[1] + dy, 9, shadow);
  limb(c, 14 + lean, 27 + dy, leftHand[0], leftHand[1] + dy, 7, base);
  limb(c, 13 + lean, 27 + dy, leftHand[0], leftHand[1] + dy - 1, 3, light);
  ell(c, leftHand[0], leftHand[1] + dy + 2, 4, 4, base);
  ell(c, leftHand[0] - 1, leftHand[1] + dy + 1, 2, 2, light);
  if (variant % 4 === 2) {
    // Hombrera de hierro + brazalete.
    ell(c, 13 + lean, 25 + dy, 6, 5, "#6b7f8f");
    ell(c, 12 + lean, 24 + dy, 4, 3, "#c9d9e6");
    R(c, 8, 32 + dy, 6, 3, GOLD_D);
  }
  if (tool === "entrenamiento" && !resting) R(c, 7, 34 + dy, 6, 3, "#c22e3e");

  // Brazo derecho: arco de trabajo por oficio o balanceo al caminar.
  const path = HAND_PATHS[tool ?? "none"] ?? HAND_PATHS.none!;
  const curlHandR: [number, number][] = [[40, 41], [43, 35], [38, 29], [43, 35]];
  const kickHandR: [number, number][] = [[38, 25], [33, 37], [35, 31], [37, 27]];
  const [hx, hy] = resting
    ? [38, 43]
    : kicking
    ? kickHandR[f]!
    : walking
    ? [38 + ([6, 2, -6, -2][f] ?? 0), 36]
    : curling
      ? curlHandR[f]!
      : squatDepth > 0
        ? [44, 31]
        : path[f] ?? path[0]!;
  limb(c, 34 + lean, 27 + dy, hx, hy + dy, 9, shadow);
  limb(c, 34 + lean, 27 + dy, hx, hy + dy, 7, base);
  limb(c, 34 + lean, 26 + dy, hx, hy + dy - 1, 3, light);
  ell(c, 35 + lean, 26 + dy, 5, 4, base);
  ell(c, hx, hy + dy, 4, 4, base);
  ell(c, hx - 1, hy + dy - 1, 2, 2, light);
  if (tool === "generador" && !resting) R(c, hx - 3, hy + dy - 3, 6, 3, "#e8c04a");
  if (training) {
    // Bíceps marcados al flexionar; pesas de piedra en ambas manos.
    if (curling && f === 2) {
      ell(c, 12, 29 + dy, 5, 5, base);
      ell(c, 37, 29 + dy, 5, 5, base);
      ell(c, 11, 28 + dy, 3, 3, light);
      ell(c, 36, 28 + dy, 3, 3, light);
    }
    if (curling) {
      for (const [wx, wy] of [leftHand, [hx, hy] as [number, number]]) {
        const y = wy + dy;
        R(c, wx - 6, y - 2, 12, 3, "#6b4423"); // barra de madera
        R(c, wx - 8, y - 5, 4, 9, "#566c9e"); // piedra izquierda
        R(c, wx + 4, y - 5, 4, 9, "#48596a"); // piedra derecha
        R(c, wx - 8, y - 5, 4, 2, "#a8b8e8");
        R(c, wx + 4, y - 5, 4, 2, "#8fa3c9");
        R(c, wx - 7, y + 1, 2, 2, "#5ce1ff");
      }
    }
    // Gotas de esfuerzo en el punto más bajo/alto del ejercicio.
    if ((squatDepth >= 6) || (curling && f === 2)) {
      R(c, 8, 6 + dy, 2, 3, "#bdeaff");
      R(c, 39, 4 + dy, 2, 3, "#bdeaff");
      R(c, 43, 9 + dy, 2, 3, "#5ce1ff");
    }
  } else if (!walking && !resting && !kicking) drawTool(c, tool, hx, hy + dy, f);
  else if (tool === "almacen" || tool === "biblioteca") drawTool(c, tool, hx, hy + dy, 0);

  // Cabeza grande: orejas, ceño, colmillos, sombreado por capas.
  tri(c, 3 + lean, 9 + dy, 9, 9, dark);
  tri(c, 5 + lean, 11 + dy, 5, 6, "#8a4a3a");
  tri(c, 36 + lean, 9 + dy, 9, 9, dark);
  tri(c, 38 + lean, 11 + dy, 5, 6, "#8a4a3a");
  R(c, 19 + lean, 20 + dy, 11, 5, dark);
  ell(c, 24 + lean, 13 + dy, 12, 11, dark);
  ell(c, 23 + lean, 12 + dy, 11, 10, base);
  ell(c, 19 + lean, 10 + dy, 6, 6, light);
  R(c, 13 + lean, 17 + dy, 22, 6, base);
  R(c, 13 + lean, 17 + dy, 10, 6, light);
  R(c, 29 + lean, 17 + dy, 6, 6, dark);
  R(c, 16 + lean, 22 + dy, 16, 2, dark);
  limb(c, 14 + lean, 11 + dy, 21 + lean, 13 + dy, 3, shadow);
  limb(c, 34 + lean, 11 + dy, 27 + lean, 13 + dy, 3, shadow);
  if (sleeping || resting) {
    R(c, 16 + lean, 14 + dy, 5, 1, shadow);
    R(c, 27 + lean, 14 + dy, 5, 1, shadow);
  } else {
    R(c, 16 + lean, 13 + dy, 4, 3, "#1a0e04");
    R(c, 28 + lean, 13 + dy, 4, 3, "#1a0e04");
    R(c, 17 + lean, 14 + dy, 2, 2, "#e03a2e");
    R(c, 29 + lean, 14 + dy, 2, 2, "#e03a2e");
    R(c, 17 + lean, 14 + dy, 1, 1, "#fff");
    R(c, 29 + lean, 14 + dy, 1, 1, "#fff");
  }
  R(c, 22 + lean, 15 + dy, 4, 3, dark);
  R(c, 22 + lean, 17 + dy, 1, 1, shadow);
  R(c, 25 + lean, 17 + dy, 1, 1, shadow);
  R(c, 17 + lean, 20 + dy, 14, 3, "#2c1a08");
  R(c, 20 + lean, 20 + dy, 3, 1, BONE);
  R(c, 26 + lean, 20 + dy, 3, 1, BONE);
  tri(c, 16 + lean, 15 + dy, 4, 7, BONE, false);
  tri(c, 28 + lean, 15 + dy, 4, 7, BONE, false);

  // Variación entre orcos: cicatriz, collar de colmillos, anillo nasal.
  if (variant % 4 === 0) {
    limb(c, 30 + lean, 9 + dy, 33 + lean, 15 + dy, 1, "#d8e8b0");
    R(c, 10 + lean, 17 + dy, 2, 3, GOLD);
  } else if (variant % 4 === 1) {
    for (let i = 0; i < 4; i++) tri(c, 19 + lean + i * 3, 24 + dy, 3, 5, BONE);
  } else if (variant % 4 === 3) {
    R(c, 23 + lean, 18 + dy, 3, 2, GOLD);
    R(c, 15 + lean, 10 + dy, 2, 2, "#c9d9e6");
  }

  // Pelo según variante.
  const style = hair % 4;
  if (style === 0) {
    for (let i = 0; i < 5; i++) tri(c, 19 + lean + i * 2, -1 + dy + (i % 2), 4, 7, hairCol, false);
    R(c, 20 + lean, 3 + dy, 9, 3, hairCol);
  } else if (style === 1) {
    ell(c, 24 + lean, 4 + dy, 11, 4, hairCol);
    R(c, 13 + lean, 4 + dy, 22, 3, hairCol);
  } else if (style === 2) {
    R(c, 12 + lean, 6 + dy, 4, 8, hairCol);
    R(c, 32 + lean, 6 + dy, 4, 8, hairCol);
    R(c, 14 + lean, 3 + dy, 20, 3, "#c22e3e");
    R(c, 32 + lean, 4 + dy, 4, 6, "#9e2233");
  } else {
    R(c, 11 + lean, 4 + dy, 5, 14, hairCol);
    R(c, 32 + lean, 4 + dy, 5, 14, hairCol);
    ell(c, 24 + lean, 4 + dy, 11, 4, hairCol);
  }

  // Sombrero / gorro / auriculares por oficio.
  if (tool === "granja" && !sleeping && !resting) {
    ell(c, 24 + lean, 5 + dy, 14, 3, "#c9a84a");
    ell(c, 24 + lean, 3 + dy, 8, 4, "#e8c04a");
    R(c, 17 + lean, 4 + dy, 14, 2, "#8a6a2a");
  } else if (tool === "dormitorio" && !resting) {
    tri(c, 15 + lean, -2 + dy, 16, 9, "#6b2d8f", false);
    R(c, 14 + lean, 5 + dy, 20, 3, "#53216e");
    ell(c, 31 + lean, 0 + dy, 3, 3, "#e8dcc0");
  } else if (tool === "mina" && !resting) {
    // Casco amarillo de minero con lámpara frontal encendida.
    ell(c, 24 + lean, 5 + dy, 13, 5, "#e8a00c");
    ell(c, 24 + lean, 4 + dy, 11, 4, "#ffcd3b");
    R(c, 11 + lean, 7 + dy, 26, 3, "#b97e1e");
    R(c, 21 + lean, 1 + dy, 6, 5, "#48596a");
    ell(c, 24 + lean, 3 + dy, 3, 3, "#fff3b0");
    c.globalAlpha = 0.35;
    ell(c, 24 + lean, 3 + dy, 6, 5, "#ffcd75");
    c.globalAlpha = 1;
  } else if (tool === "radio" && !resting) {
    limb(c, 13 + lean, 12 + dy, 16 + lean, 3 + dy, 3, "#33424f");
    limb(c, 35 + lean, 12 + dy, 32 + lean, 3 + dy, 3, "#33424f");
    R(c, 10 + lean, 10 + dy, 5, 7, "#48596a");
    R(c, 33 + lean, 10 + dy, 5, 7, "#48596a");
    limb(c, 35 + lean, 17 + dy, 30 + lean, 20 + dy, 2, "#33424f");
    R(c, 28 + lean, 19 + dy, 3, 3, "#e03a2e");
  } else if (!resting && tool === "paciente") {
    // Venda en la cabeza con nudo y cruz pequeña.
    R(c, 13 + lean, 4 + dy, 22, 6, "#f4efe2");
    R(c, 13 + lean, 4 + dy, 22, 2, "#ffffff");
    R(c, 13 + lean, 8 + dy, 22, 2, "#d8cfb8");
    R(c, 32 + lean, 2 + dy, 4, 4, "#e8dcc0");
    R(c, 19 + lean, 5 + dy, 2, 4, "#c22e3e");
    R(c, 18 + lean, 6 + dy, 4, 2, "#c22e3e");
  } else if (!resting && tool === "cocina") {
    // Gorro de cocinero.
    ell(c, 19 + lean, 2 + dy, 6, 5, "#f4efe2");
    ell(c, 29 + lean, 2 + dy, 6, 5, "#f4efe2");
    ell(c, 24 + lean, 0 + dy, 7, 5, "#fffaf0");
    R(c, 15 + lean, 5 + dy, 18, 4, "#e8dcc0");
  } else if (!resting && (tool === "enfermeria" || tool === "hospital")) {
    // Cofia con cruz roja.
    R(c, 16 + lean, 2 + dy, 16, 6, "#f4efe2");
    R(c, 16 + lean, 2 + dy, 16, 2, "#fff");
    R(c, 23 + lean, 3 + dy, 2, 4, "#c22e3e");
    R(c, 22 + lean, 4 + dy, 4, 2, "#c22e3e");
  } else if (!resting && tool === "biblioteca") {
    // Gafas de lector.
    ell(c, 18 + lean, 14 + dy, 4, 3, "#bdeaff88");
    ell(c, 30 + lean, 14 + dy, 4, 3, "#bdeaff88");
    limb(c, 21 + lean, 13 + dy, 27 + lean, 13 + dy, 1, "#33424f");
  } else if (!resting && (tool === "laboratorio" || tool === "destileria" || tool === "fundicion" || tool === "taller")) {
    // Gafas de seguridad sobre la frente.
    R(c, 14 + lean, 6 + dy, 20, 3, "#33424f");
    R(c, 16 + lean, 5 + dy, 7, 5, "#5ce1ff");
    R(c, 25 + lean, 5 + dy, 7, 5, "#5ce1ff");
    R(c, 17 + lean, 6 + dy, 3, 2, "#eafcff");
    R(c, 26 + lean, 6 + dy, 3, 2, "#eafcff");
  } else if (!resting && tool === "forja") {
    // Pañuelo de herrero.
    R(c, 13 + lean, 5 + dy, 22, 4, "#c22e3e");
    tri(c, 33 + lean, 6 + dy, 6, 7, "#9e2233");
    R(c, 20 + lean, 6 + dy, 3, 2, "#ff8fa3");
  } else if (!resting && tool === "entrenamiento") {
    // Cinta deportiva.
    R(c, 13 + lean, 7 + dy, 22, 4, "#c22e3e");
    R(c, 13 + lean, 8 + dy, 22, 1, "#fff");
    tri(c, 33 + lean, 8 + dy, 6, 6, "#9e2233");
  } else if (!resting && tool === "torre") {
    // Capucha de vigía.
    ell(c, 24 + lean, 6 + dy, 13, 6, "#2c2a4a");
    R(c, 12 + lean, 8 + dy, 5, 9, "#2c2a4a");
    R(c, 31 + lean, 8 + dy, 5, 9, "#2c2a4a");
    R(c, 20 + lean, 3 + dy, 8, 2, "#3d3a63");
  } else if (!resting && tool === "armeria") {
    // Casco con cresta.
    ell(c, 24 + lean, 6 + dy, 12, 5, "#6b7f8f");
    R(c, 12 + lean, 8 + dy, 24, 3, "#48596a");
    for (let i = 0; i < 5; i++) tri(c, 17 + lean + i * 3, -3 + dy, 4, 6, "#c22e3e", false);
  } else if (!resting && tool === "invernadero") {
    // Corona de hojas.
    for (let i = 0; i < 5; i++) ell(c, 15 + lean + i * 4, 5 + dy - (i % 2) * 2, 3, 2, i % 2 ? "#38b764" : "#a7f070");
    ell(c, 24 + lean, 2 + dy, 2, 2, "#ffb3d9");
  } else if (!resting && tool === "tesoreria") {
    // Monóculo dorado.
    ell(c, 30 + lean, 14 + dy, 4, 3, "#ffcd7588");
    limb(c, 33 + lean, 16 + dy, 34 + lean, 22 + dy, 1, GOLD_D);
  } else if (!resting && tool === "guarderia") {
    // Lazo suave.
    tri(c, 14 + lean, 2 + dy, 8, 6, "#ffb3d9");
    tri(c, 26 + lean, 2 + dy, 8, 6, "#ffb3d9");
    ell(c, 24 + lean, 5 + dy, 3, 3, "#e879a8");
  } else if (!resting && tool === "templo") {
    // Capucha de templo con ribete dorado.
    ell(c, 24 + lean, 6 + dy, 13, 6, "#4a2d8f");
    R(c, 12 + lean, 8 + dy, 5, 10, "#4a2d8f");
    R(c, 31 + lean, 8 + dy, 5, 10, "#4a2d8f");
    R(c, 18 + lean, 2 + dy, 12, 2, GOLD_D);
  } else if (!resting && tool === "prision") {
    // Gorra de carcelero con placa.
    ell(c, 24 + lean, 6 + dy, 12, 5, "#2e2e3e");
    R(c, 12 + lean, 9 + dy, 24, 3, "#1a1a28");
    ell(c, 24 + lean, 5 + dy, 2, 2, GOLD_L);
  } else if (!resting && tool === "cerveceria") {
    // Gorro cervecero con espuma.
    R(c, 15 + lean, 4 + dy, 18, 5, "#6b4423");
    ell(c, 19 + lean, 3 + dy, 5, 3, "#fff6e0");
    ell(c, 28 + lean, 2 + dy, 6, 4, "#fff6e0");
  } else if (!resting && (tool === "generador" || tool === "almacen")) {
    // Gorra de trabajo con visera.
    ell(c, 24 + lean, 6 + dy, 12, 5, tool === "generador" ? "#d8a00c" : "#5a6b3a");
    R(c, 30 + lean, 9 + dy, 10, 3, tool === "generador" ? "#b97e1e" : "#43522c");
  } else if (!resting && tool === "estar") {
    // Gorro de lana de descanso.
    ell(c, 24 + lean, 6 + dy, 12, 5, "#c96a3a");
    R(c, 13 + lean, 9 + dy, 22, 3, "#a8542a");
    ell(c, 24 + lean, 1 + dy, 3, 3, "#ffcd75");
  }
}

export function orcSpriteCanvas(
  skin: number,
  hair: number,
  shirt: string,
  frame: number,
  tool: RoomType | "paciente" | null = null,
  variant = 0,
  pose: OrcPose = "work",
): HTMLCanvasElement {
  const f = pose === "rest"
    ? 0
    : tool === "entrenamiento" && pose === "work"
      ? ((frame % 8) + 8) % 8
      : ((frame % 4) + 4) % 4;
  return cachedCanvas(
    `orc7-${skin}-${hair}-${shirt}-${f}-${tool ?? "none"}-${variant % 4}-${pose}`,
    48,
    56,
    (c) => {
      // Contorno oscuro chunky: silueta limpia neo-retro sobre la cueva.
      const tmp = document.createElement("canvas");
      tmp.width = 48;
      tmp.height = 56;
      const tc = tmp.getContext("2d");
      if (!tc) {
        drawOrc(c, skin, hair, shirt, f, tool, variant, pose);
        return;
      }
      drawOrc(tc, skin, hair, shirt, f, tool, variant, pose);
      c.filter = "brightness(0)";
      c.globalAlpha = 0.88;
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
        c.drawImage(tmp, ox, oy);
      }
      c.filter = "none";
      c.globalAlpha = 1;
      c.drawImage(tmp, 0, 0);
    },
  );
}

export function orcSprite(
  skin: number,
  hair: number,
  shirt: string,
  frame: number,
  tool: RoomType | "paciente" | null = null,
  variant = 0,
  pose: OrcPose = "work",
): string {
  const f = pose === "rest" ? 0 : ((frame % 4) + 4) % 4;
  const key = `orc7-${skin}-${hair}-${shirt}-${f}-${tool ?? "none"}-${variant % 4}-${pose}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const url = orcSpriteCanvas(skin, hair, shirt, f, tool, variant, pose).toDataURL("image/png");
  cache.set(key, url);
  return url;
}

/** Retrato circular del jefe para el HUD. */
export function orcPortrait(skin: number, hair: number): string {
  return cached(`portrait-${skin}-${hair}`, 56, 56, (c) => {
    const [light, base, dark, shadow] = SKINS[skin % SKINS.length] ?? SKINS[0]!;
    const hairCol = HAIRS[hair % HAIRS.length] ?? HAIRS[0]!;
    ell(c, 28, 30, 27, 27, "#0b0820");
    ell(c, 28, 30, 25, 25, "#8a5a1e");
    ell(c, 28, 30, 23, 23, "#241a4d");
    // hombros con chaleco
    R(c, 12, 46, 32, 9, "#7a1e2e");
    R(c, 12, 46, 32, 3, "#9e2233");
    ell(c, 28, 48, 9, 6, base);
    // orejas y cabeza
    tri(c, 2, 20, 12, 12, dark);
    tri(c, 42, 20, 12, 12, dark);
    tri(c, 5, 23, 7, 8, "#8a4a3a");
    tri(c, 44, 23, 7, 8, "#8a4a3a");
    ell(c, 28, 28, 17, 16, dark);
    ell(c, 27, 27, 16, 15, base);
    ell(c, 21, 22, 8, 7, light);
    R(c, 13, 34, 30, 9, base);
    R(c, 13, 34, 14, 9, light);
    R(c, 36, 34, 7, 9, dark);
    R(c, 18, 42, 20, 3, dark);
    // cinta roja y pelo
    R(c, 12, 13, 32, 6, "#c22e3e");
    R(c, 12, 13, 32, 2, "#e04a5a");
    R(c, 40, 15, 6, 10, "#9e2233");
    for (let i = 0; i < 6; i++) tri(c, 17 + i * 4, 4 + (i % 2) * 2, 6, 10, hairCol, false);
    ell(c, 28, 14, 3, 3, GOLD);
    // ceño, ojos rojos, nariz, colmillos
    limb(c, 15, 24, 25, 27, 4, shadow);
    limb(c, 41, 24, 31, 27, 4, shadow);
    R(c, 17, 27, 6, 4, "#1a0e04");
    R(c, 33, 27, 6, 4, "#1a0e04");
    R(c, 19, 28, 3, 3, "#e03a2e");
    R(c, 35, 28, 3, 3, "#e03a2e");
    R(c, 19, 28, 1, 1, "#fff");
    R(c, 35, 28, 1, 1, "#fff");
    R(c, 25, 30, 6, 5, dark);
    R(c, 25, 34, 2, 2, shadow);
    R(c, 29, 34, 2, 2, shadow);
    R(c, 19, 39, 18, 4, "#2c1a08");
    tri(c, 17, 33, 5, 9, BONE, false);
    tri(c, 34, 33, 5, 9, BONE, false);
    R(c, 24, 39, 3, 2, BONE);
    R(c, 30, 39, 3, 2, BONE);
    R(c, 11, 36, 3, 4, GOLD);
    R(c, 42, 36, 3, 4, GOLD);
  });
}

// ---------------------------------------------------------- escenas/salas
// Cada sala es una escena 128x96 de cueva cálida decorada como en la
// referencia: roca texturizada, estalactitas, cristales, antorchas con
// llama animada, vigas, plataforma de tablones y tierra debajo.

const SW = 128;
const SH = 96;
const FLOOR_Y = 82;

function torch(c: Ctx, x: number, y: number, frame: number) {
  c.globalAlpha = 0.13;
  ell(c, x, y - 4, 24, 20, "#f28c28");
  c.globalAlpha = 0.18;
  ell(c, x, y - 4, 15, 13, "#f28c28");
  c.globalAlpha = 0.16;
  ell(c, x, y - 4, 8, 7, "#ffcd3b");
  c.globalAlpha = 1;
  R(c, x - 1, y, 3, 8, WOOD_D);
  R(c, x - 2, y - 2, 5, 3, "#33424f");
  const sway = frame % 2 === 0 ? 0 : 1;
  tri(c, x - 4 + sway, y - 13, 9, 12, "#e05a1e");
  tri(c, x - 3 + sway, y - 10, 7, 9, "#f28c28");
  tri(c, x - 1, y - 7, 4, 6, "#ffcd3b");
  R(c, x, y - 4, 2, 3, "#fff3b0");
}

function crystals(c: Ctx, x: number, y: number, s: number) {
  c.globalAlpha = 0.13;
  ell(c, x + 3 * s, y + 6 * s, 11 * s, 8 * s, "#2fb9ff");
  c.globalAlpha = 0.12;
  ell(c, x + 3 * s, y + 6 * s, 6 * s, 5 * s, "#5ce1ff");
  c.globalAlpha = 1;
  tri(c, x, y, 6 * s, 12 * s, "#1668b5", false);
  tri(c, x + 1, y + 2 * s, 3 * s, 9 * s, TURQ, false);
  tri(c, x + 6 * s, y + 4 * s, 5 * s, 8 * s, "#1668b5", false);
  tri(c, x + 7 * s, y + 5 * s, 3 * s, 6 * s, TURQ_L, false);
  tri(c, x - 5 * s, y + 5 * s, 4 * s, 7 * s, TURQ, false);
  R(c, x + 2, y + 3 * s, 1, 3, "#ffffff");
  R(c, x + 8 * s, y + 6 * s, 1, 2, "#ffffff");
}

/** Sombra de contacto bajo muebles y orcos. */
function contactShadow(c: Ctx, x: number, y: number, rx: number) {
  c.globalAlpha = 0.4;
  ell(c, x, y, rx, Math.max(2, rx * 0.22), "#000000");
  c.globalAlpha = 1;
}

/** Fuente de luz propia de cada sala: posición y color (cálida/fría). */
const ROOM_LIGHT: Record<RoomType, { x: number; y: number; rgb: string }> = {
  cocina: { x: 68, y: 62, rgb: "255,150,60" },
  destileria: { x: 70, y: 58, rgb: "90,210,200" },
  generador: { x: 70, y: 56, rgb: "255,205,75" },
  granja: { x: 64, y: 58, rgb: "190,120,255" },
  forja: { x: 30, y: 60, rgb: "255,110,40" },
  taller: { x: 70, y: 44, rgb: "255,190,110" },
  dormitorio: { x: 64, y: 52, rgb: "200,150,255" },
  entrenamiento: { x: 64, y: 50, rgb: "255,180,90" },
  biblioteca: { x: 66, y: 58, rgb: "255,200,130" },
  enfermeria: { x: 64, y: 48, rgb: "190,255,220" },
  hospital: { x: 64, y: 44, rgb: "200,255,230" },
  radio: { x: 66, y: 56, rgb: "110,240,220" },
  almacen: { x: 64, y: 52, rgb: "255,200,110" },
  mina: { x: 88, y: 50, rgb: "120,220,255" },
  fundicion: { x: 34, y: 56, rgb: "255,180,60" },
  estar: { x: 64, y: 54, rgb: "255,170,90" },
  torre: { x: 70, y: 40, rgb: "255,205,117" },
  armeria: { x: 50, y: 55, rgb: "200,200,216" },
  invernadero: { x: 50, y: 45, rgb: "167,240,112" },
  laboratorio: { x: 50, y: 55, rgb: "115,239,247" },
  tesoreria: { x: 50, y: 60, rgb: "255,205,117" },
  guarderia: { x: 50, y: 55, rgb: "255,179,217" },
  templo: { x: 50, y: 50, rgb: "216,185,138" },
  prision: { x: 50, y: 50, rgb: "138,138,168" },
  cerveceria: { x: 40, y: 55, rgb: "255,170,90" },
  clanes: { x: 50, y: 50, rgb: "192,38,211" },
  expedicion: { x: 50, y: 50, rgb: "167,240,112" },
  mercado: { x: 50, y: 55, rgb: "255,205,117" },
  mayordomo: { x: 64, y: 48, rgb: "255,205,117" },
};

function cave(c: Ctx, seed: number, tint: string, frame: number, level: number, type: RoomType) {
  const rnd = mulberry(seed * 7919 + 13);
  // Pared neo-retro: sombras índigo/pizarra en los bordes y centro
  // cálido iluminado por antorchas y hornos (nada de negro plano).
  const bands = ["#141033", "#241a4d", tint, tint, "#33204d"];
  bands.forEach((col, i) => R(c, 0, i * 16, SW, 16, col));
  // Ladrillo/piedra tallada con variación en la pared trasera.
  for (let y = 14; y < FLOOR_Y; y += 8) {
    const off = ((y / 8) % 2) * 10;
    for (let x = -10 + off; x < SW; x += 20) {
      c.globalAlpha = 0.14 + rnd() * 0.14;
      R(c, x + 1, y + 1, 18, 6, rnd() > 0.5 ? "#a8b8e8" : "#0b0820");
      c.globalAlpha = 0.16;
      R(c, x + 1, y + 1, 18, 1, "#cdbcf5");
      c.globalAlpha = 1;
    }
    R(c, 0, y, SW, 1, "rgba(11,8,32,0.35)");
  }
  // Luz cálida radial desde el centro de la sala (antorchas/hornos).
  const li = ROOM_LIGHT[type];
  const glow = c.createRadialGradient(li.x, li.y, 4, li.x, li.y, 84);
  glow.addColorStop(0, `rgba(${li.rgb},0.55)`);
  glow.addColorStop(0.45, `rgba(${li.rgb},0.28)`);
  glow.addColorStop(0.8, "rgba(74,45,143,0.12)");
  glow.addColorStop(1, "rgba(11,8,32,0.34)");
  c.fillStyle = glow;
  c.fillRect(0, 0, SW, FLOOR_Y);
  // Estratos de roca: líneas onduladas de tonos alternos.
  for (let i = 0; i < 7; i++) {
    const y0 = 14 + i * 9 + rnd() * 4;
    c.globalAlpha = 0.20;
    for (let x = 0; x < SW; x += 4) {
      R(c, x, y0 + Math.sin(x * 0.09 + seed + i) * 2, 4, 2, i % 2 ? "#2a1e5e" : "#ffcd75");
    }
    c.globalAlpha = 1;
  }
  // Vetas de mineral: turquesa y oro incrustados en la pared.
  for (let i = 0; i < 16; i++) {
    const x = rnd() * SW;
    const y = 16 + rnd() * 56;
    R(c, x, y, 2, 2, rnd() > 0.45 ? TURQ : rnd() > 0.5 ? GOLD_L : "#e879f9");
    if (rnd() > 0.6) R(c, x + 2, y + 1, 1, 1, "#ffffff");
  }
  // textura de roca: manchas, piedras y grietas
  for (let i = 0; i < 130; i++) {
    const x = rnd() * SW;
    const y = rnd() * FLOOR_Y;
    const s = 1 + rnd() * 3;
    R(c, x, y, s, s * 0.7, rnd() > 0.5 ? "#00000044" : "#ffffff14");
  }
  for (let i = 0; i < 14; i++) {
    const x = rnd() * SW;
    const y = 12 + rnd() * 58;
    ell(c, x, y, 3 + rnd() * 5, 2 + rnd() * 3, "#00000033");
    ell(c, x - 1, y - 1, 2 + rnd() * 3, 1 + rnd() * 2, "#ffffff10");
  }
  for (let i = 0; i < 6; i++) {
    let x = rnd() * SW;
    let y = rnd() * 30;
    for (let j = 0; j < 7; j++) {
      R(c, x, y, 1, 3, "#120a04");
      x += rnd() * 4 - 2;
      y += 3;
    }
  }
  // estalactitas colgando del techo, con punta iluminada por las antorchas
  for (let x = -4; x < SW; x += 7 + rnd() * 9) {
    const len = 8 + rnd() * 15;
    const w = 6 + rnd() * 7;
    tri(c, x, 0, w, len, "#1a1438");
    tri(c, x + 1, 0, w * 0.55, len * 0.8, "#33265e");
    tri(c, x + w * 0.32, 0, w * 0.3, len * 0.62, "#57488f");
    R(c, x + w / 2, len - 3, 2, 3, "#8a7ac9");
    R(c, x + w / 2, len - 1, 1, 1, "#cdbcf5");
    if (rnd() > 0.72) {
      // musgo colgando
      limb(c, x + w / 2, len - 2, x + w / 2 + rnd() * 4 - 2, len + 5 + rnd() * 5, 2, "#2d5a1e");
      ell(c, x + w / 2, len + 4, 3, 2, "#37955f");
    }
  }
  // Viñeta: esquinas en sombra para dar profundidad.
  const vig = c.createRadialGradient(64, 44, 30, 64, 44, 94);
  vig.addColorStop(0, "rgba(11,8,32,0)");
  vig.addColorStop(0.75, "rgba(20,16,51,0.18)");
  vig.addColorStop(1, "rgba(11,8,32,0.55)");
  c.fillStyle = vig;
  c.fillRect(0, 0, SW, FLOOR_Y);
  // cristales turquesa brillantes
  if (seed % 2 === 0 || level >= 3) crystals(c, 18 + (seed % 5) * 20, 16, 1);
  if (level >= 4) crystals(c, 96, 20, 1);
  // vigas de madera laterales con refuerzo diagonal
  for (const x of [1, SW - 7]) {
    R(c, x, 10, 6, FLOOR_Y - 10, WOOD_D);
    R(c, x + 1, 10, 2, FLOOR_Y - 10, WOOD);
    for (let y = 16; y < FLOOR_Y; y += 14) R(c, x, y, 6, 1, "#241407");
  }
  limb(c, 7, 26, 22, 12, 4, WOOD_D);
  limb(c, SW - 7, 26, SW - 22, 12, 4, WOOD_D);
  R(c, 0, 9, SW, 5, WOOD_D);
  R(c, 0, 9, SW, 2, WOOD_XL);
  // Tubería de cobre y cadenas colgantes (props con historia).
  if (seed % 2 === 1) {
    R(c, 0, 15, SW, 3, "#6b4a2a");
    R(c, 0, 15, SW, 1, "#d98a4a");
    for (let x = 12; x < SW; x += 28) R(c, x, 14, 4, 5, "#48596a");
  }
  for (const cx of [30 + (seed % 4) * 18, 92 - (seed % 3) * 14]) {
    ironChain(c, cx, 13, 3 + (seed % 3), 0.8, true, seed + cx);
  }
  // Columnas de roca índigo en los laterales: la sala está excavada
  // en la cueva, como en la referencia.
  for (const x of [0, SW - 7]) {
    R(c, x, 0, 7, FLOOR_Y, "#241a4d");
    for (let y = 4; y < FLOOR_Y; y += 9) {
      R(c, x + (x === 0 ? 4 : 1), y, 3, 5, "#57488f");
      R(c, x + 2, y + 4, 2, 2, "#141033");
      R(c, x + (x === 0 ? 6 : 0), y + 2, 1, 3, "#8a7ac9");
    }
  }
  // Franja de roca índigo en el techo de la sala.
  R(c, 0, 0, SW, 5, "#141033");
  R(c, 0, 5, SW, 1, "#57488f");
  // Telarañas en las esquinas superiores.
  for (const flip of [0, 1]) {
    const cx = flip ? SW - 8 : 8;
    const dir = flip ? -1 : 1;
    c.globalAlpha = 0.5;
    for (let i = 0; i < 4; i++) {
      limb(c, cx, 12, cx + dir * (6 + i * 5), 12 + 16 - i * 4, 1, "#d8e6f2");
    }
    for (let r = 6; r <= 18; r += 6) {
      for (let a = 0; a <= Math.PI / 2; a += 0.3) {
        R(c, cx + dir * Math.cos(a) * r, 12 + Math.sin(a) * r, 1, 1, "#d8e6f2");
      }
    }
    c.globalAlpha = 1;
  }
  // Herramientas y restos tirados por el suelo (historia del lugar).
  const toolKind = seed % 3;
  if (toolKind === 0) {
    limb(c, 34, FLOOR_Y - 3, 44, FLOOR_Y - 6, 2, WOOD_L);
    R(c, 43, FLOOR_Y - 9, 7, 4, "#6b7f8f");
  } else if (toolKind === 1) {
    limb(c, 88, FLOOR_Y - 3, 97, FLOOR_Y - 5, 2, BONE);
    ell(c, 88, FLOOR_Y - 3, 2, 2, BONE);
    ell(c, 97, FLOOR_Y - 5, 2, 2, BONE);
  } else {
    ell(c, 40, FLOOR_Y - 4, 6, 4, "#48596a");
    R(c, 37, FLOOR_Y - 8, 6, 3, "#6b7f8f");
  }
  for (let i = 0; i < 8; i++) {
    R(c, 10 + rnd() * (SW - 20), FLOOR_Y - 2 - rnd() * 3, 2, 1, "#8a7ac9aa");
  }
  // antorchas en las paredes
  torch(c, 14, 34, frame);
  if (level >= 2 || seed % 3 === 0) torch(c, SW - 14, 34, frame + 1);
  // Primer plano: estalactitas oscuras y una cadena gruesa colgando
  // por delante de la sala (capa de profundidad, como la referencia).
  for (let x = -6; x < SW; x += 26 + rnd() * 18) {
    const len = 8 + rnd() * 9;
    const w = 10 + rnd() * 8;
    tri(c, x, 0, w, len, "#0d0a24");
    tri(c, x + w * 0.3, 0, w * 0.35, len * 0.7, "#241a4d");
  }
  const chainX = seed % 2 === 0 ? SW - 20 : 20;
  ironChain(c, chainX, 0, 5, 1, true, seed);
}

function platform(c: Ctx, seed: number) {
  const rnd = mulberry(seed * 31 + 7);
  // Tablones de madera sobre losa gruesa de piedra tallada: la sala
  // se apoya en una plataforma maciza, no en una franja fina.
  R(c, 0, FLOOR_Y, SW, 5, WOOD);
  R(c, 0, FLOOR_Y, SW, 2, WOOD_XL);
  for (let x = 0; x < SW; x += 16) {
    R(c, x, FLOOR_Y, 1, 5, WOOD_D);
    R(c, x + 3, FLOOR_Y + 3, 9, 1, "#57402a");
    R(c, x + 2, FLOOR_Y + 1, 1, 1, "#241407");
    R(c, x + 13, FLOOR_Y + 1, 1, 1, "#241407");
  }
  c.globalAlpha = 0.16;
  ell(c, 64, FLOOR_Y + 2, 54, 3, "#f28c28");
  c.globalAlpha = 1;
  // Losa de piedra tallada con bloques, remaches y filo iluminado.
  R(c, 0, FLOOR_Y + 5, SW, SH - FLOOR_Y - 5, "#241a4d");
  R(c, 0, FLOOR_Y + 5, SW, 2, "#57488f");
  R(c, 0, FLOOR_Y + 7, SW, 1, "#141033");
  for (let x = 0; x < SW; x += 21) {
    R(c, x, FLOOR_Y + 5, 2, SH - FLOOR_Y - 5, "#141033");
    R(c, x + 2, FLOOR_Y + 8, 17, 3, "#33265e");
    R(c, x + 4, FLOOR_Y + 9, 2, 2, "#8a7ac9");
    R(c, x + 15, FLOOR_Y + 9, 2, 2, "#57488f");
    if (rnd() > 0.55) R(c, x + 8, FLOOR_Y + 11, 3, 2, rnd() > 0.5 ? TURQ : GOLD_L);
  }
  // Vigas de apoyo diagonales bajo la losa.
  for (const x of [8, 58, 108]) {
    R(c, x, FLOOR_Y + 5, 6, SH - FLOOR_Y - 5, WOOD_D);
    R(c, x + 1, FLOOR_Y + 5, 2, SH - FLOOR_Y - 5, WOOD);
    limb(c, x + 6, SH - 1, x + 16, FLOOR_Y + 6, 3, WOOD_D);
  }
  // Huesos y gemas incrustados en la piedra.
  for (let i = 0; i < 3; i++) {
    const x = 14 + rnd() * (SW - 28);
    if (rnd() > 0.5) {
      limb(c, x, SH - 4, x + 6, SH - 5, 2, BONE);
      ell(c, x, SH - 4, 2, 2, BONE);
    } else {
      R(c, x, SH - 5, 2, 2, TURQ);
    }
  }
}

function ladder(c: Ctx, x: number, y0: number, y1: number) {
  R(c, x, y0, 3, y1 - y0, WOOD);
  R(c, x + 9, y0, 3, y1 - y0, WOOD);
  for (let y = y0 + 3; y < y1; y += 7) R(c, x, y, 12, 2, WOOD_L);
}

function barrel(c: Ctx, x: number, y: number) {
  ell(c, x + 7, y + 8, 8, 9, "#4a2a12");
  ell(c, x + 7, y + 8, 7, 8, WOOD);
  R(c, x, y + 3, 15, 2, "#33424f");
  R(c, x, y + 11, 15, 2, "#33424f");
  R(c, x + 4, y, 2, 16, WOOD_L);
  ell(c, x + 7, y, 6, 2, WOOD_XL);
}

function crate(c: Ctx, x: number, y: number, s = 16) {
  R(c, x, y, s, s, WOOD);
  R(c, x, y, s, 3, WOOD_L);
  R(c, x, y + s - 3, s, 3, WOOD_D);
  R(c, x, y, 3, s, WOOD_D);
  R(c, x + s - 3, y, 3, s, WOOD_D);
  limb(c, x + 2, y + 2, x + s - 3, y + s - 3, 2, "#57402a");
}

function shelf(c: Ctx, x: number, y: number, w: number, rnd: () => number) {
  R(c, x, y, w, 3, WOOD);
  R(c, x, y, w, 1, WOOD_XL);
  const cols = ["#c22e3e", "#37955f", "#2b7fd4", "#e8c04a", "#6b2d8f", "#d97c3f"];
  let cx = x + 2;
  while (cx < x + w - 5) {
    const col = cols[Math.floor(rnd() * cols.length)] ?? cols[0]!;
    const h = 7 + rnd() * 5;
    R(c, cx, y - h, 5, h, col);
    R(c, cx + 1, y - h + 1, 2, 3, "#ffffff88");
    R(c, cx + 1, y - h - 2, 3, 2, WOOD_D);
    cx += 7;
  }
}

function table(c: Ctx, x: number, y: number, w: number) {
  R(c, x, y, w, 4, WOOD_L);
  R(c, x, y, w, 1, WOOD_XL);
  R(c, x + 2, y + 4, 4, FLOOR_Y - y - 4, WOOD_D);
  R(c, x + w - 6, y + 4, 4, FLOOR_Y - y - 4, WOOD_D);
}

function fire(c: Ctx, x: number, y: number, frame: number, s = 1) {
  c.globalAlpha = 0.14;
  ell(c, x, y - 6 * s, 27 * s, 18 * s, "#f28c28");
  c.globalAlpha = 0.22;
  ell(c, x, y - 6 * s, 17 * s, 12 * s, "#ff9a3b");
  c.globalAlpha = 1;
  const sway = frame % 2 === 0 ? 0 : 1;
  tri(c, x - 8 * s + sway, y - 16 * s, 16 * s, 16 * s, "#c22e1e");
  tri(c, x - 6 * s, y - 12 * s, 12 * s, 12 * s, "#e05a1e");
  tri(c, x - 4 * s + sway, y - 9 * s, 8 * s, 9 * s, "#f28c28");
  tri(c, x - 2 * s, y - 6 * s, 5 * s, 6 * s, "#ffcd3b");
  R(c, x - 9 * s, y - 2, 18 * s, 3, WOOD_D);
}

function banner(c: Ctx, x: number, y: number, col: string) {
  R(c, x - 2, y, 20, 2, WOOD_D);
  R(c, x, y + 2, 16, 20, col);
  tri(c, x, y + 22, 16, 6, col);
  R(c, x, y + 2, 16, 2, "#ffffff33");
  ell(c, x + 8, y + 11, 5, 5, BONE);
  R(c, x + 5, y + 10, 2, 3, "#241407");
  R(c, x + 10, y + 10, 2, 3, "#241407");
  R(c, x + 6, y + 15, 5, 2, BONE);
}

function shield(c: Ctx, x: number, y: number) {
  ell(c, x + 8, y + 8, 8, 8, "#6b7f8f");
  ell(c, x + 8, y + 8, 6, 6, WOOD);
  ell(c, x + 8, y + 8, 3, 3, "#9fb4c4");
  R(c, x + 7, y + 2, 2, 12, "#c22e3e");
}

function spearRack(c: Ctx, x: number, y: number) {
  for (let i = 0; i < 3; i++) {
    const sx = x + i * 7;
    R(c, sx, y, 2, FLOOR_Y - y, WOOD_L);
    tri(c, sx - 2, y - 9, 6, 10, "#c9d9e6", false);
  }
  R(c, x - 3, FLOOR_Y - 8, 24, 3, WOOD_D);
}

function mushroom(c: Ctx, x: number, y: number, s: number, col: string, light: string) {
  c.globalAlpha = 0.20;
  ell(c, x, y - 13 * s, 17 * s, 12 * s, col);
  c.globalAlpha = 0.16;
  ell(c, x, y - 13 * s, 11 * s, 8 * s, light);
  c.globalAlpha = 1;
  R(c, x - 3 * s, y - 12 * s, 6 * s, 12 * s, "#f2e4c8");
  R(c, x + 1 * s, y - 12 * s, 2 * s, 12 * s, "#c9b896");
  ell(c, x, y - 13 * s, 11 * s, 7 * s, col);
  ell(c, x - 2 * s, y - 15 * s, 7 * s, 4 * s, light);
  ell(c, x - 5 * s, y - 16 * s, 2 * s, 1 * s, "#f2e8ff");
  ell(c, x + 4 * s, y - 14 * s, 2 * s, 1 * s, "#f2e8ff");
  ell(c, x, y - 18 * s, 2 * s, 1 * s, "#f2e8ff");
}


/** Cadena de hierro pixel art (v0.531): eslabones gruesos
 *  alternos de frente y de canto, con contorno oscuro, luz,
 *  sombra y óxido; gancho opcional al final. Sustituye las
 *  elipses finas que no encajaban con la cueva. */
function ironChain(c: Ctx, cx: number, y0: number, links: number, u = 1, hook = true, seed = 0) {
  const ring = (cy: number, w: number, h: number, col: string, ox = 0, oy = 0) => {
    const t = Math.max(1.6 * u, 1.4);
    R(c, cx + ox - w / 2 + t * 0.6, cy + oy - h / 2, w - t * 1.2, t, col);
    R(c, cx + ox - w / 2 + t * 0.6, cy + oy + h / 2 - t, w - t * 1.2, t, col);
    R(c, cx + ox - w / 2, cy + oy - h / 2 + t * 0.6, t, h - t * 1.2, col);
    R(c, cx + ox + w / 2 - t, cy + oy - h / 2 + t * 0.6, t, h - t * 1.2, col);
  };
  let cy = y0 + 4.5 * u;
  for (let i = 0; i < links; i++) {
    const w = (i % 2 === 0 ? 7 : 4.2) * u;
    const h = 9.5 * u;
    ring(cy, w + 1.6 * u, h + 1.6 * u, "#120e2e");
    ring(cy, w, h, "#5a6a7a");
    // Luz arriba-izquierda y sombra abajo-derecha, con el
    // hueco del eslabón abierto.
    const t = Math.max(1.6 * u, 1.4);
    R(c, cx - w / 2 + t * 0.6, cy - h / 2, w - t * 1.2, t * 0.45, "#c9d9e6");
    R(c, cx - w / 2, cy - h / 2 + t * 0.6, t * 0.45, h - t * 1.2, "#c9d9e6");
    R(c, cx - w / 2 + t * 0.6, cy + h / 2 - t * 0.45, w - t * 1.2, t * 0.45, "#2e3a47");
    R(c, cx + w / 2 - t * 0.45, cy - h / 2 + t * 0.6, t * 0.45, h - t * 1.2, "#2e3a47");
    if ((i + seed) % 3 === 1) {
      R(c, cx + w / 2 - 2 * u, cy + h / 4, 1.6 * u, 1.6 * u, "#8a4a20");
      R(c, cx - w / 2 + 0.6 * u, cy - h / 5, 1.3 * u, 1.3 * u, "#8a4a20");
    }
    cy += 7.2 * u;
  }
  if (hook) {
    const hy = cy + 1 * u;
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (0.15 + (i / 10) * 1.35);
      const hx = cx + Math.cos(a) * 4.2 * u;
      const hyy = hy + Math.sin(a) * 4.6 * u;
      R(c, hx - 1.7 * u, hyy - 1.7 * u, 3.4 * u, 3.4 * u, "#120e2e");
      R(c, hx - 1.1 * u, hyy - 1.1 * u, 2.2 * u, 2.2 * u, i > 7 ? "#9fb4c4" : "#5a6a7a");
    }
  }
  return cy;
}

const TINTS: Record<RoomType, string> = {
  cocina: "#66290f",
  destileria: "#14423d",
  generador: "#4d3712",
  granja: "#2c3d1c",
  forja: "#571f10",
  taller: "#38264d",
  dormitorio: "#47244d",
  entrenamiento: "#572c10",
  biblioteca: "#2a3860",
  enfermeria: "#3f4022",
  hospital: "#1e4a4a",
  radio: "#14423d",
  almacen: "#4d3712",
  mina: "#33265e",
  fundicion: "#5e2c0e",
  estar: "#4a2438",
  torre: "#2c3a5e", armeria: "#4a2c1e", invernadero: "#1e4a2e",
  laboratorio: "#2e5a4a", tesoreria: "#5a4a14", guarderia: "#5e2c4a",
  templo: "#3a2c5e", prision: "#2e2e3e",
  cerveceria: "#4a3414", clanes: "#3a2c5e",
  expedicion: "#2e4a3a", mercado: "#5e3414", mayordomo: "#2a1e5e",
};

function roomProps(c: Ctx, type: RoomType, frame: number, seed: number) {
  const rnd = mulberry(seed * 104729 + 3);
  switch (type) {
    case "cocina": {
      // caldero sobre fogata con carne asándose, estantería y verduras
      limb(c, 52, 22, 84, 22, 3, WOOD_D);
      R(c, 66, 22, 2, 8, "#33424f");
      ell(c, 68, 36, 11, 7, "#8a3b1e");
      ell(c, 68, 34, 9, 5, "#b6542a");
      ell(c, 64, 32, 4, 2, "#f2a65e");
      fire(c, 68, FLOOR_Y, frame);
      ell(c, 68, 58, 17, 13, "#1c1c22");
      ell(c, 68, 56, 16, 11, "#2e2e38");
      ell(c, 68, 48, 15, 4, "#48596a");
      ell(c, 68, 48, 12, 3, "#d97c3f");
      R(c, 60, 52, 3, 8, "#5a6a7a");
      shelf(c, 92, 38, 30, rnd);
      shelf(c, 92, 56, 30, rnd);
      crate(c, 96, FLOOR_Y - 15, 24);
      ell(c, 103, FLOOR_Y - 16, 6, 4, "#37955f");
      ell(c, 112, FLOOR_Y - 16, 6, 4, "#c22e3e");
      ell(c, 108, FLOOR_Y - 19, 6, 4, "#7cc24a");
      barrel(c, 30, FLOOR_Y - 17);
      table(c, 8, 62, 26);
      ell(c, 21, 60, 7, 3, BONE);
      ell(c, 21, 59, 5, 2, "#b6542a");
      break;
    }
    case "destileria": {
      // alambique de cobre con tuberías, barriles y botellas
      ell(c, 70, 56, 20, 18, "#7a3b16");
      ell(c, 68, 54, 18, 16, "#b6542a");
      ell(c, 61, 46, 8, 7, "#d97c3f");
      tri(c, 58, 22, 24, 18, "#8a4a20", false);
      R(c, 66, 16, 8, 8, "#6b7f8f");
      limb(c, 74, 18, 102, 18, 4, "#9fb4c4");
      limb(c, 102, 18, 102, 44, 4, "#9fb4c4");
      R(c, 96, 44, 12, 16, "#2b7fd4");
      R(c, 98, 46, 3, 12, "#bdeaff");
      fire(c, 70, FLOOR_Y + 2, frame, 0.8);
      barrel(c, 24, FLOOR_Y - 17);
      barrel(c, 106, FLOOR_Y - 17);
      shelf(c, 8, 40, 34, rnd);
      ell(c, 70, 62, 6, 4, "#41a6f6");
      break;
    }
    case "generador": {
      // generador con núcleo brillante, engranajes y cables
      R(c, 48, 34, 44, 44, "#33424f");
      R(c, 48, 34, 44, 5, "#48596a");
      R(c, 52, 44, 36, 28, "#1c2833");
      c.globalAlpha = 0.35;
      ell(c, 70, 58, 20, 16, "#ffcd3b");
      c.globalAlpha = 1;
      ell(c, 70, 58, 12, 12, "#b97e1e");
      ell(c, 70, 58, 9, 9, "#ffcd3b");
      ell(c, 70, 58, 5, 5, "#fff3b0");
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + (frame % 2) * 0.4;
        R(c, 70 + Math.cos(a) * 13 - 2, 58 + Math.sin(a) * 13 - 2, 4, 4, "#6b7f8f");
      }
      limb(c, 56, 34, 56, 18, 4, "#6b7f8f");
      limb(c, 84, 34, 84, 18, 4, "#6b7f8f");
      if (frame % 2 === 0) {
        limb(c, 58, 20, 68, 26, 2, "#73eff7");
        limb(c, 68, 26, 80, 19, 2, "#73eff7");
      }
      crate(c, 10, FLOOR_Y - 16, 16);
      barrel(c, 104, FLOOR_Y - 17);
      R(c, 14, 40, 18, 12, "#241407");
      R(c, 16, 42, 14, 3, "#37955f");
      R(c, 16, 47, 9, 3, "#e8c04a");
      break;
    }
    case "granja": {
      // hongos morados grandes en cajas de madera, como la referencia
      crate(c, 36, FLOOR_Y - 14, 30);
      crate(c, 72, FLOOR_Y - 14, 30);
      crate(c, 8, FLOOR_Y - 12, 24);
      mushroom(c, 48, FLOOR_Y - 13, 1.5, "#a21caf", "#e879f9");
      mushroom(c, 63, FLOOR_Y - 13, 1.1, "#db2777", "#f472b6");
      mushroom(c, 84, FLOOR_Y - 13, 1.4, "#7c3aed", "#c084fc");
      mushroom(c, 97, FLOOR_Y - 13, 0.9, "#0891b2", "#22d3ee");
      mushroom(c, 20, FLOOR_Y - 11, 1.1, "#c026d3", "#f0abfc");
      // enredaderas colgando
      for (let i = 0; i < 6; i++) {
        const x = 14 + i * 19 + rnd() * 6;
        limb(c, x, 14, x + rnd() * 6 - 3, 30 + rnd() * 12, 2, "#2d5a1e");
        ell(c, x, 26 + rnd() * 10, 3, 2, "#37955f");
      }
      R(c, 108, FLOOR_Y - 10, 9, 10, "#6b7f8f");
      limb(c, 117, FLOOR_Y - 8, 123, FLOOR_Y - 13, 2, "#48596a");
      torch(c, 116, 52, frame);
      break;
    }
    case "forja": {
      // horno de ladrillo con fuego, yunque, barril y escudo
      R(c, 8, 30, 40, FLOOR_Y - 30, "#4a2a22");
      for (let y = 34; y < FLOOR_Y; y += 7) {
        R(c, 8, y, 40, 1, "#2c1810");
        for (let x = 14 + ((y / 7) % 2) * 8; x < 46; x += 16) R(c, x, y - 6, 1, 6, "#2c1810");
      }
      ell(c, 28, 58, 15, 17, "#170d04");
      fire(c, 28, FLOOR_Y - 2, frame, 1.15);
      R(c, 20, 18, 16, 14, "#3d221a");
      R(c, 18, 16, 20, 4, "#57402a");
      // yunque con espada al rojo
      R(c, 62, FLOOR_Y - 8, 26, 6, "#33424f");
      R(c, 68, FLOOR_Y - 16, 14, 9, "#48596a");
      R(c, 58, FLOOR_Y - 15, 34, 5, "#6b7f8f");
      R(c, 58, FLOOR_Y - 15, 34, 2, "#c9d9e6");
      limb(c, 66, FLOOR_Y - 17, 88, FLOOR_Y - 24, 3, frame % 2 ? "#ff8a3b" : "#ffcd3b");
      if (frame % 2 === 0) {
        R(c, 74, FLOOR_Y - 26, 2, 2, "#fff3b0");
        R(c, 82, FLOOR_Y - 20, 2, 2, "#ffcd3b");
      }
      barrel(c, 98, FLOOR_Y - 17);
      shield(c, 104, 34);
      spearRack(c, 52, 44);
      break;
    }
    case "fundicion": {
      // Horno de ladrillo, crisol vertiendo oro en moldes, mesa
      // con lingotes y balanza, minerales morados.
      R(c, 6, 28, 38, FLOOR_Y - 28, "#5e3220");
      for (let y = 32; y < FLOOR_Y; y += 7) {
        R(c, 6, y, 38, 1, "#331a0e");
        for (let x = 12 + ((y / 7) % 2) * 8; x < 42; x += 16) R(c, x, y - 6, 1, 6, "#331a0e");
      }
      ell(c, 25, 58, 13, 16, "#170d04");
      fire(c, 25, FLOOR_Y - 2, frame, 1.2);
      R(c, 17, 14, 16, 16, "#4a2a16");
      R(c, 15, 12, 20, 4, "#6b4423");
      limb(c, 48, 34, 58, 44, 3, "#48596a");
      ell(c, 52, 38, 8, 6, "#2c1a08");
      ell(c, 54, 35, 6, 3, frame % 2 ? "#ffcd3b" : "#fff3b0");
      R(c, 58, 42, 2, 16, "#ffcd3b");
      R(c, 59, 42, 1, 16, "#fff3b0");
      R(c, 48, FLOOR_Y - 8, 22, 6, "#33424f");
      for (let i = 0; i < 3; i++) {
        R(c, 50 + i * 7, FLOOR_Y - 11, 6, 3, i === 1 ? GOLD_L : GOLD_D);
      }
      table(c, 80, 62, 42);
      for (let i = 0; i < 3; i++) R(c, 84 + (i % 2) * 5, 58 - i * 4, 14, 4, i === 2 ? GOLD_L : GOLD);
      ell(c, 108, 60, 6, 3, GOLD_L);
      ell(c, 112, 58, 4, 2, GOLD);
      limb(c, 118, 62, 118, 40, 2, "#9fb4c4");
      limb(c, 108, 42, 128, 42, 2, "#9fb4c4");
      ell(c, 108, 48, 5, 2, GOLD_D);
      ell(c, 128, 48, 5, 2, GOLD_D);
      tri(c, 70, 52, 8, 16, "#8b5cf6", false);
      tri(c, 76, 58, 6, 10, "#c084fc", false);
      for (let i = 0; i < 3; i++) R(c, 8 + i * 3, FLOOR_Y - 5 - i * 3, 18, 3, "#9fb4c4");
      torch(c, 120, 24, frame);
      break;
    }
    case "taller": {
      table(c, 44, 58, 52);
      // engranaje grande en la pared
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + (frame % 2) * 0.39;
        R(c, 70 + Math.cos(a) * 15 - 3, 36 + Math.sin(a) * 15 - 3, 6, 6, "#8a6a2a");
      }
      ell(c, 70, 36, 15, 15, "#b98a3b");
      ell(c, 70, 36, 11, 11, "#8a6a2a");
      ell(c, 70, 36, 5, 5, "#241407");
      R(c, 52, 48, 12, 10, "#48596a");
      R(c, 78, 46, 10, 12, "#6b2d8f");
      ell(c, 83, 44, 4, 4, TURQ);
      shelf(c, 8, 42, 30, rnd);
      crate(c, 8, FLOOR_Y - 16, 16);
      crate(c, 104, FLOOR_Y - 16, 16);
      crate(c, 108, FLOOR_Y - 30, 13);
      torch(c, 112, 40, frame);
      break;
    }
    case "dormitorio": {
      // literas con mantas de colores, cofre, lanzas y escudo
      for (const bx of [14, 62]) {
        R(c, bx, 24, 6, FLOOR_Y - 24, WOOD_D);
        R(c, bx + 1, 24, 2, FLOOR_Y - 24, WOOD_L);
        R(c, bx + 36, 24, 6, FLOOR_Y - 24, WOOD_D);
        R(c, bx + 37, 24, 2, FLOOR_Y - 24, WOOD_L);
        R(c, bx, 24, 42, 4, WOOD);
        for (const by of [40, 64]) {
          R(c, bx, by, 42, 5, WOOD);
          R(c, bx + 2, by - 6, 38, 6, bx === 14 ? "#2b7fd4" : "#c22e3e");
          R(c, bx + 2, by - 6, 12, 6, "#efe3c8");
          R(c, bx + 16, by - 6, 24, 2, "#ffffff44");
        }
      }
      crate(c, 106, FLOOR_Y - 15, 17);
      R(c, 106, FLOOR_Y - 15, 17, 4, GOLD_D);
      R(c, 112, FLOOR_Y - 12, 4, 5, GOLD);
      spearRack(c, 108, 40);
      shield(c, 46, 16);
      ell(c, 70, FLOOR_Y - 2, 20, 3, "#7a1e2e");
      ell(c, 70, FLOOR_Y - 2, 14, 2, "#9e2233");
      // calavera en la pared
      ell(c, 24, 20, 5, 5, BONE);
      R(c, 21, 19, 2, 3, "#241407");
      R(c, 26, 19, 2, 3, "#241407");
      break;
    }
    case "entrenamiento": {
      // muñeco de práctica, diana, estandarte con calavera y troncos
      banner(c, 84, 16, "#9e2233");
      R(c, 58, 36, 7, FLOOR_Y - 36, WOOD_D);
      R(c, 50, 44, 24, 6, WOOD);
      ell(c, 61, 32, 8, 8, "#c9ae74");
      ell(c, 61, 32, 6, 6, "#e8d5a8");
      for (let i = 0; i < 5; i++) tri(c, 52 + i * 4, 38, 3, 6, "#9fb4c4", false);
      R(c, 54, 52, 16, 12, "#7a4a20");
      R(c, 54, 52, 16, 3, "#9a6530");
      if (frame % 2 === 0) {
        R(c, 48, 40, 2, 2, "#fff3b0");
        R(c, 74, 46, 2, 2, "#ffcd3b");
      }
      // diana
      limb(c, 104, 58, 98, FLOOR_Y, 3, WOOD_D);
      limb(c, 104, 58, 112, FLOOR_Y, 3, WOOD_D);
      ell(c, 104, 48, 13, 13, "#c9ae74");
      ell(c, 104, 48, 10, 10, "#e8d5a8");
      ell(c, 104, 48, 7, 7, "#c22e3e");
      ell(c, 104, 48, 4, 4, "#e8d5a8");
      ell(c, 104, 48, 2, 2, "#c22e3e");
      spearRack(c, 14, 42);
      limb(c, 24, FLOOR_Y - 4, 44, FLOOR_Y - 8, 5, WOOD_D);
      limb(c, 28, FLOOR_Y - 10, 46, FLOOR_Y - 5, 5, WOOD);
      ell(c, 25, FLOOR_Y - 5, 3, 3, "#c9ae74");
      break;
    }
    case "biblioteca": {
      for (const bx of [10, 46, 82]) {
        R(c, bx, 20, 34, FLOOR_Y - 20, WOOD_D);
        for (const sy of [38, 56, FLOOR_Y - 2]) {
          R(c, bx, sy, 34, 3, WOOD);
          let cx = bx + 3;
          while (cx < bx + 28) {
            const cols = ["#c22e3e", "#2b7fd4", "#37955f", "#6b2d8f", "#e8c04a", "#b6542a"];
            const col = cols[Math.floor(rnd() * cols.length)] ?? cols[0]!;
            const h = 11 + rnd() * 4;
            R(c, cx, sy - h, 4, h, col);
            R(c, cx, sy - h, 4, 2, "#ffffff55");
            cx += 5;
          }
        }
      }
      table(c, 52, 64, 30);
      R(c, 60, 58, 14, 6, "#efe3c8");
      R(c, 66, 58, 1, 6, "#c9ae74");
      torch(c, 118, 36, frame);
      crystals(c, 24, 14, 1);
      break;
    }
    case "enfermeria": {
      banner(c, 56, 14, "#e8e0cc");
      R(c, 60, 22, 8, 16, "#c22e3e");
      R(c, 56, 26, 16, 8, "#c22e3e");
      // camilla
      R(c, 16, 62, 48, 6, WOOD);
      R(c, 18, 56, 44, 7, "#e8e0cc");
      R(c, 18, 56, 14, 7, "#fff");
      R(c, 34, 56, 28, 7, "#7cc2a8");
      R(c, 20, 68, 4, 10, WOOD_D);
      R(c, 56, 68, 4, 10, WOOD_D);
      shelf(c, 84, 42, 36, rnd);
      shelf(c, 84, 60, 36, rnd);
      barrel(c, 100, FLOOR_Y - 17);
      ell(c, 76, FLOOR_Y - 6, 9, 6, "#6b7f8f");
      ell(c, 76, FLOOR_Y - 8, 8, 3, "#41a6f6");
      break;
    }
    case "hospital": {
      // Cruz grande, 3 camas con cortinas azules y vitrina.
      banner(c, 52, 10, "#e8e0cc");
      R(c, 60, 16, 8, 18, "#c22e3e");
      R(c, 55, 21, 18, 8, "#c22e3e");
      for (let i = 0; i < 3; i++) {
        const bx = 10 + i * 38;
        R(c, bx, 62, 34, 6, WOOD);
        R(c, bx + 2, 56, 30, 7, "#e8e0cc");
        R(c, bx + 2, 56, 10, 7, "#fff");
        R(c, bx + 13, 56, 19, 7, "#7cc2a8");
        R(c, bx + 4, 68, 4, 10, WOOD_D);
        R(c, bx + 26, 68, 4, 10, WOOD_D);
        R(c, bx + 32, 34, 2, 30, "#9fb4c4");
        for (let j = 0; j < 3; j++)
          R(c, bx + 34 + j * 3, 36, 2, 26, j % 2 ? "#2b7fd4" : "#41a6f6");
      }
      shelf(c, 96, 30, 28, rnd);
      break;
    }
    case "radio": {
      // consola con diales, altavoz y antena con ondas
      R(c, 40, 48, 52, 30, "#33424f");
      R(c, 40, 48, 52, 5, "#48596a");
      R(c, 45, 57, 24, 12, "#173a36");
      ell(c, 57, 63, 5, 5, TURQ);
      R(c, 57, 63, 6, 1, "#eafffb");
      for (let i = 0; i < 4; i++) {
        ell(c, 76 + (i % 2) * 9, 60 + Math.floor(i / 2) * 9, 3, 3, i === frame % 4 ? "#ffcd3b" : "#6b7f8f");
      }
      limb(c, 84, 48, 108, 14, 3, "#9fb4c4");
      ell(c, 109, 13, 3, 3, "#e03a2e");
      if (frame % 2 === 0) {
        R(c, 114, 8, 3, 3, TURQ);
        R(c, 118, 14, 3, 3, TURQ_L);
        R(c, 112, 20, 2, 2, TURQ);
      }
      ell(c, 22, 44, 12, 12, "#48596a");
      ell(c, 22, 44, 9, 9, "#6b7f8f");
      ell(c, 22, 44, 4, 4, "#241407");
      crate(c, 104, FLOOR_Y - 16, 16);
      barrel(c, 12, FLOOR_Y - 17);
      break;
    }
    case "almacen": {
      crate(c, 14, FLOOR_Y - 22, 22);
      crate(c, 18, FLOOR_Y - 42, 18);
      crate(c, 44, FLOOR_Y - 18, 18);
      crate(c, 88, FLOOR_Y - 22, 22);
      barrel(c, 66, FLOOR_Y - 17);
      barrel(c, 112, FLOOR_Y - 17);
      // sacos
      ell(c, 52, FLOOR_Y - 8, 9, 8, "#a8845a");
      ell(c, 52, FLOOR_Y - 15, 4, 3, "#8a6a42");
      ell(c, 82, FLOOR_Y - 7, 8, 7, "#96754c");
      // cofre con oro
      R(c, 24, 30, 26, 14, WOOD);
      ell(c, 37, 30, 13, 6, WOOD_L);
      R(c, 24, 29, 26, 3, GOLD_D);
      R(c, 34, 30, 6, 7, GOLD);
      ell(c, 30, 24, 4, 3, GOLD_L);
      ell(c, 42, 23, 4, 3, GOLD);
      shelf(c, 84, 40, 36, rnd);
      break;
    }
    case "mina": {
      // Túnel de mina: boca oscura con marco de vigas, vetas de
      // cristal/mineral brillante, vagoneta sobre raíles, montón de
      // mineral y pico apoyado.
      // Boca del túnel (fondo)
      ell(c, 88, 52, 30, 32, "#0d0a24");
      ell(c, 88, 52, 26, 28, "#171233");
      ell(c, 88, 54, 21, 23, "#0b0820");
      // Marco de vigas del túnel
      R(c, 60, 26, 6, FLOOR_Y - 26, WOOD_D);
      R(c, 61, 26, 2, FLOOR_Y - 26, WOOD);
      R(c, 110, 26, 6, FLOOR_Y - 26, WOOD_D);
      R(c, 111, 26, 2, FLOOR_Y - 26, WOOD);
      R(c, 56, 20, 64, 7, WOOD_D);
      R(c, 56, 20, 64, 2, WOOD_XL);
      limb(c, 66, 27, 78, 38, 3, WOOD_D);
      limb(c, 110, 27, 98, 38, 3, WOOD_D);
      // Vetas brillantes dentro del túnel y en la pared izquierda
      crystals(c, 82, 44, 1.3);
      crystals(c, 98, 58, 0.9);
      crystals(c, 24, 40, 1.4);
      crystals(c, 40, 62, 0.9);
      for (let i = 0; i < 14; i++) {
        const x = 8 + rnd() * 44;
        const y = 22 + rnd() * 52;
        R(c, x, y, 2, 2, rnd() > 0.5 ? TURQ : rnd() > 0.5 ? "#e879f9" : GOLD_L);
        if (rnd() > 0.6) R(c, x + 2, y - 1, 1, 1, "#ffffff");
      }
      // Raíles hacia la vagoneta
      R(c, 30, FLOOR_Y - 2, 86, 2, "#6b7f8f");
      R(c, 30, FLOOR_Y - 2, 86, 1, "#c9d9e6");
      for (let x = 32; x < 114; x += 9) R(c, x, FLOOR_Y - 1, 5, 2, WOOD_D);
      // Vagoneta cargada de mineral
      R(c, 44, FLOOR_Y - 20, 34, 14, "#48596a");
      R(c, 44, FLOOR_Y - 20, 34, 3, "#6b7f8f");
      R(c, 47, FLOOR_Y - 14, 28, 2, "#33424f");
      for (const wx of [50, 72]) {
        ell(c, wx, FLOOR_Y - 4, 5, 5, "#1c1c22");
        ell(c, wx, FLOOR_Y - 4, 2, 2, "#9fb4c4");
      }
      ell(c, 61, FLOOR_Y - 21, 15, 5, "#2e2440");
      ell(c, 54, FLOOR_Y - 24, 6, 4, "#3a2c50");
      ell(c, 68, FLOOR_Y - 24, 6, 4, "#33265e");
      for (const [gx, gy, col] of [[52, -26, TURQ], [61, -28, "#e879f9"], [70, -26, GOLD_L], [57, -23, "#a8ecff"]] as const) {
        tri(c, gx, FLOOR_Y + gy, 5, 7, col, false);
        R(c, gx + 2, FLOOR_Y + gy + 2, 1, 2, "#ffffff");
      }
      // Montón de mineral en el suelo
      ell(c, 18, FLOOR_Y - 3, 13, 5, "#2e2440");
      ell(c, 14, FLOOR_Y - 6, 7, 4, "#3a2c50");
      tri(c, 10, FLOOR_Y - 14, 6, 9, TURQ, false);
      tri(c, 20, FLOOR_Y - 12, 5, 8, "#c026d3", false);
      R(c, 12, FLOOR_Y - 11, 1, 3, "#ffffff");
      // Pico apoyado en la pared
      limb(c, 104, FLOOR_Y - 2, 112, FLOOR_Y - 20, 3, WOOD_L);
      for (let i = 0; i <= 5; i++) {
        R(c, 104 + i * 2.4, FLOOR_Y - 24 + Math.abs(i - 2.5) * 1.2, 3, 3, "#9fb4c4");
      }
      // Farol colgando del marco
      R(c, 87, 27, 2, 6, "#33424f");
      R(c, 83, 33, 10, 12, "#48596a");
      R(c, 85, 35, 6, 8, frame % 2 ? "#ffcd75" : "#ffe0a0");
      c.globalAlpha = 0.25;
      ell(c, 88, 39, 13, 10, "#ffcd75");
      c.globalAlpha = 1;
      break;
    }
    case "mayordomo": {
      // Despacho: tablero de turnos con tarjetas e hilos,
      // escritorio con libro mayor, campana y farol ámbar.
      R(c, 14, 16, 44, 34, "#241407");
      R(c, 16, 18, 40, 30, "#3a2c5e");
      for (let i = 0; i < 6; i++) {
        const x = 19 + (i % 3) * 13;
        const y = 21 + Math.floor(i / 3) * 14;
        R(c, x, y, 10, 9, "#efe3c8");
        R(c, x + 1, y + 2, 8, 1, "#8a6a3a");
        R(c, x + 1, y + 5, 6, 1, "#b8a888");
        R(c, x + 4, y - 1, 2, 2, ["#c22e3e", "#38b764", "#41a6f6"][i % 3]!);
      }
      limb(c, 24, 25, 45, 39, 1, "#c026d3");
      limb(c, 45, 25, 24, 39, 1, "#5ce1ff");
      // Escritorio con libro mayor abierto y campana.
      R(c, 66, FLOOR_Y - 22, 52, 5, WOOD);
      R(c, 66, FLOOR_Y - 22, 52, 2, WOOD_L);
      R(c, 69, FLOOR_Y - 17, 5, 17, WOOD_D);
      R(c, 110, FLOOR_Y - 17, 5, 17, WOOD_D);
      R(c, 76, FLOOR_Y - 30, 24, 8, "#7a1e2e");
      R(c, 77, FLOOR_Y - 29, 22, 6, "#efe3c8");
      R(c, 87, FLOOR_Y - 29, 1, 6, "#c9ae74");
      ell(c, 108, FLOOR_Y - 26, 6, 4, GOLD_D);
      ell(c, 108, FLOOR_Y - 28, 4, 2, GOLD_L);
      if (frame % 2 === 0) R(c, 115, FLOOR_Y - 32, 2, 2, "#ffcd75");
      // Aro de llaves colgando y farol.
      ell(c, 62, 30, 4, 4, "#9fb4c4");
      R(c, 60, 33, 2, 7, GOLD_D);
      R(c, 60, 38, 3, 2, GOLD_D);
      R(c, 64, 33, 2, 6, "#c9d9e6");
      R(c, 104, 14, 2, 6, "#33424f");
      R(c, 100, 20, 10, 12, "#48596a");
      R(c, 102, 22, 6, 8, frame % 2 ? "#ffcd75" : "#ffe0a0");
      c.globalAlpha = 0.22;
      ell(c, 105, 26, 14, 11, "#ffcd75");
      c.globalAlpha = 1;
      break;
    }
  }
}

/** Detalle extra por sala: sombras de contacto y decoración propia. */
function roomPropsExtra(c: Ctx, type: RoomType, frame: number, seed: number) {
  const rnd = mulberry(seed * 31 + type.length * 977);
  // Sombras de contacto genéricas bajo la zona de muebles.
  contactShadow(c, 26, FLOOR_Y - 1, 20);
  contactShadow(c, 68, FLOOR_Y - 1, 24);
  contactShadow(c, 106, FLOOR_Y - 1, 18);
  switch (type) {
    case "cocina": {
      // Jamones colgando, frascos de especias y gato de cueva dormido.
      for (const x of [22, 34]) {
        R(c, x + 3, 14, 1, 6, "#9fb4c4");
        ell(c, x + 4, 25, 5, 6, "#8a3b1e");
        ell(c, x + 3, 23, 3, 4, "#b6542a");
      }
      for (let i = 0; i < 4; i++) {
        R(c, 94 + i * 7, 30, 5, 7, ["#c22e3e", "#37955f", "#e8c04a", "#6b2d8f"][i] ?? "#c22e3e");
        R(c, 95 + i * 7, 28, 3, 2, WOOD_D);
      }
      ell(c, 112, FLOOR_Y - 4, 8, 4, "#3a3a44");
      ell(c, 106, FLOOR_Y - 6, 4, 3, "#4a4a55");
      tri(c, 103, FLOOR_Y - 11, 3, 4, "#3a3a44", false);
      tri(c, 108, FLOOR_Y - 11, 3, 4, "#3a3a44", false);
      break;
    }
    case "destileria": {
      // Botellas azules en fila, goteo y barriles de agua con reflejo.
      for (let i = 0; i < 5; i++) {
        const x = 12 + i * 7;
        R(c, x, 28, 5, 9, "#1e5a9e");
        R(c, x + 1, 25, 3, 3, "#41a6f6");
        R(c, x + 1, 30, 1, 5, "#bdeaff");
      }
      ell(c, 31, FLOOR_Y - 18, 7, 2, "#41a6f6");
      ell(c, 113, FLOOR_Y - 18, 7, 2, "#41a6f6");
      R(c, 101, 50 + (frame % 2) * 4, 2, 4, "#73eff7");
      // Charco con reflejo bajo el alambique.
      c.globalAlpha = 0.35;
      ell(c, 70, FLOOR_Y - 2, 22, 3, "#2b7fd4");
      c.globalAlpha = 1;
      break;
    }
    case "generador": {
      // Rueda dentada lateral, cables por el suelo y panel de palancas.
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        R(c, 24 + Math.cos(a) * 11 - 2, 52 + Math.sin(a) * 11 - 2, 5, 5, "#8a6a2a");
      }
      ell(c, 24, 52, 11, 11, "#b98a3b");
      ell(c, 24, 52, 7, 7, "#6b4a1a");
      ell(c, 24, 52, 3, 3, "#241407");
      limb(c, 34, 62, 52, FLOOR_Y - 3, 3, "#1c1c22");
      limb(c, 88, 70, 108, FLOOR_Y - 3, 3, "#1c1c22");
      R(c, 104, 34, 18, 22, "#33424f");
      for (let i = 0; i < 3; i++) {
        limb(c, 108 + i * 6, 50, 106 + i * 6 + (i === frame % 3 ? 3 : 0), 40, 2, "#9fb4c4");
        ell(c, 106 + i * 6 + (i === frame % 3 ? 3 : 0), 39, 2, 2, "#c22e3e");
      }
      break;
    }
    case "granja": {
      // Luciérnagas entre hongos, carretilla y regadera de repuesto.
      for (let i = 0; i < 7; i++) {
        const x = 12 + rnd() * 104;
        const y = 30 + rnd() * 34;
        c.globalAlpha = 0.5;
        ell(c, x, y, 3, 3, "#a7f070");
        c.globalAlpha = 1;
        R(c, x, y, 1, 1, "#eaffd0");
      }
      R(c, 100, FLOOR_Y - 12, 18, 8, "#37955f");
      R(c, 102, FLOOR_Y - 14, 14, 4, "#4a3418");
      ell(c, 104, FLOOR_Y - 2, 3, 3, "#241407");
      limb(c, 116, FLOOR_Y - 8, 124, FLOOR_Y - 14, 2, WOOD_L);
      break;
    }
    case "forja": {
      // Espadas en la pared, cubo de temple con vapor y pila de carbón.
      for (const x of [98, 108]) {
        limb(c, x, 20, x + 3, 38, 3, "#c9d9e6");
        limb(c, x - 2, 36, x + 6, 36, 2, GOLD_D);
      }
      R(c, 50, FLOOR_Y - 12, 13, 12, "#48596a");
      ell(c, 56, FLOOR_Y - 12, 6, 2, "#41a6f6");
      ell(c, 40, FLOOR_Y - 4, 12, 5, "#1c1c22");
      ell(c, 36, FLOOR_Y - 7, 6, 4, "#2e2e38");
      ell(c, 45, FLOOR_Y - 6, 5, 3, "#101014");
      R(c, 38, FLOOR_Y - 9, 2, 2, "#e05a1e");
      break;
    }
    case "taller": {
      // Herramientas colgadas: sierra, llave, martillo y planos.
      R(c, 12, 18, 26, 20, "#57402a");
      R(c, 14, 20, 22, 16, "#6b4a2a");
      for (let i = 0; i < 6; i++) tri(c, 15 + i * 3, 30, 3, 4, "#c9d9e6");
      R(c, 15, 25, 18, 5, "#9fb4c4");
      limb(c, 96, 20, 102, 32, 3, "#9fb4c4");
      ell(c, 95, 19, 3, 3, "#c9d9e6");
      limb(c, 108, 22, 104, 34, 3, WOOD_L);
      R(c, 102, 17, 10, 6, "#6b7f8f");
      R(c, 44, 22, 20, 15, "#e8d5a8");
      R(c, 47, 25, 14, 1, "#2b7fd4");
      R(c, 47, 29, 10, 1, "#2b7fd4");
      ell(c, 58, 33, 3, 3, "#2b7fd4");
      break;
    }
    case "dormitorio": {
      // Alfombra, vela, juguete de hueso y cartel de "no molestar".
      ell(c, 64, FLOOR_Y - 2, 30, 4, "#53216e");
      ell(c, 64, FLOOR_Y - 2, 22, 3, "#6b2d8f");
      R(c, 116, FLOOR_Y - 10, 4, 8, "#e8dcc0");
      tri(c, 115, FLOOR_Y - 16, 6, 7, "#f28c28");
      R(c, 117, FLOOR_Y - 13, 2, 3, "#fff3b0");
      limb(c, 20, FLOOR_Y - 3, 28, FLOOR_Y - 5, 2, BONE);
      ell(c, 20, FLOOR_Y - 3, 2, 2, BONE);
      ell(c, 28, FLOOR_Y - 5, 2, 2, BONE);
      R(c, 52, 16, 24, 10, WOOD);
      R(c, 55, 19, 18, 2, "#ffcd75");
      R(c, 58, 22, 12, 2, "#d8b98a");
      break;
    }
    case "entrenamiento": {
      // Pesas de piedra, cuerda de saltar y trofeo de colmillos.
      ell(c, 22, FLOOR_Y - 7, 8, 7, "#48596a");
      ell(c, 22, FLOOR_Y - 7, 5, 4, "#6b7f8f");
      R(c, 30, FLOOR_Y - 9, 12, 4, WOOD_D);
      ell(c, 46, FLOOR_Y - 7, 8, 7, "#48596a");
      limb(c, 86, 24, 96, 34, 2, "#c9ae74");
      limb(c, 96, 34, 106, 24, 2, "#c9ae74");
      for (let i = 0; i < 3; i++) tri(c, 88 + i * 6, 16, 4, 8, BONE);
      R(c, 86, 14, 20, 3, GOLD_D);
      break;
    }
    case "biblioteca": {
      // Escalera de biblioteca, vela, globo y pila de libros.
      limb(c, 104, 22, 112, FLOOR_Y, 3, WOOD_L);
      limb(c, 114, 22, 120, FLOOR_Y, 3, WOOD_L);
      for (let i = 0; i < 5; i++) R(c, 105 + i, 32 + i * 10, 12, 2, WOOD);
      ell(c, 30, 30, 9, 9, "#2b7fd4");
      ell(c, 27, 27, 5, 4, "#37955f");
      ell(c, 34, 34, 4, 3, "#7cc24a");
      R(c, 28, 39, 4, 6, WOOD_D);
      for (let i = 0; i < 3; i++) {
        R(c, 8, FLOOR_Y - 6 - i * 5, 16 - i * 2, 5, ["#c22e3e", "#2b7fd4", "#37955f"][i] ?? "#c22e3e");
      }
      break;
    }
    case "enfermeria": {
      // Frascos de pociones, segunda camilla y planta medicinal.
      for (let i = 0; i < 4; i++) {
        const x = 86 + i * 9;
        ell(c, x + 3, 36, 4, 4, ["#c22e3e", "#37955f", "#6b2d8f", "#41a6f6"][i] ?? "#c22e3e");
        R(c, x + 2, 30, 2, 3, "#bdeaff");
      }
      R(c, 14, 40, 40, 5, WOOD);
      R(c, 16, 35, 36, 6, "#e8e0cc");
      R(c, 16, 35, 12, 6, "#fff");
      R(c, 30, 35, 22, 6, "#e8a8b8");
      R(c, 108, FLOOR_Y - 10, 10, 10, "#b6542a");
      for (let i = 0; i < 5; i++) {
        limb(c, 113, FLOOR_Y - 10, 106 + i * 4, FLOOR_Y - 20 - rnd() * 5, 2, "#37955f");
      }
      break;
    }
    case "radio": {
      // Mapa de la cueva, auriculares colgados y antena interior.
      R(c, 8, 16, 30, 22, "#e8d5a8");
      R(c, 11, 19, 24, 16, "#c9ae74");
      limb(c, 13, 32, 22, 24, 2, "#c22e3e");
      limb(c, 22, 24, 31, 29, 2, "#c22e3e");
      R(c, 30, 27, 3, 3, "#c22e3e");
      limb(c, 100, 30, 106, 22, 3, "#33424f");
      limb(c, 112, 30, 106, 22, 3, "#33424f");
      R(c, 98, 29, 5, 8, "#48596a");
      R(c, 110, 29, 5, 8, "#48596a");
      break;
    }
    case "almacen": {
      // Pila de oro, sacos etiquetados y barril de provisiones.
      ell(c, 58, FLOOR_Y - 3, 16, 5, GOLD_D);
      ell(c, 58, FLOOR_Y - 5, 12, 4, GOLD);
      ell(c, 54, FLOOR_Y - 7, 5, 3, GOLD_L);
      R(c, 48, FLOOR_Y - 16, 8, 6, "#e8d5a8");
      R(c, 50, FLOOR_Y - 14, 4, 2, "#8a6a3a");
      for (let i = 0; i < 5; i++) {
        R(c, 20 + rnd() * 80, FLOOR_Y - 4 - rnd() * 3, 3, 2, GOLD_L);
      }
      break;
    }
    case "mina": {
      // Sacos de mineral, pala, cartel de veta y gemas sueltas.
      ell(c, 102, FLOOR_Y - 7, 9, 7, "#6b543a");
      ell(c, 102, FLOOR_Y - 13, 4, 3, "#57432c");
      tri(c, 99, FLOOR_Y - 18, 5, 6, TURQ, false);
      ell(c, 34, FLOOR_Y - 6, 8, 6, "#7a6242");
      tri(c, 32, FLOOR_Y - 15, 4, 5, "#e879f9", false);
      limb(c, 8, FLOOR_Y - 2, 14, FLOOR_Y - 18, 2, WOOD_L);
      ell(c, 15, FLOOR_Y - 20, 4, 5, "#9fb4c4");
      R(c, 46, 14, 30, 11, WOOD);
      R(c, 46, 14, 30, 2, WOOD_XL);
      tri(c, 58, 17, 6, 6, TURQ, false);
      R(c, 50, 19, 6, 2, "#ffcd75");
      R(c, 67, 19, 6, 2, "#ffcd75");
      for (let i = 0; i < 8; i++) {
        R(c, 12 + rnd() * 100, FLOOR_Y - 3 - rnd() * 3, 2, 2, rnd() > 0.5 ? TURQ : "#e879f9");
      }
      break;
    }
  }
}


/** Plano lejano de cada sala: siluetas oscuras tras los muebles
 *  (arcos, estanterías lejanas, ventana de cristal, túnel) que dan
 *  la tercera capa de fondo sin competir con el plano de trabajo. */
function roomBackdrop(c: Ctx, type: RoomType, seed: number) {
  const rnd = mulberry(seed * 613 + type.length * 37);
  const dark = "rgba(16,12,44,0.55)";
  const darker = "rgba(10,8,32,0.65)";
  // Arco excavado al fondo con luz lejana según la sala.
  const archX = type === "mina" ? 88 : 64;
  c.fillStyle = darker;
  c.beginPath();
  c.ellipse(archX, 58, 34, 40, 0, Math.PI, 0);
  c.fillRect(archX - 34, 58, 68, FLOOR_Y - 58);
  c.fill();
  c.globalAlpha = 0.35;
  ell(c, archX, 52, 22, 26, `rgb(${ROOM_LIGHT[type].rgb})`);
  c.globalAlpha = 1;
  // Siluetas lejanas específicas, desaturadas y en sombra.
  c.fillStyle = dark;
  switch (type) {
    case "biblioteca": case "almacen": case "cocina": case "enfermeria": case "hospital":
      for (const bx of [16, 92]) {
        c.fillRect(bx, 26, 20, FLOOR_Y - 26);
        for (let y = 34; y < FLOOR_Y - 6; y += 12) c.fillRect(bx - 1, y, 22, 2);
      }
      break;
    case "mina":
      c.beginPath(); c.ellipse(30, 60, 16, 24, 0, Math.PI, 0); c.fill();
      c.fillRect(14, 60, 32, FLOOR_Y - 60);
      break;
    case "granja":
      for (let i = 0; i < 5; i++) {
        const x = 14 + i * 25 + rnd() * 6;
        tri(c, x, 34 + rnd() * 8, 12, 26, dark, false);
      }
      break;
    case "generador": case "radio": case "destileria":
      for (const px of [18, 104]) {
        c.fillRect(px, 14, 6, FLOOR_Y - 14);
        c.fillRect(px - 2, 30, 10, 4);
        c.fillRect(px - 2, 52, 10, 4);
      }
      c.fillRect(18, 14, 92, 5);
      break;
    case "dormitorio":
      for (const bx of [18, 88]) c.fillRect(bx, 30, 22, FLOOR_Y - 30);
      break;
    case "forja": case "fundicion": case "taller": case "entrenamiento":
      c.fillRect(14, 22, 18, FLOOR_Y - 22);
      c.fillRect(96, 22, 18, FLOOR_Y - 22);
      c.fillRect(14, 22, 100, 5);
      break;
  }
  // Sombra de contacto del plano lejano sobre el suelo.
  c.globalAlpha = 0.35;
  ell(c, archX, FLOOR_Y - 2, 36, 4, "#000000");
  c.globalAlpha = 1;
}

/** Detalles específicos extra por sala (segunda pasada de props). */
function roomDetails(c: Ctx, type: RoomType, frame: number, seed: number) {
  const rnd = mulberry(seed * 271 + type.length * 101);
  switch (type) {
    case "cocina": {
      // Cuchillos en imán, sartenes colgando, vapor de la olla.
      R(c, 10, 26, 22, 3, WOOD_D);
      for (let i = 0; i < 3; i++) {
        limb(c, 14 + i * 7, 29, 15 + i * 7, 38, 2, "#c9d9e6");
        R(c, 13 + i * 7, 36, 3, 4, WOOD_D);
      }
      for (const x of [104, 116]) {
        R(c, x, 14, 1, 6, "#9fb4c4");
        ell(c, x, 26, 6, 6, "#2e2e38");
        ell(c, x, 26, 4, 4, "#48596a");
      }
      for (let i = 0; i < 3; i++) {
        const yy = 40 - ((frame + i) % 2) * 4 - i * 2;
        c.globalAlpha = 0.35;
        ell(c, 62 + i * 6, yy, 3, 4, "#e8f2ff");
        c.globalAlpha = 1;
      }
      break;
    }
    case "destileria": {
      // Tubo con líquido y burbujas subiendo en el alambique.
      R(c, 100, 20, 4, 26, "#173a36");
      R(c, 101, 26, 2, 18, "#41a6f6");
      for (let i = 0; i < 4; i++) {
        const by = 62 - ((i * 9 + frame * 5) % 26);
        ell(c, 62 + (i % 3) * 7, by, 2, 2, "#bdeaff");
      }
      limb(c, 40, 30, 52, 44, 3, "#9fb4c4");
      R(c, 36, 24, 9, 8, "#48596a");
      break;
    }
    case "generador": {
      // Medidor con aguja, bobinas laterales y chispas.
      ell(c, 24, 30, 8, 8, "#e8dcc0");
      ell(c, 24, 30, 8, 8, "rgba(0,0,0,0)");
      limb(c, 24, 30, 24 + (frame ? 5 : -4), 24, 2, "#c22e3e");
      for (const bx of [40, 94]) {
        for (let i = 0; i < 4; i++) R(c, bx, 52 + i * 6, 8, 3, i % 2 ? "#b6542a" : "#d97c3f");
      }
      if (frame) { R(c, 46, 44, 2, 2, "#73eff7"); R(c, 96, 40, 2, 2, "#fff3b0"); }
      break;
    }
    case "granja": {
      // Surcos en el suelo, espantapájaros y goteo de riego.
      for (let i = 0; i < 6; i++) {
        limb(c, 10 + i * 19, FLOOR_Y - 1, 16 + i * 19, FLOOR_Y - 9, 2, "rgba(20,12,6,0.6)");
      }
      R(c, 116, 30, 3, 30, WOOD_D);
      R(c, 106, 38, 22, 3, WOOD_D);
      ell(c, 117, 26, 5, 5, "#c9ae74");
      tri(c, 110, 22, 14, 5, "#e8c04a");
      R(c, 110, 40, 14, 12, "#7a4a20");
      R(c, 8, 18, 112, 2, "#48596a");
      for (let i = 0; i < 5; i++) R(c, 20 + i * 22, 22 + ((frame + i) % 2) * 6, 1, 3, "#73eff7");
      break;
    }
    case "forja": {
      // Fuelle, lingotes apilados y brasas.
      tri(c, 50, 44, 16, 12, "#8a5a34");
      R(c, 64, 48, 8, 3, "#48596a");
      limb(c, 52, 44, 46, 36, 3, WOOD_L);
      for (let i = 0; i < 3; i++) R(c, 100 + (i % 2) * 4, FLOOR_Y - 6 - i * 4, 14, 4, i === 2 ? GOLD_L : "#9fb4c4");
      for (let i = 0; i < 5; i++) R(c, 14 + rnd() * 28, FLOOR_Y - 4 - rnd() * 3, 2, 2, frame ? "#ff8a3b" : "#e05a1e");
      break;
    }
    case "taller": {
      // Lámpara de banco con luz, piezas y tornillos.
      limb(c, 92, 58, 84, 42, 3, "#33424f");
      tri(c, 76, 34, 16, 10, "#37955f");
      c.globalAlpha = 0.3;
      ell(c, 84, 52, 14, 10, "#ffcd75");
      c.globalAlpha = 1;
      R(c, 80, 44, 3, 3, "#fff3b0");
      for (let i = 0; i < 6; i++) R(c, 48 + rnd() * 40, 56, 3, 2, "#c9d9e6");
      ell(c, 30, FLOOR_Y - 5, 7, 5, "#48596a");
      break;
    }
    case "dormitorio": {
      // Lámpara colgante cálida, baúl con manta y zapatillas.
      R(c, 63, 12, 2, 10, "#33424f");
      tri(c, 56, 22, 16, 9, "#e8a8b8");
      c.globalAlpha = 0.35;
      ell(c, 64, 36, 16, 12, "#ffcd75");
      c.globalAlpha = 1;
      R(c, 62, 30, 4, 4, "#fff3b0");
      R(c, 44, FLOOR_Y - 12, 20, 12, WOOD);
      R(c, 44, FLOOR_Y - 12, 20, 4, "#6b2d8f");
      R(c, 52, FLOOR_Y - 9, 4, 5, GOLD);
      ell(c, 92, FLOOR_Y - 2, 5, 2, "#c22e3e");
      ell(c, 102, FLOOR_Y - 2, 5, 2, "#c22e3e");
      break;
    }
    case "entrenamiento": {
      // Saco de boxeo colgando y marcas de tiza en el suelo.
      R(c, 28, 12, 2, 12, "#9fb4c4");
      ell(c, 29, 38, 8, 15, "#7a3b16");
      ell(c, 29, 36, 6, 12, "#9e4a20");
      R(c, 23, 30, 12, 3, "#e8dcc0");
      for (let i = 0; i < 4; i++) {
        limb(c, 52 + i * 14, FLOOR_Y - 2, 58 + i * 14, FLOOR_Y - 2, 1, "rgba(232,220,192,0.7)");
      }
      ell(c, 70, FLOOR_Y - 3, 16, 2, "rgba(232,220,192,0.35)");
      break;
    }
    case "biblioteca": {
      // Velas en la mesa, pergaminos enrollados y marcapáginas.
      for (const x of [56, 78]) {
        R(c, x, 56, 3, 7, "#e8dcc0");
        tri(c, x - 1, 49, 5, 7, frame ? "#ffcd3b" : "#f28c28");
        c.globalAlpha = 0.3;
        ell(c, x + 1, 54, 8, 6, "#ffcd75");
        c.globalAlpha = 1;
      }
      for (let i = 0; i < 3; i++) {
        ell(c, 92 + i * 7, FLOOR_Y - 4, 3, 3, "#e8d5a8");
        R(c, 90 + i * 7, FLOOR_Y - 7, 5, 4, "#efe3c8");
      }
      break;
    }
    case "enfermeria": {
      // Cortina de camilla, biombo y lámpara de cruz.
      R(c, 64, 30, 2, 34, "#9fb4c4");
      for (let i = 0; i < 4; i++) R(c, 66 + i * 4, 32, 3, 30, i % 2 ? "#7cc2a8" : "#a8dcc8");
      R(c, 104, 16, 2, 8, "#33424f");
      R(c, 98, 24, 14, 10, "#e8e0cc");
      R(c, 103, 26, 4, 6, "#c22e3e");
      R(c, 101, 28, 8, 3, "#c22e3e");
      c.globalAlpha = 0.3;
      ell(c, 105, 30, 12, 9, "#c8ffe8");
      c.globalAlpha = 1;
      break;
    }
    case "radio": {
      // Ondas saliendo, cables al suelo y taza junto a la consola.
      for (let i = 0; i < 3; i++) {
        c.globalAlpha = frame === i % 2 ? 0.8 : 0.35;
        ell(c, 112 + i * 5, 10 - i * 2, 3 + i * 2, 3 + i * 2, "rgba(92,225,255,0.5)");
        c.globalAlpha = 1;
      }
      limb(c, 52, 78, 40, FLOOR_Y - 2, 2, "#1c1c22");
      limb(c, 80, 78, 96, FLOOR_Y - 2, 2, "#1c1c22");
      R(c, 86, 42, 7, 6, "#c22e3e");
      R(c, 87, 40, 5, 2, "#6b3410");
      break;
    }
    case "almacen": {
      // Etiquetas en cajas y sacos, báscula y cuerda con gancho.
      for (const [x, y] of [[20, FLOOR_Y - 36], [48, FLOOR_Y - 14], [94, FLOOR_Y - 18]] as const) {
        R(c, x, y, 10, 7, "#e8d5a8");
        R(c, x + 2, y + 2, 6, 1, "#8a6a3a");
        R(c, x + 2, y + 4, 4, 1, "#8a6a3a");
      }
      R(c, 62, 14, 2, 16, "#9fb4c4");
      limb(c, 63, 30, 58, 36, 2, "#9fb4c4");
      limb(c, 63, 30, 68, 36, 2, "#9fb4c4");
      R(c, 56, 36, 14, 10, WOOD);
      break;
    }
    case "mina": {
      // Faroles extra, vetas con brillo y carril con tope.
      for (const x of [18, 118]) {
        R(c, x, 20, 2, 6, "#33424f");
        R(c, x - 4, 26, 10, 12, "#48596a");
        R(c, x - 2, 28, 6, 8, frame ? "#ffe0a0" : "#ffcd75");
        c.globalAlpha = 0.22;
        ell(c, x + 1, 32, 11, 9, "#ffcd75");
        c.globalAlpha = 1;
      }
      R(c, 112, FLOOR_Y - 10, 4, 10, WOOD_D);
      for (let i = 0; i < 6; i++) R(c, 8 + rnd() * 40, 24 + rnd() * 44, 2, 2, "#ffffff");
      break;
    }
  }
}

/** Primer plano estático: props grandes y oscuros recortados en las
 *  esquinas inferiores, con filo de luz de la sala. Tapan la base
 *  del plano de trabajo y venden la profundidad. */
function roomForeground(c: Ctx, type: RoomType, seed: number) {
  const rim = `rgba(${ROOM_LIGHT[type].rgb},0.5)`;
  const dark = "#141033";
  const left = seed % 2 === 0;
  const bx = left ? -8 : SW - 20;
  // Barril/caja grande recortado en una esquina.
  ell(c, bx + 14, SH - 8, 15, 18, dark);
  ell(c, bx + 14, SH - 8, 12, 15, "#241a4d");
  R(c, bx + 2, SH - 18, 24, 3, "#0d0a24");
  R(c, bx + 2, SH - 6, 24, 3, "#0d0a24");
  c.fillStyle = rim;
  c.fillRect(left ? bx + 24 : bx + 2, SH - 24, 2, 20);
  // Tubería/roca recortada en la esquina opuesta.
  const px = left ? SW - 12 : 0;
  if (type === "generador" || type === "destileria" || type === "radio") {
    R(c, px, 30, 12, SH - 30, "#1a1438");
    R(c, px, 44, 12, 5, "#0d0a24");
    R(c, px, 68, 12, 5, "#0d0a24");
    c.fillStyle = rim;
    c.fillRect(left ? px : px + 10, 30, 2, SH - 30);
  } else {
    ell(c, px + 6, SH - 4, 14, 10, dark);
    ell(c, px + 2, SH - 10, 9, 7, "#241a4d");
    c.fillStyle = rim;
    c.fillRect(px + 4, SH - 16, 6, 2);
  }
  // Viñeta inferior: el frente de la sala cae en sombra.
  const vg = c.createLinearGradient(0, SH - 26, 0, SH);
  vg.addColorStop(0, "rgba(8,6,28,0)");
  vg.addColorStop(1, "rgba(8,6,28,0.5)");
  c.fillStyle = vg;
  c.fillRect(0, SH - 26, SW, 26);
}

/** Decoración de nivel: alfombra, estandarte y remates dorados. */
function levelDecor(c: Ctx, level: number, seed: number) {
  if (level >= 3) {
    ell(c, 64, FLOOR_Y + 3, 34, 4, "#7a1e2e");
    ell(c, 64, FLOOR_Y + 3, 26, 3, "#9e2233");
    banner(c, 8 + (seed % 3) * 4, 14, "#53216e");
  }
  if (level >= 5) {
    R(c, 0, FLOOR_Y, SW, 2, GOLD_D);
    for (let x = 8; x < SW; x += 24) {
      ell(c, x, FLOOR_Y + 1, 2, 2, GOLD_L);
    }
    crystals(c, 104, 12, 1);
    torch(c, 64, 30, seed);
  }
}

export function roomSceneCanvas(
  type: RoomType,
  level: number,
  frame: number,
  seed: number,
): HTMLCanvasElement {
  const f = ((frame % 2) + 2) % 2;
  return cachedCanvas(`room8-${type}-${level}-${f}-${seed}`, SW, SH, (c) => {
    cave(c, seed, TINTS[type], f, level, type);
    roomBackdrop(c, type, seed);
    platform(c, seed);
    // Mobiliario grande a altura completa de la celda: los props se
    // escalan anclados al suelo (horno, caldero, literas y cajas de
    // hongos ocupan la sala de arriba abajo, como la referencia).
    c.save();
    c.translate(64, FLOOR_Y);
    c.scale(1.14, 1.17);
    c.translate(-64, -FLOOR_Y);
    roomProps(c, type, f, seed);
    roomPropsExtra(c, type, f, seed);
    roomDetails(c, type, f, seed);
    c.restore();
    roomForeground(c, type, seed);
    levelDecor(c, level, seed);
    if (seed % 3 === 1) ladder(c, SW - 15, FLOOR_Y + 2, SH);
  });
}

export function roomScene(
  type: RoomType,
  level: number,
  frame: number,
  seed: number,
): string {
  const f = ((frame % 2) + 2) % 2;
  const key = `room7-${type}-${level}-${f}-${seed}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const url = roomSceneCanvas(type, level, f, seed).toDataURL("image/png");
  cache.set(key, url);
  return url;
}

/** Miniatura de sala para paneles: la misma escena decorada. */
export function roomIcon(type: RoomType): string {
  return roomScene(type, 2, 0, 5);
}

/** Fósil incrustado en la roca: amonite en espiral, costillas o helecho. */
function fossil(c: Ctx, x: number, y: number, kind: number) {
  c.globalAlpha = 0.85;
  if (kind === 0) {
    // Amonite: espiral de hueso sobre sombra de la cavidad.
    ell(c, x, y, 9, 8, "#0b0820aa");
    for (let a = 0; a < Math.PI * 5; a += 0.35) {
      const r = 1 + a * 1.15;
      R(c, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.85, 2, 2, "#d8c9a3");
    }
    ell(c, x, y, 2, 2, "#efe3c8");
  } else if (kind === 1) {
    // Costillas de una bestia antigua.
    limb(c, x - 12, y, x + 12, y - 2, 2, "#d8c9a3");
    for (let i = 0; i < 5; i++) {
      const rx = x - 9 + i * 5;
      limb(c, rx, y - 1, rx - 3, y + 9, 2, "#c9b896");
      limb(c, rx, y - 1, rx - 2, y - 8, 1, "#c9b89688");
    }
  } else {
    // Helecho fosilizado.
    limb(c, x, y + 10, x + 2, y - 10, 2, "#b8a888");
    for (let i = 0; i < 6; i++) {
      const fy = y + 7 - i * 3;
      limb(c, x + 1, fy, x - 7 + i, fy - 4, 1, "#c9b896");
      limb(c, x + 1, fy, x + 9 - i, fy - 4, 1, "#c9b896");
    }
  }
  c.globalAlpha = 1;
}

/** Veta de cristal azul ramificada que recorre la pared. */
function crystalVein(c: Ctx, rnd: () => number, x0: number, y0: number) {
  let x = x0;
  let y = y0;
  const dir = rnd() > 0.5 ? 1 : -1;
  c.globalAlpha = 0.08;
  ell(c, x0 + dir * 14, y0 + 12, 20, 12, "#2fb9ff");
  c.globalAlpha = 1;
  for (let i = 0; i < 16; i++) {
    R(c, x, y, 3, 2, "#1668b5");
    R(c, x + 1, y, 2, 1, TURQ_L);
    if (i % 4 === 2) {
      // Rama lateral con cristalito.
      let bx = x;
      let by = y;
      for (let j = 0; j < 5; j++) {
        R(c, bx, by, 2, 1, TURQ);
        bx += dir * 2;
        by -= 2;
      }
      tri(c, bx - 2, by - 5, 4, 6, TURQ, false);
      R(c, bx, by - 4, 1, 2, "#ffffff");
    }
    x += dir * (2 + rnd() * 3);
    y += 2 + rnd() * 2.5;
    if (x < 4 || x > SW - 6 || y > SH - 8) break;
  }
}

/**
 * Roca sin excavar: pared continua de estratos ondulados (pizarra
 * oscura, índigo y marrón) con grietas, fósiles incrustados, vetas de
 * cristal azul brillante y un pico grabado tenue que marca la celda
 * como excavable. Cada celda varía con su semilla: nada de botones.
 */
export function rockSceneCanvas(seed: number): HTMLCanvasElement {
  return cachedCanvas(`rock6-${seed}`, SW, SH, (c) => {
    const rnd = mulberry(seed * 6151 + 29);
    // Estratos ondulados: bandas con borde irregular, no rectángulos.
    const strata = [
      "#2e2440", "#4a3428", "#241a4d", "#3a2c50", "#57402e",
      "#1e2a4a", "#33265e", "#463226", "#241a4d", "#171233",
    ];
    const phase = rnd() * 10;
    strata.forEach((col, i) => {
      const y0 = i * 10 - 4;
      c.fillStyle = col;
      c.beginPath();
      c.moveTo(0, SH);
      for (let x = 0; x <= SW; x += 8) {
        c.lineTo(x, y0 + Math.sin(x * 0.055 + phase + i * 1.7) * 3.5);
      }
      c.lineTo(SW, SH);
      c.closePath();
      c.fill();
      // Filo claro del estrato (luz rasante de la cueva).
      c.globalAlpha = 0.20;
      for (let x = 0; x < SW; x += 4) {
        R(c, x, y0 + Math.sin(x * 0.055 + phase + i * 1.7) * 3.5, 4, 1, "#cdbcf5");
      }
      c.globalAlpha = 1;
    });
    // Grano de roca: manchas, guijarros y huecos.
    for (let i = 0; i < 200; i++) {
      const s = 1 + rnd() * 4;
      R(c, rnd() * SW, rnd() * SH, s, s * 0.7, rnd() > 0.5 ? "#00000055" : "#ffffff12");
    }
    for (let i = 0; i < 16; i++) {
      const x = rnd() * SW;
      const y = rnd() * SH;
      ell(c, x, y, 4 + rnd() * 8, 3 + rnd() * 5, "#00000044");
      ell(c, x - 2, y - 2, 3 + rnd() * 4, 2 + rnd() * 2, "#8a7ac966");
    }
    // Grietas ramificadas.
    for (let i = 0; i < 6; i++) {
      let x = rnd() * SW;
      let y = rnd() * 36;
      for (let j = 0; j < 10; j++) {
        R(c, x, y, 2, 4, "#0b0820");
        R(c, x + 2, y + 1, 1, 3, "#57488f88");
        if (j === 5 && rnd() > 0.4) limb(c, x, y, x + (rnd() * 16 - 8), y + 8, 1, "#0b0820");
        x += rnd() * 5 - 2.5;
        y += 4;
      }
    }
    // Fósiles y vetas de cristal: la pared cuenta su historia.
    fossil(c, 24 + (seed % 4) * 26, 30 + (seed % 3) * 18, seed % 3);
    if (seed % 2 === 0) fossil(c, 96 - (seed % 3) * 18, 66, (seed + 1) % 3);
    crystalVein(c, rnd, 14 + (seed % 5) * 20, 16 + (seed % 3) * 10);
    if (seed % 3 !== 1) crystalVein(c, rnd, 104 - (seed % 4) * 16, 44);
    // Cristales azules brillantes incrustados.
    crystals(c, 44 + (seed % 4) * 12, 52 + (seed % 2) * 10, 1.5);
    if (seed % 2 === 0) crystals(c, 14 + (seed % 4) * 26, 74, 0.9);
    if (seed % 3 === 1) crystals(c, 100, 22, 0.9);
    // Pepitas de oro y marcas de pico antiguas.
    for (let i = 0; i < 12; i++) {
      R(c, rnd() * SW, 18 + rnd() * 64, 2, 2, rnd() > 0.5 ? GOLD_L : TURQ);
    }
    for (let i = 0; i < 9; i++) {
      const x = rnd() * SW;
      const y = 22 + rnd() * 54;
      limb(c, x, y, x + 5, y + 3, 1, "#00000077");
      limb(c, x + 1, y + 4, x + 6, y + 7, 1, "#00000077");
      limb(c, x, y - 1, x + 5, y + 2, 1, "#ffffff22");
    }
    // Pico grabado en el centro: señal de «aquí se excava». Cabeza
    // curva de acero con dos puntas hacia abajo y mango diagonal de
    // madera que la atraviesa: se reconoce como pico de minería.
    c.globalAlpha = 0.42;
    // Mango diagonal (abajo-izquierda -> centro de la cabeza).
    limb(c, 50, 70, 65, 42, 5, "#0b0820");
    limb(c, 50, 70, 65, 42, 3, "#9a6530");
    limb(c, 49, 69, 64, 41, 1, "#d8a860");
    // Cabeza curva: arco grueso que baja hasta las dos puntas.
    for (let i = 0; i <= 14; i++) {
      const px = 42 + i * 3.1;
      const py = 34 + Math.pow(Math.abs(i - 7) / 7, 1.6) * 13;
      R(c, px - 1, py - 1, 5, 6, "#0b0820");
      R(c, px, py, 3, 4, "#9fb4c4");
      R(c, px, py - 1, 3, 1, "#e6f2fb");
      R(c, px, py + 3, 3, 1, "#5d7183");
    }
    // Puntas afiladas en los extremos.
    tri(c, 40, 45, 5, 8, "#0b0820");
    tri(c, 41, 45, 3, 7, "#c9d9e6");
    tri(c, 83, 45, 5, 8, "#0b0820");
    tri(c, 84, 45, 3, 7, "#c9d9e6");
    // Ojo central donde el mango atraviesa la cabeza.
    R(c, 62, 36, 6, 7, "#7a4a20");
    R(c, 63, 37, 2, 5, "#d8a860");
    c.globalAlpha = 1;
    // Estalactitas de primer plano y suelo de escombros.
    for (let x = -4; x < SW; x += 8 + rnd() * 10) {
      const len = 10 + rnd() * 20;
      const w = 7 + rnd() * 8;
      tri(c, x, 0, w, len, "#120e2e");
      tri(c, x + 1, 0, w * 0.55, len * 0.8, "#33265e");
      R(c, x + w / 2, len - 2, 1, 2, "#8a7ac9");
    }
    R(c, 0, SH - 7, SW, 7, "#141033");
    for (let i = 0; i < 30; i++) {
      R(c, rnd() * SW, SH - 7 + rnd() * 5, 3, 2, rnd() > 0.5 ? "#4a3a8f" : "#57402e");
    }
    if (seed % 4 === 2) {
      ell(c, 96, SH - 13, 6, 5, BONE);
      R(c, 93, SH - 14, 2, 3, "#241407");
      R(c, 98, SH - 14, 2, 3, "#241407");
      limb(c, 84, SH - 9, 92, SH - 11, 2, BONE);
    }
    const vig = c.createRadialGradient(64, 48, 26, 64, 48, 94);
    vig.addColorStop(0, "rgba(11,8,32,0)");
    vig.addColorStop(1, "rgba(11,8,32,0.5)");
    c.fillStyle = vig;
    c.fillRect(0, 0, SW, SH);
  });
}

export function rockScene(seed: number): string {
  const key = `rock6-${seed}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const url = rockSceneCanvas(seed).toDataURL("image/png");
  cache.set(key, url);
  return url;
}

// ---------------------------------------------------------------- enemigos
// Sprites pixel propios por tipo de enemigo (64x56, 4 frames de ataque),
// con contorno oscuro chunky como los orcos.

function drawEnemy(c: Ctx, type: EnemyType, frame: number, level: 1 | 2 | 3 = 1) {
  const f = ((frame % 4) + 4) % 4;
  const bob = [0, 1, 2, 1][f] ?? 0;
  const lunge = f === 2 ? -3 : 0; // embiste hacia los orcos (izquierda)
  switch (type) {
    case "rata": {
      // Cola rosada enroscada, cuerpo gris, hocico y dientes.
      for (let i = 0; i < 9; i++) {
        R(c, 48 + i * 1.6, 46 - Math.sin(i * 0.7 + f) * 3, 3, 3, "#d98aa6");
      }
      ell(c, 34 + lunge, 40 + bob, 17, 11, "#4a4a5e");
      ell(c, 32 + lunge, 37 + bob, 15, 9, "#6b6b82");
      ell(c, 28 + lunge, 34 + bob, 9, 5, "#8a8aa3");
      // Púas del lomo
      for (let i = 0; i < 6; i++) tri(c, 24 + lunge + i * 5, 24 + bob + (i % 2) * 2, 5, 8, "#3a3a4c", false);
      // Cabeza y hocico
      ell(c, 17 + lunge, 36 + bob, 10, 8, "#6b6b82");
      ell(c, 15 + lunge, 34 + bob, 7, 5, "#8a8aa3");
      tri(c, 4 + lunge, 36 + bob, 10, 7, "#7a7a94");
      ell(c, 6 + lunge, 39 + bob, 3, 3, "#e88bb0");
      // Orejas rosadas
      ell(c, 20 + lunge, 26 + bob, 5, 6, "#4a4a5e");
      ell(c, 20 + lunge, 26 + bob, 3, 4, "#e88bb0");
      ell(c, 28 + lunge, 25 + bob, 5, 6, "#4a4a5e");
      ell(c, 28 + lunge, 25 + bob, 3, 4, "#d98aa6");
      // Ojo rojo y dientes
      R(c, 13 + lunge, 33 + bob, 4, 4, "#1a0e04");
      R(c, 14 + lunge, 34 + bob, 2, 2, "#e03a2e");
      R(c, 8 + lunge, 42 + bob, 3, 5, BONE);
      R(c, 12 + lunge, 42 + bob, 3, f === 2 ? 6 : 4, BONE);
      // Bigotes
      limb(c, 8 + lunge, 38 + bob, 0, 35 + bob, 1, "#c9c9d9");
      limb(c, 8 + lunge, 40 + bob, 0, 41 + bob, 1, "#c9c9d9");
      // Patas con garras
      const step = f % 2 === 0 ? 2 : -2;
      limb(c, 24 + lunge, 48, 22 + step, 54, 5, "#4a4a5e");
      limb(c, 42 + lunge, 48, 44 - step, 54, 5, "#3a3a4c");
      R(c, 18 + step, 53, 8, 3, "#d98aa6");
      R(c, 40 - step, 53, 8, 3, "#d98aa6");
      break;
    }
    case "goblin": {
      // Saqueador verde amarillento con capucha, daga y saco de oro.
      const dy = bob;
      // Piernas y botas
      limb(c, 28 + lunge, 42 + dy, 25, 52, 6, "#4a3418");
      limb(c, 38 + lunge, 42 + dy, 41, 52, 6, "#3d2a12");
      R(c, 20, 51, 10, 4, "#241407");
      R(c, 37, 51, 10, 4, "#1a0e04");
      // Saco de botín a la espalda
      ell(c, 50 + lunge, 34 + dy, 10, 12, "#8a6a3a");
      ell(c, 48 + lunge, 30 + dy, 7, 8, "#a8844a");
      R(c, 46 + lunge, 22 + dy, 7, 5, "#6b5226");
      ell(c, 52 + lunge, 40 + dy, 3, 3, GOLD);
      ell(c, 46 + lunge, 44 + dy, 2, 2, GOLD_L);
      // Torso con chaleco de cuero y cinturón
      R(c, 24 + lunge, 28 + dy, 18, 15, "#7ab648");
      R(c, 24 + lunge, 28 + dy, 18, 10, "#5a3a1a");
      R(c, 30 + lunge, 28 + dy, 6, 10, "#7ab648");
      R(c, 23 + lunge, 40 + dy, 20, 4, WOOD_D);
      R(c, 31 + lunge, 40 + dy, 5, 4, GOLD);
      // Brazo con daga: sube y apuñala
      const handY = [20, 14, 30, 22][f] ?? 20;
      limb(c, 26 + lunge, 31 + dy, 14 + lunge, handY + dy, 6, "#5c8f36");
      ell(c, 13 + lunge, handY + dy, 4, 4, "#7ab648");
      limb(c, 12 + lunge, handY + dy, 4 + lunge, handY - 8 + dy, 3, "#c9d9e6");
      tri(c, 1 + lunge, handY - 13 + dy, 6, 7, "#eef6fc", false);
      R(c, 10 + lunge, handY - 2 + dy, 6, 3, GOLD_D);
      // Brazo trasero
      limb(c, 41 + lunge, 31 + dy, 47 + lunge, 40 + dy, 6, "#5c8f36");
      // Cabeza: orejas enormes, capucha, sonrisa con colmillos
      tri(c, 8 + lunge, 8 + dy, 14, 8, "#5c8f36");
      tri(c, 44 + lunge, 8 + dy, 14, 8, "#5c8f36");
      tri(c, 12 + lunge, 10 + dy, 8, 5, "#d98aa6");
      tri(c, 46 + lunge, 10 + dy, 8, 5, "#d98aa6");
      ell(c, 33 + lunge, 17 + dy, 11, 10, "#5c8f36");
      ell(c, 32 + lunge, 16 + dy, 10, 9, "#8fd94f");
      ell(c, 28 + lunge, 13 + dy, 5, 4, "#b8f06e");
      // Capucha marrón
      ell(c, 34 + lunge, 8 + dy, 12, 6, "#5a3a1a");
      R(c, 23 + lunge, 6 + dy, 22, 4, "#6b4423");
      tri(c, 42 + lunge, 2 + dy, 8, 8, "#5a3a1a", false);
      // Ojos amarillos y ceño
      limb(c, 24 + lunge, 14 + dy, 30 + lunge, 16 + dy, 2, "#2c4a12");
      limb(c, 42 + lunge, 14 + dy, 36 + lunge, 16 + dy, 2, "#2c4a12");
      R(c, 25 + lunge, 16 + dy, 4, 3, "#1a0e04");
      R(c, 37 + lunge, 16 + dy, 4, 3, "#1a0e04");
      R(c, 26 + lunge, 17 + dy, 2, 2, "#ffcd3b");
      R(c, 38 + lunge, 17 + dy, 2, 2, "#ffcd3b");
      // Nariz puntiaguda y boca
      tri(c, 29 + lunge, 19 + dy, 7, 6, "#5c8f36");
      R(c, 26 + lunge, 24 + dy, 14, 3, "#2c1a08");
      tri(c, 27 + lunge, 22 + dy, 3, 5, BONE, false);
      tri(c, 36 + lunge, 22 + dy, 3, 5, BONE, false);
      break;
    }
    case "saqueador": {
      // Orco saqueador (v0.256): más grande que el goblin,
      // antifaz, hacha y saco de botín a la espalda.
      const dy = bob;
      limb(c, 27 + lunge, 42 + dy, 23, 52, 8, "#3d2a12");
      limb(c, 40 + lunge, 42 + dy, 44, 52, 8, "#2c1e0c");
      R(c, 17, 51, 12, 4, "#241407");
      R(c, 39, 51, 12, 4, "#1a0e04");
      // Saco de botín
      ell(c, 53 + lunge, 32 + dy, 10, 13, "#8a6a3a");
      ell(c, 51 + lunge, 28 + dy, 7, 8, "#a8844a");
      R(c, 49 + lunge, 19 + dy, 7, 5, "#6b5226");
      ell(c, 55 + lunge, 38 + dy, 3, 3, GOLD);
      ell(c, 49 + lunge, 43 + dy, 2, 2, GOLD_L);
      // Torso musculoso con correa cruzada
      R(c, 22 + lunge, 26 + dy, 22, 17, "#4f9e3a");
      R(c, 22 + lunge, 26 + dy, 10, 17, "#6fca3a");
      R(c, 38 + lunge, 26 + dy, 6, 17, "#35631f");
      limb(c, 23 + lunge, 27 + dy, 43 + lunge, 41 + dy, 5, "#5a3a1a");
      R(c, 21 + lunge, 40 + dy, 24, 4, WOOD_D);
      R(c, 30 + lunge, 40 + dy, 6, 4, GOLD);
      // Brazo con hacha: sube y golpea
      const handY = [18, 10, 28, 20][f] ?? 18;
      limb(c, 24 + lunge, 29 + dy, 12 + lunge, handY + dy, 8, "#4f9e3a");
      ell(c, 11 + lunge, handY + dy, 4, 4, "#6fca3a");
      limb(c, 11 + lunge, handY + dy, 5 + lunge, handY - 10 + dy, 3, WOOD_L);
      tri(c, 0 + lunge, handY - 16 + dy, 10, 10, "#9fb4c4");
      R(c, 2 + lunge, handY - 15 + dy, 3, 8, "#d7e6f2");
      // Brazo trasero agarrando el saco
      limb(c, 43 + lunge, 29 + dy, 50 + lunge, 38 + dy, 7, "#4f9e3a");
      // Cabeza de orco con antifaz
      tri(c, 12 + lunge, 10 + dy, 10, 7, "#35631f");
      tri(c, 44 + lunge, 10 + dy, 10, 7, "#35631f");
      ell(c, 33 + lunge, 16 + dy, 12, 11, "#35631f");
      ell(c, 32 + lunge, 15 + dy, 11, 10, "#6fca3a");
      ell(c, 27 + lunge, 12 + dy, 6, 5, "#b8f06e");
      R(c, 21 + lunge, 13 + dy, 23, 6, "#241407");
      R(c, 25 + lunge, 15 + dy, 3, 2, "#ffcd3b");
      R(c, 37 + lunge, 15 + dy, 3, 2, "#ffcd3b");
      R(c, 26 + lunge, 23 + dy, 14, 3, "#2c1a08");
      tri(c, 27 + lunge, 20 + dy, 4, 6, BONE, false);
      tri(c, 35 + lunge, 20 + dy, 4, 6, BONE, false);
      // Cresta roja
      for (let i = 0; i < 4; i++) tri(c, 27 + lunge + i * 3, 0 + dy, 4, 7, "#c22e3e", false);
      break;
    }
    case "murcielago": {
      // Alas que baten, cuerpo morado, colmillos.
      const flap = [0, -6, 4, -6][f] ?? 0;
      const dy = bob + (f === 2 ? 2 : 0);
      // Ala izquierda (hacia los orcos)
      for (let i = 0; i < 5; i++) {
        const wx = 26 - i * 6;
        const wy = 22 + dy + flap + i * 2.2;
        limb(c, 30 + lunge, 26 + dy, wx + lunge, wy, 4, "#3a2154");
        tri(c, wx - 4 + lunge, wy, 9, 12 - i, "#53216e");
      }
      // Ala derecha
      for (let i = 0; i < 5; i++) {
        const wx = 38 + i * 6;
        const wy = 22 + dy + flap + i * 2.2;
        limb(c, 34 + lunge, 26 + dy, wx + lunge, wy, 4, "#3a2154");
        tri(c, wx - 4 + lunge, wy, 9, 12 - i, "#46205c");
      }
      // Membrana con brillo violeta
      ell(c, 14 + lunge, 30 + dy + flap * 0.5, 8, 4, "#6b2d8f");
      ell(c, 50 + lunge, 30 + dy + flap * 0.5, 8, 4, "#5d2780");
      // Cuerpo peludo
      ell(c, 32 + lunge, 34 + dy, 11, 13, "#3a2154");
      ell(c, 31 + lunge, 32 + dy, 9, 11, "#53216e");
      ell(c, 28 + lunge, 28 + dy, 5, 6, "#7a3fa3");
      ell(c, 32 + lunge, 40 + dy, 6, 6, "#6b2d8f");
      // Orejas puntiagudas
      tri(c, 22 + lunge, 8 + dy, 7, 12, "#3a2154", false);
      tri(c, 36 + lunge, 8 + dy, 7, 12, "#3a2154", false);
      tri(c, 24 + lunge, 12 + dy, 3, 7, "#d98aa6", false);
      tri(c, 38 + lunge, 12 + dy, 3, 7, "#d98aa6", false);
      // Cara: ojos rojos brillantes, hocico y colmillos
      ell(c, 32 + lunge, 24 + dy, 9, 8, "#46205c");
      R(c, 25 + lunge, 21 + dy, 5, 4, "#1a0e04");
      R(c, 35 + lunge, 21 + dy, 5, 4, "#1a0e04");
      R(c, 26 + lunge, 22 + dy, 3, 3, "#ff3b30");
      R(c, 36 + lunge, 22 + dy, 3, 3, "#ff3b30");
      ell(c, 32 + lunge, 28 + dy, 4, 3, "#d98aa6");
      R(c, 27 + lunge, 30 + dy, 10, 3, "#1a0e04");
      tri(c, 27 + lunge, 30 + dy, 3, 6, BONE);
      tri(c, 34 + lunge, 30 + dy, 3, 6, BONE);
      // Garras
      limb(c, 27 + lunge, 46 + dy, 24 + lunge, 52, 3, "#3a2154");
      limb(c, 37 + lunge, 46 + dy, 40 + lunge, 52, 3, "#3a2154");
      R(c, 21 + lunge, 51, 6, 2, "#c9d9e6");
      R(c, 38 + lunge, 51, 6, 2, "#c9d9e6");
      break;
    }
    case "troll": {
      // Gigante azul grisáceo con garrote, cuernos y barriga.
      const dy = bob;
      // Piernas gruesas
      R(c, 22 + lunge, 42 + dy, 9, 11, "#3d4a5e");
      R(c, 36 + lunge, 42 + dy, 9, 11, "#33404f");
      R(c, 19 + lunge, 51, 13, 5, "#26303d");
      R(c, 34 + lunge, 51, 13, 5, "#1f2833");
      R(c, 20 + lunge, 51, 3, 3, BONE);
      R(c, 43 + lunge, 51, 3, 3, BONE);
      // Barriga y taparrabos
      ell(c, 33 + lunge, 34 + dy, 15, 13, "#4a5a70");
      ell(c, 31 + lunge, 32 + dy, 13, 11, "#5f748c");
      ell(c, 27 + lunge, 27 + dy, 6, 5, "#7d94ad");
      ell(c, 33 + lunge, 39 + dy, 8, 6, "#8aa3ba");
      R(c, 20 + lunge, 41 + dy, 27, 6, "#5a3a1a");
      R(c, 20 + lunge, 41 + dy, 27, 2, "#7a5226");
      tri(c, 28 + lunge, 46 + dy, 10, 7, "#4a2f14");
      // Verrugas
      ell(c, 24 + lunge, 31 + dy, 2, 2, "#3d4a5e");
      ell(c, 42 + lunge, 35 + dy, 2, 2, "#3d4a5e");
      ell(c, 38 + lunge, 27 + dy, 2, 2, "#3d4a5e");
      // Brazo del garrote: alza y golpea
      const clubY = [16, 8, 34, 20][f] ?? 16;
      limb(c, 22 + lunge, 28 + dy, 12 + lunge, clubY + 8 + dy, 9, "#4a5a70");
      ell(c, 11 + lunge, clubY + 9 + dy, 5, 5, "#5f748c");
      limb(c, 11 + lunge, clubY + 9 + dy, 5 + lunge, clubY - 6 + dy, 5, WOOD);
      ell(c, 5 + lunge, clubY - 8 + dy, 6, 8, "#6b4423");
      ell(c, 3 + lunge, clubY - 11 + dy, 4, 5, "#8a5a2e");
      R(c, 2 + lunge, clubY - 14 + dy, 3, 4, "#9fb4c4");
      R(c, 8 + lunge, clubY - 10 + dy, 3, 4, "#9fb4c4");
      // Brazo trasero caído
      limb(c, 45 + lunge, 28 + dy, 52 + lunge, 42 + dy, 9, "#3d4a5e");
      ell(c, 53 + lunge, 44 + dy, 5, 5, "#4a5a70");
      // Cabeza pequeña, cuernos y colmillos enormes
      tri(c, 18 + lunge, 6 + dy, 8, 12, BONE, false);
      tri(c, 41 + lunge, 6 + dy, 8, 12, BONE, false);
      ell(c, 33 + lunge, 15 + dy, 12, 10, "#4a5a70");
      ell(c, 32 + lunge, 14 + dy, 11, 9, "#5f748c");
      ell(c, 27 + lunge, 10 + dy, 5, 4, "#7d94ad");
      // Pelo ralo
      R(c, 28 + lunge, 4 + dy, 3, 5, "#26303d");
      R(c, 34 + lunge, 3 + dy, 3, 6, "#26303d");
      // Ceño y ojos hundidos
      R(c, 23 + lunge, 12 + dy, 20, 4, "#33404f");
      R(c, 25 + lunge, 15 + dy, 4, 3, "#1a0e04");
      R(c, 37 + lunge, 15 + dy, 4, 3, "#1a0e04");
      R(c, 26 + lunge, 16 + dy, 2, 2, "#ffcd3b");
      R(c, 38 + lunge, 16 + dy, 2, 2, "#ffcd3b");
      // Narizota y boca
      ell(c, 33 + lunge, 19 + dy, 5, 4, "#4a5a70");
      R(c, 30 + lunge, 21 + dy, 2, 2, "#26303d");
      R(c, 35 + lunge, 21 + dy, 2, 2, "#26303d");
      R(c, 25 + lunge, 23 + dy, 16, 4, "#1f1410");
      tri(c, 25 + lunge, 19 + dy, 5, 9, BONE, false);
      tri(c, 37 + lunge, 19 + dy, 5, 9, BONE, false);
      break;
    }
    case "aranas": {
      // Araña de cueva (v0.289, aspecto mejorado): telaraña
      // detrás, 8 patas articuladas que caminan en fases
      // alternas, abdomen con marca de viuda, cefalotórax
      // peludo, 8 ojos brillantes, pedipalpos y quelíceros
      // con veneno que gotea al atacar.
      const dy = bob;
      // Telaraña de fondo: radios + anillos concéntricos
      const webCx = 40 + lunge, webCy = 26 + dy;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.4;
        limb(c, webCx, webCy,
          webCx + Math.cos(a) * 26, webCy + Math.sin(a) * 20,
          1, "rgba(207,250,254,0.35)");
      }
      for (const r of [8, 15, 22]) {
        for (let i = 0; i < 8; i++) {
          const a1 = (i / 8) * Math.PI * 2 + 0.4;
          const a2 = ((i + 1) / 8) * Math.PI * 2 + 0.4;
          limb(c,
            webCx + Math.cos(a1) * r, webCy + Math.sin(a1) * r * 0.78,
            webCx + Math.cos(a2) * r, webCy + Math.sin(a2) * r * 0.78,
            1, "rgba(207,250,254,0.28)");
        }
      }
      // Hilo del que cuelga, con balanceo
      limb(c, 36 + lunge, 0, 35 + lunge + (f % 2 ? 1 : -1), 22 + dy,
        1, "rgba(207,250,254,0.55)");
      // Patas traseras (detrás del cuerpo): 4 por lado, cada
      // una con fémur que sube y tibia que baja a la garra;
      // caminan en fases alternas (pares opuestos).
      const legPhase = [0, 1, 0, 1][f] ?? 0;
      for (let i = 0; i < 4; i++) {
        const hipY = 34 + dy + i * 4;
        const liftL = (i % 2 === legPhase ? -3 : 1);
        const liftR = (i % 2 === legPhase ? 1 : -3);
        // Izquierda (hacia los orcos)
        const kneeLx = 14 + lunge - i * 2, kneeLy = 18 + dy + i * 3 + liftL;
        limb(c, 26 + lunge, hipY, kneeLx, kneeLy, 4, "#24102e");
        limb(c, kneeLx, kneeLy, 4 + lunge + i * 2, 52 + liftL, 3, "#34184a");
        R(c, 2 + lunge + i * 2, 51 + liftL, 5, 2, "#1a0e2e");
        ell(c, kneeLx, kneeLy, 3, 3, "#46205c");
        // Derecha
        const kneeRx = 50 + lunge + i * 2, kneeRy = 18 + dy + i * 3 + liftR;
        limb(c, 40 + lunge, hipY, kneeRx, kneeRy, 4, "#24102e");
        limb(c, kneeRx, kneeRy, 60 + lunge - i * 2, 52 + liftR, 3, "#2c1440");
        R(c, 57 + lunge - i * 2, 51 + liftR, 5, 2, "#1a0e2e");
        ell(c, kneeRx, kneeRy, 3, 3, "#3a1e4c");
      }
      // Abdomen grande y peludo con marca de viuda magenta
      ell(c, 40 + lunge, 38 + dy, 17, 14, "#1e0f2e");
      ell(c, 38 + lunge, 35 + dy, 15, 12, "#3a1e4c");
      ell(c, 36 + lunge, 32 + dy, 12, 9, "#53216e");
      ell(c, 32 + lunge, 28 + dy, 6, 4, "#7a3fa3");
      // Marca: reloj de arena de viuda + puntos
      tri(c, 36 + lunge, 27 + dy, 9, 9, "#c026d3");
      tri(c, 36 + lunge, 36 + dy, 9, 9, "#c026d3", false);
      ell(c, 40 + lunge, 36 + dy, 2, 3, "#e879f9");
      ell(c, 31 + lunge, 40 + dy, 2, 2, "#e879f9");
      ell(c, 49 + lunge, 40 + dy, 2, 2, "#e879f9");
      // Pelos del abdomen
      for (let i = 0; i < 7; i++) {
        const hx = 28 + lunge + i * 4;
        limb(c, hx, 27 + dy + (i % 2) * 2, hx - 2, 21 + dy + (i % 2) * 2,
          1, "#7a3fa3");
      }
      // Cintura y cefalotórax
      R(c, 27 + lunge, 36 + dy, 6, 6, "#24102e");
      ell(c, 21 + lunge, 37 + dy, 12, 11, "#2c1440");
      ell(c, 20 + lunge, 34 + dy, 10, 9, "#46205c");
      ell(c, 17 + lunge, 31 + dy, 6, 4, "#6b2d8f");
      for (let i = 0; i < 5; i++)
        limb(c, 14 + lunge + i * 4, 28 + dy, 12 + lunge + i * 4, 23 + dy,
          1, "#7a3fa3");
      // Pedipalpos que tantean delante
      const palp = f === 2 ? -2 : 1;
      limb(c, 13 + lunge, 42 + dy, 6 + lunge, 46 + dy + palp, 3, "#34184a");
      ell(c, 5 + lunge, 47 + dy + palp, 3, 3, "#53216e");
      limb(c, 17 + lunge, 45 + dy, 11 + lunge, 50 + dy - palp, 3, "#2c1440");
      ell(c, 10 + lunge, 51 + dy - palp, 3, 3, "#46205c");
      // 8 ojos: dos grandes centrales y seis pequeños, con brillo
      const eyes: [number, number, number][] = [
        [15, 32, 4], [21, 32, 4], [11, 35, 3], [25, 35, 3],
        [13, 29, 2], [23, 29, 2], [17, 27, 2], [20, 38, 2],
      ];
      for (const [ex, ey, es] of eyes) {
        R(c, ex + lunge, ey + dy, es, es, "#1a0e04");
        R(c, ex + lunge, ey + dy, es - 1, es - 1, "#ff3b30");
        R(c, ex + lunge, ey + dy, 1, 1, "#ffe3e3");
      }
      // Quelíceros grandes con colmillos y veneno
      tri(c, 10 + lunge, 40 + dy, 7, 10, "#24102e");
      tri(c, 21 + lunge, 40 + dy, 7, 10, "#24102e");
      tri(c, 12 + lunge, 44 + dy, 4, 8, BONE);
      tri(c, 23 + lunge, 44 + dy, 4, 8, BONE);
      const drip = [0, 2, 5, 2][f] ?? 0;
      R(c, 13 + lunge, 51 + dy + drip, 2, 3, "#a7f070");
      R(c, 24 + lunge, 51 + dy + (5 - drip), 2, 3, "#a7f070");
      break;
    }
    case "incendio": {
      // Llamas vivas sobre troncos, con ojos de brasa.
      const flick = [0, 2, -2, 1][f] ?? 0;
      // Troncos
      limb(c, 14, 50, 50, 44, 7, "#3a1e0c");
      limb(c, 50, 52, 16, 45, 7, "#2c1508");
      ell(c, 15, 50, 4, 4, "#c9ae74");
      ell(c, 49, 44, 4, 4, "#c9ae74");
      // Llama exterior
      tri(c, 12 + flick, 14, 40, 38, "#c22e1e", false);
      tri(c, 6 - flick, 24, 22, 28, "#e05a1e", false);
      tri(c, 38 + flick, 22, 20, 30, "#e05a1e", false);
      // Llama media
      tri(c, 18 - flick, 20, 28, 32, "#f28c28", false);
      tri(c, 14 + flick, 30, 16, 22, "#ff9e3b", false);
      // Núcleo
      tri(c, 24 + flick, 28, 17, 24, "#ffcd3b", false);
      tri(c, 28 - flick, 36, 9, 16, "#fff3b0", false);
      // Ojos y boca de brasa
      R(c, 24, 34 + bob, 5, 6, "#7a1408");
      R(c, 37, 34 + bob, 5, 6, "#7a1408");
      R(c, 25, 35 + bob, 2, 2, "#ffcd3b");
      R(c, 38, 35 + bob, 2, 2, "#ffcd3b");
      ell(c, 32, 45 + bob, 5, f === 2 ? 4 : 2, "#7a1408");
      // Brasas flotando
      R(c, 10 + flick * 2, 16 - bob * 2, 3, 3, "#ffcd3b");
      R(c, 52 - flick * 2, 12 - bob, 3, 3, "#f28c28");
      R(c, 46, 26 - bob * 3, 2, 2, "#fff3b0");
      R(c, 16, 30 - bob * 2, 2, 2, "#ff9e3b");
      break;
    }
    case "escorpion": {
      // Escorpión de cristal (v0.289): caparazón turquesa con
      // cristales, pinzas grandes y cola arqueada con aguijón.
      const dy = bob;
      const step = f % 2 === 0 ? 2 : -2;
      // Patas articuladas
      for (let i = 0; i < 3; i++) {
        const lx = 26 + i * 8;
        limb(c, lx + lunge, 44 + dy, lx - 4 + step, 54, 4, "#14586e");
        limb(c, lx + 4 + lunge, 44 + dy, lx + 9 - step, 54, 4, "#0f4356");
      }
      // Cola arqueada sobre el lomo con aguijón de cristal
      const tailSway = [0, 2, -3, 1][f] ?? 0;
      limb(c, 48 + lunge, 36 + dy, 56 + lunge, 26 + dy, 6, "#1e8a7d");
      limb(c, 56 + lunge, 26 + dy, 52 + tailSway + lunge, 15 + dy, 5, "#27a894");
      limb(c, 52 + tailSway + lunge, 15 + dy, 44 + tailSway + lunge, 10 + dy, 5, "#1e8a7d");
      ell(c, 42 + tailSway + lunge, 9 + dy, 6, 7, "#5ce1ff");
      tri(c, 34 + tailSway + lunge, 4 + dy, 7, 10, "#a5f3fc", false);
      R(c, 40 + tailSway + lunge, 12 + dy, 2, 3, "#e879f9");
      // Cuerpo segmentado
      ell(c, 36 + lunge, 40 + dy, 17, 11, "#14586e");
      ell(c, 34 + lunge, 37 + dy, 15, 9, "#1e8a7d");
      ell(c, 30 + lunge, 34 + dy, 9, 5, "#27a894");
      for (let i = 0; i < 4; i++)
        limb(c, 28 + lunge + i * 6, 31 + dy, 28 + lunge + i * 6, 44 + dy, 2, "#0f4356");
      // Cristales del lomo
      tri(c, 28 + lunge, 20 + dy, 7, 11, "#5ce1ff", false);
      tri(c, 37 + lunge, 17 + dy, 8, 13, "#a5f3fc", false);
      tri(c, 46 + lunge, 21 + dy, 6, 10, "#41a6f6", false);
      R(c, 39 + lunge, 21 + dy, 2, 4, "#ffffff");
      // Cabeza con ojos brillantes
      ell(c, 18 + lunge, 38 + dy, 9, 8, "#1e8a7d");
      ell(c, 16 + lunge, 36 + dy, 7, 6, "#27a894");
      R(c, 12 + lunge, 33 + dy, 4, 4, "#1a0e04");
      R(c, 13 + lunge, 34 + dy, 2, 2, "#5ce1ff");
      R(c, 19 + lunge, 32 + dy, 3, 3, "#1a0e04");
      R(c, 20 + lunge, 33 + dy, 2, 2, "#e879f9");
      // Pinzas: la delantera se cierra al golpear (frame 2)
      const pinch = f === 2 ? 3 : 0;
      limb(c, 16 + lunge, 42 + dy, 7 + lunge, 40 + dy, 6, "#14586e");
      ell(c, 7 + lunge, 38 + dy, 7, 6, "#1e8a7d");
      tri(c, 0 + lunge, 30 + dy + pinch, 8, 9, "#27a894", false);
      tri(c, 1 + lunge, 42 + dy - pinch, 8, 8, "#1e8a7d");
      R(c, 3 + lunge, 36 + dy, 3, 3, "#a5f3fc");
      limb(c, 20 + lunge, 46 + dy, 13 + lunge, 50, 5, "#0f4356");
      ell(c, 12 + lunge, 50, 5, 4, "#14586e");
      tri(c, 5, 46, 7, 7, "#1e8a7d", false);
      break;
    }
    case "babosa": {
      // Babosa ácida (v0.289): masa verde translúcida que se
      // arrastra, ojos en tallos y burbujas de ácido.
      const dy = bob;
      const squash = f === 2 ? 2 : 0;
      // Charco ácido bajo el cuerpo
      ell(c, 32 + lunge, 52, 24, 4, "rgba(120,220,60,0.45)");
      ell(c, 22 + lunge, 53, 8, 2, "rgba(200,255,120,0.6)");
      ell(c, 44 + lunge, 53, 6, 2, "rgba(200,255,120,0.5)");
      // Cuerpo gelatinoso
      ell(c, 36 + lunge, 42 + dy + squash, 20, 12 - squash, "#2e7d32");
      ell(c, 33 + lunge, 38 + dy + squash, 17, 11 - squash, "#43a047");
      ell(c, 28 + lunge, 34 + dy + squash, 10, 6, "#66bb6a");
      ell(c, 24 + lunge, 31 + dy + squash, 5, 3, "#a5d6a7");
      // Cola que se estira al avanzar
      tri(c, 48 + lunge, 40 + dy, 14, 10, "#2e7d32");
      ell(c, 56 + lunge, 46 + dy, 5, 4, "#43a047");
      // Burbujas de ácido dentro
      const bub = [0, -2, -4, -2][f] ?? 0;
      ell(c, 30 + lunge, 42 + dy + bub, 3, 3, "#c6ff7a");
      ell(c, 40 + lunge, 45 + dy - bub, 2, 2, "#e8ffa8");
      ell(c, 24 + lunge, 46 + dy + bub, 2, 2, "#c6ff7a");
      ell(c, 46 + lunge, 38 + dy + bub, 2, 2, "#a7f070");
      // Cabeza y boca que escupe
      ell(c, 16 + lunge, 40 + dy + squash, 9, 8, "#43a047");
      ell(c, 14 + lunge, 38 + dy + squash, 7, 6, "#66bb6a");
      ell(c, 9 + lunge, 44 + dy + squash, 4, f === 2 ? 4 : 2, "#1b4d1e");
      if (f === 2) {
        ell(c, 3 + lunge, 44 + dy, 3, 3, "#c6ff7a");
        R(c, 0, 42 + dy, 3, 2, "#a7f070");
      }
      R(c, 12 + lunge, 48 + dy, 2, 4, "#a7f070");
      // Ojos en tallos que se balancean
      const sway = [0, 2, -2, 1][f] ?? 0;
      limb(c, 14 + lunge, 34 + dy, 11 + sway + lunge, 20 + dy, 3, "#2e7d32");
      limb(c, 20 + lunge, 33 + dy, 20 + sway + lunge, 18 + dy, 3, "#2e7d32");
      ell(c, 11 + sway + lunge, 18 + dy, 5, 5, "#e8ffa8");
      ell(c, 20 + sway + lunge, 16 + dy, 5, 5, "#e8ffa8");
      R(c, 9 + sway + lunge, 17 + dy, 3, 3, "#1a0e04");
      R(c, 18 + sway + lunge, 15 + dy, 3, 3, "#1a0e04");
      R(c, 9 + sway + lunge, 17 + dy, 1, 1, "#ff3b30");
      R(c, 18 + sway + lunge, 15 + dy, 1, 1, "#ff3b30");
      break;
    }
    case "espectro": {
      // Espectro de la mina (v0.289): fantasma cian translúcido
      // con capucha, garras y cola que se desvanece.
      const dy = bob;
      const sway = [0, 2, -2, 1][f] ?? 0;
      // Cola espectral ondulante
      for (let i = 0; i < 5; i++) {
        const ty = 38 + i * 4;
        const tx = 32 + lunge + Math.sin(i * 1.2 + f) * 4;
        ell(c, tx, ty + dy, 13 - i * 2, 5, i % 2 ? "rgba(92,225,255,0.35)" : "rgba(65,166,246,0.45)");
      }
      // Manto flotante
      ell(c, 32 + lunge, 30 + dy, 16, 15, "rgba(43,127,212,0.75)");
      ell(c, 30 + lunge, 27 + dy, 13, 13, "rgba(92,225,255,0.8)");
      ell(c, 26 + lunge, 22 + dy, 7, 6, "rgba(207,250,254,0.9)");
      // Pliegues del manto
      limb(c, 24 + lunge, 26 + dy, 22 + sway + lunge, 42 + dy, 3, "rgba(26,42,94,0.55)");
      limb(c, 36 + lunge, 26 + dy, 38 - sway + lunge, 42 + dy, 3, "rgba(26,42,94,0.55)");
      // Brazos con garras hacia los orcos
      const reach = f === 2 ? -4 : 0;
      limb(c, 22 + lunge, 32 + dy, 10 + reach + lunge, 38 + dy, 6, "rgba(65,166,246,0.85)");
      for (let i = 0; i < 3; i++)
        tri(c, 2 + reach + lunge, 34 + dy + i * 4, 8, 4, "#cffafe");
      limb(c, 43 + lunge, 32 + dy, 52 + lunge, 40 + dy, 6, "rgba(43,127,212,0.8)");
      for (let i = 0; i < 3; i++)
        tri(c, 52 + lunge, 38 + dy + i * 4, 7, 4, "#a5f3fc");
      // Capucha y rostro oscuro
      ell(c, 32 + lunge, 16 + dy, 12, 11, "rgba(26,42,94,0.9)");
      ell(c, 31 + lunge, 17 + dy, 9, 9, "#0b0820");
      tri(c, 24 + lunge, 4 + dy, 16, 10, "rgba(26,42,94,0.9)", false);
      // Ojos brillantes y boca que grita
      R(c, 25 + lunge, 15 + dy, 4, 5, "#5ce1ff");
      R(c, 35 + lunge, 15 + dy, 4, 5, "#5ce1ff");
      R(c, 26 + lunge, 16 + dy, 2, 2, "#ffffff");
      R(c, 36 + lunge, 16 + dy, 2, 2, "#ffffff");
      ell(c, 32 + lunge, 23 + dy, 3, f === 2 ? 5 : 3, "#5ce1ff");
      // Cadena de minero rota
      limb(c, 24 + lunge, 34 + dy, 30 + lunge, 40 + dy, 2, "#8a8aa3");
      ell(c, 32 + lunge, 42 + dy, 3, 3, "#566c9e");
      break;
    }
  }
  if (level === 2 || level === 3) drawEnemyTraits(c, type, level, f, bob, lunge);
}

/** Rasgos visuales por nivel (orden del usuario 2026-12-21): el
 *  NV2 es más oscuro/intenso con rasgos extra y el JEFE lleva
 *  corona/cuernos y elementos propios de su tipo. No es solo
 *  escalar el sprite base: cada tipo gana piezas distintas. */
function drawEnemyTraits(
  c: Ctx, type: EnemyType, level: 2 | 3, f: number, bob: number, lunge: number,
) {
  const boss = level === 3;
  const crown = (cx: number, topY: number, w: number) => {
    R(c, cx - w / 2, topY + w * 0.22, w, w * 0.2, "#ffcd3b");
    for (let i = 0; i < 3; i++) {
      const sx = cx - w / 2 + (w / 3) * i + w * 0.04;
      tri(c, sx, topY - w * 0.05, w * 0.2, w * 0.3, "#ffcd3b", false);
      R(c, sx + w * 0.06, topY + w * 0.24, 3, 3, i === 1 ? "#e03a2e" : "#5ce1ff");
    }
  };
  switch (type) {
    case "incendio": {
      // NV2: llamas laterales extra y punta azul; JEFE: núcleo
      // blanco-azul, corona de llamas doradas y anillo de brasas.
      tri(c, 6, 34 + bob, 12, 20, "#c22e3e", false);
      tri(c, 48, 34 + bob, 12, 20, "#c22e3e", false);
      tri(c, 28, 12 + bob, 8, 14, "#5ce1ff", false);
      if (boss) {
        tri(c, 26, 30 + bob, 13, 20, "#eef6fc", false);
        tri(c, 29, 34 + bob, 7, 12, "#5ce1ff", false);
        crown(32, 2 + bob, 20);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + f * 0.7;
          R(c, 32 + Math.cos(a) * 24, 34 + Math.sin(a) * 14, 3, 3, "#ffcd3b");
        }
      }
      break;
    }
    case "aranas": {
      // NV2 (v0.289): marca de viuda roja brillante, sacos de
      // veneno verdes en los quelíceros, patas con anillos y
      // dos crías en la telaraña. JEFE: corona, saco de huevos
      // grande a la espalda, ojos verdes, telaraña dorada y
      // enjambre de crías alrededor.
      tri(c, 36 + lunge, 27 + bob, 9, 9, "#e03a2e");
      tri(c, 36 + lunge, 36 + bob, 9, 9, "#e03a2e", false);
      ell(c, 11 + lunge, 42 + bob, 4, 5, "#38b764");
      ell(c, 25 + lunge, 42 + bob, 4, 5, "#38b764");
      R(c, 13 + lunge, 50 + bob, 3, 5, "#a7f070");
      R(c, 23 + lunge, 50 + bob, 3, 5, "#a7f070");
      for (const [x, y] of [[7, 14], [55, 18]] as const) {
        // Cría colgando de su hilo
        limb(c, x, 0, x, y - 4 + bob, 1, "rgba(207,250,254,0.5)");
        ell(c, x, y + bob, 5, 4, "#2c1a3e");
        ell(c, x - 4, y + 1 + bob, 3, 3, "#3a1e4c");
        for (let i = 0; i < 4; i++) {
          limb(c, x - 3 + i * 2, y + 2 + bob, x - 7 + i * 4, y + 7 + bob, 1, "#1a0e2e");
        }
        R(c, x - 5, y + bob, 2, 2, "#a7f070");
        R(c, x - 2, y + bob, 2, 2, "#a7f070");
      }
      if (boss) {
        // Telaraña dorada tras el jefe
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + 0.4 + f * 0.05;
          limb(c, 40 + lunge, 26 + bob,
            40 + lunge + Math.cos(a) * 30, 26 + bob + Math.sin(a) * 23,
            1, "rgba(255,205,59,0.45)");
        }
        // Saco de huevos grande con crías asomando
        ell(c, 52 + lunge, 32 + bob, 10, 11, "#e8e0c8");
        ell(c, 49 + lunge, 28 + bob, 4, 4, "#c9b896");
        ell(c, 55 + lunge, 37 + bob, 4, 4, "#c9b896");
        ell(c, 50 + lunge, 40 + bob, 3, 3, "#a89878");
        R(c, 48 + lunge, 30 + bob, 2, 2, "#a7f070");
        R(c, 54 + lunge, 34 + bob, 2, 2, "#a7f070");
        // Ojos verdes brillantes
        for (const [ex, ey] of [[15, 32], [21, 32], [11, 35], [25, 35]] as const) {
          R(c, ex + lunge, ey + bob, 4, 4, "#a7f070");
          R(c, ex + lunge, ey + bob, 1, 1, "#ffffff");
        }
        // Enjambre al suelo
        for (const [x, y] of [[6, 50], [58, 50]] as const) {
          ell(c, x, y, 6, 4, "#2c1a3e");
          ell(c, x - 5, y - 1, 3, 3, "#3a1e4c");
          for (let i = 0; i < 4; i++)
            limb(c, x - 4 + i * 3, y + 2, x - 8 + i * 5, y + 6, 1, "#1a0e2e");
          R(c, x - 6, y - 2, 2, 2, "#a7f070");
        }
        crown(24 + lunge, 12 + bob, 18);
      }
      break;
    }
    case "rata": {
      // NV2: púas del lomo más grandes con puntas rojas, cicatriz
      // y ojos rojos; JEFE: corona y jauría detrás.
      for (let i = 0; i < 6; i++) {
        tri(c, 22 + lunge + i * 5, 20 + bob + (i % 2) * 2, 6, 11, "#241428", false);
        R(c, 24 + lunge + i * 5, 19 + bob + (i % 2) * 2, 2, 3, "#c22e3e");
      }
      limb(c, 12 + lunge, 30 + bob, 18 + lunge, 38 + bob, 2, "#e88bb0");
      R(c, 13 + lunge, 33 + bob, 4, 4, "#ff2e2e");
      if (boss) {
        for (const [x, y, sc] of [[52, 44, 1], [58, 36, 0.7]] as const) {
          ell(c, x, y, 9 * sc, 6 * sc, "#3a3a4c");
          ell(c, x - 8 * sc, y - 2, 5 * sc, 4 * sc, "#4a4a5e");
          R(c, x - 10 * sc, y - 3, 2, 2, "#ff2e2e");
          tri(c, x - 4 * sc, y - 8 * sc, 4, 6, "#241428", false);
        }
        crown(20 + lunge, 14 + bob, 16);
      }
      break;
    }
    case "goblin":
    case "saqueador": {
      // NV2: parche en el ojo, pañuelo rojo y pendiente de oro;
      // JEFE: corona, capa y bomba con mecha en la mano trasera.
      R(c, 23 + lunge, 5 + bob, 22, 5, "#c22e3e");
      R(c, 36 + lunge, 15 + bob, 7, 5, "#1a0e04");
      limb(c, 30 + lunge, 10 + bob, 42 + lunge, 20 + bob, 2, "#1a0e04");
      ell(c, 45 + lunge, 20 + bob, 2, 3, GOLD);
      if (boss) {
        tri(c, 42 + lunge, 26 + bob, 16, 26, "#6b1a2e");
        ell(c, 52 + lunge, 42 + bob, 7, 7, "#241428");
        ell(c, 49 + lunge, 39 + bob, 2, 2, "#8a8aa3");
        limb(c, 52 + lunge, 35 + bob, 56 + lunge, 30 + bob, 2, "#c9a86a");
        R(c, 55 + lunge, 27 + bob, 4, 4, f % 2 ? "#ffcd3b" : "#f2760a");
        crown(33 + lunge, 0 + bob, 18);
      }
      break;
    }
    case "murcielago": {
      // NV2: membranas rojizas, colmillos largos y ojos rojos;
      // JEFE: corona y mini murciélagos del enjambre alrededor.
      ell(c, 12, 26 + bob, 9, 6, "rgba(194,46,62,0.55)");
      ell(c, 52, 26 + bob, 9, 6, "rgba(194,46,62,0.55)");
      tri(c, 27 + lunge, 36 + bob, 4, 8, BONE);
      tri(c, 34 + lunge, 36 + bob, 4, 8, BONE);
      R(c, 26 + lunge, 27 + bob, 4, 4, "#ff2e2e");
      R(c, 35 + lunge, 27 + bob, 4, 4, "#ff2e2e");
      if (boss) {
        for (const [x, y] of [[8, 12], [54, 10], [48, 44]] as const) {
          const flap = f % 2 ? -2 : 2;
          tri(c, x - 8, y + flap, 9, 6, "#3a2a5e");
          tri(c, x + 1, y + flap, 9, 6, "#3a2a5e");
          ell(c, x, y + 2, 3, 4, "#4a3a7a");
          R(c, x - 2, y, 2, 2, "#ff2e2e");
        }
        crown(32 + lunge, 8 + bob, 16);
      }
      break;
    }
    case "troll": {
      // NV2: pinchos en los hombros y pintura de guerra;
      // JEFE: cuernos, corona y runas brillantes en el pecho.
      for (const sx of [14, 46]) {
        tri(c, sx + lunge, 16 + bob, 7, 12, "#d8cfb8", false);
        tri(c, sx + 4 + lunge, 20 + bob, 5, 8, "#b8ab8c", false);
      }
      R(c, 24 + lunge, 20 + bob, 16, 3, "#c22e3e");
      R(c, 27 + lunge, 26 + bob, 3, 7, "#c22e3e");
      R(c, 35 + lunge, 26 + bob, 3, 7, "#c22e3e");
      if (boss) {
        tri(c, 16 + lunge, 6 + bob, 8, 14, "#e8e0c8", false);
        tri(c, 42 + lunge, 6 + bob, 8, 14, "#e8e0c8", false);
        crown(32 + lunge, 2 + bob, 18);
        const glow = f % 2 ? "#5ce1ff" : "#a7f070";
        R(c, 28 + lunge, 36 + bob, 3, 8, glow);
        R(c, 34 + lunge, 36 + bob, 3, 8, glow);
        R(c, 28 + lunge, 39 + bob, 9, 3, glow);
      }
      break;
    }
    case "escorpion": {
      // NV2: cristales magenta y pinzas con púas; JEFE: corona
      // de cristal, aguijón dorado y cristales gigantes.
      tri(c, 24 + lunge, 18 + bob, 7, 12, "#e879f9", false);
      tri(c, 44 + lunge, 16 + bob, 7, 13, "#c026d3", false);
      tri(c, 2 + lunge, 28 + bob, 6, 8, "#a5f3fc", false);
      R(c, 12 + lunge, 33 + bob, 4, 4, "#ff2e2e");
      if (boss) {
        tri(c, 32 + lunge, 8 + bob, 10, 18, "#5ce1ff", false);
        tri(c, 20 + lunge, 14 + bob, 8, 14, "#e879f9", false);
        ell(c, 42 + lunge, 6 + bob, 6, 7, "#ffcd3b");
        crown(24 + lunge, 12 + bob, 16);
      }
      break;
    }
    case "babosa": {
      // NV2: burbujas grandes y chorros de ácido; JEFE: corona
      // de burbujas, ojos rojos y charco enorme.
      ell(c, 28 + lunge, 36 + bob, 5, 5, "#c6ff7a");
      ell(c, 42 + lunge, 40 + bob, 4, 4, "#e8ffa8");
      R(c, 8 + lunge, 48 + bob, 3, 6, "#a7f070");
      R(c, 18 + lunge, 50 + bob, 3, 5, "#c6ff7a");
      if (boss) {
        ell(c, 32 + lunge, 53, 28, 4, "rgba(120,220,60,0.65)");
        for (let i = 0; i < 5; i++)
          ell(c, 20 + i * 6 + lunge, 24 + bob - (i % 2) * 3, 3, 3, "#c6ff7a");
        R(c, 9 + lunge, 17 + bob, 3, 3, "#ff2e2e");
        R(c, 18 + lunge, 15 + bob, 3, 3, "#ff2e2e");
        crown(32 + lunge, 14 + bob, 18);
      }
      break;
    }
    case "espectro": {
      // NV2: ojos magenta y garras largas; JEFE: corona, aura
      // de almas y boca enorme.
      R(c, 25 + lunge, 15 + bob, 4, 5, "#e879f9");
      R(c, 35 + lunge, 15 + bob, 4, 5, "#e879f9");
      for (let i = 0; i < 3; i++)
        tri(c, 0 + lunge, 33 + bob + i * 5, 10, 4, "#e879f9");
      if (boss) {
        for (const [x, y] of [[8, 14], [54, 12], [50, 40]] as const) {
          ell(c, x, y + bob, 5, 6, "rgba(92,225,255,0.65)");
          R(c, x - 3, y - 1 + bob, 2, 2, "#0b0820");
          R(c, x + 1, y - 1 + bob, 2, 2, "#0b0820");
        }
        ell(c, 32 + lunge, 23 + bob, 4, 6, "#e879f9");
        crown(32 + lunge, 0 + bob, 16);
      }
      break;
    }
  }
}

export function enemySpriteCanvas(
  type: EnemyType, frame: number, level: 1 | 2 | 3 = 1,
): HTMLCanvasElement {
  const f = ((frame % 4) + 4) % 4;
  return cachedCanvas(`enemy2-${type}-${level}-${f}`, 64, 56, (c) => {
    const tmp = document.createElement("canvas");
    tmp.width = 64;
    tmp.height = 56;
    const tc = tmp.getContext("2d");
    if (!tc) {
      drawEnemy(c, type, f, level);
      return;
    }
    drawEnemy(tc, type, f, level);
    c.filter = "brightness(0)";
    c.globalAlpha = 0.88;
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
      c.drawImage(tmp, ox, oy);
    }
    // Paleta por nivel: NV2 más oscuro e intenso; JEFE con
    // tinte especial saturado (además de sus rasgos propios).
    c.filter = level === 3
      ? "saturate(1.55) contrast(1.12) brightness(0.97)"
      : level === 2
        ? "brightness(0.78) saturate(1.4) contrast(1.1)"
        : "none";
    c.globalAlpha = 1;
    c.drawImage(tmp, 0, 0);
    c.filter = "none";
  });
}
