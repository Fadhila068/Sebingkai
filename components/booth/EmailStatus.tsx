"use client";

import type { ReactNode } from "react";
import type { Delivery } from "./useStripDelivery";

/**
 * Keep: where the strip's email stands (derived; Keep 27:905 has no email row).
 * Same type scale as the rest of the panel: mono label, DM Sans line, underlined action.
 */
export function EmailStatus({
  email,
  delivery,
  onRetry,
  onResend,
}: {
  email: string;
  delivery: Delivery;
  onRetry: () => void;
  onResend: () => void;
}) {
  const to = <span className="font-medium break-all text-ink">{email}</span>;
  const view: { dot: string; text: ReactNode; action?: { label: string; onClick: () => void } } = (() => {
    switch (delivery.phase) {
      case "idle":
      case "saving":
        return { dot: "animate-pulse bg-step-mustard", text: <>Saving your strip…</> };
      case "save-failed":
        return {
          dot: "bg-curtain-red",
          text: <>{delivery.message} Your downloads still work.</>,
          action: { label: "Try again", onClick: onRetry },
        };
      case "sending":
        return { dot: "animate-pulse bg-step-mustard", text: <>Sending your strip to {to}…</> };
      case "sent":
        return { dot: "bg-step-sage", text: <>Sent to {to}. Check your inbox (and spam).</>, action: { label: "Resend", onClick: onResend } };
      case "send-failed":
        return {
          dot: "bg-curtain-red",
          text: <>{delivery.message ?? <>We couldn&apos;t send your strip to {to}.</>}</>,
          action: { label: "Resend", onClick: onResend },
        };
      case "stale":
        return {
          dot: "bg-step-mustard",
          text: <>You retook a pose after we emailed {to}.</>,
          action: { label: "Send the new strip", onClick: onResend },
        };
    }
  })();

  return (
    <div className="flex flex-col gap-2 rounded-md border-[1.5px] border-line bg-paper-deep/50 px-3.5 py-3">
      <p className="font-mono text-xs font-bold tracking-[0.14em]">EMAIL</p>
      <p className="flex items-start gap-2.5 text-[13px] leading-5 text-muted" role="status" aria-live="polite">
        <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${view.dot}`} />
        <span>
          {view.text}
          {view.action && (
            <>
              {" "}
              <button
                type="button"
                onClick={view.action.onClick}
                className="font-medium whitespace-nowrap text-ink underline underline-offset-2 hover:text-curtain-red focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                {view.action.label}
              </button>
            </>
          )}
        </span>
      </p>
    </div>
  );
}
