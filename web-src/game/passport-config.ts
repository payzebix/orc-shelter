// Orc Shelter — Immutable Passport en TESTNET (sandbox), como prueba.
//
// Sin minteo ni transacciones: solo login social/correo, wallet y
// sesión persistente. La economía del juego no se toca.
//
// Para activarlo: crear el proyecto y el cliente Web en Immutable
// Hub (entorno sandbox/testnet) y pegar aquí el Client ID y la
// publishable key (ambos son públicos, van en el cliente; nunca una
// clave secreta). En el Hub hay que registrar exactamente:
//   Redirect URL:  https://orc-shelter.vercel.app/redirect
//   Logout URL:    https://orc-shelter.vercel.app/logout
// Mientras clientId o publishableKey estén vacíos, el botón de
// conexión se muestra deshabilitado («pendiente de configurar») y
// el juego funciona igual que siempre.

export const PASSPORT_CONFIG = {
  /** Client ID del cliente Passport (Immutable Hub, sandbox). Público. */
  clientId: "",
  /** Publishable key del proyecto (Immutable Hub, sandbox). Pública. */
  publishableKey: "",
  /** Callback OIDC: página /redirect generada por build-web.ts. */
  redirectUri: "https://orc-shelter.vercel.app/redirect",
  /** Callback de logout: página /logout generada por build-web.ts. */
  logoutRedirectUri: "https://orc-shelter.vercel.app/logout",
  /** Entorno SANDBOX = Immutable zkEVM Testnet (chainId 13473). */
  environment: "SANDBOX",
  audience: "platform_api",
  // Solo identidad en esta prueba: sin "transact" hasta que haya
  // transacciones de verdad. offline_access = sesión persistente.
  scope: "openid offline_access email",
} as const;

/** Red que se muestra al jugador cuando la wallet está conectada. */
export const PASSPORT_NETWORK_NAME = "Immutable zkEVM Testnet";
export const PASSPORT_CHAIN_ID = 13473;

// El SDK oficial (@imtbl/sdk) no se empaqueta en el HTML único:
// su bundle de navegador pesa ~3,96 MB (1.78.11) y el árbol npm
// completo son 506 paquetes. En su lugar se carga perezosamente,
// solo cuando el jugador abre el perfil/configuración y pulsa
// conectar, desde el CDN oficial jsDelivr con la versión fijada
// (módulos sueltos @imtbl/passport + @imtbl/config, +esm).
export const PASSPORT_SDK_VERSION = "2.26.0";
export const PASSPORT_SDK_URLS = {
  passport: `https://cdn.jsdelivr.net/npm/@imtbl/passport@${PASSPORT_SDK_VERSION}/+esm`,
  config: `https://cdn.jsdelivr.net/npm/@imtbl/config@${PASSPORT_SDK_VERSION}/+esm`,
} as const;

/** true solo cuando el Hub ya dio Client ID y publishable key. */
export function isPassportConfigured(): boolean {
  return (
    PASSPORT_CONFIG.clientId.trim().length > 0 &&
    PASSPORT_CONFIG.publishableKey.trim().length > 0
  );
}
