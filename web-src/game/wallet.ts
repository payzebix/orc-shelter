// Ghorzun — wallet del navegador (v0.146, orden del usuario
// 2026-12-21: fuera el login por correo con wallet embebida y
// su límite de usuarios).
//
// La identidad del jugador es su dirección de wallet. Se
// conecta directamente con la extensión del navegador vía
// EIP-1193 (window.ethereum) con descubrimiento EIP-6963 cuando
// hay varias wallets instaladas: SIN WalletConnect y sin
// ningún servidor de terceros para conectar ni firmar.
//
// Sesión v2 (v0.220, auditoría Cloudflare): al conectar, el
// SERVIDOR emite nonce y fechas (sessionChallenge en
// /api/gold) y la wallet firma ese mensaje exacto
// (personal_sign, gratis, sin gas) con DOMINIO actual y
// caducidad de 24 h; una firma con fecha futura guardada ya
// no sobrevive a revocar todo. El token vive en
// sessionStorage (no localStorage): otra app del mismo
// origen no lo lee entre sesiones y muere al cerrar la
// pestaña. Ese token
// firmado es la credencial ante los backends propios del juego
// (/api/gold, /api/referrals y las acciones del Space), que lo
// verifican recuperando la dirección de la firma: nadie puede
// actuar como otra wallet sin su clave. En móvil sin extensión
// no hay proveedor inyectado: la puerta lo dice claro y pide
// abrir el juego en el navegador de una wallet.

import { GOLD_PURCHASE_CONFIG } from "./gold-config";

export const WALLET_CHAIN_ID = GOLD_PURCHASE_CONFIG.chainId; // 84532
export const WALLET_NETWORK_NAME = GOLD_PURCHASE_CONFIG.networkName;

const SESSION_KEY = "ghorzun-wallet-session-v2";
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
// Claves de la sesión anterior (login por correo): solo se leen
// una vez para migrar partida/saldo/referidos a la wallet y
// luego se borran. El nombre conserva el formato antiguo a
// propósito: es la clave real que quedó en los navegadores.
const LEGACY_SESSION_KEY = "orc-shelter-privy-v1";
const LEGACY_TOKENS_KEY = "orc-shelter-privy-v2";
const LEGACY_CLAIM_KEY = "ghorzun-legacy-claim-v1";
const LEGACY_PROOF_KEY = "ghorzun-legacy-proof-v1";
const GOLD_API_URL = "https://orc-shelter.vercel.app/api/gold";
const REFERRALS_API_URL = "https://orc-shelter.vercel.app/api/referrals";

export interface Eip1193Provider {
  request: (args: { method: string; params?: unknown }) => Promise<unknown>;
  on?: (event: string, handler: (...args: never[]) => void) => void;
  removeListener?: (event: string, handler: (...args: never[]) => void) => void;
  isMetaMask?: boolean;
  providers?: Eip1193Provider[];
}

export interface WalletOption {
  /** rdns EIP-6963 o "injected" para window.ethereum. */
  id: string;
  name: string;
  icon: string;
  provider: Eip1193Provider;
}

export interface WalletSession {
  /** Dirección en minúsculas: identidad del jugador. */
  address: string;
  /** Dominio para el que se firmó (hostname actual). */
  domain: string;
  /** Nonce aleatorio de esta sesión: revocable en servidor. */
  nonce: string;
  issuedAt: number;
  expiresAt: number;
  signature: string;
  /** Token Bearer para los backends propios. */
  token: string;
  providerId: string;
  providerName: string;
}

export interface WalletState {
  /** Hay al menos un proveedor inyectado (extensión o app). */
  hasProvider: boolean;
  options: WalletOption[];
  /** Sesión firmada vigente y cuenta autorizada en la wallet. */
  session: WalletSession | null;
  /** Cuenta autorizada aunque falte firmar la sesión. */
  authorizedAddress: string;
  chainId: number | null;
  checking: boolean;
}

const isAddress = (s: unknown): s is string =>
  typeof s === "string" && /^0x[0-9a-fA-F]{40}$/.test(s);

