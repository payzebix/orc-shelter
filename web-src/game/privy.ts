// Ghorzun — Privy (embedded wallets, Base Sepolia testnet).
//
// Login OBLIGATORIO solo con correo antes de jugar + wallet
// embebida + sesión persistente (la partida local existente se
// vincula a la cuenta, no se pierde). Sin minteo; desde v0.122
// la wallet firma UNA transacción posible: el pago en ETH de
// testnet al comprar oro (ver gold.ts; el servidor verifica el
// pago antes de acreditar). El token de acceso identifica al
// jugador ante los backends de referidos y compras.
//
// VÍA DE LOGIN (2026-12-20, arreglo de la puerta): el formulario
// de correo NO espera al SDK. El login por código va por la API
// REST passwordless de Privy (auth.privy.io/api/v1/passwordless/
// init|authenticate, la misma que usa el SDK por debajo, con la
// cabecera privy-app-id): respuesta en <1 s con red normal y el
// formulario visible al instante. Antes la puerta esperaba a que
// el SDK React (+esm en jsDelivr: 133 módulos, ~3,9 MB) cargara e
// inicializara para mostrar el formulario: en el teléfono del
// usuario eso era «COMPROBANDO TU SESIÓN…» eterno y luego un
// crash del proveedor (provider_failed: Cannot read properties
// of undefined (reading 'createWallet'), de los chunks diferidos
// del CDN con su propio contexto interno) sin formulario.
//
// El SDK oficial (@privy-io/react-auth) queda solo para lo que
// REST no puede hacer desde el cliente: CREAR la wallet
// embebida (las claves viven en el iframe seguro de Privy).
// Desde 2026-12-20 se carga de un bundle propio servido desde
// el mismo dominio (privy-sdk-<versión>.js, generado por
// build-web.ts; ver privy-config.ts), NO del CDN: en el teléfono
// del usuario el cierre +esm del CDN (124 módulos en cadena) no
// llegaba a ready ni en 90 s. Se precarga al enviar el código de
// correo y se monta en segundo plano tras el login si la cuenta
// aún no tiene wallet, con reintentos que remontan el proveedor
// de verdad; si falla, el detalle real queda en el perfil con
// botón de reintento y el juego NO se bloquea (la identidad es
// la cuenta Privy; la wallet se vincula en cuanto aparece).
//
// Sesión: tokens guardados en localStorage (clave propia +
// espejo en las claves privy:* del SDK, para que el SDK vea la
// misma sesión al cargar y para restaurar sesiones creadas por
// la vía SDK anterior). Restaurar = users/me (o refresco con
// refresh_token si el acceso caducó), todo REST, sin CDN.
//
// CAUSA RAÍZ del «send_transaction_unavailable» al comprar oro
// (2026-12-21, v0.135): el bundle SÍ exporta useSendTransaction
// (verificado en el export final de privy-sdk-3.54.0-r2.js),
// pero el proveedor solo se montaba para CREAR la wallet. Con
// la wallet ya creada, ensureWallet() devolvía la sesión sin
// montar el SDK y la firma esperaba 45 s a un puente que nunca
// existió. Ahora abrir la tienda de oro prepara la firma en
// segundo plano y sendEmbeddedTransaction monta el proveedor
// (con reintentos que remontan de verdad) antes de firmar,
// tenga o no wallet previa la cuenta. Si aun así la firma no
// está disponible, el error es «signing_unavailable» y la UI
// lo muestra en lenguaje simple, sin jerga interna.
//
// CAUSA RAÍZ del «Esperando tu firma en Privy…» eterno sin
// modal (2026-12-21, v0.136): el bundle r2 dejaba los chunks
// dinámicos del SDK FUERA, como imports externos al CDN
// jsDelivr — incluida StandardSignAndSendTransactionScreen, la
// pantalla de confirmación de la firma. Al confirmar la compra,
// el SDK intentaba descargar esa pantalla (y su cadena de
// módulos +esm, con copias extra de React) desde el CDN: en el
// teléfono del usuario esa cadena nunca termina (el mismo fallo
// que obligó al bundle mismo-dominio) y la promesa de firma
// quedaba colgada sin modal ni error. NO era configuración del
// dashboard: verificado contra la API pública de Privy el
// 2026-12-21, la app tiene enforce_wallet_uis=true (modales de
// wallet forzados a mostrarse), email activado, dominio del
// juego permitido y create_on_login=users-without-wallets.
// Arreglo: el bundle r3 lleva las pantallas de firma DENTRO
// (build-web.ts las embebe; el resto de chunks sigue externo),
// el proveedor pide showWalletUIs:true explícito (también en
// uiOptions de la llamada, según la documentación oficial de
// Privy: embeddedWallets.showWalletUIs y
// options.uiOptions.showWalletUIs), el contenedor del SDK va
// por encima de las hojas del juego y la firma tiene timeout
// visible de 60 s: si Privy no responde, error claro con
// reintento y el proveedor se remonta, nunca cargando infinito.
//
// CAUSA RAÍZ del «privy_sdk_not_ready (45s)» en el teléfono
// (2026-12-21, bundle mismo-dominio incluido): el adaptador de
// almacenamiento del SDK guarda cada valor con JSON.stringify y
// lo lee con JSON.parse (verificado en el bundle 3.54.0), pero
// el espejo escribía el JWT CRUDO en privy:token /
// privy:refresh_token. JSON.parse(<jwt>) lanza SyntaxError al
// inicializar el proveedor, que nunca llegaba a
// ready+authenticated y la wallet nunca se creaba. El espejo
// ahora escribe EXACTAMENTE el formato del SDK (JSON, claves
// legacy + por usuario privy:<did>:*, privy:active-user,
// privy:saved-users, privy:pat e id-token con guion) y se
// re-sincroniza antes de montar el proveedor, así un teléfono
// ya afectado se repara solo sin volver a iniciar sesión.

