/**
 * Which backend session this tab is working on (id + bearer token from
 * `POST /sessions`). sessionStorage: survives a refresh, not a new tab.
 */

export interface SessionLink {
  id: string;
  token: string;
  /** Missing on links saved before phase 4 (= free). */
  tier?: "free" | "premium";
  /** Session number for file names; missing on older links. */
  number?: number;
  /** Missing on links saved before phase 7 (= single). */
  mode?: "single" | "together";
}

const KEY = "photobooth.session-link.v1";

export function getLink(): SessionLink | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<SessionLink>;
    if (typeof v.id !== "string" || typeof v.token !== "string") return null;
    return {
      id: v.id,
      token: v.token,
      tier: v.tier === "premium" ? "premium" : "free",
      number: typeof v.number === "number" && v.number > 0 ? v.number : undefined,
      mode: v.mode === "together" ? "together" : "single",
    };
  } catch {
    return null;
  }
}

export function setLink(link: SessionLink) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(link));
  } catch {
    // Blocked storage: the session works until the next refresh.
  }
}

export function clearLink() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