export function shortAddress(address: string): string {
  if (!address) return "";
  return address.length > 13
    ? `${address.slice(0, 6)}…${address.slice(-4)}`
    : address;
}

/** Mensaje exacto que firma la wallet (el servidor lo
 *  reconstruye igual para verificar la firma). */
export function loginMessage(
  address: string,
  domain: string,
  nonce: string,
  issuedAt: number,
  expiresAt: number,
): string {
  return [
    "Ghorzun login",
    `Domain: ${domain.toLowerCase()}`,
    `Wallet: ${address.toLowerCase()}`,
    `Nonce: ${nonce}`,
    `Issued: ${new Date(issuedAt).toISOString()}`,
    `Expires: ${new Date(expiresAt).toISOString()}`,
  ].join("\n");
}

function sessionDomain(): string {
  try {
    return window.location.hostname.toLowerCase() || "localhost";
  } catch {
    return "localhost";
  }
}

function b64url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function sessionToken(s: Omit<WalletSession, "token">): string {
  return b64url(
    JSON.stringify({
      v: 2,
      address: s.address,
      domain: s.domain,
      nonce: s.nonce,
      issuedAt: s.issuedAt,
      expiresAt: s.expiresAt,
      signature: s.signature,
    }),
  );
}

// ---------------------------------------------------------- sesión

export function storedWalletSession(): WalletSession | null {
  try {
    // v0.220: la sesión ya no vive en localStorage; cualquier
    // copia antigua (sin challenge del servidor) se borra.
    window.localStorage.removeItem(SESSION_KEY);
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WalletSession>;
    if (
      !isAddress(parsed.address) ||
      typeof parsed.domain !== "string" ||
      parsed.domain.toLowerCase() !== sessionDomain() ||
      typeof parsed.nonce !== "string" ||
      !/^[0-9a-f]{32}$/.test(parsed.nonce) ||
      typeof parsed.issuedAt !== "number" ||
      typeof parsed.expiresAt !== "number" ||
      parsed.expiresAt - parsed.issuedAt > SESSION_TTL_MS + 60_000 ||
      typeof parsed.signature !== "string" ||
      parsed.expiresAt <= Date.now()
    )
      return null;
    const base = {
      address: parsed.address.toLowerCase(),
      domain: parsed.domain.toLowerCase(),
      nonce: parsed.nonce,
      issuedAt: parsed.issuedAt,
      expiresAt: parsed.expiresAt,
      signature: parsed.signature,
      providerId: parsed.providerId ?? "injected",
      providerName: parsed.providerName ?? "",
    };
    return { ...base, token: sessionToken(base) };
  } catch {
    return null;
  }
}

function saveSession(session: WalletSession | null) {
  try {
    window.localStorage.removeItem(SESSION_KEY);
    if (session)
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Sin almacenamiento: la sesión vive solo en memoria.
  }
}

let sessionExpiryTimer: number | undefined = undefined;
let sessionExpiryEmitQueued = false;
/** Sesión caducada en memoria (v0.350): antes getWalletToken
 *  devolvía el token muerto si la página quedaba abierta más
 *  de 24 h; /api/save y /api/gold respondían 401 para siempre
 *  («No se pudo guardar») y los pendientes no se liquidaban.
 *  Ahora caduca de verdad: se limpia y la UI pide reconectar. */
function expireSessionIfNeeded(notify = true): boolean {
  if (!currentSession || currentSession.expiresAt > Date.now())
    return false;
  currentSession = null;
  saveSession(null);
  if (sessionExpiryTimer !== undefined) {
    window.clearTimeout(sessionExpiryTimer);
    sessionExpiryTimer = undefined;
  }
  if (notify && !sessionExpiryEmitQueued) {
    sessionExpiryEmitQueued = true;
    queueMicrotask(() => {
      sessionExpiryEmitQueued = false;
      emit();
    });
  }
  return true;
}
/** Cierra la sesión local ya (p. ej. el servidor respondió
 *  401): la UI vuelve a la puerta a firmar de nuevo. */
