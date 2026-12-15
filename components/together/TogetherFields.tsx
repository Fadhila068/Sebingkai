"use client";

import { forwardRef } from "react";
import { GroupLabel } from "@/components/booth/BoothChrome";
import { TOGETHER_MESSAGE_MAX, TOGETHER_NAME_MAX, type TogetherSettings } from "@/lib/booth/session";

/** Host name is needed: it is printed under the host's half of every photo. */
export function validateHostName(name: string): string | null {
  return name.trim() ? null : "Add your name — it goes under your half of every photo.";
}

/** Names on the strip: "MIRA" / "DIO" (fallbacks until they are typed). */
export const pairNames = (t: TogetherSettings) => ({
  host: t.hostName.trim() || "You",
  guest: t.partnerName.trim() || "Them",
});

const field =
  "h-[50px] w-full rounded-md border-[1.5px] bg-cream px-4 text-[15px] outline-none placeholder:text-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/**
 * Customize host · "The two of you" (derived, 12 Dec 2026): the names Figma shows on
 * the strip, lobby and invite (Mira / Dio) and the note on the guest's Join screen
 * ("dua kota, satu frame — ayo foto!"). Same style as the Caption and Email fields.
 */
export const TogetherFields = forwardRef<
  HTMLInputElement,
  { value: TogetherSettings; onChange: (v: Partial<TogetherSettings>) => void; nameError: string | null }
>(function TogetherFields({ value, onChange, nameError }, hostRef) {
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-5">
      <GroupLabel label="THE TWO OF YOU" value="names go on the strip" />
      <div className="grid gap-4 md:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className="flex justify-between font-mono text-[10px] tracking-[0.12em] text-muted">
            <span>YOUR NAME · HOST</span>
            <span aria-hidden>
              {value.hostName.length} / {TOGETHER_NAME_MAX}
            </span>
          </span>
          <input
            ref={hostRef}
            value={value.hostName}
            maxLength={TOGETHER_NAME_MAX}
            autoComplete="given-name"
            placeholder="Mira"
            aria-invalid={!!nameError}
            aria-describedby="host-name-help"
            onChange={(e) => onChange({ hostName: e.target.value.slice(0, TOGETHER_NAME_MAX) })}
            className={`${field} ${nameError ? "border-curtain-red" : "border-ink"}`}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="flex justify-between font-mono text-[10px] tracking-[0.12em] text-muted">
            <span>THEIR NAME · OPTIONAL</span>
            <span aria-hidden>
              {value.partnerName.length} / {TOGETHER_NAME_MAX}
            </span>
          </span>
          <input
            value={value.partnerName}
            maxLength={TOGETHER_NAME_MAX}
            placeholder="Dio"
            onChange={(e) => onChange({ partnerName: e.target.value.slice(0, TOGETHER_NAME_MAX) })}
            className={`${field} border-ink`}
          />
        </label>
      </div>
      {nameError && (
        <p id="host-name-help" className="text-xs font-medium text-curtain-red">
          {nameError}
        </p>
      )}
      <label className="flex flex-col gap-1.5">
        <span className="flex justify-between font-mono text-[10px] tracking-[0.12em] text-muted">
          <span>A NOTE FOR THEM · OPTIONAL</span>
          <span aria-hidden>
            {value.message.length} / {TOGETHER_MESSAGE_MAX}
          </span>
        </span>
        <input
          value={value.message}
          maxLength={TOGETHER_MESSAGE_MAX}
          placeholder="dua kota, satu frame — ayo foto!"
          onChange={(e) => onChange({ message: e.target.value.slice(0, TOGETHER_MESSAGE_MAX) })}
          className={`${field} border-ink font-display text-lg italic`}
        />
        <span className="text-xs text-muted">They see this when they open your link. They can change their own name.</span>
      </label>
    </div>
  );
});
