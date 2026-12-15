"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import type { Frame } from "@/lib/api/types";
import type { SessionLink } from "@/lib/booth/link";
import { CAPTION_MAX } from "@/lib/booth/options";
import { clearOrder, savedOrder } from "@/lib/booth/payment";
import { checkSession, saveSession } from "@/lib/booth/remote";
import { clampCaption, isTogether, validateEmail } from "@/lib/booth/session";
import { pairNames, TogetherFields, validateHostName } from "@/components/together/TogetherFields";
import { clearShots, getBooth, updateSettings, useBooth } from "@/lib/booth/store";
import { premiumDesign } from "@/lib/frames/design";
import { FooterBar, GroupLabel, StageTop, StepHeader, StepSlide } from "./BoothChrome";
import { useToday } from "./Controls";
import { QrisModal } from "./QrisModal";
import { StripPreview, useFilterCss } from "./StripPreview";
import { useBoothLook } from "./useStripDesign";

type Category = "all" | Frame["category"];
const CATEGORIES: { id: Category; label: string }[] = [
  { id: "all", label: "All" },
  { id: "seasonal", label: "Seasonal" },
  { id: "celebration", label: "Celebration" },
  { id: "classic", label: "Classic" },
];

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/**
 * Step 02 · Customize Premium (Figma 27:1115): the Frame Collection replaces color and
 * layout (dev note 27:1423). Caption stays (owner decision, 3 Dec 2026); filter + Glow
 * moved to Enter (owner request, 12 Dec 2026). "NEXT: ENTER BOOTH"
 * saves the session and opens the QRIS pop-up (73:3408) until the backend says paid.
 */