export function expireWalletSession() {
  if (!currentSession) {
    saveSession(null);
    return;
  }
  currentSession = null;
  saveSession(null);
  if (sessionExpiryTimer !== undefined) {
    window.clearTimeout(sessionExpiryTimer);
    sessionExpiryTimer = undefined;
  }
  emit();
}
function armSessionExpiry() {
  if (sessionExpiryTimer !== undefined)
    window.clearTimeout(sessionExpiryTimer);
  sessionExpiryTimer = undefined;
  if (!currentSession) return;
  const delay = Math.min(
    Math.max(0, currentSession.expiresAt - Date.now()),
    2_147_483_647,
  );
  sessionExpiryTimer = window.setTimeout(() => {
    sessionExpiryTimer = undefined;
    expireSessionIfNeeded();
  }, delay);
}

/** Dirección de la sesión actual, para ligar el reclamo
 *  legacy a esta wallet y no a otra del mismo navegador. */
export function currentWalletAddress(): string {
  expireSessionIfNeeded();
  // v0.245: la wallet es SIEMPRE minúsculas en todo el cliente
  // (clave local, BD, gold, referrals, social).
  return (currentSession?.address ??
    storedWalletSession()?.address ?? "").toLowerCase();
}

/** Token de sesión para los backends propios, o null. */
export function getWalletToken(): string | null {
  expireSessionIfNeeded();
  return currentSession?.token ?? storedWalletSession()?.token ?? null;
}

// ------------------------------------------- migración cuenta vieja

export interface LegacyClaim {
  /** Id de la cuenta anterior (login por correo). */
  userId: string;
  /** Wallet embebida anterior, si se creó. */
  wallet: string;
  /** Prueba de propiedad: token de la sesión anterior guardado
   *  en este navegador (refresh o acceso). El servidor lo
   *  verifica una sola vez antes de migrar saldo/referidos/
   *  partida; sin prueba válida no se entrega nada de la
   *  cuenta anterior a ninguna wallet. */
  proof: string;
}

/** Lee el token de la sesión anterior. v0.220: la prueba
 *  vive en sessionStorage; al encontrarla en las claves
 *  antiguas de localStorage se mueve y se borran esas claves
 *  en el acto (otra app del origen ya no la lee). */
function legacyProof(userId: string): string {
  try {
    const kept = window.sessionStorage.getItem(LEGACY_PROOF_KEY);
    if (kept && kept.length > 20) return kept;
  } catch {
    // Sigue con las claves antiguas.
  }
  const pick = (value: unknown): string => {
    if (typeof value === "string" && value.length > 20) return value;
    if (value && typeof value === "object") {
      const rec = value as Record<string, unknown>;
      for (const key of [
        "refreshToken", "refresh_token", "accessToken",
        "privyAccessToken", "token",
      ]) {
        const found = pick(rec[key]);
        if (found) return found;
      }
    }
    return "";
  };
  try {
    const keys = [
      LEGACY_TOKENS_KEY,
      `privy:${userId}:refresh_token`,
      "privy:refresh_token",
      `privy:${userId}:token`,
      "privy:token",
    ];
    for (const key of keys) {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      let found = "";
      try {
        found = pick(JSON.parse(raw));
      } catch {
        if (raw.length > 20) found = raw;
      }
      if (found) {
        try {
          window.sessionStorage.setItem(LEGACY_PROOF_KEY, found);
        } catch {
          // Sin sessionStorage: se devuelve igual esta vez.
        }
        for (const k of Object.keys(window.localStorage)) {
          if (k.startsWith("privy:") || k.startsWith("privy-") ||
              k === LEGACY_TOKENS_KEY)
            window.localStorage.removeItem(k);
        }
        return found;
      }
    }
  } catch {
    // Sin almacenamiento: sin prueba, sin migración de servidor.
  }
  return "";
}

interface StoredLegacyClaim {
  userId: string;
  wallet: string;
  /** Wallet que reclamó la cuenta anterior (v0.220): otra
   *  wallet del mismo navegador no puede quedarse la
   *  migración ni borrar la prueba. */
  boundWallet?: string;
  confirmed?: Record<string, boolean | string>;
}

