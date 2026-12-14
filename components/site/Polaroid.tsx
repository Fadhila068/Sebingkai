import type { WallItem } from "@/lib/api/types";
import { wallLabel } from "@/lib/wall/source";
import { WallImage } from "./WallImage";

/**
 * Polaroid from the Memory Wall (Figma 3:110…): cream card, 7 px border,
 * photo about 69% of the height, Caveat caption underneath. Sizes in design px.
 * A real strip sits whole on the photo area (owner decision, 10 Dec 2026).
 */
export function Polaroid({ item, w, h, captionSize }: { item: WallItem; w: number; h: number; captionSize: number }) {
  const photoH = Math.round(h * 0.69);
  return (
    <figure
      className="relative bg-cream shadow-[0_6px_14px_rgb(43_33_28/0.22)] transition-shadow duration-300 group-hover:shadow-[0_18px_32px_rgb(43_33_28/0.32)]"
      style={{ width: w, height: h, padding: 7 }}
    >
      <div className="relative w-full overflow-hidden bg-paper-deep" style={{ height: photoH }}>
        <WallImage item={item} sizes={`${w}px`} />
      </div>
      <figcaption
        className="truncate pt-1 text-center font-hand font-bold leading-tight text-ink"
        style={{ fontSize: captionSize }}
      >
        {wallLabel(item)}
      </figcaption>
    </figure>
  );
}
