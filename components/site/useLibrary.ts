"use client";

import { useMemo } from "react";
import { useFrames } from "@/components/booth/useStripDesign";
import { type CatalogFrame, libraryFrames } from "@/lib/frames/catalog";

/**
 * The Frame Library list: the static catalog first, then the published frames from
 * `GET /frames` (managed in the admin panel). `ready` turns true once they arrived
 * (or failed; the catalog then stays).
 */
export function useLibrary(): { frames: CatalogFrame[]; ready: boolean } {
  const { frames, error } = useFrames();
  const list = useMemo(() => libraryFrames(frames), [frames]);
  return { frames: list, ready: !!frames || !!error };
}
