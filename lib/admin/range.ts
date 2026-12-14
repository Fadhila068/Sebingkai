import type { DateRange, Transaction, TransactionStatus } from "@/lib/api/types";

/** `YYYY-MM-DD` of a local day. */
export const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export type Preset = "today" | "7d" | "month" | "all";

/** The quick ranges of the transactions screen, on the admin's calendar. */
export function presetRange(preset: Preset, today = new Date()): DateRange {
  const day = isoDay(today);
  switch (preset) {
    case "today":
      return { from: day, to: day };
    case "7d": {
      const from = new Date(today);
      from.setDate(from.getDate() - 6);
      return { from: isoDay(from), to: day };
    }
    case "month":
      return { from: isoDay(new Date(today.getFullYear(), today.getMonth(), 1)), to: day };
    case "all":
      return {};
  }
}

/** Header numbers: paid sessions and their revenue, plus what needs a look. */
export function summarize(rows: Transaction[]) {
  const by = (s: TransactionStatus) => rows.filter((r) => r.status === s);
  const paid = by("paid");
  return {
    paid: paid.length,
    revenue: paid.reduce((sum, r) => sum + r.amount, 0),
    flagged: by("flagged").length,
    unpaid: by("pending").length + by("expired").length + by("failed").length,
  };
}

/** "photobooth-transactions-2026-12-01_2026-12-11.csv" */
export function exportName(range: DateRange, format: "csv" | "xlsx") {
  const span = range.from || range.to ? `${range.from ?? "start"}_${range.to ?? "today"}` : "all";
  return `photobooth-transactions-${span}.${format}`;
}
