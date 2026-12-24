// Ghorzun — configuración del Banco de oro (v0.232: Banco
// ACTIVO, orden del usuario 2026-12-22 «Sí, despliega el
// contrato Banco», desplegado y verificado en cadena por el
// agente principal: GhorzunBank
// 0x05bc28b14225596a0B80205f1A9EcFd1926bB20A (tx
// 0xeac0653fd7f5e703ed253ff4b2f707c30582faf2062409e9ff2bcf64d2038cce,
// bloque 75137431, gas 5138006), spot 0,00509 verificado,
// reservas heredadas de la V7, token wallet legacy
// 0x034E33c0b7C9f453fF6ca4Bf3d0D30099b47e7dF, roles
// owner/tesorería/fundador/operator como la V7, snapshot cap
// 10.000 y ventana 90 días. Siembra inicial 0,01 ETH desde
// tesorería (tx
// 0x5f8f6a54bc90738c5c1cd10ba7fd1be73d4c47613f4e9bcdfdaeb567610892b4;
// la liquidez crece con cada compra: 60%). Migración
// registrada para 0x898116872cC7A0C093Bfaec82d9ddD3F0dE65A0a:
// 16 de oro en juego, wallet GGOLD 0 (tx
// 0xb7faf2adb35c4c5922b8a775ca2aa5bd3943144d83443acca4053c493d30b577,
// bloque 75137482). Un solo saldo en el contrato:
// Comprar/Vender/Historial, gastar, ganar y consumir contra
// ese saldo; la V7 queda legacy.
// Historial v0.221:
// V7 ACTIVO con token nuevo, órdenes del usuario 2026-12-22
// «ya hazlo con la v7» + «Token nuevo y V7 activo ya»,
// desplegado y verificado en cadena por el agente principal:
// token GGOLD nuevo 0x034E33c0b7C9f453fF6ca4Bf3d0D30099b47e7dF
// (tx 0x04a7b0388cab6fd6e1be9f867e697700d79281ea2018d1a03023f4e9a47b4c1f,
// bloque 75098390) + GhorzunGoldEconomyV7 ACTIVA
// 0x62DF74d3BcF0944C3F3e4fd99b618aBa2dB66F4E (tx
// 0x8cfc8287932ea2083fb522ae617da64120e6caca09aa88739e92fb1a8b957981,
// bloque 75098395), legacy = token anterior
// 0x41D6a14D05D0673734c64859335bD8095Bc0f5e3, setMinter tx
// 0x763529359ff073f9446a3733e35cbda7e68e587cd315e5a86581ee60113dd4ea
// bloque 75098399 con minter verificado = economía V7. Spot
// 0,00509 ETH/oro, comisión de retiro 3000 bps (30% a
// tesorería, 70% al jugador), reservas heredadas del V6
// (502,718 ETH virtuales / 98.691 oro). Migración registrada
// para 0x898116872cC7A0C093Bfaec82d9ddD3F0dE65A0a por sus
// 66,1 GGOLD actuales (tx
// 0xe87724e19fb0d10ee364768e3dfcdd7e66103b4b7ffac4cbeec6f20187de6124,
// bloque 75098424): reclamar exige entregar el legacy
// (approve del token anterior a la V7 + claimMigration; el
// contrato lo bloquea para siempre). La primera V7
// desplegada (0x143B…f45, bloque 75098043, proposeMinter
// bloque 75098047, timelock hasta 2026-12-29T12:11:18Z) y la
// economía V6 quedan legacy/abandonadas. Banco ABIERTO ya
// con V7: depositar, retirar, quemar, mint de Fundición e
// historial sobre token/economía nuevos.
// Historial v0.208: token
// GGOLD NUEVO 0x41D6a14D05D0673734c64859335bD8095Bc0f5e3
// (tx 0x2547766aca79a70dc14c36f1339a1dcaaf25e125333a54c3de7072ef813f7b70,
// bloque 74976398) + economía V6 ACTIVA
// 0x70899A514ecCcc6F6a735c079a53F69C524E4988 (tx
// 0xc572d9949b4271e9452f1b9af538d43dd87975603a98f99d66d4cc9edaed617d,
// bloque 74976424, sembrada con 2 ETH de liquidez real),
// setMinter tx
// 0x59dbe6d66e2d8297a9e4ad635c3d4937dc3c76c10a6617435cb364ae2bb7b9c3
// bloque 74976448 con minter verificado = economía V6: Banco
// ABIERTO ya (depositar y retirar, retirar cobra 30% a
// tesorería y el jugador recibe el 70%). Orden del usuario
// 2026-12-22 «Activa de una vez» + «Token nuevo con migración
// inmediata»: migración registrada para
// 0x898116872cC7A0C093Bfaec82d9ddD3F0dE65A0a por sus 319,1
// GGOLD exactos del token anterior (tx
// 0x9df8179946d6972976621e2f782229dcf9a5995b5a20b3ea009607b96ef43b19,
// bloque 74976457), reclamable en el Banco sobre el token
// nuevo. La economía V6 anterior sobre el token viejo
// (0x16BF…ddBA) queda abandonada; el token viejo y su
// liquidez de 3,636 ETH quedan como legacy pausado. Quemar,
// historial y migración van sobre el token/economía nuevos.
// Historial: v0.184: el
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
  /** Cotización USDC exacta de BankV4 (6 decimales), solo
   *  cuando BankV4 está activo; null si el feed no responde. */
  usdc?: number;
  priceUsdc?: string;
  liquidityUsdc?: string;
  treasuryUsdc?: string;
  founderUsdc?: string;
  ethUsdPrice?: string;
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
  /** Token GGOLD NUEVO + economía V6 ACTIVA (v0.208,
   *  2026-12-22, orden del usuario «Activa de una vez» +
   *  «Token nuevo con migración inmediata», desplegado y
   *  verificado en cadena por el agente principal): token
   *  0x41D6a14D05D0673734c64859335bD8095Bc0f5e3 (tx
   *  0x2547766aca79a70dc14c36f1339a1dcaaf25e125333a54c3de7072ef813f7b70,
   *  bloque 74976398) y GhorzunGoldEconomyV6
   *  0x70899A514ecCcc6F6a735c079a53F69C524E4988 (tx
   *  0xc572d9949b4271e9452f1b9af538d43dd87975603a98f99d66d4cc9edaed617d,
   *  bloque 74976424), sembrada con 2 ETH de liquidez real.
   *  setMinter tx
   *  0x59dbe6d66e2d8297a9e4ad635c3d4937dc3c76c10a6617435cb364ae2bb7b9c3
   *  bloque 74976448, minter verificado = economía V6: el
   *  Banco está ABIERTO ya, sin esperar el timelock del token
   *  viejo. Spot 0,00511 ETH/oro, comisión de retiro 3000
   *  bps (30% a tesorería, 70% al jugador), 3 paquetes.
   *  Migración registrada para la wallet del jugador
   *  0x898116872cC7A0C093Bfaec82d9ddD3F0dE65A0a por sus 319,1
   *  GGOLD exactos del token anterior (tx
   *  0x9df8179946d6972976621e2f782229dcf9a5995b5a20b3ea009607b96ef43b19,
   *  bloque 74976457): el Banco le muestra reclamar su
   *  migración de 319,1 en el token nuevo. La economía V6
   *  anterior sobre el token viejo (0x16BF…ddBA, v0.207)
   *  queda ABANDONADA; el token viejo y su liquidez de 3,636
   *  ETH quedan como legacy pausado (compras V5 pausadas en
   *  cadena, setPaused(true) tx
   *  0xf3c956d0f9826b97cef586f188dc8350060d7a13505f4b90ece06f5043476b93,
   *  bloque 74974781). Depositar, retirar, quemar, historial
   *  y migración van sobre el token/economía nuevos. */
  v6Deployed: true,
  v6TokenAddress: "0x41D6a14D05D0673734c64859335bD8095Bc0f5e3" as string,
  v6TokenDeployTx: "0x2547766aca79a70dc14c36f1339a1dcaaf25e125333a54c3de7072ef813f7b70" as string,
  v6TokenDeployBlock: 74976398,
  v6EconomyAddress: "0x70899A514ecCcc6F6a735c079a53F69C524E4988" as string,
  v6EconomyDeployTx: "0xc572d9949b4271e9452f1b9af538d43dd87975603a98f99d66d4cc9edaed617d" as string,
  v6EconomyDeployBlock: 74976424,
  v6SeededLiquidityEth: 2,
  v6SetMinterTx: "0x59dbe6d66e2d8297a9e4ad635c3d4937dc3c76c10a6617435cb364ae2bb7b9c3" as string,
  v6SetMinterBlock: 74976448,
  v6MinterActivated: true,
  v6MigrationWallet: "0x898116872cc7a0c093bfaec82d9ddd3f0de65a0a" as string,
  v6MigrationGold: 319.1,
  v6MigrationRegisterTx: "0x9df8179946d6972976621e2f782229dcf9a5995b5a20b3ea009607b96ef43b19" as string,
  v6MigrationRegisterBlock: 74976457,
  /** Economía V6 anterior (v0.207) sobre el token viejo:
   *  ABANDONADA en la v0.208, no se usa para nada. */
  v6AbandonedEconomyAddress: "0x16BF5b058D7AeaE9D0DC2Dc8ED5e2B626D65ddBA" as string,
  v6AbandonedEconomyDeployTx: "0x178f187630914cc3eebd83a87eb7e725b93e6bdd28edeae131dce9c6ba98c142" as string,
  v6AbandonedEconomyDeployBlock: 74974774,
  v6AbandonedEconomyDeployGas: 4290266,
  v6AbandonedProposeMinterTx: "0x2cef0de9724ac40c0064ba2aa64b400805da571b1b229200bac71c8e432cab58" as string,
  v6AbandonedProposeMinterBlock: 74974777,
  v6AbandonedMinterTimelockEndsAt: "2026-12-29T05:20:24Z" as string,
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
  /** V7 ACTIVO con token nuevo (v0.221, 2026-12-22, órdenes
   *  del usuario «ya hazlo con la v7» + «Token nuevo y V7
   *  activo ya», desplegado y verificado en cadena): token
   *  GGOLD nuevo + GhorzunGoldEconomyV7 con legacy = token
   *  anterior, setMinter verificado. Banco abierto ya con
   *  V7; reclamar la migración exige entregar el legacy
   *  (approve + claimMigration). La primera V7 desplegada
   *  (0x143B…f45) y la economía V6 quedan abandonadas. */
  v7Deployed: true,
  v7Active: false,
  v7TokenAddress: "0x034E33c0b7C9f453fF6ca4Bf3d0D30099b47e7dF" as string,
  v7TokenDeployTx: "0x04a7b0388cab6fd6e1be9f867e697700d79281ea2018d1a03023f4e9a47b4c1f" as string,
  v7TokenDeployBlock: 75098390,
  v7EconomyAddress: "0x62DF74d3BcF0944C3F3e4fd99b618aBa2dB66F4E" as string,
  v7EconomyDeployTx: "0x8cfc8287932ea2083fb522ae617da64120e6caca09aa88739e92fb1a8b957981" as string,
  v7EconomyDeployBlock: 75098395,
  v7LegacyTokenAddress: "0x41D6a14D05D0673734c64859335bD8095Bc0f5e3" as string,
  v7SetMinterTx: "0x763529359ff073f9446a3733e35cbda7e68e587cd315e5a86581ee60113dd4ea" as string,
  v7SetMinterBlock: 75098399,
  v7MinterActivated: true,
  v7MigrationWallet: "0x898116872cc7a0c093bfaec82d9ddd3f0de65a0a" as string,
  v7MigrationGold: 66.1,
  v7MigrationRegisterTx: "0xe87724e19fb0d10ee364768e3dfcdd7e66103b4b7ffac4cbeec6f20187de6124" as string,
  v7MigrationRegisterBlock: 75098424,
  v7PricingReserveEth: 502.718,
  v7PricingReserveGold: 98_691,
  v7SpotPriceEthPerGold: 0.00509,
  v7WithdrawFeeBps: 3_000,
  v7SellDailyCapGlobalGold: 240,
  /** Snapshot de migración verificado en cadena: cap total
   *  10.000 oro, ventana de 90 días (deadline
   *  2027-03-22T12:12:27Z). */
  v7MigrationSnapshotCapGold: 10_000,
  v7MigrationWindowDays: 90,
  v7MigrationDeadline: "2027-03-22T12:12:27Z" as string,
  v7OwnerWallet: "0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77" as string,
  v7TreasuryWallet: "0x07084Fdd2C98C5EE8acB436A7f2e15442283310a" as string,
  v7FounderWallet: "0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924" as string,
  v7OperatorWallet: "0x0e9BE1FF04437c9E4413453c9B3658c0aD8176Cb" as string,
  v7PackageCount: 3,
  /** Primera V7 desplegada el mismo día (confirmación «Sí,
   *  despliega el contrato V7»): ABANDONADA al activar de una
   *  vez con token nuevo, no se usa para nada. */
  v7AbandonedEconomyAddress: "0x143B20b02b410bEc9a37AdbbC1eFBCFD8D9a5f45" as string,
  v7AbandonedEconomyDeployTx: "0x62a8a01953eb1717bb0a86a9185e61e96532f24804e7cc22c0448de52671ca46" as string,
  v7AbandonedEconomyDeployBlock: 75098043,
  v7AbandonedEconomyDeployGas: 4650160,
  v7AbandonedSeededLiquidityEth: 1,
  v7AbandonedProposeMinterTx: "0x8aa43ae699e9a41e0cb851e9e7b51a490bbe7ae850f53ca3e38a3c3d05fcd6b3" as string,
  v7AbandonedProposeMinterBlock: 75098047,
  v7AbandonedMinterTimelockEndsAt: "2026-12-29T12:11:18Z" as string,
  /** Banco ABIERTO (v0.221 con V7; v0.208 con V6):
   *  depositar y retirar abiertos ya sobre el token nuevo;
   *  retirar cobra 30% a tesorería con desglose visible
   *  antes de confirmar. */
  bankDepositPausedUntilV6: false,
  bankWithdrawPausedUntilV6: false,
  /** Contrato Banco GhorzunBank ACTIVO (v0.232, orden del
   *  usuario 2026-12-22 «Sí, despliega el contrato Banco»):
   *  desplegado y verificado en cadena por el agente
   *  principal. Un solo saldo de oro custodiado por el
   *  contrato: Comprar (paquetes 20/110/240, curva flotante,
   *  reparto 60/30/10) acredita al saldo, Vender paga ETH
   *  menos 30% a tesorería (topes 240/día jugador y global,
   *  bruto capado a la parte proporcional), Gastar (tienda
   *  hasta 5 ítems/firma, mejoras/nivel 5, premium) debita y
   *  quema, Ganar (Fundición desde 1, 12/240; misiones/
   *  enemigos 15/500) acredita al mismo saldo vendible,
   *  consumo (upkeep/robo) debita el operator con topes,
   *  Historial 10/página desde eventos y migración sin doble
   *  gasto (oro en juego registrado una vez + GGOLD en
   *  wallet entregado y bloqueado). La V7 queda legacy:
   *  compras/logs V7 solo anteriores al bloque del Banco. */
  bankDeployed: true,
  bankActive: true,
  bankAddress: "0x05bc28b14225596a0B80205f1A9EcFd1926bB20A" as string,
  bankDeployTx: "0xeac0653fd7f5e703ed253ff4b2f707c30582faf2062409e9ff2bcf64d2038cce" as string,
  bankDeployBlock: 75137431,
  bankDeployGas: 5138006,
  bankSeededLiquidityEth: 0.01,
  bankSeedTx: "0x5f8f6a54bc90738c5c1cd10ba7fd1be73d4c47613f4e9bcdfdaeb567610892b4" as string,
  bankSpotPriceEthPerGold: 0.00509,
  bankPricingReserveEth: 502.718,
  bankPricingReserveGold: 98_691,
  bankMigrationWallet: "0x898116872cc7a0c093bfaec82d9ddd3f0de65a0a" as string,
  bankMigrationGold: 16,
  bankMigrationRegisterTx: "0xb7faf2adb35c4c5922b8a775ca2aa5bd3943144d83443acca4053c493d30b577" as string,
  bankMigrationRegisterBlock: 75137482,
  bankMigrationSnapshotCapGold: 10_000,
  bankMigrationWindowDays: 90,
  bankOwnerWallet: "0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77" as string,
  bankTreasuryWallet: "0x07084Fdd2C98C5EE8acB436A7f2e15442283310a" as string,
  bankFounderWallet: "0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924" as string,
  bankOperatorWallet: "0x0e9BE1FF04437c9E4413453c9B3658c0aD8176Cb" as string,
  /** GGOLD en wallet que se entrega y bloquea al migrar al
   *  Banco (el token de la V7 legacy). */
  bankWalletGoldTokenAddress: "0x034E33c0b7C9f453fF6ca4Bf3d0D30099b47e7dF" as string,
  /** BankV4 ETH+USDC (v0.360): desplegado y pausado por el
   *  agente principal el 2026-12-23
   *  (0xA59Cb647632F8d16fF94903cd7e69Ba761b7a19D, tx
   *  0xea2cdda47e9e1e899a7276f51c991372407cf32f132f3445030235b8d8f6ae0a),
   *  pero NUNCA activado: el usuario ordenó token nuevo y
   *  BankV5 lo sustituye. BankV4 queda legacy pausado. */
  bankV4Deployed: true,
  bankV4Active: false,
  bankV4Address: "0xA59Cb647632F8d16fF94903cd7e69Ba761b7a19D" as string,
  bankV4DeployBlock: 0,
  /** Token nuevo Ghorzun Gold (GGOLD) + BankV5 (v0.394,
   *  orden del usuario 2026-12-23 «desplega todo nuevo» /
   *  «Sí, despliega todo y activa»): desplegados por el
   *  agente principal (GGOLD
   *  0x21159C5B08DF4de4d3dB8A456551aF8753BBfFeb, BankV5
   *  0xb8F2d5DE48303acab1fCF5a540cf05B25Eb30C7D, pausado y
   *  con minter fijado al desplegar; el principal siembra
   *  el pool USDC, registra la migración y despausa).
   *  REDESPLEGADO en v0.396 con la reserva correcta (la
   *  primera BankV5 llevaba pricingReserveUsd en escala 6
   *  decimales y el precio salía 0, v0.395): GGOLD nuevo
   *  0xA6F8Be53b30D83fFf263be9782e9de22Cf7a1300 (bloque
   *  75618883) y BankV5 nuevo
   *  0x476fFB664780549412f525806568C9f3365EA43F (bloque
   *  75618894), spot 5000 (0,005 USDC/oro), pool USDC
   *  sembrado con 10.000 USDC y despausado; verificado en
   *  cadena. Cliente y api/gold.js apuntan a estas
   *  direcciones. REDESPLEGADO otra vez en v0.442 con los 5
   *  paquetes sin timelock (20/110/240/500/1.200, descuentos
   *  0/476/909/1304/1667 bps, gestionables por el owner al
   *  momento): GGOLD nuevo
   *  0xa355BF5488C1a671896E5E1903362f6C10b81A29 (bloque
   *  75681555) y Banco nuevo
   *  0x14062907aAa16a3090aBb8c3701a89A0081ABbB1 (bloque
   *  75681565), spot 5000 (0,005 USDC/oro), pool 10.000
   *  USDC y despausado; verificado en cadena
   *  (spotPriceUsdc=5000, paused=false, packageCount=5).
   *  Cliente y api/gold.js apuntan a estas direcciones; el
   *  Banco de v0.396 queda legacy. El
   *  botón de migrar/reclamar oro lee y firma contra este
   *  BankV5 (activeGoldContract), nunca contra BankV4. El
   *  token lleva nombre, símbolo y logo
   *  (logoURI/contractURI en cadena); BankV5 es su minter y
   *  respalda 1:1 el saldo del Banco (mint al acreditar,
   *  burn al debitar). Precio base 0,005 USDC/oro con curva
   *  flotante denominada en USDC; ETH se convierte con el
   *  feed ETH/USD. Liquidez separada: pool ETH y pool USDC,
   *  cada venta cobra de su pool. Activar exige desplegar
   *  token + BankV5, setMinter, sembrar liquidez ETH y USDC,
   *  registrar la migración de saldos (timelock 2 días) y
   *  pegar aquí direcciones/bloque + bankV5Active=true (y lo
   *  mismo en api/gold.js). Hasta entonces manda el Banco
   *  actual y la UI muestra el token como próximo. */
  bankV5Deployed: true,
  bankV5Active: true,
  /** Banco V6 con operador (v0.505, orden del usuario
   *  «activalo de una vez»): GGOLD NUEVO + BankV6 fresco en
   *  un solo despliegue, sin esperar timelocks: el minter
   *  del token nuevo se fija a BankV6 en el mismo broadcast
   *  (primera fijación) y el snapshot de saldos de BankV5
   *  se registra en el constructor. Economía completa en
   *  BankV6 y 1 solo clic activo desde la primera tx; el
   *  BankV6 anterior (0x8d0150e668E6e9F2722BdF9859287C4AB72D4186,
   *  bloque 75982311, v0.495, con el minter en timelock de
   *  7 días) y BankV5 quedan legacy pausados, y las
   *  autorizaciones firmadas en el anterior no valen: cada
   *  jugador autoriza otra vez en el nuevo.
   *  DESPLEGADO (2026-12-24, principal): GGOLD nuevo
   *  0xf5D5Dd85Bfa2BEEad84Fa0b120fc14E179721bFb (bloque
   *  75990902) y BankV6 fresco
   *  0x9fE936e5b75680680EDbbd66FA38B36AEC4390A2 (bloque
   *  75990927), minter = BankV6, spot 5000, pool sembrado
   *  con 10.000 USDC, despausado y migración de 5708,5 de
   *  oro registrada. La economía pasa entera a BankV6 y
   *  1 solo clic queda activo desde la primera tx. */
  bankV6Deployed: true,
  bankV6Active: true,
  bankV6Address: "0x9fE936e5b75680680EDbbd66FA38B36AEC4390A2" as string,
  bankV6DeployBlock: 75990927,
  bankV6MinterPending: false,
  /** Banco V7 tope diario 10.000 (v0.519, orden del usuario
   *  «Sí, tope diario 10k»): BankV6 con tope diario de gasto
   *  10.000/día (antes 2.000, dejaba gastos diferidos sin
   *  txid) y tope de 1 solo clic elegible en el contrato
   *  (1.000, 2.000, 5.000 o 10.000). GGOLD nuevo + migración
   *  de saldos de BankV6 en el constructor, como v0.505.
   *  DESPLEGADO (2026-12-24, principal): GGOLD nuevo
   *  0x7e78cca04e792F537B30eCFA5BA610Bb46546355 (bloque
   *  76029447) y BankV7
   *  0xD074446874146ab88d76C69d7F1132600Fb1ea8e (bloque
   *  76029473), minter = BankV7, spot 5000, pool sembrado
   *  con 10.000 USDC, despausado y migración de 7308,5 de
   *  oro registrada. La economía pasa entera a BankV7;
   *  BankV6 queda legacy para el historial. */
  bankV7Deployed: true,
  bankV7Active: true,
  bankV7Address: "0xD074446874146ab88d76C69d7F1132600Fb1ea8e" as string,
  bankV7DeployBlock: 76029473,
  bankV5Address: "0x14062907aAa16a3090aBb8c3701a89A0081ABbB1" as string,
  bankV5DeployBlock: 75681565,
  ggoldTokenDeployed: true,
  ggoldTokenAddress: "0x7e78cca04e792F537B30eCFA5BA610Bb46546355" as string,
  ggoldTokenDeployBlock: 76029447,
  ggoldTokenName: "Ghorzun Gold",
  ggoldTokenSymbol: "GGOLD",
  ggoldTokenDecimals: 18,
  ggoldLogoUrl: "https://orc-shelter.vercel.app/token/ggold-logo.png",
  ggoldMetadataUrl: "https://orc-shelter.vercel.app/token/ggold.json",
  /** Precio base/inicial del oro en BankV5: 0,005 USDC por
   *  oro; se mueve con la curva (no es fijo). */
  goldBasePriceUsdc: 0.005,
  bankV5PricingReserveUsd: 500,
  bankV5PricingReserveGold: 100_000,
  /** USDC oficial de Circle en Base Sepolia (6 decimales) y
   *  feed Chainlink ETH/USD de Base Sepolia (8 decimales). */
  usdcAddress: "0x036CbD53842c5426634e7929541eC2318f3dCF7e" as string,
  usdcDecimals: 6,
  ethUsdFeedAddress: "0x4aDC67696bA383F43DD60A9e78F2C97Fbbfc7cb1" as string,
  usdcFaucetUrl: "https://faucet.circle.com",
  /** Compras solo en USDC por ahora (v0.384, orden del
   *  usuario «por ahora solo deja compras en USDC»): la
   *  compra en ETH queda desactivada en la tienda hasta
   *  nuevo aviso. La venta no se toca. */
  purchasesUsdcOnly: true,
  bankSellDailyCapGold: 240,
  bankSellDailyCapGlobalGold: 240,
  bankSmelteryClaimMinGold: 1,
  bankSmelteryDailyCapGold: 12,
  bankSmelteryDailyCapGlobalGold: 240,
  bankEarnedDailyCapGold: 15,
  bankEarnedDailyCapGlobalGold: 500,
  bankMaxItemsPerSpend: 5,
  withdrawFeeBps: 3_000,
  withdrawPlayerPct: 70,
  /** Wallet del fundador (10% de cada paquete en el prototipo,
   *  configurable por el dueño en el contrato). */
  founderWallet: "0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924",
  /** Faucet de ETH Base Sepolia: sin saldo para el paquete o
   *  para el gas no se cobra nada y se enlaza aquí. */
  ethFaucetUrl: "https://www.alchemy.com/faucets/base-sepolia",
  /** Paquetes (v0.440, orden del usuario): 2 paquetes más
   *  (500 y 1.200) y bonus reducido a la mitad en los de
   *  siempre: 110 pasa de +10% a +5%, 240 de +20% a +10%;
   *  los nuevos llevan +15% y +20%. Precio base 0,005/oro.
   *  La tienda lee los paquetes del contrato Banco. Desde
   *  v0.441 el Banco redesplegado nace con los 5 paquetes en
   *  el constructor (descuentos 0/476/909/1304/1667 bps) y
   *  el owner puede agregar/cambiar/eliminar paquetes al
   *  momento, sin timelock (addPackage/setPackage/
   *  removePackage); la cadena manda y este es el catálogo
   *  local de respaldo. Sin limitación diaria. */
  packages: [
    { id: "oro_20", gold: 20, eth: 0.1, bonusPct: 0 },
    { id: "oro_110", gold: 110, eth: 0.524, bonusPct: 5 },
    { id: "oro_240", gold: 240, eth: 1.091, bonusPct: 10 },
    { id: "oro_500", gold: 500, eth: 2.174, bonusPct: 15 },
    { id: "oro_1200", gold: 1200, eth: 5.0, bonusPct: 20 },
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
  // v0.460 (run-7 #80): hash artesanal de un RPC comprometido
  // no se convierte en enlace a destino del atacante.
  return /^0x[0-9a-fA-F]{64}$/.test(txHash)
    ? `${GOLD_PURCHASE_CONFIG.explorerUrl}/tx/${txHash}`
    : GOLD_PURCHASE_CONFIG.explorerUrl;
}

