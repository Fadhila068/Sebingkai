import { StripPreview } from "@/components/booth/StripPreview";
import type { CatalogFrame, FrameMotif } from "@/lib/frames/catalog";
import { premiumDesign } from "@/lib/frames/design";

/** Tiny line icons (lucide-style) used as the motif at the bottom of each strip. */
export function MotifIcon({ motif, className = "" }: { motif: FrameMotif; className?: string }) {
  const paths: Record<FrameMotif, React.ReactNode> = {
    film: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4" />
      </>
    ),
    moon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
    sparkle: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />,
    party: <path d="M4 20l5-13 8 8zM14 4l1 2M19 9l2-1M17 4l-1 3M20 12l-3 1" />,
    heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
    camera: (
      <>
        <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
        <circle cx="12" cy="13" r="3.5" />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      {paths[motif]}
    </svg>
  );
}

const onColor = (frame: CatalogFrame) => (frame.color === "cream" ? "text-ink" : "text-cream");

/**
 * Strip thumbnail from the Frame Library tiles (Figma "Mini Strip", 76 × 196):
 * frame color, four paper slots, motif at the bottom. Retro Film uses grey film slots.
 */
export function MiniFrameStrip({ frame }: { frame: CatalogFrame }) {
  if (frame.art) return <ArtStrip frame={frame} width={76} caption="" />;
  const film = frame.style === "film";
  return (
    <div
      className="flex w-[76px] flex-col items-center gap-1 rounded-xs border border-(--color-dashed) px-1.5 pt-1.5 pb-2 shadow-[0_6px_12px_rgb(43_33_28/0.33)]"
      style={{ background: `var(--color-${frame.color})` }}
    >
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className={`h-[38px] w-16 ${film ? "bg-silver-deep" : "bg-paper"}`} />
      ))}
      <MotifIcon motif={frame.motif} className={`mt-0.5 size-3 ${onColor(frame)}`} />
    </div>
  );
}

/** Pose silhouettes in the zoomed strip: simple line icons per shot (Figma "Pose" 24 × 24). */
const POSES = [
  "M12 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM6 20c0-3.3 2.7-6 6-6s6 2.7 6 6",
  "M8 5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM16 5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 20c0-3 2.2-5 5-5s5 2 5 5M11 20c0-3 2.2-5 5-5s5 2 5 5",
  "M12 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM5 12l4 2h6l4-4M8 20l1-6h6l1 6",
  "M7 9a2 2 0 1 0 0-.1M17 9a2 2 0 1 0 0-.1M12 20s-6-3.5-6-8M12 20s6-3.5 6-8",
];

/**
 * Zoomed strip in the Frame Detail (Figma "Photo Strip / Retro Film (zoomed)" 196 × 406).
 * Other frames reuse the same proportions with their own color (derived).
 */
export function ZoomedFrameStrip({ frame, caption = "dua kota, satu frame" }: { frame: CatalogFrame; caption?: string }) {
  if (frame.art) return <ArtStrip frame={frame} width={196} caption={caption} />;
  const film = frame.style === "film";
  const text = frame.color === "cream" ? "text-ink" : "text-on-dark";
  return (
    <div
      className="flex w-[196px] flex-col items-center gap-1.5 rounded-xs border border-silver-deep px-1.5 py-2.5"
      style={{ background: film ? "var(--color-road-asphalt)" : `var(--color-${frame.color})` }}
    >
      <p className={`font-mono text-[11px] font-bold tracking-[0.08em] ${film ? "text-road-dash" : text}`}>
        ★&nbsp;&nbsp;{frame.name.toUpperCase()}&nbsp;&nbsp;★
      </p>
      {POSES.map((pose, i) => (
        <div key={i} className="flex h-[76px] w-full gap-1.5">
          {film && <Sprockets />}
          <div
            className="grid flex-1 place-items-center"
            style={{ background: `linear-gradient(160deg, var(--color-${["step-mustard", "step-blue", "step-mauve", "step-sage"][i]}), var(--color-paper-deep))` }}
          >
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="var(--color-cream)" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d={pose} />
            </svg>
          </div>
          {film && <Sprockets />}
        </div>
      ))}
      <p className={`font-display text-[13px] italic ${film ? "text-on-dark" : text}`}>{caption}</p>
      <p className={`font-mono text-[8px] opacity-80 ${film ? "text-road-dash" : text}`}>ROLL 07&nbsp;&nbsp;·&nbsp;&nbsp;26.11.26&nbsp;&nbsp;·&nbsp;&nbsp;▸ 1A</p>
    </div>
  );
}

function Sprockets() {
  return (
    <div className="flex w-2.5 flex-col items-center justify-center gap-[9px]">
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className="h-2 w-1.5 rounded-[1.5px] bg-paper" />
      ))}
    </div>
  );
}

/** A frame with overlay art (admin panel): the same strip the booth prints, with stand-in photos. */
function ArtStrip({ frame, width, caption }: { frame: CatalogFrame; width: number; caption: string }) {
  return (
    <StripPreview
      design={premiumDesign(frame.art!)}
      caption={caption}
      date="26 · 11 · 2026"
      filterCss="none"
      className="shadow-[0_6px_12px_rgb(43_33_28/0.33)]"
      style={{ width }}
    />
  );
}
