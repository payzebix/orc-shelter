// Ghorzun — cliente del Banco de oro en Base Sepolia
// (v0.232: Banco ACTIVO, orden del usuario 2026-12-22 «Sí,
// despliega el contrato Banco», desplegado y verificado en
// cadena por el agente principal: GhorzunBank
// 0x05bc28b14225596a0B80205f1A9EcFd1926bB20A bloque
// 75137431, spot 0,00509, reservas heredadas de la V7,
// siembra 0,01 ETH y migración de 16 registrada para
// 0x898116872cC7A0C093Bfaec82d9ddD3F0dE65A0a bloque
// 75137482). Un solo saldo en el contrato: Comprar paquetes
// bank:<i>, Vender desde el saldo (30% a tesorería),
// Historial desde eventos, gastar con spendGold (tienda
// hasta 5 ítems/firma, mejoras/nivel 5, premium), ganar
// Fundición/misiones acreditado por el operator al mismo
// saldo y consumo upkeep/robo debitado por el operator. La
// V7 queda legacy: su GGOLD en wallet se migra entregándolo
// y bloqueándolo en el Banco.
// Historial v0.221: V7 activo con token nuevo, órdenes del usuario
// «ya hazlo con la v7» + «Token nuevo y V7 activo ya»:
// token GGOLD nuevo 0x034E33c0b7C9f453fF6ca4Bf3d0D30099b47e7dF
// bloque 75098390 + GhorzunGoldEconomyV7 ACTIVA
// 0x62DF74d3BcF0944C3F3e4fd99b618aBa2dB66F4E bloque
// 75098395, legacy = token anterior
// 0x41D6a14D05D0673734c64859335bD8095Bc0f5e3, setMinter
// bloque 75098399 verificado, spot 0,00509, comisión de
// retiro 3000 bps. Migración registrada para
// 0x898116872cC7A0C093Bfaec82d9ddD3F0dE65A0a por sus 66,1
// GGOLD (bloque 75098424): reclamar exige entregar el
// legacy (approve del token anterior a la V7 +
// claimMigration; el contrato lo bloquea). La primera V7
// (0x143B…f45) y la economía V6 quedan legacy/abandonadas.
// Banco abierto ya con V7: depositar (paquetes v7:<i>),
// retirar 30% a tesorería, quemar, mint de Fundición e
// historial sobre token/economía nuevos.
// v0.210: reclamar en la Fundición mintea de verdad en la
// misma petición —el servidor firma mintSmeltery con la clave
// del operator de su variable de entorno, espera confirmación
// y devuelve el hash; idempotente por smelteryClaimId—.
// v0.208: token GGOLD NUEVO
// 0x41D6a14D05D0673734c64859335bD8095Bc0f5e3 bloque 74976398
// + economía V6 ACTIVA 0x70899A514ecCcc6F6a735c079a53F69C524E4988
// bloque 74976424, 2 ETH de liquidez real, setMinter bloque
// 74976448 verificado: depositar y retirar ABIERTOS ya,
// retirar cobra 30% a tesorería con desglose bruto/comisión/
// neto leído de quoteSellDetailed; migración de 319,1
// registrada para 0x898116872cC7A0C093Bfaec82d9ddD3F0dE65A0a
// bloque 74976457 y reclamable en el Banco. Quemar,
// historial y migración sobre el token nuevo; la V6 anterior
// (0x16BF…ddBA) queda abandonada y el token viejo con sus
// 3,636 ETH como legacy pausado.
// Historial: v0.184: contrato V5 DESPLEGADO y activo — GGOLD V5
// 0x9E5174FDc5b06df3a0e0d3d451F5a643dBE1BC4D bloque 74844514 +
// GhorzunGoldEconomyV5 0x3Cf20d904715E64d1d76286a984BB8E756736d10
// bloque 74844519, setMinter bloque 74844544, reservas de
// precio 500 ETH virtuales / 100.000 oro, spot 0,005. Una
// sola fuente de verdad: saldo del juego = GGOLD V5 en wallet
// + derecho sin mintear - quema pendiente; gastar con quema
// pendiente y GGOLD en wallet queda bloqueado hasta quemar
// (quema forzada), y mover GGOLD fuera recorta el saldo al
// sincronizar. Paquetes 20/110/240 con descuento de paquete
// grande (110: 9,09%, 240: 16,67%) y cotización exacta
// flotante del pool oro/ETH, mint al comprador y reparto
// 60/30/10 (5% al referidor desde tesorería); SIN limitación
// diaria de compra. Venta/redención V5 con comisión 1% y
// tope 240/día. v0.207: contrato V6 DESPLEGADO
// (0x16BF5b058D7AeaE9D0DC2Dc8ED5e2B626D65ddBA, bloque
// 74974774) con proposeMinter ejecutado; depositar y retirar
// siguen PAUSADOS en cliente y servidor hasta activar el
// minter el 29-12-2026 (timelock vence 2026-12-29T05:20:24Z),
// porque comprar con descuento y retirar al 99% era arbitraje. Al retirar en V6 se cobra un
// 30% a tesorería y el jugador recibe el 70% de la
// cotización bruta acotada por respaldo real; el Banco ya
// muestra ese desglose antes de confirmar. Quemar al gastar,
// reclamar migración e historial siguen abiertos. El V4
// (v0.173) queda legacy: solo se honran
// compras anteriores al corte, convertidas a derecho de
// migración 1:1 una sola vez sin doble derecho.
//
// Flujo seguro: el cliente firma buyPackage en el V5 con la
// wallet de extensión del navegador (directo, sin WalletConnect
// ni servidor de terceros), con maxCostWei = cotización exacta
// mostrada, y espera el recibo; el oro se acredita al juego
// SOLO cuando el servidor propio (/api/gold) verifica la
// transacción on-chain: recibo exitoso, destino = el V5 con su
// evento PackagePurchased exacto y remitente = wallet
// autenticada por la firma de sesión. Idempotente por hash.
//
// Gastar en ítems/mejoras quema el oro DE UNA VEZ en la misma
// compra (v0.186, orden del usuario): al confirmar se firma
// approve (si falta allowance) + burnForItem/burnForUpgrade
// hasta el GGOLD nuevo de la wallet y el ítem/mejora solo se y el ítem/mejora solo se
// entrega si la quema se confirma en cadena; si el usuario
// rechaza o la tx falla no se cobra ni se entrega nada. El
// resto cubierto por derecho sin mintear netea contra ese
// derecho al sincronizar, sin cola nueva. La quema pendiente
// anterior a la v0.186 se quema una vez con el botón del
// panel. La Fundición acumula mint pendiente que el servidor
// acepta con el tope diario y el operador mintea acotado en
// cadena; el derecho de migración registrado en cadena se
// reclama con claimMigration, nunca por encima del derecho.

import {
  confirmLegacyMigration, currentWalletAddress, expireWalletSession,
  getWalletToken, legacyClaim, sendWalletTransaction, walletErrorDetail,
} from "./wallet";
import {
  BANK_SELECTORS, BANK_SPEND_CATEGORY, BANK_V4_SELECTORS,
  BANK_V5_SELECTORS, BANK_V6_SELECTORS,
  GGOLD_SELECTORS, GOLD_PURCHASE_CONFIG,
  activeGoldContract, approveUsdcCalldata,
  bankApproveWalletGoldCalldata, bankClaimMigrationCalldata,
  bankMigrateWalletGoldCalldata, bankSetSpendAllowanceCalldata,
  bankSpendCalldata, bankUsdcActive, bankV5Active, bankV6Active,
  bankV6MinterPending, bankV7Active, operatorBankActive,
  operatorBankAddress, spendDailyCapGold,
  buyPackageCalldata, buyPackageUsdcCalldata, ethAmountWei,
  explorerTxUrl, goldToWei, sellGoldCalldata,
  sellGoldUsdcCalldata, usdcAmountUnits,
  weiToGold, type BankSpendCategory, type GoldPackage,
} from "./gold-config";

export { explorerTxUrl };

export const GOLD_API_URL = "https://orc-shelter.vercel.app/api/gold";

export interface GoldPurchase {
  txHash: string;
  packageId: string;
  gold: number;
  /** ETH Sepolia pagado (compras v0.123+). */
  eth: number;
  /** USDC pagado en compras antiguas v0.122 (solo historial). */
  usdc: number;
  /** Instante de verificación en servidor (ms). */
  verifiedAt: number;
  /** La partida ya aplicó este oro (confirmado al servidor). */
  applied: boolean;
}

export interface GoldEconomyServerState {
  /** Derecho de migración 1:1 registrado una sola vez. */
  migrationEntitlement: number | null;
  migrationMinted: number;
  pendingBurnItem: number;
  pendingBurnUpgrade: number;
  /** Mint de Fundición aceptado por el servidor (tope diario)
   *  y pendiente de que el operador lo mintee en cadena. */
  pendingSmelteryMint: number;
  smelteryMintedOnChain: number;
  /** Mint reservado/enviado aún sin confirmar (v0.210). */
  smelteryMintInFlight: number;
  /** Último mint de Fundición confirmado, con su hash (v0.210). */
  lastSmelteryMint: { amount: number; txHash: string; at: number } | null;
  burnedOnChain: number;
  /** Derecho de mint del oro ganado (v0.183) y quema neteada
   *  contra derecho sin mintear. */
  earnedEntitlement: number;
  earnedMinted: number;
  nettedBurn: number;
  /** GGOLD V5 real en wallet según el servidor (null si no leyó). */
  ggoldBalance: number | null;
  /** GGOLD legacy V4 en wallet (solo informativo: ya se
   *  convirtió a derecho de migración una sola vez). */
  legacyGgoldBalance: number | null;
  /** Oro vendido al pool V5 registrado en servidor. */
  soldOnChain: number;
  /** Legacy ya quemado y verificado en servidor (v0.220). */
  legacyBurnedVerified: number;
  /** Oro inicial no redimible que queda (v0.206, anti-alt). */
  startCredit: number;
  burnGate: boolean;
  /** Saldo único en el Banco según el servidor (v0.232). */
  bankBalance: number | null;
  /** Migración del Banco aún reclamable (v0.232). */
  bankMigrationRemaining: number;
  /** GGOLD en wallet ya migrado y bloqueado en el Banco. */
  walletGoldMigrated: number;
  /** Consumo automático ya debitado del Banco. */
  consumptionDebited: number;
  /** Oro comprado en paquetes del Banco (v0.315): junto a
   *  soldOnChain marca cuánto del saldo es comprado y por
   *  tanto vendible a cualquier nivel; el ganado exige
   *  nivel 15 de jugador. */
  bankPurchasedGold: number;
}

/** Movimiento de oro fuera de cadena (v0.313): oro inicial,
 *  ganado acreditado aún sin entrar al Banco y gasto/consumo
 *  liquidado contra oro inicial o derecho sin mintear.
 *  Importe con signo; agregado por día en el servidor. */
export interface GoldMovement {
  kind: "start" | "earned" | "upkeep" | "steal"
    | "spend_item" | "spend_upgrade" | "spend_other";
  amount: number;
  at: number;
}

function parseGoldMovements(raw: unknown): GoldMovement[] {
  if (!Array.isArray(raw)) return [];
  const kinds = new Set([
    "start", "earned", "upkeep", "steal",
    "spend_item", "spend_upgrade", "spend_other",
  ]);
  return raw.flatMap((m) => {
    if (!m || typeof m !== "object") return [];
    const r = m as Record<string, unknown>;
    const amount = Number(r.amount) || 0;
    return typeof r.kind === "string" && kinds.has(r.kind) && amount
      ? [{
          kind: r.kind as GoldMovement["kind"],
          amount,
          at: Number(r.at) || 0,
        }]
      : [];
  });
}

/** Compra/venta/gasto con su ID exacto guardado en BD
 *  (v0.483): qué ítem o mejora fue, no solo la categoría. */
export interface PurchaseLedgerEntry {
  id: string;
  subjectId: string;
  itemId: string | null;
  qty: number;
  amount: number;
  onChainAmount: number;
  deferredBurn: number;
  kind: string;
  status: string;
  oneClick: boolean;
  txHash: string | null;
  at: number;
}
function parsePurchaseLedger(raw: unknown): PurchaseLedgerEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((m) => {
    if (!m || typeof m !== "object") return [];
    const r = m as Record<string, unknown>;
    if (typeof r.subjectId !== "string" || !r.subjectId) return [];
    return [{
      id: typeof r.id === "string" ? r.id : "",
      subjectId: r.subjectId,
      itemId: typeof r.itemId === "string" ? r.itemId : null,
      qty: Math.max(1, Number(r.qty) || 1),
      amount: Number(r.amount) || 0,
      onChainAmount: Number(r.onChainAmount) || 0,
      deferredBurn: Number(r.deferredBurn) || 0,
      kind: typeof r.kind === "string" ? r.kind : "",
      status: typeof r.status === "string" ? r.status : "",
      oneClick: r.oneClick === true,
      txHash: typeof r.txHash === "string" ? r.txHash : null,
      at: Number(r.at) || 0,
    }];
  });
}
export interface GoldHistory {
  purchases: GoldPurchase[];
  ledger: PurchaseLedgerEntry[];
  /** Movimientos fuera de cadena para el historial (v0.313). */
  movements: GoldMovement[];
  /** Componentes del saldo único conocidos (v0.313). */
  startCreditAvailable: number;
  earnedUncredited: number;
  economy: GoldEconomyServerState | null;
  /** Saldo autoritativo del servidor (libro mayor v0.134) o
   *  null si la cuenta aún no hizo su primera sincronización. */
  balance: number | null;
  /** Hora del servidor (ms) al responder: la cuenta atrás del
   *  reinicio diario UTC no depende del reloj del teléfono. */
  serverNow: number;
  /** Próximo reinicio diario (00:00 UTC, ms) según el servidor. */
  nextResetAt: number;
}

