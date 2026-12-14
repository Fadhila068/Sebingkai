/**
 * Admin panel styles (derived, approved 11 Dec 2026): the site's tokens and fonts,
 * denser like a work tool. Cream panels with the dashed border and hard ink shadow.
 */
export const panel = "rounded-md border-[1.5px] border-(--color-dashed) bg-cream shadow-[3px_3px_0_var(--color-ink)]";
export const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
export const label = "font-mono text-[10px] font-bold tracking-[0.12em] text-muted";
/** Text field without a width; `input` = full width. */
export const field =
  "min-h-10 rounded-md border-[1.5px] border-line bg-cream px-3 text-sm placeholder:text-muted/70 focus-visible:border-ink focus-visible:outline-none disabled:bg-paper-deep/60 disabled:text-muted";
export const input = `${field} w-full`;
export const btnPrimary =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-md border-2 border-curtain-deep bg-curtain-red px-4 text-[13px] font-semibold text-cream shadow-[3px_3px_0_var(--color-ink)] transition-[translate,box-shadow] duration-150 hover:-translate-y-px active:translate-y-px active:shadow-[1px_1px_0_var(--color-ink)] disabled:cursor-not-allowed disabled:border-line disabled:bg-paper-deep disabled:text-muted disabled:shadow-none " +
  focusRing;
export const btnSecondary =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-md border-2 border-ink bg-cream px-4 text-[13px] font-semibold text-ink transition-[translate,background-color] duration-150 hover:-translate-y-px hover:bg-paper active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45 " +
  focusRing;
export const btnQuiet =
  "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-2.5 text-[13px] font-semibold text-ink underline-offset-2 hover:bg-paper-deep hover:underline disabled:opacity-45 " +
  focusRing;

/** "Rp15.000" */
export const rupiah = (n: number) => `Rp${n.toLocaleString("id-ID")}`;

/** "11 Dec 2026, 14:05" in the admin's time zone. */
export const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** "3 min ago" / "2 h ago" / a date. */
export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return when(iso);
}
