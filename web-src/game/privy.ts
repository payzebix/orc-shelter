// Ghorzun — Privy (embedded wallets, Base Sepolia testnet).
//
// Login con correo/Google + wallet embebida creada al iniciar
// sesión + sesión persistente. Nada de minteo ni transacciones, y
// la economía del juego no se toca.
//
// El SDK oficial (@privy-io/react-auth) se carga perezosamente
// desde jsDelivr (versión fijada en privy-config.ts) la primera
// vez que hace falta: empaquetarlo llevaría el HTML único de
// ~0,56 MB a ~1,9 MB (módulos principales medidos: ~1,35 MB).
// PrivyProvider vive en su propia raíz React (la del CDN), oculta,
// y un componente puente expone login/logout y el estado de la
// sesión al juego. Si no está configurado (sin App ID), ninguna
// función carga el SDK y el juego funciona igual.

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
  /** Correo del login (email o Google), si Privy lo devuelve. */
  email?: string;
}

// Superficie mínima del SDK que usamos (tipos propios: el paquete
// no está instalado en el árbol npm, se carga por CDN en runtime).
interface PrivyUser {
  wallet?: { address?: string } | null;
  email?: { address?: string } | null;
  google?: { email?: string | null } | null;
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
}
interface PrivyModule {
  PrivyProvider: (props: Record<string, unknown>) => unknown;
  usePrivy: () => PrivyInterface;
  useLogin: (callbacks?: {
    onComplete?: () => void;
    onError?: (error: unknown) => void;
  }) => { login: () => void };
  useModalStatus: () => { isOpen: boolean };
}
interface ReactModule {
  createElement: (
    type: unknown,
    props?: Record<string, unknown> | null,
    ...children: unknown[]
  ) => unknown;
  useEffect: (fn: () => void, deps?: unknown[]) => void;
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
      ? { address: parsed.address, email: parsed.email }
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
  const email = user.email?.address ?? user.google?.email ?? undefined;
  return { address, email: email || undefined };
}

// Estado del puente con el proveedor de Privy (raíz React del CDN).
interface BridgeState {
  ready: boolean;
  authenticated: boolean;
  session: PrivySession | null;
  login: (() => void) | null;
  logout: (() => Promise<void>) | null;
}
const bridge: BridgeState = {
  ready: false,
  authenticated: false,
  session: null,
  login: null,
  logout: null,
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
        const { login } = privyMod.useLogin({
          onError: (error) => {
            for (const fn of [...loginErrorListeners]) fn(error);
          },
        });
        const session = sessionFromUser(privy.user);
        const sessionKey = session
          ? `${session.address}|${session.email ?? ""}`
          : "";
        React.useEffect(() => {
          bridge.ready = privy.ready;
          bridge.authenticated = privy.authenticated;
          bridge.session = session;
          bridge.login = login;
          bridge.logout = privy.logout;
          if (privy.ready) {
            // La sesión de Privy manda: si ya no hay sesión (o la
            // wallet cambió), el guardado local se sincroniza.
            saveSession(privy.authenticated ? session : null);
          }
          emit();
          // sessionKey resume la sesión; login/logout son estables.
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [privy.ready, privy.authenticated, sessionKey]);
        return null;
      }

      let container = document.getElementById("ghorzun-privy-root");
      if (!container) {
        container = document.createElement("div");
        container.id = "ghorzun-privy-root";
        document.body.appendChild(container);
      }
      reactDomMod.createRoot(container).render(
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
      );
    })();
    // Si la carga falla (red/CDN), permitir reintentar al pulsar.
    mountPromise.catch(() => {
      mountPromise = null;
    });
  }
  return mountPromise;
}

const loginErrorListeners = new Set<(error: unknown) => void>();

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

/** Login Privy: abre el modal (correo/Google), la wallet embebida
 *  se crea al iniciar sesión y se devuelve la sesión. */
export async function connectPrivy(): Promise<PrivySession> {
  await mountPrivy();
  const ready = await waitFor(() => bridge.ready, 30_000);
  if (!ready) throw new Error("privy-not-ready");
  if (bridge.authenticated && bridge.session) {
    saveSession(bridge.session);
    return bridge.session;
  }
  return new Promise<PrivySession>((resolve, reject) => {
    const cleanup = () => {
      listeners.delete(onChange);
      loginErrorListeners.delete(onError);
      window.clearTimeout(timer);
    };
    const onChange = () => {
      if (bridge.authenticated && bridge.session) {
        cleanup();
        saveSession(bridge.session);
        resolve(bridge.session);
      }
    };
    const onError = (error: unknown) => {
      cleanup();
      reject(
        error instanceof Error ? error : new Error("privy-login-error"),
      );
    };
    // La wallet embebida puede tardar unos segundos tras el login;
    // el tope es amplio para el código por correo.
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("privy-login-timeout"));
    }, 600_000);
    listeners.add(onChange);
    loginErrorListeners.add(onError);
    bridge.login?.();
    onChange();
  });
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
