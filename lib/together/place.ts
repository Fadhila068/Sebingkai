/**
 * "Jakarta · 19:04" under each camera (N7): the city of the browser's time zone and
 * its local time. No location permission is ever asked.
 */
export function timeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** "Asia/Jakarta" → "Jakarta", "America/Argentina/Buenos_Aires" → "Buenos Aires". */
export function cityOf(tz: string): string {
  const last = tz.split("/").pop() ?? tz;
  return last.replace(/_/g, " ") || tz;
}

/** "19:04" in that time zone (24 h). */
export function localTime(tz: string, at = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(at);
  } catch {
    return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }).format(at);
  }
}