function readStoredLegacyClaim(): StoredLegacyClaim | null {
  try {
    const kept = window.localStorage.getItem(LEGACY_CLAIM_KEY);
    if (kept) {
      const parsed = JSON.parse(kept) as Partial<StoredLegacyClaim>;
      if (parsed.userId)
        return {
          userId: parsed.userId,
          wallet: parsed.wallet ?? "",
          boundWallet: parsed.boundWallet?.toLowerCase(),
          confirmed: parsed.confirmed ?? {},
        };
    }
    const raw = window.localStorage.getItem(LEGACY_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { userId?: string; address?: string };
    if (!parsed.userId) return null;
    const claim: StoredLegacyClaim = {
      userId: parsed.userId, wallet: parsed.address ?? "", confirmed: {},
    };
    window.localStorage.setItem(LEGACY_CLAIM_KEY, JSON.stringify(claim));
    return claim;
  } catch {
    return null;
  }
}

/** Identidad de la cuenta anterior guardada en este navegador,
 *  ligada a la primera wallet que la reclama (v0.220). Sin
 *  wallet indicada se usa la sesión actual; si está ligada a
 *  otra wallet devuelve null. */
export function legacyClaim(forWallet?: string): LegacyClaim | null {
  const claim = readStoredLegacyClaim();
  if (!claim) return null;
  const wallet = (forWallet || currentWalletAddress()).toLowerCase();
  // v0.460 (run-7 #82): sin confirmación explícita del jugador
  // la cuenta anterior no se liga a la primera wallet que
  // conecte en este navegador.
  if (!claim.boundWallet || (wallet && claim.boundWallet !== wallet))
    return null;
  return {
    userId: claim.userId,
    wallet: claim.wallet,
    proof: legacyProof(claim.userId),
  };
}
/** Cuenta anterior pendiente de confirmación explícita. */
export function pendingLegacyClaim(): { userId: string } | null {
  const claim = readStoredLegacyClaim();
  return claim && !claim.boundWallet ? { userId: claim.userId } : null;
}
export function confirmLegacyClaim(forWallet?: string) {
  const claim = readStoredLegacyClaim();
  if (!claim) return;
  const wallet = (forWallet || currentWalletAddress()).toLowerCase();
  if (!wallet) return;
  if (claim.boundWallet && claim.boundWallet !== wallet) return;
  claim.boundWallet = wallet;
  try {
    window.localStorage.setItem(LEGACY_CLAIM_KEY, JSON.stringify(claim));
  } catch { /* en memoria */ }
}

export function clearLegacyClaim() {
  try {
    window.localStorage.removeItem(LEGACY_CLAIM_KEY);
    window.localStorage.removeItem(LEGACY_SESSION_KEY);
    window.localStorage.removeItem(LEGACY_TOKENS_KEY);
    window.sessionStorage.removeItem(LEGACY_PROOF_KEY);
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith("privy:") || key.startsWith("privy-"))
        window.localStorage.removeItem(key);
    }
  } catch {
    // Nada que limpiar.
  }
}

/** Confirmación de migración por backend, ligada a la wallet
 *  que migró (v0.220): la confirmación de otra wallet no
 *  cuenta ni borra la prueba. El reclamo solo se borra cuando
 *  oro Y referidos confirman para la wallet ligada. */
export function confirmLegacyMigration(
  backend: "gold" | "referrals",
  forWallet?: string,
) {
  const claim = readStoredLegacyClaim();
  if (!claim) return;
  const wallet = (forWallet || currentWalletAddress()).toLowerCase();
  if (claim.boundWallet && wallet && claim.boundWallet !== wallet) return;
  if (wallet && !claim.boundWallet) claim.boundWallet = wallet;
  const confirmed = { ...(claim.confirmed ?? {}), [backend]: wallet || true };
  const done = (value: boolean | string | undefined) =>
    value === true || (typeof value === "string" && value.length > 0 &&
      (!claim.boundWallet || value === claim.boundWallet));
  if (done(confirmed.gold) && done(confirmed.referrals)) {
    clearLegacyClaim();
    return;
  }
  try {
    window.localStorage.setItem(
      LEGACY_CLAIM_KEY,
      JSON.stringify({ ...claim, confirmed }),
    );
  } catch {
    // Sin almacenamiento: el reclamo se reintentará igual.
  }
}