/** Clave de día UTC (AAAA-MM-DD) de un instante en ms. */
export function utcDayKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Próximo 00:00 UTC tras `ms` (reinicio del límite diario). */
export function nextUtcResetMs(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

const PENDING_KEY = "ghorzun-gold-pending-v1";

export interface PendingGoldPurchase {
  txHash: string;
  packageId: string;
  at: number;
  wallet?: string;
}

/** Pago firmado aún sin acreditar: se guarda para reintentar la
 *  verificación al volver (cerrar el juego tras firmar no pierde
 *  el oro: el servidor verifica el hash cuando sea). */
// v0.460 (run-7 #95): lista acotada por wallet; una segunda
// compra ya no pisa la recuperación de la primera.
export function savePendingGoldPurchase(p: PendingGoldPurchase) {
  try {
    const list = loadPendingGoldPurchases()
      .filter((x) => x.txHash !== p.txHash);
    window.localStorage.setItem(PENDING_KEY, JSON.stringify(
      // Ronda 18: sin recorte; expulsar un pago firmado
      // sin acreditar perdía su recuperación.
      [...list, { ...p, wallet: p.wallet ?? currentWalletAddress() ?? "" }]));
  } catch {
    // Sin almacenamiento: el historial del servidor lo recupera.
  }
}
export function loadPendingGoldPurchases(): PendingGoldPurchase[] {
  try {
    const raw = window.localStorage.getItem(PENDING_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    return arr.filter((x): x is PendingGoldPurchase =>
      !!x && typeof x === "object" &&
      typeof (x as PendingGoldPurchase).txHash === "string" &&
      typeof (x as PendingGoldPurchase).packageId === "string");
  } catch {
    return [];
  }
}
export function loadPendingGoldPurchase(): PendingGoldPurchase | null {
  const wallet = currentWalletAddress();
  const list = loadPendingGoldPurchases()
    .filter((x) => !x.wallet || x.wallet === wallet);
  return list[list.length - 1] ?? null;
}
export function clearPendingGoldPurchase(txHash?: string) {
  try {
    const list = txHash
      ? loadPendingGoldPurchases().filter((x) => x.txHash !== txHash)
      : [];
    if (list.length)
      window.localStorage.setItem(PENDING_KEY, JSON.stringify(list));
    else window.localStorage.removeItem(PENDING_KEY);
  } catch {
    // Nada que limpiar.
  }
}

// ------------------------------------------------------------ RPC

// RPC con fallback y reintento (v0.185): la tienda se pausaba
// en el teléfono porque el único RPC (sepolia.base.org)
// devolvía 403 por límite aunque el contrato V5 respondía
// bien por otros RPC públicos. Cada lectura prueba los RPC
// en orden (recordando el último que funcionó) y repite la
// ronda una vez con espera corta antes de rendirse: un fallo
// transitorio ya no desactiva los paquetes.
let rpcPreferred = 0;
async function rpcOnce<T>(
  url: string,
  method: string,
  params: unknown[],
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const data = (await res.json().catch(() => null)) as {
      result?: T;
      error?: { message?: string; data?: unknown };
    } | null;
    if (!res.ok || !data || data.error) {
      // v0.473: conservar el selector del revert (CapExceeded
      // 0xa4875a49, Insufficient 0x1dc930eb, Paused
      // 0x9e87fac8) para explicar el fallo en lenguaje claro.
      const revertData = typeof data?.error?.data === "string" &&
          /^0x[0-9a-fA-F]{8,}$/.test(data.error.data)
        ? ` ${data.error.data.slice(0, 10).toLowerCase()}`
        : "";
      throw new Error(
        (data?.error?.message || `rpc_http_${res.status}`) + revertData,
      );
    }
    return data.result as T;
  } finally {
    window.clearTimeout(timer);
  }
}

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const urls = GOLD_PURCHASE_CONFIG.rpcUrls;
  let lastError: Error | null = null;
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < urls.length; i++) {
      const index = (rpcPreferred + i) % urls.length;
      const url = urls[index];
      if (!url) continue;
      try {
        const result = await rpcOnce<T>(url, method, params);
        rpcPreferred = index;
        return result;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        // Error de ejecución del contrato (revert): otro RPC
        // daría lo mismo, no insistir.
        if (/execution reverted|invalid opcode/i.test(lastError.message))
          throw lastError;
      }
    }
    if (round === 0)
      await new Promise((r) => window.setTimeout(r, 900));
  }
  throw lastError ?? new Error("rpc_unavailable");
}

// v0.312 (rendimiento): lecturas RPC por lotes JSON-RPC.
// Abrir el Banco disparaba ~33 POST sueltos (22 del estado de
// cadena en paralelo, paquetes en serie, saldos, cotización),
// compitiendo por conexiones en el teléfono. Ahora el estado
// de cadena es 1 POST y los paquetes 3. Si un RPC no acepta
// lotes se cae a las llamadas individuales de siempre.
let rpcBatchUnsupported = false;
async function rpcBatchOnce(
  url: string,
  calls: { method: string; params: unknown[] }[],
): Promise<unknown[] | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(calls.map((call, id) => ({
        jsonrpc: "2.0", id, method: call.method, params: call.params,
      }))),
    });
    const data = (await res.json().catch(() => null)) as unknown;
    if (!res.ok) throw new Error(`rpc_http_${res.status}`);
    if (!Array.isArray(data)) return null; // sin soporte de lotes
    const out: unknown[] = new Array(calls.length);
    for (const entry of data as {
      id?: number; result?: unknown; error?: { message?: string };
    }[]) {
      if (typeof entry?.id !== "number") continue;
      if (entry.error)
        throw new Error(entry.error.message || "rpc_batch_error");
      out[entry.id] = entry.result;
    }
    return out;
  } finally {
    window.clearTimeout(timer);
  }
}

async function rpcBatch(
  calls: { method: string; params: unknown[] }[],
): Promise<unknown[]> {
  if (calls.length === 0) return [];
  if (!rpcBatchUnsupported) {
    const urls = GOLD_PURCHASE_CONFIG.rpcUrls;
    let lastError: Error | null = null;
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < urls.length; i++) {
        const index = (rpcPreferred + i) % urls.length;
        const url = urls[index];
        if (!url) continue;
        try {
          const result = await rpcBatchOnce(url, calls);
          if (result === null) {
            rpcBatchUnsupported = true;
            break;
          }
          rpcPreferred = index;
          return result;
        } catch (error) {
          lastError = error instanceof Error ? error : new Error(String(error));
          if (/execution reverted|invalid opcode/i.test(lastError.message))
            throw lastError;
        }
      }
      if (rpcBatchUnsupported) break;
      if (round === 0)
        await new Promise((r) => window.setTimeout(r, 900));
    }
    if (!rpcBatchUnsupported && lastError) throw lastError;
  }
  return Promise.all(calls.map((call) => rpc(call.method, call.params)));
}

export interface WalletBalances {
  /** ETH de Base Sepolia (pago + gas), en wei. */
  ethWei: bigint;
  /** USDC de Base Sepolia (6 decimales), solo con Banco USDC activo. */
  usdcUnits: bigint | null;
}

export async function fetchWalletBalances(
  address: string,
): Promise<WalletBalances> {
  const ethHex = await rpc<string>("eth_getBalance", [address, "latest"]);
  let usdcUnits: bigint | null = null;
  if (bankUsdcActive()) {
    try {
      usdcUnits = await ethCallWord(
        GOLD_PURCHASE_CONFIG.usdcAddress,
        GGOLD_SELECTORS.balanceOf + addressArg(address),
      );
    } catch { usdcUnits = null; }
  }
  return { ethWei: BigInt(ethHex || "0x0"), usdcUnits };
}

/** Coste de gas estimado (wei) de la transferencia nativa,
 *  con margen del 50%. Null si el RPC no puede estimarlo
 *  (p. ej. sin saldo suficiente: ese caso ya se avisa). */
export async function estimateTransferGasWei(
  from: string,
  pkg: GoldPackage,
  referrer = "",
): Promise<bigint | null> {
  const contract = activeGoldContract();
  try {
    const [gasHex, priceHex] = await rpcBatch([
      {
        method: "eth_estimateGas",
        params: [{
          from,
          to: contract,
          data: buyPackageCalldata(pkg, referrer),
          value: `0x${ethAmountWei(pkg).toString(16)}`,
        }],
      },
      { method: "eth_gasPrice", params: [] },
    ]) as [string, string];
    const gas = BigInt(gasHex || "0x0");
    const price = BigInt(priceHex || "0x0");
    if (gas === 0n || price === 0n) return null;
    return (gas * price * 3n) / 2n;
  } catch {
    return null;
  }
}

const ethCallWord = async (
  to: string,
  data: string,
  wordIndex = 0,
): Promise<bigint> => {
  const result = await rpc<string>("eth_call", [{ to, data }, "latest"]);
  const hex = String(result || "0x").replace(/^0x/, "");
  return BigInt("0x" + (hex.slice(wordIndex * 64, wordIndex * 64 + 64) || "0"));
};
const uintArg = (n: number): string => n.toString(16).padStart(64, "0");
const uintArgBig = (n: bigint): string => n.toString(16).padStart(64, "0");
const addressArg = (address: string): string =>
  address.replace(/^0x/, "").toLowerCase().padStart(64, "0");

// Precio base 0,005 USDC/oro (v0.395, capturas del usuario:
// «Precio: 0,00 USDC por oro» y paquetes a 0,000001 USDC).
// Causa verificada en cadena: BankV5 se desplegó con
// pricingReserveUsd en escala USDC de 6 decimales
// (500.000.000) en vez de USD de 18 decimales (500 ether),
// así que spotPriceUsdc() devuelve 0 y quotePackageUsdc()
// cobra 1 unidad (0,000001 USDC) por paquete. La curva en
// sí es correcta: con esa escala, el coste crudo de la
// curva ya viene en unidades USDC (20 oro ≈ 0,10 USDC).
// Aquí se recalcula el coste desde las reservas leídas en
// cadena, detectando la escala por magnitud: si un BankV5
// redesplegado trae la reserva en 18 decimales, se divide
// entre 1e12 como hace el contrato y todo sigue igual.
const reserveUsdDivisor = (reserveUsdRaw: bigint): bigint =>
  reserveUsdRaw >= 10n ** 15n ? 10n ** 12n : 1n;

/** Coste exacto de la curva en unidades USDC (6 dec.):
 *  espejo de quoteGold + _usdToUsdcCeil del contrato, con
 *  la escala de reserva detectada (ver arriba). */
export function curveCostUsdcUnits(
  reserveUsdRaw: bigint,
  reserveGoldWei: bigint,
  goldWei: bigint,
  discountBps: number,
): bigint {
  if (reserveUsdRaw <= 0n || goldWei <= 0n ||
      reserveGoldWei <= goldWei ||
      !(discountBps >= 0 && discountBps <= 5000)) return 0n;
  const denominator = reserveGoldWei - goldWei;
  const curve = (reserveUsdRaw * goldWei + denominator - 1n) /
    denominator;
  const discounted = (curve * BigInt(10_000 - discountBps) +
    9_999n) / 10_000n;
  const divisor = reserveUsdDivisor(reserveUsdRaw);
  return (discounted + divisor - 1n) / divisor;
}

/** Paquetes y cotización exacta leídos del Banco activo
 *  (v0.232): packages(i) da (oro, descuentoBps, activo) y
 *  quotePackage(i) el coste exacto en wei con el descuento de
 *  paquete grande, el reparto 60/30/10 y el precio resultante.
 *  Lanza si la lectura falla: no se vende a precios locales
 *  que podrían estar viejos. */
// Caché corta de paquetes (v0.312): reabrir el Banco o
// cambiar de pestaña no repite las lecturas; antes de firmar
// se pide fresh y la cotización es exacta de cadena.
let packagesCache: { at: number; packages: GoldPackage[] } | null = null;
let packagesInFlight: Promise<GoldPackage[] | null> | null = null;

export async function fetchContractPackages(
  fresh = false,
): Promise<GoldPackage[] | null> {
  const contract = activeGoldContract();
  if (!contract) return null;
  if (!fresh && packagesCache &&
      Date.now() - packagesCache.at < 15_000)
    return packagesCache.packages;
  if (!fresh && packagesInFlight) return packagesInFlight;
  const promise = (async (): Promise<GoldPackage[]> => {
    const count = Number(
      await ethCallWord(contract, BANK_SELECTORS.packageCount),
    );
    const total = Math.min(count, 256);
    // Paquetes en un lote y cotizaciones de los activos en
    // otro (v0.312): 3 POST en vez de 1 + 2 por paquete en serie.
    const pkgHexes = await rpcBatch(
      Array.from({ length: total }, (_, index) => ({
        method: "eth_call",
        params: [
          { to: contract, data: BANK_SELECTORS.packages + uintArg(index) },
          "latest",
        ],
      })),
    ) as string[];
    const active: { index: number; goldWei: bigint; discountBps: number }[] = [];
    pkgHexes.forEach((pkgHex, index) => {
      const pkgWords = String(pkgHex || "0x").replace(/^0x/, "");
      const pkgWord = (i: number) =>
        BigInt("0x" + (pkgWords.slice(i * 64, i * 64 + 64) || "0"));
      if (pkgWord(2) !== 1n) return;
      // v0.593 (run-8): un RPC mintiendo no vende paquetes
      // imposibles; descuento y oro dentro de rango.
      const goldWei = pkgWord(0);
      const discountBps = Number(pkgWord(1));
      if (!(discountBps >= 0 && discountBps <= 5000) ||
          goldWei <= 0n || goldWei > 100_000n * 10n ** 18n) return;
      active.push({ index, goldWei, discountBps });
    });
    const quoteHexes = await rpcBatch(active.map(({ index }) => ({
      method: "eth_call",
      params: [
        { to: contract, data: BANK_SELECTORS.quotePackage + uintArg(index) },
        "latest",
      ],
    }))) as string[];
    // Banco USDC activo: cotización USDC exacta por paquete. Si
    // el feed falla, ETH sigue disponible y USDC queda sin
    // precio (la UI lo muestra no disponible, sin inventar).
    let usdcQuoteHexes: string[] = [];
    // Reservas de la curva (v0.395): con BankV5 activo el
    // coste USDC se recalcula desde ellas (escala detectada),
    // porque quotePackageUsdc devuelve 1 unidad con la
    // reserva desplegada en 6 decimales. Van en el mismo lote.
    let reserveUsdRaw = 0n;
    let reserveGoldWei = 0n;
    if (bankUsdcActive()) {
      try {
        const batch = await rpcBatch([
          ...active.map(({ index }) => ({
            method: "eth_call",
            params: [
              {
                to: contract,
                data: BANK_V4_SELECTORS.quotePackageUsdc + uintArg(index),
              },
              "latest",
            ],
          })),
          ...(bankV5Active() ? [
            {
              method: "eth_call",
              params: [
                { to: contract, data: BANK_V5_SELECTORS.pricingReserveUsd },
                "latest",
              ],
            },
            {
              method: "eth_call",
              params: [
                { to: contract, data: BANK_SELECTORS.pricingReserveGold },
                "latest",
              ],
            },
          ] : []),
        ]) as string[];
        usdcQuoteHexes = batch.slice(0, active.length);
        if (bankV5Active()) {
          const reserveWord = (hex: string | undefined) =>
            BigInt("0x" + (String(hex || "0x")
              .replace(/^0x/, "").slice(0, 64) || "0"));
          reserveUsdRaw = reserveWord(batch[active.length]);
          reserveGoldWei = reserveWord(batch[active.length + 1]);
        }
      } catch { usdcQuoteHexes = []; }
    }
    const packages = active.map(({ index, goldWei, discountBps }, i) => {
      const uHex = String(usdcQuoteHexes[i] || "0x").replace(/^0x/, "");
      const uWord = (w: number) =>
        BigInt("0x" + (uHex.slice(w * 64, w * 64 + 64) || "0"));
      // Coste USDC corregido desde la curva (v0.395): base
      // 0,005 USDC/oro. Sin reservas legibles se usa la
      // cotización del contrato tal cual.
      const curveCost = bankV5Active()
        ? curveCostUsdcUnits(
            reserveUsdRaw, reserveGoldWei, goldWei, discountBps,
          )
        : 0n;
      let usdcCost = curveCost > 0n
        ? curveCost
        : (uHex ? uWord(1) : 0n);
      // Precio por oro plausible (base 0,005 USDC): fuera de
      // [0,0001, 2] USDC/oro no se ofrece USDC.
      if (usdcCost > 0n) {
        const perGold = Number(usdcCost) / 1e6 / weiToGold(goldWei);
        if (!(perGold >= 0.0001 && perGold <= 2)) usdcCost = 0n;
      }
      // Reparto 60/30/10 sobre el coste corregido (espejo de
      // _split: liquidez y fundador truncan, tesorería resto).
      const liquidityUsdc = curveCost > 0n
        ? (usdcCost * 6_000n) / 10_000n : uWord(2);
      const founderUsdc = curveCost > 0n
        ? (usdcCost * 1_000n) / 10_000n : uWord(4);
      const treasuryUsdc = curveCost > 0n
        ? usdcCost - liquidityUsdc - founderUsdc : uWord(3);
      const hex = String(quoteHexes[i] || "0x").replace(/^0x/, "");
      const word = (w: number) =>
        BigInt("0x" + (hex.slice(w * 64, w * 64 + 64) || "0"));
      const costWei = word(1);
      return {
        id: `bank:${index}`,
        gold: weiToGold(goldWei),
        eth: Number(costWei) / 1e18,
        // Bonus equivalente del descuento: 909 bps ≈ +10% de oro,
        // 1667 bps ≈ +20% (el descuento exacto va en discountBps).
        bonusPct: discountBps > 0
          ? Math.round((discountBps / (10_000 - discountBps)) * 100)
          : 0,
        contractIndex: index,
        priceWei: costWei.toString(),
        liquidityWei: word(2).toString(),
        treasuryWei: word(3).toString(),
        founderWei: word(4).toString(),
        spotAfterWei: word(5).toString(),
        discountBps,
        ...(usdcCost > 0n ? {
          usdc: Number(usdcCost) / 1e6,
          priceUsdc: usdcCost.toString(),
          liquidityUsdc: liquidityUsdc.toString(),
          treasuryUsdc: treasuryUsdc.toString(),
          founderUsdc: founderUsdc.toString(),
          ethUsdPrice: uWord(6).toString(),
        } : {}),
      };
    });
    packagesCache = { at: Date.now(), packages };
    return packages;
  })();
  packagesInFlight = promise;
  try {
    return await promise;
  } finally {
    if (packagesInFlight === promise) packagesInFlight = null;
  }
}

