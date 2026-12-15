"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CAPTION_MAX, frameColorOption, LAYOUTS } from "@/lib/booth/options";
import { clampCaption, isTogether, validateEmail } from "@/lib/booth/session";
import { api, errorMessage } from "@/lib/api";
import { saveFreeSession } from "@/lib/booth/remote";
import { clearShots, getBooth, updateSettings, useBooth } from "@/lib/booth/store";
import { FooterBar, GroupLabel, StageTop, StepHeader, StepSlide } from "./BoothChrome";
import { ColorSwatches, Segmented, useToday } from "./Controls";
import { FrameCard } from "./PremiumCustomizeView";
import { StripPreview, useFilterCss } from "./StripPreview";
import { useBoothLook } from "./useStripDesign";
import { freeDesign } from "@/lib/frames/design";
import { pairNames, TogetherFields, validateHostName } from "@/components/together/TogetherFields";

/**
 * Step 02 · Customize Free (Figma 21:154), with the privacy line (N4). Filter + Glow
 * moved to Enter, next to the live camera (owner request, 12 Dec 2026).
 */
export function CustomizeView() {
  const router = useRouter();
  const { settings } = useBooth();
  const date = useToday();
  const [emailError, setEmailError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  // Together host (phase 7, Figma D3a 73:3006): names on the strip, then the invite.
  const together = isTogether(settings);
  const pair = together ? pairNames(settings.together) : undefined;
  const { css, defs } = useFilterCss(settings.filter, settings.filterIntensity, settings.glow);

  // Arriving here directly (or from Filter Lab) means the Free booth; Premium has its own view.
  // Read the store itself: during hydration the hook still shows the server snapshot (booth: null).
  useEffect(() => {
    const booth = getBooth().settings.booth;
    if (booth !== "free" && booth !== "premium" && booth !== "together") updateSettings({ booth: "free" });
  }, [settings.booth]);

  const color = frameColorOption(settings.frameColor);
  // A free frame from the admin panel (12 Dec 2026) replaces the color and layout.
  const look = useBoothLook(settings, { listFrames: true });
  const frame = look.frame;
  const freeFrames = look.allFrames ?? [];
  const design = look.design ?? freeDesign(settings.layout, settings.frameColor);
  const pickFrame = (frameId: string | null) => {
    if (frameId === settings.frameId) return;
    updateSettings({ frameId });
    // Poses may change with the frame: start the strip over.
    clearShots();
  };

  async function next() {
    if (saving) return;
    const error = validateEmail(settings.email);
    const hostError = together ? validateHostName(settings.together.hostName) : null;
    setEmailError(error);
    setNameError(hostError);
    if (error || hostError) {
      (error ? emailRef : nameRef).current?.focus();
      return;
    }
    updateSettings({ email: settings.email.trim() });
    setSaving(true);
    setSaveError(null);
    try {
      // POST /sessions (or PATCH the draft this tab already has).
      const { created } = await saveFreeSession(api, getBooth().settings, frame);
      // Photos belong to a session: a new session starts with an empty strip.
      if (created) clearShots();
      router.push(together ? "/booth/together/invite" : "/booth/enter");
    } catch (e) {
      setSaveError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <StepSlide step={2}>
      {defs}
      <StepHeader
        eyebrow={together ? "STEP 02 OF 05 · TOGETHER" : "STEP 02 OF 05"}
        title="Customize Your"
        accent={together ? "Moment, Together." : "Moment."}
        intro="Dress up your strip before the flash. Every change shows up on the preview right away — nothing is final until you step inside."
        hint={
          <>
            watch it change
            <br />
            as you pick&nbsp;&nbsp;←
          </>
        }
      />
      <div className="mt-6 grid gap-6 lg:mt-[38px] lg:grid-cols-[520fr_736fr] lg:gap-10">
        {/* Preview stage (21:284) */}
        <section
          aria-label="Live preview"
          className="flex flex-col items-center justify-between gap-4 rounded-md bg-ink p-4 shadow-[5px_5px_0_var(--color-ink)] md:p-5 lg:min-h-[478px]"
        >
          <div className="w-full">
            <StageTop
              left="LIVE PREVIEW"
              right={pair ? `${look.poses} POSES · ${pair.host} + ${pair.guest}`.toUpperCase() : `${look.poses} POSES · ${design.inches.w}×${design.inches.h} IN`}
            />
          </div>
          <div className="grid flex-1 place-items-center py-2">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={design.key}
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              >
                <StripPreview
                  design={design}
                  caption={settings.caption}
                  date={date}
                  filterCss={css}
                  pair={pair}
                  className={!frame && settings.layout === "2x2" ? "w-[min(254px,62vw)]" : "w-[min(168px,42vw)]"}
                />
              </motion.div>
            </AnimatePresence>
          </div>
          <p className="text-center text-xs text-on-dark/60">Preview only — your real shots appear here after the flash.</p>
        </section>

        {/* Options panel (21:310) */}
        <section
          aria-label="Strip options"
          className="flex flex-col gap-5 rounded-md border-[1.5px] border-(--color-dashed) bg-cream px-4 py-5 shadow-[3px_3px_0_var(--color-ink)] md:px-7 md:py-6"
        >
          <div className={`flex flex-col gap-3 ${frame ? "opacity-60 transition-opacity hover:opacity-100" : ""}`}>
            <GroupLabel label="FRAME COLOR" value={frame ? "using a frame" : color.label} />
            <ColorSwatches
              value={settings.frameColor}
              onChange={(frameColor) => {
                updateSettings({ frameColor });
                pickFrame(null);
              }}
            />
          </div>
          {freeFrames.length > 0 && (
            // Free frames from the admin panel (derived row in the Frame Collection style).
            <div className="flex flex-col gap-3">
              <GroupLabel label="FREE FRAMES" value={frame ? frame.name : "optional"} />
              <div role="radiogroup" aria-label="Free frames" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {freeFrames.map((f) => (
                  <FrameCard
                    key={f.id}
                    frame={f}
                    selected={f.id === settings.frameId}
                    onPick={() => pickFrame(f.id === settings.frameId ? null : f.id)}
                    date={date}
                  />
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-col gap-3">
            <GroupLabel label="LAYOUT" value={`${look.poses} poses`} />
            {frame ? (
              <p className="rounded-md bg-paper-deep px-3 py-2.5 text-[13px] text-muted">
                The layout follows the frame: {look.grid} · {look.poses} poses. Pick a color to choose your own layout.
              </p>
            ) : (
            <Segmented
              label="Layout"
              value={settings.layout}
              onChange={(l) => {
                updateSettings({ layout: l });
                clearShots();
              }}
              options={LAYOUTS.map((l) => ({
                value: l.id,
                label: (
                  <>
                    {l.label} <span className="font-mono text-[11px] text-muted">{l.grid}</span>
                  </>
                ),
              }))}
            />
            )}
          </div>
          <div className="grid gap-5 md:grid-cols-2 md:gap-4">
            <div className="flex flex-col gap-3">
              <GroupLabel label="CAPTION" value="optional" id="caption-label" />
              <div className="flex h-[50px] items-center gap-2 rounded-md border-[1.5px] border-ink bg-cream px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink">
                <input
                  aria-labelledby="caption-label"
                  value={settings.caption}
                  maxLength={CAPTION_MAX}
                  placeholder="dua kota, satu frame"
                  onChange={(e) => updateSettings({ caption: clampCaption(e.target.value) })}
                  className="min-w-0 flex-1 bg-transparent font-display text-lg italic outline-none placeholder:text-muted/60"
                />
                <span className="font-mono text-[11px] text-muted" aria-live="polite">
                  {settings.caption.length} / {CAPTION_MAX}
                </span>
              </div>
            </div>
            <div className="flex flex-col gap-3">
              <GroupLabel
                label={together ? "YOUR EMAIL · HOST" : "EMAIL"}
                value={together ? `${settings.together.partnerName.trim() || "they"} ${settings.together.partnerName.trim() ? "gets" : "get"} a link` : "strip sent here"}
                id="email-label"
              />
              <input
                ref={emailRef}
                type="email"
                inputMode="email"
                autoComplete="email"
                aria-labelledby="email-label"
                aria-invalid={!!emailError}
                aria-describedby="email-help"
                value={settings.email}
                placeholder="nadia.putri@gmail.com"
                onChange={(e) => {
                  updateSettings({ email: e.target.value });
                  if (emailError) setEmailError(validateEmail(e.target.value));
                }}
                onBlur={() => settings.email && setEmailError(validateEmail(settings.email))}
                className={`h-[50px] rounded-md border-[1.5px] bg-cream px-4 text-[15px] outline-none placeholder:text-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                  emailError ? "border-curtain-red" : "border-ink"
                }`}
              />
              <p id="email-help" className="text-xs leading-[18px] text-muted">
                {emailError ? (
                  <span className="font-medium text-curtain-red">{emailError} </span>
                ) : (
                  "Only used to send your strip. "
                )}
                See our{" "}
                <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">
                  Privacy Policy
                </Link>
                .
              </p>
            </div>
          </div>
          {together && (
            <TogetherFields
              ref={nameRef}
              value={settings.together}
              nameError={nameError}
              onChange={(v) => {
                const next = { ...settings.together, ...v };
                updateSettings({ together: next });
                if (nameError) setNameError(validateHostName(next.hostName));
              }}
            />
          )}
        </section>
      </div>
      <FooterBar
        step={2}
        summaryLabel="YOU PICKED"
        summary={together ? `Free · Together · ${frame ? frame.name : color.label}` : `Free · ${frame ? frame.name : color.label} · ${look.poses} poses`}
        back={{ label: "←  Back", href: together ? "/booth/together" : "/booth" }}
        next={{
          label: (
            <>
              {saving ? "SAVING…" : together ? "NEXT: INVITE YOUR PERSON" : "NEXT: ENTER BOOTH"} <span aria-hidden className="text-lg">→</span>
            </>
          ),
          onClick: next,
          disabled: saving,
        }}
        note={saveError && <span role="alert">{saveError}</span>}
      />
    </StepSlide>
  );
}