// ------------------------------------------------------ proveedores

let options: WalletOption[] = [];
let currentSession: WalletSession | null = null;
let authorizedAddress = "";
let chainId: number | null = null;
let checking = true;
let started = false;

type Listener = (state: WalletState) => void;
const listeners = new Set<Listener>();

function snapshot(): WalletState {
  expireSessionIfNeeded(false);
  return {
    hasProvider: options.length > 0,
    options: [...options],
    session: currentSession,
    authorizedAddress,
    chainId,
    checking,
  };
}

function emit() {
  const state = snapshot();
  for (const listener of listeners) listener(state);
}

export function subscribeWallet(listener: Listener): () => void {
  listeners.add(listener);
  listener(snapshot());
  return () => listeners.delete(listener);
}

function injectedOptions(): WalletOption[] {
  const eth = (window as { ethereum?: Eip1193Provider }).ethereum;
  if (!eth || typeof eth.request !== "function") return [];
  const list =
    Array.isArray(eth.providers) && eth.providers.length
      ? eth.providers
      : [eth];
  return list.map((provider, i) => ({
    id: i === 0 ? "injected" : `injected-${i}`,
    name: provider.isMetaMask ? "MetaMask" : "Wallet del navegador",
    icon: "",
    provider,
  }));
}

function refreshOptions() {
  const discovered = options.filter((o) => o.id !== "injected" && !o.id.startsWith("injected-"));
  const injected = injectedOptions();
  // Si EIP-6963 ya anunció wallets, window.ethereum es una de
  // ellas: no duplicar.
  options = discovered.length ? discovered : injected;
}

