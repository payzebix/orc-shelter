// Ghorzun — cliente de la tienda de oro en ETH Sepolia
// (v0.146, Base Sepolia testnet: 1 oro = 0,005 ETH de faucet;
// cada paquete, máximo 1 compra por wallet y día UTC, tope
// total de 240 de oro comprado al día).
//
// Flujo seguro: el cliente firma el pago nativo en ETH con la
// wallet de extensión del navegador (directo, sin WalletConnect
// ni servidor de terceros) y espera el recibo; el oro se
// acredita SOLO cuando el servidor propio (/api/gold en el
// despliegue de Vercel, como /api/referrals) verifica la
// transacción on-chain: recibo exitoso, destino (contrato de
// cobro si está desplegado, si no la tesorería), monto exacto
// del paquete en wei y remitente = wallet autenticada por la
// firma de sesión. Idempotente por hash: el mismo
// hash nunca acredita dos veces (el servidor guarda la compra y
// la partida guarda los hashes ya aplicados). El límite diario
// también lo aplica el servidor por cuenta autenticada: una
// segunda compra del mismo paquete el mismo día UTC se rechaza
// sin acreditar (error daily_limit), aunque el pago exista; la
// tienda avisa antes de firmar usando el historial verificado.
//
// El oro comprado no se transfiere ni se convierte de vuelta:
// es saldo del juego, como el ganado jugando.