import {
  BASE_SEPOLIA,
  PRIVY_CONFIG,
  isPrivyConfigured,
  privySdkBundleUrl,
} from "./privy-config";

export { isPrivyConfigured };

export interface PrivySession {
  /** Dirección de la wallet embebida (Base Sepolia); "" mientras
   *  la wallet aún se está creando en segundo plano. */
  address: string;
  /** Correo del login, si Privy lo devuelve. */
  email?: string;
  /** Id de usuario de Privy (did:privy:…): identidad de la cuenta
   *  para el sistema de referidos. */
  userId?: string;
}

/** Detalle legible de un error de Privy/CDN para mostrar en la
 *  puerta y en el panel: código de Privy y/o mensaje, sin
 *  adivinar. */
export function privyErrorDetail(error: unknown): string {
  if (typeof error === "string" && error.trim()) return error.trim();
  if (error && typeof error === "object") {
    const e = error as {
      privyErrorCode?: unknown;
      code?: unknown;
      message?: unknown;
      name?: unknown;
    };
    const code =
      typeof e.privyErrorCode === "string" && e.privyErrorCode
        ? e.privyErrorCode
        : typeof e.code === "string" && e.code
          ? e.code
          : "";
    const message =
      typeof e.message === "string" && e.message
        ? e.message
        : typeof e.name === "string"
          ? e.name
          : "";
    if (code && message && message !== code) return `${code}: ${message}`;
    if (code || message) return code || message;
  }
  return String(error ?? "unknown_error");
}

// ------------------------------------------------------------ REST

const PRIVY_API = "https://auth.privy.io/api/v1";
const SESSION_KEY = "orc-shelter-privy-v1";
const TOKENS_KEY = "orc-shelter-privy-v2";

interface StoredTokens {
  accessToken: string;
  refreshToken: string;
  identityToken?: string;
  /** privy_access_token de la respuesta REST: el SDK lo guarda
   *  como privy:pat y lo usa ante el iframe de la wallet. */
  privyAccessToken?: string;
}

interface PrivyUserRaw {
  id?: string;
  email?: { address?: string } | null;
  wallet?: { address?: string } | null;
  linked_accounts?: LinkedAccountRaw[];
  linkedAccounts?: LinkedAccountRaw[];
}
interface LinkedAccountRaw {
  type: string;
  address?: string;
  wallet_client_type?: string;
  walletClientType?: string;
  chain_type?: string;
  chainType?: string;
}

function sessionFromUser(user: PrivyUserRaw | null | undefined): PrivySession | null {
  if (!user?.id) return null;
  const accounts = user.linked_accounts ?? user.linkedAccounts ?? [];
  const embedded = accounts.find(
    (a) =>
      a.type === "wallet" &&
      (a.wallet_client_type === "privy" || a.walletClientType === "privy") &&
      (a.chain_type === undefined || a.chain_type === "ethereum") &&
      a.address,
  );
  const emailAccount = accounts.find((a) => a.type === "email" && a.address);
  return {
    address: user.wallet?.address ?? embedded?.address ?? "",
    email: user.email?.address ?? emailAccount?.address ?? undefined,
    userId: user.id,
  };
}

async function privyApi(
  path: string,
  init: { method?: string; body?: unknown; token?: string } = {},
): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 25_000);
  let res: Response;
  try {
    res = await fetch(`${PRIVY_API}${path}`, {
      method: init.method ?? "GET",
      credentials: "include",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "privy-app-id": PRIVY_CONFIG.appId,
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch (error) {
    throw new Error(
      `network_error: ${error instanceof Error ? error.message : String(error)}`,
    );
  } finally {
    window.clearTimeout(timer);
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = typeof data.code === "string" ? data.code : `http_${res.status}`;
    const message = typeof data.error === "string" ? data.error : res.statusText;
    throw new Error(`${code}: ${message}`);
  }
  return data;
}

// ------------------------------------------------------- estado

export interface PrivyAuthState {
  /** La comprobación inicial de sesión terminó (haya o no sesión). */
  ready: boolean;
  /** Comprobando/restaurando sesión en segundo plano. */
  checking: boolean;
  authenticated: boolean;
  session: PrivySession | null;
  /** Error real de la comprobación de sesión (detalle completo). */
  mountError: string | null;
  /** Error real al crear la wallet embebida en segundo plano. */
  walletError: string | null;
  /** Wallet embebida aún sin crear (SDK en segundo plano). */
  walletPending: boolean;
}

const state: PrivyAuthState = {
  ready: false,
  checking: false,
  authenticated: false,
  session: null,
  mountError: null,
  walletError: null,
  walletPending: false,
};
type Listener = (state: PrivyAuthState) => void;
const listeners = new Set<Listener>();
function emit() {
  for (const fn of listeners) fn({ ...state });
}

export function subscribePrivyAuth(listener: Listener): () => void {
  listeners.add(listener);
  listener({ ...state });
  return () => {
    listeners.delete(listener);
  };
}

// ---------------------------------------------------- persistencia

function saveSession(session: PrivySession | null) {
  try {
    if (session) window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Sin almacenamiento: la sesión vive solo en memoria.
  }
}

export function storedPrivySession(): PrivySession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PrivySession>;
    return parsed.userId || parsed.address
      ? {
          address: parsed.address ?? "",
          email: parsed.email,
          userId: parsed.userId,
        }
      : null;
  } catch {
    return null;
  }
}

