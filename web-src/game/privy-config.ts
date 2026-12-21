// Ghorzun — Privy (embedded wallets) en Base Sepolia (testnet).
//
// Sin minteo: login con correo, wallet embebida creada al
// iniciar sesión y sesión persistente. Desde v0.122 la wallet
// también firma el pago ETH de TESTNET al comprar oro (ver
// gold-config.ts; sin dinero real y con verificación en
// servidor antes de acreditar). Google NO es obligatorio: el
// único método de login es el correo (código de un solo uso).
//
// El App ID es público (va en el cliente). El App Secret de Privy
// NUNCA va en el código del cliente: solo se usa en servidor.
// En el dashboard de Privy (dashboard.privy.io) la app tiene
// activado Email (google_oauth=false), el dominio del juego
// (https://orc-shelter.vercel.app) en los orígenes permitidos y
// embeddedWallets.ethereum.create_on_login =
// "users-without-wallets" (verificado contra la API pública de
// Privy el 2026-12-20; re-verificado el 2026-12-21 en v0.136:
// enforce_wallet_uis=true, es decir, los modales de confirmación
// de wallet están FORZADOS a mostrarse —«Disable confirmation
// modals» apagado—, así que el cobro no necesita tocar nada en
// el dashboard: el modal no aparecía porque su pantalla se
// cargaba del CDN al firmar, ver PRIVY_SDK_BUNDLE_REV r3).
// Si appId quedara vacío, el botón se muestra deshabilitado
// («Privy: pendiente de configurar») y el juego funciona igual.

export const PRIVY_CONFIG = {
  /** App ID público de la app de Ghorzun en dashboard.privy.io. */
  appId: "cmxwk1kdb00ih0ikzjmz2ie5f",
  /** Método de login: solo correo (headless, UI del juego; el modal
   *  de Privy no se usa). Google está desactivado en el dashboard y
   *  no hace falta activarlo. */
  loginMethods: ["email"] as const,
  /** Wallet embebida automática para quien entra sin wallet. */
  createOnLogin: "users-without-wallets" as const,
} as const;

/** Base Sepolia (testnet de prueba): red por defecto y única
 *  soportada en esta prueba. Forma de cadena de viem, definida a
 *  mano para no empaquetar viem en el HTML único. */
export const BASE_SEPOLIA = {
  id: 84532,
  name: "Base Sepolia",
  nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://sepolia.base.org"] } },
  blockExplorers: {
    default: { name: "BaseScan", url: "https://sepolia.basescan.org" },
  },
  testnet: true,
} as const;

export const PRIVY_NETWORK_NAME = "Base Sepolia";
export const PRIVY_CHAIN_ID = 84532;

// SDK oficial (@privy-io/react-auth) empaquetado en un archivo
// propio servido desde el mismo dominio (2026-12-20): el login
// por código y la sesión van por la API REST passwordless (ver
// privy.ts) y el SDK solo se carga, perezosamente, para CREAR la
// wallet embebida (las claves viven en el iframe seguro de
// Privy). Antes se cargaba del CDN jsDelivr (+esm: 124 módulos en
// cadena) y en el teléfono del usuario no llegaba a ready ni en
// 90 s (privy_sdk_not_ready): cada módulo era una petición más
// sobre una red lenta. Ahora build-web.ts genera
// web/privy-sdk-<versión>.js con bun (cierre estático del +esm,
// React/react-dom unificados en una sola copia dentro del
// bundle, minificado ~2,5 MB / ~745 KB gzip, UNA petición al
// mismo dominio, caché inmutable) y deploy-vercel.py lo sube con
// el juego. Los chunks dinámicos del SDK (pantallas del modal y
// conectores externos, que este flujo headless no usa) quedan
// fuera del bundle: empaquetarlos también lo inflaba a ~20 MB.
// En el Space (otro origen) se carga el mismo archivo desde el
// dominio del juego, con CORS abierto solo para ese archivo.
export const PRIVY_SDK_VERSION = "3.54.0";
// Revisión del bundle propio: sube cuando cambia su contenido
// sin cambiar la versión del SDK (r2 = añade useSendTransaction
// para firmar el pago ETH de la compra de oro, v0.123; r3 =
// las pantallas de firma del SDK —StandardSignAndSendTransac-
// tionScreen, SignRequestScreen, ErrorScreen y
// EmbeddedWalletConnectingScreen— van DENTRO del bundle en vez
// de cargarse del CDN jsDelivr al firmar, v0.136: esa carga en
// cadena era el «Esperando tu firma en Privy…» eterno sin modal
// en el teléfono del usuario). El archivo se sirve con caché
// inmutable, así que un contenido nuevo necesita nombre nuevo
// o los teléfonos seguirían con el bundle viejo.
export const PRIVY_SDK_BUNDLE_REV = "r3";
export const PRIVY_SDK_BUNDLE_FILE =
  `privy-sdk-${PRIVY_SDK_VERSION}-${PRIVY_SDK_BUNDLE_REV}.js`;
export const PRIVY_SDK_BUNDLE_PATH = `/${PRIVY_SDK_BUNDLE_FILE}`;
export function privySdkBundleUrl(): string {
  try {
    const host = window.location.hostname;
    if (host.endsWith(".vercel.app") || host === "localhost" || host === "127.0.0.1")
      return PRIVY_SDK_BUNDLE_PATH;
  } catch {
    // Sin window: se usa la URL absoluta.
  }
  return `https://orc-shelter.vercel.app${PRIVY_SDK_BUNDLE_PATH}`;
}

/** true solo cuando hay App ID configurado. */
export function isPrivyConfigured(): boolean {
  return PRIVY_CONFIG.appId.trim().length > 0;
}