/** Contrato activo: el Banco GhorzunBank (v0.232), un solo
 *  saldo en cadena. La V7, la V6 y el V5 son legacy. */
export function activeGoldContract(): string {
  // v0.519: BankV7 desplegado (tope diario 10.000) manda;
  // BankV6 (v0.505) queda legacy para el historial.
  if (bankV7Active()) return GOLD_PURCHASE_CONFIG.bankV7Address;
  if (bankV6EconomyActive()) return GOLD_PURCHASE_CONFIG.bankV6Address;
  if (bankV5Active()) return GOLD_PURCHASE_CONFIG.bankV5Address;
  return GOLD_PURCHASE_CONFIG.bankV4Active &&
      GOLD_PURCHASE_CONFIG.bankV4Address
    ? GOLD_PURCHASE_CONFIG.bankV4Address
    : GOLD_PURCHASE_CONFIG.bankAddress;
}

export function bankV4Active(): boolean {
  return GOLD_PURCHASE_CONFIG.bankV4Active &&
    /^0x[0-9a-fA-F]{40}$/.test(GOLD_PURCHASE_CONFIG.bankV4Address);
}

/** BankV5 activo solo con dirección real pegada tras el
 *  despliegue firmado por el principal y la migración
 *  registrada; sin dirección nunca se cobra contra él. */