async function readChainId(provider: Eip1193Provider): Promise<number | null> {
  try {
    const hex = (await provider.request({ method: "eth_chainId" })) as string;
    const parsed = parseInt(hex, 16);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function readAccounts(provider: Eip1193Provider): Promise<string[]> {
  try {
    const accounts = (await provider.request({
      method: "eth_accounts",
    })) as unknown;
    return Array.isArray(accounts)
      ? accounts.filter(isAddress).map((a) => a.toLowerCase())
      : [];
  } catch {
    return [];
  }
}

function pickProvider(preferredId?: string): WalletOption | null {
  refreshOptions();
  // v0.336 (bajo 115): con proveedor de sesión/seleccionado,
  // si no está se falla; nunca se cae a otra wallet.
  if (preferredId)
    return options.find((o) => o.id === preferredId) ?? null;
  if (currentSession?.providerId)
    return options.find((o) => o.id === currentSession?.providerId) ?? null;
  return options[0] ?? null;
}

const boundProviders = new WeakSet<Eip1193Provider>();

function bindEvents(provider: Eip1193Provider) {
  if (!provider.on || boundProviders.has(provider)) return;
  boundProviders.add(provider);
  provider.on("accountsChanged", ((accounts: unknown) => {
    const list = Array.isArray(accounts)
      ? accounts.filter(isAddress).map((a) => a.toLowerCase())
      : [];
    authorizedAddress = list[0] ?? "";
    // Cuenta cambiada o desconectada en la extensión: la sesión
    // firmada ya no vale para esta cuenta; se vuelve a la
    // puerta a firmar con la nueva (la partida se guarda).
    if (currentSession && !list.includes(currentSession.address)) {
      // Revocar en servidor (v0.220): el token anterior no
      // sobrevive al cambio de cuenta en la extensión.
      const token = currentSession.token;
      currentSession = null;
      saveSession(null);
      void revokeSessionOnServers(token, true);
    }
    emit();
  }) as never);
  provider.on("chainChanged", ((hex: unknown) => {
    const parsed = parseInt(String(hex), 16);
    chainId = Number.isFinite(parsed) ? parsed : null;
    emit();
  }) as never);
  provider.on("disconnect", (() => {
    authorizedAddress = "";
    const token = currentSession?.token ?? null;
    currentSession = null;
    saveSession(null);
    if (token) void revokeSessionOnServers(token, true);
    emit();
  }) as never);
}

/** Arranque: descubre wallets (EIP-6963 + inyectada) y restaura
 *  la sesión si la cuenta sigue autorizada en la extensión. */
export async function startWallet(): Promise<void> {
  if (started) return;
  started = true;
  try {
    window.addEventListener("eip6963:announceProvider", (event) => {
      const detail = (
        event as CustomEvent<{
          info?: { uuid?: string; name?: string; icon?: string; rdns?: string };
          provider?: Eip1193Provider;
        }>
      ).detail;
      if (!detail?.provider || typeof detail.provider.request !== "function")
        return;
      // v0.336 (bajo 140): validar anuncio EIP-6963.
      const rdns = String(detail.info?.rdns || "");
      const uuid = String(detail.info?.uuid || "");
      const id = /^[a-z0-9]+(\.[a-z0-9-]+)+$/i.test(rdns) ? rdns
        : /^[0-9a-f-]{36}$/i.test(uuid) ? uuid : "";
      if (!id || options.length >= 10) return;
      const rawIcon = String(detail.info?.icon || "");
      const icon = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[a-z0-9+/=]+$/i
        .test(rawIcon) && rawIcon.length <= 100_000 ? rawIcon : "";
      if (!options.some((o) => o.id === id)) {
        options = [
          ...options.filter((o) => o.id !== "injected" && !o.id.startsWith("injected-")),
          {
            id,
            name: String(detail.info?.name || "Wallet").slice(0, 64),
            icon,
            provider: detail.provider,
          },
        ];
        bindEvents(detail.provider);
        emit();
      }
    });
    window.dispatchEvent(new Event("eip6963:requestProvider"));
  } catch {
    // Sin EIP-6963: queda window.ethereum.
  }
  refreshOptions();
  for (const option of options) bindEvents(option.provider);
  const stored = storedWalletSession();
  const option = pickProvider(stored?.providerId);
  if (option) {
    chainId = await readChainId(option.provider);
    const accounts = await readAccounts(option.provider);
    authorizedAddress = accounts[0] ?? "";
    if (stored && accounts.includes(stored.address)) {
      currentSession = {
        ...stored,
        providerId: option.id,
        providerName: option.name,
      };
      armSessionExpiry();
    }
  }
  checking = false;
  emit();
  // Algunas extensiones inyectan tarde: un segundo vistazo.
  window.setTimeout(() => {
    refreshOptions();
    for (const option of options) bindEvents(option.provider);
    emit();
  }, 800);
}

export function walletErrorDetail(error: unknown): string {
  if (error && typeof error === "object") {
    const e = error as { code?: unknown; message?: unknown };
    if (e.code === 4001) return "user_rejected";
    if (e.code === -32002) return "request_pending";
    if (typeof e.message === "string" && e.message) return e.message;
  }
  return error instanceof Error ? error.message : String(error ?? "unknown_error");
}

/** Pide cambiar a Base Sepolia y la añade si la wallet no la
 *  conoce (4902). Devuelve true si quedó en la red. */
export async function ensureWalletChain(): Promise<boolean> {
  const option = pickProvider();
  if (!option) return false;
  const current = await readChainId(option.provider);
  chainId = current;
  if (current === WALLET_CHAIN_ID) {
    emit();
    return true;
  }
  const hexId = `0x${WALLET_CHAIN_ID.toString(16)}`;
  try {
    await option.provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: hexId }],
    });
  } catch (error) {
    const code = (error as { code?: unknown })?.code;
    if (code !== 4902) throw error;
    await option.provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: hexId,
          chainName: WALLET_NETWORK_NAME,
          nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: [GOLD_PURCHASE_CONFIG.rpcUrl],
          blockExplorerUrls: [GOLD_PURCHASE_CONFIG.explorerUrl],
        },
      ],
    });
  }
  chainId = await readChainId(option.provider);
  emit();
  return chainId === WALLET_CHAIN_ID;
}

