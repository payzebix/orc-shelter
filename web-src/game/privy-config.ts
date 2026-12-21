// Ghorzun — Privy (embedded wallets) en Base Sepolia (testnet).
//
// Sin minteo ni transacciones: solo login con correo, wallet
// embebida creada al iniciar sesión y sesión persistente. La
// economía del juego no se toca. Google NO es obligatorio: el
// único método de login es el correo (código de un solo uso).
//
// El App ID es público (va en el cliente). El App Secret de Privy
// NUNCA va en el código del cliente: solo se usa en servidor.
// En el dashboard de Privy (dashboard.privy.io) la app tiene
// activado Email (google_oauth=false), el dominio del juego
// (https://orc-shelter.vercel.app) en los orígenes permitidos y
// embeddedWallets.ethereum.create_on_login =
// "users-without-wallets" (verificado contra la API pública de
// Privy el 2026-12-20). Si appId quedara vacío, el botón se
// muestra deshabilitado («Privy: pendiente de configurar») y el
// juego funciona igual.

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

// El SDK oficial (@privy-io/react-auth) no se empaqueta en el HTML
// único: medido el 2026-12-20, su cierre completo de módulos en
// jsDelivr (+esm, v3.54.0) son 133 módulos y 3.877.971 bytes sin
// comprimir; empaquetarlo llevaría el juego de ~0,56 MB a varios
// MB. Desde el arreglo de la puerta (2026-12-20 22:10) el login
// por código y la sesión van por la API REST passwordless de
// Privy (ver privy.ts) y el SDK se carga perezosamente SOLO en
// segundo plano si la cuenta aún no tiene wallet embebida
// (crear la wallet necesita el iframe seguro de Privy), desde el
// CDN jsDelivr con la versión fijada. React y react-dom se cargan del
// mismo CDN en la versión que el bundle +esm de Privy resuelve
// (19.3.1), para que el proveedor de Privy viva en su propia raíz
// React sin duplicar la del juego.
export const PRIVY_SDK_VERSION = "3.54.0";
export const PRIVY_REACT_VERSION = "19.3.1";
export const PRIVY_SDK_URLS = {
  privy: `https://cdn.jsdelivr.net/npm/@privy-io/react-auth@${PRIVY_SDK_VERSION}/+esm`,
  react: `https://cdn.jsdelivr.net/npm/react@${PRIVY_REACT_VERSION}/+esm`,
  reactDomClient: `https://cdn.jsdelivr.net/npm/react-dom@${PRIVY_REACT_VERSION}/client/+esm`,
} as const;

// ARREGLO del fallo «Privy no pudo conectar» (2026-12-20): los
// bundles +esm de jsDelivr resuelven las dependencias peer de cada
// paquete por separado y en momentos distintos, así que el cierre
// del SDK traía SEIS copias extra de React (18.2.0, 18.3.1,
// 19.1.0, 19.2.0, 19.2.3 y 19.2.4, vía @headlessui/react,
// @floating-ui/react, @react-aria/*, react-device-detect…) además
// de la 19.3.1 de Privy, y dos de react-dom (18.3.1 y 19.2.4). Con
// dos React en la misma raíz, los hooks de headlessui explotaban
// al renderizar PrivyProvider («Cannot read properties of null
// (reading 'useRef')», reproducido en navegador con el origen del
// juego), el proveedor nunca llegaba a ready y el botón moría a
// los 30 s con el error genérico. La cura es un import map en el
// <head> (antes de cualquier módulo) que redirige cada URL exacta
// de React/react-dom duplicada a la única copia 19.3.1. Además el
// modal de Privy no renderiza desde el CDN (sus pantallas
// diferidas +esm empaquetan su propio contexto interno y quedan
// vacías), así que el login es headless con UI del juego vía
// useLoginWithEmail. Verificado en navegador con el origen del
// juego contra la API real: ready=true, sendCode POST
// passwordless/init 200 y código erróneo -> 422
// invalid_credentials. Empaquetar el SDK no es viable aquí: su
// árbol npm supera el límite de 500 paquetes por aprobación
// (615 en v2.25.0, 683 en v1.99.1) y v3.54.0 trae conflictos de
// versiones transitivas (jose, @base-org/account) imposibles de
// fijar. build-web.ts inyecta este mismo mapa en el HTML estático
// y client/index.html lleva la copia para el Space: si cambia la
// versión del SDK hay que re-medir el cierre y actualizar ambos.
const CDN = "https://cdn.jsdelivr.net/npm";
const strayReactVersions = ["18.2.0", "18.3.1", "19.1.0", "19.2.0", "19.2.3", "19.2.4"];
const strayReactDomVersions = ["18.3.1", "19.2.4"];
export const PRIVY_IMPORT_MAP: { imports: Record<string, string> } = {
  imports: Object.fromEntries([
    ...strayReactVersions.flatMap((v) => [
      [`${CDN}/react@${v}/+esm`, PRIVY_SDK_URLS.react],
      [
        `${CDN}/react@${v}/jsx-runtime/+esm`,
        `${CDN}/react@${PRIVY_REACT_VERSION}/jsx-runtime/+esm`,
      ],
    ]),
    ...strayReactDomVersions.flatMap((v) => [
      [`${CDN}/react-dom@${v}/+esm`, `${CDN}/react-dom@${PRIVY_REACT_VERSION}/+esm`],
      [`${CDN}/react-dom@${v}/client/+esm`, PRIVY_SDK_URLS.reactDomClient],
    ]),
  ]),
};

/** true solo cuando hay App ID configurado. */
export function isPrivyConfigured(): boolean {
  return PRIVY_CONFIG.appId.trim().length > 0;
}
