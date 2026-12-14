import type { AdminFrame, AdminFrameBody, Frame } from "@/lib/api/types";

/** A frame without its art URL (the art is uploaded on its own). */
export function withoutArt(frame: Frame): Omit<Frame, "thumbnailUrl"> {
  const copy: Partial<Frame> = { ...frame };
  delete copy.thumbnailUrl;
  return copy as Omit<Frame, "thumbnailUrl">;
}

/** What the admin sends back when saving a frame it loaded. */
export function frameBody(frame: AdminFrame): AdminFrameBody {
  const { published, createdAt, updatedAt, ...rest } = frame;
  void createdAt;
  void updatedAt;
  return { ...withoutArt(rest), published };
}
