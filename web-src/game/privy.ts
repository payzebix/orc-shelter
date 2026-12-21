// Ghorzun — Privy (embedded wallets, Base Sepolia testnet).
//
// Login OBLIGATORIO solo con correo antes de jugar + wallet
// embebida creada al iniciar sesión + sesión persistente (la
// partida local existente se vincula a la cuenta, no se pierde).
// Nada de minteo ni transacciones; el token de acceso identifica
// al jugador ante el backend de referidos (api/referrals.js).
//
// El SDK oficial (@privy-io/react-auth) se carga perezosamente
// desde jsDelivr (versión fijada en privy-config.ts) la primera
// vez que hace falta: su cierre completo medido son 133 módulos
// y ~3,88 MB sin comprimir (ver privy-config.ts, incluido el
// import map que unifica las copias de React del CDN; sin él el
// proveedor explota al renderizar). El login es HEADLESS con UI
// propia del juego (correo -> código -> verificar, vía
// useLoginWithEmail): el modal de Privy no se usa porque sus
// pantallas diferidas del CDN no renderizan (cada chunk +esm
// empaqueta su propia copia del contexto interno). Verificado
// contra la API real desde el origen del juego: sendCode 200 y
// código erróneo -> invalid_credentials con detalle.
// PrivyProvider vive en su propia raíz React (la del CDN), oculta,
// y un componente puente expone sendCode/loginWithCode/logout y
// el estado de la sesión al juego. Si no está configurado (sin
// App ID), ninguna función carga el SDK y el juego funciona igual.

import {
  BASE_SEPOLIA,
  PRIVY_CONFIG,
  PRIVY_SDK_URLS,
  isPrivyConfigured,
} from "./privy-config";

export { isPrivyConfigured };

export interface PrivySession {
  /** Dirección de la wallet embebida (Base Sepolia). */
  address: string;
  /** Correo del login, si Privy lo devuelve. */
  email?: string;
  /** Id de usuario de Privy (did:privy:…): identidad de la cuenta
   *  para el sistema de referidos. */
  userId?: string;
}

// Superficie mínima del SDK que usamos (tipos propios: el paquete
// no está instalado en el árbol npm, se carga por CDN en runtime).
interface PrivyUser {
  id?: string;
  wallet?: { address?: string } | null;
  email?: { address?: string } | null;
  linkedAccounts?: {
    type: string;
    address?: string;
    walletClientType?: string;
  }[];
}
interface PrivyInterface {
  ready: boolean;
  authenticated: boolean;
  user: PrivyUser | null;
  logout: () => Promise<void>;
  getAccessToken: () => Promise<string | null>;
}
interface PrivyModule {
  PrivyProvider: (props: Record<string, unknown>) => unknown;
  usePrivy: () => PrivyInterface;
  useLoginWithEmail: (callbacks?: {
    onComplete?: () => void;
    onError?: (error: unknown) => void;
  }) => {
    sendCode: (args: { email: string }) => Promise<void>;
    loginWithCode: (args: { code: string }) => Promise<void>;
  };
  useCreateWallet: (callbacks?: {
    onSuccess?: () => void;
    onError?: (error: unknown) => void;
  }) => {
    createWallet: () => Promise<unknown>;
  };
}
interface ReactModule {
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
}
interface ReactDomClientModule {
  createRoot: (container: HTMLElement) => {
    render: (node: unknown) => void;
  };
}

// import() dinámico de una URL externa: el SDK vive en el CDN, no
// en el bundle; al ser una variable, el bundler lo deja en runtime.
const dynamicImport = (url: string): Promise<unknown> =>
  import(/* @vite-ignore */ url) as Promise<unknown>;

const SESSION_KEY = "orc-shelter-privy-v1";

