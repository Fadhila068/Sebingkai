"use client";

import { TogetherEnter } from "@/components/together/TogetherEnter";
import { isTogether } from "@/lib/booth/session";
import { useBooth } from "@/lib/booth/store";
import { EnterView } from "./EnterView";

/** Step 03 for this booth: single (21:378) or Together (73:5708 / 73:4131). */
export function EnterStep() {
  const { settings } = useBooth();
  return isTogether(settings) ? <TogetherEnter /> : <EnterView />;
}