/** Estado real del Banco activo en cadena (v0.232): saldo
 *  único, reservas, migración reclamable y GGOLD en wallet
 *  migrable. La V7 ya solo aporta el token legacy. */
export interface EconomyChainState {
  spotEthPerGold: number;
  reserveEth: number;
  reserveGold: number;
  supply: number;
  maxSupply: number;
  totalMinted: number;
  totalBurned: number;
  liquidityEth: number;
  packageMinted: number;
  smelteryMinted: number;
  earnedMinted: number;
  migrationMinted: number;
  burned: number;
  sold: number;
  splitBps: [number, number, number];
  /** GGOLD en wallet (V7 legacy) y allowance al Banco. */
  playerGgold: number;
  playerAllowance: number;
  /** GGOLD del token anterior (mismo token wallet legacy). */
  playerLegacyGgold: number;
  /** Derecho de migración registrado EN EL BANCO y reclamado. */
  migrationEntitlementOnChain: number;
  migrationClaimedOnChain: number;
  migrationRegisteredOnChain: boolean;
  /** ETH REAL en el Banco (balance) y cobertura real. */
  contractEthBalance: number;
  coverageRatio: number | null;
  /** Saldo único del jugador en el Banco (v0.232). */
  bankBalance: number;
  /** Migración registrada en el Banco y aún reclamable. */
  bankMigrationRemaining: number;
  bankMigrationEntitlement: number;
  bankMigrationClaimed: number;
  /** GGOLD en wallet (V7 legacy) migrable al Banco. */
  walletGgold: number;
  /** BankV5 (v0.370): spot en USDC/oro (base 0,005, curva),
   *  pools de liquidez separados y supply del token GGOLD
   *  nuevo que respalda el saldo. Null sin BankV5 activo. */
  spotUsdcPerGold: number | null;
  liquidityEthPool: number | null;
  liquidityUsdcPool: number | null;
  ggoldSupply: number | null;
}

const chainStateInFlight = new Map<string, Promise<EconomyChainState>>();

export function fetchEconomyChainState(
  walletAddress: string,
): Promise<EconomyChainState> {
  const key = walletAddress.toLowerCase();
  const existing = chainStateInFlight.get(key);
  if (existing) return existing;
  const promise = fetchEconomyChainStateInner(walletAddress);
  chainStateInFlight.set(key, promise);
  promise.then(
    () => chainStateInFlight.delete(key),
    () => chainStateInFlight.delete(key),
  );
  return promise;
}

async function fetchEconomyChainStateInner(
  walletAddress: string,
): Promise<EconomyChainState> {
  const bank = activeGoldContract();
  const token = GOLD_PURCHASE_CONFIG.bankWalletGoldTokenAddress;
  // v0.312: las 22 lecturas van en UN lote JSON-RPC (antes 22
  // POST en paralelo al abrir el Banco). Sin wallet, las
  // lecturas del jugador se sustituyen por cero sin pedirlas.
  const bankReads = [
    BANK_SELECTORS.spotPriceWei,
    // BankV5 denomina la curva en USDC: reserva USD en vez
    // de ETH (mismo hueco, valor /1e18 en USD).
    bankV5Active()
      ? BANK_V5_SELECTORS.pricingReserveUsd
      : BANK_SELECTORS.pricingReserveEth,
    BANK_SELECTORS.pricingReserveGold,
    BANK_SELECTORS.totalGoldSupply,
    BANK_SELECTORS.liquidityAccumulatedEth,
    BANK_SELECTORS.totalGoldBought,
    BANK_SELECTORS.totalSmelteryCredited,
    BANK_SELECTORS.totalEarnedCredited,
    BANK_SELECTORS.totalMigrationClaimed,
    BANK_SELECTORS.totalGoldSpent,
    BANK_SELECTORS.totalGoldSold,
    BANK_SELECTORS.coverageBps,
    // BankV4/V5 internalizan los bps (EIP-170): reparto fijo
    // 60/30/10 conocido; no leer getters que no existen.
    ...(bankUsdcActive() ? [] : [
      BANK_SELECTORS.liquidityBps,
      BANK_SELECTORS.treasuryBps,
      BANK_SELECTORS.founderBps,
    ]),
  ].map((data) => ({ to: bank, data }));
  const playerReads = walletAddress
    ? [
        { to: token, data: GGOLD_SELECTORS.balanceOf + addressArg(walletAddress) },
        {
          to: token,
          data: GGOLD_SELECTORS.allowance +
            addressArg(walletAddress) + addressArg(bank),
        },
        { to: bank, data: BANK_SELECTORS.goldBalanceOf + addressArg(walletAddress) },
        { to: bank, data: BANK_SELECTORS.migrationEntitlement + addressArg(walletAddress) },
        { to: bank, data: BANK_SELECTORS.migrationClaimed + addressArg(walletAddress) },
        { to: bank, data: BANK_SELECTORS.migrationRemaining + addressArg(walletAddress) },
      ]
    : [];
  const calls = [
    ...[...bankReads, ...playerReads].map((read) => ({
      method: "eth_call",
      params: [{ to: read.to, data: read.data }, "latest"] as unknown[],
    })),
    { method: "eth_getBalance", params: [bank, "latest"] as unknown[] },
  ];
  const results = await rpcBatch(calls);
  const word = (i: number): bigint => {
    const hex = String(results[i] || "0x").replace(/^0x/, "");
    return BigInt("0x" + (hex.slice(0, 64) || "0"));
  };
  const bankWords = bankReads.map((_, i) => word(i));
  const [
    spot = 0n, reserveEth = 0n, reserveGold = 0n, supply = 0n,
    liquidity = 0n, packageMinted = 0n, smelteryMinted = 0n,
    earnedMinted = 0n, migrationMinted = 0n, burned = 0n,
    sold = 0n, coverageBps = 0n,
  ] = bankWords;
  const [liqBps = 6_000n, treBps = 3_000n, fouBps = 1_000n] =
    bankUsdcActive() ? [] : bankWords.slice(12);
  const playerWord = (i: number): bigint =>
    walletAddress ? word(bankReads.length + i) : 0n;
  const playerGgold = playerWord(0);
  const playerAllowance = playerWord(1);
  const bankBalance = playerWord(2);
  const migEntitlement = playerWord(3);
  const migClaimed = playerWord(4);
  const migRemaining = playerWord(5);
  const contractEthHex = String(results[results.length - 1] || "0x0");
  const contractEthBalance = Number(BigInt(contractEthHex || "0x0")) / 1e18;
  // BankV5: spot USDC, pools separados ETH/USDC y supply del
  // token GGOLD nuevo (respaldo 1:1 del saldo total).
  let spotUsdcPerGold: number | null = null;
  let liquidityEthPool: number | null = null;
  let liquidityUsdcPool: number | null = null;
  let ggoldSupply: number | null = null;
  if (bankV5Active()) {
    try {
      const [spotUsdRaw, poolEth, poolUsdc, supplyToken] =
        await Promise.all([
          // spotPriceUsd, no spotPriceUsdc (v0.395): con la
          // reserva desplegada en 6 decimales, spotPriceUsdc()
          // da 0 («Precio: 0,00 USDC por oro») y el crudo de
          // spotPriceUsd() ya viene en unidades USDC (5019 =
          // 0,005019). Con reserva en 18 decimales el crudo
          // viene en USD-wei y se divide entre 1e18.
          ethCallWord(bank, BANK_V5_SELECTORS.spotPriceUsd),
          ethCallWord(bank, BANK_V5_SELECTORS.availableLiquidityWei),
          ethCallWord(bank, BANK_V5_SELECTORS.availableLiquidityUsdc),
          ethCallWord(
            GOLD_PURCHASE_CONFIG.ggoldTokenAddress,
            GGOLD_SELECTORS.totalSupply,
          ),
        ]);
      spotUsdcPerGold = spotUsdRaw >= 10n ** 12n
        ? Number(spotUsdRaw) / 1e18
        : Number(spotUsdRaw) / 1e6;
      liquidityEthPool = Number(poolEth) / 1e18;
      liquidityUsdcPool = Number(poolUsdc) / 1e6;
      ggoldSupply = weiToGold(supplyToken);
    } catch { /* pools quedan null: la UI no inventa cifras */ }
  }
  return {
    spotEthPerGold: Number(spot) / 1e18,
    reserveEth: Number(reserveEth) / 1e18,
    reserveGold: weiToGold(reserveGold),
    supply: weiToGold(supply),
    maxSupply: 10_000_000,
    totalMinted: weiToGold(
      packageMinted + smelteryMinted + earnedMinted + migrationMinted,
    ),
    totalBurned: weiToGold(burned),
    liquidityEth: Number(liquidity) / 1e18,
    packageMinted: weiToGold(packageMinted),
    smelteryMinted: weiToGold(smelteryMinted),
    earnedMinted: weiToGold(earnedMinted),
    migrationMinted: weiToGold(migrationMinted),
    burned: weiToGold(burned),
    sold: weiToGold(sold),
    splitBps: [Number(liqBps), Number(treBps), Number(fouBps)],
    playerGgold: weiToGold(playerGgold),
    playerAllowance: weiToGold(playerAllowance),
    playerLegacyGgold: weiToGold(playerGgold),
    migrationEntitlementOnChain: weiToGold(migEntitlement),
    migrationClaimedOnChain: weiToGold(migClaimed),
    migrationRegisteredOnChain: migEntitlement > 0n,
    contractEthBalance,
    coverageRatio: supply > 0n ? Number(coverageBps) / 10_000 : null,
    bankBalance: weiToGold(bankBalance),
    bankMigrationRemaining: weiToGold(migRemaining),
    bankMigrationEntitlement: weiToGold(migEntitlement),
    bankMigrationClaimed: weiToGold(migClaimed),
    walletGgold: weiToGold(playerGgold),
    spotUsdcPerGold,
    liquidityEthPool,
    liquidityUsdcPool,
    ggoldSupply,
  };
}

export interface MigrationStatus {
  entitlement: number; claimed: number; remaining: number;
  walletGgold: number; walletGoldLocked: number;
  bankBalance: number; deadline: number;
}
/** Estado de migración para /migration (v0.336): lecturas
 *  on-chain del Banco; sin wallet solo el deadline global. */
export async function fetchMigrationStatus(
  walletAddress: string,
): Promise<MigrationStatus> {
  const bank = activeGoldContract();
  const token = GOLD_PURCHASE_CONFIG.bankWalletGoldTokenAddress;
  const reads: { to: string; data: string }[] = [
    { to: bank, data: BANK_SELECTORS.migrationDeadline },
  ];
  if (/^0x[0-9a-fA-F]{40}$/.test(walletAddress)) {
    reads.push(
      { to: bank, data: BANK_SELECTORS.migrationEntitlement + addressArg(walletAddress) },
      { to: bank, data: BANK_SELECTORS.migrationClaimed + addressArg(walletAddress) },
      { to: bank, data: BANK_SELECTORS.migrationRemaining + addressArg(walletAddress) },
      { to: bank, data: BANK_SELECTORS.walletGoldLocked + addressArg(walletAddress) },
      { to: bank, data: BANK_SELECTORS.goldBalanceOf + addressArg(walletAddress) },
      { to: token, data: GGOLD_SELECTORS.balanceOf + addressArg(walletAddress) },
    );
  }
  const results = await rpcBatch(reads.map((r) => ({
    method: "eth_call", params: [{ to: r.to, data: r.data }, "latest"],
  })));
  const word = (i: number): bigint => {
    const hex = String(results[i] || "0x").replace(/^0x/, "");
    return BigInt("0x" + (hex.slice(0, 64) || "0"));
  };
  const has = reads.length > 1;
  return {
    deadline: Number(word(0)),
    entitlement: has ? weiToGold(word(1)) : 0,
    claimed: has ? weiToGold(word(2)) : 0,
    remaining: has ? weiToGold(word(3)) : 0,
    walletGoldLocked: has ? weiToGold(word(4)) : 0,
    bankBalance: has ? weiToGold(word(5)) : 0,
    walletGgold: has ? weiToGold(word(6)) : 0,
  };
}

/** GGOLD nuevo real en la wallet (una sola lectura): para
 *  mostrar la quema exacta en la ventana de confirmación
 *  antes de firmar la compra (v0.186). */
export async function fetchGgoldBalance(
  walletAddress: string,
): Promise<number> {
  const wei = await ethCallWord(
    GOLD_PURCHASE_CONFIG.bankWalletGoldTokenAddress,
    GGOLD_SELECTORS.balanceOf + addressArg(walletAddress),
  );
  return weiToGold(wei);
}

// ------------------------------------------------------------ Banco
// Contrato Banco GhorzunBank ACTIVO (v0.232): saldo único
// goldBalanceOf, gastar con una firma spendGold (tienda
// hasta 5 ítems, mejoras/nivel 5, premium), reclamar
// migración del oro en juego y migrar el GGOLD en wallet
// entregándolo y bloqueándolo. Comprar/Vender reutilizan
// buyPackage/sellGold contra la dirección del Banco.

/** Saldo único de oro en el Banco; null si aún no está
 *  activo (pendiente de despliegue, v0.223). v0.301: lecturas
 *  concurrentes de la misma wallet comparten una sola llamada
 *  RPC (Banco + tienda + confirmación a la vez ya no triplican
 *  el refetch); sin caché temporal, cada lectura nueva es
 *  fresca para firmar con el saldo real. */
const bankBalanceInFlight = new Map<string, Promise<number | null>>();
export function fetchBankBalance(
  walletAddress: string,
): Promise<number | null> {
  if (!GOLD_PURCHASE_CONFIG.bankActive || !activeGoldContract())
    return Promise.resolve(null);
  const key = walletAddress.toLowerCase();
  const existing = bankBalanceInFlight.get(key);
  if (existing) return existing;
  const promise = ethCallWord(
    activeGoldContract(),
    BANK_SELECTORS.goldBalanceOf + addressArg(walletAddress),
  ).then((wei) => weiToGold(wei));
  bankBalanceInFlight.set(key, promise);
  promise.then(
    () => bankBalanceInFlight.delete(key),
    () => bankBalanceInFlight.delete(key),
  );
  return promise;
}