/** Detalle legible de un error de Privy/CDN para mostrar en el
 *  panel y poder diagnosticar desde el teléfono: código de Privy
 *  (privyErrorCode o el string que pasa onError) y/o
 *  mensaje, sin adivinar. */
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
    return typeof parsed.address === "string" && parsed.address
      ? { address: parsed.address, email: parsed.email, userId: parsed.userId }
      : null;
  } catch {
    return null;
  }
}

function sessionFromUser(user: PrivyUser | null): PrivySession | null {
  if (!user) return null;
  const embedded = user.linkedAccounts?.find(
    (a) => a.type === "wallet" && a.walletClientType === "privy" && a.address,
  );
  const address = user.wallet?.address ?? embedded?.address;
  if (!address) return null;
  const email = user.email?.address ?? undefined;
  return { address, email: email || undefined, userId: user.id || undefined };
}

// Estado del puente con el proveedor de Privy (raíz React del CDN).
interface BridgeState {
  ready: boolean;
  authenticated: boolean;
  session: PrivySession | null;
  sendCode: ((args: { email: string }) => Promise<void>) | null;
  loginWithCode: ((args: { code: string }) => Promise<void>) | null;
  logout: (() => Promise<void>) | null;
  getAccessToken: (() => Promise<string | null>) | null;
  createWallet: (() => Promise<unknown>) | null;
  /** Error al crear la wallet embebida explícitamente. */
  walletError: string | null;
  /** Error al montar/renderizar PrivyProvider (p. ej. el choque de
   *  copias de React del CDN), capturado por el error boundary. */
  mountError: string | null;
}
const bridge: BridgeState = {
  ready: false,
  authenticated: false,
  session: null,
  sendCode: null,
  loginWithCode: null,
  logout: null,
  getAccessToken: null,
  createWallet: null,
  walletError: null,
  mountError: null,
};
type Listener = (state: BridgeState) => void;
const listeners = new Set<Listener>();
function emit() {
  for (const fn of listeners) fn(bridge);
}

let mountPromise: Promise<void> | null = null;