/** Conectar = autorizar la cuenta en la extensión + firmar el
 *  mensaje de sesión. Sin servidor de terceros en ningún paso. */
export async function connectWallet(optionId?: string): Promise<WalletSession> {
  const option = pickProvider(optionId);
  if (!option) throw new Error("no_wallet_provider");
  bindEvents(option.provider);
  const accountsRaw = (await option.provider.request({
    method: "eth_requestAccounts",
  })) as unknown;
  const accounts = Array.isArray(accountsRaw)
    ? accountsRaw.filter(isAddress).map((a) => a.toLowerCase())
    : [];
  const address = accounts[0];
  if (!address) throw new Error("no_account");
  authorizedAddress = address;
  // Red correcta desde el inicio; si el jugador rechaza el
  // cambio puede jugar igual y cambiarla luego (comprar exige
  // Base Sepolia y la tienda lo pide).
  try {
    await ensureWalletChain();
  } catch {
    chainId = await readChainId(option.provider);
  }
  // Revocar la sesión anterior ANTES de pedir el challenge
  // (v0.220): reconectar no deja vivo el token viejo, y el
  // challenge nuevo nace después de la época de revocación.
  const previousToken =
    currentSession?.token ?? storedWalletSession()?.token ?? null;
  if (previousToken) await revokeSessionOnServers(previousToken, true);
  currentSession = null;
  saveSession(null);
  // Challenge emitido por el servidor: nonce y fechas suyos.
  // Si el servidor no responde, no se firma nada (fail closed,
  // sin fallback a nonce del cliente).
  let challenge: { nonce: string; issuedAt: number; expiresAt: number };
  try {
    const res = await fetch(GOLD_API_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "sessionChallenge", address }),
    });
    const data = (await res.json().catch(() => null)) as
      | { nonce?: unknown; issuedAt?: unknown; expiresAt?: unknown }
      | null;
    if (!res.ok || !data ||
        typeof data.nonce !== "string" ||
        !/^[0-9a-f]{32}$/.test(data.nonce) ||
        typeof data.issuedAt !== "number" ||
        typeof data.expiresAt !== "number")
      throw new Error("bad_challenge");
    challenge = {
      nonce: data.nonce, issuedAt: data.issuedAt, expiresAt: data.expiresAt,
    };
  } catch {
    throw new Error(
      "session_challenge_unavailable: el servidor no emitió el reto de sesión; inténtalo de nuevo",
    );
  }
  const { issuedAt, expiresAt, nonce } = challenge;
  const domain = sessionDomain();
  const signature = (await option.provider.request({
    method: "personal_sign",
    params: [loginMessage(address, domain, nonce, issuedAt, expiresAt), address],
  })) as string;
  if (typeof signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(signature))
    throw new Error("bad_signature");
  const base = {
    address,
    domain,
    nonce,
    issuedAt,
    expiresAt,
    signature,
    providerId: option.id,
    providerName: option.name,
  };
  currentSession = { ...base, token: sessionToken(base) };
  saveSession(currentSession);
  // v0.593 (run-8): registrar la firma dentro de los 10 min
  // del challenge; sin esto la sesión stateless caduca.
  try {
    await fetch(GOLD_API_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${currentSession.token}`,
      },
      body: JSON.stringify({ action: "sessionSeen" }),
    });
  } catch { /* la primera sync dentro de 10 min la registra */ }
  armSessionExpiry();
  checking = false;
  emit();
  return currentSession;
}

/** Revoca la sesión actual en los backends propios (oro y
 *  referidos) antes de borrarla localmente: el nonce deja de
 *  valer aunque alguien hubiera copiado el token. Best effort
 *  con timeout corto; la sesión local se cierra igual. */
async function revokeSessionOnServers(
  token: string,
  all = false,
): Promise<void> {
  const urls = [GOLD_API_URL, REFERRALS_API_URL,
    "https://orc-shelter.vercel.app/api/social"];
  await Promise.allSettled(urls.map(async (url) => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5_000);
    try {
      await fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: "revokeSession", all }),
      });
    } finally {
      window.clearTimeout(timer);
    }
  }));
}

export async function disconnectWallet(): Promise<void> {
  const option = pickProvider();
  const token = currentSession?.token ?? storedWalletSession()?.token ?? null;
  // Desconectar revoca TODO (v0.220): ninguna sesión anterior
  // de esta wallet sigue valiendo.
  if (token) await revokeSessionOnServers(token, true);
  currentSession = null;
  authorizedAddress = "";
  saveSession(null);
  emit();
  try {
    await option?.provider.request({
      method: "wallet_revokePermissions",
      params: [{ eth_accounts: {} }],
    });
  } catch {
    // No todas las wallets lo soportan: la sesión local ya se cerró.
  }
}

/** Envía una transacción con la wallet conectada (la extensión
 *  muestra su confirmación). Devuelve el hash. */
export async function sendWalletTransaction(input: {
  to: string;
  data: string;
  value: bigint;
  /** Límite de gas ya estimado por el cliente (v0.473):
   *  sin él la wallet mostraba comisión «--» y Confirmar
   *  desactivado cuando su estimación fallaba. */
  gasLimit?: bigint;
}): Promise<string> {
  const session = currentSession ?? storedWalletSession();
  if (!session) throw new Error("no_session");
  const option = pickProvider(session.providerId);
  if (!option) throw new Error("no_wallet_provider");
  const accounts = await readAccounts(option.provider);
  if (!accounts.includes(session.address)) {
    // La extensión bloqueó o cambió de cuenta: reautorizar.
    const requested = (await option.provider.request({
      method: "eth_requestAccounts",
    })) as unknown;
    const list = Array.isArray(requested)
      ? requested.filter(isAddress).map((a) => a.toLowerCase())
      : [];
    if (!list.includes(session.address)) throw new Error("wrong_account");
  }
  const onChain = await ensureWalletChain();
  if (!onChain) throw new Error("wrong_chain");
  const hash = (await option.provider.request({
    method: "eth_sendTransaction",
    params: [
      {
        from: session.address,
        to: input.to,
        data: input.data,
        value: `0x${input.value.toString(16)}`,
        ...(input.gasLimit && input.gasLimit > 0n
          ? { gas: `0x${input.gasLimit.toString(16)}` }
          : {}),
        chainId: `0x${WALLET_CHAIN_ID.toString(16)}`,
      },
    ],
  })) as string;
  if (typeof hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(hash))
    throw new Error("bad_tx_hash");
  return hash.toLowerCase();
}

/** Añade un token ERC-20 a la wallet del jugador con su
 *  logo (wallet_watchAsset, v0.370: GGOLD nuevo). Devuelve
 *  true si la wallet lo aceptó; sin sesión o sin proveedor
 *  devuelve false sin lanzar. */
export async function addTokenToWallet(input: {
  address: string;
  symbol: string;
  decimals: number;
  image: string;
}): Promise<boolean> {
  const session = currentSession ?? storedWalletSession();
  if (!session) return false;
  const option = pickProvider(session.providerId);
  if (!option) return false;
  try {
    const ok = await option.provider.request({
      method: "wallet_watchAsset",
      params: {
        type: "ERC20",
        options: {
          address: input.address,
          symbol: input.symbol,
          decimals: input.decimals,
          image: input.image,
        },
      },
    });
    return ok === true;
  } catch {
    return false;
  }
}

/** true si parece un teléfono/tableta (para el aviso de abrir
 *  en el navegador de una wallet cuando no hay extensión). */
export function isMobileBrowser(): boolean {
  try {
    if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent))
      return true;
    // Teléfono/tablet sin UA móvil claro (o vista estrecha
    // táctil): el aviso útil es abrir en la app de wallet.
    const narrow = window.innerWidth > 0 && window.innerWidth < 760;
    const touch =
      navigator.maxTouchPoints > 0 ||
      window.matchMedia?.("(pointer: coarse)").matches;
    return narrow && Boolean(touch);
  } catch {
    return false;
  }
}