function requireBankActive(): string {
  if (!GOLD_PURCHASE_CONFIG.bankActive || !activeGoldContract())
    throw new Error("bank_not_deployed");
  return activeGoldContract();
}

/** Gasta oro del saldo único del Banco con una firma
 *  (spendGold): tienda hasta 5 ítems por firma, mejoras y
 *  premium; el gasto quema. Solo con el Banco activo. */
export async function spendGoldOnBank(args: {
  goldAmount: number;
  category: BankSpendCategory;
  itemCount?: number;
  refId: string;
  /** Ronda 14: wallet vinculada a la acción; si la cuenta
   *  cambió tras el modal, no se firma con otra. */
  expectedWallet?: string;
}): Promise<string> {
  assertExpectedWallet(args.expectedWallet);
  const bank = requireBankActive();
  const amountWei = goldToWei(args.goldAmount);
  if (amountWei <= 0n) throw new Error("bad_spend_amount");
  // refId = intención del servidor (uuid): sus 32 hex van en
  // el bytes32 del evento GoldSpent para recuperar la compra.
  // Nunca bytes32 cero (v0.450): el Banco revierte con refId
  // vacío — era el fallo de «liquidar» — así que sin intención
  // se genera un refId único al momento.
  let refHex = args.refId.replace(/-/g, "");
  if (!/^[0-9a-fA-F]{1,64}$/.test(refHex) || /^0+$/.test(refHex)) {
    refHex = typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, "")
      : `${Date.now().toString(16)}${Math.floor(Math.random() * 0xffffffff).toString(16)}`;
  }
  return signEconomyTx(
    bank,
    bankSpendCalldata(
      amountWei, args.category, args.itemCount ?? 1, refHex,
    ),
    0n,
    args.expectedWallet,
  );
}

/** Reclama la migración del oro en juego registrada en el
 *  Banco (una sola vez, al saldo único). Solo activo. */
export async function claimBankMigrationOnChain(
  expectedWallet?: string,
): Promise<string> {
  assertExpectedWallet(expectedWallet);
  return signEconomyTx(
    requireBankActive(), bankClaimMigrationCalldata(), 0n,
    expectedWallet,
  );
}

/** Migra el GGOLD en wallet al Banco: approve exacto si
 *  falta allowance y migrateWalletGold (el token queda
 *  bloqueado en el Banco y se acredita 1:1). Solo activo. */
export async function migrateWalletGoldOnChain(
  goldAmount: number,
  walletAddress: string,
): Promise<string> {
  assertExpectedWallet(walletAddress);
  const bank = requireBankActive();
  const amountWei = goldToWei(goldAmount);
  if (amountWei <= 0n) throw new Error("bad_migration_amount");
  const token = GOLD_PURCHASE_CONFIG.bankWalletGoldTokenAddress;
  const allowance = await ethCallWord(
    token,
    GGOLD_SELECTORS.allowance +
      addressArg(walletAddress) +
      addressArg(bank),
  );
  if (allowance < amountWei) {
    const approveHash = await signEconomyTx(
      token, bankApproveWalletGoldCalldata(amountWei), 0n,
      walletAddress,
    );
    await waitForReceipt(approveHash, 120_000, 1);
  }
  // Tras el approve/recibo la cuenta pudo cambiar: la
  // segunda firma también exige la misma wallet.
  assertExpectedWallet(walletAddress);
  return signEconomyTx(
    bank, bankMigrateWalletGoldCalldata(amountWei), 0n,
    walletAddress,
  );
}

export { BANK_SPEND_CATEGORY };

/** Cotización neta exacta de retiro de la V7 (quoteSell):
 *  ETH que recibiría el jugador ahora por quemar
 *  `goldAmount`, ya cobrado el 30% a tesorería. */
export async function quoteSellGold(goldAmount: number): Promise<number> {
  const wei = await ethCallWord(
    activeGoldContract(),
    BANK_SELECTORS.quoteSellDetailed + goldToWei(goldAmount).toString(16).padStart(64, "0"),
    2,
  );
  return Number(wei) / 1e18;
}

export interface WithdrawQuoteOnChain {
  /** Cotización bruta acotada por respaldo real (ETH). */
  grossEth: number;
  /** Comisión del 30% a tesorería (ETH). */
  feeEth: number;
  /** Neto que recibe el jugador, 70% (ETH). */
  netEth: number;
}

/** Desglose exacto de retiro de la V7 (quoteSellDetailed,
 *  v0.221): bruto, comisión del 30% a tesorería y neto,
 *  leídos de la cadena para mostrarlos antes de confirmar. */
export async function quoteSellDetailedGold(
  goldAmount: number,
): Promise<WithdrawQuoteOnChain> {
  const hex = await rpc<string>("eth_call", [
    {
      to: activeGoldContract(),
      data:
        BANK_SELECTORS.quoteSellDetailed +
        goldToWei(goldAmount).toString(16).padStart(64, "0"),
    },
    "latest",
  ]);
  const words = String(hex || "0x").replace(/^0x/, "");
  const word = (i: number) =>
    Number(BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"))) / 1e18;
  return { grossEth: word(0), feeEth: word(1), netEth: word(2) };
}

/** Estima el gas antes de abrir la wallet (v0.473): si la
 *  transacción revertiría (tope diario, pausa, saldo), se
 *  avisa en claro sin abrir la wallet con comisión «--» y
 *  Confirmar desactivado. Si el RPC no responde, se firma
 *  sin límite explícito y estima la wallet. */
async function estimateGasLimit(
  to: string, data: string, value: bigint,
  expectedWallet?: string,
): Promise<bigint | undefined> {
  // Ronda 14: ni estimar gas con otra cuenta: abortar
  // antes de cualquier RPC/firma si la wallet cambió.
  assertExpectedWallet(expectedWallet);
  const from = currentWalletAddress();
  if (!from) return undefined;
  try {
    const hex = await rpc<string>("eth_estimateGas", [{
      from, to, data, value: `0x${value.toString(16)}`,
    }]);
    const estimate = BigInt(hex);
    if (estimate <= 0n) return undefined;
    return (estimate * 125n) / 100n + 5_000n;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/0xa4875a49/.test(message)) throw new Error("spend_daily_cap");
    if (/0x1dc930eb/.test(message)) throw new Error("insufficient_gold");
    if (/0x9e87fac8/.test(message)) throw new Error("bank_paused");
    if (/execution reverted/i.test(message))
      throw new Error(`tx_would_revert: ${message}`);
    return undefined;
  }
}

async function signEconomyTx(
  to: string, data: string, value: bigint = 0n,
  expectedWallet?: string,
): Promise<string> {
  try {
    // Ronda 14: wallet esperada hasta el final. Se exige
    // antes de estimar gas y otra vez tras estimar, justo
    // antes de enviar: cambiar de cuenta tras el modal de
    // confirmación no firma el gasto/venta/paquete de la
    // partida A con la wallet B.
    assertExpectedWallet(expectedWallet);
    const gasLimit = await estimateGasLimit(
      to, data, value, expectedWallet);
    assertExpectedWallet(expectedWallet);
    return await sendWalletTransaction({ to, data, value, gasLimit });
  } catch (error) {
    const detail = walletErrorDetail(error);
    if (detail === "user_rejected") throw new Error("signing_rejected");
    if (detail === "no_wallet_provider" || detail === "request_pending")
      throw new Error(`signing_unavailable: ${detail}`);
    throw error;
  }
}

/** Vende oro del saldo único del Banco (v0.232): sellGold
 *  con minNetOut = neto exacto de quoteSellDetailed leído
 *  ahora (30% a tesorería; si el precio se mueve, revierte y
 *  no se debita nada). Sin approve: el oro ya está en el
 *  contrato. Devuelve hash y desglose. */
export async function sellGoldOnChain(
  goldAmount: number,
  walletAddress: string,
  confirmedNetEth?: number,
): Promise<{ hash: string; ethOut: number; grossEth: number; feeEth: number }> {
  assertExpectedWallet(walletAddress);
  const amountWei = goldToWei(goldAmount);
  if (amountWei <= 0n) throw new Error("bad_sell_amount");
  const quote = await quoteSellDetailedGold(goldAmount);
  // v0.460 (run-7 #93): mínimo = neto confirmado -1%; si la
  // cotización fresca cae más, no se firma a otro precio.
  if (confirmedNetEth && quote.netEth < confirmedNetEth * 0.99)
    throw new Error("sell_price_moved");
  const minNet = confirmedNetEth
    ? Math.max(quote.netEth * 0.999, confirmedNetEth * 0.99)
    : quote.netEth;
  const minNetOutWei = BigInt(Math.round(minNet * 1e18));
  if (minNetOutWei <= 0n) throw new Error("bad_sell_quote");
  const hash = await signEconomyTx(
    requireBankActive(),
    sellGoldCalldata(amountWei, minNetOutWei),
    0n,
    walletAddress,
  );
  return {
    hash, ethOut: quote.netEth,
    grossEth: quote.grossEth, feeEth: quote.feeEth,
  };
}

export interface WithdrawQuoteUsdc {
  grossUsdc: number;
  feeUsdc: number;
  netUsdc: number;
  /** Neto exacto en unidades USDC (6 decimales). */
  netUnits: bigint;
}

/** Desglose exacto de venta en USDC (Banco USDC activo).
 *  Con BankV5 el bruto se recalcula desde las reservas
 *  (v0.395, misma escala detectada que en la compra):
 *  quoteSellDetailedUsdc devuelve 0 con la reserva
 *  desplegada en 6 decimales. Espejo del contrato: bruto =
 *  mín(50% de la curva, parte proporcional del pool USDC),
 *  comisión 30% a tesorería. El minNetOut al firmar sale de
 *  aquí, así que una venta a 0 revierte en vez de regalar
 *  el oro. */
export async function quoteSellDetailedUsdcGold(
  goldAmount: number,
): Promise<WithdrawQuoteUsdc> {
  if (!bankUsdcActive()) throw new Error("usdc_not_active");
  const contract = activeGoldContract();
  const goldWei = goldToWei(goldAmount);
  const calls = [
    BANK_V4_SELECTORS.quoteSellDetailedUsdc +
      goldWei.toString(16).padStart(64, "0"),
    ...(bankV5Active() ? [
      BANK_V5_SELECTORS.pricingReserveUsd,
      BANK_SELECTORS.pricingReserveGold,
      BANK_SELECTORS.totalGoldSupply,
      BANK_V5_SELECTORS.unclaimedMigration,
      BANK_V5_SELECTORS.availableLiquidityUsdc,
    ] : []),
  ];
  const results = await rpcBatch(calls.map((data) => ({
    method: "eth_call",
    params: [{ to: contract, data }, "latest"],
  }))) as string[];
  const wordOf = (hex: string | undefined, i = 0) =>
    BigInt("0x" + (String(hex || "0x").replace(/^0x/, "")
      .slice(i * 64, i * 64 + 64) || "0"));
  let gross = wordOf(results[0], 0);
  let fee = wordOf(results[0], 1);
  let net = wordOf(results[0], 2);
  if (bankV5Active() && goldWei > 0n) {
    const reserveUsdRaw = wordOf(results[1]);
    const reserveGoldWei = wordOf(results[2]);
    const denominator = wordOf(results[3]) + wordOf(results[4]);
    const poolUsdc = wordOf(results[5]);
    if (reserveUsdRaw > 0n && reserveGoldWei > 0n) {
      const curveGrossRaw = (reserveUsdRaw * goldWei) /
        (reserveGoldWei + goldWei);
      const curveCap = (curveGrossRaw / 2n) /
        reserveUsdDivisor(reserveUsdRaw);
      const proRata = denominator === 0n
        ? 0n : (poolUsdc * goldWei) / denominator;
      gross = curveCap < proRata ? curveCap : proRata;
      fee = (gross * 3_000n) / 10_000n;
      net = gross - fee;
    }
  }
  return {
    grossUsdc: Number(gross) / 1e6,
    feeUsdc: Number(fee) / 1e6,
    netUsdc: Number(net) / 1e6,
    netUnits: net,
  };
}

/** Vende oro del Banco cobrando USDC (BankV5): mismo 30% a
 *  tesorería y topes compartidos con la venta ETH. */
export async function sellGoldUsdcOnChain(
  goldAmount: number,
  confirmedNetUsdc?: number,
  expectedWallet?: string,
): Promise<{ hash: string; usdcOut: number; grossUsdc: number; feeUsdc: number }> {
  assertExpectedWallet(expectedWallet);
  const amountWei = goldToWei(goldAmount);
  if (amountWei <= 0n) throw new Error("bad_sell_amount");
  const quote = await quoteSellDetailedUsdcGold(goldAmount);
  if (quote.netUnits <= 0n) throw new Error("bad_sell_quote");
  if (confirmedNetUsdc && quote.netUsdc < confirmedNetUsdc * 0.99)
    throw new Error("sell_price_moved");
  const minUnits = confirmedNetUsdc
    ? BigInt(Math.floor(confirmedNetUsdc * 0.99 * 1e6))
    : quote.netUnits;
  const hash = await signEconomyTx(
    requireBankActive(),
    sellGoldUsdcCalldata(amountWei, minUnits > quote.netUnits ? quote.netUnits : minUnits),
    0n,
    expectedWallet,
  );
  return {
    hash, usdcOut: quote.netUsdc,
    grossUsdc: quote.grossUsdc, feeUsdc: quote.feeUsdc,
  };
}

/** Compra un paquete pagando USDC (BankV5): approve exacto
 *  si falta allowance y buyPackageUsdc con maxCost/minGold
 *  de la cotización mostrada. Puede pedir dos firmas. */
export async function payGoldPackageUsdc(
  pkg: GoldPackage,
  walletAddress: string,
  referrer = "",
): Promise<string> {
  assertExpectedWallet(walletAddress);
  if (!bankUsdcActive()) throw new Error("usdc_not_active");
  const cost = usdcAmountUnits(pkg);
  const allowance = await ethCallWord(
    GOLD_PURCHASE_CONFIG.usdcAddress,
    GGOLD_SELECTORS.allowance +
      addressArg(walletAddress) + addressArg(activeGoldContract()),
  );
  if (allowance < cost) {
    // v0.593: allowance no cero se sube con
    // increaseAllowance (sin approve race).
    const approveHash = await signEconomyTx(
      GOLD_PURCHASE_CONFIG.usdcAddress,
      allowance > 0n
        ? "0x39509351" + addressArg(activeGoldContract()) +
          uintArgBig(cost - allowance)
        : approveUsdcCalldata(cost),
      0n,
      walletAddress,
    );
    await waitForReceipt(approveHash, 120_000, 1);
  }
  assertExpectedWallet(walletAddress);
  const hash = await signEconomyTx(
    activeGoldContract(),
    buyPackageUsdcCalldata(pkg, referrer),
    0n,
    walletAddress,
  );
  savePendingGoldPurchase({
    txHash: hash,
    packageId: `bank-usdc:${pkg.contractIndex ?? 0}`,
    at: Date.now(),
  });
  return hash;
}

/** Reclama la migración registrada en el Banco (v0.232,
 *  p. ej. los 16 de oro en juego del jugador): claimMigration
 *  acredita el importe entero a tu saldo único, una sola
 *  vez. Devuelve el hash. */
