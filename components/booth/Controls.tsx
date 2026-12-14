"use client";

import { type ReactNode, useSyncExternalStore, useId } from "react";
import { FILTERS, FRAME_COLORS, type FrameColor } from "@/lib/booth/options";
import { stripDate } from "@/lib/booth/session";
import type { FilterId } from "@/lib/filters/matrix";

/** Today's strip date, only on the client (prerendered HTML has no date). */
let today: string | null = null;
export function useToday() {
  return useSyncExternalStore(
    () => () => undefined,
    () => (today ??= stripDate(new Date())),
    () => "",
  );
}

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

export function ColorSwatches({ value, onChange }: { value: FrameColor; onChange: (c: FrameColor) => void }) {
  return (
    <div role="radiogroup" aria-label="Frame color" className="grid grid-cols-6 gap-2 sm:gap-4">
      {FRAME_COLORS.map((c) => {
        const on = c.id === value;
        return (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(c.id)}
            className={`group flex flex-col items-center gap-1.5 rounded-sm ${focusRing}`}
          >
            <span
              className={`grid aspect-square w-full max-w-14 place-items-center rounded-sm border-[1.5px] transition-[translate,box-shadow] duration-150 ease-[var(--ease-out)] ${
                on ? "border-ink shadow-[3px_3px_0_var(--color-ink)]" : "border-line group-hover:-translate-y-0.5"
              }`}
              style={{ background: c.fill, color: c.text }}
            >
              {on && <span className="text-lg leading-none">✓</span>}
            </span>
            <span className={`text-center text-[10px] leading-tight sm:text-xs ${on ? "font-semibold" : "text-muted"}`}>{c.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function FilterChips({ value, onChange }: { value: FilterId; onChange: (f: FilterId) => void }) {
  return (
    <div role="radiogroup" aria-label="Filter" className="flex flex-wrap gap-2">
      {FILTERS.map((f) => {
        const on = f.id === value;
        return (
          <button
            key={f.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(f.id)}
            className={`flex h-[38px] items-center gap-2 rounded-full border-[1.5px] px-3.5 text-sm transition-colors duration-150 ${focusRing} ${
              on ? "border-ink bg-ink text-cream" : "border-line bg-cream hover:border-ink"
            }`}
          >
            <span
              aria-hidden
              className={`size-3 rounded-full ${f.id === "bw" && on ? "ring-1 ring-cream" : ""} ${f.id === "original" ? "ring-1 ring-line" : ""}`}
              style={{ background: f.dot }}
            />
            {f.label}
          </button>
        );
      })}
    </div>
  );
}

export function IntensitySlider({
  value,
  onChange,
  tone = "light",
  disabled,
  label = "INTENSITY",
}: {
  value: number;
  onChange: (v: number) => void;
  tone?: "light" | "dark";
  disabled?: boolean;
  label?: string;
}) {
  const dark = tone === "dark";
  return (
    <label className={`flex items-center gap-3 ${disabled ? "opacity-40" : ""}`}>
      <span className={`font-mono text-[10px] tracking-[0.14em] ${dark ? "text-on-dark/70" : "text-muted"}`}>{label}</span>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className={`booth-range min-w-0 flex-1 ${dark ? "booth-range-dark" : ""}`}
        style={{ ["--fill" as string]: `${value}%` }}
        aria-valuetext={`${value}%`}
      />
      <span className={`w-10 text-right font-mono text-xs font-bold ${dark ? "text-on-dark" : ""}`}>{value}%</span>
    </label>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-md bg-paper-deep p-1">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-[5px] px-2 text-sm transition-[background-color,box-shadow] duration-150 ${focusRing} ${
              on ? "border-2 border-ink bg-cream font-medium shadow-[2px_2px_0_var(--color-ink)]" : "text-muted hover:text-ink"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-sm font-medium">
      {label}
      <Switch checked={checked} onChange={onChange} />
    </label>
  );
}

/** The on/off switch of Toggle rows (Figma Toggle Row). Labelled by its row. */
export function Switch({
  checked,
  onChange,
  disabled,
  ...aria
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full border-[1.5px] transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${focusRing} ${
        checked ? "border-curtain-deep bg-curtain-red" : "border-line bg-paper-deep"
      }`}
      {...aria}
    >
      <span
        className={`absolute top-1/2 left-0.5 size-[18px] -translate-y-1/2 rounded-full bg-cream shadow transition-transform duration-200 ease-[var(--ease-out)] ${
          checked ? "translate-x-[19px]" : ""
        }`}
      />
    </button>
  );
}

/** Strength a fresh Glow starts at. */
export const GLOW_DEFAULT = 50;

/**
 * Glow (beauty) on/off + strength (owner request, 12 Dec 2026; derived control in the
 * style of the filter intensity). Brighter, softer skin on top of any filter.
 */
export function GlowControl({ value, onChange, tone = "light" }: { value: number; onChange: (v: number) => void; tone?: "light" | "dark" }) {
  const id = useId();
  const dark = tone === "dark";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p id={id} className={`text-sm font-medium ${dark ? "text-on-dark" : ""}`}>
            Glow <span aria-hidden>✨</span>
          </p>
          <p className={`text-xs ${dark ? "text-on-dark/60" : "text-muted"}`}>Brighter, softer skin, on top of any filter.</p>
        </div>
        <Switch checked={value > 0} onChange={(on) => onChange(on ? GLOW_DEFAULT : 0)} aria-labelledby={id} />
      </div>
      {value > 0 && <IntensitySlider value={value} onChange={(v) => onChange(Math.max(5, v))} tone={tone} label="STRENGTH" />}
    </div>
  );
}
