// Ghorzun — cliente del sistema de referidos.
//
// Backend real compartido entre jugadores: función serverless
// /api/referrals en el despliegue de Vercel (api/referrals.js en
// el repo). La identidad es la dirección de la wallet del
// navegador, verificada en el servidor con la firma de sesión
// (personal_sign): sin cuentas de correo ni servidor de
// terceros. Se llama por URL absoluta para que funcione igual
// en orc-shelter.vercel.app y en el Space.

import { confirmLegacyMigration, currentWalletAddress, getWalletToken, legacyClaim } from "./wallet";

export const REFERRALS_API_URL =
  "https://orc-shelter.vercel.app/api/referrals";

export interface ReferralEntry {
  /** Nombre de usuario o identificador enmascarado. El correo
   *  nunca sale del servidor (corrección 2026-12-21). */
  name: string;
  registeredAt: number;
  /** Hierro generado por este referido (acreditado; dos monedas 2026-12-21). */
  generated: number;
  /** Hierro que me ha generado (5%). */
  earned: number;
}

export interface ReferralState {
  code: string;
  inviteUrl: string;
  referredByCode: string | null;
  /** Wallet de quien me refirió (para el reparto del 5% en el
   *  contrato de cobro); null si aún no tiene o es anterior. */
  referredByAddress?: string | null;
  /** Caja de bienvenida: `gold` es el importe en HIERRO (nombre
   *  del protocolo conservado); sin oro gratis (v0.206). Se
   *  reentrega con el mismo id hasta confirmar lo aplicado. */
  welcome: {
    id: string;
    /** Hierro disponible AHORA (tramo desbloqueado, v0.134). */
    gold: number;
    /** Ítem raro, solo en el primer tramo ("" después). */
    itemId: string;
    firstRelease?: boolean;
    /** Hierro ya entregado en tramos anteriores. */
    released?: number;
    /** Hierro aún bloqueado hasta progresar (24/72 h + generado). */
    locked?: number;
  } | null;
  welcomeClaimed: boolean;
  referrals: ReferralEntry[];
  pending: number;
  totalEarned: number;
  totalClaimed: number;
  /** Todos los reclamos sin aplicar (viejo primero). */
  claims?: { id: string; amount: number }[];
  lastClaim: { id: string; amount: number } | null;
  refError?: string | null;
}

const PENDING_REF_KEY = "ghorzun-ref-pending-v1";
const CODE_RE = /^[A-Za-z0-9]{6}$/;

/** Captura ?ref=CODIGO de la URL de invitación y lo guarda hasta
 *  que el jugador inicia sesión (se aplica una sola vez). */
