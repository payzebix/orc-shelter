// Ghorzun — configuración de la tienda de oro (v0.173: el
// prototipo de economía V4 ya está desplegado y activo;
// paquetes con descuento de la v0.161, orden
// del usuario 2026-12-21: paquetes con descuento para que el
// usuario reciba un poco más por un precio un poco más bajo:
// 20 oro = 0,1 ETH, 110 oro = 0,5 ETH (+10% extra frente al
// precio base de 0,005 ETH/oro; antes 0,55) y 240 oro = 1,0
// ETH (+20% extra; antes 1,2). Sigue SIN limitación diaria de
// compra: ni 1 paquete/día ni tope de 240/día).
//
// Pago NATIVO en ETH de testnet con la wallet de extensión del
// navegador del jugador (EIP-1193, sin WalletConnect y sin
// servidor de terceros) en Base Sepolia (84532). NO hay dinero
// real: es ETH de faucet, sin valor. La tienda de oro vive
// aparte de la tienda de ítems y se abre tocando el icono de
// oro de la barra superior.
//
// Cobro y distribución: GhorzunGoldEconomyV4
// (0xae37105d3462C615C2139A35638f0A3593357568, bloque
// 74836212) + token GhorzunGold GGOLD
// (0x381B1f12566ce3C429Ca3369f16991A0b0a9EA7E, bloque
// 74836185), desplegados en la v0.173 con confirmación expresa
// del dueño «Sí, despliega el prototipo V4» y setMinter en el
// bloque 74836217. Es el contrato activo: la tienda lee los
// paquetes y la cotización exacta de la cadena (packages +
// quotePackage, precio flotante del pool oro/ETH), compra con
// buyPackage(paquete, maxCostWei) sin límite diario, el oro se
// MINTEA al comprador y el pago se reparte 60% liquidez del
// pool / 30% tesorería / 10% fundador en la misma transacción.
// El V3 configurable (v0.162) ya no se usa para comprar; una
// compra anterior aún sin verificar (V3, transferencia directa
// de la v0.161 o V2 a precios viejos) también se acredita. El
// servidor propio (/api/gold) acredita solo tras verificar en
// cadena recibo exitoso, destino = el V4 con su evento
// PackagePurchased exacto (comprador, paquete, oro minteado,
// coste y reparto que suma el coste) y remitente = wallet
// autenticada por firma. Idempotente por hash; el cliente
// nunca acredita por su cuenta.