import {
  confirmLegacyMigration, getWalletToken, legacyClaim,
  sendWalletTransaction, walletErrorDetail,
} from "./wallet";
import {
  GOLD_PURCHASE_CONFIG, buyGoldCalldata, ethAmountWei, explorerTxUrl,
  type GoldPackage,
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

export interface GoldHistory {
  purchases: GoldPurchase[];
  /** Saldo autoritativo del servidor (libro mayor v0.134) o
   *  null si la cuenta aún no hizo su primera sincronización. */
  balance: number | null;
  /** Tope total diario de oro comprado (240) y resto de hoy. */
  dailyCap: number;
  boughtTodayGold: number;
  remainingTodayGold: number;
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

/** Paquetes ya comprados hoy (día UTC de `nowMs`) según el
 *  historial verificado por el servidor: la tienda los bloquea
 *  y avisa antes de firmar; el servidor lo aplica igual. */
/** Oro comprado hoy (día UTC) entre todos los paquetes. */
export function goldBoughtToday(
  purchases: GoldPurchase[] | null,
  nowMs: number,
): number {
  const today = utcDayKey(nowMs);
  return (purchases ?? [])
    .filter((p) => p.verifiedAt > 0 && utcDayKey(p.verifiedAt) === today)
    .reduce((a, p) => a + p.gold, 0);
}

/** Tope total diario de oro comprado (v0.134, servidor). */
export const DAILY_GOLD_CAP = 240;

export function boughtTodayPackageIds(
  purchases: GoldPurchase[] | null,
  nowMs: number,
): Set<string> {
  const today = utcDayKey(nowMs);
  const out = new Set<string>();
  for (const purchase of purchases ?? [])
    if (purchase.verifiedAt > 0 && utcDayKey(purchase.verifiedAt) === today)
      out.add(purchase.packageId);
  return out;
}

const PENDING_KEY = "ghorzun-gold-pending-v1";

export interface PendingGoldPurchase {
  txHash: string;
  packageId: string;
  at: number;
}

/** Pago firmado aún sin acreditar: se guarda para reintentar la
 *  verificación al volver (cerrar el juego tras firmar no pierde
 *  el oro: el servidor verifica el hash cuando sea). */
export function savePendingGoldPurchase(p: PendingGoldPurchase) {
  try {
    window.localStorage.setItem(PENDING_KEY, JSON.stringify(p));
  } catch {
    // Sin almacenamiento: el historial del servidor lo recupera.
  }
}

export function loadPendingGoldPurchase(): PendingGoldPurchase | null {
  try {
    const raw = window.localStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingGoldPurchase>;
    return typeof parsed.txHash === "string" &&
      typeof parsed.packageId === "string"
      ? { txHash: parsed.txHash, packageId: parsed.packageId, at: parsed.at ?? 0 }
      : null;
  } catch {
    return null;
  }
}

export function clearPendingGoldPurchase(txHash?: string) {
  try {
    const current = loadPendingGoldPurchase();
    if (!txHash || current?.txHash === txHash)
      window.localStorage.removeItem(PENDING_KEY);
  } catch {
    // Nada que limpiar.
  }
}

// ------------------------------------------------------------ RPC

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(GOLD_PURCHASE_CONFIG.rpcUrl, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const data = (await res.json().catch(() => null)) as {
      result?: T;
      error?: { message?: string };
    } | null;
    if (!res.ok || !data || data.error)
      throw new Error(data?.error?.message || `rpc_http_${res.status}`);
    return data.result as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export interface WalletBalances {
  /** ETH de Base Sepolia (pago + gas), en wei. */
  ethWei: bigint;
}

export async function fetchWalletBalances(
  address: string,
): Promise<WalletBalances> {
  const ethHex = await rpc<string>("eth_getBalance", [address, "latest"]);
  return { ethWei: BigInt(ethHex || "0x0") };
}

/** Coste de gas estimado (wei) de la transferencia nativa,
 *  con margen del 50%. Null si el RPC no puede estimarlo
 *  (p. ej. sin saldo suficiente: ese caso ya se avisa). */
export async function estimateTransferGasWei(
  from: string,
  pkg: GoldPackage,
  referrer = "",
): Promise<bigint | null> {
  const contract = GOLD_PURCHASE_CONFIG.contractAddress;
  try {
    const [gasHex, priceHex] = await Promise.all([
      rpc<string>("eth_estimateGas", [
        {
          from,
          to: contract || GOLD_PURCHASE_CONFIG.treasury,
          data: contract ? buyGoldCalldata(pkg, referrer) : "0x",
          value: `0x${ethAmountWei(pkg).toString(16)}`,
        },
      ]),
      rpc<string>("eth_gasPrice", []),
    ]);
    const gas = BigInt(gasHex || "0x0");
    const price = BigInt(priceHex || "0x0");
    if (gas === 0n || price === 0n) return null;
    return (gas * price * 3n) / 2n;
  } catch {
    return null;
  }
}

/** Firma y envía el pago nativo en ETH Sepolia con la wallet
 *  de extensión del navegador: al contrato de cobro si su
 *  dirección está configurada (aplica límites en cadena y
 *  reparte el 5% a quien refirió), si no transferencia
 *  directa a la tesorería. Devuelve el hash. La confirmación
 *  explícita del jugador va antes (vista previa del juego) y
 *  la extensión muestra además la suya. */
export async function payGoldPackage(
  pkg: GoldPackage,
  walletAddress: string,
  referrer = "",
): Promise<string> {
  void walletAddress;
  const contract = GOLD_PURCHASE_CONFIG.contractAddress;
  let hash: string;
  try {
    hash = await sendWalletTransaction({
      to: contract || GOLD_PURCHASE_CONFIG.treasury,
      data: contract ? buyGoldCalldata(pkg, referrer) : "0x",
      value: ethAmountWei(pkg),
    });
  } catch (error) {
    const detail = walletErrorDetail(error);
    if (detail === "user_rejected") throw new Error("signing_rejected");
    if (detail === "no_wallet_provider" || detail === "request_pending")
      throw new Error(`signing_unavailable: ${detail}`);
    throw error;
  }
  savePendingGoldPurchase({ txHash: hash, packageId: pkg.id, at: Date.now() });
  return hash;
}

/** Espera el recibo on-chain (poll acotado). Lanza con el hash
 *  en el mensaje si revierte o tarda demasiado: el pago puede
 *  verificarse después desde el historial/pendiente. */
export async function waitForReceipt(
  txHash: string,
  timeoutMs = 120_000,
): Promise<void> {
  const started = Date.now();
  for (;;) {
    const receipt = await rpc<{ status?: string } | null>(
      "eth_getTransactionReceipt",
      [txHash],
    ).catch(() => null);
    if (receipt) {
      if (receipt.status === "0x1") return;
      throw new Error(`tx_reverted: ${txHash}`);
    }
    if (Date.now() - started > timeoutMs)
      throw new Error(`tx_pending_timeout: ${txHash}`);
    await new Promise((r) => window.setTimeout(r, 2_500));
  }
}

// ------------------------------------------------------- /api/gold

async function callGoldApi(
  action: string,
  extra: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const token = getWalletToken();
  if (!token) throw new Error("no_session");
  // Migración de la cuenta anterior (login por correo): se
  // reclama una vez y el servidor mueve saldo/compras a esta
  // wallet; al confirmarlo se borra el rastro local.
  const legacy = legacyClaim();
  if (legacy) extra = { ...extra, legacyUserId: legacy.userId, legacyWallet: legacy.wallet, legacyProof: legacy.proof };
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 30_000);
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
        ? "timeout_30s: el servidor de compras no respondió"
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
  if (!res.ok || !data || data.ok !== true)
    throw new Error(
      typeof data?.error === "string" ? data.error : `http_${res.status}`,
    );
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

/** Historial de compras verificadas del jugador (servidor). */
export async function fetchGoldHistory(): Promise<GoldHistory> {
  const data = await callGoldApi("history");
  const serverNow = Number(data.serverNow) || Date.now();
  const purchases = parsePurchases(data.purchases);
  return {
    purchases,
    balance: typeof data.balance === "number" ? data.balance : null,
    dailyCap: Number(data.dailyCap) || DAILY_GOLD_CAP,
    boughtTodayGold:
      typeof data.boughtTodayGold === "number"
        ? data.boughtTodayGold
        : goldBoughtToday(purchases, serverNow),
    remainingTodayGold:
      typeof data.remainingTodayGold === "number"
        ? data.remainingTodayGold
        : Math.max(0, DAILY_GOLD_CAP - goldBoughtToday(purchases, serverNow)),
    serverNow,
    nextResetAt: Number(data.nextResetAt) || nextUtcResetMs(serverNow),
  };
}

/** Pide al servidor verificar el pago y acreditar el paquete.
 *  Reintenta mientras la transacción aún no se ve confirmada;
 *  cualquier otro error se devuelve tal cual (con el hash en la
 *  UI para soporte) y NO se acredita nada. */
export async function verifyGoldPurchase(
  txHash: string,
  packageId: string,
): Promise<GoldPurchase> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const data = await callGoldApi("verify", { txHash, packageId });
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
export async function confirmGoldApplied(txHash: string): Promise<void> {
  await callGoldApi("confirmApplied", { txHash });
}

/** Registra la intención de compra en el servidor ANTES de
 *  firmar (v0.134): si el límite por paquete o el tope total
 *  de 240/día ya no dejan comprar, lanza sin cobrar nada. */
export async function registerGoldIntent(packageId: string): Promise<void> {
  await callGoldApi("intent", { packageId });
}

export interface GoldSyncResult {
  /** Saldo autoritativo del servidor tras sincronizar. */
  balance: number;
  /** Primera sincronización: saldo registrado como inicial. */
  initial: boolean;
  creditedEarned: number;
  appliedSpent: number;
  /** Recortes de plausibilidad de recursos (hierro imposible). */
  clamp: Record<string, number>;
  dailyCap: number;
  boughtTodayGold: number;
  remainingTodayGold: number;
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
  snapshot: Record<string, number>;
}): Promise<GoldSyncResult> {
  const data = await callGoldApi("syncBalance", { ...args });
  const serverNow = Number(data.serverNow) || Date.now();
  return {
    balance: Number(data.balance) || 0,
    initial: data.initial === true,
    creditedEarned: Number(data.creditedEarned) || 0,
    appliedSpent: Number(data.appliedSpent) || 0,
    clamp:
      data.clamp && typeof data.clamp === "object"
        ? (data.clamp as Record<string, number>)
        : {},
    dailyCap: Number(data.dailyCap) || DAILY_GOLD_CAP,
    boughtTodayGold: Number(data.boughtTodayGold) || 0,
    remainingTodayGold: Number(data.remainingTodayGold) || 0,
    serverNow,
    nextResetAt: Number(data.nextResetAt) || nextUtcResetMs(serverNow),
  };
}
