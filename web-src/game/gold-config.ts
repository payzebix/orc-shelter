// Ghorzun — configuración de la tienda de oro (v0.159, orden
// del usuario 2026-12-21: cada moneda de oro vale 0,005 ETH de
// Base Sepolia testnet y, por ahora, SIN limitación diaria de
// compra: ni 1 paquete/día ni tope de 240/día).
//
// Pago NATIVO en ETH de testnet con la wallet de extensión del
// navegador del jugador (EIP-1193, sin WalletConnect y sin
// servidor de terceros) en Base Sepolia (84532). NO hay dinero
// real: es ETH de faucet, sin valor. La tienda de oro vive
// aparte de la tienda de ítems y se abre tocando el icono de
// oro de la barra superior.
//
// Cobro y distribución: GhorzunGoldShopV2, SIN límites
// diarios, desplegado en Base Sepolia el 2026-12-21 con la
// confirmación expresa del dueño («Sí, despliega el contrato
// V2»): 0xa8D68015EAdbE0A1f3Fe8A05CbE2d934333e54b0, tx 0x4f6d92c9b31841877f4b2a063275de2215f7370c33f91dec0faba823a57c2db0,
// bloque 74815013, gas usado 679615, código 2677 bytes,
// treasury y owner verificados en cadena =
// 0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77. La compra llama
// buyGold(paquete, referidor) y reparte 95% tesorería / 5%
// referidor en la misma transacción. El contrato V1
// (0x515F37Ba5e65E43b61201998B7EBbc279d0f0A06) aplica los
// límites diarios EN CADENA y ya no se usa para comprar. El
// servidor propio (/api/gold) acredita solo tras verificar
// en cadena recibo exitoso, destino = contrato V2, evento
// GoldPurchased exacto, monto exacto en wei y remitente =
// wallet autenticada por firma. Idempotente por hash; el
// cliente nunca acredita por su cuenta.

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
  /** Contrato V1 desplegado (con límites diarios en cadena).
   *  Ya NO se usa para comprar; queda como referencia histórica. */
  legacyContractAddress: "0x515F37Ba5e65E43b61201998B7EBbc279d0f0A06" as string,
  /** Dirección de GhorzunGoldShopV2 (sin límites diarios),
   *  desplegado en Base Sepolia (v0.159): la compra llama
   *  buyGold(paquete, referidor) y reparte 95% tesorería / 5%
   *  referidor. La misma dirección va en GOLD_CONFIG de
   *  api/gold.js, que acredita verificando su evento
   *  GoldPurchased. */
  contractAddressV2: "0xa8D68015EAdbE0A1f3Fe8A05CbE2d934333e54b0" as string,
  /** Tx de despliegue del V2 (bloque 74815013). */
  contractV2DeployTx: "0x4f6d92c9b31841877f4b2a063275de2215f7370c33f91dec0faba823a57c2db0" as string,
  contractV2DeployBlock: 74815013,
  /** Precio aprobado: 1 moneda de oro = 0,005 ETH Sepolia. */
  pricePerGoldEth: 0.005,
  /** Faucet de ETH Base Sepolia: sin saldo para el paquete o
   *  para el gas no se cobra nada y se enlaza aquí. */
  ethFaucetUrl: "https://www.alchemy.com/faucets/base-sepolia",
  /** Paquetes a la venta (oro × 0,005 ETH, sin bonus), sin
   *  limitación diaria por ahora (v0.158). */
  packages: [
    { id: "oro_20", gold: 20, eth: 0.1, bonusPct: 0 },
    { id: "oro_110", gold: 110, eth: 0.55, bonusPct: 0 },
    { id: "oro_240", gold: 240, eth: 1.2, bonusPct: 0 },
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

/** Selector de buyGold(uint8,address) del contrato V2
 *  (keccak256 de la firma, verificado con cast sig). El
 *  paquete va por su índice en packages (0=20, 1=110, 2=240),
 *  como en el contrato. */
export const BUY_GOLD_SELECTOR = "0x70a55c20";

/** Índice del paquete en el contrato, o -1 si no se vende ahí. */
export function contractPackageIndex(pkg: GoldPackage): number {
  return GOLD_PURCHASE_CONFIG.packages.findIndex((p) => p.id === pkg.id);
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
