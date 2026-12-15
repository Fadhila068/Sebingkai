"use client";

import { useId } from "react";
import { Switch } from "@/components/booth/Controls";

/**
 * Keep · guest's Memory Wall switch (N5, derived from the host's Toggle Row 27:1108):
 * the strip goes to review only when the host and the guest both say yes.
 */
export function WallConsent({ yes, onChange, hostName, hostYes }: { yes: boolean; onChange: (v: boolean) => void; hostName: string; hostYes: boolean }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-3">
      <p className="font-mono text-xs font-bold tracking-[0.14em]">MEMORY WALL</p>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p id={id} className="text-sm font-medium">
            Add to the Memory Wall
          </p>
          <p className="text-xs leading-[18px] text-muted" role="status" aria-live="polite">
            {yes
              ? hostYes
                ? `You both said yes — ${hostName} sends it for review.`
                : `You said yes. It goes up only if ${hostName} says yes too.`
              : "Off by default. It goes up only if you both say yes."}
          </p>
        </div>
        <Switch checked={yes} onChange={onChange} aria-labelledby={id} />
      </div>
    </div>
  );
}