export async function claimMigrationOnChain(
  goldAmount: number,
  walletAddress: string,
): Promise<string> {
  void goldAmount;
  assertExpectedWallet(walletAddress);
  return claimBankMigrationOnChain(walletAddress);
}

/** Gasta oro del saldo único del Banco de una vez al
 *  comprar (v0.232): una firma spendGold (tienda hasta 5
 *  ítems, mejoras/nivel 5, premium) debita y quema; sin
 *  approve. `opts.refId` es la intención del servidor y va
 *  en el evento para recuperar la entrega. Devuelve el
 *  hash; el llamador espera el recibo y lo registra en el
 *  servidor (verifyEconomyTx). */
export async function burnGoldOnChain(
  kind: "item" | "upgrade",
  goldAmount: number,
  walletAddress: string,
  opts?: {
    category?: BankSpendCategory;
    itemCount?: number;
    refId?: string;
    expectedWallet?: string;
  },
): Promise<string> {
  const expectedWallet = opts?.expectedWallet ?? walletAddress;
  assertExpectedWallet(expectedWallet);
  return spendGoldOnBank({
    goldAmount,
    category: opts?.category ??
      (kind === "item" ? BANK_SPEND_CATEGORY.item : BANK_SPEND_CATEGORY.upgrade),
    itemCount: opts?.itemCount ?? 1,
    refId: opts?.refId ?? "",
    expectedWallet,
  });
}

/** Firma buyPackage en el Banco activo (v0.232): acredita el
 *  oro a tu saldo único con descuento de paquete grande y reparte
 *  60/30/10 (5% al referidor desde tesorería). maxCostWei es
 *  la cotización exacta mostrada. Devuelve el hash. */
export async function payGoldPackage(
  pkg: GoldPackage,
  walletAddress: string,
  referrer = "",
): Promise<string> {
  assertExpectedWallet(walletAddress);
  const hash = await signEconomyTx(
    activeGoldContract(),
    buyPackageCalldata(pkg, referrer),
    ethAmountWei(pkg),
    walletAddress,
  );
  savePendingGoldPurchase({ txHash: hash, packageId: pkg.id, at: Date.now() });
  return hash;
}

/** Espera el recibo on-chain (poll acotado). Lanza con el hash
 *  en el mensaje si revierte o tarda demasiado: el pago puede
 *  verificarse después desde el historial/pendiente. */
export async function waitForReceipt(
  txHash: string,
  timeoutMs = 120_000,
  confirmations = 3,
): Promise<void> {
  const started = Date.now();
  for (;;) {
    // v0.509: cada lectura del recibo va acotada a 8 s; antes
    // rpc() podía probar 3 endpoints x 2 rondas x 12 s y el
    // plazo de espera ni se revisaba hasta que volviera, así
    // que la compra parecía colgada minutos sin confirmarse.
    const receipt = await Promise.race([
      rpc<{ status?: string; blockNumber?: string } | null>(
        "eth_getTransactionReceipt", [txHash],
      ).catch(() => null),
      new Promise<null>((r) => window.setTimeout(() => r(null), 8_000)),
    ]);
    if (receipt) {
      if (receipt.status !== "0x1")
        throw new Error(`tx_reverted: ${txHash}`);
      // Confirmaciones seguras (v0.206): 3 incluyendo el
      // bloque del recibo, igual que exige el servidor antes
      // de acreditar. El approve usa 1 para no frenar la firma.
      if (confirmations <= 1) return;
      const block = Number(BigInt(receipt.blockNumber ?? "0x0"));
      const latestHex = await rpc<string>("eth_blockNumber", [])
        .catch(() => "0x0");
      const latest = Number(BigInt(latestHex || "0x0"));
      if (block > 0 && latest - block + 1 >= confirmations) return;
    }
    if (Date.now() - started > timeoutMs)
      throw new Error(`tx_pending_timeout: ${txHash}`);
    await new Promise((r) => window.setTimeout(r, 1_500));
  }
}

// ------------------------------------------------------- /api/gold

// v0.314 (menos consumo Vercel): lecturas idénticas en vuelo
// comparten una sola petición (historial al entrar + al abrir
// el Banco a la vez ya no duplica la llamada).
const goldReadInFlight = new Map<string, Promise<Record<string, unknown>>>();
const GOLD_READ_ACTIONS = new Set(["history", "bankStatus", "tradeInventory"]);

// Ronda 13: wallet esperada por la acción (la partida
// vinculada). Si la cuenta cambió entre preparar la
// acción de A y enviarla, no se envía con el token de B:
// acreditaría sync/inventario/comercio a la cuenta nueva.
function assertExpectedWallet(expectedWallet?: string): void {
  // Ronda 15: una wallet esperada vacía también aborta;
  // antes "" pasaba como «sin expectativa» y la acción de
  // la partida A podía enviarse con el token de B.
  if (expectedWallet !== undefined &&
      (!expectedWallet ||
        currentWalletAddress().toLowerCase() !==
          expectedWallet.toLowerCase()))
    throw new Error("stale_session");
}

async function callGoldApi(
  action: string,
  extra: Record<string, unknown> = {},
  expectedWallet?: string,
): Promise<Record<string, unknown>> {
  assertExpectedWallet(expectedWallet);
  if (GOLD_READ_ACTIONS.has(action)) {
    const key = `${currentWalletAddress() ?? ""}:${action}:${JSON.stringify(extra)}`;
    const pending = goldReadInFlight.get(key);
    if (pending) return pending;
    const promise = callGoldApiOnce(action, extra, expectedWallet)
      .finally(() => goldReadInFlight.delete(key));
    goldReadInFlight.set(key, promise);
    return promise;
  }
  return callGoldApiOnce(action, extra, expectedWallet);
}

async function callGoldApiOnce(
  action: string,
  extra: Record<string, unknown> = {},
  expectedWallet?: string,
): Promise<Record<string, unknown>> {
  assertExpectedWallet(expectedWallet);
  const token = getWalletToken();
  if (!token) throw new Error("no_session");
  const walletAtCall = currentWalletAddress();
  // Migración de la cuenta anterior (login por correo): se
  // reclama una vez y el servidor mueve saldo/compras a esta
  // wallet; al confirmarlo se borra el rastro local.
  const legacy = legacyClaim();
  if (legacy) extra = { ...extra, legacyUserId: legacy.userId, legacyWallet: legacy.wallet, legacyProof: legacy.proof };
  const controller = new AbortController();
  // v0.509: el operador firma Y espera el recibo en el
  // servidor (hasta ~20 s) tras preparar la tx; con el corte
  // genérico de 30 s el cliente abortaba antes de que el
  // servidor confirmara y la compra quedaba «sin confirmar»
  // aunque la tx ya estaba minada. Esa acción tiene 50 s.
  const timeoutMs = action === "operatorBurnIntent" ? 50_000 : 30_000;
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(GOLD_API_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, ...extra }),
    });
  } catch (error) {
    throw new Error(
      controller.signal.aborted
        ? `timeout_${timeoutMs / 1000}s: el servidor de compras no respondió`
        : `network_error: ${error instanceof Error ? error.message : String(error)}`,
    );
  } finally {
    window.clearTimeout(timer);
  }
  let data: Record<string, unknown> | null = null;
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }
  if (!res.ok || !data || data.ok !== true) {
    // Sesión caducada/revocada (v0.350): cerrar la local para
    // que la UI pida reconectar en vez de fallar en silencio.
    if (res.status === 401 &&
        currentWalletAddress() === walletAtCall) expireWalletSession();
    throw new Error(
      typeof data?.error === "string" ? data.error : `http_${res.status}`,
    );
  }
  // v0.460 (run-7 #81): respuesta de otra wallet no se aplica.
  if (currentWalletAddress() !== walletAtCall)
    throw new Error("stale_session");
  assertExpectedWallet(expectedWallet);
  if (data.legacyMigrated === true) confirmLegacyMigration("gold");
  return data;
}

function parsePurchases(raw: unknown): GoldPurchase[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (p): p is Record<string, unknown> =>
        !!p && typeof p === "object" && typeof p.txHash === "string",
    )
    .map((p) => ({
      txHash: String(p.txHash),
      packageId: String(p.packageId ?? ""),
      gold: Number(p.gold) || 0,
      eth: Number(p.eth) || 0,
      usdc: Number(p.usdc) || 0,
      verifiedAt: Number(p.verifiedAt) || 0,
      applied: p.applied === true,
    }))
    .sort((a, b) => b.verifiedAt - a.verifiedAt);
}

function parseEconomy(raw: unknown): GoldEconomyServerState | null {
  if (!raw || typeof raw !== "object") return null;
  const e = raw as Record<string, unknown>;
  return {
    migrationEntitlement:
      typeof e.migrationEntitlement === "number"
        ? e.migrationEntitlement
        : null,
    migrationMinted: Number(e.migrationMinted) || 0,
    pendingBurnItem: Number(e.pendingBurnItem) || 0,
    pendingBurnUpgrade: Number(e.pendingBurnUpgrade) || 0,
    pendingSmelteryMint: Number(e.pendingSmelteryMint) || 0,
    smelteryMintedOnChain: Number(e.smelteryMintedOnChain) || 0,
    smelteryMintInFlight: Number(e.smelteryMintInFlight) || 0,
    lastSmelteryMint: (() => {
      const m = e.lastSmelteryMint as Record<string, unknown> | null;
      return m && typeof m === "object" &&
        typeof m.txHash === "string" && /^0x[0-9a-fA-F]{64}$/.test(m.txHash)
        ? {
            amount: Number(m.amount) || 0,
            txHash: m.txHash,
            at: Number(m.at) || 0,
          }
        : null;
    })(),
    burnedOnChain: Number(e.burnedOnChain) || 0,
    earnedEntitlement: Number(e.earnedEntitlement) || 0,
    earnedMinted: Number(e.earnedMinted) || 0,
    nettedBurn: Number(e.nettedBurn) || 0,
    ggoldBalance:
      typeof e.ggoldBalance === "number" ? e.ggoldBalance : null,
    legacyGgoldBalance:
      typeof e.legacyGgoldBalance === "number" ? e.legacyGgoldBalance : null,
    soldOnChain: Number(e.soldOnChain) || 0,
    legacyBurnedVerified: Number(e.legacyBurnedVerified) || 0,
    startCredit: Number(e.startCredit) || 0,
    burnGate: e.burnGate === true,
    bankBalance:
      typeof e.bankBalance === "number" ? e.bankBalance : null,
    bankMigrationRemaining: Number(e.bankMigrationRemaining) || 0,
    walletGoldMigrated: Number(e.walletGoldMigrated) || 0,
    consumptionDebited: Number(e.consumptionDebited) || 0,
    bankPurchasedGold: Number(e.bankPurchasedGold) || 0,
  };
}

/** Historial de compras verificadas del jugador (servidor).
 *  Ronda 15: wallet esperada obligatoria. */
export async function fetchGoldHistory(
  expectedWallet: string,
): Promise<GoldHistory> {
  const data = await callGoldApi("history", {}, expectedWallet);
  const serverNow = Number(data.serverNow) || Date.now();
  const purchases = parsePurchases(data.purchases);
  return {
    purchases,
    ledger: parsePurchaseLedger(data.purchaseLedger),
    movements: parseGoldMovements(data.goldMovements),
    startCreditAvailable: Number(data.startCreditAvailable) || 0,
    earnedUncredited: Number(data.earnedUncredited) || 0,
    economy: parseEconomy(data.economy),
    balance: typeof data.balance === "number" ? data.balance : null,
    serverNow,
    nextResetAt: Number(data.nextResetAt) || nextUtcResetMs(serverNow),
  };
}

/** Registra en el servidor una quema (o mint del operador) ya
 *  confirmada en cadena. Idempotente por hash. v0.206: el
 *  flag `immediate` declarado por el cliente ya no manda;
 *  con `intentId` la quema paga esa intención emitida por el
 *  servidor (y no salda la cola vieja), y sin intención solo
 *  salda cola pendiente hasta su importe. */
export async function verifyEconomyTx(
  txHash: string,
  opts: { intentId?: string; legacyBurn?: boolean } | undefined,
  // Ronda 15: wallet esperada obligatoria en todo verify.
  expectedWallet: string,
): Promise<GoldEconomyServerState | null> {
  const data = await callGoldApi("verifyEconomyTx", {
    txHash,
    ...(opts?.intentId ? { intentId: opts.intentId } : {}),
    ...(opts?.legacyBurn ? { legacyBurn: true } : {}),
  }, expectedWallet);
  return parseEconomy(data.economy);
}

// ------------------------------------------------- intención de quema
// v0.206: antes de firmar una compra con oro, el servidor
// emite una intención con el descriptor de entrega. Si el
// juego se cierra tras quemar y antes de entregar, la
// intención queda reclamable y al volver se entrega una sola
// vez (la partida marca el id aplicado en la misma
// actualización que entrega).

export type BurnDescriptor =
  | { type: "build"; cell: number; roomType: string }
  | { type: "upgrade"; cell: number; roomType: string; level: number }
  | { type: "rerollCandidates" }
  | { type: "reviveGold"; orcId: number }
  | { type: "finishTrain"; orcId: number }
  | { type: "buyItem"; itemId: string; qty: number; orcs?: number }
  | { type: "rerollMissions"; period: "daily" | "weekly" }
  | { type: "templeBlessing" }
  | { type: "renamePlayer"; name: string }
  | { type: "accelerateDig"; cell: number; remaining?: number }
  | { type: "floorBreak"; floor: number; orcIds: number[] }
  | { type: "trade"; listingId: string; seller: string;
      itemId: string; priceGold: number };

export interface BurnIntent {
  id: string;
  kind: "burnItem" | "burnUpgrade";
  amount: number;
  onChainAmount: number;
  descriptor: BurnDescriptor;
  status: "issued" | "burned" | "no_burn_required" | "claimed" | "cancelled";
  createdAt: number;
  expiresAt: number;
  txHash: string | null;
  /** Saldo real del Banco leído por el servidor al emitir
   *  la intención (v0.257); null si no pudo leerlo. */
  bankBalance?: number | null;
  /** Resto respaldado por el saldo del Banco que hoy no se
   *  puede firmar por el tope diario (v0.473): queda como
   *  quema pendiente y se liquida después. */
  deferredBurn: number;
  /** Ronda 12: el servidor ya no entrega diferido sin
   *  débito previo. deferredPrepaid = parte diferida ya
   *  debitada; deferredUnpaid = importe exacto que falta
   *  autorizar/pagar con 1 solo clic para poder reclamar;
   *  deferredRemaining = resto diferido total sin liquidar.
   *  claimBurnIntent puede responder deferred_one_click_
   *  required / deferred_one_click_allowance / deferred_
   *  insufficient_balance / deferred_daily_cap y la
   *  intención queda sin reclamar (no caduca ni se poda si
   *  pagó diferido) hasta pagar y reintentar el claim. */
  deferredPrepaid: number;
  deferredUnpaid: number;
  deferredRemaining: number;
  /** Ronda 13: el servidor envió los campos diferido. Con
   *  campos presentes deferredUnpaid manda exacto (0 = ya
   *  pagado, no pedir fallback deferredRemaining/Burn);
   *  sin campos (servidor viejo) cabe estimar. */
  deferredFieldsPresent?: boolean;
  /** ID exacto de lo comprado/mejorado (v0.483), solo BD. */
  subjectId: string;
  /** 1 solo clic (v0.494): el operador puede firmar este
   *  gasto con spendGoldFor contra la autorización onchain
   *  del jugador; sin firmar cada vez. */
  oneClick: boolean;
  /** Interruptor 1 solo clic activo en servidor (v0.508):
   *  si está activo pero la autorización no cubre el gasto
   *  (tope alcanzado), el cliente pide una firma para
   *  aumentar el tope y reintenta la compra. */
  oneClickEnabled?: boolean;
  /** Autorización onchain restante al emitir (oro). */
  oneClickAllowance?: number | null;
}