export function bankV5Active(): boolean {
  // BankV7/BankV6 son superconjunto de BankV5 (v0.494): con
  // V7 o V6 activo todas las rutas V5 (compra/venta USDC,
  // spot, pools) valen contra activeGoldContract().
  if (bankV7Active() || bankV6Active()) return true;
  return GOLD_PURCHASE_CONFIG.bankV5Active &&
    /^0x[0-9a-fA-F]{40}$/.test(GOLD_PURCHASE_CONFIG.bankV5Address) &&
    /^0x[0-9a-fA-F]{40}$/.test(GOLD_PURCHASE_CONFIG.ggoldTokenAddress);
}

/** BankV6 activo solo con dirección real pegada tras el
 *  despliegue firmado por el principal y la migración
 *  registrada; sin dirección nunca se cobra contra él. */
export function bankV6Active(): boolean {
  return GOLD_PURCHASE_CONFIG.bankV6Active &&
    /^0x[0-9a-fA-F]{40}$/.test(GOLD_PURCHASE_CONFIG.bankV6Address) &&
    /^0x[0-9a-fA-F]{40}$/.test(GOLD_PURCHASE_CONFIG.ggoldTokenAddress);
}

/** BankV6 manda en la economía cuando su dirección está
 *  pegada tras el despliegue fresco (v0.505): es minter
 *  del GGOLD nuevo desde la primera tx, sin timelock. */
