"use client";

import { useEffect, useMemo, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import type { Frame } from "@/lib/api/types";
import { fetchFreeOverlayUrl } from "@/lib/booth/free-overlays";
import { layoutOption } from "@/lib/booth/options";
import type { BoothSettings } from "@/lib/booth/session";
import { getLink } from "@/lib/booth/link";
import { freeDesign, premiumDesign, type StripDesign } from "@/lib/frames/design";

/**
 * Published frames of both tiers (`GET /frames`), fetched once per page load.
 * Premium frames fill the Frame Collection; free ones (admin panel, 12 Dec 2026)
 * sit next to the six colors in Customize Free.
 */
let cache: Frame[] | null = null;
let inflight: Promise<Frame[]> | null = null;

function loadFrames(): Promise<Frame[]> {
  if (cache) return Promise.resolve(cache);
  inflight ??= api
    .getFrames()
    .then(({ frames }) => (cache = frames))
    .finally(() => (inflight = null));
  return inflight;
}

export function useFrames(enabled = true) {
  const [frames, setFrames] = useState<Frame[] | null>(cache);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    loadFrames().then(
      (f) => live && setFrames(f),
      (e) => live && setError(errorMessage(e)),
    );
    return () => {
      live = false;
    };
  }, [attempt, enabled]);

  return {
    frames,
    error,
    retry: () => {
      setError(null);
      setAttempt((a) => a + 1);
    },
  };
}

export interface BoothLook {
  premium: boolean;
  /** Null while Premium frames load (or the saved frame no longer exists). */
  design: StripDesign | null;
  frame: Frame | null;
  poses: number;
  /** "Curtain Red" / "Retro Film" */
  lookLabel: string;
  /** "1 × 4" */
  grid: string;
}

/**
 * What the strip looks like for these settings: the Premium frame; or in Free, a free
 * frame from the admin panel if one is picked, else the color + layout.
 * `allFrames` = the frames this booth can pick from (its tier).
 */
export function useBoothLook(
  settings: BoothSettings,
  /** Customize Free lists the free frames, so it always loads them. */
  opts: { listFrames?: boolean } = {},
): BoothLook & { allFrames: Frame[] | null; framesError: string | null; retryFrames: () => void } {
  const premium = settings.booth === "premium";
  const tier = premium ? "premium" : "free";
  // Elsewhere Free only needs frames when one was picked; colors draw at once.
  const { frames, error, retry } = useFrames(premium || !!settings.frameId || !!opts.listFrames);
  const tierFrames = useMemo(() => frames?.filter((f) => f.tier === tier) ?? null, [frames, tier]);
  const frame = tierFrames?.find((f) => f.id === settings.frameId) ?? null;
  // A picked free frame: wait for the list (so Keep never prints the color by mistake).
  const waiting = !premium && !!settings.frameId && !frames && !error;
  const freeKey = `${settings.layout}:${settings.frameColor}`;
  const isFreeColor = !premium && !waiting && !frame;
  const [freeOverlay, setFreeOverlay] = useState<{ key: string; url: string | null } | null>(null);

  useEffect(() => {
    if (!isFreeColor) return;
    let live = true;
    fetchFreeOverlayUrl(settings.frameColor, settings.layout).then((url) => {
      if (live) setFreeOverlay({ key: freeKey, url });
    });
    return () => {
      live = false;
    };
  }, [isFreeColor, freeKey, settings.frameColor, settings.layout]);

  const freeOverlayUrl = isFreeColor && freeOverlay?.key === freeKey ? freeOverlay.url : null;

  // Stable across renders: Keep composes (and uploads) the strip whenever the design changes.
  const design = useMemo(() => {
    if (frame) return premiumDesign(frame);
    if (premium || waiting) return null;
    const base = freeDesign(settings.layout, settings.frameColor);
    return freeOverlayUrl ? { ...base, overlay: freeOverlayUrl } : base;
  }, [premium, waiting, frame, settings.layout, settings.frameColor, freeOverlayUrl]);
  const extras = { allFrames: tierFrames, framesError: error, retryFrames: retry };
  if (!premium && !frame) {
    const layout = layoutOption(settings.layout);
    return {
      premium,
      design,
      frame: null,
      poses: layout.poses,
      lookLabel: design ? design.label.replace(/^(Strip|Grid) in /, "") : "Free frame",
      grid: layout.grid,
      ...extras,
    };
  }
  const [cols, rows] = (frame?.layout ?? "1x4").split("x");
  return {
    premium,
    design,
    frame,
    poses: frame?.slots.length ?? 4,
    lookLabel: frame?.name ?? "Premium frame",
    grid: `${cols} × ${rows}`,
    ...extras,
  };
}

/**
 * Keep: for a frame with overlay art, the strip is printed with the full-resolution
 * art of the paid session (`GET /sessions/{id}/frames/{frameId}/overlay`, K2/T2), not
 * the public thumbnail. Null while it loads; falls back to the thumbnail if it can't
 * be fetched, so a download is never blocked.
 */
export function useFullArt(design: StripDesign | null, frame: Frame | null): StripDesign | null {
  const needs = !!design?.overlay && !!frame;
  const [full, setFull] = useState<{ key: string; url: string | null } | null>(null);
  const key = design?.key ?? "";

  useEffect(() => {
    if (!needs || !frame) return;
    const link = getLink();
    let live = true;
    const done = (url: string | null) => live && setFull({ key, url });
    if (!link) done(null);
    else
      api.getFrameOverlay(link.id, link.token, frame.id).then(
        (r) => done(r.overlayUrl),
        () => done(null),
      );
    return () => {
      live = false;
    };
  }, [needs, frame, key]);

  return useMemo(() => {
    if (!design || !needs) return design;
    if (full?.key !== key) return null;
    return full.url ? { ...design, overlay: full.url } : design;
  }, [design, needs, full, key]);
}
