"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { primaryButton, primaryDisabled, secondaryButton } from "@/components/ui/Button";
import { api, errorMessage } from "@/lib/api";
import type { Order } from "@/lib/api/types";
import { downloadBlob } from "@/lib/compose/draw";
import type { SessionLink } from "@/lib/booth/link";
import { currentOrder, mmss, POLL_ORDER_MS, refreshOrder, rupiah, secondsLeft } from "@/lib/booth/payment";
import { DownloadIcon } from "./icons";

type Phase =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "pending"; note?: string }
  | { kind: "checking" }
  | { kind: "paid" }
  | { kind: "expired" }
  | { kind: "failed" };

/**
 * Pop-up QRIS (Figma 73:3408), opened by "NEXT: ENTER BOOTH" in Customize Premium (K2).
 * Polls the order every 3 s; "I'VE PAID" only asks for the status (K19).
 * Derived states (not in Figma): not paid yet, expired, failed → new QR, paid ✓.
 */
export function QrisModal({
  link,
  email,
  onClose,
  onPaid,
  together,
}: {
  link: SessionLink;
  email: string;
  onClose: () => void;
  onPaid: () => void;
  /** Together host (Figma D3c 73:3564): one payment for both; the guest joins free (K8). */
  together?: { partner: string };
}) {
  const partner = together?.partner || "them";
  const reduced = useReducedMotion();
  const [order, setOrder] = useState<Order | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [qr, setQr] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [attempt, setAttempt] = useState<{ fresh: boolean; n: number }>({ fresh: false, n: 0 });
  const dialog = useRef<HTMLDivElement>(null);
  const paidOnce = useRef(false);
  // Parents may pass new callbacks on every render; the flow must not restart because of it.
  const onPaidRef = useRef(onPaid);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onPaidRef.current = onPaid;
    onCloseRef.current = onClose;
  }, [onPaid, onClose]);

  const apply = useCallback(
    (o: Order, note?: string) => {
      setOrder(o);
      if (o.status === "paid") {
        setPhase({ kind: "paid" });
        if (!paidOnce.current) {
          paidOnce.current = true;
          window.setTimeout(() => onPaidRef.current(), reduced ? 300 : 1100);
        }
      } else if (o.status === "expired") setPhase({ kind: "expired" });
      else if (o.status === "failed") setPhase({ kind: "failed" });
      else setPhase({ kind: "pending", note });
    },
    [reduced],
  );

  // Get (or reuse) the QR for this session.
  useEffect(() => {
    let live = true;
    currentOrder(api, link, attempt.fresh).then(
      (o) => live && apply(o),
      (e) => live && setPhase({ kind: "error", message: errorMessage(e) }),
    );
    return () => {
      live = false;
    };
  }, [link, attempt, apply]);

  // Render the QR from the raw QRIS string (K27).
  useEffect(() => {
    if (!order) return;
    let live = true;
    import("qrcode")
      .then((QR) =>
        QR.toDataURL(order.qrisString, { width: 560, margin: 1, errorCorrectionLevel: "M", color: { dark: "#2b211c", light: "#fff9ee" } }),
      )
      .then((url) => live && setQr(url))
      .catch(() => live && setQr(null));
    return () => {
      live = false;
    };
  }, [order]);

  // Poll the status every 3 s while the QR can still be paid.
  const waiting = phase.kind === "pending" && !!order;
  useEffect(() => {
    if (!waiting || !order) return;
    const t = window.setInterval(() => {
      refreshOrder(api, link, order).then(
        (o) => o.status !== "pending" && apply(o),
        () => undefined, // A missed poll is fine; the next one (or "I'VE PAID") retries.
      );
    }, POLL_ORDER_MS);
    return () => window.clearInterval(t);
  }, [waiting, order, link, apply]);

  // Timer: tick every second; at 00:00 ask the backend once.
  const left = order ? secondsLeft(order, now) : 0;
  useEffect(() => {
    if (!waiting) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [waiting]);
  useEffect(() => {
    if (!waiting || !order || left > 0) return;
    refreshOrder(api, link, order).then(
      (o) => apply(o.status === "pending" ? { ...o, status: "expired" } : o),
      () => setPhase({ kind: "expired" }),
    );
  }, [waiting, left, order, link, apply]);

  // Esc closes; focus the dialog on open and give focus back on close.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
      if (e.key === "Tab" && dialog.current) {
        const items = dialog.current.querySelectorAll<HTMLElement>("button:not(:disabled), a[href]");
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, []);

  async function iPaid() {
    if (!order) return;
    setPhase({ kind: "checking" });
    try {
      const o = await refreshOrder(api, link, order);
      apply(o, o.status === "pending" ? "We haven't received it yet. It can take a few seconds after you pay — try again in a moment." : undefined);
    } catch (e) {
      setPhase({ kind: "pending", note: errorMessage(e) });
    }
  }

  async function saveQr() {
    if (!qr) return;
    const blob = await (await fetch(qr)).blob();
    downloadBlob(blob, `photobooth-qris-${order?.orderId ?? "payment"}.png`);
  }

  const newQr = () => {
    setQr(null);
    setPhase({ kind: "loading" });
    setAttempt((a) => ({ fresh: true, n: a.n + 1 }));
  };

  const dead = phase.kind === "expired" || phase.kind === "failed";
  const status: { dot: string; text: string; right?: string } =
    phase.kind === "paid"
      ? { dot: "bg-step-sage", text: "Payment received — opening your booth…" }
      : phase.kind === "expired"
        ? { dot: "bg-curtain-red", text: "This QR has expired. No money was taken.", right: "EXPIRED" }
        : phase.kind === "failed"
          ? { dot: "bg-curtain-red", text: "The payment didn't go through. No money was taken.", right: "FAILED" }
          : phase.kind === "checking"
            ? { dot: "animate-pulse bg-step-mustard", text: "Checking your payment…", right: order ? `EXPIRES ${mmss(left)}` : undefined }
            : phase.kind === "error"
              ? { dot: "bg-curtain-red", text: phase.message }
              : { dot: "animate-pulse bg-step-mustard", text: phase.kind === "loading" ? "Making your QR…" : "Waiting for payment…", right: order ? `EXPIRES ${mmss(left)}` : undefined };

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-ink/60 p-3 sm:items-center sm:p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onClick={onClose}
    >
      <motion.div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="qris-title"
        aria-describedby="qris-body"
        tabIndex={-1}
        initial={{ y: reduced ? 0 : 48, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: reduced ? 0 : 32, opacity: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-[520px] flex-col gap-5 rounded-md border-[1.5px] border-ink bg-cream p-5 shadow-[6px_6px_0_var(--color-ink)] outline-none sm:gap-6 sm:p-[34px]"
      >
        {/* Modal Top (73:3409) */}
        <div className="flex items-center justify-between gap-4">
          <p className="flex items-center gap-2 font-mono text-xs tracking-[0.16em] text-curtain-red">
            <span aria-hidden className="h-[1.5px] w-6 bg-curtain-red" />
            {together ? "PREMIUM · TOGETHER · HOST PAYS" : "PREMIUM · PAY TO UNLOCK"}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close — your customizations stay saved"
            className="grid size-9 place-items-center rounded-full border-[1.5px] border-line text-lg leading-none hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            ×
          </button>
        </div>
        <div>
          <h2 id="qris-title" className="font-display text-[30px] leading-tight sm:text-[36px]">
            {together ? "Unlock the booth for two." : "Scan to unlock your booth."}
          </h2>
          <p id="qris-body" className="mt-2 text-[15px] leading-[23px] text-muted">
            {together
              ? `One payment covers both of you — ${together.partner || "your person"} joins free. Scan with any QRIS app: GoPay, OVO, DANA, ShopeePay or m-banking.`
              : "Pay once with any QRIS app — GoPay, OVO, DANA, ShopeePay or m-banking. The booth opens the moment your payment lands."}
          </p>
        </div>

        {/* QR card */}
        <div className="flex flex-col items-center gap-4 rounded-md border-[1.5px] border-(--color-dashed) bg-paper p-4 sm:flex-row sm:items-center sm:gap-5">
          <div className="relative grid size-[184px] shrink-0 place-items-center rounded-xs border-[1.5px] border-ink bg-cream p-2 sm:size-[172px]">
            {qr && !dead ? (
              // eslint-disable-next-line @next/next/no-img-element -- generated data URL
              <img src={qr} alt={`QRIS code for ${order ? rupiah(order.amount) : "your payment"}`} className="size-full [image-rendering:pixelated]" />
            ) : (
              <div className={`size-full rounded-xs bg-paper-deep ${phase.kind === "loading" ? "animate-pulse" : ""}`} aria-hidden />
            )}
            {dead && (
              <span className="absolute inset-0 grid place-items-center p-3 text-center font-mono text-[11px] font-bold tracking-[0.14em] text-curtain-red">
                {phase.kind === "expired" ? "QR EXPIRED" : "PAYMENT FAILED"}
              </span>
            )}
            {phase.kind === "paid" && (
              <motion.span
                initial={{ scale: reduced ? 1 : 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="absolute inset-0 grid place-items-center bg-cream/85 text-5xl text-step-sage"
                aria-hidden
              >
                ✓
              </motion.span>
            )}
          </div>
          <div className="flex w-full min-w-0 flex-col items-start gap-1">
            <span className="rounded-xs bg-ink px-2 py-0.5 font-mono text-[13px] font-bold tracking-[0.1em] text-cream">QRIS</span>
            <p className="mt-1 font-display text-xl italic">{order?.merchantName ?? "photo/booth studio"}</p>
            <p className="font-mono text-[11px] text-muted">NMID · {order?.nmid ?? "…"}</p>
            <p className="mt-2 font-mono text-[11px] tracking-[0.14em] text-muted">TOTAL</p>
            <p className="font-display text-[34px] leading-none">{rupiah(order?.amount ?? 15000)}</p>
          </div>
        </div>

        <dl className="flex flex-col gap-2 border-y border-line py-3 text-sm">
          <div className="flex justify-between gap-4">
            <dt>{order?.itemLabel ?? "Premium session"}</dt>
            <dd>{rupiah(order?.amount ?? 15000)}</dd>
          </div>
          <div className="flex justify-between gap-4 text-muted">
            <dt>{together ? "Host strip goes to" : "Strip goes to"}</dt>
            <dd className="truncate text-ink">{email}</dd>
          </div>
        </dl>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-3" role="status" aria-live="polite">
            <p className="flex items-center gap-2.5 text-sm">
              <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${status.dot}`} />
              {status.text}
            </p>
            {status.right && <span className="shrink-0 font-mono text-xs tracking-[0.12em] text-muted">{status.right}</span>}
          </div>
          {phase.kind === "pending" && phase.note && <p className="text-xs leading-[18px] text-curtain-red">{phase.note}</p>}
        </div>

        {/* Modal Actions (73:3442) */}
        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          <button type="button" onClick={saveQr} disabled={!qr || dead} className={`${secondaryButton} min-h-[53px] gap-2 px-5 disabled:opacity-45`}>
            <DownloadIcon className="size-4" />
            Save QR
          </button>
          {dead || phase.kind === "error" ? (
            <button type="button" onClick={newQr} className={`${primaryButton} min-h-[53px] flex-1 px-5 font-mono text-sm tracking-[0.08em]`}>
              GET A NEW QR →
            </button>
          ) : (
            <button
              type="button"
              onClick={iPaid}
              disabled={!order || phase.kind === "checking" || phase.kind === "paid" || phase.kind === "loading"}
              className={`${primaryButton} ${primaryDisabled} min-h-[53px] flex-1 px-5 font-mono text-sm tracking-[0.08em]`}
            >
              {phase.kind === "checking" ? "CHECKING…" : together ? `I'VE PAID — INVITE ${partner.toUpperCase()}  →` : "I'VE PAID — ENTER BOOTH  →"}
            </button>
          )}
        </div>
        <p className="text-center text-xs text-muted">Payment is confirmed automatically. Close this and your customizations stay saved.</p>
      </motion.div>
    </motion.div>
  );
}
