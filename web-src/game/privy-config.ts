// Ghorzun — Privy (embedded wallets) en Base Sepolia (testnet).
//
// Sin minteo ni transacciones: solo login con correo/Google,
// wallet embebida creada al iniciar sesión y sesión persistente.
// La economía del juego no se toca.
//
// El App ID es público (va en el cliente). El App Secret de Privy
// NUNCA va en el código del cliente: solo se usa en servidor.
// En el dashboard de Privy (dashboard.privy.io) la app debe tener
// activados Email y Google como métodos de login y el dominio del
// juego (https://orc-shelter.vercel.app) en los orígenes permitidos.
// Si appId quedara vacío, el botón se muestra deshabilitado
// («Privy: pendiente de configurar») y el juego funciona igual.

export const PRIVY_CONFIG = {
  /** App ID público de la app de Ghorzun en dashboard.privy.io. */
  appId: "cmxwk1kdb00ih0ikzjmz2ie5f",
  /** Métodos de login del modal de Privy. */
  loginMethods: ["email", "google"] as const,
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

// El SDK oficial (@privy-io/react-auth) no se empaqueta en el HTML
// único: medido el 2026-12-20, su módulo principal en jsDelivr
// (+esm, v3.54.0) pesa 391.550 bytes y los módulos principales que
// arrastra (js-sdk-core, viem, react-dom, headlessui, jose…)
// suman ~1,35 MB sin comprimir; empaquetarlo llevaría el juego de
// ~0,56 MB a ~1,9 MB. En su lugar se carga perezosamente, solo
// cuando el jugador abre el perfil/configuración y pulsa conectar,
// desde el CDN jsDelivr con la versión fijada. React y react-dom
// se cargan del mismo CDN en la versión que el bundle +esm de
// Privy resuelve (19.3.1), para que el proveedor de Privy viva en
// su propia raíz React sin duplicar la del juego.
export const PRIVY_SDK_VERSION = "3.54.0";
export const PRIVY_SDK_URLS = {
  privy: `https://cdn.jsdelivr.net/npm/@privy-io/react-auth@${PRIVY_SDK_VERSION}/+esm`,
  react: "https://cdn.jsdelivr.net/npm/react@19.3.1/+esm",
  reactDomClient: "https://cdn.jsdelivr.net/npm/react-dom@19.3.1/client/+esm",
} as const;

/** true solo cuando hay App ID configurado. */
export function isPrivyConfigured(): boolean {
  return PRIVY_CONFIG.appId.trim().length > 0;
}