/** Escribe una clave del SDK en SU formato: el adaptador del
 *  SDK hace JSON.stringify al guardar y JSON.parse al leer.
 *  Escribir el valor crudo (un JWT) rompe su inicialización. */
function sdkPut(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Sin almacenamiento.
  }
}

/** Lee una clave del SDK aceptando su formato JSON y, por
 *  compatibilidad, el valor crudo de versiones anteriores. */
function sdkGet(key: string): string | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      return typeof parsed === "string" ? parsed : null;
    } catch {
      return raw; // valor crudo legado
    }
  } catch {
    return null;
  }
}

function sdkCookie(name: string, value: string | null, maxAgeSec: number) {
  try {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie =
      value === null
        ? `${name}=; Path=/; Max-Age=0; SameSite=Strict${secure}`
        : `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSec}; SameSite=Strict${secure}`;
  } catch {
    // Cookies bloqueadas: el SDK también lee localStorage.
  }
}

/** Espejo completo de la sesión REST en el almacenamiento que
 *  el SDK espera (mismas claves y formato que escribe él tras
 *  un login propio: legacy + por usuario + usuario activo).
 *  Repara también el espejo crudo que rompía el proveedor. */
function syncSdkStorage(current: StoredTokens, userId?: string) {
  const scopes = userId ? [null, userId] : [null];
  for (const scope of scopes) {
    const prefix = scope ? `privy:${scope}:` : "privy:";
    sdkPut(`${prefix}token`, current.accessToken);
    sdkPut(`${prefix}refresh_token`, current.refreshToken);
    sdkPut(`${prefix}pat`, current.privyAccessToken ?? null);
    // Ojo: el SDK usa id-token con guion, no id_token.
    sdkPut(`${prefix}id-token`, current.identityToken ?? null);
  }
  if (userId) {
    sdkPut("privy:active-user", userId);
    let saved: string[] = [];
    try {
      const parsed: unknown = JSON.parse(
        sdkGet("privy:saved-users") ?? "[]",
      );
      if (Array.isArray(parsed))
        saved = parsed.filter((x): x is string => typeof x === "string");
    } catch {
      saved = [];
    }
    if (!saved.includes(userId)) saved.push(userId);
    sdkPut("privy:saved-users", JSON.stringify(saved));
  }
  const accessAge = Math.max(
    60,
    Math.floor((jwtExpiresAt(current.accessToken) - Date.now()) / 1000),
  );
  sdkCookie("privy-token", current.accessToken, accessAge);
  sdkCookie("privy-refresh-token", current.refreshToken, 30 * 24 * 3600);
  sdkCookie("privy-id-token", current.identityToken ?? null, accessAge);
  sdkCookie("privy-session", "t", 30 * 24 * 3600);
  if (userId) {
    sdkCookie(`privy-${userId}-token`, current.accessToken, accessAge);
    sdkCookie(`privy-${userId}-refresh-token`, current.refreshToken, 30 * 24 * 3600);
    sdkCookie(`privy-${userId}-session`, "t", 30 * 24 * 3600);
  }
}

function clearSdkStorage(userId?: string) {
  const scopes = userId ? [null, userId] : [null];
  for (const scope of scopes) {
    const prefix = scope ? `privy:${scope}:` : "privy:";
    for (const suffix of ["token", "refresh_token", "pat", "id-token", "id_token"])
      sdkPut(`${prefix}${suffix}`, null);
  }
  sdkPut("privy:active-user", null);
  if (userId) {
    let saved: string[] = [];
    try {
      const parsed: unknown = JSON.parse(sdkGet("privy:saved-users") ?? "[]");
      if (Array.isArray(parsed))
        saved = parsed.filter(
          (x): x is string => typeof x === "string" && x !== userId,
        );
    } catch {
      saved = [];
    }
    sdkPut(
      "privy:saved-users",
      saved.length ? JSON.stringify(saved) : null,
    );
  }
  for (const name of ["privy-token", "privy-refresh-token", "privy-id-token", "privy-session"])
    sdkCookie(name, null, 0);
  if (userId)
    for (const suffix of ["token", "refresh-token", "id-token", "session"])
      sdkCookie(`privy-${userId}-${suffix}`, null, 0);
}

function saveTokens(current: StoredTokens | null, userId?: string) {
  try {
    if (current) {
      window.localStorage.setItem(TOKENS_KEY, JSON.stringify(current));
      syncSdkStorage(current, userId ?? state.session?.userId);
    } else {
      window.localStorage.removeItem(TOKENS_KEY);
      clearSdkStorage(userId ?? state.session?.userId);
    }
  } catch {
    // Sin almacenamiento: la sesión vive solo en memoria.
  }
}

