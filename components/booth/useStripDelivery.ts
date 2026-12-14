"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { nextStep, readRecord, uploadStrip, waitForEmail, writeRecord } from "@/lib/booth/delivery";
import { getLink } from "@/lib/booth/link";
import { toBlob } from "@/lib/compose/draw";

export type Delivery =
  | { phase: "idle" }
  | { phase: "saving" }
  | { phase: "save-failed"; message: string }
  | { phase: "sending" }
  | { phase: "sent"; sentAt?: string }
  | { phase: "send-failed"; message?: string }
  /** A pose was retaken after the email went out. */
  | { phase: "stale" };

/**
 * Keep: once the strip is composed, save it (upload) and email it, then keep
 * the email status on screen. `version` identifies the strip (booth store).
 */
export function useStripDelivery(strip: HTMLCanvasElement | null, version: number) {
  const [delivery, setDelivery] = useState<Delivery>({ phase: "idle" });
  const run = useRef(0);

  const go = useCallback(
    async (mode: "auto" | "resend", stopped: () => boolean = () => false) => {
      const link = getLink();
      if (!strip || !link) return;
      // A newer run (retry, resend, new strip) supersedes this one.
      const id = ++run.current;
      const cancelled = () => run.current !== id || stopped();
      const rec = readRecord(link.id);
      let step = nextStep(rec, version);

      if (step === "upload") {
        setDelivery({ phase: "saving" });
        try {
          await uploadStrip(api, link, await toBlob(strip));
        } catch (e) {
          if (!cancelled()) setDelivery({ phase: "save-failed", message: errorMessage(e) });
          return;
        }
        rec.uploadedVersion = version;
        writeRecord(rec);
        if (cancelled()) return;
        step = nextStep(rec, version);
      }

      if (step === "stale" && mode === "auto") {
        setDelivery({ phase: "stale" });
        return;
      }

      try {
        if (step === "send" || mode === "resend") {
          setDelivery({ phase: "sending" });
          await api.sendEmail(link.id, link.token);
          rec.emailedVersion = version;
          writeRecord(rec);
        }
        const status = await waitForEmail(api, link, cancelled);
        if (!status || cancelled()) return;
        setDelivery(
          status.status === "sent"
            ? { phase: "sent", sentAt: status.sentAt }
            : status.status === "failed"
              ? { phase: "send-failed" }
              : { phase: "sending" },
        );
      } catch (e) {
        if (!cancelled()) setDelivery({ phase: "send-failed", message: errorMessage(e) });
      }
    },
    [strip, version],
  );

  useEffect(() => {
    // Runs whenever a new strip is composed. Started on the next tick so the
    // flow's state updates never happen during the effect itself.
    let stopped = false;
    const t = window.setTimeout(() => go("auto", () => stopped), 0);
    return () => {
      stopped = true;
      window.clearTimeout(t);
    };
  }, [go]);

  return {
    delivery,
    retry: useCallback(() => go("auto"), [go]),
    resend: useCallback(() => go("resend"), [go]),
  };
}
