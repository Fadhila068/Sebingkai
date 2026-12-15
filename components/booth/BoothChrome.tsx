"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { Eyebrow, primaryButton, primaryDisabled, secondaryButton } from "@/components/ui/Button";

/* ---------- Header (Figma "Header": eyebrow, headline, intro, handwritten hint) ---------- */

export function StepHeader({
  eyebrow,
  title,
  accent,
  intro,
  hint,
}: {
  eyebrow: string;
  title: string;
  accent: string;
  intro?: string;
  hint: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 md:mb-6">
      <div className="flex max-w-[640px] flex-col gap-3 md:gap-4 lg:max-w-none">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1 className="font-display text-[clamp(36px,4.2vw,60px)] leading-[1.05] tracking-[-0.02em] lg:whitespace-nowrap">
          {title} <em className="text-curtain-red">{accent}</em>
        </h1>
        {intro && <p className="max-w-[520px] text-[15px] leading-[24px] text-muted md:text-base md:leading-[26px]">{intro}</p>}
      </div>
      <p className="hidden text-right font-display text-[22px] leading-7 text-curtain-red italic md:block">{hint}</p>
    </header>
  );
}

/* ---------- Step progress 01–05 ---------- */

const STEPS = [
  { label: "Choose", color: "var(--color-step-mustard)" },
  { label: "Customize", color: "var(--color-step-sage)" },
  { label: "Enter", color: "var(--color-step-blue)" },
  { label: "Capture", color: "var(--color-step-terracotta)" },
  { label: "Keep", color: "var(--color-step-mauve)" },
];

export function StepTracker({ step }: { step: number }) {
  return (
    <ol className="flex items-center gap-1.5 sm:gap-2.5" aria-label={`Step ${step} of 5: ${STEPS[step - 1].label}`}>
      {STEPS.map((s, i) => {
        const n = i + 1;
        const num = String(n).padStart(2, "0");
        return (
          <li key={s.label} className="flex items-center gap-1.5 sm:gap-2.5">
            {i > 0 && <span aria-hidden className="h-0.5 w-3 bg-(--color-dashed) sm:w-7" />}
            {n === step ? (
              <span
                aria-current="step"
                className="flex h-[38px] items-center gap-2 rounded-full bg-ink py-1.5 pr-3.5 pl-1.5 text-sm font-medium text-cream"
              >
                <span
                  className="grid size-[26px] place-items-center rounded-full font-mono text-[10px] font-bold text-ink"
                  style={{ background: s.color }}
                >
                  {num}
                </span>
                {s.label}
              </span>
            ) : n < step ? (
              <span
                className="grid size-[26px] place-items-center rounded-full text-xs font-bold text-cream"
                style={{ background: s.color }}
                title={`${s.label} done`}
              >
                ✓<span className="sr-only">{s.label} done</span>
              </span>
            ) : (
              <span
                className="grid size-[26px] place-items-center rounded-full border-2 font-mono text-[10px] font-bold"
                style={{ borderColor: s.color, color: s.color }}
                title={s.label}
              >
                {num}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/* ---------- Footer bar ---------- */

type Action =
  | { label: ReactNode; href: string; onClick?: never; disabled?: never }
  | { label: ReactNode; onClick: () => void; href?: never; disabled?: boolean };

function ActionButton({ action, kind }: { action: Action; kind: "primary" | "secondary" }) {
  const cls =
    kind === "primary"
      ? `${primaryButton} ${primaryDisabled} min-h-[52px] px-6 py-3.5 text-sm tracking-[0.12em] md:min-h-[59px] md:px-7 md:py-4 md:text-[15px]`
      : `${secondaryButton} min-h-[50px]`;
  if (action.href !== undefined) {
    return (
      <Link href={action.href} className={cls}>
        {action.label}
      </Link>
    );
  }
  return (
    <button type="button" className={cls} onClick={action.onClick} disabled={action.disabled}>
      {action.label}
    </button>
  );
}

export function FooterBar({
  step,
  summaryLabel,
  summary,
  back,
  next,
  note,
}: {
  step?: number;
  summaryLabel: string;
  summary: string;
  back?: Action;
  next: Action;
  /** Small line under the buttons (e.g. "coming soon"). */
  note?: ReactNode;
}) {
  return (
    <div className="mt-8 flex flex-col gap-5 border-t border-line pt-5 lg:mt-5 lg:flex-row lg:items-center lg:justify-between lg:border-0 lg:pt-[22px]">
      <div className="flex items-center justify-between gap-4 lg:contents">
        {step ? <StepTracker step={step} /> : <span className="hidden lg:block lg:w-[398px]" />}
      </div>
      {/* flex-1: the summary keeps one spot whatever its length or the button's (owner, 7 Dec 2026). */}
      <div className="flex min-w-0 flex-col gap-0.5 lg:flex-1 lg:pl-12" aria-live="polite">
        <p className="font-mono text-[10px] tracking-[0.14em] text-muted">{summaryLabel}</p>
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={summary}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="font-display text-xl leading-[25px] italic"
          >
            {summary}
          </motion.p>
        </AnimatePresence>
      </div>
      <div className="relative flex flex-col gap-2 lg:items-end">
        <div className="flex gap-3 md:gap-4 [&>*:last-child]:flex-1 lg:[&>*:last-child]:flex-none">
          {back && <ActionButton action={back} kind="secondary" />}
          <ActionButton action={next} kind="primary" />
        </div>
        {/* Desktop: hangs below the buttons so it does not push the row's centre. */}
        {note && (
          <p className="font-mono text-[11px] text-curtain-red lg:absolute lg:top-full lg:right-0 lg:mt-2 lg:whitespace-nowrap lg:text-right">
            {note}
          </p>
        )}
      </div>
    </div>
  );
}

/* ---------- Step transition: slide in from the direction of travel ---------- */

let lastStep = 0;

/** Wraps a step's content; it slides in from the right when moving forward, from the left when going back. */
export function StepSlide({ step, children }: { step: number; children: ReactNode }) {
  const [dir] = useState(() => (lastStep === 0 || lastStep === step ? 0 : step > lastStep ? 1 : -1));
  useEffect(() => {
    lastStep = step;
  }, [step]);
  return (
    <motion.div
      // First page of a visit: no fade-in, so the server HTML shows at once (Lighthouse LCP).
      initial={dir === 0 ? false : { opacity: 0, x: dir * 40 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

/** Mono label row used across panels ("FRAME COLOR … Curtain Red"). */
export function GroupLabel({ label, value, id }: { label: string; value?: ReactNode; id?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <p id={id} className="font-mono text-xs font-bold tracking-[0.14em]">
        {label}
      </p>
      {value && <p className="font-display text-[15px] text-muted italic">{value}</p>}
    </div>
  );
}

/** Dark booth panel top row: "● LIVE PREVIEW" … "4 POSES · 2×6 IN". */
export function StageTop({ left, right, dot = "bg-curtain-red" }: { left: string; right?: ReactNode; dot?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 font-mono text-[10px] tracking-[0.16em] text-on-dark md:text-[11px]">
      <span className="flex items-center gap-2 rounded-full bg-ink/70 py-1 pr-2.5 pl-1.5 font-bold">
        <span aria-hidden className={`size-2 rounded-full ${dot}`} />
        {left}
      </span>
      {right && <span className="text-right text-on-dark/70">{right}</span>}
    </div>
  );
}