function loadTokens(): StoredTokens | null {
  try {
    const raw = window.localStorage.getItem(TOKENS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredTokens>;
      if (parsed.accessToken && parsed.refreshToken)
        return {
          accessToken: parsed.accessToken,
          refreshToken: parsed.refreshToken,
          identityToken: parsed.identityToken,
          privyAccessToken: parsed.privyAccessToken,
        };
    }
    // Sesión creada por la vía SDK (o espejo anterior): sus
    // tokens viven en las claves privy:* (formato JSON del SDK;
    // sdkGet también acepta el valor crudo legado).
    const activeUser = sdkGet("privy:active-user");
    const scopes = activeUser ? [activeUser, null] : [null];
    for (const scope of scopes) {
      const prefix = scope ? `privy:${scope}:` : "privy:";
      const accessToken = sdkGet(`${prefix}token`);
      const refreshToken = sdkGet(`${prefix}refresh_token`);
      if (accessToken && refreshToken)
        return {
          accessToken,
          refreshToken,
          identityToken:
            sdkGet(`${prefix}id-token`) ??
            sdkGet(`${prefix}id_token`) ??
            undefined,
          privyAccessToken: sdkGet(`${prefix}pat`) ?? undefined,
        };
    }
  } catch {
    // Sin almacenamiento.
  }
  return null;
}

let tokens: StoredTokens | null = null;

function jwtExpiresAt(token: string): number {
  try {
    const payload = token.split(".")[1] ?? "";
    const json = JSON.parse(
      atob(payload.replace(/-/g, "+").replace(/_/g, "/")),
    ) as { exp?: number };
    return typeof json.exp === "number" ? json.exp * 1000 : 0;
  } catch {
    return 0;
  }
}

function adoptAuthResponse(data: Record<string, unknown>): PrivySession {
  const session = sessionFromUser(data.user as PrivyUserRaw | undefined);
  if (!session) throw new Error("login_not_completed (sin usuario en la respuesta)");
  const accessToken = typeof data.token === "string" ? data.token : "";
  const refreshToken =
    typeof data.refresh_token === "string" ? data.refresh_token : "";
  if (accessToken && refreshToken) {
    tokens = {
      accessToken,
      refreshToken,
      identityToken:
        typeof data.identity_token === "string" ? data.identity_token : undefined,
      privyAccessToken:
        typeof data.privy_access_token === "string"
          ? data.privy_access_token
          : tokens?.privyAccessToken,
    };
    // Con el userId: el espejo incluye las claves por usuario
    // que el SDK lee al montar (privy:<did>:token, active-user).
    saveTokens(tokens, session.userId);
  }
  state.authenticated = true;
  state.session = session;
  state.ready = true;
  state.mountError = null;
  saveSession(session);
  emit();
  return session;
}

async function refreshTokens(): Promise<boolean> {
  if (!tokens) return false;
  try {
    const data = await privyApi("/sessions", {
      method: "POST",
      token: tokens.accessToken,
      body: { refresh_token: tokens.refreshToken },
    });
    adoptAuthResponse(data);
    return true;
  } catch {
    return false;
  }
}

async function fetchMe(): Promise<PrivySession> {
  if (!tokens) throw new Error("no_session");
  const data = await privyApi("/users/me", { token: tokens.accessToken });
  const session = sessionFromUser(
    (data.user as PrivyUserRaw | undefined) ?? (data as PrivyUserRaw),
  );
  if (!session) throw new Error("session_check_failed (sin usuario)");
  state.authenticated = true;
  state.session = session;
  saveSession(session);
  emit();
  return session;
}

// ------------------------------------------------- restaurar sesión

let restorePromise: Promise<void> | null = null;

/** Comprueba/restaura la sesión guardada por REST (sin SDK ni
 *  CDN). La puerta muestra el formulario al instante mientras
 *  esto corre en segundo plano; si hay sesión válida, el juego
 *  entra solo. Con force=true reintenta de verdad (REINTENTAR). */
export function startPrivy(force = false): Promise<void> {
  if (!isPrivyConfigured()) {
    state.ready = true;
    state.mountError = "privy-not-configured";
    emit();
    return Promise.resolve();
  }
  if (restorePromise && !force) return restorePromise;
  if (state.authenticated && state.session && !force) return Promise.resolve();
  state.checking = true;
  if (force) state.mountError = null;
  emit();
  restorePromise = (async () => {
    tokens = loadTokens();
    if (!tokens) {
      state.ready = true;
      state.checking = false;
      state.authenticated = false;
      state.session = null;
      emit();
      return;
    }
    try {
      if (jwtExpiresAt(tokens.accessToken) < Date.now() + 60_000) {
        if (!(await refreshTokens())) throw new Error("session_expired");
      } else {
        await fetchMe();
      }
      state.mountError = null;
      if (state.session && !state.session.address)
        void ensureWallet().catch(() => undefined);
    } catch (error) {
      // Token caducado/revocado: se limpia y la puerta pide login
      // con el formulario (sin error bloqueante). Solo un fallo de
      // red deja detalle + REINTENTAR, y el formulario sigue ahí.
      const detail = privyErrorDetail(error);
      if (detail.startsWith("network_error")) {
        state.mountError = detail;
      } else {
        tokens = null;
        saveTokens(null);
        saveSession(null);
        state.authenticated = false;
        state.session = null;
        state.mountError = null;
      }
    } finally {
      state.ready = true;
      state.checking = false;
      emit();
    }
  })();
  restorePromise.catch(() => undefined);
  return restorePromise;
}

