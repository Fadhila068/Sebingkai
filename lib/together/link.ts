/**
 * This tab's part in a Together room (phase 7): host or guest, the room code and
 * the names. sessionStorage, like the session link: each tab (each person in the
 * two-tab demo) keeps its own.
 */
export type Role = "host" | "guest";

export interface TogetherLink {
  role: Role;
  code: string;
  /** This person's name, as printed under their photos. */
  name: string;
  /** The other person's name, once known. */
  partnerName?: string;
  /** Guest only: from `POST /rooms/{code}/join`. */
  guestToken?: string;
}

const KEY = "photobooth.together.v1";

export function getTogether(): TogetherLink | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Partial<TogetherLink> | null;
    if (!v || (v.role !== "host" && v.role !== "guest") || typeof v.code !== "string" || typeof v.name !== "string") return null;
    return {
      role: v.role,
      code: v.code,
      name: v.name,
      partnerName: typeof v.partnerName === "string" ? v.partnerName : undefined,
      guestToken: typeof v.guestToken === "string" ? v.guestToken : undefined,
    };
  } catch {
    return null;
  }
}

export function setTogether(link: TogetherLink) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(link));
  } catch {
    // Blocked storage: the room works until the next refresh.
  }
}

export function clearTogether() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