export function capturePendingRef(): string | null {
  try {
    // v0.593 (run-8): un código nuevo en la URL reemplaza al
    // guardado sin confirmar y caduca a las 24 h; el primero
    // ya no gana una semana en silencio.
    const urlRef = new URLSearchParams(window.location.search)
      .get("ref");
    if (urlRef && CODE_RE.test(urlRef.trim())) {
      const code = urlRef.trim().toUpperCase();
      window.localStorage.setItem(
        PENDING_REF_KEY, JSON.stringify({ code, at: Date.now() }));
      return code;
    }
    const raw = window.localStorage.getItem(PENDING_REF_KEY);
    let kept: { code: string; at: number } | null = null;
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { code?: string; at?: number };
        if (parsed.code && CODE_RE.test(parsed.code) &&
            Date.now() - (parsed.at || 0) < 24 * 3600_000)
          kept = { code: parsed.code.toUpperCase(), at: parsed.at || Date.now() };
      } catch {
        if (CODE_RE.test(raw)) kept = { code: raw.toUpperCase(), at: Date.now() };
      }
      if (!kept) window.localStorage.removeItem(PENDING_REF_KEY);
    }
    if (kept) return kept.code;
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (ref && CODE_RE.test(ref.trim())) {
      const code = ref.trim().toUpperCase();
      window.localStorage.setItem(
        PENDING_REF_KEY, JSON.stringify({ code, at: Date.now() }));
      return code;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearPendingRef() {
  try {
    window.localStorage.removeItem(PENDING_REF_KEY);
  } catch {
    // Sin almacenamiento: nada que limpiar.
  }
}

async function callReferrals(
  action: string,
  extra: Record<string, unknown> = {},
): Promise<ReferralState> {
  const token = getWalletToken();
  if (!token) throw new Error("no_session");
  const walletAtCall = currentWalletAddress();
  const legacy = legacyClaim();
  if (legacy)
    extra = { ...extra, legacyUserId: legacy.userId, legacyWallet: legacy.wallet, legacyProof: legacy.proof };
  // Con límite de tiempo: sin él, una petición colgada dejaba
  // el botón RECLAMAR deshabilitado («RECLAMANDO…») para siempre.
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 20_000);
  let res: Response;
  try {
    res = await fetch(REFERRALS_API_URL, {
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
        ? "timeout_20s: el servidor de referidos no respondió"
        : `network_error: ${error instanceof Error ? error.message : String(error)}`,
    );
  } finally {
    window.clearTimeout(timer);
  }
  let data: (ReferralState & { ok?: boolean; error?: string }) | null = null;
  try {
    data = (await res.json()) as ReferralState & {
      ok?: boolean;
      error?: string;
    };
  } catch {
    data = null;
  }
  if (!res.ok || !data || data.ok !== true) {
    throw new Error(data?.error || `http_${res.status}`);
  }
  // v0.336 (bajo 137): respuesta ligada a la wallet que pidió.
  if (currentWalletAddress() !== walletAtCall)
    throw new Error("stale_session");
  if ((data as { legacyMigrated?: boolean }).legacyMigrated === true)
    confirmLegacyMigration("referrals");
  return data;
}

export interface ReferralProfile {
  /** Solo el nombre de usuario visible: la identidad la toma el
   *  servidor de la firma de sesión de la wallet, no del body. */
  name?: string;
}

/** Estado propio (crea cuenta/código si es nueva y aplica el
 *  código pendiente si lo hay). v0.314: llamadas idénticas en
 *  vuelo comparten petición (entrar + abrir panel a la vez). */
let referralMeInFlight: {
  key: string;
  promise: Promise<ReferralState>;
} | null = null;
export function fetchReferralState(
  profile: ReferralProfile,
  refCode?: string | null,
): Promise<ReferralState> {
  const key = `${currentWalletAddress()}|${profile.name ?? ""}|${refCode ?? ""}`;
  if (referralMeInFlight?.key === key) return referralMeInFlight.promise;
  const promise = callReferrals("me", {
    name: profile.name ?? "",
    refCode: refCode ?? "",
  }).finally(() => {
    if (referralMeInFlight?.promise === promise)
      referralMeInFlight = null;
  });
  referralMeInFlight = { key, promise };
  return promise;
}

export function confirmWelcomeClaimed(
  profile: ReferralProfile,
  welcomeId: string,
  welcomeAppliedTotal?: number,
): Promise<ReferralState> {
  return callReferrals("welcomeClaimed", {
    name: profile.name ?? "",
    welcomeId,
    ...(typeof welcomeAppliedTotal === "number"
      ? { welcomeAppliedTotal }
      : {}),
  });
}

/** Reporta el contador acumulado de HIERRO generado (campo
 *  goldGeneratedTotal por compatibilidad; el servidor acredita
 *  el 5% del incremento a quien refirió, reclamable en hierro). */
export function reportGoldGenerated(
  profile: ReferralProfile,
  goldGeneratedTotal: number,
): Promise<ReferralState> {
  return callReferrals("report", {
    name: profile.name ?? "",
    goldGeneratedTotal,
  });
}

/** Reclama el saldo. appliedClaimIds = reclamos que esta
 *  partida ya sumó a su hierro: el servidor los confirma y crea el
 *  reclamo nuevo aunque quedara uno sin confirmar (ese era el
 *  bloqueo del saldo, 2026-12-21). */
export function claimReferralGold(
  profile: ReferralProfile,
  appliedClaimIds: string[] = [],
): Promise<ReferralState> {
  return callReferrals("claim", {
    name: profile.name ?? "",
    appliedClaimIds,
  });
}

export function confirmClaimApplied(
  profile: ReferralProfile,
  claimId: string,
): Promise<ReferralState> {
  return callReferrals("claimApplied", {
    name: profile.name ?? "",
    claimId,
  });
}
