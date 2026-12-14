/**
 * File names of a strip (owner request, 12 Dec 2026): the session's running number,
 * so downloads and email attachments line up with the order list:
 * photobooth-0042-strip.png, photobooth-0042-live.gif, photobooth-0042-print.pdf.
 * Without a number (older sessions) the day is used instead.
 */
export type StripFile = "strip" | "live" | "print" | `photo-${number}`;

const EXT: Record<string, string> = { strip: "png", live: "gif", print: "pdf" };

export function stripFileName(kind: StripFile, number?: number, day = new Date()): string {
  const id =
    number && number > 0
      ? String(number).padStart(4, "0")
      : `${day.getFullYear()}${String(day.getMonth() + 1).padStart(2, "0")}${String(day.getDate()).padStart(2, "0")}`;
  return `photobooth-${id}-${kind}.${EXT[kind] ?? "jpg"}`;
}
