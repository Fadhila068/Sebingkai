"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Suspense, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BOOTHS, type BoothOption } from "@/lib/booth/options";
import { updateSettings, useBooth } from "@/lib/booth/store";
import { FooterBar, StepHeader, StepSlide } from "./BoothChrome";
import { ART_CYCLE_MS, BoothArt, useArtPlayback } from "./BoothArt";

/** Page-load wave: each card's art plays once, left to right. */
const WAVE_START_MS = 450;
const WAVE_STEP_MS = 180;

/**
 * "Flash pick" (owner asked for a new press animation, 7 Dec 2026; not in Figma):
 * the card presses in, then pops up; the art tile flashes once like a camera
 * flash; the ✓ is drawn like a pen stroke. The tile shows the booth's mini strip
 * (BoothArt), which plays on hover and while picked.
 * Reduced motion: state change only.
 */
export function BoothCard({ booth, index, selected, onPick }: { booth: BoothOption; index: number; selected: boolean; onPick: () => void }) {
  const reduce = useReducedMotion();
  const artRef = useRef<SVGSVGElement>(null);
  const hover = useArtPlayback(artRef, ART_CYCLE_MS[booth.id], selected, WAVE_START_MS + index * WAVE_STEP_MS);
  return (
    <motion.button
      // No pop on page load for an already picked booth; only when it gets picked.
      initial={false}
      // Always set (scale 1 when reduced) so server and client markup match.
      whileTap={{ scale: reduce ? 1 : 0.96 }}
      animate={selected && !reduce ? { y: [0, -12, 0], scale: [1, 1.03, 1] } : { y: 0, scale: 1 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onPick}
      {...hover}
      className={`group flex h-full w-full items-center gap-4 rounded-md bg-cream p-3 text-left transition-[translate,box-shadow,border-color] duration-200 ease-[var(--ease-out)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink lg:flex-col lg:items-stretch lg:justify-center lg:gap-3.5 lg:p-4 ${
        selected
          ? "border-[3.5px] border-curtain-red shadow-[8px_8px_0_var(--color-ink)] lg:-translate-y-1"
          : "border-[1.5px] border-(--color-dashed) shadow-[3px_3px_0_var(--color-ink)] hover:-translate-y-1 hover:shadow-[6px_6px_0_var(--color-ink)]"
      }`}
    >
      <span
        className={`relative grid aspect-square w-[72px] shrink-0 place-items-center overflow-hidden rounded-sm text-cream lg:aspect-auto lg:h-[150px] lg:w-full ${booth.tone}`}
      >
        <BoothArt id={booth.id} artRef={artRef} className="absolute inset-0 size-full" />
        <AnimatePresence initial={false}>
          {selected && !reduce && (
            <motion.span
              key="flash"
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-flash"
              initial={{ opacity: 0.8 }}
              animate={{ opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.45, ease: "easeOut" }}
            />
          )}
        </AnimatePresence>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5 lg:flex-none lg:gap-3.5">
        <span className="flex items-center justify-between">
          <span className="font-mono text-[11px] tracking-[0.14em] text-muted">BOOTH {booth.number}</span>
          <span
            className={`rounded-xs px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.1em] ${
              booth.badge === "PRO" ? "bg-ink text-cream" : "bg-paper-deep text-ink"
            }`}
          >
            {booth.badge}
          </span>
        </span>
        <span className={`font-display text-2xl leading-tight lg:text-[30px] ${selected ? "italic" : ""}`}>{booth.name}</span>
        <span className="text-[13px] leading-5 text-muted lg:min-h-[63px] lg:text-sm lg:leading-[21px]">{booth.description}</span>
        <span className="mt-1 flex items-center justify-between border-t border-line pt-2.5 lg:mt-0 lg:pt-3.5">
          <span className="font-mono text-[10px] tracking-[0.1em]">{booth.meta}</span>
          <AnimatePresence initial={false} mode="wait">
            {selected ? (
              <motion.svg
                key="check"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="size-[18px] text-curtain-red"
                exit={{ opacity: 0 }}
                role="img"
                aria-label="Picked"
              >
                <motion.path
                  d="M4 12.5l5 5L20 6.5"
                  initial={{ pathLength: reduce ? 1 : 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.35, delay: 0.1, ease: "easeOut" }}
                />
              </motion.svg>
            ) : (
              <motion.span key="arrow" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} aria-hidden>
                →
              </motion.span>
            )}
          </AnimatePresence>
        </span>
      </span>
    </motion.button>
  );
}

/** Step 01 · Choose (Figma 43:1677 empty, 21:3 + 43:1133/1269/1405/1541 picked). */
export function BoothChooser() {
  const router = useRouter();
  const { settings } = useBooth();
  const picked = BOOTHS.find((b) => b.id === settings.booth) ?? null;

  const next = !picked
    ? { label: "PICK A BOOTH FIRST", onClick: () => undefined, disabled: true }
    : "href" in picked.next
      ? { label: <NextLabel text={picked.next.label} />, onClick: () => router.push((picked.next as { href: string }).href) }
      : { label: <NextLabel text={picked.next.label} />, onClick: () => undefined, disabled: true };

  return (
    <StepSlide step={1}>
      <StepHeader
        eyebrow="STEP 01 OF 05"
        title="Choose Your"
        accent="Experience."
        intro="Every booth makes a strip worth keeping. Pick the one that fits today's moment — you can switch before the flash."
        hint={
          <>
            tap a booth to
            <br />
            step inside&nbsp;&nbsp;↓
          </>
        }
      />
      <div role="radiogroup" aria-label="Booths" className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:mt-12 lg:grid-cols-5 lg:gap-5">
        {BOOTHS.map((b, i) => (
          <BoothCard key={b.id} booth={b} index={i} selected={b.id === picked?.id} onPick={() => updateSettings({ booth: b.id })} />
        ))}
      </div>
      <FooterBar
        step={1}
        summaryLabel="YOU PICKED"
        summary={picked ? picked.picked : "Nothing picked yet"}
        back={{ label: "←  Back", href: "/" }}
        next={next}
        note={
          picked && "comingSoon" in picked.next
            ? picked.next.comingSoon
            : (
                // Only this note reads the URL, so the rest of the page is in the first HTML.
                <Suspense fallback={null}>
                  <ExpiredNote />
                </Suspense>
              )
        }
      />
    </StepSlide>
  );
}

function NextLabel({ text }: { text: string }) {
  return (
    <>
      {text} <span aria-hidden className="text-lg">→</span>
    </>
  );
}

/** Set by Enter/Capture/Keep (`?expired=1`) when the saved session has expired. */
function ExpiredNote() {
  const expired = useSearchParams().get("expired") === "1";
  return expired ? <span role="status">Your last booth session expired, so we started a fresh one.</span> : null;
}
