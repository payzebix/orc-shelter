// Orc Shelter — Immutable Passport (testnet/sandbox), solo prueba.
//
// Login social/correo + wallet + sesión persistente. Nada de
// minteo ni transacciones, y la economía del juego no se toca.
//
// El SDK oficial se carga perezosamente desde jsDelivr (versión
// fijada en passport-config.ts) la primera vez que hace falta:
// empaquetarlo en el HTML único lo llevaría de ~0,54 MB a ~4,5 MB.
// Si no está configurado (sin Client ID/publishable key del Hub),
// ninguna función carga el SDK y el juego funciona igual.

import {
  PASSPORT_CONFIG,
  PASSPORT_SDK_URLS,
  isPassportConfigured,
} from "./passport-config";

export { isPassportConfigured };

export interface PassportSession {
  /** Dirección de la wallet Passport (Immutable zkEVM Testnet). */
  address: string;
  /** Correo del login, si Passport lo devuelve. */
  email?: string;
}

// Superficie mínima del SDK que usamos (tipos propios: el paquete no
// está instalado en el árbol npm, se carga por CDN en runtime).
interface Eip1193Provider {
  request(args: { method: string; params?: unknown }): Promise<unknown>;
}
interface PassportInstance {
  connectEvm(): Promise<Eip1193Provider>;
  getUserInfo(): Promise<{ email?: string; sub?: string } | null>;
  loginCallback(): Promise<void>;
  logout(): Promise<void>;
}
interface PassportModule {
  Passport: new (config: Record<string, unknown>) => PassportInstance;
}
interface ConfigModule {
  Environment: { SANDBOX: string; PRODUCTION: string };
  ImmutableConfiguration: new (config: {
    environment: string;
    publishableKey: string;
  }) => unknown;
}

// import() dinámico de una URL externa: el SDK vive en el CDN, no
// en el bundle; al ser una variable, el bundler lo deja en runtime.
const dynamicImport = (url: string): Promise<unknown> =>
  import(/* @vite-ignore */ url) as Promise<unknown>;

let instancePromise: Promise<PassportInstance> | null = null;

async function loadPassport(): Promise<PassportInstance> {
  if (!isPassportConfigured()) {
    throw new Error("passport-not-configured");
  }
  if (!instancePromise) {
    instancePromise = (async () => {
      const [passportMod, configMod] = (await Promise.all([
        dynamicImport(PASSPORT_SDK_URLS.passport),
        dynamicImport(PASSPORT_SDK_URLS.config),
      ])) as [PassportModule, ConfigModule];
      return new passportMod.Passport({
        baseConfig: new configMod.ImmutableConfiguration({
          environment: configMod.Environment.SANDBOX,
          publishableKey: PASSPORT_CONFIG.publishableKey,
        }),
        clientId: PASSPORT_CONFIG.clientId,
        redirectUri: PASSPORT_CONFIG.redirectUri,
        logoutRedirectUri: PASSPORT_CONFIG.logoutRedirectUri,
        // Silent: desconectar no saca al jugador del juego; la
        // página /logout queda como callback registrado en el Hub.
        logoutMode: "silent",
        audience: PASSPORT_CONFIG.audience,
        scope: PASSPORT_CONFIG.scope,
      });
    })();
    // Si la carga falla (red/CDN), permitir reintentar al pulsar.
    instancePromise.catch(() => {
      instancePromise = null;
    });
  }
  return instancePromise;
}

/** Precarga el SDK al abrir perfil/configuración (si está
 *  configurado) para que el popup de login salga del clic. */
export function preloadPassport(): void {
  if (isPassportConfigured()) void loadPassport().catch(() => undefined);
}

const SESSION_KEY = "orc-shelter-passport-v1";

function saveSession(session: PassportSession | null) {
  try {
    if (session) window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Sin almacenamiento: la sesión vive solo en memoria.
  }
}

export function storedPassportSession(): PassportSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PassportSession>;
    return typeof parsed.address === "string" && parsed.address
      ? { address: parsed.address, email: parsed.email }
      : null;
  } catch {
    return null;
  }
}

/** Login Passport: abre el flujo social/correo y devuelve la wallet. */
export async function connectPassport(): Promise<PassportSession> {
  const passport = await loadPassport();
  const provider = await passport.connectEvm();
  const accounts = (await provider.request({
    method: "eth_requestAccounts",
  })) as string[];
  const address = accounts?.[0];
  if (!address) throw new Error("passport-no-account");
  let email: string | undefined;
  try {
    email = (await passport.getUserInfo())?.email;
  } catch {
    // El correo es opcional; la wallet ya está conectada.
  }
  const session: PassportSession = { address, email };
  saveSession(session);
  return session;
}

/** Restaura la sesión guardada sin abrir popup: si Passport sigue
 *  con sesión, eth_accounts devuelve la wallet; si no, se limpia. */
export async function restorePassport(): Promise<PassportSession | null> {
  const stored = storedPassportSession();
  if (!stored || !isPassportConfigured()) return null;
  try {
    const passport = await loadPassport();
    const provider = await passport.connectEvm();
    const accounts = (await provider.request({
      method: "eth_accounts",
    })) as string[];
    const address = accounts?.[0];
    if (!address) {
      saveSession(null);
      return null;
    }
    const session: PassportSession = { address, email: stored.email };
    saveSession(session);
    return session;
  } catch {
    // Sin red o sesión caducada: no bloquear el juego; se conserva
    // la dirección guardada como «vinculada» hasta reconectar.
    return stored;
  }
}

/** Desconecta Passport (logout silencioso, sin salir del juego). */
export async function disconnectPassport(): Promise<void> {
  saveSession(null);
  if (!isPassportConfigured()) return;
  const passport = await loadPassport();
  await passport.logout();
}

/** Callback OIDC de la página /redirect (popup de login). */
export async function passportLoginCallback(): Promise<void> {
  const passport = await loadPassport();
  await passport.loginCallback();
}

/** 0x1234…abcd para mostrar la wallet sin ocupar la pantalla. */
export function shortAddress(address: string): string {
  return address.length > 12
    ? `${address.slice(0, 6)}…${address.slice(-4)}`
    : address;
}