/** Compat: precarga = comprobar sesión por REST. */
export function preloadPrivy(
  onSession?: (session: PrivySession | null) => void,
): void {
  void startPrivy().then(() => onSession?.(state.session));
}

// ------------------------------------------------------ login REST

/** Paso 1: Privy envía un código de un solo uso al correo. REST
 *  directo: no espera a que ningún SDK cargue. */
export async function sendPrivyCode(email: string): Promise<void> {
  // Precarga del bundle de la wallet mientras el código viaja al
  // correo: al verificar, el SDK ya está descargado y parseado.
  preloadWalletSdk();
  await privyApi("/passwordless/init", {
    method: "POST",
    body: { email: email.trim() },
  });
}

/** Paso 2: verifica el código por REST y deja la sesión lista.
 *  Si la cuenta aún no tiene wallet embebida, su creación arranca
 *  en segundo plano con el SDK (ensureWallet) sin bloquear. */
export async function verifyPrivyCode(
  email: string,
  code: string,
): Promise<PrivySession> {
  const data = await privyApi("/passwordless/authenticate", {
    method: "POST",
    body: { email: email.trim(), code: code.trim() },
  });
  const session = adoptAuthResponse(data);
  if (!session.address) void ensureWallet().catch(() => undefined);
  return session;
}

/** Token de acceso de Privy (JWT ES256) para el backend de
 *  referidos, que lo verifica contra el JWKS público de la app.
 *  Null si no hay sesión. Refresca si está por caducar. */
export async function getPrivyAccessToken(): Promise<string | null> {
  if (!tokens) tokens = loadTokens();
  if (!tokens) return null;
  if (jwtExpiresAt(tokens.accessToken) < Date.now() + 5 * 60_000)
    await refreshTokens();
  return tokens?.accessToken ?? null;
}

/** Cierra sesión sin salir del juego (REST + limpieza local; si
 *  el SDK estaba cargado para la wallet, también su logout). */
export async function disconnectPrivy(): Promise<void> {
  const current = tokens ?? loadTokens();
  tokens = null;
  saveTokens(null);
  saveSession(null);
  state.authenticated = false;
  state.session = null;
  state.walletError = null;
  state.walletPending = false;
  emit();
  if (current) {
    await privyApi("/sessions/logout", {
      method: "POST",
      token: current.accessToken,
      body: { refresh_token: current.refreshToken },
    }).catch(() => undefined);
  }
  if (sdkBridge.logout) await sdkBridge.logout().catch(() => undefined);
  resetPrivySdk();
}

/** 0x1234…abcd para mostrar la wallet sin ocupar la pantalla. */
export function shortAddress(address: string): string {
  return address.length > 12
    ? `${address.slice(0, 6)}…${address.slice(-4)}`
    : address;
}

// ------------------------------------------- wallet vía SDK (fondo)
//
// Solo esto necesita el SDK: crear la wallet embebida (claves en
// el iframe seguro de Privy). Corre en segundo plano, nunca
// bloquea la puerta ni el juego, y cada reintento remonta el
// proveedor desde cero.

type SendTransactionFn = (
  input: { to: string; data: string; chainId: number; value?: bigint },
  options?: {
    address?: string;
    /** Modal de confirmación de Privy: showWalletUIs:true lo
     *  fuerza en esta llamada (documentación oficial de Privy,
     *  «Configuring wallet confirmation modals»). */
    uiOptions?: { showWalletUIs?: boolean };
  },
) => Promise<{ hash: string }>;

/** Tiempo máximo esperando la firma en Privy (v0.136): si el
 *  modal no aparece o no se firma en 60 s, la compra avisa con
 *  reintento en vez de quedarse cargando para siempre. */
export const SIGNING_TIMEOUT_MS = 60_000;

interface SdkBridge {
  ready: boolean;
  authenticated: boolean;
  address: string;
  createWallet: (() => Promise<unknown>) | null;
  sendTransaction: SendTransactionFn | null;
  logout: (() => Promise<void>) | null;
  mountError: string | null;
}
const sdkBridge: SdkBridge = {
  ready: false,
  authenticated: false,
  address: "",
  createWallet: null,
  sendTransaction: null,
  logout: null,
  mountError: null,
};
const sdkListeners = new Set<() => void>();
function emitSdk() {
  for (const fn of sdkListeners) fn();
}

/** Bundle propio privy-sdk-<versión>.js: SDK + React + react-dom
 *  en un solo archivo mismo-dominio (ver privy-config.ts). */
