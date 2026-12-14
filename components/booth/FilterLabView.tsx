"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { FILTERS, filterOption, type FilterOption } from "@/lib/booth/options";
import { updateSettings, useBooth } from "@/lib/booth/store";
import { useCamera } from "@/lib/camera/useCamera";
import type { FilterId } from "@/lib/filters/matrix";
import { Eyebrow } from "@/components/ui/Button";
import { FooterBar, StageTop } from "./BoothChrome";
import { BoothInterior } from "./BoothInterior";
import { CameraError } from "./CameraError";
import { GlowControl, IntensitySlider } from "./Controls";
import { CompareIcon, SmileIcon } from "./icons";
import { PLACEHOLDER_PHOTO, useFilterCss } from "./StripPreview";

function FilterTile({ option, selected, onPick }: { option: FilterOption; selected: boolean; onPick: () => void }) {
  const { css, defs } = useFilterCss(option.id, 100);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onPick}
      className={`flex flex-col gap-1.5 rounded-md border-[1.5px] p-1.5 text-left transition-[translate,box-shadow,border-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
        selected ? "border-ink shadow-[3px_3px_0_var(--color-ink)]" : "border-line hover:-translate-y-0.5 hover:border-ink"
      }`}
    >
      {defs}
      <span className="grid aspect-[16/10] place-items-center rounded-xs" style={{ background: PLACEHOLDER_PHOTO, filter: css }}>
        <SmileIcon className="size-5 text-cream/85" />
      </span>
      <span className={`px-0.5 text-[13px] ${selected ? "font-semibold" : ""}`}>{option.label}</span>
    </button>
  );
}

/** Filter Lab (Figma E2 73:4958): live camera, 8 filters, intensity, hold-to-compare. Nothing is recorded. */
export function FilterLabView() {
  const router = useRouter();
  const { settings } = useBooth();
  const [draft, setDraft] = useState<{ filter: FilterId; intensity: number } | null>(null);
  const [glowDraft, setGlow] = useState<number | null>(null);
  const filter = draft?.filter ?? settings.filter;
  const intensity = draft?.intensity ?? settings.filterIntensity;
  const glow = glowDraft ?? settings.glow;
  const [comparing, setComparing] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const camera = useCamera(videoRef);
  const ready = camera.status === "ready";
  const { css, defs } = useFilterCss(filter, intensity, glow);
  const option = filterOption(filter);

  const hold = (on: boolean) => () => setComparing(on);

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}>
      {defs}
      <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-3 md:gap-4">
          <Eyebrow>FILTER LAB · TRY BEFORE YOU SHOOT</Eyebrow>
          <h1 className="font-display text-[clamp(36px,4.2vw,60px)] leading-[1.05] tracking-[-0.02em]">
            Try Every <em className="text-curtain-red">Filter.</em>
          </h1>
        </div>
        <p className="hidden text-right font-display text-[22px] leading-7 text-curtain-red italic md:block">
          that&apos;s your real
          <br />
          camera — go on&nbsp;&nbsp;↙
        </p>
      </header>
      <div className="grid gap-5 lg:grid-cols-[1fr_352px] lg:gap-6">
        <BoothInterior
          videoRef={videoRef}
          videoFilter={comparing ? "none" : css}
          showVideo={ready}
          curtains={false}
          className="aspect-[3/4] sm:aspect-[4/3] lg:aspect-auto lg:h-[600px]"
          top={
            <div className="flex items-center justify-between gap-3">
              <StageTop left="LIVE CAMERA · NOTHING IS RECORDED" dot={ready ? "bg-step-sage" : "bg-silver-deep"} />
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={comparing ? "original" : filter}
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  transition={{ duration: 0.15 }}
                  className="shrink-0 rounded-full bg-curtain-red px-3 py-1 font-mono text-[10px] font-bold tracking-[0.14em] text-cream"
                >
                  {comparing ? "ORIGINAL" : option.label.toUpperCase()}
                </motion.span>
              </AnimatePresence>
            </div>
          }
          bottom={
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-[200px] flex-1 sm:max-w-[320px]">
                <IntensitySlider
                  tone="dark"
                  value={intensity}
                  disabled={filter === "original"}
                  onChange={(v) => setDraft({ filter, intensity: v })}
                />
              </div>
              <button
                type="button"
                onPointerDown={hold(true)}
                onPointerUp={hold(false)}
                onPointerLeave={hold(false)}
                onPointerCancel={hold(false)}
                onKeyDown={(e) => (e.key === " " || e.key === "Enter") && setComparing(true)}
                onKeyUp={hold(false)}
                onBlur={hold(false)}
                onContextMenu={(e) => e.preventDefault()}
                aria-pressed={comparing}
                className="flex touch-none items-center gap-2 rounded-md border-[1.5px] border-on-dark/70 px-3.5 py-2 text-[13px] font-medium text-on-dark transition-colors select-none hover:bg-on-dark/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-dark"
              >
                <CompareIcon className="size-4" />
                Hold to compare
              </button>
            </div>
          }
        >
          {camera.status === "error" && camera.error ? (
            <CameraError kind={camera.error} onRetry={camera.retry} />
          ) : (
            <>
              <div className="grid aspect-[3/4] w-[34%] max-w-[170px] min-w-[110px] place-items-center rounded-[50%] border-2 border-dashed border-cream/80">
                {!ready && <SmileIcon className="size-10 text-cream" />}
              </div>
              <p className="mt-4 font-display text-lg text-cream italic [text-shadow:0_1px_6px_rgb(0_0_0/0.6)]">
                {ready ? `This is you, in ${comparing ? "Original" : option.label}.` : "Waking up the camera…"}
              </p>
            </>
          )}
        </BoothInterior>

        <aside className="flex flex-col gap-4 rounded-md border-[1.5px] border-(--color-dashed) bg-cream px-4 py-5 shadow-[3px_3px_0_var(--color-ink)] md:px-5">
          <div>
            <div className="flex items-baseline justify-between">
              <p className="font-mono text-xs font-bold tracking-[0.14em]">FILTERS</p>
              <p className="font-mono text-[10px] text-muted">8 · all included</p>
            </div>
            <p className="mt-1 font-display text-[22px] italic">Tap one, see it live.</p>
          </div>
          <div role="radiogroup" aria-label="Filters" className="grid grid-cols-4 gap-2 sm:gap-2.5 lg:grid-cols-2">
            {FILTERS.map((f) => (
              <FilterTile key={f.id} option={f} selected={f.id === filter} onPick={() => setDraft({ filter: f.id, intensity })} />
            ))}
          </div>
          <div className="rounded-md bg-paper-deep/60 p-3.5" aria-live="polite">
            <p className="font-mono text-[10px] font-bold tracking-[0.14em] text-curtain-red">
              {option.label.toUpperCase()} · {option.mood}
            </p>
            <p className="mt-1.5 text-[13px] leading-5 text-muted">{option.about} Your pick carries over to the booth.</p>
          </div>
          <GlowControl value={glow} onChange={setGlow} />
        </aside>
      </div>
      <FooterBar
        summaryLabel="NOW TRYING"
        summary={`${filter === "original" ? "Original · no filter" : `${option.label} · ${intensity}% intensity`}${glow ? " · Glow" : ""}`}
        back={{ label: "←  Home", href: "/" }}
        next={{
          label: (
            <>
              USE {option.label.toUpperCase()} IN MY BOOTH <span aria-hidden className="text-lg">→</span>
            </>
          ),
          onClick: () => {
            updateSettings({ filter, filterIntensity: intensity, glow, booth: "free" });
            router.push("/booth");
          },
        }}
      />
    </motion.div>
  );
}