export function bankV6EconomyActive(): boolean {
  return bankV6Active() && !GOLD_PURCHASE_CONFIG.bankV6MinterPending;
}

export function bankV6MinterPending(): boolean {
  return bankV6Active() && GOLD_PURCHASE_CONFIG.bankV6MinterPending;
}

/** BankV7 activo solo con dirección real pegada tras el
 *  despliegue firmado por el principal y la migración
 *  registrada; sin dirección nunca se cobra contra él. */
export function bankV7Active(): boolean {
  return GOLD_PURCHASE_CONFIG.bankV7Active &&
    /^0x[0-9a-fA-F]{40}$/.test(GOLD_PURCHASE_CONFIG.bankV7Address) &&
    /^0x[0-9a-fA-F]{40}$/.test(GOLD_PURCHASE_CONFIG.ggoldTokenAddress);
}

/** Banco con operador (1 solo clic): BankV7 si está activo,
 *  si no BankV6. La autorización setSpendAllowance vive ahí. */
export function operatorBankActive(): boolean {
  return bankV7Active() || bankV6Active();
}

export function operatorBankAddress(): string {
  return bankV7Active()
    ? GOLD_PURCHASE_CONFIG.bankV7Address
    : GOLD_PURCHASE_CONFIG.bankV6Address;
}