interface PrivySdkModule {
  PrivyProvider: (props: Record<string, unknown>) => unknown;
  usePrivy: () => {
    ready: boolean;
    authenticated: boolean;
    user: PrivyUserRaw | null;
    logout: () => Promise<void>;
  };
  useCreateWallet?: () => { createWallet?: () => Promise<unknown> } | undefined;
  useSendTransaction?: () =>
    | { sendTransaction?: SendTransactionFn }
    | undefined;
  createElement: (
    type: unknown,
    props?: Record<string, unknown> | null,
    ...children: unknown[]
  ) => unknown;
  useEffect: (fn: () => void, deps?: unknown[]) => void;
  Component: new (props: Record<string, unknown>) => {
    props: Record<string, unknown>;
    state: Record<string, unknown>;
    setState: (state: Record<string, unknown>) => void;
  };
  createRoot: (container: HTMLElement) => {
    render: (node: unknown) => void;
    unmount: () => void;
  };
}

let sdkModulePromise: Promise<PrivySdkModule> | null = null;
function loadWalletSdk(): Promise<PrivySdkModule> {
  if (!sdkModulePromise) {
    sdkModulePromise = dynamicImport(privySdkBundleUrl()) as Promise<PrivySdkModule>;
    sdkModulePromise.catch(() => {
      sdkModulePromise = null;
    });
  }
  return sdkModulePromise;
}

/** Descarga y parsea el bundle de la wallet en segundo plano
 *  (sin montar el proveedor) para que crearla tras el login sea
 *  inmediato. Falla en silencio: ensureWallet lo reintenta. */
export function preloadWalletSdk(): void {
  void loadWalletSdk().catch(() => undefined);
}

const dynamicImport = (url: string): Promise<unknown> =>
  import(/* @vite-ignore */ url) as Promise<unknown>;

let sdkMountPromise: Promise<void> | null = null;
let sdkRoot: { render: (node: unknown) => void; unmount: () => void } | null =
  null;

function resetPrivySdk() {
  try {
    sdkRoot?.unmount();
  } catch {
    // Raíz ya desmontada.
  }
  sdkRoot = null;
  sdkMountPromise = null;
  sdkBridge.ready = false;
  sdkBridge.authenticated = false;
  sdkBridge.address = "";
  sdkBridge.createWallet = null;
  sdkBridge.sendTransaction = null;
  sdkBridge.logout = null;
  sdkBridge.mountError = null;
  document.getElementById("ghorzun-privy-root")?.remove();
  emitSdk();
}

async function mountPrivySdk(): Promise<void> {
  if (!sdkMountPromise) {
    sdkBridge.mountError = null;
    sdkMountPromise = (async () => {
      const privyMod = await loadWalletSdk();
      const React = privyMod;

      function Bridge() {
        const privy = privyMod.usePrivy();
        // Guardado: en el teléfono del usuario este hook explotó
        // leyendo 'createWallet' de undefined y tumbó el
        // proveedor entero. Si el módulo no lo expone como se
        // espera, la wallet queda pendiente con detalle, no un
        // crash de la puerta.
        let createWallet: (() => Promise<unknown>) | null = null;
        try {
          createWallet = privyMod.useCreateWallet?.()?.createWallet ?? null;
        } catch {
          createWallet = null;
        }
        // Firmar el pago ETH al comprar oro (v0.123): el
        // bundle r2 exporta useSendTransaction y el hook
        // devuelve {sendTransaction}. Guardado igual que
        // createWallet: si algo falla, sendTransaction queda
        // en null y la compra avisa en lenguaje simple en vez
        // de tumbar el proveedor.
        let sendTransaction: SendTransactionFn | null = null;
        try {
          sendTransaction =
            privyMod.useSendTransaction?.()?.sendTransaction ?? null;
        } catch {
          sendTransaction = null;
        }
        const session = sessionFromUser(privy.user);
        const address = session?.address ?? "";
        React.useEffect(() => {
          sdkBridge.ready = privy.ready;
          sdkBridge.authenticated = privy.authenticated;
          sdkBridge.address = address;
          sdkBridge.createWallet = createWallet;
          sdkBridge.sendTransaction = sendTransaction;
          sdkBridge.logout = privy.logout;
          emitSdk();
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [privy.ready, privy.authenticated, address, createWallet, sendTransaction]);
        return null;
      }

      class PrivyErrorBoundary extends React.Component {
        constructor(props: Record<string, unknown>) {
          super(props);
          this.state = { failed: false };
        }
        static getDerivedStateFromError(error: unknown) {
          sdkBridge.mountError = privyErrorDetail(error);
          emitSdk();
          return { failed: true };
        }
        render() {
          return this.state.failed ? null : this.props.children;
        }
      }

      let container = document.getElementById("ghorzun-privy-root");
      if (!container) {
        container = document.createElement("div");
        container.id = "ghorzun-privy-root";
        document.body.appendChild(container);
      }
      // El modal de confirmación de Privy vive dentro de este
      // contenedor: por encima de las hojas y modales del juego
      // (z-40/50/60) para que nunca quede tapado e intocable
      // tras la tienda de oro (v0.136).
      container.style.position = "relative";
      container.style.zIndex = "2147483000";
      sdkRoot = privyMod.createRoot(container);
      sdkRoot.render(
        React.createElement(
          PrivyErrorBoundary,
          null,
          React.createElement(
            privyMod.PrivyProvider,
            {
              appId: PRIVY_CONFIG.appId,
              config: {
                loginMethods: [...PRIVY_CONFIG.loginMethods],
                appearance: { theme: "dark", accentColor: "#38b764" },
                embeddedWallets: {
                  // Modal de confirmación de Privy SIEMPRE visible
                  // al firmar (v0.136): explícito en el proveedor
                  // según la documentación oficial; el dashboard
                  // además lo fuerza (enforce_wallet_uis=true).
                  showWalletUIs: true,
                  ethereum: { createOnLogin: PRIVY_CONFIG.createOnLogin },
                },
                defaultChain: BASE_SEPOLIA,
                supportedChains: [BASE_SEPOLIA],
              },
            },
            React.createElement(Bridge),
          ),
        ),
      );
    })();
    sdkMountPromise.catch(() => {
      sdkMountPromise = null;
    });
  }
  return sdkMountPromise;
}

function waitForSdk(check: () => boolean, timeoutMs: number): Promise<boolean> {
  if (check()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      sdkListeners.delete(onChange);
      resolve(check());
    }, timeoutMs);
    const onChange = () => {
      if (check()) {
        window.clearTimeout(timer);
        sdkListeners.delete(onChange);
        resolve(true);
      }
    };
    sdkListeners.add(onChange);
  });
}

