"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import type { ShareState } from "@/lib/api/types";
import { getLink } from "@/lib/booth/link";

/** How often Keep asks whether a strip waiting for review was approved. */
export const WALL_POLL_MS = 4000;

export type ShareView =
  | { phase: "waiting" }
  | { phase: "failed"; message: string }
  | { phase: "ready"; share: ShareState; saving: boolean; error?: string };

/**
 * Keep: the session's share link and Memory Wall opt-in (API_CONTRACT.md §5).
 * The link is made as soon as the strip is saved (owner decision, 10 Dec 2026);
 * `saved` turns true once the delivery flow has uploaded the strip.
 */
export function useShare(saved: boolean) {
  const [view, setView] = useState<ShareView>({ phase: "waiting" });
  const run = useRef(0);

  const load = useCallback(async () => {
    const link = getLink();
    if (!link) return;
    const id = ++run.current;
    try {
      const share = await api.createShare(link.id, link.token);
      if (run.current === id) setView({ phase: "ready", share, saving: false });
    } catch (e) {
      if (run.current === id) setView({ phase: "failed", message: errorMessage(e) });
    }
  }, []);

  useEffect(() => {
    if (!saved) return;
    // Next tick: no state change during the effect itself.
    const t = window.setTimeout(load, 0);
    return () => window.clearTimeout(t);
  }, [saved, load]);

  const pending = view.phase === "ready" && view.share.wallStatus === "pending";
  useEffect(() => {
    if (!pending) return;
    const link = getLink();
    if (!link) return;
    const t = window.setInterval(async () => {
      try {
        const share = await api.getShareState(link.id, link.token);
        setView((v) => (v.phase === "ready" && !v.saving ? { ...v, share } : v));
      } catch {
        // Keep the last known state; the next poll tries again.
      }
    }, WALL_POLL_MS);
    return () => window.clearInterval(t);
  }, [pending]);

  const setWall = useCallback(async (onWall: boolean, displayName: string) => {
    const link = getLink();
    if (!link) return;
    const id = ++run.current;
    setView((v) => (v.phase === "ready" ? { ...v, saving: true, error: undefined } : v));
    try {
      const share = await api.updateShare(link.id, link.token, { onWall, displayName: displayName.trim() || undefined });
      if (run.current === id) setView({ phase: "ready", share, saving: false });
    } catch (e) {
      if (run.current === id) setView((v) => (v.phase === "ready" ? { ...v, saving: false, error: errorMessage(e) } : v));
    }
  }, []);

  return { view, retry: load, setWall };
}
