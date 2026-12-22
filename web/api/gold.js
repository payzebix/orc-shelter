// Ghorzun — backend del Banco de oro por ETH de Base Sepolia
// (función serverless de Vercel, v0.210).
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
//   blob_conflict y el cliente reintenta; un hash acreditado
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


const BLOB_PATHNAME = "ghorzun/gold-purchases.json";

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
  v6MigrationWallet: "0x898116872cC7A0C093Bfaec82d9ddD3F0dE65A0a",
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
  bankDepositPausedUntilV6: false,
  bankWithdrawPausedUntilV6: false,
  withdrawFeeBps: 3000,
  withdrawPlayerPct: 70,
  packages: [
    { id: "oro_20", gold: 20, eth: 0.1, bonusPct: 0 },
    { id: "oro_110", gold: 110, eth: 0.5, bonusPct: 10 },
    { id: "oro_240", gold: 240, eth: 1.0, bonusPct: 20 },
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
// Saldo inicial de una wallet nueva: el oro de partida del
// juego (START.oro) + compras verificadas. Nunca el declarado.
const START_GOLD = 10;
// Allowance de oro ganado (v0.206, anti-alt): prorrateado por
// tiempo, sin suelo por llamada, acorde al ingreso real de
// oro (misiones/objetivos/jefes: ~1,25/h sostenido). Lo no
// acreditado queda pendiente, no se pierde; repetir sync no
// acredita más. Tope global de ganado acreditado/día igual
// al mint ganado global del V6 (500/día).
const EARN_RATE_PER_HOUR = 1.25;
const EARN_ALLOWANCE_MAX = 30;
const EARN_ALLOWANCE_INITIAL = 8;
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

/** Id de paquete de la V6 activa: "v6:<índice>" (precio
 *  flotante con descuento, token nuevo, v0.208). */
function v6PackageIndex(id) {
  const match = /^v6:(\d{1,3})$/.exec(String(id || ""));
  if (!match) return null;
  const index = Number(match[1]);
  return index <= 255 ? index : null;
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
function rateLimited(key, max, nowMs = Date.now()) {
  const bucket = (rateBuckets.get(key) || []).filter(
    (at) => nowMs - at < RATE_WINDOW_MS,
  );
  if (bucket.length >= max) {
    rateBuckets.set(key, bucket);
    return true;
  }
  bucket.push(nowMs);
  rateBuckets.set(key, bucket);
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets) {
      if (!v.length || nowMs - v[v.length - 1] >= RATE_WINDOW_MS)
        rateBuckets.delete(k);
    }
  }
  return false;
}
function clientIp(req) {
  // Cabeceras que pone la plataforma (Vercel sobrescribe
  // x-forwarded-for y añade x-vercel-forwarded-for/x-real-ip):
  // se prefieren a la primera entrada de x-forwarded-for, que
  // un cliente podría intentar falsificar si llegara directo.
  const headers = (req && req.headers) || {};
  const platform = String(
    headers["x-vercel-forwarded-for"] || headers["x-real-ip"] || "",
  ).split(",")[0].trim();
  if (platform) return platform;
  const forwarded = String(headers["x-forwarded-for"] || "")
    .split(",").map((x) => x.trim()).filter(Boolean);
  if (forwarded.length) return forwarded[forwarded.length - 1];
  return String((req && req.socket && req.socket.remoteAddress) || "unknown");
}

/** Rate-limit persistente (v0.206): contadores por minuto en
 *  la propia DB (Blob con concurrencia optimista), así no se
 *  evade cambiando de instancia serverless. Se aplica tras
 *  autenticar; antes de verificar la firma manda el límite
 *  por IP/global en memoria de la instancia. */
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

function sessionNonceHash(nonce) {
  return crypto.createHash("sha256").update(String(nonce)).digest("hex");
}

/** ¿Sesión revocada o anterior a la época de revocación de
 *  la wallet? (v0.206: desconectar revoca el nonce; una
 *  revocación total sube la época y mata sesiones viejas.) */
function sessionRevoked(db, session) {
  const revoked =
    db.sessionRevocations && typeof db.sessionRevocations === "object"
      ? db.sessionRevocations : {};
  if (revoked[sessionNonceHash(session.nonce)]) return true;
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
  db.sessionRevocations[sessionNonceHash(session.nonce)] = session.expiresAt;
  for (const [k, exp] of Object.entries(db.sessionRevocations)) {
    if (Number(exp) <= nowMs) delete db.sessionRevocations[k];
  }
  if (all) {
    db.sessionEpochs =
      db.sessionEpochs && typeof db.sessionEpochs === "object"
        ? db.sessionEpochs : {};
    db.sessionEpochs[session.userId] = nowMs;
  }
  return { revoked: true, all: all === true };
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
const SESSION_DOMAINS = new Set([
  "orc-shelter.vercel.app", "localhost", "127.0.0.1",
  ...String(process.env.SESSION_DOMAINS || "")
    .split(",").map((x) => x.trim().toLowerCase()).filter(Boolean),
]);

function requestHost(req) {
  const headers = (req && req.headers) || {};
  for (const value of [headers.origin, headers.referer]) {
    if (!value) continue;
    try {
      return new URL(String(value)).hostname.toLowerCase();
    } catch {
      // Cabecera ilegible: no prueba dominio.
    }
  }
  return "";
}

/** Verifica el token de sesión v2 firmado por la wallet
 *  (v0.206): dominio + nonce + caducidad corta (24 h). Las
 *  sesiones v1 de 7 días ya no valen: hay que volver a firmar.
 *  El dominio firmado debe ser el del juego o coincidir con
 *  el Origin/Referer de la petición (Space/desarrollo), así
 *  una firma pedida en otro sitio no sirve aquí. Devuelve
 *  { userId, domain, nonce, issuedAt, expiresAt }. */
function verifyWalletToken(token, req) {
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
  const host = requestHost(req);
  if (!SESSION_DOMAINS.has(domain) && domain !== host)
    throw new Error("bad_domain");
  const now = Date.now();
  if (issuedAt > now + 5 * 60_000) throw new Error("bad_token");
  if (expiresAt <= now) throw new Error("expired");
  if (expiresAt - issuedAt > SESSION_MAX_TTL_MS + 60_000)
    throw new Error("bad_token");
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
  if (!recovered || recovered.toLowerCase() !== address)
    throw new Error("bad_signature");
  return { userId: address, domain, nonce, issuedAt, expiresAt };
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

async function verifyLegacyProof(legacyUserId, proof) {
  if (!legacyUserId || !proof || typeof proof !== "string") return false;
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
      if (!legacyJwksCache.keys ||
          Date.now() - legacyJwksCache.at > 60 * 60_000) {
        const res = await fetch(
          `https://auth.privy.io/api/v1/apps/${LEGACY_APP_ID}/jwks.json`,
        );
        if (!res.ok) return false;
        const data = await res.json().catch(() => null);
        legacyJwksCache = { keys: (data && data.keys) || [], at: Date.now() };
      }
      const jwk =
        legacyJwksCache.keys.find((k) => k.kid === header.kid) ||
        legacyJwksCache.keys[0];
      if (!jwk) return false;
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

/** Comprueba una compra V6 (v0.208, token nuevo): mismo
 *  evento PackagePurchased exacto que el V5, destino = la
 *  economía V6 activa. La V6 abandonada no acredita nada. */
function verifyV6Tx({ tx, receipt, pkg, buyerAddress }) {
  return verifyV5Tx({
    tx, receipt, pkg, buyerAddress,
    contractAddress: GOLD_CONFIG.economyAddressV6,
    label: "V6",
  });
}

/** JSON-RPC contra Base Sepolia (v0.206): fallback entre
 *  tres RPC públicos con timeout por intento; un RPC caído o
 *  lento ya no tumba la verificación. Lanza solo si todos
 *  fallan. deps.rpcFetch permite probar el fallback. */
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
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || data.error)
      throw new Error(
        `rpc_${method}: ${(data && data.error && data.error.message) || res.status}`,
      );
    return data.result;
  } finally {
    clearTimeout(timer);
  }
}

