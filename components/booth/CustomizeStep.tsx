"use client";

import { isPremium } from "@/lib/booth/session";
import { useBooth } from "@/lib/booth/store";
import { CustomizeView } from "./CustomizeView";
import { PremiumCustomizeView } from "./PremiumCustomizeView";

/** Step 02 for the booth picked in Step 01: Free (21:154) or Premium (27:1115). */
export function CustomizeStep() {
  const { settings } = useBooth();
  return isPremium(settings) ? <PremiumCustomizeView /> : <CustomizeView />;
}