/** Tope diario de gasto del Banco activo (oro/día): BankV7
 *  10.000 (v0.519), BankV6 y anteriores 2.000. */
export function spendDailyCapGold(): number {
  return bankV7Active() ? 10_000 : 2_000;
}

/** Topes elegibles de 1 solo clic (v0.519, orden del
 *  usuario): al activar se elige entre 1.000, 2.000, 5.000
 *  y 10.000; BankV7 solo acepta esos importes onchain
 *  (BankV6 acepta cualquiera, la UI ofrece los mismos). */
export const ONE_CLICK_CAP_OPTIONS = [1_000, 2_000, 5_000, 10_000] as const;

/** Tope preseleccionado al activar 1 solo clic: el tope
 *  diario del Banco activo (10.000 con BankV7, 2.000 antes). */
export function defaultOneClickCapGold(): number {
  return spendDailyCapGold();
}

/** Banco con USDC (BankV7, BankV6, BankV5 o BankV4):
 *  compra/venta USDC y buyPackage con minGoldOut solo
 *  existen ahí. */
export function bankUsdcActive(): boolean {
  return bankV7Active() || bankV6Active() || bankV5Active() ||
    bankV4Active();
}

/** Compras solo en USDC (v0.384): con la flag activa ninguna
 *  ruta de la tienda puede comprar en ETH. */