function parseBurnIntent(raw: unknown): BurnIntent | null {
  if (!raw || typeof raw !== "object") return null;
  const i = raw as Record<string, unknown>;
  if (typeof i.id !== "string" || !i.descriptor ||
      typeof i.descriptor !== "object") return null;
  return {
    id: i.id,
    kind: i.kind === "burnUpgrade" ? "burnUpgrade" : "burnItem",
    amount: Number(i.amount) || 0,
    onChainAmount: Number(i.onChainAmount) || 0,
    descriptor: i.descriptor as BurnDescriptor,
    status: (typeof i.status === "string"
      ? i.status
      : "issued") as BurnIntent["status"],
    createdAt: Number(i.createdAt) || 0,
    expiresAt: Number(i.expiresAt) || 0,
    txHash: typeof i.txHash === "string" ? i.txHash : null,
    deferredBurn: Math.max(0, Number(i.deferredBurn) || 0),
    deferredPrepaid: Math.max(0, Number(i.deferredPrepaid) || 0),
    deferredUnpaid: Math.max(0, Number(i.deferredUnpaid) || 0),
    deferredRemaining: Math.max(0, Number(i.deferredRemaining) || 0),
    deferredFieldsPresent:
      "deferredUnpaid" in i || "deferredRemaining" in i ||
      "deferredPrepaid" in i || "deferredBurn" in i,
    subjectId: typeof i.subjectId === "string" ? i.subjectId : "",
    oneClick: i.oneClick === true,
  };
}

export async function createBurnIntent(args: {
  kind: "burnItem" | "burnUpgrade";
  amount: number;
  onChainAmount: number;
  descriptor: BurnDescriptor;
}, expectedWallet?: string): Promise<BurnIntent> {
  const data = await callGoldApi(
    "burnIntent", { ...args }, expectedWallet);
  const intent = parseBurnIntent(data.intent);
  if (!intent) throw new Error("bad_burn_intent_response");
  // El servidor decide cuánto se firma del Banco con su
  // lectura real del saldo (v0.257): onChainAmount de la
  // intención manda sobre la estimación del cliente.
  intent.bankBalance =
    typeof data.bankBalance === "number" ? data.bankBalance : null;
  intent.oneClickEnabled = data.oneClickEnabled === true;
  intent.oneClickAllowance =
    typeof data.oneClickAllowance === "number"
      ? data.oneClickAllowance : null;
  return intent;
}

export async function fetchBurnIntents(
  expectedWallet?: string,
): Promise<BurnIntent[]> {
  const data = await callGoldApi("burnIntents", {}, expectedWallet);
  return Array.isArray(data.intents)
    ? data.intents
        .map(parseBurnIntent)
        .filter((i): i is BurnIntent => i !== null)
    : [];
}

export async function claimBurnIntent(
  intentId: string, expectedWallet?: string,
): Promise<void> {
  await callGoldApi("claimBurnIntent", { intentId }, expectedWallet);
}

export async function cancelBurnIntent(
  intentId: string, expectedWallet?: string,
): Promise<void> {
  await callGoldApi("cancelBurnIntent", { intentId }, expectedWallet)
    .catch(() => undefined);
}

// ------------------------------------------------------------ 1 solo clic
// v0.494 (Banco nuevo con operador): el jugador autoriza una
// vez onchain (setSpendAllowance) eligiendo tope entre
// 1.000, 2.000, 5.000 y 10.000 (v0.519; BankV7 solo acepta
// esos importes) y el operador firma los gastos
// (spendGoldFor) sin firma por gasto. La autorización vive
// en el Banco con operador activo: BankV7 si está desplegado
// (tope diario 10.000), si no BankV6 (2.000/día).

export interface OneClickState {
  enabled: boolean;
  /** Banco con operador activo en servidor (BankV7 o V6). */
  bankV6Active: boolean;
  /** BankV7 (tope diario 10.000) activo en servidor. */
  bankV7Active: boolean;
  /** Tope diario de gasto del Banco activo (oro/día). */
  spendDailyCapGold: number;
  /** Solo si el flag volviera a true; el BankV6 fresco
   *  (v0.505) nace con minter y respalda el saldo ya. */
  bankV6MinterPending: boolean;
  /** Autorización onchain restante (oro); null sin BankV6. */
  allowance: number | null;
  operator: string;
  operatorReady: boolean;
}

function parseOneClick(data: Record<string, unknown>): OneClickState {
  return {
    enabled: data.enabled === true,
    bankV6Active: data.bankV6Active === true,
    bankV7Active: data.bankV7Active === true || bankV7Active(),
    spendDailyCapGold: typeof data.spendDailyCapGold === "number"
      ? data.spendDailyCapGold : spendDailyCapGold(),
    bankV6MinterPending: data.bankV6MinterPending === true ||
      bankV6MinterPending(),
    allowance: typeof data.allowance === "number" ? data.allowance : null,
    operator: typeof data.operator === "string" ? data.operator : "",
    operatorReady: data.ready === true,
  };
}

export async function fetchOneClick(
  expectedWallet?: string,
): Promise<OneClickState> {
  return parseOneClick(
    await callGoldApi("oneClick", {}, expectedWallet));
}

export async function setOneClickEnabled(
  enabled: boolean, expectedWallet?: string,
): Promise<OneClickState> {
  return parseOneClick(await callGoldApi(
    "setOneClick", { enabled }, expectedWallet));
}

/** Autorización onchain restante leída del Banco con
 *  operador activo, BankV7 o BankV6 (oro). */
export async function fetchSpendAllowanceOnChain(
  walletAddress: string,
): Promise<number | null> {
  if (!operatorBankActive()) return null;
  const wei = await ethCallWord(
    operatorBankAddress(),
    BANK_V6_SELECTORS.spendAllowance + addressArg(walletAddress),
  );
  return weiToGold(wei);
}

/** Firma setSpendAllowance: una sola firma autoriza al
 *  operador hasta `goldAmount` de oro; 0 revoca. */
export async function setSpendAllowanceOnChain(
  goldAmount: number,
  expectedWallet?: string,
): Promise<string> {
  assertExpectedWallet(expectedWallet);
  if (!operatorBankActive()) throw new Error("bank_v6_not_deployed");
  // setSpendAllowance existe en BankV6/BankV7; en BankV7
  // solo acepta los topes elegibles 1k/2k/5k/10k o 0.
  return signEconomyTx(
    operatorBankAddress(),
    bankSetSpendAllowanceCalldata(goldToWei(Math.max(0, goldAmount))),
    0n,
    expectedWallet,
  );
}

/** El operador firma spendGoldFor por esta intención (1 solo
 *  clic) y devuelve el hash; la intención queda quemada en
 *  servidor. Si falla, el cliente NO firma con la wallet
 *  (v0.506): avisa y no se cobra nada, o recupera la tx en
 *  vuelo por la intención. */
export async function operatorBurnIntent(
  intentId: string, expectedWallet?: string,
): Promise<string> {
  const data = await callGoldApi(
    "operatorBurnIntent", { intentId }, expectedWallet);
  const hash = typeof data.txHash === "string" ? data.txHash : "";
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash))
    throw new Error("operator_burn_failed");
  return hash;
}

// Inventario comerciable servidor (v0.255): procedencia
// verificada para escrow; equipar/usar debita, desequipar
// libera. legacy=true: ítem anterior sin procedencia.
/** Ronda 17 (MEDIA): ¿el fallo es un rechazo DEFINITIVO del
 *  servidor (la acción no se aplicó ni se aplicará) o
 *  ambiguo (red/timeout/5xx/429: pudo aplicarse y perderse
 *  la respuesta)? Solo el definitivo limpia el tombstone de
 *  decremento y revierte el decremento local; el ambiguo lo
 *  conserva. Códigos desconocidos = ambiguo (fail-closed).
 *  Ronda 18 (ALTA): stale_session/no_session/session_revoked
 *  y todo http_4xx genérico son AMBIGUOS post-proceso: el
 *  servidor pudo consumir/escrowar para la wallet A y la
 *  cuenta cambió en vuelo (callGoldApi lanza stale_session
 *  DESPUÉS de una respuesta ok), o un 4xx de un proxy/gateway
 *  pudo llegar tras procesar. Clasificarlos definitivos
 *  revertía el decremento, borraba tombstone/pending y la
 *  copia resucitaba vendible. Solo códigos de validación
 *  concretos, que el servidor emite ANTES de procesar y que
 *  confirman que no consumió/escrowó, son definitivos. */
export function isDefinitiveTradeRejection(
  error: unknown,
): boolean {
  const message =
    error instanceof Error ? error.message : String(error);
  const code = message.split(":")[0]?.trim() ?? "";
  return /^(bad_item|bad_price|too_many_listings|listing_cap|escrow_conflict|no_escrow|own_listing|not_yours|listing_gone|listing_reserved|listing_settling|too_many_reserves|item_not_in_server_inventory|no_ledger|already_in_clan|bad_clan_name|clan_cap|clan_name_taken|clan_gone|clan_full|payment_required|payment_already_used)$/.test(code);
}
/** Ronda 18 (MEDIA): ¿se puede cancelar una intención de
 *  quema y borrar su entrega pendiente tras este error?
 *  Solo con rechazo definitivo probado SIN tx: el usuario
 *  rechazó la firma (no salió tx) o el servidor confirma
 *  que la intención sigue emitida sin hash y el código es
 *  de validación previa (saldo/tope/pausa/allowance). Todo
 *  fallo ambiguo (operador, timeout, red, http_*, mint_*,
 *  stale_session: la tx pudo emitirse y quemar el oro)
 *  conserva intención y pending recuperables; cancelar ahí
 *  quemaba el oro sin entrega ni registro. */
export function isDefinitiveBurnCancel(
  error: unknown,
  server?: { status?: string; txHash?: string | null } | null,
): boolean {
  if (server?.txHash) return false;
  if (server?.status && server.status !== "issued") return false;
  const message =
    error instanceof Error ? error.message : String(error);
  const code = message.split(":")[0]?.trim() ?? "";
  if (/signing_rejected|user rejected|rejected the request/i.test(message))
    return true;
  // Sin confirmación del servidor de que no hay tx, solo el
  // rechazo de firma del usuario prueba que no salió nada.
  if (!server) return false;
  return /^(insufficient_gold|insufficient|burn_intent_uncovered|one_click_allowance|spend_daily_cap|cap_exceeded|bank_paused|bad_burn_intent|burn_intent_expired)$/.test(code);
}
export async function inventoryConsume(
  itemId: string, equip: boolean,
  // Ronda 12: id del intento generado y persistido por el
  // cliente ANTES de enviar. Si la respuesta se pierde, el
  // reintento reutiliza el mismo id para que el servidor
  // pueda deduplicar el consumo en vez de debitar otra
  // copia. (Servidor sin dedupe: lo ignora; el cliente no
  // reintenta solo tras un fallo de red.)
  clientConsumeId?: string,
  expectedWallet?: string,
): Promise<{ consumed: boolean; legacy: boolean; consumeId?: string }> {
  const data = await callGoldApi("inventoryConsume", {
    itemId, equip,
    ...(clientConsumeId ? { clientConsumeId } : {}),
  }, expectedWallet);
  return { consumed: data.consumed === true,
    legacy: data.legacy === true,
    consumeId: typeof data.consumeId === "string" ? data.consumeId : undefined };
}
/** Libera SOLO el consumo indicado (ronda 12): el cliente
 *  guarda el consumeId al equipar y lo pasa al desequipar/
 *  desterrar, para no liberar una copia puesta distinta.
 *  Ronda 15: consumeId OBLIGATORIO. Sin id exacto
 *  (equipo legacy) el servidor liberaba «una copia» y un
 *  reintento tras respuesta perdida liberaba otra:
 *  duplicación. El equipo legacy nunca se debitó con
 *  consumeId; al desequipar basta la sync de conteos.
 *  El servidor libera una sola vez por consumeId: si la
 *  respuesta se pierde, el reintento devuelve released:false
 *  con alreadyReleased:true, que es definitivo (ya se
 *  liberó), no un fallo reintentable. */
export async function inventoryRelease(
  itemId: string, consumeId: string, expectedWallet: string,
): Promise<{
  released: boolean; legacy?: boolean; alreadyReleased?: boolean;
}> {
  if (!consumeId) throw new Error("consume_id_required");
  const data = await callGoldApi("inventoryRelease",
    { itemId, consumeId }, expectedWallet);
  return { released: data.released === true, legacy: data.legacy === true,
    alreadyReleased: data.alreadyReleased === true };
}
/** Sincroniza la mochila + equipo puesto con el servidor
 *  (v0.289): la primera vez migra los ítems legacy que ya
 *  tenías (una sola vez, con topes) y después acredita lo
 *  ganado en armería, laboratorio, bienvenida, cajas o
 *  botín para poder venderlo en comercio. La tienda ya
 *  acreditaba al comprar; esto cubre el resto. */
export async function syncTradeInventory(
  inventory: Record<string, number>,
  equipped: Record<string, number>,
  opts?: {
    clientSyncId?: string;
    expectedWallet?: string;
    // Ronda 16: la sync declara conteos ABSOLUTOS. El
    // llamador debe haber esperado a que el decremento
    // (consumido/equipado/en escrow) conste en BD y haber
    // anotado su tombstone antes de declarar; declarar
    // desde una copia vieja resucitaba la copia vendible.
    dbPersisted?: boolean;
  },
): Promise<{
  inventory: Record<string, number>;
  equipped: Record<string, number>;
  creditedItems: number;
  migrated: boolean;
  // Ronda 20: acreditado POR ÍTEM en esta sync y si la
  // cuenta aún no tiene progreso servidor que permita
  // acreditar (progressRequired). El consumo legacy solo
  // se acepta si la sync acreditó la copia o la cuenta
  // no puede acreditar todavía; sin esto, un ítem recién
  // ganado sin sincronizar se usaba en dos dispositivos
  // y ambos legacy conservaban el efecto.
  credited: Record<string, number>;
  progressRequired: boolean;
}> {
  // Ronda 13: clientSyncId persistido por snapshot de
  // conteos en App.tsx y reutilizado en reintentos del
  // mismo snapshot; antes nacía uno nuevo en cada envío
  // y un reenvío tras respuesta perdida no deduplicaba.
  if (!opts?.dbPersisted)
    throw new Error("trade_sync_db_not_persisted");
  const clientSyncId = opts?.clientSyncId ??
    (typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `inv-${Date.now()}-${Math.floor(Math.random() * 1e9)}`);
  const data = await callGoldApi("syncTradeInventory",
    { inventory, equipped, clientSyncId }, opts?.expectedWallet);
  return {
    inventory: (data.inventory ?? {}) as Record<string, number>,
    equipped: (data.equipped ?? {}) as Record<string, number>,
    creditedItems: Number(data.creditedItems) || 0,
    migrated: data.migrated === true,
    credited: (data.credited ?? {}) as Record<string, number>,
    progressRequired: data.progressRequired === true,
  };
}
export async function fetchTradeInventory(
  expectedWallet?: string,
): Promise<{
  inventory: Record<string, number>; equipped: Record<string, number>;
}> {
  const data = await callGoldApi("tradeInventory", {}, expectedWallet);
  return {
    inventory: (data.inventory ?? {}) as Record<string, number>,
    equipped: (data.equipped ?? {}) as Record<string, number>,
  };
}

