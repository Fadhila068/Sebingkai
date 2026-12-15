/**
 * Face position check (PRD F10, phase 8a): where the biggest face sits compared with the
 * oval guide in the middle of the Enter stage. Pure maths so it can be tested; the
 * detector itself lives in faceDetector.ts.
 */

/** A face box in video pixels (as the detector reports it, not mirrored). */
export type FaceBox = { x: number; y: number; width: number; height: number };

export type FacePlacement = "ok" | "none" | "closer" | "back" | "left" | "right" | "up" | "down";

/** How far the face centre may sit from the stage centre, as a share of the visible width/height. */
const SLACK_X = 0.14;
const SLACK_Y = 0.16;
/** Face width as a share of the visible width: smaller → "closer", bigger → "back". */
const MIN_WIDTH = 0.14;
const MAX_WIDTH = 0.55;

/**
 * Where the face is, as the person sees it on the (mirrored, object-cover) stage.
 * `video` is the camera size, `view` the size of the element showing it.
 */
export function facePlacement(
  faces: FaceBox[],
  video: { width: number; height: number },
  view: { width: number; height: number },
): FacePlacement {
  if (!faces.length || !video.width || !video.height || !view.width || !view.height) return "none";
  const face = faces.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a));

  // object-cover: the video is scaled to fill the view and the overflow is cropped evenly.
  const scale = Math.max(view.width / video.width, view.height / video.height);
  const visibleW = view.width / scale;
  const visibleH = view.height / scale;
  const cropX = (video.width - visibleW) / 2;
  const cropY = (video.height - visibleH) / 2;

  // Centre in the visible area, 0–1; x is flipped because the stage is a mirror.
  const cx = 1 - (face.x + face.width / 2 - cropX) / visibleW;
  const cy = (face.y + face.height / 2 - cropY) / visibleH;
  const size = face.width / visibleW;

  if (size < MIN_WIDTH) return "closer";
  if (size > MAX_WIDTH) return "back";
  const dx = cx - 0.5;
  const dy = cy - 0.5;
  // The bigger miss wins, so the hint names one direction at a time.
  if (Math.abs(dx) / SLACK_X >= Math.abs(dy) / SLACK_Y) {
    if (dx > SLACK_X) return "left";
    if (dx < -SLACK_X) return "right";
  } else {
    if (dy > SLACK_Y) return "up";
    if (dy < -SLACK_Y) return "down";
  }
  return "ok";
}

export const FACE_COPY: Record<FacePlacement, { hint: string; status: string }> = {
  ok: { hint: "Perfect — hold that spot", status: "IN THE OVAL" },
  none: { hint: "Step into the oval — a little closer if you’re far", status: "NO FACE YET" },
  closer: { hint: "Come a little closer", status: "MOVE CLOSER" },
  back: { hint: "Lean back a little", status: "TOO CLOSE" },
  left: { hint: "Move a little to your left", status: "OFF CENTER" },
  right: { hint: "Move a little to your right", status: "OFF CENTER" },
  up: { hint: "Bring your face a little higher", status: "OFF CENTER" },
  down: { hint: "Bring your face a little lower", status: "OFF CENTER" },
};