export interface GoldPackage {
  id: string;
  /** Monedas de oro que recibe el jugador. */
  gold: number;
  /** Precio en ETH de Base Sepolia (testnet). */
  eth: number;
  /** Bonus frente al precio base de 0,005 ETH/oro, en %. */
  bonusPct: number;
  /** Id del paquete en el contrato V3, cuando el paquete
   *  viene leído de la cadena (configurable por el dueño). */
  contractIndex?: number;
  /** Precio exacto en wei (decimal) leído del contrato:
   *  manda sobre `eth` al pagar, sin errores de flotante. */
  priceWei?: string;
  /** Cotización V4 exacta (wei decimal): reparto 60/30/10 y
   *  precio spot resultante, leídos de quotePackage. */
  liquidityWei?: string;
  treasuryWei?: string;
  founderWei?: string;
  spotAfterWei?: string;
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
   *  desplegado en Base Sepolia (v0.159) con los precios
   *  viejos (0,55/1,2): desde la v0.161 ya NO se usa para
   *  comprar; queda para acreditar compras V2 anteriores aún
   *  sin verificar. La misma dirección va en GOLD_CONFIG de
   *  api/gold.js. */
  contractAddressV2: "0xa8D68015EAdbE0A1f3Fe8A05CbE2d934333e54b0" as string,
  /** Dirección de GhorzunGoldShopV3 (precios con descuento y
   *  CONFIGURABLE por el dueño sin redesplegar: precios,
   *  paquetes añadibles/editables/desactivables, reparto y
   *  tesorería ajustables, todo solo-owner con eventos):
   *  desplegado en Base Sepolia en la v0.162 (bloque
   *  74829256, paquetes en cadena verificados 20 = 0,1,
   *  110 = 0,5 y 240 = 1,0 ETH, los tres activos). La misma
   *  dirección va en GOLD_CONFIG de api/gold.js: la compra
   *  es buyGold y la tienda lee paquetes y precios del
   *  contrato (getPackages), así cambiar un precio no exige
   *  actualizar el juego. */
  contractAddressV3: "0xD80756982942C3Ceb1AeF2695Fb561d8e8f1254d" as string,
  /** Tx de despliegue del V3 (bloque 74829256, gas usado
   *  1520657, código desplegado 5411 bytes; treasury y owner
   *  verificados = la tesorería del dueño). */
  contractV3DeployTx: "0xa78d8307834668ec01a695091f8bd29ee2b4b7718ae2105c8095083e5ec2b3eb" as string,
  contractV3DeployBlock: 74829256,
  /** Tx de despliegue del V2 (bloque 74815013). */
  contractV2DeployTx: "0x4f6d92c9b31841877f4b2a063275de2215f7370c33f91dec0faba823a57c2db0" as string,
  contractV2DeployBlock: 74815013,
  /** Precio base: 1 moneda de oro = 0,005 ETH Sepolia. Los
   *  paquetes grandes salen más baratos por oro (bonus). */
  pricePerGoldEth: 0.005,
  /** Prototipo de economía del oro DESPLEGADO (v0.173):
   *  token ERC-20 GhorzunGold + GhorzunGoldEconomyV4 con pool
   *  oro/ETH, precio flotante, reparto 60% liquidez / 30%
   *  tesorería / 10% fundador, mint en compra y Fundición,
   *  burn en ítems/mejoras. Detalle y matemática en
   *  game/economy.ts. La misma dirección va en GOLD_CONFIG de
   *  api/gold.js. */
  prototypeEconomyDeployed: true,
  prototypeTokenAddress: "0x381B1f12566ce3C429Ca3369f16991A0b0a9EA7E" as string,
  prototypeEconomyAddress: "0xae37105d3462C615C2139A35638f0A3593357568" as string,
  prototypeTokenDeployTx:
    "0x3ca64d2de30227989b3bf42b261b2464ddea778fe03276ece4873259da028b8f" as string,
  prototypeTokenDeployBlock: 74836185,
  prototypeEconomyDeployTx:
    "0x496a7456fca880470602af54eff6332c9649bc3e26d0a6eaea9e883094e230f9" as string,
  prototypeEconomyDeployBlock: 74836212,
  prototypeSetMinterTx:
    "0x00e4fe2c14558cbc3b71de51ea4efba615566fccaa67cfd25b69e49f0aaec92f" as string,
  prototypeSetMinterBlock: 74836217,
  /** Contrato V5 v0.183: creado/probado SIN desplegar. */
  v5Deployed: false,
  v5TokenAddress: "" as string,
  v5EconomyAddress: "" as string,
  /** Wallet del fundador (10% de cada paquete en el prototipo,
   *  configurable por el dueño en el contrato). */
  founderWallet: "0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924",
  /** Faucet de ETH Base Sepolia: sin saldo para el paquete o
   *  para el gas no se cobra nada y se enlaza aquí. */
  ethFaucetUrl: "https://www.alchemy.com/faucets/base-sepolia",
  /** Paquetes iniciales (oro fijo; en el V4 el precio flota
   *  con la curva y la tienda lee la cotización exacta de la
   *  cadena). Respaldo local de cantidades. El de 110
   *  lleva +10% de oro extra frente al precio base (antes
   *  costaba 0,55) y el de 240 +20% (antes 1,2). Sin
   *  limitación diaria por ahora (v0.158). */
  packages: [
    { id: "oro_20", gold: 20, eth: 0.1, bonusPct: 0 },
    { id: "oro_110", gold: 110, eth: 0.5, bonusPct: 10 },
    { id: "oro_240", gold: 240, eth: 1.0, bonusPct: 20 },
  ] as GoldPackage[],
} as const;

/** Importe exacto del paquete en wei (1 ETH = 10^18 wei).
 *  Se calcula desde milésimas enteras para no arrastrar
 *  errores de coma flotante: 0,5 ETH = 500 × 10^15 wei. */
export function ethAmountWei(pkg: GoldPackage): bigint {
  if (pkg.priceWei) return BigInt(pkg.priceWei);
  return BigInt(Math.round(pkg.eth * 1000)) * 10n ** 15n;
}

export function goldPackageById(id: string): GoldPackage | undefined {
  return GOLD_PURCHASE_CONFIG.packages.find((p) => p.id === id);
}

/** Enlace a la transacción en el explorador de la red. */
export function explorerTxUrl(txHash: string): string {
  return `${GOLD_PURCHASE_CONFIG.explorerUrl}/tx/${txHash}`;
}