async function rpc(method, params, deps = {}) {
  const urls = Array.isArray(deps.rpcUrls) && deps.rpcUrls.length
    ? deps.rpcUrls
    : GOLD_CONFIG.rpcUrls;
  let lastError = null;
  for (const url of urls) {
    try {
      const result = deps.rpcFetch
        ? await deps.rpcFetch(url, method, params)
        : await rpcOnce(url, method, params, deps.rpcTimeoutMs ?? 8000);
      if (method === "eth_chainId" &&
          parseInt(String(result), 16) !== GOLD_CONFIG.chainId) {
        throw new Error(`wrong_chain: RPC en cadena ${result}`);
      }
      return result;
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

/** Lee un paquete de la V6 activa (oro en wei, descuento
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
  const isV6 = pkg.v6 === true || /^v6:/.test(String(pkg.id || ""));
  const isV5 = pkg.v5 === true || /^v5:/.test(String(pkg.id || ""));
  const isV4 = pkg.v4 === true || /^v4:/.test(String(pkg.id || ""));
  const isChainPkg = /^contract:/.test(String(pkg.id || ""));
  let from;
  let paidEth = pkg.eth;
  let goldTotal = pkg.gold;
  let legacyRoute = false;
  let v4LegacyRoute = false;
  let v5Route = false;
  if (isV6) {
    if (dest !== lower(GOLD_CONFIG.economyAddressV6))
      throw new Error(
        "wrong_destination: un paquete v6 solo acredita con buyPackage al contrato V6 activo",
      );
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
      "wrong_destination: el destino no es el contrato V6 ni una ruta anterior válida",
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
      "legacy_route_closed: las compras V3/directas a precio fijo ya no acreditan; compra el paquete por el contrato V6",
    );
  // v0.184: el V4 es legacy; solo se honran compras con
  // bloque anterior a la activación del V5.
  if (v4LegacyRoute && blockTs > V4_CREDIT_CUTOFF_MS)
    throw new Error(
      "legacy_route_closed: el contrato V4 ya no acredita compras nuevas; compra el paquete por el contrato V6",
    );
  // v0.206/v0.208: compras V5 nuevas cerradas (arbitraje
  // descuento->venta y token legacy pausado); solo se honran
  // bloques anteriores al corte. Depositar va por la V6.
  if (v5Route && blockTs > V5_PACKAGE_CREDIT_CUTOFF_MS)
    throw new Error(
      "legacy_route_closed: el contrato anterior ya no acredita compras nuevas; deposita por el V6 del token nuevo",
    );
  assertTxFresh(blockTs, nowMs);
  return { from, paidEth, goldTotal, blockTimestamp: blockTs };
}

/** GGOLD real en la wallet (balanceOf por RPC) para la
 *  invariante de fuente única (C3): el saldo es el GGOLD
 *  del token nuevo (v0.208). Null si el RPC falla: la
 *  sincronización sigue sin recorte, nunca inventa saldo. */
async function fetchGgoldBalance(address, tokenAddress, deps = {}) {
  try {
    const arg = lower(address).replace(/^0x/, "").padStart(64, "0");
    const hex = await rpc("eth_call", [
      { to: tokenAddress || GOLD_CONFIG.tokenAddressV6, data: "0x70a08231" + arg },
      "latest",
    ], deps);
    return Number(BigInt(hex || "0x0")) / 1e18;
  } catch {
    return null;
  }
}

/** GGOLD del token anterior (legacy pausado v0.208) en la
 *  wallet: solo para la conversión única a derecho de
 *  migración 1:1 sobre el token nuevo, sin doble derecho. */
async function fetchLegacyGgoldBalance(address, deps = {}) {
  return fetchGgoldBalance(address, GOLD_CONFIG.tokenAddressV5, deps);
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
  constructor(message, { txHash = null, sent = false, amount = null } = {}) {
    super(message);
    this.txHash = txHash;
    this.sent = sent;
    this.amount = amount;
  }
}

/** Lee un uint256 de un eth_call a la economía V6. */
async function economyUint(data, deps) {
  const hex = await rpc("eth_call", [
    { to: GOLD_CONFIG.economyAddressV6, data }, "latest",
  ], deps);
  return BigInt(hex || "0x0");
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
async function mintSmelteryOnChain({ player, amount, dailyCap }, deps = {}) {
  const priv = operatorPrivateKey(deps);
  if (!priv)
    throw new MintError(
      `mint_not_configured: falta la variable de entorno ${OPERATOR_KEY_ENV} en el servidor; el oro sigue acumulado sin acreditar`,
    );
  const operator = addressFromPrivateKey(priv);
  const expectedOperator = lower(
    deps.operatorAddress || GOLD_CONFIG.v6OperatorWallet,
  );
  if (!operator || lower(operator) !== expectedOperator)
    throw new MintError(
      "mint_operator_mismatch: la clave configurada no es la del operator de la economía V6; el oro sigue acumulado sin acreditar",
    );
  const chainHex = await rpc("eth_chainId", [], deps).catch((e) => {
    throw new MintError(`mint_rpc: ${e.message}`);
  });
  if (parseInt(chainHex, 16) !== GOLD_CONFIG.chainId)
    throw new MintError(`mint_rpc: RPC en cadena ${chainHex}`);
  const capGold = Math.min(12, Math.max(0, dailyCap || 0));
  let mintable = round2(Math.min(amount, capGold));
  try {
    const latest = await rpc(
      "eth_getBlockByNumber", ["latest", false], deps,
    );
    const blockTs = latest && latest.timestamp
      ? parseInt(latest.timestamp, 16) : Math.floor(Date.now() / 1000);
    const day = Math.floor(blockTs / 86400);
    const [mintedTodayWei, mintedGlobalWei] = await Promise.all([
      economyUint(
        selectorOf("smelteryMintedOn(address,uint256)") +
          lower(player).replace(/^0x/, "").padStart(64, "0") + wordHex(day),
        deps,
      ),
      economyUint(
        selectorOf("smelteryMintedGlobalOn(uint256)") + wordHex(day),
        deps,
      ),
    ]);
    const mintedToday = Number(mintedTodayWei) / 1e18;
    const mintedGlobal = Number(mintedGlobalWei) / 1e18;
    mintable = round2(Math.max(0, Math.min(
      mintable,
      capGold - mintedToday,
      SMELTERY_GLOBAL_DAILY_CAP - mintedGlobal,
    )));
  } catch (error) {
    if (error instanceof MintError) throw error;
    throw new MintError(`mint_rpc: ${error.message}`);
  }
  if (!(mintable > 0))
    throw new MintError(
      "mint_cap_reached: el tope diario de mint de la Fundición ya está cubierto hoy en cadena; el oro sigue reclamable mañana",
    );
  const data = selectorOf("mintSmeltery(address,uint256,uint256)") +
    lower(player).replace(/^0x/, "").padStart(64, "0") +
    wordHex(goldToWei(mintable)) +
    wordHex(goldToWei(capGold));
  let txHash;
  try {
    const [nonceHex, gasPriceHex, gasHex] = await Promise.all([
      rpc("eth_getTransactionCount", [operator, "pending"], deps),
      rpc("eth_gasPrice", [], deps),
      rpc("eth_estimateGas", [{
        from: operator, to: GOLD_CONFIG.economyAddressV6, data,
      }], deps),
    ]);
    const gasLimit = (BigInt(gasHex) * 120n) / 100n + 5000n;
    const gasPrice = (BigInt(gasPriceHex) * 150n) / 100n + 1n;
    const raw = signLegacyTx(priv, {
      nonce: BigInt(nonceHex),
      gasPrice,
      gasLimit,
      to: GOLD_CONFIG.economyAddressV6,
      value: 0n,
      data,
      chainId: GOLD_CONFIG.chainId,
    });
    txHash = await rpc("eth_sendRawTransaction", [raw], deps);
    if (!isHash(txHash))
      throw new MintError("mint_rpc: el RPC no devolvió hash de transacción");
  } catch (error) {
    if (error instanceof MintError) throw error;
    // Estimación/envío rechazado antes de minar: no se minteó.
    throw new MintError(`mint_failed: ${error.message}`);
  }
  let receipt;
  try {
    receipt = await waitMintReceipt(txHash, deps);
  } catch (error) {
    if (error instanceof MintError && error.amount === null)
      error.amount = mintable;
    throw error;
  }
  verifySmelteryMintReceipt(receipt, player, mintable);
  return {
    amount: mintable,
    txHash: lower(txHash),
    blockNumber: parseInt(String(receipt.blockNumber || "0x0"), 16),
  };
}

/** Espera el recibo con confirmaciones seguras. Revertida =
 *  MintError sent=false (se devuelve la reserva); sin recibo
 *  tras el plazo = sent=true con hash (reserva mantenida, el
 *  reintento con el mismo claimId finaliza). */
async function waitMintReceipt(txHash, deps = {}) {
  const deadline = Date.now() + (deps.mintTimeoutMs ?? 45_000);
  const pollMs = deps.mintPollMs ?? 1_500;
  for (;;) {
    let receipt = null;
    try {
      receipt = await rpc("eth_getTransactionReceipt", [txHash], deps);
    } catch {
      receipt = null;
    }
    if (receipt) {
      if (receipt.status !== "0x1")
        throw new MintError(
          "mint_reverted: la transacción de mint falló en cadena; el oro sigue reclamable",
          { txHash: lower(txHash), sent: false },
        );
      if (await receiptConfirmed(receipt, deps)) return receipt;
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

/** El recibo debe traer SmelteryGoldMinted de la V6 activa
 *  para este jugador por el importe exacto. */
function verifySmelteryMintReceipt(receipt, player, amount) {
  const topicAddress = (topic) => "0x" + lower(topic).slice(-40);
  for (const log of receipt.logs || []) {
    if (!log || !Array.isArray(log.topics)) continue;
    if (lower(log.address) !== lower(GOLD_CONFIG.economyAddressV6)) continue;
    if (lower(log.topics[0]) !== SMELTERY_MINTED_TOPIC) continue;
    if (topicAddress(log.topics[1]) !== lower(player)) continue;
    const words = String(log.data || "0x").replace(/^0x/, "");
    const minted = Number(BigInt("0x" + (words.slice(0, 64) || "0"))) / 1e18;
    if (Math.abs(minted - amount) < 0.001) return true;
  }
  throw new MintError(
    "mint_wrong_event: el recibo no muestra el mint de Fundición esperado",
    { txHash: lower(receipt.transactionHash || ""), sent: true },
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
 *  topes del día y cola vuelven a como estaban. */
function refundSmelteryClaimDb(db, claim) {
  const ledger = db.balances[claim.userId];
  if (ledger) {
    const eco = ensureEconomy(ledger);
    eco.smelteryMintInFlight = round2(Math.max(
      0, (eco.smelteryMintInFlight || 0) - (claim.total || 0),
    ));
    eco.pendingSmelteryMint = round2(
      (eco.pendingSmelteryMint || 0) + (claim.queuedAmount || 0),
    );
    if ((claim.newAmount || 0) > 0) {
      eco.fundicionAllowance = round2(Math.min(
        FUNDICION_DAILY_CAP[5],
        (eco.fundicionAllowance || 0) + claim.newAmount,
      ));
      if (eco.smelteryAcceptedByDay &&
          typeof eco.smelteryAcceptedByDay[claim.dayKey] === "number")
        eco.smelteryAcceptedByDay[claim.dayKey] = round2(Math.max(
          0, eco.smelteryAcceptedByDay[claim.dayKey] - claim.newAmount,
        ));
      if (db.globalCaps && db.globalCaps.smelteryByDay &&
          typeof db.globalCaps.smelteryByDay[claim.dayKey] === "number")
        db.globalCaps.smelteryByDay[claim.dayKey] = round2(Math.max(
          0, db.globalCaps.smelteryByDay[claim.dayKey] - claim.newAmount,
        ));
    }
  }
  claim.status = "failed";
  claim.failedAt = Date.now();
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
    eco.smelteryMintedOnChain = round2(
      (eco.smelteryMintedOnChain || 0) + mintedAmount,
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
// Vercel Blob (privado) por REST, como api/referrals.js
// ------------------------------------------------------------------

function blobAuth() {
  const token =
    process.env.BLOB_READ_WRITE_TOKEN || process.env.VERCEL_OIDC_TOKEN || "";
  let storeId = (process.env.BLOB_STORE_ID || "").replace(/^store_/, "");
  if (!storeId && token) storeId = token.split("_")[3] || "";
  return { token, storeId };
}

function emptyDb() {
  return {
    version: 2, purchases: {}, balances: {}, intents: {},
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
    } else {
      db.balances[userId] = legacyLedger;
    }
    delete db.balances[legacyUserId];
  }
  for (const purchase of legacyPurchases) purchase.userId = userId;
  for (const key of Object.keys(db.intents)) {
    if (key.startsWith(legacyUserId + ":")) {
      db.intents[userId + key.slice(legacyUserId.length)] = db.intents[key];
      delete db.intents[key];
    }
  }
  db.migrated[legacyUserId] = userId;
  return true;
}

function normalizeDb(db) {
  if (!db || typeof db !== "object") return emptyDb();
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
    // Oro inicial no redimible que queda (v0.206, anti-alt);
    // libros antiguos sin el campo quedan grandfathered a 0.
    startCredit: eco.startCredit || 0,
    burnGate:
      (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0) > 0.01,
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
  return {
    migration,
    earned,
    smeltery,
    total: migration + earned + smeltery,
  };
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
  const pendingEarned = Math.max(0, Number(body.pendingEarned) || 0);
  const pendingSpent = Math.max(0, Number(body.pendingSpent) || 0);
  const snapshot = body.snapshot && typeof body.snapshot === "object" ? body.snapshot : {};
  let ledger = db.balances[userId];
  let initial = false;
  if (!ledger) {
    initial = true;
    let unapplied = 0;
    let unappliedV4 = 0;
    let unappliedV5 = 0;
    let unappliedV6 = 0;
    for (const p of Object.values(db.purchases)) {
      if (p && p.userId === userId && !p.applied) {
        unapplied += Number(p.gold) || 0;
        if (/^v4:/.test(String(p.packageId || "")))
          unappliedV4 += Number(p.gold) || 0;
        if (/^v5:/.test(String(p.packageId || "")))
          unappliedV5 += Number(p.gold) || 0;
        if (/^v6:/.test(String(p.packageId || "")))
          unappliedV6 += Number(p.gold) || 0;
        p.applied = true;
      }
    }
    ledger = {
      balance: round2(START_GOLD + unapplied),
      initialAt: nowMs,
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
        // v0.206 anti-alt: el oro inicial es solo de juego,
        // no redimible ni minteable; gastarlo consume primero
        // este crédito y no crea obligación de quema.
        startCredit: START_GOLD,
      },
    };
    db.balances[userId] = ledger;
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
  // Oro ganado con allowance acumulativo (sin suelo por llamada).
  const earnDayKey = utcDayKey(nowMs);
  db.globalCaps = db.globalCaps && typeof db.globalCaps === "object"
    ? db.globalCaps : {};
  db.globalCaps.earnedByDay =
    db.globalCaps.earnedByDay && typeof db.globalCaps.earnedByDay === "object"
      ? db.globalCaps.earnedByDay : {};
  const earnedGlobalToday = db.globalCaps.earnedByDay[earnDayKey] || 0;
  const creditedEarned = round2(Math.min(
    pendingEarned,
    Math.max(0, ledger.earnAllowance || 0),
    Math.max(0, EARN_GLOBAL_DAILY_CAP - earnedGlobalToday),
  ));
  if (creditedEarned > 0) {
    db.globalCaps.earnedByDay[earnDayKey] = round2(
      earnedGlobalToday + creditedEarned,
    );
    for (const k of Object.keys(db.globalCaps.earnedByDay)) {
      if (k < earnDayKey) delete db.globalCaps.earnedByDay[k];
    }
  }
  ledger.earnAllowance = round2((ledger.earnAllowance || 0) - creditedEarned);
  ledger.balance = round2(ledger.balance + creditedEarned);
  ledger.totalEarned = round2((ledger.totalEarned || 0) + creditedEarned);
  eco.earnedEntitlement = round2((eco.earnedEntitlement || 0) + creditedEarned);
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
  const reportedSmeltery = Math.max(0, Number(body.pendingSmelteryMint) || 0);
  const fund = snapshot.fundicion && typeof snapshot.fundicion === "object"
    ? snapshot.fundicion
    : null;
  const fundLevel = fund ? Math.floor(Number(fund.level) || 0) : 0;
  const fundPlayerLevel = fund ? Math.floor(Number(fund.playerLevel) || 0) : 0;
  const fundQualified = fund ? Math.floor(Number(fund.qualifiedOrcs) || 0) : 0;
  const fundWorkers = fund && Number.isFinite(Number(fund.workers))
    ? Math.floor(Number(fund.workers))
    : fundQualified;
  const fundPopulation = fund && Number.isFinite(Number(fund.population))
    ? Math.floor(Number(fund.population)) : null;
  const fundRooms = fund && Number.isFinite(Number(fund.roomsBuilt))
    ? Math.floor(Number(fund.roomsBuilt)) : null;
  const fundValid = Boolean(
    fund &&
    fundLevel >= 1 && fundLevel <= 5 &&
    fundPlayerLevel >= FUNDICION_PLAYER_LEVEL &&
    fundQualified >= 1 && fundQualified <= fundWorkers &&
    fundWorkers >= 1 && fundWorkers <= 4 &&
    (fundPopulation === null ||
      (fundPopulation >= fundWorkers && fundPopulation <= 64)) &&
    (fundRooms === null || (fundRooms >= 1 && fundRooms <= 21)),
  );
  const dayKey = utcDayKey(nowMs);
  eco.smelteryAcceptedByDay =
    eco.smelteryAcceptedByDay &&
    typeof eco.smelteryAcceptedByDay === "object"
      ? eco.smelteryAcceptedByDay
      : {};
  const acceptedToday = eco.smelteryAcceptedByDay[dayKey] || 0;
  const dailyCap = fundValid ? (FUNDICION_DAILY_CAP[fundLevel] || 3) : 0;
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
    if (prevFund && Number.isFinite(prevFund.at)) {
      const elapsedHours = Math.min(
        4, Math.max(0, (nowMs - prevFund.at) / 3_600_000),
      );
      const rate = Math.min(
        fundRatePerHour(prevFund.level || fundLevel, prevFund.workers || fundWorkers),
        fundRatePerHour(fundLevel, fundWorkers),
      );
      eco.fundicionAllowance = round2(Math.min(
        FUNDICION_DAILY_CAP[5],
        eco.fundicionAllowance + rate * elapsedHours,
      ));
    }
    eco.fundicionSnapshot = {
      at: nowMs, level: fundLevel, playerLevel: fundPlayerLevel,
      qualifiedOrcs: fundQualified, workers: fundWorkers,
      population: fundPopulation, roomsBuilt: fundRooms,
    };
  }
  db.globalCaps.smelteryByDay =
    db.globalCaps.smelteryByDay &&
    typeof db.globalCaps.smelteryByDay === "object"
      ? db.globalCaps.smelteryByDay : {};
  const smelteryGlobalToday = db.globalCaps.smelteryByDay[dayKey] || 0;
  // Claim de Fundición (v0.209, orden del usuario): el oro
  // producido se acumula en la partida y solo se acepta/mintea
  // al reclamar explícitamente desde 1 oro. Sin claim, o con
  // menos de 1 reportado, o si los topes/allowance no cubren
  // 1 entero, no se acepta nada: sigue acumulándose. Cada
  // reclamo aceptado es >= 1 y pasa los topes de siempre
  // (diario por nivel, allowance de tiempo, global 240/día).
  const smelteryClaim = body.smelteryClaim === true;
  const claimCandidate = round2(Math.max(0, Math.min(
    reportedSmeltery,
    Math.max(0, dailyCap - acceptedToday),
    Math.max(0, eco.fundicionAllowance || 0),
    Math.max(0, SMELTERY_GLOBAL_DAILY_CAP - smelteryGlobalToday),
  )));
  const acceptedSmelteryMint =
    smelteryClaim && reportedSmeltery >= 1 && claimCandidate >= 1
      ? claimCandidate : 0;
  if (acceptedSmelteryMint > 0) {
    eco.fundicionAllowance = round2(
      Math.max(0, (eco.fundicionAllowance || 0) - acceptedSmelteryMint),
    );
    eco.smelteryAcceptedByDay[dayKey] = round2(
      acceptedToday + acceptedSmelteryMint,
    );
    db.globalCaps.smelteryByDay[dayKey] = round2(
      smelteryGlobalToday + acceptedSmelteryMint,
    );
    for (const k of Object.keys(db.globalCaps.smelteryByDay)) {
      if (k < dayKey) delete db.globalCaps.smelteryByDay[k];
    }
    // Modo reserva (v0.210): el claim real mintea en cadena en
    // la misma petición; allowance y topes se consumen aquí,
    // pero el saldo y la cola solo se acreditan al confirmar
    // el mint (finalizeSmelteryClaimDb). Si el mint falla, la
    // reserva se devuelve entera. Sin reserva (pruebas y
    // compatibilidad) entra en saldo + cola como hasta v0.209.
    if (!opts.smelteryReserve) {
      eco.pendingSmelteryMint = round2(
        (eco.pendingSmelteryMint || 0) + acceptedSmelteryMint,
      );
      ledger.balance = round2(ledger.balance + acceptedSmelteryMint);
    }
  }
  // Gastado y quema reportada (capada a lo gastado: reportar
  // quema sin gasto no crea obligación ni netea derecho).
  const appliedSpent = round2(
    Math.min(pendingSpent, Math.max(0, ledger.balance)),
  );
  ledger.balance = round2(ledger.balance - appliedSpent);
  ledger.totalSpent = round2((ledger.totalSpent || 0) + appliedSpent);
  // El oro inicial no redimible se gasta primero (v0.206):
  // esa parte no crea obligación de quema ni derecho.
  const startConsumed = round2(Math.min(
    Math.max(0, eco.startCredit || 0), appliedSpent,
  ));
  if (startConsumed > 0)
    eco.startCredit = round2((eco.startCredit || 0) - startConsumed);
  const burnableSpent = Math.max(0, appliedSpent - startConsumed);
  let reportedBurnItem = Math.max(0, Number(body.pendingBurnItem) || 0);
  let reportedBurnUpgrade = Math.max(
    0, Number(body.pendingBurnUpgrade) || 0,
  );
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
  // Derecho de migración 1:1 una sola vez, capado (C4). Se
  // calcula para que la invariante cuadre: saldo + quema
  // pendiente - GGOLD (o compras V4 si no se leyó) - demás
  // derechos sin mintear.
  const pendingBurnTotal =
    (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0);
  if (typeof eco.migrationEntitlement !== "number") {
    const unminted = unmintedEntitlement(eco);
    // GGOLD en wallet: V5 activo + legacy V4 aún sin convertir
    // (su oro entra como derecho, no como saldo token V5).
    const ggoldProxy = ggoldBalance !== null
      ? ggoldBalance + (legacyGgoldBalance || 0)
      : (eco.v6PurchasedGold || 0) + (eco.v5PurchasedGold || 0) +
        (eco.v4PurchasedGold || 0);
    eco.migrationEntitlement = round2(Math.min(
      MIGRATION_CAP,
      Math.max(
        0,
        ledger.balance + pendingBurnTotal - ggoldProxy -
          unminted.earned - unminted.smeltery -
          Math.max(0, eco.startCredit || 0),
      ),
    ));
    eco.migrationRegisteredAt = nowMs;
    eco.reconciledV183 = true;
  } else if (!eco.reconciledV183 && ggoldBalance !== null) {
    // Reconciliación única v0.183: el derecho registrado antes
    // no contaba la quema pendiente ni el GGOLD real; se ajusta
    // una vez (capado) para que saldo = reclamo sin bajar el
    // saldo legítimo ni crear derecho por encima del cap.
    const unminted = unmintedEntitlement(eco);
    const neededMigrationUnminted =
      ledger.balance + pendingBurnTotal - ggoldBalance -
      unminted.earned - unminted.smeltery -
      Math.max(0, eco.startCredit || 0);
    eco.migrationEntitlement = round2(Math.min(
      MIGRATION_CAP,
      Math.max(
        eco.migrationMinted || 0,
        (eco.migrationMinted || 0) + Math.max(0, neededMigrationUnminted),
      ),
    ));
    eco.reconciledV183 = true;
  }
  // Conversión única v0.184 (V4 legacy -> V5): el GGOLD V4 en
  // wallet ya no es el saldo del juego; se convierte a derecho
  // de migración 1:1 UNA sola vez, acotado a lo que falta para
  // cuadrar saldo + quema pendiente - GGOLD V5 - demás
  // derechos, y nunca por encima del GGOLD V4 real ni del cap.
  // Así honrar el V4 no crea doble derecho: si el jugador ya
  // gastó/vendió ese oro, lo que falta es menor y se convierte
  // solo eso.
  if (!eco.reconciledV184 && ggoldBalance !== null &&
      legacyGgoldBalance !== null) {
    const unminted = unmintedEntitlement(eco);
    const needed =
      ledger.balance + pendingBurnTotal - ggoldBalance - unminted.total -
      Math.max(0, eco.startCredit || 0);
    const convert = round2(Math.min(
      Math.max(0, needed),
      legacyGgoldBalance,
    ));
    if (convert > 0) {
      eco.migrationEntitlement = round2(Math.min(
        MIGRATION_CAP,
        (typeof eco.migrationEntitlement === "number"
          ? eco.migrationEntitlement
          : 0) + convert,
      ));
      eco.legacyConvertedGold = round2(
        (eco.legacyConvertedGold || 0) + convert,
      );
    }
    eco.reconciledV184 = true;
  }
  // Conversión única v0.208 (token viejo -> token nuevo):
  // el GGOLD anterior ya no es el saldo del juego; se
  // convierte a derecho de migración 1:1 UNA sola vez,
  // acotado a lo que falta para cuadrar saldo + quema
  // pendiente - GGOLD nuevo - demás derechos, y nunca por
  // encima del GGOLD viejo real ni del cap. Para el jugador
  // con 319,1 registrados en cadena eso crea exactamente su
  // derecho reclamable; si ya reclamó (total o parcial), lo
  // que falta baja en la misma medida y no hay doble derecho.
  if (!eco.reconciledV208 && ggoldBalance !== null &&
      legacyGgoldBalance !== null) {
    const unminted = unmintedEntitlement(eco);
    const needed =
      ledger.balance + pendingBurnTotal - ggoldBalance - unminted.total -
      Math.max(0, eco.startCredit || 0);
    const convert = round2(Math.min(
      Math.max(0, needed),
      legacyGgoldBalance,
    ));
    if (convert > 0) {
      eco.migrationEntitlement = round2(Math.min(
        MIGRATION_CAP,
        (typeof eco.migrationEntitlement === "number"
          ? eco.migrationEntitlement
          : 0) + convert,
      ));
      eco.legacyV208ConvertedGold = round2(
        (eco.legacyV208ConvertedGold || 0) + convert,
      );
    }
    eco.reconciledV208 = true;
  }
  if (legacyGgoldBalance !== null)
    eco.lastLegacyGgoldBalance = round2(legacyGgoldBalance);
  // Neteo de quema contra derecho sin mintear (ganado, luego
  // fundición, luego migración): gastar oro aún no minteado
  // cancela el derecho en vez de exigir quema en cadena.
  let netted = 0;
  {
    let burnLeft =
      (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0);
    const unminted = unmintedEntitlement(eco);
    netted = Math.min(burnLeft, unminted.total);
    let toNet = netted;
    const netEarned = Math.min(toNet, unminted.earned);
    eco.earnedEntitlement = round2(
      Math.max(eco.earnedMinted || 0, (eco.earnedEntitlement || 0) - netEarned),
    );
    toNet -= netEarned;
    const netSmeltery = Math.min(toNet, eco.pendingSmelteryMint || 0);
    eco.pendingSmelteryMint = round2(
      (eco.pendingSmelteryMint || 0) - netSmeltery,
    );
    toNet -= netSmeltery;
    if (toNet > 0 && typeof eco.migrationEntitlement === "number") {
      eco.migrationEntitlement = round2(Math.max(
        eco.migrationMinted || 0,
        eco.migrationEntitlement - toNet,
      ));
    }
    let burnToClear = netted;
    const clearItem = Math.min(burnToClear, eco.pendingBurnItem || 0);
    eco.pendingBurnItem = round2((eco.pendingBurnItem || 0) - clearItem);
    burnToClear -= clearItem;
    eco.pendingBurnUpgrade = round2(
      Math.max(0, (eco.pendingBurnUpgrade || 0) - burnToClear),
    );
    eco.nettedBurn = round2((eco.nettedBurn || 0) + netted);
  }
  // Invariante de fuente única (C3): con GGOLD leído, el saldo
  // nunca supera el reclamo. Mover GGOLD fuera lo recorta.
  let claimBalance = null;
  if (ggoldBalance !== null) {
    eco.lastGgoldBalance = round2(ggoldBalance);
    const unminted = unmintedEntitlement(eco);
    const burnLeft =
      (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0);
    claimBalance = round2(Math.max(
      0,
      ggoldBalance + unminted.total - burnLeft +
        Math.max(0, eco.startCredit || 0),
    ));
    if (ledger.balance > claimBalance) ledger.balance = claimBalance;
  }
  // Plausibilidad de hierro/recursos con allowance acumulativo
  // (sin suelo por llamada: repetir sync no sube el tope).
  const clamp = {};
  const prev = ledger.lastSnapshot;
  const iron = Number(snapshot.hierro);
  if (Number.isFinite(iron) && iron >= 0) {
    // Sin snapshot anterior: inicio (600) + bienvenida máxima
    // (2500) + holgura. Con snapshot: anterior + allowance.
    const cap = prev && Number.isFinite(prev.hierro)
      ? prev.hierro + Math.max(0, ledger.ironAllowance || 0)
      : 3600;
    if (iron > cap) clamp.hierro = Math.floor(cap);
    const acceptedIron = Math.min(iron, clamp.hierro ?? iron);
    if (prev && Number.isFinite(prev.hierro) && acceptedIron > prev.hierro) {
      ledger.ironAllowance = round2(Math.max(
        0, (ledger.ironAllowance || 0) - (acceptedIron - prev.hierro),
      ));
    } else if (!prev) {
      // El primer snapshot consume el allowance inicial: si no,
      // el siguiente tope sería snapshot + 3600 (doble banco).
      ledger.ironAllowance = round2(Math.max(
        0, IRON_ALLOWANCE_INITIAL - acceptedIron,
      ));
    }
    ledger.lastSnapshot = { at: nowMs, hierro: acceptedIron };
  }
  for (const r of ["comida", "agua", "energia", "minerales"]) {
    const v = Number(snapshot[r]);
    if (Number.isFinite(v) && v > 6000) clamp[r] = 6000;
  }
  return {
    balance: ledger.balance,
    initial,
    creditedEarned,
    appliedSpent,
    acceptedSmelteryMint,
    // Tope diario del nivel validado y día UTC (v0.210): el
    // mint en cadena pasa ese tope a mintSmeltery.
    smelteryDailyCap: dailyCap,
    smelteryDayKey: dayKey,
    nettedBurn: round2(netted),
    claimBalance,
    ggoldBalance,
    economy: publicEconomy(ledger),
    clamp,
    ...clockFields(nowMs),
  };
}

async function blobRead() {
  const { token, storeId } = blobAuth();
  if (!token || !storeId) throw new Error("blob_not_configured");
  const url = `https://${storeId}.private.blob.vercel-storage.com/${BLOB_PATHNAME}?cache=0&ts=${Date.now()}-${Math.random()}`;
  const res = await fetch(url, {
    headers: {
      authorization: `Bearer ${token}`,
      "cache-control": "no-cache",
      pragma: "no-cache",
    },
  });
  if (res.status === 404) return { db: emptyDb(), etag: null };
  if (!res.ok) throw new Error(`blob_read_${res.status}`);
  let db;
  try {
    db = JSON.parse(await res.text());
  } catch {
    throw new Error("blob_corrupt");
  }
  return { db: normalizeDb(db), etag: res.headers.get("etag") };
}

function etagVariants(etag) {
  if (!etag) return [null];
  const stripped = etag.replace(/^W\//, "").replace(/^"|"$/g, "");
  return stripped === etag ? [etag] : [etag, stripped];
}

async function blobWrite(db, etag) {
  const { token, storeId } = blobAuth();
  const url = `https://vercel.com/api/blob/?pathname=${encodeURIComponent(BLOB_PATHNAME)}`;
  const headers = {
    authorization: `Bearer ${token}`,
    "x-api-version": "13",
    "x-vercel-blob-store-id": storeId,
    "x-vercel-blob-access": "private",
    "x-content-type": "application/json",
    "x-add-random-suffix": "0",
    "x-allow-overwrite": "1",
    "x-cache-control-max-age": "0",
  };
  if (etag) headers["x-if-match"] = etag;
  const res = await fetch(url, {
    method: "PUT",
    headers,
    body: JSON.stringify(db),
  });
  if (res.status === 412) return false;
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`blob_write_${res.status}:${detail.slice(0, 120)}`);
  }
  return true;
}

/** Lee, aplica la mutación y escribe con concurrencia optimista
 *  (A5, v0.183): SIN reescritura incondicional. Si el etag no
 *  casa tras los reintentos se lanza blob_conflict y el cliente
 *  reintenta la acción entera; así un hash acreditado no puede
 *  volver a acreditar bajo concurrencia ni se pisa el saldo de
 *  otra petición. */
async function mutateDb(mutator) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const { db, etag } = await blobRead();
    const result = mutator(db);
    if (result && result.__noWrite) return result.value;
    for (const variant of etagVariants(etag)) {
      if (await blobWrite(db, variant)) return result;
    }
    await new Promise((r) =>
      setTimeout(r, 40 + Math.random() * 160 * (attempt + 1)),
    );
  }
  throw new Error("blob_conflict: reintenta la acción");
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
    currency: eth > 0 ? "ETH" : "USDC",
    legacy: eth <= 0 && usdc > 0,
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
const BURN_KINDS = new Set(["burnItem", "burnUpgrade"]);

function sanitizeBurnDescriptor(raw) {
  if (!raw || typeof raw !== "object") return null;
  const cell = Math.floor(Number(raw.cell));
  const orcId = Math.floor(Number(raw.orcId));
  switch (raw.type) {
    case "build":
      return Number.isInteger(cell) && cell >= 0 && cell < 21 &&
        /^[a-z_]{3,20}$/.test(String(raw.roomType || ""))
        ? { type: "build", cell, roomType: String(raw.roomType) }
        : null;
    case "upgrade":
      return Number.isInteger(cell) && cell >= 0 && cell < 21
        ? { type: "upgrade", cell } : null;
    case "rerollCandidates":
      return { type: "rerollCandidates" };
    case "reviveGold":
      return Number.isInteger(orcId) && orcId >= 0
        ? { type: "reviveGold", orcId } : null;
    case "finishTrain":
      return Number.isInteger(orcId) && orcId >= 0
        ? { type: "finishTrain", orcId } : null;
    case "buyItem": {
      const qty = Math.floor(Number(raw.qty));
      return /^[a-z0-9_]{3,40}$/.test(String(raw.itemId || "")) &&
        qty >= 1 && qty <= 5
        ? { type: "buyItem", itemId: String(raw.itemId), qty }
        : null;
    }
    case "rerollMissions":
      return raw.period === "daily" || raw.period === "weekly"
        ? { type: "rerollMissions", period: raw.period } : null;
    default:
      return null;
  }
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
    burnedAt: intent.burnedAt || null,
    claimedAt: intent.claimedAt || null,
  };
}

function createBurnIntentDb(db, userId, body, nowMs = Date.now()) {
  const kind = String(body.kind || "");
  const amount = round2(Math.max(0, Number(body.amount) || 0));
  const onChainAmount = round2(Math.max(0, Number(body.onChainAmount) || 0));
  const descriptor = sanitizeBurnDescriptor(body.descriptor);
  if (!BURN_KINDS.has(kind) || !(amount > 0) || amount > 10000 ||
      onChainAmount > amount || !descriptor)
    throw new Error("bad_burn_intent");
  db.burnIntents = db.burnIntents && typeof db.burnIntents === "object"
    ? db.burnIntents : {};
  // Poda de intenciones viejas ya reclamadas/canceladas.
  for (const [id, intent] of Object.entries(db.burnIntents)) {
    if (intent && (intent.status === "claimed" ||
        intent.status === "cancelled") &&
        nowMs - (intent.createdAt || 0) > BURN_INTENT_TTL_MS)
      delete db.burnIntents[id];
  }
  const id = crypto.randomUUID();
  const intent = {
    id, userId, kind, amount, onChainAmount, descriptor,
    status: onChainAmount > 0 ? "issued" : "no_burn_required",
    createdAt: nowMs,
    expiresAt: nowMs + BURN_INTENT_TTL_MS,
    txHash: null, burnedAt: null, claimedAt: null,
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

async function handleAction(userId, body, session = null, deps = {}) {
  // Migración de la cuenta anterior reclamada (v0.146): se
  // aplica antes de cualquier acción para que historial,
  // límites y saldo ya sean los de la wallet.
  let legacyMigrated = false;
  const legacyUserId = String(body.legacyUserId || "");
  if (
    legacyUserId &&
    legacyUserId !== userId &&
    (await verifyLegacyProof(legacyUserId, String(body.legacyProof || "")))
  ) {
    legacyMigrated = await mutateDb((db) => {
      const done = migrateLegacyDb(
        db,
        userId,
        legacyUserId,
        String(body.legacyWallet || ""),
      );
      return done
        ? { legacyMigrated: true }
        : { __noWrite: true, value: { legacyMigrated: false } };
    }).then((result) => Boolean(result && result.legacyMigrated));
  }
  const result = await handleActionInner(userId, body, session, deps);
  if (legacyMigrated && result && typeof result === "object")
    result.legacyMigrated = true;
  return result;
}

async function handleActionInner(userId, body, session = null, deps = {}) {
  const action = body.action;
  if (action === "revokeSession") {
    if (!session) throw new Error("bad_token");
    return mutateDb((db) => revokeSessionDb(db, session, body.all === true));
  }
  if (action === "burnIntent") {
    const now = Date.now();
    return mutateDb((db) => ({
      intent: createBurnIntentDb(db, userId, body, now),
      ...clockFields(now),
    }));
  }
  if (action === "burnIntentStatus" || action === "burnIntents") {
    const { db } = await blobRead();
    if (action === "burnIntentStatus") {
      const intent = ownBurnIntent(db, userId, body.intentId);
      if (!intent) throw new Error("bad_burn_intent");
      return { intent: publicBurnIntent(intent), ...clockFields(Date.now()) };
    }
    const now = Date.now();
    const intents = Object.values(db.burnIntents || {})
      .filter((intent) => intent && intent.userId === userId &&
        intent.status !== "claimed" && intent.status !== "cancelled" &&
        intent.expiresAt > now)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 20)
      .map(publicBurnIntent);
    return { intents, ...clockFields(now) };
  }
  if (action === "claimBurnIntent" || action === "cancelBurnIntent") {
    const now = Date.now();
    return mutateDb((db) => {
      const intent = ownBurnIntent(db, userId, body.intentId);
      if (!intent) throw new Error("bad_burn_intent");
      if (action === "claimBurnIntent") {
        if (intent.status === "burned" ||
            intent.status === "no_burn_required") {
          intent.status = "claimed";
          intent.claimedAt = now;
        } else if (intent.status !== "claimed") {
          throw new Error("burn_intent_not_burned");
        }
      } else if (intent.status === "issued" ||
          intent.status === "no_burn_required") {
        intent.status = "cancelled";
      }
      return { intent: publicBurnIntent(intent), ...clockFields(now) };
    });
  }
  if (action === "history") {
    const { db } = await blobRead();
    const now = Date.now();
    const ledger = db.balances[userId];
    return {
      purchases: userPurchases(db, userId),
      balance: ledger ? ledger.balance : null,
      economy: publicEconomy(ledger),
      ...clockFields(now),
    };
  }
  if (action === "intent") {
    // Intención de compra registrada ANTES de firmar. Sin
    // límite diario: solo valida paquete y sesión. Desde
    // v0.208 solo paquetes v6:<índice> del token nuevo
    // (Banco abierto; rutas legacy cerradas para compras).
    if (GOLD_CONFIG.bankDepositPausedUntilV6)
      throw new Error(
        "bank_paused_until_v6: depositar está pausado",
      );
    const v6Index = v6PackageIndex(body.packageId);
    if (v6Index === null) throw new Error("bad_package");
    const packageId = `v6:${v6Index}`;
    const now = Date.now();
    return mutateDb((db) => {
      db.intents[`${userId}:${packageId}`] = { at: now, dayUtc: utcDayKey(now), packageId };
      return { intent: true, ...clockFields(now) };
    });
  }
  if (action === "syncBalance") {
    const now = Date.now();
    const [ggoldBalance, legacyGgoldBalance] = await Promise.all([
      fetchGgoldBalance(userId, null, deps),
      fetchLegacyGgoldBalance(userId, deps),
    ]);
    if (body.smelteryClaim !== true) {
      return mutateDb((db) =>
        syncBalanceDb(db, userId, body, now, {
          ggoldBalance, legacyGgoldBalance,
        }),
      );
    }
    // Claim de Fundición (v0.210): mintea de verdad en esta
    // petición. Sin clave del operator se responde error
    // claro ANTES de tocar el libro: nada se acredita ni se
    // descuenta, el oro sigue acumulado en la sala.
    if (!operatorPrivateKey(deps))
      throw new Error(
        `mint_not_configured: falta la variable de entorno ${OPERATOR_KEY_ENV} en el servidor; el oro sigue acumulado sin acreditar`,
      );
    const claimId = /^[a-zA-Z0-9-]{8,64}$/.test(
      String(body.smelteryClaimId || ""),
    )
      ? String(body.smelteryClaimId)
      : crypto.randomUUID();
    // Fase 1 (reserva): sync con topes en modo reserva. Un
    // claim ya minteado devuelve su mint sin mintear otra vez;
    // uno enviado sin confirmar se retoma; otro claim en
    // curso de la misma wallet bloquea (nunca dos mints a la
    // vez para el mismo jugador).
    const phase1 = await mutateDb((db) => {
      db.smelteryClaims = db.smelteryClaims &&
        typeof db.smelteryClaims === "object" ? db.smelteryClaims : {};
      for (const [id, old] of Object.entries(db.smelteryClaims)) {
        if (old && old.status !== "minting" &&
            now - (old.createdAt || 0) > 7 * 24 * 60 * 60_000)
          delete db.smelteryClaims[id];
      }
      const existing = db.smelteryClaims[claimId];
      if (existing && existing.userId !== userId)
        throw new Error("bad_claim: ese claim es de otra wallet");
      if (existing && existing.status === "minted") {
        const result = syncBalanceDb(db, userId, {
          ...body, smelteryClaim: false, pendingSmelteryMint: 0,
          pendingEarned: 0, pendingSpent: 0,
          pendingBurnItem: 0, pendingBurnUpgrade: 0,
        }, now, { ggoldBalance, legacyGgoldBalance });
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
      const result = syncBalanceDb(db, userId, body, now, {
        ggoldBalance, legacyGgoldBalance, smelteryReserve: true,
      });
      const ledger = db.balances[userId];
      const eco = ledger ? ensureEconomy(ledger) : {};
      const queuedAmount = round2(eco.pendingSmelteryMint || 0);
      const total = round2(result.acceptedSmelteryMint + queuedAmount);
      if (!(total > 0)) {
        // Los topes no cubren 1 oro y no hay cola: sigue
        // acumulándose, sin mint ni descuento.
        result.smelteryMint = null;
        result.smelteryClaimId = claimId;
        return { done: result };
      }
      const claim = {
        id: claimId, userId,
        newAmount: result.acceptedSmelteryMint,
        queuedAmount, total,
        // Solo cola ya aceptada (sin producción nueva válida):
        // se mintea con el tope duro en cadena; la cola ya
        // pasó los topes cuando se aceptó.
        dailyCap: result.smelteryDailyCap ||
          (result.acceptedSmelteryMint > 0 ? 0 : 12),
        dayKey: result.smelteryDayKey,
        status: "minting", txHash: null,
        createdAt: now,
      };
      db.smelteryClaims[claimId] = claim;
      eco.pendingSmelteryMint = 0;
      eco.smelteryMintInFlight = round2(
        (eco.smelteryMintInFlight || 0) + total,
      );
      result.economy = publicEconomy(ledger);
      return { claim: { ...claim }, result };
    });
    if (phase1.done) return phase1.done;
    // Retomar un mint ya enviado: se espera su recibo y se
    // finaliza sin enviar otra transacción.
    if (phase1.resume) {
      const claim = phase1.resume;
      if (!claim.txHash)
        throw new Error(
          "mint_in_progress: el mint de Fundición está en curso; espera unos segundos y reintenta reclamar",
        );
      try {
        const receipt = await waitMintReceipt(claim.txHash, deps);
        verifySmelteryMintReceipt(receipt, userId, claim.mintAmount || claim.total);
      } catch (error) {
        if (error instanceof MintError && !error.sent) {
          await mutateDb((db) => {
            const stored = db.smelteryClaims?.[claimId];
            if (stored && stored.status === "minting")
              refundSmelteryClaimDb(db, stored);
            return { refunded: true };
          });
          throw new Error(error.message);
        }
        throw new Error(error.message);
      }
      const freshGgold = await fetchGgoldBalance(userId, null, deps);
      return mutateDb((db) => {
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
          ggoldBalance: freshGgold, legacyGgoldBalance,
        });
        result.acceptedSmelteryMint = stored.newAmount || 0;
        result.smelteryMint = publicSmelteryMint(stored);
        result.smelteryClaimId = claimId;
        return result;
      });
    }
    // Fase 2: mint en cadena firmado por el operator.
    const claim = phase1.claim;
    let minted;
    try {
      minted = await mintSmelteryOnChain({
        player: userId, amount: claim.total,
        dailyCap: claim.dailyCap,
      }, deps);
    } catch (error) {
      const mintError = error instanceof MintError
        ? error : new MintError(`mint_failed: ${error.message}`);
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
      // No se minteó: se devuelve la reserva entera y el oro
      // sigue reclamable; el cliente muestra el error.
      const refunded = await mutateDb((db) => {
        const stored = db.smelteryClaims?.[claimId];
        if (stored && stored.status === "minting")
          refundSmelteryClaimDb(db, stored);
        return { economy: publicEconomy(db.balances[userId]) };
      });
      const result = phase1.result;
      result.acceptedSmelteryMint = 0;
      result.smelteryMint = null;
      result.smelteryMintError = mintError.message;
      result.smelteryClaimId = claimId;
      result.economy = refunded.economy;
      return result;
    }
    // Fase 3: acreditar solo con el mint confirmado.
    const freshGgold = await fetchGgoldBalance(userId, null, deps);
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
    return result;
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
      const v6Index = v6PackageIndex(body.packageId);
      const v5Index = v5PackageIndex(body.packageId);
      const v4Index = v4PackageIndex(body.packageId);
      const chainIndex = contractPackageIndex(body.packageId);
      if (v6Index !== null) pkg = await fetchV6Package(v6Index, deps);
      else if (v5Index !== null) pkg = await fetchV5Package(v5Index, deps);
      else if (v4Index !== null) pkg = await fetchV4Package(v4Index, deps);
      else if (chainIndex !== null) pkg = await fetchChainPackage(chainIndex, deps);
      else throw new Error("bad_package");
    }
    // Idempotencia primero: si el hash ya acreditó, se devuelve
    // la compra registrada sin volver a verificar ni acreditar.
    const { db: before } = await blobRead();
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
    const { from, paidEth, goldTotal } = await verifyOnChain(txHash, pkg, userId, Date.now(), deps);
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
        currency: "ETH",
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
        ledger.balance = round2(ledger.balance + (goldTotal ?? pkg.gold));
        ledger.totalPurchased = round2((ledger.totalPurchased || 0) + (goldTotal ?? pkg.gold));
        // Oro ya minteado a la wallet por el V4: no entra en
        // el derecho de migración 1:1 (sería doble mint).
        const eco = ensureEconomy(ledger);
        if (pkg.v6) {
          // Oro ya minteado a la wallet por la V6 (token
          // nuevo): no entra en el derecho de migración.
          eco.v6PurchasedGold = round2((eco.v6PurchasedGold || 0) + (goldTotal ?? pkg.gold));
        } else if (pkg.v5) {
          // Compra V5 anterior al corte: su GGOLD viejo entra
          // como derecho de migración 1:1 acotado.
          eco.v5PurchasedGold = round2((eco.v5PurchasedGold || 0) + (goldTotal ?? pkg.gold));
          if (typeof eco.migrationEntitlement === "number") {
            eco.migrationEntitlement = round2(Math.min(
              MIGRATION_CAP,
              eco.migrationEntitlement + (goldTotal ?? pkg.gold),
            ));
          }
        } else if (pkg.v4) {
          // Compra V4 legacy anterior al corte: su GGOLD no es
          // el saldo V5; entra como derecho de migración 1:1
          // acotado (sin doble derecho).
          eco.v4PurchasedGold = round2((eco.v4PurchasedGold || 0) + (goldTotal ?? pkg.gold));
          if (typeof eco.migrationEntitlement === "number") {
            eco.migrationEntitlement = round2(Math.min(
              MIGRATION_CAP,
              eco.migrationEntitlement + (goldTotal ?? pkg.gold),
            ));
          }
        } else if (typeof eco.migrationEntitlement === "number") {
          // Compra legacy anterior al corte: el oro entra como
          // derecho sin mintear (no hay GGOLD) para que la
          // invariante de fuente única no lo recorte.
          eco.migrationEntitlement = round2(Math.min(
            MIGRATION_CAP,
            eco.migrationEntitlement + (goldTotal ?? pkg.gold),
          ));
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
    const intentId = body.intentId ? String(body.intentId) : null;
    const { db: before } = await blobRead();
    const priorTx = before.economyTxs[txHash];
    if (priorTx) {
      if (priorTx.userId !== userId)
        throw new Error(
          "hash_already_credited: esa transacción ya se registró en otra wallet",
        );
      if (intentId && priorTx.intentId && priorTx.intentId !== intentId)
        throw new Error("burn_intent_mismatch: esa quema ya pagó otra intención");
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
      lower(GOLD_CONFIG.economyAddressV6),
      lower(GOLD_CONFIG.economyAddressV5),
    ]);
    const topicAddress = (topic) => "0x" + lower(topic).slice(-40);
    const wordOf = (log, i) => {
      const words = String(log.data || "0x").replace(/^0x/, "");
      return BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"));
    };
    // Agregado por tipo de TODOS los logs de esta wallet en
    // la V6 activa (token nuevo) y en la economía legacy.
    const amounts = {};
    for (const log of receipt.logs || []) {
      if (!log || !Array.isArray(log.topics)) continue;
      const topic = lower(log.topics[0]);
      if (!economies.has(lower(log.address)) ||
          topicAddress(log.topics[1]) !== userId) continue;
      let kind = null;
      if (topic === GOLD_BURNED_ITEM_V5_TOPIC ||
          topic === GOLD_BURNED_STEAL_V5_TOPIC) kind = "burnItem";
      else if (topic === GOLD_BURNED_UPGRADE_V5_TOPIC ||
          topic === GOLD_BURNED_UPKEEP_V5_TOPIC) kind = "burnUpgrade";
      else if (topic === GOLD_SOLD_V5_TOPIC ||
          topic === GOLD_SOLD_V6_TOPIC) kind = "sellGold";
      else if (topic === SMELTERY_MINTED_TOPIC) kind = "smelteryMint";
      else if (topic === MIGRATION_CLAIMED_V5_TOPIC) kind = "migrationMint";
      else if (topic === EARNED_MINTED_V5_TOPIC) kind = "earnedMint";
      if (!kind) continue;
      amounts[kind] = round2((amounts[kind] || 0) + Number(wordOf(log, 0)) / 1e18);
    }
    const events = Object.entries(amounts)
      .filter(([, amount]) => amount > 0)
      .map(([kind, amount]) => ({ kind, amount }));
    if (!events.length)
      throw new Error("wrong_event: no se ve quema, venta ni mint de tu wallet en el recibo");
    const primary = events[0];
    // GGOLD real tras la tx para la venta sin doble descuento.
    const ggoldAfter = amounts.sellGold
      ? await fetchGgoldBalance(userId, null, deps) : null;
    const now = Date.now();
    return mutateDb((db) => {
      if (db.economyTxs[txHash]) {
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
      // Intención de quema: debe ser de esta wallet, estar
      // emitida, no caducada, y la quema agregada de su tipo
      // debe cubrir exactamente lo que faltaba en cadena.
      let intent = null;
      if (intentId) {
        intent = ownBurnIntent(db, userId, intentId);
        if (!intent || intent.status !== "issued")
          throw new Error("burn_intent_mismatch: intención no válida o ya usada");
        if (intent.expiresAt < now)
          throw new Error("burn_intent_expired: intención caducada");
        if (blockTs && (blockTs < intent.createdAt - 5 * 60_000 ||
            blockTs > intent.expiresAt))
          throw new Error("burn_intent_mismatch: quema fuera de la ventana de la intención");
        const burned = amounts[intent.kind] || 0;
        if (Math.abs(burned - intent.onChainAmount) > 0.011)
          throw new Error(
            "burn_intent_mismatch: la quema no coincide con la intención",
          );
      }
      db.economyTxs[txHash] = {
        userId, kind: primary.kind, amount: primary.amount, at: now,
        events,
        ...(intentId ? { intentId } : {}),
      };
      const ledger = db.balances[userId];
      if (ledger) {
        const eco = ensureEconomy(ledger);
        for (const { kind, amount } of events) {
          if (kind === "burnItem" || kind === "burnUpgrade") {
            const isIntentBurn = intent && intent.kind === kind;
            if (!isIntentBurn) {
              // Sin intención: solo salda cola vieja hasta el
              // importe quemado; nunca entrega una compra.
              if (kind === "burnItem") {
                eco.pendingBurnItem = round2(
                  Math.max(0, (eco.pendingBurnItem || 0) - amount),
                );
              } else {
                eco.pendingBurnUpgrade = round2(
                  Math.max(0, (eco.pendingBurnUpgrade || 0) - amount),
                );
              }
            }
            eco.burnedOnChain = round2((eco.burnedOnChain || 0) + amount);
          } else if (kind === "sellGold") {
            eco.soldOnChain = round2((eco.soldOnChain || 0) + amount);
            if (ggoldAfter !== null) {
              // Orden-independiente: saldo = reclamo real tras
              // vender (GGOLD + derecho sin mintear - quema
              // pendiente + crédito inicial). Si el sync ya
              // recortó por la venta, esto no resta otra vez.
              eco.lastGgoldBalance = round2(ggoldAfter);
              const unminted = unmintedEntitlement(eco);
              const burnLeft =
                (eco.pendingBurnItem || 0) + (eco.pendingBurnUpgrade || 0);
              const claim = round2(Math.max(
                0,
                ggoldAfter + unminted.total - burnLeft +
                  Math.max(0, eco.startCredit || 0),
              ));
              if (ledger.balance > claim) ledger.balance = claim;
            } else {
              const counted = Math.min(amount, Math.max(0, ledger.balance));
              ledger.balance = round2(ledger.balance - counted);
            }
          } else if (kind === "smelteryMint") {
            const counted = Math.min(amount, eco.pendingSmelteryMint || 0);
            eco.pendingSmelteryMint = round2(
              (eco.pendingSmelteryMint || 0) - counted,
            );
            eco.smelteryMintedOnChain = round2(
              (eco.smelteryMintedOnChain || 0) + counted,
            );
          } else if (kind === "migrationMint") {
            const remaining = Math.max(
              0,
              (typeof eco.migrationEntitlement === "number"
                ? eco.migrationEntitlement
                : 0) - (eco.migrationMinted || 0),
            );
            eco.migrationMinted = round2(
              (eco.migrationMinted || 0) + Math.min(amount, remaining),
            );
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
      }
      if (intent) {
        intent.status = "burned";
        intent.txHash = txHash;
        intent.burnedAt = now;
      }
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
  if (
    rateLimited(`preauth-ip:${clientIp(req)}`, RATE_MAX_PER_IP) ||
    rateLimited("preauth-global", 900)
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
  const auth = String(req.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  let session;
  try {
    session = verifyWalletToken(token, req);
  } catch (error) {
    return send(res, 401, { error: String(error.message || "unauthorized") });
  }
  const userId = session.userId;
  try {
    // Revocación + rate-limit persistente en DB (v0.206): no se
    // evade cambiando de instancia. revokeSession se salta el
    // chequeo de revocación para ser idempotente.
    const gate = await mutateDb((db) => {
      if (body.action !== "revokeSession" && sessionRevoked(db, session))
        return { __noWrite: true, value: { revoked: true } };
      if (
        persistentRateLimited(db, `wallet:${userId}`, 60) ||
        persistentRateLimited(db, `ip:${clientIp(req)}`, 180)
      )
        return { limited: true };
      return { ok: true };
    });
    if (gate.revoked) return send(res, 401, { error: "session_revoked" });
    if (gate.limited)
      return send(res, 429, { error: "rate_limited: demasiadas peticiones, espera un minuto" });
    const result = await handleAction(userId, body, session);
    if (result && result.error) return send(res, 400, result);
    return send(res, 200, { ok: true, ...result });
  } catch (error) {
    const message = String(error.message || "server_error");
    const clientError =
      /^(bad_|wrong_|tx_|hash_|wallet_|legacy_|mint_|bank_|burn_|blob_conflict|rate_)/.test(message);
    return send(res, clientError ? 400 : 500, { error: message });
  }
};

// Para pruebas locales (no se usa en producción).
module.exports._test = {
  GOLD_CONFIG,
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
  receiptConfirmed,
  clientIp,
  persistentRateLimited,
  sessionRevoked,
  revokeSessionDb,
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
};
