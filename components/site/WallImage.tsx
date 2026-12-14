import Image from "next/image";
import type { WallItem } from "@/lib/api/types";
import { isSampleItem } from "@/lib/wall/source";

/**
 * Picture of a wall item. Samples are square-ish photos (cover); real strips are
 * shown whole (contain), as the owner decided (10 Dec 2026). Real strips come from
 * storage (signed URLs, or blob: URLs in the mock), so they skip the image optimizer.
 */
export function WallImage({ item, sizes, className = "" }: { item: WallItem; sizes: string; className?: string }) {
  const sample = isSampleItem(item);
  return (
    <Image
      src={item.imageUrl}
      alt=""
      fill
      sizes={sizes}
      unoptimized={!item.imageUrl.startsWith("/")}
      className={`${sample ? "object-cover" : "object-contain"} ${className}`}
    />
  );
}
