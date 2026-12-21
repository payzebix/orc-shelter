// Ghorzun — configuración de la tienda de oro (v0.146, orden
// del usuario 2026-12-21: cada moneda de oro vale 0,005 ETH de
// Base Sepolia testnet y cada paquete se puede comprar 1 vez
// por día, día UTC, con tope total de 240 de oro comprado al
// día por wallet).
//
// Pago NATIVO en ETH de testnet con la wallet de extensión del
// navegador del jugador (EIP-1193, sin WalletConnect y sin
// servidor de terceros) en Base Sepolia (84532). NO hay dinero
// real: es ETH de faucet, sin valor. La tienda de oro vive
// aparte de la tienda de ítems y se abre tocando el icono de
// oro de la barra superior.
//
// Cobro y distribución: el contrato GhorzunGoldShop (repo,
// contracts/) aplica en cadena 1 paquete/día y el tope de
// 240/día por wallet, manda el 95% a la tesorería y el 5% a
// quien refirió al comprador, con evento GoldPurchased. Su
// dirección se configura en contractAddress al desplegarlo
// (despliegue pendiente de confirmación del dueño). Mientras
// esté vacío, la compra es una transferencia directa a la
// tesorería y los límites los aplica el servidor propio
// (/api/gold), que verifica el pago on-chain antes de
// acreditar: recibo exitoso, destino, monto exacto en wei y
// remitente = wallet autenticada por firma. Idempotente por
// hash; el cliente nunca acredita por su cuenta.

export interface GoldPackage {
  id: string;
  /** Monedas de oro que recibe el jugador. */
  gold: number;
  /** Precio en ETH de Base Sepolia (testnet). */
  eth: number;
  /** Bonus frente al precio base de 0,005 ETH/oro, en %. */
  bonusPct: number;
}

export const GOLD_PURCHASE_CONFIG = {
  /** Red de pago. Testnet: sin dinero real. */
  networkName: "Base Sepolia",
  chainId: 84532,
  testnet: true,
  rpcUrl: "https://sepolia.base.org",
  explorerUrl: "https://sepolia.basescan.org",
  /** Wallet tesorería del dueño que recibe los pagos. */
  treasury: "0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77",
  /** Contrato de cobro y distribución GhorzunGoldShop en Base
   *  Sepolia. Vacío = aún sin desplegar: transferencia directa
   *  a la tesorería. Al desplegarlo se pega aquí su dirección
   *  (y la misma en api/gold.js) y la compra pasa a llamar al
   *  contrato, que aplica los límites en cadena. */
  contractAddress: "" as string,
  /** Precio aprobado: 1 moneda de oro = 0,005 ETH Sepolia. */
  pricePerGoldEth: 0.005,
  /** Faucet de ETH Base Sepolia: sin saldo para el paquete o
   *  para el gas no se cobra nada y se enlaza aquí. */
  ethFaucetUrl: "https://www.alchemy.com/faucets/base-sepolia",
  /** Paquetes a la venta (oro × 0,005 ETH, sin bonus). Cada
   *  paquete: máximo 1 compra por cuenta y día UTC (servidor). */
  packages: [
    { id: "oro_20", gold: 20, eth: 0.1, bonusPct: 0 },
    { id: "oro_110", gold: 110, eth: 0.55, bonusPct: 0 },
    { id: "oro_240", gold: 240, eth: 1.2, bonusPct: 0 },
    { id: "oro_650", gold: 650, eth: 3.25, bonusPct: 0 },
  ] as GoldPackage[],
} as const;

/** Importe exacto del paquete en wei (1 ETH = 10^18 wei).
 *  Se calcula desde milésimas enteras para no arrastrar
 *  errores de coma flotante: 0,55 ETH = 550 × 10^15 wei. */
export function ethAmountWei(pkg: GoldPackage): bigint {
  return BigInt(Math.round(pkg.eth * 1000)) * 10n ** 15n;
}

export function goldPackageById(id: string): GoldPackage | undefined {
  return GOLD_PURCHASE_CONFIG.packages.find((p) => p.id === id);
}

/** Enlace a la transacción en el explorador de la red. */
export function explorerTxUrl(txHash: string): string {
  return `${GOLD_PURCHASE_CONFIG.explorerUrl}/tx/${txHash}`;
}

/** Selector de buyGold(uint8,address) del contrato (keccak256
 *  de la firma, verificado con cast sig). El paquete va por su
 *  índice en packages sin el de 650 (0=20, 1=110, 2=240), como
 *  en el contrato. */
export const BUY_GOLD_SELECTOR = "0x70a55c20";

/** Índice del paquete en el contrato, o -1 si no se vende ahí. */
export function contractPackageIndex(pkg: GoldPackage): number {
  return GOLD_PURCHASE_CONFIG.packages
    .filter((p) => p.gold <= 240)
    .findIndex((p) => p.id === pkg.id);
}

/** Calldata de buyGold(paquete, referidor) sin librerías. */
export function buyGoldCalldata(pkg: GoldPackage, referrer: string): string {
  const index = contractPackageIndex(pkg);
  if (index < 0) throw new Error("bad_package");
  const ref = /^0x[0-9a-fA-F]{40}$/.test(referrer)
    ? referrer.slice(2).toLowerCase()
    : "0".repeat(40);
  return (
    BUY_GOLD_SELECTOR +
    index.toString(16).padStart(64, "0") +
    ref.padStart(64, "0")
  );
}