export function PremiumCustomizeView() {
  const router = useRouter();
  const { settings } = useBooth();
  const date = useToday();
  const look = useBoothLook(settings);
  const { css, defs } = useFilterCss(settings.filter, settings.filterIntensity, settings.glow);
  const [category, setCategory] = useState<Category>("all");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [payLink, setPayLink] = useState<SessionLink | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  // Together host on Premium (Figma D3b/D3c 73:3157, 73:3564): host pays, guest joins free (K8).
  const together = isTogether(settings);
  const pair = together ? pairNames(settings.together) : undefined;
  const afterPay = together ? "/booth/together/invite" : "/booth/enter";

  const { allFrames: frames, framesError, retryFrames, frame } = look;
  // Default to the first published frame (Figma shows Retro Film picked).
  useEffect(() => {
    if (frames?.length && !frames.some((f) => f.id === settings.frameId)) updateSettings({ frameId: frames[0].id });
  }, [frames, settings.frameId]);

  const shown = frames?.filter((f) => category === "all" || f.category === category) ?? [];
  const closePay = useCallback(() => setPayLink(null), []);
  const paid = useCallback(() => router.push(afterPay), [router, afterPay]);

  async function next() {
    if (saving || !frame) return;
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
      const { link, created } = await saveSession(api, getBooth().settings, frame);
      if (created) clearShots();
      // A QR made for another frame shows the wrong item: make a new one.
      const order = savedOrder(link.id);
      if (order && !order.itemLabel.endsWith(frame.name)) clearOrder();
      if ((await checkSession(api)) === "unpaid") setPayLink(link);
      else router.push(afterPay);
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
        eyebrow={together ? "STEP 02 OF 05 · TOGETHER" : "STEP 02 OF 05 · PREMIUM"}
        title="Pick Your"
        accent={together ? "Frame, Together." : "Frame."}
        intro="Premium booths come with ready-made frames from the photo/booth studio. Each frame sets its own layout, border and caption — you just pick the mood."
        hint={
          <>
            new frames drop
            <br />
            every month&nbsp;&nbsp;↓
          </>
        }
      />
      <div className="mt-6 grid gap-6 lg:mt-[38px] lg:grid-cols-[520fr_736fr] lg:gap-10">
        {/* Preview stage */}
        <section
          aria-label="Live preview"
          className="flex flex-col items-center justify-between gap-4 rounded-md bg-ink p-4 shadow-[5px_5px_0_var(--color-ink)] md:p-5 lg:min-h-[478px]"
        >
          <div className="w-full">
            <StageTop left="LIVE PREVIEW" right={pair ? `${look.poses} POSES · ${pair.host} + ${pair.guest}`.toUpperCase() : `${look.poses} POSES · 2×6 IN`} />
          </div>
          <div className="grid flex-1 place-items-center py-2">
            <AnimatePresence mode="popLayout" initial={false}>
              {look.design ? (
                <motion.div
                  key={look.design.key}
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                >
                  <StripPreview design={look.design} caption={settings.caption} date={date} filterCss={css} pair={pair} className="w-[min(176px,44vw)]" />
                </motion.div>
              ) : (
                <div key="loading" className="aspect-[1/3] w-[min(176px,44vw)] animate-pulse rounded-xs bg-on-dark/10" aria-hidden />
              )}
            </AnimatePresence>
          </div>
          <p className="text-center text-xs text-on-dark/60">Preview only — your real shots appear here after the flash.</p>
        </section>

        {/* Options panel */}
        <section
          aria-label="Strip options"
          className="flex flex-col gap-5 rounded-md border-[1.5px] border-(--color-dashed) bg-cream px-4 py-5 shadow-[3px_3px_0_var(--color-ink)] md:px-7 md:py-6"
        >
          <div className="flex flex-col gap-3">
            <GroupLabel label="FRAME COLLECTION" value={frames ? `${frames.length} frames · by photo/booth studio` : "loading…"} />
            <div role="radiogroup" aria-label="Frame category" className="flex flex-wrap gap-2">
              {CATEGORIES.map((c) => {
                const on = c.id === category;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setCategory(c.id)}
                    className={`h-[34px] rounded-full border-[1.5px] px-3.5 text-[13px] transition-colors duration-150 ${focusRing} ${
                      on ? "border-ink bg-ink text-cream" : "border-line bg-cream hover:border-ink"
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
            {framesError ? (
              <p className="text-sm text-curtain-red" role="alert">
                {framesError}{" "}
                <button type="button" onClick={retryFrames} className="font-medium text-ink underline underline-offset-2">
                  Try again
                </button>
              </p>
            ) : (
              <div role="radiogroup" aria-label="Frames" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {frames
                  ? shown.map((f) => (
                      <FrameCard
                        key={f.id}
                        frame={f}
                        selected={f.id === settings.frameId}
                        onPick={() => updateSettings({ frameId: f.id })}
                        date={date}
                      />
                    ))
                  : Array.from({ length: 6 }, (_, i) => <div key={i} className="h-[141px] animate-pulse rounded-md bg-paper-deep" aria-hidden />)}
              </div>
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
                {emailError ? <span className="font-medium text-curtain-red">{emailError} </span> : "Only used to send your strip. "}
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
        summary={together ? `Premium · Together · ${look.lookLabel}` : `Premium · ${look.lookLabel} · ${look.poses} poses`}
        back={{ label: "←  Back", href: together ? "/booth/together" : "/booth" }}
        next={{
          label: (
            <>
              {saving ? "SAVING…" : together ? "NEXT: INVITE YOUR PERSON" : "NEXT: ENTER BOOTH"} <span aria-hidden className="text-lg">→</span>
            </>
          ),
          onClick: next,
          disabled: saving || !frame,
        }}
        note={saveError && <span role="alert">{saveError}</span>}
      />
      <AnimatePresence>
        {payLink && (
          <QrisModal
            link={payLink}
            email={settings.email.trim()}
            onClose={closePay}
            onPaid={paid}
            together={pair ? { partner: settings.together.partnerName.trim() } : undefined}
          />
        )}
      </AnimatePresence>
    </StepSlide>
  );
}

/** Frame Card (Figma 27:1273): mini strip, category, name, badge, ✓ when picked. Also used for free frames. */
export function FrameCard({ frame, selected, onPick, date }: { frame: Frame; selected: boolean; onPick: () => void; date: string }) {
  const tag = frame.tag === "best-seller" ? "BEST SELLER" : frame.tag === "new" ? "NEW" : null;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onPick}
      className={`group relative flex min-h-[141px] items-center gap-3 rounded-md bg-paper p-2.5 text-left transition-[translate,box-shadow,border-color] duration-200 ease-[var(--ease-out)] ${focusRing} ${
        selected
          ? "border-[2.5px] border-curtain-red shadow-[3px_3px_0_var(--color-ink)]"
          : "border-[1.5px] border-(--color-dashed) hover:-translate-y-0.5 hover:shadow-[3px_3px_0_var(--color-ink)]"
      }`}
    >
      <StripPreview design={premiumDesign(frame)} caption="" date={date} filterCss="none" className="w-[50px] shrink-0 shadow-none" />
      <span className="flex min-w-0 flex-1 flex-col items-start gap-[3px]">
        <span className="font-mono text-[9px] font-bold tracking-[0.13em] text-muted">{frame.category.toUpperCase()}</span>
        <span className="font-display text-[17px] leading-5 italic">{frame.name}</span>
        {tag && (
          <span
            className={`mt-0.5 rounded-[3px] px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-[0.11em] ${
              tag === "NEW" ? "bg-curtain-red text-cream" : "bg-ink text-on-dark"
            }`}
          >
            {tag}
          </span>
        )}
      </span>
      {selected && (
        <span aria-hidden className="grid size-[22px] shrink-0 place-items-center rounded-full bg-curtain-red text-xs text-cream">
          ✓
        </span>
      )}
    </button>
  );
}