/** ¿El puente del SDK ya sirve para lo que se pide? */
function sdkBridgeReady(needSendTransaction: boolean): boolean {
  return (
    sdkBridge.ready &&
    sdkBridge.authenticated &&
    (!needSendTransaction || !!sdkBridge.sendTransaction)
  );
}

let sdkBridgePromise: Promise<void> | null = null;

/** Monta el proveedor del SDK y espera a que esté listo y
 *  autenticado (y, si se pide, con sendTransaction del hook
 *  useSendTransaction ya en el puente). Es LA vía de firma
 *  real del bundle 3.54.0-r2: su export final incluye
 *  useSendTransaction y el hook devuelve {sendTransaction}.
 *  Antes solo se montaba para crear la wallet, así que una
 *  cuenta con wallet previa nunca llegaba a firmar (v0.135).
 *  Reintenta remontando el proveedor de verdad; un montaje
 *  viejo sin sesión o con error se descarta al instante en
 *  vez de esperar el timeout entero. Llamadas simultáneas
 *  (preparar al abrir la tienda + firmar) comparten espera. */
function ensureSdkBridge(options: {
  needSendTransaction?: boolean;
  attempts?: number;
} = {}): Promise<void> {
  const needSend = options.needSendTransaction === true;
  if (sdkBridgeReady(needSend)) return Promise.resolve();
  if (sdkBridgePromise) return sdkBridgePromise;
  const attempts = Math.max(1, options.attempts ?? 3);
  sdkBridgePromise = (async () => {
    let lastError = "";
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        if (sdkBridgeReady(needSend)) return;
        // Montaje inservible (error, o listo sin sesión porque
        // se montó antes del login): remontar desde cero ya.
        if (
          attempt > 1 ||
          sdkBridge.mountError ||
          (sdkRoot && sdkBridge.ready && !sdkBridge.authenticated)
        )
          resetPrivySdk();
        // Token fresco + espejo en el formato exacto del SDK
        // antes de montar (teléfonos con el espejo crudo
        // anterior: el proveedor moría en JSON.parse).
        await getPrivyAccessToken().catch(() => null);
        if (!tokens) tokens = loadTokens();
        if (tokens) syncSdkStorage(tokens, state.session?.userId);
        await mountPrivySdk();
        const ready = await waitForSdk(
          () => sdkBridgeReady(needSend) || !!sdkBridge.mountError,
          45_000,
        );
        if (sdkBridge.mountError)
          throw new Error(`provider_failed: ${sdkBridge.mountError}`);
        if (!ready || !sdkBridgeReady(needSend))
          throw new Error(
            `privy_sdk_not_ready (45s timeout, ready=${sdkBridge.ready} authenticated=${sdkBridge.authenticated} send=${!!sdkBridge.sendTransaction})`,
          );
        return;
      } catch (error) {
        lastError = privyErrorDetail(error);
        if (attempt < attempts)
          await new Promise((r) => window.setTimeout(r, 2_000 * attempt));
      }
    }
    throw new Error(lastError || "privy_sdk_not_ready");
  })();
  sdkBridgePromise.catch(() => undefined).finally(() => {
    sdkBridgePromise = null;
  });
  return sdkBridgePromise;
}

/** Prepara la firma en segundo plano (al abrir la tienda de
 *  oro): descarga el bundle y monta el proveedor para que al
 *  confirmar la compra Privy pida la firma sin esperas. No
 *  firma nada ni muestra modal; si falla, la compra lo
 *  reintenta al confirmar y avisa en lenguaje simple. */
export async function prepareEmbeddedSigning(): Promise<boolean> {
  if (!state.session?.address) return false;
  try {
    await ensureSdkBridge({ needSendTransaction: true, attempts: 2 });
    return true;
  } catch {
    return false;
  }
}

let walletPromise: Promise<PrivySession> | null = null;

/** Garantiza la wallet embebida tras el login, en segundo plano.
 *  createOnLogin no siempre la crea (fallo real en el teléfono:
 *  sesión creada, wallet ausente), así que se crea
 *  EXPLÍCITAMENTE con el SDK, con reintentos que remontan el
 *  proveedor de verdad y el detalle real si Privy lo rechaza.
 *  Nunca bloquea la puerta ni el juego. */
