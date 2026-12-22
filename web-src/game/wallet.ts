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
// Sesión v2 (v0.206, segunda auditoría): al conectar, la
// wallet firma un mensaje de login (personal_sign, gratis,
// sin gas) con DOMINIO actual, NONCE aleatorio y caducidad
// corta de 24 h. Ese token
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

function sessionNonce(): string {
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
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
    const raw = window.localStorage.getItem(SESSION_KEY);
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
    if (session)
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Sin almacenamiento: la sesión vive solo en memoria.
  }
}

/** Token de sesión para los backends propios, o null. */
export function getWalletToken(): string | null {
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

/** Lee el token de la sesión anterior de las claves que dejó
 *  el login por correo (propias y espejo del SDK). */
function legacyProof(userId: string): string {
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
      try {
        const found = pick(JSON.parse(raw));
        if (found) return found;
      } catch {
        if (raw.length > 20) return raw;
      }
    }
  } catch {
    // Sin almacenamiento: sin prueba, sin migración de servidor.
  }
  return "";
}

/** Identidad de la cuenta anterior guardada en este navegador,
 *  para reclamar su partida/saldo/referidos al conectar la
 *  wallet. Se conserva hasta que el servidor confirma la
 *  migración (clearLegacyClaim) y entonces se borra todo rastro
 *  de la sesión anterior. */
export function legacyClaim(): LegacyClaim | null {
  try {
    const kept = window.localStorage.getItem(LEGACY_CLAIM_KEY);
    if (kept) {
      const parsed = JSON.parse(kept) as Partial<LegacyClaim>;
      if (parsed.userId)
        return {
          userId: parsed.userId,
          wallet: parsed.wallet ?? "",
          proof: legacyProof(parsed.userId),
        };
    }
    const raw = window.localStorage.getItem(LEGACY_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { userId?: string; address?: string };
    if (!parsed.userId) return null;
    const claim = { userId: parsed.userId, wallet: parsed.address ?? "" };
    window.localStorage.setItem(LEGACY_CLAIM_KEY, JSON.stringify(claim));
    return { ...claim, proof: legacyProof(parsed.userId) };
  } catch {
    return null;
  }
}

export function clearLegacyClaim() {
  try {
    window.localStorage.removeItem(LEGACY_CLAIM_KEY);
    window.localStorage.removeItem(LEGACY_SESSION_KEY);
    window.localStorage.removeItem(LEGACY_TOKENS_KEY);
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith("privy:") || key.startsWith("privy-"))
        window.localStorage.removeItem(key);
    }
  } catch {
    // Nada que limpiar.
  }
}

/** Confirmación de migración por backend: el reclamo solo se
 *  borra cuando oro Y referidos confirman (si uno confirma y
 *  el otro falla, el reclamo sigue vivo para reintentarlo). */
export function confirmLegacyMigration(backend: "gold" | "referrals") {
  try {
    const raw = window.localStorage.getItem(LEGACY_CLAIM_KEY);
    const parsed = raw
      ? (JSON.parse(raw) as Partial<LegacyClaim> & {
          confirmed?: Record<string, boolean>;
        })
      : null;
    if (!parsed?.userId) return;
    const confirmed = { ...(parsed.confirmed ?? {}), [backend]: true };
    if (confirmed.gold && confirmed.referrals) {
      clearLegacyClaim();
      return;
    }
    window.localStorage.setItem(
      LEGACY_CLAIM_KEY,
      JSON.stringify({ ...parsed, confirmed }),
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
  return (
    options.find((o) => o.id === preferredId) ??
    options.find((o) => o.id === currentSession?.providerId) ??
    options[0] ??
    null
  );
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
      currentSession = null;
      saveSession(null);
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
    currentSession = null;
    saveSession(null);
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
      const id = detail.info?.rdns || detail.info?.uuid || "eip6963";
      if (!options.some((o) => o.id === id)) {
        options = [
          ...options.filter((o) => o.id !== "injected" && !o.id.startsWith("injected-")),
          {
            id,
            name: detail.info?.name || "Wallet",
            icon: detail.info?.icon || "",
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
  const issuedAt = Date.now();
  const expiresAt = issuedAt + SESSION_TTL_MS;
  const domain = sessionDomain();
  const nonce = sessionNonce();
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
  checking = false;
  emit();
  return currentSession;
}

/** Revoca la sesión actual en los backends propios (oro y
 *  referidos) antes de borrarla localmente: el nonce deja de
 *  valer aunque alguien hubiera copiado el token. Best effort
 *  con timeout corto; la sesión local se cierra igual. */
async function revokeSessionOnServers(token: string): Promise<void> {
  const urls = [
    "https://orc-shelter.vercel.app/api/gold",
    "https://orc-shelter.vercel.app/api/referrals",
  ];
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
        body: JSON.stringify({ action: "revokeSession" }),
      });
    } finally {
      window.clearTimeout(timer);
    }
  }));
}

export async function disconnectWallet(): Promise<void> {
  const option = pickProvider();
  const token = currentSession?.token ?? storedWalletSession()?.token ?? null;
  if (token) await revokeSessionOnServers(token);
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
        chainId: `0x${WALLET_CHAIN_ID.toString(16)}`,
      },
    ],
  })) as string;
  if (typeof hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(hash))
    throw new Error("bad_tx_hash");
  return hash.toLowerCase();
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
