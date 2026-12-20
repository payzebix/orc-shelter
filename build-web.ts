// Genera la versión ESTÁTICA autocontenida de Orc Shelter para Vercel.
//
// Toma el cliente del Space (~/workspace/ts-spaces/orc-shelter/client/src),
// sustituye la persistencia en servidor (acciones loadGame/saveGame/resetGame)
// por localStorage, embebe las fuentes pixel (Press Start 2P + VT323) en
// base64 y empaqueta JS+CSS+fuentes en un único web/index.html sin
// dependencias de servidor ni de la plataforma.
//
// Uso: bun ~/workspace/orc-shelter/build-web.ts
// Salida: ~/workspace/orc-shelter/web/index.html

import { cp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
// @ts-expect-error ruta absoluta al plugin ya instalado en el Space
import tailwindPlugin from "/home/hatch/workspace/ts-spaces/orc-shelter/node_modules/bun-plugin-tailwind/index.js";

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
  const cssUrl =
    "https://fonts.googleapis.com/css2?family=Press+Start+2P&family=VT323&display=swap";
  const css = await (
    await fetch(cssUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
      },
    })
  ).text();
  // Solo subconjuntos latin y latin-ext (cubren el español completo).
  const blocks = css.match(/\/\* (latin|latin-ext) \*\/\s*@font-face \{[^}]+\}/g) ?? [];
  if (blocks.length !== 4) throw new Error(`Fuentes inesperadas: ${blocks.length} bloques`);
  let out = "";
  for (const block of blocks) {
    const url = block.match(/url\((https:[^)]+\.woff2)\)/)?.[1];
    if (!url) throw new Error("Bloque de fuente sin URL woff2");
    const bytes = Buffer.from(await (await fetch(url)).arrayBuffer());
    out +=
      block.replace(
        /url\(https:[^)]+\)/,
        `url(data:font/woff2;base64,${bytes.toString("base64")})`,
      ) + "\n";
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
  for (const f of ["Shelter.tsx", "engine.ts", "sprites.ts", "i18n.ts", "audio.ts"]) {
    await cp(join(SPACE_SRC, "game", f), join(STAGE, "game", f));
  }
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
    `// Versión estática: la partida se guarda en localStorage del navegador.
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
`,
    "imports de plataforma",
  );
  app = patch(
    app,
    `  const load = useQuery({ queryKey: ["game"], queryFn: () => api.loadGame({}) });
  const save = useMutation({ mutationFn: (state: string) => api.saveGame({ state }) });
  const reset = useMutation({ mutationFn: () => api.resetGame({}) });

`,
    "",
    "hooks de servidor",
  );
  app = patch(
    app,
    `    if (!load.data || initRef.current) return;
    initRef.current = true;
    const now = Date.now();
    let state: GameState | null = null;
    if (load.data.state) {
      try {
        const parsed = JSON.parse(load.data.state) as GameState;`,
    `    if (initRef.current) return;
    initRef.current = true;
    const now = Date.now();
    let state: GameState | null = null;
    const saved = loadSavedGame();
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as GameState;`,
    "carga inicial",
  );
  app = patch(app, "  }, [load.data]);", "  }, [showToast]);", "deps carga inicial");
  app = patch(
    app,
    "      save.mutate(JSON.stringify(s));",
    "      persistGame(JSON.stringify(s));",
    "autoguardado",
  );
  app = patch(
    app,
    /  if \(load\.isPending \|\| !game\) \{[\s\S]*?\n  \}\n/,
    `  if (!game) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#100c26] px-6">
        <p className="font-pixel px-blink text-xs text-[#a7f070]">{t(lang, "loading")}</p>
      </div>
    );
  }
`,
    "pantalla de carga",
  );
  app = patch(
    app,
    `  const doReset = async () => {
    await reset.mutateAsync().catch(() => undefined);`,
    `  const doReset = () => {
    clearSavedGame();`,
    "reinicio",
  );
  app = patch(
    app,
    "    save.mutate(JSON.stringify(fresh));",
    "    persistGame(JSON.stringify(fresh));",
    "guardado tras reinicio",
  );
  for (const token of [
    "@tanstack",
    "@hatch",
    "api.",
    "load.data",
    "load.isPending",
    "load.error",
    "save.mutate",
    "reset.mutate",
    "SafeAreaTopScrim",
  ]) {
    if (app.includes(token)) throw new Error(`Queda dependencia de plataforma: ${token}`);
  }
  await writeFile(join(STAGE, "App.tsx"), app);

  // 3. theme.css: fuera el @import de Google Fonts, dentro @font-face base64.
  let theme = await readFile(join(STAGE, "theme.css"), "utf8");
  theme = patch(
    theme,
    /^@import url\('https:\/\/fonts\.googleapis\.com[^']+'\);\n/m,
    await embeddedFonts(),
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
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    plugins: [tailwindPlugin],
  });
  if (!result.success) {
    for (const log of result.logs) console.error(log);
    throw new Error("Bun.build falló");
  }
  let js = "";
  let css = "";
  for (const output of result.outputs) {
    if (output.path.endsWith(".js")) js = await output.text();
    else if (output.path.endsWith(".css")) css = await output.text();
    else throw new Error(`Salida inesperada del bundle: ${output.path}`);
  }
  if (!js || !css) throw new Error("Bundle sin JS o sin CSS");
  js = js.replaceAll("</script", "<\\/script");
  css = css.replaceAll("</style", "<\\/style");

  // 6. Un único index.html autocontenido.
  const favicon =
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#100c26"/><rect x="3" y="4" width="10" height="9" fill="#38b764"/><rect x="2" y="5" width="1" height="3" fill="#38b764"/><rect x="13" y="5" width="1" height="3" fill="#38b764"/><rect x="5" y="7" width="2" height="2" fill="#0b0820"/><rect x="9" y="7" width="2" height="2" fill="#0b0820"/><rect x="5" y="11" width="1" height="2" fill="#f4f4f4"/><rect x="10" y="11" width="1" height="2" fill="#f4f4f4"/></svg>`,
    );
  const html = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no" />
    <meta name="color-scheme" content="dark" />
    <meta name="theme-color" content="#100c26" />
    <meta name="description" content="Orc Shelter: gestiona un refugio subterráneo de orcos en pixel art neo-retro 16-bit. Construye salas, asigna oficios, comercia en la tienda y el mercado. La partida se guarda en tu navegador." />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <link rel="icon" href="${favicon}" />
    <title>Orc Shelter</title>
    <style>${css}</style>
  </head>
  <body>
    <div id="root"></div>
    <noscript>Orc Shelter necesita JavaScript para jugar.</noscript>
    <script>${js}</script>
  </body>
</html>
`;
  await mkdir(OUT_DIR, { recursive: true });
  const outPath = join(OUT_DIR, "index.html");
  await writeFile(outPath, html);
  console.log(
    `OK ${outPath}: ${Buffer.byteLength(html)} bytes (JS ${js.length}, CSS ${css.length})`,
  );
}

await main();