export function ensureWallet(): Promise<PrivySession> {
  if (state.session?.address) return Promise.resolve(state.session);
  if (walletPromise) return walletPromise;
  state.walletPending = true;
  emit();
  walletPromise = (async () => {
    let lastError = "";
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        if (attempt > 1) resetPrivySdk();
        // Montar el proveedor (token fresco + espejo en el
        // formato del SDK) y esperar ready+authenticated.
        await ensureSdkBridge({ attempts: 1 });
        // Margen por si createOnLogin está en curso.
        await waitForSdk(() => !!sdkBridge.address, 8_000);
        if (!sdkBridge.address) {
          if (!sdkBridge.createWallet)
            throw new Error("wallet_create_unavailable (sin createWallet en el SDK)");
          await sdkBridge.createWallet();
          await waitForSdk(() => !!sdkBridge.address, 30_000);
        }
        if (!sdkBridge.address)
          throw new Error("wallet_not_created (createWallet sin efecto)");
        // Confirmar por REST y vincular la wallet a la sesión.
        const session = await fetchMe().catch(() => null);
        const finalSession: PrivySession = session?.address
          ? session
          : { ...(state.session ?? { address: "" }), address: sdkBridge.address };
        state.session = finalSession;
        state.walletError = null;
        state.walletPending = false;
        saveSession(finalSession);
        emit();
        return finalSession;
      } catch (error) {
        lastError = privyErrorDetail(error);
        if (attempt < 3)
          await new Promise((r) => window.setTimeout(r, 2_000 * attempt));
      }
    }
    state.walletPending = false;
    state.walletError = lastError || "wallet_not_created";
    emit();
    throw new Error(`wallet_create_failed: ${state.walletError}`);
  })();
  walletPromise.catch(() => {
    walletPromise = null;
  });
  return walletPromise;
}

/** Firma y envía una transacción con la wallet embebida (pago
 *  nativo en ETH Sepolia al comprar oro, v0.123). Privy muestra su
 *  modal de confirmación; el juego ya mostró la vista previa y
 *  pidió confirmación explícita antes de llegar aquí. Devuelve
 *  el hash; acreditar el oro es trabajo del servidor tras
 *  verificar el recibo (api/gold.js), nunca de este cliente. */
export async function sendEmbeddedTransaction(input: {
  to: string;
  data: string;
  /** Valor nativo en wei (pago ETH de la tienda de oro). */
  value?: bigint;
  chainId: number;
  address: string;
  /** Si la firma llega DESPUÉS del timeout de 60 s (el jugador
   *  firmó tarde en un modal que sí apareció), el hash se
   *  entrega aquí para guardarlo como pago pendiente y
   *  verificarlo: nunca se pierde ni se paga dos veces. */
  onLateHash?: (hash: string) => void;
}): Promise<string> {
  const session = await ensureWallet().catch(() => {
    throw new Error("signing_unavailable");
  });
  const address = input.address || session.address;
  if (!address) throw new Error("signing_unavailable");
  if (
    session.address &&
    address.toLowerCase() !== session.address.toLowerCase()
  )
    throw new Error("signing_unavailable");
  // Montar el proveedor AUNQUE la wallet ya exista (v0.135:
  // sin esto el puente de firma nunca aparecía en cuentas con
  // wallet previa). Si tras los reintentos la firma no está
  // disponible, error interno corto que la UI traduce a
  // lenguaje simple; el detalle real queda en consola.
  try {
    await ensureSdkBridge({ needSendTransaction: true, attempts: 3 });
  } catch (error) {
    console.warn("Ghorzun: firma no disponible:", privyErrorDetail(error));
    throw new Error("signing_unavailable");
  }
  if (!sdkBridge.sendTransaction) throw new Error("signing_unavailable");
  let result: { hash: string };
  try {
    const signing = sdkBridge.sendTransaction(
      { to: input.to, data: input.data, chainId: input.chainId, value: input.value ?? 0n },
      // uiOptions.showWalletUIs:true fuerza el modal de
      // confirmación de Privy en esta llamada (docs oficiales).
      { address, uiOptions: { showWalletUIs: true } },
    );
    // Timeout visible de 60 s (v0.136): nunca «Esperando tu
    // firma…» infinito. Si vence, se desmonta el proveedor (el
    // modal colgado desaparece y el reintento remonta limpio) y
    // la UI avisa con reintento; un hash que llegue tarde se
    // entrega por onLateHash para verificarlo sin pagar de nuevo.
    let timedOut = false;
    signing.then(
      (late) => {
        if (timedOut && typeof late?.hash === "string")
          input.onLateHash?.(late.hash);
      },
      () => undefined,
    );
    result = await Promise.race([
      signing,
      new Promise<never>((_, reject) => {
        window.setTimeout(() => {
          timedOut = true;
          reject(new Error("signing_timeout"));
        }, SIGNING_TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    const detail = privyErrorDetail(error);
    if (detail.startsWith("signing_timeout")) {
      resetPrivySdk();
      throw new Error("signing_timeout");
    }
    if (/reject|denied|cancel/i.test(detail))
      throw new Error("signing_rejected");
    throw error instanceof Error ? error : new Error(detail);
  }
  const hash = typeof result?.hash === "string" ? result.hash : "";
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash))
    throw new Error(`bad_tx_hash: ${String(result?.hash ?? "")}`);
  return hash;
}
