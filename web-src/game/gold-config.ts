// Ghorzun — configuración de la tienda de oro (v0.184: el
// contrato V5 ya está desplegado y activo; el V4 queda legacy
// solo para honrar compras anteriores sin doble derecho;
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
// Cobro y distribución: GhorzunGoldEconomyV5
// (0x3Cf20d904715E64d1d76286a984BB8E756736d10, bloque
// 74844519, reservas de precio iniciales 500 ETH virtuales /
// 100.000 oro) + token GhorzunGoldV5 GGOLD
// (0x9E5174FDc5b06df3a0e0d3d451F5a643dBE1BC4D, bloque
// 74844514, cap de supply 10M), desplegados en la v0.184 con
// confirmación expresa del dueño «Sí, despliega el contrato
// V5» y setMinter en el bloque 74844544. Es el contrato
// activo: la tienda lee los paquetes (con descuento de
// paquete grande: 110 con 9,09% y 240 con 16,67%) y la
// cotización exacta de la cadena (packages + quotePackage,
// precio flotante del pool oro/ETH), compra con
// buyPackage(paquete, maxCostWei, referidor) sin límite
// diario, el oro se MINTEA al comprador y el pago se reparte
// 60% liquidez del pool / 30% tesorería / 10% fundador (con
// referidor válido, 5% sale de tesorería) en la misma
// transacción. Venta/redención disponible (sellGold quema
// GGOLD y paga ETH real del pool, comisión 1%, tope 240/día),
// quema forzada al gastar y mint de Fundición/migración
// acotado por derecho registrado. El V4 (v0.173) queda legacy:
// solo se honran compras V4 anteriores al corte, convertidas
// a derecho de migración 1:1 sin doble derecho (su GGOLD ya
// no es el saldo del juego). El servidor propio (/api/gold)
// acredita solo tras verificar en cadena recibo exitoso,
// destino = el V5 con su evento PackagePurchased exacto
// (comprador, paquete, oro minteado, coste y reparto que suma
// el coste) y remitente = wallet autenticada por firma.
// Idempotente por hash; el cliente nunca acredita por su
// cuenta.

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
  /** Descuento de paquete grande en bps leído del V5
   *  (110: 909, 240: 1667; 0 en el de 20). */
  discountBps?: number;
}