export function purchasesUsdcOnly(): boolean {
  return GOLD_PURCHASE_CONFIG.purchasesUsdcOnly;
}

/** GGOLD en wallet (token de la V7 legacy): se entrega y
 *  bloquea al migrarlo al Banco (v0.232). */
export function activeGoldToken(): string {
  return GOLD_PURCHASE_CONFIG.v7TokenAddress;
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

// ------------------------------------------------------------ V6
// Selectores de la economía V6 activa (v0.208): mismos que el
// V5 salvo quoteSellDetailed (bruto/comisión 30%/neto exactos
// de cadena) y WITHDRAW_FEE_BPS. Verificados contra el
// artefacto compilado (methodIdentifiers).
export const V6_SELECTORS = {
  ...V5_SELECTORS,
  quoteSellDetailed: "0xf9c1a14e", // quoteSellDetailed(uint256)
  withdrawFeeBps: "0x4082fa9b", // WITHDRAW_FEE_BPS()
} as const;

// ------------------------------------------------------------ V7
// Selectores de la economía V7 activa (v0.221): misma
// interfaz que la V6 (eventos idénticos) más legacyLocked /
// totalLegacyLocked / migrationDeadline /
// migrationSnapshotCap del reclamo entregando el legacy.
export const V7_SELECTORS = {
  ...V6_SELECTORS,
  legacyLocked: "0x4f0139c8", // legacyLocked(address)
  totalLegacyLocked: "0x75438575", // totalLegacyLocked()
  migrationDeadline: "0x83924de0", // migrationDeadline()
  migrationSnapshotCap: "0x4a08c73f", // migrationSnapshotCap()
  reduceMigrationEntitlement: "0x75c28f60", // reduceMigrationEntitlement(address,uint256)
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
 *  del V7 activo: el tope es la cotización exacta mostrada; si el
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
  if (bankUsdcActive()) {
    return (
      BANK_V4_SELECTORS.buyPackage +
      word256(BigInt(index)) +
      word256(ethAmountWei(pkg)) +
      addressWord(ref) +
      word256(goldToWei(pkg.gold))
    );
  }
  return (
    V7_SELECTORS.buyPackage +
    word256(BigInt(index)) +
    word256(ethAmountWei(pkg)) +
    addressWord(ref)
  );
}

/** Calldata de approve(V7, cantidad) en el token GGOLD nuevo. */
export function approveCalldata(amountWei: bigint): string {
  return (
    GGOLD_SELECTORS.approve +
    addressWord(activeGoldContract()) +
    word256(amountWei)
  );
}

/** Calldata de burnForItem/burnForUpgrade(cantidadWei) V7. */
export function burnCalldata(
  kind: "item" | "upgrade",
  amountWei: bigint,
): string {
  return (
    (kind === "item" ? V7_SELECTORS.burnForItem : V7_SELECTORS.burnForUpgrade) +
    word256(amountWei)
  );
}

/** Calldata de sellGold(cantidadWei, minNetOutWei): quema
 *  GGOLD nuevo y paga ETH real del pool cobrando el 30% a
 *  tesorería; el jugador recibe el 70% neto. */
export function sellGoldCalldata(
  amountWei: bigint,
  minEthOutWei: bigint,
): string {
  return V7_SELECTORS.sellGold + word256(amountWei) + word256(minEthOutWei);
}

/** Calldata de claimMigration(cantidadWei) V7: mintea solo
 *  hasta el derecho registrado y EXIGE entregar el legacy
 *  equivalente (approve previo del token anterior a la V7;
 *  el contrato hace transferFrom y lo bloquea). */
export function claimMigrationCalldata(amountWei: bigint): string {
  return V7_SELECTORS.claimMigration + word256(amountWei);
}

/** Calldata de approve(V7, cantidad) en el token legacy
 *  (anterior): paso previo a claimMigration. */
export function approveLegacyCalldata(amountWei: bigint): string {
  return (
    GGOLD_SELECTORS.approve +
    addressWord(activeGoldContract()) +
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

// ------------------------------------------------------------ Banco
// Selectores de GhorzunBank ACTIVO (v0.232, keccak256 de la
// firma, verificados con cast sig contra el contrato
// compilado y desplegado en el bloque 75137431).
// Comprar/Vender reutilizan las firmas de la V7 a propósito
// (mismos eventos para el Historial); gastar/ganar/consumo/
// migración son nuevos.
export const BANK_SELECTORS = {
  buyPackage: "0x8734af1a", // buyPackage(uint8,uint256,address)
  sellGold: "0xbde7f64f", // sellGold(uint256,uint256)
  spendGold: "0x90bcfb57", // spendGold(uint256,uint8,uint8,bytes32)
  creditSmeltery: "0xe503b46d", // creditSmeltery(address,uint256,uint256,bytes32)
  creditEarned: "0xf53ad1f1", // creditEarned(address,uint256,bytes32)
  debitConsumption: "0x33f31cea", // debitConsumption(address,uint256,uint8,bytes32)
  claimMigration: "0x9e949af5", // claimMigration()
  migrateWalletGold: "0x1609af06", // migrateWalletGold(uint256)
  goldBalanceOf: "0x864ca300", // goldBalanceOf(address)
  totalGoldSupply: "0x4d7559a8", // totalGoldSupply()
  quotePackage: "0xb4325c33", // quotePackage(uint8)
  quoteSellDetailed: "0xf9c1a14e", // quoteSellDetailed(uint256)
  migrationEntitlement: "0x7a1ff9e7", // migrationEntitlement(address)
  migrationClaimed: "0x809c06ce", // migrationClaimed(address)
  migrationRemaining: "0xd59d3d75", // migrationRemaining(address)
  migrationDeadline: "0x83924de0", // migrationDeadline()
  walletGoldLocked: "0x05f15f06", // walletGoldLocked(address)
  packageCount: "0xee0ebe0c", // packageCount()
  packages: "0xc216212a", // packages(uint256)
  spotPriceWei: "0x6de1311d",
  pricingReserveEth: "0xe3bf9017",
  pricingReserveGold: "0x4b8dbfe5",
  coverageBps: "0x48ebfe9c",
  liquidityAccumulatedEth: "0x9f11c4d7",
  totalGoldBought: "0x10979986",
  totalGoldSold: "0xe049b0e0",
  totalGoldSpent: "0xc3059841",
  totalGoldConsumed: "0x16111462",
  totalSmelteryCredited: "0xa1dd36d7",
  totalEarnedCredited: "0xeb97d623",
  totalMigrationClaimed: "0x7b483be3",
  totalWalletGoldMigrated: "0x1601998b",
  liquidityBps: "0xc9f62af2",
  treasuryBps: "0x4dc10ea1",
  founderBps: "0xfc1037f1",
} as const;

/** Selectores BankV4/BankV5: compra ETH con minGoldOut y
 *  compra/venta/cotización USDC (mismas firmas en ambos). */
export const BANK_V4_SELECTORS = {
  buyPackage: "0xc9818779", // buyPackage(uint8,uint256,address,uint256)
  buyPackageUsdc: "0x6b96b419", // buyPackageUsdc(uint8,uint256,address,uint256)
  quotePackageUsdc: "0xac68148d", // quotePackageUsdc(uint8)
  quoteSellDetailedUsdc: "0x2ce7365b", // quoteSellDetailedUsdc(uint256)
  sellGoldUsdc: "0x738fcc99", // sellGoldUsdc(uint256,uint256)
  availableLiquidityUsdc: "0x00258c56",
  ethUsdPrice: "0x9478ab8c",
  pendingUsdc: "0x5def5f5e", // pendingUsdc(address)
  withdrawPendingUsdc: "0x91683343",
} as const;

/** Selectores BankV5 (v0.370): token GGOLD nuevo, spot en
 *  USDC y pools de liquidez separados ETH/USDC. */
/** Selectores BankV6 (v0.494, 1 solo clic): autorización
 *  onchain del jugador y gasto firmado por el operador. */
export const BANK_V6_SELECTORS = {
  setSpendAllowance: "0x852f3a19", // setSpendAllowance(uint256)
  spendGoldFor: "0x61154604", // spendGoldFor(address,uint256,uint8,uint8,bytes32)
  spendAllowance: "0x026cbaf2", // spendAllowance(address)
} as const;

export const BANK_V5_SELECTORS = {
  goldToken: "0x94002b57", // goldToken()
  spotPriceUsdc: "0xcf80c88e", // spotPriceUsdc()
  spotPriceUsd: "0xca9ae5f7", // spotPriceUsd()
  pricingReserveUsd: "0x2930dffc", // pricingReserveUsd()
  availableLiquidityWei: "0xb28797fd", // pool ETH
  availableLiquidityUsdc: "0x00258c56", // pool USDC
  liquidityAccumulatedUsdc: "0x8761c8d1",
  unclaimedMigration: "0xff1e94b5", // unclaimedMigration()
} as const;

export function usdcAmountUnits(pkg: GoldPackage): bigint {
  if (!pkg.priceUsdc) throw new Error("usdc_quote_unavailable");
  return BigInt(pkg.priceUsdc);
}

/** Calldata buyPackageUsdc(paquete, maxCostUsdc, referidor,
 *  minGoldOut) de BankV4. */
export function buyPackageUsdcCalldata(
  pkg: GoldPackage,
  referrer = "",
): string {
  const index = contractPackageIndex(pkg);
  if (index < 0) throw new Error("bad_package");
  const ref = /^0x[0-9a-fA-F]{40}$/.test(referrer)
    ? referrer
    : "0x" + "0".repeat(40);
  return (
    BANK_V4_SELECTORS.buyPackageUsdc +
    word256(BigInt(index)) +
    word256(usdcAmountUnits(pkg)) +
    addressWord(ref) +
    word256(goldToWei(pkg.gold))
  );
}

/** Calldata sellGoldUsdc(cantidadWei, minNetOutUsdc). */
export function sellGoldUsdcCalldata(
  amountWei: bigint,
  minNetOutUsdc: bigint,
): string {
  return BANK_V4_SELECTORS.sellGoldUsdc +
    word256(amountWei) + word256(minNetOutUsdc);
}

/** Calldata approve(BankV4, cantidad) en USDC. */
export function approveUsdcCalldata(amountUsdc: bigint): string {
  return GGOLD_SELECTORS.approve +
    addressWord(activeGoldContract()) + word256(amountUsdc);
}

/** Categorías de gasto del Banco (spendGold) y de consumo
 *  automático (debitConsumption del operator). */
export const BANK_SPEND_CATEGORY = {
  item: 0,
  upgrade: 1,
  premium: 2,
  upkeep: 3,
  steal: 4,
} as const;
export type BankSpendCategory =
  (typeof BANK_SPEND_CATEGORY)[keyof typeof BANK_SPEND_CATEGORY];

const bytes32Word = (refId: string): string => {
  const clean = refId.replace(/^0x/, "").toLowerCase();
  return /^[0-9a-f]{1,64}$/.test(clean)
    ? clean.padStart(64, "0")
    : "0".repeat(64);
};

/** Calldata de spendGold(cantidad, categoría, ítems, refId)
 *  del Banco: una firma debita el saldo único (tienda hasta
 *  5 ítems, mejoras/nivel 5 y premium) y el gasto quema. */
export function bankSpendCalldata(
  amountWei: bigint,
  category: BankSpendCategory,
  itemCount: number,
  refId: string,
): string {
  return (
    BANK_SELECTORS.spendGold +
    word256(amountWei) +
    word256(BigInt(category)) +
    word256(BigInt(itemCount)) +
    bytes32Word(refId)
  );
}

/** Calldata de claimMigration() del Banco: acredita el oro
 *  en juego registrado una sola vez al saldo único. */
export function bankClaimMigrationCalldata(): string {
  return BANK_SELECTORS.claimMigration;
}

/** Calldata de migrateWalletGold(cantidad) del Banco: exige
 *  approve previo del GGOLD en wallet al Banco; el token
 *  queda bloqueado y se acredita 1:1 sin doble gasto. */
export function bankMigrateWalletGoldCalldata(amountWei: bigint): string {
  return BANK_SELECTORS.migrateWalletGold + word256(amountWei);
}

/** Calldata de approve(Banco, cantidad) en el GGOLD en wallet
 *  (paso previo a migrateWalletGold al activarse). */
export function bankApproveWalletGoldCalldata(amountWei: bigint): string {
  return (
    GGOLD_SELECTORS.approve +
    addressWord(activeGoldContract()) +
    word256(amountWei)
  );
}

/** Calldata de setSpendAllowance(cantidad) de BankV6: el
 *  jugador firma UNA vez cuánto puede gastar el operador de
 *  su saldo (1 solo clic); 0 revoca la autorización. */
export function bankSetSpendAllowanceCalldata(
  amountWei: bigint,
): string {
  return BANK_V6_SELECTORS.setSpendAllowance + word256(amountWei);
}