// Entrega pendiente guardada localmente antes de firmar: si
// se cierra tras firmar pero antes de guardar el hash, la
// recuperación busca la quema en el historial de cadena.
const BURN_DELIVERY_KEY = "ghorzun-burn-delivery-v1";

export interface PendingBurnDelivery {
  intentId: string;
  descriptor: BurnDescriptor;
  kind: "burnItem" | "burnUpgrade";
  amount: number;
  onChainAmount: number;
  wallet: string;
  createdAt: number;
  txHash?: string;
}

export function savePendingBurnDelivery(p: PendingBurnDelivery) {
  try {
    const list = loadPendingBurnDeliveries()
      .filter((x) => x.intentId !== p.intentId);
    window.localStorage.setItem(
      BURN_DELIVERY_KEY, JSON.stringify([...list, p]), // Ronda 18: sin recorte de entregas pagadas
    );
  } catch {
    // La intención del servidor sigue reclamable sin esto.
  }
}

export function loadPendingBurnDeliveries(): PendingBurnDelivery[] {
  try {
    const raw = window.localStorage.getItem(BURN_DELIVERY_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return Array.isArray(parsed)
      ? parsed.filter(
          (p): p is PendingBurnDelivery =>
            !!p && typeof p === "object" &&
            typeof (p as PendingBurnDelivery).intentId === "string",
        )
      : [];
  } catch {
    return [];
  }
}

export function clearPendingBurnDelivery(intentId: string) {
  try {
    const list = loadPendingBurnDeliveries()
      .filter((p) => p.intentId !== intentId);
    if (list.length)
      window.localStorage.setItem(BURN_DELIVERY_KEY, JSON.stringify(list));
    else window.localStorage.removeItem(BURN_DELIVERY_KEY);
  } catch {
    // Nada que limpiar.
  }
}

// Quema inmediata confirmada en cadena cuyo registro en el
// servidor falló (red): se guarda el hash para reintentarlo
// al volver. El saldo ya es coherente sin el registro (la
// sincronización recorta por el GGOLD real), pero registrarla
// deja el quemado total del servidor exacto e idempotente.
const BURN_VERIFY_KEY = "ghorzun-burn-verify-v1";

export function savePendingBurnVerify(txHash: string) {
  try {
    const list = loadPendingBurnVerifies();
    if (!list.includes(txHash))
      window.localStorage.setItem(
        BURN_VERIFY_KEY, JSON.stringify([...list, txHash]), // Ronda 18: sin recorte
      );
  } catch {
    // Sin almacenamiento: el saldo sigue coherente por sync.
  }
}

export function loadPendingBurnVerifies(): string[] {
  try {
    const raw = window.localStorage.getItem(BURN_VERIFY_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return Array.isArray(parsed)
      ? parsed.filter((h): h is string => typeof h === "string")
      : [];
  } catch {
    return [];
  }
}

export function clearPendingBurnVerify(txHash: string) {
  try {
    const list = loadPendingBurnVerifies().filter((h) => h !== txHash);
    if (list.length)
      window.localStorage.setItem(BURN_VERIFY_KEY, JSON.stringify(list));
    else window.localStorage.removeItem(BURN_VERIFY_KEY);
  } catch {
    // Nada que limpiar.
  }
}

/** Pide al servidor verificar el pago y acreditar el paquete.
 *  Reintenta mientras la transacción aún no se ve confirmada;
 *  cualquier otro error se devuelve tal cual (con el hash en la
 *  UI para soporte) y NO se acredita nada. */
export async function verifyGoldPurchase(
  txHash: string,
  packageId: string,
  // Ronda 15: wallet esperada obligatoria; verificar la
  // compra de A con el token de B la acreditaría a B.
  expectedWallet: string,
): Promise<GoldPurchase> {
  assertExpectedWallet(expectedWallet);
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const data = await callGoldApi(
        "verify", { txHash, packageId }, expectedWallet);
      const purchase = parsePurchases([data.purchase])[0];
      if (!purchase) throw new Error("bad_server_response");
      return purchase;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      const retryable =
        lastError.message.startsWith("tx_not_found") ||
        lastError.message.startsWith("tx_pending") ||
        lastError.message.startsWith("rpc_");
      if (!retryable) throw lastError;
      await new Promise((r) => window.setTimeout(r, 4_000));
    }
  }
  throw lastError ?? new Error("verify_failed");
}

/** Confirma al servidor que la partida ya aplicó el oro de esta
 *  compra (idempotencia: nunca se suma dos veces). */
export async function confirmGoldApplied(
  txHash: string,
  // Ronda 15: wallet esperada obligatoria en la confirmación.
  expectedWallet: string,
): Promise<void> {
  await callGoldApi("confirmApplied", { txHash }, expectedWallet);
}

/** Registra la intención de compra en el servidor ANTES de
 *  firmar. Sin límite diario (v0.158): el servidor solo valida
 *  el paquete y la sesión. */
export async function registerGoldIntent(
  packageId: string,
  // Ronda 15: wallet esperada obligatoria en la intención
  // de compra (antes se registraba con la cuenta que
  // estuviera conectada al enviar).
  expectedWallet: string,
): Promise<void> {
  await callGoldApi("intent", { packageId }, expectedWallet);
}

export interface GoldSyncResult {
  /** Eco del syncId enviado (ronda 12), si el servidor lo
   *  devuelve; null si aún no deduplica por syncId. */
  syncId: string | null;
  /** Saldo autoritativo del servidor tras sincronizar. */
  balance: number;
  /** Primera sincronización: saldo registrado como inicial. */
  initial: boolean;
  creditedEarned: number;
  /** Gasto neteado contra ganado aún sin acreditar (v0.350). */
  nettedPendingEarned: number;
  appliedSpent: number;
  /** Mint de Fundición aceptado por el servidor en esta sync
   *  (tope diario); el resto sigue pendiente en la partida. */
  acceptedSmelteryMint: number;
  /** Mint de Fundición confirmado en cadena en esta sync
   *  (v0.210): importe minteado y hash para el explorador. */
  smelteryMint: {
    amount: number;
    txHash: string;
    explorerUrl: string;
    queuedRemaining: number;
  } | null;
  /** Error del mint (v0.210): no se acreditó ni se descontó
   *  el acumulado; sigue reclamable. */
  smelteryMintError: string | null;
  /** Quema neteada contra derecho sin mintear en esta sync. */
  nettedBurn: number;
  /** Reclamo calculado (GGOLD + derecho - quema) y GGOLD real. */
  claimBalance: number | null;
  ggoldBalance: number | null;
  /** Saldo único en el Banco tras sincronizar (v0.232). */
  bankBalance: number | null;
  /** Consumo automático liquidado en esta sync (neteado o
   *  debitado del Banco por el operator). */
  consumptionSettled: number;
  restitutionCredited: number;
  /** Oro ganado acreditado aún sin entrar al Banco (v0.313):
   *  parte del saldo visible; sin sumarlo la cifra bajaba
   *  sola en cada sync al acreditarse en fracciones. */
  earnedUncredited: number;
  /** Oro inicial no redimible disponible (v0.313). */
  startCreditAvailable: number;
  /** Movimientos fuera de cadena (v0.313) para el historial. */
  movements: GoldMovement[];
  /** Crédito de oro ganado al Banco en esta sync, si lo hubo. */
  earnedCredit: { amount: number; txHash: string } | null;
  economy: GoldEconomyServerState | null;
  /** Recortes de plausibilidad de recursos (hierro imposible). */
  clamp: Record<string, number>;
  serverNow: number;
  nextResetAt: number;
}

/** Sincroniza el libro mayor de oro con el servidor (v0.134):
 *  envía lo ganado/gastado desde la última sincronización y
 *  recibe el saldo autoritativo. Editar la partida ya no da
 *  oro: el servidor acredita lo ganado con tope por tiempo. */
export async function syncGoldBalance(args: {
  clientBalance: number;
  pendingEarned: number;
  pendingSpent: number;
  /** Economía V5 (v0.184): colas pendientes de la partida. */
  pendingBurnItem: number;
  pendingBurnUpgrade: number;
  /** Consumo automático pendiente (v0.232): upkeep nv5 y
   *  robo, para debitarlo del Banco vía operator. */
  pendingConsumptionUpkeep?: number;
  pendingConsumptionSteal?: number;
  pendingRestitution?: number;
  pendingSmelteryMint: number;
  /** Reclamo de Fundición (v0.209): solo con claim explícito y
   *  >= 1 oro el servidor acepta/mintea; sin claim, la
   *  producción solo se acumula en la partida. */
  smelteryClaim?: boolean;
  /** Id idempotente del claim (v0.210): repetirlo nunca
   *  mintea dos veces; se conserva hasta respuesta definitiva. */
  smelteryClaimId?: string;
  /** Id idempotente de ESTA sincronización (ronda 12): el
   *  cliente lo genera y persiste con los importes exactos
   *  antes de enviar y lo reutiliza hasta respuesta
   *  definitiva, para que una respuesta perdida no
   *  re-acredite lo pendiente al reenviar. */
  syncId?: string;
  snapshot: Record<string, unknown>;
  /** Ronda 13: wallet vinculada esperada; no viaja al
   *  servidor, solo impide enviar con token de otra. */
  expectedWallet?: string;
}): Promise<GoldSyncResult> {
  const { expectedWallet, ...body } = args;
  const data = await callGoldApi(
    "syncBalance", { ...body }, expectedWallet);
  const serverNow = Number(data.serverNow) || Date.now();
  return {
    syncId: typeof data.syncId === "string" ? data.syncId : null,
    balance: Number(data.balance) || 0,
    initial: data.initial === true,
    creditedEarned: Number(data.creditedEarned) || 0,
    nettedPendingEarned: Number(data.nettedPendingEarned) || 0,
    appliedSpent: Number(data.appliedSpent) || 0,
    acceptedSmelteryMint: Number(data.acceptedSmelteryMint) || 0,
    smelteryMint: (() => {
      const m = data.smelteryMint as Record<string, unknown> | null;
      return m && typeof m === "object" &&
        typeof m.txHash === "string" && /^0x[0-9a-fA-F]{64}$/.test(m.txHash)
        ? {
            amount: Number(m.amount) || 0,
            txHash: m.txHash,
            explorerUrl: typeof m.explorerUrl === "string"
              ? m.explorerUrl
              : explorerTxUrl(m.txHash),
            queuedRemaining: Number(m.queuedRemaining) || 0,
          }
        : null;
    })(),
    smelteryMintError:
      typeof data.smelteryMintError === "string" && data.smelteryMintError
        ? data.smelteryMintError
        : null,
    nettedBurn: Number(data.nettedBurn) || 0,
    claimBalance:
      typeof data.claimBalance === "number" ? data.claimBalance : null,
    ggoldBalance:
      typeof data.ggoldBalance === "number" ? data.ggoldBalance : null,
    bankBalance:
      typeof data.bankBalance === "number" ? data.bankBalance : null,
    consumptionSettled: Number(data.consumptionSettled) || 0,
    restitutionCredited: Number(data.restitutionCredited) || 0,
    earnedUncredited: Number(data.earnedUncredited) || 0,
    startCreditAvailable: Number(data.startCreditAvailable) || 0,
    movements: parseGoldMovements(data.goldMovements),
    earnedCredit: (() => {
      const c = data.earnedCredit as Record<string, unknown> | null;
      return c && typeof c === "object" &&
        typeof c.txHash === "string" && /^0x[0-9a-fA-F]{64}$/.test(c.txHash)
        ? { amount: Number(c.amount) || 0, txHash: c.txHash }
        : null;
    })(),
    economy: parseEconomy(data.economy),
    clamp:
      data.clamp && typeof data.clamp === "object"
        ? (data.clamp as Record<string, number>)
        : {},
    serverNow,
    nextResetAt: Number(data.nextResetAt) || nextUtcResetMs(serverNow),
  };
}

// ------------------------------------------------------------ Banco
// Historial del Banco (v0.196; v0.232 sobre GhorzunBank):
// transacciones reales leídas de la cadena (eth_getLogs por
// tramos, el RPC público limita el rango) del Banco activo
// —compra, venta con su 30%, gasto, consumo, ganancia,
// fundición y migración— más las de las economías anteriores
// legacy (V7, V6 y V5) para no perder el historial previo.
// Las compras antiguas vienen del servidor y se fusionan en
// la UI deduplicando por hash.

export type BankTxKind =
  | "compra" | "gasto_item" | "gasto_mejora" | "gasto_premium"
  | "gasto_otro" | "retiro" | "migracion" | "fundicion"
  | "ganancia" | "consumo";

export interface BankTransaction {
  kind: BankTxKind;
  /** Oro de la transacción (decimal). */
  gold: number;
  /** ETH pagado (compra) o neto recibido (retiro); null en gastos. */
  eth: number | null;
  /** Retiro: cotización bruta y comisión a tesorería (ETH).
   *  En retiros V5 históricos la comisión real fue 1%; en
   *  V6/V7 es 30% y el evento la trae explícita. */
  grossEth?: number | null;
  feeEth?: number | null;
  /** Compra/venta USDC de BankV4 (6 decimales ya a número). */
  usdc?: number | null;
  grossUsdc?: number | null;
  feeUsdc?: number | null;
  txHash: string;
  /** Instante del bloque (ms); 0 si el RPC no lo dio. */
  at: number;
  blockNumber: number;
  logIndex: number;
  /** Contrato que emitió el evento (caché/dedupe v0.505). */
  source?: string;
}

