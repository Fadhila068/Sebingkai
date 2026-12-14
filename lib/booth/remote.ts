import { type Api, ApiError, ERROR_CODES } from "@/lib/api";
import type { Frame, SessionSettings, Tier } from "@/lib/api/types";
import { getLink, type SessionLink, setLink } from "./link";
import type { BoothSettings } from "./session";

/** Booth settings in the contract's `Session.settings` shape. Premium: the frame decides layout. */
export function toSessionSettings(s: BoothSettings, frame?: Frame | null): SessionSettings {
  const common = {
    filter: s.filter,
    filterIntensity: s.filterIntensity,
    glow: s.glow || undefined,
    caption: s.caption.trim() || undefined,
    countdown: s.countdown,
    shutterSound: s.shutterSound,
  };
  return frame ? { ...common, frameId: frame.id, layout: frame.layout } : { ...common, frameColor: s.frameColor, layout: s.layout };
}

/**
 * Called by "NEXT: ENTER BOOTH" in Customize. Updates this tab's session, or
 * creates one when there is none, it is gone, its strip is already developed,
 * or it is for the other tier (Free ↔ Premium). Premium passes its frame.
 */
export async function saveSession(
  api: Api,
  settings: BoothSettings,
  frame?: Frame | null,
): Promise<{ link: SessionLink; created: boolean }> {
  // A free frame (admin panel) keeps the session Free.
  const tier: Tier = frame?.tier === "premium" ? "premium" : "free";
  const email = settings.email.trim();
  const body = toSessionSettings(settings, frame);
  const link = getLink();
  if (link && (link.tier ?? "free") === tier) {
    try {
      await api.updateSession(link.id, link.token, { settings: body, email });
      return { link, created: false };
    } catch (e) {
      const stale = e instanceof ApiError && (e.sessionGone || e.code === ERROR_CODES.notDraft);
      if (!stale) throw e;
    }
  }
  const { session, sessionToken } = await api.createSession({
    booth: tier,
    tier,
    mode: "single",
    settings: body,
    email,
    privacyConsent: true,
  });
  const next: SessionLink = { id: session.id, token: sessionToken, tier, number: session.number };
  setLink(next);
  return { link: next, created: true };
}

/** Free booth: colors, or a free frame from the admin panel. */
export const saveFreeSession = (api: Api, settings: BoothSettings, frame?: Frame | null) => saveSession(api, settings, frame);

export type SessionCheck = "ok" | "missing" | "gone" | "unpaid";

/**
 * After a refresh (or opening Enter/Capture/Keep directly): is there a session
 * this tab can keep using? "unpaid" = a Premium session still waiting for its
 * QRIS. Network trouble counts as "ok" so an offline blip doesn't throw the
 * photos away; the upload in Keep reports it instead.
 */
export async function checkSession(api: Api): Promise<SessionCheck> {
  const link = getLink();
  if (!link) return "missing";
  try {
    const { session } = await api.getSession(link.id, link.token);
    return session.status === "awaiting_payment" ? "unpaid" : "ok";
  } catch (e) {
    return e instanceof ApiError && e.sessionGone ? "gone" : "ok";
  }
}
