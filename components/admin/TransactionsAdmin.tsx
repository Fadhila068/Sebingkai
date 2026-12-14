"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import type { DateRange, Transaction, TransactionStatus } from "@/lib/api/types";
import { exportName, type Preset, presetRange, summarize } from "@/lib/admin/range";
import { downloadBlob } from "@/lib/compose/draw";
import { AdminHeader, useAdmin } from "./AdminShell";
import { btnSecondary, field, focusRing, label, panel, rupiah, when } from "./ui";

const PRESETS: { id: Preset; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "7d", label: "Last 7 days" },
  { id: "month", label: "This month" },
  { id: "all", label: "All time" },
];

const STATUS_STYLE: Record<TransactionStatus, string> = {
  paid: "bg-step-sage/25 text-ink",
  pending: "bg-step-mustard/30 text-ink",
  expired: "bg-paper-deep text-muted",
  failed: "bg-curtain-red/15 text-curtain-deep",
  flagged: "bg-curtain-red text-cream",
};

const FILTERS: ("all" | TransactionStatus)[] = ["all", "paid", "pending", "expired", "failed", "flagged"];

/**
 * Transactions recap (PRD F6, F15, F24; derived screen approved 11 Dec 2026): every
 * Premium order, including failed ones, with a day range and CSV/XLSX export.
 * "Flagged" = a webhook that didn't match (amount, id or signature) and needs a look.
 */
export function TransactionsAdmin() {
  const { authError } = useAdmin();
  const [preset, setPreset] = useState<Preset | null>("month");
  const [range, setRange] = useState<DateRange>(() => presetRange("month"));
  const [status, setStatus] = useState<"all" | TransactionStatus>("all");
  const [rows, setRows] = useState<Transaction[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<"csv" | "xlsx" | null>(null);

  const load = useCallback(
    (r: DateRange) =>
      api.adminListTransactions(r).then(
        ({ transactions }) => {
          setRows(transactions);
          setError(null);
        },
        (e) => authError(e) || setError(errorMessage(e)),
      ),
    [authError],
  );

  useEffect(() => {
    const t = window.setTimeout(() => load(range), 0);
    return () => window.clearTimeout(t);
  }, [range, load]);

  const shown = useMemo(() => (rows ?? []).filter((r) => status === "all" || r.status === status), [rows, status]);
  const sum = useMemo(() => summarize(rows ?? []), [rows]);

  async function exportAs(format: "csv" | "xlsx") {
    setExporting(format);
    setError(null);
    try {
      downloadBlob(await api.adminExportTransactions(range, format), exportName(range, format));
    } catch (e) {
      if (!authError(e)) setError(errorMessage(e));
    } finally {
      setExporting(null);
    }
  }

  return (
    <>
      <AdminHeader
        eyebrow="TRANSACTIONS"
        title="Premium sessions"
        intro="Every QRIS order, paid or not. Paid status comes only from Midtrans' verified webhook."
        actions={
          <>
            <button type="button" onClick={() => exportAs("csv")} disabled={!!exporting} className={btnSecondary}>
              {exporting === "csv" ? "Exporting…" : "Export CSV"}
            </button>
            <button type="button" onClick={() => exportAs("xlsx")} disabled={!!exporting} className={btnSecondary}>
              {exporting === "xlsx" ? "Exporting…" : "Export XLSX"}
            </button>
          </>
        }
      />

      <div className={`${panel} mb-5 flex flex-wrap items-end gap-4 p-4`}>
        <div role="group" aria-label="Quick ranges" className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={preset === p.id}
              onClick={() => {
                setPreset(p.id);
                setRange(presetRange(p.id));
              }}
              className={`rounded-full border-[1.5px] px-3 py-1.5 text-[13px] font-semibold ${focusRing} ${
                preset === p.id ? "border-ink bg-ink text-cream" : "border-(--color-dashed) bg-cream hover:bg-paper"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-1">
          <span className={label}>FROM</span>
          <input
            type="date"
            className={`${field} w-[160px]`}
            value={range.from ?? ""}
            max={range.to}
            onChange={(e) => {
              setPreset(null);
              setRange((r) => ({ ...r, from: e.target.value || undefined }));
            }}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={label}>TO</span>
          <input
            type="date"
            className={`${field} w-[160px]`}
            value={range.to ?? ""}
            min={range.from}
            onChange={(e) => {
              setPreset(null);
              setRange((r) => ({ ...r, to: e.target.value || undefined }));
            }}
          />
        </label>
      </div>

      <dl className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["PAID SESSIONS", String(sum.paid)],
          ["REVENUE", rupiah(sum.revenue)],
          ["NOT PAID", String(sum.unpaid)],
          ["FLAGGED", String(sum.flagged)],
        ].map(([term, value]) => (
          <div key={term} className={`${panel} flex flex-col gap-1 p-4 ${term === "FLAGGED" && sum.flagged ? "border-curtain-red" : ""}`}>
            <dt className={label}>{term}</dt>
            <dd className={`font-display text-[26px] leading-none ${term === "FLAGGED" && sum.flagged ? "text-curtain-red" : ""}`}>
              {rows ? value : "…"}
            </dd>
          </div>
        ))}
      </dl>

      <div role="group" aria-label="Status" className="mb-3 flex flex-wrap gap-1.5">
        {FILTERS.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={status === s}
            onClick={() => setStatus(s)}
            className={`rounded-full border-[1.5px] px-3 py-1 text-xs font-semibold capitalize ${focusRing} ${
              status === s ? "border-ink bg-ink text-cream" : "border-(--color-dashed) bg-cream hover:bg-paper"
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mb-3 text-[13px] text-curtain-red">
          {error}
        </p>
      )}

      <div className={`${panel} overflow-x-auto`}>
        <table className="w-full min-w-[820px] border-collapse text-left text-[13px]">
          <caption className="sr-only">Transactions</caption>
          <thead>
            <tr className="border-b-[1.5px] border-line">
              {["TIME", "ORDER", "ITEM", "EMAIL", "AMOUNT", "STATUS"].map((h) => (
                <th key={h} scope="col" className={`px-4 py-3 ${label} ${h === "AMOUNT" ? "text-right" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows === null ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 font-mono text-xs tracking-[0.12em] text-muted">
                  LOADING…
                </td>
              </tr>
            ) : shown.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-muted">
                  No transactions in this range.
                </td>
              </tr>
            ) : (
              shown.map((r) => (
                <tr key={r.orderId} className="border-b border-line/70 last:border-0 odd:bg-paper/40">
                  <td className="px-4 py-2.5 whitespace-nowrap">{when(r.createdAt)}</td>
                  <td className="px-4 py-2.5 font-mono text-xs">{r.orderId}</td>
                  <td className="px-4 py-2.5">{r.itemLabel.replace(/^Premium session · /, "")}</td>
                  <td className="max-w-[220px] truncate px-4 py-2.5" title={r.email}>
                    {r.email}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs">{rupiah(r.amount)}</td>
                  <td className="px-4 py-2.5">
                    <span className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.08em] uppercase ${STATUS_STYLE[r.status]}`}>
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {rows && (
        <p className="mt-2 font-mono text-[10px] tracking-[0.08em] text-muted">
          {shown.length} OF {rows.length} ORDERS IN THIS RANGE
        </p>
      )}
    </>
  );
}