const BANK_TOPICS: Record<string, BankTxKind> = {
  // PackagePurchased(address,uint8,uint256,uint256,uint256,uint256,uint256,uint256,address,uint256)
  "0x24bcf35801492deaaffe02d2f0b29bb969a344dc941a5896bceb646cd3060e86": "compra",
  // GoldSold(address,uint256,uint256,uint256) V5 (comisión 1%)
  "0x90e95ce8f311b71e262a84727f7d03aea76594213202e4c1d47d281f001db71a": "retiro",
  // GoldSold(address,uint256,uint256,uint256,uint256,uint256)
  // V6/V7: bruto, comisión 30% a tesorería y neto explícitos.
  "0xd7b6ba0a3a9d00ddd37c58e435fc2644bbae4a3a03438ffdd08fa9ea723bf1d2": "retiro",
  // GoldBurnedForItem(address,uint256)
  "0x8b2997cc6fdd0835707d778bdb391d1bc3694be74e8becf9e2cd6d1a74107928": "gasto_item",
  // GoldBurnedForUpgrade(address,uint256)
  "0x477fe202426d048cf4f1aabd9a49a4a35b9ca16eb78675ede09409002e0c339d": "gasto_mejora",
  // MigrationClaimed(address,uint256,uint256): reclamo de la
  // migración 1:1 en el token nuevo (v0.221 V7 entregando el
  // legacy; v0.208 V6).
  "0xdc119af32a8db82f48d6cf3d8347399c4253fb47b8313c43afd4af6243b4a54c": "migracion",
  // SmelteryGoldMinted(address,uint256,uint256,uint256): mint
  // de la Fundición al reclamar (v0.210), firmado por el
  // operator en la economía activa (V7 desde v0.221).
  "0x57d2340f8ce345f35336c52d6d8171c4d91d678ecaec46faf1ccbb5fa1ee0c00": "fundicion",
  // GoldBurnedForUpkeep / GoldBurnedForSteal(address,uint256)
  "0x4c32dfcd5a149658cf4cce2cf786b22c38c2df730cff9c890c6a218f1ccd9bdd": "gasto_otro",
  "0x6cd4f6e5804bf883864fccb792f0f186dfd194e6afacc3f8a519e41c208e4fdd": "gasto_otro",
  // Contrato Banco GhorzunBank (v0.223, sin desplegar; los
  // topics quedan listos para la activación 0.232). Compra,
  // venta y reclamo de migración reutilizan los eventos de
  // arriba (misma firma); estos son los nuevos:
  // GoldSpent(address,uint256,uint8,uint8,bytes32,uint256)
  // categoría en word(1): 0 ítem, 1 mejora, 2 premium.
  "0x5d01d31e79cc83c26cc02da515cb9dc595914df5aa3e9faef5e70ced66705539": "gasto_otro",
  // GoldConsumed(address,uint256,uint8,bytes32,uint256)
  "0xa9338b3d56c5060d6a0eb1109c48f4aac5eebc7d519da68ba0d60c6a4d778ae4": "consumo",
  // SmelteryGoldCredited(address,uint256,uint256,uint256,bytes32)
  "0xda56a158e4ec48a86af012aaa002fc228e3a862bc733cb6bd1e0372fe554e77e": "fundicion",
  // EarnedGoldCredited(address,uint256,uint256,bytes32)
  "0xa5fadd55ede449fc4f616b91e00fecd63059a3ffc1b037c199216ea3a5318272": "ganancia",
  // WalletGoldMigrated(address,uint256,uint256)
  "0x61fc3ab6683db601a0f55ec0f2f163e546d2a22c8ba1d3bf8508c8eafc15e37b": "migracion",
  // BankV4 (v0.360, sin desplegar): compra/venta en USDC.
  // PackagePurchasedUsdc(address,uint8,uint256,uint256,uint256,uint256,uint256,uint256,address,uint256,uint256)
  "0x1927284c4f16f80428cacc663f1908f7920a37ca03a9d2a35b26163b0841d8fa": "compra",
  // GoldSoldUsdc(address,uint256,uint256,uint256,uint256,uint256,uint256)
  "0xefb2164090baedd49757dce22712caf557b4ac3c41c101fa0fbbd41bce343c0a": "retiro",
};

interface ChainLog {
  topics?: string[];
  data?: string;
  blockNumber?: string;
  blockTimestamp?: string;
  transactionHash?: string;
  logIndex?: string;
}

async function bankLogsRange(
  address: string,
  from: number,
  to: number,
  playerTopic: string,
): Promise<ChainLog[]> {
  try {
    return await rpc<ChainLog[]>("eth_getLogs", [{
      address,
      fromBlock: `0x${from.toString(16)}`,
      toBlock: `0x${to.toString(16)}`,
      topics: [Object.keys(BANK_TOPICS), playerTopic],
    }]);
  } catch (error) {
    // RPC con rango máximo menor: partir el tramo y reintentar.
    const message = error instanceof Error ? error.message : String(error);
    if (to > from && /range|too many|limit|exceed/i.test(message)) {
      const mid = Math.floor((from + to) / 2);
      const [a, b] = await Promise.all([
        bankLogsRange(address, from, mid, playerTopic),
        bankLogsRange(address, mid + 1, to, playerTopic),
      ]);
      return [...a, ...b];
    }
    throw error;
  }
}

/** Todas las transacciones del Banco de esta wallet: el
 *  Banco activo más las economías anteriores legacy, de la
 *  más reciente a la más antigua.
 *  v0.505 (historial lento en el teléfono): antes cada
 *  apertura escaneaba TODA la cadena desde el despliegue
 *  de cada economía legacy (~80 eth_getLogs en tandas de
 *  4). Ahora el historial se cachea en el dispositivo por
 *  wallet y fuente (localStorage): se pinta al instante
 *  desde caché y solo se escanea el delta de bloques
 *  nuevo, con los tramos en paralelo (8 a la vez, del más
 *  reciente al más antiguo) y pintado progresivo vía
 *  onPartial. La primera vez sigue escaneando todo, pero
 *  las filas aparecen en cuanto llega el primer tramo. */
const BANK_HISTORY_CACHE_KEY = "ghorzun-bank-history-v1:";

interface BankHistoryCache {
  sources: Record<string, { to: number; txs: BankTransaction[] }>;
}

function readBankHistoryCache(wallet: string): BankHistoryCache {
  try {
    const raw = window.localStorage.getItem(
      BANK_HISTORY_CACHE_KEY + wallet.toLowerCase());
    if (!raw || raw.length > 4_000_000) return { sources: {} };
    const parsed = JSON.parse(raw) as BankHistoryCache;
    if (!parsed || typeof parsed !== "object" ||
        !parsed.sources || typeof parsed.sources !== "object")
      return { sources: {} };
    for (const entry of Object.values(parsed.sources)) {
      if (!entry || typeof entry.to !== "number" ||
          !Array.isArray(entry.txs)) return { sources: {} };
      entry.txs = entry.txs.filter((tx) =>
        tx && typeof tx.txHash === "string" &&
        typeof tx.gold === "number" &&
        typeof tx.blockNumber === "number");
    }
    return parsed;
  } catch {
    return { sources: {} };
  }
}

function writeBankHistoryCache(
  wallet: string, cache: BankHistoryCache,
): void {
  try {
    window.localStorage.setItem(
      BANK_HISTORY_CACHE_KEY + wallet.toLowerCase(),
      JSON.stringify(cache));
  } catch {
    // Sin espacio: el historial se vuelve a escanear.
  }
}

function parseBankLog(
  log: ChainLog, source: string,
): BankTransaction | null {
  let kind = BANK_TOPICS[(log.topics?.[0] ?? "").toLowerCase()];
  if (!kind || !log.transactionHash ||
      !/^0x[0-9a-fA-F]{64}$/.test(log.transactionHash)) return null;
  const words = String(log.data ?? "0x").replace(/^0x/, "");
  const word = (i: number) =>
    BigInt("0x" + (words.slice(i * 64, i * 64 + 64) || "0"));
  // GoldSpent del Banco: la categoría (word 1) decide la
  // etiqueta gasto ítems / mejoras / premium.
  if (
    (log.topics?.[0] ?? "").toLowerCase() ===
    "0x5d01d31e79cc83c26cc02da515cb9dc595914df5aa3e9faef5e70ced66705539"
  ) {
    const category = Number(word(1));
    kind = category === 0
      ? "gasto_item"
      : category === 1
        ? "gasto_mejora"
        : category === 2
          ? "gasto_premium"
          : "gasto_otro";
  }
  const topic = (log.topics?.[0] ?? "").toLowerCase();
  const isV6Sell = // V6/V7: mismo evento con desglose 30%
    topic ===
    "0xd7b6ba0a3a9d00ddd37c58e435fc2644bbae4a3a03438ffdd08fa9ea723bf1d2";
  const isUsdc =
    topic ===
      "0x1927284c4f16f80428cacc663f1908f7920a37ca03a9d2a35b26163b0841d8fa" ||
    topic ===
      "0xefb2164090baedd49757dce22712caf557b4ac3c41c101fa0fbbd41bce343c0a";
  const netEth = isUsdc
    ? null
    : kind === "retiro"
      ? Number(word(isV6Sell ? 3 : 1)) / 1e18
      : kind === "compra"
        ? Number(word(1)) / 1e18
        : null;
  return {
    kind,
    gold: weiToGold(word(0)),
    eth: netEth,
    grossEth: !isUsdc && kind === "retiro"
      ? isV6Sell
        ? Number(word(1)) / 1e18
        : (netEth ?? 0) / 0.99
      : null,
    feeEth: !isUsdc && kind === "retiro"
      ? isV6Sell
        ? Number(word(2)) / 1e18
        : (netEth ?? 0) / 0.99 - (netEth ?? 0)
      : null,
    usdc: isUsdc
      ? Number(word(kind === "retiro" ? 3 : 1)) / 1e6
      : null,
    grossUsdc: isUsdc && kind === "retiro"
      ? Number(word(1)) / 1e6 : null,
    feeUsdc: isUsdc && kind === "retiro"
      ? Number(word(2)) / 1e6 : null,
    txHash: log.transactionHash,
    at: log.blockTimestamp
      ? Number(BigInt(log.blockTimestamp)) * 1000
      : 0,
    blockNumber: Number(BigInt(log.blockNumber ?? "0x0")),
    logIndex: Number(BigInt(log.logIndex ?? "0x0")),
    source,
  };
}

const sortBankTxs = (txs: BankTransaction[]): BankTransaction[] =>
  [...txs].sort(
    (a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex,
  );

export async function fetchBankTransactions(
  walletAddress: string,
  onPartial?: (txs: BankTransaction[]) => void,
): Promise<BankTransaction[]> {
  if (!/^0x[0-9a-fA-F]{40}$/.test(walletAddress)) return [];
  const playerTopic =
    "0x" + "0".repeat(24) + walletAddress.slice(2).toLowerCase();
  // Banco activo + economías anteriores legacy: el
  // historial no se pierde al cambiar de token/Banco.
  const sources: [string, number][] = [
    ...(GOLD_PURCHASE_CONFIG.bankActive && GOLD_PURCHASE_CONFIG.bankAddress
      ? [[
          GOLD_PURCHASE_CONFIG.bankAddress,
          GOLD_PURCHASE_CONFIG.bankDeployBlock,
        ] as [string, number]]
      : []),
    // BankV7 (v0.519, tope diario 10.000): al activarse su
    // historial se fusiona con el de BankV6/BankV5 legacy.
    ...(bankV7Active()
      ? [[
          GOLD_PURCHASE_CONFIG.bankV7Address,
          GOLD_PURCHASE_CONFIG.bankV7DeployBlock,
        ] as [string, number]]
      : []),
    // BankV6 fresco (v0.505): su historial se fusiona con
    // el de BankV5 legacy.
    ...(bankV6Active()
      ? [[
          GOLD_PURCHASE_CONFIG.bankV6Address,
          GOLD_PURCHASE_CONFIG.bankV6DeployBlock,
        ] as [string, number]]
      : []),
    // BankV5 (v0.394): legacy tras BankV6. Nunca BankV4:
    // nunca se activó y su
    // bloque 0 escanearía toda la cadena.
    ...(bankV5Active()
      ? [[
          GOLD_PURCHASE_CONFIG.bankV5Address,
          GOLD_PURCHASE_CONFIG.bankV5DeployBlock,
        ] as [string, number]]
      : bankUsdcActive()
        ? [[
            GOLD_PURCHASE_CONFIG.bankV4Address,
            GOLD_PURCHASE_CONFIG.bankV4DeployBlock,
          ] as [string, number]]
        : []),
    [GOLD_PURCHASE_CONFIG.v7EconomyAddress, GOLD_PURCHASE_CONFIG.v7EconomyDeployBlock],
    [GOLD_PURCHASE_CONFIG.v6EconomyAddress, GOLD_PURCHASE_CONFIG.v6EconomyDeployBlock],
    [GOLD_PURCHASE_CONFIG.v5EconomyAddress, GOLD_PURCHASE_CONFIG.v5EconomyDeployBlock],
  ];
  const cache = readBankHistoryCache(walletAddress);
  const byKey = new Map<string, BankTransaction>();
  const keyOf = (tx: BankTransaction) =>
    `${tx.source ?? ""}|${tx.txHash.toLowerCase()}|${tx.logIndex}`;
  for (const [address] of sources) {
    const entry = cache.sources[address.toLowerCase()];
    if (entry) for (const tx of entry.txs) byKey.set(keyOf(tx), tx);
  }
  // Pintado instantáneo desde caché mientras llega el delta.
  if (onPartial && byKey.size > 0)
    onPartial(sortBankTxs([...byKey.values()]));
  const latestHex = await rpc<string>("eth_blockNumber", []);
  const latest = Number(BigInt(latestHex || "0x0"));
  // v0.336 (bajo 112): latest implausible se rechaza.
  if (!Number.isFinite(latest) || latest <= 0 || latest > 500_000_000)
    throw new Error("bad_latest_block");
  const CHUNK = 45_000;
  const ranges: [string, number, number][] = [];
  const scannedTo = new Map<string, number>();
  for (const [address, start] of sources) {
    const cachedTo =
      cache.sources[address.toLowerCase()]?.to ?? start - 1;
    const from0 = Math.max(start, cachedTo + 1);
    scannedTo.set(address.toLowerCase(), Math.max(cachedTo, latest));
    for (let from = from0; from <= latest; from += CHUNK)
      ranges.push([address, from, Math.min(latest, from + CHUNK - 1)]);
  }
  // Del tramo más reciente al más antiguo: la primera
  // página (10 filas) se pinta sin esperar el escaneo
  // completo de las economías legacy.
  ranges.sort((a, b) => b[1] - a[1]);
  let next = 0;
  let lastEmitted = byKey.size;
  const worker = async (): Promise<void> => {
    while (next < ranges.length) {
      const range = ranges[next++];
      if (!range) return;
      const [address, a, b] = range;
      const part = await bankLogsRange(address, a, b, playerTopic);
      if (!Array.isArray(part) || part.length > 10_000)
        throw new Error("too_many_logs");
      for (const log of part) {
        const tx = parseBankLog(log, address.toLowerCase());
        if (tx) byKey.set(keyOf(tx), tx);
      }
      if (byKey.size > 20_000) throw new Error("too_many_logs");
      if (onPartial && byKey.size !== lastEmitted) {
        lastEmitted = byKey.size;
        onPartial(sortBankTxs([...byKey.values()]));
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(8, ranges.length) }, worker),
  );
  const txs = sortBankTxs([...byKey.values()]);
  // Fecha de bloque para los logs sin blockTimestamp (RPC
  // sin ese campo): una lectura por bloque distinto, en
  // paralelo acotado; queda cacheada para la próxima vez.
  const missing = [...new Set(
    txs.filter((tx) => tx.at === 0).map((tx) => tx.blockNumber),
  )];
  if (missing.length > 0) {
    const stamps = new Map<number, number>();
    let cursor = 0;
    const stampWorker = async (): Promise<void> => {
      while (cursor < missing.length) {
        const block = missing[cursor++];
        if (block === undefined) return;
        try {
          const found = await rpc<{ timestamp?: string } | null>(
            "eth_getBlockByNumber",
            [`0x${block.toString(16)}`, false],
          );
          if (found?.timestamp)
            stamps.set(block, Number(BigInt(found.timestamp)) * 1000);
        } catch {
          // Sin fecha: la fila muestra solo el tipo y el hash.
        }
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(8, missing.length) }, stampWorker),
    );
    for (const tx of txs)
      if (tx.at === 0) tx.at = stamps.get(tx.blockNumber) ?? 0;
  }
  // Guardar caché por fuente con su bloque escaneado: la
  // próxima apertura solo pide el delta.
  for (const [address] of sources) {
    const lower = address.toLowerCase();
    cache.sources[lower] = {
      to: scannedTo.get(lower) ?? latest,
      txs: txs.filter((tx) => tx.source === lower),
    };
  }
  writeBankHistoryCache(walletAddress, cache);
  return txs;
}