/** Contrato de cobro activo: el V4 desplegado (v0.173). */
export function activeGoldContract(): string {
  return GOLD_PURCHASE_CONFIG.prototypeEconomyAddress;
}

/** Selector de buyGold(uint8,address) del contrato V3
 *  (keccak256 de la firma, verificado con cast sig). El
 *  paquete va por su índice en packages (0=20, 1=110, 2=240),
 *  como en el contrato. */
export const BUY_GOLD_SELECTOR = "0x70a55c20";

/** Índice del paquete en el contrato, o -1 si no se vende ahí.
 *  Los paquetes leídos de la cadena traen su id del contrato. */
export function contractPackageIndex(pkg: GoldPackage): number {
  if (pkg.contractIndex !== undefined) return pkg.contractIndex;
  return GOLD_PURCHASE_CONFIG.packages.findIndex((p) => p.id === pkg.id);
}

/** Selector de getPackages() del V3 (keccak256 de la firma,
 *  verificado con cast sig): la tienda lee paquetes y precios
 *  del contrato cuando está desplegado y configurado. */
export const GET_PACKAGES_SELECTOR = "0x5c05a89f";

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

// ------------------------------------------------------------ V4
// Selectores del prototipo V4 (keccak256 de la firma,
// verificados contra el contrato desplegado en Base Sepolia).
export const V4_SELECTORS = {
  buyPackage: "0x254b516e", // buyPackage(uint8,uint256)
  quotePackage: "0xb4325c33", // quotePackage(uint8)
  packageCount: "0xee0ebe0c", // packageCount()
  packages: "0xc216212a", // packages(uint256)
  spotPriceWei: "0x6de1311d",
  reserveEth: "0x899b1528",
  reserveGold: "0x919d8b35",
  liquidityAccumulatedEth: "0x9f11c4d7",
  totalPackageGoldMinted: "0xaba938c3",
  totalSmelteryGoldMinted: "0x2eea72c0",
  totalGoldBurned: "0xbce64f5d",
  liquidityBps: "0xc9f62af2",
  treasuryBps: "0x4dc10ea1",
  founderBps: "0xfc1037f1",
  burnForItem: "0x6fafc052", // burnForItem(uint256)
  burnForUpgrade: "0xbc2dc7a4", // burnForUpgrade(uint256)
} as const;

export const GGOLD_SELECTORS = {
  balanceOf: "0x70a08231", // balanceOf(address)
  allowance: "0xdd62ed3e", // allowance(address,address)
  approve: "0x095ea7b3", // approve(address,uint256)
  totalSupply: "0x18160ddd",
  totalMinted: "0xa2309ff8",
  totalBurned: "0xd89135cd",
} as const;

const word256 = (value: bigint): string =>
  value.toString(16).padStart(64, "0");
const addressWord = (address: string): string =>
  address.replace(/^0x/, "").toLowerCase().padStart(64, "0");

/** Calldata de buyPackage(paquete, maxCostWei): el tope es la
 *  cotización exacta mostrada; si el precio se mueve por
 *  encima, el contrato revierte y no se cobra nada. */
export function buyPackageCalldata(pkg: GoldPackage): string {
  const index = contractPackageIndex(pkg);
  if (index < 0) throw new Error("bad_package");
  return (
    V4_SELECTORS.buyPackage +
    word256(BigInt(index)) +
    word256(ethAmountWei(pkg))
  );
}

/** Calldata de approve(V4, cantidad) en el token GGOLD. */
export function approveCalldata(amountWei: bigint): string {
  return (
    GGOLD_SELECTORS.approve +
    addressWord(GOLD_PURCHASE_CONFIG.prototypeEconomyAddress) +
    word256(amountWei)
  );
}

/** Calldata de burnForItem/burnForUpgrade(cantidadWei). */
export function burnCalldata(
  kind: "item" | "upgrade",
  amountWei: bigint,
): string {
  return (
    (kind === "item" ? V4_SELECTORS.burnForItem : V4_SELECTORS.burnForUpgrade) +
    word256(amountWei)
  );
}

/** Oro del juego (decimal) a wei del token (18 decimales),
 *  con precisión de micro-oro para no arrastrar flotantes. */
export function goldToWei(gold: number): bigint {
  return BigInt(Math.round(gold * 1_000_000)) * 10n ** 12n;
}

/** Wei del token a oro del juego (decimal). */
export function weiToGold(wei: bigint): number {
  return Number(wei) / 1e18;
}
