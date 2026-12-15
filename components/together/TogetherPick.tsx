"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { BoothCard } from "@/components/booth/BoothChooser";
import { FooterBar, StepHeader, StepSlide } from "@/components/booth/BoothChrome";
import { BOOTHS } from "@/lib/booth/options";
import { getBooth, updateSettings, useBooth } from "@/lib/booth/store";

const PAIR = BOOTHS.filter((b) => b.id === "free" || b.id === "premium");

/**
 * Together · pick Free or Premium for the pair (Figma D2 43:437). Same booth cards as
 * Step 01; on Premium the host pays and the guest joins free (K8).
 */
export function TogetherPick() {
  const router = useRouter();
  const { settings } = useBooth();
  const tier = settings.together.tier;

  // Landing here means the Together booth (also after a refresh).
  useEffect(() => {
    if (getBooth().settings.booth !== "together") updateSettings({ booth: "together" });
  }, []);

  const pick = (t: "free" | "premium") => updateSettings({ booth: "together", together: { ...getBooth().settings.together, tier: t } });

  return (
    <StepSlide step={1}>
      <StepHeader
        eyebrow="STEP 01 OF 05 · TOGETHER"
        title="Pick Your"
        accent="Booth, Together."
        intro="Send this link to the one you want in the frame. When they open it they land in the lobby, and you step into the booth together — even from two different cities."
        hint={
          <>
            free or premium —
            <br />
            you both get it&nbsp;&nbsp;↓
          </>
        }
      />
      <div role="radiogroup" aria-label="Booth for the two of you" className="mx-auto mt-8 grid max-w-[640px] grid-cols-1 gap-4 sm:grid-cols-2 lg:mt-12 lg:gap-5">
        {PAIR.map((b, i) => (
          <BoothCard key={b.id} booth={b} index={i} selected={b.id === tier} onPick={() => pick(b.id as "free" | "premium")} />
        ))}
      </div>
      <FooterBar
        step={1}
        summaryLabel="YOUR BOOTH"
        summary={`${tier === "premium" ? "Premium" : "Free"} · Together`}
        back={{ label: "←  Back", href: "/booth" }}
        next={{
          label: (
            <>
              NEXT: CUSTOMIZE TOGETHER <span aria-hidden className="text-lg">→</span>
            </>
          ),
          onClick: () => router.push("/booth/customize"),
        }}
      />
    </StepSlide>
  );
}
