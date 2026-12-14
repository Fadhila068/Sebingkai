"use client";

import Link from "next/link";
import { type CatalogFrame, frameNeighbours } from "@/lib/frames/catalog";
import { FrameLightbox } from "./FrameLightbox";
import { useLibrary } from "./useLibrary";

/**
 * Frame Detail over the live library (phase 6): launch frames open instantly from the
 * catalog, frames added in the admin panel once `GET /frames` answers. The 1 / N
 * navigation follows the published list.
 */
export function LiveFrameLightbox({ slug, initial }: { slug: string; initial?: CatalogFrame }) {
  const { frames, ready } = useLibrary();
  const frame = frames.find((f) => f.slug === slug) ?? (ready ? undefined : initial);
  const nav = frame && frameNeighbours(slug, frames.some((f) => f.slug === slug) ? frames : [frame]);

  if (frame && nav) return <FrameLightbox key={`${frame.slug}-${frame.art ? "art" : "look"}`} frame={frame} {...nav} />;
  if (!ready) return null;
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-ink/60 p-6" role="dialog" aria-modal="true" aria-labelledby="frame-missing">
      <div className="flex max-w-[420px] flex-col items-center gap-4 rounded-lg border-2 border-ink bg-cream p-8 text-center">
        <h2 id="frame-missing" className="font-display text-3xl italic">
          This frame is off the wall.
        </h2>
        <p className="text-sm leading-[22px] text-muted">It isn&apos;t in the library any more, or the link is mistyped.</p>
        <Link
          href="/frames"
          scroll={false}
          className="rounded-md border-2 border-curtain-deep bg-curtain-red px-7 py-4 font-mono text-[15px] font-bold text-cream"
        >
          ←&nbsp;&nbsp;BACK TO FRAMES
        </Link>
      </div>
    </div>
  );
}
