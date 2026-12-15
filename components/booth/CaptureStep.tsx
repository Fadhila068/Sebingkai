"use client";

import { TogetherCapture } from "@/components/together/TogetherCapture";
import { isTogether } from "@/lib/booth/session";
import { useBooth } from "@/lib/booth/store";
import { CaptureView } from "./CaptureView";

/** Step 04 for this booth: single (21:644) or Together (73:4386). */
export function CaptureStep() {
  const { settings } = useBooth();
  return isTogether(settings) ? <TogetherCapture /> : <CaptureView />;
}
