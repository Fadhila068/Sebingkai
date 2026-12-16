import type { FrameColor, LayoutId } from "./options";

export const FREE_OVERLAY_FOLDER_BY_COLOR: Record<FrameColor, string> = {
  "curtain-red": "Curtain-Red",
  ink: "Ink",
  cream: "Cream",
  sage: "Sage",
  mustard: "Mustard",
  mauve: "Mauve",
};

export const FREE_OVERLAY_FILE_BY_LAYOUT: Record<LayoutId, string> = {
  "1x3": "overlay(1x3).png",
  "1x4": "overlay(1x4).png",
  "2x2": "overlay(2x2).png",
};

export function getFreeOverlayStoragePath(color: FrameColor, layout: LayoutId): string {
  const folder = FREE_OVERLAY_FOLDER_BY_COLOR[color];
  const file = FREE_OVERLAY_FILE_BY_LAYOUT[layout];
  return `${folder}/${file}`;
}

export async function fetchFreeOverlayUrl(
  color: FrameColor,
  layout: LayoutId,
): Promise<string | null> {
  if (process.env.NEXT_PUBLIC_API_MODE !== "live") return null;
  try {
    const res = await fetch(
      `/api/free-overlays?color=${encodeURIComponent(color)}&layout=${encodeURIComponent(layout)}`,
    );
    if (!res.ok) return null;
    const body = (await res.json()) as { overlayUrl?: string };
    return typeof body.overlayUrl === "string" && body.overlayUrl.length > 0
      ? body.overlayUrl
      : null;
  } catch {
    return null;
  }
}

export function loadOverlayImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
