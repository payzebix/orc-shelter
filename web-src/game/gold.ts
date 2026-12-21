// Ghorzun — cliente de la tienda de oro en ETH Sepolia
// (v0.183: modo prototipo sin doble gasto hasta desplegar el
// contrato V5 — creado y probado SIN desplegar. Una sola
// fuente de verdad: saldo del juego = GGOLD en wallet +
// derecho sin mintear - quema pendiente; gastar con quema
// pendiente y GGOLD en wallet queda bloqueado hasta quemar,
// y mover GGOLD fuera recorta el saldo al sincronizar.
// Rutas V3/directa cerradas tras el corte 2026-12-21T22:00Z.
// v0.173, Base Sepolia testnet: prototipo de economía V4
// desplegado — GGOLD 0x381B1f12566ce3C429Ca3369f16991A0b0a9EA7E
// + GhorzunGoldEconomyV4
// 0xae37105d3462C615C2139A35638f0A3593357568 — paquetes
// 20/110/240 de oro con cotización exacta flotante del pool
// oro/ETH, mint al comprador y reparto 60/30/10; SIN
// limitación diaria de compra. El V3/V2 ya no se usan para
// comprar; compras anteriores sin verificar se acreditan).
//
// Flujo seguro: el cliente firma buyPackage en el V4 con la
// wallet de extensión del navegador (directo, sin WalletConnect
// ni servidor de terceros), con maxCostWei = cotización exacta
// mostrada, y espera el recibo; el oro se acredita al juego
// SOLO cuando el servidor propio (/api/gold) verifica la
// transacción on-chain: recibo exitoso, destino = el V4 con su
// evento PackagePurchased exacto y remitente = wallet
// autenticada por la firma de sesión. Idempotente por hash.
//
// Gastar en ítems/mejoras acumula quema pendiente en la partida
// y el panel la quema en cadena firmando approve +
// burnForItem/burnForUpgrade hasta el saldo GGOLD. La
// Fundición acumula mint pendiente que el servidor acepta con
// el tope diario y el operador mintea; el saldo actual se
// registra una sola vez como derecho de migración 1:1.

import {
  confirmLegacyMigration, getWalletToken, legacyClaim,
  sendWalletTransaction, walletErrorDetail,
} from "./wallet";
import {
  GGOLD_SELECTORS, GOLD_PURCHASE_CONFIG, V4_SELECTORS,
  activeGoldContract, approveCalldata, burnCalldata,
  buyPackageCalldata, ethAmountWei, explorerTxUrl, goldToWei,
  weiToGold, type GoldPackage,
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
  burnedOnChain: number;
  /** Derecho de mint del oro ganado (v0.183) y quema neteada
   *  contra derecho sin mintear. */
  earnedEntitlement: number;
  earnedMinted: number;
  nettedBurn: number;
  /** GGOLD real en wallet según el servidor (null si no leyó). */
  ggoldBalance: number | null;
  burnGate: boolean;
}