async function mountPrivy(): Promise<void> {
  if (!isPrivyConfigured()) throw new Error("privy-not-configured");
  if (!mountPromise) {
    bridge.mountError = null;
    mountPromise = (async () => {
      const [privyMod, reactMod, reactDomMod] = (await Promise.all([
        dynamicImport(PRIVY_SDK_URLS.privy),
        dynamicImport(PRIVY_SDK_URLS.react),
        dynamicImport(PRIVY_SDK_URLS.reactDomClient),
      ])) as [PrivyModule, ReactModule, ReactDomClientModule];
      const React = reactMod;

      // Componente puente: vive dentro de PrivyProvider y refleja
      // el estado de la sesión hacia el juego.
      function Bridge() {
        const privy = privyMod.usePrivy();
        const { sendCode, loginWithCode } = privyMod.useLoginWithEmail();
        const { createWallet } = privyMod.useCreateWallet();
        const session = sessionFromUser(privy.user);
        const sessionKey = session
          ? `${session.address}|${session.email ?? ""}`
          : "";
        React.useEffect(() => {
          bridge.ready = privy.ready;
          bridge.authenticated = privy.authenticated;
          bridge.session = session;
          bridge.sendCode = sendCode;
          bridge.loginWithCode = loginWithCode;
          bridge.logout = privy.logout;
          bridge.getAccessToken = privy.getAccessToken;
          bridge.createWallet = createWallet;
          if (session) bridge.walletError = null;
          // Sesión sin wallet (createOnLogin no la creó: visto en
          // el teléfono del usuario, wallet_not_created a los 60 s):
          // crearla explícitamente en vez de solo esperar.
          if (privy.ready && privy.authenticated && !session) {
            void ensureWallet().catch(() => undefined);
          }
          if (privy.ready) {
            // La sesión de Privy manda: si ya no hay sesión (o la
            // wallet cambió), el guardado local se sincroniza.
            saveSession(privy.authenticated ? session : null);
          }
          emit();
          // sessionKey resume la sesión; las funciones son estables.
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [privy.ready, privy.authenticated, sessionKey]);
        return null;
      }

      // Si PrivyProvider explota al renderizar (así murió con las
      // copias duplicadas de React del CDN), el error queda
      // capturado con su detalle en vez de dejar el botón esperando
      // a un ready que nunca llega.
      class PrivyErrorBoundary extends React.Component {
        constructor(props: Record<string, unknown>) {
          super(props);
          this.state = { failed: false };
        }
        static getDerivedStateFromError(error: unknown) {
          bridge.mountError = privyErrorDetail(error);
          emit();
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
      reactDomMod.createRoot(container).render(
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
    // Si la carga falla (red/CDN), permitir reintentar al pulsar.
    mountPromise.catch(() => {
      mountPromise = null;
    });
  }
  return mountPromise;
}

function waitFor(
  check: () => boolean,
  timeoutMs: number,
): Promise<boolean> {
  if (check()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      listeners.delete(onChange);
      resolve(check());
    }, timeoutMs);
    const onChange = () => {
      if (check()) {
        window.clearTimeout(timer);
        listeners.delete(onChange);
        resolve(true);
      }
    };
    listeners.add(onChange);
  });
}

/** Precarga el SDK al abrir perfil/configuración (si está
 *  configurado) para que el modal de login salga del clic y la
 *  sesión persistente se restaure sin pulsar nada. */
export function preloadPrivy(
  onSession?: (session: PrivySession | null) => void,
): void {
  if (!isPrivyConfigured()) return;
  if (onSession) {
    const once: Listener = (state) => {
      if (!state.ready) return;
      listeners.delete(once);
      onSession(state.authenticated ? state.session : null);
    };
    listeners.add(once);
  }
  void mountPrivy().catch(() => undefined);
}

async function ensurePrivyReady(): Promise<void> {
  try {
    await mountPrivy();
  } catch (error) {
    throw new Error(`sdk_load_failed: ${privyErrorDetail(error)}`);
  }
  const ready = await waitFor(
    () => bridge.ready || bridge.mountError !== null,
    30_000,
  );
  if (bridge.mountError) {
    throw new Error(`provider_failed: ${bridge.mountError}`);
  }
  if (!ready) throw new Error("privy_not_ready (30s timeout)");
}

let walletPromise: Promise<PrivySession> | null = null;

/** Garantiza la wallet embebida tras el login. createOnLogin no
 *  siempre la crea (fallo real en el teléfono del usuario:
 *  sesión creada, wallet ausente a los 60 s), así que si no
 *  aparece en unos segundos se crea EXPLÍCITAMENTE con
 *  useCreateWallet, con reintentos acotados y el detalle real
 *  del error si Privy lo rechaza. */
export function ensureWallet(): Promise<PrivySession> {
  if (bridge.session) return Promise.resolve(bridge.session);
  if (walletPromise) return walletPromise;
  walletPromise = (async () => {
    // Margen corto por si createOnLogin está en curso.
    const appeared = await waitFor(
      () => bridge.session !== null || !bridge.authenticated,
      8_000,
    );
    if (appeared && bridge.session) return bridge.session;
    if (!bridge.authenticated) throw new Error("login_not_completed");
    if (!bridge.createWallet) {
      throw new Error("wallet_create_unavailable (no createWallet)");
    }
    let lastError = "";
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await bridge.createWallet();
      } catch (error) {
        lastError = privyErrorDetail(error);
        // "already exists" y similares: la wallet puede aparecer
        // igualmente en el estado; se comprueba antes de reintentar.
      }
      const arrived = await waitFor(() => bridge.session !== null, 15_000);
      if (arrived && bridge.session) {
        bridge.walletError = null;
        saveSession(bridge.session);
        emit();
        return bridge.session;
      }
      if (attempt < 3) {
        await new Promise((r) => window.setTimeout(r, 2_000 * attempt));
      }
    }
    const detail = lastError || "wallet_not_created (createWallet sin efecto)";
    bridge.walletError = detail;
    emit();
    throw new Error(`wallet_create_failed: ${detail}`);
  })();
  walletPromise.catch(() => {
    walletPromise = null;
  });
  return walletPromise;
}

/** Paso 1 del login por correo: Privy envía un código de un solo
 *  uso al correo. Sin modal: la UI es del juego. */
export async function sendPrivyCode(email: string): Promise<void> {
  await ensurePrivyReady();
  if (!bridge.sendCode) throw new Error("privy_not_ready (no sendCode)");
  try {
    await bridge.sendCode({ email: email.trim() });
  } catch (error) {
    throw new Error(privyErrorDetail(error));
  }
}

/** Paso 2: verifica el código; al iniciar sesión Privy crea la
 *  wallet embebida (createOnLogin) y se devuelve la sesión. */
export async function verifyPrivyCode(code: string): Promise<PrivySession> {
  await ensurePrivyReady();
  if (bridge.authenticated && bridge.session) {
    saveSession(bridge.session);
    return bridge.session;
  }
  if (!bridge.loginWithCode) {
    throw new Error("privy_not_ready (no loginWithCode)");
  }
  try {
    await bridge.loginWithCode({ code: code.trim() });
  } catch (error) {
    throw new Error(privyErrorDetail(error));
  }
  const loggedIn = await waitFor(() => bridge.authenticated, 30_000);
  if (!loggedIn) throw new Error("login_not_completed (30s timeout)");
  // Sesión sí o sí con wallet: si createOnLogin no la crea, se
  // crea explícitamente (ensureWallet) con detalle real si falla.
  const session = await ensureWallet();
  saveSession(session);
  return session;
}

/** Desconecta Privy sin salir del juego. */
export async function disconnectPrivy(): Promise<void> {
  saveSession(null);
  if (!isPrivyConfigured()) return;
  await mountPrivy();
  await waitFor(() => bridge.ready, 30_000);
  if (bridge.authenticated && bridge.logout) await bridge.logout();
  bridge.session = null;
  bridge.authenticated = false;
  emit();
}

/** 0x1234…abcd para mostrar la wallet sin ocupar la pantalla. */
export function shortAddress(address: string): string {
  return address.length > 12
    ? `${address.slice(0, 6)}…${address.slice(-4)}`
    : address;
}

/** Estado de sesión para la puerta de login obligatorio: el juego
 *  no arranca hasta que Privy confirma sesión (ready+authenticated)
 *  o muestra el formulario / el error con reintentar. */
export interface PrivyAuthState {
  ready: boolean;
  authenticated: boolean;
  session: PrivySession | null;
  mountError: string | null;
  walletError: string | null;
}

export function subscribePrivyAuth(
  listener: (state: PrivyAuthState) => void,
): () => void {
  const fn: Listener = (state) =>
    listener({
      ready: state.ready,
      authenticated: state.authenticated,
      session: state.session,
      mountError: state.mountError,
      walletError: state.walletError,
    });
  listeners.add(fn);
  fn(bridge);
  return () => {
    listeners.delete(fn);
  };
}

/** Arranca la carga del SDK (puerta de login al abrir el juego).
 *  Rechaza con detalle si el CDN/red falla, para mostrar
 *  reintentar en vez de dejar al jugador atrapado. */
export async function startPrivy(): Promise<void> {
  await ensurePrivyReady();
}

/** Token de acceso de Privy (JWT ES256) para el backend de
 *  referidos, que lo verifica contra el JWKS público de la app.
 *  Null si no hay sesión. */
export async function getPrivyAccessToken(): Promise<string | null> {
  if (!isPrivyConfigured()) return null;
  try {
    await ensurePrivyReady();
  } catch {
    return null;
  }
  if (!bridge.authenticated || !bridge.getAccessToken) return null;
  try {
    return await bridge.getAccessToken();
  } catch {
    return null;
  }
}