export const GOLD_PURCHASE_CONFIG = {
  /** Red de pago. Testnet: sin dinero real. */
  networkName: "Base Sepolia",
  chainId: 84532,
  testnet: true,
  rpcUrl: "https://base-sepolia-rpc.publicnode.com",
  /** RPC públicos de Base Sepolia con reintento/fallback
   *  (v0.185): un solo RPC devolvía 403/429 por límite y la
   *  tienda pausaba la compra aunque el contrato respondía.
   *  Se prueban en orden y se recuerda el que funciona. */
  rpcUrls: [
    "https://base-sepolia-rpc.publicnode.com",
    "https://base-sepolia.drpc.org",
    "https://sepolia.base.org",
  ] as readonly string[],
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
  /** Prototipo de economía del oro V4 (v0.173, LEGACY desde
   *  la v0.184: solo honra compras anteriores al corte):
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
  /** Contrato V5 DESPLEGADO y activo (v0.184, confirmación
   *  expresa «Sí, despliega el contrato V5»): token con cap
   *  de supply 10M y minter con timelock, economía con venta/
   *  redención, descuento de paquete grande, migración
   *  acotada al derecho registrado y cobertura real visible.
   *  Reservas de precio iniciales 500 ETH virtuales /
   *  100.000 oro (spot 0,005 ETH/oro). La misma dirección va
   *  en GOLD_CONFIG de api/gold.js. */
  v5Deployed: true,
  v5TokenAddress: "0x9E5174FDc5b06df3a0e0d3d451F5a643dBE1BC4D" as string,
  v5EconomyAddress: "0x3Cf20d904715E64d1d76286a984BB8E756736d10" as string,
  v5TokenDeployTx:
    "0x287d9862fe6afb511b02331a727304b52441a6f497908723a48e23054b8915c0" as string,
  v5TokenDeployBlock: 74844514,
  v5EconomyDeployTx:
    "0x57bb32a1fb9452ba810331ccce299d9717af721379b9faff8b8d6e75e01eea22" as string,
  v5EconomyDeployBlock: 74844519,
  v5SetMinterTx:
    "0x41f9b69bcf36d65fead3057669056e06ced0cbb35bd5bf45bb5ef7ab2d0043bf" as string,
  v5SetMinterBlock: 74844544,
  /** Economía V6 DESPLEGADA (v0.207, 2026-12-22, confirmación
   *  expresa «Sí, despliega el contrato V6»): GhorzunGoldEconomyV6
   *  0x16BF5b058D7AeaE9D0DC2Dc8ED5e2B626D65ddBA (tx 0x178f187630914cc3eebd83a87eb7e725b93e6bdd28edeae131dce9c6ba98c142,
   *  bloque 74974774, gas 4290266) sobre el mismo token GGOLD
   *  0x9E5174FDc5b06df3a0e0d3d451F5a643dBE1BC4D. Reservas de
   *  precio heredadas del V5: 503,636 ETH virtuales / 98.561
   *  oro, spot 0,00511 ETH/oro verificado. Roles distintos
   *  verificados en cadena: owner
   *  0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77, tesorería
   *  0x07084Fdd2C98C5EE8acB436A7f2e15442283310a, fundador
   *  0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924, operator
   *  0x0e9BE1FF04437c9E4413453c9B3658c0aD8176Cb. Comisión de
   *  retiro 3000 bps verificada, 3 paquetes. proposeMinter
   *  ejecutado (tx 0x2cef0de9724ac40c0064ba2aa64b400805da571b1b229200bac71c8e432cab58,
   *  bloque 74974777): el timelock de 7 días del token vence el
   *  2026-12-29T05:20:24Z; hasta ejecutar executeMinter el V6
   *  no puede mintear y depositar/retirar SIGUEN PAUSADOS en
   *  Banco y servidor (hasta activar el minter el 29-12).
   *  Compras del V5 pausadas en cadena: setPaused(true) tx
   *  0xf3c956d0f9826b97cef586f188dc8350060d7a13505f4b90ece06f5043476b93,
   *  bloque 74974781; la liquidez real de 3,636 ETH sigue en
   *  el V5 y migrarla al V6 queda pendiente del proceso con
   *  timelock. Quemar al gastar, reclamar migración e
   *  historial siguen abiertos. */
  v6Deployed: true,
  v6EconomyAddress: "0x16BF5b058D7AeaE9D0DC2Dc8ED5e2B626D65ddBA" as string,
  v6EconomyDeployTx: "0x178f187630914cc3eebd83a87eb7e725b93e6bdd28edeae131dce9c6ba98c142" as string,
  v6EconomyDeployBlock: 74974774,
  v6EconomyDeployGas: 4290266,
  v6ProposeMinterTx: "0x2cef0de9724ac40c0064ba2aa64b400805da571b1b229200bac71c8e432cab58" as string,
  v6ProposeMinterBlock: 74974777,
  v6MinterTimelockEndsAt: "2026-12-29T05:20:24Z" as string,
  v6MinterActivated: false,
  v5BuysPausedTx: "0xf3c956d0f9826b97cef586f188dc8350060d7a13505f4b90ece06f5043476b93" as string,
  v5BuysPausedBlock: 74974781,
  v6PricingReserveEth: 503.636,
  v6PricingReserveGold: 98_561,
  v6SpotPriceEthPerGold: 0.00511,
  v6OwnerWallet: "0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77" as string,
  v6TreasuryWallet: "0x07084Fdd2C98C5EE8acB436A7f2e15442283310a" as string,
  v6FounderWallet: "0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924" as string,
  v6OperatorWallet: "0x0e9BE1FF04437c9E4413453c9B3658c0aD8176Cb" as string,
  v6PackageCount: 3,
  bankDepositPausedUntilV6: true,
  bankWithdrawPausedUntilV6: true,
  withdrawFeeBps: 3_000,
  withdrawPlayerPct: 70,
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

/** Contrato de cobro activo: el V5 desplegado (v0.184). */
export function activeGoldContract(): string {
  return GOLD_PURCHASE_CONFIG.v5EconomyAddress;
}

/** Token GGOLD activo: el V5 (v0.184). El del V4 es legacy. */
export function activeGoldToken(): string {
  return GOLD_PURCHASE_CONFIG.v5TokenAddress;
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

// ------------------------------------------------------------ V5
// Selectores del contrato V5 activo (v0.184, keccak256 de la
// firma, verificados contra el artefacto compilado y la
// cadena). buyPackage lleva referidor (5% desde tesorería),
// packages(i) devuelve (oro, descuentoBps, activo) y hay
// venta/redención, cobertura real y reclamo de migración.
export const V5_SELECTORS = {
  buyPackage: "0x8734af1a", // buyPackage(uint8,uint256,address)
  quotePackage: "0xb4325c33", // quotePackage(uint8)
  quoteSell: "0xa64190c4", // quoteSell(uint256)
  sellGold: "0xbde7f64f", // sellGold(uint256,uint256)
  packageCount: "0xee0ebe0c", // packageCount()
  packages: "0xc216212a", // packages(uint256)
  spotPriceWei: "0x6de1311d",
  pricingReserveEth: "0xe3bf9017",
  pricingReserveGold: "0x4b8dbfe5",
  coverageBps: "0x48ebfe9c",
  liquidityAccumulatedEth: "0x9f11c4d7",
  totalPackageGoldMinted: "0xaba938c3",
  totalSmelteryGoldMinted: "0x2eea72c0",
  totalEarnedGoldMinted: "0xd0404597",
  totalMigrationGoldMinted: "0x3448d8e7",
  totalGoldBurned: "0xbce64f5d",
  totalGoldSold: "0xe049b0e0",
  liquidityBps: "0xc9f62af2",
  treasuryBps: "0x4dc10ea1",
  founderBps: "0xfc1037f1",
  burnForItem: "0x6fafc052", // burnForItem(uint256)
  burnForUpgrade: "0xbc2dc7a4", // burnForUpgrade(uint256)
  burnForUpkeep: "0x959dceaf", // burnForUpkeep(uint256)
  burnForSteal: "0xb0ea4d2b", // burnForSteal(uint256)
  claimMigration: "0xdecb690c", // claimMigration(uint256)
  migrationEntitlement: "0x7a1ff9e7", // migrationEntitlement(address)
  migrationClaimed: "0x809c06ce", // migrationClaimed(address)
  migrationRegistered: "0x46b6d196", // migrationRegistered(address)
} as const;

export const GGOLD_SELECTORS = {
  balanceOf: "0x70a08231", // balanceOf(address)
  allowance: "0xdd62ed3e", // allowance(address,address)
  approve: "0x095ea7b3", // approve(address,uint256)
  totalSupply: "0x18160ddd",
  totalMinted: "0xa2309ff8",
  totalBurned: "0xd89135cd",
  maxSupply: "0x32cb6b0c", // MAX_SUPPLY() del token V5
} as const;

const word256 = (value: bigint): string =>
  value.toString(16).padStart(64, "0");
const addressWord = (address: string): string =>
  address.replace(/^0x/, "").toLowerCase().padStart(64, "0");

/** Calldata de buyPackage(paquete, maxCostWei, referidor)
 *  del V5: el tope es la cotización exacta mostrada; si el
 *  precio se mueve por encima, el contrato revierte y no se
 *  cobra nada. Referidor inválido o propio = sin referido. */
export function buyPackageCalldata(
  pkg: GoldPackage,
  referrer = "",
): string {
  const index = contractPackageIndex(pkg);
  if (index < 0) throw new Error("bad_package");
  const ref = /^0x[0-9a-fA-F]{40}$/.test(referrer)
    ? referrer
    : "0x" + "0".repeat(40);
  return (
    V5_SELECTORS.buyPackage +
    word256(BigInt(index)) +
    word256(ethAmountWei(pkg)) +
    addressWord(ref)
  );
}

/** Calldata de approve(V5, cantidad) en el token GGOLD V5. */
export function approveCalldata(amountWei: bigint): string {
  return (
    GGOLD_SELECTORS.approve +
    addressWord(GOLD_PURCHASE_CONFIG.v5EconomyAddress) +
    word256(amountWei)
  );
}

/** Calldata de burnForItem/burnForUpgrade(cantidadWei) V5. */
export function burnCalldata(
  kind: "item" | "upgrade",
  amountWei: bigint,
): string {
  return (
    (kind === "item" ? V5_SELECTORS.burnForItem : V5_SELECTORS.burnForUpgrade) +
    word256(amountWei)
  );
}

/** Calldata de sellGold(cantidadWei, minEthOutWei): quema
 *  GGOLD V5 y paga ETH real del pool (comisión 1%). */
export function sellGoldCalldata(
  amountWei: bigint,
  minEthOutWei: bigint,
): string {
  return V5_SELECTORS.sellGold + word256(amountWei) + word256(minEthOutWei);
}

/** Calldata de claimMigration(cantidadWei): mintea solo
 *  hasta el derecho de migración registrado en cadena. */
export function claimMigrationCalldata(amountWei: bigint): string {
  return V5_SELECTORS.claimMigration + word256(amountWei);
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