export interface GoldHistory {
  purchases: GoldPurchase[];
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
  void referrer;
  const contract = activeGoldContract();
  try {
    const [gasHex, priceHex] = await Promise.all([
      rpc<string>("eth_estimateGas", [
        {
          from,
          to: contract,
          data: buyPackageCalldata(pkg),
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
const addressArg = (address: string): string =>
  address.replace(/^0x/, "").toLowerCase().padStart(64, "0");

/** Paquetes y cotización exacta leídos del V4 desplegado
 *  (v0.173): packages(i) da el oro y quotePackage(i) el coste
 *  exacto en wei con el reparto 60/30/10 y el precio resultante.
 *  Lanza si la lectura falla: con el V4 activo no se vende a
 *  precios locales que podrían estar viejos. */
export async function fetchContractPackages(): Promise<GoldPackage[] | null> {
  const contract = activeGoldContract();
  if (!contract) return null;
  const count = Number(
    await ethCallWord(contract, V4_SELECTORS.packageCount),
  );
  const packages: GoldPackage[] = [];
  for (let index = 0; index < Math.min(count, 256); index++) {
    const [goldWei, active] = await Promise.all([
      ethCallWord(contract, V4_SELECTORS.packages + uintArg(index), 0),
      ethCallWord(contract, V4_SELECTORS.packages + uintArg(index), 1),
    ]);
    if (active !== 1n) continue;
    const quoteHex = await rpc<string>("eth_call", [
      { to: contract, data: V4_SELECTORS.quotePackage + uintArg(index) },
      "latest",
    ]);
    const hex = String(quoteHex || "0x").replace(/^0x/, "");
    const word = (i: number) =>
      BigInt("0x" + (hex.slice(i * 64, i * 64 + 64) || "0"));
    const costWei = word(1);
    packages.push({
      id: `v4:${index}`,
      gold: weiToGold(goldWei),
      eth: Number(costWei) / 1e18,
      bonusPct: 0,
      contractIndex: index,
      priceWei: costWei.toString(),
      liquidityWei: word(2).toString(),
      treasuryWei: word(3).toString(),
      founderWei: word(4).toString(),
      spotAfterWei: word(5).toString(),
    });
  }
  return packages;
}

/** Estado real de la economía en cadena (panel v0.173). */
export interface EconomyChainState {
  spotEthPerGold: number;
  reserveEth: number;
  reserveGold: number;
  supply: number;
  totalMinted: number;
  totalBurned: number;
  liquidityEth: number;
  packageMinted: number;
  smelteryMinted: number;
  burned: number;
  splitBps: [number, number, number];
  /** GGOLD del jugador y allowance al V4 (oro decimal). */
  playerGgold: number;
  playerAllowance: number;
  /** ETH REAL en el contrato (balance) y cobertura real:
   *  ETH real / (supply x spot). La reserva de precio es un
   *  índice virtual, no ETH depositado (A1, v0.183). */
  contractEthBalance: number;
  coverageRatio: number | null;
}

export async function fetchEconomyChainState(
  walletAddress: string,
): Promise<EconomyChainState> {
  const v4 = GOLD_PURCHASE_CONFIG.prototypeEconomyAddress;
  const token = GOLD_PURCHASE_CONFIG.prototypeTokenAddress;
  const read = (to: string, data: string) => ethCallWord(to, data);
  const [
    spot, reserveEth, reserveGold, supply, totalMinted, totalBurned,
    liquidity, packageMinted, smelteryMinted, burned,
    liqBps, treBps, fouBps, playerGgold, playerAllowance,
    contractEthHex,
  ] = await Promise.all([
    read(v4, V4_SELECTORS.spotPriceWei),
    read(v4, V4_SELECTORS.reserveEth),
    read(v4, V4_SELECTORS.reserveGold),
    read(token, GGOLD_SELECTORS.totalSupply),
    read(token, GGOLD_SELECTORS.totalMinted),
    read(token, GGOLD_SELECTORS.totalBurned),
    read(v4, V4_SELECTORS.liquidityAccumulatedEth),
    read(v4, V4_SELECTORS.totalPackageGoldMinted),
    read(v4, V4_SELECTORS.totalSmelteryGoldMinted),
    read(v4, V4_SELECTORS.totalGoldBurned),
    read(v4, V4_SELECTORS.liquidityBps),
    read(v4, V4_SELECTORS.treasuryBps),
    read(v4, V4_SELECTORS.founderBps),
    walletAddress
      ? read(token, GGOLD_SELECTORS.balanceOf + addressArg(walletAddress))
      : Promise.resolve(0n),
    walletAddress
      ? read(
          token,
          GGOLD_SELECTORS.allowance +
            addressArg(walletAddress) +
            addressArg(v4),
        )
      : Promise.resolve(0n),
    rpc<string>("eth_getBalance", [v4, "latest"]).catch(() => "0x0"),
  ]);
  const contractEthBalance = Number(BigInt(contractEthHex || "0x0")) / 1e18;
  const spotEthPerGold = Number(spot) / 1e18;
  const supplyGold = weiToGold(supply);
  return {
    spotEthPerGold,
    reserveEth: Number(reserveEth) / 1e18,
    reserveGold: weiToGold(reserveGold),
    supply: supplyGold,
    totalMinted: weiToGold(totalMinted),
    totalBurned: weiToGold(totalBurned),
    liquidityEth: Number(liquidity) / 1e18,
    packageMinted: weiToGold(packageMinted),
    smelteryMinted: weiToGold(smelteryMinted),
    burned: weiToGold(burned),
    splitBps: [Number(liqBps), Number(treBps), Number(fouBps)],
    playerGgold: weiToGold(playerGgold),
    playerAllowance: weiToGold(playerAllowance),
    contractEthBalance,
    coverageRatio:
      supplyGold > 0 && spotEthPerGold > 0
        ? contractEthBalance / (supplyGold * spotEthPerGold)
        : null,
  };
}

/** Quema en cadena la quema pendiente (v0.173): approve exacto
 *  si falta allowance y burnForItem/burnForUpgrade. Devuelve el
 *  hash de la quema; el llamador espera el recibo y lo registra
 *  en el servidor (verifyEconomyTx). */
export async function burnGoldOnChain(
  kind: "item" | "upgrade",
  goldAmount: number,
  walletAddress: string,
): Promise<string> {
  const amountWei = goldToWei(goldAmount);
  if (amountWei <= 0n) throw new Error("bad_burn_amount");
  const token = GOLD_PURCHASE_CONFIG.prototypeTokenAddress;
  const v4 = GOLD_PURCHASE_CONFIG.prototypeEconomyAddress;
  const allowance = await ethCallWord(
    token,
    GGOLD_SELECTORS.allowance + addressArg(walletAddress) + addressArg(v4),
  );
  const sign = async (to: string, data: string): Promise<string> => {
    try {
      return await sendWalletTransaction({ to, data, value: 0n });
    } catch (error) {
      const detail = walletErrorDetail(error);
      if (detail === "user_rejected") throw new Error("signing_rejected");
      if (detail === "no_wallet_provider" || detail === "request_pending")
        throw new Error(`signing_unavailable: ${detail}`);
      throw error;
    }
  };
  if (allowance < amountWei) {
    const approveHash = await sign(token, approveCalldata(amountWei));
    await waitForReceipt(approveHash);
  }
  return sign(v4, burnCalldata(kind, amountWei));
}

/** Firma buyPackage en el V4 desplegado (v0.173): mintea el oro
 *  al comprador y reparte 60/30/10. maxCostWei es la cotización
 *  exacta mostrada en la vista previa. Devuelve el hash. */
export async function payGoldPackage(
  pkg: GoldPackage,
  walletAddress: string,
  referrer = "",
): Promise<string> {
  void walletAddress;
  void referrer;
  let hash: string;
  try {
    hash = await sendWalletTransaction({
      to: activeGoldContract(),
      data: buyPackageCalldata(pkg),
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
    burnedOnChain: Number(e.burnedOnChain) || 0,
    earnedEntitlement: Number(e.earnedEntitlement) || 0,
    earnedMinted: Number(e.earnedMinted) || 0,
    nettedBurn: Number(e.nettedBurn) || 0,
    ggoldBalance:
      typeof e.ggoldBalance === "number" ? e.ggoldBalance : null,
    burnGate: e.burnGate === true,
  };
}

/** Historial de compras verificadas del jugador (servidor). */
export async function fetchGoldHistory(): Promise<GoldHistory> {
  const data = await callGoldApi("history");
  const serverNow = Number(data.serverNow) || Date.now();
  const purchases = parsePurchases(data.purchases);
  return {
    purchases,
    economy: parseEconomy(data.economy),
    balance: typeof data.balance === "number" ? data.balance : null,
    serverNow,
    nextResetAt: Number(data.nextResetAt) || nextUtcResetMs(serverNow),
  };
}

/** Registra en el servidor una quema (o mint del operador) ya
 *  confirmada en cadena: verifica el evento y descuenta la
 *  cola pendiente. Idempotente por hash. */
export async function verifyEconomyTx(
  txHash: string,
): Promise<GoldEconomyServerState | null> {
  const data = await callGoldApi("verifyEconomyTx", { txHash });
  return parseEconomy(data.economy);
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
 *  firmar. Sin límite diario (v0.158): el servidor solo valida
 *  el paquete y la sesión. */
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
  /** Mint de Fundición aceptado por el servidor en esta sync
   *  (tope diario); el resto sigue pendiente en la partida. */
  acceptedSmelteryMint: number;
  /** Quema neteada contra derecho sin mintear en esta sync. */
  nettedBurn: number;
  /** Reclamo calculado (GGOLD + derecho - quema) y GGOLD real. */
  claimBalance: number | null;
  ggoldBalance: number | null;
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
  /** Economía V4 (v0.173): colas pendientes de la partida. */
  pendingBurnItem: number;
  pendingBurnUpgrade: number;
  pendingSmelteryMint: number;
  snapshot: Record<string, unknown>;
}): Promise<GoldSyncResult> {
  const data = await callGoldApi("syncBalance", { ...args });
  const serverNow = Number(data.serverNow) || Date.now();
  return {
    balance: Number(data.balance) || 0,
    initial: data.initial === true,
    creditedEarned: Number(data.creditedEarned) || 0,
    appliedSpent: Number(data.appliedSpent) || 0,
    acceptedSmelteryMint: Number(data.acceptedSmelteryMint) || 0,
    nettedBurn: Number(data.nettedBurn) || 0,
    claimBalance:
      typeof data.claimBalance === "number" ? data.claimBalance : null,
    ggoldBalance:
      typeof data.ggoldBalance === "number" ? data.ggoldBalance : null,
    economy: parseEconomy(data.economy),
    clamp:
      data.clamp && typeof data.clamp === "object"
        ? (data.clamp as Record<string, number>)
        : {},
    serverNow,
    nextResetAt: Number(data.nextResetAt) || nextUtcResetMs(serverNow),
  };
}
