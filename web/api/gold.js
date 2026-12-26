// Ghorzun — backend del Banco de oro por ETH de Base Sepolia
// (función serverless de Vercel, v0.232).
//
// v0.232 (2026-12-22, orden del usuario «Sí, despliega el
// contrato Banco», desplegado y verificado en cadena por el
// agente principal): GhorzunBank ACTIVO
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
// 16 de oro en juego (wallet GGOLD 0), tx
// 0xb7faf2adb35c4c5922b8a775ca2aa5bd3943144d83443acca4053c493d30b577,
// bloque 75137482. bankActive=true: Comprar bank:<i> /
// Vender / Historial sobre el contrato, un solo saldo,
// gastar/ganar/consumir contra el saldo del Banco (operator
// creditSmeltery/creditEarned/debitConsumption idempotentes)
// y la V7 legacy (compras/logs solo anteriores al bloque
// del Banco).
//
// v0.221 (2026-12-22, órdenes del usuario «ya hazlo con la
// v7» + «Token nuevo y V7 activo ya», desplegado y
// verificado en cadena): token GGOLD nuevo
// 0x034E33c0b7C9f453fF6ca4Bf3d0D30099b47e7dF (tx
// 0x04a7b0388cab6fd6e1be9f867e697700d79281ea2018d1a03023f4e9a47b4c1f,
// bloque 75098390) + GhorzunGoldEconomyV7 ACTIVA
// 0x62DF74d3BcF0944C3F3e4fd99b618aBa2dB66F4E (tx
// 0x8cfc8287932ea2083fb522ae617da64120e6caca09aa88739e92fb1a8b957981,
// bloque 75098395), legacy = token anterior
// 0x41D6a14D05D0673734c64859335bD8095Bc0f5e3, setMinter tx
// 0x763529359ff073f9446a3733e35cbda7e68e587cd315e5a86581ee60113dd4ea
// bloque 75098399 con minter verificado = economía V7. Spot
// 0,00509, comisión de retiro 3000 bps, reservas heredadas
// 502,718 ETH virtuales / 98.691 oro, tope global de venta
// 240/día, snapshot de migración cap 10.000 oro y ventana
// 90 días (verificados en cadena). Migración registrada
// para 0x898116872cC7A0C093Bfaec82d9ddD3F0dE65A0a por sus
// 66,1 GGOLD actuales (tx
// 0xe87724e19fb0d10ee364768e3dfcdd7e66103b4b7ffac4cbeec6f20187de6124,
// bloque 75098424): reclamar exige entregar el legacy
// (approve + claimMigration). La primera V7 desplegada
// (0x143B20b02b410bEc9a37AdbbC1eFBCFD8D9a5f45, bloque
// 75098043, proposeMinter bloque 75098047, timelock hasta
// 2026-12-29T12:11:18Z) y la economía V6 quedan
// legacy/abandonadas. Banco abierto ya con V7: depositar
// (paquetes v7:<i>), retirar 30% a tesorería, quemar, mint
// de Fundición e historial sobre token/economía nuevos.
// Compras v6 solo se honran con bloque anterior a la
// activación; logs V6/V5 tras la activación ya no pagan
// intenciones ni saldan cola (la quema legacy previa al
// reclamo ya no hace falta: el claim entrega el legacy).
//
// v0.220 (2026-12-22, auditoría Cloudflare: altos y medios
// corregidos): sesiones solo con dominio de la allow-list del
// servidor (nunca Origin/Referer) y nonce/fecha emitidos por
// el servidor (challenge), así una firma con fecha futura no
// sobrevive a revocar todo; migración legacy sin doble gasto
// (sin entitlement nuevo desde saldo legacy sin quemar, baja
// del saldo legacy debita el derecho, logs V5 solo antes del
// corte salvo quema legacy verificada, claimed on-chain
// reconciliado en cada sync/venta y neteo nunca contra
// derecho registrado en cadena ni mint en vuelo); Fundición
// con coste Sybil (sin quema verificada de construirla o
// cuenta anterior al corte: tope 1/día y subtope global
// 12/día entre no verificadas, nunca agotan el global 240);
// paquete verificado tras deshacerse del GGOLD acredita solo
// el reclamo real; primera sync no fabrica entitlement;
// burn intent con precio y parte on-chain del servidor,
// topes y caducidad; mint del operator con nonce asignado y
// hash persistido ANTES de emitir; gate de revocación de
// solo lectura (sin reescribir el Blob en cada petición).
// El contrato V7 (claim entregando/bloqueando el legacy,
// reduceMigrationEntitlement, ventana y cap de migración,
// venta acotada) quedó ACTIVO en la v0.221 con token nuevo
// (ver arriba): la ruta insegura queda cerrada en cadena,
// aquí y en cliente.
//
// v0.210 (2026-12-22, bug reportado por el usuario: «fundición
// no hace la transacción del mint cuando se presiona
// reclamar»): el claim de Fundición ahora MINTEA de verdad en
// la misma petición. Al reclamar >= 1 oro el servidor valida
// con los topes de siempre (diario por nivel 3/4,5/6,5/9/12,
// allowance de tiempo, global 240/día), reserva el importe
// (incluida la cola ya aceptada sin mintear de reclamos
// anteriores), firma mintSmeltery(jugador, importe, tope) a la
// economía V6 activa con la clave del operator leída SOLO de la
// variable de entorno GHORZUN_OPERATOR_PRIVATE_KEY (nunca en
// código), espera el recibo con confirmaciones seguras y solo
// entonces acredita el saldo y devuelve el hash al cliente.
// Si la tx falla o revierte, la reserva se devuelve entera
// (allowance/topes/cola) y el oro sigue reclamable; sin la
// variable de entorno el claim responde mint_not_configured
// sin acreditar nada. Idempotente por smelteryClaimId del
// cliente: repetir el mismo claim devuelve el mint ya hecho,
// nunca mintea dos veces; un mint enviado sin confirmar queda
// reservado y el reintento con el mismo id lo finaliza.
// Tope diario revisado (pregunta del usuario): se mantiene.
// Producción real 1 orco base INT 8 24 h = 6,1/8,5/11,9/16,6/
// 23,3 oro/día por nivel, así que el tope (3/4,5/6,5/9/12) es
// ~la mitad y solo muerde tras ~12 h con 1 orco (~3 h con 4);
// en sesiones reales (2 h + offline) se producen 0,9-3,4/día,
// por debajo del tope: no frena el juego normal, acota el mint
// gratuito a 12/día por jugador (un paquete de 240 en 20 días)
// y 240/día global entre todas las wallets. Detalle en /docs.

// v0.208 (2026-12-22, orden del usuario «Activa de una vez»
// + «Token nuevo con migración inmediata», desplegado y
// verificado en cadena por el agente principal): token GGOLD
// NUEVO 0x41D6a14D05D0673734c64859335bD8095Bc0f5e3 (tx
// 0x2547766aca79a70dc14c36f1339a1dcaaf25e125333a54c3de7072ef813f7b70,
// bloque 74976398) + economía V6 ACTIVA
// 0x70899A514ecCcc6F6a735c079a53F69C524E4988 (tx
// 0xc572d9949b4271e9452f1b9af538d43dd87975603a98f99d66d4cc9edaed617d,
// bloque 74976424, sembrada con 2 ETH de liquidez real),
// setMinter tx
// 0x59dbe6d66e2d8297a9e4ad635c3d4937dc3c76c10a6617435cb364ae2bb7b9c3
// bloque 74976448 con minter verificado = economía V6.
// Banco ABIERTO ya: depositar (paquetes v6:<i>) y retirar
// (30% a tesorería, 70% al jugador) sin pausa. Migración
// registrada para 0x898116872cC7A0C093Bfaec82d9ddD3F0dE65A0a
// por sus 319,1 GGOLD exactos del token anterior (tx
// 0x9df8179946d6972976621e2f782229dcf9a5995b5a20b3ea009607b96ef43b19,
// bloque 74976457): al sincronizar, el GGOLD del token viejo
// se convierte UNA sola vez a derecho de migración 1:1
// acotado a lo que falta para cuadrar el saldo (sin doble
// derecho) y el Banco muestra reclamarlo sobre el token
// nuevo. Quemar, historial y migración van sobre el token
// nuevo (se siguen aceptando logs legacy anteriores para no
// perder registros en vuelo). La economía V6 anterior sobre
// el token viejo (0x16BF…ddBA) queda abandonada; el token
// viejo y su liquidez de 3,636 ETH quedan legacy pausado.
//
// v0.207 (2026-12-22, confirmación expresa «Sí, despliega el
// contrato V6»): GhorzunGoldEconomyV6 desplegado en
// 0x16BF5b058D7AeaE9D0DC2Dc8ED5e2B626D65ddBA (tx
// 0x178f187630914cc3eebd83a87eb7e725b93e6bdd28edeae131dce9c6ba98c142,
// bloque 74974774, gas 4290266) sobre el mismo GGOLD V5;
// proposeMinter ejecutado (tx
// 0x2cef0de9724ac40c0064ba2aa64b400805da571b1b229200bac71c8e432cab58,
// bloque 74974777), timelock de 7 días hasta el
// 2026-12-29T05:20:24Z. Hasta executeMinter el V6 no puede
// mintear: depositar/retirar SIGUEN PAUSADOS aquí y en el
// Banco (hasta activar el minter el 29-12). Compras del V5
// pausadas en cadena (setPaused(true) tx
// 0xf3c956d0f9826b97cef586f188dc8350060d7a13505f4b90ece06f5043476b93,
// bloque 74974781); la liquidez real de 3,636 ETH sigue en el
// V5 y migrarla al V6 queda pendiente del timelock.
//
// v0.206 (segunda auditoría + orden del usuario 2026-12-22):
// depositar paquetes V5 y retirar quedan PAUSADOS en cliente y
// servidor hasta desplegar el contrato V6 (creado, compilado y
// probado SIN desplegar): comprar con descuento y retirar al
// 99% era un arbitraje de +18,7% por ciclo. El V6 cobra al
// retirar un 30% a tesorería (el jugador recibe el 70% de la
// cotización bruta, capada por el respaldo real pro-rata),
// con tope global de venta y timelocks de paquetes/config.
// Aquí: sesiones v2 (dominio+nonce+24 h+revocación),
// rate-limit antes de verificar firma y persistente tras
// autenticar, RPC con fallback/timeout/confirmaciones,
// todos los logs del recibo, intención de quema emitida por
// servidor con recuperación, venta sin doble descuento,
// fundición validada por tiempo/estado con tope global,
// allowance de ganado acorde al ingreso real y oro inicial
// no redimible (anti-alt). Quemar, reclamar migración,
// sincronizar e historial siguen abiertos.
//
// v0.184: contrato V5 DESPLEGADO y activo con confirmación
// expresa del dueño («Sí, despliega el contrato V5»): GGOLD V5
// 0x9E5174FDc5b06df3a0e0d3d451F5a643dBE1BC4D (bloque 74844514)
// + GhorzunGoldEconomyV5 0x3Cf20d904715E64d1d76286a984BB8E756736d10
// (bloque 74844519, reservas de precio 500 ETH virtuales /
// 100.000 oro), setMinter bloque 74844544. Compra de paquetes
// por el V5 con descuento de paquete grande y cotización
// exacta (paquete v5:<i> solo acredita buyPackage al V5 con su
// evento exacto), venta/redención verificada (GoldSold
// descuenta el saldo), quema forzada al gastar firmada en el
// V5 y mint de Fundición/migración/ganado acotado al derecho
// registrado (verifyEconomyTx capa cada mint a su derecho).
// El V4 queda legacy: solo se honran compras V4 con bloque
// anterior al corte V4_CREDIT_CUTOFF_MS y su GGOLD se
// convierte a derecho de migración 1:1 una sola vez
// (reconciliación v0.184 acotada a lo que falta para cuadrar
// el saldo), sin doble derecho.
//
// v0.183 (auditoría 2026-12-21, críticos y altos):
// - C1/A3: la verificación enruta por TIPO de paquete, no por
//   destino. Un paquete v4:<i> solo acredita con buyPackage al
//   V4 y su evento PackagePurchased exacto; una transferencia
//   de 0 ETH a la tesorería declarando v4:2 acredita 0
//   (regresión en gold.test.js). eth=0 se rechaza siempre.
//   Las rutas V3/directa/V2 a precio fijo dejaron de acreditar
//   para pagos posteriores al corte LEGACY_CREDIT_CUTOFF_MS
//   (solo se honran pagos anteriores aún sin verificar, con
//   monto/evento exactos y frescura de 1 h): el precio flotante
//   ya no es opcional ni hay doble derecho de migración.
// - C2: syncBalance ya no acepta saldo declarado. El saldo
//   inicial es 10 (oro de partida) + compras verificadas sin
//   aplicar. Lo ganado se acredita con allowance acumulativo
//   prorrateado por tiempo (3/h, banco máx. 60, sin suelo por
//   llamada: repetir llamadas no acredita más). Igual para el
//   hierro del snapshot (4000/h, banco máx. 10000). Rate-limit
//   por wallet e IP en todos los endpoints.
// - C3: una sola fuente de verdad sin doble gasto: saldo del
//   juego = GGOLD V5 en wallet + derecho sin
//   mintear (migración/ganado/fundición aceptados) - quema
//   pendiente. Gastar netea primero contra el derecho sin
//   mintear; el resto exige quema real firmada y el cliente
//   bloquea nuevos gastos con quema pendiente y GGOLD en
//   wallet. Si el jugador mueve GGOLD fuera, el saldo del
//   juego se recorta al reclamo en la siguiente sincronización
//   (balanceOf leído por RPC). Upkeep y robo también queman.
//   El oro ganado/fundición entra como derecho de mint con
//   topes y estado validado (fundición: sala/nivel/orcos), no
//   como token libre; su mint lo ejecuta el operador en el V5
//   acotado en cadena (sin ventana de minter temporal).
// - C4: derecho de migración capado en servidor (10000) y
//   registrado una sola vez; reconciliación v0.183 única
//   contra balanceOf para que la invariante cuadre sin bajar
//   el saldo legítimo.
// - A5: Blob sin reescritura incondicional: si la concurrencia
//   optimista no casa tras los reintentos, se devuelve
//   doc_conflict y el cliente reintenta; un hash acreditado
//   no puede volver a acreditar bajo concurrencia.
//
// Identidad: dirección de la wallet de extensión verificada
// con la firma de sesión (personal_sign), sin servidor de
// terceros (v0.146). POST /api/gold { action, ... } con
// Authorization: Bearer <token firmado por la wallet>.
// Acciones: history, intent (solo paquetes v5), verify,
// confirmApplied, syncBalance y verifyEconomyTx. Sin límite
// diario de compra; solo se rechazan pagos de más de 1 hora.
// Testnet sin dinero real. Almacenamiento: Vercel Blob privado,
// concurrencia optimista. Sin dependencias npm: solo fetch.

"use strict";

const crypto = require("node:crypto");
const { AsyncLocalStorage } = require("node:async_hooks");
const sessionContext = new AsyncLocalStorage();



// Configuración de la venta (espejo de gold-config.ts del cliente;
// el servidor manda: paquetes y montos se validan contra esto).
const GOLD_CONFIG = {
  networkName: "Base Sepolia",
  chainId: 84532,
  testnet: true,
  rpcUrl: "https://base-sepolia-rpc.publicnode.com",
  rpcUrls: [
    "https://base-sepolia-rpc.publicnode.com",
    "https://base-sepolia.drpc.org",
    "https://sepolia.base.org",
  ],
  explorerUrl: "https://sepolia.basescan.org",
  treasury: "0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77",
  // Contrato V1 desplegado (límites diarios en cadena): ya no
  // se usa para comprar. V2 sin límites desplegado en Base
  // Sepolia (v0.159, bloque 74815013) con los precios viejos:
  // desde v0.161 solo acredita compras V2 anteriores aún sin
  // verificar. V3 configurable desplegado en la v0.162
  // (bloque 74829256): contrato activo de compra. Mismas
  // direcciones que en gold-config.ts.
  legacyContractAddress: "0x515F37Ba5e65E43b61201998B7EBbc279d0f0A06",
  contractAddressV2: "0xa8D68015EAdbE0A1f3Fe8A05CbE2d934333e54b0",
  contractAddressV3: "0xD80756982942C3Ceb1AeF2695Fb561d8e8f1254d",
  // Prototipo V4 desplegado (v0.173): LEGACY desde la v0.184,
  // solo honra compras anteriores al corte. Mismas direcciones
  // que en gold-config.ts.
  tokenAddress: "0x381B1f12566ce3C429Ca3369f16991A0b0a9EA7E",
  economyAddressV4: "0xae37105d3462C615C2139A35638f0A3593357568",
  founderWallet: "0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924",
  tokenDeployTx: "0x3ca64d2de30227989b3bf42b261b2464ddea778fe03276ece4873259da028b8f",
  tokenDeployBlock: 74836185,
  economyDeployTx: "0x496a7456fca880470602af54eff6332c9649bc3e26d0a6eaea9e883094e230f9",
  economyDeployBlock: 74836212,
  setMinterTx: "0x00e4fe2c14558cbc3b71de51ea4efba615566fccaa67cfd25b69e49f0aaec92f",
  setMinterBlock: 74836217,
  // Contrato V5 DESPLEGADO y activo (v0.184): compra con
  // descuento, venta/redención, quema forzada y mint acotado.
  tokenAddressV5: "0x9E5174FDc5b06df3a0e0d3d451F5a643dBE1BC4D",
  economyAddressV5: "0x3Cf20d904715E64d1d76286a984BB8E756736d10",
  tokenV5DeployTx: "0x287d9862fe6afb511b02331a727304b52441a6f497908723a48e23054b8915c0",
  tokenV5DeployBlock: 74844514,
  economyV5DeployTx: "0x57bb32a1fb9452ba810331ccce299d9717af721379b9faff8b8d6e75e01eea22",
  economyV5DeployBlock: 74844519,
  setMinterV5Tx: "0x41f9b69bcf36d65fead3057669056e06ced0cbb35bd5bf45bb5ef7ab2d0043bf",
  setMinterV5Block: 74844544,
  pricePerGoldEth: 0.005,
  // Token nuevo + V6 ACTIVA (v0.208): Banco abierto ya.
  // Depositar va por paquetes v6:<i> a la economía nueva;
  // retirar cobra 30% a tesorería. Spot 0,00511, 3 paquetes.
  v6Deployed: true,
  tokenAddressV6: "0x41D6a14D05D0673734c64859335bD8095Bc0f5e3",
  tokenV6DeployTx: "0x2547766aca79a70dc14c36f1339a1dcaaf25e125333a54c3de7072ef813f7b70",
  tokenV6DeployBlock: 74976398,
  economyAddressV6: "0x70899A514ecCcc6F6a735c079a53F69C524E4988",
  economyV6DeployTx: "0xc572d9949b4271e9452f1b9af538d43dd87975603a98f99d66d4cc9edaed617d",
  economyV6DeployBlock: 74976424,
  v6SeededLiquidityEth: 2,
  setMinterV6Tx: "0x59dbe6d66e2d8297a9e4ad635c3d4937dc3c76c10a6617435cb364ae2bb7b9c3",
  setMinterV6Block: 74976448,
  v6MinterActivated: true,
  v6MigrationWallet: "0x898116872cc7a0c093bfaec82d9ddd3f0de65a0a",
  v6MigrationGold: 319.1,
  v6MigrationRegisterTx: "0x9df8179946d6972976621e2f782229dcf9a5995b5a20b3ea009607b96ef43b19",
  v6MigrationRegisterBlock: 74976457,
  // Economía V6 anterior (v0.207) sobre el token viejo:
  // ABANDONADA en la v0.208, no acredita ni se usa.
  economyAddressV6Abandoned: "0x16BF5b058D7AeaE9D0DC2Dc8ED5e2B626D65ddBA",
  economyV6AbandonedDeployTx: "0x178f187630914cc3eebd83a87eb7e725b93e6bdd28edeae131dce9c6ba98c142",
  economyV6AbandonedDeployBlock: 74974774,
  economyV6AbandonedDeployGas: 4290266,
  proposeMinterV6AbandonedTx: "0x2cef0de9724ac40c0064ba2aa64b400805da571b1b229200bac71c8e432cab58",
  proposeMinterV6AbandonedBlock: 74974777,
  v6AbandonedMinterTimelockEndsAt: "2026-12-29T05:20:24Z",
  v5BuysPausedTx: "0xf3c956d0f9826b97cef586f188dc8350060d7a13505f4b90ece06f5043476b93",
  v5BuysPausedBlock: 74974781,
  v6PricingReserveEth: 503.636,
  v6PricingReserveGold: 98561,
  v6SpotPriceEthPerGold: 0.00511,
  v6OwnerWallet: "0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77",
  v6TreasuryWallet: "0x07084Fdd2C98C5EE8acB436A7f2e15442283310a",
  v6FounderWallet: "0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924",
  v6OperatorWallet: "0x0e9BE1FF04437c9E4413453c9B3658c0aD8176Cb",
  v6PackageCount: 3,
  // V7 ACTIVO con token nuevo (v0.221): Banco abierto ya.
  // Depositar va por paquetes v7:<i> a la economía nueva;
  // retirar cobra 30% a tesorería. Spot 0,00509, 3 paquetes.
  // Reclamar la migración exige entregar el legacy.
  v7Deployed: true,
  v7Active: false,
  tokenAddressV7: "0x034E33c0b7C9f453fF6ca4Bf3d0D30099b47e7dF",
  tokenV7DeployTx: "0x04a7b0388cab6fd6e1be9f867e697700d79281ea2018d1a03023f4e9a47b4c1f",
  tokenV7DeployBlock: 75098390,
  economyAddressV7: "0x62DF74d3BcF0944C3F3e4fd99b618aBa2dB66F4E",
  economyV7DeployTx: "0x8cfc8287932ea2083fb522ae617da64120e6caca09aa88739e92fb1a8b957981",
  economyV7DeployBlock: 75098395,
  legacyTokenAddressV7: "0x41D6a14D05D0673734c64859335bD8095Bc0f5e3",
  setMinterV7Tx: "0x763529359ff073f9446a3733e35cbda7e68e587cd315e5a86581ee60113dd4ea",
  setMinterV7Block: 75098399,
  v7MinterActivated: true,
  v7MigrationWallet: "0x898116872cc7a0c093bfaec82d9ddd3f0de65a0a",
  v7MigrationGold: 66.1,
  v7MigrationRegisterTx: "0xe87724e19fb0d10ee364768e3dfcdd7e66103b4b7ffac4cbeec6f20187de6124",
  v7MigrationRegisterBlock: 75098424,
  v7PricingReserveEth: 502.718,
  v7PricingReserveGold: 98691,
  v7SpotPriceEthPerGold: 0.00509,
  v7WithdrawFeeBps: 3000,
  v7SellDailyCapGlobalGold: 240,
  v7MigrationSnapshotCapGold: 10000,
  v7MigrationWindowDays: 90,
  v7MigrationDeadline: "2027-03-22T12:12:27Z",
  v7OwnerWallet: "0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77",
  v7TreasuryWallet: "0x07084Fdd2C98C5EE8acB436A7f2e15442283310a",
  v7FounderWallet: "0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924",
  v7OperatorWallet: "0x0e9BE1FF04437c9E4413453c9B3658c0aD8176Cb",
  v7PackageCount: 3,
  // Primera V7 desplegada el mismo día: ABANDONADA al
  // activar de una vez con token nuevo, no acredita nada.
  economyAddressV7Abandoned: "0x143B20b02b410bEc9a37AdbbC1eFBCFD8D9a5f45",
  economyV7AbandonedDeployTx: "0x62a8a01953eb1717bb0a86a9185e61e96532f24804e7cc22c0448de52671ca46",
  economyV7AbandonedDeployBlock: 75098043,
  economyV7AbandonedDeployGas: 4650160,
  v7AbandonedSeededLiquidityEth: 1,
  proposeMinterV7AbandonedTx: "0x8aa43ae699e9a41e0cb851e9e7b51a490bbe7ae850f53ca3e38a3c3d05fcd6b3",
  proposeMinterV7AbandonedBlock: 75098047,
  v7AbandonedMinterTimelockEndsAt: "2026-12-29T12:11:18Z",
  bankDepositPausedUntilV6: false,
  bankWithdrawPausedUntilV6: false,
  // Contrato Banco GhorzunBank ACTIVO (v0.232, orden del
  // usuario 2026-12-22 «Sí, despliega el contrato Banco»,
  // desplegado y verificado en cadena por el agente
  // principal): un solo saldo de oro custodiado por el
  // contrato. Comprar paquetes bank:<i> 20/110/240 (curva
  // flotante, reparto 60/30/10) acredita al saldo, Vender
  // paga ETH menos 30% (topes 240/día jugador y global),
  // Gastar (tienda hasta 5 ítems/firma, mejoras/nivel 5,
  // premium) debita y quema, Ganar Fundición (desde 1,
  // 12/240) y misiones/enemigos (15/500) acredita al mismo
  // saldo vendible con creditId idempotente del operator,
  // consumo upkeep/robo debita con topes, Historial
  // 10/página desde eventos y migración sin doble gasto
  // (oro en juego registrado una vez + GGOLD en wallet
  // entregado y bloqueado). La V7 queda legacy: compras y
  // logs V7 solo anteriores al bloque del Banco.
  bankDeployed: true,
  bankActive: true,
  bankAddress: "0x05bc28b14225596a0B80205f1A9EcFd1926bB20A",
  bankDeployTx: "0xeac0653fd7f5e703ed253ff4b2f707c30582faf2062409e9ff2bcf64d2038cce",
  bankDeployBlock: 75137431,
  bankDeployGas: 5138006,
  bankSeededLiquidityEth: 0.01,
  bankSeedTx: "0x5f8f6a54bc90738c5c1cd10ba7fd1be73d4c47613f4e9bcdfdaeb567610892b4",
  bankSpotPriceEthPerGold: 0.00509,
  bankPricingReserveEth: 502.718,
  bankPricingReserveGold: 98691,
  bankMigrationWallet: "0x898116872cc7a0c093bfaec82d9ddd3f0de65a0a",
  bankMigrationGold: 16,
  bankMigrationRegisterTx: "0xb7faf2adb35c4c5922b8a775ca2aa5bd3943144d83443acca4053c493d30b577",
  bankMigrationRegisterBlock: 75137482,
  bankMigrationSnapshotCapGold: 10000,
  bankMigrationWindowDays: 90,
  bankOwnerWallet: "0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77",
  bankTreasuryWallet: "0x07084Fdd2C98C5EE8acB436A7f2e15442283310a",
  bankFounderWallet: "0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924",
  bankOperatorWallet: "0x0e9BE1FF04437c9E4413453c9B3658c0aD8176Cb",
  bankPackageCount: 3,
  bankWalletGoldTokenAddress: "0x034E33c0b7C9f453fF6ca4Bf3d0D30099b47e7dF",
  // BankV4 ETH+USDC (v0.360): desplegado y pausado por el
  // agente principal el 2026-12-23
  // (0xA59Cb647632F8d16fF94903cd7e69Ba761b7a19D), pero NUNCA
  // activado: el usuario ordenó token nuevo y BankV5 lo
  // sustituye. BankV4 queda legacy pausado.
  bankV4Deployed: true,
  bankV4Active: false,
  bankV4Address: "0xA59Cb647632F8d16fF94903cd7e69Ba761b7a19D",
  bankV4DeployBlock: 0,
  // v0.396: BankV5 redesplegado con la reserva correcta
  // (500 ether; la primera llevaba escala 6 decimales y el
  // precio salia 0, v0.395): GGOLD
  // 0xA6F8Be53b30D83fFf263be9782e9de22Cf7a1300 (bloque
  // 75618883), BankV5
  // 0x476fFB664780549412f525806568C9f3365EA43F (bloque
  // 75618894), spot 5000 (0,005 USDC/oro), pool 10.000
  // USDC y despausado; verificado en cadena. Mismas
  // direcciones que gold-config.ts.
  // v0.442: Banco redesplegado con los 5 paquetes sin
  // timelock (20/110/240/500/1.200, descuentos
  // 0/476/909/1304/1667 bps): GGOLD nuevo
  // 0xa355BF5488C1a671896E5E1903362f6C10b81A29 (bloque
  // 75681555), Banco nuevo
  // 0x14062907aAa16a3090aBb8c3701a89A0081ABbB1 (bloque
  // 75681565), spot 5000, pool 10.000 USDC y despausado;
  // verificado en cadena (spotPriceUsdc=5000,
  // paused=false, packageCount=5). Mismas direcciones que
  // gold-config.ts; el Banco de v0.396 queda legacy.
  // Token nuevo Ghorzun Gold (GGOLD) + BankV5 (v0.370):
  // compilados y testeados, SIN desplegar ni firmar; el
  // agente principal firma token + BankV5, setMinter,
  // siembra liquidez separada ETH y USDC y registra la
  // migración de saldos con timelock. Activar exige pegar
  // aquí direcciones/bloque + bankV5Active=true (y lo mismo
  // en gold-config.ts). Hasta entonces bank-usdc:<i> se
  // rechaza y manda el Banco actual. Precio base 0,005
  // USDC/oro con curva flotante en USDC; ETH se convierte
  // con el feed ETH/USD.
  bankV5Deployed: true,
  bankV5Active: true,
  bankV5Address: "0x14062907aAa16a3090aBb8c3701a89A0081ABbB1",
  bankV5DeployBlock: 75681565,
  // Banco V6 con operador (v0.505, orden del usuario
  // «activalo de una vez»): GGOLD NUEVO + BankV6 fresco en
  // un solo despliegue, sin timelocks: minter fijado a
  // BankV6 en el mismo broadcast y snapshot de saldos de
  // BankV5 registrado en el constructor. Economía completa
  // en BankV6 y 1 solo clic activo desde la primera tx; el
  // BankV6 anterior (0x8d0150e668E6e9F2722BdF9859287C4AB72D4186,
  // bloque 75982311) y BankV5 quedan legacy pausados.
  // PEGAR TRAS DESPLEGAR (principal, firma del owner;
  // script contracts/script/DeployBankV6.s.sol, secuencia
  // en contracts/BANK-V6-OPERATOR.md): bankV6Address,
  // bankV6DeployBlock, ggoldTokenAddress y
  // ggoldTokenDeployBlock, aquí y en gold-config.ts.
  // bankV6MinterPending ya va en false: al pegar las
  // direcciones la economía pasa entera a BankV6.
  bankV6Deployed: true,
  bankV6Active: true,
  bankV6Address: "0x9fE936e5b75680680EDbbd66FA38B36AEC4390A2",
  bankV6DeployBlock: 75990927,
  bankV6MinterPending: false,
  // Banco V7 tope diario 10.000 (v0.519, orden del usuario
  // «Sí, tope diario 10k»): BankV6 con tope diario de gasto
  // 10.000/día (antes 2.000, dejaba gastos diferidos sin
  // txid) y tope de 1 solo clic elegible en el contrato
  // (1.000, 2.000, 5.000 o 10.000). GGOLD nuevo + migración
  // de saldos de BankV6 en el constructor. DESPLEGADO
  // (2026-12-24, principal): GGOLD nuevo
  // 0x7e78cca04e792F537B30eCFA5BA610Bb46546355 (bloque
  // 76029447) y BankV7
  // 0xD074446874146ab88d76C69d7F1132600Fb1ea8e (bloque
  // 76029473), minter = BankV7, spot 5000, pool sembrado
  // con 10.000 USDC, despausado y migración de 7308,5 de
  // oro registrada. La economía pasa entera a BankV7;
  // BankV6 queda legacy para el historial. Mismas
  // direcciones/bloques que gold-config.ts.
  // REINICIO v0.638 (2026-12-25): GGOLD nuevo
  // 0x5B2AA8ca1cD0a9534c05cf7CbE01C8b44e7c7fb0 y BankV7 nuevo
  // 0x4EDB9A8201128dEc23f041551c5b150165E06d04, ambos bloque
  // 76597117, minter = Banco nuevo, spot 9773, pool
  // 10.125,521963 USDC + 0,01 ETH, despausado, migración
  // registrada de 11.989,63 oro. Banco anterior pausado
  // legacy. Mismas direcciones/bloques que gold-config.ts.
  bankV7Deployed: true,
  bankV7Active: true,
  bankV7Address: "0x4EDB9A8201128dEc23f041551c5b150165E06d04",
  bankV7DeployBlock: 76597117,
  // BankV8 wallet por jugador (v0.647, orden del usuario
  // «cada jugador debería tener su wallet del contrato y
  // enviar el oro a esa wallet» + «Sí, despliega BankV8
  // así», 2026-12-26): GGOLD nuevo
  // 0xa8D3dCf64E643CF05A7C6BaaEA304e4fC9e8335f (bloque
  // 76892440), factory CREATE2
  // 0xdF5be3b65325a20f749B83BE3341be0dad5D9adc y BankV8
  // 0x16C4AaDBD5cf564e40Ab6496dce62c78b9bC9C55 (bloque
  // 76892441), minter = BankV8, spot 12476 replicado,
  // pool 75 USDC, solo USDC. El oro vive en la wallet de
  // contrato de cada jugador; el operador solo gasta
  // dentro de la autorización 1-clic guardada EN su
  // wallet, sin backdoor del owner. BankV7 pausado del
  // todo y migración registrada de 4.383,48 oro (saldo
  // del Banco + migración pendiente al pausar; oro
  // inicial y ganado sin mintear quedan en el libro).
  // Mismas direcciones/bloques que gold-config.ts.
  bankV8Deployed: true,
  bankV8Active: true,
  bankV8Address: "0x16C4AaDBD5cf564e40Ab6496dce62c78b9bC9C55",
  bankV8DeployBlock: 76892441,
  walletFactoryAddress: "0xdF5be3b65325a20f749B83BE3341be0dad5D9adc",
  playerWalletImplAddress: "0x1a011a06525412a1a7077584ba65b9d5356c3906",
  ggoldTokenDeployed: true,
  // GGOLD nuevo de BankV8 (v0.647); el de BankV7 queda
  // legacy pausado.
  ggoldTokenAddress: "0xa8D3dCf64E643CF05A7C6BaaEA304e4fC9e8335f",
  ggoldTokenDeployBlock: 76892440,
  ggoldTokenV7Address: "0x5B2AA8ca1cD0a9534c05cf7CbE01C8b44e7c7fb0",
  ggoldTokenName: "Ghorzun Gold",
  ggoldTokenSymbol: "GGOLD",
  ggoldTokenDecimals: 18,
  ggoldLogoUrl: "https://orc-shelter.vercel.app/token/ggold-logo.png",
  ggoldMetadataUrl: "https://orc-shelter.vercel.app/token/ggold.json",
  goldBasePriceUsdc: 0.005,
  // USDC oficial de Circle en Base Sepolia (6 decimales) y
  // feed Chainlink ETH/USD de Base Sepolia (8 decimales).
  usdcAddress: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  usdcDecimals: 6,
  ethUsdFeedAddress: "0x4aDC67696bA383F43DD60A9e78F2C97Fbbfc7cb1",
  // v0.651 (captura del usuario 26 dic 12:33: venta de
  // 240 preparada): el contrato capa 60/día por jugador
  // (SELL_MAX_DAILY_PER_PLAYER) y 240/día global; aquí
  // decía 240 por jugador y vender más de 60 revertía
  // CapExceeded. Su oro comprado restante (525,08) sí era
  // todo vendible, a 60 por día.
  bankSellDailyCapGold: 60,
  bankSellDailyCapGlobalGold: 240,
  bankSmelteryClaimMinGold: 1,
  bankSmelteryDailyCapGold: 12,
  bankSmelteryDailyCapGlobalGold: 240,
  bankEarnedDailyCapGold: 15,
  bankEarnedDailyCapGlobalGold: 500,
  bankConsumptionDailyCapGold: 30,
  bankConsumptionDailyCapGlobalGold: 5000,
  bankMaxItemsPerSpend: 5,
  withdrawFeeBps: 3000,
  withdrawPlayerPct: 70,
  // Cinco paquetes (v0.440/v0.441): bonus reducido
  // 0/5/10/15/20%; el Banco redesplegado los trae desde el
  // constructor y el owner los gestiona sin timelock. La
  // cadena manda; este es el catálogo local de respaldo.
  packages: [
    { id: "oro_20", gold: 20, eth: 0.1, bonusPct: 0 },
    { id: "oro_110", gold: 110, eth: 0.524, bonusPct: 5 },
    { id: "oro_240", gold: 240, eth: 1.091, bonusPct: 10 },
    { id: "oro_500", gold: 500, eth: 2.174, bonusPct: 15 },
    { id: "oro_1200", gold: 1200, eth: 5.0, bonusPct: 20 },
  ],
};

// v0.183: corte de las rutas legacy a precio fijo (V3,
// transferencia directa, V2). Pagos con bloque posterior ya no
// acreditan: comprar oro va solo por la curva (cotización
// flotante, mint y reparto 60/30/10).
const LEGACY_CREDIT_CUTOFF_MS = Date.parse("2026-12-21T22:00:00Z");
// v0.184: corte del V4 legacy. Solo se honran compras V4 con
// bloque anterior a la activación del V5 (su GGOLD se
// convierte a derecho de migración 1:1 una sola vez, sin
// doble derecho); comprar va solo por el V5.
const V4_CREDIT_CUTOFF_MS = Date.parse("2026-12-21T22:06:00Z");
// v0.206: corte de compras V5 nuevas. Solo se honran compras
// con bloque anterior (ya pagadas antes del cierre); comprar
// con descuento mientras retirar pagaba el 99% era arbitraje.
const V5_PACKAGE_CREDIT_CUTOFF_MS = Date.parse("2026-12-22T05:00:00Z");
// v0.221: corte de compras V6 nuevas. Solo se honran compras
// con bloque anterior a la activación del V7 con token nuevo
// (bloque 75098395, 2026-12-22T12:12:27Z); depositar va por
// la V7 y el GGOLD V6 es el legacy que se entrega al
// reclamar la migración.
const V6_PACKAGE_CREDIT_CUTOFF_MS = Date.parse("2026-12-22T12:12:27Z");
// v0.232: corte de compras/logs V7 nuevos por BLOQUE del
// Banco (75137431): solo se honran los anteriores; comprar,
// vender, gastar y migrar van por GhorzunBank.
const BANK_DEPLOY_BLOCK = 75137431;
// Saldo inicial de una wallet nueva: el oro de partida del
// juego (START.oro) + compras verificadas. Nunca el declarado.
const START_GOLD = 10;
// Reinicio total v0.638 (orden del usuario 2026-12-25):
// las 5 cuentas guardadas empiezan de cero con 10.000
// de hierro + 500 de oro; su oro comprado sin gastar
// (saldo del Banco al pausar el anterior) migra al
// Banco nuevo como derecho saldo+500 reclamable por
// el titular. El doc sin resetEpoch 638 es anterior
// al reinicio: normalizeDb lo descarta y siembra los
// ledgers del registro (replicado en engine.ts y
// api/save.js), conservando solo sesiones y nonces
// del operator. Historial limpio: «Saldo migrado» y
// «Paquete inicial» legibles.
const RESET_EPOCH = 638;
const RESET_IRON_GRANT = 10000;
const RESET_GOLD_PACKAGE = 500;
// Tesorería requerida para nivel 5 (v0.654, orden del
// usuario): quien tenía salas nivel 5 sin Tesorería bajó
// a nivel 4 al entrar y recibe 30.000 de hierro (en la
// partida) y 200 de oro por cuenta, una sola vez. El
// oro entra en el cliente como ganado pendiente visible;
// aquí se acredita entero sin topes de ganado solo si la
// partida del servidor trae la marca de la migración
// (treasuryGate654 + salas bajadas), que api/save.js ya
// verificó contra la partida anterior. Una vez por
// cuenta: eco.treasuryGate654Credited.
const TREASURY_GATE_GOLD = 200;
// v0.655 (captura del usuario 26 dic 13:24 v0.654:
// compensacion +30.000 recortada por el tope de hierro
// -15.435,6): los 30.000 de hierro de la compensacion
// quedan exentos del tope como el paquete inicial del
// reinicio (v0.640), una vez por cuenta y solo con la
// marca verificada en la partida del servidor. Si el
// tope ya recorto (ajuste en el historial tras la
// compensacion), la exencion cubre lo recortado para
// que la restauracion del cliente entre entera.
const TREASURY_GATE_IRON = 30000;
const RESET_638_GRANTS = {
  "0x898116872cc7a0c093bfaec82d9ddd3f0de65a0a": { migrated: 758.75 },
  "0xf418fedf2a1571ac43376e8a582d59937eab2651": { migrated: 711.43 },
  "0xcfdb9c2ccd122c6c6869d8253b43a264e699e5ec": { migrated: 8018.25 },
  "0xd3a5c68560c40bfc82209ac09cf5f17dcc385ed7": { migrated: 0 },
  "0xf7cea54a46e59bddbdec4e915a0f2ed0082a2924": { migrated: 1.2 },
};
// Allowance de oro ganado (v0.206, anti-alt): prorrateado por
// tiempo, sin suelo por llamada, acorde al ingreso real de
// oro (misiones/objetivos/jefes: ~1,25/h sostenido). Lo no
// acreditado queda pendiente, no se pierde; repetir sync no
// acredita más. Tope global de ganado acreditado/día igual
// al mint ganado global del V6 (500/día).
const EARN_RATE_PER_HOUR = 1.25;
const EARN_ALLOWANCE_MAX = 30;
// v0.220: sin allowance instantáneo por wallet fresca (63
// wallets agotaban el global); nace a 0 y acumula por tiempo.
const EARN_ALLOWANCE_INITIAL = 0;
// Subtope global diario para cuentas de menos de 24 h: las
// Sybil frescas no agotan el global de ganado de los demás.
const EARN_NEW_ACCOUNT_GLOBAL_DAILY_CAP = 50;
// v0.326 (run-6, medio 39): cuentas envejecidas sin progreso
// VERIFICABLE en servidor (compra, fundición minteada,
// migración o quema real) comparten subtope global permanente
// de ganado: envejecer Sybils ya no las saca del subtope.
const EARN_UNVERIFIED_GLOBAL_DAILY_CAP = 50;
function hasVerifiedProgress(ledger, eco) {
  const n = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return n(ledger?.totalPurchased) > 0 ||
    n(eco?.smelteryMintedOnChain) > 0 ||
    n(eco?.migrationEntitlement) > 0 ||
    n(eco?.bankMigrationEntitlement) > 0 ||
    n(eco?.burnedOnChain) >= 20;
}
const EARN_GLOBAL_DAILY_CAP = 500;
// Allowance de hierro del snapshot (v0.206): producción
// tardía (~4564/h a nivel 26) + botín activo (~1773/h) caben
// en 7000/h con banco 14000; repetir sync no sube el tope.
const IRON_RATE_PER_HOUR = 7000;
const IRON_ALLOWANCE_MAX = 14000;
const IRON_ALLOWANCE_INITIAL = 3600;
// Tope global diario de fundición aceptada en servidor
// (v0.206): igual al tope global de mint de fundición del
// V6 (240/día entre TODAS las wallets).
const SMELTERY_GLOBAL_DAILY_CAP = 240;
// Coste Sybil de Fundición (v0.220, alto A1): sin prueba
// verificable de haber construido la sala (quema registrada
// del descriptor build/fundicion) ni cuenta anterior al
// corte con historial, el snapshot autodeclarado solo puede
// reclamar 1/día y entre TODAS las no verificadas 12/día:
// 20 wallets fabricadas ya no agotan el global de 240.
const SMELTERY_UNVERIFIED_DAILY_CAP = 1;
const SMELTERY_UNVERIFIED_GLOBAL_DAILY_CAP = 12;
const SMELTERY_GRANDFATHER_CUTOFF_MS = Date.parse("2026-12-22T12:00:00Z");
// Corte de logs legacy (v0.220 V5; v0.221 también V6): tras
// este instante un log de una economía anterior ya no paga
// intenciones ni salda cola del token nuevo. La quema
// legacy previa al reclamo (v0.220) ya no hace falta desde
// la v0.221: claimMigration en la V7 exige entregar el
// legacy y lo bloquea. Los logs anteriores al corte se
// honran (quemas/ventas en vuelo al activar).
const LEGACY_LOG_CUTOFF_MS = Date.parse("2026-12-22T12:12:27Z");
// Confirmaciones seguras antes de acreditar (v0.206).
const SAFE_CONFIRMATIONS = 3;
// Derecho de migración 1:1 máximo registrable (C4).
const MIGRATION_CAP = 10000;
// Topes diarios de Fundición por nivel de sala (espejo del
// motor: FUNDICION_DAILY_CAP). El servidor valida sala, nivel
// de jugador y orcos cualificados antes de aceptar mint (A4).
const FUNDICION_DAILY_CAP = { 1: 3, 2: 4.5, 3: 6.5, 4: 9, 5: 12 };
const FUNDICION_PLAYER_LEVEL = 15;
// Contrato V5 DESPLEGADO y activo (v0.184): el mint de
// migración/ganado/fundición se registra acotado al derecho.
const V5_DEPLOYED = true;

const lower = (s) => String(s || "").toLowerCase();
const isHash = (s) => /^0x[0-9a-fA-F]{64}$/.test(String(s || ""));
const isAddress = (s) => /^0x[0-9a-fA-F]{40}$/.test(String(s || ""));

function packageById(id) {
  return GOLD_CONFIG.packages.find((p) => p.id === id) || null;
}

/** Id de paquete leído del contrato V3: "contract:<índice>".
 *  El dueño puede añadir paquetes y cambiar precios sin
 *  actualizar el juego ni este servidor: la compra se
 *  verifica contra el paquete en cadena. */
function contractPackageIndex(id) {
  const match = /^contract:(\d{1,3})$/.exec(String(id || ""));
  if (!match) return null;
  const index = Number(match[1]);
  return index <= 255 ? index : null;
}

/** Id de paquete del V4 legacy: "v4:<índice>". */
function v4PackageIndex(id) {
  const match = /^v4:(\d{1,3})$/.exec(String(id || ""));
  if (!match) return null;
  const index = Number(match[1]);
  return index <= 255 ? index : null;
}

/** Id de paquete del V5 legacy: "v5:<índice>" (solo se
 *  honran compras con bloque anterior al corte). */
function v5PackageIndex(id) {
  const match = /^v5:(\d{1,3})$/.exec(String(id || ""));
  if (!match) return null;
  const index = Number(match[1]);
  return index <= 255 ? index : null;
}

/** Id de paquete de la V6 legacy: "v6:<índice>" (solo se
 *  honran compras con bloque anterior a la activación V7). */
function v6PackageIndex(id) {
  const match = /^v6:(\d{1,3})$/.exec(String(id || ""));
  if (!match) return null;
  const index = Number(match[1]);
  return index <= 255 ? index : null;
}

/** Id de paquete de la V7 legacy: "v7:<índice>" (solo se
 *  honran compras con bloque anterior al Banco, v0.232). */
function v7PackageIndex(id) {
  const match = /^v7:(\d{1,3})$/.exec(String(id || ""));
  if (!match) return null;
  const index = Number(match[1]);
  return index <= 255 ? index : null;
}

/** Id de paquete del Banco activo: "bank:<índice>" (precio
 *  flotante con descuento, saldo único, v0.232). */
function bankPackageIndex(id) {
  const match = /^bank:(\d{1,3})$/.exec(String(id || ""));
  if (!match) return null;
  const index = Number(match[1]);
  return index <= 255 ? index : null;
}

/** Id de paquete pagado en USDC: "bank-usdc:<índice>"
 *  (BankV4, v0.360; solo válido con BankV4 activo). */
function bankUsdcPackageIndex(id) {
  const match = /^bank-usdc:(\d{1,3})$/.exec(String(id || ""));
  if (!match) return null;
  const index = Number(match[1]);
  return index <= 255 ? index : null;
}

function bankV4Active() {
  return GOLD_CONFIG.bankV4Active === true &&
    /^0x[0-9a-fA-F]{40}$/.test(GOLD_CONFIG.bankV4Address || "");
}

/** BankV5 activo solo con direcciones reales de BankV5 y
 *  del token GGOLD nuevo pegadas tras el despliegue firmado
 *  y la migración registrada. */
function bankV6Active() {
  return GOLD_CONFIG.bankV6Active === true &&
    /^0x[0-9a-fA-F]{40}$/.test(GOLD_CONFIG.bankV6Address || "") &&
    /^0x[0-9a-fA-F]{40}$/.test(GOLD_CONFIG.ggoldTokenAddress || "");
}

/** BankV7 (v0.519, tope diario 10.000) activo solo con
 *  dirección real pegada tras el despliegue firmado. */
function bankV7Active() {
  return GOLD_CONFIG.bankV7Active === true &&
    /^0x[0-9a-fA-F]{40}$/.test(GOLD_CONFIG.bankV7Address || "") &&
    /^0x[0-9a-fA-F]{40}$/.test(GOLD_CONFIG.ggoldTokenAddress || "");
}

/** BankV8 (v0.647, wallet por jugador) activo solo con
 *  dirección real pegada tras el despliegue confirmado. */
function bankV8Active() {
  return GOLD_CONFIG.bankV8Active === true &&
    /^0x[0-9a-fA-F]{40}$/.test(GOLD_CONFIG.bankV8Address || "") &&
    /^0x[0-9a-fA-F]{40}$/.test(GOLD_CONFIG.walletFactoryAddress || "") &&
    /^0x[0-9a-fA-F]{40}$/.test(GOLD_CONFIG.ggoldTokenAddress || "");
}

/** Banco con operador (1 solo clic): BankV8 si está activo
 *  (la autorización vive en la wallet del jugador), si no
 *  BankV7 o BankV6. */
function operatorBankActive() {
  return bankV8Active() || bankV7Active() || bankV6Active();
}

function operatorBankAddress() {
  if (bankV8Active()) return GOLD_CONFIG.bankV8Address;
  return bankV7Active()
    ? GOLD_CONFIG.bankV7Address : GOLD_CONFIG.bankV6Address;
}

/** Tope diario de gasto del Banco activo (oro/día). */
function spendDailyCapGold() {
  return bankV8Active() || bankV7Active() ? 10000 : 2000;
}

/** Topes elegibles de 1 solo clic (v0.519): el jugador
 *  elige 1.000, 2.000, 5.000 o 10.000 al activar; BankV7
 *  solo acepta esos importes onchain. */
const ONE_CLICK_CAP_OPTIONS = [1000, 2000, 5000, 10000];

/** BankV6 manda en la economía cuando su dirección está
 *  pegada tras el despliegue fresco (v0.505): minter del
 *  GGOLD nuevo desde la primera tx, sin timelock. */
function bankV6EconomyActive() {
  return bankV6Active() && GOLD_CONFIG.bankV6MinterPending !== true;
}

function bankV6MinterPending() {
  return bankV6Active() && GOLD_CONFIG.bankV6MinterPending === true;
}

function bankV5Active() {
  // BankV8/V7/BankV6 son superconjunto de BankV5 (v0.494):
  // con V8, V7 o V6 activo todas las rutas V5 valen contra
  // activeBankAddress().
  if (bankV8Active() || bankV7Active() || bankV6Active()) return true;
  return GOLD_CONFIG.bankV5Active === true &&
    /^0x[0-9a-fA-F]{40}$/.test(GOLD_CONFIG.bankV5Address || "") &&
    /^0x[0-9a-fA-F]{40}$/.test(GOLD_CONFIG.ggoldTokenAddress || "");
}

/** Banco con USDC (BankV5 o BankV4). */
function bankUsdcActive() {
  return bankV5Active() || bankV4Active();
}

/** Dirección del Banco que manda: BankV5 si está activo,
 *  si no BankV4, si no el Banco actual. Todo lo demás
 *  (operator, saldo, verificación) apunta aquí. */
function activeBankAddress() {
  // v0.647: BankV8 (wallet por jugador) manda; BankV7
  // queda pausado legacy.
  if (bankV8Active()) return GOLD_CONFIG.bankV8Address;
  // v0.519: BankV7 (tope diario 10.000) manda en cuanto el
  // principal pegue su dirección; hasta entonces BankV6
  // (v0.505, minter del GGOLD desde su despliegue).
  if (bankV7Active()) return GOLD_CONFIG.bankV7Address;
  if (bankV6EconomyActive()) return GOLD_CONFIG.bankV6Address;
  if (bankV5Active()) return GOLD_CONFIG.bankV5Address;
  return bankV4Active()
    ? GOLD_CONFIG.bankV4Address : GOLD_CONFIG.bankAddress;
}

function activeBankDeployBlock() {
  if (bankV8Active()) return GOLD_CONFIG.bankV8DeployBlock || 0;
  if (bankV7Active()) return GOLD_CONFIG.bankV7DeployBlock || 0;
  if (bankV6EconomyActive()) return GOLD_CONFIG.bankV6DeployBlock || 0;
  if (bankV5Active()) return GOLD_CONFIG.bankV5DeployBlock || 0;
  if (bankV4Active()) return GOLD_CONFIG.bankV4DeployBlock || 0;
  return GOLD_CONFIG.bankDeployBlock || 0;
}

/** Monto exacto del paquete en wei (1 ETH = 10^18 wei), desde
 *  milésimas enteras: 0,5 ETH = 500 x 10^15 wei, sin flotantes. */
function ethWei(pkg) {
  if (pkg.priceWei !== undefined) return BigInt(pkg.priceWei);
  return BigInt(Math.round(pkg.eth * 1000)) * 10n ** 15n;
}

/** Clave de día UTC (AAAA-MM-DD) de un instante en ms. */
function utcDayKey(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Próximo reinicio diario: 00:00 UTC tras `ms`. */
function nextUtcResetMs(ms) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

const MAX_TX_AGE_MS = 60 * 60_000;

/** Campos de reloj del servidor para el cliente. */
function clockFields(nowMs) {
  return { serverNow: nowMs, nextResetAt: nextUtcResetMs(nowMs) };
}

// Rate-limit por wallet e IP (C2, v0.183): ventana deslizante
// en memoria de la instancia serverless. No es un límite
// global perfecto entre instancias, pero corta el martilleo
// de sync/verify/report que explotaba los suelos por llamada;
// los topes acumulativos hacen el resto. El cliente legítimo
// sincroniza 1/min y verifica tras comprar: 30/min por wallet
// y 90/min por IP sobran.
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_PER_WALLET = 30;
const RATE_MAX_PER_IP = 90;
const rateBuckets = new Map();
const RATE_MAX_BUCKETS = 5000;
function rateLimited(key, max, nowMs = Date.now()) {
  const existing = rateBuckets.get(key);
  const bucket = (existing || []).filter(
    (at) => nowMs - at < RATE_WINDOW_MS,
  );
  if (bucket.length >= max) {
    rateBuckets.delete(key);
    rateBuckets.set(key, bucket);
    return true;
  }
  // Expulsión LRU (v0.255): con el mapa lleno se expulsan
  // las claves más antiguas en vez de denegar para siempre a
  // clientes nuevos cuando 5000 claves se acumulan.
  if (!existing) {
    // v0.336 (bajo 130): expulsar solo buckets vencidos;
    // expulsar uno activo reseteaba su límite. Sin hueco
    // vencido, la clave nueva se limita (fail-closed).
    while (rateBuckets.size >= 5000) {
      let evicted = false;
      for (const [k, v] of rateBuckets) {
        if (!v.length || nowMs - v[v.length - 1] >= RATE_WINDOW_MS) {
          rateBuckets.delete(k); evicted = true; break;
        }
      }
      if (!evicted) return true;
    }
  }
  bucket.push(nowMs);
  rateBuckets.delete(key);
  rateBuckets.set(key, bucket);
  return false;
}

function clientIp(req) {
  // Cabeceras que pone la plataforma (Vercel sobrescribe
  // x-forwarded-for y añade x-vercel-forwarded-for/x-real-ip):
  // se prefieren a la primera entrada de x-forwarded-for, que
  // un cliente podría intentar falsificar si llegara directo.
  const headers = (req && req.headers) || {};
  // v0.460 (run-7 #101): las cabeceras de plataforma solo se
  // creen desplegado en Vercel (que las sobrescribe); fuera,
  // un cliente directo las falsificaría para rotar buckets.
  const platform = process.env.VERCEL ? String(
    headers["x-vercel-forwarded-for"] || headers["x-real-ip"] || "",
  ).split(",")[0].trim() : "";
  if (platform) return platform;
  // v0.336 (bajos 134/144): x-forwarded-for lo puede
  // falsificar el cliente; solo cabeceras de plataforma
  // (x-vercel-forwarded-for/x-real-ip) o el socket.
  return String((req && req.socket && req.socket.remoteAddress) || "unknown");
}

/** Rate-limit persistente (v0.206): ya NO se aplica en el
 *  gate (v0.220): obligaba a reescribir el Blob entero en
 *  cada petición, incluso rate-limited (DoS). El gate es de
 *  solo lectura y el límite post-auth es en memoria acotado.
 *  Se conserva la función para compatibilidad de pruebas. */
function persistentRateLimited(db, key, max, nowMs = Date.now()) {
  db.rateLimits =
    db.rateLimits && typeof db.rateLimits === "object" ? db.rateLimits : {};
  const minute = Math.floor(nowMs / RATE_WINDOW_MS);
  const bucketKey = `${key}:${minute}`;
  const count = Number(db.rateLimits[bucketKey]) || 0;
  if (count >= max) return true;
  db.rateLimits[bucketKey] = count + 1;
  // Poda: solo minutos recientes (la DB no crece sin fin).
  for (const k of Object.keys(db.rateLimits)) {
    const at = Number(k.slice(k.lastIndexOf(":") + 1));
    if (!Number.isFinite(at) || minute - at > 2) delete db.rateLimits[k];
  }
  return false;
}

function sessionNonceHash(nonce, userId = "") {
  // Ligado a la wallet (v0.220): revocar con el nonce de otro
  // bajo tu wallet ya no mata su sesión.
  return crypto.createHash("sha256")
    .update(`${String(userId).toLowerCase()}:${String(nonce)}`)
    .digest("hex");
}
function legacySessionNonceHash(nonce) {
  return crypto.createHash("sha256").update(String(nonce)).digest("hex");
}

/** ¿Sesión revocada o anterior a la época de revocación de
 *  la wallet? (v0.206: desconectar revoca el nonce; una
 *  revocación total sube la época y mata sesiones viejas.) */
function sessionRevoked(db, session) {
  const revoked =
    db.sessionRevocations && typeof db.sessionRevocations === "object"
      ? db.sessionRevocations : {};
  if (revoked[sessionNonceHash(session.nonce, session.userId)] ||
      revoked[legacySessionNonceHash(session.nonce)]) return true;
  const epochs =
    db.sessionEpochs && typeof db.sessionEpochs === "object"
      ? db.sessionEpochs : {};
  const epoch = Number(epochs[session.userId]) || 0;
  return epoch > 0 && session.issuedAt <= epoch;
}

function revokeSessionDb(db, session, all = false, nowMs = Date.now()) {
  db.sessionRevocations =
    db.sessionRevocations && typeof db.sessionRevocations === "object"
      ? db.sessionRevocations : {};
  db.sessionEpochs =
    db.sessionEpochs && typeof db.sessionEpochs === "object"
      ? db.sessionEpochs : {};
  // v0.336 (bajo 86): tope por wallet; al superarlo se
  // colapsa a época (mata sesiones viejas) y se borran sus
  // revocaciones individuales: el ciclo challenge/sign/
  // revoke ya no infla los documentos sin límite.
  const mine = Object.entries(db.sessionRevocations)
    .filter(([, v]) => v && typeof v === "object" &&
      v.wallet === session.userId);
  if (all || mine.length >= 20) {
    db.sessionEpochs[session.userId] = nowMs;
    for (const [k] of mine) delete db.sessionRevocations[k];
  }
  db.sessionRevocations[sessionNonceHash(session.nonce, session.userId)] =
    { exp: session.expiresAt, wallet: session.userId };
  for (const [k, v] of Object.entries(db.sessionRevocations)) {
    const exp = typeof v === "number" ? v : Number(v && v.exp) || 0;
    if (exp <= nowMs) delete db.sessionRevocations[k];
  }
  for (const [k, at] of Object.entries(db.sessionEpochs)) {
    if (Number(at) + SESSION_MAX_TTL_MS <= nowMs)
      delete db.sessionEpochs[k];
  }
  return { revoked: true, all: all === true };
}

// Challenge de sesión emitido por el servidor (v0.220): el
// nonce y las fechas los pone el servidor ANTES de firmar,
// así una firma no puede guardarse con fecha futura para
// activarse tras una revocación total. El cliente pide el
// challenge, firma exactamente ese mensaje y el gate exige
// que el nonce exista, sea de esa wallet y que issuedAt sea
// el emitido. La primera presentación lo marca visto; las
// siguientes reutilizan la sesión hasta caducar/revocar.
const SESSION_CHALLENGE_TTL_MS = 10 * 60_000;
function sessionChallengeSecret() {
  const raw = process.env.GHORZUN_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!raw) return null;
  return crypto.createHash("sha256")
    .update(`ghorzun-session-challenge:${raw}`).digest();
}
function statelessChallengeNonce(address, issuedAt, expiresAt) {
  const secret = sessionChallengeSecret();
  if (!secret) return null;
  return crypto.createHmac("sha256", secret)
    .update(`${lower(address)}|${issuedAt}|${expiresAt}`)
    .digest("hex").slice(0, 32);
}
/** Challenge stateless (v0.326, medio 42): con secreto de
 *  servidor el nonce es HMAC y emitirlo NO toca el documento
 *  gold (antes cada sessionChallenge sin autenticar clonaba y
 *  stringificaba el documento entero vía mutateDb aunque el
 *  challenge fuera stateless). null sin secreto: vía DB. */
function issueSessionChallengeStateless(address, nowMs = Date.now()) {
  const issuedAt = nowMs;
  const expiresAt = issuedAt + SESSION_MAX_TTL_MS;
  const nonce = statelessChallengeNonce(address, issuedAt, expiresAt);
  return nonce ? { nonce, issuedAt, expiresAt } : null;
}
function issueSessionChallengeDb(db, address, nowMs = Date.now()) {
  const issuedAt = nowMs;
  const expiresAt = issuedAt + SESSION_MAX_TTL_MS;
  const stateless = statelessChallengeNonce(address, issuedAt, expiresAt);
  if (stateless) return { nonce: stateless, issuedAt, expiresAt };
  db.sessionChallenges =
    db.sessionChallenges && typeof db.sessionChallenges === "object"
      ? db.sessionChallenges : {};
  for (const [k, v] of Object.entries(db.sessionChallenges)) {
    if (!v || (v.expiresAt || 0) <= nowMs ||
        (!v.seenAt && (v.signBy || 0) <= nowMs))
      delete db.sessionChallenges[k];
  }
  const mine = Object.values(db.sessionChallenges)
    .filter((v) => v && v.userId === lower(address) && !v.seenAt);
  if (mine.length >= 3 ||
      Object.keys(db.sessionChallenges).length >= 2000)
    throw new Error("rate_limited: demasiados challenges, espera un minuto");
  const nonce = crypto.randomBytes(16).toString("hex");
  db.sessionChallenges[sessionNonceHash(nonce, address)] = {
    userId: lower(address), issuedAt, expiresAt,
    signBy: nowMs + SESSION_CHALLENGE_TTL_MS, seenAt: null,
  };
  return { nonce, issuedAt, expiresAt };
}
// Ronda 18 (sesión): sin grandfather. Un token stateless
// solo vale si ya se vio (seen registrado) o si se
// presenta por primera vez dentro de la ventana sign-by
// de 10 min desde su emisión, sea cual sea su fecha de
// emisión; los emitidos antes del registro seen deben
// volver a firmar.
function sessionSeenKey(session) {
  return sessionNonceHash(session.nonce, session.userId);
}
function peekSessionChallengeDb(db, session, nowMs = Date.now()) {
  const expected = statelessChallengeNonce(
    session.userId, session.issuedAt, session.expiresAt,
  );
  if (expected && expected === session.nonce) {
    // v0.593 (run-8): primera presentación dentro de 10 min
    // de emitido; después solo si ya se vio (seenAt).
    const seen = db.sessionSeen && typeof db.sessionSeen === "object"
      ? db.sessionSeen[sessionSeenKey(session)] : null;
    if (seen) return "seen";
    if (nowMs - session.issuedAt <= SESSION_CHALLENGE_TTL_MS)
      return "stateless";
    return null;
  }
  const challenges =
    db.sessionChallenges && typeof db.sessionChallenges === "object"
      ? db.sessionChallenges : {};
  const rec = challenges[sessionNonceHash(session.nonce, session.userId)];
  if (!rec || rec.userId !== session.userId) return null;
  if (rec.issuedAt !== session.issuedAt ||
      rec.expiresAt !== session.expiresAt) return null;
  if (rec.seenAt) return "seen";
  if (nowMs > (rec.signBy || 0)) return null;
  return "ok";
}
function checkSessionChallengeDb(db, session, nowMs = Date.now()) {
  const state = peekSessionChallengeDb(db, session, nowMs);
  if (state === "ok") {
    const rec = db.sessionChallenges[
      sessionNonceHash(session.nonce, session.userId)];
    if (rec) rec.seenAt = nowMs;
  }
  if (state === "stateless" || state === "ok") {
    db.sessionSeen = db.sessionSeen && typeof db.sessionSeen === "object"
      ? db.sessionSeen : {};
    db.sessionSeen[sessionSeenKey(session)] = {
      wallet: session.userId, seenAt: nowMs, exp: session.expiresAt,
    };
    for (const [k, v] of Object.entries(db.sessionSeen)) {
      if (!v || (v.exp || 0) <= nowMs) delete db.sessionSeen[k];
    }
  }
  return state;
}

// ------------------------------------------------------------------
// Identidad por wallet (v0.146): la sesión es un mensaje firmado
// con personal_sign por la extensión del navegador. Aquí se
// verifica recuperando la dirección de la firma (keccak-256 +
// secp256k1, sin dependencias ni servidor de terceros): nadie
// puede actuar como otra wallet sin su clave.
// Token v2: base64url(JSON {v:2,address,domain,nonce,
// issuedAt,expiresAt,signature}), caducidad 24 h.
// Mensaje firmado (el cliente lo construye igual):
//   Ghorzun login\nDomain: …\nWallet: 0x…\nNonce: …\nIssued: ISO\nExpires: ISO
// ------------------------------------------------------------------

const KECCAK_RC = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an,
  0x8000000080008000n, 0x000000000000808bn, 0x0000000080000001n,
  0x8000000080008081n, 0x8000000000008009n, 0x000000000000008an,
  0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n,
  0x8000000000008003n, 0x8000000000008002n, 0x8000000000000080n,
  0x000000000000800an, 0x800000008000000an, 0x8000000080008081n,
  0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
const KECCAK_RHO = [
  0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15,
  21, 8, 18, 2, 61, 56, 14,
];
const MASK64 = (1n << 64n) - 1n;

function keccakF(state) {
  const rot = (x, n) =>
    n === 0 ? x : ((x << BigInt(n)) | (x >> BigInt(64 - n))) & MASK64;
  for (let round = 0; round < 24; round++) {
    const at = (i) => state[i] ?? 0n;
    const c = [];
    for (let x = 0; x < 5; x++)
      c[x] = at(x) ^ at(x + 5) ^ at(x + 10) ^ at(x + 15) ^ at(x + 20);
    const d = [];
    for (let x = 0; x < 5; x++)
      d[x] = (c[(x + 4) % 5] ?? 0n) ^ rot(c[(x + 1) % 5] ?? 0n, 1);
    for (let x = 0; x < 5; x++)
      for (let y = 0; y < 5; y++) state[x + 5 * y] = at(x + 5 * y) ^ (d[x] ?? 0n);
    const b = new Array(25).fill(0n);
    for (let x = 0; x < 5; x++)
      for (let y = 0; y < 5; y++)
        b[y + 5 * ((2 * x + 3 * y) % 5)] = rot(
          at(x + 5 * y),
          KECCAK_RHO[x + 5 * y] ?? 0,
        );
    for (let x = 0; x < 5; x++)
      for (let y = 0; y < 5; y++)
        state[x + 5 * y] =
          (b[x + 5 * y] ?? 0n) ^
          (~(b[((x + 1) % 5) + 5 * y] ?? 0n) &
            MASK64 &
            (b[((x + 2) % 5) + 5 * y] ?? 0n));
    state[0] = at(0) ^ (KECCAK_RC[round] ?? 0n);
  }
}

/** keccak-256 de unos bytes -> 32 bytes. */
function keccak256(data) {
  const rate = 136;
  const state = new Array(25).fill(0n);
  const padded = new Uint8Array(Math.ceil((data.length + 1) / rate) * rate);
  padded.set(data);
  padded[data.length] = (padded[data.length] ?? 0) | 0x01;
  padded[padded.length - 1] = (padded[padded.length - 1] ?? 0) | 0x80;
  for (let off = 0; off < padded.length; off += rate) {
    for (let i = 0; i < rate / 8; i++) {
      let lane = 0n;
      for (let j = 7; j >= 0; j--)
        lane = (lane << 8n) | BigInt(padded[off + i * 8 + j] ?? 0);
      state[i] = (state[i] ?? 0n) ^ lane;
    }
    keccakF(state);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 4; i++) {
    let lane = state[i] ?? 0n;
    for (let j = 0; j < 8; j++) {
      out[i * 8 + j] = Number(lane & 0xffn);
      lane >>= 8n;
    }
  }
  return out;
}

function bytesToHex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex) {
  const clean = hex.replace(/^0x/, "");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++)
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

const SECP_P =
  0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
const SECP_N =
  0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const SECP_G = [
  0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,
  0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n,
];

function modPow(base, exp, mod) {
  let result = 1n;
  let b = ((base % mod) + mod) % mod;
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    b = (b * b) % mod;
    e >>= 1n;
  }
  return result;
}

function ecAdd(p1, p2) {
  if (!p1) return p2;
  if (!p2) return p1;
  const [x1, y1] = p1;
  const [x2, y2] = p2;
  let slope;
  if (x1 === x2) {
    if ((y1 + y2) % SECP_P === 0n) return null;
    slope =
      ((3n * x1 * x1) % SECP_P) * modPow(2n * y1, SECP_P - 2n, SECP_P) % SECP_P;
  } else {
    slope =
      (((y2 - y1) % SECP_P + SECP_P) % SECP_P) *
      modPow(((x2 - x1) % SECP_P + SECP_P) % SECP_P, SECP_P - 2n, SECP_P) %
      SECP_P;
  }
  const x3 = (((slope * slope - x1 - x2) % SECP_P) + SECP_P) % SECP_P;
  const y3 = (((slope * (x1 - x3) - y1) % SECP_P) + SECP_P) % SECP_P;
  return [x3, y3];
}

function ecMul(k, point) {
  let result = null;
  let addend = point;
  let scalar = k;
  while (scalar > 0n) {
    if (scalar & 1n) result = ecAdd(result, addend);
    addend = ecAdd(addend, addend);
    scalar >>= 1n;
  }
  return result;
}

/** Recupera la dirección que firmó un hash de 32 bytes con una
 *  firma ECDSA de 65 bytes (r, s, v). Null si no es válida. */
function recoverAddress(hash, signatureHex) {
  try {
    const sig = hexToBytes(String(signatureHex));
    if (sig.length !== 65) return null;
    const r = BigInt("0x" + bytesToHex(sig.subarray(0, 32)));
    const s = BigInt("0x" + bytesToHex(sig.subarray(32, 64)));
    let v = sig[64] ?? 0;
    if (v >= 27) v -= 27;
    if (v !== 0 && v !== 1) return null;
    if (r <= 0n || r >= SECP_N || s <= 0n || s >= SECP_N) return null;
    const x = r;
    const alpha = (modPow(x, 3n, SECP_P) + 7n) % SECP_P;
    let y = modPow(alpha, (SECP_P + 1n) / 4n, SECP_P);
    if (modPow(y, 2n, SECP_P) !== alpha) return null;
    if (Number(y & 1n) !== v) y = SECP_P - y;
    const z = BigInt("0x" + bytesToHex(hash));
    const rInv = modPow(r, SECP_N - 2n, SECP_N);
    const u1 = (((-z) % SECP_N) + SECP_N) * rInv % SECP_N;
    const u2 = s * rInv % SECP_N;
    const point = ecAdd(ecMul(u1, SECP_G), ecMul(u2, [x, y]));
    if (!point) return null;
    const pub = new Uint8Array(64);
    pub.set(hexToBytes(point[0].toString(16).padStart(64, "0")), 0);
    pub.set(hexToBytes(point[1].toString(16).padStart(64, "0")), 32);
    return "0x" + bytesToHex(keccak256(pub).subarray(12));
  } catch {
    return null;
  }
}

const SESSION_MAX_TTL_MS = 24 * 60 * 60 * 1000;
// Allow-list del SERVIDOR (v0.220, alto A5): el dominio
// firmado solo vale si está aquí o en SESSION_DOMAINS del
// entorno de despliegue. Origin/Referer los pone quien llama
// y NUNCA prueban dominio: una firma pedida en otro sitio no
// sirve aunque la petición declare ese Origin. localhost
// solo con SESSION_ALLOW_LOCALHOST=1 (desarrollo/tests).
const SESSION_DOMAINS = new Set([
  "orc-shelter.vercel.app",
  ...(process.env.SESSION_ALLOW_LOCALHOST === "1"
    ? ["localhost", "127.0.0.1"] : []),
  ...String(process.env.SESSION_DOMAINS || "")
    .split(",").map((x) => x.trim().toLowerCase()).filter(Boolean),
]);

/** Verifica el token de sesión v2 firmado por la wallet
 *  (v0.206): dominio + nonce + caducidad corta (24 h). Las
 *  sesiones v1 de 7 días ya no valen: hay que volver a firmar.
 *  El dominio firmado debe estar en la allow-list del
 *  servidor (SESSION_DOMAINS); Origin/Referer no cuentan.
 *  Devuelve
 *  { userId, domain, nonce, issuedAt, expiresAt }. */
function parseWalletToken(token, req) {
  if (!token || typeof token !== "string" || token.length > 8192)
    throw new Error("no_token");
  let payload;
  try {
    const b64 = token.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error("bad_token");
  }
  const address = String(payload?.address ?? "").toLowerCase();
  const domain = String(payload?.domain ?? "").toLowerCase();
  const nonce = String(payload?.nonce ?? "");
  const issuedAt = Number(payload?.issuedAt);
  const expiresAt = Number(payload?.expiresAt);
  const signature = payload?.signature;
  if (payload?.v !== 2 ||
      !/^0x[0-9a-f]{40}$/.test(address) ||
      !/^[a-z0-9.-]+$/.test(domain) || domain.includes("..") ||
      !/^[0-9a-f]{32}$/.test(nonce) ||
      !Number.isFinite(issuedAt) || !Number.isFinite(expiresAt) ||
      typeof signature !== "string")
    throw new Error("bad_token");
  void req;
  if (!SESSION_DOMAINS.has(domain))
    throw new Error("bad_domain");
  const now = Date.now();
  // Sin fechas futuras (v0.220): el nonce y la fecha los emite
  // el servidor (sessionChallenge); más de 60 s de adelanto
  // es una firma guardada para activar luego y se rechaza.
  if (issuedAt > now + 60_000) throw new Error("bad_token");
  if (expiresAt <= now) throw new Error("expired");
  if (expiresAt - issuedAt > SESSION_MAX_TTL_MS + 60_000)
    throw new Error("bad_token");
  return { userId: address, domain, nonce, issuedAt, expiresAt, signature };
}
// v0.314 (menos consumo Vercel): recuperar la dirección
// ECDSA en JS puro (BigInt) era el coste fijo de CADA
// petición. La firma de un token no cambia: se cachea el
// éxito por hash del token en la instancia (tope 1024).
// Caducidad y dominio se siguen comprobando al parsear y
// revocación/challenge en cada petición, como siempre.
const verifiedTokenCache = new Map();
// v0.326 (run-6, medios 37/51/58): caché NEGATIVA de firmas
// inválidas. Repetir el mismo token malo ya no fuerza una
// recuperación ECDSA pura en JS por petición: el fallo se
// recuerda 60 s por hash del token (tope LRU 1024).
const failedTokenCache = new Map();
function rememberFailedToken(cacheKey) {
  while (failedTokenCache.size >= 1024) {
    const oldest = failedTokenCache.keys().next().value;
    if (oldest === undefined) break;
    failedTokenCache.delete(oldest);
  }
  failedTokenCache.delete(cacheKey);
  failedTokenCache.set(cacheKey, Date.now() + 60_000);
}
function verifyParsedWalletToken(session) {
  const { userId: address, domain, nonce, issuedAt, expiresAt, signature } =
    session;
  const cacheKey = crypto.createHash("sha256")
    .update(`${address}|${domain}|${nonce}|${issuedAt}|${expiresAt}|${signature}`)
    .digest("hex");
  const failedUntil = failedTokenCache.get(cacheKey);
  if (failedUntil && failedUntil > Date.now())
    throw new Error("bad_signature");
  const cachedUntil = verifiedTokenCache.get(cacheKey);
  if (cachedUntil && cachedUntil > Date.now())
    return { userId: address, domain, nonce, issuedAt, expiresAt };
  const message = [
    "Ghorzun login",
    `Domain: ${domain}`,
    `Wallet: ${address}`,
    `Nonce: ${nonce}`,
    `Issued: ${new Date(issuedAt).toISOString()}`,
    `Expires: ${new Date(expiresAt).toISOString()}`,
  ].join("\n");
  const msgBytes = new TextEncoder().encode(message);
  const prefix = new TextEncoder().encode(
    `\x19Ethereum Signed Message:\n${msgBytes.length}`,
  );
  const joined = new Uint8Array(prefix.length + msgBytes.length);
  joined.set(prefix);
  joined.set(msgBytes, prefix.length);
  const hash = keccak256(joined);
  const recovered = recoverAddress(hash, signature);
  if (!recovered || recovered.toLowerCase() !== address) {
    rememberFailedToken(cacheKey);
    throw new Error("bad_signature");
  }
  while (verifiedTokenCache.size >= 1024) {
    const oldest = verifiedTokenCache.keys().next().value;
    if (oldest === undefined) break;
    verifiedTokenCache.delete(oldest);
  }
  verifiedTokenCache.set(cacheKey, expiresAt);
  return { userId: address, domain, nonce, issuedAt, expiresAt };
}
function verifyWalletToken(token, req) {
  return verifyParsedWalletToken(parseWalletToken(token, req));
}


// ------------------------------------------------------------------
// Prueba de propiedad de la cuenta anterior (migración v0.146):
// reclamar el id anterior no basta. El cliente envía el token
// de su sesión anterior guardado en el navegador y aquí se
// verifica UNA vez contra el emisor de aquella sesión (JWT
// ES256 contra su JWKS público, o intercambio del refresh
// token). Sin prueba válida no se migra saldo ni referidos a
// ninguna wallet. Es el único contacto con el proveedor
// anterior y solo durante la migración; jugar, conectar y
// firmar ya no dependen de él.
// ------------------------------------------------------------------

const LEGACY_APP_ID = "cmxwk1kdb00ih0ikzjmz2ie5f";
let legacyJwksCache = { keys: null, at: 0 };
// v0.336 (bajos 59/69/70/117): kids desconocidos en caché
// negativa y refresco forzado como mucho cada 60 s; la
// caché JWKS vive 60 s (clave rotada/revocada sale pronto).
const legacyUnknownKids = new Map();
let legacyJwksLastFetchAt = 0;

async function verifyLegacyProof(legacyUserId, proof) {
  if (!legacyUserId || !proof || typeof proof !== "string" ||
      proof.length > 8192) return false;
  try {
    const parts = proof.split(".");
    if (parts.length === 3) {
      const decode = (part) =>
        JSON.parse(
          Buffer.from(
            part.replace(/-/g, "+").replace(/_/g, "/"),
            "base64",
          ).toString("utf8"),
        );
      const header = decode(parts[0]);
      const payload = decode(parts[1]);
      if (header.alg !== "ES256") return false;
      if (payload.iss !== "privy.io" || payload.aud !== LEGACY_APP_ID)
        return false;
      if (payload.sub !== legacyUserId) return false;
      if (!payload.exp || payload.exp * 1000 <= Date.now()) return false;
      // JWKS (v0.220): caché corta, refresco forzado si el kid
      // no está (clave rotada/revocada deja de verificar en
      // cuanto sale del JWKS) y NUNCA fallback a keys[0] ni
      // caché de conjuntos vacíos/malformados.
      const fetchJwks = async (force = false) => {
        if (!force && legacyJwksCache.keys &&
            Date.now() - legacyJwksCache.at <= 60_000)
          return legacyJwksCache.keys;
        // Ronda 9: fail-closed sin fetch si el último intento
        // fue hace <60 s, aunque la caché esté vacía (un
        // JWKS caído/vacío no se reintenta en bucle ni se
        // verifica contra nada: devuelve null).
        // Ronda 10 (medio): como referrals, la caché solo
        // vale si tiene <60 s; una caché vieja (clave rotada
        // o revocada) no verifica aunque el último fetch
        // fallido sea reciente: se devuelve null.
        if (Date.now() - legacyJwksLastFetchAt < 60_000)
          return legacyJwksCache.keys &&
              Date.now() - legacyJwksCache.at <= 60_000
            ? legacyJwksCache.keys : null;
        legacyJwksLastFetchAt = Date.now();
        const res = await fetch(
          `https://auth.privy.io/api/v1/apps/${LEGACY_APP_ID}/jwks.json`,
          { signal: AbortSignal.timeout(8000), redirect: "error" },
        );
        if (!res.ok) return null;
        const data = await res.json().catch(() => null);
        const keys = data && Array.isArray(data.keys)
          ? data.keys.filter((k) => k && typeof k.kid === "string")
          : [];
        if (!keys.length) return null;
        legacyJwksCache = { keys, at: Date.now() };
        return keys;
      };
      if ((legacyUnknownKids.get(header.kid) || 0) > Date.now())
        return false;
      let keys = legacyJwksCache.keys;
      if (!keys || Date.now() - legacyJwksCache.at > 60_000)
        keys = await fetchJwks();
      if (!keys) return false;
      let jwk = keys.find((k) => k.kid === header.kid);
      if (!jwk) {
        keys = await fetchJwks(true);
        if (!keys) return false;
        jwk = keys.find((k) => k.kid === header.kid);
      }
      if (!jwk) {
        if (legacyUnknownKids.size >= 256) legacyUnknownKids.clear();
        legacyUnknownKids.set(header.kid, Date.now() + 60_000);
        return false;
      }
      const key = require("node:crypto").createPublicKey({
        key: jwk,
        format: "jwk",
      });
      return require("node:crypto").verify(
        "sha256",
        Buffer.from(`${parts[0]}.${parts[1]}`),
        { key, dsaEncoding: "ieee-p1363" },
        Buffer.from(parts[2].replace(/-/g, "+").replace(/_/g, "/"), "base64"),
      );
    }
    // Refresh token de la sesión anterior: intercambio único.
    const res = await fetch("https://auth.privy.io/api/v1/sessions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "privy-app-id": LEGACY_APP_ID,
      },
      body: JSON.stringify({ refresh_token: proof }),
      signal: AbortSignal.timeout(8000), redirect: "error",
    });
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    if (!data) return false;
    return (data.user && data.user.id) === legacyUserId ||
      data.user_id === legacyUserId ||
      data.id === legacyUserId;
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------
// Verificación on-chain (pura y testeable: tx + recibo + paquete)
// ------------------------------------------------------------------

/** Comprueba tx+recibo contra el paquete y las wallets del
 *  jugador: transferencia NATIVA de ETH a la tesorería por el
 *  monto exacto en wei. Devuelve { from } o lanza Error con
 *  código estable (el cliente lo muestra tal cual, con el hash
 *  para soporte). */
function verifyTransferTx({ tx, receipt, pkg, walletAddresses }) {
  if (!tx) throw new Error("tx_not_found: la transacción aún no se ve en la red");
  if (!receipt) throw new Error("tx_pending: la transacción aún no está confirmada");
  if (receipt.status !== "0x1")
    throw new Error("tx_reverted: la transacción falló on-chain");
  const from = lower(tx.from);
  if (!walletAddresses.map(lower).includes(from))
    throw new Error(
      "wrong_sender: el remitente no es tu wallet conectada",
    );
  if (lower(tx.to) !== lower(GOLD_CONFIG.treasury))
    throw new Error("wrong_destination: el destino no es la tesorería");
  if (receipt.to && lower(receipt.to) !== lower(GOLD_CONFIG.treasury))
    throw new Error("wrong_destination: el recibo no es a la tesorería");
  const input = lower(tx.input || tx.data || "0x");
  if (input !== "0x" && input !== "0x0")
    throw new Error(
      "wrong_calldata: no es una transferencia nativa de ETH (lleva calldata)",
    );
  let value;
  try {
    value = BigInt(tx.value || "0x0");
  } catch {
    throw new Error("wrong_amount: monto ilegible en la transacción");
  }
  // C1 (v0.183): eth=0 nunca acredita. Un paquete sin precio
  // fijo (v4) no puede verificarse como transferencia directa.
  if (value <= 0n || ethWei(pkg) <= 0n)
    throw new Error("wrong_amount: pago de 0 ETH no acredita oro");
  if (value !== ethWei(pkg))
    throw new Error(
      `wrong_amount: el monto no es el exacto del paquete (${pkg.eth} ETH)`,
    );
  return { from };
}

// Evento GoldPurchased(address,uint8,uint256,uint256,address,
// uint256,uint256) del contrato GhorzunGoldShop (contracts/).
const GOLD_PURCHASED_TOPIC =
  "0x3634e2d8c94c330cef3b53b8b205ef876c5b902e171d6bea8bb6c0faac9a4009";
// Índices de paquete en el contrato: 20 -> 0, 110 -> 1, 240 -> 2.
const CONTRACT_PACKAGE_INDEX = { oro_20: 0, oro_110: 1, oro_240: 2 };
// Precios viejos grabados en el V2 desplegado (antes del
// descuento v0.161): solo para acreditar compras V2
// anteriores aún sin verificar.
const LEGACY_V2_ETH = { oro_20: 0.1, oro_110: 0.55, oro_240: 1.2 };

/** Comprueba tx+recibo contra el contrato de cobro: llamada a
 *  buyGold desde la wallet autenticada, monto exacto y evento
 *  GoldPurchased con comprador, paquete, oro y pago exactos
 *  (el reparto tesorería/referidor debe sumar el pago). */
function verifyContractTx({ tx, receipt, pkg, buyerAddress, contractAddress }) {
  if (!tx) throw new Error("tx_not_found: la transacción aún no se ve en la red");
  if (!receipt) throw new Error("tx_pending: la transacción aún no está confirmada");
  if (receipt.status !== "0x1")
    throw new Error("tx_reverted: la transacción falló on-chain");
  const from = lower(tx.from);
  if (from !== lower(buyerAddress))
    throw new Error("wrong_sender: el remitente no es tu wallet conectada");
  const contract = lower(contractAddress || GOLD_CONFIG.contractAddressV2);
  if (lower(tx.to) !== contract)
    throw new Error("wrong_destination: el destino no es el contrato de cobro");
  let value;
  try {
    value = BigInt(tx.value || "0x0");
  } catch {
    throw new Error("wrong_amount: monto ilegible en la transacción");
  }
  if (value <= 0n || ethWei(pkg) <= 0n)
    throw new Error("wrong_amount: pago de 0 ETH no acredita oro");
  if (value !== ethWei(pkg))
    throw new Error(
      `wrong_amount: el monto no es el exacto del paquete (${pkg.eth} ETH)`,
    );
  const index = pkg.contractIndex ?? CONTRACT_PACKAGE_INDEX[pkg.id];
  const log = (receipt.logs || []).find(
    (entry) =>
      entry &&
      lower(entry.address) === contract &&
      Array.isArray(entry.topics) &&
      lower(entry.topics[0]) === GOLD_PURCHASED_TOPIC,
  );
  if (!log)
    throw new Error("wrong_event: no se ve la compra del contrato en el recibo");
  const topicAddress = (topic) => "0x" + lower(topic).slice(-40);
  if (topicAddress(log.topics[1]) !== from)
    throw new Error("wrong_event: el comprador del evento no es tu wallet");
  if (BigInt(log.topics[2] || "0x0") !== BigInt(index))
    throw new Error("wrong_event: el paquete del evento no coincide");
  const words = String(log.data || "0x").replace(/^0x/, "");
  const word = (i) => BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"));
  const gold = word(0);
  const paidWei = word(1);
  const referralWei = word(2);
  const treasuryWei = word(3);
  if (gold !== BigInt(pkg.gold) || paidWei !== value)
    throw new Error("wrong_event: oro o pago del evento no coinciden");
  if (referralWei + treasuryWei !== paidWei)
    throw new Error("wrong_event: el reparto del evento no suma el pago");
  return { from, referrer: topicAddress(log.topics[3]) };
}

// Eventos del prototipo V4 (v0.173, keccak256 de la firma).
const PACKAGE_PURCHASED_TOPIC =
  "0x83ca2120cc59c1759ed439e57dc1e4989bd2d65776fd35c7949a7dd6aa53818d";
const GOLD_BURNED_ITEM_TOPIC =
  "0x31127fc9f8e6fba8c6205a760f8f73d3c8e8762f167263735625f338ee41c25e";
const GOLD_BURNED_UPGRADE_TOPIC =
  "0x60bf00e93951d499cda9bd16ad6fcf126032c9fa32a00e77427ae8bf3cba16cd";
const SMELTERY_MINTED_TOPIC =
  "0x57d2340f8ce345f35336c52d6d8171c4d91d678ecaec46faf1ccbb5fa1ee0c00";
const GOLD_MINTED_TOPIC =
  "0xdb3afa843be15594016ef9e8b59dee2391602b675f3aeab0d50d03ba69d7ade1";
// Eventos del contrato V5 activo (v0.184, keccak256 de la firma).
const PACKAGE_PURCHASED_V5_TOPIC =
  "0x24bcf35801492deaaffe02d2f0b29bb969a344dc941a5896bceb646cd3060e86";
const GOLD_SOLD_V5_TOPIC =
  "0x90e95ce8f311b71e262a84727f7d03aea76594213202e4c1d47d281f001db71a";
// GoldSold V6 (v0.208): bruto, comisión 30% y neto explícitos.
const GOLD_SOLD_V6_TOPIC =
  "0xd7b6ba0a3a9d00ddd37c58e435fc2644bbae4a3a03438ffdd08fa9ea723bf1d2";
const GOLD_BURNED_ITEM_V5_TOPIC =
  "0x8b2997cc6fdd0835707d778bdb391d1bc3694be74e8becf9e2cd6d1a74107928";
const GOLD_BURNED_UPGRADE_V5_TOPIC =
  "0x477fe202426d048cf4f1aabd9a49a4a35b9ca16eb78675ede09409002e0c339d";
const GOLD_BURNED_UPKEEP_V5_TOPIC =
  "0x4c32dfcd5a149658cf4cce2cf786b22c38c2df730cff9c890c6a218f1ccd9bdd";
const GOLD_BURNED_STEAL_V5_TOPIC =
  "0x6cd4f6e5804bf883864fccb792f0f186dfd194e6afacc3f8a519e41c208e4fdd";
const EARNED_MINTED_V5_TOPIC =
  "0x4f490ea9142bafb1a73353af77657b0d35f52f3184487fa177b2de15ccb76ab3";
const MIGRATION_CLAIMED_V5_TOPIC =
  "0xdc119af32a8db82f48d6cf3d8347399c4253fb47b8313c43afd4af6243b4a54c";
// BankV4 (v0.360, sin desplegar): compra/venta en USDC.
const PACKAGE_PURCHASED_USDC_TOPIC =
  "0x1927284c4f16f80428cacc663f1908f7920a37ca03a9d2a35b26163b0841d8fa";
const GOLD_SOLD_USDC_TOPIC =
  "0xefb2164090baedd49757dce22712caf557b4ac3c41c101fa0fbbd41bce343c0a";

/** Comprueba una compra V4: buyPackage desde la wallet
 *  autenticada y evento PackagePurchased exacto (comprador,
 *  paquete, oro minteado = paquete, coste <= pagado y reparto
 *  60/30/10 que suma el coste). El precio flota: no hay monto
 *  fijo que exigir, manda el evento. */
function verifyV4Tx({ tx, receipt, pkg, buyerAddress }) {
  if (!tx) throw new Error("tx_not_found: la transacción aún no se ve en la red");
  if (!receipt) throw new Error("tx_pending: la transacción aún no está confirmada");
  if (receipt.status !== "0x1")
    throw new Error("tx_reverted: la transacción falló on-chain");
  const from = lower(tx.from);
  if (from !== lower(buyerAddress))
    throw new Error("wrong_sender: el remitente no es tu wallet conectada");
  const contract = lower(GOLD_CONFIG.economyAddressV4);
  if (lower(tx.to) !== contract)
    throw new Error("wrong_destination: el destino no es el contrato V4");
  let value;
  try {
    value = BigInt(tx.value || "0x0");
  } catch {
    throw new Error("wrong_amount: monto ilegible en la transacción");
  }
  const index = pkg.contractIndex ?? CONTRACT_PACKAGE_INDEX[pkg.id];
  const topicAddress = (topic) => "0x" + lower(topic).slice(-40);
  // Todos los logs coincidentes (v0.206): una tx con varias
  // compras del mismo paquete acredita la suma, no solo la
  // primera; logs de otro comprador/paquete no cuentan.
  const logs = (receipt.logs || []).filter(
    (entry) =>
      entry &&
      lower(entry.address) === contract &&
      Array.isArray(entry.topics) &&
      lower(entry.topics[0]) === PACKAGE_PURCHASED_TOPIC &&
      topicAddress(entry.topics[1]) === from &&
      BigInt(entry.topics[2] || "0x0") === BigInt(index),
  );
  if (!logs.length)
    throw new Error("wrong_event: no se ve la compra V4 en el recibo");
  let goldMinted = 0n;
  let costWei = 0n;
  for (const log of logs) {
    const words = String(log.data || "0x").replace(/^0x/, "");
    const word = (i) => BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"));
    if (word(0) !== BigInt(Math.round(pkg.gold * 1_000_000)) * 10n ** 12n)
      throw new Error("wrong_event: el oro minteado no coincide con el paquete");
    if (word(2) + word(3) + word(4) !== word(1))
      throw new Error("wrong_event: el reparto 60/30/10 no suma el coste");
    goldMinted += word(0);
    costWei += word(1);
  }
  if (value <= 0n || costWei <= 0n || costWei > value)
    throw new Error("wrong_amount: el coste del evento supera lo pagado");
  return {
    from, paidEth: Number(costWei) / 1e18, costWei,
    goldTotal: Number(goldMinted) / 1e18,
  };
}

/** Comprueba una compra V5 (v0.184): buyPackage desde la
 *  wallet autenticada y evento PackagePurchased exacto
 *  (comprador, paquete, oro minteado = paquete, coste <=
 *  pagado y reparto liquidez+tesorería+fundador+referido que
 *  suma el coste, con el descuento ya aplicado en cadena).
 *  El precio flota: manda el evento, no un monto fijo. */
function verifyV5Tx({ tx, receipt, pkg, buyerAddress, contractAddress, label }) {
  if (!tx) throw new Error("tx_not_found: la transacción aún no se ve en la red");
  if (!receipt) throw new Error("tx_pending: la transacción aún no está confirmada");
  if (receipt.status !== "0x1")
    throw new Error("tx_reverted: la transacción falló on-chain");
  const from = lower(tx.from);
  if (from !== lower(buyerAddress))
    throw new Error("wrong_sender: el remitente no es tu wallet conectada");
  const contract = lower(contractAddress || GOLD_CONFIG.economyAddressV5);
  if (lower(tx.to) !== contract)
    throw new Error(
      `wrong_destination: el destino no es el contrato ${label || "V5"}`,
    );
  let value;
  try {
    value = BigInt(tx.value || "0x0");
  } catch {
    throw new Error("wrong_amount: monto ilegible en la transacción");
  }
  const index = pkg.contractIndex ?? CONTRACT_PACKAGE_INDEX[pkg.id];
  const topicAddress = (topic) => "0x" + lower(topic).slice(-40);
  // Todos los logs coincidentes (v0.206), como en V4.
  const logs = (receipt.logs || []).filter(
    (entry) =>
      entry &&
      lower(entry.address) === contract &&
      Array.isArray(entry.topics) &&
      lower(entry.topics[0]) === PACKAGE_PURCHASED_V5_TOPIC &&
      topicAddress(entry.topics[1]) === from &&
      BigInt(entry.topics[2] || "0x0") === BigInt(index),
  );
  if (!logs.length)
    throw new Error(
      `wrong_event: no se ve la compra ${label || "V5"} en el recibo`,
    );
  let goldMinted = 0n;
  let costWei = 0n;
  for (const log of logs) {
    const words = String(log.data || "0x").replace(/^0x/, "");
    const word = (i) => BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"));
    if (word(0) !== BigInt(Math.round(pkg.gold * 1_000_000)) * 10n ** 12n)
      throw new Error("wrong_event: el oro minteado no coincide con el paquete");
    if (word(2) + word(3) + word(4) + word(5) !== word(1))
      throw new Error("wrong_event: el reparto 60/30/10 no suma el coste");
    goldMinted += word(0);
    costWei += word(1);
  }
  if (value <= 0n || costWei <= 0n || costWei > value)
    throw new Error("wrong_amount: el coste del evento supera lo pagado");
  return {
    from,
    paidEth: Number(costWei) / 1e18,
    costWei,
    goldTotal: Number(goldMinted) / 1e18,
    referrer: topicAddress(logs[0].topics[3]),
  };
}

/** Comprueba una compra V6 (v0.208): mismo evento
 *  PackagePurchased exacto que el V5, destino = la economía
 *  V6. Legacy desde la v0.221: solo bloques anteriores a la
 *  activación del V7. La V6 abandonada no acredita nada. */
function verifyV6Tx({ tx, receipt, pkg, buyerAddress }) {
  return verifyV5Tx({
    tx, receipt, pkg, buyerAddress,
    contractAddress: GOLD_CONFIG.economyAddressV6,
    label: "V6",
  });
}

/** Comprueba una compra V7 legacy (v0.221): mismo evento
 *  PackagePurchased exacto, destino = la economía V7. Solo
 *  se honra con bloque anterior al Banco (v0.232). */
function verifyV7Tx({ tx, receipt, pkg, buyerAddress }) {
  return verifyV5Tx({
    tx, receipt, pkg, buyerAddress,
    contractAddress: GOLD_CONFIG.economyAddressV7,
    label: "V7",
  });
}

/** Comprueba una compra en el Banco activo (v0.232): mismo
 *  evento PackagePurchased exacto, destino = GhorzunBank;
 *  el oro se acredita al saldo único del comprador. */
function verifyBankPackageTx({ tx, receipt, pkg, buyerAddress }) {
  return verifyV5Tx({
    tx, receipt, pkg, buyerAddress,
    contractAddress: activeBankAddress(),
    label: "Banco",
  });
}

/** Comprueba una compra en USDC en BankV4 (v0.360): destino
 *  BankV4 activo, remitente autenticado, tx.value == 0 y
 *  evento PackagePurchasedUsdc exacto (comprador, paquete,
 *  oro = paquete, reparto 60/30/10 + referido que suma el
 *  coste USDC). El coste lo da el evento (curva ETH
 *  convertida con ETH/USD en cadena). */
function verifyBankUsdcTx({ tx, receipt, pkg, buyerAddress }) {
  if (!bankUsdcActive())
    throw new Error("usdc_not_active: USDC aún no está activo");
  if (!tx) throw new Error("tx_not_found: la transacción aún no se ve en la red");
  if (!receipt) throw new Error("tx_pending: la transacción aún no está confirmada");
  if (receipt.status !== "0x1")
    throw new Error("tx_reverted: la transacción falló on-chain");
  const from = lower(tx.from);
  if (from !== lower(buyerAddress))
    throw new Error("wrong_sender: el remitente no es tu wallet conectada");
  const contract = lower(activeBankAddress());
  if (lower(tx.to) !== contract)
    throw new Error("wrong_destination: el destino no es el Banco USDC activo");
  let value;
  try {
    value = BigInt(tx.value || "0x0");
  } catch {
    throw new Error("wrong_amount: monto ilegible en la transacción");
  }
  if (value !== 0n)
    throw new Error("wrong_amount: una compra USDC no lleva ETH");
  const index = pkg.contractIndex;
  const topicAddress = (topic) => "0x" + lower(topic).slice(-40);
  const logs = (receipt.logs || []).filter(
    (entry) =>
      entry &&
      lower(entry.address) === contract &&
      Array.isArray(entry.topics) &&
      lower(entry.topics[0]) === PACKAGE_PURCHASED_USDC_TOPIC &&
      topicAddress(entry.topics[1]) === from &&
      BigInt(entry.topics[2] || "0x0") === BigInt(index),
  );
  if (!logs.length)
    throw new Error("wrong_event: no se ve la compra USDC en el recibo");
  let goldMinted = 0n;
  let costUsdc = 0n;
  for (const log of logs) {
    const words = String(log.data || "0x").replace(/^0x/, "");
    const word = (i) => BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"));
    if (word(0) !== BigInt(Math.round(pkg.gold * 1_000_000)) * 10n ** 12n)
      throw new Error("wrong_event: el oro acreditado no coincide con el paquete");
    if (word(2) + word(3) + word(4) + word(5) !== word(1))
      throw new Error("wrong_event: el reparto 60/30/10 no suma el coste USDC");
    if (word(1) <= 0n)
      throw new Error("wrong_event: coste USDC cero");
    goldMinted += word(0);
    costUsdc += word(1);
  }
  return {
    from,
    paidUsdc: Number(costUsdc) / 1e6,
    goldTotal: Number(goldMinted) / 1e18,
    referrer: topicAddress(logs[0].topics[3]),
  };
}

/** JSON-RPC contra Base Sepolia (v0.206): fallback entre
 *  tres RPC públicos con timeout por intento; un RPC caído o
 *  lento ya no tumba la verificación. Lanza solo si todos
 *  fallan. deps.rpcFetch permite probar el fallback. */
async function readBodyCapped(res, cap) {
  const declared = Number(res.headers.get("content-length") || 0);
  if (declared > cap) throw new Error("rpc_response_too_large");
  if (!res.body || typeof res.body.getReader !== "function") {
    const text = await res.text();
    if (text.length > cap) throw new Error("rpc_response_too_large");
    return text;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > cap) {
      await reader.cancel().catch(() => undefined);
      throw new Error("rpc_response_too_large");
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString("utf8");
}
async function rpcOnce(url, method, params, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    // v0.460 (run-7 #27): cuerpo acotado en streaming; un RPC
    // comprometido no infla memoria con una respuesta gigante.
    const text = await readBodyCapped(res, 4 * 1024 * 1024);
    let data = null;
    try { data = JSON.parse(text); } catch { data = null; }
    if (!res.ok || !data || data.error) {
      // v0.473: conservar el selector del revert
      // (CapExceeded 0xa4875a49, Insufficient 0x1dc930eb,
      // Paused 0x9e87fac8) para decidir/explicar sin adivinar.
      const revertData = data && data.error &&
          typeof data.error.data === "string" &&
          /^0x[0-9a-fA-F]{8,}$/.test(data.error.data)
        ? ` ${data.error.data.slice(0, 10).toLowerCase()}` : "";
      throw new Error(
        `rpc_${method}: ${(data && data.error && data.error.message) || res.status}${revertData}`,
      );
    }
    return data.result;
  } finally {
    clearTimeout(timer);
  }
}

/** Lote JSON-RPC (v0.314): varias lecturas en un solo POST
 *  por endpoint, con el mismo fallback que rpc(). Con
 *  deps.rpcFetch (tests) cae a llamadas individuales. */
async function rpcBatch(calls, deps = {}) {
  if (deps.rpcFetch)
    return Promise.all(calls.map(([method, params]) =>
      rpc(method, params, deps)));
  const urls = Array.isArray(deps.rpcUrls) && deps.rpcUrls.length
    ? deps.rpcUrls
    : GOLD_CONFIG.rpcUrls;
  const batchOn = async (url) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(),
      deps.rpcTimeoutMs ?? 8000);
    try {
      const res = await fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(calls.map(([method, params], i) => ({
          jsonrpc: "2.0", id: i + 1, method, params,
        }))),
      });
      const text = await readBodyCapped(res, 4 * 1024 * 1024);
      let data = null;
      try { data = JSON.parse(text); } catch { data = null; }
      if (!res.ok) throw new Error(`rpc_batch: ${res.status}`);
      if (!Array.isArray(data)) throw new Error("rpc_batch: no array");
      const byId = new Map(data.map((r) => [r && r.id, r]));
      return calls.map((_, i) => {
        const entry = byId.get(i + 1);
        if (!entry || entry.error) {
          const revertData = entry && entry.error &&
              typeof entry.error.data === "string" &&
              /^0x[0-9a-fA-F]{8,}$/.test(entry.error.data)
            ? ` ${entry.error.data.slice(0, 10).toLowerCase()}` : "";
          throw new Error(
            `rpc_batch: ${(entry && entry.error && entry.error.message) || "sin respuesta"}${revertData}`);
        }
        return entry.result;
      });
    } finally {
      clearTimeout(timer);
    }
  };
  // v0.460 (run-7 #27): lote en 2 endpoints y acuerdo por
  // llamada (eth_call: par que acuerda o mínimo conservador).
  if (urls.length >= 2 && !deps.rpcSingle) {
    let settled = await Promise.allSettled(urls.slice(0, 2).map(batchOn));
    let oks = settled.filter((r) => r.status === "fulfilled")
      .map((r) => r.value);
    if (oks.length < 2 && urls.length > 2) {
      settled = await Promise.allSettled(urls.slice(2).map(batchOn));
      oks = oks.concat(settled.filter((r) => r.status === "fulfilled")
        .map((r) => r.value));
    }
    if (oks.length >= 2) {
      return calls.map((_, i) => {
        const vals = oks.map((o) => o[i]);
        const canon = vals.map((v) => JSON.stringify(v ?? null));
        for (let j = 0; j < canon.length; j++)
          if (canon.filter((c) => c === canon[j]).length >= 2)
            return vals[j];
        if (vals.every((v) =>
            typeof v === "string" && /^0x[0-9a-fA-F]{1,64}$/.test(v))) {
          let min = null;
          for (const v of vals) {
            const n = BigInt(v);
            if (min === null || n < min) min = n;
          }
          return "0x" + min.toString(16).padStart(64, "0");
        }
        throw new Error("rpc_quorum: lote en desacuerdo");
      });
    }
    if (oks.length === 1 && deps.rpcAllowSingleQuorum) return oks[0];
    throw new Error("rpc_quorum: sin acuerdo de 2 endpoints en lote");
  }
  let lastError = null;
  for (const url of urls) {
    try { return await batchOn(url); } catch (err) { lastError = err; }
  }
  throw lastError ?? new Error("rpc_unavailable");
}

async function rpc(method, params, deps = {}) {
  const urls = Array.isArray(deps.rpcUrls) && deps.rpcUrls.length
    ? deps.rpcUrls
    : GOLD_CONFIG.rpcUrls;
  const callOne = async (url) => {
    const result = deps.rpcFetch
      ? await deps.rpcFetch(url, method, params)
      : await rpcOnce(url, method, params, deps.rpcTimeoutMs ?? 8000);
    if (method === "eth_chainId" &&
        parseInt(String(result), 16) !== GOLD_CONFIG.chainId)
      throw new Error(`wrong_chain: RPC en cadena ${result}`);
    return result;
  };
  // v0.460 (run-7 #27): lecturas que acreditan valor exigen
  // acuerdo de >=2 endpoints independientes; el primer RPC
  // público que responde ya no manda solo. Bloque concreto,
  // tx y recibo son inmutables: acuerdo exacto. eth_call en
  // "latest" puede diferir por cabeza: vale un par que acuerda
  // o, en uint256 único, el mínimo (conservador). Enviar tx y
  // lecturas de operator (nonce/gas) siguen primer éxito.
  const quorumExact = method === "eth_getTransactionByHash" ||
    method === "eth_getTransactionReceipt" ||
    method === "eth_getLogs" ||
    (method === "eth_getBlockByNumber" &&
      params && params[0] !== "latest" && params[0] !== "pending");
  const quorumCall = method === "eth_call" ||
    method === "eth_getTransactionCount";
  if ((quorumExact || quorumCall) && urls.length >= 2 &&
      !deps.rpcSingle) {
    let settled = await Promise.allSettled(urls.slice(0, 2).map(callOne));
    let oks = settled.filter((r) => r.status === "fulfilled")
      .map((r) => r.value);
    // v0.508: el acuerdo se juzga por los campos que
    // acreditan valor, no por el JSON entero: cada RPC
    // añade campos propios al recibo/tx (daFootprint…,
    // l1Fee…) y comparar todo hacía que el quórum no
    // acordara nunca y la compra 1 clic quedara «pendiente»
    // hasta agotar el plazo aunque la tx ya estaba minada.
    const canonOf = (v) => {
      if (!v || typeof v !== "object")
        return JSON.stringify(v ?? null);
      if (method === "eth_getTransactionReceipt")
        return JSON.stringify({
          transactionHash: lower(v.transactionHash || ""),
          blockNumber: v.blockNumber || null,
          status: v.status || null,
          from: lower(v.from || ""), to: lower(v.to || ""),
          logs: (Array.isArray(v.logs) ? v.logs : []).map((l) => ({
            address: lower(l.address || ""),
            topics: (l.topics || []).map((t) => lower(t)),
            data: lower(l.data || "0x"),
          })),
        });
      if (method === "eth_getTransactionByHash")
        return JSON.stringify({
          hash: lower(v.hash || ""), from: lower(v.from || ""),
          to: lower(v.to || ""), value: v.value || null,
          input: lower(v.input || v.data || "0x"),
          blockNumber: v.blockNumber || null,
        });
      return JSON.stringify(v);
    };
    const hasPair = () => {
      // v0.509: en recibo/tx el par debe ser de valores
      // presentes; null/null no corta la consulta al resto.
      const vals = quorumExact
        ? oks.filter((v) => v !== null && v !== undefined)
        : oks;
      const canon = vals.map(canonOf);
      return canon.some((c) => canon.filter((x) => x === c).length >= 2);
    };
    if (!hasPair() && urls.length > 2) {
      settled = await Promise.allSettled(urls.slice(2).map(callOne));
      oks = oks.concat(settled.filter((r) => r.status === "fulfilled")
        .map((r) => r.value));
    }
    if (oks.length >= 2) {
      // v0.509: en recibo/tx un null es «aún no lo veo», no
      // un valor en conflicto: dos null ya no forman quórum
      // que tape un recibo real de otro endpoint, y un solo
      // recibo sin pareja sigue sin acreditar (se reintenta).
      if (quorumExact) {
        const present = oks.filter((v) => v !== null && v !== undefined);
        if (present.length === 0) return null;
        const canonP = present.map(canonOf);
        for (let i = 0; i < canonP.length; i++)
          if (canonP.filter((c) => c === canonP[i]).length >= 2)
            return present[i];
        throw new Error(`rpc_quorum: endpoints en desacuerdo en ${method}`);
      }
      const canon = oks.map(canonOf);
      for (let i = 0; i < canon.length; i++)
        if (canon.filter((c) => c === canon[i]).length >= 2)
          return oks[i];
      if (quorumCall && oks.every((v) =>
          typeof v === "string" && /^0x[0-9a-fA-F]{1,64}$/.test(v))) {
        let min = null;
        for (const v of oks) {
          const n = BigInt(v);
          if (min === null || n < min) min = n;
        }
        return "0x" + min.toString(16).padStart(64, "0");
      }
      throw new Error(`rpc_quorum: endpoints en desacuerdo en ${method}`);
    }
    if (oks.length === 1 && deps.rpcAllowSingleQuorum)
      return oks[0];
    throw new Error(`rpc_quorum: sin acuerdo de 2 endpoints en ${method}`);
  }
  if (method === "eth_blockNumber" && urls.length >= 2 &&
      !deps.rpcSingle) {
    const settled = await Promise.allSettled(urls.map(callOne));
    const oks = settled.filter((r) => r.status === "fulfilled")
      .map((r) => parseInt(String(r.value), 16))
      .filter(Number.isFinite);
    if (oks.length >= 2)
      return "0x" + Math.min(...oks).toString(16);
    if (oks.length === 1 && deps.rpcAllowSingleQuorum)
      return "0x" + oks[0].toString(16);
    throw new Error("rpc_quorum: sin acuerdo de 2 endpoints en eth_blockNumber");
  }
  let lastError = null;
  for (const url of urls) {
    try {
      return await callOne(url);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError ?? new Error("rpc_unavailable");
}

/** ¿Recibo con confirmaciones seguras? (v0.206) Al menos
 *  SAFE_CONFIRMATIONS incluyendo el bloque del recibo; sin
 *  último bloque legible no se acredita todavía. */
async function receiptConfirmed(receipt, deps = {}) {
  const block = parseInt(String(receipt?.blockNumber ?? "0x0"), 16);
  if (!block) return false;
  try {
    const latest = parseInt(String(await rpc("eth_blockNumber", [], deps)), 16);
    return Number.isFinite(latest) &&
      latest - block + 1 >= SAFE_CONFIRMATIONS;
  } catch {
    return false;
  }
}

// Selectores de packageGold(uint8) / packagePrice(uint8) del
// V3 (keccak256 de la firma, verificados con cast sig).
const PACKAGE_GOLD_SELECTOR = "0xfa7c0d3a";
const PACKAGE_PRICE_SELECTOR = "0xd90f64cc";

/** Lee un paquete del contrato V3 (oro y precio exacto en
 *  wei) para verificar una compra "contract:<índice>". */
async function fetchChainPackage(index, deps = {}) {
  const contract = GOLD_CONFIG.contractAddressV3;
  if (!contract) throw new Error("bad_package");
  const arg = index.toString(16).padStart(64, "0");
  const [goldHex, priceHex] = await Promise.all([
    rpc("eth_call", [{ to: contract, data: PACKAGE_GOLD_SELECTOR + arg }, "latest"], deps),
    rpc("eth_call", [{ to: contract, data: PACKAGE_PRICE_SELECTOR + arg }, "latest"], deps),
  ]);
  const gold = Number(BigInt(goldHex || "0x0"));
  const priceWei = BigInt(priceHex || "0x0");
  if (!gold || priceWei <= 0n) throw new Error("bad_package");
  return {
    id: `contract:${index}`,
    gold,
    eth: Number(priceWei) / 1e18,
    priceWei,
    contractIndex: index,
  };
}

const V4_PACKAGES_SELECTOR = "0xc216212a"; // packages(uint256)

/** Lee un paquete del V4 (oro en wei, activo) para verificar
 *  una compra "v4:<índice>"; el precio lo da el evento. */
async function fetchV4Package(index, deps = {}) {
  const arg = index.toString(16).padStart(64, "0");
  const hex = await rpc("eth_call", [
    { to: GOLD_CONFIG.economyAddressV4, data: V4_PACKAGES_SELECTOR + arg },
    "latest",
  ], deps);
  const words = String(hex || "0x").replace(/^0x/, "");
  const word = (i) => BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"));
  const gold = Number(word(0)) / 1e18;
  if (!(gold > 0) || gold > 100000 || word(1) !== 1n)
    throw new Error("bad_package");
  return { id: `v4:${index}`, gold, eth: 0, contractIndex: index, v4: true };
}

const V5_PACKAGES_SELECTOR = "0xc216212a"; // packages(uint256)

/** Lee un paquete del V5 (oro en wei, descuento bps, activo)
 *  para verificar una compra "v5:<índice>"; el coste exacto
 *  con descuento lo da el evento PackagePurchased. */
async function fetchV5Package(index, deps = {}) {
  const arg = index.toString(16).padStart(64, "0");
  const hex = await rpc("eth_call", [
    { to: GOLD_CONFIG.economyAddressV5, data: V5_PACKAGES_SELECTOR + arg },
    "latest",
  ], deps);
  const words = String(hex || "0x").replace(/^0x/, "");
  const word = (i) => BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"));
  const gold = Number(word(0)) / 1e18;
  const discountBps = Number(word(1));
  if (!(gold > 0) || gold > 100000 || discountBps > 3000 || word(2) !== 1n)
    throw new Error("bad_package");
  return {
    id: `v5:${index}`, gold, eth: 0, contractIndex: index,
    v5: true, discountBps,
  };
}

/** Lee un paquete de la V6 legacy (oro en wei, descuento
 *  bps, activo) para verificar una compra "v6:<índice>". */
async function fetchV6Package(index, deps = {}) {
  const arg = index.toString(16).padStart(64, "0");
  const hex = await rpc("eth_call", [
    { to: GOLD_CONFIG.economyAddressV6, data: V5_PACKAGES_SELECTOR + arg },
    "latest",
  ], deps);
  const words = String(hex || "0x").replace(/^0x/, "");
  const word = (i) => BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"));
  const gold = Number(word(0)) / 1e18;
  const discountBps = Number(word(1));
  if (!(gold > 0) || gold > 100000 || discountBps > 3000 || word(2) !== 1n)
    throw new Error("bad_package");
  return {
    id: `v6:${index}`, gold, eth: 0, contractIndex: index,
    v6: true, discountBps,
  };
}

/** Lee un paquete de la V7 legacy (oro en wei, descuento
 *  bps, activo) para verificar una compra "v7:<índice>". */
async function fetchV7Package(index, deps = {}) {
  const arg = index.toString(16).padStart(64, "0");
  const hex = await rpc("eth_call", [
    { to: GOLD_CONFIG.economyAddressV7, data: V5_PACKAGES_SELECTOR + arg },
    "latest",
  ], deps);
  const words = String(hex || "0x").replace(/^0x/, "");
  const word = (i) => BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"));
  const gold = Number(word(0)) / 1e18;
  const discountBps = Number(word(1));
  if (!(gold > 0) || gold > 100000 || discountBps > 3000 || word(2) !== 1n)
    throw new Error("bad_package");
  return {
    id: `v7:${index}`, gold, eth: 0, contractIndex: index,
    v7: true, discountBps,
  };
}

/** Lee un paquete del Banco activo (oro en wei, descuento
 *  bps, activo) para verificar una compra "bank:<índice>". */
async function fetchBankPackage(index, deps = {}, currency = "ETH") {
  if (currency === "USDC" && !bankUsdcActive())
    throw new Error("usdc_not_active: USDC aún no está activo");
  const arg = index.toString(16).padStart(64, "0");
  const hex = await rpc("eth_call", [
    { to: activeBankAddress(), data: V5_PACKAGES_SELECTOR + arg },
    "latest",
  ], deps);
  const words = String(hex || "0x").replace(/^0x/, "");
  const word = (i) => BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"));
  const gold = Number(word(0)) / 1e18;
  const discountBps = Number(word(1));
  if (!(gold > 0) || gold > 100000 || discountBps > 3000 || word(2) !== 1n)
    throw new Error("bad_package");
  return {
    id: currency === "USDC" ? `bank-usdc:${index}` : `bank:${index}`,
    gold, eth: 0, contractIndex: index,
    bank: true, discountBps, currency,
  };
}

/** Verifica el pago contra la red (Base Sepolia): cadena,
 *  transacción y recibo por RPC público.
 *  C1/A3 (v0.183) + v0.184: enruta por TIPO de paquete,
 *  nunca por destino. v5:<i> solo acredita buyPackage al V5
 *  con su evento exacto (una transferencia de 0 ETH a la
 *  tesorería declarando v5:2 acredita 0). v4:<i> es legacy:
 *  solo buyPackage al V4 con bloque anterior al corte V4.
 *  contract:<i> solo buyGold al V3 y oro_* solo
 *  tesorería/V3/V2, y únicamente para pagos anteriores al
 *  corte legacy con monto/evento exactos. */
async function verifyOnChain(txHash, pkg, buyerAddress, nowMs = Date.now(), deps = {}) {
  const chainHex = await rpc("eth_chainId", [], deps);
  if (parseInt(chainHex, 16) !== GOLD_CONFIG.chainId)
    throw new Error(`wrong_chain: RPC en cadena ${chainHex}`);
  const [tx, receipt] = await Promise.all([
    rpc("eth_getTransactionByHash", [txHash], deps),
    rpc("eth_getTransactionReceipt", [txHash], deps),
  ]);
  if (!tx) throw new Error("tx_not_found: la transacción aún no se ve en la red");
  const dest = lower(tx.to);
  const isBankUsdc = pkg.currency === "USDC" ||
    /^bank-usdc:/.test(String(pkg.id || ""));
  const isBank = !isBankUsdc &&
    (pkg.bank === true || /^bank:/.test(String(pkg.id || "")));
  const isV7 = pkg.v7 === true || /^v7:/.test(String(pkg.id || ""));
  const isV6 = pkg.v6 === true || /^v6:/.test(String(pkg.id || ""));
  const isV5 = pkg.v5 === true || /^v5:/.test(String(pkg.id || ""));
  const isV4 = pkg.v4 === true || /^v4:/.test(String(pkg.id || ""));
  const isChainPkg = /^contract:/.test(String(pkg.id || ""));
  let from;
  let paidEth = pkg.eth;
  let paidUsdc = 0;
  let goldTotal = pkg.gold;
  let legacyRoute = false;
  let v4LegacyRoute = false;
  let v5Route = false;
  let v6Route = false;
  let v7Route = false;
  if (isBankUsdc) {
    if (!bankUsdcActive() || dest !== lower(activeBankAddress()))
      throw new Error(
        "wrong_destination: un paquete bank-usdc solo acredita con buyPackageUsdc al Banco USDC activo",
      );
    ({ from, paidUsdc, goldTotal } =
      verifyBankUsdcTx({ tx, receipt, pkg, buyerAddress }));
    paidEth = 0;
  } else if (isBank) {
    if (dest !== lower(activeBankAddress()))
      throw new Error(
        "wrong_destination: un paquete bank solo acredita con buyPackage al contrato Banco",
      );
    ({ from, paidEth, goldTotal } = verifyBankPackageTx({ tx, receipt, pkg, buyerAddress }));
  } else if (isV7) {
    v7Route = true;
    if (dest !== lower(GOLD_CONFIG.economyAddressV7))
      throw new Error(
        "wrong_destination: un paquete v7 solo acredita con buyPackage al contrato V7 legacy",
      );
    ({ from, paidEth, goldTotal } = verifyV7Tx({ tx, receipt, pkg, buyerAddress }));
  } else if (isV6) {
    if (dest !== lower(GOLD_CONFIG.economyAddressV6))
      throw new Error(
        "wrong_destination: un paquete v6 solo acredita con buyPackage al contrato V6",
      );
    v6Route = true;
    ({ from, paidEth, goldTotal } = verifyV6Tx({ tx, receipt, pkg, buyerAddress }));
  } else if (isV5) {
    if (dest !== lower(GOLD_CONFIG.economyAddressV5))
      throw new Error(
        "wrong_destination: un paquete v5 solo acredita con buyPackage al contrato V5",
      );
    v5Route = true;
    ({ from, paidEth, goldTotal } = verifyV5Tx({ tx, receipt, pkg, buyerAddress }));
  } else if (isV4) {
    v4LegacyRoute = true;
    if (dest !== lower(GOLD_CONFIG.economyAddressV4))
      throw new Error(
        "wrong_destination: un paquete v4 solo acredita con buyPackage al contrato V4",
      );
    ({ from, paidEth, goldTotal } = verifyV4Tx({ tx, receipt, pkg, buyerAddress }));
  } else if (isChainPkg) {
    legacyRoute = true;
    if (dest !== lower(GOLD_CONFIG.contractAddressV3))
      throw new Error(
        "wrong_destination: un paquete del contrato solo acredita con buyGold al V3",
      );
    ({ from } = verifyContractTx({
      tx, receipt, pkg, buyerAddress,
      contractAddress: GOLD_CONFIG.contractAddressV3,
    }));
  } else if (dest === lower(GOLD_CONFIG.treasury)) {
    legacyRoute = true;
    ({ from } = verifyTransferTx({
      tx, receipt, pkg, walletAddresses: [buyerAddress],
    }));
  } else if (
    GOLD_CONFIG.contractAddressV3 &&
    dest === lower(GOLD_CONFIG.contractAddressV3)
  ) {
    legacyRoute = true;
    ({ from } = verifyContractTx({
      tx, receipt, pkg, buyerAddress,
      contractAddress: GOLD_CONFIG.contractAddressV3,
    }));
  } else if (dest === lower(GOLD_CONFIG.contractAddressV2)) {
    legacyRoute = true;
    paidEth = LEGACY_V2_ETH[pkg.id] ?? pkg.eth;
    const legacyPkg = { ...pkg, eth: paidEth };
    ({ from } = verifyContractTx({
      tx, receipt, pkg: legacyPkg, buyerAddress,
      contractAddress: GOLD_CONFIG.contractAddressV2,
    }));
  } else {
    throw new Error(
      "wrong_destination: el destino no es el contrato Banco ni una ruta anterior válida",
    );
  }
  // Anti-acaparamiento: el bloque debe tener menos de 1 hora.
  if (!(await receiptConfirmed(receipt, deps)))
    throw new Error("tx_pending: esperando confirmaciones seguras");
  const block = receipt && receipt.blockNumber
    ? await rpc("eth_getBlockByNumber", [receipt.blockNumber, false], deps)
    : null;
  const blockTs = block && block.timestamp
    ? parseInt(block.timestamp, 16) * 1000
    : null;
  if (!blockTs || !Number.isFinite(blockTs))
    throw new Error("tx_pending: aún no se ve el bloque de la transacción");
  // A3: rutas legacy cerradas tras el corte (precio flotante
  // obligatorio, sin bypass a precio fijo).
  if (legacyRoute && blockTs > LEGACY_CREDIT_CUTOFF_MS)
    throw new Error(
      "legacy_route_closed: las compras V3/directas a precio fijo ya no acreditan; compra el paquete por el contrato V7",
    );
  // v0.184: el V4 es legacy; solo se honran compras con
  // bloque anterior a la activación del V5.
  if (v4LegacyRoute && blockTs > V4_CREDIT_CUTOFF_MS)
    throw new Error(
      "legacy_route_closed: el contrato V4 ya no acredita compras nuevas; compra el paquete por el contrato V7",
    );
  // v0.206/v0.208: compras V5 nuevas cerradas (arbitraje
  // descuento->venta y token legacy pausado); solo se honran
  // bloques anteriores al corte. Depositar va por la V6.
  if (v5Route && blockTs > V5_PACKAGE_CREDIT_CUTOFF_MS)
    throw new Error(
      "legacy_route_closed: el contrato anterior ya no acredita compras nuevas; deposita por el V7 del token nuevo",
    );
  // v0.221: compras V6 nuevas cerradas al activar el V7 con
  // token nuevo; solo se honran bloques anteriores.
  if (v6Route && blockTs > V6_PACKAGE_CREDIT_CUTOFF_MS)
    throw new Error(
      "legacy_route_closed: el contrato V6 ya no acredita compras nuevas; compra por el Banco",
    );
  // v0.232: compras V7 nuevas cerradas al activar el Banco;
  // solo se honran bloques anteriores a su despliegue.
  const receiptBlock = parseInt(String(receipt?.blockNumber ?? "0x0"), 16);
  if (v7Route && receiptBlock >= BANK_DEPLOY_BLOCK)
    throw new Error(
      "legacy_route_closed: la V7 ya no acredita compras nuevas; compra por el Banco",
    );
  // Banco USDC activo: los Bancos anteriores quedan legacy
  // cerrados desde el bloque de despliegue del activo (sin
  // doble crédito).
  if (isBank && bankUsdcActive() &&
      receiptBlock >= activeBankDeployBlock() &&
      dest !== lower(activeBankAddress()) &&
      (dest === lower(GOLD_CONFIG.bankAddress) ||
        dest === lower(GOLD_CONFIG.bankV4Address || "")))
    throw new Error(
      "legacy_route_closed: el Banco anterior ya no acredita compras nuevas; compra por el Banco activo",
    );
  assertTxFresh(blockTs, nowMs);
  return { from, paidEth, paidUsdc, goldTotal, blockTimestamp: blockTs };
}

/** GGOLD real en la wallet (balanceOf por RPC) para la
 *  invariante de fuente única (C3): el saldo es el GGOLD
 *  del token nuevo (v0.221 V7). Null si el RPC falla: la
 *  sincronización sigue sin recorte, nunca inventa saldo. */
async function fetchGgoldBalance(address, tokenAddress, deps = {}) {
  try {
    const arg = lower(address).replace(/^0x/, "").padStart(64, "0");
    const hex = await rpc("eth_call", [
      { to: tokenAddress || GOLD_CONFIG.tokenAddressV7, data: "0x70a08231" + arg },
      "latest",
    ], deps);
    return Number(BigInt(hex || "0x0")) / 1e18;
  } catch {
    return null;
  }
}

/** GGOLD del token anterior (legacy v0.221: el token de la
 *  V6) en la wallet: respalda el derecho de migración 1:1
 *  registrado en la V7 y se entrega al reclamarlo, sin
 *  doble derecho. */
const legacyChainCache = new Map();
function legacyChainCached(key, load) {
  const hit = legacyChainCache.get(key);
  if (hit && Date.now() - hit.at < 120_000) return hit.promise;
  const promise = load();
  legacyChainCache.set(key, { at: Date.now(), promise });
  if (legacyChainCache.size > 512) {
    const oldest = legacyChainCache.keys().next().value;
    if (oldest !== undefined) legacyChainCache.delete(oldest);
  }
  return promise;
}

async function fetchLegacyGgoldBalance(address, deps = {}) {
  if (deps.rpcFetch || deps.rpcUrls)
    return fetchGgoldBalance(address, GOLD_CONFIG.legacyTokenAddressV7, deps);
  return legacyChainCached(`legacy:${lower(address)}`, () =>
    fetchGgoldBalance(address, GOLD_CONFIG.legacyTokenAddressV7, deps));
}

/** Derecho de migración REGISTRADO y reclamado en cadena
 *  (V7 activa; V6 legacy solo informativo), leído por RPC en cada sync/venta
 *  (v0.220, altos A3/A4): el servidor reconcilia claimed sin
 *  depender de que el cliente reporte verifyEconomyTx, y
 *  nunca netea contra derecho que sigue reclamable en
 *  cadena. ok=false si el RPC falla: el neteo de migración
 *  se cierra (fail closed), nunca se inventa. */
async function fetchMigrationOnChain(address, deps = {}) {
  // Ronda 10 (alto): refresco fresco antes de consumir
  // cobertura; la caché de 120 s no manda ahí.
  if (deps.freshMigration)
    return fetchMigrationOnChainFresh(address, deps);
  if (!deps.rpcFetch && !deps.rpcUrls)
    return legacyChainCached(`migration:${lower(address)}`, () =>
      fetchMigrationOnChainFresh(address, deps));
  return fetchMigrationOnChainFresh(address, deps);
}

async function fetchMigrationOnChainFresh(address, deps = {}) {
  try {
    const arg = lower(address).replace(/^0x/, "").padStart(64, "0");
    const call = (economy, signature) => ["eth_call", [
      { to: economy, data: selectorOf(signature) + arg }, "latest",
    ]];
    const hexes = await rpcBatch([
      call(GOLD_CONFIG.economyAddressV7, "migrationEntitlement(address)"),
      call(GOLD_CONFIG.economyAddressV7, "migrationClaimed(address)"),
      call(GOLD_CONFIG.economyAddressV6, "migrationEntitlement(address)"),
      call(GOLD_CONFIG.economyAddressV6, "migrationClaimed(address)"),
    ], deps);
    const [ent7, claimed7, ent6, claimed6] =
      hexes.map((hex) => Number(BigInt(hex || "0x0")) / 1e18);
    // El derecho reclamable hoy es el de la V7 (entregando el
    // legacy); el de la V6 es histórico y no respalda reclamo
    // nuevo ni neteo.
    return {
      ok: true,
      entitlement: round2(ent7),
      claimed: round2(claimed7),
      entitlementV7: round2(ent7),
      claimedV7: round2(claimed7),
      entitlementV6: round2(ent6),
      claimedV6: round2(claimed6),
    };
  } catch {
    return { ok: false, entitlement: 0, claimed: 0 };
  }
}

/** Ronda 10 (alto): refresca el derecho de migración desde
 *  cadena sobre el libro ANTES de consumir cobertura
 *  (crear/reclamar intención): claimed reconciliado, baja
 *  del entitlement detectada contra el anterior y
 *  reclamable en cadena al día, para que la cobertura
 *  nunca netee derecho que sigue reclamable. Sin lectura
 *  válida no toca nada (la cobertura usa lo fusionado). */
function refreshMigrationOnChainDb(db, userId, migrationOnChain) {
  if (!migrationOnChain || migrationOnChain.ok !== true) return false;
  const ledger = db.balances && db.balances[userId];
  if (!ledger) return false;
  const eco = ensureEconomy(ledger);
  eco.migrationMinted = round2(Math.max(
    eco.migrationMinted || 0,
    Math.min(
      Math.max(
        typeof eco.migrationEntitlement === "number"
          ? eco.migrationEntitlement : 0,
        migrationOnChain.entitlement,
      ),
      migrationOnChain.claimed,
    ),
  ));
  const prevOnChainEnt = typeof eco.migrationOnChainEntitlementPrev ===
    "number" ? eco.migrationOnChainEntitlementPrev : null;
  if (prevOnChainEnt !== null &&
      migrationOnChain.entitlement < prevOnChainEnt - 0.001)
    eco.migrationReducedTotal = round2(
      (eco.migrationReducedTotal || 0) +
        (prevOnChainEnt - migrationOnChain.entitlement),
    );
  eco.migrationOnChainEntitlementPrev = migrationOnChain.entitlement;
  const grossBacked = Math.max(
    migrationOnChain.entitlement,
    eco.legacyBurnedVerified || 0,
  );
  eco.migrationEntitlement = round2(Math.min(
    MIGRATION_CAP,
    Math.max(
      eco.migrationMinted || 0,
      grossBacked - (eco.migrationReducedTotal || 0),
    ),
  ));
  eco.migrationOnChainUnclaimed = round2(Math.max(
    0, migrationOnChain.entitlement - migrationOnChain.claimed,
  ));
  return true;
}

/** Estado del Banco activo para una wallet (v0.232): saldo
 *  único, migración registrada/reclamada/restante y GGOLD
 *  ya bloqueado. ok=false si el RPC falla: nunca se inventa
 *  saldo y el neteo contra migración se cierra. */
async function fetchBankState(address, deps = {}) {
  try {
    const arg = lower(address).replace(/^0x/, "").padStart(64, "0");
    const call = (signature) => ["eth_call", [
      { to: activeBankAddress(), data: selectorOf(signature) + arg },
      "latest",
    ]];
    const hexes = await rpcBatch([
      call("goldBalanceOf(address)"),
      call("migrationEntitlement(address)"),
      call("migrationClaimed(address)"),
      call("migrationRemaining(address)"),
      // BankV8 no tiene walletGoldLocked (sin
      // migrateWalletGold): revertiría el lote entero y el
      // estado saldría ok=false siempre. Se repite el saldo
      // y walletLocked se mapea a 0 abajo.
      call(bankV8Active()
        ? "goldBalanceOf(address)" : "walletGoldLocked(address)"),
    ], deps);
    const [balance, entitlement, claimed, remaining, walletLockedRaw] =
      hexes.map((hex) => Number(BigInt(hex || "0x0")) / 1e18);
    const walletLocked = bankV8Active() ? 0 : walletLockedRaw;
    // v0.648 (captura del usuario 26 dic 12:06, cuenta
    // 0xf418…2651: +1200 acreditado y saldo visible 0):
    // el oro comprado vive en la wallet de contrato del
    // jugador (verificado en cadena: 0xc063…c0212 guarda
    // 1.200 GGOLD y goldBalanceOf da 1.200). Se lee
    // también directo de esa wallet (playerWallet +
    // balanceOf del GGOLD nuevo) y manda el mayor: el
    // saldo del Banco incluye el oro de la wallet de
    // contrato aunque goldBalanceOf devuelva 0. Si esta
    // lectura extra falla, manda goldBalanceOf como antes.
    let contractWallet = null;
    let contractWalletGold = null;
    if (bankV8Active()) {
      try {
        const walletHex = await rpc("eth_call", [{
          to: GOLD_CONFIG.bankV8Address,
          data: selectorOf("playerWallet(address)") + arg,
        }, "latest"], deps);
        const wallet = "0x" + String(walletHex || "")
          .replace(/^0x/, "").slice(-40).toLowerCase();
        if (/^0x[0-9a-f]{40}$/.test(wallet) &&
            !/^0x0{40}$/.test(wallet)) {
          contractWallet = wallet;
          const goldHex = await rpc("eth_call", [{
            to: GOLD_CONFIG.ggoldTokenAddress,
            data: "0x70a08231" +
              wallet.replace(/^0x/, "").padStart(64, "0"),
          }, "latest"], deps);
          contractWalletGold =
            Number(BigInt(goldHex || "0x0")) / 1e18;
        }
      } catch {
        contractWalletGold = null;
      }
    }
    return {
      ok: true,
      balance: round2(Math.max(
        balance,
        typeof contractWalletGold === "number"
          ? contractWalletGold : 0,
      )),
      contractWallet,
      contractWalletGold: typeof contractWalletGold === "number"
        ? round2(contractWalletGold) : null,
      entitlement: round2(entitlement),
      claimed: round2(claimed),
      remaining: round2(remaining),
      walletLocked: round2(walletLocked),
    };
  } catch {
    return { ok: false, balance: null, contractWallet: null, contractWalletGold: null, entitlement: 0, claimed: 0, remaining: 0, walletLocked: 0 };
  }
}

/** Rechaza pagos viejos: más de 1 hora (o del futuro). */

// ------------------------------------------------------------------
// Mint de Fundición firmado por el operator (v0.210): al
// reclamar, el servidor firma mintSmeltery(jugador, importe,
// topeDiario) a la economía V6 activa y espera confirmación.
// La clave se lee SOLO de GHORZUN_OPERATOR_PRIVATE_KEY (variable
// de entorno de Vercel); nunca va en código ni en respuestas.
// Sin dependencias: keccak/secp256k1 ya están arriba para las
// sesiones; aquí se añade firma ECDSA RFC 6979 + RLP legacy
// EIP-155 (Base Sepolia lo acepta y el gas es mínimo).
// ------------------------------------------------------------------

const OPERATOR_KEY_ENV = "GHORZUN_OPERATOR_PRIVATE_KEY";

function operatorPrivateKey(deps = {}) {
  const raw = String(
    deps.operatorPrivateKey || process.env[OPERATOR_KEY_ENV] || "",
  ).trim();
  const hex = raw.replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) return null;
  const value = BigInt("0x" + hex);
  if (value <= 0n || value >= SECP_N) return null;
  return value;
}

function addressFromPrivateKey(priv) {
  const point = ecMul(priv, SECP_G);
  if (!point) return null;
  const pub = new Uint8Array(64);
  pub.set(hexToBytes(point[0].toString(16).padStart(64, "0")), 0);
  pub.set(hexToBytes(point[1].toString(16).padStart(64, "0")), 32);
  return "0x" + bytesToHex(keccak256(pub).subarray(12));
}

function bigintToBytes(value) {
  if (value === 0n) return new Uint8Array(0);
  let hex = value.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  return hexToBytes(hex);
}

function rlpEncode(item) {
  if (Array.isArray(item)) {
    const payload = Buffer.concat(item.map((x) => Buffer.from(rlpEncode(x))));
    if (payload.length < 56)
      return Buffer.concat([Buffer.from([0xc0 + payload.length]), payload]);
    const len = bigintToBytes(BigInt(payload.length));
    return Buffer.concat([
      Buffer.from([0xf7 + len.length]), Buffer.from(len), payload,
    ]);
  }
  const bytes = Buffer.from(item);
  if (bytes.length === 1 && bytes[0] < 0x80) return bytes;
  if (bytes.length < 56)
    return Buffer.concat([Buffer.from([0x80 + bytes.length]), bytes]);
  const len = bigintToBytes(BigInt(bytes.length));
  return Buffer.concat([
    Buffer.from([0xb7 + len.length]), Buffer.from(len), bytes,
  ]);
}

/** Firma ECDSA determinista RFC 6979 (HMAC-SHA256) sobre un
 *  hash de 32 bytes; devuelve {r, s, recovery} con s bajo. */
function signHash(priv, hash) {
  const z = BigInt("0x" + bytesToHex(hash)) % SECP_N;
  const x = bigintToBytes(priv);
  const h1 = bigintToBytes(z);
  const bx = Buffer.concat([
    Buffer.from(x), Buffer.from(new Uint8Array(32 - h1.length)),
    Buffer.from(h1),
  ]);
  let v = Buffer.alloc(32, 0x01);
  let k = Buffer.alloc(32, 0x00);
  const hmac = (key, data) =>
    crypto.createHmac("sha256", key).update(data).digest();
  k = hmac(k, Buffer.concat([v, Buffer.from([0x00]), bx]));
  v = hmac(k, v);
  k = hmac(k, Buffer.concat([v, Buffer.from([0x01]), bx]));
  v = hmac(k, v);
  for (;;) {
    v = hmac(k, v);
    const candidate = BigInt("0x" + v.toString("hex"));
    if (candidate >= 1n && candidate < SECP_N) {
      const point = ecMul(candidate, SECP_G);
      if (point) {
        const r = point[0] % SECP_N;
        if (r !== 0n) {
          const sRaw = modPow(candidate, SECP_N - 2n, SECP_N) *
            ((z + r * priv) % SECP_N) % SECP_N;
          if (sRaw !== 0n) {
            let recovery = Number(point[1] & 1n) |
              (point[0] >= SECP_N ? 2 : 0);
            let sigS = sRaw;
            if (sigS > SECP_N / 2n) {
              sigS = SECP_N - sigS;
              recovery ^= 1;
            }
            return { r, s: sigS, recovery };
          }
        }
      }
    }
    k = hmac(k, Buffer.concat([v, Buffer.from([0x00])]));
    v = hmac(k, v);
  }
}

/** Transacción legacy EIP-155 firmada (hex con 0x). */
function signLegacyTx(priv, { nonce, gasPrice, gasLimit, to, value, data, chainId }) {
  const fields = [
    bigintToBytes(BigInt(nonce)),
    bigintToBytes(BigInt(gasPrice)),
    bigintToBytes(BigInt(gasLimit)),
    hexToBytes(to),
    bigintToBytes(BigInt(value || 0)),
    hexToBytes(data),
  ];
  const signing = rlpEncode([
    ...fields,
    bigintToBytes(BigInt(chainId)),
    new Uint8Array(0),
    new Uint8Array(0),
  ]);
  const { r, s, recovery } = signHash(priv, keccak256(signing));
  const v = BigInt(chainId) * 2n + 35n + BigInt(recovery);
  return "0x" + rlpEncode([
    ...fields,
    bigintToBytes(v),
    bigintToBytes(r),
    bigintToBytes(s),
  ]).toString("hex");
}

const selectorOf = (signature) =>
  "0x" + bytesToHex(keccak256(new TextEncoder().encode(signature))).slice(0, 8);
const wordHex = (value) => BigInt(value).toString(16).padStart(64, "0");
/** Oro decimal (2 decimales del libro) a wei exacto. */
const goldToWei = (gold) => BigInt(Math.round(gold * 100)) * 10n ** 16n;

class MintError extends Error {
  constructor(message, { txHash = null, sent = false, amount = null,
    nonceConsumed = false, detail = null } = {}) {
    super(message);
    this.txHash = txHash;
    this.sent = sent;
    this.amount = amount;
    // v0.625: causa real acotada (tipo, importe, tope,
    // selector del revert) para el registro de errores de
    // fondo; nunca sale tal cual al jugador.
    this.detail = detail;
    // Ronda 12 (medio): el nonce lo consumió OTRA tx y este
    // hash no existe en cadena: el vuelo se puede re-emitir
    // con nonce nuevo, no queda sent=true eterno.
    this.nonceConsumed = nonceConsumed;
  }
}

/** Lee un uint256 de un eth_call al Banco activo. */
async function economyUint(data, deps) {
  const hex = await rpc("eth_call", [
    { to: activeBankAddress(), data }, "latest",
  ], deps);
  return BigInt(hex || "0x0");
}

/** Asignador persistente de nonce del operator (v0.301):
 *  reutiliza primero los abandonados (huecos) y si no, el
 *  siguiente tras el máximo conocido. Un nonce asignado y no
 *  emitido debe abandonarse con abandonOperatorNonce o queda
 *  un hueco que atasca todas las tx siguientes del operator
 *  (auditoría run-4: nonce quemado en rutas de fallo). */
function allocateOperatorNonce(chainNonce) {
  return mutateDb((db) => {
    const chain = Number(chainNonce);
    db.operatorAbandonedNonces = Array.isArray(db.operatorAbandonedNonces)
      ? db.operatorAbandonedNonces.filter(
          (n) => Number(n) >= chain) : [];
    db.operatorNonceAllocations =
      db.operatorNonceAllocations &&
      typeof db.operatorNonceAllocations === "object"
        ? db.operatorNonceAllocations : {};
    for (const k of Object.keys(db.operatorNonceAllocations))
      if (Number(k) < chain) delete db.operatorNonceAllocations[k];
    const now = Date.now();
    const claim = (nonce) => {
      db.operatorNonceAllocations[nonce] = now;
      return nonce;
    };
    const inFlight = new Set();
    for (const c of Object.values(db.smelteryClaims || {}))
      if (c && typeof c.nonce === "number") inFlight.add(c.nonce);
    for (const i of Object.values(db.burnIntents || {}))
      // v0.508: una tx del operador atascada (emitida y nunca
      // minada) no bloquea el nonce para siempre: pasados
      // 15 min el hueco se reutiliza y la compra siguiente
      // puede minar; si la atascada minara antes, la nueva
      // falla por nonce y el reintento ya va con el nonce de
      // cadena avanzado. Sin esto, un solo atasco dejaba el
      // 1 solo clic muerto aunque todo lo demás estuviera bien.
      if (i && typeof i.operatorNonce === "number" &&
          i.status === "issued" &&
          (i.operatorRawTx || now - (i.createdAt || 0) <= 15 * 60_000))
        inFlight.add(i.operatorNonce);
    // Ronda 12 (medio): el vuelo de débito diferido también
    // está in-flight; omitirlo reasignaba su nonce, mataba
    // el débito y el vuelo nunca se limpiaba.
    for (const i of Object.values(db.burnIntents || {}))
      if (i && i.deferredDebitFlight &&
          typeof i.deferredDebitFlight.nonce === "number")
        inFlight.add(i.deferredDebitFlight.nonce);
    for (const ledger of Object.values(db.balances || {})) {
      const eco = ledger && ledger.economy;
      if (!eco) continue;
      if (typeof eco.earnedCreditInFlight?.nonce === "number")
        inFlight.add(eco.earnedCreditInFlight.nonce);
      for (const f of Object.values(eco.consumptionInFlight || {}))
        if (f && typeof f.nonce === "number") inFlight.add(f.nonce);
    }
    // v0.460 (run-7 #86): el pool abandonado pasa el mismo
    // filtro in-flight y de cadena que el resto; un nonce
    // consumido/en vuelo no se reasigna bloqueando vuelos.
    db.operatorAbandonedNonces = db.operatorAbandonedNonces
      .filter((n) => Number(n) >= chain && !inFlight.has(Number(n)));
    if (db.operatorAbandonedNonces.length) {
      db.operatorAbandonedNonces.sort((a, b) => a - b);
      return claim(db.operatorAbandonedNonces.shift());
    }
    const nextKnown = Number(db.operatorNextNonce) || 0;
    for (let n = chain; n < nextKnown; n++) {
      if (inFlight.has(n)) continue;
      const at = Number(db.operatorNonceAllocations[n]) || 0;
      if (!at || now - at > 15 * 60_000) return claim(n);
    }
    let next = Math.max(nextKnown, chain);
    // Ronda 12: ni el siguiente tras el máximo conocido
    // puede pisar un vuelo persistido (p. ej. diferido).
    while (inFlight.has(next)) next++;
    db.operatorNextNonce = next + 1;
    return claim(next);
  });
}
async function abandonOperatorNonce(nonce) {
  if (typeof nonce !== "number" || !Number.isInteger(nonce)) return;
  await mutateDb((db) => {
    // v0.460 (run-7 #86): nunca abandonar un nonce con vuelo
    // persistido (emitido o por emitir): reutilizarlo atasca.
    const inFlight = new Set();
    for (const c of Object.values(db.smelteryClaims || {}))
      if (c && typeof c.nonce === "number") inFlight.add(c.nonce);
    for (const i of Object.values(db.burnIntents || {})) {
      if (i && typeof i.operatorNonce === "number")
        inFlight.add(i.operatorNonce);
      // Ronda 12 (medio): tampoco abandonar el nonce del
      // vuelo de débito diferido persistido.
      if (i && i.deferredDebitFlight &&
          typeof i.deferredDebitFlight.nonce === "number")
        inFlight.add(i.deferredDebitFlight.nonce);
    }
    for (const ledger of Object.values(db.balances || {})) {
      const eco = ledger && ledger.economy;
      if (!eco) continue;
      if (typeof eco.earnedCreditInFlight?.nonce === "number")
        inFlight.add(eco.earnedCreditInFlight.nonce);
      for (const f of Object.values(eco.consumptionInFlight || {}))
        if (f && typeof f.nonce === "number") inFlight.add(f.nonce);
    }
    if (inFlight.has(nonce)) return { abandoned: null };
    db.operatorAbandonedNonces = Array.isArray(db.operatorAbandonedNonces)
      ? db.operatorAbandonedNonces : [];
    if (!db.operatorAbandonedNonces.includes(nonce))
      db.operatorAbandonedNonces.push(nonce);
    return { abandoned: nonce };
  }).catch(() => undefined);
}

/** Prepara (firma) una tx del operator al Banco SIN emitirla
 *  (v0.232): valida clave/operator/cadena/gas, asigna nonce
 *  con el asignador persistente y devuelve {txHash, rawTx,
 *  nonce, operator} para persistirlo ANTES de broadcast. */
async function prepareBankOperatorTx({ data, allocateNonce, allowSellPaused = false, revertErrors = null }, deps = {}) {
  const priv = operatorPrivateKey(deps);
  if (!priv)
    throw new MintError(
      `mint_not_configured: falta la variable de entorno ${OPERATOR_KEY_ENV} en el servidor`,
    );
  let allocatedNonce = null;
  const operator = addressFromPrivateKey(priv);
  const expectedOperator = lower(
    deps.operatorAddress || GOLD_CONFIG.bankOperatorWallet,
  );
  if (!operator || lower(operator) !== expectedOperator)
    throw new MintError(
      "mint_operator_mismatch: la clave configurada no es la del operator del Banco",
    );
  const fastDeps = { ...deps, rpcTimeoutMs: deps.rpcTimeoutMs ?? 5000 };
  const chainHex = await rpc("eth_chainId", [], fastDeps).catch((e) => {
    throw new MintError(
      "mint_rpc: la red Base Sepolia no respondió al servidor; tu oro sigue acumulado, inténtalo de nuevo en unos segundos",
      { detail: { reason: "mint_rpc",
        rpcError: String(e && e.message || e).slice(0, 120) } },
    );
  });
  if (parseInt(chainHex, 16) !== GOLD_CONFIG.chainId)
    throw new MintError(`mint_rpc: RPC en cadena ${chainHex}`);
  // v0.471 (captura del usuario: reclamo de Fundición con
  // «execution reverted» crudo): el Banco nace con sellPaused
  // y creditSmeltery/creditEarned/debitConsumption exigen
  // !paused && !sellPaused.
  // v0.506 (captura del usuario: 1 solo clic ON con 2.000 de
  // oro autorizados y aun así la wallet pedía firma por
  // gasto): sellPaused es INTERNAL en BankV5/BankV6, no tiene
  // getter; leer sellPaused() revertía SIEMPRE y abortaba
  // toda tx del operador (spendGoldFor incluido) antes de
  // firmarla, y el cliente caía en silencio a firmar con la
  // wallet. Solo se lee paused() (public). La pausa de
  // ventas se detecta abajo por el revert Paused() de
  // estimateGas y se responde en lenguaje simple.
  void allowSellPaused;
  // v0.508: esta lectura no acredita valor y estimateGas de
  // abajo revierte Paused() si el Banco está en pausa, así
  // que no exige quórum de 2 endpoints: basta uno que
  // responda y, si ninguno responde, se sigue hasta
  // estimateGas en vez de abortar la compra 1 clic con
  // mint_rpc genérico (un RPC caído bastaba para eso).
  {
    const urls = Array.isArray(deps.rpcUrls) && deps.rpcUrls.length
      ? deps.rpcUrls : GOLD_CONFIG.rpcUrls;
    let pausedWord = null;
    for (const url of urls) {
      try {
        pausedWord = await economyUint(selectorOf("paused()"),
          { ...deps, rpcUrls: [url], rpcSingle: true,
            rpcTimeoutMs: deps.rpcTimeoutMs ?? 5000 });
        break;
      } catch { /* siguiente endpoint */ }
    }
    if (pausedWord !== null && pausedWord !== 0n)
      throw new MintError(
        "mint_bank_paused: el Banco está en pausa para reclamos ahora mismo; tu oro sigue acumulado, inténtalo más tarde",
      );
  }
  try {
    const [nonceHex, gasPriceHex, gasHex] = await Promise.all([
      rpc("eth_getTransactionCount", [operator, "pending"], fastDeps),
      rpc("eth_gasPrice", [], fastDeps),
      rpc("eth_estimateGas", [{
        from: operator, to: activeBankAddress(), data,
      }], fastDeps),
    ]);
    const gasLimit = (BigInt(gasHex) * 120n) / 100n + 5000n;
    if (gasLimit > OPERATOR_MAX_GAS_LIMIT)
      throw new MintError(
        "mint_gas_too_high: el gas de la red está demasiado alto ahora mismo; tu oro sigue acumulado, inténtalo en un rato",
        { detail: { reason: "mint_gas_too_high",
          gasLimit: Number(gasLimit) } });
    const networkGasPrice = BigInt(gasPriceHex);
    if (networkGasPrice > OPERATOR_MAX_GAS_PRICE_WEI)
      throw new MintError(
        "mint_gas_too_high: el gas de la red está demasiado alto ahora mismo; tu oro sigue acumulado, inténtalo en un rato",
        { detail: { reason: "mint_gas_too_high",
          gasPriceGwei: Number(networkGasPrice) / 1e9 } });
    const gasPrice = (networkGasPrice * 150n) / 100n + 1n;
    const chainNonce = BigInt(nonceHex);
    const nonce = allocateNonce
      ? BigInt(await allocateNonce(chainNonce))
      : chainNonce;
    allocatedNonce = Number(nonce);
    const rawTx = signLegacyTx(priv, {
      nonce,
      gasPrice: gasPrice > OPERATOR_MAX_GAS_PRICE_WEI
        ? OPERATOR_MAX_GAS_PRICE_WEI : gasPrice,
      gasLimit,
      to: activeBankAddress(),
      value: 0n,
      data,
      chainId: GOLD_CONFIG.chainId,
    });
    const txHash = "0x" + bytesToHex(keccak256(
      Buffer.from(rawTx.replace(/^0x/, ""), "hex"),
    ));
    return {
      txHash: lower(txHash), rawTx,
      nonce: Number(nonce), operator: lower(operator),
    };
  } catch (error) {
    // Nonce asignado y tx no preparada: devolverlo al pool de
    // huecos reutilizables, nunca quemarlo (v0.301).
    if (allocatedNonce !== null && allocateNonce)
      await abandonOperatorNonce(allocatedNonce);
    if (error instanceof MintError) throw error;
    // v0.506: estimateGas revierte Paused() (0x9e87fac8) si
    // el Banco está en pausa o con ventas pausadas para las
    // rutas de crédito/débito del operador (sellPaused no
    // tiene getter que leer antes).
    if (/0x9e87fac8/i.test(String(error && error.message || error)))
      throw new MintError(
        "mint_bank_paused: el Banco está en pausa para reclamos ahora mismo; tu oro sigue acumulado, inténtalo más tarde",
      );
    // v0.507: CapExceeded (0xa4875a49, tope diario de gasto)
    // e Insufficient (0x1dc930eb) ya no salen como error
    // genérico «no se pudo completar el gasto»: cada ruta
    // puede dar su texto (revertErrors) y si no, el claro
    // por defecto. La captura del usuario era justo esto:
    // segunda compra con el tope diario agotado.
    const revertMessage = String(error && error.message || error);
    const revertDetail = { selector: revertSelectorOf(error),
      rpcError: revertMessage.slice(0, 120) };
    if (/0xa4875a49/i.test(revertMessage))
      throw new MintError(revertErrors?.cap ||
        "spend_daily_cap: tope diario de gasto del Banco alcanzado; hoy ya no se puede firmar ese importe",
        { detail: { reason: "cap_exceeded", ...revertDetail } });
    if (/0x1dc930eb/i.test(revertMessage))
      throw new MintError(revertErrors?.insufficient ||
        "insufficient_gold: no tienes oro suficiente en el Banco para este gasto",
        { detail: { reason: "insufficient", ...revertDetail } });
    // v0.625: Unauthorized (0x82b42900) es el operator sin
    // autorizar en el Banco, no un fallo de conexión.
    if (/0x82b42900/i.test(revertMessage))
      throw new MintError(
        "mint_operator_mismatch: el operador del Banco no está autorizado en cadena ahora mismo; tu oro sigue acumulado, inténtalo más tarde",
        { detail: { reason: "unauthorized", ...revertDetail } });
    // v0.471: nunca el error crudo del RPC al jugador; la
    // causa exacta queda en el detalle del registro.
    throw new MintError(
      "mint_failed: el Banco rechazó el movimiento en cadena; no se movió nada, inténtalo de nuevo en un rato",
      { detail: { reason: "mint_failed", ...revertDetail } },
    );
  }
}

/** Emite una tx del operator ya firmada y persistida y
 *  espera su recibo verificando el evento esperado.
 *  Reemitir la misma rawTx es idempotente. */
async function assertSessionAliveFresh() {
  const session = sessionContext.getStore();
  if (!session) return;
  const { db } = await docRead();
  if (sessionRevoked(db, session))
    throw new MintError("session_revoked", { sent: false });
}
async function broadcastBankOperatorTx(prepared, verifyReceipt, deps = {}) {
  const { txHash, rawTx } = prepared;
  await assertSessionAliveFresh(); // v0.460 run-7 #36
  try {
    const sentHash = await rpc("eth_sendRawTransaction", [rawTx], deps);
    if (isHash(sentHash) && lower(sentHash) !== lower(txHash))
      throw new MintError(
        "mint_rpc: el RPC devolvió un hash distinto al firmado",
        { txHash: lower(txHash), sent: true },
      );
  } catch (error) {
    if (error instanceof MintError) throw error;
    const msg = String(error && error.message || error).toLowerCase();
    if (/nonce too low/.test(msg) &&
        typeof prepared.nonce === "number") {
      // Ronda 12 (medio): nonce-too-low puede ser esta misma
      // tx ya minada (se espera su recibo abajo) o que OTRA
      // tx consumió el nonce y este hash nunca minará. Solo
      // en el segundo caso —hash ausente en todos los
      // endpoints y contador del operator ya por encima— se
      // declara no enviado para re-emitir con nonce nuevo;
      // antes quedaba sent=true esperando un recibo eterno.
      try {
        const operator = prepared.operator ||
          lower(GOLD_CONFIG.bankOperatorWallet);
        const [countHex, existingTx, existingReceipt] =
          await Promise.all([
            rpc("eth_getTransactionCount", [operator, "latest"], deps),
            rpc("eth_getTransactionByHash", [txHash], deps),
            rpc("eth_getTransactionReceipt", [txHash], deps),
          ]);
        if (!existingTx && !existingReceipt &&
            parseInt(countHex, 16) > prepared.nonce)
          throw new MintError(
            "mint_nonce_consumed: el nonce lo consumió otra transacción y este movimiento no se emitió; se re-emite con nonce nuevo",
            { txHash: lower(txHash), sent: false,
              nonceConsumed: true },
          );
      } catch (checkError) {
        if (checkError instanceof MintError) throw checkError;
        /* sin lectura firme se espera el recibo como antes */
      }
    }
    if (!/already known|nonce too low|already imported/.test(msg))
      throw new MintError("mint_pending: el movimiento se envió pero aún no se confirma; reintenta para finalizarlo sin duplicar", {
        txHash: lower(txHash), sent: true,
      });
  }
  const receipt = await waitMintReceipt(txHash, deps);
  verifyReceipt(receipt);
  return {
    txHash: lower(txHash),
    blockNumber: parseInt(String(receipt.blockNumber || "0x0"), 16),
  };
}

/** Verifica un evento del Banco para este jugador/importe. */
function verifyBankEventReceipt(receipt, topic, player, amount) {
  const topicAddress = (t) => "0x" + lower(t).slice(-40);
  for (const log of receipt.logs || []) {
    if (!log || !Array.isArray(log.topics)) continue;
    if (lower(log.address) !== lower(activeBankAddress())) continue;
    if (lower(log.topics[0]) !== topic) continue;
    if (topicAddress(log.topics[1]) !== lower(player)) continue;
    const words = String(log.data || "0x").replace(/^0x/, "");
    const value = Number(BigInt("0x" + (words.slice(0, 64) || "0"))) / 1e18;
    if (Math.abs(value - amount) < 0.001) return true;
  }
  throw new MintError(
    "mint_wrong_event: el recibo no muestra el movimiento del Banco esperado",
    { txHash: lower(receipt.transactionHash || ""), sent: true },
  );
}

/** Mintea en cadena hasta `amount` de oro de Fundición para el
 *  jugador, acotado por lo ya minteado hoy en cadena (tope
 *  diario por nivel y global 240/día del contrato). Espera el
 *  recibo con confirmaciones seguras y verifica el evento
 *  SmelteryGoldMinted exacto. Devuelve {amount, txHash,
 *  blockNumber} con el importe realmente minteado (puede ser
 *  menor si el tope en cadena ya estaba parcialmente usado).
 *  Lanza MintError: sent=false si no se envió nada (se puede
 *  devolver la reserva), sent=true con txHash si se envió y el
 *  resultado aún no se conoce (la reserva se mantiene). */
const OPERATOR_MAX_GAS_PRICE_WEI = 5_000_000_000n; // 5 gwei
const OPERATOR_MAX_GAS_LIMIT = 300_000n;


/** Selector del revert del Banco en un error RPC, si vino
 *  (rpcOnce conserva los 4 bytes: Paused 0x9e87fac8,
 *  CapExceeded 0xa4875a49, Insufficient 0x1dc930eb,
 *  Unauthorized 0x82b42900, BadAmount 0x749b5939,
 *  BadState 0x8523b62a). */
function revertSelectorOf(error) {
  const m = /0x[0-9a-f]{8}\b/i.exec(
    String(error && error.message || error || ""));
  return m ? m[0].toLowerCase() : null;
}

/** v0.625 («SIN CONEXION» al reclamar 22,58 con tope
 *  12/12, claim 057302af fallido sin hash ni consumo de
 *  tope): los contadores diarios del Banco
 *  (smelteryCreditedOn/GlobalOn, earnedCreditedOn/
 *  GlobalOn, consumedOn/GlobalOn) son mappings INTERNOS
 *  desde BankV4: no tienen getter y leerlos revierte en
 *  los 3 RPC (verificado en cadena contra BankV7
 *  0xD074…1ea8e; totalSmelteryCredited seguía en 0, o
 *  sea ningún reclamo había minteado en V7). La lectura
 *  por getter moría antes de firmar y salía como
 *  mint_rpc genérico. Como ya hacía fetchSpendAllowance
 *  con spentOn, el importe que cabe hoy se SIMULA con
 *  eth_call desde el operator (no persiste nada: el
 *  creditId de la simulación es aleatorio y el real solo
 *  se usa al firmar) y, si revierte CapExceeded, se
 *  busca el máximo por bisección a céntimos. El contrato
 *  sigue imponiendo los topes al emitir; la simulación
 *  solo dimensiona. Un endpoint que responde definitivo
 *  (éxito o revert con selector) manda; solo el error
 *  inconcluyente (timeout, rate limit) pasa al siguiente,
 *  y si ninguno responde es mint_rpc de verdad. */
async function simulateBankOperatorCall(data, operator, deps = {}) {
  const urls = Array.isArray(deps.rpcUrls) && deps.rpcUrls.length
    ? deps.rpcUrls : GOLD_CONFIG.rpcUrls;
  let lastError = null;
  for (const url of urls) {
    try {
      await rpc("eth_call", [
        { from: lower(operator), to: activeBankAddress(), data },
        "latest",
      ], { ...deps, rpcUrls: [url], rpcSingle: true,
        rpcTimeoutMs: deps.rpcTimeoutMs ?? 5000 });
      return { ok: true };
    } catch (error) {
      const selector = revertSelectorOf(error);
      if (selector) return { ok: false, selector,
        rpcError: String(error && error.message || error)
          .slice(0, 120) };
      lastError = error;
    }
  }
  throw new MintError(
    "mint_rpc: la red Base Sepolia no respondió al servidor; tu oro sigue acumulado, inténtalo de nuevo en unos segundos",
    { detail: { reason: "mint_rpc",
      rpcError: String(lastError && lastError.message ||
        lastError || "sin respuesta").slice(0, 120) } },
  );
}

/** Máximo importe en céntimos, entre minCents y hiCents,
 *  que el Banco aceptaría ahora para buildData(cents).
 *  0 si ni el mínimo cabe por tope. Pausa y operator sin
 *  autorizar salen con su causa real, no como conexión. */
async function bankOperatorFitCents(
  { kind, buildData, hiCents, minCents, operator }, deps = {},
) {
  if (!(hiCents >= minCents) || !(minCents > 0)) return 0;
  const failFor = (sim) => {
    if (sim.selector === "0x9e87fac8")
      return new MintError(
        "mint_bank_paused: el Banco está en pausa para reclamos ahora mismo; tu oro sigue acumulado, inténtalo más tarde",
        { detail: { kind, reason: "bank_paused",
          selector: sim.selector } });
    if (sim.selector === "0x82b42900")
      return new MintError(
        "mint_operator_mismatch: el operador del Banco no está autorizado en cadena ahora mismo; tu oro sigue acumulado, inténtalo más tarde",
        { detail: { kind, reason: "unauthorized",
          selector: sim.selector } });
    return new MintError(
      "mint_failed: el Banco rechazó el movimiento en cadena; no se movió nada, inténtalo de nuevo en un rato",
      { detail: { kind, reason: "mint_failed",
        selector: sim.selector, rpcError: sim.rpcError } });
  };
  const first = await simulateBankOperatorCall(
    buildData(hiCents), operator, deps);
  if (first.ok) return hiCents;
  if (first.selector !== "0xa4875a49") throw failFor(first);
  // Suelo en el mínimo: por debajo el Banco revierte
  // BadAmount (creditSmeltery exige >= 1), no CapExceeded.
  let lo = minCents - 1;
  let hi = hiCents;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    const sim = await simulateBankOperatorCall(
      buildData(mid), operator, deps);
    if (sim.ok) lo = mid;
    else if (sim.selector === "0xa4875a49") hi = mid;
    else throw failFor(sim);
  }
  return lo >= minCents ? lo : 0;
}

/** Prepara (firma) el mint SIN emitirlo (v0.220): valida
 *  operator/cadena/topes en cadena, asigna el nonce con el
 *  asignador persistente del llamador (sin colisiones entre
 *  mints concurrentes) y devuelve {amount, txHash, rawTx,
 *  nonce} para persistirlo ANTES de broadcast. Un crash tras
 *  emitir ya no puede doble-mintear: el reintento reemite la
 *  MISMA transacción firmada o finaliza por su hash. */
async function prepareSmelteryMint(
  { player, amount, dailyCap, allocateNonce, creditId,
    allowEarnedOverflow = false }, deps = {},
) {
  const capGold = Math.min(12, Math.max(0, dailyCap || 0));
  const wanted = round2(Math.max(0, amount || 0));
  const wantedCents = Math.round(wanted * 100);
  const operator = lower(
    deps.operatorAddress || GOLD_CONFIG.bankOperatorWallet);
  const playerWord = lower(player).replace(/^0x/, "").padStart(64, "0");
  // v0.625: sin getters de contadores (internos en
  // BankV4+), lo que cabe hoy se simula contra el Banco.
  const smelteryFitCents = await bankOperatorFitCents({
    kind: "smeltery", operator,
    hiCents: Math.min(wantedCents, Math.round(capGold * 100)),
    minCents: 100,
    buildData: (cents) =>
      selectorOf("creditSmeltery(address,uint256,uint256,bytes32)") +
      playerWord +
      wordHex(BigInt(cents) * 10n ** 16n) +
      wordHex(goldToWei(capGold)) +
      crypto.randomBytes(32).toString("hex"),
  }, deps);
  let mintable = 0;
  let mintKind = "smeltery";
  if (wantedCents >= 100 && smelteryFitCents >= wantedCents) {
    mintable = wanted; mintKind = "smeltery";
  } else {
    // v0.473: el resto de una fundición VERIFICADA mintea
    // por creditEarned (15/día, 500 global) si entero cabe
    // ahí; sin verificar no hay desborde (tope Sybil).
    const earnedFitCents = allowEarnedOverflow
      ? await bankOperatorFitCents({
          kind: "earned", operator,
          hiCents: Math.min(wantedCents,
            GOLD_CONFIG.bankEarnedDailyCapGold * 100),
          minCents: 1,
          buildData: (cents) =>
            selectorOf("creditEarned(address,uint256,bytes32)") +
            playerWord +
            wordHex(BigInt(cents) * 10n ** 16n) +
            crypto.randomBytes(32).toString("hex"),
        }, deps)
      : 0;
    if (wantedCents > 0 && earnedFitCents >= wantedCents) {
      mintable = wanted; mintKind = "earned";
    } else if (smelteryFitCents >= 100) {
      mintable = smelteryFitCents / 100; mintKind = "smeltery";
    } else if (earnedFitCents > 0) {
      mintable = earnedFitCents / 100; mintKind = "earned";
    }
  }
  if (!(mintable > 0) || (mintKind === "smeltery" && mintable < 1))
    throw new MintError(
      "mint_cap_reached: hoy ya cubriste los topes diarios del Banco y no se puede mintear más; tu oro sigue acumulado y mañana podrás reclamarlo",
      { detail: { kind: "smeltery", reason: "cap_reached",
        amount: wanted, dailyCap: capGold } },
    );
  // v0.326 (medio 8): nunca copiar el claimId crudo a
  // calldata (un id no hex revertía el mint y el claim
  // fallido se retenía); bytes32 derivado como el resto.
  const creditHex = bankBytes32Word(creditId);
  const data = mintKind === "earned"
    ? selectorOf("creditEarned(address,uint256,bytes32)") +
      playerWord + wordHex(goldToWei(mintable)) + creditHex
    : selectorOf("creditSmeltery(address,uint256,uint256,bytes32)") +
      playerWord +
      wordHex(goldToWei(mintable)) +
      wordHex(goldToWei(capGold)) +
      creditHex;
  const prepared = await prepareBankOperatorTx(
    { data, allocateNonce,
      revertErrors: {
        cap: "mint_cap_reached: hoy ya cubriste los topes diarios del Banco y no se puede mintear más; tu oro sigue acumulado y mañana podrás reclamarlo",
      } }, deps,
  );
  return { amount: mintable, kind: mintKind, ...prepared };
}

/** Emite un mint ya firmado y persistido, y espera su
 *  recibo. Reemitir la misma rawTx es idempotente (already
 *  known / nonce too low = ya está en cadena o en mempool).
 *  Un error de envío ambiguo deja el claim en vuelo con su
 *  hash: nunca se firma otra transacción para el mismo
 *  claim. */
async function broadcastSmelteryMint(prepared, player, deps = {}) {
  const { amount, txHash, rawTx } = prepared;
  await assertSessionAliveFresh(); // v0.460 run-7 #36
  try {
    const sentHash = await rpc("eth_sendRawTransaction", [rawTx], deps);
    if (isHash(sentHash) && lower(sentHash) !== lower(txHash))
      throw new MintError(
        "mint_rpc: el RPC devolvió un hash distinto al firmado",
        { txHash: lower(txHash), sent: true, amount },
      );
  } catch (error) {
    if (error instanceof MintError) throw error;
    const msg = String(error && error.message || error).toLowerCase();
    if (!/already known|nonce too low|already imported/.test(msg))
      throw new MintError("mint_pending: el movimiento se envió pero aún no se confirma; reintenta para finalizarlo sin duplicar", {
        txHash: lower(txHash), sent: true, amount,
      });
  }
  let receipt;
  try {
    receipt = await waitMintReceipt(txHash, deps);
  } catch (error) {
    if (error instanceof MintError && error.amount === null)
      error.amount = amount;
    throw error;
  }
  verifySmelteryMintReceipt(receipt, player, amount, prepared.kind);
  return {
    amount, kind: prepared.kind || "smeltery",
    txHash: lower(txHash),
    blockNumber: parseInt(String(receipt.blockNumber || "0x0"), 16),
  };
}

/** Preparar + emitir en una llamada (compatibilidad). */
async function mintSmelteryOnChain(args, deps = {}) {
  const prepared = await prepareSmelteryMint(args, deps);
  return broadcastSmelteryMint(prepared, args.player, deps);
}

/** Espera el recibo con confirmaciones seguras. Revertida =
 *  MintError sent=false (se devuelve la reserva); sin recibo
 *  tras el plazo = sent=true con hash (reserva mantenida, el
 *  reintento con el mismo claimId finaliza). */
async function waitMintReceipt(txHash, deps = {}) {
  const deadline = Date.now() + (deps.mintTimeoutMs ?? 45_000);
  const pollMs = deps.mintPollMs ?? 1_500;
  // v0.509: cada sondeo acotado a 4 s por endpoint; con 8 s
  // un RPC lento estiraba cada vuelta y el plazo total se
  // pasaba de largo sin que el cliente viera confirmación.
  const pollDeps = { ...deps,
    rpcTimeoutMs: Math.min(deps.rpcTimeoutMs ?? 4000, 4000) };
  for (;;) {
    let receipt = null;
    try {
      receipt = await rpc("eth_getTransactionReceipt", [txHash], pollDeps);
    } catch {
      receipt = null;
    }
    if (receipt) {
      if (receipt.status !== "0x1")
        throw new MintError(
          "mint_reverted: la transacción de mint falló en cadena; el oro sigue reclamable",
          { txHash: lower(txHash), sent: false },
        );
      if (await receiptConfirmed(receipt, pollDeps)) return receipt;
      // Recibo bueno pero aún sin confirmaciones seguras: se
      // sigue esperando hasta el plazo; pasado este, el recibo
      // exitoso ya es confirmación suficiente para acreditar.
      if (Date.now() > deadline) return receipt;
    } else if (Date.now() > deadline) {
      throw new MintError(
        "mint_pending: el mint se envió pero aún no se confirma; reintenta reclamar para finalizarlo sin mintear dos veces",
        { txHash: lower(txHash), sent: true },
      );
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }
}

/** El recibo debe traer SmelteryGoldCredited del Banco
 *  activo para este jugador por el importe exacto. */
function verifySmelteryMintReceipt(receipt, player, amount, kind) {
  // v0.473: el desborde verificado mintea por creditEarned;
  // su evento es EarnedGoldCredited, no SmelteryGoldCredited.
  return verifyBankEventReceipt(
    receipt,
    kind === "earned"
      ? BANK_EVENT_TOPICS.earnedCredited
      : BANK_EVENT_TOPICS.smelteryCredited,
    player, amount,
  );
}

// ------------------------------------------------------------------
// Claim de Fundición con mint real (v0.210): reserva ->
// mint en cadena -> finalización. La reserva consume
// allowance/topes y mueve la cola aceptada a in-flight; solo
// al confirmar el mint se acredita el saldo nuevo. Fallo sin
// envío o revertido devuelve la reserva entera. Idempotente
// por claimId: un claim minteado devuelve su mint; uno
// enviado sin confirmar se finaliza al reintentar.
// ------------------------------------------------------------------

const SMELTERY_CLAIM_TTL_MS = 15 * 60_000;

/** Poda de claims de fundición (v0.326, medio 8): fallidos
 *  fuera a la hora, minteados a los 7 días, tope 50 por
 *  wallet y 5000 global (los más viejos no-minteando). El
 *  bucle refund ya no llena el documento sin límite. */
function pruneSmelteryClaimsDb(db, nowMs = Date.now()) {
  db.smelteryClaims = db.smelteryClaims &&
    typeof db.smelteryClaims === "object" ? db.smelteryClaims : {};
  const DAY = 86_400_000;
  for (const [id, claim] of Object.entries(db.smelteryClaims)) {
    if (!claim) { delete db.smelteryClaims[id]; continue; }
    if (claim.status === "failed" &&
        nowMs - (claim.failedAt || claim.createdAt || 0) > 3600_000)
      delete db.smelteryClaims[id];
    else if (claim.status === "minted" &&
        nowMs - (claim.mintedAt || claim.createdAt || 0) > 7 * DAY)
      delete db.smelteryClaims[id];
    else if (claim.status !== "minting" &&
        nowMs - (claim.createdAt || 0) > 7 * DAY)
      delete db.smelteryClaims[id];
  }
  const byWallet = {};
  for (const claim of Object.values(db.smelteryClaims)) {
    if (claim && claim.status !== "minting")
      (byWallet[claim.userId] = byWallet[claim.userId] || []).push(claim);
  }
  for (const list of Object.values(byWallet)) {
    list.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    while (list.length > 50) delete db.smelteryClaims[list.shift().id];
  }
  const all = Object.values(db.smelteryClaims)
    .filter((c) => c && c.status !== "minting")
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  while (Object.keys(db.smelteryClaims).length > 5000 && all.length)
    delete db.smelteryClaims[all.shift().id];
}
function publicSmelteryMint(claim) {
  if (!claim || claim.status !== "minted") return null;
  return {
    amount: claim.mintedAmount || 0,
    txHash: claim.txHash,
    explorerUrl: `${GOLD_CONFIG.explorerUrl}/tx/${claim.txHash}`,
    queuedRemaining: claim.queuedRemaining || 0,
  };
}

/** Devuelve la reserva de un claim que no minteó: allowance,
 *  topes del día y cola vuelven a como estaban.
 *  Ronda 20 (alto): en un claim parcial por deuda la fase 1
 *  siembra pendingSmelteryMint = blockedAmount (la parte de
 *  producción nueva + cola previa que no mintea). Al
 *  devolver allowance/topes la producción nueva vuelve al
 *  cliente para re-reportarla, así que su parte bloqueada
 *  (newAmount - total, si total < newAmount) debe SALIR de
 *  la cola en el refund; antes solo se sumaba queuedAmount
 *  (0 en ese caso) y la misma producción quedaba en cola
 *  Y re-aceptable: la sync siguiente neteaba la cola contra
 *  la deuda y re-aceptaba la producción entera (doble
 *  conteo repetible). La parte bloqueada de la cola PREVIA
 *  se queda en cola y la parte de cola que iba a mintear
 *  (queuedAmount) vuelve a ella: pending resultante = cola
 *  previa, exactamente como antes del claim. */
function refundSmelteryClaimDb(db, claim, failure = null) {
  const ledger = db.balances[claim.userId];
  if (ledger) {
    const eco = ensureEconomy(ledger);
    eco.smelteryMintInFlight = round2(Math.max(
      0, (eco.smelteryMintInFlight || 0) - (claim.total || 0),
    ));
    const blockedNewAmount = round2(Math.min(
      typeof claim.blockedAmount === "number"
        ? Math.max(0, claim.blockedAmount) : Infinity,
      Math.max(0, (claim.newAmount || 0) - (claim.total || 0)),
    ));
    eco.pendingSmelteryMint = round2(Math.max(0,
      (eco.pendingSmelteryMint || 0) +
        (claim.queuedAmount || 0) - blockedNewAmount,
    ));
    if ((eco.pendingSmelteryMint || 0) > 0 &&
        Number(claim.dailyCap) > 0)
      eco.pendingSmelteryDailyCap = Math.min(12, claim.dailyCap);
    // v0.473: solo la parte contada contra los topes de
    // Fundición se devuelve a allowance/topes; el desborde
    // verificado nunca los consumió.
    const counted = typeof claim.countedAmount === "number"
      ? claim.countedAmount : (claim.newAmount || 0);
    if (counted > 0) {
      // Ronda 20: el banco de allowance llega a 30 días al
      // tope máximo (360); capar la devolución a 12
      // confiscaba allowance acumulada en cada claim
      // fallido. Mismo tope que la rama mintable<1.
      eco.fundicionAllowance = round2(Math.min(
        FUNDICION_DAILY_CAP[5] * 30,
        (eco.fundicionAllowance || 0) + counted,
      ));
      if (eco.smelteryAcceptedByDay &&
          typeof eco.smelteryAcceptedByDay[claim.dayKey] === "number")
        eco.smelteryAcceptedByDay[claim.dayKey] = round2(Math.max(
          0, eco.smelteryAcceptedByDay[claim.dayKey] - counted,
        ));
      if (db.globalCaps && db.globalCaps.smelteryByDay &&
          typeof db.globalCaps.smelteryByDay[claim.dayKey] === "number")
        db.globalCaps.smelteryByDay[claim.dayKey] = round2(Math.max(
          0, db.globalCaps.smelteryByDay[claim.dayKey] - counted,
        ));
      // v0.336 (bajo 61): el subtope no verificado también
      // se devuelve; fallos inducidos no lo agotan.
      if (claim.unverified && db.globalCaps &&
          db.globalCaps.smelteryUnverifiedByDay &&
          typeof db.globalCaps.smelteryUnverifiedByDay[claim.dayKey] ===
            "number")
        db.globalCaps.smelteryUnverifiedByDay[claim.dayKey] =
          round2(Math.max(0,
            db.globalCaps.smelteryUnverifiedByDay[claim.dayKey] -
              counted));
    }
  }
  claim.status = "failed";
  claim.failedAt = Date.now();
  // v0.625: la causa real queda en el claim (antes solo
  // status/txHash y el fallo era indistinguible).
  if (failure) claim.failure = failure;
}

/** Acredita un mint confirmado: saldo nuevo entra, la cola
 *  minteada sale, el resto no minteado por tope en cadena
 *  vuelve a la cola (ya aceptado, reclamable otro día). */
function finalizeSmelteryClaimDb(db, claim, mintedAmount, txHash, nowMs) {
  const ledger = db.balances[claim.userId];
  const queuedMinted = Math.min(mintedAmount, claim.queuedAmount || 0);
  const queuedRemaining = round2(
    (claim.total || 0) - mintedAmount,
  );
  if (ledger) {
    const eco = ensureEconomy(ledger);
    eco.smelteryMintInFlight = round2(Math.max(
      0, (eco.smelteryMintInFlight || 0) - (claim.total || 0),
    ));
    eco.pendingSmelteryMint = round2(
      (eco.pendingSmelteryMint || 0) + queuedRemaining,
    );
    if (queuedRemaining > 0 && (claim.newAmount || 0) > 0 &&
        Number(claim.dailyCap) > 0)
      eco.pendingSmelteryDailyCap = Math.min(12, claim.dailyCap);
    // Ronda 10 (bajo): si verifyEconomyTx ya registró este
    // mint y contó parte contra la cola, no se duplica en
    // smelteryMintedOnChain al finalizar el claim.
    const priorMintTx = db.economyTxs && txHash
      ? db.economyTxs[lower(txHash)] : null;
    const priorCounted = priorMintTx
      ? (typeof priorMintTx.smelteryCounted === "number"
          ? priorMintTx.smelteryCounted
          : Math.min(priorMintTx.amount || 0, mintedAmount))
      : 0;
    eco.smelteryMintedOnChain = round2(
      (eco.smelteryMintedOnChain || 0) +
        Math.max(0, mintedAmount - priorCounted),
    );
    eco.lastSmelteryMint = {
      amount: mintedAmount, txHash: lower(txHash), at: nowMs,
    };
    // El oro nuevo aceptado entra en saldo ahora que el mint
    // confirmó (la parte no minteada por tope queda en cola
    // como derecho, igual que antes de la v0.210).
    ledger.balance = round2(ledger.balance + (claim.newAmount || 0));
  }
  claim.status = "minted";
  claim.mintedAmount = mintedAmount;
  claim.queuedRemaining = queuedRemaining;
  claim.txHash = lower(txHash);
  claim.mintedAt = nowMs;
  // Registrado como tx de economía: verifyEconomyTx con este
  // hash ya no descuenta la cola otra vez.
  db.economyTxs = db.economyTxs && typeof db.economyTxs === "object"
    ? db.economyTxs : {};
  if (!db.economyTxs[lower(txHash)])
    db.economyTxs[lower(txHash)] = {
      userId: claim.userId, kind: "smelteryMint",
      amount: mintedAmount, at: nowMs,
      events: [{ kind: "smelteryMint", amount: mintedAmount }],
    };
  return { queuedMinted, queuedRemaining };
}

function assertTxFresh(blockTsMs, nowMs) {
  if (nowMs - blockTsMs > MAX_TX_AGE_MS || blockTsMs - nowMs > 5 * 60_000)
    throw new Error(
      "tx_too_old: el pago tiene más de 1 hora; por seguridad no se acredita. Compra de nuevo y verifica al momento",
    );
}

// ------------------------------------------------------------------
// Documento gold en Supabase (v0.473: única fuente)
// ------------------------------------------------------------------

function emptyDb() {
  return {
    version: 2, resetEpoch: RESET_EPOCH,
    purchases: {}, balances: {}, intents: {},
    migrated: {}, economyTxs: {}, burnIntents: {},
    sessionRevocations: {}, sessionEpochs: {}, globalCaps: {},
    rateLimits: {}, smelteryClaims: {},
  };
}

/** Migra saldo/compras/intenciones de la cuenta anterior
 *  (correo) a la wallet que la reclama desde el mismo
 *  navegador (v0.146). Una sola vez: db.migrated recuerda el
 *  destino. Devuelve true si la migración quedó confirmada
 *  para ESTA wallet (recién hecha o ya hecha antes). */
function migrateLegacyDb(db, userId, legacyUserId, legacyWallet) {
  if (!legacyUserId || legacyUserId === userId) return false;
  db.migrated =
    db.migrated && typeof db.migrated === "object" ? db.migrated : {};
  if (db.migrated[legacyUserId])
    return db.migrated[legacyUserId] === userId;
  const legacyPurchases = Object.values(db.purchases).filter(
    (p) => p && p.userId === legacyUserId,
  );
  // Si la cuenta anterior pagó desde otra wallet embebida
  // distinta a la reclamada, no se entrega nada.
  if (
    legacyWallet &&
    legacyPurchases.length &&
    !legacyPurchases.some((p) => lower(p.from) === lower(legacyWallet))
  )
    return false;
  const legacyLedger = db.balances[legacyUserId];
  const hasLegacyRecord = Boolean(legacyLedger) ||
    legacyPurchases.length > 0 ||
    Object.values(db.burnIntents || {}).some(
      (i) => i && i.userId === legacyUserId) ||
    Object.values(db.economyTxs || {}).some(
      (x) => x && x.userId === legacyUserId) ||
    Object.keys(db.intents || {}).some(
      (k) => k.startsWith(legacyUserId + ":"));
  // v0.336 (bajo 67): sin registro legacy no se confirma
  // ni se deja tombstone que bloquee la migración real.
  if (!hasLegacyRecord) return false;
  // v0.593 (run-8): con vuelos en curso en ambos ledgers la
  // fusión espera a que liquiden (no se pierde ni duplica).
  {
    const a = ensureEconomy(db.balances[userId] || {});
    const b = legacyLedger ? ensureEconomy(legacyLedger) : {};
    if ((a.earnedCreditInFlight && b.earnedCreditInFlight) ||
        (a.consumptionInFlight && b.consumptionInFlight))
      return false;
  }
  if (legacyLedger) {
    const ledger = db.balances[userId];
    if (ledger) {
      ledger.balance = round2(ledger.balance + (legacyLedger.balance || 0));
      ledger.totalPurchased = round2(
        (ledger.totalPurchased || 0) + (legacyLedger.totalPurchased || 0),
      );
      ledger.totalEarned = round2(
        (ledger.totalEarned || 0) + (legacyLedger.totalEarned || 0),
      );
      ledger.totalSpent = round2(
        (ledger.totalSpent || 0) + (legacyLedger.totalSpent || 0),
      );
      ledger.initial = round2(
        (ledger.initial || 0) + (legacyLedger.initial || 0),
      );
      // Fusión completa de economía (v0.255): obligaciones y
      // derechos legacy no se pierden al migrar a un ledger
      // existente (pending burn, entitlements, inventario...).
      const eco = ensureEconomy(ledger);
      const legacyEco = ensureEconomy(legacyLedger);
      // Ronda 18: evidencia de consumo de semillas por
      // rama ANTES de sumar/fusionar campos (después, la
      // evidencia legacy parecería también del destino).
      const seedEvidenceOf = (ledgerSide, ecoSide) => ({
        startConsumed:
          typeof ecoSide.startCreditConsumedTotal === "number"
            ? Math.max(0, ecoSide.startCreditConsumedTotal)
            : ((ledgerSide.totalSpent || 0) > 0 ||
                (ecoSide.intentCoverageConsumed || 0) > 0 ||
                (ecoSide.burnedOnChain || 0) > 0)
              ? Math.max(0, START_GOLD -
                  Math.min(START_GOLD, ecoSide.startCredit || 0))
              : 0,
        fundConsumed:
          typeof ecoSide.fundicionAllowanceConsumedTotal ===
              "number"
            ? Math.max(0,
                ecoSide.fundicionAllowanceConsumedTotal)
            : (ecoSide.fundicionAllowanceSeeded593 === true ||
                (ecoSide.smelteryMintedOnChain || 0) > 0 ||
                (ecoSide.pendingSmelteryMint || 0) > 0 ||
                (ecoSide.smelteryAcceptedByDay &&
                  Object.keys(ecoSide.smelteryAcceptedByDay)
                    .length > 0))
              ? Math.max(0, 24 - Math.min(24,
                  ecoSide.fundicionAllowance || 0))
              : 0,
        earnConsumed:
          typeof ledgerSide.earnAllowanceConsumedTotal ===
              "number"
            ? Math.max(0, ledgerSide.earnAllowanceConsumedTotal)
            : Math.max(0, ledgerSide.totalEarned || 0),
        ironConsumed:
          typeof ledgerSide.ironAllowanceConsumedTotal ===
              "number"
            ? Math.max(0, ledgerSide.ironAllowanceConsumedTotal)
            : ledgerSide.lastSnapshot &&
                Number.isFinite(ledgerSide.lastSnapshot.hierro)
              ? Math.min(IRON_ALLOWANCE_MAX,
                  Math.max(0, ledgerSide.lastSnapshot.hierro))
              : 0,
      });
      const destSeedEvidence = seedEvidenceOf(ledger, eco);
      const legacySeedEvidence =
        seedEvidenceOf(legacyLedger, legacyEco);
      const sumFields = [
        "pendingBurnItem", "pendingBurnUpgrade", "pendingSmelteryMint",
        "smelteryMintedOnChain", "burnedOnChain", "earnedEntitlement",
        "earnedMinted", "nettedBurn", "soldOnChain",
        "legacyBurnedVerified", "migrationMinted",
        "migrationReducedTotal", "consumptionDebited",
        // Ronda 9: robo debitado y ya restituido se fusionan
        // juntos; sin esto migrar reabría la restitución.
        "stealDebited", "restitutionCredited",
        "bankPurchasedGold", "v4PurchasedGold", "v5PurchasedGold",
        "v6PurchasedGold", "v7PurchasedGold", "tradeEarnedTotal",
        "intentCoverageApplied",
        // v0.593 (run-8): nada se pierde al fusionar.
        "tradeEarnedPending", "tradeSyncLifetimeItems",
        "tradeSyncLifetimeValue", "tradeInventoryMigrationItems",
        "tradeInventoryMigrationValue", "activityBacking",
        "consumptionQueueUpkeep", "consumptionQueueSteal",
        "walletGoldMigrated", "legacyConvertedGold",
        "legacyV208ConvertedGold", "legacyDropDebited",
        "migrationCoverageConsumed", "intentCoverageConsumed",
      ];
      for (const f of sumFields)
        eco[f] = round2((eco[f] || 0) + (legacyEco[f] || 0));
      // v0.607: el crédito de gasto pagado se suma si
      // alguna rama ya lo tenía; si ninguna, queda sin
      // definir y la semilla de la sync lo repara desde
      // la cobertura consumida fusionada.
      if (typeof eco.paidSpendCredit === "number" ||
          typeof legacyEco.paidSpendCredit === "number")
        eco.paidSpendCredit = round2(
          (eco.paidSpendCredit || 0) +
            (legacyEco.paidSpendCredit || 0));
      if (typeof legacyEco.migrationEntitlement === "number")
        eco.migrationEntitlement = round2(Math.min(MIGRATION_CAP,
          (typeof eco.migrationEntitlement === "number"
            ? eco.migrationEntitlement : 0) +
          legacyEco.migrationEntitlement));
      // Ronda 10 (alto): lo reclamable en cadena y el
      // entitlement anterior también se fusionan, acotados
      // al tope de migración. Perderlos dejaba la cobertura
      // netear derecho aún reclamable en cadena (doble
      // gasto) y la baja del entitlement sin detectar.
      for (const f of ["migrationOnChainUnclaimed",
          "migrationOnChainEntitlementPrev"]) {
        const legacyVal = typeof legacyEco[f] === "number"
          ? Math.max(0, legacyEco[f]) : null;
        if (legacyVal === null) continue;
        eco[f] = round2(Math.min(MIGRATION_CAP,
          (typeof eco[f] === "number" ? Math.max(0, eco[f]) : 0) +
          legacyVal));
      }
      // Ronda 10 (medio): el robo debitado por clave de
      // incidente se fusiona por clave; la recuperación y
      // la restitución por clave no se pierden al migrar.
      eco.stealDebitedByKey = eco.stealDebitedByKey &&
          typeof eco.stealDebitedByKey === "object"
        ? eco.stealDebitedByKey : {};
      for (const [k, v] of Object.entries(
          legacyEco.stealDebitedByKey || {}))
        eco.stealDebitedByKey[k] = round2(
          (eco.stealDebitedByKey[k] || 0) +
          Math.max(0, Number(v) || 0));
      // Ronda 13: la cola de robo por clave también se
      // fusiona; el contador ya se sumó arriba y el mapa
      // queda como detalle atribuible.
      {
        // El contador ya viene sumado: el mapa se fusiona
        // desde el detalle crudo de ambos (stealQueueEntries
        // sobre eco sintetizaría el total ya sumado y
        // duplicaría la parte legacy).
        const merged = {};
        for (const src of [eco, legacyEco]) {
          const rawMap = src.consumptionQueueStealByKey &&
              typeof src.consumptionQueueStealByKey === "object"
            ? src.consumptionQueueStealByKey : {};
          for (const [k, v] of Object.entries(rawMap))
            merged[k] = round2((merged[k] || 0) +
              consumptionQueueAmount(v));
        }
        const mapSum = round2(Object.values(merged)
          .reduce((a, v) => a + v, 0));
        const counterSum = consumptionQueueAmount(
          eco.consumptionQueueSteal);
        if (counterSum > mapSum + 0.001) {
          const key = typeof eco.consumptionQueueStealKey ===
              "string" ? eco.consumptionQueueStealKey
            : typeof legacyEco.consumptionQueueStealKey ===
              "string" ? legacyEco.consumptionQueueStealKey : "";
          merged[key] = round2((merged[key] || 0) +
            counterSum - mapSum);
        }
        if (Object.keys(merged).length) saveStealQueue(eco, merged);
        eco.consumptionQueueUpkeepClientKnown = round2(
          (eco.consumptionQueueUpkeepClientKnown || 0) +
          (legacyEco.consumptionQueueUpkeepClientKnown || 0));
        eco.consumptionQueueStealClientKnownByKey =
          eco.consumptionQueueStealClientKnownByKey &&
            typeof eco.consumptionQueueStealClientKnownByKey ===
              "object"
            ? eco.consumptionQueueStealClientKnownByKey : {};
        for (const [k, v] of Object.entries(
            legacyEco.consumptionQueueStealClientKnownByKey || {}))
          eco.consumptionQueueStealClientKnownByKey[k] = round2(
            (eco.consumptionQueueStealClientKnownByKey[k] || 0) +
            consumptionQueueAmount(v));
        // Backing heredado sumado: re-migrar la semilla en
        // la próxima sync con actividad (ronda 13).
        // Ronda 19 (medio-bajo): el high-water de actividad
        // también se fusiona. totalEarned/activityBacking
        // se sumaban pero seen quedaba el del destino: con
        // destino seen/totalEarned 10/10 y legacy 100/90
        // (backing 0 en ambos, sin forzar V2=false), la
        // sync sumaba lifetime-seen=90 como respaldo nuevo
        // y acreditaba 60 ya ganados en la rama legacy.
        // seen manda por máximo y, si el legacy trae seen
        // o totalEarned, la próxima sync re-migra (rama no
        // V2, que capa a lifetime-totalEarned) aunque su
        // backing heredado sea 0.
        const legacySeen =
          typeof legacyEco.activityGoldEarnedSeen === "number" &&
            Number.isFinite(legacyEco.activityGoldEarnedSeen)
            ? Math.max(0, legacyEco.activityGoldEarnedSeen)
            : null;
        if (legacySeen !== null)
          eco.activityGoldEarnedSeen = round2(Math.max(
            typeof eco.activityGoldEarnedSeen === "number" &&
                Number.isFinite(eco.activityGoldEarnedSeen)
              ? Math.max(0, eco.activityGoldEarnedSeen) : 0,
            legacySeen));
        if ((legacyEco.activityBacking || 0) > 0 ||
            legacySeen !== null ||
            (legacyLedger.totalEarned || 0) > 0)
          eco.activityBackingV2 = false;
      }
      // Ronda 17: mismo incidente en ambos ledgers manda
      // el máximo derivado; un incidente legacy distinto
      // no se pierde: queda como recuperación pendiente
      // (y su pendiente/high-water ya viajaron arriba).
      if (legacyEco.stealDerived && eco.stealDerived &&
          legacyEco.stealDerived.key === eco.stealDerived.key)
        eco.stealDerived = { key: eco.stealDerived.key,
          amount: Math.max(eco.stealDerived.amount || 0,
            legacyEco.stealDerived.amount || 0) };
      else if (!eco.stealDerived && legacyEco.stealDerived)
        eco.stealDerived = legacyEco.stealDerived;
      else if (legacyEco.stealDerived &&
          !eco.stealRecoveryPending)
        eco.stealRecoveryPending = legacyEco.stealDerived;
      if (legacyEco.stealRecoveryPending &&
          eco.stealRecoveryPending &&
          legacyEco.stealRecoveryPending.key ===
            eco.stealRecoveryPending.key)
        eco.stealRecoveryPending = {
          key: eco.stealRecoveryPending.key,
          amount: Math.max(eco.stealRecoveryPending.amount || 0,
            legacyEco.stealRecoveryPending.amount || 0) };
      else if (!eco.stealRecoveryPending &&
          legacyEco.stealRecoveryPending)
        eco.stealRecoveryPending = legacyEco.stealRecoveryPending;
      if (!eco.restitutionByStealKey && legacyEco.restitutionByStealKey)
        eco.restitutionByStealKey = legacyEco.restitutionByStealKey;
      // Ronda 16 (bajo): la semilla única de allowance de
      // fundición también se fusiona con OR. Sin esto, si
      // el legacy ya la había sembrado (hasta 24 = 2 x
      // tope 12) y el destino no, la siguiente sync la
      // sembraba otra vez sobre la allowance fusionada.
      for (const f of ["smelteryVerified", "smelteryBuildPaid",
          "fundicionAllowanceSeeded593",
          "treasuryGate654Credited"])
        eco[f] = eco[f] === true || legacyEco[f] === true;
      for (const mapName of [
        "tradeInventory", "tradeEquipped", "shopPurchases",
        "tradeNonTradeable", "tradeDeferredNonTradeable",
        "tradeDeferredInventory", "tradeDeferredEquipped",
        "tradeSyncLifetime",
        "tradeSyncLifetimeByClass",
      ]) {
        eco[mapName] = eco[mapName] && typeof eco[mapName] === "object"
          ? eco[mapName] : {};
        for (const [item, qty] of Object.entries(legacyEco[mapName] || {}))
          eco[mapName][item] = (eco[mapName][item] || 0) + (Number(qty) || 0);
      }
      eco.tradeEscrows = { ...(legacyEco.tradeEscrows || {}),
        ...(eco.tradeEscrows || {}) };
      // v0.593 (run-8): contadores diarios, allowance,
      // migración de inventario y vuelos. Ronda 15 (bajo):
      // manda el día MÁS RECIENTE de los dos ledgers. Antes
      // solo se sumaba si los días coincidían: si el destino
      // venía de un día anterior, los contadores legacy de
      // hoy se perdían y la siguiente sync reseteaba a 0,
      // reabriendo el tope diario ya consumido. Día legacy
      // anterior al destino: caducado, no suma. Mismo día:
      // suma. Sin día en un lado, se suma fail-closed y se
      // adopta el día conocido.
      const mergeDailyCounter = (dayField, valueField) => {
        const legacyDay = typeof legacyEco[dayField] === "string"
          ? legacyEco[dayField] : null;
        const ecoDay = typeof eco[dayField] === "string"
          ? eco[dayField] : null;
        if (legacyDay && ecoDay && legacyDay < ecoDay) return;
        if (legacyDay && ecoDay && legacyDay > ecoDay) {
          eco[dayField] = legacyDay;
          eco[valueField] = round2(legacyEco[valueField] || 0);
          return;
        }
        if (legacyDay && !ecoDay) eco[dayField] = legacyDay;
        eco[valueField] = round2(
          (eco[valueField] || 0) + (legacyEco[valueField] || 0));
      };
      mergeDailyCounter("earnedDayKey", "earnedCreditedToday");
      mergeDailyCounter("tradeEarnedDay", "tradeEarnedToday");
      {
        const legacyDay = typeof legacyEco.tradeSyncDay === "string"
          ? legacyEco.tradeSyncDay : null;
        const ecoDay = typeof eco.tradeSyncDay === "string"
          ? eco.tradeSyncDay : null;
        if (!(legacyDay && ecoDay && legacyDay < ecoDay)) {
          const adoptLegacy = Boolean(
            legacyDay && ecoDay && legacyDay > ecoDay);
          if (legacyDay && (adoptLegacy || !ecoDay))
            eco.tradeSyncDay = legacyDay;
          eco.tradeSyncTodayItems =
            (adoptLegacy ? 0 : (eco.tradeSyncTodayItems || 0)) +
            (legacyEco.tradeSyncTodayItems || 0);
          eco.tradeSyncTodayValue = round2(
            (adoptLegacy ? 0 : (eco.tradeSyncTodayValue || 0)) +
            (legacyEco.tradeSyncTodayValue || 0));
          eco.tradeSyncToday = adoptLegacy
            ? {} : (eco.tradeSyncToday || {});
          for (const [k, v] of Object.entries(
              legacyEco.tradeSyncToday || {}))
            eco.tradeSyncToday[k] =
              (eco.tradeSyncToday[k] || 0) + (Number(v) || 0);
        }
      }
      eco.smelteryAcceptedByDay = eco.smelteryAcceptedByDay || {};
      for (const [k, v] of Object.entries(
          legacyEco.smelteryAcceptedByDay || {}))
        eco.smelteryAcceptedByDay[k] = round2(
          (eco.smelteryAcceptedByDay[k] || 0) + (Number(v) || 0));
      // Ronda 17 (bajo-medio) + ronda 18 (bajo-medio):
      // startCredit y allowance de fundición son semillas
      // únicas por jugador, no saldos sumables, y gastar
      // en una rama antes de fusionar ya no resucita la
      // semilla de la otra (destino gastado a 0 + legacy
      // 10/24 fusionaba 10/24: beneficio total 20/48).
      // Restante = semilla/acumulado único (máximo de
      // saldo+consumido entre ramas) menos lo consumido
      // en AMBAS ramas, con contadores de gasto
      // persistidos; sin contador se infiere lo consumido
      // solo con evidencia de gasto en esa rama (gasto
      // total/cobertura consumida, semilla de fundición
      // ya hecha o mint/aceptado registrado), para no
      // confiscar la semilla de una rama que nunca la
      // tuvo. El contador fusionado suma ambas ramas:
      // re-fusionar tampoco resucita.
      const mergeSeedRemaining = (
        destBal, legacyBal, destConsumed, legacyConsumed, cap,
      ) => round2(Math.max(0, Math.min(cap,
        Math.max(destBal + destConsumed,
          legacyBal + legacyConsumed) -
          destConsumed - legacyConsumed)));
      const destStartConsumed = destSeedEvidence.startConsumed;
      const legacyStartConsumed =
        legacySeedEvidence.startConsumed;
      eco.startCredit = mergeSeedRemaining(
        Math.min(START_GOLD, eco.startCredit || 0),
        Math.min(START_GOLD, legacyEco.startCredit || 0),
        destStartConsumed, legacyStartConsumed, START_GOLD);
      eco.startCreditConsumedTotal = round2(
        destStartConsumed + legacyStartConsumed);
      const destFundConsumed = destSeedEvidence.fundConsumed;
      const legacyFundConsumed = legacySeedEvidence.fundConsumed;
      eco.fundicionAllowance = mergeSeedRemaining(
        eco.fundicionAllowance || 0,
        legacyEco.fundicionAllowance || 0,
        destFundConsumed, legacyFundConsumed, 360);
      eco.fundicionAllowanceConsumedTotal = round2(
        destFundConsumed + legacyFundConsumed);
      // Ronda 18: celdas en ruina ya cobradas se fusionan
      // por unión; migrar no vuelve a cobrar su ventana.
      eco.upkeepRuinedChargedByCell =
        eco.upkeepRuinedChargedByCell &&
          typeof eco.upkeepRuinedChargedByCell === "object"
          ? eco.upkeepRuinedChargedByCell : {};
      for (const [k, v] of Object.entries(
          legacyEco.upkeepRuinedChargedByCell || {}))
        eco.upkeepRuinedChargedByCell[k] = Math.max(
          eco.upkeepRuinedChargedByCell[k] || 0,
          Number(v) || 0);
      // Ronda 17 (medio): el devengado sin derivar también
      // se transfiere al fusionar. Antes upkeepDerivedAt/
      // tasa no se fusionaban: si el destino no los tenía,
      // el upkeep legacy se perdonaba entero, y el robo
      // observado solo viajaba si el destino no tenía
      // stealDerived. Pendientes se suman (obligación),
      // high-water y tasa mandan por máximo y el reloj de
      // derivación por el más antiguo conocido.
      eco.upkeepAccruedPending = round2(
        (eco.upkeepAccruedPending || 0) +
        (legacyEco.upkeepAccruedPending || 0));
      for (const mapName of ["stealAccruedPendingByKey",
          "stealHighWaterByKey"]) {
        eco[mapName] = eco[mapName] &&
            typeof eco[mapName] === "object" ? eco[mapName] : {};
        for (const [k, v] of Object.entries(
            legacyEco[mapName] || {})) {
          const amount = consumptionQueueAmount(v);
          eco[mapName][k] = mapName === "stealHighWaterByKey"
            ? round2(Math.max(eco[mapName][k] || 0, amount))
            : round2((eco[mapName][k] || 0) + amount);
        }
      }
      {
        const rateOf = (e) => typeof e.upkeepRatePerMin ===
            "number" && Number.isFinite(e.upkeepRatePerMin)
          ? Math.max(0, e.upkeepRatePerMin) : null;
        const rates = [rateOf(eco), rateOf(legacyEco)]
          .filter((r) => r !== null);
        if (rates.length)
          eco.upkeepRatePerMin = Math.max(...rates);
        const startOf = (e, ledgerSide) => {
          if (typeof e.upkeepDerivedAt === "number")
            return e.upkeepDerivedAt;
          if (rateOf(e) === null &&
              !(e.upkeepAccruedPending > 0)) return null;
          const fallback = ledgerSide &&
            (ledgerSide.lastSyncAt || ledgerSide.initialAt);
          return typeof fallback === "number" ? fallback : null;
        };
        const starts = [
          startOf(eco, ledger), startOf(legacyEco, legacyLedger),
        ].filter((t) => t !== null);
        if (starts.length)
          eco.upkeepDerivedAt = Math.min(...starts);
        // Snapshot de fundición: manda el más reciente (el
        // reloj de allowance no retrocede al fusionar) y
        // la primera observación por la más antigua.
        const snapOf = (e) => e.fundicionSnapshot &&
            typeof e.fundicionSnapshot === "object" &&
            Number.isFinite(e.fundicionSnapshot.at)
          ? e.fundicionSnapshot : null;
        const snapA = snapOf(eco);
        const snapB = snapOf(legacyEco);
        if (snapB && (!snapA || snapB.at > snapA.at))
          eco.fundicionSnapshot = { ...snapB };
        const firsts = [eco.fundicionSnapshotFirstAt,
          legacyEco.fundicionSnapshotFirstAt]
          .filter((t) => typeof t === "number");
        if (firsts.length)
          eco.fundicionSnapshotFirstAt = Math.min(...firsts);
        const fallbacks = [eco.fundicionFallbackAllowanceAt,
          legacyEco.fundicionFallbackAllowanceAt]
          .filter((t) => typeof t === "number");
        if (fallbacks.length)
          eco.fundicionFallbackAllowanceAt = Math.max(...fallbacks);
      }
      if (legacyEco.tradeInventoryMigratedAt &&
          (!eco.tradeInventoryMigratedAt ||
            legacyEco.tradeInventoryMigratedAt <
              eco.tradeInventoryMigratedAt))
        eco.tradeInventoryMigratedAt =
          legacyEco.tradeInventoryMigratedAt;
      if (!eco.earnedCreditInFlight && legacyEco.earnedCreditInFlight)
        eco.earnedCreditInFlight = legacyEco.earnedCreditInFlight;
      if (!eco.consumptionInFlight && legacyEco.consumptionInFlight)
        eco.consumptionInFlight = legacyEco.consumptionInFlight;
      eco.intentCoverageCredits = [
        ...(Array.isArray(eco.intentCoverageCredits)
          ? eco.intentCoverageCredits : []),
        ...(Array.isArray(legacyEco.intentCoverageCredits)
          ? legacyEco.intentCoverageCredits : []),
      ].slice(-50);
      // Ronda 12: los equipados abiertos no se pierden al
      // fusionar (son la prueba para liberar por consumeId).
      eco.tradeConsumeLog = pruneTradeConsumeLog([
        ...(Array.isArray(eco.tradeConsumeLog) ? eco.tradeConsumeLog : []),
        ...(Array.isArray(legacyEco.tradeConsumeLog)
          ? legacyEco.tradeConsumeLog : []),
      ]);
      // Ronda 18 (bajo-medio): mismo patrón en
      // earn/iron allowance: el máximo resucitaba lo ya
      // gastado en la rama destino. Restante = acumulado
      // único (máximo saldo+consumido) menos consumido
      // en ambas ramas. Sin contador, lo consumido de
      // earn se infiere del total ganado (cada crédito/
      // neteo de ganado consumió allowance) y lo de iron
      // del snapshot de hierro aceptado.
      const destEarnConsumed = destSeedEvidence.earnConsumed;
      const legacyEarnConsumed = legacySeedEvidence.earnConsumed;
      ledger.earnAllowance = mergeSeedRemaining(
        ledger.earnAllowance || 0,
        legacyLedger.earnAllowance || 0,
        destEarnConsumed, legacyEarnConsumed,
        EARN_ALLOWANCE_MAX);
      ledger.earnAllowanceConsumedTotal = round2(
        destEarnConsumed + legacyEarnConsumed);
      const destIronConsumed = destSeedEvidence.ironConsumed;
      const legacyIronConsumed = legacySeedEvidence.ironConsumed;
      ledger.ironAllowance = mergeSeedRemaining(
        ledger.ironAllowance || 0,
        legacyLedger.ironAllowance || 0,
        destIronConsumed, legacyIronConsumed,
        IRON_ALLOWANCE_MAX);
      ledger.ironAllowanceConsumedTotal = round2(
        destIronConsumed + legacyIronConsumed);
    } else {
      db.balances[userId] = legacyLedger;
    }
    delete db.balances[legacyUserId];
  }
  for (const purchase of legacyPurchases) purchase.userId = userId;
  for (const intent of Object.values(db.burnIntents || {})) {
    if (intent && intent.userId === legacyUserId) intent.userId = userId;
  }
  for (const tx of Object.values(db.economyTxs || {})) {
    if (tx && tx.userId === legacyUserId) tx.userId = userId;
  }
  for (const key of Object.keys(db.intents)) {
    if (key.startsWith(legacyUserId + ":")) {
      db.intents[userId + key.slice(legacyUserId.length)] = db.intents[key];
      delete db.intents[key];
    }
  }
  db.migrated[legacyUserId] = userId;
  return true;
}

/** Siembra del reinicio v0.638: doc limpio con los
 *  ledgers de las 5 afectadas (saldo único = 10
 *  iniciales + migrado + 500; derecho on-chain =
 *  migrado + 500 aún sin reclamar) e historial
 *  legible. Del doc anterior solo sobreviven sesiones
 *  (nadie se desloguea) y el estado de nonces del
 *  operator (seguridad de firma) y el registro de
 *  IDs de entidades (sin reutilizar IDs). */
function seedResetDb(oldDb, nowMs) {
  const db = emptyDb();
  const old = oldDb && typeof oldDb === "object" ? oldDb : {};
  for (const key of [
    "sessionEpochs", "sessionRevocations", "sessionSeen",
    "sessionChallenges", "operatorAbandonedNonces",
    "operatorNonceAllocations", "entityIds",
  ]) {
    if (old[key] && typeof old[key] === "object") db[key] = old[key];
  }
  if (Number.isFinite(Number(old.operatorNextNonce)))
    db.operatorNextNonce = Number(old.operatorNextNonce);
  const day = utcDayKey(nowMs);
  for (const [wallet, grant] of Object.entries(RESET_638_GRANTS)) {
    const migrated = round2(grant.migrated);
    const entitlement = round2(migrated + RESET_GOLD_PACKAGE);
    const movements = [
      { kind: "start", amount: START_GOLD, at: nowMs, day },
    ];
    if (migrated > 0)
      movements.push({
        kind: "reset_migrated", amount: migrated, at: nowMs, day,
      });
    movements.push({
      kind: "reset_package", amount: RESET_GOLD_PACKAGE,
      at: nowMs, day,
    });
    db.balances[wallet] = {
      balance: round2(START_GOLD + entitlement),
      initialAt: nowMs,
      lastSyncAt: nowMs,
      totalEarned: 0,
      totalSpent: 0,
      totalPurchased: migrated,
      earnAllowance: EARN_ALLOWANCE_INITIAL,
      ironAllowance: IRON_ALLOWANCE_INITIAL,
      // El paquete de 10.000 de hierro ya es el snapshot
      // base: la primera sync no lo recorta al tope de
      // cuenta nueva (3.600).
      lastSnapshot: { at: nowMs, hierro: RESET_IRON_GRANT },
      goldMovements: movements,
      economy: {
        startCredit: START_GOLD,
        bankPurchasedGold: migrated,
        bankMigrationEntitlement: entitlement,
        bankMigrationClaimed: 0,
        bankMigrationRemaining: entitlement,
        upkeepDerivedAt: nowMs,
        upkeepRatePerMin: 0,
      },
    };
  }
  return db;
}
function normalizeDb(db) {
  if (!db || typeof db !== "object") return seedResetDb(null, Date.now());
  // Reinicio v0.638: doc anterior a la época (o recreado
  // por el cliente viejo en la ventana previa al
  // redespliegue) se descarta y se re-siembra.
  if (db.resetEpoch !== RESET_EPOCH)
    return seedResetDb(db, Date.now());
  db.purchases =
    db.purchases && typeof db.purchases === "object" ? db.purchases : {};
  // Libro mayor de oro (v0.134) e intenciones de compra: los
  // registros anteriores no los traen y nacen vacíos; compras,
  // hashes e historial se conservan intactos.
  db.balances =
    db.balances && typeof db.balances === "object" ? db.balances : {};
  db.intents =
    db.intents && typeof db.intents === "object" ? db.intents : {};
  db.migrated =
    db.migrated && typeof db.migrated === "object" ? db.migrated : {};
  db.economyTxs =
    db.economyTxs && typeof db.economyTxs === "object" ? db.economyTxs : {};
  // v0.206: intenciones de quema, revocación de sesiones,
  // topes globales y rate-limit persistente.
  for (const key of [
    "burnIntents", "sessionRevocations", "sessionEpochs",
    "globalCaps", "rateLimits", "smelteryClaims",
  ]) {
    db[key] = db[key] && typeof db[key] === "object" ? db[key] : {};
  }
  // v0.245: claves de wallet siempre en minúsculas. Una clave
  // checksum heredada se renombra; si ya existe la de
  // minúsculas (la que crea la sesión) manda esa y la otra se
  // descarta para no duplicar saldos.
  for (const map of [db.balances, db.sessionEpochs]) {
    for (const key of Object.keys(map)) {
      if (!/^0x[0-9a-fA-F]{40}$/.test(key) || key === key.toLowerCase())
        continue;
      if (!(key.toLowerCase() in map)) map[key.toLowerCase()] = map[key];
      delete map[key];
    }
  }
  return db;
}

/** Estado de economía V5 del jugador para el panel (v0.184). */
function publicEconomy(ledger) {
  if (!ledger) return null;
  const eco = ledger.economy || {};
  return {
    migrationEntitlement:
      typeof eco.migrationEntitlement === "number"
        ? eco.migrationEntitlement
        : null,
    migrationMinted: eco.migrationMinted || 0,
    pendingBurnItem: eco.pendingBurnItem || 0,
    pendingBurnUpgrade: eco.pendingBurnUpgrade || 0,
    pendingSmelteryMint: eco.pendingSmelteryMint || 0,
    smelteryMintedOnChain: eco.smelteryMintedOnChain || 0,
    // Mint de Fundición reservado/enviado aún sin confirmar
    // (v0.210) y último mint confirmado con su hash, para que
    // el panel muestre la transacción aunque se recargue.
    smelteryMintInFlight: eco.smelteryMintInFlight || 0,
    lastSmelteryMint:
      eco.lastSmelteryMint && typeof eco.lastSmelteryMint === "object" &&
      isHash(eco.lastSmelteryMint.txHash)
        ? {
            amount: Number(eco.lastSmelteryMint.amount) || 0,
            txHash: lower(eco.lastSmelteryMint.txHash),
            at: Number(eco.lastSmelteryMint.at) || 0,
          }
        : null,
    burnedOnChain: eco.burnedOnChain || 0,
    // Fuente única v0.183: derecho de mint del oro ganado,
    // quema neteada contra derecho sin mintear y GGOLD real.
    earnedEntitlement: eco.earnedEntitlement || 0,
    earnedMinted: eco.earnedMinted || 0,
    nettedBurn: eco.nettedBurn || 0,
    ggoldBalance:
      typeof eco.lastGgoldBalance === "number" ? eco.lastGgoldBalance : null,
    legacyGgoldBalance:
      typeof eco.lastLegacyGgoldBalance === "number"
        ? eco.lastLegacyGgoldBalance
        : null,
    soldOnChain: eco.soldOnChain || 0,
    // Legacy ya quemado y verificado (v0.220): el cliente no
    // vuelve a exigirlo si el claim falló tras quemarlo.
    legacyBurnedVerified: eco.legacyBurnedVerified || 0,
    // Oro inicial no redimible que queda (v0.206, anti-alt);
    // libros antiguos sin el campo quedan grandfathered a 0.
    startCredit: eco.startCredit || 0,
    // Banco activo (v0.232): saldo único, migración restante
    // y GGOLD anterior ya bloqueado en el Banco.
    bankBalance:
      typeof eco.lastBankBalance === "number" ? eco.lastBankBalance : null,
    bankMigrationRemaining: eco.bankMigrationRemaining || 0,
    walletGoldMigrated: eco.walletGoldMigrated || 0,
    consumptionDebited: eco.consumptionDebited || 0,
    // Ronda 13: cola de consumo sin liquidar (upkeep/robo)
    // acumulada en servidor; el candidato sale de aquí.
    consumptionQueueUpkeep: eco.consumptionQueueUpkeep || 0,
    consumptionQueueSteal: eco.consumptionQueueSteal || 0,
    bankPurchasedGold: eco.bankPurchasedGold || 0,
    burnGate:
      (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0) > 0.01,
    // Ronda 17 (medio): deuda/cola sin respaldo en el
    // Banco tras una venta (sellGold on-chain no conoce
    // la reserva server-side; ver debtBackingShortfallDb).
    debtBackingShortfall: eco.debtBackingShortfall || 0,
    sellDebtBlocked: eco.sellDebtBlocked === true,
    // v0.626: cola fantasma ya matada/restaurada; el
    // cliente no vuelve a reportar esa cola.
    phantomKilledTotal: eco.phantomKilledTotalV626 || 0,
    escrowRepairTotal: eco.escrowRepairV624Total || 0,
  };
}

function ensureEconomy(ledger) {
  ledger.economy =
    ledger.economy && typeof ledger.economy === "object"
      ? ledger.economy
      : {};
  return ledger.economy;
}

const round2 = (n) => Math.round(n * 100) / 100;
// Ronda 11 (bajo): truncar a céntimos (floor) los importes
// que limpian cola o acreditan derecho. round2 redondeaba
// hacia arriba: quemar 0,005 limpiaba 0,01 de cola. El
// épsilon solo absorbe el error float de un céntimo exacto.
const trunc2 = (n) => Math.floor(n * 100 + 1e-6) / 100;
// Ronda 21 (alto): importe numérico del body. Number("1e999")
// (o el número JSON 1e999) es Infinity y pasaba Math.max(0,..):
// pendingConsumptionUpkeep sin tope convertía deuda/cola/
// totalSpent en Infinity y JSON.stringify los persistía como
// null: la obligación desaparecía. Un importe no finito o
// absurdo se rechaza como campo (0: no crea ni borra nada; la
// deuda/cola previas quedan intactas) y uno finito se acota a
// un máximo anti-overflow muy por encima de cualquier saldo
// legítimo (round2(1e308) también desborda a Infinity). Los
// topes económicos existentes (diarios, allowance, saldo,
// precio de intención) no cambian.
const BODY_AMOUNT_MAX = 1_000_000_000;
function bodyAmount(v, max = BODY_AMOUNT_MAX) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= max ? n : 0;
}
// Entero del body/partida (niveles, celdas, conteos): no
// finito -> 0 (inválido para su rango), finito acotado.
function bodyInt(v, max = 10000) {
  const n = Number(v);
  return Number.isFinite(n)
    ? Math.floor(Math.min(Math.max(n, 0), max)) : 0;
}
// Ronda 21: ningún número no finito llega a persistirse.
// JSON.stringify convierte Infinity/NaN en null, y en campos
// de deuda/cola/contadores ese null se lee después como 0:
// la obligación se borra sola. Si el estado en memoria trae
// un no-finito (body, partida o estado previo envenenado) se
// falla cerrado SIN escribir: el documento guardado conserva
// la deuda/cola tal cual.
function assertFiniteNumbers(root) {
  const stack = [root];
  const seen = new Set();
  while (stack.length) {
    const v = stack.pop();
    if (typeof v === "number") {
      if (!Number.isFinite(v))
        throw new Error(
          "non_finite_state: estado no finito, no se persistió nada");
    } else if (v && typeof v === "object" && !seen.has(v)) {
      seen.add(v);
      for (const child of Object.values(v)) stack.push(child);
    }
  }
}

/** Ronda 13 (medio): cola de consumo sin liquidar, como
 *  earnedUncredited pero para upkeep/robo. Antes el
 *  candidato salía solo del reporte/derivado del periodo y
 *  si era <1 se anulaba: el upkeep derivado de syncs
 *  seguidos (cliente omitiendo el reporte) crecía en
 *  pendingBurn sin debitarse nunca. Ahora
 *  consumptionQueueUpkeep/Steal acumulan lo incurrido sin
 *  liquidar (robo además por clave de incidente en
 *  consumptionQueueStealByKey, para no atribuir el débito
 *  de un incidente a otro) y el candidato sale de la cola
 *  cuando esta llega a 1. La cola solo baja por lo que de
 *  verdad la liquidó: neteo/oro inicial que limpió su
 *  respaldo en pendingBurn, o el débito en cadena
 *  finalizado. Los contadores *ClientKnown recuerdan qué
 *  parte de la cola ya está representada en el reporte
 *  acumulado del cliente para no contar dos veces lo
 *  re-reportado; el derivado del servidor es delta del
 *  periodo y se suma como incurrido nuevo, marcándose
 *  también como conocido (ronda 14): si el derivado entra
 *  primero y el cliente reporta después su acumulado, ese
 *  reporte es el mismo consumo, no otro débito. */
function consumptionQueueAmount(v) {
  // Ronda 21: acotado como bodyAmount; un 1e308 finito
  // desbordaba round2 a Infinity igual que un 1e999.
  return round2(bodyAmount(v));
}
function stealQueueEntries(eco) {
  const entries = {};
  const raw = eco.consumptionQueueStealByKey &&
      typeof eco.consumptionQueueStealByKey === "object"
    ? eco.consumptionQueueStealByKey : {};
  for (const [k, v] of Object.entries(raw)) {
    const amount = consumptionQueueAmount(v);
    if (amount > 0) entries[String(k)] = amount;
  }
  const counter = consumptionQueueAmount(eco.consumptionQueueSteal);
  const sum = round2(Object.values(entries)
    .reduce((a, v) => a + v, 0));
  if (counter > sum + 0.001) {
    // Contador heredado sin detalle por clave.
    const key = typeof eco.consumptionQueueStealKey === "string"
      ? eco.consumptionQueueStealKey : "";
    entries[key] = round2((entries[key] || 0) + counter - sum);
  }
  return entries;
}
function saveStealQueue(eco, entries) {
  const clean = {};
  let total = 0;
  for (const [k, v] of Object.entries(entries || {})) {
    const amount = consumptionQueueAmount(v);
    if (amount > 0) {
      clean[String(k)] = amount;
      total = round2(total + amount);
    }
  }
  eco.consumptionQueueStealByKey = clean;
  eco.consumptionQueueSteal = total;
  const first = Object.keys(clean)[0];
  eco.consumptionQueueStealKey = first ? first : null;
  return total;
}
function deductConsumptionQueue(eco, key, amount, stealKey = null) {
  const amt = consumptionQueueAmount(amount);
  if (!(amt > 0)) return 0;
  if (key === "upkeep") {
    const before = consumptionQueueAmount(eco.consumptionQueueUpkeep);
    eco.consumptionQueueUpkeep = round2(Math.max(0, before - amt));
    return round2(before - eco.consumptionQueueUpkeep);
  }
  const entries = stealQueueEntries(eco);
  const order = [];
  if (stealKey && entries[stealKey]) order.push(stealKey);
  for (const k of Object.keys(entries))
    if (!order.includes(k)) order.push(k);
  let left = amt;
  for (const k of order) {
    if (!(left > 0)) break;
    const take = Math.min(left, entries[k] || 0);
    entries[k] = round2((entries[k] || 0) - take);
    left = round2(left - take);
  }
  saveStealQueue(eco, entries);
  return round2(amt - left);
}
/** Ronda 14 (medio): totales de cola/vuelo de consumo. El
 *  crédito de cobertura de una intención ya consumió el
 *  derecho para ESA compra: no puede limpiar además el
 *  respaldo en pendingBurn de la cola de consumo (upkeep/
 *  robo), ni el de un vuelo de consumo que al finalizar
 *  limpiará pendingBurn, ni la cola diferida. Si lo
 *  limpiaba, la cola quedaba respaldada en cruz por la
 *  otra quema pendiente y se debitaba igual, y esa otra
 *  quema desaparecía al finalizar el débito: doble gasto
 *  (la compra y el consumo salían de un solo respaldo).
 *  Lo limpiable por créditos es solo el exceso de
 *  pendingBurn sobre cola + diferido + vuelo. El vuelo se
 *  resta entero aunque su importe siga dentro de la cola:
 *  hasta que finalice, ese respaldo no es limpiable. */
function consumptionQueueTotals(eco) {
  const upkeep = consumptionQueueAmount(
    eco.consumptionQueueUpkeep);
  const steal = round2(Object.values(stealQueueEntries(eco))
    .reduce((a, v) => a + v, 0));
  return { upkeep, steal, total: round2(upkeep + steal) };
}
function consumptionFlightTotals(eco) {
  const amountOf = (k) => eco.consumptionInFlight &&
      eco.consumptionInFlight[k]
    ? consumptionQueueAmount(eco.consumptionInFlight[k].amount)
    : 0;
  const upkeep = amountOf("upkeep");
  const steal = amountOf("steal");
  return { upkeep, steal, total: round2(upkeep + steal) };
}
function intentCoverageClearableTotal(
  db, userId, eco, anticipatedQueue = 0,
) {
  const pendingTotal = round2(
    Math.max(0, Number(eco.pendingBurnItem) || 0) +
    Math.max(0, Number(eco.pendingBurnUpgrade) || 0));
  return round2(Math.max(0,
    pendingTotal -
    consumptionQueueTotals(eco).total -
    Math.max(0, Number(anticipatedQueue) || 0) -
    deferredBurnOutstandingDb(db, userId) -
    consumptionFlightTotals(eco).total));
}

/** Derecho sin mintear total (migración + ganado + fundición
 *  aceptada aún sin mintear). Es parte del reclamo del jugador
 *  junto al GGOLD en wallet, menos la quema pendiente. */
function unmintedEntitlement(eco) {
  const migration = Math.max(
    0,
    (typeof eco.migrationEntitlement === "number"
      ? eco.migrationEntitlement
      : 0) - (eco.migrationMinted || 0),
  );
  const earned = Math.max(
    0, (eco.earnedEntitlement || 0) - (eco.earnedMinted || 0),
  );
  // El mint reservado/enviado sin confirmar (v0.210) sigue
  // siendo reclamo del jugador mientras se confirma: sin esto
  // una sync concurrente recortaría el saldo ya acreditado de
  // la cola que se está minteando.
  const smeltery = (eco.pendingSmelteryMint || 0) +
    (eco.smelteryMintInFlight || 0);
  // Migración registrada en el Banco aún reclamable (v0.232,
  // p. ej. 16): es reclamo del jugador hasta reclamarla; al
  // reclamarla pasa al saldo del Banco sin doble conteo.
  const bankMigration = Math.max(0, eco.bankMigrationRemaining || 0);
  return {
    migration,
    earned,
    smeltery,
    bankMigration,
    total: migration + earned + smeltery + bankMigration,
  };
}

/** Movimientos de oro fuera de cadena (v0.313): el historial
 *  del Banco solo leía eventos en cadena, así que el oro
 *  inicial, lo ganado acreditado en fracciones (aún sin
 *  entrar al Banco) y el gasto/consumo liquidado contra oro
 *  inicial o derecho sin mintear no aparecían en ningún
 *  sitio: el saldo bajaba «solo» en cada sync. Se registran
 *  agregados por día UTC y categoría (tope 120 entradas);
 *  lo que luego entra en cadena (ganancia acreditada al
 *  Banco) se retira de aquí para no duplicarlo con el
 *  evento en cadena. Importe con signo. */
function recordGoldMovement(ledger, kind, amount, nowMs) {
  const amt = round2(amount);
  if (!ledger || !amt) return;
  if (!Array.isArray(ledger.goldMovements)) ledger.goldMovements = [];
  const day = utcDayKey(nowMs);
  const existing = ledger.goldMovements.find(
    (m) => m && m.kind === kind && m.day === day,
  );
  if (existing) {
    existing.amount = round2(existing.amount + amt);
    existing.at = nowMs;
    if (!existing.amount)
      ledger.goldMovements = ledger.goldMovements.filter(
        (m) => m !== existing,
      );
  } else {
    ledger.goldMovements.push({ kind, amount: amt, at: nowMs, day });
  }
  if (ledger.goldMovements.length > 120)
    ledger.goldMovements = ledger.goldMovements.slice(-120);
}
function reduceGoldMovements(ledger, kind, amount) {
  if (!ledger || !Array.isArray(ledger.goldMovements)) return;
  let left = round2(Math.max(0, amount));
  for (const m of ledger.goldMovements) {
    if (left <= 0) break;
    if (!m || m.kind !== kind || !(m.amount > 0)) continue;
    const cut = Math.min(m.amount, left);
    m.amount = round2(m.amount - cut);
    left = round2(left - cut);
  }
  ledger.goldMovements = ledger.goldMovements.filter(
    (m) => m && m.amount !== 0,
  );
}
function publicGoldMovements(ledger) {
  if (!ledger || !Array.isArray(ledger.goldMovements)) return [];
  return ledger.goldMovements
    .filter((m) => m && typeof m.kind === "string" && m.amount)
    .map((m) => ({
      kind: m.kind,
      amount: round2(m.amount),
      at: Number(m.at) || 0,
    }))
    .sort((a, b) => b.at - a.at);
}

/** Ronda 10 (medio): robo debitado por clave de incidente.
 *  La cola de robo y la restitución van ligadas a la misma
 *  clave; un débito manufacturado sin incidente derivado
 *  no alimenta restitución de otro robo. */
function stealDebitedForKey(eco, key) {
  if (!key || !eco.stealDebitedByKey ||
      typeof eco.stealDebitedByKey !== "object") return 0;
  return Math.max(0, Number(eco.stealDebitedByKey[key]) || 0);
}
function recordStealDebitForKey(eco, key, amount) {
  if (!key || !(amount > 0)) return 0;
  eco.stealDebitedByKey = eco.stealDebitedByKey &&
      typeof eco.stealDebitedByKey === "object"
    ? eco.stealDebitedByKey : {};
  eco.stealDebitedByKey[key] = round2(
    stealDebitedForKey(eco, key) + amount);
  // Poda: solo las claves recientes importan para restituir.
  const keys = Object.keys(eco.stealDebitedByKey);
  if (keys.length > 50)
    for (const k of keys.slice(0, keys.length - 50))
      if (k !== key) delete eco.stealDebitedByKey[k];
  return eco.stealDebitedByKey[key];
}
/** Atribución heredada única: el contador global anterior
 *  a las claves se atribuye a la primera recuperación que
 *  lo reclama, solo por el resto aún sin atribuir. Los
 *  débitos nuevos ya nacen con clave y no engordan esto. */
function attributeLegacyStealDebit(eco, key, capAmount) {
  if (!key || stealDebitedForKey(eco, key) > 0) return;
  const attributed = Object.values(eco.stealDebitedByKey || {})
    .reduce((sum, v) => sum + Math.max(0, Number(v) || 0), 0);
  const legacyPool = round2(Math.max(0,
    (eco.stealDebited || 0) - attributed));
  const take = round2(Math.min(legacyPool,
    Math.max(0, Number(capAmount) || 0)));
  if (take > 0) recordStealDebitForKey(eco, key, take);
}

/** Sincroniza el libro mayor (v0.183, C2/C3). Pura sobre db
 *  para poder probarla; `ggoldBalance` es el balanceOf real
 *  leído por RPC (null si no se pudo leer).
 *  - Primera vez: saldo = 10 de partida + compras verificadas
 *    sin aplicar. El saldo declarado por el cliente se ignora.
 *  - Ganado: allowance acumulativo prorrateado (1,25/h,
 *    banco 30, sin suelo por llamada, tope global 500/día)
 *    y entra como derecho de mint.
 *  - Fundición: no se automatiza mint desde un snapshot
 *    autodeclarado sin más: se exige estado plausible
 *    (nivel 15+, población/salas coherentes, orcos
 *    cualificados <= trabajadores <= 4), producción acotada
 *    por la tasa teórica x tiempo entre snapshots guardados
 *    en servidor, tope diario por nivel y tope global
 *    240/día entre todas las wallets.
 *  - Gastado: se descuenta y la quema reportada (capada a lo
 *    gastado) netea primero contra el derecho sin mintear; el
 *    resto queda como quema pendiente que exige firma real.
 *  - Invariante: saldo <= GGOLD + derecho sin mintear - quema
 *    pendiente. Mover GGOLD fuera recorta el saldo del juego.
 *  - Hierro del snapshot: allowance acumulativo (7000/h, banco
 *    14000) sin suelo por llamada; el resto de recursos se
 *    recorta al máximo de almacén posible. */
/** Ronda 11 (alto): fundición derivada de la partida del
 *  servidor, nunca del snapshot autodeclarado del body.
 *  Null si no hay partida verificable o no hay sala de
 *  fundición en ella; si la sala existe se devuelve aunque
 *  no sea válida (sin orcos cualificados, nivel bajo o en
 *  ruinas) para no caer al body. Orcos cualificados: los
 *  asignados a esa celda, nivel >= 10 y 8+ en 3 habilidades
 *  (mismo criterio que el motor), sin contar caídos. */
function deriveFundicionFromSave(save) {
  if (!save || typeof save !== "object" || !Array.isArray(save.cells))
    return null;
  const idx = save.cells.findIndex(
    (cell) => cell && cell.type === "fundicion");
  if (idx < 0) return null;
  const cell = save.cells[idx];
  const orcs = Array.isArray(save.orcs) ? save.orcs : [];
  const workers = orcs.filter((orc) => orc && orc.room === idx);
  const qualified = cell.ruined ? 0 : workers.filter((orc) =>
    !orc.down && bodyInt(orc.level) >= 10 &&
    ["FUE", "AGI", "INT", "CAR", "SUE", "EFI"].filter(
      (stat) => Number.isFinite(Number(orc.stats && orc.stats[stat])) &&
        Number(orc.stats && orc.stats[stat]) >= 8,
    ).length >= 3).length;
  return {
    // Ronda 21: nivel/jugador no finitos no se guardan en el
    // snapshot de fundición (Infinity -> null al persistir).
    level: bodyInt(cell.level),
    playerLevel: Math.max(
      bodyInt(save.levelFloor), bodyInt(save.level)),
    qualifiedOrcs: qualified,
    workers: workers.length,
    population: orcs.length,
    roomsBuilt: save.cells.filter(Boolean).length,
  };
}
/** Ronda 12 (extra coordinado): idempotencia servidor de
 *  syncBalance por syncId del cliente (persistido + lock en
 *  cliente). Mismo syncId+wallet no acredita dos veces: la
 *  repetición devuelve el resultado guardado sin re-ejecutar
 *  la sync. Ventana de retención: 24 h y últimos 8 syncId
 *  por wallet (con el lock del cliente, el reintento tras
 *  perder la respuesta es siempre el más reciente; 8 cubre
 *  reintentos entrelazados sin inflar el documento).
 *  Dentro de esa ventana es exactamente-una-vez; fuera, un
 *  syncId reutilizado se trata como sync nueva. Sin syncId
 *  (cliente viejo) se comporta como hasta ahora. */
const SYNC_RECEIPT_TTL_MS = 24 * 3600_000;
const SYNC_RECEIPT_MAX_PER_WALLET = 8;
/** Ronda 12 (residuales cliente): misma idempotencia para
 *  el inventario comerciable. clientConsumeId (consumo al
 *  equipar/usar) y clientSyncId (sync absoluta de mochila)
 *  se deduplican por wallet con recibo del resultado:
 *  - consumo: 24 h y últimos 32 por wallet (el cliente
 *    persiste UN consumo en vuelo por wallet y lo descarta
 *    a las 24 h; 32 cubre pestañas/dispositivos entrelazados
 *    sin inflar el documento). Solo se guarda el consumo
 *    que DEBITÓ: un resultado sin débito (legacy) se
 *    re-evalúa al reintentar, porque entre medias la sync
 *    pudo acreditar la copia y debitarla es lo pedido.
 *  - sync de inventario: 24 h y últimos 8 por wallet, como
 *    syncBalance (id nuevo por sync; el reintento exacto
 *    es el más reciente). Solo se guarda la sync que llegó
 *    a acreditar/evaluar con progreso: una respuesta
 *    progressRequired (sin partida servidor o sin progreso)
 *    no se guarda, reintentar con el mismo id re-evalúa y
 *    solo puede acreditar una vez (al acreditar se guarda).
 *  Dentro de la ventana es exactamente-una-vez; fuera, un
 *  id reutilizado se trata como operación nueva. Sin id
 *  (cliente viejo) todo se comporta como hasta ahora. */
const INVENTORY_CONSUME_RECEIPT_TTL_MS = 24 * 3600_000;
const INVENTORY_CONSUME_RECEIPT_MAX_PER_WALLET = 32;
const INVENTORY_SYNC_RECEIPT_TTL_MS = 24 * 3600_000;
const INVENTORY_SYNC_RECEIPT_MAX_PER_WALLET = 8;
function validClientOpId(raw, errorCode) {
  if (raw === undefined || raw === null || raw === "") return null;
  const id = String(raw);
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/.test(id))
    throw new Error(errorCode);
  return id;
}
function validSyncId(body) {
  return validClientOpId(body ? body.syncId : null, "bad_sync_id");
}
function validClientConsumeId(raw) {
  return validClientOpId(raw, "bad_client_consume_id");
}
function validClientSyncId(raw) {
  return validClientOpId(raw, "bad_client_sync_id");
}
function findReceiptDb(db, store, userId, id, nowMs, ttlMs) {
  const list = db[store] && typeof db[store] === "object" &&
      Array.isArray(db[store][userId])
    ? db[store][userId] : [];
  const receipt = list.find((r) => r && r.id === id &&
    nowMs - (r.at || 0) <= ttlMs);
  return receipt || null;
}
function storeReceiptDb(db, store, userId, id, result, nowMs,
    ttlMs, maxPerWallet, extra = {}) {
  db[store] = db[store] && typeof db[store] === "object"
    ? db[store] : {};
  const list = (Array.isArray(db[store][userId])
    ? db[store][userId] : [])
    .filter((r) => r && r.id !== id &&
      nowMs - (r.at || 0) <= ttlMs);
  // Ronda 21: el recibo se persiste con JSON.stringify; un
  // resultado con Infinity/NaN quedaría guardado con nulls y
  // el replay devolvería otro resultado. Falla cerrado.
  assertFiniteNumbers(result);
  list.push({
    id, at: nowMs, ...extra,
    result: JSON.parse(JSON.stringify(result)),
  });
  db[store][userId] = list.slice(-maxPerWallet);
  return db[store][userId].at(-1);
}
function pruneReceiptsDb(db, store, nowMs, ttlMs, maxPerWallet) {
  if (!db[store] || typeof db[store] !== "object") return;
  for (const [userId, list] of Object.entries(db[store])) {
    const kept = (Array.isArray(list) ? list : [])
      .filter((r) => r && nowMs - (r.at || 0) <= ttlMs)
      .slice(-maxPerWallet);
    if (kept.length) db[store][userId] = kept;
    else delete db[store][userId];
  }
}
function findSyncReceiptDb(db, userId, syncId, nowMs = Date.now()) {
  return findReceiptDb(db, "syncReceipts", userId, syncId,
    nowMs, SYNC_RECEIPT_TTL_MS);
}
function storeSyncReceiptDb(db, userId, syncId, result, nowMs) {
  return storeReceiptDb(db, "syncReceipts", userId, syncId,
    result, nowMs, SYNC_RECEIPT_TTL_MS,
    SYNC_RECEIPT_MAX_PER_WALLET);
}
function pruneSyncReceiptsDb(db, nowMs = Date.now()) {
  pruneReceiptsDb(db, "syncReceipts", nowMs,
    SYNC_RECEIPT_TTL_MS, SYNC_RECEIPT_MAX_PER_WALLET);
  // Ronda 12: los recibos de inventario caducan igual.
  pruneReceiptsDb(db, "inventoryConsumeReceipts", nowMs,
    INVENTORY_CONSUME_RECEIPT_TTL_MS,
    INVENTORY_CONSUME_RECEIPT_MAX_PER_WALLET);
  pruneReceiptsDb(db, "tradeInventorySyncReceipts", nowMs,
    INVENTORY_SYNC_RECEIPT_TTL_MS,
    INVENTORY_SYNC_RECEIPT_MAX_PER_WALLET);
}
/** Ronda 19b (residual SAVE->ORO): escrow de cola vivo
 *  en la partida servidor que aún debe debitarse. Save
 *  acota el escrow al saldo autoritativo y lo consume
 *  una vez como evidencia, pero no puede cobrarlo: si
 *  el cliente jamás reporta la cola en el body de sync,
 *  el gasto quedaba sin débito para siempre. La sync
 *  debita max(reportado, escrow debido) con los mismos
 *  topes del reporte. Debido = escrow impuesto por el
 *  servidor (_srvBudget.goldEscrow; filas pre-loop19
 *  con presupuesto sin escrow deben su cola efectiva
 *  entera, igual que en save) menos lo ya debitado
 *  desde que save leyó el documento gold
 *  (totalSpent - _srvBudget.goldAuthPaid): reportar la
 *  cola, el propio cierre o cualquier débito posterior
 *  al guardado salda el escrow y no se re-debita en
 *  syncs repetidos ni al guardar después con la cola
 *  mantenida (save baja el escrow por ese débito o por
 *  la cancelación/reembolso que baja la cola, y un
 *  escrow ya saldado/cancelado llega aquí a 0). Sin
 *  goldAuthPaid conocido (documento gold ilegible al
 *  guardar o fila sin presupuesto) manda una marca en
 *  el ledger con la firma de la cola y el totalSpent
 *  al verla: los débitos posteriores la saldan y, si
 *  la fila reaparece ya con goldAuthPaid tras un
 *  débito (save re-siembre el escrow mantenido sin
 *  conocerlo), la misma firma no se cobra dos veces
 *  hasta que la cola/escrow observados bajen. Límite
 *  honesto: un gasto nuevo idéntico en importe y
 *  canales tras ese episodio sin goldAuthPaid, sin
 *  observación intermedia de cola a 0 y sin reportar,
 *  es indistinguible del escrow re-sembrado y no se
 *  cobra por cierre (el reporte normal sí lo debita).
 *  Devuelve también los canales de la cola guardada
 *  escalados a lo debido, para que la quema/consumo
 *  del cierre entren como si el cliente los hubiera
 *  reportado (sin eso, la derivación de consumo
 *  debitaba el upkeep/robo otra vez como exceso). */
function saveEscrowOwedDb(eco, ledger, serverSave) {
  const empty = { owed: 0, queueEff: 0, spent: 0,
    burnItem: 0, burnUpgrade: 0, consumptionUpkeep: 0,
    consumptionSteal: 0, scale: 0 };
  if (!serverSave || typeof serverSave !== "object")
    return empty;
  // Ronda 21: finito y acotado; un escrow 1e308 desbordaba
  // round2 a Infinity igual que un importe del body.
  const num0 = (v) => typeof v === "number" ? bodyAmount(v) : 0;
  const burnItem = num0(serverSave.goldPendingBurnItem);
  const burnUpgrade = num0(serverSave.goldPendingBurnUpgrade);
  const consumptionUpkeep =
    num0(serverSave.goldPendingConsumptionUpkeep);
  const consumptionSteal =
    num0(serverSave.goldPendingConsumptionSteal);
  const queueEff = round2(Math.max(
    num0(serverSave.goldPendingSpent), burnItem + burnUpgrade));
  const budget = serverSave._srvBudget &&
      typeof serverSave._srvBudget === "object"
    ? serverSave._srvBudget : null;
  const escrow = budget && Number.isFinite(budget.goldEscrow)
    ? bodyAmount(budget.goldEscrow) : queueEff;
  if (queueEff <= 0.001 || escrow <= 0.001) {
    delete eco.saveEscrowClosure;
    return { ...empty, queueEff,
      spent: num0(serverSave.goldPendingSpent),
      burnItem, burnUpgrade, consumptionUpkeep,
      consumptionSteal };
  }
  const authPaid = budget &&
      Number.isFinite(budget.goldAuthPaid) &&
      Math.abs(budget.goldAuthPaid) <= BODY_AMOUNT_MAX
    ? budget.goldAuthPaid : null;
  const totalSpent = Math.max(0, Number(ledger.totalSpent) || 0);
  const sig = [queueEff, burnItem, burnUpgrade,
    consumptionUpkeep, consumptionSteal, escrow]
    .map((v) => round2(v)).join(":");
  const marker = eco.saveEscrowClosure &&
      typeof eco.saveEscrowClosure === "object"
    ? eco.saveEscrowClosure : null;
  let owed;
  if (authPaid !== null) {
    if (marker && marker.sig === sig &&
        marker.authUnknown === true &&
        totalSpent > (marker.totalSpentAtSeen || 0) + 0.001) {
      // Escrow visto sin goldAuthPaid, debitado y
      // re-sembrado por save con la cola mantenida:
      // ya se cobró, no otra vez.
      owed = 0;
    } else {
      owed = Math.max(0, escrow -
        Math.max(0, totalSpent - authPaid));
      delete eco.saveEscrowClosure;
    }
  } else if (marker && marker.sig === sig &&
      marker.authUnknown === true) {
    owed = Math.max(0, escrow - Math.max(0,
      totalSpent - (marker.totalSpentAtSeen || 0)));
  } else {
    eco.saveEscrowClosure = { sig, authUnknown: true,
      totalSpentAtSeen: round2(totalSpent) };
    owed = escrow;
  }
  owed = round2(Math.min(owed, escrow, queueEff));
  return { owed, queueEff,
    spent: num0(serverSave.goldPendingSpent),
    burnItem, burnUpgrade,
    consumptionUpkeep, consumptionSteal, sig,
    scale: queueEff > 0 ? owed / queueEff : 0 };
}
/** v0.624/v0.626 («compré 1200 y no están» y «se volvió
 *  a perder oro», wallet principal): el escrow de cola
 *  heredado de una partida vieja se debitó contra el
 *  saldo y contra la compra recién acreditada, aunque
 *  esa cola ya se había liquidado en cadena antes del
 *  débito (8 quemas burnUpgrade de 1.000 con
 *  queueCleared el 25 dic, tras el último guardado
 *  bueno y antes de que el guardado volviera a
 *  funcionar): cobro duplicado. La cola de mejoras
 *  tampoco podía ser real: todo el oro invertido en
 *  salas suma 973 y no había diferido vivo que la
 *  respaldara.
 *  La v0.624 devolvía lo debitado y perdonaba el resto
 *  de esa misma cola por firma exacta, pero la firma
 *  cambia en cuanto un importe se mueve (upkeep,
 *  fundición, interés): la siguiente sync volvía a
 *  debitar (747,19 más), se volvía a restaurar y el
 *  historial (+3.718,97) no cuadraba con el saldo
 *  (782,46) porque cada sync dejaba un débito nuevo
 *  sin restaurar y la cola pendiente del servidor
 *  (7.731,53) se rellenaba con el reporte del cliente
 *  escalado a ese débito. Bucle débito/restauración.
 *  v0.626 mata la cola fantasma en la fuente:
 *  - El perdón ya no depende de la firma: con el
 *    fantasma probado (reparación v0.624 previa, o
 *    débito escrow + limpieza en cadena anterior +
 *    cola sin respaldo), se perdona la parte del
 *    escrow debido y del reporte del cliente que es
 *    exceso fantasma: quema reportada muy por encima
 *    del gasto reportado, el consumo reportado y el
 *    diferido vivo. Un gasto legítimo sube gasto y
 *    quema a la vez (burnGold) y una deuda diferida
 *    legítima está respaldada por su intención: ni
 *    uno ni otra entran en el exceso, así que no se
 *    abre deuda diferida legítima nueva ni gasto
 *    gratis.
 *  - La cola pendiente del servidor se corta a lo
 *    respaldado (diferido vivo + cola/vuelo de
 *    consumo), una sola vez hasta el nivel fantasma
 *    observado al detectarla (phantomQueueV626.level):
 *    el cliente adopta esa cola autoritativa y deja
 *    de reportar la fantasma; las reducciones del
 *    registro de sync la restan también en copias
 *    guardadas viejas. El total cortado
 *    (phantomKilledTotalV626) es evidencia en save.js
 *    para que la bajada de cola al guardar no caiga
 *    como «colas de oro bajan sin débito» ni
 *    re-siembre escrow.
 *  - Se devuelve todo lo debitado por escrow aún sin
 *    restaurar (hasta lo limpiado en cadena antes del
 *    débito), totalSpent baja en lo devuelto y queda
 *    movimiento «repair» en el historial: sin débitos
 *    nuevos, el historial cuadra con el saldo y
 *    varias sync seguidas mantienen el saldo. */
function repairPhantomEscrowDb(db, userId, ledger, eco,
    saveEscrow, nowMs, reported = {}) {
  const none = { amount: 0, killed: 0, forgiveEscrow: 0,
    cutBurnItem: 0, cutBurnUpgrade: 0, phantom: false };
  const receipts = db.syncReceipts &&
      Array.isArray(db.syncReceipts[userId])
    ? db.syncReceipts[userId] : [];
  let debitedTotal = 0;
  let firstEscrowAt = null;
  for (const r of receipts) {
    const amt = r && r.result &&
      Number(r.result.appliedSaveEscrowSpent) || 0;
    if (amt > 0.001) {
      debitedTotal = round2(debitedTotal + amt);
      const at = Number(r.at) || 0;
      if (firstEscrowAt === null || at < firstEscrowAt)
        firstEscrowAt = at;
    }
  }
  const repairedTotal = Math.max(0,
    Number(eco.escrowRepairV624Total) || 0);
  if (firstEscrowAt === null && eco.escrowRepairV624 &&
      Number.isFinite(eco.escrowRepairV624.firstEscrowAt))
    firstEscrowAt = eco.escrowRepairV624.firstEscrowAt;
  let clearedBefore = 0;
  if (firstEscrowAt !== null) {
    for (const tx of Object.values(db.economyTxs || {})) {
      if (!tx || tx.userId !== userId) continue;
      const cleared = Number(tx.queueCleared) || 0;
      if (cleared > 0 && (Number(tx.at) || 0) < firstEscrowAt)
        clearedBefore = round2(clearedBefore + cleared);
    }
  }
  const deferred = deferredBurnOutstandingDb(db, userId);
  const backed = deferred +
    consumptionQueueTotals(eco).total +
    consumptionFlightTotals(eco).total;
  const pendingItem = Math.max(0,
    Number(eco.pendingBurnItem) || 0);
  const pendingUpgrade = Math.max(0,
    Number(eco.pendingBurnUpgrade) || 0);
  const pendingTotal = pendingItem + pendingUpgrade;
  const unbacked = Math.max(0, pendingTotal - backed);
  const proven = repairedTotal > 0.001 ||
    !!(eco.phantomQueueV626 &&
      typeof eco.phantomQueueV626 === "object");
  const fresh = debitedTotal > 0.001 &&
    clearedBefore > 0.001 && unbacked > 0.001;
  if (!proven && !fresh) return none;
  // Nivel fantasma: se fija al detectar/matar y acota
  // todo perdón/corte posterior. Sin nivel previo, el
  // de ahora es la cola sin respaldo observada (en la
  // cuenta principal 7.731,53 menos lo respaldado).
  const prevPhantom = eco.phantomQueueV626 &&
      typeof eco.phantomQueueV626 === "object"
    ? eco.phantomQueueV626 : null;
  const level = prevPhantom &&
      Number(prevPhantom.level) > 0.001
    ? round2(Number(prevPhantom.level))
    : round2(Math.max(unbacked,
        Math.min(clearedBefore, unbacked + repairedTotal)));
  if (!(level > 0.001)) return none;
  // 1) Devolver lo debitado por la cola fantasma y aún
  //    sin restaurar. Sin recibos (podados) no se
  //    inventa crédito: solo se mata la cola.
  const unbackedCap = unbacked + repairedTotal;
  const target = debitedTotal > 0.001
    ? Math.min(debitedTotal,
        clearedBefore > 0.001 ? clearedBefore : debitedTotal,
        unbackedCap)
    : repairedTotal;
  const amount = round2(Math.max(0, target - repairedTotal));
  if (amount > 0.001) {
    ledger.balance = round2((ledger.balance || 0) + amount);
    ledger.totalSpent = round2(Math.max(0,
      (ledger.totalSpent || 0) - amount));
    eco.escrowRepairV624Total = round2(repairedTotal + amount);
    eco.escrowRepairV624 = {
      at: nowMs, amount, total: eco.escrowRepairV624Total,
      debitedTotal, clearedBefore, firstEscrowAt,
    };
    recordGoldMovement(ledger, "repair", amount, nowMs);
  }
  // 2) Matar la cola pendiente del servidor hasta lo
  //    respaldado, acotado al nivel fantasma ya no
  //    cortado. Mejoras primero (la fantasma), luego
  //    ítems; lo respaldado por diferido/consumo queda.
  const killedPrev = Math.max(0,
    Number(eco.phantomKilledTotalV626) || 0);
  // El corte de la cola del servidor se hace una sola
  // vez (killedDone): después, una quema pendiente
  // legítima nueva (gasto ya debitado esperando
  // quema/neteo) no se vuelve a cortar aunque quede
  // nivel de perdón para escrow/reporte de copias
  // viejas. El reporte fantasma se corta antes de
  // re-añadirse, así que la cola no se regenera.
  let killed = prevPhantom && prevPhantom.killedDone
    ? 0 : round2(unbacked);
  if (killed > 0.001) {
    let left = killed;
    const cutUpgrade = Math.min(left, pendingUpgrade);
    eco.pendingBurnUpgrade = round2(pendingUpgrade - cutUpgrade);
    left = round2(left - cutUpgrade);
    if (left > 0)
      eco.pendingBurnItem = round2(Math.max(0,
        pendingItem - left));
    eco.phantomKilledTotalV626 = round2(killedPrev + killed);
  } else {
    killed = 0;
  }
  eco.phantomQueueV626 = {
    at: (prevPhantom && prevPhantom.at) || nowMs,
    level,
    killedDone: true,
    killedTotal: eco.phantomKilledTotalV626 || 0,
    lastKillAt: killed > 0.001 ? nowMs
      : (prevPhantom && prevPhantom.lastKillAt) || null,
  };
  // 3) Perdonar el escrow debido y cortar el reporte
  //    del cliente en su exceso fantasma, cambie o no
  //    la firma. Exceso = quema por encima de gasto +
  //    consumo reportados + diferido vivo, acotado al
  //    nivel fantasma (no acumulativo: una copia vieja
  //    que re-reporta la misma cola se corta igual,
  //    sin consumir presupuesto nuevo).
  const excessOf = (burn, spent, upkeep, steal) =>
    round2(Math.min(level, Math.max(0,
      burn - spent - upkeep - steal - deferred)));
  const saveExcess = excessOf(
    (saveEscrow.burnItem || 0) + (saveEscrow.burnUpgrade || 0),
    saveEscrow.spent || 0,
    saveEscrow.consumptionUpkeep || 0,
    saveEscrow.consumptionSteal || 0);
  const forgiveEscrow = round2(Math.min(
    Math.max(0, saveEscrow.owed || 0), saveExcess));
  const reportBurnItem = Math.max(0,
    Number(reported.burnItem) || 0);
  const reportBurnUpgrade = Math.max(0,
    Number(reported.burnUpgrade) || 0);
  const reportExcess = excessOf(
    reportBurnItem + reportBurnUpgrade,
    Math.max(0, Number(reported.spent) || 0),
    Math.max(0, Number(reported.consumptionUpkeep) || 0),
    Math.max(0, Number(reported.consumptionSteal) || 0));
  let cutLeft = reportExcess;
  const cutBurnUpgrade = round2(Math.min(
    cutLeft, reportBurnUpgrade));
  cutLeft = round2(cutLeft - cutBurnUpgrade);
  const cutBurnItem = round2(Math.min(cutLeft, reportBurnItem));
  // Compatibilidad v0.624: la firma perdonada se sigue
  // registrando, pero ya no manda.
  if (saveEscrow && saveEscrow.sig) {
    const forgiven = Array.isArray(eco.escrowForgivenSigsV624)
      ? eco.escrowForgivenSigsV624 : [];
    if (!forgiven.includes(saveEscrow.sig))
      eco.escrowForgivenSigsV624 =
        [...forgiven, saveEscrow.sig].slice(-20);
  }
  return { amount, killed, forgiveEscrow,
    cutBurnItem, cutBurnUpgrade, phantom: true };
}
function syncBalanceDb(db, userId, body, nowMs, opts = {}) {
  const ggoldBalance =
    typeof opts.ggoldBalance === "number" && Number.isFinite(opts.ggoldBalance)
      ? Math.max(0, opts.ggoldBalance)
      : null;
  const legacyGgoldBalance =
    typeof opts.legacyGgoldBalance === "number" &&
    Number.isFinite(opts.legacyGgoldBalance)
      ? Math.max(0, opts.legacyGgoldBalance)
      : null;
  // Contadores de migración leídos en cadena (v0.220). Sin
  // lectura válida (RPC caído o llamada interna sin opts) el
  // neteo contra migración se cierra: fail closed.
  const migrationOnChain =
    opts.migrationOnChain && opts.migrationOnChain.ok === true
      ? opts.migrationOnChain : null;
  // Estado del Banco activo (v0.232): saldo único y
  // migración restante leídos de cadena. Sin lectura válida
  // la invariante no recorta (nunca inventa saldo).
  const bankState =
    opts.bankState && opts.bankState.ok === true ? opts.bankState : null;
  const bankBalance = bankState &&
    typeof bankState.balance === "number" &&
    Number.isFinite(bankState.balance)
    ? Math.max(0, bankState.balance) : null;
  // Ronda 21: todo importe del body pasa por bodyAmount
  // (no finito/absurdo -> 0, sin crear ni borrar deuda).
  const pendingEarned = bodyAmount(body.pendingEarned);
  const pendingSpent = bodyAmount(body.pendingSpent);
  const snapshot = body.snapshot && typeof body.snapshot === "object" ? body.snapshot : {};
  let ledger = db.balances[userId];
  // Ronda 17: lastSyncAt previo, antes de pisarlo: es el
  // inicio del periodo sin derivar si falta el reloj de
  // upkeep (accruedFallbackStart).
  const prevLastSyncAt = ledger &&
      typeof ledger.lastSyncAt === "number"
    ? ledger.lastSyncAt : null;
  let initial = false;
  if (!ledger) {
    // Tope de cuentas del Blob único (v0.220, DoS): crear
    // ledgers sin fin inflaba el JSON que cada petición
    // reescribe. El tope es alto y solo frena abuso masivo.
    if (Object.keys(db.balances).length >= 20000)
      pruneZeroProgressLedgers(db, nowMs, true);
    if (Object.keys(db.balances).length >= 20000)
      throw new Error("account_cap: registro temporalmente cerrado");
    initial = true;
    let unapplied = 0;
    let unappliedV4 = 0;
    let unappliedV5 = 0;
    let unappliedV6 = 0;
    let unappliedV7 = 0;
    let unappliedBank = 0;
    for (const p of Object.values(db.purchases)) {
      if (p && p.userId === userId && !p.applied) {
        unapplied += Number(p.gold) || 0;
        if (/^v4:/.test(String(p.packageId || "")))
          unappliedV4 += Number(p.gold) || 0;
        if (/^v5:/.test(String(p.packageId || "")))
          unappliedV5 += Number(p.gold) || 0;
        if (/^v6:/.test(String(p.packageId || "")))
          unappliedV6 += Number(p.gold) || 0;
        if (/^v7:/.test(String(p.packageId || "")))
          unappliedV7 += Number(p.gold) || 0;
        if (/^bank:/.test(String(p.packageId || "")))
          unappliedBank += Number(p.gold) || 0;
        p.applied = true;
      }
    }
    const tomb = db.prunedLedgers && db.prunedLedgers[userId];
    ledger = {
      balance: round2(START_GOLD + unapplied),
      initialAt: tomb && tomb.initialAt ? tomb.initialAt : nowMs,
      lastSyncAt: nowMs,
      totalEarned: 0,
      totalSpent: 0,
      totalPurchased: unapplied,
      earnAllowance: EARN_ALLOWANCE_INITIAL,
      ironAllowance: IRON_ALLOWANCE_INITIAL,
      lastSnapshot: null,
      economy: {
        v4PurchasedGold: round2(unappliedV4),
        v5PurchasedGold: round2(unappliedV5),
        v6PurchasedGold: round2(unappliedV6),
        v7PurchasedGold: round2(unappliedV7),
        bankPurchasedGold: round2(unappliedBank),
        // v0.206 anti-alt: el oro inicial es solo de juego,
        // no redimible ni minteable; gastarlo consume primero
        // este crédito y no crea obligación de quema.
        startCredit: START_GOLD,
        // Ronda 17: el reloj de upkeep nace con el ledger;
        // sin él la primera derivación perdonaba el tramo.
        upkeepDerivedAt: nowMs,
        upkeepRatePerMin: 0,
      },
    };
    db.balances[userId] = ledger;
    recordGoldMovement(ledger, "start", START_GOLD, nowMs);
    // Primera sync tras ventas/quemas ya registradas (v0.220):
    // se reproducen los economyTxs previos para que vender o
    // quemar el paquete antes de la primera sync no fabrique
    // saldo ni derecho: los contadores nacen ya consumidos y
    // la invariante recorta por el GGOLD real que queda.
    for (const tx of Object.values(db.economyTxs || {})) {
      if (!tx || tx.userId !== userId) continue;
      const amt = Math.max(0, Number(tx.amount) || 0);
      if (tx.kind === "burnItem" || tx.kind === "burnUpgrade")
        ledger.economy.burnedOnChain = round2(
          (ledger.economy.burnedOnChain || 0) + amt);
      else if (tx.kind === "sell")
        ledger.economy.soldOnChain = round2(
          (ledger.economy.soldOnChain || 0) + amt);
      else if (tx.kind === "migration")
        ledger.economy.migrationMinted = round2(
          (ledger.economy.migrationMinted || 0) + amt);
      else if (tx.kind === "legacyBurn")
        ledger.economy.legacyBurnedVerified = round2(
          (ledger.economy.legacyBurnedVerified || 0) + amt);
      else if (tx.kind === "bankMigration")
        ledger.economy.bankMigrationClaimed = round2(
          (ledger.economy.bankMigrationClaimed || 0) + amt);
      else if (tx.kind === "walletGoldMigrated")
        ledger.economy.walletGoldMigrated = round2(
          (ledger.economy.walletGoldMigrated || 0) + amt);
      else if (tx.kind === "consumption") {
        ledger.economy.consumptionDebited = round2(
          (ledger.economy.consumptionDebited || 0) + amt);
        // Ronda 9: solo el robo debitado con categoría
        // registrada alimenta la restitución; sin categoría
        // (histórico) no se presume robo.
        const stealAmt = Math.min(
          amt, Math.max(0, Number(tx.stealAmount) || 0));
        if (stealAmt > 0)
          ledger.economy.stealDebited = round2(
            (ledger.economy.stealDebited || 0) + stealAmt);
      }
    }
  } else {
    const hours = Math.max(0, (nowMs - (ledger.lastSyncAt || nowMs)) / 3_600_000);
    ledger.earnAllowance = Math.min(
      EARN_ALLOWANCE_MAX,
      (typeof ledger.earnAllowance === "number"
        ? ledger.earnAllowance
        : EARN_ALLOWANCE_INITIAL) + EARN_RATE_PER_HOUR * hours,
    );
    ledger.ironAllowance = Math.min(
      IRON_ALLOWANCE_MAX,
      (typeof ledger.ironAllowance === "number"
        ? ledger.ironAllowance
        : IRON_ALLOWANCE_INITIAL) + IRON_RATE_PER_HOUR * hours,
    );
    ledger.lastSyncAt = nowMs;
  }
  const eco = ensureEconomy(ledger);
  // Ronda 18 (medio-bajo): fold/observación de la
  // partida servidor al ENTRAR en la sync, antes de
  // acreditar ganado/fundición/comercio: el devengado
  // (incluida la ventana de salas en ruina) y el
  // snapshot de fundición quedan persistidos con los
  // high-waters aunque esta sync luego acredite, y la
  // derivación de consumo de abajo consume lo
  // persistido una sola vez.
  if (opts.serverSave)
    observeSaveDb(db, userId, opts.serverSave, nowMs,
      { prevLastSyncAt });
  // Ronda 19b: cierre del escrow de cola guardado en la
  // partida servidor. El gasto efectivo de esta sync es
  // max(reportado, escrow debido) y los canales de
  // quema/consumo efectivos toman el máximo entre lo
  // reportado y la cola guardada escalada a lo debido:
  // el flujo legítimo (reporta su cola) no cambia, y el
  // cliente que nunca reporta debita igual, una vez,
  // contra saldo/topes existentes (appliedSpent de la
  // respuesta le baja la cola al cliente como siempre).
  const saveEscrow = saveEscrowOwedDb(
    eco, ledger, opts.serverSave);
  // v0.624/v0.626: cola fantasma ya liquidada en
  // cadena: se devuelve lo debitado, se mata la cola
  // pendiente y el exceso fantasma del escrow/reporte
  // no se cobra ni se re-añade, cambie o no la firma
  // (ver repairPhantomEscrowDb).
  const escrowRepair = repairPhantomEscrowDb(
    db, userId, ledger, eco, saveEscrow, nowMs, {
      spent: pendingSpent,
      burnItem: bodyAmount(body.pendingBurnItem),
      burnUpgrade: bodyAmount(body.pendingBurnUpgrade),
      consumptionUpkeep:
        bodyAmount(body.pendingConsumptionUpkeep),
      consumptionSteal:
        bodyAmount(body.pendingConsumptionSteal),
    });
  if (escrowRepair.forgiveEscrow > 0 &&
      saveEscrow.owed > 0) {
    saveEscrow.owed = round2(Math.max(0,
      saveEscrow.owed - escrowRepair.forgiveEscrow));
    saveEscrow.scale = saveEscrow.queueEff > 0
      ? saveEscrow.owed / saveEscrow.queueEff : 0;
  }
  const effectivePendingSpent = round2(
    Math.max(pendingSpent, saveEscrow.owed));
  const saveEscrowExtra = round2(Math.max(0,
    effectivePendingSpent - pendingSpent));
  const effectiveBurnItem = round2(Math.max(0, Math.max(
    bodyAmount(body.pendingBurnItem),
    saveEscrow.burnItem * saveEscrow.scale) -
    escrowRepair.cutBurnItem));
  const effectiveBurnUpgrade = round2(Math.max(0, Math.max(
    bodyAmount(body.pendingBurnUpgrade),
    saveEscrow.burnUpgrade * saveEscrow.scale) -
    escrowRepair.cutBurnUpgrade));
  const effectiveConsumptionUpkeep = round2(Math.max(
    bodyAmount(body.pendingConsumptionUpkeep),
    Math.min(saveEscrow.owed,
      saveEscrow.consumptionUpkeep * saveEscrow.scale)));
  const effectiveConsumptionSteal = round2(Math.max(
    bodyAmount(body.pendingConsumptionSteal),
    Math.min(saveEscrow.owed,
      saveEscrow.consumptionSteal * saveEscrow.scale)));
  // Ronda 15 (medio): déficit de respaldo propio de la cola
  // ANTES de esta sync (cola upkeep sin pendingBurnUpgrade/
  // vuelo upkeep, o cola robo sin pendingBurnItem/vuelo
  // robo). Si el déficit ya venía, su deuda propia nunca
  // se creó (reporte sin quema respaldado en cruz) y se
  // crea al alimentar la cola; si nace en esta sync porque
  // el neteo/crédito limpió el respaldo propio, la cola se
  // liquida por ese pago y no se resucita deuda.
  const queueShortfallBeforeSync = {
    upkeep: round2(Math.max(0,
      consumptionQueueTotals(eco).upkeep -
        Math.max(0, Number(eco.pendingBurnUpgrade) || 0) -
        consumptionFlightTotals(eco).upkeep)),
    steal: round2(Math.max(0,
      consumptionQueueTotals(eco).steal -
        Math.max(0, Number(eco.pendingBurnItem) || 0) -
        consumptionFlightTotals(eco).steal)),
  };
  // Comercio (v0.288): el exceso sobre 15/día queda pendiente y
  // se libera como máximo el tope diario en cada sync.
  {
    const day = utcDayKey(nowMs);
    if (eco.tradeEarnedDay !== day) {
      eco.tradeEarnedDay = day;
      eco.tradeEarnedToday = 0;
    }
    const pendingTrade = Math.max(0, eco.tradeEarnedPending || 0);
    const release = round2(Math.min(
      pendingTrade,
      Math.max(0, 15 - (eco.tradeEarnedToday || 0) -
        (eco.earnedDayKey === day ? (eco.earnedCreditedToday || 0) : 0)),
    ));
    if (release > 0) {
      eco.tradeEarnedPending = round2(pendingTrade - release);
      eco.tradeEarnedToday = round2((eco.tradeEarnedToday || 0) + release);
      eco.earnedEntitlement = round2((eco.earnedEntitlement || 0) + release);
      ledger.balance = round2(ledger.balance + release);
      recordGoldMovement(ledger, "earned", release, nowMs);
    }
  }
  // Oro ganado con allowance acumulativo (sin suelo por llamada).
  const earnDayKey = utcDayKey(nowMs);
  db.globalCaps = db.globalCaps && typeof db.globalCaps === "object"
    ? db.globalCaps : {};
  db.globalCaps.earnedByDay =
    db.globalCaps.earnedByDay && typeof db.globalCaps.earnedByDay === "object"
      ? db.globalCaps.earnedByDay : {};
  const earnedGlobalToday = db.globalCaps.earnedByDay[earnDayKey] || 0;
  // Cuentas de menos de 24 h comparten subtope global (v0.220):
  // una granja de wallets frescas no agota el ganado del día.
  const isNewAccount = nowMs - (ledger.initialAt || nowMs) < 24 * 3_600_000;
  db.globalCaps.earnedNewByDay =
    db.globalCaps.earnedNewByDay &&
    typeof db.globalCaps.earnedNewByDay === "object"
      ? db.globalCaps.earnedNewByDay : {};
  const earnedNewToday = db.globalCaps.earnedNewByDay[earnDayKey] || 0;
  db.globalCaps.earnedUnverifiedByDay =
    db.globalCaps.earnedUnverifiedByDay &&
    typeof db.globalCaps.earnedUnverifiedByDay === "object"
      ? db.globalCaps.earnedUnverifiedByDay : {};
  const earnedUnverifiedToday =
    db.globalCaps.earnedUnverifiedByDay[earnDayKey] || 0;
  const unverifiedEarner = !hasVerifiedProgress(ledger, eco);
  if (eco.earnedDayKey !== earnDayKey) {
    eco.earnedDayKey = earnDayKey;
    eco.earnedCreditedToday = 0;
  }
  // v0.301 (medio wash-trading): ganado de misiones y oro de
  // comercio comparten el mismo cupo diario de 15; antes cada
  // uno tenía el suyo y entre los dos entraban 30/día como
  // derecho minteable.
  // v0.460 (run-7 #35): respaldo de actividad monotónico.
  // El contador lifetime goldEarned (snapshot del cliente,
  // validado por plausibilidad al guardar partida) alimenta
  // un respaldo que el crédito y el neteo consumen. Sin
  // snapshot de actividad (cliente viejo) el crédito diario
  // sin verificar baja a 3.
  // Ronda 11 (alto): con Supabase (serverSaveStrict, como
  // variablePriceStrict) el lifetime sale SOLO de la
  // partida del servidor; el goldEarnedLifetime declarado
  // por el cliente ya no respalda 15/día. La actividad del
  // body solo cuenta en dev/tests sin Supabase. Sin
  // partida servidor: ruta sin actividad (tope 3).
  const strictSave = opts.serverSaveStrict === true;
  const act = snapshot.activity && typeof snapshot.activity === "object"
    ? snapshot.activity : null;
  const actLifetime = !strictSave && act &&
    Number.isFinite(Number(act.goldEarnedLifetime)) &&
    Number(act.goldEarnedLifetime) <= BODY_AMOUNT_MAX
    ? Math.max(0, Number(act.goldEarnedLifetime)) : null;
  const saveLifetime = opts.serverSave && opts.serverSave.counters &&
    Number.isFinite(Number(opts.serverSave.counters.goldEarned)) &&
    Number(opts.serverSave.counters.goldEarned) <= BODY_AMOUNT_MAX
    ? Math.max(0, Number(opts.serverSave.counters.goldEarned)) : null;
  const lifetime = strictSave
    ? (saveLifetime ?? 0)
    : Math.max(actLifetime ?? 0, saveLifetime ?? 0);
  const hasActivity = strictSave
    ? saveLifetime !== null
    : actLifetime !== null || saveLifetime !== null;
  if (hasActivity) {
    if (typeof eco.activityGoldEarnedSeen !== "number") {
      // Ronda 13 (medio): semilla sin doble conteo. Antes
      // seen=lifetime-pending Y backing=min(pending,30):
      // la siguiente sync sumaba otra vez lifetime-seen y
      // un lifetime de 30 respaldaba 60 de entitlement.
      // Ahora seen=lifetime con la semilla de backing, o
      // backing 0; nunca ambas. La semilla además no pasa
      // del lifetime aún sin acreditar (lifetime -
      // totalEarned, que solo suma crédito/neteo de ganado
      // de actividad: comercio y restitución no entran).
      eco.activityGoldEarnedSeen = lifetime;
      eco.activityBacking = round2(Math.min(
        pendingEarned, 30,
        Math.max(0, lifetime - (ledger.totalEarned || 0)),
      ));
      eco.activityBackingV2 = true;
    } else if (eco.activityBackingV2 !== true) {
      // Ronda 13: migración de ledgers ya sembrados con el
      // doble conteo. Lo ya acreditado (entitlement/
      // totalEarned) NO se toca ni se reclama; solo se
      // corta el respaldo futuro regalado: el incremento
      // lifetime-seen se suma como siempre pero el backing
      // total se capa a lo que el lifetime aún no ha
      // acreditado, y seen sube al lifetime actual (ese
      // lifetime ya no se vuelve a sumar). Un backing
      // legítimo (incrementos reales sin acreditar por
      // topes) cumple totalEarned+backing<=lifetime tras
      // sumar el incremento y no se recorta; el regalado
      // por el doble conteo es justo el exceso sobre ese
      // tope.
      eco.activityBacking = round2(Math.min(60,
        Math.max(0, eco.activityBacking || 0) +
          Math.max(0, lifetime - eco.activityGoldEarnedSeen),
        Math.max(0, lifetime - (ledger.totalEarned || 0)),
      ));
      eco.activityGoldEarnedSeen = Math.max(
        eco.activityGoldEarnedSeen, lifetime);
      eco.activityBackingV2 = true;
    } else if (lifetime > eco.activityGoldEarnedSeen) {
      // Ronda 19 (medio-bajo): la rama V2 también capa el
      // respaldo a lo que el lifetime aún no ha acreditado
      // (lifetime-totalEarned), como la semilla y la
      // migración no-V2. Sin el cap, un seen atrasado
      // respecto a totalEarned (p. ej. merge legacy sin
      // fusionar seen) resucitaba lifetime-seen como
      // respaldo nuevo aunque ya estuviera acreditado.
      // El respaldo legítimo cumple totalEarned+backing
      // <= lifetime tras sumar el incremento y no se
      // recorta.
      eco.activityBacking = round2(Math.min(60,
        (eco.activityBacking || 0) +
          (lifetime - eco.activityGoldEarnedSeen),
        Math.max(0, lifetime - (ledger.totalEarned || 0))));
      eco.activityGoldEarnedSeen = lifetime;
    }
  }
  const activityCap = hasActivity
    ? Math.max(0, eco.activityBacking || 0)
    : Math.max(0, 3 - (eco.earnedCreditedToday || 0));
  // v0.654: compensación Tesorería. Solo con la marca
  // verificada en la partida del servidor y una vez por
  // cuenta; se acredita de lo reportado como ganado
  // pendiente (el resto sigue con sus topes normales).
  const treasuryGateSave = opts.serverSave &&
      opts.serverSave.treasuryGate654 === true &&
      Array.isArray(opts.serverSave.treasuryGate654Rooms) &&
      opts.serverSave.treasuryGate654Rooms.length > 0;
  const treasuryGateCredit = treasuryGateSave &&
      eco.treasuryGate654Credited !== true
    ? round2(Math.min(TREASURY_GATE_GOLD, pendingEarned)) : 0;
  const creditedEarned = round2(Math.min(
    Math.max(0, pendingEarned - treasuryGateCredit),
    activityCap,
    Math.max(0, 15 - (eco.earnedCreditedToday || 0) -
      (eco.tradeEarnedDay === earnDayKey
        ? (eco.tradeEarnedToday || 0) : 0)),
    Math.max(0, ledger.earnAllowance || 0),
    Math.max(0, EARN_GLOBAL_DAILY_CAP - earnedGlobalToday),
    isNewAccount
      ? Math.max(0, EARN_NEW_ACCOUNT_GLOBAL_DAILY_CAP - earnedNewToday)
      : Infinity,
    unverifiedEarner
      ? Math.max(0,
          EARN_UNVERIFIED_GLOBAL_DAILY_CAP - earnedUnverifiedToday)
      : Infinity,
  ));
  if (creditedEarned > 0) {
    db.globalCaps.earnedByDay[earnDayKey] = round2(
      earnedGlobalToday + creditedEarned,
    );
    if (isNewAccount)
      db.globalCaps.earnedNewByDay[earnDayKey] = round2(
        earnedNewToday + creditedEarned,
      );
    if (unverifiedEarner)
      db.globalCaps.earnedUnverifiedByDay[earnDayKey] = round2(
        earnedUnverifiedToday + creditedEarned,
      );
    for (const k of Object.keys(db.globalCaps.earnedByDay)) {
      if (k < earnDayKey) delete db.globalCaps.earnedByDay[k];
    }
    for (const k of Object.keys(db.globalCaps.earnedNewByDay)) {
      if (k < earnDayKey) delete db.globalCaps.earnedNewByDay[k];
    }
    for (const k of Object.keys(db.globalCaps.earnedUnverifiedByDay)) {
      if (k < earnDayKey) delete db.globalCaps.earnedUnverifiedByDay[k];
    }
  }
  eco.earnedCreditedToday = round2(
    (eco.earnedCreditedToday || 0) + creditedEarned,
  );
  ledger.earnAllowance = round2((ledger.earnAllowance || 0) - creditedEarned);
  if (creditedEarned > 0)
    ledger.earnAllowanceConsumedTotal = round2(
      (ledger.earnAllowanceConsumedTotal || 0) + creditedEarned);
  if (hasActivity)
    eco.activityBacking = round2(
      Math.max(0, (eco.activityBacking || 0) - creditedEarned));
  ledger.balance = round2(ledger.balance + creditedEarned);
  ledger.totalEarned = round2((ledger.totalEarned || 0) + creditedEarned);
  eco.earnedEntitlement = round2((eco.earnedEntitlement || 0) + creditedEarned);
  if (creditedEarned > 0)
    recordGoldMovement(ledger, "earned", creditedEarned, nowMs);
  if (treasuryGateCredit > 0) {
    eco.treasuryGate654Credited = true;
    eco.earnedEntitlement = round2(
      (eco.earnedEntitlement || 0) + treasuryGateCredit);
    ledger.balance = round2(ledger.balance + treasuryGateCredit);
    recordGoldMovement(
      ledger, "treasury_gate", treasuryGateCredit, nowMs);
  }
  // Fundición validada contra estado verificable (v0.206):
  // el snapshot autodeclarado ya no basta para acreditar el
  // tope diario de golpe. Se exige plausibilidad (jugador
  // 15+, población/salas coherentes con el nivel, orcos
  // cualificados <= trabajadores <= 4), la producción
  // aceptada se acota por tasa teórica x tiempo transcurrido
  // entre snapshots GUARDADOS en servidor (con buffer inicial
  // pequeño y crédito offline acotado a 4 h por sync), el
  // tope diario por nivel y el tope GLOBAL 240/día. Lo no
  // aceptado queda pendiente en el cliente y entra cuando el
  // allowance de tiempo lo cubre: no se pierde, se retrasa.
  const reportedSmeltery = bodyAmount(body.pendingSmelteryMint);
  // Ronda 11 (alto): con Supabase la fundición se deriva de
  // la partida del servidor (celda, nivel, orcos asignados
  // cualificados, población/salas); el snapshot del body ya
  // no da 12/día. Sin partida o sin sala: no verificada,
  // el body solo sirve de plausibilidad con tope Sybil
  // 1/día y nunca verifica ni guarda snapshot. El body
  // manda solo sin Supabase (dev/tests).
  const bodyFund = snapshot.fundicion &&
    typeof snapshot.fundicion === "object"
    ? snapshot.fundicion
    : null;
  // Ronda 18: con partida servidor con celdas, la
  // fundición se deriva de ella también fuera del modo
  // estricto; lo declarado en el body ya no tapa una
  // fundición en ruina/sin orcos de la partida real.
  const hasServerSaveCells = Boolean(opts.serverSave &&
    Array.isArray(opts.serverSave.cells));
  const derivedFund = strictSave || hasServerSaveCells
    ? deriveFundicionFromSave(opts.serverSave) : null;
  const fundFallbackUnverified =
    (strictSave || hasServerSaveCells) && !derivedFund;
  const fund = strictSave || hasServerSaveCells
    ? (derivedFund || bodyFund) : bodyFund;
  // Ronda 21: playerLevel Infinity pasaba el >= 15 y se
  // guardaba en fundicionSnapshot (-> null al persistir);
  // todo entero de fundición es finito y acotado.
  const fundLevel = fund ? bodyInt(fund.level) : 0;
  const fundPlayerLevel = fund ? bodyInt(fund.playerLevel) : 0;
  const fundQualified = fund ? bodyInt(fund.qualifiedOrcs) : 0;
  const fundWorkers = fund && Number.isFinite(Number(fund.workers))
    ? bodyInt(fund.workers)
    : fundQualified;
  const fundPopulation = fund && Number.isFinite(Number(fund.population))
    ? bodyInt(fund.population) : null;
  const fundRooms = fund && Number.isFinite(Number(fund.roomsBuilt))
    ? bodyInt(fund.roomsBuilt) : null;
  const fundValid = Boolean(
    fund &&
    fundLevel >= 1 && fundLevel <= 5 &&
    fundPlayerLevel >= FUNDICION_PLAYER_LEVEL &&
    fundQualified >= 1 && fundQualified <= fundWorkers &&
    fundWorkers >= 1 && fundWorkers <= 4 &&
    (fundPopulation === null ||
      (fundPopulation >= fundWorkers && fundPopulation <= 512)) &&
    (fundRooms === null || (fundRooms >= 1 && fundRooms <= 210)),
  );
  const dayKey = utcDayKey(nowMs);
  eco.smelteryAcceptedByDay =
    eco.smelteryAcceptedByDay &&
    typeof eco.smelteryAcceptedByDay === "object"
      ? eco.smelteryAcceptedByDay
      : {};
  const acceptedToday = eco.smelteryAcceptedByDay[dayKey] || 0;
  // Fundición verificada (v0.220, alto A1): quema registrada
  // de construir la sala, o cuenta anterior al corte con
  // historial de Fundición. Sin eso, el snapshot autodeclarado
  // tiene coste Sybil: tope 1/día y subtope global compartido.
  // v0.326 (medios 40/46): la continuidad se mide en tiempo
  // servidor desde el primer snapshot válido guardado, no
  // con dos snapshots seguidos en la misma sesión.
  if (fundValid && !fundFallbackUnverified &&
      typeof eco.fundicionSnapshotFirstAt !== "number")
    eco.fundicionSnapshotFirstAt = nowMs;
  if (!eco.smelteryVerified && fundValid && !fundFallbackUnverified) {
    // v0.255: snapshot autodeclarado ya no verifica. Hace
    // falta construcción pagada (quema en cadena o cobertura
    // consumida al reclamar) + snapshot continuo en servidor
    // (nivel sin saltos) ; quien ya estaba verificado lo sigue.
    const burnProven = eco.smelteryBuildPaid === true ||
      Object.values(db.burnIntents || {}).some(
        (i) => i && i.userId === userId && i.status === "claimed" &&
          i.descriptor && i.descriptor.type === "build" &&
          i.descriptor.roomType === "fundicion" &&
          (Boolean(i.txHash) || (i.coverageConsumed || 0) > 0),
      );
    const prevSnap = eco.fundicionSnapshot &&
      typeof eco.fundicionSnapshot === "object"
      ? eco.fundicionSnapshot : null;
    const continuous = prevSnap &&
      Math.abs((prevSnap.level || fundLevel) - fundLevel) <= 1 &&
      fundPlayerLevel >= (prevSnap.playerLevel || fundPlayerLevel) - 1 &&
      nowMs - (eco.fundicionSnapshotFirstAt || nowMs) >= 24 * 3600_000;
    if (burnProven && continuous) {
      eco.smelteryVerified = true;
      eco.smelteryVerifiedAt = nowMs;
    }
  }
  // Sin corroboración de la partida servidor, ni siquiera
  // una fundición verificada antes supera el tope Sybil.
  const smelteryVerified = eco.smelteryVerified === true &&
    !fundFallbackUnverified;
  // v0.472 (capturas del usuario: reclamó 3,00 y quedaron
  // 8,16 acumulados; el segundo reclamo decía que los topes
  // no cubrían 1 oro): fuera el tope graduado de 3/día la
  // primera semana tras verificar (v0.326). Contradecía el
  // tope diario por nivel que muestra el juego (nv5 = 12) y
  // partía el reclamo de una fundición ya verificada
  // (construcción pagada + 24 h de continuidad). Verificada
  // reclama todo lo acumulado válido hasta el tope diario
  // de su nivel; sin verificar sigue el tope Sybil de 1/día.
  const verifiedCap = smelteryVerified
    ? Infinity
    : SMELTERY_UNVERIFIED_DAILY_CAP;
  const dailyCap = fundValid
    ? Math.min(FUNDICION_DAILY_CAP[fundLevel] || 3, verifiedCap)
    : 0;
  // Ronda 11 (bajo-medio): claim solo de cola sin snapshot
  // válido ya no mintea con tope 12 por defecto. Fallback
  // conservador: 1 si no verificada; si verificada, el
  // tope del último snapshot guardado (o el guardado junto
  // a la cola al aceptarla); nunca 12 sin corroborar.
  const claimDailyCap = dailyCap > 0 ? dailyCap
    : !smelteryVerified ? SMELTERY_UNVERIFIED_DAILY_CAP
    : (() => {
        const snap = eco.fundicionSnapshot &&
          typeof eco.fundicionSnapshot === "object"
          ? eco.fundicionSnapshot : null;
        if (snap && snap.serverDerived !== false &&
            FUNDICION_DAILY_CAP[snap.level])
          return FUNDICION_DAILY_CAP[snap.level];
        const stored = Number(eco.pendingSmelteryDailyCap);
        return Number.isFinite(stored) && stored > 0
          ? Math.min(12, stored)
          : SMELTERY_UNVERIFIED_DAILY_CAP;
      })();
  // Allowance de tiempo de fundición: nace con 0,25 de buffer
  // (primera producción visible) y acumula a la tasa teórica
  // máxima plausible del nivel/orcos anteriores y actuales
  // (el menor de ambos: subir de nivel en el snapshot no
  // acelera el pasado). Base 0,0052 x 0,9 x 1,4^(nv-1) por
  // minuto con factor de trabajador generoso (<=2,2/orco).
  const fundRatePerHour = (level, workers) =>
    0.0052 * 0.9 * Math.pow(1.4, Math.max(0, level - 1)) * 60 *
    Math.min(4, Math.max(0, workers)) * 2.2;
  if (typeof eco.fundicionAllowance !== "number")
    eco.fundicionAllowance = 0.25;
  const prevFund = eco.fundicionSnapshot &&
    typeof eco.fundicionSnapshot === "object"
    ? eco.fundicionSnapshot : null;
  if (fundValid) {
    // Ronda 11: en fallback sin partida el allowance crece
    // como mucho al ritmo del tope Sybil (1/día) y con su
    // propio reloj: no se guarda snapshot del body (no
    // envenena el último snapshot verificado) ni se
    // re-acumula el mismo elapsed en cada sync.
    const allowancePrevAt = fundFallbackUnverified
      ? (typeof eco.fundicionFallbackAllowanceAt === "number"
          ? eco.fundicionFallbackAllowanceAt
          : prevFund && Number.isFinite(prevFund.at)
            ? prevFund.at : null)
      : prevFund && Number.isFinite(prevFund.at) ? prevFund.at : null;
    if (allowancePrevAt !== null) {
      // v0.593 (run-8, alto): allowance por tiempo servidor
      // hasta 30 días offline, tasa plausible capada a
      // 1,5 x tope diario/día y banco máximo de 30 días.
      // Antes el verificado aceptaba sin tope y el resto
      // quedaba en cola minteable/gastable infinita.
      const elapsedHours = Math.min(
        30 * 24, Math.max(0, (nowMs - allowancePrevAt) / 3_600_000),
      );
      const levelCap = fundFallbackUnverified
        ? SMELTERY_UNVERIFIED_DAILY_CAP
        : FUNDICION_DAILY_CAP[fundLevel] || 3;
      const rate = Math.min(
        fundRatePerHour(
          (prevFund && prevFund.level) || fundLevel,
          (prevFund && prevFund.workers) || fundWorkers),
        fundRatePerHour(fundLevel, fundWorkers),
        (levelCap * 1.5) / 24,
      );
      // El banco máximo limita el crecimiento, no confisca
      // allowance ya acumulada (p. ej. verificada) en un
      // sync fallback sin partida.
      eco.fundicionAllowance = round2(Math.max(
        eco.fundicionAllowance,
        Math.min(
          levelCap * 30,
          eco.fundicionAllowance + rate * elapsedHours,
        ),
      ));
    }
    // Semilla única para ya verificados: lo acumulado
    // legítimo (p. ej. 10,30 con tope 12) no se bloquea.
    if (smelteryVerified && !eco.fundicionAllowanceSeeded593) {
      eco.fundicionAllowanceSeeded593 = true;
      eco.fundicionAllowance = round2(Math.max(
        eco.fundicionAllowance || 0,
        (FUNDICION_DAILY_CAP[fundLevel] || 3) * 2,
      ));
    }
    // Cola heredada inflada: máximo 30 días al tope máximo.
    if ((eco.pendingSmelteryMint || 0) > 360) {
      const excess = round2(eco.pendingSmelteryMint - 360);
      eco.pendingSmelteryMint = 360;
      ledger.balance = round2(Math.max(0, ledger.balance - excess));
    }
    if (fundFallbackUnverified) {
      eco.fundicionFallbackAllowanceAt = nowMs;
      // Ronda 17 (medio): el periodo fallback ya acumuló
      // a ritmo Sybil; el reloj verificado avanza sin
      // acumular a tasa plena o, al volver la partida,
      // ese mismo periodo se re-acumulaba entero.
      if (prevFund && Number.isFinite(prevFund.at))
        eco.fundicionSnapshot = { ...prevFund, at: nowMs };
    } else {
      eco.fundicionSnapshot = {
        at: nowMs, level: fundLevel, playerLevel: fundPlayerLevel,
        qualifiedOrcs: fundQualified, workers: fundWorkers,
        population: fundPopulation, roomsBuilt: fundRooms,
        serverDerived: Boolean(derivedFund),
      };
    }
  } else if (prevFund && Number.isFinite(prevFund.at) &&
      (fund || (strictSave && opts.serverSave &&
        Array.isArray(opts.serverSave.cells)))) {
    // Ronda 17 (medio): fundición inválida/inactiva
    // observada (sin orcos cualificados, en ruinas, nivel
    // bajo o sala ausente en la partida servidor): el
    // snapshot avanza SIN acumular allowance. Antes el
    // reloj quedaba en el último snapshot válido y, al
    // reactivarla, todo el periodo inactivo acumulaba a
    // tasa plena. Sin observación alguna (sin partida ni
    // snapshot del body) no se avanza: lo offline válido
    // no se confisca por falta de lectura.
    eco.fundicionSnapshot = { ...prevFund, at: nowMs };
    if (typeof eco.fundicionFallbackAllowanceAt === "number")
      eco.fundicionFallbackAllowanceAt = nowMs;
  }
  db.globalCaps.smelteryByDay =
    db.globalCaps.smelteryByDay &&
    typeof db.globalCaps.smelteryByDay === "object"
      ? db.globalCaps.smelteryByDay : {};
  const smelteryGlobalToday = db.globalCaps.smelteryByDay[dayKey] || 0;
  // Claim de Fundición (v0.209, orden del usuario): el oro
  // producido se acumula en la partida y solo se acepta/mintea
  // al reclamar explícitamente desde 1 oro. Sin claim, o con
  // menos de 1 reportado, o si los topes no cubren 1 entero,
  // no se acepta nada: sigue acumulándose. Cada reclamo
  // aceptado es >= 1 y pasa el tope diario por nivel y el
  // global 240/día (y el tope en cadena al mintear).
  // v0.472: la allowance de tiempo ya no parte el reclamo de
  // una fundición verificada. Solo crecía en syncs con
  // snapshot válido (tope 4 h por sync, tasa del menor
  // nivel/orcos entre snapshots), así que quedaba por detrás
  // de lo ya producido y acumulado válidamente (offline,
  // huecos de sync, cambios de orcos) y bloqueaba el resto.
  // Lo acumulado ya nació bajo el tope diario del motor; el
  // servidor lo acepta entero hasta el tope diario por nivel
  // que quede hoy. Sin verificar, la allowance y el tope de
  // 1/día siguen frenando el snapshot autodeclarado.
  const smelteryClaim = body.smelteryClaim === true;
  db.globalCaps.smelteryUnverifiedByDay =
    db.globalCaps.smelteryUnverifiedByDay &&
    typeof db.globalCaps.smelteryUnverifiedByDay === "object"
      ? db.globalCaps.smelteryUnverifiedByDay : {};
  const smelteryUnverifiedToday =
    db.globalCaps.smelteryUnverifiedByDay[dayKey] || 0;
  // v0.473: verificada acepta TODO lo acumulado reportado
  // (es producción atrasada, no solo la de hoy); solo la
  // parte que cabe en el tope diario/global de Fundición
  // cuenta contra esos topes y el resto mintea por la vía
  // de ganado al reclamar. Sin verificar, candidato y
  // conteo coinciden con sus topes Sybil de siempre.
  // v0.593 (run-8, alto): verificado o no, el candidato
  // pasa allowance de tiempo, tope diario por nivel y tope
  // global; el exceso queda pendiente en el cliente, nunca
  // en cola del servidor. Todo lo aceptado cuenta.
  const claimCandidate = round2(Math.max(0, Math.min(
    reportedSmeltery,
    Math.max(0, dailyCap - acceptedToday),
    Math.max(0, eco.fundicionAllowance || 0),
    Math.max(0, SMELTERY_GLOBAL_DAILY_CAP - smelteryGlobalToday),
    smelteryVerified
      ? Infinity
      : Math.max(
          0,
          SMELTERY_UNVERIFIED_GLOBAL_DAILY_CAP - smelteryUnverifiedToday,
        ),
  )));
  const acceptedSmelteryMint =
    smelteryClaim && reportedSmeltery >= 1 && claimCandidate >= 1
      ? claimCandidate : 0;
  const smelteryCountedAmount = acceptedSmelteryMint;
  if (acceptedSmelteryMint > 0) {
    eco.fundicionAllowance = round2(
      Math.max(0, (eco.fundicionAllowance || 0) - smelteryCountedAmount),
    );
    eco.fundicionAllowanceConsumedTotal = round2(
      (eco.fundicionAllowanceConsumedTotal || 0) +
        smelteryCountedAmount);
    eco.smelteryAcceptedByDay[dayKey] = round2(
      acceptedToday + smelteryCountedAmount,
    );
    db.globalCaps.smelteryByDay[dayKey] = round2(
      smelteryGlobalToday + smelteryCountedAmount,
    );
    if (!smelteryVerified)
      db.globalCaps.smelteryUnverifiedByDay[dayKey] = round2(
        smelteryUnverifiedToday + smelteryCountedAmount,
      );
    for (const k of Object.keys(db.globalCaps.smelteryByDay)) {
      if (k < dayKey) delete db.globalCaps.smelteryByDay[k];
    }
    for (const k of Object.keys(db.globalCaps.smelteryUnverifiedByDay)) {
      if (k < dayKey) delete db.globalCaps.smelteryUnverifiedByDay[k];
    }
    // Modo reserva (v0.210): el claim real mintea en cadena en
    // la misma petición; allowance y topes se consumen aquí,
    // pero el saldo y la cola solo se acreditan al confirmar
    // el mint (finalizeSmelteryClaimDb). Si el mint falla, la
    // reserva se devuelve entera. Sin reserva (pruebas y
    // compatibilidad) entra en saldo + cola como hasta v0.209.
    // Ronda 11: el tope validado al aceptar viaja con la
    // cola, para el claim solo-cola posterior.
    eco.pendingSmelteryDailyCap = dailyCap;
    if (!opts.smelteryReserve) {
      eco.pendingSmelteryMint = round2(
        (eco.pendingSmelteryMint || 0) + acceptedSmelteryMint,
      );
      ledger.balance = round2(ledger.balance + acceptedSmelteryMint);
    }
  }
  // Gastado y quema reportada (capada a lo gastado: reportar
  // quema sin gasto no crea obligación ni netea derecho).
  // El gasto se capa al reclamo real ANTES de aplicarlo
  // (v0.220): un saldo manufacturado no se gasta primero y se
  // recorta después.
  const unmintedForCap = unmintedEntitlement(eco);
  const earnedFlightAmt = eco.earnedCreditInFlight &&
    typeof eco.earnedCreditInFlight.amount === "number"
    ? eco.earnedCreditInFlight.amount : 0;
  const migrationForCap = migrationOnChain
    ? Math.max(0, Math.min(
        unmintedForCap.migration,
        migrationOnChain.entitlement - migrationOnChain.claimed +
          Math.max(0, (eco.legacyBurnedVerified || 0) -
            (eco.migrationReducedTotal || 0) -
            (eco.migrationMinted || 0)),
      ))
    : unmintedForCap.migration;
  const claimCapBeforeSpent = ggoldBalance !== null || bankBalance !== null
    ? Math.max(0, (bankBalance || 0) + (ggoldBalance || 0) +
        Math.max(0, unmintedForCap.earned - earnedFlightAmt) +
        unmintedForCap.smeltery +
        // v0.336 (bajo 127): migración sin reclamar NO es
        // gastable; primero se reclama al Banco y luego se
        // gasta/vende, sin doble gasto contra el derecho.
        Math.max(0, migrationForCap -
          (migrationOnChain
            ? Math.max(0, migrationOnChain.entitlement -
                migrationOnChain.claimed)
            : unmintedForCap.migration)) -
        reservedBurnCoverage(db, userId) +
        Math.max(0, eco.startCredit || 0) +
        Math.min(
          legacyGgoldBalance || 0,
          (eco.legacyConvertedGold || 0) +
            (eco.legacyV208ConvertedGold || 0) +
            (migrationOnChain ? migrationOnChain.entitlement : 0),
        ))
    : Math.max(0, ledger.balance);
  // v0.607: gasto de intención YA pagado (cobertura
  // consumida al reclamar: oro inicial/ganado sin mintear,
  // o quema en cadena) cuyo reporte pendingSpent del
  // cliente aún no se limpió. Sin este crédito quedaba
  // atascado para siempre: el claim ya consumió el
  // startCredit, así que claimCapBeforeSpent ya no lo
  // incluye y appliedSpent salía 0; la deuda fantasma se
  // comía el oro ganado después (cuenta nueva: +10
  // inicial, -10 acelerar, +8 ganado => saldo 0). La
  // parte con crédito se limpia sin volver a debitar el
  // saldo (ya bajó al pagar/recortarse por la invariante)
  // y sin consumir startCredit otra vez. Semilla de
  // reparación una sola vez para cuentas ya atascadas:
  // cobertura consumida que appliedSpent nunca aplicó.
  ensurePaidSpendCredit(eco, ledger);
  const appliedFromPaidCredit = round2(Math.min(
    effectivePendingSpent,
    Math.max(0, eco.paidSpendCredit || 0),
  ));
  eco.paidSpendCredit = round2(Math.max(0,
    (eco.paidSpendCredit || 0) - appliedFromPaidCredit));
  const appliedNormalSpent = round2(Math.min(
    Math.max(0, effectivePendingSpent - appliedFromPaidCredit),
    Math.max(0, ledger.balance),
    claimCapBeforeSpent,
  ));
  const appliedSpent = round2(
    appliedFromPaidCredit + appliedNormalSpent);
  ledger.balance = round2(Math.max(0,
    ledger.balance - appliedNormalSpent));
  ledger.totalSpent = round2((ledger.totalSpent || 0) + appliedSpent);
  // El oro inicial no redimible se gasta primero (v0.206):
  // esa parte no crea obligación de quema ni derecho. Pero
  // el startCredit RESERVADO por una intención de quema viva
  // no se gasta aquí (v0.311, run-5 A3): ese gasto entra
  // como burnable y la intención conserva su cobertura.
  // v0.607: solo la parte normal consume startCredit; la
  // del crédito ya lo consumió al reclamar la intención.
  const startConsumed = round2(Math.min(
    Math.max(0, (eco.startCredit || 0) -
      reservedStartCredit(db, userId, null, eco.startCredit || 0)),
    appliedNormalSpent,
  ));
  if (startConsumed > 0) {
    eco.startCredit = round2((eco.startCredit || 0) - startConsumed);
    eco.startCreditConsumedTotal = round2(
      (eco.startCreditConsumedTotal || 0) + startConsumed);
  }
  const burnableSpent = Math.max(0, appliedSpent - startConsumed);
  let reportedBurnItem = effectiveBurnItem;
  let reportedBurnUpgrade = effectiveBurnUpgrade;
  // v0.593 (run-8): lo diferido ya registrado en servidor
  // no se duplica con el reporte del cliente.
  {
    const credit = eco.deferredBurnReportCredit;
    if (credit && typeof credit === "object") {
      if ((credit.expiresAt || 0) < nowMs) {
        eco.deferredBurnReportCredit = null;
      } else {
        const cutItem = Math.min(reportedBurnItem, credit.item || 0);
        const cutUpgrade = Math.min(
          reportedBurnUpgrade, credit.upgrade || 0);
        reportedBurnItem = round2(reportedBurnItem - cutItem);
        reportedBurnUpgrade = round2(reportedBurnUpgrade - cutUpgrade);
        credit.item = round2((credit.item || 0) - cutItem);
        credit.upgrade = round2((credit.upgrade || 0) - cutUpgrade);
        if (!credit.item && !credit.upgrade)
          eco.deferredBurnReportCredit = null;
      }
    }
  }
  const reportedBurnTotal = reportedBurnItem + reportedBurnUpgrade;
  if (reportedBurnTotal > burnableSpent && reportedBurnTotal > 0) {
    const scale = burnableSpent / reportedBurnTotal;
    reportedBurnItem *= scale;
    reportedBurnUpgrade *= scale;
  }
  eco.pendingBurnItem = round2((eco.pendingBurnItem || 0) + reportedBurnItem);
  eco.pendingBurnUpgrade = round2(
    (eco.pendingBurnUpgrade || 0) + reportedBurnUpgrade,
  );
  // v0.646 («se debitó 2 veces», captura 26 dic 11:15,
  // cuenta 0xf418…2651): en cadena cada gasto debitó una
  // vez (goldBalanceOf 1.074,13 tras «MANTO DEL REY ORCO
  // x5 -475»), pero el saldo visible era 38,25: gasto
  // pendiente ya pagado (crédito consumido por otra
  // sync/escrow o nunca registrado) quedó atascado y la
  // fórmula del saldo único lo restaba otra vez sobre
  // el saldo del Banco. Restauración acotada: solo el
  // gasto atascado SIN respaldo de quema pendiente
  // (diferido/consumo siguen debiendo) y hasta lo ya
  // pagado y reclamado según el libro menos lo ya
  // restaurado; no sube totalSpent (no fabrica evidencia
  // de pago para el guardado) ni crea oro sobre el
  // Banco. Queda movimiento «Oro restaurado» y la bajada
  // de cola se explica con la misma evidencia fantasma
  // de la v0.626 (phantomKilledTotalV626).
  let restoredGold = 0;
  {
    const stuckSpent = round2(Math.max(0,
      effectivePendingSpent - appliedSpent));
    const backedDebt = round2(
      (eco.pendingBurnItem || 0) +
        (eco.pendingBurnUpgrade || 0));
    const excessStuck = round2(Math.max(0,
      stuckSpent - backedDebt));
    if (excessStuck > 0.01) {
      const restoredPrev = Math.max(0,
        Number(eco.doubleDebitRestoredTotalV646) || 0);
      const proofCap = round2(Math.max(0,
        claimedPaidProofDb(db, userId) - restoredPrev));
      restoredGold = round2(Math.min(excessStuck, proofCap));
      if (restoredGold > 0.01) {
        eco.doubleDebitRestoredTotalV646 = round2(
          restoredPrev + restoredGold);
        eco.phantomKilledTotalV626 = round2(
          (Math.max(0,
            Number(eco.phantomKilledTotalV626) || 0)) +
            restoredGold);
        recordGoldMovement(
          ledger, "repair", restoredGold, nowMs);
      } else {
        restoredGold = 0;
      }
    }
  }
  // v0.649 («por qué dice menos si se pagó por 1200 y
  // dónde está el oro que tenía antes», captura 26 dic
  // 12:13, cuenta 0xf418…2651, saldo 1.199,84 tras
  // comprar 1.200): verificado en cadena (Base Sepolia)
  // la wallet de contrato guarda exactamente 1.200
  // GGOLD y BankV8 goldBalanceOf da 1.200, sin
  // entitlement de migración; el oro anterior se gastó
  // entero en mejoras el mismo día (-1.000 y -74,13 =
  // 1.074,13, BankV7 goldBalanceOf 0), así que no
  // faltaba oro anterior. Los 0,16 son deuda diferida
  // anterior a BankV8 (bloque 76892441, 15:52 UTC) que
  // quedó intacta en el libro: con el saldo en 0 el
  // visible la absorbía (tope en cero) y al comprar
  // reapareció restando sobre el oro nuevo, sin
  // entrada en el historial. Solo se restaura ese
  // caso acotado: diferido reclamado antes de BankV8
  // y entitlement BankV8 en 0 (saldo 0 al migrar; con
  // entitlement el visible ya neteaba la deuda y no
  // cambia). Se limpia la deuda y su cola de quema,
  // queda movimiento «Oro restaurado» y el historial
  // reconcilia: +1.200 compra, +0,16 restaurado,
  // saldo 1.200. Una sola vez: sin deuda diferida
  // previa no hay nada que restaurar.
  {
    const BANK_V8_EPOCH_MS = 1798300357000;
    if (bankV8Active() && bankState &&
        (bankState.entitlement || 0) <= 0.01 &&
        !(Number(eco.deferredRestoredV649) > 0)) {
      let deferredRestored = 0;
      for (const intent of
          Object.values(db.burnIntents || {})) {
        if (!intent || intent.userId !== userId) continue;
        if (intent.status !== "claimed" &&
            intent.status !== "burned" &&
            intent.status !== "no_burn_required") continue;
        const claimedAt = Number(intent.claimedAt) ||
          Number(intent.createdAt) || 0;
        if (!(claimedAt > 0) ||
            claimedAt >= BANK_V8_EPOCH_MS) continue;
        const remaining = deferredRemainingOf(intent);
        if (!(remaining > 0.001)) continue;
        const type = intent.descriptor &&
          intent.descriptor.type;
        const key = type === "build" ||
            type === "upgrade" || type === "floorBreak"
          ? "pendingBurnUpgrade" : "pendingBurnItem";
        const cut = round2(Math.min(
          remaining, Math.max(0, eco[key] || 0)));
        eco[key] = round2(Math.max(0, (eco[key] || 0) - cut));
        intent.deferredRemaining = 0;
        intent.deferredRestoredV649 = remaining;
        deferredRestored = round2(
          deferredRestored + remaining);
      }
      if (deferredRestored > 0.01) {
        eco.deferredRestoredV649 = deferredRestored;
        eco.phantomKilledTotalV626 = round2(
          (Math.max(0,
            Number(eco.phantomKilledTotalV626) || 0)) +
            deferredRestored);
        ensurePaidSpendCredit(eco, ledger);
        eco.paidSpendCredit = round2(
          (eco.paidSpendCredit || 0) + deferredRestored);
        recordGoldMovement(
          ledger, "repair", deferredRestored, nowMs);
        restoredGold = round2(
          restoredGold + deferredRestored);
      }
    }
  }
  // Migración legacy sin doble gasto (v0.220, altos A2-A4).
  // Ya NO se crea derecho nuevo desde el saldo legacy sin
  // quemar (las conversiones V183/V184/V208 quedan cerradas:
  // V183 ni restaba el saldo legacy y V184+V208 podían
  // convertir dos veces el mismo token). El derecho del
  // servidor es el MÁXIMO de: lo ya registrado antes, lo
  // registrado EN CADENA (leído por RPC) y lo quemado del
  // legacy verificado idempotentemente. Nunca la suma: el
  // mismo oro no respalda dos derechos.
  const pendingBurnTotal =
    (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0);
  void pendingBurnTotal;
  if (migrationOnChain) {
    // Reconciliar claimed (A4): reclamar en cadena sin
    // reportarlo ya no deja el derecho como no minteado.
    eco.migrationMinted = round2(Math.max(
      eco.migrationMinted || 0,
      Math.min(
        Math.max(
          typeof eco.migrationEntitlement === "number"
            ? eco.migrationEntitlement : 0,
          migrationOnChain.entitlement,
        ),
        migrationOnChain.claimed,
      ),
    ));
    // Sin resurrección (v0.255): el derecho es lo respaldado
    // en cadena o por quema legacy verificada, MENOS todo lo
    // ya reducido (neteado, cobertura consumida, baja legacy
    // y reducciones del operator observadas en cadena). El
    // entitlement anterior obsoleto ya no manda.
    const prevOnChainEnt = typeof eco.migrationOnChainEntitlementPrev ===
      "number" ? eco.migrationOnChainEntitlementPrev : null;
    if (prevOnChainEnt !== null &&
        migrationOnChain.entitlement < prevOnChainEnt - 0.001)
      eco.migrationReducedTotal = round2(
        (eco.migrationReducedTotal || 0) +
          (prevOnChainEnt - migrationOnChain.entitlement),
      );
    eco.migrationOnChainEntitlementPrev = migrationOnChain.entitlement;
    const grossBacked = Math.max(
      migrationOnChain.entitlement,
      eco.legacyBurnedVerified || 0,
    );
    eco.migrationEntitlement = round2(Math.min(
      MIGRATION_CAP,
      Math.max(
        eco.migrationMinted || 0,
        grossBacked - (eco.migrationReducedTotal || 0),
      ),
    ));
    eco.reconciledV183 = true;
    eco.reconciledV184 = true;
    eco.reconciledV208 = true;
    eco.migrationOnChainUnclaimed = round2(Math.max(
      0, migrationOnChain.entitlement - migrationOnChain.claimed,
    ));
  } else if (typeof eco.migrationEntitlement !== "number") {
    // Sin lectura on-chain no nace derecho: solo lo quemado
    // del legacy ya verificado. Fail closed.
    eco.migrationEntitlement = round2(Math.min(
      MIGRATION_CAP,
      Math.max(0, (eco.legacyBurnedVerified || 0) -
        (eco.migrationReducedTotal || 0)),
    ));
  }
  // Baja del saldo legacy debita el derecho no minteado
  // (A2): vender/transferir el token viejo tras convertirlo
  // consume el derecho en la misma medida, una sola vez por
  // importe (legacyDropDebited es monótono: recomprar el
  // legacy no resucita el derecho). La quema legacy
  // verificada es la vía legítima y no debita.
  if (legacyGgoldBalance !== null) {
    // Solo la parte del derecho respaldada por legacy
    // (convertido, registrado en cadena o quemado verificado)
    // se debita al bajar el saldo legacy: un derecho mixto
    // (p. ej. 240 convertidos + 10 registrados aparte) no
    // pierde los 10 por tener 240 de legacy en wallet.
    const convertedBacking = Math.min(
      typeof eco.migrationEntitlement === "number"
        ? eco.migrationEntitlement : 0,
      Math.max(
        (eco.legacyConvertedGold || 0) +
          (eco.legacyV208ConvertedGold || 0),
        migrationOnChain ? migrationOnChain.entitlement : 0,
        eco.legacyBurnedVerified || 0,
      ),
    );
    const shortfall = Math.max(
      0,
      convertedBacking - legacyGgoldBalance -
        (eco.legacyBurnedVerified || 0),
    );
    const debit = round2(Math.max(
      0, shortfall - (eco.legacyDropDebited || 0),
    ));
    if (debit > 0 && typeof eco.migrationEntitlement === "number") {
      eco.migrationEntitlement = round2(Math.max(
        eco.migrationMinted || 0,
        eco.migrationEntitlement - debit,
      ));
      eco.legacyDropDebited = round2((eco.legacyDropDebited || 0) + debit);
      eco.migrationReducedTotal = round2(
        (eco.migrationReducedTotal || 0) + debit,
      );
    }
  }
  if (legacyGgoldBalance !== null)
    eco.lastLegacyGgoldBalance = round2(legacyGgoldBalance);
  // Migración del Banco reconciliada de cadena (v0.232):
  // restante reclamable y saldo único quedan en el libro;
  // nunca se netea contra lo que sigue reclamable.
  if (bankState) {
    eco.bankMigrationEntitlement = round2(bankState.entitlement || 0);
    eco.bankMigrationClaimed = round2(bankState.claimed || 0);
    eco.bankMigrationRemaining = round2(bankState.remaining || 0);
    eco.walletGoldMigrated = round2(Math.max(
      eco.walletGoldMigrated || 0, bankState.walletLocked || 0,
    ));
    if (bankBalance !== null) eco.lastBankBalance = round2(bankBalance);
  }
  // Neteo de quema contra derecho sin mintear (v0.220):
  // NUNCA contra derecho de migración registrado en cadena
  // aún reclamable (A3: netearlo solo aquí dejaba claimMigration
  // directo minteando el total otra vez), NUNCA contra el
  // mint de Fundición en vuelo (cancelaba la quema sin bajar
  // el mint), y la quema solo se limpia por lo realmente
  // neteado. Sin lectura on-chain, migración no netea.
  let netted = 0;
  {
    let burnLeft =
      (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0);
    // Cobertura ya consumida al reclamar intenciones
    // (v0.255): limpia la quema pendiente reportada sin
    // volver a netear el mismo derecho.
    // v0.326 (medio 6): solo créditos vivos y con presupuesto
    // (pendiente al reclamar + reportado después, asignado
    // FIFO). El contador legado sin crédito atado caduca.
    if (!Array.isArray(eco.intentCoverageCredits)) {
      eco.intentCoverageCredits = [];
      if ((eco.intentCoverageConsumed || 0) >
          (eco.intentCoverageApplied || 0))
        eco.intentCoverageApplied = eco.intentCoverageConsumed;
    }
    // Ronda 10 (medio): el crédito solo limpia pendiente
    // reportado PARA esa intención (etiqueta intentId en el
    // reporte) o, sin etiqueta, pendiente del MISMO kind
    // reportado después del reclamo / por encima del
    // baseline de ese kind al crear la intención
    // (pendingAtClaim ya nace así de estricto). Un crédito
    // heredado sin kind ni intención viva no limpia nada:
    // antes cualquier cola vieja de cualquier tipo se
    // borraba con el crédito de otra compra.
    // Ronda 14 (medio): la cola de consumo de esta sync aún
    // no está en consumptionQueue* (se alimenta más abajo),
    // pero el delta del reporte acumulado del cliente sobre
    // lo ya conocido ya es cola anticipada: su quema
    // reportada (upkeep en burnUpgrade, robo en burnItem)
    // no entra en el pool de reportedAfter ni es limpiable
    // por el crédito. Sin esto, reportar consumo+quema en
    // la misma sync dejaba que la cobertura lo liquidara
    // antes de que la cola existiera.
    const queueBeforeCredit = consumptionQueueTotals(eco);
    const flightBeforeCredit = consumptionFlightTotals(eco);
    const knownUpkeepBeforeCredit = Math.min(
      queueBeforeCredit.upkeep,
      consumptionQueueAmount(
        eco.consumptionQueueUpkeepClientKnown));
    const knownStealMapBeforeCredit =
      eco.consumptionQueueStealClientKnownByKey &&
        typeof eco.consumptionQueueStealClientKnownByKey ===
          "object"
        ? eco.consumptionQueueStealClientKnownByKey : {};
    const knownStealBeforeCredit = round2(
      Object.entries(stealQueueEntries(eco)).reduce(
        (a, [k, v]) => a + Math.min(v,
          consumptionQueueAmount(
            knownStealMapBeforeCredit[k])), 0));
    const anticipatedQueueUpkeep = round2(Math.max(0,
      effectiveConsumptionUpkeep - knownUpkeepBeforeCredit));
    const anticipatedQueueSteal = round2(Math.max(0,
      effectiveConsumptionSteal - knownStealBeforeCredit));
    const reportedPools = {
      burnItem: round2(Math.max(0,
        reportedBurnItem - anticipatedQueueSteal)),
      burnUpgrade: round2(Math.max(0,
        reportedBurnUpgrade - anticipatedQueueUpkeep)),
    };
    const taggedIntentId = body.pendingBurnIntentId ||
      body.coverageIntentId || null;
    const reportedByIntent = body.pendingBurnByIntent &&
        typeof body.pendingBurnByIntent === "object"
      ? body.pendingBurnByIntent : null;
    eco.intentCoverageCredits = eco.intentCoverageCredits.filter((c) => {
      if (!c || typeof c.amount !== "number") return false;
      if (nowMs > (c.expiresAt || 0)) {
        eco.intentCoverageApplied = round2(
          (eco.intentCoverageApplied || 0) +
          Math.max(0, c.amount - (c.cleared || 0)));
        return false;
      }
      return (c.cleared || 0) < c.amount - 0.001;
    });
    const creditKind = (c) => {
      if (c.kind === "burnItem" || c.kind === "burnUpgrade")
        return c.kind;
      const intent = c.intentId && db.burnIntents
        ? db.burnIntents[c.intentId] : null;
      return intent && intent.userId === userId && intent.descriptor
        ? burnKindForDescriptor(intent.descriptor) : null;
    };
    for (const c of eco.intentCoverageCredits) {
      const kind = creditKind(c);
      if (!kind) continue;
      c.kind = kind;
      const room = Math.max(0,
        c.amount - (c.pendingAtClaim || 0) - (c.reportedAfter || 0));
      let alloc = 0;
      if (reportedByIntent) {
        // Reporte etiquetado por intención: solo la suya.
        alloc = Math.min(room,
          bodyAmount(reportedByIntent[c.intentId]),
          reportedPools[kind]);
      } else if (taggedIntentId) {
        alloc = String(taggedIntentId) === String(c.intentId)
          ? Math.min(room, reportedPools[kind]) : 0;
      } else {
        alloc = Math.min(room, reportedPools[kind]);
      }
      alloc = round2(Math.max(0, alloc));
      c.reportedAfter = round2((c.reportedAfter || 0) + alloc);
      reportedPools[kind] = round2(reportedPools[kind] - alloc);
    }
    // Ronda 9/10/14: nunca limpia la cola diferida, la de
    // consumo (incluida la anticipada de esta sync y su
    // respaldo cruzado en el otro kind) ni lo que un vuelo
    // de consumo limpiará al finalizar; cada crédito limpia
    // solo su kind y solo el exceso limpiable total.
    let creditClearableLeft = intentCoverageClearableTotal(
      db, userId, eco,
      anticipatedQueueUpkeep + anticipatedQueueSteal);
    let clearedByIntent = 0;
    for (const c of eco.intentCoverageCredits) {
      if (creditClearableLeft <= 0) break;
      const kind = creditKind(c);
      if (!kind) continue;
      const queueKey = kind === "burnUpgrade"
        ? "pendingBurnUpgrade" : "pendingBurnItem";
      const kindQueue = kind === "burnUpgrade"
        ? queueBeforeCredit.upkeep + anticipatedQueueUpkeep
        : queueBeforeCredit.steal + anticipatedQueueSteal;
      const kindFlight = kind === "burnUpgrade"
        ? flightBeforeCredit.upkeep : flightBeforeCredit.steal;
      const kindClearable = Math.max(0,
        (eco[queueKey] || 0) - kindQueue - kindFlight);
      const room = Math.max(0, Math.min(
        c.amount - (c.cleared || 0),
        (c.pendingAtClaim || 0) + (c.reportedAfter || 0) -
          (c.cleared || 0),
        eco[queueKey] || 0,
        kindClearable,
        creditClearableLeft));
      const take = round2(room);
      if (!(take > 0)) continue;
      c.cleared = round2((c.cleared || 0) + take);
      eco[queueKey] = round2((eco[queueKey] || 0) - take);
      creditClearableLeft = round2(creditClearableLeft - take);
      clearedByIntent = round2(clearedByIntent + take);
    }
    if (clearedByIntent > 0) {
      eco.intentCoverageApplied = round2(
        (eco.intentCoverageApplied || 0) + clearedByIntent,
      );
      burnLeft = round2(burnLeft - clearedByIntent);
      netted = round2(netted + clearedByIntent);
    }
    const unminted = unmintedEntitlement(eco);
    const onChainUnclaimed = migrationOnChain
      ? Math.max(
          0, migrationOnChain.entitlement - migrationOnChain.claimed,
        )
      : Infinity;
    const nettableMigration = migrationOnChain
      ? Math.max(0, unminted.migration - onChainUnclaimed)
      : 0;
    const earnedFlight = eco.earnedCreditInFlight &&
      typeof eco.earnedCreditInFlight.amount === "number"
      ? eco.earnedCreditInFlight.amount : 0;
    const earnedNettable = Math.max(0, unminted.earned - earnedFlight);
    const consumptionFlightTotal = ["upkeep", "steal"].reduce(
      (sum, k) => sum + (eco.consumptionInFlight &&
        eco.consumptionInFlight[k] &&
        typeof eco.consumptionInFlight[k].amount === "number"
        ? eco.consumptionInFlight[k].amount : 0), 0,
    );
    // Reservas de intenciones vivas y vuelos en curso no se
    // netean (v0.255): ese derecho ya está comprometido.
    const nettableTotal = Math.max(0,
      earnedNettable + (eco.pendingSmelteryMint || 0) +
        nettableMigration - reservedBurnCoverage(db, userId));
    const nettedNow = round2(Math.min(
      Math.max(0, burnLeft - consumptionFlightTotal),
      nettableTotal,
    ));
    let toNet = nettedNow;
    const netEarned = Math.min(toNet, earnedNettable);
    eco.earnedEntitlement = round2(
      Math.max(eco.earnedMinted || 0, (eco.earnedEntitlement || 0) - netEarned),
    );
    toNet = round2(toNet - netEarned);
    const netSmeltery = Math.min(toNet, eco.pendingSmelteryMint || 0);
    eco.pendingSmelteryMint = round2(
      (eco.pendingSmelteryMint || 0) - netSmeltery,
    );
    toNet = round2(toNet - netSmeltery);
    if (toNet > 0 && typeof eco.migrationEntitlement === "number") {
      const useMig = Math.min(toNet, nettableMigration);
      eco.migrationEntitlement = round2(Math.max(
        eco.migrationMinted || 0,
        eco.migrationEntitlement - useMig,
      ));
      eco.migrationReducedTotal = round2(
        (eco.migrationReducedTotal || 0) + useMig,
      );
    }
    let burnToClear = nettedNow;
    const clearItem = Math.min(burnToClear, eco.pendingBurnItem || 0);
    eco.pendingBurnItem = round2((eco.pendingBurnItem || 0) - clearItem);
    burnToClear -= clearItem;
    eco.pendingBurnUpgrade = round2(
      Math.max(0, (eco.pendingBurnUpgrade || 0) - burnToClear),
    );
    netted = round2(netted + nettedNow);
    eco.nettedBurn = round2((eco.nettedBurn || 0) + nettedNow);
  }
  // Neteo contra ganado aún sin acreditar (v0.350): el gasto
  // ya se hizo contra oro ganado que el allowance todavía no
  // acreditó (p. ej. +24 ganado y -12,36 de gasto quedaban
  // como dos pendientes eternos). Se netea sin crear oro
  // vendible: no entra al Banco ni como derecho, solo cancela
  // gasto contra ganado, contando para el tope diario de
  // ganado (15) y los topes globales. El cliente resta
  // nettedPendingEarned de su pendiente ganado.
  let nettedPendingEarned = 0;
  {
    const burnLeftNow =
      (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0);
    const flightLeft = ["upkeep", "steal"].reduce(
      (sum, k) => sum + (eco.consumptionInFlight &&
        eco.consumptionInFlight[k] &&
        typeof eco.consumptionInFlight[k].amount === "number"
        ? eco.consumptionInFlight[k].amount : 0), 0,
    );
    const uncredited = Math.max(0, pendingEarned - creditedEarned - treasuryGateCredit);
    const dailyLeft = Math.max(0, 15 - (eco.earnedCreditedToday || 0) -
      (eco.tradeEarnedDay === earnDayKey
        ? (eco.tradeEarnedToday || 0) : 0));
    const globalLeft = Math.max(0, EARN_GLOBAL_DAILY_CAP -
      (db.globalCaps.earnedByDay[earnDayKey] || 0));
    const newLeft = isNewAccount
      ? Math.max(0, EARN_NEW_ACCOUNT_GLOBAL_DAILY_CAP -
          (db.globalCaps.earnedNewByDay[earnDayKey] || 0))
      : Infinity;
    const unverifiedLeft = unverifiedEarner
      ? Math.max(0, EARN_UNVERIFIED_GLOBAL_DAILY_CAP -
          (db.globalCaps.earnedUnverifiedByDay[earnDayKey] || 0))
      : Infinity;
    // v0.460 (run-7 #30): el neteo también consume allowance
    // y respaldo de actividad; ya no cancela gasto gratis.
    const netActivityCap = hasActivity
      ? Math.max(0, eco.activityBacking || 0)
      : Math.max(0, 3 - (eco.earnedCreditedToday || 0));
    nettedPendingEarned = round2(Math.min(
      Math.max(0, burnLeftNow - flightLeft),
      uncredited, dailyLeft, globalLeft, newLeft, unverifiedLeft,
      Math.max(0, ledger.earnAllowance || 0), netActivityCap,
    ));
    if (nettedPendingEarned > 0) {
      ledger.earnAllowance = round2(
        Math.max(0, (ledger.earnAllowance || 0) - nettedPendingEarned));
      ledger.earnAllowanceConsumedTotal = round2(
        (ledger.earnAllowanceConsumedTotal || 0) +
          nettedPendingEarned);
      if (hasActivity)
        eco.activityBacking = round2(Math.max(0,
          (eco.activityBacking || 0) - nettedPendingEarned));
    }
    if (nettedPendingEarned > 0) {
      let clear = nettedPendingEarned;
      const ci = Math.min(clear, eco.pendingBurnItem || 0);
      eco.pendingBurnItem = round2((eco.pendingBurnItem || 0) - ci);
      clear = round2(clear - ci);
      eco.pendingBurnUpgrade = round2(
        Math.max(0, (eco.pendingBurnUpgrade || 0) - clear),
      );
      // Ese gasto nunca estuvo en el saldo del servidor (lo
      // pagó el ganado sin acreditar): se devuelve lo que
      // appliedSpent había restado por esta parte.
      ledger.balance = round2(ledger.balance + nettedPendingEarned);
      ledger.totalEarned = round2(
        (ledger.totalEarned || 0) + nettedPendingEarned);
      eco.earnedCreditedToday = round2(
        (eco.earnedCreditedToday || 0) + nettedPendingEarned);
      db.globalCaps.earnedByDay[earnDayKey] = round2(
        (db.globalCaps.earnedByDay[earnDayKey] || 0) +
          nettedPendingEarned);
      if (isNewAccount)
        db.globalCaps.earnedNewByDay[earnDayKey] = round2(
          (db.globalCaps.earnedNewByDay[earnDayKey] || 0) +
            nettedPendingEarned);
      if (unverifiedEarner)
        db.globalCaps.earnedUnverifiedByDay[earnDayKey] = round2(
          (db.globalCaps.earnedUnverifiedByDay[earnDayKey] || 0) +
            nettedPendingEarned);
      netted = round2(netted + nettedPendingEarned);
      eco.nettedBurn = round2((eco.nettedBurn || 0) + nettedPendingEarned);
    }
  }
  // Invariante de fuente única (C3): con GGOLD leído, el saldo
  // nunca supera el reclamo. Mover GGOLD fuera lo recorta.
  let claimBalance = null;
  if (ggoldBalance !== null || bankBalance !== null) {
    if (ggoldBalance !== null) eco.lastGgoldBalance = round2(ggoldBalance);
    const unminted = unmintedEntitlement(eco);
    const burnLeft =
      (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0);
    // El legacy aún en wallet cuenta como activo del reclamo
    // solo hasta el respaldo convertido/registrado (v0.220):
    // no recorta el saldo legítimo mientras la migración se
    // consume quemándolo, y no crea reclamo nuevo.
    const legacyClaim = Math.min(
      legacyGgoldBalance || 0,
      (eco.legacyConvertedGold || 0) +
        (eco.legacyV208ConvertedGold || 0) +
        (migrationOnChain ? migrationOnChain.entitlement : 0),
    );
    // Saldo único (v0.232): Banco + GGOLD en wallet aún sin
    // migrar + derecho sin acreditar - gasto pendiente +
    // oro inicial + legacy respaldado. Lo no leído usa el
    // último valor conocido, nunca cero inventado.
    const bankKnown = bankBalance !== null
      ? bankBalance
      : (typeof eco.lastBankBalance === "number" ? eco.lastBankBalance : 0);
    const ggoldKnown = ggoldBalance !== null
      ? ggoldBalance
      : (typeof eco.lastGgoldBalance === "number" ? eco.lastGgoldBalance : 0);
    claimBalance = round2(Math.max(
      0,
      bankKnown + ggoldKnown + unminted.total - burnLeft +
        Math.max(0, eco.startCredit || 0) + legacyClaim,
    ));
    if (ledger.balance > claimBalance) ledger.balance = claimBalance;
  }
  // Plausibilidad de hierro/recursos con allowance acumulativo
  // (sin suelo por llamada: repetir sync no sube el tope).
  const clamp = {};
  const prev = ledger.lastSnapshot;
  const iron = Number(snapshot.hierro);
  // v0.640 (captura del usuario: paquete +10.000 y ajuste
  // del tope -8.828, saldo 1.172): el snapshot anterior
  // bajo (368 de la partida sin paquete) mas el allowance
  // ya consumido recorto el paquete sembrado del reinicio.
  // Una afectada tiene suelo de 10.000 hasta que el
  // paquete queda aceptado una vez (snapshot >= paquete o
  // la exencion se usa por encima del tope normal); la
  // subida exenta no consume allowance. Despues manda el
  // tope normal de siempre.
  const resetIronFloor =
    RESET_638_GRANTS[String(userId).toLowerCase()] &&
    !ledger.resetIronPackageAccepted
      ? RESET_IRON_GRANT : 0;
  // v0.655: exencion de la compensacion Tesoreria.
  // Sin recorte previo en el historial exime los 30.000
  // enteros sobre el tope normal; con recorte (ajuste
  // del tope dentro de los 7 dias tras la compensacion,
  // como la captura) exime solo lo recortado, que es lo
  // que el cliente restaura una vez. Sin marca
  // verificada o ya aceptada, no hay exencion.
  let treasuryGateIronRestored = false;
  const treasuryGateIronExemption = (() => {
    if (!treasuryGateSave ||
        ledger.treasuryGate654IronAccepted) return 0;
    const entries = Array.isArray(opts.serverSave.ironLedger)
      ? opts.serverSave.ironLedger : [];
    const compIdx = entries.findIndex((e) => e &&
      e.reason === "Compensación Tesorería v0.654" &&
      Number(e.delta) > 0);
    if (compIdx < 0) return TREASURY_GATE_IRON;
    const compAt = Number(entries[compIdx].at) || 0;
    let cut = 0;
    for (const e of entries.slice(compIdx + 1)) {
      if (!e) continue;
      if (e.reason ===
          "Hierro restaurado (Tesorería v0.655)" &&
          Number(e.delta) > 0)
        treasuryGateIronRestored = true;
      if (e.reason ===
          "Ajuste de saldo (tope del servidor)" &&
          Number(e.delta) < 0 &&
          Number(e.at) >= compAt &&
          Number(e.at) - compAt <= 7 * 86_400_000)
        cut -= Number(e.delta);
    }
    return cut > 0
      ? Math.min(TREASURY_GATE_IRON, cut)
      : TREASURY_GATE_IRON;
  })();
  if (iron === Infinity) {
    // Ronda 21: hierro no finito se recorta al tope sin
    // tocar snapshot ni allowance (antes se ignoraba y el
    // cliente conservaba el valor imposible).
    const capBase0 = prev && Number.isFinite(prev.hierro)
      ? prev.hierro + Math.max(0, ledger.ironAllowance || 0)
      : 3600;
    const cap0 = Math.max(
      capBase0 + treasuryGateIronExemption, resetIronFloor);
    clamp.hierro = Math.floor(Math.min(cap0, BODY_AMOUNT_MAX));
  } else if (Number.isFinite(iron) && iron >= 0) {
    // Sin snapshot anterior: inicio (600) + bienvenida maxima
    // (2500) + holgura. Con snapshot: anterior + allowance.
    const capBase = prev && Number.isFinite(prev.hierro)
      ? prev.hierro + Math.max(0, ledger.ironAllowance || 0)
      : 3600;
    const cap = Math.max(
      capBase + treasuryGateIronExemption, resetIronFloor);
    if (iron > cap) clamp.hierro = Math.floor(cap);
    const acceptedIron = Math.min(iron, clamp.hierro ?? iron);
    if (resetIronFloor > 0 &&
        (acceptedIron >= RESET_IRON_GRANT - 0.5 ||
          acceptedIron > capBase))
      ledger.resetIronPackageAccepted = true;
    // v0.655: la exencion se acepta una vez, cuando se
    // usa por encima del tope normal o cuando la
    // restauracion ya viene en la partida del servidor
    // (esta sync la deja entrar y despues manda el tope
    // normal de siempre).
    if (treasuryGateIronExemption > 0 &&
        (acceptedIron > capBase || treasuryGateIronRestored))
      ledger.treasuryGate654IronAccepted = true;
    const ironAllowanceBefore = ledger.ironAllowance || 0;
    if (prev && Number.isFinite(prev.hierro) && acceptedIron > prev.hierro) {
      // La subida exenta (paquete v0.640 o compensacion
      // v0.655) no consume allowance.
      ledger.ironAllowance = round2(Math.max(
        0, (ledger.ironAllowance || 0) -
          Math.max(0, acceptedIron -
            Math.max(prev.hierro, resetIronFloor,
              treasuryGateIronExemption > 0 ? cap : 0)),
      ));
    } else if (!prev) {
      // El primer snapshot consume el allowance inicial: si no,
      // el siguiente tope seria snapshot + 3600 (doble banco).
      // La parte del paquete exento no lo consume (v0.640).
      ledger.ironAllowance = round2(Math.max(
        0, IRON_ALLOWANCE_INITIAL -
          Math.max(0, acceptedIron -
            Math.max(resetIronFloor,
              treasuryGateIronExemption > 0 ? cap : 0)),
      ));
    }
    if (ironAllowanceBefore > (ledger.ironAllowance || 0))
      ledger.ironAllowanceConsumedTotal = round2(
        (ledger.ironAllowanceConsumedTotal || 0) +
          ironAllowanceBefore - (ledger.ironAllowance || 0));
    ledger.lastSnapshot = { at: nowMs, hierro: acceptedIron };
  }
  for (const r of ["comida", "agua", "energia", "minerales"]) {
    const v = Number(snapshot[r]);
    if (v > 6000) clamp[r] = 6000; // Infinity también recorta
  }
  // Consumo automático (v0.232): lo ya cubierto por oro
  // inicial/neteo queda liquidado; el resto, hasta el gasto
  // pendiente y el saldo del Banco, es candidato a débito
  // del operator en la acción sync (debitConsumption).
  let restitutionCreditedNow = 0;
  let reportedConsumptionUpkeep = effectiveConsumptionUpkeep;
  let reportedConsumptionSteal = effectiveConsumptionSteal;
  // Ronda 13: el reporte del cliente es acumulado sin
  // liquidar; el derivado del servidor es delta del
  // periodo. Se guardan por separado para alimentar la
  // cola sin contar dos veces lo re-reportado ni perder
  // el derivado cuando el cliente omite el reporte.
  const clientConsumptionUpkeep = reportedConsumptionUpkeep;
  const clientConsumptionSteal = reportedConsumptionSteal;
  let derivedConsumptionUpkeep = 0;
  let derivedConsumptionSteal = 0;
  let stealDerivedForKeyTotal = 0;
  let stealQueueCapForQueue = 0;
  // Ronda 10 (medio): clave del incidente al que va ligada
  // la cola de robo de esta sync (null = sin robo válido).
  let stealQueueKey = null;
  // v0.593 (run-8): upkeep y robo se derivan también en
  // servidor desde la partida guardada; omitir el reporte
  // ya no los hace gratis. Se cobra el máximo de
  // reportado/derivado, nunca la suma.
  {
    const save = opts.serverSave && typeof opts.serverSave === "object"
      ? opts.serverSave : null;
    // Ronda 17 (medio): la derivación consume lo devengado
    // PERSISTIDO (fold de crear/pagar/reclamar) más el
    // tramo desde el reloj a la tasa high-water del
    // periodo. Cambiar la partida antes de sincronizar
    // —salas en ruina (tasa actual menor), incidente ya
    // terminado (sin stolenGold que derivar) o reloj
    // ausente— ya no perdona el consumo: lo persistido
    // entra igual y el tramo sin reloj se tasa desde el
    // último contacto servidor (tope 12 h). Sin partida
    // también se deriva lo persistido y el tramo a la
    // última tasa guardada.
    {
      const currentPerMin = upkeepRateFromSave(save);
      const storedPerMin = typeof eco.upkeepRatePerMin ===
          "number" && Number.isFinite(eco.upkeepRatePerMin)
        ? Math.max(0, eco.upkeepRatePerMin) : null;
      const effectivePerMin = currentPerMin !== null
        ? Math.max(currentPerMin +
            newRuinedUpkeepRate(eco, save), storedPerMin || 0)
        : storedPerMin;
      const pendingUpkeep = consumptionQueueAmount(
        eco.upkeepAccruedPending);
      const dailyDerived = dailyUpkeepDerived(eco, save, nowMs);
      if (dailyDerived !== null || effectivePerMin !== null ||
          pendingUpkeep > 0) {
        let derived = pendingUpkeep;
        if (dailyDerived !== null) {
          // v0.653: cuota diaria entera por sala pagada sin
          // alinear; la vencida sin pagar no se debita.
          derived = dailyDerived;
          alignUpkeepPaidByRoom(eco, save, nowMs);
        } else if (effectivePerMin !== null && effectivePerMin > 0) {
          const prevAt = typeof eco.upkeepDerivedAt === "number"
            ? eco.upkeepDerivedAt
            : accruedFallbackStart(ledger, prevLastSyncAt);
          if (prevAt !== null) {
            const elapsedMin = Math.min(
              12 * 60, Math.max(0, (nowMs - prevAt) / 60_000));
            derived = round2(
              pendingUpkeep + effectivePerMin * elapsedMin);
          }
        }
        eco.upkeepAccruedPending = 0;
        if (save && Array.isArray(save.cells))
          eco.upkeepRuinedChargedByCell =
            ruinedUpkeepCells(save);
        if (effectivePerMin !== null) {
          eco.upkeepDerivedAt = nowMs;
          // La tasa guardada vuelve a ser la actual: el
          // high-water solo cubre el periodo derivado.
          if (currentPerMin !== null)
            eco.upkeepRatePerMin = currentPerMin;
        }
        derivedConsumptionUpkeep = derived;
        if (derived > reportedConsumptionUpkeep) {
          const excess = round2(
            derived - reportedConsumptionUpkeep);
          eco.pendingBurnUpgrade = round2(
            (eco.pendingBurnUpgrade || 0) + excess);
          ledger.balance = round2(
            Math.max(0, ledger.balance - excess));
          ledger.totalSpent = round2(
            (ledger.totalSpent || 0) + excess);
          reportedConsumptionUpkeep = derived;
        }
      }
      const pendingSteal = stealPendingByKey(eco);
      eco.stealHighWaterByKey = eco.stealHighWaterByKey &&
          typeof eco.stealHighWaterByKey === "object"
        ? eco.stealHighWaterByKey : {};
      const observedSteal = stealFromSave(save);
      const seenSteal = eco.stealDerived &&
          typeof eco.stealDerived === "object"
        ? eco.stealDerived : {};
      const applyDerivedSteal = (derivedSteal) => {
        derivedConsumptionSteal = derivedSteal;
        if (derivedSteal > reportedConsumptionSteal) {
          const excess = round2(
            derivedSteal - reportedConsumptionSteal);
          eco.pendingBurnItem = round2(
            (eco.pendingBurnItem || 0) + excess);
          ledger.balance = round2(
            Math.max(0, ledger.balance - excess));
          ledger.totalSpent = round2(
            (ledger.totalSpent || 0) + excess);
          reportedConsumptionSteal = derivedSteal;
        }
      };
      if (observedSteal) {
        const key = observedSteal.key;
        const already = seenSteal.key === key
          ? Math.max(0, Number(seenSteal.amount) || 0) : 0;
        const highWater = consumptionQueueAmount(
          eco.stealHighWaterByKey[key]);
        const increment = Math.max(0, observedSteal.stolen -
          Math.max(highWater, already));
        const derivedSteal = round2(
          (pendingSteal[key] || 0) + increment);
        delete pendingSteal[key];
        eco.stealHighWaterByKey[key] = round2(Math.max(
          highWater, observedSteal.stolen));
        applyDerivedSteal(derivedSteal);
        // Ronda 9: si el incidente anterior desapareció y
        // ya hay otro, su recuperación queda pendiente de
        // restituir (no se pierde al sobrescribir la clave).
        if (seenSteal.key && seenSteal.key !== key &&
            (seenSteal.amount || 0) > 0)
          eco.stealRecoveryPending = {
            key: seenSteal.key, amount: seenSteal.amount,
          };
        eco.stealDerived = { key, amount: round2(Math.max(
          observedSteal.stolen, highWater,
          already + derivedSteal)) };
        stealQueueKey = key;
      } else if (Object.keys(pendingSteal).length) {
        // Incidente terminado antes de derivar: lo
        // persistido por clave se deriva igual (una clave
        // por sync; el resto sigue pendiente y reservando)
        // y queda en recuperación para la restitución.
        const key = Object.keys(pendingSteal)[0];
        const derivedSteal = pendingSteal[key];
        delete pendingSteal[key];
        const already = seenSteal.key === key
          ? Math.max(0, Number(seenSteal.amount) || 0) : 0;
        const totalForKey = round2(Math.max(
          consumptionQueueAmount(eco.stealHighWaterByKey[key]),
          already + derivedSteal));
        applyDerivedSteal(derivedSteal);
        eco.stealDerived = { key, amount: totalForKey };
        eco.stealRecoveryPending = {
          key, amount: totalForKey };
        stealQueueKey = key;
      }
      eco.stealAccruedPendingByKey = pendingSteal;
    }
    // Ronda 9 (alto): evento de recuperación DERIVADO de la
    // partida en servidor: hubo un robo derivado registrado
    // (stealDerived) y el incidente ya no está vivo en la
    // partida guardada (ausente, otra clave o hp<=0). Sin
    // partida servidor o con el incidente vivo no hay
    // restitución, declare lo que declare el cliente.
    if (save) {
      const inc = save.incident && typeof save.incident === "object"
        ? save.incident : null;
      const seen = eco.stealDerived && typeof eco.stealDerived === "object"
        ? eco.stealDerived : {};
      const incKey = inc
        ? `${inc.type || ""}:${inc.cell ?? ""}:` +
          `${inc.combatStartedAt || inc.deadline || ""}`
        : null;
      const incAlive = Boolean(inc) &&
        !(typeof inc.hp === "number" && inc.hp <= 0) &&
        bodyAmount(inc.stolenGold) > 0;
      if (seen.key && (seen.amount || 0) > 0 &&
          (!incAlive || incKey !== seen.key))
        eco.stealRecoveryPending = {
          key: seen.key, amount: seen.amount,
        };
      else if (incAlive && incKey === seen.key &&
          eco.stealRecoveryPending &&
          eco.stealRecoveryPending.key === seen.key)
        eco.stealRecoveryPending = null;
    }
    // Ronda 10 (medio): la cola pendingSteal va ligada a
    // la clave del incidente derivado (vivo o en
    // recuperación) y capada a lo robado de ESA clave aún
    // sin debitar ni en vuelo. Reportar robo sin incidente
    // en la partida servidor ya no fabrica débito de robo
    // restituible después.
    {
      const recovery0 = eco.stealRecoveryPending &&
          typeof eco.stealRecoveryPending === "object"
        ? eco.stealRecoveryPending : null;
      if (!stealQueueKey && recovery0 && recovery0.key)
        stealQueueKey = recovery0.key;
      const derivedForKey = stealQueueKey
        ? (eco.stealDerived && eco.stealDerived.key === stealQueueKey
            ? Math.max(0, Number(eco.stealDerived.amount) || 0)
            : recovery0 && recovery0.key === stealQueueKey
              ? Math.max(0, Number(recovery0.amount) || 0) : 0)
        : 0;
      const flightSteal = eco.consumptionInFlight &&
          eco.consumptionInFlight.steal &&
          typeof eco.consumptionInFlight.steal.amount === "number" &&
          (!eco.consumptionInFlight.steal.stealKey ||
            eco.consumptionInFlight.steal.stealKey === stealQueueKey)
        ? eco.consumptionInFlight.steal.amount : 0;
      const stealQueueCap = stealQueueKey
        ? Math.max(0, derivedForKey -
            stealDebitedForKey(eco, stealQueueKey) - flightSteal)
        : 0;
      stealDerivedForKeyTotal = derivedForKey;
      stealQueueCapForQueue = stealQueueCap;
      reportedConsumptionSteal = round2(Math.min(
        reportedConsumptionSteal, stealQueueCap));
      if (!(reportedConsumptionSteal > 0)) stealQueueKey = null;
    }
    // Restitución (robo recuperado): SOLO contra robo
    // debitado en cadena y aún no restituido (contador
    // específico stealDebited; upkeep y nettedBurn NO son
    // restituibles), solo con recuperación derivada arriba
    // y con los topes diario/global del oro ganado.
    const reportedRestitution = bodyAmount(body.pendingRestitution);
    const recovery = eco.stealRecoveryPending &&
        typeof eco.stealRecoveryPending === "object"
      ? eco.stealRecoveryPending : null;
    if (reportedRestitution > 0 && recovery &&
        (recovery.amount || 0) > 0) {
      const restitutedForKey = eco.restitutionByStealKey &&
          eco.restitutionByStealKey.key === recovery.key
        ? eco.restitutionByStealKey.amount || 0 : 0;
      const dailyLeft = Math.max(0, 15 -
        (eco.earnedCreditedToday || 0) -
        (eco.tradeEarnedDay === earnDayKey
          ? (eco.tradeEarnedToday || 0) : 0));
      const globalLeft = Math.max(0, EARN_GLOBAL_DAILY_CAP -
        (db.globalCaps.earnedByDay[earnDayKey] || 0));
      const newLeft = isNewAccount
        ? Math.max(0, EARN_NEW_ACCOUNT_GLOBAL_DAILY_CAP -
            (db.globalCaps.earnedNewByDay[earnDayKey] || 0))
        : Infinity;
      const unverifiedLeft = unverifiedEarner
        ? Math.max(0, EARN_UNVERIFIED_GLOBAL_DAILY_CAP -
            (db.globalCaps.earnedUnverifiedByDay[earnDayKey] || 0))
        : Infinity;
      // Ronda 10 (medio): restitución solo contra lo
      // debitado de la MISMA clave (con atribución única
      // del contador heredado sin clave).
      attributeLegacyStealDebit(eco, recovery.key, recovery.amount);
      const credit = round2(Math.min(
        reportedRestitution,
        Math.max(0, stealDebitedForKey(eco, recovery.key) -
          restitutedForKey),
        Math.max(0, (eco.stealDebited || 0) -
          (eco.restitutionCredited || 0)),
        Math.max(0, (recovery.amount || 0) - restitutedForKey),
        dailyLeft, globalLeft, newLeft, unverifiedLeft,
      ));
      if (credit > 0) {
        eco.restitutionCredited = round2(
          (eco.restitutionCredited || 0) + credit);
        eco.restitutionByStealKey = {
          key: recovery.key,
          amount: round2(restitutedForKey + credit),
        };
        if (eco.restitutionByStealKey.amount >=
            (recovery.amount || 0) - 0.001) {
          eco.stealRecoveryPending = null;
          if (eco.stealDerived &&
              eco.stealDerived.key === recovery.key)
            eco.stealDerived = null;
        }
        // Cuenta contra los topes de ganado de hoy.
        eco.earnedCreditedToday = round2(
          (eco.earnedCreditedToday || 0) + credit);
        db.globalCaps.earnedByDay[earnDayKey] = round2(
          (db.globalCaps.earnedByDay[earnDayKey] || 0) + credit);
        if (isNewAccount)
          db.globalCaps.earnedNewByDay[earnDayKey] = round2(
            (db.globalCaps.earnedNewByDay[earnDayKey] || 0) + credit);
        if (unverifiedEarner)
          db.globalCaps.earnedUnverifiedByDay[earnDayKey] = round2(
            (db.globalCaps.earnedUnverifiedByDay[earnDayKey] || 0) +
              credit);
        eco.earnedEntitlement = round2(
          (eco.earnedEntitlement || 0) + credit);
        ledger.balance = round2(ledger.balance + credit);
        restitutionCreditedNow = credit;
        recordGoldMovement(ledger, "restitution", credit, nowMs);
      }
    }
  }
  const reportedConsumption =
    reportedConsumptionUpkeep + reportedConsumptionSteal;
  const burnLeftAfterNetting =
    (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0);
  // v0.301 (auditoría run-4, alto): lo ya en vuelo en una
  // categoría no vuelve a ser candidato en la otra. Antes el
  // candidato se capaba solo por la quema pendiente total,
  // que incluye el importe del vuelo de la otra categoría, y
  // el mismo consumo se debitaba dos veces (upkeep + steal).
  const flightAmountOf = (k) => eco.consumptionInFlight &&
      eco.consumptionInFlight[k] &&
      typeof eco.consumptionInFlight[k].amount === "number"
    ? eco.consumptionInFlight[k].amount : 0;
  const consumptionFlightLeft =
    flightAmountOf("upkeep") + flightAmountOf("steal");
  // Ronda 13 (medio): candidato desde la cola acumulada
  // atribuible, no del periodo. Lo incurrido nuevo es el
  // máximo entre el delta derivado en servidor y el delta
  // del reporte acumulado del cliente sobre lo que ya
  // estaba representado en la cola (mismo upkeep/robo, no
  // se suma dos veces). Ronda 14 (medio-bajo): la porción
  // derivada también se marca como conocida del cliente;
  // si no, derivado primero + reporte acumulado después
  // contaba el mismo consumo otra vez en la cola y el
  // candidato lo debitaba doble. La cola se capa a su
  // respaldo real en pendingBurn (+ vuelo de su
  // categoría, que aún no liquidó): lo que el neteo/oro
  // inicial/intención limpió de ESE respaldo es lo único
  // que settledByNetting
  // descuenta de la cola; si el neteo limpió otra quema
  // (p. ej. un ítem) la cola de consumo sigue entera y
  // debitable aunque el cliente omita el reporte.
  const queueUpkeepBefore =
    consumptionQueueAmount(eco.consumptionQueueUpkeep);
  const knownUpkeepBefore = Math.min(queueUpkeepBefore,
    consumptionQueueAmount(eco.consumptionQueueUpkeepClientKnown));
  const clientUpkeepDelta = round2(Math.max(
    0, clientConsumptionUpkeep - knownUpkeepBefore));
  const upkeepQueueIncrease = round2(Math.max(
    derivedConsumptionUpkeep, clientUpkeepDelta));
  const preCapQueueUpkeep = round2(
    queueUpkeepBefore + upkeepQueueIncrease);
  const stealEntriesBefore = stealQueueEntries(eco);
  const stealEntries = { ...stealEntriesBefore };
  const knownStealMap = eco.consumptionQueueStealClientKnownByKey &&
      typeof eco.consumptionQueueStealClientKnownByKey === "object"
    ? { ...eco.consumptionQueueStealClientKnownByKey } : {};
  let knownStealBeforeForKey = 0;
  let stealQueueIncreaseForKey = 0;
  let clientStealDeltaForKey = 0;
  if (stealQueueKey) {
    const entryBefore = stealEntries[stealQueueKey] || 0;
    const knownBefore = Math.min(entryBefore,
      consumptionQueueAmount(knownStealMap[stealQueueKey]));
    knownStealBeforeForKey = knownBefore;
    const clientStealForQueue = Math.min(
      clientConsumptionSteal, stealQueueCapForQueue);
    const clientStealDelta = round2(Math.max(
      0, clientStealForQueue - knownBefore));
    clientStealDeltaForKey = clientStealDelta;
    // El derivado nuevo no pasa de lo robado de la clave
    // aún sin debitar ni en cola (un derivado repetido por
    // lag de la partida no duplica la cola).
    const derivedStealForQueue = Math.min(
      derivedConsumptionSteal,
      Math.max(0, stealDerivedForKeyTotal -
        stealDebitedForKey(eco, stealQueueKey) - entryBefore));
    stealQueueIncreaseForKey = round2(Math.max(
      derivedStealForQueue, clientStealDelta));
    stealEntries[stealQueueKey] = round2(
      entryBefore + stealQueueIncreaseForKey);
  }
  const preCapQueueSteal = round2(Object.values(stealEntries)
    .reduce((a, v) => a + v, 0));
  // Ronda 15 (medio): respaldo por tipo ESTRICTO y deuda
  // propia del consumo reportado. Antes la cola upkeep se
  // respaldaba en pendingBurnItem/vuelo robo (y la de robo
  // en pendingBurnUpgrade/vuelo upkeep): reportar el
  // consumo coincidiendo con el derivado pero omitiendo
  // gasto/quema no creaba deuda (el exceso derivado solo
  // nacía si derivado > reportado) y un solo pago —débito
  // de la cola, neteo contra entitlement o vuelo contrario
  // al finalizar— liquidaba la compra ajena Y el consumo.
  // Ahora el incremento de cola exige su quema propia:
  // lo representado es la quema de su tipo reportada para
  // el delta del cliente, el exceso derivado ya añadido a
  // pendingBurn de su tipo y el oro inicial que cubrió el
  // gasto reportado; el resto crea deuda pendingBurn de
  // su tipo (upkeep->upgrade, robo->item) en esta sync.
  // El déficit propio que ya venía de antes también crea
  // su deuda; el que nace aquí porque el neteo limpió el
  // respaldo propio se liquida por ese neteo (sin deuda
  // nueva). El respaldo ya no cruza de tipo ni de vuelo.
  const startAllocUpkeep = Math.min(
    startConsumed, upkeepQueueIncrease);
  const startAllocSteal = Math.min(
    Math.max(0, startConsumed - startAllocUpkeep),
    stealQueueIncreaseForKey);
  const representedUpkeep = round2(Math.min(
    upkeepQueueIncrease,
    Math.min(reportedBurnUpgrade, clientUpkeepDelta) +
      Math.max(0, derivedConsumptionUpkeep -
        clientConsumptionUpkeep) +
      startAllocUpkeep));
  const representedSteal = round2(Math.min(
    stealQueueIncreaseForKey,
    Math.min(reportedBurnItem, clientStealDeltaForKey) +
      Math.max(0, derivedConsumptionSteal -
        clientConsumptionSteal) +
      startAllocSteal));
  const unrepresentedUpkeep = round2(Math.max(
    0, upkeepQueueIncrease - representedUpkeep));
  const unrepresentedSteal = round2(Math.max(
    0, stealQueueIncreaseForKey - representedSteal));
  const ownDebtToCreate = (preCapQueue, ownBacking,
      shortfallBefore, unrepresented) => round2(Math.max(
    unrepresented,
    Math.min(
      Math.max(0, preCapQueue - ownBacking),
      shortfallBefore + unrepresented)));
  const createUpkeepDebt = ownDebtToCreate(
    preCapQueueUpkeep,
    (eco.pendingBurnUpgrade || 0) + flightAmountOf("upkeep"),
    queueShortfallBeforeSync.upkeep, unrepresentedUpkeep);
  const createStealDebt = ownDebtToCreate(
    preCapQueueSteal,
    (eco.pendingBurnItem || 0) + flightAmountOf("steal"),
    queueShortfallBeforeSync.steal, unrepresentedSteal);
  if (createUpkeepDebt > 0)
    eco.pendingBurnUpgrade = round2(
      (eco.pendingBurnUpgrade || 0) + createUpkeepDebt);
  if (createStealDebt > 0)
    eco.pendingBurnItem = round2(
      (eco.pendingBurnItem || 0) + createStealDebt);
  // El saldo del libro solo baja por la parte del consumo
  // nuevo cuyo gasto tampoco se reportó: si el gasto sí
  // vino (sin su quema), appliedSpent ya lo descontó y
  // descontarlo otra vez partiría el saldo en dos.
  {
    let unexplainedSpent = round2(Math.max(0,
      appliedSpent - startConsumed -
        reportedBurnItem - reportedBurnUpgrade));
    let balanceDebit = 0;
    for (const unrepresented of
        [unrepresentedUpkeep, unrepresentedSteal]) {
      const covered = Math.min(unexplainedSpent, unrepresented);
      unexplainedSpent = round2(unexplainedSpent - covered);
      balanceDebit = round2(
        balanceDebit + unrepresented - covered);
    }
    if (balanceDebit > 0) {
      ledger.balance = round2(Math.max(
        0, ledger.balance - balanceDebit));
      ledger.totalSpent = round2(
        (ledger.totalSpent || 0) + balanceDebit);
    }
  }
  const upkeepBacking = (eco.pendingBurnUpgrade || 0) +
    flightAmountOf("upkeep");
  const stealBacking = (eco.pendingBurnItem || 0) +
    flightAmountOf("steal");
  eco.consumptionQueueUpkeep = round2(Math.min(
    preCapQueueUpkeep, Math.max(0, upkeepBacking)));
  const clearedQueueUpkeep = round2(
    preCapQueueUpkeep - eco.consumptionQueueUpkeep);
  let clearedQueueSteal = 0;
  const clearedQueueStealByKey = {};
  {
    let excess = round2(preCapQueueSteal -
      Math.max(0, stealBacking));
    if (excess > 0) {
      // FIFO: lo más viejo se liquida primero.
      for (const k of Object.keys(stealEntries)) {
        if (!(excess > 0)) break;
        const take = Math.min(excess, stealEntries[k] || 0);
        stealEntries[k] = round2((stealEntries[k] || 0) - take);
        excess = round2(excess - take);
        clearedQueueSteal = round2(clearedQueueSteal + take);
        clearedQueueStealByKey[k] = round2(
          (clearedQueueStealByKey[k] || 0) + take);
      }
    }
  }
  saveStealQueue(eco, stealEntries);
  const consumptionSettledByNetting = round2(
    clearedQueueUpkeep + clearedQueueSteal);
  // Lo que el cliente descontará de su reporte con ese
  // settled (upkeep primero, como hace el cliente): la
  // parte conocida de la cola se ajusta a eso para que el
  // próximo delta no re-cuente ni pierda lo incurrido.
  // Ronda 14: lo incurrido nuevo (venga del reporte o del
  // derivado) queda representado en el acumulado que el
  // cliente reportará después, menos lo que esta sync ya
  // liquidó de la cola.
  eco.consumptionQueueUpkeepClientKnown = round2(Math.min(
    eco.consumptionQueueUpkeep,
    Math.max(
      Math.max(0, clientConsumptionUpkeep - Math.min(
        consumptionSettledByNetting, clientConsumptionUpkeep)),
      Math.max(0, knownUpkeepBefore + upkeepQueueIncrease -
        clearedQueueUpkeep))));
  {
    const stealSettledForClient = Math.max(0,
      consumptionSettledByNetting - clientConsumptionUpkeep);
    for (const k of Object.keys(knownStealMap))
      knownStealMap[k] = Math.min(
        stealEntries[k] || 0,
        consumptionQueueAmount(knownStealMap[k]));
    if (stealQueueKey)
      knownStealMap[stealQueueKey] = round2(Math.min(
        stealEntries[stealQueueKey] || 0,
        Math.max(
          Math.max(0, Math.min(clientConsumptionSteal,
            stealQueueCapForQueue) - stealSettledForClient),
          // Ronda 14: igual que upkeep, la porción derivada
          // de esta clave ya está representada en el
          // acumulado futuro del cliente.
          Math.max(0, knownStealBeforeForKey +
            stealQueueIncreaseForKey -
            (clearedQueueStealByKey[stealQueueKey] || 0)))));
    for (const k of Object.keys(knownStealMap))
      if (!(knownStealMap[k] > 0)) delete knownStealMap[k];
    eco.consumptionQueueStealClientKnownByKey = knownStealMap;
  }
  // Candidato: cola sin liquidar menos lo ya en vuelo,
  // capado por quema pendiente sin vuelo y saldo Banco.
  // Solo se debita cuando la cola acumulada llega a 1;
  // por debajo queda en cola para la siguiente sync.
  const availableUpkeep = round2(Math.max(
    0, eco.consumptionQueueUpkeep - flightAmountOf("upkeep")));
  const stealFlight = eco.consumptionInFlight &&
      eco.consumptionInFlight.steal &&
      typeof eco.consumptionInFlight.steal.amount === "number"
    ? eco.consumptionInFlight.steal : null;
  const availableStealEntries = [];
  {
    let flightLeft = stealFlight ? stealFlight.amount : 0;
    for (const [k, v] of Object.entries(stealEntries)) {
      let amount = v;
      if (flightLeft > 0 && (!stealFlight.stealKey ||
          stealFlight.stealKey === k)) {
        const take = Math.min(flightLeft, amount);
        amount = round2(amount - take);
        flightLeft = round2(flightLeft - take);
      }
      if (amount > 0)
        availableStealEntries.push({
          key: k === "" ? null : k, amount });
    }
  }
  const availableSteal = round2(availableStealEntries
    .reduce((a, e) => a + e.amount, 0));
  const availableTotal = round2(availableUpkeep + availableSteal);
  // Ronda 15: el tope por quema pendiente se recalcula
  // tras crear la deuda propia del consumo reportado sin
  // quema; con el valor previo al derivado/creación el
  // candidato nacía en 0 o capado por la deuda ajena.
  const burnLeftForCandidate = round2(
    (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0));
  void burnLeftAfterNetting;
  let consumptionCandidateTotal = round2(Math.min(
    availableTotal,
    Math.max(0, burnLeftForCandidate - consumptionFlightLeft),
    bankBalance !== null ? bankBalance : 0,
  ));
  if (consumptionCandidateTotal < 1) consumptionCandidateTotal = 0;
  const consumptionCandidateUpkeep = availableTotal > 0
    ? round2(consumptionCandidateTotal *
        (availableUpkeep / availableTotal))
    : 0;
  const consumptionCandidateSteal = round2(
    consumptionCandidateTotal - consumptionCandidateUpkeep);
  const candidateStealEntries = [];
  {
    let left = consumptionCandidateSteal;
    for (const e of availableStealEntries) {
      if (!(left > 0)) break;
      const amount = round2(Math.min(left, e.amount));
      if (amount > 0) candidateStealEntries.push(
        { key: e.key, amount });
      left = round2(left - amount);
    }
  }
  const consumptionCandidate = {
    upkeep: consumptionCandidateUpkeep,
    steal: consumptionCandidateSteal,
    total: consumptionCandidateTotal,
    // Ronda 10/13: la cola de robo viaja con su clave (o
    // claves, FIFO) hasta el vuelo/débito del operator.
    stealKey: candidateStealEntries.length
      ? candidateStealEntries[0].key : null,
    stealEntries: candidateStealEntries,
  };
  // Gasto/consumo liquidado fuera de cadena (v0.313): la
  // parte cubierta por oro inicial o neteada contra derecho
  // sin mintear nunca genera evento en cadena; se registra
  // en el historial repartida por categoría según lo
  // reportado (upkeep/robo/ítem/mejora). Lo pendiente de
  // quemar/debitar lo muestra el cliente desde las colas y
  // al liquidarse en cadena aparece su evento real.
  {
    const settledOffChain = round2(startConsumed + netted);
    if (settledOffChain > 0) {
      // Ronda 13: upkeep/robo solo por lo que de verdad
      // limpió su cola; el resto es gasto ítem/mejora según
      // lo reportado en bruto (lo escalado a burnableSpent
      // es 0 cuando el oro inicial cubre todo el gasto, y
      // la categoría se perdía, v0.313).
      const rawBurnItem = effectiveBurnItem;
      const rawBurnUpgrade = effectiveBurnUpgrade;
      let leftOffChain = settledOffChain;
      const upkeepPart = round2(Math.min(
        clearedQueueUpkeep, leftOffChain));
      if (upkeepPart > 0)
        recordGoldMovement(ledger, "upkeep", -upkeepPart, nowMs);
      leftOffChain = round2(leftOffChain - upkeepPart);
      const stealPart = round2(Math.min(
        clearedQueueSteal, leftOffChain));
      if (stealPart > 0)
        recordGoldMovement(ledger, "steal", -stealPart, nowMs);
      leftOffChain = round2(leftOffChain - stealPart);
      if (leftOffChain > 0) {
        const itemWeight = Math.max(
          0, rawBurnItem - reportedConsumptionSteal);
        const upgradeWeight = Math.max(
          0, rawBurnUpgrade - reportedConsumptionUpkeep);
        const totalWeight = itemWeight + upgradeWeight;
        if (totalWeight > 0) {
          const itemPart = round2(
            leftOffChain * (itemWeight / totalWeight));
          if (itemPart > 0)
            recordGoldMovement(
              ledger, "spend_item", -itemPart, nowMs);
          const upgradePart = round2(leftOffChain - itemPart);
          if (upgradePart > 0)
            recordGoldMovement(
              ledger, "spend_upgrade", -upgradePart, nowMs);
        } else {
          recordGoldMovement(
            ledger, "spend_other", -leftOffChain, nowMs);
        }
      }
    }
  }
  // Ronda 9: neteo/deuda ya bajó la quema pendiente; si
  // liquidó diferido, se libera su procedencia retenida.
  const deferredSettled = settleDeferredBurnDb(db, userId);
  // Ronda 17 (medio): con saldo fresco, la sync marca si
  // una venta dejó la deuda/cola/diferido sin respaldo
  // (sellGold on-chain no conoce la reserva). El flag
  // bloquea entregar comerciable en claim/pago/preclaim
  // hasta que el saldo vuelva a respaldar la obligación.
  const debtBackingShortfall = refreshSellDebtBlockDb(
    db, userId, bankBalance, opts.serverSave || null, nowMs);
  return {
    balance: ledger.balance,
    deferredSettled: deferredSettled.settled,
    deferredTradeReleased: deferredSettled.released,
    deferredBurnOutstanding: deferredBurnOutstandingDb(db, userId),
    debtBackingShortfall,
    sellDebtBlocked: eco.sellDebtBlocked === true,
    initial,
    creditedEarned: round2(creditedEarned + treasuryGateCredit),
    treasuryGateCredit,
    // Componentes del saldo único (v0.313): sin ellos la
    // cifra visible bajaba sola al acreditarse lo ganado en
    // fracciones y el oro inicial no se veía nunca.
    startCreditAvailable: round2(Math.max(
      0, (eco.startCredit || 0) -
        reservedStartCredit(db, userId, null, eco.startCredit || 0),
    )),
    goldMovements: publicGoldMovements(ledger),
    // v0.646: appliedSpent incluye lo restaurado para
    // que el cliente limpie su gasto pendiente atascado;
    // totalSpent solo subió por la parte real de arriba.
    appliedSpent: round2(appliedSpent + restoredGold),
    restoredGold,
    // Ronda 19b: parte de appliedSpent que debitó el
    // escrow guardado sin reporte del cliente (el resto
    // es su cola reportada); owed es lo que quedaba por
    // cobrar del escrow al entrar en esta sync.
    appliedSaveEscrowSpent: round2(Math.min(
      saveEscrowExtra,
      Math.max(0, appliedSpent - pendingSpent))),
    saveEscrowOwed: saveEscrow.owed,
    // v0.626: cola fantasma matada en esta sync y
    // escrow perdonado; el cliente corta su cola local
    // a la autoritativa y no la regenera.
    phantomQueueKilled: escrowRepair.killed,
    phantomForgivenEscrow: escrowRepair.forgiveEscrow,
    escrowRepairAmount: escrowRepair.amount,
    acceptedSmelteryMint,
    smelteryCountedAmount,
    bankBalance,
    // v0.648: GGOLD en la wallet de contrato del jugador;
    // el cliente lo suma al saldo visible (HUD y Banco)
    // aunque bankBalance llegue en 0.
    contractWalletGold: bankState &&
        typeof bankState.contractWalletGold === "number"
      ? bankState.contractWalletGold : null,
    consumptionSettled: consumptionSettledByNetting,
    restitutionCredited: restitutionCreditedNow,
    consumptionCandidate,
    earnedUncredited: round2(Math.max(
      0, (eco.earnedEntitlement || 0) - (eco.earnedMinted || 0) -
        (eco.earnedCreditInFlight &&
          typeof eco.earnedCreditInFlight.amount === "number"
          ? eco.earnedCreditInFlight.amount : 0) -
        reservedBurnCoverage(db, userId),
    )),
    // Tope diario del nivel validado y día UTC (v0.210): el
    // mint en cadena pasa ese tope a mintSmeltery.
    smelteryDailyCap: claimDailyCap,
    smelteryVerified,
    smelteryDayKey: dayKey,
    nettedBurn: round2(netted),
    nettedPendingEarned,
    claimBalance,
    ggoldBalance,
    economy: publicEconomy(ledger),
    clamp,
    ...clockFields(nowMs),
  };
}

// ------------------------------------------------------------------
// Almacén principal Supabase (v0.243): el documento entero vive
// en public.ghorzun_docs (key/doc/version, CAS por version) y
// v0.473 (orden del usuario): Supabase es la ÚNICA fuente;
// sin variables o sin fila se falla cerrado, sin respaldo
// ni importación.
// Lecturas de gate/solo-lectura cacheadas unos segundos en la
// instancia y escritura solo si el documento cambió de verdad:
// nada de reescribir el almacén entero en cada petición ni en
// peticiones rate-limited (esas ni llegan aquí).
// ------------------------------------------------------------------
const DOC_KEY = "gold";
const DOC_CACHE_TTL_MS = 1_000; // v0.336 bajo 64: revocación visible en ≤1 s
let docCache = { db: null, etag: null, backend: null, at: 0 };
let docProbe = { ready: null, at: 0 };

function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  // v0.473 (orden del usuario): Supabase es la ÚNICA fuente;
  // ya no hay respaldo. Sin ambas variables se falla cerrado
  // con error claro en vez de resucitar estado viejo.
  if (Boolean(url) !== Boolean(key))
    throw new Error("supabase_config_partial");
  if (!url) throw new Error("supabase_config_missing");
  // v0.593 (run-8): la service key solo viaja por HTTPS.
  if (!/^https:\/\//.test(url) &&
      !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url))
    throw new Error("supabase_config_insecure");
  return { url, key };
}

function supabaseDocHeaders(cfg, extra = {}) {
  return {
    apikey: cfg.key,
    authorization: `Bearer ${cfg.key}`,
    "content-type": "application/json",
    ...extra,
  };
}
/** v0.625: registro de errores de oro en segundo plano
 *  (misma tabla ghorzun_error_log que el guardado, si el
 *  SQL está pegado; sin tabla se traga y la causa queda
 *  en el claim). Solo wallet, código y detalle acotado
 *  por allowlist: sin partida, sesión, IP ni secretos.
 *  El mismo error no se escribe más de 1/min por wallet
 *  en esta instancia. Nunca rompe la respuesta. */
const goldErrorThrottle = new Map();
function sanitizeGoldErrorDetail(input) {
  if (!input || typeof input !== "object" ||
      Array.isArray(input)) return null;
  const out = {};
  if (["smeltery", "earned", "consumption"]
      .includes(input.kind)) out.kind = input.kind;
  if (typeof input.reason === "string" &&
      /^[a-z][a-z0-9_]{0,40}$/.test(input.reason))
    out.reason = input.reason;
  if (typeof input.selector === "string" &&
      /^0x[0-9a-f]{8}$/.test(input.selector))
    out.selector = input.selector;
  for (const field of ["amount", "dailyCap", "gasLimit",
      "gasPriceGwei"]) {
    const v = input[field];
    if (Number.isFinite(v))
      out[field] = Math.round(
        Math.max(-1e9, Math.min(1e9, v)) * 100) / 100;
  }
  if (typeof input.rpcError === "string" && input.rpcError)
    out.rpcError = input.rpcError
      .replace(/0x[0-9a-fA-F]{16,}/g, "0x…").slice(0, 120);
  return Object.keys(out).length ? out : null;
}
async function recordGoldError(wallet, error, detail = null) {
  try {
    const w = lower(wallet);
    if (!/^0x[0-9a-f]{40}$/.test(w)) return { stored: null };
    const code = String(error || "unknown").slice(0, 160);
    const clean = sanitizeGoldErrorDetail(detail);
    const throttleKey = `${w}|${code}`;
    const now = Date.now();
    if (now - (goldErrorThrottle.get(throttleKey) || 0) <
        60_000) return { stored: "throttled" };
    goldErrorThrottle.set(throttleKey, now);
    if (goldErrorThrottle.size > 5000) goldErrorThrottle.clear();
    const cfg = supabaseConfig();
    const res = await fetch(
      `${cfg.url}/rest/v1/ghorzun_error_log`,
      { method: "POST",
        headers: supabaseDocHeaders(cfg,
          { prefer: "return=minimal" }),
        body: JSON.stringify({
          wallet: w, error: code, version: null,
          context: clean ? { detail: clean } : {},
        }),
        signal: AbortSignal.timeout(8000),
        redirect: "error" }).catch(() => null);
    return { stored: res && res.ok ? "table" : null };
  } catch {
    return { stored: null };
  }
}
/** Código + detalle de un fallo de mint para registro. */
function mintFailureOf(error, fallback = {}) {
  const message = String(error && error.message || error || "");
  const code = /^[a-z][a-z0-9_]*/.exec(message)?.[0] ||
    "mint_failed";
  const detail = sanitizeGoldErrorDetail({
    ...fallback,
    ...(error && error.detail ? error.detail : {}),
    reason: (error && error.detail && error.detail.reason) ||
      code,
  });
  return { code, detail, at: Date.now() };
}

async function supabaseDocRead(cfg, key = DOC_KEY) {
  const res = await fetch(
    `${cfg.url}/rest/v1/ghorzun_docs?key=eq.${encodeURIComponent(key)}&select=doc,version`,
    { headers: supabaseDocHeaders(cfg), signal: AbortSignal.timeout(8000), redirect: "error" },
  );
  if (res.status === 404 || res.status === 400) {
    const detail = await res.text().catch(() => "");
    if (/ghorzun_docs|PGRST|42P01/.test(detail)) return { missing: true };
    throw new Error(`supabase_doc_read_${res.status}`);
  }
  if (!res.ok) throw new Error(`supabase_doc_read_${res.status}`);
  const rows = await res.json().catch(() => []);
  if (!Array.isArray(rows) || !rows.length) return { row: null };
  return { row: rows[0] };
}
async function supabaseDocInsert(cfg, db) {
  const res = await fetch(`${cfg.url}/rest/v1/ghorzun_docs`, {
    method: "POST",
    headers: supabaseDocHeaders(cfg, {
      prefer: "return=representation,resolution=ignore-duplicates",
    }),
    body: JSON.stringify({ key: DOC_KEY, doc: db, version: 1 }),
    signal: AbortSignal.timeout(15000), redirect: "error",
  });
  if (!res.ok) throw new Error(`supabase_doc_insert_${res.status}`);
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}
async function supabaseDocWrite(cfg, db, version) {
  const res = await fetch(
    `${cfg.url}/rest/v1/ghorzun_docs?key=eq.${encodeURIComponent(DOC_KEY)}&version=eq.${encodeURIComponent(version)}`,
    {
      method: "PATCH",
      headers: supabaseDocHeaders(cfg, { prefer: "return=representation" }),
      body: JSON.stringify({
        doc: db, version: Number(version) + 1,
        updated_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(15000), redirect: "error",
    },
  );
  if (!res.ok) throw new Error(`supabase_doc_write_${res.status}`);
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows.length > 0;
}
function cacheDoc(db, etag, backend) {
  docCache = { db, etag, backend, at: Date.now() };
  return { db, etag, backend };
}
/** Lectura del documento: solo Supabase (v0.473).
 *  Con {cached:true} (gate y solo-lectura) reutiliza la copia
 *  de la instancia durante DOC_CACHE_TTL_MS. */
async function docRead(opts = {}) {
  if (opts.cached && docCache.db &&
      Date.now() - docCache.at < DOC_CACHE_TTL_MS)
    return { db: docCache.db, etag: docCache.etag, backend: docCache.backend };
  const cfg = supabaseConfig();
  try {
    const { row, missing } = await supabaseDocRead(cfg);
    if (missing) {
      docProbe = { ready: false, at: Date.now() };
      throw new Error("backend_unavailable: pega supabase-referrals.sql actualizado");
    }
    docProbe = { ready: true, at: Date.now() };
    if (row) return cacheDoc(normalizeDb(row.doc), row.version, "supabase");
      // v0.473: sin fila NO se inserta un documento vacío
      // (taparía el estado real si el proyecto/tabla no es
      // el correcto): se falla cerrado hasta que exista.
      throw new Error(
        "backend_unavailable: falta el documento " + DOC_KEY +
        " en Supabase (ghorzun_docs)");
  } catch (error) {
    docProbe = { ready: false, at: Date.now() };
    throw error;
  }
}
async function storeWrite(db, etag, backend) {
  void backend;
  // Ronda 21: última puerta antes de persistir el documento.
  assertFiniteNumbers(db);
  const cfg = supabaseConfig();
  if (etag === null || etag === undefined) {
    const inserted = await supabaseDocInsert(cfg, db);
    if (!inserted) return false;
    cacheDoc(db, inserted.version, "supabase");
    return true;
  }
  const ok = await supabaseDocWrite(cfg, db, etag);
  if (ok) cacheDoc(db, Number(etag) + 1, "supabase");
  return ok;
}

/** Lee, aplica la mutación y escribe con concurrencia optimista
 *  (A5, v0.183): SIN reescritura incondicional. Si el etag no
 *  casa tras los reintentos se lanza doc_conflict y el cliente
 *  reintenta la acción entera; así un hash acreditado no puede
 *  volver a acreditar bajo concurrencia ni se pisa el saldo de
 *  otra petición. */
/** Poda del documento único (v0.311, run-5 alto A4): el
 *  doc de gold crecía sin límite (economyTxs, escrows,
 *  intenciones, claims de fundición, rate-limits) y cada
 *  petición lo parsea/reescribe entero. Se poda como mucho
 *  una vez por hora y solo registros terminales viejos:
 *  economyTxs >90 días (verifyEconomyTx ya rechaza bloques
 *  de >30 días, así que podar no reabre replay), intenciones
 *  de compra >7 días, burn intents caducados/reclamados
 *  viejos, claims de fundición no-minting >7 días, escrows
 *  terminales >30 días, días viejos de topes globales y
 *  rate-limits/revocaciones vencidos. Saldos y compras no
 *  se tocan. */
/** ¿Ledger con progreso real? (v0.326, medios 5/38): sin
 *  compras/ganado/gasto/derechos/inventario y con el crédito
 *  inicial intacto es una cuenta vacía: podable. */
function ledgerHasProgress(ledger) {
  if (!ledger || typeof ledger !== "object") return false;
  const eco = ledger.economy && typeof ledger.economy === "object"
    ? ledger.economy : {};
  const n = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const invCount = (m) => m && typeof m === "object"
    ? Object.values(m).reduce((a, v) => a + Math.max(0, n(v)), 0) : 0;
  const flight = (f) => Boolean(f && typeof f === "object" &&
    (n(f.amount) > 0 || f.rawTx || f.txHash));
  const consumptionFlights = eco.consumptionInFlight &&
      typeof eco.consumptionInFlight === "object"
    ? Object.values(eco.consumptionInFlight) : [];
  // Ronda 18 (bajo): la poda borraba obligaciones y
  // beneficios ya consumidos que no contaban como
  // progreso (devengado sin derivar, bloqueo por deuda
  // sin respaldo, vuelos en curso, migración del Banco
  // restante, semillas/allowances ya gastadas): un
  // ledger "vacío" inactivo 8 días renacía con seed y
  // allowance nuevas y sin la obligación. Todo campo de
  // obligación viva o beneficio consumido cuenta.
  return n(ledger.totalPurchased) > 0 || n(ledger.totalEarned) > 0 ||
    n(ledger.totalSpent) > 0 || n(ledger.balance) > START_GOLD + 0.001 ||
    n(ledger.balance) < START_GOLD - 0.001 ||
    n(ledger.earnAllowanceConsumedTotal) > 0 ||
    n(ledger.ironAllowanceConsumedTotal) > 0 ||
    Boolean(ledger.lastSnapshot) ||
    n(eco.earnedEntitlement) > 0 || n(eco.pendingSmelteryMint) > 0 ||
    n(eco.smelteryMintedOnChain) > 0 || n(eco.migrationEntitlement) > 0 ||
    n(eco.bankMigrationEntitlement) > 0 || n(eco.burnedOnChain) > 0 ||
    n(eco.tradeEarnedTotal) > 0 || n(eco.tradeEarnedPending) > 0 ||
    eco.smelteryVerified === true || eco.smelteryBuildPaid === true ||
    eco.fundicionAllowanceSeeded593 === true ||
    n(eco.fundicionAllowanceConsumedTotal) > 0 ||
    n(eco.startCreditConsumedTotal) > 0 ||
    n(eco.activityBacking) > 0 || n(eco.consumptionQueueUpkeep) > 0 ||
    n(eco.consumptionQueueSteal) > 0 || n(eco.pendingBurnItem) > 0 ||
    n(eco.pendingBurnUpgrade) > 0 ||
    n(eco.upkeepAccruedPending) > 0 ||
    invCount(eco.stealAccruedPendingByKey) > 0 ||
    invCount(eco.stealHighWaterByKey) > 0 ||
    invCount(eco.upkeepRuinedChargedByCell) > 0 ||
    n(eco.upkeepRatePerMin) > 0 ||
    eco.sellDebtBlocked === true ||
    n(eco.debtBackingShortfall) > 0 ||
    flight(eco.earnedCreditInFlight) ||
    consumptionFlights.some(flight) ||
    n(eco.smelteryMintInFlight) > 0 ||
    n(eco.bankMigrationRemaining) > 0 ||
    n(eco.migrationOnChainUnclaimed) > 0 ||
    n(eco.migrationMinted) > 0 || n(eco.migrationReducedTotal) > 0 ||
    n(eco.consumptionDebited) > 0 || n(eco.stealDebited) > 0 ||
    n(eco.restitutionCredited) > 0 || n(eco.nettedBurn) > 0 ||
    n(eco.intentCoverageConsumed) > 0 ||
    n(eco.earnedCreditedToday) > 0 || n(eco.tradeEarnedToday) > 0 ||
    invCount(eco.smelteryAcceptedByDay) > 0 ||
    Boolean(eco.stealDerived && n(eco.stealDerived.amount) > 0) ||
    Boolean(eco.stealRecoveryPending &&
      n(eco.stealRecoveryPending.amount) > 0) ||
    invCount(eco.shopPurchases) > 0 ||
    invCount(eco.tradeInventory) > 0 || invCount(eco.tradeEquipped) > 0 ||
    invCount(eco.tradeNonTradeable) > 0 ||
    invCount(eco.tradeDeferredNonTradeable) > 0 ||
    invCount(eco.tradeDeferredInventory) > 0 ||
    invCount(eco.tradeDeferredEquipped) > 0 ||
    (eco.tradeEscrows && typeof eco.tradeEscrows === "object" &&
      Object.keys(eco.tradeEscrows).length > 0) ||
    (Array.isArray(eco.tradeConsumeLog) &&
      eco.tradeConsumeLog.length > 0) ||
    n(eco.startCredit) < START_GOLD - 0.001;
}
/** Poda cuentas vacías (v0.326, medios 5/38): Sybils ya no
 *  llenan para siempre el cap de 20000 ledgers. Sin force
 *  borra vacías inactivas >7 días; con force (cap alcanzado)
 *  desaloja las vacías más antiguas hasta hacer hueco. Una
 *  cuenta vacía desalojada se recrea sin perder nada. */
function pruneZeroProgressLedgers(db, nowMs = Date.now(), force = false) {
  db.prunedLedgers = db.prunedLedgers &&
    typeof db.prunedLedgers === "object" ? db.prunedLedgers : {};
  const balances = db.balances && typeof db.balances === "object"
    ? db.balances : {};
  const DAY = 86_400_000;
  let deleted = 0;
  const candidates = Object.entries(balances)
    .filter(([, ledger]) => !ledgerHasProgress(ledger))
    .sort((a, b) =>
      ((a[1].lastSyncAt || a[1].initialAt || 0) -
       (b[1].lastSyncAt || b[1].initialAt || 0)));
  for (const [userId, ledger] of candidates) {
    const inactiveMs = nowMs - (ledger.lastSyncAt || ledger.initialAt || 0);
    const atCap = Object.keys(balances).length >= 20000;
    if (inactiveMs > 7 * DAY || (force && atCap && inactiveMs > 3600_000) ||
        (force && atCap && deleted < 100 &&
         candidates.length > 1000)) {
      // v0.460 (run-7 #38): tombstone con la edad original.
      if (Object.keys(db.prunedLedgers).length < 50000)
        db.prunedLedgers[userId] = {
          initialAt: ledger.initialAt || nowMs };
      delete balances[userId];
      deleted++;
    }
    if (force && Object.keys(balances).length < 20000) break;
  }
  return deleted;
}
function pruneGoldDb(db, nowMs = Date.now()) {
  if (db.prunedAt && nowMs - db.prunedAt < 3600_000) return false;
  db.prunedAt = nowMs;
  const DAY = 86_400_000;
  pruneZeroProgressLedgers(db, nowMs, false);
  db.economyTxTombstones = db.economyTxTombstones &&
    typeof db.economyTxTombstones === "object"
    ? db.economyTxTombstones : {};
  for (const [hash, tx] of Object.entries(db.economyTxs || {})) {
    if (!tx || nowMs - (tx.at || 0) > 90 * DAY) {
      // v0.460 (run-7 #87): tombstone del hash podado; un
      // replay viejo no vuelve a limpiar quema pendiente.
      if (Object.keys(db.economyTxTombstones).length < 100000)
        db.economyTxTombstones[hash] = nowMs;
      delete db.economyTxs[hash];
    }
  }
  for (const [key, intent] of Object.entries(db.intents || {})) {
    if (!intent || nowMs - (intent.at || 0) > DAY)
      delete db.intents[key];
  }
  for (const [id, intent] of Object.entries(db.burnIntents || {})) {
    if (!intent) { delete db.burnIntents[id]; continue; }
    const expiresAt = intent.expiresAt ||
      (intent.createdAt || 0) + BURN_INTENT_TTL_MS;
    // v0.336 (bajos 68/126): intención de comercio pagada
    // sin liquidar/reembolsar nunca se poda: es la prueba.
    if (intent.descriptor && intent.descriptor.type === "trade" &&
        intent.txHash && !intent.tradeSettledAt &&
        !intent.tradeRefundedAt) continue;
    // Ronda 12 (alto): pagada en cadena con diferido sin
    // debitar/debitado sin entregar, o reclamada con deuda
    // diferida viva: nunca se poda, es la prueba para
    // entregar o cobrar.
    if (((intent.status === "burned" ||
          intent.status === "no_burn_required") &&
        ((intent.deferredBurn || 0) > 0.001 ||
          intent.deferredDebitFlight)) ||
        (intent.status === "claimed" &&
          deferredRemainingOf(intent) > 0.001)) continue;
    if (intent.status === "cancelled") delete db.burnIntents[id];
    else if (intent.status === "claimed" &&
        nowMs > (intent.claimedAt || intent.createdAt || 0) +
          ((intent.deferredBurn || 0) > 0 ? 30 * DAY : DAY))
      delete db.burnIntents[id];
    else if (intent.status === "burned" &&
        nowMs > expiresAt + BURN_INTENT_TTL_MS)
      delete db.burnIntents[id];
    else if (intent.status !== "burned" &&
        intent.status !== "claimed" && nowMs > expiresAt)
      delete db.burnIntents[id];
  }
  pruneSmelteryClaimsDb(db, nowMs);
  pruneSyncReceiptsDb(db, nowMs);
  const minute = Math.floor(nowMs / 60_000);
  for (const key of Object.keys(db.rateLimits || {})) {
    const at = Number(key.slice(key.lastIndexOf(":") + 1));
    if (!Number.isFinite(at) || minute - at > 2)
      delete db.rateLimits[key];
  }
  for (const [key, v] of Object.entries(db.sessionRevocations || {})) {
    const exp = typeof v === "number" ? v : Number(v && v.exp) || 0;
    if (exp <= nowMs) delete db.sessionRevocations[key];
  }
  // v0.336 (bajo 66): épocas viejas fuera (sesión máx. 24 h).
  for (const [key, at] of Object.entries(db.sessionEpochs || {})) {
    if (Number(at) + SESSION_MAX_TTL_MS <= nowMs)
      delete db.sessionEpochs[key];
  }
  const today = utcDayKey(nowMs);
  for (const mapName of ["earnedByDay", "earnedNewByDay",
      "earnedUnverifiedByDay",
      "smelteryByDay", "smelteryUnverifiedByDay"]) {
    const map = db.globalCaps && db.globalCaps[mapName];
    if (!map || typeof map !== "object") continue;
    for (const day of Object.keys(map)) {
      if (day < today) delete map[day];
    }
  }
  for (const ledger of Object.values(db.balances || {})) {
    const eco = ledger && ledger.economy;
    if (!eco || typeof eco !== "object") continue;
    if (eco.tradeEscrows && typeof eco.tradeEscrows === "object") {
      for (const [id, rec] of Object.entries(eco.tradeEscrows)) {
        if (!rec || (rec.status !== "escrowed" &&
            nowMs - (rec.releasedAt || rec.at || 0) > 30 * DAY))
          delete eco.tradeEscrows[id];
      }
    }
    if (Array.isArray(eco.tradeConsumeLog))
      eco.tradeConsumeLog = pruneTradeConsumeLog(eco.tradeConsumeLog);
    if (eco.smelteryAcceptedByDay &&
        typeof eco.smelteryAcceptedByDay === "object") {
      for (const day of Object.keys(eco.smelteryAcceptedByDay)) {
        if (day < today) delete eco.smelteryAcceptedByDay[day];
      }
    }
  }
  return true;
}

let mutateQueue = Promise.resolve();
let mutatePending = 0;
const mutatePendingByWallet = new Map();
async function mutateDb(mutator) {
  // v0.460 (run-7 #96): tope global y por wallet; una wallet
  // no bloquea la cola de documento entero para las demás.
  const session = sessionContext.getStore();
  const wallet = session && session.userId ? session.userId : null;
  if (mutatePending >= 200)
    throw new Error("rate_limited: demasiadas mutaciones en curso");
  if (wallet && (mutatePendingByWallet.get(wallet) || 0) >= 4)
    throw new Error("rate_limited: demasiadas mutaciones en curso");
  mutatePending++;
  if (wallet)
    mutatePendingByWallet.set(wallet,
      (mutatePendingByWallet.get(wallet) || 0) + 1);
  const run = mutateQueue.then(() => mutateDbInner(mutator));
  mutateQueue = run.catch(() => undefined);
  try { return await run; } finally {
    mutatePending--;
    if (wallet) {
      const left = (mutatePendingByWallet.get(wallet) || 1) - 1;
      if (left <= 0) mutatePendingByWallet.delete(wallet);
      else mutatePendingByWallet.set(wallet, left);
    }
  }
}
async function mutateDbInner(mutator) {
  for (let attempt = 0; attempt < 20; attempt++) {
    // v0.314: base cacheada si es reciente (CAS protege) y
    // copia nativa; antes cada mutación releía el documento
    // entero de Supabase y lo stringificaba/parseaba 3 veces.
    const usedCache = attempt === 0 && docCache.db &&
      Date.now() - docCache.at < 2_500;
    const read = usedCache
      ? { db: docCache.db, etag: docCache.etag, backend: docCache.backend }
      : await docRead();
    const { etag, backend } = read;
    const before = JSON.stringify(read.db);
    // Copia propia: mutar no contamina la caché de lecturas.
    const db = structuredClone(read.db);
    pruneGoldDb(db);
    // v0.336 (bajo 65): revocación re-comprobada sobre el
    // documento fresco antes de finalizar la mutación.
    const activeSession = sessionContext.getStore();
    if (activeSession && sessionRevoked(db, activeSession))
      throw new Error("session_revoked");
    let result;
    try {
      result = mutator(db);
      // Ronda 21: si la mutación dejó deuda/cola/contadores
      // no finitos, no se escribe (JSON los volvería null y
      // la obligación desaparecería): falla cerrado y el
      // documento guardado queda como estaba.
      assertFiniteNumbers(db);
    } catch (error) {
      // v0.508: decidir sobre la copia cacheada puede
      // rechazar de verdad una compra válida (la intención
      // se creó en otra instancia hace <2,5 s y aquí aún no
      // existe: bad_burn_intent genérico al reclamar/persistir
      // la tx del operador). El CAS solo protege la escritura,
      // no el rechazo. Con base cacheada se reintenta UNA vez
      // con lectura fresca antes de propagar el error.
      if (!usedCache) throw error;
      docCache = { db: null, etag: null, backend: null, at: 0 };
      continue;
    }
    if (result && result.__noWrite) return result.value;
    // v0.460 (run-7 #36): re-chequeo de revocación en el
    // commit final, no solo al empezar la mutación.
    if (activeSession && sessionRevoked(db, activeSession))
      throw new Error("session_revoked");
    // Solo se escribe si cambió de verdad (v0.243).
    if (JSON.stringify(db) === before) return result;
    if (await storeWrite(db, etag, backend)) return result;
    docCache = { db: null, etag: null, backend: null, at: 0 };
    await new Promise((r) =>
      setTimeout(r, 40 + Math.random() * 160 * (attempt + 1)),
    );
  }
  throw new Error("doc_conflict: reintenta la acción");
}

// ------------------------------------------------------------------
// Acciones
// ------------------------------------------------------------------

function publicPurchase(p) {
  // Compatibilidad: compras v0.122 guardaron usdc (sin eth);
  // se devuelven marcadas legacy para el historial «antiguo».
  const eth = Number(p.eth) || 0;
  const usdc = Number(p.usdc) || 0;
  return {
    txHash: p.txHash,
    packageId: p.packageId,
    gold: p.gold,
    eth,
    usdc,
    currency: p.currency || (eth > 0 ? "ETH" : "USDC"),
    legacy: eth <= 0 && usdc > 0 &&
      !/^bank-usdc:/.test(String(p.packageId || "")),
    verifiedAt: p.verifiedAt,
    applied: p.applied === true,
  };
}

function userPurchases(db, userId) {
  return Object.values(db.purchases)
    .filter((p) => p && p.userId === userId)
    .sort((a, b) => b.verifiedAt - a.verifiedAt)
    .map(publicPurchase);
}

// ------------------------------------------------------------------
// Intención de quema (v0.206): el servidor emite la intención
// ANTES de firmar, con descriptor de entrega validado por
// lista blanca. La quema en cadena se verifica contra la
// intención (wallet, tipo e importe exactos); si el juego se
// cierra tras quemar y antes de entregar, la intención queda
// reclamable y el cliente entrega una sola vez al volver.
// El flag `immediate` declarado por el cliente ya no manda:
// una quema sin intención solo salda cola pendiente vieja.
// ------------------------------------------------------------------

const BURN_INTENT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
// v0.316: una intención "issued" sin firmar solo reserva
// saldo del Banco (y bloquea duplicados/límite) durante
// 30 min: confirmar y firmar lleva minutos, y la cadena ya
// exige saldo al firmar spendGold. Antes reservaba 7 días:
// intenciones abandonadas en la ventana de confirmación
// (o ya quemadas, cuyo importe ya salió del Banco) hacían
// que acelerar por 10 saliera «sin oro suficiente» con
// 15,47 en el Banco. La intención sigue viva para
// recuperación; solo deja de reservar/bloquear.
const BURN_INTENT_RESERVE_MS = 30 * 60 * 1000;
// v0.326 (medio 41): intención sin pagar vive 24 h, no 7
// días; las quemadas conservan su ventana de recuperación.
const BURN_INTENT_ISSUED_TTL_MS = 24 * 60 * 60 * 1000;
function burnIntentReserving(intent, nowMs) {
  return intent && (intent.status === "burned" ||
    intent.status === "no_burn_required" ||
    (intent.status === "issued" &&
      nowMs - (intent.createdAt || 0) <= BURN_INTENT_RESERVE_MS));
}
const BURN_KINDS = new Set(["burnItem", "burnUpgrade"]);
/** Kind que corresponde a un descriptor (v0.301): construir/
 *  mejorar quema como burnUpgrade (categoría 1 en cadena);
 *  todo lo demás (ítem, comercio, premium) como burnItem
 *  (categorías 0/2). El cliente ya no puede declarar un kind
 *  distinto del descriptor: esa quema pagaba la intención Y
 *  saldaba la cola pendiente del otro tipo (auditoría run-4). */
function burnKindForDescriptor(descriptor) {
  return descriptor &&
    (descriptor.type === "build" || descriptor.type === "upgrade" ||
      descriptor.type === "floorBreak")
    ? "burnUpgrade" : "burnItem";
}

const ROOM_TYPES = new Set([
  "cocina", "destileria", "generador", "granja", "forja", "taller",
  "dormitorio", "entrenamiento", "biblioteca", "enfermeria", "radio",
  "almacen", "mina", "estar", "torre", "armeria", "invernadero",
  "laboratorio", "tesoreria", "guarderia", "templo", "prision",
  "cerveceria", "fundicion", "clanes", "expedicion", "mercado",
  "hospital", "mayordomo",
]);
const TRADEABLE_ITEMS = new Set([
  "hacha_hierro", "amuleto_chaman", "botas_rapidas", "collar_jefe",
  "colmillo_suerte", "guantes_obrero", "escudo_hueso", "tambor_guerra",
  "hacha_guerra", "cetro_arcano", "botas_viento", "manto_jefe",
  "hacha_tosca", "amuleto_hueso", "botas_cuero", "collar_dientes",
  "colmillo_roto", "guantes_remendados", "hacha_reforzada",
  "cetro_cristal", "botas_sombra", "manto_piel",
  "hacha_ancestral", "cetro_vacio", "botas_tormenta", "corona_jefe",
  "guantes_titan", "colmillo_dragon",
  "hacha_montana", "cetro_estrella", "botas_vacio", "manto_rey",
  "pocion_salud", "pocion_mayor", "festin_tribu", "kit_reparacion",
  "antena_imant", "caja_comida", "caja_agua",
  // Pociones del laboratorio (v0.289): se venden en comercio
  // igual que el resto de consumibles de la mochila.
  "pocion_vigor", "pocion_alegria", "pocion_produccion",
  "elixir_guardia",
]);
// Celdas 0-215 (v0.371): rejilla de 216 desde v0.349; el
// tope viejo (<210) rechazaba construir/mejorar/acelerar en
// las celdas 210-215.
function sanitizeBurnDescriptor(raw) {
  if (!raw || typeof raw !== "object") return null;
  // Ronda 21: enteros del descriptor finitos y acotados;
  // los rangos de cada tipo siguen rechazando fuera de sitio.
  const cell = Number.isFinite(Number(raw.cell))
    ? Math.floor(Number(raw.cell)) : -1;
  const orcId = Number.isFinite(Number(raw.orcId)) &&
      Number(raw.orcId) <= BODY_AMOUNT_MAX
    ? Math.floor(Number(raw.orcId)) : -1;
  switch (raw.type) {
    case "build":
      return Number.isInteger(cell) && cell >= 0 && cell < 216 &&
        ROOM_TYPES.has(String(raw.roomType || ""))
        ? { type: "build", cell, roomType: String(raw.roomType) }
        : null;
    case "upgrade": {
      const level = bodyInt(raw.level);
      return Number.isInteger(cell) && cell >= 0 && cell < 216 &&
        ROOM_TYPES.has(String(raw.roomType || "")) &&
        level >= 1 && level <= 4
        ? { type: "upgrade", cell, roomType: String(raw.roomType), level }
        : null;
    }
    case "floorBreak": {
      // Romper piso desde el 5 (índice 4) cuesta oro (v0.384):
      // 10 oro y +5 por piso, espejo de engine.ts.
      const floor = bodyInt(raw.floor);
      const orcIds = Array.isArray(raw.orcIds)
        ? raw.orcIds.map((id) => Number.isFinite(Number(id)) &&
              Number(id) <= BODY_AMOUNT_MAX
              ? Math.floor(Number(id)) : -1)
            .filter((id) => Number.isInteger(id) && id >= 0).slice(0, 4)
        : [];
      return Number.isInteger(floor) && floor >= 4 && floor < 24
        ? { type: "floorBreak", floor, orcIds } : null;
    }
    case "rerollCandidates":
      return { type: "rerollCandidates" };
    case "templeBlessing":
      return { type: "templeBlessing" };
    case "renamePlayer": {
      const name = String(raw.name || "").trim().slice(0, 24);
      return name ? { type: "renamePlayer", name } : null;
    }
    case "accelerateDig": {
      const remaining = Number(raw.remaining);
      return Number.isInteger(cell) && cell >= 0 && cell < 216
        ? { type: "accelerateDig", cell,
            ...(Number.isFinite(remaining) && remaining >= 0 &&
                remaining <= 1 ? { remaining } : {}) }
        : null;
    }
    case "reviveGold":
      return Number.isInteger(orcId) && orcId >= 0
        ? { type: "reviveGold", orcId } : null;
    case "finishTrain":
      return Number.isInteger(orcId) && orcId >= 0
        ? { type: "finishTrain", orcId } : null;
    case "buyItem": {
      const qty = bodyInt(raw.qty);
      const orcs = bodyInt(raw.orcs);
      return /^[a-z0-9_]{3,40}$/.test(String(raw.itemId || "")) &&
        qty >= 1 && qty <= 5
        ? { type: "buyItem", itemId: String(raw.itemId), qty,
            ...(Number.isInteger(orcs) && orcs >= 1 && orcs <= 512
              ? { orcs } : {}) }
        : null;
    }
    case "rerollMissions":
      return raw.period === "daily" || raw.period === "weekly"
        ? { type: "rerollMissions", period: raw.period } : null;
    case "trade": {
      const price = Math.round(bodyAmount(raw.priceGold));
      const seller = lower(raw.seller || "");
      const listingId = String(raw.listingId || "");
      return /^lst_[0-9a-f]{16}$/.test(listingId) &&
        /^0x[0-9a-f]{40}$/.test(seller) &&
        TRADEABLE_ITEMS.has(String(raw.itemId || "")) &&
        price >= 1 && price <= 240
        ? { type: "trade", listingId, seller,
            itemId: String(raw.itemId), priceGold: price }
        : null;
    }
    default:
      return null;
  }
}

/** ID exacto de lo comprado/mejorado (v0.483, orden del
 *  usuario): cada ítem y cada mejora guardan su ID en BD
 *  para saber qué fue realmente lo comprado o vendido. */
function subjectIdForDescriptor(descriptor) {
  if (!descriptor) return "service:unknown";
  switch (descriptor.type) {
    case "buyItem": return `item:${descriptor.itemId}`;
    case "trade": return `item:${descriptor.itemId}`;
    case "upgrade":
      return `upgrade:${descriptor.roomType}:${descriptor.level}-${descriptor.level + 1}`;
    case "build": return `build:${descriptor.roomType}`;
    case "floorBreak": return `floor_break:${descriptor.floor + 1}`;
    case "accelerateDig": return `accelerate_dig:${descriptor.cell}`;
    case "rerollMissions": return `service:reroll_missions:${descriptor.period}`;
    case "reviveGold": return `service:revive:${descriptor.orcId}`;
    case "finishTrain": return `service:finish_train:${descriptor.orcId}`;
    default: return `service:${descriptor.type}`;
  }
}

// IDs únicos de equipo (v0.620): BWAE82d71q = B (Beta) +
// WAE (War Axe Epic, tipo fijo + rareza) + 6 aleatorios
// únicos comprobados en servidor. Solo equipo; pociones y
// consumibles apilables sin ID. Registro en db.itemPieces
// del documento gold: { id, itemId, owner, status, source,
// at, updatedAt }. ID interno/historial, no va en paneles.
// Espejo de ITEM_PIECE_CODE en engine.ts/social.js/save.js.
const ITEM_PIECE_CODE = {
  hacha_tosca: "CAC", amuleto_hueso: "BAC", botas_cuero: "LBC",
  collar_dientes: "TNC", colmillo_roto: "BFC",
  guantes_remendados: "PGC", hacha_hierro: "IAU",
  amuleto_chaman: "SAU", botas_rapidas: "SBU", collar_jefe: "CNU",
  colmillo_suerte: "LFU", guantes_obrero: "WGU",
  escudo_hueso: "BSR", tambor_guerra: "WDR",
  hacha_reforzada: "RAR", cetro_cristal: "CSR",
  botas_sombra: "DBR", manto_piel: "FMR", hacha_guerra: "WAE",
  cetro_arcano: "ASE", botas_viento: "WBE", manto_jefe: "CME",
  hacha_ancestral: "AAL", cetro_vacio: "VSL",
  botas_tormenta: "TBL", corona_jefe: "CCL", guantes_titan: "TGL",
  colmillo_dragon: "DFL", hacha_montana: "MAM",
  cetro_estrella: "SSM", botas_vacio: "VBM", manto_rey: "KMM",
};
const PIECE_ID_RE = /^B[A-Z]{3}[0-9a-z]{6}$/;
function isValidItemPieceId(id, itemId) {
  return typeof id === "string" && PIECE_ID_RE.test(id) &&
    !!ITEM_PIECE_CODE[itemId] &&
    id.slice(1, 4) === ITEM_PIECE_CODE[itemId];
}
function pieceRegistry(db) {
  db.itemPieces = db.itemPieces && typeof db.itemPieces === "object"
    ? db.itemPieces : {};
  return db.itemPieces;
}
function mintItemPiece(db, itemId, owner, source, nowMs) {
  const registry = pieceRegistry(db);
  const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
  for (let attempt = 0; attempt < 200; attempt++) {
    let suffix = "";
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) suffix += alphabet[bytes[i] % 36];
    const id = `B${ITEM_PIECE_CODE[itemId]}${suffix}`;
    if (registry[id]) continue;
    registry[id] = { id, itemId, owner, status: "owned",
      source, at: nowMs, updatedAt: nowMs };
    return id;
  }
  throw new Error("piece_id_collision");
}
/** Registra la pieza exacta propuesta por el cliente
 *  (migración/sync) si el ID es válido y está libre o ya es
 *  de esta wallet; si es de otra, acuña uno nuevo y lo
 *  devuelve para que el cliente lo adopte (nunca se rechaza
 *  una partida real que migra por una colisión). */
function registerItemPiece(db, pieceId, itemId, owner, source, nowMs) {
  if (!isValidItemPieceId(pieceId, itemId))
    return mintItemPiece(db, itemId, owner, source, nowMs);
  const registry = pieceRegistry(db);
  const existing = registry[pieceId];
  if (existing) {
    // v0.657: sin resurrección. Una pieza sold/consumed/
    // void propuesta se trata como desconocida: se acuña
    // un ID nuevo, nunca se reactiva el viejo.
    if (existing.owner === owner && existing.itemId === itemId &&
        (existing.status === "owned" ||
          existing.status === "escrowed"))
      return pieceId;
    return mintItemPiece(db, itemId, owner, source, nowMs);
  }
  registry[pieceId] = { id: pieceId, itemId, owner,
    status: "owned", source, at: nowMs, updatedAt: nowMs };
  return pieceId;
}

// IDs únicos a todo (v0.621): misiones, salas y orcos con
// el mismo formato B + código de tipo + 6 aleatorios
// únicos comprobados en servidor (db.entityIds del
// documento gold), sin nivel ni estadísticas en el ID.
// Solo se registra lo que consta en la partida servidor
// guardada (no se puede inundar el registro con IDs
// inventados); si colisiona con otra wallet/tipo se acuña
// otro y se devuelve en entityIdMap para que el cliente
// lo adopte, sin rechazar la partida que migra.
// Espejo de engine.ts/save.js. Interno, no paneles.
const MISSION_ID_CODE = {
  comida: "FOD", agua: "WTR", energia: "ENR",
  minerales: "MIN", oro_prod: "GLD", oro_ganado: "GLG",
  vendido: "SLD", enemigos: "ENM", elite: "ELT",
  jefe: "BOS", entrenar: "TRN", reclutar: "REC",
  construir: "BLD", mejorar: "UPG", equipar: "EQP",
  curar: "HEA",
};
const ROOM_ID_CODE = {
  cocina: "KIT", destileria: "DST", generador: "GEN",
  granja: "FRM", forja: "FOR", taller: "WRK",
  dormitorio: "DOR", entrenamiento: "GYM",
  biblioteca: "LIB", enfermeria: "INF", hospital: "HSP",
  radio: "RAD", almacen: "STO", mina: "MNE",
  fundicion: "FND", estar: "LIV", torre: "WTC",
  armeria: "ARM", invernadero: "GRH", laboratorio: "LAB",
  tesoreria: "TRY", guarderia: "NUR", templo: "TEM",
  prision: "PRS", cerveceria: "TAV", clanes: "CLN",
  expedicion: "EXP", mercado: "MKT", mayordomo: "BUT",
};
const ORC_ID_CODE = "ORC";
function entityIdCode(kind, type) {
  if (kind === "mission") return MISSION_ID_CODE[type] || null;
  if (kind === "room") return ROOM_ID_CODE[type] || null;
  if (kind === "orc") return ORC_ID_CODE;
  return null;
}
function isValidEntityId(id, code) {
  return typeof id === "string" && PIECE_ID_RE.test(id) &&
    !!code && id.slice(1, 4) === code;
}
function entityRegistry(db) {
  db.entityIds = db.entityIds && typeof db.entityIds === "object"
    ? db.entityIds : {};
  return db.entityIds;
}
function mintEntityId(db, code, owner, kind, type, nowMs) {
  const registry = entityRegistry(db);
  const pieces = db.itemPieces && typeof db.itemPieces === "object"
    ? db.itemPieces : {};
  const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
  for (let attempt = 0; attempt < 200; attempt++) {
    let suffix = "";
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) suffix += alphabet[bytes[i] % 36];
    const id = `B${code}${suffix}`;
    if (registry[id] || pieces[id]) continue;
    registry[id] = { id, kind, type, owner,
      at: nowMs, updatedAt: nowMs };
    return id;
  }
  throw new Error("entity_id_collision");
}
function registerEntityIdsDb(db, owner, proposed, serverSave,
    nowMs = Date.now()) {
  const registry = entityRegistry(db);
  const present = new Set();
  const save = serverSave && typeof serverSave === "object"
    ? serverSave : {};
  for (const period of ["daily", "weekly"])
    for (const entry of (Array.isArray(save.missions?.[period])
        ? save.missions[period] : []))
      if (entry && typeof entry.id === "string")
        present.add(`mission:${entry.type}:${entry.id}`);
  for (const cell of (Array.isArray(save.cells) ? save.cells : []))
    if (cell && typeof cell.uid === "string")
      present.add(`room:${cell.type}:${cell.uid}`);
  for (const orc of (Array.isArray(save.orcs) ? save.orcs : []))
    if (orc && typeof orc.uid === "string")
      present.add(`orc:orc:${orc.uid}`);
  const entityIdMap = {};
  let registered = 0;
  const list = Array.isArray(proposed) ? proposed.slice(0, 512) : [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const kind = item.kind;
    const type = kind === "orc" ? "orc" : item.type;
    const code = entityIdCode(kind, type);
    if (!code || !isValidEntityId(item.id, code)) continue;
    if (!present.has(`${kind}:${type}:${item.id}`)) continue;
    const existing = registry[item.id];
    if (existing) {
      if (existing.owner === owner &&
          existing.kind === kind && existing.type === type) {
        registered++;
        continue;
      }
      const minted = mintEntityId(
        db, code, owner, kind, type, nowMs);
      entityIdMap[item.id] = minted;
      registered++;
      continue;
    }
    registry[item.id] = { id: item.id, kind, type, owner,
      at: nowMs, updatedAt: nowMs };
    registered++;
  }
  return { registered, entityIdMap };
}

const PURCHASE_LEDGER_MAX = 5000;
function appendPurchaseLedger(db, entry) {
  if (!Array.isArray(db.purchaseLedger)) db.purchaseLedger = [];
  if (db.purchaseLedger.some((e) => e && e.id === entry.id)) return;
  db.purchaseLedger.push(entry);
  if (db.purchaseLedger.length > PURCHASE_LEDGER_MAX)
    db.purchaseLedger = db.purchaseLedger.slice(-PURCHASE_LEDGER_MAX);
}
function ledgerEntryForIntent(intent, status, nowMs) {
  const d = intent.descriptor || {};
  return {
    id: intent.id,
    wallet: intent.userId,
    subjectId: intent.subjectId || subjectIdForDescriptor(d),
    itemId: d.itemId || null,
    qty: d.qty || 1,
    descriptor: d,
    amount: intent.amount,
    onChainAmount: intent.onChainAmount || 0,
    deferredBurn: Math.max(0, Number(intent.deferredBurn) || 0),
    kind: intent.kind,
    status,
    pieceIds: Array.isArray(intent.pieceIds) ? intent.pieceIds : [],
    oneClick: intent.oneClick === true,
    txHash: intent.txHash || null,
    at: nowMs,
  };
}
function publicPurchaseLedger(db, userId) {
  return (Array.isArray(db.purchaseLedger) ? db.purchaseLedger : [])
    .filter((e) => e && (e.wallet === userId || e.seller === userId))
    .slice(-200)
    .map((e) => ({
      id: e.id, subjectId: e.subjectId, itemId: e.itemId || null,
      qty: e.qty || 1, amount: e.amount,
      onChainAmount: e.onChainAmount || 0,
      deferredBurn: e.deferredBurn || 0, kind: e.kind || "",
      status: e.status || "",
      pieceIds: Array.isArray(e.pieceIds) ? e.pieceIds : [],
      oneClick: e.oneClick === true,
      txHash: e.txHash || null, at: e.at || 0,
    }));
}
/** 1 solo clic (v0.483): autorización revocable guardada en
 *  BD por wallet; el operador confirma el gasto sin firma
 *  del jugador y el oro queda reservado en el Banco como
 *  quema pendiente liquidable con una firma. */
function oneClickAuth(db, userId) {
  const raw = db.oneClick && typeof db.oneClick === "object"
    ? db.oneClick[userId] : null;
  return raw && raw.enabled === true ? raw : null;
}
/** Ronda 9 (bajo): lease CAS para operatorBurnIntent. Solo
 *  quien encuentra operatorRawTx vacío y sin lease vivo
 *  prepara/firma; el resto ve la tx ya persistida o
 *  mint_pending. Revalida 1-clic y caducidad sobre el
 *  documento fresco de la mutación, no sobre la lectura. */
function claimOperatorBurnLeaseDb(db, userId, intentId, token, nowMs,
    opts = {}) {
  const intent = ownBurnIntent(db, userId, intentId);
  if (!intent) return { claimed: false, reason: "bad_burn_intent" };
  if (intent.status === "burned" && intent.txHash)
    return { claimed: false, reason: "burned",
      txHash: intent.txHash, intent: publicBurnIntent(intent) };
  if (intent.status !== "issued" || intent.oneClick !== true ||
      !(intent.onChainAmount > 0))
    return { claimed: false, reason: "one_click_not_eligible" };
  if (!oneClickAuth(db, userId))
    return { claimed: false, reason: "one_click_disabled" };
  if (intent.expiresAt && nowMs > intent.expiresAt)
    return { claimed: false, reason: "burn_intent_expired" };
  // Ronda 16 (medio) + ronda 17 (medio): revalidar
  // deuda/cola/devengado contra el Banco antes de firmar
  // el pago Y antes de reemitir una tx ya firmada
  // (existing). Antes existing saltaba la revalidación:
  // firmar, vender el saldo (sellGold no conoce la
  // reserva) y reemitir pagaba abandonando la deuda. La
  // tx firmada queda persistida y se emite cuando el
  // saldo vuelva a respaldar todo; solo si ya minó
  // (opts.txAlreadyMined, el oro ya salió) se finaliza
  // sin revalidar el importe ya pagado.
  if (opts && "bankBalance" in opts &&
      opts.txAlreadyMined !== true) {
    // Ronda 18: saldo explícito no numérico = lectura
    // fresca fallida; el lease no salta el assert.
    try {
      assertIntentBankCoverageDb(
        db, userId, intent, opts.bankBalance, nowMs, opts);
      if (typeof opts.bankBalance !== "number")
        throw new Error("bank_balance_unreadable");
    } catch {
      return { claimed: false, reason: "burn_intent_uncovered" };
    }
  } else {
    persistAccruedConsumptionDb(
      db, userId, opts && opts.serverSave || null, nowMs);
  }
  if (intent.operatorRawTx && intent.txHash)
    return { claimed: false, reason: "existing",
      prepared: { txHash: intent.txHash,
        rawTx: intent.operatorRawTx,
        nonce: intent.operatorNonce } };
  if (intent.operatorClaimToken &&
      intent.operatorClaimToken !== token &&
      (intent.operatorClaimUntil || 0) > nowMs)
    return { claimed: false, reason: "in_flight" };
  intent.operatorClaimToken = token;
  intent.operatorClaimUntil = nowMs + 120_000;
  return { claimed: true, intent: publicBurnIntent(intent) };
}
/** Ronda 9: persiste la tx firmada solo si operatorRawTx
 *  sigue vacío y el lease es del que firma (CAS). Si otro
 *  ganó, devuelve su tx y el perdedor no emite la suya.
 *  Revalida 1-clic/caducidad antes de escribir. */
function persistOperatorBurnTxDb(
  db, userId, intentId, token, prepared, nowMs, opts = {},
) {
  const intent = ownBurnIntent(db, userId, intentId);
  if (!intent) return { persisted: false, reason: "bad_burn_intent" };
  if (intent.status !== "issued" || intent.oneClick !== true ||
      !(intent.onChainAmount > 0))
    return { persisted: false, reason: "one_click_not_eligible" };
  if (!oneClickAuth(db, userId))
    return { persisted: false, reason: "one_click_disabled" };
  if (intent.expiresAt && nowMs > intent.expiresAt)
    return { persisted: false, reason: "burn_intent_expired" };
  // Ronda 16 (medio) + ronda 17 (medio): revalidar
  // deuda/cola/devengado al persistir la tx firmada con
  // el saldo re-leído justo antes (opts.bankBalance del
  // handler tras preparar), también si ya había una tx
  // firmada (existing): devolverla para emitirla sin
  // revalidar era el mismo agujero que en el lease.
  if (opts && "bankBalance" in opts &&
      opts.txAlreadyMined !== true) {
    try {
      assertIntentBankCoverageDb(
        db, userId, intent, opts.bankBalance, nowMs, opts);
      if (typeof opts.bankBalance !== "number")
        throw new Error("bank_balance_unreadable");
    } catch {
      return { persisted: false, reason: "burn_intent_uncovered" };
    }
  } else {
    persistAccruedConsumptionDb(
      db, userId, opts && opts.serverSave || null, nowMs);
  }
  if (intent.operatorRawTx && intent.txHash)
    return { persisted: false, reason: "existing",
      prepared: { txHash: intent.txHash,
        rawTx: intent.operatorRawTx,
        nonce: intent.operatorNonce } };
  if (intent.operatorClaimToken !== token ||
      (intent.operatorClaimUntil || 0) <= nowMs)
    return { persisted: false, reason: "in_flight" };
  intent.operatorRawTx = prepared.rawTx;
  intent.operatorNonce = prepared.nonce;
  intent.txHash = prepared.txHash;
  intent.operatorClaimUntil = nowMs + 120_000;
  return { persisted: true };
}
/** Ronda 9: limpiar una rawTx varada (nonce consumido por
 *  otra tx y esta ausente en cadena) solo con lease propio
 *  y si sigue siendo la misma rawTx; revalida 1-clic y
 *  caducidad. Sin esto, repreparar pisaba la tx de otro. */
function clearStrandedOperatorBurnTxDb(
  db, userId, intentId, token, strandedRawTx, nowMs,
) {
  const intent = ownBurnIntent(db, userId, intentId);
  if (!intent) return { cleared: false, reason: "bad_burn_intent" };
  if (intent.operatorRawTx !== strandedRawTx)
    return { cleared: false, reason: "existing",
      prepared: intent.operatorRawTx && intent.txHash
        ? { txHash: intent.txHash, rawTx: intent.operatorRawTx,
            nonce: intent.operatorNonce } : null };
  if (intent.status !== "issued" || intent.oneClick !== true ||
      !(intent.onChainAmount > 0))
    return { cleared: false, reason: "one_click_not_eligible" };
  if (!oneClickAuth(db, userId))
    return { cleared: false, reason: "one_click_disabled" };
  if (intent.expiresAt && nowMs > intent.expiresAt)
    return { cleared: false, reason: "burn_intent_expired" };
  if (intent.operatorClaimToken &&
      intent.operatorClaimToken !== token &&
      (intent.operatorClaimUntil || 0) > nowMs)
    return { cleared: false, reason: "in_flight" };
  delete intent.operatorRawTx;
  delete intent.operatorNonce;
  intent.txHash = null;
  intent.operatorClaimToken = token;
  intent.operatorClaimUntil = nowMs + 120_000;
  return { cleared: true };
}
/** Ronda 19 (medio): finaliza el pago 1 clic del operator
 *  UNA vez y registra su tx como los demás vuelos
 *  (economyTxs + burnedOnChain). Antes solo marcaba
 *  burned+txHash: verificar esa tx sin intentId la
 *  trataba como débito diferido (refId de la intención
 *  no-issued con deferredRemaining>0) y borraba deuda
 *  legacy sin pagarla (precio 100, operator pagó 40,
 *  diferido 60: verificar la tx de 40 dejaba deuda y
 *  pendingBurn en 20). Con el registro, verifyEconomyTx
 *  la devuelve alreadyCredited; las tx operator ya
 *  existentes sin registro las excluye verify por
 *  txHash/refId. Si la tx se verificó huérfana en la
 *  ventana entre emitir y finalizar y limpió cola, se
 *  repone lo limpio y se enlaza (ronda 10): el pago de
 *  la intención nunca salda también la cola. */
function finalizeOperatorBurnDb(db, userId, intentId, txHash, nowMs) {
  const intent = ownBurnIntent(db, userId, intentId);
  if (!intent) throw new Error("bad_burn_intent");
  if (intent.status === "issued") {
    intent.status = "burned";
    intent.burnedAt = nowMs;
    intent.txHash = txHash;
    intent.operatorConfirmedAt = nowMs;
    delete intent.operatorRawTx;
    delete intent.operatorClaimToken;
    delete intent.operatorClaimUntil;
    // Ronda 16: el último saldo conocido baja con el
    // pago, para que la revalidación del claim sin
    // lectura fresca no use el saldo previo al pago.
    const ledger = db.balances[userId];
    const eco = ledger ? ensureEconomy(ledger) : null;
    if (eco && typeof eco.lastBankBalance === "number")
      eco.lastBankBalance = round2(Math.max(
        0, eco.lastBankBalance - (intent.onChainAmount || 0)));
    db.economyTxs = db.economyTxs &&
        typeof db.economyTxs === "object" ? db.economyTxs : {};
    const hash = lower(txHash || "");
    const prior = hash ? db.economyTxs[hash] : null;
    if (hash && !prior) {
      const kind = burnKindForDescriptor(intent.descriptor);
      const amount = round2(Math.max(
        0, Number(intent.onChainAmount) || 0));
      if (eco)
        eco.burnedOnChain = round2(
          (eco.burnedOnChain || 0) + amount);
      db.economyTxs[hash] = {
        userId, kind, amount, at: nowMs, intentId: intent.id,
        queueCleared: 0,
        events: [{ kind, amount }],
      };
    } else if (prior && !prior.intentId) {
      // Verificada huérfana en vuelo: ya contó
      // burnedOnChain y pudo limpiar cola; se repone lo
      // limpio (sin queueCleared registrado, el importe
      // entero: fail-closed, como el enlace de ronda 10)
      // y queda enlazada a su intención.
      const queueCleared = typeof prior.queueCleared === "number"
        ? prior.queueCleared
        : round2(Math.max(0, Number(intent.onChainAmount) || 0));
      if (queueCleared > 0.001 && eco) {
        const queueKey = burnKindForDescriptor(intent.descriptor) ===
            "burnUpgrade"
          ? "pendingBurnUpgrade" : "pendingBurnItem";
        eco[queueKey] = round2(
          (eco[queueKey] || 0) + queueCleared);
        prior.queueRestored = queueCleared;
      }
      prior.intentId = intent.id;
    }
  }
  return { txHash: intent.txHash,
    intent: publicBurnIntent(intent) };
}
/** Autorización onchain restante del jugador (oro): en
 *  BankV8 vive EN su wallet de contrato (sin wallet creada
 *  es 0; caduca a 30 días); en BankV7/BankV6 vivía en el
 *  Banco. Null sin Banco con operador o sin lectura. */
async function fetchSpendAllowanceOnChain(userId, deps = {}) {
  if (!operatorBankActive()) return null;
  if (bankV8Active()) {
    try {
      const walletHex = await rpc("eth_call", [{
        to: GOLD_CONFIG.bankV8Address,
        data: selectorOf("playerWallet(address)") +
          bankAddressWord(userId),
      }, "latest"], deps);
      const wallet = "0x" + String(walletHex || "")
        .replace(/^0x/, "").slice(-40);
      if (!/^0x[0-9a-fA-F]{40}$/.test(wallet) ||
          /^0x0{40}$/.test(wallet)) return 0;
      const code = await rpc("eth_getCode", [wallet, "latest"], deps)
        .catch(() => "0x");
      if (!code || code === "0x") return 0;
      const [allowanceHex, expiresHex] = await Promise.all([
        rpc("eth_call", [{
          to: wallet, data: selectorOf("spendAllowance()"),
        }, "latest"], deps),
        rpc("eth_call", [{
          to: wallet,
          data: selectorOf("spendAllowanceExpiresAt()"),
        }, "latest"], deps),
      ]);
      const expiresAt = Number(BigInt(expiresHex || "0x0"));
      if (expiresAt > 0 && expiresAt * 1000 < Date.now()) return 0;
      return Number(BigInt(allowanceHex || "0x0")) / 1e18;
    } catch { return null; }
  }
  const call = {
    to: operatorBankAddress(),
    data: selectorOf("spendAllowance(address)") +
      bankAddressWord(userId),
  };
  try {
    const hex = await rpc("eth_call", [call, "latest"], deps);
    return Number(BigInt(hex || "0x0")) / 1e18;
  } catch { /* sigue el respaldo por endpoint */ }
  // v0.507: si el quórum de 2 endpoints falla (uno agota su
  // plan gratuito, otro tarda), la lectura devolvía null y
  // la compra repetida nacía sin 1 solo clic y pedía firma
  // de wallet (captura: «Firmas spendGold…» con el 1 clic
  // ON). Esta lectura no acredita valor —el contrato impone
  // la autorización en spendGoldFor— así que basta un
  // endpoint que responda.
  const urls = Array.isArray(deps.rpcUrls) && deps.rpcUrls.length
    ? deps.rpcUrls : GOLD_CONFIG.rpcUrls;
  for (const url of urls) {
    try {
      const hex = await rpc("eth_call", [call, "latest"],
        { ...deps, rpcUrls: [url], rpcSingle: true,
          rpcTimeoutMs: deps.rpcTimeoutMs ?? 5000 });
      return Number(BigInt(hex || "0x0")) / 1e18;
    } catch { /* siguiente endpoint */ }
  }
  return null;
}

async function oneClickState(db, userId, deps = {}) {
  const status = await operatorStatus(deps);
  const allowance = await fetchSpendAllowanceOnChain(userId, deps);
  return {
    enabled: Boolean(oneClickAuth(db, userId)) && operatorBankActive(),
    // bankV6Active = Banco con operador activo (compat con
    // clientes anteriores); bankV7Active distingue el nuevo.
    bankV6Active: operatorBankActive(),
    bankV7Active: bankV7Active(),
    bankV8Active: bankV8Active(),
    spendDailyCapGold: spendDailyCapGold(),
    oneClickCapOptions: ONE_CLICK_CAP_OPTIONS,
    bankV6MinterPending: bankV6MinterPending(),
    allowance,
    ...status,
  };
}

async function operatorStatus(deps = {}) {
  const priv = operatorPrivateKey(deps);
  const operator = priv
    ? addressFromPrivateKey(priv)
    : GOLD_CONFIG.bankOperatorWallet;
  let operatorGasEth = null;
  try {
    const hex = await rpc("eth_getBalance", [operator, "latest"], deps);
    operatorGasEth = Number(BigInt(hex || "0x0")) / 1e18;
  } catch { operatorGasEth = null; }
  return {
    operator,
    operatorGasEth,
    ready: Boolean(priv) && operatorGasEth !== null && operatorGasEth > 0.001,
  };
}

function publicBurnIntent(intent) {
  if (!intent) return null;
  return {
    id: intent.id,
    kind: intent.kind,
    amount: intent.amount,
    onChainAmount: intent.onChainAmount,
    descriptor: intent.descriptor,
    status: intent.status,
    createdAt: intent.createdAt,
    expiresAt: intent.expiresAt,
    txHash: intent.txHash || null,
    deferredBurn: Math.max(0, Number(intent.deferredBurn) || 0),
    // Ronda 12 (alto): el cliente necesita saber cuánto
    // diferido falta debitar antes de entregar (y cuánto ya
    // se debitó) para pedir la autorización 1 clic exacta.
    deferredPrepaid: round2(Math.max(
      0, Number(intent.deferredPrepaid) || 0)),
    deferredUnpaid: deferredUnpaidOf(intent),
    deferredRemaining: deferredRemainingOf(intent),
    subjectId: intent.subjectId || subjectIdForDescriptor(intent.descriptor),
    pieceIds: Array.isArray(intent.pieceIds) ? intent.pieceIds : [],
    oneClick: intent.oneClick === true,
    burnedAt: intent.burnedAt || null,
    claimedAt: intent.claimedAt || null,
  };
}

// Precios del servidor (v0.220): espejo de engine.ts. El
// importe declarado por el cliente debe ser el precio exacto
// (o caer en el rango servidor de los precios variables);
// declarar 0,01 por un ítem de 35 ya no entrega nada.
const ROOM_LEVEL5_GOLD = {
  cocina: 10, destileria: 10, generador: 12, granja: 8,
  forja: 17, taller: 15, dormitorio: 9, entrenamiento: 15,
  biblioteca: 15, enfermeria: 16, radio: 20, almacen: 7,
  mina: 25, estar: 11, torre: 14, armeria: 18, invernadero: 13,
  laboratorio: 20, tesoreria: 22, guarderia: 16, templo: 17,
  prision: 15, cerveceria: 14, fundicion: 40,
  clanes: 16, expedicion: 15, mercado: 13, hospital: 26,
  mayordomo: 50,
};
// Salas premium (v0.349): construir y mejorar cuesta hierro
// y oro = ceil(coste/10), igual en cada nivel. Sin esta tabla
// el servidor rechazaba la intención (bad_burn_intent_price)
// y el gasto premium no se registraba (v0.350).
const PREMIUM_ROOM_GOLD = {
  torre: 14, armeria: 18, invernadero: 13, laboratorio: 20,
  tesoreria: 22, guarderia: 16, templo: 17, prision: 15,
  cerveceria: 14, hospital: 26,
};
const FUNDICION_UPGRADE_GOLD = { 1: 10, 2: 15, 3: 25, 4: 40 };
// Mayordomo (v0.470): construir 50 de oro exactos y mejorar
// con tabla propia por nivel (espejo de engine.ts). No va en
// PREMIUM_ROOM_GOLD: sus mejoras no cuestan lo mismo que
// construir.
const MAYORDOMO_BUILD_GOLD = 50;
const MAYORDOMO_UPGRADE_GOLD = { 1: 15, 2: 25, 3: 40, 4: 60 };
// [precio base, precio máximo posible] por ítem (crecientes
// y festín según tribu incluidos).
const SHOP_GOLD_RANGE = {
  // Común/no común/raro NO se venden (v0.268): salen de la
  // armería; sin rango servidor no se puede comprarlos en oro.
  hacha_guerra: [18, 18], cetro_arcano: [18, 18],
  botas_viento: [18, 18], manto_jefe: [18, 18],
  hacha_ancestral: [42, 42], cetro_vacio: [42, 42],
  botas_tormenta: [42, 42], corona_jefe: [42, 42],
  guantes_titan: [42, 42], colmillo_dragon: [42, 42],
  hacha_montana: [95, 95], cetro_estrella: [95, 95],
  botas_vacio: [95, 95], manto_rey: [95, 95],
  pocion_salud: [2, 2], pocion_mayor: [4, 4],
  // Festín (v0.450): 4 + 1 por cada 8 orcos; con 96 orcos
  // son 16 y el rango viejo [5,12] lo rechazaba siempre en
  // tribus grandes. El precio exacto se exige abajo con el
  // descriptor.orcs; el rango solo acota sin ese dato.
  festin_tribu: [5, 68],
  kit_reparacion: [10, 10], antena_imant: [15, 15],
  caja_comida: [3, 3], caja_agua: [3, 3], caja_energia: [3, 3],
  caja_minerales: [4, 4], banquete: [6, 6], barril_agua: [6, 6],
  caja_recursos: [8, 8], caja_sorpresa: [18, 18], cofre_guerra: [35, 35],
  antorchas_eternas: [18, 18], estandarte_clan: [28, 28],
  cristales_luz: [22, 22],
  decoracion_cueva: [40, Math.round(40 * Math.pow(1.45, 7))],
  almacen_reforzado: [60, Math.round(60 * Math.pow(1.7, 4))],
  sala_trofeos: [75, Math.round(75 * Math.pow(1.8, 4))],
  corazon_montana: [180, Math.round(180 * Math.pow(2.2, 2))],
};

/** Rango [min,max] de precio servidor para un descriptor, o
 *  null si el descriptor no tiene precio (no se emite). */
/** Mejoras de precio creciente: [base, crecimiento, máx]
 *  (v0.326, medio 48). El servidor cuenta las compras
 *  reclamadas (eco.shopPurchases) y exige el precio exacto
 *  de la siguiente unidad; antes cualquier precio del rango
 *  valía y siempre se pagaba el mínimo. */
const SHOP_GROWTH_ITEMS = {
  decoracion_cueva: [40, 1.45, 8],
  almacen_reforzado: [60, 1.7, 5],
  sala_trofeos: [75, 1.8, 5],
  corazon_montana: [180, 2.2, 3],
};
function shopGrowthExactTotal(itemId, owned, qty) {
  const meta = SHOP_GROWTH_ITEMS[itemId];
  if (!meta) return null;
  const [base, growth, maxStacks] = meta;
  if (owned + qty > maxStacks) return null;
  let total = 0;
  for (let i = 0; i < qty; i++)
    total += Math.round(base * Math.pow(growth, owned + i));
  return total;
}
function burnDescriptorPriceRange(descriptor) {
  switch (descriptor.type) {
    case "build": {
      if (descriptor.roomType === "mayordomo")
        return [MAYORDOMO_BUILD_GOLD, MAYORDOMO_BUILD_GOLD];
      if (descriptor.roomType === "fundicion") return [30, 30];
      const p = Object.prototype.hasOwnProperty.call(
        PREMIUM_ROOM_GOLD, descriptor.roomType,
      ) ? PREMIUM_ROOM_GOLD[descriptor.roomType] : null;
      return typeof p === "number" && p > 0 ? [p, p] : null;
    }
    case "upgrade": {
      if (descriptor.roomType === "mayordomo") {
        const p = MAYORDOMO_UPGRADE_GOLD[descriptor.level];
        return p ? [p, p] : null;
      }
      if (descriptor.roomType === "fundicion") {
        const p = FUNDICION_UPGRADE_GOLD[descriptor.level];
        return p ? [p, p] : null;
      }
      if (Object.prototype.hasOwnProperty.call(
        PREMIUM_ROOM_GOLD, descriptor.roomType)) {
        const p = PREMIUM_ROOM_GOLD[descriptor.roomType];
        return [p, p];
      }
      if (descriptor.level === 4) {
        const p = Object.prototype.hasOwnProperty.call(
          ROOM_LEVEL5_GOLD, descriptor.roomType,
        ) ? ROOM_LEVEL5_GOLD[descriptor.roomType] : null;
        return typeof p === "number" && Number.isFinite(p) && p > 0
          ? [p, p] : null;
      }
      return null;
    }
    case "floorBreak": {
      const p = 5 + (descriptor.floor - 3) * 5;
      return descriptor.floor >= 4 ? [p, p] : null;
    }
    case "rerollCandidates": return [2, 2];
    case "templeBlessing": return [5, 5];
    case "renamePlayer": return [5, 5];
    case "accelerateDig": return [1, 10];
    case "trade": return [descriptor.priceGold, descriptor.priceGold];
    case "reviveGold": return [3, 3];
    case "finishTrain": return [3, 3];
    case "rerollMissions":
      return descriptor.period === "weekly" ? [5, 5] : [3, 3];
    case "buyItem": {
      // Festín con tamaño de tribu: precio exacto (v0.450).
      if (descriptor.itemId === "festin_tribu" &&
          typeof descriptor.orcs === "number") {
        const exact = (4 + Math.ceil(descriptor.orcs / 8)) *
          descriptor.qty;
        return [exact, exact];
      }
      const range = Object.prototype.hasOwnProperty.call(
        SHOP_GOLD_RANGE, descriptor.itemId,
      ) ? SHOP_GOLD_RANGE[descriptor.itemId] : null;
      return range
        ? [range[0] * descriptor.qty, range[1] * descriptor.qty]
        : null;
    }
    default:
      return null;
  }
}

const BURN_INTENT_MAX_ACTIVE_PER_WALLET = 20;
const BURN_INTENT_MAX_TOTAL = 20000;


/** Reserva de cobertura de intenciones vivas (issued, sin
 *  quema requerida o ya quemadas sin reclamar): ese derecho
 *  NO puede netearse en sync ni acreditarse por flush hasta
 *  reclamar/cancelar la intención (v0.255, doble gasto). */
function reservedBurnCoverage(db, userId, excludeId = null) {
  let total = 0;
  for (const intent of Object.values(db.burnIntents || {})) {
    if (!intent || intent.userId !== userId || intent.id === excludeId)
      continue;
    if (intent.status === "issued" ||
        intent.status === "no_burn_required" ||
        intent.status === "burned")
      // v0.473: el resto diferido lo respalda el saldo del
      // Banco, no el derecho neteable.
      total += Math.max(0, (intent.amount || 0) -
        (intent.onChainAmount || 0) -
        Math.max(0, Number(intent.deferredBurn) || 0));
  }
  return round2(total);
}
/** Parte del startCredit reservada por intenciones vivas
 *  (v0.311, run-5 alto A3): ese oro inicial ya está
 *  comprometido con una compra emitida y la sync no puede
 *  gastarlo por otro lado dejando la intención sin cobertura
 *  tras quemar en cadena. Intenciones viejas sin el campo
 *  reservan su resto entero hasta el startCredit disponible. */
function reservedStartCredit(db, userId, excludeId = null, startCredit = 0) {
  let total = 0;
  let legacyRemainder = 0;
  for (const intent of Object.values(db.burnIntents || {})) {
    if (!intent || intent.userId !== userId || intent.id === excludeId)
      continue;
    if (intent.status !== "issued" &&
        intent.status !== "no_burn_required" &&
        intent.status !== "burned") continue;
    if (typeof intent.reservedFromStart === "number")
      total += Math.max(0, intent.reservedFromStart);
    else
      legacyRemainder += Math.max(
        0, (intent.amount || 0) - (intent.onChainAmount || 0) -
          Math.max(0, Number(intent.deferredBurn) || 0));
  }
  return round2(Math.min(
    Math.max(0, startCredit),
    total + legacyRemainder,
  ));
}
/** Reserva contra el saldo del Banco al crear una
 *  intención: lo emitido sin firmar, el diferido aún sin
 *  registrar como deuda y —ronda 15 (medio)— la deuda
 *  pendingBurn genérica MÁS la cola de consumo. Antes la
 *  deuda genérica no reservaba nada: con deuda 100 y Banco
 *  100, bankAvailable era 100 y nacía una intención de 95
 *  comerciable que se entregaba abandonando la deuda. La
 *  cola se suma a la deuda (fail-closed: su respaldo en
 *  pendingBurn puede ser de otra obligación y el débito
 *  de consumo aún no salió del Banco). El diferido ya
 *  registrado vive dentro de pendingBurn: entra por la
 *  deuda genérica, no dos veces; si pendingBurn bajó sin
 *  liquidarse el diferido, manda el diferido registrado. */
function reservedBurnOnChain(db, userId, excludeId = null, nowMs = Date.now()) {
  let total = 0;
  let claimedDeferred = 0;
  let recordedDeferred = 0;
  for (const intent of Object.values(db.burnIntents || {})) {
    if (!intent || intent.userId !== userId || intent.id === excludeId)
      continue;
    // Ronda 9/12: reserva solo el diferido aún sin liquidar
    // ni debitar pre-entrega (lo ya debitado salió del
    // Banco; reservarlo otra vez descontaba dos veces).
    const deferred = deferredUnpaidOf(intent);
    // Ronda 15: el diferido registrado ya es deuda
    // pendingBurn; se cuenta abajo con la deuda genérica.
    if (intent.deferredRecorded &&
        intent.status !== "cancelled")
      recordedDeferred += deferredRemainingOf(intent);
    // v0.316: solo reserva lo emitido hace poco y aún sin
    // firmar. Lo "burned" ya se debitó del Banco al firmar
    // spendGold: reservarlo otra vez descontaba dos veces
    // el mismo oro y rechazaba gastos con saldo de sobra.
    // v0.473: el resto diferido sí sigue respaldado por el
    // saldo hasta liquidarse, así que reserva igual.
    if (intent.status === "issued") {
      // Ronda 11 (medio): lo que caduca a los 30 min es solo
      // la reserva de onChainAmount; la parte diferida sigue
      // respaldada por el saldo hasta expiresAt (la
      // intención es reclamable 24 h), o ese saldo se
      // gastaba dos veces.
      if (nowMs - (intent.createdAt || 0) <= BURN_INTENT_RESERVE_MS)
        total += Math.max(0, intent.onChainAmount || 0);
      const intentExpiresAt = intent.expiresAt ||
        (intent.createdAt || 0) + BURN_INTENT_ISSUED_TTL_MS;
      if (nowMs <= intentExpiresAt && !intent.deferredRecorded)
        total += deferred;
    }
    else if ((intent.status === "burned" ||
        intent.status === "no_burn_required") && deferred > 0 &&
        !intent.deferredRecorded)
      total += deferred;
    else if (intent.status === "claimed" && deferred > 0 &&
        !intent.deferredRecorded)
      claimedDeferred += deferred;
  }
  // v0.593 (run-8): el diferido reclamado reserva entero,
  // lo reporte o no el cliente; cae al liquidarse la quema
  // pendiente y podarse la intención (30 días). Ronda 15:
  // el registrado entra por la deuda genérica de abajo.
  total += claimedDeferred;
  const ledger = db.balances && db.balances[userId];
  if (ledger) {
    const eco = ensureEconomy(ledger);
    const pendingDebt = round2(
      Math.max(0, Number(eco.pendingBurnItem) || 0) +
      Math.max(0, Number(eco.pendingBurnUpgrade) || 0));
    total += Math.max(pendingDebt, round2(recordedDeferred)) +
      consumptionQueueTotals(eco).total;
  }
  return round2(total);
}
/** v0.653: mantenimiento diario adelantado. Cuotas de
 *  24 h aprobadas: Forja/Taller/Hospital 0,5, Radio 0,4,
 *  Enfermería 0,25 (solo nivel 5) y Mayordomo activo 0,5.
 *  El cliente cobra de una vez y marca upkeepPaidUntil en
 *  la sala; el servidor deriva la cuota UNA vez por sala
 *  pagada cuyo vencimiento aún no alineó en
 *  eco.upkeepPaidUntilByRoom (así una sala pagada sin
 *  reporte no sale gratis, y la reportada no se cobra dos
 *  veces: sync cobra max(reportado, derivado)). La sala
 *  con cuota vencida sin pagar NO se debita: rinde a la
 *  mitad en el cliente, sin deuda acumulada. Partida de
 *  cliente viejo (sin treasuryGold ni upkeepPaidUntil)
 *  sigue con la derivación fraccionada anterior. */
const UPKEEP_DAILY_V653 = { forja: 0.5, taller: 0.5,
  radio: 0.4, enfermeria: 0.25, hospital: 0.5 };
const UPKEEP_BUTLER_DAILY_V653 = 0.5;
const UPKEEP_PERIOD_MS_V653 = 24 * 60 * 60_000;
function isLegacyUpkeepSave(save) {
  if (!save || typeof save !== "object" ||
      !Array.isArray(save.cells)) return true;
  if (save.treasuryGold !== undefined) return false;
  return !save.cells.some((c) => c &&
    typeof c.upkeepPaidUntil === "number");
}
function upkeepDailyLinesFromSave(save) {
  const out = [];
  if (!save || typeof save !== "object" ||
      !Array.isArray(save.cells)) return out;
  save.cells.forEach((cell, idx) => {
    if (!cell || cell.ruined) return;
    let fee = 0;
    if (cell.level >= 5 && UPKEEP_DAILY_V653[cell.type])
      fee = UPKEEP_DAILY_V653[cell.type];
    else if (cell.type === "mayordomo" &&
        !(save.butler && save.butler.enabled === false))
      fee = UPKEEP_BUTLER_DAILY_V653;
    if (!(fee > 0)) return;
    out.push({
      key: typeof cell.uid === "string" && cell.uid
        ? `u:${cell.uid}` : `c:${idx}:${cell.type}`,
      fee,
      paidUntil: typeof cell.upkeepPaidUntil === "number" &&
          Number.isFinite(cell.upkeepPaidUntil)
        ? cell.upkeepPaidUntil : 0,
    });
  });
  return out;
}
function upkeepPaidByRoom(eco) {
  const raw = eco && eco.upkeepPaidUntilByRoom &&
      typeof eco.upkeepPaidUntilByRoom === "object"
    ? eco.upkeepPaidUntilByRoom : {};
  const out = {};
  for (const [k, v] of Object.entries(raw))
    if (typeof v === "number" && Number.isFinite(v) && v > 0)
      out[String(k)] = v;
  return out;
}
/** Cuota diaria derivable ahora (null = partida legacy o
 *  sin celdas: manda la derivación fraccionada). */
function dailyUpkeepDerived(eco, save, nowMs) {
  if (!save || isLegacyUpkeepSave(save)) return null;
  const aligned = upkeepPaidByRoom(eco);
  let fees = 0;
  for (const line of upkeepDailyLinesFromSave(save)) {
    if (line.paidUntil > nowMs &&
        (aligned[line.key] || 0) <= nowMs)
      fees += line.fee;
  }
  return round2(consumptionQueueAmount(
    eco.upkeepAccruedPending) + fees);
}
/** Alinea el vencimiento servidor con el de la partida
 *  (acotado a 24 h + ventana de reloj) y poda salas que
 *  ya no pagan cuota. Solo partidas v0.653. */
function alignUpkeepPaidByRoom(eco, save, nowMs) {
  if (!save || isLegacyUpkeepSave(save)) return;
  const aligned = upkeepPaidByRoom(eco);
  const next = {};
  for (const line of upkeepDailyLinesFromSave(save)) {
    const cap = nowMs + UPKEEP_PERIOD_MS_V653 + 5 * 60_000;
    next[line.key] = Math.max(aligned[line.key] || 0,
      Math.min(line.paidUntil, cap));
    if (!(next[line.key] > 0)) delete next[line.key];
  }
  eco.upkeepPaidUntilByRoom = next;
}
/** Ronda 17 (medio): tasa de upkeep de la partida y robo
 *  del incidente, como los deriva la sync. Null si la
 *  partida no trae celdas verificables. En v0.653 es la
 *  deuda diaria / 1440 (solo firma/reloj; el cobro es la
 *  cuota entera, ver dailyUpkeepDerived). */
function upkeepRateFromSave(save) {
  if (save && !isLegacyUpkeepSave(save)) {
    if (!Array.isArray(save.cells)) return null;
    return upkeepDailyLinesFromSave(save)
      .reduce((a, l) => a + l.fee, 0) / 1440;
  }
  if (!save || typeof save !== "object" ||
      !Array.isArray(save.cells)) return null;
  const rates = { forja: 0.005, taller: 0.005, radio: 0.004,
    enfermeria: 0.0025, hospital: 0.005 };
  let perMin = 0;
  let butlerRoom = false;
  for (const cell of save.cells) {
    if (!cell || cell.ruined) continue;
    if (cell.level >= 5 && rates[cell.type])
      perMin += rates[cell.type];
    if (cell.type === "mayordomo") butlerRoom = true;
  }
  if (butlerRoom && save.butler && save.butler.enabled)
    perMin += 1 / 1440;
  return perMin;
}
/** Ronda 18 (medio-bajo): salas nv5 EN RUINA de la
 *  partida. Arruinarlas antes de cualquier observación
 *  de oro dejaba la tasa actual en 0 y el upkeep del
 *  periodo sin cobrar (probe: 0 frente a 7,2 observado
 *  con la fuente viva). La celda en ruina sigue
 *  probando tipo/nivel: su tasa cobra la ventana
 *  acotada ya existente (tope 12 h desde el reloj de
 *  derivación) UNA vez por celda; el mapa persistido
 *  upkeepRuinedChargedByCell evita recobrarla en cada
 *  sync mientras siga en ruina, y se limpia al
 *  repararla para que una ruina posterior vuelva a
 *  cobrar su ventana. Demoler la celda sin observación
 *  previa sigue sin prueba en la partida: residual. */
function ruinedUpkeepCells(save) {
  const out = {};
  // v0.653: la sala en ruina no paga cuota diaria.
  if (save && !isLegacyUpkeepSave(save)) return out;
  if (!save || typeof save !== "object" ||
      !Array.isArray(save.cells)) return out;
  const rates = { forja: 0.005, taller: 0.005, radio: 0.004,
    enfermeria: 0.0025, hospital: 0.005 };
  save.cells.forEach((cell, idx) => {
    if (!cell || !cell.ruined) return;
    if (cell.level >= 5 && rates[cell.type])
      out[idx] = rates[cell.type];
    else if (cell.type === "mayordomo" &&
        save.butler && save.butler.enabled)
      out[idx] = 1 / 1440;
  });
  return out;
}
function newRuinedUpkeepRate(eco, save) {
  const charged = eco.upkeepRuinedChargedByCell &&
      typeof eco.upkeepRuinedChargedByCell === "object"
    ? eco.upkeepRuinedChargedByCell : {};
  return Object.entries(ruinedUpkeepCells(save))
    .reduce((a, [idx, rate]) =>
      a + (charged[idx] ? 0 : rate), 0);
}
function stealFromSave(save) {
  if (!save || typeof save !== "object" ||
      !Array.isArray(save.cells)) return null;
  const inc = save.incident && typeof save.incident === "object"
    ? save.incident : null;
  const stolen = inc ? bodyAmount(inc.stolenGold) : 0;
  if (!(stolen > 0)) return null;
  return {
    key: `${inc.type || ""}:${inc.cell ?? ""}:` +
      `${inc.combatStartedAt || inc.deadline || ""}`,
    stolen,
  };
}
/** Inicio del periodo sin derivar si falta
 *  upkeepDerivedAt (ronda 17): antes se usaba "ahora" y
 *  el upkeep acumulado se perdonaba entero (ledger
 *  legacy, fusión que no transfería el reloj o primera
 *  observación con salas nv5). Manda el último contacto
 *  servidor conocido (lastSyncAt previo / initialAt),
 *  con el mismo tope de 12 h por derivación. */
function accruedFallbackStart(ledger, prevLastSyncAt = null) {
  for (const t of [prevLastSyncAt, ledger && ledger.lastSyncAt,
      ledger && ledger.initialAt])
    if (typeof t === "number" && t > 0) return t;
  return null;
}
function stealPendingByKey(eco) {
  const out = {};
  const raw = eco.stealAccruedPendingByKey &&
      typeof eco.stealAccruedPendingByKey === "object"
    ? eco.stealAccruedPendingByKey : {};
  for (const [k, v] of Object.entries(raw)) {
    const amount = consumptionQueueAmount(v);
    if (amount > 0) out[String(k)] = amount;
  }
  return out;
}
/** Ronda 16 (medio) + ronda 17 (medio): consumo DEVENGADO
 *  aún sin derivar. La reserva del Banco solo se calculaba
 *  al crear la intención y solo sobre deuda/cola ya
 *  derivadas por una sync: el upkeep acumulado desde
 *  upkeepDerivedAt (y el robo nuevo del incidente) no
 *  reservaba nada. Ronda 17: el devengado ya observado se
 *  PERSISTE (upkeepAccruedPending /
 *  stealAccruedPendingByKey + high-water de tasa e
 *  incidente, ver persistAccruedConsumptionDb), así que
 *  cambiar la partida antes de la sync —salas en ruina
 *  con tasa menor, incidente terminado, reloj ausente—
 *  ya no lo hace desaparecer: aquí se suma lo persistido
 *  más el tramo desde el reloj a la tasa high-water del
 *  periodo (máximo entre la tasa guardada y la actual;
 *  la sync/fold la resetea a la actual al derivar) y el
 *  incremento robado sobre el high-water de su clave.
 *  Sin partida se estima con la última tasa guardada.
 *  Al derivarse en sync entra en pendingBurn Y en la
 *  cola, y ambos reservan (ronda 15): la reserva del
 *  devengado es por tanto el doble, igual que tras la
 *  sync. Esta función no muta; persistir es el fold. */
function accruedConsumptionDb(db, userId, serverSave,
    nowMs = Date.now(), opts = {}) {
  const ledger = db.balances && db.balances[userId];
  const eco = ledger ? ensureEconomy(ledger) : {};
  const save = serverSave && typeof serverSave === "object"
    ? serverSave : null;
  const currentPerMin = upkeepRateFromSave(save);
  const storedPerMin = typeof eco.upkeepRatePerMin === "number" &&
      Number.isFinite(eco.upkeepRatePerMin)
    ? Math.max(0, eco.upkeepRatePerMin) : null;
  const perMin = currentPerMin !== null
    ? Math.max(currentPerMin + newRuinedUpkeepRate(eco, save),
        storedPerMin || 0)
    : storedPerMin;
  const pendingUpkeep = consumptionQueueAmount(
    eco.upkeepAccruedPending);
  let upkeep = pendingUpkeep;
  const dailyDerived = dailyUpkeepDerived(eco, save, nowMs);
  if (dailyDerived !== null) {
    upkeep = dailyDerived;
  } else if (perMin !== null && perMin > 0) {
    const startAt = typeof eco.upkeepDerivedAt === "number"
      ? eco.upkeepDerivedAt
      : typeof opts.prevLastSyncAt === "number"
        ? opts.prevLastSyncAt
        : accruedFallbackStart(ledger);
    if (startAt !== null) {
      const elapsedMin = Math.min(
        12 * 60, Math.max(0, (nowMs - startAt) / 60_000));
      upkeep = round2(pendingUpkeep + perMin * elapsedMin);
    }
  }
  const pendingSteal = stealPendingByKey(eco);
  let steal = round2(Object.values(pendingSteal)
    .reduce((a, v) => a + v, 0));
  let stealKey = null;
  const observed = stealFromSave(save);
  if (observed) {
    stealKey = observed.key;
    const highWater = eco.stealHighWaterByKey &&
        typeof eco.stealHighWaterByKey === "object"
      ? consumptionQueueAmount(
          eco.stealHighWaterByKey[observed.key]) : 0;
    const seen = eco.stealDerived &&
        typeof eco.stealDerived === "object"
      ? eco.stealDerived : {};
    const already = seen.key === observed.key
      ? Math.max(0, Number(seen.amount) || 0) : 0;
    steal = round2(steal + Math.max(
      0, observed.stolen - Math.max(highWater, already)));
  }
  return { upkeep, steal, total: round2(upkeep + steal),
    perMin, stealKey };
}
/** Ronda 17 (medio): fold del devengado observado. Cada
 *  observación de la partida (crear/pagar/reclamar/
 *  preclaim, y la propia sync al derivar) persiste lo
 *  devengado hasta ahora y avanza el reloj: el tramo se
 *  cobra a la tasa high-water del periodo y la tasa
 *  guardada pasa a ser la actual, así arruinar/demoler
 *  salas o terminar el incidente después ya no baja ni
 *  borra lo devengado. El robo observado sube el
 *  high-water de su clave y su incremento queda
 *  pendiente por clave hasta que la sync lo derive a
 *  deuda+cola (aunque el incidente ya no esté). Sin
 *  tasa conocida no se avanza el reloj (no se perdona
 *  un periodo que aún no se puede tasar). Devuelve el
 *  devengado total ya persistido. */
function persistAccruedConsumptionDb(db, userId, serverSave,
    nowMs = Date.now(), opts = {}) {
  const ledger = db.balances && db.balances[userId];
  if (!ledger) return null;
  const eco = ensureEconomy(ledger);
  const accrued = accruedConsumptionDb(
    db, userId, serverSave, nowMs, opts);
  eco.upkeepAccruedPending = accrued.upkeep;
  const pendingSteal = stealPendingByKey(eco);
  const pendingStealTotal = round2(Object.values(pendingSteal)
    .reduce((a, v) => a + v, 0));
  const observed = stealFromSave(serverSave);
  if (observed) {
    const increment = round2(Math.max(
      0, accrued.steal - pendingStealTotal));
    if (increment > 0)
      pendingSteal[observed.key] = round2(
        (pendingSteal[observed.key] || 0) + increment);
    eco.stealHighWaterByKey = eco.stealHighWaterByKey &&
        typeof eco.stealHighWaterByKey === "object"
      ? eco.stealHighWaterByKey : {};
    eco.stealHighWaterByKey[observed.key] = round2(Math.max(
      consumptionQueueAmount(
        eco.stealHighWaterByKey[observed.key]),
      observed.stolen));
  }
  eco.stealAccruedPendingByKey = pendingSteal;
  if (accrued.perMin !== null) {
    eco.upkeepDerivedAt = nowMs;
    const currentPerMin = upkeepRateFromSave(serverSave);
    if (currentPerMin !== null)
      eco.upkeepRatePerMin = currentPerMin;
  }
  // Ronda 18: la ventana de las celdas en ruina queda
  // cobrada en el pendiente; el mapa pasa a ser las
  // ruinas actuales (reparar limpia su marca).
  if (serverSave && Array.isArray(serverSave.cells))
    eco.upkeepRuinedChargedByCell =
      ruinedUpkeepCells(serverSave);
  // v0.653: la cuota observada queda en el pendiente y el
  // vencimiento servidor se alinea con la partida, así la
  // misma cuota no se deriva dos veces.
  alignUpkeepPaidByRoom(eco, serverSave, nowMs);
  return accrued;
}
/** Ronda 18 (medio-bajo): observación completa de la
 *  partida servidor en cada sync/flush/acción que la
 *  recibe, no solo en acciones de oro: fold del
 *  devengado (upkeep/robo con high-waters persistidos)
 *  y observación de fundición (acumula allowance solo
 *  si la partida muestra fundición válida; si la
 *  muestra inválida/en ruina/sin orcos o ausente, el
 *  snapshot avanza SIN acumular). Antes, cambiar la
 *  partida (arruinar/demoler/fin de incidente/
 *  desasignar) antes de la siguiente acción de oro
 *  borraba el devengado o dejaba acumular el periodo
 *  inactivo entero (probe allowance 38 frente a 20).
 *  La fundición sale de la partida servidor, nunca de
 *  lo declarado por el cliente. Con throttleMs, una
 *  observación repetida con la misma firma en la
 *  ventana no reescribe el documento. */
function observeSaveDb(db, userId, serverSave,
    nowMs = Date.now(), opts = {}) {
  const ledger = db.balances && db.balances[userId];
  if (!ledger || !serverSave ||
      !Array.isArray(serverSave.cells)) return null;
  const eco = ensureEconomy(ledger);
  const derivedFund = deriveFundicionFromSave(serverSave);
  const fundValid = Boolean(derivedFund &&
    derivedFund.level >= 1 && derivedFund.level <= 5 &&
    derivedFund.playerLevel >= FUNDICION_PLAYER_LEVEL &&
    derivedFund.qualifiedOrcs >= 1 &&
    derivedFund.qualifiedOrcs <= derivedFund.workers &&
    derivedFund.workers >= 1 && derivedFund.workers <= 4 &&
    derivedFund.population >= derivedFund.workers &&
    derivedFund.population <= 512 &&
    derivedFund.roomsBuilt >= 1 &&
    derivedFund.roomsBuilt <= 210);
  const observedSteal = stealFromSave(serverSave);
  const signature = [
    upkeepRateFromSave(serverSave),
    Object.keys(ruinedUpkeepCells(serverSave)).join(","),
    observedSteal
      ? `${observedSteal.key}:${observedSteal.stolen}` : "",
    fundValid
      ? `fund:${derivedFund.level}:${derivedFund.workers}`
      : "fund:invalid",
  ].join("|");
  if (opts.throttleMs &&
      typeof eco.lastSaveObservedAt === "number" &&
      nowMs - eco.lastSaveObservedAt < opts.throttleMs &&
      eco.lastSaveObservedSignature === signature)
    return null;
  eco.lastSaveObservedAt = nowMs;
  eco.lastSaveObservedSignature = signature;
  const accrued = persistAccruedConsumptionDb(
    db, userId, serverSave, nowMs,
    { prevLastSyncAt: opts.prevLastSyncAt });
  if (typeof eco.fundicionAllowance !== "number")
    eco.fundicionAllowance = 0.25;
  const prevFund = eco.fundicionSnapshot &&
      typeof eco.fundicionSnapshot === "object"
    ? eco.fundicionSnapshot : null;
  if (fundValid) {
    if (typeof eco.fundicionSnapshotFirstAt !== "number")
      eco.fundicionSnapshotFirstAt = nowMs;
    if (prevFund && Number.isFinite(prevFund.at)) {
      const fundRatePerHour = (level, workers) =>
        0.0052 * 0.9 * Math.pow(1.4, Math.max(0, level - 1)) *
        60 * Math.min(4, Math.max(0, workers)) * 2.2;
      const levelCap =
        FUNDICION_DAILY_CAP[derivedFund.level] || 3;
      const elapsedHours = Math.min(30 * 24,
        Math.max(0, (nowMs - prevFund.at) / 3_600_000));
      const rate = Math.min(
        fundRatePerHour(prevFund.level || derivedFund.level,
          prevFund.workers || derivedFund.workers),
        fundRatePerHour(derivedFund.level, derivedFund.workers),
        (levelCap * 1.5) / 24);
      eco.fundicionAllowance = round2(Math.max(
        eco.fundicionAllowance,
        Math.min(levelCap * 30,
          eco.fundicionAllowance + rate * elapsedHours)));
    }
    eco.fundicionSnapshot = {
      at: nowMs, level: derivedFund.level,
      playerLevel: derivedFund.playerLevel,
      qualifiedOrcs: derivedFund.qualifiedOrcs,
      workers: derivedFund.workers,
      population: derivedFund.population,
      roomsBuilt: derivedFund.roomsBuilt,
      serverDerived: true,
    };
  } else if (prevFund && Number.isFinite(prevFund.at)) {
    eco.fundicionSnapshot = { ...prevFund, at: nowMs };
    if (typeof eco.fundicionFallbackAllowanceAt === "number")
      eco.fundicionFallbackAllowanceAt = nowMs;
  }
  return accrued;
}
/** Ronda 18 (medio): parte de un crédito entrante que
 *  puede entrar vendible sin abandonar deuda. La
 *  obligación que el Banco debe respaldar (deuda
 *  pendingBurn + cola + diferido + devengado doble)
 *  manda: solo el exceso de saldo+crédito sobre esa
 *  obligación es vendible; el resto del crédito queda
 *  sin acreditar/en cola y primero paga la deuda (por
 *  neteo en sync o débito de consumo/diferido en
 *  flush). Sin saldo fresco leído no hay exceso:
 *  fail-closed. LÍMITE ON-CHAIN residual: sellGold/
 *  sellGoldUsdc del contrato no conocen esta reserva
 *  server-side, así que vender el saldo YA existente
 *  abandonando la deuda no lo puede impedir el
 *  servidor; lo que se elimina es la ganancia
 *  repetible acreditando créditos nuevos vendibles
 *  (earned/fundición/etc.) por encima de la deuda. */
function sellableCreditExcessDb(db, userId, creditAmount,
    bankBalance, serverSave = null, nowMs = Date.now()) {
  const credit = round2(Math.max(0, Number(creditAmount) || 0));
  const { required } = obligationReserveDb(
    db, userId, serverSave, nowMs);
  if (typeof bankBalance !== "number" ||
      !Number.isFinite(bankBalance))
    return { required, shortfall: null, sellable: 0 };
  const bank = Math.max(0, bankBalance);
  return {
    required,
    shortfall: round2(Math.max(0, required - bank)),
    sellable: round2(Math.max(0,
      Math.min(credit, bank + credit - required))),
  };
}
/** Ronda 17 (medio): obligación total que el saldo del
 *  Banco debe respaldar (deuda pendingBurn + cola +
 *  diferido + intenciones vivas, ronda 15, más el
 *  devengado sin derivar doble como tras la sync) y su
 *  déficit frente a un saldo leído. LÍMITE ON-CHAIN:
 *  sellGold/sellGoldUsdc del contrato no conocen esta
 *  reserva server-side, así que una venta directa puede
 *  dejar la deuda sin respaldo antes de que el servidor
 *  lo vea; el bloqueo servidor es al sincronizar/
 *  registrar la venta (flag sellDebtBlocked) y al
 *  crear/pagar/reclamar/debitar, con relectura fresca
 *  justo antes de persistir/entregar. Cerrar la venta
 *  misma exige saldo bloqueado en el contrato. */
function obligationReserveDb(db, userId, serverSave = null,
    nowMs = Date.now()) {
  const accrued = accruedConsumptionDb(
    db, userId, serverSave, nowMs);
  return {
    required: round2(
      reservedBurnOnChain(db, userId, null, nowMs) +
      2 * accrued.total),
    accrued,
  };
}
function debtBackingShortfallDb(db, userId, bankBalance,
    serverSave = null, nowMs = Date.now()) {
  if (typeof bankBalance !== "number" ||
      !Number.isFinite(bankBalance)) return null;
  const { required } = obligationReserveDb(
    db, userId, serverSave, nowMs);
  return round2(Math.max(0, required - Math.max(0, bankBalance)));
}
/** Marca/limpia el bloqueo por venta sin respaldo según
 *  un saldo fresco; sin saldo leído no inventa estado. */
function refreshSellDebtBlockDb(db, userId, bankBalance,
    serverSave = null, nowMs = Date.now()) {
  const ledger = db.balances && db.balances[userId];
  if (!ledger) return null;
  const shortfall = debtBackingShortfallDb(
    db, userId, bankBalance, serverSave, nowMs);
  if (shortfall === null) return null;
  const eco = ensureEconomy(ledger);
  eco.debtBackingShortfall = shortfall;
  eco.sellDebtBlocked = shortfall > 0.001;
  return shortfall;
}
/** Ronda 18 (medio): candidato de consumo recomputado
 *  desde la cola/deuda actuales y el saldo Banco ya
 *  actualizado por créditos/débitos del flush. Antes el
 *  candidato nacía en la sync capado por el saldo
 *  PRE-crédito: con Banco 0 y deuda 50 el candidato era
 *  0, el flush acreditaba earned vendible y el consumo
 *  no se debitaba hasta la siguiente sync (ventana
 *  para venderlo abandonando la deuda, repetible). */
function consumptionCandidateDb(db, userId, bankBalance) {
  const ledger = db.balances && db.balances[userId];
  if (!ledger || typeof bankBalance !== "number" ||
      !Number.isFinite(bankBalance))
    return { upkeep: 0, steal: 0, total: 0,
      stealKey: null, stealEntries: [] };
  const eco = ensureEconomy(ledger);
  // La cola incluye lo ya en vuelo: el trabajo reemite
  // el vuelo varado con su mismo id (finaliza una vez),
  // no crea un segundo débito.
  const availableUpkeep =
    consumptionQueueAmount(eco.consumptionQueueUpkeep);
  const availableStealEntries =
    Object.entries(stealQueueEntries(eco))
      .filter(([, v]) => v > 0)
      .map(([k, v]) => ({ key: k === "" ? null : k, amount: v }));
  const availableSteal = round2(availableStealEntries
    .reduce((a, e) => a + e.amount, 0));
  const availableTotal = round2(availableUpkeep + availableSteal);
  const burnLeft = round2(
    Math.max(0, Number(eco.pendingBurnItem) || 0) +
    Math.max(0, Number(eco.pendingBurnUpgrade) || 0));
  let total = round2(Math.min(availableTotal,
    Math.max(0, burnLeft),
    Math.max(0, bankBalance)));
  if (total < 1) total = 0;
  const upkeep = availableTotal > 0
    ? round2(total * (availableUpkeep / availableTotal)) : 0;
  const steal = round2(total - upkeep);
  const stealEntries = [];
  {
    let left = steal;
    for (const e of availableStealEntries) {
      if (!(left > 0)) break;
      const amount = round2(Math.min(left, e.amount));
      if (amount > 0) stealEntries.push({ key: e.key, amount });
      left = round2(left - amount);
    }
  }
  return { upkeep, steal, total,
    stealKey: stealEntries.length ? stealEntries[0].key : null,
    stealEntries };
}
/** Déficit de respaldo propio de la cola de consumo
 *  (ronda 15/16): cola upkeep sin pendingBurnUpgrade,
 *  más cola robo sin pendingBurnItem. El respaldo
 *  cruzado no cuenta. Ronda 17 (medio-bajo): un vuelo
 *  de consumo SIN finalizar ya no cuenta como respaldo
 *  pagado: settleDeferredBurnDb liberaba lo comerciable
 *  como si el débito hubiera salido del Banco y, si el
 *  vuelo revertía o quedaba varado, el ítem quedaba
 *  vendible con la cola sin pagar. El vuelo solo
 *  respalda al finalizar debitado, cuando
 *  finalizeConsumptionFlightDb descuenta cola y deuda. */
function consumptionQueueShortfall(eco) {
  const queue = consumptionQueueTotals(eco);
  const upkeep = round2(Math.max(0, queue.upkeep -
    Math.max(0, Number(eco.pendingBurnUpgrade) || 0)));
  const steal = round2(Math.max(0, queue.steal -
    Math.max(0, Number(eco.pendingBurnItem) || 0)));
  return { upkeep, steal, total: round2(upkeep + steal) };
}
/** Ronda 16 (medio): saldo del Banco que debe existir
 *  para pagar/reclamar/debitar el diferido de una
 *  intención sin abandonar obligaciones: reserva total
 *  (deuda pendingBurn + cola de consumo + intenciones
 *  vivas + diferido propio, ronda 15) más el consumo
 *  devengado sin derivar (doble, como tras la sync).
 *  En pago (issued) la reserva ya trae onChainAmount y
 *  el diferido; si la reserva de onChainAmount caducó
 *  (30 min) o la del diferido venció, se suman igual:
 *  pagarlos sigue saliendo del Banco. En claim
 *  (burned/no_burn_required) la reserva trae el diferido
 *  sin debitar y la deuda/cola que debe seguir cubriendo
 *  el saldo tras el pago. */
function intentBankRequiredDb(db, userId, intent, nowMs = Date.now(),
    opts = {}) {
  const accrued = accruedConsumptionDb(
    db, userId, opts.serverSave || null, nowMs);
  const reserved = reservedBurnOnChain(db, userId, null, nowMs);
  let required = round2(reserved + 2 * accrued.total);
  const stored = db.burnIntents && intent
    ? db.burnIntents[intent.id] : null;
  if (intent && stored !== intent) {
    if (intent.status === "issued")
      required = round2(required +
        Math.max(0, intent.onChainAmount || 0) +
        deferredUnpaidOf(intent));
    else if (intent.status === "burned" ||
        intent.status === "no_burn_required")
      required = round2(required + deferredUnpaidOf(intent));
  } else if (intent && intent.status === "issued") {
    if (nowMs - (intent.createdAt || 0) > BURN_INTENT_RESERVE_MS)
      required = round2(required +
        Math.max(0, intent.onChainAmount || 0));
    const intentExpiresAt = intent.expiresAt ||
      (intent.createdAt || 0) + BURN_INTENT_ISSUED_TTL_MS;
    if (nowMs > intentExpiresAt && !intent.deferredRecorded)
      required = round2(required + deferredUnpaidOf(intent));
  }
  return { required, reserved, accrued };
}
/** Ronda 16 (medio) + ronda 18 (medio-bajo): revalida
 *  deuda/cola/devengado contra el saldo del Banco al
 *  pagar, reclamar y debitar el diferido pre-entrega.
 *  Antes solo se reservaba al crear: una deuda/cola
 *  aparecida después (o el upkeep devengado) no impedía
 *  pagar ni entregar lo comerciable abandonándola.
 *  Sin lectura fresca válida NO se usa el último saldo
 *  conocido (stale tras una venta): con obligación
 *  viva se falla cerrado con error reintentable. */
function assertIntentBankCoverageDb(db, userId, intent, bankBalance,
    nowMs = Date.now(), opts = {}) {
  // Ronda 17: la observación persiste el devengado antes
  // de validar, para que cambiar la partida tras un
  // rechazo no lo borre (el handler además lo persiste
  // en su propia mutación antes de esta).
  persistAccruedConsumptionDb(
    db, userId, opts.serverSave || null, nowMs);
  const { required, reserved, accrued } = intentBankRequiredDb(
    db, userId, intent, nowMs, opts);
  const ledger = db.balances && db.balances[userId];
  const eco = ledger ? ensureEconomy(ledger) : {};
  void eco;
  const bank = typeof bankBalance === "number" &&
      Number.isFinite(bankBalance)
    ? Math.max(0, bankBalance) : null;
  if (required > 0.001 && bank === null)
    throw new Error(
      "burn_intent_uncovered: no se pudo leer tu saldo " +
      "del Banco (lectura fresca no válida) para cubrir " +
      "la deuda y la cola de consumo pendientes; no se " +
      "paga ni se entrega nada, reinténtalo en un rato");
  if (required > 0.001 && bank + 0.001 < required)
    throw new Error(
      "burn_intent_uncovered: tu saldo del Banco " +
      `(${round2(bank)}) no cubre la deuda, la cola de ` +
      `consumo y este gasto (${required}); liquida el ` +
      "consumo pendiente o recarga el Banco antes de " +
      "pagar o reclamar esta compra");
  return { required, reserved, accrued, bankBalance: bank };
}
/** Cobertura neteable actual del libro (sin contar lo ya
 *  reservado por otras intenciones ni el vuelo earned). */
function burnCoverageAvailable(db, userId, ledger, excludeId = null) {
  const eco = ensureEconomy(ledger);
  const unminted = unmintedEntitlement(eco);
  const flight = eco.earnedCreditInFlight &&
    typeof eco.earnedCreditInFlight.amount === "number"
    ? eco.earnedCreditInFlight.amount : 0;
  const earned = Math.max(0, unminted.earned - flight);
  const nettableMigration = Math.max(
    0, unminted.migration - (eco.migrationOnChainUnclaimed || 0),
  );
  const coverage = Math.max(0, eco.startCredit || 0) + earned +
    Math.max(0, eco.pendingSmelteryMint || 0) + nettableMigration;
  return {
    eco, earned, nettableMigration,
    available: Math.max(
      0, coverage - reservedBurnCoverage(db, userId, excludeId),
    ),
  };
}
/** Ronda 9: diferido aún sin liquidar de una intención.
 *  deferredRemaining nace al registrar el diferido en la
 *  quema pendiente; intenciones heredadas sin el campo
 *  cuentan entero si ya se registraron. */
function deferredRemainingOf(intent) {
  if (!intent) return 0;
  if (typeof intent.deferredRemaining === "number")
    return round2(Math.max(0, intent.deferredRemaining));
  return intent.deferredRecorded
    ? round2(Math.max(0, Number(intent.deferredBurn) || 0)) : 0;
}
/** Ronda 12 (alto): diferido aún NO debitado de verdad.
 *  Antes de entregar (deferredRecorded=false) es el total
 *  menos lo ya debitado pre-entrega (deferredPrepaid, en
 *  tramos de <=1.000 por el tope por llamada del contrato);
 *  ya registrado como deuda (reclamos heredados) es el
 *  deferredRemaining de siempre. La entrega exige 0 aquí:
 *  la reserva server-side no bloquea sellGold/sellGoldUsdc
 *  en el contrato, así que entregar contra saldo vendible
 *  permitía vender el diferido al 70% sin pagarlo. */
function deferredUnpaidOf(intent) {
  if (!intent) return 0;
  if (intent.deferredRecorded) return deferredRemainingOf(intent);
  return round2(Math.max(0,
    (Number(intent.deferredBurn) || 0) -
      (Number(intent.deferredPrepaid) || 0)));
}
/** refId onchain determinista de un tramo del débito
 *  diferido. NO puede ser el refId de la intención: la
 *  parte onChainAmount ya lo consumió en spendGold/
 *  spendGoldFor (usedSpendIds único por jugador) y repetirlo
 *  revertía BadState. El desplazamiento (lo ya debitado/
 *  liquidado al crear el vuelo) hace cada tramo único y el
 *  reintento del mismo tramo reutiliza el mismo refId: si
 *  el tramo minó, su vuelo persistido se finaliza sin
 *  re-debitar; si revirtió, el refId no se consumió. */
function deferredRefOf(intent) {
  const total = Math.max(0, Number(intent?.deferredBurn) || 0);
  const offset = intent?.deferredRecorded
    ? round2(Math.max(0, total - deferredRemainingOf(intent)))
    : round2(Math.max(0, Number(intent?.deferredPrepaid) || 0));
  return crypto.createHash("sha256")
    .update(`ghorzun:deferred:${intent?.id}:${offset.toFixed(2)}`)
    .digest("hex");
}
/** Cola diferida propia/anterior aún sin liquidar. */
function deferredBurnOutstandingDb(db, userId) {
  let total = 0;
  for (const intent of Object.values(db.burnIntents || {})) {
    if (!intent || intent.userId !== userId) continue;
    if (intent.status !== "claimed" &&
        intent.status !== "burned" &&
        intent.status !== "no_burn_required") continue;
    total += deferredRemainingOf(intent);
  }
  return round2(total);
}
/** Ronda 9: liquida diferido cuando la quema pendiente
 *  total ya bajó por debajo de la cola diferida (neteada
 *  contra derecho, quemada o debitada de verdad; el
 *  crédito de cobertura NO puede bajarla, ver sync).
 *  FIFO por reclamo y, al liquidar una intención, libera
 *  la procedencia comerciable retenida de su ítem.
 *  Ronda 16 (bajo): se resta además el déficit heredado
 *  de la cola de consumo (cola sin respaldo propio en
 *  pendingBurn; ronda 17: un vuelo sin finalizar tampoco
 *  respalda). Antes, con cola upkeep de 50
 *  sin respaldo y diferido de 50 con pendingBurn a 0, el
 *  diferido se daba por liquidado entero y liberaba lo
 *  comerciable aunque la bajada de pendingBurn era la
 *  que debía respaldar la cola: el consumo quedaba sin
 *  pagar y el ítem vendible. La cola respaldada no
 *  bloquea: su respaldo sigue en pendingTotal. */
function settleDeferredBurnDb(db, userId) {
  const ledger = db.balances && db.balances[userId];
  if (!ledger) return { settled: 0, released: 0 };
  const eco = ensureEconomy(ledger);
  const pendingTotal = round2(
    (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0));
  let settled = round2(Math.max(
    0, deferredBurnOutstandingDb(db, userId) - pendingTotal -
      consumptionQueueShortfall(eco).total));
  if (!(settled > 0)) return { settled: 0, released: 0 };
  const settledTotal = settled;
  let released = 0;
  const queue = Object.values(db.burnIntents || {})
    .filter((i) => i && i.userId === userId &&
      deferredRemainingOf(i) > 0)
    .sort((a, b) =>
      (a.claimedAt || a.createdAt || 0) -
      (b.claimedAt || b.createdAt || 0));
  for (const intent of queue) {
    if (settled <= 0) break;
    const remaining = deferredRemainingOf(intent);
    const take = round2(Math.min(settled, remaining));
    intent.deferredRemaining = round2(remaining - take);
    settled = round2(settled - take);
    // v0.607: el diferido liquidado ya está pagado; su
    // reporte pendingSpent se limpia con el crédito.
    if (take > 0 && (intent.status === "claimed" ||
        intent.status === "burned" ||
        intent.status === "no_burn_required")) {
      ensurePaidSpendCredit(eco, ledger);
      eco.paidSpendCredit = round2(
        (eco.paidSpendCredit || 0) + take);
      intent.paidSpendCreditRecorded = round2(
        (Number(intent.paidSpendCreditRecorded) || 0) + take);
    }
    if (intent.deferredRemaining > 0.001) continue;
    intent.deferredRemaining = 0;
    const qty = Math.max(
      0, Math.floor(Number(intent.deferredTradeRelease) || 0));
    const itemId = intent.descriptor && intent.descriptor.itemId;
    if (!qty || !itemId || intent.deferredTradeReleased) continue;
    intent.deferredTradeReleased = true;
    eco.tradeNonTradeable = eco.tradeNonTradeable &&
        typeof eco.tradeNonTradeable === "object"
      ? eco.tradeNonTradeable : {};
    eco.tradeDeferredNonTradeable =
      eco.tradeDeferredNonTradeable &&
        typeof eco.tradeDeferredNonTradeable === "object"
        ? eco.tradeDeferredNonTradeable : {};
    eco.tradeDeferredInventory = eco.tradeDeferredInventory &&
        typeof eco.tradeDeferredInventory === "object"
      ? eco.tradeDeferredInventory : {};
    eco.tradeDeferredEquipped = eco.tradeDeferredEquipped &&
        typeof eco.tradeDeferredEquipped === "object"
      ? eco.tradeDeferredEquipped : {};
    const inv = tradeInventoryOf(eco);
    for (let n = 0; n < qty; n++) {
      eco.tradeNonTradeable[itemId] = Math.max(
        0, (eco.tradeNonTradeable[itemId] || 0) - 1);
      eco.tradeDeferredNonTradeable[itemId] = Math.max(
        0, (eco.tradeDeferredNonTradeable[itemId] || 0) - 1);
      if ((eco.tradeDeferredEquipped[itemId] || 0) > 0) {
        // Puesto: pasa a equipo normal, no a la mochila.
        eco.tradeDeferredEquipped[itemId] -= 1;
      } else if ((eco.tradeDeferredInventory[itemId] || 0) > 0) {
        eco.tradeDeferredInventory[itemId] -= 1;
        inv[itemId] = (inv[itemId] || 0) + 1;
        released += 1;
      }
      // Sin copia retenida (consumida): nada resucita.
    }
  }
  return { settled: settledTotal, released };
}
/** Crédito de gasto ya pagado (v0.607): importe de
 *  intenciones reclamadas (cobertura consumida o quema en
 *  cadena) cuyo reporte pendingSpent del cliente aún no
 *  se limpió en una sync. La semilla de reparación, una
 *  sola vez, es la cobertura consumida que appliedSpent
 *  nunca aplicó (cuentas atascadas antes de v0.607: el
 *  claim consumía el startCredit y la sync ya no podía
 *  aplicar el gasto, así que la deuda fantasma se comía
 *  el oro ganado después). */
function ensurePaidSpendCredit(eco, ledger) {
  if (typeof eco.paidSpendCredit !== "number")
    eco.paidSpendCredit = round2(Math.max(0,
      (eco.intentCoverageConsumed || 0) -
        ((ledger && ledger.totalSpent) || 0)));
  return eco.paidSpendCredit;
}
/** v0.646 («se debitó 2 veces»): prueba de gasto ya
 *  pagado y reclamado según el libro de compras (importe
 *  menos diferido, sin ventas de comercio). Es el tope
 *  de la restauración del gasto pendiente fantasma: en
 *  cadena cada gasto debitó una sola vez (verificado:
 *  goldBalanceOf 1.074,13 con saldo visible 38,25), así
 *  que restaurar solo devuelve el visible al saldo del
 *  Banco, nunca crea oro por encima de lo ya pagado. */
function claimedPaidProofDb(db, userId) {
  let total = 0;
  for (const e of Array.isArray(db.purchaseLedger)
    ? db.purchaseLedger : []) {
    if (!e || e.wallet !== userId) continue;
    if (e.kind === "trade_sell") continue;
    if (e.status && e.status !== "claimed") continue;
    total += Math.max(0,
      (Number(e.amount) || 0) -
        Math.max(0, Number(e.deferredBurn) || 0));
  }
  return round2(total);
}
/** Registra el crédito de una intención reclamada por la
 *  parte ya pagada (total menos diferido sin liquidar),
 *  idempotente por intención. El diferido se acredita al
 *  liquidarse en settleDeferredBurnDb. */
function recordPaidSpendCreditDb(db, userId, intent) {
  const ledger = db.balances && db.balances[userId];
  if (!ledger || !intent) return;
  const eco = ensureEconomy(ledger);
  ensurePaidSpendCredit(eco, ledger);
  const paid = round2(Math.max(0,
    (Number(intent.amount) || 0) - deferredRemainingOf(intent)));
  const already = Math.max(0,
    Number(intent.paidSpendCreditRecorded) || 0);
  if (paid > already + 0.001) {
    eco.paidSpendCredit = round2(
      (eco.paidSpendCredit || 0) + paid - already);
    intent.paidSpendCreditRecorded = paid;
  }
}
/** Consume el resto no quemado de una intención al reclamarla
 *  (v0.255): startCredit, ganado sin mintear, fundición
 *  pendiente y migración neteable bajan de verdad; reclamar
 *  ya no entrega gratis ni deja la cobertura reutilizable.
 *  El importe consumido se recuerda para que la sync que
 *  reporta el gasto no netee el mismo derecho dos veces. */
function consumeBurnIntentCoverageDb(db, userId, intent, nowMs = Date.now()) {
  // v0.607: semilla del crédito ANTES de consumir la
  // cobertura de esta intención (después parecería deuda
  // vieja y se contaría dos veces).
  const ledgerSeed = db.balances && db.balances[userId];
  if (ledgerSeed)
    ensurePaidSpendCredit(ensureEconomy(ledgerSeed), ledgerSeed);
  // v0.593 (run-8, altos): el resto diferido se registra EN
  // SERVIDOR al reclamar, omita o no el cliente su reporte:
  // entra en la quema pendiente y reserva el saldo del
  // Banco hasta liquidarse. El crédito de reporte evita
  // duplicarlo cuando el cliente honesto lo reporta.
  const deferred = round2(Math.max(0, Number(intent.deferredBurn) || 0));
  if (deferred > 0 && !intent.deferredRecorded) {
    const ledger0 = db.balances[userId];
    if (!ledger0) throw new Error("sync_required");
    const eco0 = ensureEconomy(ledger0);
    const type = intent.descriptor && intent.descriptor.type;
    const key = type === "build" || type === "upgrade" ||
        type === "floorBreak"
      ? "pendingBurnUpgrade" : "pendingBurnItem";
    eco0[key] = round2((eco0[key] || 0) + deferred);
    const credit = eco0.deferredBurnReportCredit &&
        typeof eco0.deferredBurnReportCredit === "object"
      ? eco0.deferredBurnReportCredit : { item: 0, upgrade: 0 };
    if (key === "pendingBurnUpgrade")
      credit.upgrade = round2((credit.upgrade || 0) + deferred);
    else credit.item = round2((credit.item || 0) + deferred);
    credit.expiresAt = nowMs + 7 * 24 * 3600_000;
    eco0.deferredBurnReportCredit = credit;
    intent.deferredRecorded = true;
    intent.deferredRemaining = deferred;
  }
  // v0.473: solo el resto NO diferido consume derecho; el
  // diferido queda como quema pendiente contra el saldo.
  const remainder = round2(Math.max(
    0, (intent.amount || 0) - (intent.onChainAmount || 0) - deferred,
  ));
  if (!(remainder > 0)) {
    intent.coverageFromStart = intent.coverageFromStart || 0;
    recordPaidSpendCreditDb(db, userId, intent);
    return 0;
  }
  if (intent.coverageConsumed) {
    recordPaidSpendCreditDb(db, userId, intent);
    return intent.coverageConsumed;
  }
  const ledger = db.balances[userId];
  if (!ledger) throw new Error("sync_required");
  const { eco, earned, nettableMigration, available } =
    burnCoverageAvailable(db, userId, ledger, intent.id);
  if (remainder > available + 0.001)
    throw new Error(
      "burn_intent_uncovered: no tienes oro suficiente en el Banco para este gasto",
    );
  let left = remainder;
  // Solo el startCredit no reservado por OTRAS intenciones
  // (v0.311): la reserva propia de esta intención sí cuenta.
  const startAvailable = Math.max(0,
    (eco.startCredit || 0) -
    reservedStartCredit(db, userId, intent.id, eco.startCredit || 0));
  const fromStart = Math.min(left, startAvailable);
  eco.startCredit = round2((eco.startCredit || 0) - fromStart);
  if (fromStart > 0)
    eco.startCreditConsumedTotal = round2(
      (eco.startCreditConsumedTotal || 0) + fromStart);
  left = round2(left - fromStart);
  const fromEarned = Math.min(left, earned);
  if (fromEarned > 0)
    eco.earnedEntitlement = round2(Math.max(
      eco.earnedMinted || 0, (eco.earnedEntitlement || 0) - fromEarned,
    ));
  left = round2(left - fromEarned);
  const fromSmeltery = Math.min(
    left, Math.max(0, eco.pendingSmelteryMint || 0),
  );
  eco.pendingSmelteryMint = round2(
    (eco.pendingSmelteryMint || 0) - fromSmeltery,
  );
  left = round2(left - fromSmeltery);
  if (left > 0 && typeof eco.migrationEntitlement === "number") {
    const use = Math.min(left, nettableMigration);
    eco.migrationEntitlement = round2(Math.max(
      eco.migrationMinted || 0, eco.migrationEntitlement - use,
    ));
    eco.migrationCoverageConsumed = round2(
      (eco.migrationCoverageConsumed || 0) + use,
    );
    eco.migrationReducedTotal = round2(
      (eco.migrationReducedTotal || 0) + use,
    );
    left = round2(left - use);
  }
  if (left > 0.001) throw new Error(
      "burn_intent_uncovered: no tienes oro suficiente en el Banco para este gasto",
    );
  eco.intentCoverageConsumed = round2(
    (eco.intentCoverageConsumed || 0) + remainder,
  );
  // Crédito atado (v0.326, medio 6): intención, tipo, ventana
  // de 24 h y presupuesto = quema pendiente que YA existía al
  // reclamar + quema reportada después. Un crédito viejo ya
  // no limpia una obligación posterior no relacionada.
  eco.intentCoverageCredits = Array.isArray(eco.intentCoverageCredits)
    ? eco.intentCoverageCredits : [];
  // Ronda 10 (medio): crédito atado a kind + baseline
  // estricto. pendingAtClaim solo cuenta la quema de SU
  // kind por encima del baseline al crear la intención
  // (descontando el diferido nuevo); sin baseline
  // (intención heredada) nace en 0 y solo limpia lo
  // reportado después para esta intención/mismo kind.
  // Ronda 9: nunca incluye la cola diferida.
  // Ronda 14 (medio): tampoco la cola de consumo ni su
  // vuelo. Se resta el aumento de cola/vuelo de su kind
  // desde el baseline (una cola que ya estaba en el
  // baseline no bloquea la compra que subió por encima;
  // sin baseline de cola, intención heredada, se resta
  // entera, fail-closed) y se capa al exceso limpiable
  // total, que excluye también el respaldo cruzado de la
  // cola del otro kind.
  const creditKind = burnKindForDescriptor(intent.descriptor);
  const baseline = intent.coverageBaseline &&
      typeof intent.coverageBaseline === "object" &&
      typeof intent.coverageBaseline[creditKind] === "number"
    ? intent.coverageBaseline[creditKind] : null;
  const pendingKind = creditKind === "burnUpgrade"
    ? (eco.pendingBurnUpgrade || 0) : (eco.pendingBurnItem || 0);
  const deferredNow = deferredBurnOutstandingDb(db, userId);
  const deferredBaseline = baseline !== null &&
      typeof intent.coverageBaseline.deferred === "number"
    ? intent.coverageBaseline.deferred : deferredNow;
  const queueNow = consumptionQueueTotals(eco);
  const flightNow = consumptionFlightTotals(eco);
  const queueKindNow = creditKind === "burnUpgrade"
    ? queueNow.upkeep : queueNow.steal;
  const flightKindNow = creditKind === "burnUpgrade"
    ? flightNow.upkeep : flightNow.steal;
  const baselineQueueField = creditKind === "burnUpgrade"
    ? "consumptionQueueUpkeep" : "consumptionQueueSteal";
  const baselineFlightField = creditKind === "burnUpgrade"
    ? "consumptionFlightUpkeep" : "consumptionFlightSteal";
  const queueBaseline = baseline !== null &&
      typeof intent.coverageBaseline[baselineQueueField] ===
        "number"
    ? intent.coverageBaseline[baselineQueueField] : null;
  const flightBaseline = baseline !== null &&
      typeof intent.coverageBaseline[baselineFlightField] ===
        "number"
    ? intent.coverageBaseline[baselineFlightField] : null;
  const queueExclusion = queueBaseline === null
    ? queueKindNow
    : Math.max(0, queueKindNow - queueBaseline);
  const flightExclusion = flightBaseline === null
    ? flightKindNow
    : Math.max(0, flightKindNow - flightBaseline);
  const pendingAtClaim = baseline === null ? 0 : round2(Math.min(
    remainder,
    Math.max(0, pendingKind - baseline -
      Math.max(0, deferredNow - deferredBaseline) -
      queueExclusion - flightExclusion),
    intentCoverageClearableTotal(db, userId, eco)));
  eco.intentCoverageCredits.push({
    intentId: intent.id,
    descriptorType: intent.descriptor?.type || null,
    kind: creditKind,
    baselineKind: baseline,
    amount: remainder,
    cleared: 0,
    pendingAtClaim,
    reportedAfter: 0,
    at: nowMs,
    expiresAt: nowMs + 24 * 3600_000,
  });
  eco.intentCoverageCredits = eco.intentCoverageCredits.slice(-50);
  intent.coverageConsumed = remainder;
  intent.coverageFromStart = round2(fromStart);
  intent.coverageBreakdown = {
    startCredit: round2(fromStart), earned: round2(fromEarned),
    smeltery: round2(fromSmeltery),
    migration: round2(Math.max(0, remainder - fromStart - fromEarned - fromSmeltery)),
  };
  recordPaidSpendCreditDb(db, userId, intent);
  return remainder;
}
function tradeInventoryOf(eco) {
  eco.tradeInventory =
    eco.tradeInventory && typeof eco.tradeInventory === "object"
      ? eco.tradeInventory : {};
  eco.tradeEquipped =
    eco.tradeEquipped && typeof eco.tradeEquipped === "object"
      ? eco.tradeEquipped : {};
  return eco.tradeInventory;
}

/** Retención del log de consumos (ronda 12): un consumo de
 *  equipo aún NO liberado es la única prueba para liberar
 *  exactamente esa copia al desequipar, así que no caduca
 *  por conteo (antes slice(-100) lo borraba si se consumían
 *  100 ítems con el equipo puesto y la copia desequipada ya
 *  no volvía vendible). Se conservan todos los equipados
 *  abiertos —cada uno corresponde a una copia puesta real,
 *  el crecimiento es proporcional a lo que el jugador
 *  tiene puesto— y los últimos 100 cerrados (consumibles
 *  finales y equipos ya liberados) como auditoría. */
const TRADE_CONSUME_LOG_MAX_CLOSED = 100;
function isOpenEquipConsume(rec) {
  return Boolean(rec && rec.equip === true &&
    !rec.released && !rec.refunded);
}
function pruneTradeConsumeLog(log) {
  if (!Array.isArray(log)) return [];
  const keepClosed = new Set(
    log.filter((rec) => !isOpenEquipConsume(rec))
      .slice(-TRADE_CONSUME_LOG_MAX_CLOSED));
  return log.filter((rec) =>
    isOpenEquipConsume(rec) || keepClosed.has(rec));
}

/** Consumo servidor al equipar/usar (v0.289/v0.326 medios
 *  7/9): equipar mueve a puesto; usar un consumible es
 *  FINAL, sin reembolso posterior (el cliente consume antes
 *  de aplicar el efecto local y aborta si esto falla).
 *  Ronda 12: clientConsumeId persistido por el cliente
 *  antes de enviar deduplica el débito (recibo 24 h /
 *  últimos 32 por wallet, ver INVENTORY_CONSUME_RECEIPT_*):
 *  repetir el mismo id+wallet+ítem+equip devuelve el
 *  resultado anterior con el mismo consumeId sin debitar
 *  otra copia. Reusar el id para otro ítem/equip es
 *  conflicto definitivo sin débito (el cliente descarta el
 *  id y genera uno nuevo), nunca se devuelve el resultado
 *  de otro ítem como si este se hubiera consumido. */
function inventoryConsumeDb(db, userId, itemId, equip,
    nowMs = Date.now(), clientConsumeIdRaw = null) {
  const clientConsumeId = validClientConsumeId(clientConsumeIdRaw);
  const ledger = db.balances[userId];
  if (!ledger) return { consumed: false, legacy: true };
  if (clientConsumeId) {
    const receipt = findReceiptDb(db, "inventoryConsumeReceipts",
      userId, clientConsumeId, nowMs,
      INVENTORY_CONSUME_RECEIPT_TTL_MS);
    if (receipt) {
      if (receipt.itemId !== itemId ||
          receipt.equip !== (equip === true))
        return { consumed: false, legacy: false, conflict: true,
          clientConsumeId };
      // Ronda 20 (medio): si ese consumo ya se LIBERÓ
      // (desequipar devolvió la copia a la mochila), repetir
      // el clientConsumeId ya no devuelve el resultado
      // guardado: devolver consumed:true sin debitar dejaba
      // al cliente equipar la copia liberada y venderla a la
      // vez (copia vendible + equipada). Conflicto
      // definitivo: el cliente descarta el id y genera uno
      // nuevo, que debita la copia de verdad. La marca vive
      // en el recibo (la pone inventoryReleaseDb, misma
      // ventana 24 h que el replay) y, para recibos
      // anteriores a esta ronda, en el log de consumos.
      const ecoExisting = ledger.economy &&
          typeof ledger.economy === "object" ? ledger.economy : {};
      const logRec = (Array.isArray(ecoExisting.tradeConsumeLog)
        ? ecoExisting.tradeConsumeLog : []).find((rec) => rec &&
          ((receipt.result && receipt.result.consumeId &&
            rec.id === receipt.result.consumeId) ||
           rec.clientConsumeId === clientConsumeId));
      if (receipt.released || receipt.refunded ||
          (logRec && (logRec.released || logRec.refunded)))
        return { consumed: false, legacy: false, conflict: true,
          released: true, clientConsumeId };
      return { ...structuredClone(receipt.result),
        clientConsumeId, consumeDuplicate: true };
    }
  }
  const finish = (result) => {
    // Poda tras el push: el tope de cerrados es exacto,
    // no 100 + el recién añadido.
    if (result.consumed === true)
      eco.tradeConsumeLog = pruneTradeConsumeLog(eco.tradeConsumeLog);
    if (!clientConsumeId) return result;
    const withId = { ...result, clientConsumeId };
    // Solo el débito se guarda: sin débito no hay nada que
    // deduplicar y re-evaluar al reintentar es seguro.
    if (result.consumed === true)
      storeReceiptDb(db, "inventoryConsumeReceipts", userId,
        clientConsumeId, withId, nowMs,
        INVENTORY_CONSUME_RECEIPT_TTL_MS,
        INVENTORY_CONSUME_RECEIPT_MAX_PER_WALLET,
        { itemId, equip: equip === true });
    return withId;
  };
  const eco = ensureEconomy(ledger);
  const inv = tradeInventoryOf(eco);
  eco.tradeConsumeLog = pruneTradeConsumeLog(eco.tradeConsumeLog);
  eco.tradeNonTradeable = eco.tradeNonTradeable &&
      typeof eco.tradeNonTradeable === "object"
    ? eco.tradeNonTradeable : {};
  eco.tradeDeferredNonTradeable = eco.tradeDeferredNonTradeable &&
      typeof eco.tradeDeferredNonTradeable === "object"
    ? eco.tradeDeferredNonTradeable : {};
  eco.tradeDeferredInventory = eco.tradeDeferredInventory &&
      typeof eco.tradeDeferredInventory === "object"
    ? eco.tradeDeferredInventory : {};
  eco.tradeDeferredEquipped = eco.tradeDeferredEquipped &&
      typeof eco.tradeDeferredEquipped === "object"
    ? eco.tradeDeferredEquipped : {};
  if (!((inv[itemId] || 0) > 0)) {
    // Ronda 9: copia retenida por diferido: equipar la pone
    // como equipo diferido y usarla la consume de verdad
    // (al liquidar no resucita una copia vendible).
    if ((eco.tradeDeferredInventory[itemId] || 0) > 0) {
      eco.tradeDeferredInventory[itemId] -= 1;
      const consumeId = crypto.randomUUID();
      eco.tradeConsumeLog.push({
        id: consumeId, itemId, at: nowMs,
        equip: equip === true, refunded: false,
        final: equip !== true, deferred: true,
        ...(clientConsumeId ? { clientConsumeId } : {}),
      });
      if (equip === true) {
        eco.tradeDeferredEquipped[itemId] =
          (eco.tradeDeferredEquipped[itemId] || 0) + 1;
        eco.tradeEquipped[itemId] =
          (eco.tradeEquipped[itemId] || 0) + 1;
      } else {
        eco.tradeNonTradeable[itemId] = Math.max(
          0, (eco.tradeNonTradeable[itemId] || 0) - 1);
        eco.tradeDeferredNonTradeable[itemId] = Math.max(
          0, (eco.tradeDeferredNonTradeable[itemId] || 0) - 1);
        const held = Object.values(db.burnIntents || {})
          .filter((i) => i && i.userId === userId &&
            i.descriptor && i.descriptor.itemId === itemId &&
            (i.deferredTradeRelease || 0) > 0 &&
            !i.deferredTradeReleased)
          .sort((a, b) =>
            (a.claimedAt || a.createdAt || 0) -
            (b.claimedAt || b.createdAt || 0))[0];
        if (held) held.deferredTradeRelease -= 1;
      }
      return finish({ consumed: true, legacy: false, consumeId,
        deferred: true });
    }
    // v0.311 (run-5, alto A1): un consumo SIN procedencia
    // servidor ya no baja el offset no comerciable.
    return finish({ consumed: false, legacy: true });
  }
  const invBefore = inv[itemId] || 0;
  inv[itemId] -= 1;
  // v0.593 (run-8): si lo que quedaba era todo no
  // comerciable, el consumo baja el offset. Ronda 9: solo
  // la parte NO diferida; bajar el offset diferido dejaba
  // sincronizar la copia retenida como vendible.
  const nonDeferredOffset = Math.max(0,
    (eco.tradeNonTradeable[itemId] || 0) -
      (eco.tradeDeferredNonTradeable[itemId] || 0));
  if (nonDeferredOffset >= invBefore && nonDeferredOffset > 0)
    eco.tradeNonTradeable[itemId] -= 1;
  const consumeId = crypto.randomUUID();
  eco.tradeConsumeLog.push({
    id: consumeId, itemId, at: nowMs,
    equip: equip === true, refunded: false, final: equip !== true,
    ...(clientConsumeId ? { clientConsumeId } : {}),
  });
  if (equip === true)
    eco.tradeEquipped[itemId] = (eco.tradeEquipped[itemId] || 0) + 1;
  return finish({ consumed: true, legacy: false, consumeId });
}
/** Release (v0.326 medios 7/9 + ronda 12 residuales):
 *  - Con consumeId: libera EXACTAMENTE ese consumo de
 *    equipo, una sola vez (puesto -> mochila comerciable;
 *    si la copia sigue retenida por diferido, puesto ->
 *    retenida, nunca vendible antes de liquidar). El
 *    cliente guarda el consumeId por orco+slot al equipar
 *    y lo pasa al desequipar/desterrar, así no se libera
 *    una copia puesta distinta. consumeId ya liberado,
 *    desconocido, de otro jugador (no está en su log) o de
 *    otro ítem: released:false sin acreditar nada. Un
 *    consumible usado (equip=false, final) nunca se
 *    reembolsa por esta vía: reuso infinito y reventa.
 *  - Sin consumeId (equipo legacy anterior al registro):
 *    como hasta ahora, una sola transición puesto ->
 *    mochila/retenida si hay algo puesto. Además marca
 *    liberado el consumo de equipo abierto más antiguo del
 *    ítem (FIFO, el legacy probable): sin eso, liberar
 *    después por ese consumeId movería OTRA copia puesta
 *    a la mochila y duplicaría. */
function inventoryReleaseDb(db, userId, itemId, consumeId,
    nowMs = Date.now()) {
  const ledger = db.balances[userId];
  if (!ledger) return { released: false, legacy: true };
  const eco = ensureEconomy(ledger);
  const inv = tradeInventoryOf(eco);
  eco.tradeDeferredEquipped = eco.tradeDeferredEquipped &&
      typeof eco.tradeDeferredEquipped === "object"
    ? eco.tradeDeferredEquipped : {};
  eco.tradeDeferredInventory = eco.tradeDeferredInventory &&
      typeof eco.tradeDeferredInventory === "object"
    ? eco.tradeDeferredInventory : {};
  eco.tradeConsumeLog = pruneTradeConsumeLog(eco.tradeConsumeLog);
  // Mueve UNA copia puesta a mochila o a retenida diferida.
  // Diferido manda si aún hay copias retenidas puestas: en
  // agregado fungible es la opción conservadora (nada se
  // vuelve vendible antes de liquidar su diferido).
  const moveWornToBag = (preferDeferred) => {
    eco.tradeEquipped[itemId] -= 1;
    if (preferDeferred &&
        (eco.tradeDeferredEquipped[itemId] || 0) > 0) {
      eco.tradeDeferredEquipped[itemId] -= 1;
      eco.tradeDeferredInventory[itemId] =
        (eco.tradeDeferredInventory[itemId] || 0) + 1;
      return true;
    }
    inv[itemId] = (inv[itemId] || 0) + 1;
    return false;
  };
  const markReleased = (rec) => {
    rec.released = true;
    rec.refunded = true;
    rec.releasedAt = nowMs;
    eco.tradeConsumeLog = pruneTradeConsumeLog(eco.tradeConsumeLog);
    // Ronda 20 (medio): marcar también el recibo de
    // idempotencia de ese consumo. El log poda los cerrados
    // a los últimos 100, pero el recibo vive 24 h: sin esta
    // marca, repetir el clientConsumeId tras liberar (y
    // podarse el log) devolvía consumed:true sin debitar y
    // la copia liberada quedaba vendible Y equipada.
    const receipts = db.inventoryConsumeReceipts &&
        typeof db.inventoryConsumeReceipts === "object" &&
        Array.isArray(db.inventoryConsumeReceipts[userId])
      ? db.inventoryConsumeReceipts[userId] : [];
    for (const receipt of receipts) {
      if (receipt &&
          ((rec.clientConsumeId &&
            receipt.id === rec.clientConsumeId) ||
           (receipt.result &&
            receipt.result.consumeId === rec.id))) {
        receipt.released = true;
        receipt.refunded = true;
        receipt.releasedAt = nowMs;
      }
    }
  };
  if (consumeId) {
    const rec = typeof consumeId === "string"
      ? eco.tradeConsumeLog.find((r) => r && r.id === consumeId)
      : null;
    if (!rec || rec.itemId !== itemId)
      return { released: false, final: true };
    if (rec.released || rec.refunded)
      return { released: false, final: true, alreadyReleased: true };
    if (rec.equip !== true || rec.final)
      return { released: false, final: true };
    if (!((eco.tradeEquipped[itemId] || 0) > 0))
      return { released: false, final: true };
    const deferred = moveWornToBag(rec.deferred === true);
    markReleased(rec);
    return deferred
      ? { released: true, deferred: true } : { released: true };
  }
  if ((eco.tradeEquipped[itemId] || 0) > 0) {
    const deferred = moveWornToBag(true);
    const open = eco.tradeConsumeLog.filter((rec) =>
      isOpenEquipConsume(rec) && rec.itemId === itemId);
    const oldest = open.find((rec) =>
      (rec.deferred === true) === deferred) || open[0];
    if (oldest) markReleased(oldest);
    return { released: true };
  }
  return { released: false, legacy: true };
}

// ------------------------------------------------------------
// Sincronización del inventario comerciable (v0.289).
// Antes solo la tienda acreditaba procedencia en servidor
// (claimBurnIntent buyItem): lo ganado en armería,
// laboratorio, caja de bienvenida, cajas sorpresa/cofre o
// botín —y todo lo anterior a v0.255— existía en la mochila
// local pero no en el servidor, y venderlo en CLAN Y
// COMERCIO salía «item_not_in_server_inventory».
// Ahora el cliente sincroniza su mochila + equipo puesto al
// cargar y cada vez que gana un ítem; el servidor acredita
// solo el déficit (local - servidor, contando escrows de
// ventas abiertas) con límites anti-abuso:
//  - v0.311 (auditoría run-5, crítico): declarar la mochila
//    ya no fabrica ítems en wallets nuevas. Solo sincroniza
//    una cuenta con PROGRESO VERIFICABLE en servidor (oro
//    comprado/ganado/fundición/migración/quema/comercio ya
//    registrados aquí, nunca declarado) y antigüedad; la
//    migración legacy es solo para cuentas creadas antes
//    del corte v0.311, UNA sola vez, SIN épico/legendario/
//    mítico declarado, y CONSUME el cupo diario (ese día ya
//    no entra sync diaria encima). Contadores de por vida
//    MONOTÓNICOS (ítems/valor/clase acreditados por sync,
//    nunca bajan ni se reinician al vender o al cambiar el
//    día) con tope de valor de por vida ligado al progreso
//    verificable y la antigüedad: re-declarar tras vender
//    choca con el cupo diario, el high-water y el tope de
//    por vida. Épico/legendario diario exige progreso alto.
//    Con la mochila vacía o sin progreso no se quema la
//    migración (una partida restaurada después aún puede
//    migrar si la cuenta es anterior al corte).
//  - Después, ganancias nuevas: máx. 10 ítems y 110 de
//    valor al día (armería 3/día + laboratorio 4/día +
//    bienvenida/cajas/botín caben), máx. 4 del mismo ítem,
//    épico máx. 1/día y legendario 1/día (armería nv5);
//    mítico nunca: solo tienda/comercio, que ya acreditan
//    procedencia verificada al comprar.
//  - High-water diario por ítem (v0.301): el servidor
//    recuerda el pico de existencias servidor del día y
//    solo acredita por encima de ese pico. Vender (o usar)
//    y volver a declarar la misma mochila el mismo día NO
//    re-acredita nada; al día siguiente la producción nueva
//    entra con los topes diarios de arriba.
//  - Lo comprado con startCredit (oro inicial no redimible)
//    se marca no comerciable al reclamar la compra y la
//    sync lo descuenta de lo declarado: el oro inicial no
//    se convierte en ítem vendible por la puerta de atrás.
// El excedente servidor > local no se debita aquí (una
// entrega de comercio aún sin aplicar a la partida parece
// excedente); equipar/usar debita con inventoryConsume.
const TRADE_ITEM_META = {
  // [valor en oro, tope migración por ítem, clase]
  hacha_tosca: [4, 12, "comun"], amuleto_hueso: [4, 12, "comun"],
  botas_cuero: [4, 12, "comun"], collar_dientes: [4, 12, "comun"],
  colmillo_roto: [4, 12, "comun"], guantes_remendados: [4, 12, "comun"],
  hacha_hierro: [8, 12, "poco_comun"], amuleto_chaman: [8, 12, "poco_comun"],
  botas_rapidas: [8, 12, "poco_comun"], collar_jefe: [8, 12, "poco_comun"],
  colmillo_suerte: [7, 12, "poco_comun"], guantes_obrero: [8, 12, "poco_comun"],
  escudo_hueso: [10, 8, "raro"], tambor_guerra: [8, 8, "raro"],
  hacha_reforzada: [12, 8, "raro"], cetro_cristal: [12, 8, "raro"],
  botas_sombra: [12, 8, "raro"], manto_piel: [12, 8, "raro"],
  hacha_guerra: [18, 2, "epico"], cetro_arcano: [18, 2, "epico"],
  botas_viento: [18, 2, "epico"], manto_jefe: [18, 2, "epico"],
  // Legendario/mítico: tope de migración 0 (v0.301).
  hacha_ancestral: [42, 0, "legendario"], cetro_vacio: [42, 0, "legendario"],
  botas_tormenta: [42, 0, "legendario"], corona_jefe: [42, 0, "legendario"],
  guantes_titan: [42, 0, "legendario"], colmillo_dragon: [42, 0, "legendario"],
  hacha_montana: [95, 0, "mitico"], cetro_estrella: [95, 0, "mitico"],
  botas_vacio: [95, 0, "mitico"], manto_rey: [95, 0, "mitico"],
  pocion_salud: [2, 30, "consumible"], pocion_mayor: [4, 30, "consumible"],
  pocion_vigor: [3, 30, "consumible"], pocion_alegria: [3, 30, "consumible"],
  pocion_produccion: [5, 30, "consumible"],
  elixir_guardia: [5, 30, "consumible"],
  festin_tribu: [8, 30, "consumible"], kit_reparacion: [10, 30, "consumible"],
  antena_imant: [15, 30, "consumible"],
  caja_comida: [3, 30, "consumible"], caja_agua: [3, 30, "consumible"],
};
const TRADE_MIGRATION_MAX_ITEMS = 60;
const TRADE_MIGRATION_MAX_VALUE = 500;
const TRADE_SYNC_DAILY_MAX_ITEMS = 10;
const TRADE_SYNC_DAILY_MAX_VALUE = 110;
const TRADE_SYNC_DAILY_MAX_PER_ITEM = 4;
const TRADE_SYNC_DAILY_MAX_BY_CLASS = { epico: 1, legendario: 1, mitico: 0 };
// v0.311 (run-5): corte de migración legacy. Solo cuentas
// cuyo ledger nació antes de este instante pueden migrar la
// mochila legacy una vez; las nuevas usan la sync diaria con
// progreso verificable. Épico/legendario/mítico nunca migran
// por declaración (tope de migración 0 en TRADE_ITEM_META
// para legendario/mítico y clase bloqueada para épico).
const TRADE_MIGRATION_CUTOFF_MS = Date.parse("2026-12-22T22:00:00Z");
const TRADE_SYNC_MIN_AGE_MS = 24 * 3600_000;
const TRADE_SYNC_MIN_PROGRESS = 10;
const TRADE_SYNC_PROGRESS_BYPASS_AGE = 40;
const TRADE_SYNC_EPIC_MIN_PROGRESS = 50;
const TRADE_SYNC_LEGENDARY_MIN_PROGRESS = 200;

/** Progreso verificable en servidor (v0.311): solo oro que
 *  este servidor ya registró por vías verificadas (compras,
 *  ganado acreditado con allowance, fundición aceptada/
 *  minteada, migración respaldada, quema en cadena y oro de
 *  comercio liquidado). Lo declarado por el cliente en la
 *  sync no suma nada aquí. */
function tradeSyncProgress(ledger, eco) {
  const n = (v) => (typeof v === "number" && Number.isFinite(v)
    ? Math.max(0, v) : 0);
  // v0.326 (medio 10): fuera burnedOnChain bruto y
  // tradeEarnedTotal: quemas reembolsadas y wash-trade entre
  // Sybils inflaban el progreso y multiplicaban el tope de
  // por vida. Lo liberado de comercio ya entra en
  // totalEarned al acreditarse con cupo.
  return round2(
    n(ledger.totalPurchased) + n(ledger.totalEarned) +
    n(eco.smelteryMintedOnChain) + n(eco.pendingSmelteryMint) +
    n(eco.migrationEntitlement) + n(eco.bankMigrationEntitlement),
  );
}
/** Tope de valor acreditado por sync en TODA la vida de la
 *  cuenta (v0.311): crece con el progreso verificable y la
 *  antigüedad, nunca baja. La producción legítima
 *  (armería+laboratorio ~37 de valor/día nominal) cabe si el
 *  jugador también gana oro; una Sybil que solo declara
 *  mochila se queda en el suelo inicial sin poder vender. */
function tradeSyncLifetimeValueCap(ledger, eco, nowMs) {
  const ageDays = Math.max(0, Math.floor(
    (nowMs - (ledger.initialAt || nowMs)) / 86_400_000,
  ));
  return Math.floor(
    60 + 2 * tradeSyncProgress(ledger, eco) +
    5 * Math.min(ageDays, 30),
  );
}

function cleanItemCounts(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [itemId, qty] of Object.entries(raw)) {
    if (!TRADEABLE_ITEMS.has(itemId)) continue;
    // Ronda 21: conteo no finito se descarta (antes
    // Infinity se acotaba a 999 y acreditaba el máximo).
    const n = Number(qty) <= BODY_AMOUNT_MAX
      ? bodyInt(qty, 999) : 0;
    if (n > 0) out[itemId] = n;
  }
  return out;
}

// v0.657: reparación servidor -> local. repairBase es la
// foto CRUDA local { [itemId]: { bag, worn, pieceIds } }
// (solo equipo); serverRepair ofrece addBag + pieceIds
// exactos ya registrados a nombre de la wallet para que
// el cliente restaure copias que el servidor ya contaba
// (p. ej. manto local bag0/eq8/piezas8 frente a servidor
// tradeInventory7/eq8 y registro shop15: addBag7 y las 7
// piezas shop que faltan en local). La oferta nunca crea
// una copia: acuñar solo nombra una copia ya contada en
// authBag/authWorn si el registro está incompleto, nunca
// registra IDs del cliente y no toca tradeHighWater,
// cupos ni contadores de sync.
function cleanRepairCount(v) {
  const n = Number(v);
  return Number.isFinite(n)
    ? Math.max(0, Math.min(9999, Math.floor(n))) : 0;
}
function cleanRepairBase(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return out;
  for (const itemId of Object.keys(ITEM_PIECE_CODE)) {
    const entry = raw[itemId];
    if (!entry || typeof entry !== "object" ||
        Array.isArray(entry)) continue;
    const pieceIds = [];
    const seen = new Set();
    for (const id of (Array.isArray(entry.pieceIds)
        ? entry.pieceIds.slice(0, 1024) : [])) {
      if (!isValidItemPieceId(id, itemId) || seen.has(id))
        continue;
      seen.add(id);
      pieceIds.push(id);
    }
    out[itemId] = {
      bag: cleanRepairCount(entry.bag),
      worn: cleanRepairCount(entry.worn),
      pieceIds,
    };
  }
  return out;
}
function ensureTradeDeferredMaps(eco) {
  eco.tradeNonTradeable =
    eco.tradeNonTradeable && typeof eco.tradeNonTradeable === "object"
      ? eco.tradeNonTradeable : {};
  eco.tradeDeferredNonTradeable =
    eco.tradeDeferredNonTradeable &&
      typeof eco.tradeDeferredNonTradeable === "object"
      ? eco.tradeDeferredNonTradeable : {};
  eco.tradeDeferredInventory =
    eco.tradeDeferredInventory &&
      typeof eco.tradeDeferredInventory === "object"
      ? eco.tradeDeferredInventory : {};
  eco.tradeDeferredEquipped =
    eco.tradeDeferredEquipped &&
      typeof eco.tradeDeferredEquipped === "object"
      ? eco.tradeDeferredEquipped : {};
}
/** Copias autoritativas fuera de escrow: mochila
 *  comerciable + retenida diferida + no comerciable no
 *  diferida (oro inicial), y puesto total (incluye el
 *  diferido, que inventoryConsume suma a tradeEquipped).
 *  Lo escrowed se excluye de authTotal y va aparte. */
function tradeAuthCounts(eco, inv, itemId) {
  ensureTradeDeferredMaps(eco);
  const authBag = cleanRepairCount(inv[itemId]) +
    cleanRepairCount(eco.tradeDeferredInventory[itemId]) +
    Math.max(0,
      cleanRepairCount(eco.tradeNonTradeable[itemId]) -
        cleanRepairCount(
          eco.tradeDeferredNonTradeable[itemId]));
  const authWorn = cleanRepairCount(eco.tradeEquipped[itemId]);
  return { authBag, authWorn, authTotal: authBag + authWorn };
}
const PIECE_SOURCE_PRIORITY = {
  shop: 0, trade: 1, trade_migration: 2,
  sync: 3, sync_migration: 4,
};
function pieceSourcePriority(rec) {
  const p = PIECE_SOURCE_PRIORITY[rec && rec.source];
  return p === undefined ? 5 : p;
}
function sortPieceRecords(records) {
  return records.slice().sort((a, b) =>
    pieceSourcePriority(a) - pieceSourcePriority(b) ||
    (Number(a.at) || 0) - (Number(b.at) || 0) ||
    String(a.id).localeCompare(String(b.id)));
}
function ownPieceRecords(db, userId, itemId) {
  const registry = pieceRegistry(db);
  const owned = [];
  const escrowed = [];
  for (const rec of Object.values(registry)) {
    if (!rec || rec.itemId !== itemId ||
        String(rec.owner || "").toLowerCase() !== userId)
      continue;
    if (rec.status === "owned") owned.push(rec);
    else if (rec.status === "escrowed") escrowed.push(rec);
  }
  return { owned, escrowed,
    count: owned.length + escrowed.length };
}
/** v0.657: techo del registro. Si owned+escrowed supera
 *  las copias autoritativas (authTotal + escrowed), las
 *  piezas sync/sync_migration sobrantes salen de owned
 *  (void: dejan de contar como evidencia del validador)
 *  conservando shop/trade y los IDs presentes en la
 *  partida servidor. Nunca se marca una escrowed: su
 *  listing sigue vivo. */
function repairSyncPieceExcessDb(db, userId, eco, inv,
    escrowed, serverSave, nowMs) {
  const savePieceIds = new Set(
    (serverSave && Array.isArray(serverSave.itemPieces)
      ? serverSave.itemPieces : [])
      .map((p) => p && p.id)
      .filter((id) => typeof id === "string"));
  let voided = 0;
  for (const itemId of Object.keys(ITEM_PIECE_CODE)) {
    const { authTotal } = tradeAuthCounts(eco, inv, itemId);
    const serverTotal = authTotal + (escrowed[itemId] || 0);
    const { owned, count } = ownPieceRecords(db, userId, itemId);
    let excess = count - serverTotal;
    if (excess <= 0) continue;
    const candidates = owned
      .filter((rec) =>
        (rec.source === "sync" ||
          rec.source === "sync_migration") &&
        !savePieceIds.has(rec.id))
      .sort((a, b) =>
        (Number(b.at) || 0) - (Number(a.at) || 0) ||
        String(b.id).localeCompare(String(a.id)));
    for (const rec of candidates) {
      if (excess <= 0) break;
      rec.status = "void";
      rec.voidedAt = nowMs;
      rec.voidReason = "sync_excess";
      rec.updatedAt = nowMs;
      excess--;
      voided++;
    }
  }
  return voided;
}
/** Oferta serverRepair tras acreditar déficits y antes
 *  de registrar propuestas. Doble cap de addBag: un
 *  equipar/desequipar pendiente (mismo total local que
 *  autoritativo, distinta mochila) da addBag0. Solo
 *  entran ítems con addBag>0 o piezas que faltan; tras
 *  aplicar la oferta, la siguiente sync ofrece {}.
 *  Devuelve también los IDs ya asignados en local/oferta
 *  para que el registro de propuestas no mapee dos
 *  copias al mismo ID en esta sync. */
function buildServerRepairDb(db, userId, eco, inv,
    escrowed, repairBase, nowMs) {
  const serverRepair = {};
  const assignedPieceIds = new Set();
  for (const base of Object.values(repairBase))
    for (const id of base.pieceIds) assignedPieceIds.add(id);
  let minted = 0;
  for (const [itemId, base] of Object.entries(repairBase)) {
    const { authBag, authWorn, authTotal } =
      tradeAuthCounts(eco, inv, itemId);
    const localTotal = base.bag + base.worn;
    const addBag = Math.min(
      Math.max(0, authBag - base.bag),
      Math.max(0, authTotal - localTotal));
    const missingPieces = Math.max(0,
      Math.min(authTotal, localTotal + addBag) -
        base.pieceIds.length);
    if (addBag <= 0 && missingPieces <= 0) continue;
    const localIds = new Set(base.pieceIds);
    const { owned, count } = ownPieceRecords(db, userId, itemId);
    const pieceIds = sortPieceRecords(owned)
      .filter((rec) => !localIds.has(rec.id))
      .slice(0, missingPieces)
      .map((rec) => rec.id);
    // Acuñar solo si el registro está incompleto frente a
    // las copias ya contadas (owned+escrowed < authTotal
    // + escrowed): nombra la copia, no crea otra.
    let mintedHere = 0;
    while (pieceIds.length < missingPieces &&
        count + mintedHere <
          authTotal + (escrowed[itemId] || 0) &&
        minted < 1024) {
      pieceIds.push(mintItemPiece(db, itemId, userId,
        "sync_migration", nowMs));
      minted++;
      mintedHere++;
    }
    for (const id of pieceIds) assignedPieceIds.add(id);
    serverRepair[itemId] = {
      addBag,
      pieceIds,
      targetBag: base.bag + addBag,
      targetTotal: localTotal + addBag,
      authBag,
      authWorn,
      escrowed: escrowed[itemId] || 0,
      base: { bag: base.bag, worn: base.worn,
        pieceIds: base.pieceIds.slice() },
    };
  }
  return { serverRepair, assignedPieceIds };
}

/** Acredita en el inventario servidor el déficit de la
 *  mochila local (v0.289). Devuelve lo acreditado y el
 *  inventario resultante; idempotente si no hay déficit.
 *  Ronda 12: clientSyncId deduplica la sync absoluta
 *  (recibo 24 h / últimos 8 por wallet, ver
 *  INVENTORY_SYNC_RECEIPT_*): repetir el mismo id+wallet
 *  con los mismos conteos devuelve el estado/resultado
 *  guardado sin re-acreditar ni consumir cupos otra vez.
 *  Reusar el id con conteos distintos tampoco acredita
 *  bajo la clave vieja (devuelve lo guardado con
 *  conflict:true; la siguiente sync con id nuevo acredita
 *  lo nuevo). Sin clientSyncId, como hasta ahora. */
function syncTradeInventoryDb(db, userId, body, nowMs = Date.now(), opts = {}) {
  const clientSyncId = validClientSyncId(body && body.clientSyncId);
  const ledger = db.balances[userId];
  if (!ledger)
    throw new Error(
      "sync_required: tu partida aún se está sincronizando; espera unos segundos e inténtalo de nuevo",
    );
  const eco = ensureEconomy(ledger);
  // Ronda 18: esta sync también recibe la partida:
  // fold/observación antes de acreditar inventario.
  if (opts.serverSave)
    observeSaveDb(db, userId, opts.serverSave, nowMs);
  const inv = tradeInventoryOf(eco);
  eco.tradeEscrows = eco.tradeEscrows && typeof eco.tradeEscrows === "object"
    ? eco.tradeEscrows : {};
  const bag = cleanItemCounts(body && body.inventory);
  const worn = cleanItemCounts(body && body.equipped);
  const proposedPieces = (Array.isArray(body && body.pieces)
    ? body.pieces : [])
    .filter((x) => x && typeof x.id === "string" &&
      ITEM_PIECE_CODE[x.itemId])
    .slice(0, 512);
  const repairBase = cleanRepairBase(body && body.repairBase);
  const countsFingerprint = clientSyncId
    ? JSON.stringify([bag, worn].map((counts) =>
        Object.fromEntries(Object.entries(counts).sort()))
        .concat([proposedPieces.map((x) => x.id).sort(),
          Object.fromEntries(Object.entries(repairBase)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([itemId, base]) => [itemId, {
              bag: base.bag, worn: base.worn,
              pieceIds: base.pieceIds.slice().sort(),
            }]))]))
    : null;
  if (clientSyncId) {
    const receipt = findReceiptDb(db, "tradeInventorySyncReceipts",
      userId, clientSyncId, nowMs, INVENTORY_SYNC_RECEIPT_TTL_MS);
    if (receipt)
      return { serverRepair: {}, repairDeferred: false,
        ...structuredClone(receipt.result), clientSyncId,
        syncDuplicate: true,
        ...(receipt.fingerprint !== countsFingerprint
          ? { conflict: true } : {}) };
  }
  const localTotal = {};
  for (const itemId of TRADEABLE_ITEMS) {
    const n = (bag[itemId] || 0) + (worn[itemId] || 0);
    if (n > 0) localTotal[itemId] = n;
  }
  // v0.460 (run-7 #34): lo declarado no supera lo que la
  // partida guardada en servidor contiene (mochila + equipo).
  // Sin partida servidor (con Supabase) no se acredita nada.
  if (opts.requireServerSave && !opts.serverSave) {
    // Sin recibo: no se acreditó nada; reintentar con el
    // mismo clientSyncId cuando haya partida re-evalúa.
    // v0.657: sin partida servidor (Supabase) la
    // reparación se difiere sin oferta: sin la partida no
    // se sabe qué IDs conservar ni qué falta en local.
    return {
      inventory: { ...inv }, equipped: { ...eco.tradeEquipped },
      credited: {}, creditedItems: 0, migrated: false,
      migrationDone: Boolean(eco.tradeInventoryMigratedAt),
      progressRequired: true,
      serverRepair: {}, repairDeferred: true,
      pieceMap: {}, registeredPieces: [],
      ...(clientSyncId ? { clientSyncId } : {}),
    };
  }
  if (opts.serverSave) {
    const saveCounts = {};
    const inv0 = opts.serverSave.inventory &&
      typeof opts.serverSave.inventory === "object"
      ? opts.serverSave.inventory : {};
    for (const [itemId, qty] of Object.entries(inv0))
      saveCounts[itemId] = (saveCounts[itemId] || 0) +
        bodyInt(qty, 999);
    for (const orc of opts.serverSave.orcs || []) {
      for (const itemId of Object.values(orc?.equip || {}))
        if (itemId) saveCounts[itemId] = (saveCounts[itemId] || 0) + 1;
    }
    for (const itemId of Object.keys(localTotal))
      localTotal[itemId] = Math.min(
        localTotal[itemId], saveCounts[itemId] || 0);
  }
  const escrowed = {};
  for (const rec of Object.values(eco.tradeEscrows)) {
    if (rec && rec.status === "escrowed" && TRADEABLE_ITEMS.has(rec.itemId))
      escrowed[rec.itemId] = (escrowed[rec.itemId] || 0) + 1;
  }
  // v0.311 (run-5, crítico): progreso verificable o nada.
  // Una wallet nueva que declara una mochila inventada ya no
  // acredita ni un ítem vendible; la migración legacy solo
  // existe para cuentas anteriores al corte y con progreso.
  const progress = tradeSyncProgress(ledger, eco);
  const accountAgeMs = nowMs - (ledger.initialAt || nowMs);
  const hasProgress =
    progress >= TRADE_SYNC_PROGRESS_BYPASS_AGE ||
    (accountAgeMs >= TRADE_SYNC_MIN_AGE_MS &&
      progress >= TRADE_SYNC_MIN_PROGRESS);
  const migrationEligible = !eco.tradeInventoryMigratedAt &&
    (ledger.initialAt || nowMs) < TRADE_MIGRATION_CUTOFF_MS;
  const migrating = migrationEligible && hasProgress;
  if (!hasProgress) {
    // v0.657: sin progreso no se acredita ni se registran
    // propuestas, pero la oferta de reparación sí sale
    // (restaurar copias ya contadas no fabrica nada) y
    // sin tocar tradeHighWater/cupos/contadores: por eso
    // va antes del reset diario. Sin recibo: reintentar
    // re-evalúa.
    repairSyncPieceExcessDb(db, userId, eco, inv, escrowed,
      opts.serverSave || null, nowMs);
    const { serverRepair } = buildServerRepairDb(
      db, userId, eco, inv, escrowed, repairBase, nowMs);
    return {
      inventory: { ...inv },
      equipped: { ...eco.tradeEquipped },
      credited: {},
      creditedItems: 0,
      migrated: false,
      migrationDone: Boolean(eco.tradeInventoryMigratedAt),
      progressRequired: true,
      serverRepair, repairDeferred: false,
      pieceMap: {}, registeredPieces: [],
      ...(clientSyncId ? { clientSyncId } : {}),
    };
  }
  const day = utcDayKey(nowMs);
  if (eco.tradeSyncDay !== day) {
    eco.tradeSyncDay = day;
    eco.tradeSyncToday = {};
    eco.tradeSyncTodayItems = 0;
    eco.tradeSyncTodayValue = 0;
    // High-water diario (v0.301): pico servidor del día.
    eco.tradeHighWater = {};
  }
  eco.tradeHighWater =
    eco.tradeHighWater && typeof eco.tradeHighWater === "object"
      ? eco.tradeHighWater : {};
  eco.tradeNonTradeable =
    eco.tradeNonTradeable && typeof eco.tradeNonTradeable === "object"
      ? eco.tradeNonTradeable : {};
  eco.tradeSyncToday = eco.tradeSyncToday && typeof eco.tradeSyncToday === "object"
    ? eco.tradeSyncToday : {};
  // Contadores monotónicos de por vida (v0.311): nunca bajan
  // ni se reinician; vender/consumir/cambiar de día no los
  // devuelve. El tope de valor de por vida se liga al
  // progreso verificable (ver tradeSyncLifetimeValueCap).
  eco.tradeSyncLifetime =
    eco.tradeSyncLifetime && typeof eco.tradeSyncLifetime === "object"
      ? eco.tradeSyncLifetime : {};
  eco.tradeSyncLifetimeByClass =
    eco.tradeSyncLifetimeByClass &&
    typeof eco.tradeSyncLifetimeByClass === "object"
      ? eco.tradeSyncLifetimeByClass : {};
  const lifetimeValueLeft = Math.max(0,
    tradeSyncLifetimeValueCap(ledger, eco, nowMs) -
    (eco.tradeSyncLifetimeValue || 0));
  let itemsLeft = migrating
    ? TRADE_MIGRATION_MAX_ITEMS
    : Math.max(0, TRADE_SYNC_DAILY_MAX_ITEMS - (eco.tradeSyncTodayItems || 0));
  let valueLeft = Math.min(
    migrating
      ? TRADE_MIGRATION_MAX_VALUE
      : Math.max(0, TRADE_SYNC_DAILY_MAX_VALUE - (eco.tradeSyncTodayValue || 0)),
    lifetimeValueLeft,
  );
  const credited = {};
  let creditedItems = 0;
  let creditedValue = 0;
  // Primero lo de menos valor: si los topes cortan, el jugador
  // conserva vendible lo común y no pierde lo básico por un
  // mítico declarado al principio.
  const deficits = Object.entries(localTotal)
    .map(([itemId, local]) => {
      const serverTotal = (inv[itemId] || 0) +
        (eco.tradeEquipped[itemId] || 0) + (escrowed[itemId] || 0);
      // El pico del día incluye lo acreditado por vías
      // verificadas (tienda/comercio) ya presente en servidor.
      const highWater = Math.max(
        eco.tradeHighWater[itemId] || 0, serverTotal,
      );
      eco.tradeHighWater[itemId] = highWater;
      // startCredit no sincronizable: lo comprado con oro
      // inicial se resta de lo declarado (v0.301; el offset
      // ya no baja por consumo declarado, v0.311).
      const eligible = Math.max(
        0, local - (eco.tradeNonTradeable[itemId] || 0),
      );
      return { itemId, deficit: eligible - highWater };
    })
    .filter((d) => d.deficit > 0)
    .sort((a, b) =>
      (TRADE_ITEM_META[a.itemId]?.[0] || 0) -
      (TRADE_ITEM_META[b.itemId]?.[0] || 0));
  for (const { itemId, deficit } of deficits) {
    const meta = TRADE_ITEM_META[itemId];
    if (!meta || itemsLeft <= 0 || valueLeft <= 0) continue;
    const [value, migrationCap, klass] = meta;
    let cap = deficit;
    if (migrating) {
      // Sin épico/legendario/mítico declarado (v0.311): la
      // migración legacy solo acredita común..raro y
      // consumibles; lo alto solo entra por tienda/comercio
      // verificados o sync diaria con progreso alto.
      if (klass === "epico" || klass === "legendario" ||
          klass === "mitico") continue;
      cap = Math.min(cap, migrationCap);
    } else {
      if (klass === "epico" &&
          progress < TRADE_SYNC_EPIC_MIN_PROGRESS) continue;
      if (klass === "legendario" &&
          progress < TRADE_SYNC_LEGENDARY_MIN_PROGRESS) continue;
      cap = Math.min(cap, TRADE_SYNC_DAILY_MAX_PER_ITEM -
        (eco.tradeSyncToday[itemId] || 0));
      const classCap = TRADE_SYNC_DAILY_MAX_BY_CLASS[klass];
      if (classCap !== undefined) {
        const classToday = Object.entries(eco.tradeSyncToday)
          .filter(([id]) => TRADE_ITEM_META[id]?.[2] === klass)
          .reduce((sum, [, n]) => sum + (Number(n) || 0), 0);
        cap = Math.min(cap, classCap - classToday);
      }
    }
    cap = Math.min(cap, itemsLeft, Math.floor(valueLeft / value));
    if (cap <= 0) continue;
    // Lo puesto se acredita como puesto y el resto a la
    // mochila: vender exige mochila, equipar ya lo tiene.
    const wornDeficit = Math.max(0,
      (worn[itemId] || 0) - (eco.tradeEquipped[itemId] || 0));
    const toWorn = Math.min(cap, wornDeficit);
    const toBag = cap - toWorn;
    if (toWorn > 0)
      eco.tradeEquipped[itemId] = (eco.tradeEquipped[itemId] || 0) + toWorn;
    if (toBag > 0) inv[itemId] = (inv[itemId] || 0) + toBag;
    credited[itemId] = cap;
    eco.tradeHighWater[itemId] = Math.max(
      eco.tradeHighWater[itemId] || 0,
      (inv[itemId] || 0) + (eco.tradeEquipped[itemId] || 0) +
        (escrowed[itemId] || 0),
    );
    creditedItems += cap;
    creditedValue += cap * value;
    itemsLeft -= cap;
    valueLeft -= cap * value;
    // La migración CONSUME el cupo diario (v0.311): lo
    // migrado hoy cuenta en tradeSyncToday y la sync diaria
    // de hoy ya no acredita encima. Y todo lo acreditado
    // suma a los contadores monotónicos de por vida.
    eco.tradeSyncToday[itemId] = (eco.tradeSyncToday[itemId] || 0) + cap;
    eco.tradeSyncTodayItems = (eco.tradeSyncTodayItems || 0) + cap;
    eco.tradeSyncTodayValue = (eco.tradeSyncTodayValue || 0) + cap * value;
    eco.tradeSyncLifetime[itemId] =
      (eco.tradeSyncLifetime[itemId] || 0) + cap;
    eco.tradeSyncLifetimeByClass[klass] =
      (eco.tradeSyncLifetimeByClass[klass] || 0) + cap;
    eco.tradeSyncLifetimeItems =
      (eco.tradeSyncLifetimeItems || 0) + cap;
    eco.tradeSyncLifetimeValue =
      (eco.tradeSyncLifetimeValue || 0) + cap * value;
  }
  const localItems = Object.values(localTotal)
    .reduce((sum, n) => sum + n, 0);
  let migratedNow = false;
  if (migrating && localItems > 0) {
    eco.tradeInventoryMigratedAt = nowMs;
    eco.tradeInventoryMigrationItems = creditedItems;
    eco.tradeInventoryMigrationValue = creditedValue;
    migratedNow = true;
  }
  eco.tradeInventorySyncedAt = nowMs;
  // v0.657: primero se repara el exceso sync del registro
  // y se construye la oferta serverRepair (tras acreditar
  // déficits, antes de registrar propuestas; nunca se
  // registran IDs del cliente en la reparación).
  repairSyncPieceExcessDb(db, userId, eco, inv, escrowed,
    opts.serverSave || null, nowMs);
  const { serverRepair, assignedPieceIds } =
    buildServerRepairDb(db, userId, eco, inv, escrowed,
      repairBase, nowMs);
  // v0.620/v0.657: registro de piezas exactas con techo.
  // Antes de registrar propuestas se cuenta
  // owned+escrowed por ítem: un ID ya propio vuelve sin
  // cambios; uno desconocido solo se registra si
  // owned+escrowed < serverTotal (authTotal + escrowed);
  // con el techo alcanzado no se acuña y se mapea en
  // pieceMap a un ID owned existente no asignado en esta
  // sync. Sin resurrección: una pieza sold/consumed/void
  // propuesta se trata como desconocida (mapeo a owned
  // libre o registro nuevo solo bajo techo), nunca se
  // reactiva. Así la sync ya no acuña duplicadas que
  // inflan el registro (~doble) ni la evidencia del
  // validador de guardado.
  const pieceMap = {};
  const registeredPieces = [];
  {
    const registry = pieceRegistry(db);
    const serverTotalOf = (itemId) =>
      tradeAuthCounts(eco, inv, itemId).authTotal +
        (escrowed[itemId] || 0);
    const freeOwnedId = (itemId) => {
      const free = sortPieceRecords(
        ownPieceRecords(db, userId, itemId).owned)
        .find((rec) => !assignedPieceIds.has(rec.id));
      return free ? free.id : null;
    };
    const proposedByItem = {};
    const seenProposedIds = new Set();
    for (const piece of proposedPieces) {
      if (seenProposedIds.has(piece.id)) continue;
      seenProposedIds.add(piece.id);
      const cap = localTotal[piece.itemId] || 0;
      proposedByItem[piece.itemId] =
        (proposedByItem[piece.itemId] || 0) + 1;
      if (proposedByItem[piece.itemId] > cap) continue;
      const existing = registry[piece.id];
      if (existing &&
          String(existing.owner || "").toLowerCase() === userId &&
          existing.itemId === piece.itemId &&
          (existing.status === "owned" ||
            existing.status === "escrowed")) {
        assignedPieceIds.add(piece.id);
        registeredPieces.push(
          { id: piece.id, itemId: piece.itemId });
        continue;
      }
      let registered = null;
      if (ownPieceRecords(db, userId, piece.itemId).count <
          serverTotalOf(piece.itemId)) {
        if (isValidItemPieceId(piece.id, piece.itemId) &&
            !existing) {
          registry[piece.id] = { id: piece.id,
            itemId: piece.itemId, owner: userId,
            status: "owned", source: "sync",
            at: nowMs, updatedAt: nowMs };
          registered = piece.id;
        } else {
          registered = mintItemPiece(db, piece.itemId,
            userId, "sync", nowMs);
        }
      } else {
        registered = freeOwnedId(piece.itemId);
      }
      if (!registered) continue;
      assignedPieceIds.add(registered);
      if (registered !== piece.id)
        pieceMap[piece.id] = registered;
      registeredPieces.push(
        { id: registered, itemId: piece.itemId });
    }
    // Nombrar copias que el cliente ya tiene (total local
    // declarado o targetTotal de la reparación) si el
    // registro sigue incompleto; nunca por encima de
    // serverTotal ni de lo que el cliente puede guardar
    // (piezas <= mochila + puesto tras la oferta).
    let minted = 0;
    for (const itemId of Object.keys(ITEM_PIECE_CODE)) {
      const base = repairBase[itemId];
      const clientHold = base
        ? Math.max(localTotal[itemId] || 0,
            base.bag + base.worn +
              (serverRepair[itemId]?.addBag || 0))
        : (localTotal[itemId] || 0);
      const target = Math.min(serverTotalOf(itemId),
        clientHold);
      let { count } = ownPieceRecords(db, userId, itemId);
      while (count < target && minted < 120) {
        const id = mintItemPiece(db, itemId, userId,
          "sync_migration", nowMs);
        assignedPieceIds.add(id);
        registeredPieces.push({ id, itemId });
        count++;
        minted++;
      }
    }
  }
  // v0.621: registro de IDs de misión/sala/orco que ya
  // constan en la partida servidor guardada.
  const entityRegistration = registerEntityIdsDb(
    db, userId, body && body.entityIds,
    opts.serverSave || null, nowMs);
  const result = {
    inventory: { ...inv },
    equipped: { ...eco.tradeEquipped },
    credited,
    creditedItems,
    migrated: migratedNow,
    migrationDone: Boolean(eco.tradeInventoryMigratedAt),
    progressRequired: false,
    serverRepair, repairDeferred: false,
    pieceMap,
    registeredPieces,
    entityIdMap: entityRegistration.entityIdMap,
    registeredEntities: entityRegistration.registered,
    ...(clientSyncId ? { clientSyncId } : {}),
  };
  if (clientSyncId)
    storeReceiptDb(db, "tradeInventorySyncReceipts", userId,
      clientSyncId, result, nowMs,
      INVENTORY_SYNC_RECEIPT_TTL_MS,
      INVENTORY_SYNC_RECEIPT_MAX_PER_WALLET,
      { fingerprint: countsFingerprint });
  return result;
}

/** Partida guardada en servidor (v0.460, run-7 #31/#32/#34):
 *  ledger de actividad validado por plausibilidad en save.js.
 *  Null si no hay Supabase/fila o no se puede leer. */
async function fetchListingSeller(listingId, deps = {}) {
  if (!/^lst_[0-9a-f]{16}$/.test(listingId)) return null;
  const cfg = supabaseConfig();
  try {
    const { row, missing } = await supabaseDocRead(cfg, "social");
    if (missing || !row) return null;
    const doc = row.doc;
    const listing = doc && doc.listings && doc.listings[listingId];
    return listing && /^0x[0-9a-f]{40}$/.test(listing.seller || "")
      ? listing.seller : null;
  } catch { return null; }
}
async function fetchServerSave(userId, deps = {}) {
  if (deps.serverSave !== undefined) return deps.serverSave;
  const cfg = supabaseConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/ghorzun_saves?wallet=ilike.${encodeURIComponent(userId)}&select=wallet,state,version,updated_at`,
      { headers: supabaseDocHeaders(cfg),
        signal: AbortSignal.timeout(8000), redirect: "error" });
    if (!res.ok) return null;
    const rows = await res.json().catch(() => []);
    // v0.593 (run-8): misma selección que save.js: wallet
    // exacta en minúsculas primero y score dominante.
    const scored = (Array.isArray(rows) ? rows : [])
      .filter((r) => r && typeof r.state === "string")
      .map((r) => {
        let score = 0;
        try {
          const st = JSON.parse(r.state);
          score = (st.level || 0) * 100000 +
            ((st.orcs || []).length) * 1000 +
            ((st.cells || []).filter(Boolean).length) * 10;
        } catch { score = 0; }
        return { r, score, exact: r.wallet === userId };
      })
      .sort((a, b) =>
        (b.exact - a.exact) || (b.score - a.score) ||
        ((Number(b.r.version) || 0) - (Number(a.r.version) || 0)));
    const row = scored.length &&
        (scored[0].exact || scored.length === 1 ||
          scored[0].score > (scored[1]?.score || 0) + 50000)
      ? scored[0].r : null;
    if (!row || typeof row.state !== "string") return null;
    const parsed = JSON.parse(row.state);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch { return null; }
}
/** Allowance diario de gasto que queda hoy (v0.473):
 *  spentOn es interno sin getter, así que se simula
 *  spendGold con eth_call desde el jugador. Si el importe
 *  entero cabe, devuelve ese importe (tope 1.000/firma);
 *  si revierte CapExceeded, busca el máximo firmable por
 *  bisección a céntimos. Null si no se puede saber (RPC
 *  caído, saldo insuficiente, pausa): manda el flujo de
 *  siempre y la estimación de gas del cliente protege la
 *  firma. Es solo orientativo: el contrato impone el tope. */
async function fetchSpendAllowance(userId, descriptor, amount, deps = {}) {
  const bank = activeBankAddress();
  if (!bank || !(amount > 0) || !descriptor) return null;
  const category = descriptor.type === "buyItem" ? 0
    : descriptor.type === "build" || descriptor.type === "floorBreak" ||
        descriptor.type === "upgrade" ? 1 : 2;
  const itemCount = descriptor.type === "buyItem"
    ? Math.min(5, Math.max(1, Math.floor(descriptor.qty) || 1)) : 1;
  const refId = crypto.randomBytes(32).toString("hex");
  const hiCents = Math.floor(Math.min(amount, 1000) * 100);
  if (hiCents <= 0) return 0;
  // v0.507 (captura del usuario: compró 1 Hacha de la
  // montaña por 95 y ya no dejó comprar más): con el tope
  // diario casi agotado (quedaban 7 de 2.000) la simulación
  // anterior probaba los 3 RPC en CADA paso de la bisección
  // —un revert CapExceeded se trataba como fallo del
  // endpoint y se seguía con el siguiente, incluido uno que
  // agota su plan gratuito—: tardaba >17 s y, si el último
  // error no traía el selector, devolvía null. La intención
  // nacía entonces por los 95 enteros y la firma revertía
  // con error genérico, sin diferir el resto. Ahora cada
  // endpoint se prueba solo: el primero que responde de
  // forma definitiva (éxito o revert CapExceeded) manda y
  // la bisección sigue en ese mismo endpoint; solo un error
  // inconcluyente (timeout, rate limit) pasa al siguiente.
  const urls = Array.isArray(deps.rpcUrls) && deps.rpcUrls.length
    ? deps.rpcUrls : GOLD_CONFIG.rpcUrls;
  const simulateOn = async (url, cents) => {
    const data = selectorOf("spendGold(uint256,uint8,uint8,bytes32)") +
      wordHex(BigInt(cents) * 10n ** 16n) +
      wordHex(category) + wordHex(itemCount) + refId;
    await rpc("eth_call", [
      { from: lower(userId), to: bank, data }, "latest",
    ], { ...deps, rpcUrls: [url], rpcSingle: true,
      rpcTimeoutMs: deps.rpcTimeoutMs ?? 5000 });
  };
  const isCap = (error) =>
    /0xa4875a49/.test(String(error && error.message || error));
  for (const url of urls) {
    try {
      await simulateOn(url, hiCents);
      return hiCents / 100;
    } catch (error) {
      if (!isCap(error)) continue;
    }
    let lo = 0;
    let hi = hiCents;
    let conclusive = true;
    for (let i = 0; i < 18 && hi - lo > 1; i++) {
      const mid = Math.floor((lo + hi) / 2);
      try {
        await simulateOn(url, mid);
        lo = mid;
      } catch (error) {
        if (!isCap(error)) { conclusive = false; break; }
        hi = mid;
      }
    }
    if (conclusive) return lo / 100;
  }
  return null;
}

function createBurnIntentDb(db, userId, body, nowMs = Date.now(), opts = {}) {
  const kind = String(body.kind || "");
  // Ronda 21: importe de acción no finito/absurdo se
  // rechaza entero (no se convierte a 0: una intención con
  // onChainAmount Infinity no nace con otros términos).
  const amount = round2(bodyAmount(body.amount));
  const requestedOnChain = round2(bodyAmount(body.onChainAmount));
  if (Number(body.amount) > BODY_AMOUNT_MAX ||
      Number(body.onChainAmount) > BODY_AMOUNT_MAX)
    throw new Error("bad_burn_intent");
  const descriptor = sanitizeBurnDescriptor(body.descriptor);
  if (!BURN_KINDS.has(kind) || !(amount > 0) || amount > 10000 ||
      requestedOnChain > amount || !descriptor ||
      kind !== burnKindForDescriptor(descriptor))
    throw new Error("bad_burn_intent");
  // Precio del servidor (v0.220).
  const priceRange = burnDescriptorPriceRange(descriptor);
  if (!priceRange || amount < priceRange[0] - 0.001 ||
      amount > priceRange[1] + 0.001)
    throw new Error("bad_burn_intent_price");
  // Comercio (v0.255): el precio entero se quema en el Banco
  // (spendGold) ligado a listing/vendedor/ítem; nada de
  // cobertura off-chain para pagar a otro jugador.
  if (descriptor.type === "trade" &&
      (kind !== "burnItem" || descriptor.seller === userId ||
       Math.abs(amount - descriptor.priceGold) > 0.001 ||
       Math.abs(requestedOnChain - descriptor.priceGold) > 0.001))
    throw new Error("bad_burn_intent_price");
  const ledger = db.balances[userId];
  if (!ledger) throw new Error("sync_required");
  // Precio exacto variable (v0.326, medio 48).
  let shopOwnedSeed = null;
  if (descriptor.type === "buyItem" &&
      SHOP_GROWTH_ITEMS[descriptor.itemId]) {
    const eco0 = ensureEconomy(ledger);
    const known = eco0.shopPurchases &&
      typeof eco0.shopPurchases[descriptor.itemId] === "number"
      ? eco0.shopPurchases[descriptor.itemId] : null;
    if (known !== null) {
      const exact = shopGrowthExactTotal(
        descriptor.itemId, known, descriptor.qty);
      if (exact === null || Math.abs(amount - exact) > 0.001)
        throw new Error("bad_burn_intent_price");
    } else {
      // v0.460 (run-7 #32): sin contador servidor no se siembra
      // desde el importe declarado (reset a precio base). Solo
      // cuentas nacidas tras el tracking (initialAt reciente y
      // sin compras de tienda previas) empiezan en 0; el resto
      // se siembra conservadoramente en el nivel que casa con
      // el importe SOLO si es el máximo posible, o se rechaza
      // pidiendo sync. En la práctica: semilla = nivel exacto
      // más alto compatible, nunca el más bajo.
      const maxStacks = SHOP_GROWTH_ITEMS[descriptor.itemId][2];
      // Ronda 11 (bajo-medio): upgrades presente sin el ítem
      // es 0 legítimo verificable; partida ausente o sin
      // upgrades no verifica nada.
      const saveUpgrades = opts.serverSave &&
        opts.serverSave.upgrades &&
        typeof opts.serverSave.upgrades === "object" &&
        !Array.isArray(opts.serverSave.upgrades)
        ? opts.serverSave.upgrades : null;
      const saveOwned = saveUpgrades
        ? (typeof saveUpgrades[descriptor.itemId] === "number" &&
            Number.isFinite(saveUpgrades[descriptor.itemId])
            ? Math.max(0, Math.floor(saveUpgrades[descriptor.itemId]))
            : 0)
        : null;
      if (saveOwned !== null) {
        const exact = shopGrowthExactTotal(
          descriptor.itemId, saveOwned, descriptor.qty);
        if (exact === null || Math.abs(amount - exact) > 0.001)
          throw new Error("bad_burn_intent_price");
        shopOwnedSeed = saveOwned;
      }
      const matches = [];
      for (let owned = 0; owned + descriptor.qty <= maxStacks; owned++)
        if (shopGrowthExactTotal(descriptor.itemId, owned,
            descriptor.qty) === amount) matches.push(owned);
      if (saveOwned === null && !matches.length)
        throw new Error("bad_burn_intent_price");
      // Cuenta pre-tracking con progreso: el primer precio
      // base no se acepta como semilla 0 si ya compró tienda.
      const boughtShop = eco0.shopPurchases &&
        Object.keys(eco0.shopPurchases).length > 0;
      if (saveOwned === null && opts.variablePriceStrict === true) {
        // Ronda 11: con Supabase y sin contador servidor ni
        // saveOwned verificable, la semilla ya no sale del
        // importe declarado. Solo una cuenta nueva sin
        // progreso siembra en 0 (y solo al precio base); el
        // resto se rechaza pidiendo sync de la partida.
        const newNoProgress =
          nowMs - (ledger.initialAt || nowMs) < 24 * 3600_000 &&
          !boughtShop && !ledgerHasProgress(ledger);
        if (!newNoProgress || !matches.includes(0))
          throw new Error(
            "sync_required: sincroniza tu partida antes de " +
            "comprar esta mejora para verificar su precio");
        shopOwnedSeed = 0;
      } else if (saveOwned === null) {
        // Sin Supabase (dev/tests): semilla desde el importe,
        // el nivel exacto más alto compatible (conservador).
        shopOwnedSeed = Math.max(...matches);
      }
      // v0.651 (captura del usuario 26 dic 12:32, cuenta
      // 0xf418…2651: Almacén reforzado 60 con 1 clic salía
      // «el Banco no pudo completar este gasto»): la semilla
      // 0 verificada contra la partida (upgrades presente
      // sin la mejora) se rechazaba igual que la semilla
      // sacada del importe si ya había comprado otra cosa
      // en la tienda, y la primera compra de toda mejora
      // creciente (almacén reforzado, decoración, sala de
      // trofeos, corazón de la montaña) fallaba siempre
      // para quien ya era cliente. El rechazo solo vale
      // para la semilla no verificada (saveOwned null).
      if (saveOwned === null && shopOwnedSeed === 0 && boughtShop)
        throw new Error("bad_burn_intent_price");
    }
    // v0.460 (run-7 #37): intenciones vivas del mismo ítem
    // cuentan como poseídas para el precio siguiente.
    {
      const liveQty = Object.values(db.burnIntents || {})
        .filter((i) => i && i.userId === userId &&
          (i.status === "issued" || i.status === "no_burn_required" ||
           i.status === "burned") &&
          i.descriptor && i.descriptor.type === "buyItem" &&
          i.descriptor.itemId === descriptor.itemId)
        .reduce((a, i) => a + (i.descriptor.qty || 1), 0);
      if (liveQty > 0) {
        const baseOwned = (known !== null ? known : shopOwnedSeed) || 0;
        const exact = shopGrowthExactTotal(
          descriptor.itemId, baseOwned + liveQty, descriptor.qty);
        if (exact === null || Math.abs(amount - exact) > 0.001)
          throw new Error("bad_burn_intent_price");
        shopOwnedSeed = baseOwned + liveQty;
      }
    }
  }
  // v0.460 (run-7 #31): precio variable verificado contra la
  // partida del servidor; sin verificación se cobra el máximo
  // del rango, nunca lo declarado por el cliente.
  if (descriptor.type === "buyItem" &&
      descriptor.itemId === "festin_tribu") {
    const saveOrcs = opts.serverSave &&
      Array.isArray(opts.serverSave.orcs)
      ? opts.serverSave.orcs.length : null;
    const exact = saveOrcs !== null
      ? (4 + Math.ceil(saveOrcs / 8)) * descriptor.qty
      : opts.variablePriceStrict === false ? amount : 68 * descriptor.qty;
    if (Math.abs(amount - exact) > 0.001)
      throw new Error("bad_burn_intent_price");
  }
  if (descriptor.type === "accelerateDig") {
    // v0.613 («no se puede acelerar»): el precio sale del
    // progreso VIVO del cliente, pero aquí se exigía el
    // precio exacto de la copia guardada en el servidor,
    // que va atrasada (autoguardado cada 30 s, y si el
    // guardado fallaba quedaba congelada): en cuanto la
    // excavación cruzaba un 10% desde el último guardado,
    // el importe ya era menor que el «exacto» del servidor
    // y acelerar salía rechazado siempre
    // (bad_burn_intent_price). La excavación solo avanza
    // con el tiempo, así que se acepta cualquier importe
    // entre el precio de la copia guardada y el que
    // tendría con el avance máximo posible desde su
    // lastSeen (40 puntos/min por excavador, techo real
    // del motor con FUE/EFI al máximo y equipo; máx. 4
    // excavadores). Nadie consigue el descuento más rápido
    // de lo que el tiempo real permite picar, y pagar de
    // más que el precio guardado sigue rechazado.
    const dig = opts.serverSave && Array.isArray(opts.serverSave.digs)
      ? opts.serverSave.digs.find((d) => d && d.cell === descriptor.cell)
      : null;
    const priceAt = (progress, total) => Math.max(1, Math.ceil(
      Math.max(0, 1 - progress / Math.max(1, total)) * 10));
    let exact;
    let minAmount;
    if (dig) {
      const total = Math.max(1, Number(dig.total) || 1);
      const progress = Math.max(0, Number(dig.progress) || 0);
      exact = priceAt(progress, total);
      const lastSeen = Number(opts.serverSave.lastSeen) || 0;
      const elapsedMin = lastSeen > 0
        ? Math.min(24 * 60, Math.max(0, (nowMs - lastSeen) / 60_000))
        : 0;
      const diggers = Math.min(4, Math.max(1,
        Array.isArray(dig.orcIds) ? dig.orcIds.length : 1));
      const maxProgress = Math.min(total,
        progress + diggers * 40 * elapsedMin);
      minAmount = priceAt(maxProgress, total);
    } else {
      // Sin excavación en la copia guardada (empezó tras el
      // último guardado): el cliente guarda antes de
      // acelerar (v0.613), así que sin ella solo se acepta
      // el precio entero, como antes.
      exact = opts.variablePriceStrict === false ? amount : 10;
      minAmount = exact;
    }
    if (amount < minAmount - 0.001 || amount > exact + 0.001)
      throw new Error("bad_burn_intent_price");
  }
  db.burnIntents = db.burnIntents && typeof db.burnIntents === "object"
    ? db.burnIntents : {};
  // Poda con caducidad real (v0.220): expiradas issued/
  // no_burn_required/cancelled/claimed se borran; burned se
  // conserva 7 días extra para recuperación y luego también.
  for (const [id, intent] of Object.entries(db.burnIntents)) {
    if (!intent) { delete db.burnIntents[id]; continue; }
    const expiresAt = intent.expiresAt ||
      (intent.createdAt || 0) + BURN_INTENT_TTL_MS;
    if (intent.descriptor && intent.descriptor.type === "trade" &&
        intent.txHash && !intent.tradeSettledAt &&
        !intent.tradeRefundedAt) {
      continue;
    } else if (intent.status === "cancelled") {
      delete db.burnIntents[id];
    } else if (intent.status === "claimed") {
      // Reclamada: 24 h de gracia y fuera (v0.255, el bucle
      // crear-cancelar/reclamar no llena el almacén global).
      // Ronda 10: con diferido sin liquidar no se poda; su
      // deuda/reserva/liberación viven en la intención.
      if (deferredRemainingOf(intent) <= 0.001 &&
          nowMs > (intent.claimedAt || intent.createdAt || 0) +
          ((intent.deferredBurn || 0) > 0 ? 30 * 24 : 24) * 3600_000)
        delete db.burnIntents[id];
    } else if (intent.status === "burned") {
      // Ronda 12: con diferido no se poda (sin debitar se
      // reclama al autorizar; debitado, se entrega).
      if (!((intent.deferredBurn || 0) > 0.001) &&
          nowMs > expiresAt + BURN_INTENT_TTL_MS)
        delete db.burnIntents[id];
    } else if (nowMs > expiresAt &&
        // Ronda 12: no_burn_required con diferido tampoco.
        !(intent.status === "no_burn_required" &&
          (intent.deferredBurn || 0) > 0.001)) {
      delete db.burnIntents[id];
    }
  }
  // v0.508 (captura del usuario: «todavía no se puede» con
  // saldo, autorización y tope diario comprobados en cadena
  // —Banco 6.115,5, autorizado 1.067, quedaban 7 del tope— y
  // la compra simulada onchain OK): las intenciones propias
  // viejas ya no bloquean comprar. Una «issued» sin tx de
  // hace >30 min no reserva ni se pagó (cancelar la borra;
  // si el cliente no pudo cancelar, quedaba 24 h contando
  // para el límite de 100 propias y el gasto salía con el
  // error genérico burn_intent_limit). Reclamadas de hace
  // >1 h tampoco hacen falta aquí: la entrega ya se aplicó
  // y el libro de compras guarda el ID exacto (romper piso
  // conserva sus 24 h de recuperación). Con txHash nunca se
  // borra: puede estar pagada y su entrega se recupera.
  for (const [id, intent] of Object.entries(db.burnIntents)) {
    if (!intent || intent.userId !== userId || intent.txHash)
      continue;
    const age = nowMs - (intent.createdAt || 0);
    if ((intent.status === "issued" ||
        intent.status === "no_burn_required") &&
        age > BURN_INTENT_RESERVE_MS &&
        // Ronda 11: con diferido respaldado por el saldo, la
        // intención vive hasta expiresAt (reclamable 24 h);
        // borrarla a los 30 min liberaba ese respaldo.
        !((intent.deferredBurn || 0) > 0.001 &&
          // Ronda 12: no_burn_required con diferido vive
          // hasta debitarlo y entregar, no solo 24 h.
          (intent.status === "no_burn_required" ||
            nowMs <= (intent.expiresAt ||
              (intent.createdAt || 0) +
                BURN_INTENT_ISSUED_TTL_MS))))
      delete db.burnIntents[id];
    else if (intent.status === "claimed" &&
        deferredRemainingOf(intent) <= 0.001 &&
        !(intent.descriptor &&
          intent.descriptor.type === "floorBreak") &&
        nowMs - (intent.claimedAt || intent.createdAt || 0) >
          3600_000)
      delete db.burnIntents[id];
  }
  const mine = Object.values(db.burnIntents)
    .filter((i) => i && i.userId === userId);
  // Acelerar (v0.256): si ya hay una intención activa para esa
  // celda (pagada sin entregar), no se crea otra: cobrar dos
  // veces la misma aceleración queda bloqueado en servidor.
  // v0.316: una "issued" vieja sin firmar (abandonada en la
  // confirmación) ya no bloquea la celda 7 días; sigue viva
  // para recuperación y si se pagó, su entrega es inocua
  // (la sala ya construida se da por entregada sin cobrar).
  // v0.615 («aún no se puede acelerar»): la reserva de 30 min
  // de una "issued" SIN pagar y sin tx dejaba la celda
  // bloqueada media hora tras cualquier intento abandonado
  // o fallido, aunque el jugador volviera a tocar ACELERAR.
  // Pasado 1 min sin tx (ni del operador en vuelo) ese
  // intento no se pagó: se borra y el nuevo gasto sigue en
  // el acto. Pagada (burned/no_burn_required), con tx o
  // recién emitida sigue bloqueando el duplicado.
  if (descriptor.type === "accelerateDig") {
    for (const i of mine) {
      if (i.descriptor && i.descriptor.type === "accelerateDig" &&
          i.descriptor.cell === descriptor.cell &&
          i.status === "issued" && !i.txHash &&
          !i.operatorRawTx &&
          !((i.deferredPrepaid || 0) > 0.001) &&
          !i.deferredDebitFlight &&
          nowMs - (i.createdAt || 0) > 60_000)
        delete db.burnIntents[i.id];
    }
    if (Object.values(db.burnIntents).some((i) =>
        i && i.userId === userId &&
        i.descriptor && i.descriptor.type === "accelerateDig" &&
        i.descriptor.cell === descriptor.cell &&
        burnIntentReserving(i, nowMs)))
      throw new Error("burn_intent_duplicate: ya hay una aceleración pagada o en curso para esa celda");
  }
  // Romper piso (v0.397): igual que acelerar, si ya hay una
  // intención activa para ese piso (pagada sin entregar) no
  // se crea otra: reintentar tras un fallo ya no cobra dos
  // veces la misma losa; la recuperación entrega la pagada.
  if (descriptor.type === "floorBreak" && mine.some((i) =>
      i.descriptor && i.descriptor.type === "floorBreak" &&
      i.descriptor.floor === descriptor.floor &&
      burnIntentReserving(i, nowMs)))
    throw new Error("burn_intent_duplicate: ya hay un gasto pagado o en curso para romper ese piso");
  // v0.508: el tope anti-abuso cuenta solo intenciones que
  // reservan saldo sin pagar (issued recientes y
  // no_burn_required). Una «burned» ya pagó en cadena: su
  // oro ya salió del Banco y contarla para siempre (hasta
  // reclamar + 24 h) bloqueaba comprar tras muchas compras
  // seguidas con error genérico. El total propio tampoco
  // bloquea: la poda de arriba deja solo lo vivo/reciente.
  const active = mine.filter((i) =>
    i.status === "no_burn_required" ||
    (i.status === "issued" &&
      nowMs - (i.createdAt || 0) <= BURN_INTENT_RESERVE_MS));
  // Cuota justa (v0.326, medio 41): con el pool global casi
  // lleno, cuentas sin progreso verificado reservan menos.
  const globalCount = Object.keys(db.burnIntents).length;
  const fairCap = globalCount > 15000 &&
      !hasVerifiedProgress(ledger, ensureEconomy(ledger))
    ? 5 : BURN_INTENT_MAX_ACTIVE_PER_WALLET;
  if (active.length >= fairCap)
    throw new Error("burn_intent_limit");
  if (globalCount >= BURN_INTENT_MAX_TOTAL) {
    // Desalojo de no pagadas viejas: Sybils ya no bloquean
    // los gastos de todos durante días; quemadas nunca salen.
    const evictable = Object.values(db.burnIntents)
      .filter((i) => i && (i.status === "issued" ||
        i.status === "no_burn_required") &&
        nowMs - (i.createdAt || 0) > 3600_000)
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    for (const old of evictable) {
      if (Object.keys(db.burnIntents).length < BURN_INTENT_MAX_TOTAL)
        break;
      delete db.burnIntents[old.id];
    }
  }
  if (Object.keys(db.burnIntents).length >= BURN_INTENT_MAX_TOTAL)
    throw new Error("burn_intent_limit");
  // Gasto directo del Banco (v0.257): el oro del jugador
  // vive en el saldo único del Banco, no en el ledger
  // off-chain. El servidor lee ese saldo en cadena al emitir
  // la intención (opts.bankBalance, lectura fresca del
  // handler) y cubre el gasto con él primero: ítems,
  // acelerar, revivir, re-roll y demás premium firman
  // spendGold por el precio entero si el Banco alcanza, sin
  // exigir cobertura off-chain. Solo el resto que el Banco
  // no cubra debe estar cubierto por derecho neteable
  // (startCredit + ganado sin mintear + fundición pendiente
  // + migración NO registrada en cadena), descontando lo ya
  // reservado por intenciones activas. Antes, un saldo
  // conocido viejo o una lectura del cliente en 0 dejaban
  // onChainAmount corto y el resto sin cobertura rechazaba
  // la compra aunque el Banco tuviera oro de sobra.
  // Ronda 18 (medio-bajo): el handler pasa bankBalance
  // null cuando la lectura fresca del Banco falló; crear
  // la intención contra el saldo stale conocido (o lo
  // pedido por el cliente) era fail-open. Sin lectura
  // fresca no nace intención: error reintentable. Las
  // llamadas internas sin el campo conservan su ruta.
  if (opts && "bankBalance" in opts &&
      typeof opts.bankBalance !== "number")
    throw new Error(
      "burn_intent_uncovered: no se pudo leer tu saldo " +
      "del Banco (lectura fresca no válida); no se creó " +
      "la intención, reinténtalo en un rato");
  const { eco, available } = burnCoverageAvailable(db, userId, ledger);
  const freshBank = typeof opts.bankBalance === "number" &&
    Number.isFinite(opts.bankBalance)
    ? Math.max(0, opts.bankBalance) : null;
  if (freshBank !== null) eco.lastBankBalance = round2(freshBank);
  // La lectura fresca manda: un saldo conocido viejo ni
  // bloquea un gasto que el Banco sí cubre ni autoriza uno
  // que ya no cubre.
  const knownBank = freshBank !== null
    ? freshBank
    : (typeof eco.lastBankBalance === "number" ? eco.lastBankBalance : 0);
  // Ronda 16 (medio): el consumo devengado sin derivar
  // (upkeep desde upkeepDerivedAt + robo nuevo de la
  // partida) también reserva el Banco al crear, igual
  // que reservará tras la sync que lo derive a deuda +
  // cola (doble, ronda 15). Sin esto, evitar la sync
  // dejaba comprar con el saldo del upkeep/robo aún no
  // derivado y abandonarlo.
  // Ronda 17: crear también persiste el devengado
  // observado (fold); si la intención se rechaza, el
  // handler ya lo persistió en su propia mutación.
  const accrued = persistAccruedConsumptionDb(
    db, userId, opts.serverSave || null, nowMs) ||
    accruedConsumptionDb(db, userId, opts.serverSave || null, nowMs);
  const reservedOnChain = round2(
    reservedBurnOnChain(db, userId, null, nowMs) +
    2 * accrued.total);
  const bankAvailable = Math.max(0, knownBank - reservedOnChain);
  // Sin lectura fresca del servidor (RPC caído) se respeta
  // lo pedido por el cliente, que acaba de leer su Banco:
  // la entrega exige la quema verificada en cadena, así que
  // una intención que el Banco no pueda pagar nunca entrega
  // (v0.316: antes un lastBankBalance viejo y bajo rechazaba
  // el gasto aunque el Banco tuviera saldo de sobra). Con
  // lectura fresca manda ella, para no romper el pago
  // partido Banco + cobertura off-chain.
  // v0.473 (captura: 5 Botas del vacío por 475 rechazadas
  // y wallet con comisión «--»): spendGold tiene tope de
  // 1.000 por firma y tope diario por jugador (BankV6
  // 2.000/día; BankV7 10.000/día desde v0.519, todo firmado
  // al momento). Se firma solo
  // el allowance diario que queda (simulado en cadena por
  // el handler) y el resto respaldado por el saldo del
  // Banco queda diferido como quema pendiente liquidable,
  // en vez de firmar un importe que revierte CapExceeded.
  const spendCap = Math.min(
    1000,
    typeof opts.spendAllowance === "number" &&
        Number.isFinite(opts.spendAllowance)
      ? Math.max(0, opts.spendAllowance) : Infinity,
  );
  // v0.494 (Banco nuevo con operador): 1 solo clic real.
  // Con BankV6 activo, interruptor encendido y autorización
  // onchain del jugador (setSpendAllowance) que cubre el
  // importe, el operador firma spendGoldFor al confirmar el
  // jugador (operatorBurnIntent): la transacción se realiza
  // onchain igual, solo cambia quién firma. Sin eso, cada
  // gasto firma spendGold como en v0.484.
  // Ronda 15 (medio): sin lectura fresca, lo pedido por
  // el cliente tampoco salta la reserva (deuda pendingBurn
  // + cola de consumo + intenciones vivas): con reserva
  // viva manda bankAvailable sobre el último saldo
  // conocido y la entrega comerciable espera a que la
  // deuda se liquide o haya lectura fresca que la cubra.
  // Sin reserva se respeta lo pedido, como hasta ahora.
  const onChainAmount = round2(Math.min(
    spendCap,
    freshBank !== null || reservedOnChain > 0
      ? Math.min(amount, bankAvailable)
      : Math.min(amount, Math.max(bankAvailable, requestedOnChain)),
  ));
  // v0.507: la autorización debe cubrir lo que se firma
  // (onChainAmount), no el precio entero: con el tope
  // diario casi agotado se firman 7 y se difieren 88, y
  // exigir 95 de autorización apagaba el 1 solo clic en la
  // compra repetida. Si la lectura de autorización falló
  // (null) con el interruptor encendido, la intención nace
  // de 1 solo clic igual: operatorBurnIntent re-verifica
  // contra la cadena y el contrato impone la autorización,
  // así que nunca se firma de más ni se cae a la wallet.
  const oneClick = opts.oneClick === true ||
    (opts.oneClickEnabled === true && onChainAmount > 0.000001 &&
      (opts.oneClickAllowance === null ||
        opts.oneClickAllowance === undefined ||
        opts.oneClickAllowance + 0.001 >= onChainAmount));
  const remainder = round2(amount - onChainAmount);
  const deferredBurn = descriptor.type === "trade"
    ? 0
    : round2(Math.max(0, Math.min(
        remainder - available,
        Math.max(0, bankAvailable - onChainAmount),
      )));
  if (descriptor.type === "trade" && remainder > 0.001)
    throw new Error(
      "burn_intent_uncovered: no tienes oro suficiente en el Banco para pagar el precio entero",
    );
  if (remainder - deferredBurn > available + 0.001)
    throw new Error(
      "burn_intent_uncovered: no tienes oro suficiente en el Banco para este gasto",
    );
  // El ledger puede ir por detrás del Banco (oro ganado o
  // migrado que la sync aún no reflejó): si Banco + derecho
  // cubren el gasto, el saldo del libro se reconcilia hasta
  // el importe, respaldado por ese oro real.
  if ((ledger.balance || 0) + 0.001 < amount) {
    if (onChainAmount + available + deferredBurn + 0.001 < amount)
      throw new Error(
        "insufficient_gold: no tienes oro suficiente en el Banco para este gasto",
      );
    ledger.balance = round2(amount);
  }
  const id = crypto.randomUUID();
  const intent = {
    id, userId, kind, amount, onChainAmount, deferredBurn, descriptor,
    subjectId: subjectIdForDescriptor(descriptor),
    ...(oneClick ? { oneClick: true } : {}),
    status: onChainAmount > 0 ? "issued" : "no_burn_required",
    createdAt: nowMs,
    expiresAt: nowMs + BURN_INTENT_ISSUED_TTL_MS,
    txHash: null, burnedAt: null, claimedAt: null,
    // Reserva de startCredit (v0.311): la sync no puede
    // gastar este oro inicial mientras la intención vive.
    ...(shopOwnedSeed !== null ? { shopOwnedSeed } : {}),
    reservedFromStart: round2(Math.min(
      Math.max(0, remainder - deferredBurn),
      Math.max(0, (eco.startCredit || 0) -
        reservedStartCredit(db, userId, null, eco.startCredit || 0)),
    )),
    // Ronda 10 (medio): baseline de quema pendiente por
    // kind al crear la intención; el crédito de cobertura
    // al reclamar solo puede limpiar lo que suba por
    // encima de este baseline en su mismo kind.
    // Ronda 14: el baseline también guarda cola/vuelo de
    // consumo, para restar solo su aumento al reclamar.
    coverageBaseline: {
      burnItem: round2(eco.pendingBurnItem || 0),
      burnUpgrade: round2(eco.pendingBurnUpgrade || 0),
      deferred: deferredBurnOutstandingDb(db, userId),
      consumptionQueueUpkeep:
        consumptionQueueTotals(eco).upkeep,
      consumptionQueueSteal: consumptionQueueTotals(eco).steal,
      consumptionFlightUpkeep:
        consumptionFlightTotals(eco).upkeep,
      consumptionFlightSteal:
        consumptionFlightTotals(eco).steal,
      // Ronda 16: devengado reservado al crear; al
      // derivarse en sync entra en deuda/cola por encima
      // del baseline y el crédito no lo limpia.
      accruedConsumption: accrued.total,
    },
  };
  db.burnIntents[id] = intent;
  return publicBurnIntent(intent);
}

function ownBurnIntent(db, userId, intentId) {
  const intent = db.burnIntents && typeof db.burnIntents === "object"
    ? db.burnIntents[String(intentId || "")]
    : null;
  return intent && intent.userId === userId ? intent : null;
}

// ------------------------------------------------------------ Banco
// GhorzunBank ACTIVO (v0.232): topics de historial, parser
// de movimientos y calldata del operator sobre el contrato
// desplegado en el bloque 75137431.
const BANK_EVENT_TOPICS = {
  // PackagePurchased / GoldSold / MigrationClaimed: misma
  // firma que la V7 (historial continuo).
  "0x24bcf35801492deaaffe02d2f0b29bb969a344dc941a5896bceb646cd3060e86": "compra",
  "0xd7b6ba0a3a9d00ddd37c58e435fc2644bbae4a3a03438ffdd08fa9ea723bf1d2": "retiro",
  "0xdc119af32a8db82f48d6cf3d8347399c4253fb47b8313c43afd4af6243b4a54c": "migracion",
  // GoldSpent(player,amount,category,itemCount,refId,balanceAfter)
  "0x5d01d31e79cc83c26cc02da515cb9dc595914df5aa3e9faef5e70ced66705539": "gasto_otro",
  // GoldConsumed(player,amount,category,debitId,balanceAfter)
  "0xa9338b3d56c5060d6a0eb1109c48f4aac5eebc7d519da68ba0d60c6a4d778ae4": "consumo",
  // SmelteryGoldCredited(player,amount,creditedToday,dailyCap,creditId)
  "0xda56a158e4ec48a86af012aaa002fc228e3a862bc733cb6bd1e0372fe554e77e": "fundicion",
  // EarnedGoldCredited(player,amount,creditedToday,creditId)
  "0xa5fadd55ede449fc4f616b91e00fecd63059a3ffc1b037c199216ea3a5318272": "ganancia",
  // WalletGoldMigrated(player,amount,lockedTotal)
  "0x61fc3ab6683db601a0f55ec0f2f163e546d2a22c8ba1d3bf8508c8eafc15e37b": "migracion",
  // BankV4 (v0.360): compra/venta en USDC.
  "0x1927284c4f16f80428cacc663f1908f7920a37ca03a9d2a35b26163b0841d8fa": "compra",
  "0xefb2164090baedd49757dce22712caf557b4ac3c41c101fa0fbbd41bce343c0a": "retiro",
};
const BANK_SPEND_CATEGORY = {
  item: 0, upgrade: 1, premium: 2, upkeep: 3, steal: 4,
};
BANK_EVENT_TOPICS.compra =
  "0x24bcf35801492deaaffe02d2f0b29bb969a344dc941a5896bceb646cd3060e86";
BANK_EVENT_TOPICS.retiro =
  "0xd7b6ba0a3a9d00ddd37c58e435fc2644bbae4a3a03438ffdd08fa9ea723bf1d2";
BANK_EVENT_TOPICS.migracion =
  "0xdc119af32a8db82f48d6cf3d8347399c4253fb47b8313c43afd4af6243b4a54c";
BANK_EVENT_TOPICS.gasto =
  "0x5d01d31e79cc83c26cc02da515cb9dc595914df5aa3e9faef5e70ced66705539";
BANK_EVENT_TOPICS.consumo =
  "0xa9338b3d56c5060d6a0eb1109c48f4aac5eebc7d519da68ba0d60c6a4d778ae4";
BANK_EVENT_TOPICS.smelteryCredited =
  "0xda56a158e4ec48a86af012aaa002fc228e3a862bc733cb6bd1e0372fe554e77e";
BANK_EVENT_TOPICS.earnedCredited =
  "0xa5fadd55ede449fc4f616b91e00fecd63059a3ffc1b037c199216ea3a5318272";
BANK_EVENT_TOPICS.walletGoldMigrated =
  "0x61fc3ab6683db601a0f55ec0f2f163e546d2a22c8ba1d3bf8508c8eafc15e37b";

/** Estado público del contrato Banco (sin secretos): hasta
 *  desplegarse, deployed/active false y sin dirección. */
function bankStatus() {
  return {
    bank: {
      deployed: GOLD_CONFIG.bankDeployed === true,
      active: GOLD_CONFIG.bankActive === true &&
        /^0x[0-9a-fA-F]{40}$/.test(GOLD_CONFIG.bankAddress || ""),
      address: activeBankAddress() || null,
      deployBlock: activeBankDeployBlock() || null,
      bankV4: {
        deployed: GOLD_CONFIG.bankV4Deployed === true,
        active: bankV4Active(),
        address: GOLD_CONFIG.bankV4Address || null,
        deployBlock: GOLD_CONFIG.bankV4DeployBlock || null,
        usdcAddress: GOLD_CONFIG.usdcAddress,
        ethUsdFeedAddress: GOLD_CONFIG.ethUsdFeedAddress,
      },
      bankV5: {
        deployed: GOLD_CONFIG.bankV5Deployed === true,
        active: bankV5Active(),
        address: GOLD_CONFIG.bankV5Address || null,
        deployBlock: GOLD_CONFIG.bankV5DeployBlock || null,
        usdcAddress: GOLD_CONFIG.usdcAddress,
        ethUsdFeedAddress: GOLD_CONFIG.ethUsdFeedAddress,
        goldBasePriceUsdc: GOLD_CONFIG.goldBasePriceUsdc,
      },
      bankV6: {
        deployed: GOLD_CONFIG.bankV6Deployed === true,
        active: bankV6Active(),
        address: GOLD_CONFIG.bankV6Address || null,
        deployBlock: GOLD_CONFIG.bankV6DeployBlock || null,
        minterPending: bankV6MinterPending(),
      },
      bankV7: {
        deployed: GOLD_CONFIG.bankV7Deployed === true,
        active: bankV7Active(),
        address: GOLD_CONFIG.bankV7Address || null,
        deployBlock: GOLD_CONFIG.bankV7DeployBlock || null,
        spendDailyCapGold: spendDailyCapGold(),
        oneClickCapOptions: ONE_CLICK_CAP_OPTIONS,
      },
      bankV8: {
        deployed: GOLD_CONFIG.bankV8Deployed === true,
        active: bankV8Active(),
        address: GOLD_CONFIG.bankV8Address || null,
        deployBlock: GOLD_CONFIG.bankV8DeployBlock || null,
        walletFactoryAddress: GOLD_CONFIG.walletFactoryAddress || null,
        spendDailyCapGold: spendDailyCapGold(),
        oneClickCapOptions: ONE_CLICK_CAP_OPTIONS,
      },
      ggoldToken: {
        deployed: GOLD_CONFIG.ggoldTokenDeployed === true,
        address: GOLD_CONFIG.ggoldTokenAddress || null,
        deployBlock: GOLD_CONFIG.ggoldTokenDeployBlock || null,
        name: GOLD_CONFIG.ggoldTokenName,
        symbol: GOLD_CONFIG.ggoldTokenSymbol,
        decimals: GOLD_CONFIG.ggoldTokenDecimals,
        logoUrl: GOLD_CONFIG.ggoldLogoUrl,
        metadataUrl: GOLD_CONFIG.ggoldMetadataUrl,
      },
      walletGoldTokenAddress: GOLD_CONFIG.bankWalletGoldTokenAddress,
      sellDailyCapGold: GOLD_CONFIG.bankSellDailyCapGold,
      sellDailyCapGlobalGold: GOLD_CONFIG.bankSellDailyCapGlobalGold,
      smelteryClaimMinGold: GOLD_CONFIG.bankSmelteryClaimMinGold,
      smelteryDailyCapGold: GOLD_CONFIG.bankSmelteryDailyCapGold,
      smelteryDailyCapGlobalGold:
        GOLD_CONFIG.bankSmelteryDailyCapGlobalGold,
      earnedDailyCapGold: GOLD_CONFIG.bankEarnedDailyCapGold,
      earnedDailyCapGlobalGold: GOLD_CONFIG.bankEarnedDailyCapGlobalGold,
      maxItemsPerSpend: GOLD_CONFIG.bankMaxItemsPerSpend,
      historyPageSize: 10,
    },
  };
}

function requireBankActive() {
  if (!bankStatus().bank.active)
    throw new Error(
      "bank_not_deployed: el contrato Banco no está activo",
    );
  return lower(activeBankAddress());
}

/** Parsea movimientos del Banco de los logs de un recibo:
 *  solo logs del propio contrato con el jugador en topic1.
 *  Devuelve [{kind, gold, category?}] en oro decimal. */
function parseBankLogs(logs, userId) {
  const bank = lower(activeBankAddress() || "");
  const playerTopic =
    "0x" + lower(userId).replace(/^0x/, "").padStart(64, "0");
  const movements = [];
  for (const log of Array.isArray(logs) ? logs : []) {
    if (!bank || lower(log.address || "") !== bank) continue;
    if (lower((log.topics && log.topics[1]) || "") !== playerTopic)
      continue;
    let kind = BANK_EVENT_TOPICS[lower((log.topics && log.topics[0]) || "")];
    if (!kind) continue;
    const words = String(log.data || "0x").replace(/^0x/, "");
    const word = (i) =>
      BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"));
    // GoldSpent: categoría en word(1) (0 ítem, 1 mejora,
    // 2 premium); el oro va en word(0) en todos los eventos
    // (PackagePurchased: word0 oro acreditado, word1 coste).
    let category = null;
    if (
      lower(log.topics[0]) ===
      "0x5d01d31e79cc83c26cc02da515cb9dc595914df5aa3e9faef5e70ced66705539"
    ) {
      category = Number(word(1));
      kind = category === 0 ? "gasto_item"
        : category === 1 ? "gasto_mejora"
        : category === 2 ? "gasto_premium" : "gasto_otro";
    }
    const amountWord = word(0);
    movements.push({
      kind,
      gold: Number(amountWord) / 1e18,
      ...(category === null ? {} : { category }),
    });
  }
  return movements;
}

const bankBytes32Word = (id) => {
  const clean = String(id || "").replace(/^0x/, "").replace(/-/g, "")
    .toLowerCase();
  if (/^[0-9a-f]{1,64}$/.test(clean) && /[1-9a-f]/.test(clean))
    return clean.padStart(64, "0");
  // Nunca bytes32 cero (el Banco lo rechaza): ids no hex se
  // derivan por hash determinista, idempotente por id.
  return crypto.createHash("sha256").update(String(id || "ghorzun"))
    .digest("hex");
};
const bankAddressWord = (address) =>
  lower(address).replace(/^0x/, "").padStart(64, "0");

/** Calldata del operator para acreditar Fundición al saldo
 *  único del Banco (creditId idempotente en cadena). Solo
 *  se usa con el Banco activo (0.232); la clave del operator
 *  sigue viviendo solo en la variable de entorno. */
function bankCreditSmelteryCalldata(player, amountGold, dailyCapGold, creditId) {
  return selectorOf("creditSmeltery(address,uint256,uint256,bytes32)") +
    bankAddressWord(player) +
    wordHex(goldToWei(amountGold)) +
    wordHex(goldToWei(dailyCapGold)) +
    bankBytes32Word(creditId);
}

/** Calldata del operator para acreditar oro ganado
 *  (misiones/enemigos) al saldo único, idempotente. */
function bankCreditEarnedCalldata(player, amountGold, creditId) {
  return selectorOf("creditEarned(address,uint256,bytes32)") +
    bankAddressWord(player) +
    wordHex(goldToWei(amountGold)) +
    bankBytes32Word(creditId);
}

/** Calldata del operator para debitar consumo automático
 *  (upkeep nivel 5 / robo) con topes duros en cadena. */
function bankDebitConsumptionCalldata(player, amountGold, category, debitId) {
  return selectorOf("debitConsumption(address,uint256,uint8,bytes32)") +
    bankAddressWord(player) +
    wordHex(goldToWei(amountGold)) +
    wordHex(BigInt(category)) +
    bankBytes32Word(debitId);
}

/** Ganar/consumir contra el saldo del Banco (v0.232): tras
 *  una sync, acredita el oro ganado sin acreditar (>= 1,
 *  topes en cadena 15/día y 500 global) y debita el consumo
 *  candidato (upkeep/robo) con el operator. Cada movimiento
 *  se reserva en el libro con su id idempotente y su tx
 *  firmada ANTES de emitir; un reintento reemite la misma
 *  rawTx. Solo al confirmar se finaliza el libro. Devuelve
 *  campos para fusionar en la respuesta de sync o null. */
/** Finaliza el vuelo de ganado UNA vez (v0.326, medios
 *  49/50): si verifyEconomyTx ya registró el hash, solo se
 *  limpia el marcador; earnedMinted no se suma dos veces. */
function finalizeEarnedFlightDb(db, userId, flight) {
  const ledger = db.balances[userId];
  if (!ledger) return { finalized: false };
  const eco = ensureEconomy(ledger);
  if (!eco.earnedCreditInFlight ||
      eco.earnedCreditInFlight.id !== flight.id)
    return { finalized: false, already: true };
  eco.earnedCreditInFlight = null;
  db.economyTxs = db.economyTxs && typeof db.economyTxs === "object"
    ? db.economyTxs : {};
  const already = flight.txHash &&
    db.economyTxs[lower(flight.txHash)];
  if (!already) {
    eco.earnedMinted = round2((eco.earnedMinted || 0) + flight.amount);
    reduceGoldMovements(ledger, "earned", flight.amount);
    if (flight.txHash)
      db.economyTxs[lower(flight.txHash)] = {
        userId, kind: "earnedMint", amount: flight.amount,
        at: Date.now(),
        events: [{ kind: "earnedMint", amount: flight.amount }],
      };
  }
  return { finalized: true, already: Boolean(already) };
}
/** Finaliza el vuelo de consumo UNA vez (v0.326, medios
 *  49/50): si el hash ya se registró, la quema pendiente no
 *  se limpia dos veces. */
function finalizeConsumptionFlightDb(db, userId, key, flight) {
  const ledger = db.balances[userId];
  if (!ledger) return { finalized: false };
  const eco = ensureEconomy(ledger);
  if (!eco.consumptionInFlight || !eco.consumptionInFlight[key] ||
      eco.consumptionInFlight[key].id !== flight.id)
    return { finalized: false, already: true };
  eco.consumptionInFlight[key] = null;
  db.economyTxs = db.economyTxs && typeof db.economyTxs === "object"
    ? db.economyTxs : {};
  const already = flight.txHash &&
    db.economyTxs[lower(flight.txHash)];
  if (!already) {
    // Ronda 13: el débito finalizado liquida la cola de
    // su categoría (si verifyEconomyTx ya registró el
    // hash, él ya la descontó y aquí no se repite).
    deductConsumptionQueue(eco, key, flight.amount,
      flight.stealKey || null);
    eco.consumptionDebited = round2(
      (eco.consumptionDebited || 0) + flight.amount);
    // Ronda 9 (alto): contador específico de robo DEBITADO;
    // solo contra él cabe restitución (upkeep no).
    if (key === "steal") {
      eco.stealDebited = round2(
        (eco.stealDebited || 0) + flight.amount);
      // Ronda 10: débito atado a la clave del incidente.
      if (flight.stealKey)
        recordStealDebitForKey(eco, flight.stealKey, flight.amount);
    }
    // Ronda 15 (medio): el vuelo limpia SOLO la deuda de
    // su tipo (upkeep->upgrade, robo->item). Antes el
    // resto limpiaba el otro tipo: un vuelo de robo
    // liquidaba la deuda de una compra/mejora (o la del
    // upkeep) y esa obligación desaparecía con un pago.
    const ownKey = key === "upkeep"
      ? "pendingBurnUpgrade" : "pendingBurnItem";
    eco[ownKey] = round2(Math.max(
      0, (eco[ownKey] || 0) - flight.amount));
    if (typeof eco.lastBankBalance === "number")
      eco.lastBankBalance = round2(Math.max(
        0, eco.lastBankBalance - flight.amount));
    if (flight.txHash)
      db.economyTxs[lower(flight.txHash)] = {
        userId, kind: "consumption", amount: flight.amount,
        ...(key === "steal" ? { stealAmount: flight.amount } : {}),
        ...(key === "steal" && flight.stealKey
          ? { stealKey: flight.stealKey } : {}),
        at: Date.now(),
        events: [{ kind: "consumption", amount: flight.amount }],
      };
  }
  // Ronda 9: el débito real puede liquidar diferido y
  // liberar la procedencia retenida.
  settleDeferredBurnDb(db, userId);
  return { finalized: true, already: Boolean(already) };
}
/** Liquidar la cola de quema pendiente con 1 solo clic
 *  (v0.651, capturas del usuario 26 dic 12:33, cuenta
 *  0xf418…2651: «LIQUIDAR MEJORAS 0,87» firmando spendGold
 *  con la wallet salía «No se pudo completar» y en cadena
 *  no llegó ninguna tx; la cola era 0,43 de resto de
 *  mejoras + 0,44 de deuda de mantenimiento de salas que
 *  la sync suma a pendingBurnUpgrade). Con 1 clic activo
 *  el operador firma spendGoldFor igual que en una compra:
 *  sin popup de wallet que pueda fallar y con la cola
 *  revalidada en la misma mutación que reclama el vuelo,
 *  así dos pestañas/dispositivos no liquidan dos veces el
 *  mismo importe (la segunda ve la cola ya reducida o el
 *  vuelo en curso). El vuelo se persiste antes de emitir
 *  (rawTx+nonce) y finalizar limpia cola de quema y de
 *  consumo de su tipo una sola vez por hash. */
function claimPendingBurnFlightDb(db, userId, kind, amount, token, nowMs) {
  const ledger = db.balances[userId];
  if (!ledger) return { reason: "sync_required" };
  if (!oneClickAuth(db, userId))
    return { reason: "one_click_disabled" };
  const eco = ensureEconomy(ledger);
  const existing = eco.pendingBurnFlight;
  if (existing && typeof existing === "object") {
    if (existing.rawTx) return { existing: { ...existing } };
    if ((existing.claimUntil || 0) > nowMs)
      return { reason: "in_flight" };
    eco.pendingBurnFlight = null;
  }
  const queueKey = kind === "upgrade"
    ? "pendingBurnUpgrade" : "pendingBurnItem";
  const queue = round2(Math.max(0, Number(eco[queueKey]) || 0));
  const amt = round2(Math.min(
    Math.max(0, Number(amount) || 0), queue, 1000));
  if (!(amt > 0.001)) return { reason: "nothing_pending", queue };
  const flight = {
    id: crypto.randomUUID(), kind, amount: amt,
    claimToken: token, claimUntil: nowMs + 120_000,
    txHash: null, rawTx: null, nonce: null, operator: null,
    createdAt: nowMs,
  };
  eco.pendingBurnFlight = flight;
  return { flight: { ...flight }, queue };
}
function persistPendingBurnFlightDb(db, userId, flightId, token, prepared) {
  const ledger = db.balances[userId];
  if (!ledger) return { persisted: false };
  const eco = ensureEconomy(ledger);
  const flight = eco.pendingBurnFlight;
  if (!flight || flight.id !== flightId ||
      flight.claimToken !== token)
    return { persisted: false,
      existing: flight && flight.rawTx ? { ...flight } : null };
  eco.pendingBurnFlight = {
    ...flight, ...prepared, claimUntil: Date.now() + 120_000,
  };
  return { persisted: true, flight: { ...eco.pendingBurnFlight } };
}
function clearPendingBurnFlightDb(db, userId, flightId) {
  const ledger = db.balances[userId];
  if (!ledger) return { cleared: false };
  const eco = ensureEconomy(ledger);
  if (!eco.pendingBurnFlight ||
      eco.pendingBurnFlight.id !== flightId)
    return { cleared: false };
  eco.pendingBurnFlight = null;
  return { cleared: true };
}
function finalizePendingBurnFlightDb(db, userId, flight) {
  const ledger = db.balances[userId];
  if (!ledger) return { finalized: false };
  const eco = ensureEconomy(ledger);
  if (!eco.pendingBurnFlight ||
      eco.pendingBurnFlight.id !== flight.id)
    return { finalized: false, already: true,
      economy: publicEconomy(ledger) };
  eco.pendingBurnFlight = null;
  db.economyTxs = db.economyTxs && typeof db.economyTxs === "object"
    ? db.economyTxs : {};
  const already = flight.txHash &&
    db.economyTxs[lower(flight.txHash)];
  if (!already) {
    const queueKey = flight.kind === "upgrade"
      ? "pendingBurnUpgrade" : "pendingBurnItem";
    eco[queueKey] = round2(Math.max(
      0, (eco[queueKey] || 0) - flight.amount));
    // La parte de consumo de su tipo (mantenimiento en
    // mejoras, robo en ítems) sale de su cola también:
    // liquidarla aquí y debitarla luego en el flush sería
    // cobrarla dos veces.
    const deducted = deductConsumptionQueue(
      eco, flight.kind === "upgrade" ? "upkeep" : "steal",
      flight.amount);
    if (deducted > 0)
      eco.consumptionDebited = round2(
        (eco.consumptionDebited || 0) + deducted);
    eco.burnedOnChain = round2(
      (eco.burnedOnChain || 0) + flight.amount);
    if (typeof eco.lastBankBalance === "number")
      eco.lastBankBalance = round2(Math.max(
        0, eco.lastBankBalance - flight.amount));
    if (flight.txHash)
      db.economyTxs[lower(flight.txHash)] = {
        userId,
        kind: flight.kind === "upgrade"
          ? "burnUpgrade" : "burnItem",
        amount: flight.amount, at: Date.now(),
        queueCleared: flight.amount,
        events: [{
          kind: flight.kind === "upgrade"
            ? "burnUpgrade" : "burnItem",
          amount: flight.amount,
        }],
      };
  }
  settleDeferredBurnDb(db, userId);
  return { finalized: true, already: Boolean(already),
    economy: publicEconomy(ledger) };
}

/** Ronda 10 (bajo): débito automático del diferido cuando
 *  vuelve el allowance. Candidato: intención reclamada más
 *  vieja con diferido sin liquidar, solo con 1 clic activo
 *  (la autorización onchain manda) y acotado por allowance
 *  de 1 clic, allowance diario y saldo del Banco. */
function deferredDebitCandidateDb(db, userId, limits = {}) {
  if (!oneClickAuth(db, userId)) return null;
  const queue = Object.values(db.burnIntents || {})
    .filter((i) => i && i.userId === userId &&
      (i.status === "claimed" || i.status === "burned" ||
        i.status === "no_burn_required") &&
      deferredRemainingOf(i) > 0.001)
    .sort((a, b) =>
      (a.claimedAt || a.createdAt || 0) -
      (b.claimedAt || b.createdAt || 0));
  if (!queue.length) return null;
  const intent = queue[0];
  const cap = (v) => typeof v === "number" && Number.isFinite(v)
    ? Math.max(0, v) : Infinity;
  const amount = round2(Math.min(
    deferredRemainingOf(intent),
    cap(limits.allowance), cap(limits.dailyAllowance),
    cap(limits.bankBalance), 1000));
  if (!(amount > 0.001)) return null;
  const descriptor = intent.descriptor || {};
  return {
    intentId: intent.id, amount,
    descriptor,
    kind: burnKindForDescriptor(descriptor),
    category: descriptor.type === "buyItem" ? 0
      : descriptor.type === "build" || descriptor.type === "upgrade" ||
          descriptor.type === "floorBreak" ? 1 : 2,
    itemCount: descriptor.type === "buyItem"
      ? Math.min(5, Math.max(1, Math.floor(descriptor.qty) || 1)) : 1,
  };
}
function claimDeferredDebitFlightDb(db, userId, candidate, token,
    nowMs, opts = {}) {
  const intent = ownBurnIntent(db, userId, candidate.intentId);
  if (!intent || !oneClickAuth(db, userId)) return null;
  // Ronda 17 (medio): con saldo re-leído (preclaim) la
  // cobertura se revalida también para un vuelo ya
  // firmado (existing): emitirlo tras vender el saldo
  // dejaba la cola/deuda sin respaldo al entregar. Sin
  // opts.bankBalance (flush de deuda heredada, que paga
  // obligación) no se bloquea el débito mismo.
  if (opts && "bankBalance" in opts &&
      opts.txAlreadyMined !== true) {
    try {
      assertIntentBankCoverageDb(
        db, userId, intent, opts.bankBalance, nowMs, opts);
      if (typeof opts.bankBalance !== "number")
        throw new Error("bank_balance_unreadable");
    } catch {
      return null;
    }
  } else if (opts && opts.serverSave !== undefined) {
    persistAccruedConsumptionDb(
      db, userId, opts.serverSave || null, nowMs);
  }
  const existing = intent.deferredDebitFlight;
  if (existing && existing.rawTx) {
    if ((existing.claimUntil || 0) > nowMs) return null;
    existing.claimUntil = nowMs + 120_000;
    existing.claimToken = token;
    return { ...existing, intentId: intent.id };
  }
  if (existing && (existing.claimUntil || 0) > nowMs) return null;
  // Ronda 12 (alto): el mismo vuelo sirve pre-entrega
  // (candidate.preClaim, diferido aún no registrado como
  // deuda) y para la deuda heredada ya reclamada; el tope
  // es lo aún no debitado en ambos casos.
  const amount = round2(Math.min(
    candidate.amount, deferredUnpaidOf(intent)));
  if (!(amount > 0.001)) return null;
  intent.deferredDebitFlight = {
    id: crypto.randomUUID(), amount,
    ...(candidate.preClaim ? { preClaim: true } : {}),
    refId: deferredRefOf(intent),
    txHash: null, rawTx: null, createdAt: nowMs,
    claimToken: token, claimUntil: nowMs + 120_000,
  };
  return { ...intent.deferredDebitFlight, intentId: intent.id };
}
/** Ronda 12: limpia un vuelo diferido concreto (CAS por
 *  id) cuando su tx no se emitió o su nonce lo consumió
 *  otra tx: el siguiente intento firma con nonce nuevo en
 *  vez de esperar a que caduque el lease. */
function clearDeferredDebitFlightDb(db, userId, intentId, flightId) {
  const intent = ownBurnIntent(db, userId, intentId);
  if (!intent || !intent.deferredDebitFlight ||
      intent.deferredDebitFlight.id !== flightId)
    return { cleared: false };
  delete intent.deferredDebitFlight;
  return { cleared: true };
}
function persistDeferredDebitTxDb(db, userId, intentId, token,
    prepared, nowMs, opts = {}) {
  const intent = ownBurnIntent(db, userId, intentId);
  if (!intent || !oneClickAuth(db, userId)) return { persisted: false };
  // Ronda 17 (medio): persistir el débito diferido con
  // saldo re-leído justo antes; existing sin revalidar
  // era el mismo agujero que en el pago.
  if (opts && "bankBalance" in opts &&
      opts.txAlreadyMined !== true) {
    try {
      assertIntentBankCoverageDb(
        db, userId, intent, opts.bankBalance, nowMs, opts);
      if (typeof opts.bankBalance !== "number")
        throw new Error("bank_balance_unreadable");
    } catch {
      return { persisted: false, reason: "burn_intent_uncovered" };
    }
  } else if (opts && opts.serverSave !== undefined) {
    persistAccruedConsumptionDb(
      db, userId, opts.serverSave || null, nowMs);
  }
  const flight = intent.deferredDebitFlight;
  if (!flight || flight.claimToken !== token)
    return { persisted: false, prepared: flight && flight.rawTx
      ? { ...flight, intentId } : null };
  if (flight.rawTx)
    return { persisted: false, prepared: { ...flight, intentId } };
  intent.deferredDebitFlight = {
    ...flight, txHash: prepared.txHash, rawTx: prepared.rawTx,
    nonce: prepared.nonce,
    operator: prepared.operator || flight.operator || null,
    claimUntil: nowMs + 120_000,
  };
  return { persisted: true };
}
/** Finaliza el débito diferido UNA vez: limpia la cola de
 *  su kind, registra la tx (verify posterior ya no limpia
 *  otra vez) y liquida el diferido liberando lo retenido.
 *  Ronda 12 (alto), tramo pre-entrega (diferido aún no
 *  registrado como deuda): no toca la quema pendiente
 *  —nunca entró—; acumula deferredPrepaid y, al cubrir el
 *  total, marca el diferido registrado con remaining 0
 *  para que el reclamo entregue sin volver a debitar ni a
 *  crear deuda. Re-finalizar el mismo vuelo no re-debita. */
function finalizeDeferredDebitDb(db, userId, intentId, flight) {
  const intent = ownBurnIntent(db, userId, intentId);
  const ledger = db.balances && db.balances[userId];
  if (!intent || !ledger) return { finalized: false };
  if (!intent.deferredDebitFlight ||
      intent.deferredDebitFlight.id !== flight.id)
    return { finalized: false, already: true };
  delete intent.deferredDebitFlight;
  const eco = ensureEconomy(ledger);
  db.economyTxs = db.economyTxs && typeof db.economyTxs === "object"
    ? db.economyTxs : {};
  const already = flight.txHash &&
    db.economyTxs[lower(flight.txHash)];
  const preClaim = flight.preClaim === true &&
    !intent.deferredRecorded;
  const kind = burnKindForDescriptor(intent.descriptor);
  if (preClaim) {
    // Aunque verifyEconomyTx hubiera registrado el hash
    // antes, el tramo debitó en cadena: cuenta como pagado
    // igual (sin duplicar contadores ni registro).
    intent.deferredPrepaid = round2(Math.min(
      Math.max(0, Number(intent.deferredBurn) || 0),
      (Number(intent.deferredPrepaid) || 0) + flight.amount));
    if (deferredUnpaidOf(intent) <= 0.001) {
      intent.deferredPrepaid = round2(
        Math.max(0, Number(intent.deferredBurn) || 0));
      intent.deferredRecorded = true;
      intent.deferredRemaining = 0;
    }
    if (!already) {
      eco.burnedOnChain = round2(
        (eco.burnedOnChain || 0) + flight.amount);
      if (typeof eco.lastBankBalance === "number")
        eco.lastBankBalance = round2(Math.max(
          0, eco.lastBankBalance - flight.amount));
      if (flight.txHash)
        db.economyTxs[lower(flight.txHash)] = {
          userId, kind, amount: flight.amount, at: Date.now(),
          intentId, queueCleared: 0, deferredDebit: true,
          deferredPreClaim: true,
          events: [{ kind, amount: flight.amount }],
        };
    }
    return { finalized: true, already: Boolean(already),
      preClaim: true,
      deferredPrepaid: intent.deferredPrepaid,
      deferredUnpaid: deferredUnpaidOf(intent),
      settled: 0, released: 0 };
  }
  if (!already) {
    // Ronda 15: el diferido limpia solo la deuda de su
    // kind; el resto no cruza a la cola de consumo ajena.
    const ownKey = kind === "burnUpgrade"
      ? "pendingBurnUpgrade" : "pendingBurnItem";
    eco[ownKey] = round2(Math.max(
      0, (eco[ownKey] || 0) - flight.amount));
    eco.burnedOnChain = round2(
      (eco.burnedOnChain || 0) + flight.amount);
    if (typeof eco.lastBankBalance === "number")
      eco.lastBankBalance = round2(Math.max(
        0, eco.lastBankBalance - flight.amount));
    if (flight.txHash)
      db.economyTxs[lower(flight.txHash)] = {
        userId, kind, amount: flight.amount, at: Date.now(),
        intentId, queueCleared: flight.amount, deferredDebit: true,
        events: [{ kind, amount: flight.amount }],
      };
  }
  const settled = settleDeferredBurnDb(db, userId);
  return { finalized: true, already: Boolean(already),
    settled: settled.settled, released: settled.released };
}

/** Categoría/itemCount de spendGoldFor según descriptor. */
function spendCategoryOf(descriptor) {
  const d = descriptor || {};
  return {
    category: d.type === "buyItem" ? 0
      : d.type === "build" || d.type === "upgrade" ||
          d.type === "floorBreak" ? 1 : 2,
    itemCount: d.type === "buyItem"
      ? Math.min(5, Math.max(1, Math.floor(d.qty) || 1)) : 1,
  };
}
/** Emite el vuelo de débito diferido ya persistido.
 *  Ronda 12 (medio): si su nonce ya lo consumió otra tx y
 *  el hash no existe en cadena, el vuelo se limpia (CAS) y
 *  se lanza nonceConsumed/sent=false para re-emitirlo con
 *  nonce nuevo, en vez de reemitir una rawTx varada y
 *  esperar su recibo para siempre. */
async function broadcastDeferredDebitFlight(
  userId, intentId, flight, deps = {},
) {
  if (typeof flight.nonce === "number" && flight.txHash) {
    try {
      const operator = flight.operator ||
        lower(GOLD_CONFIG.bankOperatorWallet);
      const [countHex, existingTx] = await Promise.all([
        rpc("eth_getTransactionCount", [operator, "latest"], deps),
        rpc("eth_getTransactionByHash", [flight.txHash], deps),
      ]);
      if (!existingTx && parseInt(countHex, 16) > flight.nonce) {
        await mutateDb((db) => clearDeferredDebitFlightDb(
          db, userId, intentId, flight.id)).catch(() => undefined);
        throw new MintError(
          "mint_nonce_consumed: el nonce lo consumió otra transacción y este débito no se emitió; se re-emite con nonce nuevo",
          { txHash: lower(flight.txHash), sent: false,
            nonceConsumed: true },
        );
      }
    } catch (error) {
      if (error instanceof MintError) throw error;
      /* sin lectura firme se reemite la misma rawTx */
    }
  }
  return broadcastBankOperatorTx(flight,
    (receipt) => verifyBankEventReceipt(receipt,
      "0x5d01d31e79cc83c26cc02da515cb9dc595914df5aa3e9faef5e70ced66705539",
      userId, flight.amount),
    { ...deps, mintTimeoutMs: deps.mintTimeoutMs ?? 20_000,
      mintPollMs: deps.mintPollMs ?? 1_000 });
}

async function flushBankOperatorMovements(userId, syncResult, deps = {}) {
  if (!operatorPrivateKey(deps)) return null;
  const allocateNonce = allocateOperatorNonce;
  const abandonNonce = abandonOperatorNonce;
  let earnedCredit = null;
  let consumptionSettledExtra = 0;
  let bankBalance = typeof syncResult.bankBalance === "number" &&
      Number.isFinite(syncResult.bankBalance)
    ? syncResult.bankBalance : null;
  // Ronda 18 (medio-bajo): sin saldo fresco válido no
  // se acredita ni se debita en el flush (fail-closed,
  // se reintenta en la siguiente sync); el saldo stale
  // del libro nunca manda. La partida recibida se
  // observa/foldea antes de acreditar nada.
  if (bankBalance === null) {
    const fresh = await fetchBankState(userId, deps)
      .catch(() => ({ ok: false, balance: null }));
    if (!fresh.ok || typeof fresh.balance !== "number")
      return null;
    bankBalance = fresh.balance;
  }
  const flushServerSave = deps.serverSave !== undefined
    ? deps.serverSave : syncResult.serverSave || null;
  if (flushServerSave)
    await mutateDb((db) => {
      observeSaveDb(db, userId, flushServerSave, Date.now());
      return { folded: true };
    }).catch(() => undefined);

  // --- Oro ganado -> saldo vendible del Banco ---
  // Ronda 18 (medio): el crédito entrante primero paga
  // la deuda sin respaldo: solo entra vendible el
  // exceso sobre la obligación (sellableCreditExcessDb
  // en la reserva del vuelo); el resto queda sin
  // acreditar y el consumo/diferido de este flush (o el
  // neteo de la siguiente sync) lo cobra antes.
  const creditEarnedOnce = async (earnedWanted) => {
  if (earnedWanted >= 1) {
    let earnedFlight = null;
    try {
      // v0.625: earnedCreditedOn/GlobalOn son internos
      // sin getter desde BankV4; lo que cabe hoy (15/día,
      // 500 global) se simula contra el Banco.
      const amount = (await bankOperatorFitCents({
        kind: "earned",
        operator: lower(deps.operatorAddress ||
          GOLD_CONFIG.bankOperatorWallet),
        hiCents: Math.min(Math.round(earnedWanted * 100),
          GOLD_CONFIG.bankEarnedDailyCapGold * 100),
        minCents: 100,
        buildData: (cents) =>
          selectorOf("creditEarned(address,uint256,bytes32)") +
          lower(userId).replace(/^0x/, "").padStart(64, "0") +
          wordHex(BigInt(cents) * 10n ** 16n) +
          crypto.randomBytes(32).toString("hex"),
      }, deps)) / 100;
      if (amount >= 1) {
        let earnedFlightMined = false;
        try {
          const { db: peekDb } = await docRead({ cached: true });
          const peekEco = peekDb.balances[userId] &&
            peekDb.balances[userId].economy;
          const peekFlight = peekEco &&
            peekEco.earnedCreditInFlight;
          if (peekFlight && peekFlight.rawTx && peekFlight.txHash) {
            const existingTx = await rpc(
              "eth_getTransactionByHash", [peekFlight.txHash],
              deps).catch(() => null);
            earnedFlightMined = Boolean(existingTx);
          }
        } catch { /* sin lectura firme manda el gate */ }
        let flight = await mutateDb((db) => {
          const ledger = db.balances[userId];
          if (!ledger) return null;
          const eco = ensureEconomy(ledger);
          const claimToken = crypto.randomUUID();
          const claimUntil = Date.now() + 120_000;
          if (eco.earnedCreditInFlight) {
            const existing = eco.earnedCreditInFlight;
            // Ronda 18: un vuelo ya reservado tampoco se
            // emite si la deuda quedó sin respaldo tras
            // reservarlo (salvo tx ya minada, que ya entró
            // en el Banco y solo se finaliza).
            if (!earnedFlightMined &&
                sellableCreditExcessDb(db, userId,
                  existing.amount, bankBalance,
                  flushServerSave).sellable <
                  existing.amount - 0.001)
              return null;
            // v0.336 (bajo 116): vuelo con lease vivo no se
            // espera en duplicado; devuelve pendiente.
            if (existing.rawTx &&
                (existing.claimUntil || 0) > Date.now()) return null;
            if (existing.rawTx) {
              existing.claimUntil = Date.now() + 120_000;
              return { ...existing };
            }
            if ((existing.claimUntil || 0) > Date.now()) return null;
            existing.claimToken = claimToken;
            existing.claimUntil = claimUntil;
            return { ...existing };
          }
          const uncredited = round2(Math.max(
            0, (eco.earnedEntitlement || 0) - (eco.earnedMinted || 0) -
              reservedBurnCoverage(db, userId),
          ));
          const reservedCandidate =
            round2(Math.min(amount, uncredited));
          const reserved = sellableCreditExcessDb(
            db, userId, reservedCandidate, bankBalance,
            flushServerSave).sellable;
          if (reserved < 1) return null;
          eco.earnedCreditInFlight = {
            id: crypto.randomUUID(), amount: reserved,
            txHash: null, rawTx: null, createdAt: Date.now(),
            claimToken, claimUntil,
          };
          return { ...eco.earnedCreditInFlight };
        });
        earnedFlight = flight;
        if (flight) {
          // Ronda 13 (bajo): si el nonce lo consumió otra tx
          // (nonceConsumed) el vuelo NO se limpia: perder el
          // flight.id (creditId idempotente en cadena)
          // permitía un segundo crédito con id nuevo. Se
          // re-prepara con nonce nuevo reutilizando el
          // mismo id/importe (acotado); si se agotan los
          // intentos el vuelo queda persistido sin rawTx
          // para re-prepararlo en la siguiente sync.
          let done = null;
          for (let attempt = 0; ; attempt++) {
            try {
              if (!flight.rawTx) {
                const prepared = await prepareBankOperatorTx({
                  data: bankCreditEarnedCalldata(
                    userId, flight.amount, flight.id),
                  allocateNonce,
                }, deps);
                flight = { ...flight, ...prepared };
                earnedFlight = flight;
                const persisted = await mutateDb((db) => {
                  const eco = ensureEconomy(db.balances[userId]);
                  if (eco.earnedCreditInFlight &&
                      eco.earnedCreditInFlight.id === flight.id &&
                      eco.earnedCreditInFlight.claimToken ===
                        flight.claimToken) {
                    eco.earnedCreditInFlight =
                      { ...flight, claimUntil: Date.now() + 120_000 };
                    return true;
                  }
                  return false;
                });
                if (!persisted) throw new Error("flight_claim_lost");
              }
              // Ronda 18: revalidación en mutación justo
              // antes de emitir; si la deuda apareció o
              // quedó sin respaldo tras reservar/preparar,
              // el vuelo queda persistido sin emitir.
              if (!earnedFlightMined) {
                const gateOk = await mutateDb((db) =>
                  sellableCreditExcessDb(db, userId,
                    flight.amount, bankBalance,
                    flushServerSave).sellable >=
                    flight.amount - 0.001)
                  .catch(() => false);
                if (!gateOk) {
                  const blocked = new Error(
                    "earned_credit_debt_blocked");
                  blocked.debtBlocked = true;
                  throw blocked;
                }
              }
              done = await broadcastBankOperatorTx(flight, (receipt) =>
                verifyBankEventReceipt(
                  receipt, BANK_EVENT_TOPICS.earnedCredited,
                  userId, flight.amount,
                ), deps);
              break;
            } catch (error) {
              if (!error || !error.nonceConsumed || attempt >= 3)
                throw error;
              const reset = await mutateDb((db) => {
                const eco = ensureEconomy(db.balances[userId]);
                if (eco.earnedCreditInFlight &&
                    eco.earnedCreditInFlight.id === flight.id) {
                  eco.earnedCreditInFlight = {
                    ...eco.earnedCreditInFlight,
                    txHash: null, rawTx: null, nonce: null,
                    operator: null,
                    claimUntil: Date.now() + 120_000,
                  };
                  return { ...eco.earnedCreditInFlight };
                }
                return null;
              }).catch(() => null);
              if (!reset) throw error;
              flight = reset;
              earnedFlight = flight;
            }
          }
          await mutateDb((db) =>
            finalizeEarnedFlightDb(db, userId, flight));
          earnedCredit = { amount: flight.amount, txHash: done.txHash };
          if (bankBalance !== null)
            bankBalance = round2(bankBalance + flight.amount);
        }
      }
    } catch (error) {
      // v0.625: la causa real al registro de fondo; antes
      // el flush fallaba en silencio (getters internos).
      if (!error?.debtBlocked) {
        const failure = mintFailureOf(error, {
          kind: "earned", amount: earnedWanted });
        await recordGoldError(userId, failure.code,
          failure.detail);
      }
      if (error && error.debtBlocked && earnedFlight) {
        await mutateDb((db) => {
          const eco = ensureEconomy(db.balances[userId]);
          if (eco.earnedCreditInFlight &&
              eco.earnedCreditInFlight.id === earnedFlight.id)
            eco.earnedCreditInFlight.claimUntil = 0;
          return { kept: true };
        }).catch(() => undefined);
      } else if (error && error.nonceConsumed && earnedFlight) {
        // Ronda 13: intentos agotados o reset fallido: el
        // vuelo se conserva con su id, sin rawTx/nonce y
        // con el lease vencido para re-prepararlo con
        // nonce nuevo en la siguiente sync. Nunca se limpia
        // (eso perdía la idempotencia del creditId).
        await mutateDb((db) => {
          const eco = ensureEconomy(db.balances[userId]);
          if (eco.earnedCreditInFlight &&
              eco.earnedCreditInFlight.id === earnedFlight.id)
            eco.earnedCreditInFlight = {
              ...eco.earnedCreditInFlight,
              txHash: null, rawTx: null, nonce: null,
              operator: null, claimUntil: 0,
            };
          return { kept: true };
        }).catch(() => undefined);
      } else if (error && error.sent === false && earnedFlight &&
          earnedFlight.rawTx) {
      // Revertida en cadena (v0.255): no reintentar la misma
      // rawTx para siempre; se libera el vuelo y la próxima
      // sync firma una nueva. El derecho queda intacto.
        await mutateDb((db) => {
          const eco = ensureEconomy(db.balances[userId]);
          if (eco.earnedCreditInFlight &&
              eco.earnedCreditInFlight.id === earnedFlight.id)
            eco.earnedCreditInFlight = null;
          db.economyTxs = db.economyTxs &&
            typeof db.economyTxs === "object" ? db.economyTxs : {};
          if (earnedFlight.txHash)
            db.economyTxs[lower(earnedFlight.txHash)] = {
              userId, kind: "earnedMintFailed",
              amount: earnedFlight.amount, at: Date.now(), events: [],
            };
          return { failed: true };
        }).catch(() => undefined);
      } else if (earnedFlight &&
          typeof earnedFlight.nonce === "number" &&
          !(error && error.sent === true)) {
        // Incluye flight_claim_lost con rawTx firmada pero no
        // persistida/emitida: el nonce vuelve al pool (v0.301).
        await abandonNonce(earnedFlight.nonce);
      }
    }
  }
  };
  await creditEarnedOnce(
    Math.max(0, syncResult.earnedUncredited || 0));

  // --- Consumo automático -> débito del saldo ---
  // Ronda 18: candidato recomputado con el saldo ya
  // actualizado por el crédito (o su bloqueo), no el de
  // la sync capado por el saldo pre-crédito.
  let candidate = syncResult.consumptionCandidate || {};
  try {
    const { db: candidateDb } = await docRead();
    candidate = consumptionCandidateDb(
      candidateDb, userId, bankBalance);
  } catch { /* manda el candidato de la sync */ }
  // Ronda 13: trabajos desde la cola acumulada; el robo
  // puede venir en varias claves de incidente (FIFO) y se
  // debita una por una reutilizando el slot de vuelo tras
  // finalizar la anterior, cada una con su clave.
  const consumptionJobs = [];
  if ((candidate.upkeep || 0) > 0)
    consumptionJobs.push({ key: "upkeep", category: 3,
      wanted: round2(candidate.upkeep), stealKey: null });
  const candidateStealEntries =
    Array.isArray(candidate.stealEntries) &&
      candidate.stealEntries.length
      ? candidate.stealEntries
      : (candidate.steal || 0) > 0
        ? [{ key: candidate.stealKey || null,
            amount: candidate.steal }] : [];
  for (const entry of candidateStealEntries)
    if ((entry.amount || 0) > 0)
      consumptionJobs.push({ key: "steal", category: 4,
        wanted: round2(entry.amount),
        stealKey: entry.key || null });
  for (const job of consumptionJobs) {
    const { key, category } = job;
    const wanted = job.wanted;
    if (!(wanted > 0)) continue;
    let consumptionFlight = null;
    try {
      // v0.625: consumedOn/GlobalOn también son internos
      // sin getter; el débito que cabe hoy se simula.
      const amount = (await bankOperatorFitCents({
        kind: "consumption",
        operator: lower(deps.operatorAddress ||
          GOLD_CONFIG.bankOperatorWallet),
        hiCents: Math.floor(Math.min(wanted, bankBalance,
          GOLD_CONFIG.bankConsumptionDailyCapGold) * 100),
        minCents: 1,
        buildData: (cents) =>
          selectorOf(
            "debitConsumption(address,uint256,uint8,bytes32)") +
          lower(userId).replace(/^0x/, "").padStart(64, "0") +
          wordHex(BigInt(cents) * 10n ** 16n) +
          wordHex(BigInt(category)) +
          crypto.randomBytes(32).toString("hex"),
      }, deps)) / 100;
      if (!(amount > 0)) continue;
      let flight = await mutateDb((db) => {
        const ledger = db.balances[userId];
        if (!ledger) return null;
        const eco = ensureEconomy(ledger);
        eco.consumptionInFlight =
          eco.consumptionInFlight && typeof eco.consumptionInFlight === "object"
            ? eco.consumptionInFlight : {};
        const existing = eco.consumptionInFlight[key];
        const claimToken = crypto.randomUUID();
        const claimUntil = Date.now() + 120_000;
        if (existing) {
          // Ronda 13: un vuelo de robo de otra clave no se
          // finaliza como si fuera este trabajo.
          if (key === "steal" &&
              (existing.stealKey || null) !== job.stealKey)
            return null;
          if (existing.rawTx &&
              (existing.claimUntil || 0) > Date.now()) return null;
          if (existing.rawTx) {
            existing.claimUntil = Date.now() + 120_000;
            return { ...existing };
          }
          if ((existing.claimUntil || 0) > Date.now()) return null;
          existing.claimToken = claimToken;
          existing.claimUntil = claimUntil;
          return { ...existing };
        }
        // Ronda 15 (medio): la reserva del vuelo sale solo
        // de la deuda de su tipo (upkeep->upgrade,
        // robo->item); la deuda del otro tipo es de otra
        // obligación y no respalda este débito.
        const burnLeft = key === "upkeep"
          ? (eco.pendingBurnUpgrade || 0)
          : (eco.pendingBurnItem || 0);
        const otherFlight = 0;
        // Ronda 13: la reserva no pasa de la cola sin
        // liquidar de su categoría/clave.
        const queueLeft = key === "upkeep"
          ? consumptionQueueAmount(eco.consumptionQueueUpkeep)
          : job.stealKey
            ? (stealQueueEntries(eco)[job.stealKey] || 0)
            : consumptionQueueAmount(eco.consumptionQueueSteal);
        const reserved = round2(Math.min(
          amount, Math.max(0, burnLeft - otherFlight),
          Math.max(0, queueLeft),
        ));
        if (!(reserved > 0)) return null;
        eco.consumptionInFlight[key] = {
          id: crypto.randomUUID(), amount: reserved, category,
          txHash: null, rawTx: null, createdAt: Date.now(),
          claimToken, claimUntil,
          // Ronda 10/13: cola de robo ligada a su incidente.
          ...(key === "steal" && job.stealKey
            ? { stealKey: job.stealKey } : {}),
        };
        return { ...eco.consumptionInFlight[key] };
      });
      consumptionFlight = flight;
      if (!flight) {
        // Vuelo de robo ocupado/otra clave: las siguientes
        // claves esperan a la próxima sync.
        if (key === "steal") break;
        continue;
      }
      // Ronda 13 (bajo): nonceConsumed no limpia el vuelo
      // de consumo (perder el flight.id/debitId permitía
      // un segundo débito con id nuevo): se re-prepara con
      // nonce nuevo reutilizando el mismo id/importe/clave
      // (acotado); agotados los intentos queda persistido
      // sin rawTx para la siguiente sync.
      for (let attempt = 0; ; attempt++) {
        try {
          if (!flight.rawTx) {
            const prepared = await prepareBankOperatorTx({
              data: bankDebitConsumptionCalldata(
                userId, flight.amount, category, flight.id,
              ),
              allocateNonce,
            }, deps);
            flight = { ...flight, ...prepared };
            consumptionFlight = flight;
            const persisted = await mutateDb((db) => {
              const eco = ensureEconomy(db.balances[userId]);
              if (eco.consumptionInFlight &&
                  eco.consumptionInFlight[key] &&
                  eco.consumptionInFlight[key].id === flight.id &&
                  eco.consumptionInFlight[key].claimToken ===
                    flight.claimToken) {
                eco.consumptionInFlight[key] =
                  { ...flight, claimUntil: Date.now() + 120_000 };
                return true;
              }
              return false;
            });
            if (!persisted) throw new Error("flight_claim_lost");
          }
          await broadcastBankOperatorTx(flight, (receipt) =>
            verifyBankEventReceipt(
              receipt, BANK_EVENT_TOPICS.consumo,
              userId, flight.amount,
            ), deps);
          break;
        } catch (error) {
          if (!error || !error.nonceConsumed || attempt >= 3)
            throw error;
          const reset = await mutateDb((db) => {
            const eco = ensureEconomy(db.balances[userId]);
            if (eco.consumptionInFlight &&
                eco.consumptionInFlight[key] &&
                eco.consumptionInFlight[key].id === flight.id) {
              eco.consumptionInFlight[key] = {
                ...eco.consumptionInFlight[key],
                txHash: null, rawTx: null, nonce: null,
                operator: null,
                claimUntil: Date.now() + 120_000,
              };
              return { ...eco.consumptionInFlight[key] };
            }
            return null;
          }).catch(() => null);
          if (!reset) throw error;
          flight = reset;
          consumptionFlight = flight;
        }
      }
      await mutateDb((db) =>
        finalizeConsumptionFlightDb(db, userId, key, flight));
      consumptionSettledExtra = round2(
        consumptionSettledExtra + flight.amount,
      );
      if (bankBalance !== null)
        bankBalance = round2(Math.max(0, bankBalance - flight.amount));
    } catch (error) {
      // v0.625: causa real al registro de fondo.
      {
        const failure = mintFailureOf(error, {
          kind: "consumption", amount: wanted });
        await recordGoldError(userId, failure.code,
          failure.detail);
      }
      if (error && error.nonceConsumed && consumptionFlight) {
        // Ronda 13: el vuelo se conserva con su id, sin
        // rawTx/nonce y lease vencido, para re-prepararlo
        // con nonce nuevo en la siguiente sync.
        await mutateDb((db) => {
          const eco = ensureEconomy(db.balances[userId]);
          if (eco.consumptionInFlight &&
              eco.consumptionInFlight[key] &&
              eco.consumptionInFlight[key].id ===
                consumptionFlight.id)
            eco.consumptionInFlight[key] = {
              ...eco.consumptionInFlight[key],
              txHash: null, rawTx: null, nonce: null,
              operator: null, claimUntil: 0,
            };
          return { kept: true };
        }).catch(() => undefined);
        if (key === "steal") break;
      } else if (error && error.sent === false && consumptionFlight &&
          consumptionFlight.rawTx) {
        await mutateDb((db) => {
          const eco = ensureEconomy(db.balances[userId]);
          if (eco.consumptionInFlight &&
              eco.consumptionInFlight[key] &&
              eco.consumptionInFlight[key].id === consumptionFlight.id)
            eco.consumptionInFlight[key] = null;
          db.economyTxs = db.economyTxs &&
            typeof db.economyTxs === "object" ? db.economyTxs : {};
          if (consumptionFlight.txHash)
            db.economyTxs[lower(consumptionFlight.txHash)] = {
              userId, kind: "consumptionFailed",
              amount: consumptionFlight.amount, at: Date.now(), events: [],
            };
          return { failed: true };
        }).catch(() => undefined);
      } else if (consumptionFlight &&
          typeof consumptionFlight.nonce === "number" &&
          !(error && error.sent === true)) {
        await abandonNonce(consumptionFlight.nonce);
      }
    }
  }

  // --- Diferido -> débito operator al volver allowance ---
  // Ronda 10 (bajo): si el allowance diario y la
  // autorización 1 clic ya cubren (parte de) el diferido,
  // el operator lo debita en esta misma sync/flush con
  // spendGoldFor y el refId determinista del tramo (ronda
  // 12: el de la intención ya lo consumió la parte
  // onChainAmount); al liquidar se libera la procedencia
  // retenida. Sin allowance o sin 1 clic no se fuerza
  // nada: sigue retenido. Solo deuda YA registrada
  // (reclamos heredados): el diferido pre-entrega no se
  // debita aquí, se debita entero antes de entregar.
  let deferredDebit = null;
  if (operatorBankActive()) {
    let deferredFlight = null;
    try {
      const allowance = await fetchSpendAllowanceOnChain(userId, deps);
      const { db: dbNow } = await docRead({ cached: true });
      const probe = deferredDebitCandidateDb(dbNow, userId, {
        allowance, bankBalance,
      });
      if (probe) {
        const dailyAllowance = await fetchSpendAllowance(
          userId, probe.descriptor,
          deferredRemainingOf(
            ownBurnIntent(dbNow, userId, probe.intentId) || {}),
          deps).catch(() => null);
        const candidate = deferredDebitCandidateDb(dbNow, userId, {
          allowance, dailyAllowance, bankBalance,
        });
        if (candidate) {
          const claimToken = crypto.randomUUID();
          let flight = await mutateDb((db) =>
            claimDeferredDebitFlightDb(
              db, userId, candidate, claimToken, Date.now()));
          deferredFlight = flight;
          if (flight) {
            if (!flight.rawTx) {
              const refId = flight.refId ||
                deferredRefOf(ownBurnIntent(
                  dbNow, userId, candidate.intentId) || {});
              const data = selectorOf(
                "spendGoldFor(address,uint256,uint8,uint8,bytes32)") +
                bankAddressWord(userId) +
                wordHex(BigInt(Math.round(flight.amount * 1e6)) *
                  10n ** 12n) +
                wordHex(candidate.category) +
                wordHex(candidate.itemCount) + refId;
              const prepared = await prepareBankOperatorTx({
                data, allocateNonce, allowSellPaused: true,
                revertErrors: {
                  cap: "spend_daily_cap",
                  insufficient: "one_click_allowance",
                } }, deps);
              flight = { ...flight, ...prepared };
              deferredFlight = flight;
              const persisted = await mutateDb((db) =>
                persistDeferredDebitTxDb(
                  db, userId, candidate.intentId, claimToken,
                  prepared, Date.now()));
              if (!persisted.persisted) {
                await abandonNonce(prepared.nonce);
                flight = persisted.prepared;
                deferredFlight = flight;
              }
            }
            if (flight && flight.rawTx) {
              const sent = await broadcastDeferredDebitFlight(
                userId, candidate.intentId, flight, deps);
              await mutateDb((db) => finalizeDeferredDebitDb(
                db, userId, candidate.intentId, flight));
              deferredDebit = {
                intentId: candidate.intentId,
                amount: flight.amount, txHash: sent.txHash,
              };
              if (bankBalance !== null)
                bankBalance = round2(Math.max(
                  0, bankBalance - flight.amount));
            }
          }
        }
      }
    } catch (error) {
      if (error && error.sent === false && deferredFlight &&
          deferredFlight.rawTx && deferredFlight.intentId) {
        await mutateDb((db) => {
          const intent = ownBurnIntent(
            db, userId, deferredFlight.intentId);
          if (intent && intent.deferredDebitFlight &&
              intent.deferredDebitFlight.id === deferredFlight.id)
            delete intent.deferredDebitFlight;
          db.economyTxs = db.economyTxs &&
            typeof db.economyTxs === "object" ? db.economyTxs : {};
          if (deferredFlight.txHash)
            db.economyTxs[lower(deferredFlight.txHash)] = {
              userId, kind: "deferredDebitFailed",
              amount: deferredFlight.amount, at: Date.now(),
              events: [],
            };
          return { failed: true };
        }).catch(() => undefined);
      } else if (deferredFlight &&
          typeof deferredFlight.nonce === "number" &&
          !(error && error.sent === true)) {
        await abandonNonce(deferredFlight.nonce);
      }
    }
  }

  // Ronda 18: si el crédito quedó bloqueado por deuda
  // y este flush debitó consumo/diferido que la
  // respaldaba, se reintenta una vez con el saldo ya
  // actualizado; un crédito parcial ya emitido no se
  // completa aquí (eso reabriría el exceso vendible).
  if (!earnedCredit &&
      (consumptionSettledExtra > 0 || deferredDebit))
    await creditEarnedOnce(
      Math.max(0, syncResult.earnedUncredited || 0));

  if (!earnedCredit && !(consumptionSettledExtra > 0) &&
      !deferredDebit) return null;
  const { db } = await docRead();
  const ledgerAfter = db.balances[userId];
  const ecoAfter = ledgerAfter ? ensureEconomy(ledgerAfter) : {};
  return {
    earnedCredit,
    deferredDebit,
    consumptionSettled: round2(
      (syncResult.consumptionSettled || 0) + consumptionSettledExtra,
    ),
    bankBalance,
    economy: publicEconomy(ledgerAfter),
    // Lo acreditado al Banco ya está en bankBalance: no se
    // suma otra vez como pendiente (v0.313).
    earnedUncredited: round2(Math.max(
      0, (syncResult.earnedUncredited || 0) -
        (earnedCredit ? earnedCredit.amount : 0),
    )),
    startCreditAvailable: round2(Math.max(
      0, (ecoAfter.startCredit || 0) -
        reservedStartCredit(
          db, userId, null, ecoAfter.startCredit || 0),
    )),
    goldMovements: publicGoldMovements(ledgerAfter),
  };
}

/** Ronda 12 (alto): debita el diferido ANTES de entregar.
 *  La reserva server-side no bloquea sellGold/sellGoldUsdc
 *  en el contrato: entregar una compra de 1.677 firmando
 *  solo 1.000 dejaba vender los 677 diferidos al 70% sin
 *  pagarlos (el débito automático solo llegaba en un flush
 *  posterior con 1 clic activo). Ahora ninguna entrega con
 *  diferido ocurre sin débito real previo: se exige 1 clic
 *  activo con autorización onchain >= diferido restante y
 *  se debita entero con spendGoldFor (tramos de <=1.000,
 *  tope por llamada del contrato, acotados además por el
 *  allowance diario que quede) antes de marcar claimed.
 *  Sin 1 clic suficiente la intención queda SIN reclamar
 *  —reclamable cuando autorice— en vez de entregar. Cada
 *  tramo va en el vuelo persistido de la intención
 *  (rawTx+nonce antes de emitir): si la respuesta se
 *  pierde, re-reclamar con el mismo intentId finaliza el
 *  vuelo sin re-debitar ni re-entregar, y lo ya debitado
 *  (deferredPrepaid) no se cobra dos veces. La deuda
 *  pendingBurn heredada (ya entregada) no pasa por aquí:
 *  sigue cobrándose en el flush como hasta ahora. */
/** Ronda 17 (medio): relectura FRESCA de saldo+partida
 *  justo antes de entregar/persistir/emitir, con fold
 *  del devengado persistido en su propia mutación (un
 *  rechazo no lo pierde). El saldo leído al inicio de la
 *  petición quedaba stale: vender en cadena entre la
 *  lectura y la entrega/emisión (sellGold no conoce la
 *  reserva) dejaba la deuda/cola sin respaldo y aun así
 *  se entregaba lo comerciable o se emitía la tx ya
 *  firmada. Si la tx ya minó, el oro ya salió y se
 *  finaliza sin revalidar ese importe. Sin lectura de
 *  saldo solo se tolera lo que el contrato impone por
 *  sí mismo (el pago/diferido mismo);
 *  cualquier otra obligación sin saldo conocido bloquea.
 *  Al bloquear se suelta el lease para reintentar en
 *  cuanto el saldo vuelva a respaldar la obligación; la
 *  tx firmada queda persistida, no se emite ni se pierde. */
async function freshIntentCoverageGate(userId, intentId, deps = {},
    opts = {}) {
  const [bankState, serverSave] = await Promise.all([
    fetchBankState(userId, deps),
    deps.serverSave !== undefined
      ? Promise.resolve(deps.serverSave)
      : fetchServerSave(userId, deps).catch(() => null),
  ]);
  // Fold en su propia mutación: un rechazo del gate no
  // pierde el devengado observado.
  await mutateDb((db) => {
    observeSaveDb(db, userId, serverSave, Date.now());
    return { folded: true };
  }).catch(() => undefined);
  let mined = false;
  if (opts.txHash) {
    const existingTx = await rpc(
      "eth_getTransactionByHash", [opts.txHash], deps)
      .catch(() => null);
    mined = Boolean(existingTx);
  }
  const freshBank = bankState.ok &&
      typeof bankState.balance === "number" &&
      Number.isFinite(bankState.balance)
    ? bankState.balance : null;
  if (mined && !opts.onValidated)
    return { mined, bankState, serverSave, bankBalance: freshBank };
  try {
    // Ronda 18 (medio + medio-bajo): revalidación de
    // respaldo y mutación de entrega/reclamo de vuelo
    // en la MISMA mutación (opts.onValidated), bajo el
    // mismo lock de documento: entre el gate y la
    // entrega ya no cabe otra mutación que cree deuda o
    // cambie la intención. Sin lectura fresca válida no
    // hay fallback al saldo stale ni allowance por lo
    // desconocido: no se paga/entrega/reclama y el
    // error es reintentable. Residual on-chain: una
    // venta directa sellGold entre la lectura fresca y
    // la emisión/entrega no la puede bloquear el
    // servidor (el contrato no conoce la reserva); la
    // ventana queda reducida a esa lectura inmediata.
    const result = await mutateDb((db) => {
      const intent = ownBurnIntent(db, userId, intentId);
      if (!intent) throw new Error("bad_burn_intent");
      if (!mined) {
        if (freshBank === null)
          throw new Error(
            `${opts.errorCode || "burn_intent_uncovered"}: ` +
            "no se pudo leer tu saldo del Banco (lectura " +
            "fresca no válida); no se paga ni se entrega " +
            "nada, reinténtalo en un rato");
        const { required } = intentBankRequiredDb(
          db, userId, intent, Date.now(), { serverSave });
        if (freshBank + 0.001 < required)
          throw new Error(
            `${opts.errorCode || "burn_intent_uncovered"}: ` +
            `tu saldo del Banco (${round2(freshBank)}) ` +
            `no cubre la deuda, la cola de consumo, el ` +
            `devengado y este gasto (${required}); la ` +
            `compra queda sin entregar/emitir hasta que el ` +
            `saldo vuelva a respaldar la obligación o se ` +
            `liquide el consumo pendiente`);
        const ledger = db.balances[userId];
        if (ledger)
          ensureEconomy(ledger).lastBankBalance =
            round2(freshBank);
        refreshSellDebtBlockDb(
          db, userId, freshBank, serverSave, Date.now());
        const delivered = opts.onValidated
          ? opts.onValidated(db, intent,
              { bankBalance: freshBank, serverSave, mined })
          : undefined;
        return { required, bankBalance: freshBank, delivered };
      }
      const delivered = opts.onValidated(db, intent,
        { bankBalance: freshBank, serverSave, mined });
      return { required: 0, bankBalance: freshBank, delivered };
    });
    return { mined, bankState, serverSave, ...result };
  } catch (error) {
    if (opts.releaseLease === "operator" ||
        opts.releaseLease === "deferred")
      await mutateDb((db) => {
        const intent = ownBurnIntent(db, userId, intentId);
        if (intent && opts.releaseLease === "operator")
          intent.operatorClaimUntil = 0;
        if (intent && opts.releaseLease === "deferred" &&
            intent.deferredDebitFlight)
          intent.deferredDebitFlight.claimUntil = 0;
        return { released: true };
      }).catch(() => undefined);
    throw error;
  }
}

async function debitDeferredPreClaim(userId, intentId, deps = {}) {
  const txHashes = [];
  let debitedNow = 0;
  let nonceRetries = 0;
  // Ronda 16 (medio): partida para derivar el consumo
  // devengado en la revalidación pre-entrega.
  let serverSave = deps.serverSave !== undefined
    ? deps.serverSave : undefined;
  for (;;) {
    const { db } = await docRead();
    const intent = ownBurnIntent(db, userId, intentId);
    if (!intent) throw new Error("bad_burn_intent");
    const unpaid = deferredUnpaidOf(intent);
    if (!(unpaid > 0.001))
      return { amount: debitedNow, txHashes,
        deferredPrepaid: round2(
          Math.max(0, Number(intent.deferredPrepaid) || 0)) };
    if (intent.status !== "burned" &&
        intent.status !== "no_burn_required")
      throw new Error("burn_intent_not_burned");
    if (!operatorBankActive() || !oneClickAuth(db, userId))
      throw new Error(
        `deferred_one_click_required: para entregar esta ` +
        `compra falta debitar ${unpaid} de oro diferido del ` +
        `Banco; activa 1 solo clic y autoriza al menos ` +
        `${unpaid}, luego reclama de nuevo. La compra queda ` +
        `sin reclamar y no se cobra dos veces`);
    if (!operatorPrivateKey(deps))
      throw new Error(
        `mint_not_configured: falta la variable de entorno ` +
        `${OPERATOR_KEY_ENV} en el servidor; la compra queda ` +
        `sin reclamar`);
    const existingFlight = intent.deferredDebitFlight;
    {
      // Ronda 17: la revalidación corre también con vuelo
      // ya firmado (existing) y con saldo+partida
      // re-leídos en cada tramo, no solo al crear el vuelo.
      if (!(existingFlight && existingFlight.rawTx)) {
      // Autorización firme insuficiente: no se debita ni un
      // tramo parcial; la intención espera a que autorice.
      // Lectura caída (null): manda el contrato en
      // spendGoldFor/estimateGas, como en operatorBurnIntent.
      const allowance = await fetchSpendAllowanceOnChain(userId, deps);
      if (allowance !== null && allowance + 0.001 < unpaid)
        throw new Error(
          `deferred_one_click_allowance: tu autorización de ` +
          `1 solo clic (${round2(allowance)}) no cubre el ` +
          `diferido de esta compra (${unpaid}); autoriza al ` +
          `menos ${unpaid} y reclama de nuevo. La compra ` +
          `queda sin reclamar`);
      const bankState = await fetchBankState(userId, deps);
      if (serverSave === undefined)
        serverSave = await fetchServerSave(userId, deps)
          .catch(() => null);
      // Ronda 16 (medio): el saldo debe cubrir el
      // diferido MÁS la deuda, la cola de consumo y el
      // devengado sin derivar. Antes solo se comparaba
      // contra el diferido: debitarlo dejaba el Banco
      // por debajo de la cola y esa obligación se
      // abandonaba al entregar. Un vuelo ya firmado no
      // pasa por aquí: debe finalizarse.
      const { required } = intentBankRequiredDb(
        db, userId, intent, Date.now(), { serverSave });
      // Ronda 18: sin fallback al saldo stale conocido.
      const bankKnown = bankState.ok &&
          typeof bankState.balance === "number"
        ? bankState.balance : null;
      if (bankKnown !== null && bankKnown + 0.001 < required)
        throw new Error(
          `deferred_insufficient_balance: tu saldo del Banco ` +
          `(${round2(bankKnown)}) no cubre el diferido de ` +
          `esta compra (${unpaid}) más la deuda y la cola ` +
          `de consumo pendientes (${required} en total); ` +
          `la compra queda sin reclamar hasta que el ` +
          `saldo alcance o se liquide el consumo`);
      if (bankKnown === null)
        throw new Error(
          `deferred_insufficient_balance: no se pudo leer ` +
          `tu saldo del Banco (lectura fresca no válida) ` +
          `para cubrir el diferido (${unpaid}) más la ` +
          `deuda y la cola de consumo pendientes; la ` +
          `compra queda sin reclamar, reinténtalo en un rato`);
      }
      var preclaimGate = null;
    }
    const dailyAllowance = existingFlight && existingFlight.rawTx
      ? null
      : await fetchSpendAllowance(
          userId, intent.descriptor, Math.min(unpaid, 1000), deps,
        ).catch(() => null);
    const chunk = existingFlight && existingFlight.rawTx
      ? existingFlight.amount
      : round2(Math.min(unpaid, 1000,
          dailyAllowance === null ? 1000 : dailyAllowance));
    if (!(chunk > 0.001))
      throw new Error(
        `deferred_daily_cap: el tope diario de gasto del ` +
        `Banco no deja debitar hoy el diferido de esta ` +
        `compra (${unpaid} pendiente); reclama de nuevo ` +
        `cuando vuelva el allowance diario. La compra queda ` +
        `sin reclamar`);
    const { category, itemCount } =
      spendCategoryOf(intent.descriptor);
    const claimToken = crypto.randomUUID();
    // Ronda 18: gate fresco y reclamo del vuelo en la
    // misma mutación (antes el gate revalidaba y el
    // reclamo ocurría después, con ventana TOCTOU).
    preclaimGate = await freshIntentCoverageGate(
      userId, intentId, deps, {
        txHash: existingFlight && existingFlight.rawTx
          ? existingFlight.txHash : null,
        errorCode: "deferred_insufficient_balance",
        releaseLease: "deferred",
        onValidated: (db2, intent2, gateInfo) =>
          claimDeferredDebitFlightDb(db2, userId,
            { intentId, amount: chunk, preClaim: true },
            claimToken, Date.now(), {
              bankBalance: gateInfo.bankBalance,
              serverSave: gateInfo.serverSave,
              txAlreadyMined: gateInfo.mined,
            }),
      });
    serverSave = preclaimGate.serverSave;
    let flight = preclaimGate.delivered;
    if (!flight)
      throw new Error(
        "mint_pending: el débito del diferido ya se está " +
        "firmando; reintenta reclamar para finalizarlo sin " +
        "duplicar");
    try {
      if (!flight.rawTx) {
        const data = selectorOf(
          "spendGoldFor(address,uint256,uint8,uint8,bytes32)") +
          bankAddressWord(userId) +
          wordHex(BigInt(Math.round(flight.amount * 1e6)) *
            10n ** 12n) +
          wordHex(category) + wordHex(itemCount) +
          (flight.refId || deferredRefOf(intent));
        const prepared = await prepareBankOperatorTx({
          data, allocateNonce: allocateOperatorNonce,
          allowSellPaused: true,
          revertErrors: {
            cap: "deferred_daily_cap: el tope diario de gasto del Banco no deja debitar hoy el diferido de esta compra; reclama de nuevo cuando vuelva el allowance diario. La compra queda sin reclamar",
            insufficient: `deferred_one_click_allowance: tu autorización de 1 solo clic o tu saldo no cubren el diferido de esta compra (${unpaid}); autoriza al menos ${unpaid} y reclama de nuevo. La compra queda sin reclamar`,
          } }, deps);
        // Ronda 17: saldo+partida re-leídos justo antes
        // de persistir la tx firmada (preparar tardó y el
        // saldo pudo venderse entre medias).
        const [freshBankState, freshSave] = await Promise.all([
          fetchBankState(userId, deps),
          deps.serverSave !== undefined
            ? Promise.resolve(deps.serverSave)
            : fetchServerSave(userId, deps).catch(() => null),
        ]);
        serverSave = freshSave;
        const persisted = await mutateDb((db2) =>
          persistDeferredDebitTxDb(
            db2, userId, intentId, claimToken, prepared,
            Date.now(), {
              bankBalance: freshBankState.ok
                ? freshBankState.balance : null,
              serverSave: freshSave,
            }));
        if (!persisted.persisted) {
          await abandonOperatorNonce(prepared.nonce);
          if (persisted.reason === "burn_intent_uncovered") {
            await mutateDb((db2) =>
              clearDeferredDebitFlightDb(
                db2, userId, intentId, flight.id))
              .catch(() => undefined);
            throw new Error(
              `deferred_insufficient_balance: tu saldo del ` +
              `Banco ya no cubre el diferido (${unpaid}) más ` +
              `la deuda y la cola de consumo pendientes; la ` +
              `compra queda sin reclamar hasta que el saldo ` +
              `vuelva a respaldar la obligación`);
          }
          if (!persisted.prepared)
            throw new Error(
              "mint_pending: el débito del diferido ya se " +
              "está firmando; reintenta reclamar para " +
              "finalizarlo sin duplicar");
          flight = persisted.prepared;
        } else {
          flight = { ...flight, ...prepared };
        }
      }
      // Ronda 17: gate fresco justo antes de emitir,
      // también para la tx ya firmada (existing).
      await freshIntentCoverageGate(userId, intentId, deps, {
        txHash: flight.txHash,
        errorCode: "deferred_insufficient_balance",
        releaseLease: "deferred",
      });
      const sent = await broadcastDeferredDebitFlight(
        userId, intentId, flight, deps);
      await mutateDb((db2) => finalizeDeferredDebitDb(
        db2, userId, intentId, flight));
      txHashes.push(sent.txHash);
      debitedNow = round2(debitedNow + flight.amount);
      nonceRetries = 0;
    } catch (error) {
      if (error && error.nonceConsumed) {
        // Vuelo ya limpio por el broadcast: re-emitir el
        // mismo tramo con nonce nuevo en esta misma
        // petición (acotado), sin cobrar dos veces.
        if (++nonceRetries > 3) throw error;
        continue;
      }
      if (error && error.sent === false && flight) {
        // No se emitió (revertido en cadena o rechazado al
        // preparar): el vuelo se limpia para reintentar al
        // momento tras autorizar, sin esperar el lease. Lo
        // ya debitado en tramos anteriores queda registrado
        // en deferredPrepaid y no se re-cobra.
        await mutateDb((db2) => clearDeferredDebitFlightDb(
          db2, userId, intentId, flight.id)).catch(() => undefined);
        if (flight.txHash)
          await mutateDb((db2) => {
            db2.economyTxs = db2.economyTxs &&
              typeof db2.economyTxs === "object"
              ? db2.economyTxs : {};
            if (!db2.economyTxs[lower(flight.txHash)])
              db2.economyTxs[lower(flight.txHash)] = {
                userId, kind: "deferredDebitFailed",
                amount: flight.amount, at: Date.now(),
                intentId, events: [],
              };
            return { failed: true };
          }).catch(() => undefined);
      }
      throw error;
    }
  }
}

async function legacyMigrationBoundElsewhere(legacyUserId, userId) {
  // Gold y referrals migran a la MISMA wallet (v0.255): si
  // referrals ya ligó el legacy a otra wallet, gold no migra.
  const cfg = supabaseConfig();
  try {
    const { row, missing } = await supabaseDocRead(cfg, "referrals");
    if (missing) return true;
    const doc = row ? row.doc : null;
    const bound = doc?.migrated?.[legacyUserId];
    return Boolean(bound && bound !== userId);
  } catch {
    return true; // fail-closed
  }
}
/** Ronda 9: LECTURA del binding compartido
 *  ghorzun_migrated_legacy (sin reclamar nada: reclamar
 *  antes de la prueba ligaría el legacy a quien lo pida).
 *  Devuelve la wallet ligada, null si no hay fila y
 *  undefined si no se pudo leer (no se salta la prueba). */
async function readSharedLegacyBinding(legacyUserId) {
  let cfg;
  try { cfg = supabaseConfig(); } catch { return undefined; }
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/ghorzun_migrated_legacy` +
        `?legacy_id=eq.${encodeURIComponent(legacyUserId)}` +
        `&select=user_id,status&limit=1`,
      { headers: supabaseDocHeaders(cfg),
        signal: AbortSignal.timeout(8000), redirect: "error" });
    if (!res.ok) return undefined;
    const rows = await res.json().catch(() => null);
    if (!Array.isArray(rows)) return undefined;
    if (!rows.length) return null;
    return rows[0] && typeof rows[0].user_id === "string"
      ? rows[0].user_id : undefined;
  } catch { return undefined; }
}
/** Ronda 9: si el binding compartido (tabla o legacyBinding
 *  del doc gold) ya es ESTA wallet, la prueba Privy ya se
 *  verificó cuando se ligó: se salta verifyLegacyProof y
 *  se migra gold sin reclamar de nuevo. Ligado a otra
 *  wallet: no se migra ni se verifica. */
function legacyProofDecision(
  { goldMigratedTo, legacyBindingTo, sharedBoundTo, userId },
) {
  const boundTo = sharedBoundTo || legacyBindingTo || null;
  if (goldMigratedTo)
    return { alreadyMigrated: goldMigratedTo === userId,
      boundElsewhere: goldMigratedTo !== userId,
      skipProof: true, migrateWithoutProof: false };
  if (boundTo && boundTo !== userId)
    return { alreadyMigrated: false, boundElsewhere: true,
      skipProof: true, migrateWithoutProof: false };
  if (boundTo === userId)
    return { alreadyMigrated: false, boundElsewhere: false,
      skipProof: true, migrateWithoutProof: true };
  return { alreadyMigrated: false, boundElsewhere: false,
    skipProof: false, migrateWithoutProof: false };
}
async function claimLegacyBinding(legacyUserId, userId) {
  // v0.336 (bajos 62/63): reclamo atómico en la tabla
  // compartida ghorzun_migrated_legacy (misma que usa
  // referrals): gold y referrals no pueden ligar el legacy
  // a wallets distintas ni en carrera. Sin Supabase, el
  // CAS del documento gold en migrateLegacyDb manda y
  // referrals reclama en ese mismo documento.
  const cfg = supabaseConfig();
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/rpc/ghorzun_claim_legacy_binding`, {
        method: "POST",
        headers: supabaseDocHeaders(cfg),
        body: JSON.stringify({
          p_user_id: userId, p_legacy_id: legacyUserId,
        }),
        signal: AbortSignal.timeout(8000), redirect: "error",
      });
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    return data === true || (data && data.claimed === true);
  } catch { return false; }
}
/** Entrega/cancelación de una intención de quema sobre
 *  el documento (ronda 18: extraída para ejecutarla
 *  dentro de la misma mutación que revalida el respaldo
 *  en freshIntentCoverageGate; fuera del gate solo se
 *  usa para ya-reclamada/comercio/cancelar, sin entrega
 *  nueva). */
function claimOrCancelBurnIntentDb(db, userId, intentId,
    action, now, opts = {}) {
  const migrationOnChain = opts.migrationOnChain || null;
  const bankBalanceForClaim =
    typeof opts.bankBalance === "number" ? opts.bankBalance : null;
  const serverSaveForClaim = opts.serverSave || null;
  if (migrationOnChain)
    refreshMigrationOnChainDb(db, userId, migrationOnChain);
  const intent = ownBurnIntent(db, userId, intentId);
  if (!intent) throw new Error("bad_burn_intent");
  if (action === "claimBurnIntent") {
    // v0.336 (bajo 126): comercio se liquida por social,
    // reclamar aquí no inicia la poda de su prueba.
    if (intent.descriptor && intent.descriptor.type === "trade")
      throw new Error("burn_intent_trade_settlement");
    if (intent.status === "burned" ||
        intent.status === "no_burn_required") {
      // Ronda 18: una entrega nueva solo ocurre dentro
      // del gate fresco atómico; si la intención pasó a
      // quemada entre la lectura previa y esta mutación
      // se reintenta el reclamo y el gate revalida.
      if (opts.requireGatedDelivery)
        throw new Error(
          "burn_intent_uncovered: reintenta reclamar " +
          "para revalidar tu saldo del Banco antes de " +
          "entregar la compra");
      // Ronda 12: con diferido (ya debitado pre-entrega)
      // la intención sigue reclamable tras expiresAt;
      // caducarla perdería lo ya pagado. Sin diferido,
      // la caducidad de siempre.
      if (intent.status === "no_burn_required" &&
          intent.expiresAt && now > intent.expiresAt &&
          !((intent.deferredBurn || 0) > 0.001))
        throw new Error("burn_intent_expired");
      // Defensa en profundidad (ronda 12): ninguna
      // entrega con diferido sin debitar, venga de la
      // ruta que venga.
      if (deferredUnpaidOf(intent) > 0.001)
        throw new Error(
          `deferred_one_click_required: para entregar ` +
          `esta compra falta debitar ` +
          `${deferredUnpaidOf(intent)} de oro diferido ` +
          `del Banco; activa 1 solo clic y autoriza al ` +
          `menos ${deferredUnpaidOf(intent)}, luego ` +
          `reclama de nuevo. La compra queda sin reclamar`);
      // Ronda 16 (medio): revalidar deuda/cola/
      // devengado contra el Banco antes de entregar.
      // La reserva de la creación no basta si la
      // obligación apareció después del pago. Sin
      // lectura fresca manda el último saldo conocido
      // (ya bajado por pago/débito diferido); sin
      // ninguno y con obligación viva, fail-closed.
      assertIntentBankCoverageDb(
        db, userId, intent, bankBalanceForClaim, now,
        { serverSave: serverSaveForClaim });
      if (bankBalanceForClaim !== null &&
          db.balances[userId]) {
        const ecoBank = ensureEconomy(db.balances[userId]);
        ecoBank.lastBankBalance = bankBalanceForClaim;
        // La tasa ya la reseteó el fold del assert a
        // la actual; no se re-sube al high-water.
      }
      // Consumir cobertura ANTES de entregar (v0.255).
      consumeBurnIntentCoverageDb(db, userId, intent, now);
      intent.status = "claimed";
      intent.claimedAt = now;
      // v0.620: cada pieza de equipo entregada nace con su
      // ID único registrado en servidor; el ledger y la
      // intención guardan los IDs exactos y el cliente los
      // adopta al entregar. Reclamar dos veces no re-acuña.
      if (intent.descriptor &&
          intent.descriptor.type === "buyItem" &&
          ITEM_PIECE_CODE[intent.descriptor.itemId] &&
          !Array.isArray(intent.pieceIds)) {
        const qtyPieces = Math.max(1, Math.min(5,
          intent.descriptor.qty || 1));
        intent.pieceIds = Array.from({ length: qtyPieces }, () =>
          mintItemPiece(db, intent.descriptor.itemId, userId,
            "shop", now));
      }
      // ID exacto en BD (v0.483): qué ítem/mejora fue.
      appendPurchaseLedger(db,
        ledgerEntryForIntent(intent, "claimed", now));
      const ledger = db.balances[userId];
      if (ledger && intent.descriptor) {
        const eco = ensureEconomy(ledger);
        // Fundición pagada (quema en cadena o cobertura
        // consumida): marca de pago; la verificación de
        // sala la hace la sync con snapshot continuo.
        if (intent.descriptor.type === "build" &&
            intent.descriptor.roomType === "fundicion" &&
            ((intent.onChainAmount || 0) > 0 && intent.txHash ||
             (intent.coverageConsumed || 0) > 0 ||
             Math.abs((intent.amount || 0) -
               (intent.onChainAmount || 0)) < 0.001 && intent.txHash))
          eco.smelteryBuildPaid = true;
        // Procedencia comerciable (v0.255): comprar en la
        // tienda con intención reclamada acredita el
        // inventario servidor que escrow el comercio.
        if (intent.descriptor.type === "buyItem") {
          // Contador servidor de compras (v0.326, medio
          // 48): el precio creciente siguiente sale de aquí.
          eco.shopPurchases = eco.shopPurchases &&
            typeof eco.shopPurchases === "object"
            ? eco.shopPurchases : {};
          const qtyBought = Math.max(
            1, Math.min(5, intent.descriptor.qty || 1));
          const seeded = typeof intent.shopOwnedSeed === "number"
            ? intent.shopOwnedSeed : 0;
          eco.shopPurchases[intent.descriptor.itemId] = Math.max(
            eco.shopPurchases[intent.descriptor.itemId] || 0,
            seeded + qtyBought);
        }
        if (intent.descriptor.type === "buyItem" &&
            TRADEABLE_ITEMS.has(intent.descriptor.itemId)) {
          const qty = Math.max(
            1, Math.min(5, intent.descriptor.qty || 1),
          );
          if ((intent.coverageFromStart || 0) > 0.001 ||
              deferredRemainingOf(intent) > 0.001) {
            // v0.288/v0.301: si pagó startCredit (aunque sea
            // parte), el ítem se entrega para usar pero sin
            // procedencia comerciable Y marcado no
            // sincronizable: syncTradeInventory lo descuenta
            // de lo declarado, así el oro inicial no se
            // convierte en ítem vendible declarando la
            // mochila (auditoría run-4 reabría el startCredit).
            // Ronda 9 (medio): con diferido sin liquidar
            // tampoco se acredita procedencia comerciable;
            // queda retenido/no comerciable y
            // settleDeferredBurnDb lo libera al liquidar
            // el diferido (salvo que también pagara
            // startCredit: entonces nunca es comerciable).
            eco.tradeNonTradeable =
              eco.tradeNonTradeable &&
                typeof eco.tradeNonTradeable === "object"
                ? eco.tradeNonTradeable : {};
            eco.tradeNonTradeable[intent.descriptor.itemId] =
              (eco.tradeNonTradeable[intent.descriptor.itemId] || 0) +
              qty;
            if (deferredRemainingOf(intent) > 0.001 &&
                !((intent.coverageFromStart || 0) > 0.001)) {
              eco.tradeDeferredNonTradeable =
                eco.tradeDeferredNonTradeable &&
                  typeof eco.tradeDeferredNonTradeable === "object"
                  ? eco.tradeDeferredNonTradeable : {};
              eco.tradeDeferredInventory =
                eco.tradeDeferredInventory &&
                  typeof eco.tradeDeferredInventory === "object"
                  ? eco.tradeDeferredInventory : {};
              eco.tradeDeferredNonTradeable[
                intent.descriptor.itemId] =
                (eco.tradeDeferredNonTradeable[
                  intent.descriptor.itemId] || 0) + qty;
              eco.tradeDeferredInventory[
                intent.descriptor.itemId] =
                (eco.tradeDeferredInventory[
                  intent.descriptor.itemId] || 0) + qty;
              intent.deferredTradeRelease = qty;
            }
          } else {
            const inv = tradeInventoryOf(eco);
            inv[intent.descriptor.itemId] =
              (inv[intent.descriptor.itemId] || 0) + qty;
          }
        }
      }
      // Ronda 9: un diferido anterior ya liquidado libera
      // su ítem; el recién reclamado no (su deuda acaba
      // de entrar en la quema pendiente).
      settleDeferredBurnDb(db, userId);
    } else if (intent.status !== "claimed") {
      throw new Error("burn_intent_not_burned");
    }
  } else if (intent.status === "issued" ||
      intent.status === "no_burn_required") {
    // v0.506: con tx del operador ya firmada/en vuelo no
    // se borra: si confirma, la intención debe seguir
    // viva para entregar una sola vez (operatorBurnIntent
    // la finaliza por su hash al reintentar).
    if (intent.operatorRawTx || intent.txHash ||
        // Ronda 12: con diferido ya debitado (o en vuelo)
        // cancelar borraría una compra pagada sin entregar.
        (intent.deferredPrepaid || 0) > 0.001 ||
        intent.deferredDebitFlight)
      return { intent: publicBurnIntent(intent),
        ...clockFields(now) };
    // Cancelar borra (v0.255): sin tombstones de 7 días
    // que llenen el almacén global en bucle.
    delete db.burnIntents[intent.id];
    return { intent: { ...publicBurnIntent(intent),
      status: "cancelled" }, ...clockFields(now) };
  }
  return { intent: publicBurnIntent(intent), ...clockFields(now) };
}

async function handleAction(userId, body, session = null, deps = {}) {
  return sessionContext.run(session, () =>
    handleActionWithSession(userId, body, session, deps));
}
async function handleActionWithSession(userId, body, session, deps) {
  let legacyMigrated = false;
  const legacyUserId = String(body.legacyUserId || "");
  if (legacyUserId && legacyUserId !== userId) {
    // v0.336 (bajo 59): ya ligado a esta wallet -> no se
    // verifica la prueba otra vez en cada acción; intentos
    // con límite propio.
    // Ronda 9: el binding COMPARTIDO también cuenta, con
    // LECTURA de la tabla (nunca claim antes de la prueba):
    // si ya es esta wallet se salta verifyLegacyProof y se
    // migra gold; si es otra, no se migra.
    let goldMigratedTo = null;
    let legacyBindingTo = null;
    try {
      const { db } = await docRead({ cached: true });
      goldMigratedTo = db.migrated?.[legacyUserId] || null;
      legacyBindingTo = db.legacyBinding?.[legacyUserId] || null;
    } catch { goldMigratedTo = null; }
    const sharedBoundTo = goldMigratedTo
      ? null : await readSharedLegacyBinding(legacyUserId);
    const decision = legacyProofDecision({
      goldMigratedTo, legacyBindingTo, sharedBoundTo, userId,
    });
    // v0.593 (run-8): sin registro legacy no se reclama el
    // binding (antes quedaba bloqueado para siempre).
    let hasLegacyRecord = false;
    try {
      const { db } = await docRead({ cached: true });
      hasLegacyRecord = Boolean(db.balances?.[legacyUserId]) ||
        Object.values(db.purchases || {}).some(
          (pp) => pp && pp.userId === legacyUserId) ||
        Object.values(db.burnIntents || {}).some(
          (i) => i && i.userId === legacyUserId) ||
        Object.values(db.economyTxs || {}).some(
          (x) => x && x.userId === legacyUserId);
    } catch { hasLegacyRecord = false; }
    if (!decision.alreadyMigrated && !decision.boundElsewhere &&
        hasLegacyRecord &&
        (decision.migrateWithoutProof ||
          (!rateLimited(`legacy-proof:${userId}`, 10) &&
            (await verifyLegacyProof(
              legacyUserId, String(body.legacyProof || ""))) &&
            !(await legacyMigrationBoundElsewhere(
              legacyUserId, userId)) &&
            (await claimLegacyBinding(legacyUserId, userId))))) {
      legacyMigrated = await mutateDb((db) => {
        const done = migrateLegacyDb(
          db, userId, legacyUserId,
          String(body.legacyWallet || ""));
        return done
          ? { legacyMigrated: true }
          : { __noWrite: true, value: { legacyMigrated: false } };
      }).then((result) => Boolean(result && result.legacyMigrated));
    }
  }
  const result = await handleActionInner(userId, body, session, deps);
  if (legacyMigrated && result && typeof result === "object")
    result.legacyMigrated = true;
  return result;
}

const GOLD_ACTIONS = new Set([
  "revokeSession", "burnIntent", "burnIntentStatus", "burnIntents",
  "claimBurnIntent", "cancelBurnIntent", "history", "intent",
  "inventoryConsume", "inventoryRelease", "tradeInventory",
  "syncTradeInventory",
  "syncBalance", "confirmApplied", "verify", "verifyEconomyTx",
  "bankStatus", "verifyBankTx", "oneClick", "setOneClick",
  "operatorBurnIntent", "sessionSeen", "settlePendingBurn",
]);

async function handleActionInner(userId, body, session = null, deps = {}) {
  const action = body.action;
  // Dispatch con Set explícito (v0.220): "constructor" y
  // cualquier acción no listada se rechaza.
  if (typeof action !== "string" || !GOLD_ACTIONS.has(action))
    throw new Error("bad_action");
  // Ronda 18 (medio-bajo): toda acción de oro que puede
  // leer la partida servidor la observa/foldea (con
  // throttle por firma), no solo las acciones de oro
  // que ya derivaban: cambiar la partida después de
  // una lectura (historial, estado, inventario, verify)
  // ya no borra el devengado ni deja acumular el
  // periodo inactivo de fundición. Las acciones que ya
  // foldean con su propia lectura quedan fuera.
  if (!["syncBalance", "burnIntent", "operatorBurnIntent",
        "claimBurnIntent", "cancelBurnIntent",
        "syncTradeInventory", "inventoryConsume",
        "inventoryRelease"].includes(action)) {
    const observedSave = deps.serverSave !== undefined
      ? deps.serverSave
      : await fetchServerSave(userId, deps).catch(() => null);
    if (observedSave && Array.isArray(observedSave.cells))
      await mutateDb((db) => {
        observeSaveDb(db, userId, observedSave, Date.now(),
          { throttleMs: 60_000 });
        return { folded: true };
      }).catch(() => undefined);
  }
  if (action === "bankStatus") {
    // Contrato Banco (v0.223): estado honesto sin desplegar;
    // con el Banco activo devuelve también el saldo único
    // leído de goldBalanceOf.
    const status = bankStatus();
    let balance = null;
    if (status.bank.active) {
      const hex = await rpc("eth_call", [{
        to: status.bank.address,
        data: selectorOf("goldBalanceOf(address)") +
          bankAddressWord(userId),
      }, "latest"], deps);
      balance = Number(BigInt(hex || "0x0")) / 1e18;
    }
    return { ...status, balance, ...clockFields(Date.now()) };
  }
  if (action === "verifyBankTx") {
    // Verificación de un movimiento del Banco por hash: sin
    // desplegar falla cerrado; activo exige recibo exitoso,
    // confirmaciones seguras y eventos del propio contrato
    // para esta wallet (compra/venta/gasto/consumo/ganancia).
    requireBankActive();
    const txHash = lower(body.txHash || "");
    if (!/^0x[0-9a-f]{64}$/.test(txHash))
      throw new Error("bad_tx_hash");
    const receipt = await rpc(
      "eth_getTransactionReceipt", [txHash], deps,
    );
    if (!receipt || receipt.status !== "0x1")
      throw new Error("tx_not_confirmed: la transacción del Banco aún no está confirmada");
    if (!(await receiptConfirmed(receipt, deps)))
      throw new Error("tx_not_confirmed: faltan confirmaciones seguras");
    const movements = parseBankLogs(receipt.logs, userId);
    if (!movements.length)
      throw new Error("tx_no_bank_movement: el recibo no trae movimientos del Banco para esta wallet");
    return { movements, ...bankStatus(), ...clockFields(Date.now()) };
  }
  if (action === "sessionSeen") {
    // v0.593 (run-8): el cliente la llama justo tras firmar
    // para registrar el seenAt dentro de los 10 min.
    return { seen: true, ...clockFields(Date.now()) };
  }
  if (action === "revokeSession") {
    if (!session) throw new Error("bad_token");
    return mutateDb((db) => revokeSessionDb(db, session, body.all === true));
  }
  if (action === "oneClick" || action === "setOneClick") {
    // v0.494 (Banco nuevo con operador): interruptor 1 solo
    // clic por wallet + autorización onchain restante. La
    // autorización la firma el jugador en el Banco con
    // operador activo (BankV7/BankV6, setSpendAllowance con
    // tope elegible 1k/2k/5k/10k desde v0.519); aquí solo se
    // guarda el interruptor. Sin Banco con operador, apagado.
    if (action === "oneClick") {
      const { db } = await docRead({ cached: true });
      return { ...(await oneClickState(db, userId, deps)),
        ...clockFields(Date.now()) };
    }
    const enabled = body.enabled === true && operatorBankActive();
    const status = await operatorStatus(deps);
    const allowance = await fetchSpendAllowanceOnChain(userId, deps);
    return mutateDb((db) => {
      if (!db.oneClick || typeof db.oneClick !== "object") db.oneClick = {};
      const now = Date.now();
      db.oneClick[userId] = { enabled,
        operator: status.operator, updatedAt: now,
        ...(enabled ? {} : { revokedAt: now }) };
      // v0.593 (run-8): desactivar cancela las intenciones
      // 1-clic emitidas sin tx; no quedan vivas 24 h.
      if (!enabled) {
        for (const intent of Object.values(db.burnIntents || {})) {
          if (intent && intent.userId === userId &&
              intent.oneClick === true &&
              intent.status === "issued" && !intent.txHash &&
              !intent.operatorRawTx)
            intent.status = "cancelled";
        }
      }
      return { enabled, bankV6Active: operatorBankActive(),
        bankV7Active: bankV7Active(),
        bankV8Active: bankV8Active(),
        spendDailyCapGold: spendDailyCapGold(),
        oneClickCapOptions: ONE_CLICK_CAP_OPTIONS,
        bankV6MinterPending: bankV6MinterPending(), allowance,
        ...status, ...clockFields(now) };
    });
  }
  if (action === "operatorBurnIntent") {
    // v0.494: el jugador confirmó con 1 clic; el operador
    // firma spendGoldFor contra su autorización onchain.
    // Idempotente: intención ya quemada devuelve su hash y
    // una tx en vuelo se reemite tal cual (misma rawTx).
    if (!operatorBankActive())
      throw new Error("bank_v6_not_deployed: el Banco nuevo aún no está activo");
    // v0.505: solo si el flag volviera a true (despliegue
    // sin minter); el fresco nace con minter y no pasa.
    if (bankV6MinterPending())
      throw new Error(
        "one_click_minter_pending: el Banco nuevo aún no respalda el saldo; firma con tu wallet");
    const now = Date.now();
    let { db: db0 } = await docRead({ cached: true });
    let intent0 = ownBurnIntent(db0, userId, body.intentId);
    if (!intent0) {
      // v0.508: la intención puede haberse creado en otra
      // instancia hace <1 s y la copia cacheada aún no la
      // trae; antes eso rechazaba la compra 1 clic con el
      // error genérico bad_burn_intent. Lectura fresca y
      // solo entonces se rechaza de verdad.
      docCache = { db: null, etag: null, backend: null, at: 0 };
      ({ db: db0 } = await docRead());
      intent0 = ownBurnIntent(db0, userId, body.intentId);
    }
    if (!intent0) throw new Error("bad_burn_intent");
    if (intent0.status === "burned" && intent0.txHash)
      return { txHash: intent0.txHash, intent: publicBurnIntent(intent0),
        ...clockFields(now) };
    if (intent0.status !== "issued" || intent0.oneClick !== true ||
        !(intent0.onChainAmount > 0))
      throw new Error("one_click_not_eligible: este gasto se firma con tu wallet");
    // v0.593 (run-8): revalidar el interruptor al ejecutar.
    if (!oneClickAuth(db0, userId))
      throw new Error("one_click_disabled: el 1 solo clic está desactivado; firma con tu wallet");
    if (intent0.expiresAt && now > intent0.expiresAt)
      throw new Error("burn_intent_expired");
    // Ronda 16 (medio): saldo fresco + partida para
    // revalidar deuda/cola/devengado al pagar, no solo
    // al crear la intención.
    const [allowance, bankState, serverSave] = await Promise.all([
      fetchSpendAllowanceOnChain(userId, deps),
      fetchBankState(userId, deps),
      fetchServerSave(userId, deps).catch(() => null),
    ]);
    // v0.507: lectura fallida (null) ya no rechaza la compra
    // repetida: el contrato impone la autorización en
    // spendGoldFor y estimateGas revierte Insufficient si no
    // alcanza (texto claro vía revertErrors). Solo una
    // lectura firme insuficiente rechaza aquí.
    if (allowance !== null && allowance + 0.001 < intent0.onChainAmount)
      throw new Error(
        "one_click_allowance: tu autorización de 1 solo clic no cubre este gasto; firma con tu wallet");
    // Ronda 18 (medio-bajo): sin fallback al saldo stale
    // ni firma sin lectura fresca; solo una tx ya
    // firmada y minada se finaliza sin revalidar.
    const bankBalanceForPay = bankState.ok &&
        typeof bankState.balance === "number"
      ? bankState.balance : null;
    let operatorTxMined = false;
    if (bankBalanceForPay === null &&
        intent0.operatorRawTx && intent0.txHash) {
      const existingTx = await rpc(
        "eth_getTransactionByHash", [intent0.txHash], deps)
        .catch(() => null);
      operatorTxMined = Boolean(existingTx);
    }
    if (bankBalanceForPay === null && !operatorTxMined)
      throw new Error(
        "burn_intent_uncovered: no se pudo leer tu saldo " +
        "del Banco (lectura fresca no válida); no se paga " +
        "nada, reinténtalo en un rato");
    const descriptor = intent0.descriptor || {};
    const category = descriptor.type === "buyItem" ? 0
      : descriptor.type === "build" || descriptor.type === "floorBreak" ||
          descriptor.type === "upgrade" ? 1 : 2;
    const itemCount = descriptor.type === "buyItem"
      ? Math.min(5, Math.max(1, Math.floor(descriptor.qty) || 1)) : 1;
    const refId = String(intent0.id).replace(/-/g, "").padStart(64, "0");
    // Ronda 9 (bajo): lease CAS antes de firmar. Solo quien
    // encuentra operatorRawTx vacío prepara; en carrera el
    // otro ve la tx persistida o mint_pending, nunca firma
    // una segunda ni pisa la primera. El lease revalida
    // 1-clic/caducidad sobre el documento fresco.
    const claimToken = crypto.randomUUID();
    const leaseError = (reason) => new Error(
      reason === "in_flight"
        ? "mint_pending: el gasto de 1 solo clic ya se está firmando; reintenta para finalizarlo sin duplicar"
        : reason === "one_click_disabled"
          ? "one_click_disabled: el 1 solo clic está desactivado; firma con tu wallet"
          : reason === "burn_intent_expired"
            ? "burn_intent_expired"
            : reason === "burn_intent_uncovered"
              ? "burn_intent_uncovered: tu saldo del Banco " +
                "no cubre la deuda, la cola de consumo y " +
                "este gasto; liquida el consumo pendiente " +
                "o recarga el Banco antes de pagar"
              : reason === "one_click_not_eligible"
                ? "one_click_not_eligible: este gasto se firma con tu wallet"
                : "bad_burn_intent");
    const lease = await mutateDb((db) =>
      claimOperatorBurnLeaseDb(
        db, userId, body.intentId, claimToken, Date.now(),
        { bankBalance: bankBalanceForPay, serverSave,
          txAlreadyMined: operatorTxMined }));
    if (lease.reason === "burned")
      return { txHash: lease.txHash, intent: lease.intent,
        ...clockFields(Date.now()) };
    let prepared = lease.reason === "existing"
      ? lease.prepared : null;
    if (!lease.claimed && !prepared) throw leaseError(lease.reason);
    // v0.593 (run-8): si el nonce ya lo consumió otra tx y
    // esta no existe en cadena, se reprepara con el mismo
    // refId en vez de reemitir una rawTx varada. Ronda 9:
    // limpiar la varada también va con lease/CAS.
    if (prepared && typeof prepared.nonce === "number") {
      try {
        const [countHex, existingTx] = await Promise.all([
          rpc("eth_getTransactionCount",
            [GOLD_CONFIG.bankOperatorWallet, "latest"], deps),
          rpc("eth_getTransactionByHash", [prepared.txHash], deps),
        ]);
        if (!existingTx && parseInt(countHex, 16) > prepared.nonce) {
          const cleared = await mutateDb((db) =>
            clearStrandedOperatorBurnTxDb(
              db, userId, body.intentId, claimToken,
              prepared.rawTx, Date.now()));
          if (cleared.cleared) prepared = null;
          else if (cleared.prepared) prepared = cleared.prepared;
          else throw leaseError(cleared.reason);
        }
      } catch (error) {
        if (error && /^(mint_pending|one_click_|burn_intent_|bad_)/.test(
            String(error.message || ""))) throw error;
        /* se reemite la misma rawTx */
      }
    }
    if (!prepared) {
      const data = selectorOf(
        "spendGoldFor(address,uint256,uint8,uint8,bytes32)") +
        bankAddressWord(userId) +
        wordHex(BigInt(Math.round(intent0.onChainAmount * 1e6)) * 10n ** 12n) +
        wordHex(category) + wordHex(itemCount) + refId;
      prepared = await prepareBankOperatorTx(
        { data, allocateNonce: allocateOperatorNonce,
          allowSellPaused: true,
          revertErrors: {
            cap: "spend_daily_cap: tope diario de gasto del Banco alcanzado; hoy ya no se puede firmar ese importe",
            insufficient: "one_click_allowance: tu autorización de 1 solo clic no cubre este gasto; firma con tu wallet",
          } }, deps);
      // Persistir la tx firmada ANTES de emitir, solo si
      // operatorRawTx sigue vacío y el lease es nuestro
      // (CAS, revalidando 1-clic/caducidad): un crash no
      // puede gastar dos veces y el perdedor de la carrera
      // no emite su tx (abandona su nonce).
      // Ronda 17: saldo+partida re-leídos justo antes de
      // persistir (preparar tardó; el saldo pudo venderse
      // entre la lectura inicial y la firma).
      const [freshBankState, freshSave] = await Promise.all([
        fetchBankState(userId, deps),
        deps.serverSave !== undefined
          ? Promise.resolve(deps.serverSave)
          : fetchServerSave(userId, deps).catch(() => null),
      ]);
      const persisted = await mutateDb((db) =>
        persistOperatorBurnTxDb(
          db, userId, body.intentId, claimToken, prepared,
          Date.now(), {
            bankBalance: freshBankState.ok
              ? freshBankState.balance : null,
            serverSave: freshSave,
          }));
      if (!persisted.persisted) {
        await abandonOperatorNonce(prepared.nonce);
        if (persisted.prepared) prepared = persisted.prepared;
        else throw leaseError(persisted.reason);
      }
    }
    // v0.509: esperar el recibo ~20 s, no 45: el cliente
    // cortaba a los 30 s y la compra quedaba sin confirmar
    // en pantalla aunque la tx ya estaba minada. Si pasa el
    // plazo, mint_pending y el cliente sondea la intención
    // (tx ya persistida) hasta confirmarla sin doble cobro.
    // Ronda 17 (medio): gate fresco justo antes de
    // emitir, también para la tx ya firmada (existing):
    // si una venta dejó la deuda/cola sin respaldo, la
    // tx queda persistida sin emitir hasta que el saldo
    // vuelva a cubrir todo (o ya minó: se finaliza).
    await freshIntentCoverageGate(userId, body.intentId, deps, {
      txHash: prepared.txHash,
      releaseLease: "operator",
    });
    const sent = await broadcastBankOperatorTx(prepared, (receipt) => {
      verifyBankEventReceipt(receipt,
        "0x5d01d31e79cc83c26cc02da515cb9dc595914df5aa3e9faef5e70ced66705539",
        userId, intent0.onChainAmount);
    }, { ...deps, mintTimeoutMs: deps.mintTimeoutMs ?? 20_000,
      mintPollMs: deps.mintPollMs ?? 1_000 });
    // Ronda 19: la finalización registra economyTxs (ver
    // finalizeOperatorBurnDb); sin registro, verificar
    // esta tx la contaba como débito diferido.
    const result = await mutateDb((db) =>
      finalizeOperatorBurnDb(
        db, userId, body.intentId, sent.txHash, Date.now()));
    return { ...result, ...clockFields(Date.now()) };
  }
  if (action === "settlePendingBurn") {
    // v0.651: liquidar la cola pendiente (ítems/mejoras,
    // mantenimiento incluido en mejoras) con el operador
    // 1 clic, sin popup de wallet. Sin 1 clic el cliente
    // firma spendGold como hasta ahora.
    const kind = body.kind === "upgrade" ? "upgrade"
      : body.kind === "item" ? "item" : null;
    if (!kind) throw new Error("bad_settle_kind");
    if (!operatorBankActive())
      throw new Error("one_click_disabled: el 1 solo clic no está activo; firma con tu wallet");
    const { db: db0 } = await docRead({ cached: true });
    if (!oneClickAuth(db0, userId))
      throw new Error("one_click_disabled: el 1 solo clic está desactivado; firma con tu wallet");
    const [allowance, bankState] = await Promise.all([
      fetchSpendAllowanceOnChain(userId, deps),
      fetchBankState(userId, deps),
    ]);
    const bankBalance = bankState.ok &&
        typeof bankState.balance === "number"
      ? bankState.balance : null;
    if (bankBalance === null)
      throw new Error(
        "burn_intent_uncovered: no se pudo leer tu saldo " +
        "del Banco (lectura fresca no válida); no se " +
        "liquidó nada, reinténtalo en un rato");
    if (allowance !== null && !(allowance > 0.001))
      throw new Error(
        "one_click_allowance: tu autorización de 1 solo " +
        "clic no cubre esta liquidación; firma con tu wallet");
    const wanted = round2(Math.min(
      Math.max(0, bodyAmount(body.amount)), 1000,
      bankBalance,
      allowance === null ? 1000 : allowance));
    if (!(wanted > 0.001))
      throw new Error(
        "burn_intent_uncovered: tu saldo del Banco no " +
        "cubre la cola pendiente; no se liquidó nada");
    const claimToken = crypto.randomUUID();
    const claim = await mutateDb((db) =>
      claimPendingBurnFlightDb(
        db, userId, kind, wanted, claimToken, Date.now()));
    if (claim.reason === "nothing_pending") {
      const { db } = await docRead({ cached: true });
      return { settled: 0, txHash: null,
        economy: publicEconomy(db.balances[userId]),
        bankBalance, ...clockFields(Date.now()) };
    }
    if (claim.reason === "in_flight")
      throw new Error(
        "mint_pending: la liquidación ya se está firmando; " +
        "reintenta para finalizarla sin duplicar");
    if (claim.reason)
      throw new Error(
        "one_click_disabled: el 1 solo clic está " +
        "desactivado; firma con tu wallet");
    let flight = claim.existing || claim.flight;
    try {
      if (!flight.rawTx) {
        const refId = String(flight.id).replace(/-/g, "")
          .padStart(64, "0");
        const data = selectorOf(
          "spendGoldFor(address,uint256,uint8,uint8,bytes32)") +
          bankAddressWord(userId) +
          wordHex(BigInt(Math.round(flight.amount * 1e6)) *
            10n ** 12n) +
          wordHex(kind === "upgrade" ? 1 : 0) +
          wordHex(1) + refId;
        const prepared = await prepareBankOperatorTx({
          data, allocateNonce: allocateOperatorNonce,
          allowSellPaused: true,
          revertErrors: {
            cap: "spend_daily_cap: tope diario de gasto del Banco alcanzado; hoy ya no se puede liquidar ese importe",
            insufficient: "one_click_allowance: tu autorización de 1 solo clic no cubre esta liquidación; firma con tu wallet",
          } }, deps);
        const persisted = await mutateDb((db) =>
          persistPendingBurnFlightDb(
            db, userId, flight.id, claimToken, prepared));
        if (!persisted.persisted) {
          await abandonOperatorNonce(prepared.nonce);
          if (!persisted.existing)
            throw new Error(
              "mint_pending: la liquidación ya se está " +
              "firmando; reintenta para finalizarla sin duplicar");
          flight = persisted.existing;
        } else {
          flight = persisted.flight;
        }
      }
      const sent = await broadcastBankOperatorTx(flight,
        (receipt) => {
          verifyBankEventReceipt(receipt,
            "0x5d01d31e79cc83c26cc02da515cb9dc595914df5aa3e9faef5e70ced66705539",
            userId, flight.amount);
        }, { ...deps, mintTimeoutMs: deps.mintTimeoutMs ?? 20_000,
          mintPollMs: deps.mintPollMs ?? 1_000 });
      flight = { ...flight, txHash: sent.txHash };
      const result = await mutateDb((db) =>
        finalizePendingBurnFlightDb(db, userId, flight));
      return { settled: flight.amount, txHash: sent.txHash,
        economy: result.economy,
        bankBalance: round2(Math.max(
          0, bankBalance - flight.amount)),
        ...clockFields(Date.now()) };
    } catch (error) {
      if (error && (error.nonceConsumed ||
          error.sent === false)) {
        await mutateDb((db) =>
          clearPendingBurnFlightDb(db, userId, flight.id))
          .catch(() => undefined);
        if (error.nonceConsumed)
          throw new Error(
            "mint_pending: la liquidación se re-emite con " +
            "nonce nuevo; reintenta para finalizarla sin duplicar");
      }
      throw error;
    }
  }
  if (action === "burnIntent") {
    const now = Date.now();
    // Saldo real del Banco leído en cadena (v0.257): el
    // gasto se cubre con él directamente, sin depender del
    // ledger off-chain ni de la lectura del cliente.
    // v0.507: las cuatro lecturas van en paralelo (saldo,
    // partida, allowance diario y autorización de 1 clic):
    // en serie, con RPC lentos, la intención tardaba más
    // que el timeout del cliente y la compra repetida
    // salía rechazada con error genérico.
    const spendDescriptor = sanitizeBurnDescriptor(body.descriptor);
    const [bankState, serverSave, migrationOnChain, spendAllowance,
      oneClickState] =
      await Promise.all([
        fetchBankState(userId, deps),
        fetchServerSave(userId, deps),
        // Ronda 10 (alto): refresco fresco de migración
        // antes de calcular cobertura de la intención.
        fetchMigrationOnChain(userId, { ...deps, freshMigration: true }),
        // v0.473: allowance diario de spendGold que queda
        // hoy, para firmar solo lo que no revertirá.
        spendDescriptor
            ? fetchSpendAllowance(
              userId, spendDescriptor,
              bodyAmount(body.amount), deps,
            ).catch(() => null)
          : Promise.resolve(null),
        (async () => {
          // v0.494/v0.505: 1 solo clic si BankV6 activo e
          // interruptor encendido; la autorización se lee
          // aquí y createBurnIntentDb la compara contra lo
          // que se firma, no contra el precio (v0.507).
          if (!bankV6EconomyActive())
            return { enabled: false, allowance: null };
          const { db: dbAuth } = await docRead({ cached: true });
          if (!oneClickAuth(dbAuth, userId))
            return { enabled: false, allowance: null };
          return { enabled: true,
            allowance: await fetchSpendAllowanceOnChain(userId, deps) };
        })().catch(() => ({ enabled: false, allowance: null })),
      ]);
    const bankBalance = bankState.ok ? bankState.balance : null;
    if (spendDescriptor && spendDescriptor.type === "trade" &&
        spendAllowance !== null &&
        spendAllowance + 0.001 < bodyAmount(body.amount))
      throw new Error(
        "spend_daily_cap: tope diario de gasto del Banco alcanzado; hoy ya no se puede firmar ese importe",
      );
    // v0.460 (run-7 #85): el vendedor de comercio lo resuelve
    // el servidor desde el listing; la respuesta reserve ya
    // no divulga la wallet completa y el cliente no la manda.
    if (body.descriptor && body.descriptor.type === "trade") {
      const seller = await fetchListingSeller(
        String(body.descriptor.listingId || ""), deps);
      if (!seller) throw new Error("listing_gone");
      body = { ...body, descriptor: { ...body.descriptor, seller } };
    }
    // Ronda 17 (medio): saldo+partida re-leídos justo
    // antes de crear (las lecturas iniciales quedan
    // stale si una venta drena el Banco entre medias) y
    // devengado persistido en su propia mutación, para
    // que un rechazo por reserva no lo pierda.
    await mutateDb((db) => {
      observeSaveDb(db, userId, serverSave, now);
      return { folded: true };
    }).catch(() => undefined);
    const [freshBankState, freshSave] = await Promise.all([
      fetchBankState(userId, deps),
      deps.serverSave !== undefined
        ? Promise.resolve(deps.serverSave)
        : fetchServerSave(userId, deps).catch(() => null),
    ]);
    const freshBankBalance = freshBankState.ok
      ? freshBankState.balance : null;
    await mutateDb((db) => {
      observeSaveDb(db, userId, freshSave, now);
      return { folded: true };
    }).catch(() => undefined);
    return mutateDb((db) => {
      refreshMigrationOnChainDb(db, userId, migrationOnChain);
      return {
      intent: createBurnIntentDb(db, userId, body, now,
        { bankBalance: freshBankBalance, serverSave: freshSave,
          spendAllowance,
          oneClickEnabled: oneClickState.enabled,
          oneClickAllowance: oneClickState.allowance,
          variablePriceStrict: Boolean(supabaseConfig()) }),
      bankBalance: freshBankBalance,
      // v0.508 (orden del usuario): al llegar al tope de la
      // autorización 1 clic, el cliente debe volver a pedir
      // una firma para aumentarlo; para decidirlo necesita
      // saber si el interruptor está activo y cuánto queda.
      oneClickEnabled: oneClickState.enabled,
      oneClickAllowance: oneClickState.allowance,
      ...clockFields(now),
      };
    });
  }
  if (action === "burnIntentStatus" || action === "burnIntents") {
    const { db } = await docRead({ cached: true });
    if (action === "burnIntentStatus") {
      const intent = ownBurnIntent(db, userId, body.intentId);
      if (!intent) throw new Error("bad_burn_intent");
      return { intent: publicBurnIntent(intent), ...clockFields(Date.now()) };
    }
    const now = Date.now();
    const intents = Object.values(db.burnIntents || {})
      .filter((intent) => intent && intent.userId === userId &&
        intent.status !== "cancelled" &&
        ((intent.status !== "claimed" && intent.expiresAt > now) ||
          // Ronda 12: pagada con diferido pendiente de
          // debitar/entregar sigue visible tras expiresAt
          // para reclamarla al autorizar 1 solo clic.
          ((intent.status === "burned" ||
            intent.status === "no_burn_required") &&
            (intent.deferredBurn || 0) > 0.001) ||
          // Romper piso reclamado sin entregar (v0.399): el
          // claim confirmó pero la entrega local falló; si
          // desaparece de la lista, el piso pagado nunca se
          // rompe y el siguiente intento cobraría otra vez.
          // Sigue visible 24 h para entregar sin cobrar; el
          // cliente marca el id aplicado al entregar.
          (intent.status === "claimed" &&
            intent.descriptor &&
            intent.descriptor.type === "floorBreak" &&
            now - (intent.claimedAt || intent.createdAt || 0) <=
              24 * 3600_000)))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 20)
      .map(publicBurnIntent);
    return { intents, ...clockFields(now) };
  }
  if (action === "claimBurnIntent" || action === "cancelBurnIntent") {
    const now = Date.now();
    // Ronda 10 (alto): refresco fresco de migración antes
    // de consumir cobertura al reclamar. Ronda 16
    // (medio): saldo fresco + partida para revalidar
    // deuda/cola/devengado al reclamar y en el débito
    // diferido pre-entrega, no solo al crear.
    const [migrationOnChain, bankState, serverSave] =
      action === "claimBurnIntent"
        ? await Promise.all([
            fetchMigrationOnChain(
              userId, { ...deps, freshMigration: true }),
            fetchBankState(userId, deps),
            fetchServerSave(userId, deps).catch(() => null),
          ])
        : [null, null, null];
    // Ronda 12 (alto): diferido sin debitar = sin entrega.
    // Antes de la mutación que marca claimed se debita el
    // diferido entero con spendGoldFor (1 clic con
    // autorización >= diferido); sin eso la intención queda
    // sin reclamar, reclamable cuando autorice. Ya
    // reclamada (deuda heredada) no se re-debita aquí: su
    // pendingBurn sigue cobrándose en el flush.
    let deferredDebit = null;
    if (action === "claimBurnIntent") {
      let { db: db0 } = await docRead({ cached: true });
      let intent0 = ownBurnIntent(db0, userId, body.intentId);
      if (!intent0) {
        docCache = { db: null, etag: null, backend: null, at: 0 };
        ({ db: db0 } = await docRead());
        intent0 = ownBurnIntent(db0, userId, body.intentId);
      }
      if (intent0 &&
          (intent0.status === "burned" ||
            intent0.status === "no_burn_required") &&
          !(intent0.descriptor &&
            intent0.descriptor.type === "trade") &&
          deferredUnpaidOf(intent0) > 0.001) {
        // Sin cobertura neteable para el resto no diferido
        // no se debita nada: el reclamo fallaría igual y el
        // jugador quedaría debitado sin entrega.
        const ledger0 = db0.balances[userId];
        const remainder0 = round2(Math.max(0,
          (intent0.amount || 0) - (intent0.onChainAmount || 0) -
            (Number(intent0.deferredBurn) || 0)));
        if (ledger0 && remainder0 > 0.001) {
          const probeDb = {
            balances: { [userId]: structuredClone(ledger0) },
            burnIntents: db0.burnIntents,
          };
          const { available } = burnCoverageAvailable(
            probeDb, userId, probeDb.balances[userId], intent0.id);
          if (remainder0 > available + 0.001)
            throw new Error(
              "burn_intent_uncovered: no tienes oro suficiente en el Banco para este gasto");
        }
        // Ronda 17: sin serverSave heredado; el preclaim
        // re-lee saldo+partida en cada tramo y antes de
        // persistir/emitir.
        deferredDebit = await debitDeferredPreClaim(
          userId, intent0.id, deps);
      }
    }
    // Ronda 17 (medio): gate con saldo+partida re-leídos
    // justo antes de entregar, tras el débito pre-entrega
    // (que pudo tardar y dar ventana a vender el saldo).
    // Si la deuda/cola quedó sin respaldo, el ítem se
    // retiene sin reclamar hasta que el saldo la respalde;
    // lo ya debitado no se cobra dos veces al reintentar.
    // Ya reclamada (recuperación) no se bloquea: la
    // entrega ya ocurrió.
    let bankBalanceForClaim = bankState && bankState.ok
      ? round2(Math.max(0, bankState.balance -
          (deferredDebit ? deferredDebit.amount || 0 : 0)))
      : null;
    let serverSaveForClaim = serverSave;
    let gateDelivered;
    if (action === "claimBurnIntent") {
      const { db: dbGate } = await docRead();
      const intentGate = ownBurnIntent(
        dbGate, userId, body.intentId);
      if (intentGate &&
          (intentGate.status === "burned" ||
            intentGate.status === "no_burn_required") &&
          !(intentGate.descriptor &&
            intentGate.descriptor.type === "trade")) {
        // Ronda 18: revalidación fresca y entrega en la
        // misma mutación; sin lectura fresca válida el
        // gate rechaza y no se entrega nada.
        const gate = await freshIntentCoverageGate(
          userId, intentGate.id, deps, {
            onValidated: (db, intent, gateInfo) =>
              claimOrCancelBurnIntentDb(db, userId, intent.id,
                action, now, {
                  migrationOnChain,
                  bankBalance: gateInfo.bankBalance,
                  serverSave: gateInfo.serverSave,
                }),
          });
        bankBalanceForClaim = gate.bankBalance;
        serverSaveForClaim = gate.serverSave;
        gateDelivered = gate.delivered;
      }
    }
    let claimResult;
    if (gateDelivered !== undefined) {
      claimResult = gateDelivered;
    } else {
      claimResult = await mutateDb((db) =>
        claimOrCancelBurnIntentDb(db, userId, body.intentId,
          action, now, {
            migrationOnChain,
            bankBalance: bankBalanceForClaim,
            serverSave: serverSaveForClaim,
            requireGatedDelivery: action === "claimBurnIntent",
          }));
    }
    if (deferredDebit && deferredDebit.amount > 0.001)
      claimResult.deferredDebit = deferredDebit;
    return claimResult;
  }
  if (action === "syncTradeInventory") {
    // Sincroniza mochila + equipo con el servidor (v0.289):
    // migración legacy una vez y ganancias nuevas con topes.
    // Ronda 12: clientSyncId deduplica dentro de la misma
    // mutación que acredita.
    validClientSyncId(body.clientSyncId);
    const now = Date.now();
    const serverSave = await fetchServerSave(userId, deps);
    return mutateDb((db) => ({
      ...syncTradeInventoryDb(db, userId, body, now, {
        serverSave,
        requireServerSave: Boolean(supabaseConfig()),
      }),
      ...clockFields(now),
    }));
  }
  if (action === "tradeInventory") {
    const { db } = await docRead({ cached: true });
    const eco = db.balances[userId]
      ? ensureEconomy(db.balances[userId]) : {};
    return { inventory: eco.tradeInventory || {},
      equipped: eco.tradeEquipped || {}, ...clockFields(Date.now()) };
  }
  if (action === "inventoryConsume" || action === "inventoryRelease") {
    const itemId = String(body.itemId || "");
    if (!TRADEABLE_ITEMS.has(itemId)) throw new Error("bad_item");
    // Ronda 12: clientConsumeId deduplica el débito en la
    // misma mutación (dos repeticiones concurrentes con el
    // mismo id no debitan dos veces); consumeId libera solo
    // ese consumo de equipo, una vez.
    const clientConsumeId = action === "inventoryConsume"
      ? validClientConsumeId(body.clientConsumeId) : null;
    const serverSave = await fetchServerSave(userId, deps)
      .catch(() => null);
    return mutateDb((db) => {
      // Ronda 18: fold de la partida recibida antes de
      // consumir/liberar inventario comerciable.
      if (serverSave)
        observeSaveDb(db, userId, serverSave, Date.now());
      return action === "inventoryConsume"
        ? inventoryConsumeDb(db, userId, itemId, body.equip === true,
            Date.now(), clientConsumeId)
        : inventoryReleaseDb(db, userId, itemId, body.consumeId);
    });
  }
  if (action === "history") {
    const { db } = await docRead({ cached: true });
    const now = Date.now();
    const ledger = db.balances[userId];
    const ecoHist = ledger ? ensureEconomy(ledger) : null;
    return {
      purchases: userPurchases(db, userId),
      purchaseLedger: publicPurchaseLedger(db, userId),
      balance: ledger ? ledger.balance : null,
      economy: publicEconomy(ledger),
      goldMovements: publicGoldMovements(ledger),
      startCreditAvailable: ecoHist ? round2(Math.max(
        0, (ecoHist.startCredit || 0) -
          reservedStartCredit(db, userId, null, ecoHist.startCredit || 0),
      )) : 0,
      earnedUncredited: ecoHist ? round2(Math.max(
        0, (ecoHist.earnedEntitlement || 0) -
          (ecoHist.earnedMinted || 0) -
          (ecoHist.earnedCreditInFlight &&
            typeof ecoHist.earnedCreditInFlight.amount === "number"
            ? ecoHist.earnedCreditInFlight.amount : 0) -
          reservedBurnCoverage(db, userId),
      )) : 0,
      ...clockFields(now),
    };
  }
  if (action === "intent") {
    // Intención de compra registrada ANTES de firmar. Sin
    // límite diario: solo valida paquete y sesión. Desde
    // v0.232 solo paquetes bank:<índice> del Banco activo.
    if (GOLD_CONFIG.bankDepositPausedUntilV6)
      throw new Error(
        "bank_paused_until_v6: depositar está pausado",
      );
    const bankIndex = bankPackageIndex(body.packageId);
    const bankUsdcIndex = bankUsdcPackageIndex(body.packageId);
    // v0.460 (run-7 #33): solo índices de paquetes activos
    // (5 del Banco); 256 índices inventados ya no llenan el mapa.
    if ((bankIndex !== null && bankIndex > 4) ||
        (bankUsdcIndex !== null && bankUsdcIndex > 4) ||
        (bankIndex === null && bankUsdcIndex === null))
      throw new Error("bad_package");
    if (bankUsdcIndex !== null && !bankUsdcActive())
      throw new Error("usdc_not_active: USDC aún no está activo");
    const packageId = bankUsdcIndex !== null
      ? `bank-usdc:${bankUsdcIndex}` : `bank:${bankIndex}`;
    const now = Date.now();
    return mutateDb((db) => {
      if (!db.balances[userId]) throw new Error("sync_required");
      const mine = Object.keys(db.intents || {})
        .filter((k) => k.startsWith(userId + ":")).length;
      if (mine >= 10) throw new Error("rate_limited: demasiadas intenciones");
      const keys = Object.keys(db.intents || {});
      if (keys.length >= 60000) {
        keys.sort((a, b) =>
          (db.intents[a]?.at || 0) - (db.intents[b]?.at || 0));
        for (const k of keys.slice(0, keys.length - 59999))
          delete db.intents[k];
      }
      db.intents[`${userId}:${packageId}`] = { at: now, dayUtc: utcDayKey(now), packageId };
      return { intent: true, ...clockFields(now) };
    });
  }
  if (action === "syncBalance") {
    const now = Date.now();
    // Ronda 12 (extra): syncId opcional del cliente; sin él
    // (cliente viejo) todo se comporta como hasta ahora.
    const syncId = validSyncId(body);
    if (syncId && body.smelteryClaim === true) {
      // Claim: la repetición con el mismo syncId devuelve
      // el resultado guardado sin re-ejecutar sync ni mint
      // (el smelteryClaimId ya cubría el mint; esto cubre
      // también la parte sync si el cliente reintenta).
      const { db: dbDup } = await docRead();
      const dup = findSyncReceiptDb(dbDup, userId, syncId, now);
      if (dup)
        return { ...structuredClone(dup.result), syncId,
          syncDuplicate: true, ...clockFields(now) };
    }
    // Ronda 10 (medio): la partida servidor se lee también
    // en el claim de Fundición; sin ella la sync del claim
    // no derivaba upkeep/robo/restitución ni actividad.
    const [ggoldBalance, legacyGgoldBalance, migrationOnChain,
      bankState0, serverSave] =
      await Promise.all([
        fetchGgoldBalance(userId, null, deps),
        fetchLegacyGgoldBalance(userId, deps),
        fetchMigrationOnChain(userId, deps),
        fetchBankState(userId, deps),
        fetchServerSave(userId, deps),
      ]);
    // Ronda 10 (medio): tras el claim también se flushea
    // consumo/ganado del operator, como en la sync normal;
    // antes quedaba pendiente hasta la siguiente sync.
    const flushAfterClaim = async (result) => {
      try {
        const flushed = await flushBankOperatorMovements(
          userId, result, { ...deps, serverSave },
        );
        if (flushed) Object.assign(result, flushed);
      } catch {
        // El claim ya es válido sin el movimiento en cadena.
      }
      if (syncId) {
        result.syncId = syncId;
        // Un claim fallido (reserva devuelta) no se guarda:
        // reintentar con el mismo syncId debe poder mintear.
        if (!result.smelteryMintError)
          await mutateDb((db) => storeSyncReceiptDb(
            db, userId, syncId, result, Date.now()))
            .catch(() => undefined);
      }
      return result;
    };
    // Ronda 17 (medio): saldo re-leído justo antes de la
    // mutación de sync; una venta entre la lectura inicial
    // y la sync ya no deja el flag de deuda sin respaldo
    // ni el candidato de consumo calculados sobre stale.
    const freshBankStateSync = await fetchBankState(userId, deps);
    // Ronda 18: si la relectura fresca falla no se usa
    // la lectura inicial (stale) para acreditar/mintear;
    // la sync deriva deuda y el flush/claim quedan
    // fail-closed hasta una lectura válida.
    const bankState = freshBankStateSync;
    void bankState0;
    if (body.smelteryClaim !== true) {
      // Ronda 12: deduplicación ATÓMICA con la sync (misma
      // mutación): dos repeticiones concurrentes con el
      // mismo syncId no pueden acreditar dos veces.
      const result = await mutateDb((db) => {
        if (syncId) {
          const dup = findSyncReceiptDb(db, userId, syncId, now);
          if (dup)
            return { ...structuredClone(dup.result), syncId,
              syncDuplicate: true, ...clockFields(now) };
        }
        const fresh = syncBalanceDb(db, userId, body, now, {
          ggoldBalance, legacyGgoldBalance, migrationOnChain, bankState,
          serverSave,
          serverSaveStrict: Boolean(supabaseConfig()),
        });
        if (syncId) {
          fresh.syncId = syncId;
          storeSyncReceiptDb(db, userId, syncId, fresh, now);
        }
        return fresh;
      });
      if (result.syncDuplicate) return result;
      // Ganar/consumir contra el saldo del Banco (v0.232):
      // crédito de oro ganado sin acreditar y débito de
      // consumo, idempotentes y persistidos antes de emitir.
      // Un fallo no pierde nada: queda sin acreditar/pendiente.
      try {
        const flushed = await flushBankOperatorMovements(
          userId, result, { ...deps, serverSave },
        );
        if (flushed) Object.assign(result, flushed);
      } catch {
        // La sync ya es válida sin el movimiento en cadena.
      }
      return result;
    }
    // Claim de Fundición (v0.210): mintea de verdad en esta
    // petición. Sin clave del operator se responde error
    // claro ANTES de tocar el libro: nada se acredita ni se
    // descuenta, el oro sigue acumulado en la sala.
    if (!operatorPrivateKey(deps))
      throw new Error(
        `mint_not_configured: falta la variable de entorno ${OPERATOR_KEY_ENV} en el servidor; el oro sigue acumulado sin acreditar`,
      );
    const claimId =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
        .test(String(body.smelteryClaimId || ""))
        ? String(body.smelteryClaimId).toLowerCase()
        : crypto.randomUUID();
    // Fase 1 (reserva): sync con topes en modo reserva. Un
    // claim ya minteado devuelve su mint sin mintear otra vez;
    // uno enviado sin confirmar se retoma; otro claim en
    // curso de la misma wallet bloquea (nunca dos mints a la
    // vez para el mismo jugador).
    const phase1 = await mutateDb((db) => {
      pruneSmelteryClaimsDb(db, now);
      const existing = db.smelteryClaims[claimId];
      if (existing && existing.userId !== userId)
        throw new Error("bad_claim: ese claim es de otra wallet");
      if (existing && existing.status === "minted") {
        const result = syncBalanceDb(db, userId, {
          ...body, smelteryClaim: false, pendingSmelteryMint: 0,
          pendingEarned: 0, pendingSpent: 0,
          pendingBurnItem: 0, pendingBurnUpgrade: 0,
        }, now, { ggoldBalance, legacyGgoldBalance, migrationOnChain, bankState,
          serverSave,
          serverSaveStrict: Boolean(supabaseConfig()) });
        result.acceptedSmelteryMint = existing.newAmount || 0;
        result.smelteryMint = publicSmelteryMint(existing);
        result.smelteryClaimId = claimId;
        return { done: result };
      }
      if (existing && existing.status === "minting") {
        if (existing.txHash || now - (existing.createdAt || 0) <=
            SMELTERY_CLAIM_TTL_MS)
          return { resume: { ...existing } };
        // Reservado hace >15 min y nunca se registró hash: el
        // envío no llegó a hacerse; se devuelve y se re-reserva.
        refundSmelteryClaimDb(db, existing);
      }
      for (const other of Object.values(db.smelteryClaims)) {
        if (other && other.userId === userId &&
            other.status === "minting" && other.id !== claimId &&
            (other.txHash ||
              now - (other.createdAt || 0) <= SMELTERY_CLAIM_TTL_MS))
          throw new Error(
            "mint_in_progress: ya hay un mint de Fundición en curso para tu wallet; espera a que confirme",
          );
      }
      // Ronda 18 (medio-bajo): claim nuevo sin lectura
      // fresca del Banco no mintea (fail-closed); un
      // claim ya minteado/en curso se finaliza arriba.
      if (!bankState || bankState.ok !== true ||
          typeof bankState.balance !== "number")
        throw new Error(
          "mint_bank_unreadable: no se pudo leer tu saldo " +
          "del Banco (lectura fresca no válida); el oro " +
          "sigue acumulado sin acreditar, reinténtalo en " +
          "un rato");
      const result = syncBalanceDb(db, userId, body, now, {
        ggoldBalance, legacyGgoldBalance, migrationOnChain, bankState,
        serverSave, smelteryReserve: true,
        serverSaveStrict: Boolean(supabaseConfig()),
      });
      const ledger = db.balances[userId];
      const eco = ledger ? ensureEconomy(ledger) : {};
      const queuedAmount = round2(eco.pendingSmelteryMint || 0);
      const total = round2(result.acceptedSmelteryMint + queuedAmount);
      // Ronda 18 (medio): el mint de fundición primero
      // respalda la deuda sin cubrir; solo entra
      // vendible el exceso sobre la obligación y el
      // resto queda en cola del servidor hasta que la
      // deuda se pague (neteo/débito), sin perderlo.
      const mintable = total > 0
        ? sellableCreditExcessDb(db, userId, total,
            bankState.balance, serverSave, now).sellable
        : 0;
      if (total > 0 && mintable < 1) {
        const counted = result.smelteryCountedAmount || 0;
        if (counted > 0) {
          eco.fundicionAllowance = round2(Math.min(360,
            (eco.fundicionAllowance || 0) + counted));
          eco.fundicionAllowanceConsumedTotal = round2(
            Math.max(0,
              (eco.fundicionAllowanceConsumedTotal || 0) -
                counted));
          if (eco.smelteryAcceptedByDay &&
              typeof eco.smelteryAcceptedByDay[
                result.smelteryDayKey] === "number")
            eco.smelteryAcceptedByDay[result.smelteryDayKey] =
              round2(Math.max(0,
                eco.smelteryAcceptedByDay[
                  result.smelteryDayKey] - counted));
          if (db.globalCaps && db.globalCaps.smelteryByDay &&
              typeof db.globalCaps.smelteryByDay[
                result.smelteryDayKey] === "number")
            db.globalCaps.smelteryByDay[result.smelteryDayKey] =
              round2(Math.max(0,
                db.globalCaps.smelteryByDay[
                  result.smelteryDayKey] - counted));
          if (result.smelteryVerified !== true &&
              db.globalCaps &&
              db.globalCaps.smelteryUnverifiedByDay &&
              typeof db.globalCaps.smelteryUnverifiedByDay[
                result.smelteryDayKey] === "number")
            db.globalCaps.smelteryUnverifiedByDay[
              result.smelteryDayKey] = round2(Math.max(0,
                db.globalCaps.smelteryUnverifiedByDay[
                  result.smelteryDayKey] - counted));
        }
        result.acceptedSmelteryMint = 0;
        result.smelteryMint = null;
        result.smelteryDebtBlocked = total;
        result.smelteryMintError =
          "mint_debt_blocked: tu deuda y cola de consumo " +
          "pendientes no están respaldadas por tu saldo " +
          "del Banco; el oro de Fundición queda en cola " +
          "hasta liquidarlas o recargar el Banco";
        result.smelteryClaimId = claimId;
        result.economy = publicEconomy(ledger);
        return { done: result };
      }
      if (!(total > 0)) {
        // Los topes no cubren 1 oro y no hay cola: sigue
        // acumulándose, sin mint ni descuento.
        result.smelteryMint = null;
        result.smelteryClaimId = claimId;
        return { done: result };
      }
      const blockedByDebt = round2(total - mintable);
      if (blockedByDebt > 0)
        result.smelteryDebtBlocked = blockedByDebt;
      const claim = {
        id: claimId, userId,
        newAmount: result.acceptedSmelteryMint,
        countedAmount: result.smelteryCountedAmount || 0,
        queuedAmount: round2(Math.max(0,
          mintable - result.acceptedSmelteryMint)),
        // Ronda 20 (alto): shortfall ya aplicado al partir
        // el claim (total original - mintable). Viaja en el
        // claim para que el gate previo a emitir no lo
        // re-descuente y para que el refund retire de la
        // cola sembrada la parte bloqueada de producción
        // nueva (ver refundSmelteryClaimDb).
        blockedAmount: blockedByDebt,
        total: mintable,
        // Solo cola ya aceptada (sin producción nueva válida):
        // se mintea con el tope duro en cadena; la cola ya
        // pasó los topes cuando se aceptó.
        // Ronda 11: nunca 12 por defecto en claim solo-cola;
        // sync ya devuelve el fallback conservador.
        dailyCap: result.smelteryDailyCap ||
          (result.acceptedSmelteryMint > 0 ? 0 : 1),
        dayKey: result.smelteryDayKey,
        unverified: result.smelteryVerified !== true,
        status: "minting", txHash: null,
        createdAt: now,
      };
      db.smelteryClaims[claimId] = claim;
      eco.pendingSmelteryMint = blockedByDebt;
      eco.smelteryMintInFlight = round2(
        (eco.smelteryMintInFlight || 0) + mintable,
      );
      result.economy = publicEconomy(ledger);
      return { claim: { ...claim }, result };
    });
    if (phase1.done) return flushAfterClaim(phase1.done);
    // Retomar un mint ya enviado: se espera su recibo y se
    // finaliza sin enviar otra transacción.
    if (phase1.resume) {
      const claim = phase1.resume;
      // v0.336 (bajo 116): lease de re-chequeo; concurrentes
      // no esperan el mismo recibo 45 s en duplicado.
      if (claim.txHash && (claim.nextCheckAt || 0) > now)
        throw new Error(
          "mint_in_progress: el mint de Fundición está en curso; espera unos segundos y reintenta reclamar",
        );
      await mutateDb((db) => {
        const stored = db.smelteryClaims?.[claimId];
        if (stored && stored.status === "minting")
          stored.nextCheckAt = Date.now() + 15_000;
        return { leased: true };
      }).catch(() => undefined);
      if (!claim.txHash)
        throw new Error(
          "mint_in_progress: el mint de Fundición está en curso; espera unos segundos y reintenta reclamar",
        );
      try {
        // Reemitir la MISMA rawTx persistida (v0.220): si el
        // crash fue tras firmar y antes de emitir, esto lo
        // emite; si ya se emitió, already-known y se espera
        // el mismo hash. Nunca se firma otra para este claim.
        if (claim.rawTx) {
          // Ronda 18: reemitir un mint no minado también
          // revalida respaldo con lectura fresca.
          const existingTx = await rpc(
            "eth_getTransactionByHash", [claim.txHash], deps)
            .catch(() => null);
          if (!existingTx) {
            const gateBankState =
              await fetchBankState(userId, deps);
            const gateSave = deps.serverSave !== undefined
              ? deps.serverSave
              : await fetchServerSave(userId, deps)
                  .catch(() => null);
            const gateOk = gateBankState.ok &&
              typeof gateBankState.balance === "number" &&
              await mutateDb((db) => {
                observeSaveDb(db, userId, gateSave, Date.now());
                // Ronda 20 (alto): el crédito revalidado es
                // mint + blockedAmount (el total original):
                // el shortfall ya se aplicó al partir el
                // claim en fase 1 y no se re-descuenta, o
                // sellable(mintable) = mintable - blocked
                // fallaba siempre con deuda y el claim
                // parcial legítimo nunca minteaba.
                return sellableCreditExcessDb(db, userId,
                  (claim.mintAmount || claim.total) +
                    (claim.blockedAmount || 0),
                  gateBankState.balance, gateSave).sellable >=
                  (claim.mintAmount || claim.total) - 0.001;
              }).catch(() => false);
            if (!gateOk)
              throw new Error(
                "mint_debt_blocked: no se pudo revalidar " +
                "tu saldo del Banco o tu deuda pendiente " +
                "quedó sin respaldo; el mint queda en " +
                "curso sin emitir, reinténtalo en un rato");
          }
          await broadcastSmelteryMint({
            amount: claim.mintAmount || claim.total,
            kind: claim.mintKind || "smeltery",
            txHash: claim.txHash, rawTx: claim.rawTx,
          }, userId, deps);
        } else {
          const receipt = await waitMintReceipt(claim.txHash, deps);
          verifySmelteryMintReceipt(
            receipt, userId, claim.mintAmount || claim.total,
            claim.mintKind || "smeltery",
          );
        }
      } catch (error) {
        // Nonce consumido por otra tx y sin recibo de este
        // hash: el mint nunca entrará; se devuelve la reserva
        // para re-reclamar sin doble mint.
        if (error instanceof MintError && error.sent &&
            typeof claim.nonce === "number") {
          const operator = claim.operator || GOLD_CONFIG.v7OperatorWallet;
          const countHex = await rpc(
            "eth_getTransactionCount", [operator, "latest"], deps,
          ).catch(() => null);
          const receipt = await rpc(
            "eth_getTransactionReceipt", [claim.txHash], deps,
          ).catch(() => null);
          if (countHex && parseInt(countHex, 16) > claim.nonce && !receipt) {
            const failure = mintFailureOf(new Error(
              "mint_replaced"), { kind: "smeltery",
              amount: claim.total, dailyCap: claim.dailyCap });
            await mutateDb((db) => {
              const stored = db.smelteryClaims?.[claimId];
              if (stored && stored.status === "minting")
                refundSmelteryClaimDb(db, stored, failure);
              return { refunded: true };
            });
            await recordGoldError(userId, failure.code,
              failure.detail);
            throw new Error(
              "mint_replaced: el mint anterior fue reemplazado en cadena; vuelve a reclamar, no se minteó nada",
            );
          }
        }
        if (error instanceof MintError && !error.sent) {
          const failure = mintFailureOf(error, {
            kind: "smeltery", amount: claim.total,
            dailyCap: claim.dailyCap });
          await mutateDb((db) => {
            const stored = db.smelteryClaims?.[claimId];
            if (stored && stored.status === "minting")
              refundSmelteryClaimDb(db, stored, failure);
            return { refunded: true };
          });
          await recordGoldError(userId, failure.code,
            failure.detail);
          throw new Error(error.message);
        }
        throw new Error(error.message);
      }
      const freshGgold = await fetchGgoldBalance(userId, null, deps);
      const freshBankState = await fetchBankState(userId, deps);
      const resumed = await mutateDb((db) => {
        const stored = db.smelteryClaims?.[claimId];
        if (!stored) throw new Error("bad_claim: claim no encontrado");
        if (stored.status !== "minted")
          finalizeSmelteryClaimDb(
            db, stored, stored.mintAmount || stored.total,
            claim.txHash, Date.now(),
          );
        const result = syncBalanceDb(db, userId, {
          ...body, smelteryClaim: false, pendingSmelteryMint: 0,
          pendingEarned: 0, pendingSpent: 0,
          pendingBurnItem: 0, pendingBurnUpgrade: 0,
        }, Date.now(), {
          ggoldBalance: freshGgold, legacyGgoldBalance, migrationOnChain,
          bankState: freshBankState, serverSave,
          serverSaveStrict: Boolean(supabaseConfig()),
        });
        result.acceptedSmelteryMint = stored.newAmount || 0;
        result.smelteryMint = publicSmelteryMint(stored);
        result.smelteryClaimId = claimId;
        return result;
      });
      return flushAfterClaim(resumed);
    }
    // Fase 2 (v0.220): preparar/firmar con nonce asignado en
    // DB, PERSISTIR hash+rawTx en el claim y solo entonces
    // emitir. Un crash entre firmar y emitir se retoma
    // reemitiendo la misma transacción, sin doble mint y sin
    // colisión de nonce entre mints concurrentes.
    const claim = phase1.claim;
    let minted;
    let preparedMint = null;
    try {
      const prepared = await prepareSmelteryMint({
        player: userId, amount: claim.total,
        dailyCap: claim.dailyCap, creditId: claimId,
        allocateNonce: allocateOperatorNonce,
        allowEarnedOverflow: claim.unverified !== true,
      }, deps);
      preparedMint = prepared;
      await mutateDb((db) => {
        const stored = db.smelteryClaims?.[claimId];
        if (stored && stored.status === "minting") {
          stored.txHash = prepared.txHash;
          stored.rawTx = prepared.rawTx;
          stored.nonce = prepared.nonce;
          stored.operator = prepared.operator;
          stored.mintAmount = prepared.amount;
          stored.mintKind = prepared.kind || "smeltery";
        }
        return { persisted: true };
      });
      // Ronda 18: relectura fresca y revalidación en
      // mutación justo antes de emitir el mint; si la
      // deuda quedó sin respaldo o el saldo no se puede
      // leer, no se emite y la reserva se devuelve.
      {
        const [gateBankState, gateSave] = await Promise.all([
          fetchBankState(userId, deps),
          deps.serverSave !== undefined
            ? Promise.resolve(deps.serverSave)
            : fetchServerSave(userId, deps).catch(() => null),
        ]);
        const gateOk = gateBankState.ok &&
          typeof gateBankState.balance === "number" &&
          await mutateDb((db) => {
            observeSaveDb(db, userId, gateSave, Date.now());
            // Ronda 20 (alto): revalidar el total ORIGINAL
            // (claim.total + blockedAmount) contra el
            // exceso vendible; exigir sellable(claim.total)
            // >= claim.total re-descontaba el shortfall ya
            // aplicado en fase 1 y bloqueaba todo claim
            // parcial con deuda (y su refund duplicaba la
            // producción bloqueada, ver
            // refundSmelteryClaimDb). Si la deuda creció
            // tras la fase 1, sellable cae bajo claim.total
            // y el gate sigue bloqueando.
            return sellableCreditExcessDb(db, userId,
              claim.total + (claim.blockedAmount || 0),
              gateBankState.balance,
              gateSave).sellable >= claim.total - 0.001;
          }).catch(() => false);
        if (!gateOk)
          throw new MintError(
            "mint_debt_blocked: no se pudo revalidar tu " +
            "saldo del Banco o tu deuda pendiente quedó " +
            "sin respaldo; el oro sigue acumulado sin " +
            "acreditar, reinténtalo en un rato",
            { sent: false });
      }
      minted = await broadcastSmelteryMint(prepared, userId, deps);
    } catch (error) {
      const mintError = error instanceof MintError
        ? error : new MintError("mint_failed: el Banco rechazó el reclamo en cadena; no se movió nada, inténtalo de nuevo en un rato");
      if (mintError.sent && mintError.txHash) {
        // Enviado sin confirmar: la reserva se mantiene y el
        // reintento con el mismo claimId finaliza este mint.
        await mutateDb((db) => {
          const stored = db.smelteryClaims?.[claimId];
          if (stored && stored.status === "minting") {
            stored.txHash = mintError.txHash;
            stored.mintAmount = mintError.amount ?? claim.total;
          }
          return { kept: true };
        }).catch(() => null);
        throw new Error(mintError.message);
      }
      // No se minteó ni se emitió: el nonce firmado vuelve
      // al pool (v0.301) y se devuelve la reserva entera; el
      // oro sigue reclamable y el cliente muestra el error.
      if (preparedMint && typeof preparedMint.nonce === "number")
        await abandonOperatorNonce(preparedMint.nonce);
      const failure = mintFailureOf(mintError, {
        kind: "smeltery", amount: claim.total,
        dailyCap: claim.dailyCap });
      const refunded = await mutateDb((db) => {
        const stored = db.smelteryClaims?.[claimId];
        if (stored && stored.status === "minting")
          refundSmelteryClaimDb(db, stored, failure);
        return { economy: publicEconomy(db.balances[userId]) };
      });
      await recordGoldError(userId, failure.code,
        failure.detail);
      const result = phase1.result;
      result.acceptedSmelteryMint = 0;
      result.smelteryMint = null;
      result.smelteryMintError = mintError.message;
      result.smelteryClaimId = claimId;
      result.economy = refunded.economy;
      return flushAfterClaim(result);
    }
    // Fase 3: acreditar solo con el mint confirmado.
    const freshGgold = await fetchGgoldBalance(userId, null, deps);
    const freshBankState = await fetchBankState(userId, deps);
    const finalized = await mutateDb((db) => {
      const stored = db.smelteryClaims?.[claimId];
      if (!stored) throw new Error("bad_claim: claim no encontrado");
      if (stored.status !== "minted") {
        stored.mintAmount = minted.amount;
        finalizeSmelteryClaimDb(
          db, stored, minted.amount, minted.txHash, Date.now(),
        );
      }
      return {
        economy: publicEconomy(db.balances[userId]),
        balance: db.balances[userId]?.balance ?? null,
        mint: publicSmelteryMint(stored),
      };
    });
    const result = phase1.result;
    if (finalized.balance !== null) result.balance = finalized.balance;
    result.economy = finalized.economy;
    result.smelteryMint = finalized.mint;
    result.smelteryClaimId = claimId;
    if (freshGgold !== null) {
      result.ggoldBalance = freshGgold;
      if (result.economy) result.economy.ggoldBalance = freshGgold;
    }
    if (freshBankState && freshBankState.ok &&
        typeof freshBankState.balance === "number")
      result.bankBalance = freshBankState.balance;
    return flushAfterClaim(result);
  }
  if (action === "confirmApplied") {
    const txHash = lower(body.txHash);
    if (!isHash(txHash)) throw new Error("bad_tx_hash");
    return mutateDb((db) => {
      const purchase = db.purchases[txHash];
      if (!purchase || purchase.userId !== userId)
        return { __noWrite: true, value: { purchases: userPurchases(db, userId) } };
      purchase.applied = true;
      return { purchases: userPurchases(db, userId) };
    });
  }
  if (action === "verify") {
    const txHash = lower(body.txHash);
    if (!isHash(txHash)) throw new Error("bad_tx_hash");
    let pkg = packageById(body.packageId);
    if (!pkg) {
      const bankIndex = bankPackageIndex(body.packageId);
      const bankUsdcIndex = bankUsdcPackageIndex(body.packageId);
      const v7Index = v7PackageIndex(body.packageId);
      const v6Index = v6PackageIndex(body.packageId);
      const v5Index = v5PackageIndex(body.packageId);
      const v4Index = v4PackageIndex(body.packageId);
      const chainIndex = contractPackageIndex(body.packageId);
      if (bankUsdcIndex !== null)
        pkg = await fetchBankPackage(bankUsdcIndex, deps, "USDC");
      else if (bankIndex !== null) pkg = await fetchBankPackage(bankIndex, deps);
      else if (v7Index !== null) pkg = await fetchV7Package(v7Index, deps);
      else if (v6Index !== null) pkg = await fetchV6Package(v6Index, deps);
      else if (v5Index !== null) pkg = await fetchV5Package(v5Index, deps);
      else if (v4Index !== null) pkg = await fetchV4Package(v4Index, deps);
      else if (chainIndex !== null) pkg = await fetchChainPackage(chainIndex, deps);
      else throw new Error("bad_package");
    }
    // Idempotencia primero: si el hash ya acreditó, se devuelve
    // la compra registrada sin volver a verificar ni acreditar.
    const { db: before } = await docRead();
    const existing = before.purchases[txHash];
    if (existing) {
      if (existing.userId !== userId)
        throw new Error(
          "hash_already_credited: ese pago ya acreditó oro en otra wallet",
        );
      if (existing.packageId !== pkg.id)
        throw new Error(
          "hash_already_credited: ese pago ya acreditó otro paquete",
        );
      return {
        purchase: publicPurchase(existing),
        purchases: userPurchases(before, userId),
        alreadyCredited: true,
        ...clockFields(Date.now()),
      };
    }
    // Sin límite diario: se puede comprar el mismo paquete
    // varias veces el mismo día. Verificación completa antes de registrar nada: el pago
    // debe salir de la wallet autenticada (firma de sesión).
    const { from, paidEth, paidUsdc, goldTotal } =
      await verifyOnChain(txHash, pkg, userId, Date.now(), deps);
    // Reclamo real tras la compra (v0.220): verificar un
    // paquete histórico tras vender/transferir/quemar el
    // GGOLD ya no acredita el importe completo otra vez.
    const [ggoldNow, legacyNow, migrationOnChain, bankNow] =
      await Promise.all([
        fetchGgoldBalance(userId, null, deps),
        fetchLegacyGgoldBalance(userId, deps),
        fetchMigrationOnChain(userId, deps),
        fetchBankState(userId, deps),
      ]);
    const now = Date.now();
    return mutateDb((db) => {
      const raced = db.purchases[txHash];
      if (raced) {
        if (raced.userId !== userId)
          return {
            __noWrite: true,
            value: {
              error:
                "hash_already_credited: ese pago ya acreditó oro en otra wallet",
            },
          };
        return {
          __noWrite: true,
          value: {
            purchase: publicPurchase(raced),
            purchases: userPurchases(db, userId),
            alreadyCredited: true,
            ...clockFields(now),
          },
        };
      }
      const purchase = {
        txHash,
        userId,
        from,
        packageId: pkg.id,
        gold: goldTotal ?? pkg.gold,
        eth: paidEth,
        usdc: paidUsdc || 0,
        currency: pkg.currency === "USDC" ? "USDC" : "ETH",
        chainId: GOLD_CONFIG.chainId,
        verifiedAt: now,
        dayUtc: utcDayKey(now),
        applied: false,
      };
      db.purchases[txHash] = purchase;
      // Libro mayor: la compra verificada suma al saldo del
      // servidor al momento. Si aún no hay libro (wallet que
      // compra antes de su primera sincronización), la
      // migración lo sumará como compra sin aplicar.
      const ledger = db.balances[userId];
      if (ledger) {
        const eco0 = ensureEconomy(ledger);
        const unminted0 = unmintedEntitlement(eco0);
        const legacyClaim = Math.min(
          legacyNow || 0,
          (eco0.legacyConvertedGold || 0) +
            (eco0.legacyV208ConvertedGold || 0) +
            (migrationOnChain.ok ? migrationOnChain.entitlement : 0) +
            (pkg.bank || pkg.v7 || pkg.v6 ? 0 : (goldTotal ?? pkg.gold)),
        );
        // v0.593 (run-8): sin lectura de GGOLD ni Banco no se
        // acredita el importe entero a ciegas; queda sin
        // aplicar y la sync lo reconcilia con lectura real.
        const claimAfter = ggoldNow !== null || bankNow.ok
          ? (bankNow.ok ? bankNow.balance || 0 : eco0.lastBankBalance || 0) +
            (ggoldNow !== null ? ggoldNow : eco0.lastGgoldBalance || 0) +
            unminted0.total +
            Math.max(0, eco0.startCredit || 0) + legacyClaim
          : ledger.balance;
        const credit = round2(Math.max(0, Math.min(
          goldTotal ?? pkg.gold,
          claimAfter - ledger.balance,
        )));
        purchase.creditedGold = credit;
        if (credit < (goldTotal ?? pkg.gold)) purchase.applied = true;
        ledger.balance = round2(ledger.balance + credit);
        ledger.totalPurchased = round2((ledger.totalPurchased || 0) + credit);
        // Oro ya minteado a la wallet por el V4: no entra en
        // el derecho de migración 1:1 (sería doble mint).
        const eco = ensureEconomy(ledger);
        if (pkg.bank) {
          // Oro acreditado al saldo único del Banco (v0.232).
          eco.bankPurchasedGold = round2((eco.bankPurchasedGold || 0) + (goldTotal ?? pkg.gold));
          if (bankNow.ok && typeof bankNow.balance === "number")
            eco.lastBankBalance = round2(bankNow.balance);
        } else if (pkg.v7) {
          // Oro ya minteado a la wallet por la V7 (token
          // nuevo): no entra en el derecho de migración.
          eco.v7PurchasedGold = round2((eco.v7PurchasedGold || 0) + (goldTotal ?? pkg.gold));
        } else if (pkg.v6) {
          // Compra V6 anterior a la activación: su GGOLD es el
          // legacy que respalda la migración entregándolo.
          eco.v6PurchasedGold = round2((eco.v6PurchasedGold || 0) + (goldTotal ?? pkg.gold));
        } else if (pkg.v5) {
          // Compra V5: su GGOLD viejo solo entra como derecho
          // quemándolo (quema legacy verificada) o si ya está
          // registrado en cadena (v0.220). Verificar la compra
          // ya no fabrica entitlement con el legacy en wallet.
          eco.v5PurchasedGold = round2((eco.v5PurchasedGold || 0) + (goldTotal ?? pkg.gold));
        } else if (pkg.v4) {
          eco.v4PurchasedGold = round2((eco.v4PurchasedGold || 0) + (goldTotal ?? pkg.gold));
        }
      }
      return {
        purchase: publicPurchase(purchase),
        purchases: userPurchases(db, userId),
        balance: ledger ? ledger.balance : null,
          ...clockFields(now),
      };
    });
  }
  if (action === "verifyEconomyTx") {
    // Quema/venta/mint confirmado en cadena (v0.206):
    // - Se procesan TODOS los logs coincidentes del recibo,
    //   agregados por tipo (antes se paraba en el primero).
    // - El flag `immediate` del cliente ya no manda: una quema
    //   con intención del servidor paga esa compra y NO salda
    //   la cola vieja; una quema sin intención solo salda cola
    //   pendiente hasta su importe. Cierra el doble gasto de
    //   declarar una compra como quema de cola o al revés.
    // - La venta recalcula el saldo contra la invariante con
    //   el GGOLD real tras vender: sincronizar antes o después
    //   de verificar ya no descuenta dos veces.
    // - Confirmaciones seguras antes de registrar.
    const txHash = lower(body.txHash);
    if (!isHash(txHash)) throw new Error("bad_tx_hash");
    let intentId = body.intentId ? String(body.intentId) : null;
    const { db: before } = await docRead();
    // Vuelo del operator en curso con este hash (v0.326,
    // medios 49/50): su finalización es la única que limpia
    // la quema/derecho pendiente; verificarlo aquí en la
    // ventana entre emitir y finalizar limpiaba dos veces.
    const beforeEco = before.balances[userId]
      ? ensureEconomy(before.balances[userId]) : null;
    const flightHashes = [
      beforeEco?.earnedCreditInFlight?.txHash,
      beforeEco?.consumptionInFlight?.upkeep?.txHash,
      beforeEco?.consumptionInFlight?.steal?.txHash,
      // Ronda 10: débito diferido del operator en vuelo.
      ...Object.values(before.burnIntents || {})
        .filter((i) => i && i.userId === userId &&
          i.deferredDebitFlight && i.deferredDebitFlight.txHash)
        .map((i) => i.deferredDebitFlight.txHash),
      // Ronda 19 (medio): pago 1 clic del operator en
      // vuelo (rawTx persistida, aún sin finalizar): su
      // finalización registra economyTxs; verificarlo
      // aquí lo registraba huérfano y limpiaba cola.
      ...Object.values(before.burnIntents || {})
        .filter((i) => i && i.userId === userId &&
          i.operatorRawTx && i.txHash)
        .map((i) => i.txHash),
    ].filter(Boolean).map((h) => lower(h));
    if (flightHashes.includes(txHash))
      return {
        economy: publicEconomy(before.balances[userId]),
        intent: null, alreadyCredited: true,
        ...clockFields(Date.now()),
      };
    // Ronda 19 (medio): tx ya finalizada de una intención
    // propia sin economyTxs (operator anterior a esta
    // ronda, que no registraba su pago): es el pago de
    // esa intención, nunca un débito diferido ni quema
    // de cola. Sin esta exclusión, verificarla sin
    // intentId caía en la rama diferida (refId de la
    // intención no-issued, importe <= diferido) y
    // borraba deuda legacy sin pagarla. Con economyTxs
    // registrado manda el chequeo priorTx de abajo
    // (incluido el enlace huérfano de ronda 10).
    if (!before.economyTxs[txHash]) {
      const paidIntent = Object.values(before.burnIntents || {})
        .find((i) => i && i.userId === userId && i.txHash &&
          lower(i.txHash) === txHash && i.status !== "issued");
      if (paidIntent) {
        if (intentId && intentId !== paidIntent.id)
          throw new Error(
            "burn_intent_mismatch: esa quema ya se registró con otra intención");
        return {
          economy: publicEconomy(before.balances[userId]),
          intent: publicBurnIntent(paidIntent),
          kind: burnKindForDescriptor(paidIntent.descriptor),
          amount: round2(Math.max(
            0, Number(paidIntent.onChainAmount) || 0)),
          alreadyCredited: true,
          ...clockFields(Date.now()),
        };
      }
    }
    // v0.460 (run-7 #87): hash podado = ya registrado.
    if (!before.economyTxs[txHash] &&
        before.economyTxTombstones &&
        before.economyTxTombstones[txHash])
      return {
        economy: publicEconomy(before.balances[userId]),
        intent: null, alreadyCredited: true,
        ...clockFields(Date.now()),
      };
    const priorTx = before.economyTxs[txHash];
    if (priorTx) {
      if (priorTx.userId !== userId)
        throw new Error(
          "hash_already_credited: esa transacción ya se registró en otra wallet",
        );
      // Una quema registrada con OTRA intención nunca paga
      // esta (v0.220). Pero una registrada SIN intención
      // (huérfana: la verificación pendiente la registró sin
      // intentId tras un fallo, p. ej. romper piso antes de
      // v0.397) SÍ puede enlazarse con la suya si categoría
      // + refId + importe + ventana coinciden (v0.398): ese
      // enlace vive en el mutateDb de abajo, así que aquí
      // no se rechaza ni se devuelve alreadyCredited, se
      // sigue procesando el recibo. Antes este chequeo
      // lanzaba burn_intent_mismatch y el enlace de v0.398
      // era código inalcanzable: la intención quedaba
      // "issued" para siempre, el piso sin romper y cada
      // reintento salía «ya está pagado o en curso» (v0.399).
      if (intentId && priorTx.intentId &&
          priorTx.intentId !== intentId)
        throw new Error("burn_intent_mismatch: esa quema ya se registró con otra intención");
      if (!intentId || priorTx.intentId === intentId) {
        const priorIntent = intentId
          ? ownBurnIntent(before, userId, intentId) : null;
        return {
          economy: publicEconomy(before.balances[userId]),
          intent: priorIntent ? publicBurnIntent(priorIntent) : null,
          kind: priorTx.kind,
          amount: priorTx.amount,
          events: priorTx.events || null,
          alreadyCredited: true,
          ...clockFields(Date.now()),
        };
      }
      // Huérfana + intentId: cae al procesado del recibo y
      // al enlace en mutateDb (sin contar la economía otra
      // vez); si no casa, allí se rechaza por mismatch.
    }
    const [tx, receipt] = await Promise.all([
      rpc("eth_getTransactionByHash", [txHash], deps),
      rpc("eth_getTransactionReceipt", [txHash], deps),
    ]);
    if (!tx) throw new Error("tx_not_found: la transacción aún no se ve en la red");
    if (!receipt) throw new Error("tx_pending: la transacción aún no está confirmada");
    if (receipt.status !== "0x1")
      throw new Error("tx_reverted: la transacción falló on-chain");
    if (!(await receiptConfirmed(receipt, deps)))
      throw new Error("tx_pending: esperando confirmaciones seguras");
    const block = receipt.blockNumber
      ? await rpc("eth_getBlockByNumber", [receipt.blockNumber, false], deps)
      : null;
    const blockTs = block && block.timestamp
      ? parseInt(block.timestamp, 16) * 1000 : null;
    const economies = new Set([
      lower(activeBankAddress()),
      ...(bankUsdcActive() ? [lower(GOLD_CONFIG.bankAddress)] : []),
      ...(bankV5Active() && GOLD_CONFIG.bankV4Address
        ? [lower(GOLD_CONFIG.bankV4Address)] : []),
      // v0.593 (run-8): gastos pagados en BankV5/V6 antes de
      // activar el Banco actual siguen verificables.
      ...(GOLD_CONFIG.bankV5Address
        ? [lower(GOLD_CONFIG.bankV5Address)] : []),
      ...(GOLD_CONFIG.bankV6Address
        ? [lower(GOLD_CONFIG.bankV6Address)] : []),
      lower(GOLD_CONFIG.economyAddressV7),
      lower(GOLD_CONFIG.economyAddressV6),
      lower(GOLD_CONFIG.economyAddressV5),
    ]);
    const receiptBlock = parseInt(
      String(receipt.blockNumber || "0x0"), 16,
    );
    const topicAddress = (topic) => "0x" + lower(topic).slice(-40);
    const wordOf = (log, i) => {
      const words = String(log.data || "0x").replace(/^0x/, "");
      return BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"));
    };
    // Agregado por tipo de TODOS los logs de esta wallet en
    // la V7 activa (token nuevo) y en las economías legacy.
    const amounts = {};
    const legacyAmounts = {};
    const kindsSeen = new Set();
    const bankSpends = [];
    // Ronda 9: parte de consumo que es robo (categoría 4 de
    // GoldConsumed); solo ella alimenta stealDebited.
    let consumptionStealAmount = 0;
    for (const log of receipt.logs || []) {
      if (!log || !Array.isArray(log.topics)) continue;
      const topic = lower(log.topics[0]);
      if (!economies.has(lower(log.address)) ||
          topicAddress(log.topics[1]) !== userId) continue;
      const isBankLog =
        lower(log.address) === lower(activeBankAddress());
      const isOldBankLog = !isBankLog &&
        [GOLD_CONFIG.bankAddress, GOLD_CONFIG.bankV4Address,
          GOLD_CONFIG.bankV5Address, GOLD_CONFIG.bankV6Address]
          .filter(Boolean)
          .some((a) => lower(log.address) === lower(a)) &&
        // Solo bloques anteriores al Banco activo.
        receiptBlock < (activeBankDeployBlock() || Infinity);
      const isLegacyEconomy = isOldBankLog ||
        (!isBankLog &&
          (lower(log.address) !== lower(GOLD_CONFIG.economyAddressV7) ||
            receiptBlock >= BANK_DEPLOY_BLOCK));
      let kind = null;
      if ((isBankLog || isOldBankLog) &&
          topic === BANK_EVENT_TOPICS.gasto) {
        // GoldSpent: amount, category, itemCount, refId, balanceAfter.
        const category = Number(wordOf(log, 1));
        const refWord = String(log.data || "0x").replace(/^0x/, "")
          .slice(3 * 64, 4 * 64).toLowerCase();
        bankSpends.push({
          // Ronda 11 (bajo): importe truncado a céntimos y
          // wei exactos para comparar contra la intención.
          amount: trunc2(Number(wordOf(log, 0)) / 1e18),
          amountWei: wordOf(log, 0),
          category,
          itemCount: Number(wordOf(log, 2)),
          refId: refWord,
        });
        kind = category === 1 ? "burnUpgrade" : "burnItem";
      }
      else if (isBankLog && (topic === BANK_EVENT_TOPICS.retiro ||
          topic === GOLD_SOLD_USDC_TOPIC))
        kind = "sellGold";
      else if (isBankLog && topic === BANK_EVENT_TOPICS.migracion)
        kind = "bankMigration";
      else if (isBankLog && topic === BANK_EVENT_TOPICS.walletGoldMigrated)
        kind = "walletGoldMigrated";
      else if (isBankLog && topic === BANK_EVENT_TOPICS.smelteryCredited)
        kind = "smelteryMint";
      else if (isBankLog && topic === BANK_EVENT_TOPICS.earnedCredited)
        kind = "earnedMint";
      else if ((isBankLog || isOldBankLog) &&
          topic === BANK_EVENT_TOPICS.consumo) {
        kind = "consumption";
        // GoldConsumed(player,amount,category,debitId,...):
        // categoría 4 = robo, 3 = upkeep.
        if (Number(wordOf(log, 1)) === 4)
          consumptionStealAmount = trunc2(
            consumptionStealAmount +
              trunc2(Number(wordOf(log, 0)) / 1e18));
      }
      else if (topic === GOLD_BURNED_ITEM_V5_TOPIC ||
          topic === GOLD_BURNED_STEAL_V5_TOPIC) kind = "burnItem";
      else if (topic === GOLD_BURNED_UPGRADE_V5_TOPIC ||
          topic === GOLD_BURNED_UPKEEP_V5_TOPIC) kind = "burnUpgrade";
      else if (topic === GOLD_SOLD_V5_TOPIC ||
          topic === GOLD_SOLD_V6_TOPIC) kind = "sellGold";
      else if (topic === SMELTERY_MINTED_TOPIC) kind = "smelteryMint";
      else if (topic === MIGRATION_CLAIMED_V5_TOPIC) kind = "migrationMint";
      else if (topic === EARNED_MINTED_V5_TOPIC) kind = "earnedMint";
      if (!kind) continue;
      // Ronda 11 (bajo): truncar a céntimos desde los wei
      // exactos (floor), nunca redondear hacia arriba lo
      // que limpia cola o acredita derecho: quemar 0,005
      // limpia 0,00, no 0,01.
      const amtWei = wordOf(log, 0);
      const amt = Number(amtWei / 10n ** 16n) / 100;
      if (amtWei > 0n) kindsSeen.add(kind);
      amounts[kind] = trunc2((amounts[kind] || 0) + amt);
      if (isLegacyEconomy)
        legacyAmounts[kind] = trunc2((legacyAmounts[kind] || 0) + amt);
    }
    // Logs legacy (V6/V5) tras el corte (v0.220 alto A2;
    // v0.221 activación V7): ya no pagan intenciones ni
    // saldan cola del token nuevo, ni una venta/migración
    // legacy liquida como V7. La quema legacy explícita
    // (legacyBurn) solo se honra con bloque anterior al
    // corte; desde la V7 el claim entrega el legacy.
    // Antigüedad máxima (v0.311): una tx de hace >30 días ya
    // no se registra (la recuperación legítima es en días;
    // las intenciones caducan a los 7). Esto permite podar
    // economyTxs a los 90 días sin reabrir replay de quemas.
    // v0.460 (run-7 #87): sin timestamp de bloque no se
    // registra (reintentable); null ya no salta la antigüedad.
    if (blockTs === null)
      throw new Error("tx_pending: no se pudo leer el bloque de la transacción");
    if (Date.now() - blockTs > 30 * 86_400_000)
      throw new Error(
        "tx_too_old: esa transacción es de hace más de 30 días y ya no se puede registrar",
      );
    const legacyKinds = Object.keys(legacyAmounts)
      .filter((k) => legacyAmounts[k] > 0);
    // v0.593 (run-8): la ventana legacyBurn cerró 48 h tras
    // el corte; quemas viejas de gasto ya no se reetiquetan
    // como conversión (la migración va por el Banco).
    const isLegacyBurnConsume =
      body.legacyBurn === true && !intentId && legacyKinds.length > 0 &&
      legacyKinds.every((k) => k === "burnItem" || k === "burnUpgrade") &&
      Date.now() < LEGACY_LOG_CUTOFF_MS + 48 * 3600_000 &&
      blockTs !== null && blockTs < LEGACY_LOG_CUTOFF_MS &&
      Object.keys(amounts).every(
        (k) => (amounts[k] || 0) === (legacyAmounts[k] || 0),
      );
    if (legacyKinds.length && !isLegacyBurnConsume &&
        (blockTs === null || blockTs >= LEGACY_LOG_CUTOFF_MS))
      throw new Error(
        "legacy_log_closed: la economía anterior ya no paga compras ni ventas; reclama tu migración en el Banco entregando el GGOLD anterior",
      );
    const events = [...kindsSeen]
      .map((kind) => ({ kind, amount: amounts[kind] || 0 }));
    if (!events.length)
      throw new Error("wrong_event: no se ve quema, venta ni mint de tu wallet en el recibo");
    const primary = isLegacyBurnConsume
      ? {
          kind: "legacyBurn",
          amount: round2(legacyKinds.reduce(
            (sum, k) => sum + legacyAmounts[k], 0,
          )),
        }
      : events.find((e) => e.amount > 0) || events[0];
    // GGOLD real tras la tx para la venta sin doble descuento,
    // y claimed de migración reconciliado antes de la
    // invariante de venta (v0.220, A4).
    const ggoldAfter = amounts.sellGold
      ? await fetchGgoldBalance(userId, null, deps) : null;
    const bankAfter = amounts.sellGold || amounts.bankMigration ||
        amounts.walletGoldMigrated
      ? await fetchBankState(userId, deps) : null;
    const migrationOnChain = amounts.sellGold || amounts.migrationMint
      ? await fetchMigrationOnChain(userId, deps) : null;
    const now = Date.now();
    return mutateDb((db) => {
      if (db.economyTxs[txHash]) {
        // v0.398: quema registrada huérfana (verificación
        // pendiente sin intentId tras un fallo, p. ej. romper
        // piso antes de v0.397): si la tx trae el gasto exacto
        // de ESTA intención (categoría + refId + importe +
        // ventana), se enlaza y la intención pasa a quemada
        // para entregar lo ya pagado. La economía ya se contó
        // al registrarla: no se cuenta otra vez. Una quema
        // registrada con OTRA intención sigue rechazándose.
        if (intentId && !db.economyTxs[txHash].intentId) {
          const orphanIntent = ownBurnIntent(db, userId, intentId);
          if (orphanIntent && orphanIntent.status === "issued" &&
              // Pagado es pagado (v0.399): si la quema cayó
              // dentro de la ventana de la intención, se
              // enlaza aunque la recuperación llegue tras
              // caducar; el refId ata la tx a esta intención.
              (!blockTs || (blockTs >= orphanIntent.createdAt - 1000 &&
                blockTs <= orphanIntent.expiresAt)) &&
              (orphanIntent.onChainAmount || 0) > 0.001) {
            const expectedCategory =
              orphanIntent.descriptor?.type === "buyItem" ? 0
              : orphanIntent.descriptor?.type === "build" ||
                  orphanIntent.descriptor?.type === "upgrade" ||
                  orphanIntent.descriptor?.type === "floorBreak" ? 1 : 2;
            const expectedRef = String(orphanIntent.id)
              .replace(/-/g, "").toLowerCase().padStart(64, "0");
            const matching = bankSpends.filter((spend) =>
              spend.category === expectedCategory &&
              spend.refId === expectedRef);
            const burned = matching.reduce(
              (sum, spend) => sum + spend.amount, 0);
            // Ronda 11: comparación en wei exactos contra el
            // onChainAmount en céntimos; tolerancia solo de
            // error float (< 1e-6 oro), no 0,001.
            const burnedWei = matching.reduce(
              (sum, spend) => sum + (spend.amountWei || 0n), 0n);
            const expectedWei = goldToWei(orphanIntent.onChainAmount);
            const weiDiff = burnedWei > expectedWei
              ? burnedWei - expectedWei : expectedWei - burnedWei;
            if (matching.length === 1 && weiDiff < 10n ** 12n) {
              // Ronda 10 (alto): al registrarse huérfana, la
              // quema pudo limpiar cola pendiente además de
              // pagar esta intención (doble uso). Al enlazar
              // se repone lo limpiado de la cola; registros
              // heredados sin queueCleared reponen el importe
              // entero (fail-closed: la cola se vuelve a
              // deber, no se regala).
              const queueCleared = typeof db.economyTxs[txHash]
                  .queueCleared === "number"
                ? db.economyTxs[txHash].queueCleared : burned;
              if (queueCleared > 0.001 && db.balances[userId]) {
                const ecoOrphan = ensureEconomy(db.balances[userId]);
                const queueKey = burnKindForDescriptor(
                    orphanIntent.descriptor) === "burnUpgrade"
                  ? "pendingBurnUpgrade" : "pendingBurnItem";
                ecoOrphan[queueKey] = round2(
                  (ecoOrphan[queueKey] || 0) + queueCleared);
                db.economyTxs[txHash].queueRestored = queueCleared;
              }
              db.economyTxs[txHash].intentId = intentId;
              orphanIntent.status = "burned";
              orphanIntent.txHash = txHash;
              orphanIntent.burnedAt = now;
              return {
                economy: publicEconomy(db.balances[userId]),
                intent: publicBurnIntent(orphanIntent),
                alreadyCredited: true,
                ...clockFields(now),
              };
            }
          }
        }
        if (intentId && db.economyTxs[txHash].intentId !== intentId)
          throw new Error(
            "burn_intent_mismatch: esa quema ya se registró sin esta intención",
          );
        const racedIntent = intentId
          ? ownBurnIntent(db, userId, intentId) : null;
        return {
          __noWrite: true,
          value: {
            economy: publicEconomy(db.balances[userId]),
            intent: racedIntent ? publicBurnIntent(racedIntent) : null,
            alreadyCredited: true,
            ...clockFields(now),
          },
        };
      }
      // Ronda 10 (alto): un gasto del Banco cuyo refId es
      // una intención propia emitida puede registrarse
      // huérfano (flujo de recuperación v0.398), pero lo
      // que limpie de la cola queda en queueCleared y al
      // enlazarlo a su intención se repone (ver arriba):
      // nunca paga la cola Y la compra. Ronda 19 (medio):
      // el débito diferido de una intención ya reclamada
      // solo se reconoce con el refId determinista del
      // tramo (deferredRefOf) y nunca si el hash es el
      // txHash ya finalizado de la intención: el refId
      // de la intención es su pago onChainAmount (p. ej.
      // el del operator, que antes no registraba
      // economyTxs), y tratarlo como diferido borraba
      // deuda legacy sin pagarla. Cualquier otro gasto
      // ligado a una intención no-issued se deniega.
      let deferredRefIntentId = null;
      if (bankSpends.length) {
        const refOf = (i) => String(i.id).replace(/-/g, "")
          .toLowerCase().padStart(64, "0");
        const byRef = new Map(Object.values(db.burnIntents || {})
          .filter((i) => i && i.userId === userId)
          .map((i) => [refOf(i), i]));
        // Ronda 12: el refId determinista del tramo diferido
        // en vuelo también ata la tx a su intención (sin
        // esto, verificarla huérfana limpiaba cola ajena).
        for (const i of Object.values(db.burnIntents || {}))
          if (i && i.userId === userId &&
              i.deferredDebitFlight && i.deferredDebitFlight.refId)
            byRef.set(
              String(i.deferredDebitFlight.refId).toLowerCase(), i);
        const refMatches = bankSpends
          .map((spend) => ({ spend, intent: byRef.get(spend.refId) }))
          .filter((m) => m.intent);
        if (refMatches.length) {
          if (intentId && refMatches.some(
              (m) => m.intent.id !== intentId))
            throw new Error(
              "burn_intent_mismatch: la quema no coincide con la intención");
          if (!intentId) {
            const candidate = refMatches[0].intent;
            if (candidate.status === "issued") {
              // Huérfana enlazable: queueCleared + reposición
              // al enlazar impiden el doble uso.
            } else if (refMatches.length === 1 &&
                // Ronda 19: tramo diferido de verdad =
                // refId determinista deferredRefOf, y el
                // hash no es el pago ya finalizado de la
                // intención (intent.txHash excluido).
                refMatches[0].spend.refId ===
                  deferredRefOf(candidate).toLowerCase() &&
                !(candidate.txHash &&
                  lower(candidate.txHash) === txHash) &&
                deferredRemainingOf(candidate) > 0.001 &&
                refMatches[0].spend.amount <=
                  deferredRemainingOf(candidate) + 0.001) {
              deferredRefIntentId = candidate.id;
            } else {
              throw new Error(
                "burn_intent_mismatch: ese gasto ya está ligado a una intención");
            }
          }
        }
      }
      // Intención de quema: debe ser de esta wallet, estar
      // emitida, no caducada, y la quema agregada de su tipo
      // debe cubrir exactamente lo que faltaba en cadena.
      let intent = null;
      if (intentId) {
        intent = ownBurnIntent(db, userId, intentId);
        if (!intent || intent.status !== "issued")
          throw new Error("burn_intent_mismatch: intención no válida o ya usada");
        if (intent.expiresAt < now &&
            !(blockTs && blockTs <= intent.expiresAt))
          throw new Error("burn_intent_expired: intención caducada");
        if (blockTs && (blockTs < intent.createdAt - 1000 ||
            blockTs > intent.expiresAt))
          throw new Error("burn_intent_mismatch: quema fuera de la ventana de la intención");
        // v0.288: quema ligada a intención + categoría + refId.
        // Una quema premium del mismo importe ya no paga un
        // ítem/comercio, ni una anterior a la intención.
        if ((intent.onChainAmount || 0) > 0.001) {
          // v0.397: floorBreak firma categoría 1 (mejora, como
          // construir/mejorar y como su kind burnUpgrade); sin
          // incluirlo aquí se esperaba premium (2), la quema
          // no coincidía, se cobraba el oro y no se entregaba
          // romper el piso («no se pudo completar el gasto»).
          const expectedCategory = intent.descriptor?.type === "buyItem" ? 0
            : intent.descriptor?.type === "build" ||
                intent.descriptor?.type === "upgrade" ||
                intent.descriptor?.type === "floorBreak" ? 1 : 2;
          const expectedRef = String(intent.id).replace(/-/g, "").toLowerCase()
            .padStart(64, "0");
          const matching = bankSpends.filter((spend) =>
            spend.category === expectedCategory && spend.refId === expectedRef);
          const burnedWei = matching.reduce(
            (sum, spend) => sum + (spend.amountWei || 0n), 0n);
          const expectedWei = goldToWei(intent.onChainAmount);
          const weiDiff = burnedWei > expectedWei
            ? burnedWei - expectedWei : expectedWei - burnedWei;
          if (matching.length !== 1 || weiDiff >= 10n ** 12n)
            throw new Error(
              "burn_intent_mismatch: la quema no coincide con la intención",
            );
        }
      }
      db.economyTxs[txHash] = {
        userId, kind: primary.kind, amount: primary.amount, at: now,
        events,
        ...(consumptionStealAmount > 0
          ? { stealAmount: consumptionStealAmount } : {}),
        ...(intentId ? { intentId } : {}),
        ...(deferredRefIntentId
          ? { intentId: deferredRefIntentId, deferredDebit: true }
          : {}),
      };
      const ledger = db.balances[userId];
      if (ledger) {
        const eco = ensureEconomy(ledger);
        if (bankAfter && bankAfter.ok) {
          eco.bankMigrationEntitlement = round2(bankAfter.entitlement || 0);
          eco.bankMigrationClaimed = round2(bankAfter.claimed || 0);
          eco.bankMigrationRemaining = round2(bankAfter.remaining || 0);
          eco.walletGoldMigrated = round2(Math.max(
            eco.walletGoldMigrated || 0, bankAfter.walletLocked || 0,
          ));
          if (typeof bankAfter.balance === "number")
            eco.lastBankBalance = round2(bankAfter.balance);
        }
        if (migrationOnChain && migrationOnChain.ok) {
          eco.migrationMinted = round2(Math.max(
            eco.migrationMinted || 0,
            Math.min(
              Math.max(
                typeof eco.migrationEntitlement === "number"
                  ? eco.migrationEntitlement : 0,
                migrationOnChain.entitlement,
              ),
              migrationOnChain.claimed,
            ),
          ));
          eco.migrationOnChainUnclaimed = round2(Math.max(
            0, migrationOnChain.entitlement - migrationOnChain.claimed,
          ));
        }
        if (isLegacyBurnConsume) {
          // Consumo idempotente del legacy (este hash ya quedó
          // registrado arriba): respalda el derecho 1:1 sin
          // doble gasto, porque el token viejo ya no existe.
          eco.legacyBurnedVerified = round2(
            (eco.legacyBurnedVerified || 0) + primary.amount,
          );
          eco.migrationEntitlement = round2(Math.min(
            MIGRATION_CAP,
            Math.max(
              eco.migrationMinted || 0,
              eco.legacyBurnedVerified -
                (eco.migrationReducedTotal || 0),
            ),
          ));
        }
        let queueClearedTotal = 0;
        let smelteryCountedTotal = 0;
        for (const { kind, amount } of isLegacyBurnConsume ? [] : events) {
          if (kind === "burnItem" || kind === "burnUpgrade") {
            // v0.301: la parte de la quema que paga la intención
            // es su onChainAmount y su kind sale del descriptor
            // (intenciones viejas con kind cruzado tampoco
            // saldan cola). Solo el EXCESO quemado por encima
            // de la intención puede saldar cola vieja.
            const intentPart = intent &&
              burnKindForDescriptor(intent.descriptor) === kind
              ? Math.min(amount, intent.onChainAmount || 0) : 0;
            const queuePart = trunc2(Math.max(0, amount - intentPart));
            if (queuePart > 0) {
              // Ronda 10: lo que de verdad limpió de la cola
              // queda registrado para reponerlo si esta tx
              // se enlaza luego a una intención huérfana.
              const queueBefore = kind === "burnItem"
                ? (eco.pendingBurnItem || 0)
                : (eco.pendingBurnUpgrade || 0);
              queueClearedTotal = round2(queueClearedTotal +
                Math.min(queuePart, queueBefore));
              if (kind === "burnItem") {
                eco.pendingBurnItem = round2(
                  Math.max(0, (eco.pendingBurnItem || 0) - queuePart),
                );
              } else {
                eco.pendingBurnUpgrade = round2(
                  Math.max(0, (eco.pendingBurnUpgrade || 0) - queuePart),
                );
              }
            }
            eco.burnedOnChain = round2((eco.burnedOnChain || 0) + amount);
          } else if (kind === "sellGold") {
            eco.soldOnChain = round2((eco.soldOnChain || 0) + amount);
            if (ggoldAfter !== null || (bankAfter && bankAfter.ok)) {
              // Orden-independiente: saldo = reclamo real tras
              // vender (GGOLD + derecho sin mintear - quema
              // pendiente + crédito inicial). Si el sync ya
              // recortó por la venta, esto no resta otra vez.
              if (ggoldAfter !== null)
                eco.lastGgoldBalance = round2(ggoldAfter);
              const unminted = unmintedEntitlement(eco);
              const burnLeft =
                (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0);
              const legacyClaim = Math.min(
                eco.lastLegacyGgoldBalance || 0,
                (eco.legacyConvertedGold || 0) +
                  (eco.legacyV208ConvertedGold || 0) +
                  (migrationOnChain && migrationOnChain.ok
                    ? migrationOnChain.entitlement : 0),
              );
              const claim = round2(Math.max(
                0,
                (bankAfter && bankAfter.ok ? bankAfter.balance || 0
                  : eco.lastBankBalance || 0) +
                  (ggoldAfter !== null ? ggoldAfter
                    : eco.lastGgoldBalance || 0) +
                  unminted.total - burnLeft +
                  Math.max(0, eco.startCredit || 0) + legacyClaim,
              ));
              if (ledger.balance > claim) ledger.balance = claim;
              // Ronda 17 (medio): registrar la venta marca
              // si dejó deuda/cola/diferido sin respaldo;
              // el bloqueo servidor (sync/claim/pago) rige
              // hasta que el saldo vuelva a respaldarla.
              // La venta misma es on-chain y el contrato no
              // conoce la reserva: límite documentado en
              // obligationReserveDb.
              refreshSellDebtBlockDb(db, userId,
                bankAfter && bankAfter.ok
                  ? bankAfter.balance : null, null, now);
            } else {
              const counted = Math.min(amount, Math.max(0, ledger.balance));
              ledger.balance = round2(ledger.balance - counted);
            }
          } else if (kind === "smelteryMint") {
            // Ronda 10 (bajo): un mint ya finalizado por su
            // claim (o el último mint registrado) no vuelve
            // a contar: ni duplica smelteryMintedOnChain ni
            // consume la cola nueva de producción.
            const knownMint = Object.values(db.smelteryClaims || {})
                .some((c) => c && c.userId === userId &&
                  c.status === "minted" &&
                  lower(c.txHash || "") === txHash) ||
              (eco.lastSmelteryMint &&
                lower(eco.lastSmelteryMint.txHash || "") === txHash);
            const counted = knownMint ? 0
              : Math.min(amount, eco.pendingSmelteryMint || 0);
            smelteryCountedTotal = round2(
              smelteryCountedTotal + counted);
            eco.pendingSmelteryMint = round2(
              (eco.pendingSmelteryMint || 0) - counted,
            );
            eco.smelteryMintedOnChain = round2(
              (eco.smelteryMintedOnChain || 0) + counted,
            );
          } else if (kind === "migrationMint") {
            eco.migrationMinted = round2(
              (eco.migrationMinted || 0) + amount,
            );
            if ((eco.migrationMinted || 0) >
                (typeof eco.migrationEntitlement === "number"
                  ? eco.migrationEntitlement : 0))
              eco.migrationEntitlement = round2(Math.min(
                MIGRATION_CAP, eco.migrationMinted,
              ));
          } else if (kind === "bankMigration") {
            eco.bankMigrationClaimed = round2(Math.max(
              eco.bankMigrationClaimed || 0, amount,
            ));
            eco.bankMigrationRemaining = round2(Math.max(
              0, (eco.bankMigrationRemaining || 0) - amount,
            ));
          } else if (kind === "walletGoldMigrated") {
            eco.walletGoldMigrated = round2(
              (eco.walletGoldMigrated || 0) + amount,
            );
          } else if (kind === "consumption") {
            eco.consumptionDebited = round2(
              (eco.consumptionDebited || 0) + amount,
            );
            // Ronda 9: solo la categoría robo (4) es
            // restituible; upkeep (3) no.
            const stealPart = Math.min(
              amount, consumptionStealAmount);
            if (stealPart > 0) {
              // Ronda 10 (medio): el débito de robo
              // verificado solo alimenta la restitución de
              // la clave derivada/recuperación vigente y
              // hasta lo robado de esa clave sin debitar.
              const stealKey = eco.stealDerived && eco.stealDerived.key
                ? eco.stealDerived.key
                : eco.stealRecoveryPending &&
                    eco.stealRecoveryPending.key
                  ? eco.stealRecoveryPending.key : null;
              const derivedAmt = stealKey
                ? (eco.stealDerived &&
                      eco.stealDerived.key === stealKey
                    ? eco.stealDerived.amount || 0
                    : eco.stealRecoveryPending.amount || 0)
                : 0;
              const attributed = stealKey ? round2(Math.min(
                stealPart,
                Math.max(0, derivedAmt -
                  stealDebitedForKey(eco, stealKey)))) : 0;
              eco.stealDebited = round2(
                (eco.stealDebited || 0) + attributed);
              if (attributed > 0)
                recordStealDebitForKey(eco, stealKey, attributed);
              if (attributed > 0 && db.economyTxs[txHash])
                db.economyTxs[txHash].stealKey = stealKey;
            }
            // Ronda 13: el débito verificado liquida la
            // cola de consumo por categoría.
            deductConsumptionQueue(eco, "upkeep",
              round2(amount - stealPart));
            if (stealPart > 0)
              deductConsumptionQueue(eco, "steal", stealPart,
                eco.stealDerived && eco.stealDerived.key
                  ? eco.stealDerived.key
                  : eco.stealRecoveryPending &&
                      eco.stealRecoveryPending.key
                    ? eco.stealRecoveryPending.key : null);
            // Ronda 15: cada categoría limpia solo su tipo
            // (upkeep->upgrade, robo->item), sin cruzar a
            // la deuda de una compra ajena.
            eco.pendingBurnUpgrade = round2(Math.max(
              0, (eco.pendingBurnUpgrade || 0) -
                round2(amount - stealPart)));
            if (stealPart > 0)
              eco.pendingBurnItem = round2(Math.max(
                0, (eco.pendingBurnItem || 0) - stealPart));
          } else if (kind === "earnedMint") {
            const remaining = Math.max(
              0,
              (eco.earnedEntitlement || 0) - (eco.earnedMinted || 0),
            );
            eco.earnedMinted = round2(
              (eco.earnedMinted || 0) + Math.min(amount, remaining),
            );
          }
        }
        if (db.economyTxs[txHash]) {
          db.economyTxs[txHash].queueCleared = queueClearedTotal;
          if (smelteryCountedTotal > 0)
            db.economyTxs[txHash].smelteryCounted =
              smelteryCountedTotal;
        }
      }
      if (intent) {
        intent.status = "burned";
        intent.txHash = txHash;
        intent.burnedAt = now;
      }
      // Ronda 9: quema/débito real puede liquidar diferido.
      if (ledger) settleDeferredBurnDb(db, userId);
      return {
        economy: publicEconomy(ledger),
        intent: intent ? publicBurnIntent(intent) : null,
        kind: primary.kind,
        amount: primary.amount,
        events,
        ...clockFields(now),
      };
    });
  }
  throw new Error("bad_action");
}

// ------------------------------------------------------------------
// HTTP
// ------------------------------------------------------------------

function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "authorization, content-type");
  res.setHeader("access-control-allow-methods", "POST, OPTIONS");
  res.end(JSON.stringify(obj));
}

module.exports = async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, {});
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  // Rate-limit ANTES de verificar la firma (v0.206): por IP de
  // plataforma y global de instancia, para que inundar firmas
  // inválidas no queme CPU de recuperación ECDSA sin límite.
  // Global primero (v0.220): una IP nueva no crea bucket si
  // el global ya está saturado.
  if (
    rateLimited(`preauth-ip:${clientIp(req)}`, RATE_MAX_PER_IP)
  ) {
    return send(res, 429, { error: "rate_limited: demasiadas peticiones, espera un minuto" });
  }
  let body = req.body;
  if (typeof body === "string") {
    if (body.length > 65_536) return send(res, 413, { error: "body_too_large" });
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }
  if (!body || typeof body !== "object") {
    try {
      const chunks = [];
      let total = 0;
      for await (const chunk of req) {
        total += chunk.length;
        if (total > 65_536) return send(res, 413, { error: "body_too_large" });
        chunks.push(chunk);
      }
      body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    } catch {
      return send(res, 400, { error: "bad_json" });
    }
  }
  // v0.336 (bajos 124/131/141/143/146): el cuerpo que la
  // plataforma pre-parsea también respeta el tope.
  if (body && typeof body === "object") {
    let serialized = "";
    try { serialized = JSON.stringify(body); } catch { serialized = ""; }
    if (!serialized || serialized.length > 65_536 ||
        Object.keys(body).length > 64)
      return send(res, 413, { error: "body_too_large" });
  }
  // Challenge de sesión (v0.220): sin auth, el servidor emite
  // nonce+fechas para firmar. Rate-limit preauth ya aplicado.
  if (body.action === "sessionChallenge") {
    const address = lower(body.address);
    if (!/^0x[0-9a-f]{40}$/.test(address))
      return send(res, 400, { error: "bad_address" });
    // v0.593 (run-8): sin bucket por dirección sola (bloqueaba
    // el login de la víctima); IP y IP+dirección.
    if (rateLimited(`challenge-ip:${clientIp(req)}`, 20) ||
        rateLimited(`challenge-ip-addr:${clientIp(req)}:${address}`, 10))
      return send(res, 429, { error: "rate_limited: demasiados challenges, espera un minuto" });
    try {
      const challenge = issueSessionChallengeStateless(address) ||
        await mutateDb((db) => issueSessionChallengeDb(db, address));
      return send(res, 200, { ok: true, ...challenge });
    } catch (error) {
      const message = String(error.message || "server_error");
      return send(res, message.startsWith("rate_") ? 429 : 500,
        { error: message });
    }
  }
  const auth = String(req.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  let parsedSession;
  try {
    parsedSession = parseWalletToken(token, req);
  } catch (error) {
    return send(res, 401, { error: String(error.message || "unauthorized") });
  }
  const userId = parsedSession.userId;
  try {
    // Gate de SOLO LECTURA (v0.220, DoS): antes cada petición
    // reescribía el Blob entero, incluso las rate-limited.
    // Revocación y challenge se leen sin escribir; solo la
    // primera presentación de una sesión persiste su seenAt.
    // El rate-limit post-auth es en memoria por instancia
    // (wallet/IP/global), acotado; el preauth ya limita la
    // inundación antes de verificar firmas.
    // v0.593 (run-8): el bucket global se consume DESPUÉS de
    // verificar la firma; antes, firmas inválidas lo agotaban.
    if (rateLimited(`postauth-ip:${clientIp(req)}`, 180))
      return send(res, 429, { error: "rate_limited: demasiadas peticiones, espera un minuto" });
    // Comprobaciones baratas ANTES de ECDSA (v0.255):
    // revocación y challenge sobre el token parseado; la
    // firma se verifica después y solo entonces se marca
    // visto / se consume el bucket de la wallet.
    const { db: gateDb } = await docRead({ cached: true });
    if (sessionRevoked(gateDb, parsedSession))
      return send(res, 401, { error: "session_revoked" });
    const challengeState = peekSessionChallengeDb(gateDb, parsedSession);
    if (!challengeState)
      return send(res, 401, { error: "bad_session_challenge" });
    // Presupuesto pre-verificación por wallet reclamada
    // (v0.326, medio 37): firmas inválidas variando el nonce
    // tampoco queman ECDSA sin límite contra una wallet.
    // v0.593 (run-8): sin bucket por wallet reclamada (un
    // atacante bloqueaba a la víctima sin autenticarse).
    if (rateLimited(`preverify-wallet-ip:${userId}:${clientIp(req)}`, 120))
      return send(res, 429, { error: "rate_limited: demasiadas peticiones, espera un minuto" });
    let session;
    try {
      session = verifyParsedWalletToken(parsedSession);
    } catch (error) {
      return send(res, 401, { error: String(error.message || "unauthorized") });
    }
    if (rateLimited("postauth-global", 5000) ||
        rateLimited(`wallet:${userId}`, 60))
      return send(res, 429, { error: "rate_limited: demasiadas peticiones, espera un minuto" });
    if (challengeState === "ok" || challengeState === "stateless") {
      const persisted = await mutateDb((db) => {
        const state = checkSessionChallengeDb(db, session);
        if (!state)
          return { __noWrite: true, value: { ok: false } };
        return { ok: true };
      });
      if (!persisted.ok)
        return send(res, 401, { error: "bad_session_challenge" });
    }
    const result = await handleAction(userId, body, session);
    if (result && result.error) return send(res, 400, result);
    return send(res, 200, { ok: true, ...result });
  } catch (error) {
    const message = String(error.message || "server_error");
    const clientError =
      /^(bad_|wrong_|tx_|hash_|wallet_|legacy_|mint_|bank_|burn_|deferred_|one_click_|doc_conflict|rate_|sync_required|insufficient_|account_cap)/.test(message);
    return send(res, clientError ? 400 : 500, { error: message });
  }
};

// Para pruebas locales (no se usa en producción).
module.exports._test = {
  seedResetDb, RESET_EPOCH, RESET_638_GRANTS,
  RESET_IRON_GRANT, RESET_GOLD_PACKAGE, TREASURY_GATE_GOLD,
  TREASURY_GATE_IRON,
  GOLD_CONFIG, ITEM_PIECE_CODE, isValidItemPieceId,
  mintItemPiece, registerItemPiece, claimOrCancelBurnIntentDb,
  packageById,
  ethWei,
  verifyTransferTx,
  verifyContractTx,
  contractPackageIndex,
  verifyWalletToken,
  migrateLegacyDb,
  verifyLegacyProof,
  handleAction,
  utcDayKey,
  nextUtcResetMs,
  emptyDb,
  userPurchases,
  MAX_TX_AGE_MS,
  assertTxFresh,
  syncBalanceDb,
  normalizeDb,
  verifyV4Tx,
  v4PackageIndex,
  verifyV5Tx,
  v5PackageIndex,
  fetchV5Package,
  verifyV6Tx,
  v6PackageIndex,
  fetchV6Package,
  verifyV7Tx,
  v7PackageIndex,
  fetchV7Package,
  bankPackageIndex,
  bankUsdcPackageIndex,
  bankV4Active,
  bankV5Active,
  bankV6Active,
  bankV6EconomyActive,
  bankV6MinterPending,
  bankV7Active,
  bankV8Active,
  fetchSpendAllowanceOnChain,
  oneClickState,
  bankUsdcActive,
  activeBankAddress,
  activeBankDeployBlock,
  fetchBankPackage,
  verifyBankUsdcTx,
  verifyBankPackageTx,
  fetchBankState,
  flushBankOperatorMovements,
  BANK_DEPLOY_BLOCK,
  V6_PACKAGE_CREDIT_CUTOFF_MS,
  fetchLegacyGgoldBalance,
  V4_CREDIT_CUTOFF_MS,
  V5_DEPLOYED,
  publicEconomy,
  verifyOnChain,
  fetchGgoldBalance,
  mutateDb,
  rateLimited,
  unmintedEntitlement,
  LEGACY_CREDIT_CUTOFF_MS,
  START_GOLD,
  EARN_RATE_PER_HOUR,
  EARN_ALLOWANCE_MAX,
  EARN_ALLOWANCE_INITIAL,
  IRON_RATE_PER_HOUR,
  IRON_ALLOWANCE_INITIAL,
  V5_PACKAGE_CREDIT_CUTOFF_MS,
  rpc,
  waitMintReceipt,
  receiptConfirmed,
  clientIp,
  rpc,
  supabaseConfig,
  persistentRateLimited,
  sessionRevoked,
  revokeSessionDb, consumeBurnIntentCoverageDb, createBurnIntentDb,
  createBurnIntentDb,
  sanitizeBurnDescriptor,
  operatorPrivateKey,
  addressFromPrivateKey,
  signLegacyTx,
  signHash,
  selectorOf,
  goldToWei,
  mintSmelteryOnChain,
  refundSmelteryClaimDb,
  finalizeSmelteryClaimDb,
  publicSmelteryMint,
  MintError,
  handleActionInner,
  MIGRATION_CAP,
  issueSessionChallengeDb,
  issueSessionChallengeStateless,
  checkSessionChallengeDb,
  fetchMigrationOnChain,
  prepareSmelteryMint,
  bankOperatorFitCents,
  simulateBankOperatorCall,
  revertSelectorOf,
  sanitizeGoldErrorDetail,
  recordGoldError,
  mintFailureOf,
  prepareBankOperatorTx,
  broadcastSmelteryMint,
  burnDescriptorPriceRange,
  LEGACY_LOG_CUTOFF_MS,
  SMELTERY_UNVERIFIED_DAILY_CAP,
  SMELTERY_UNVERIFIED_GLOBAL_DAILY_CAP,
  GOLD_ACTIONS,
  keccak256,
  BANK_EVENT_TOPICS,
  BANK_SPEND_CATEGORY,
  bankStatus,
  parseBankLogs,
  bankCreditSmelteryCalldata,
  bankCreditEarnedCalldata,
  bankDebitConsumptionCalldata,
  syncTradeInventoryDb,
  registerEntityIdsDb, MISSION_ID_CODE, ROOM_ID_CODE,
  ORC_ID_CODE, isValidEntityId,
  TRADEABLE_ITEMS,
  TRADE_ITEM_META,
  burnKindForDescriptor,
  allocateOperatorNonce,
  abandonOperatorNonce,
  tradeSyncProgress,
  tradeSyncLifetimeValueCap,
  reservedStartCredit,
  recordGoldMovement,
  reduceGoldMovements,
  publicGoldMovements,
  pruneGoldDb,
  consumeBurnIntentCoverageDb,
  pruneZeroProgressLedgers,
  ledgerHasProgress,
  hasVerifiedProgress,
  pruneSmelteryClaimsDb,
  inventoryConsumeDb,
  inventoryReleaseDb,
  finalizeEarnedFlightDb,
  finalizeConsumptionFlightDb,
  claimPendingBurnFlightDb,
  persistPendingBurnFlightDb,
  clearPendingBurnFlightDb,
  finalizePendingBurnFlightDb,
  // Ronda 13.
  deductConsumptionQueue,
  stealQueueEntries,
  // Ronda 14.
  consumptionQueueTotals,
  consumptionFlightTotals,
  intentCoverageClearableTotal,
  shopGrowthExactTotal,
  bankBytes32Word,
  fetchSpendAllowance,
  fetchSpendAllowanceOnChain,
  reservedBurnCoverage,
  reservedBurnOnChain,
  subjectIdForDescriptor,
  appendPurchaseLedger,
  publicPurchaseLedger,
  claimedPaidProofDb,
  oneClickAuth,
  // Ronda 9.
  deferredRemainingOf,
  deferredBurnOutstandingDb,
  settleDeferredBurnDb,
  claimOperatorBurnLeaseDb,
  persistOperatorBurnTxDb,
  clearStrandedOperatorBurnTxDb,
  readSharedLegacyBinding,
  legacyProofDecision,
  // Ronda 11.
  deriveFundicionFromSave,
  trunc2,
  // Ronda 10.
  refreshMigrationOnChainDb,
  stealDebitedForKey,
  recordStealDebitForKey,
  deferredDebitCandidateDb,
  claimDeferredDebitFlightDb,
  persistDeferredDebitTxDb,
  finalizeDeferredDebitDb,
  // Ronda 12.
  deferredUnpaidOf,
  deferredRefOf,
  clearDeferredDebitFlightDb,
  broadcastDeferredDebitFlight,
  debitDeferredPreClaim,
  validSyncId,
  findSyncReceiptDb,
  storeSyncReceiptDb,
  pruneSyncReceiptsDb,
  SYNC_RECEIPT_TTL_MS,
  SYNC_RECEIPT_MAX_PER_WALLET,
  // Ronda 12 (residuales inventario).
  validClientConsumeId,
  validClientSyncId,
  findReceiptDb,
  storeReceiptDb,
  pruneReceiptsDb,
  pruneTradeConsumeLog,
  isOpenEquipConsume,
  INVENTORY_CONSUME_RECEIPT_TTL_MS,
  INVENTORY_CONSUME_RECEIPT_MAX_PER_WALLET,
  INVENTORY_SYNC_RECEIPT_TTL_MS,
  INVENTORY_SYNC_RECEIPT_MAX_PER_WALLET,
  TRADE_CONSUME_LOG_MAX_CLOSED,
  // Ronda 16.
  accruedConsumptionDb,
  // v0.653 mantenimiento diario.
  dailyUpkeepDerived,
  upkeepDailyLinesFromSave,
  isLegacyUpkeepSave,
  consumptionQueueShortfall,
  intentBankRequiredDb,
  assertIntentBankCoverageDb,
  // Ronda 17.
  persistAccruedConsumptionDb,
  obligationReserveDb,
  debtBackingShortfallDb,
  refreshSellDebtBlockDb,
  freshIntentCoverageGate,
  // Ronda 18.
  observeSaveDb,
  sellableCreditExcessDb,
  consumptionCandidateDb,
  ruinedUpkeepCells,
  peekSessionChallengeDb,
  checkSessionChallengeDb,
  statelessChallengeNonce,
  // Ronda 19.
  finalizeOperatorBurnDb,
  // Ronda 19b.
  saveEscrowOwedDb,
  repairPhantomEscrowDb,
  // Ronda 21.
  bodyAmount,
  bodyInt,
  assertFiniteNumbers,
  BODY_AMOUNT_MAX,
  cleanItemCounts,
  storeReceiptDb,
};
