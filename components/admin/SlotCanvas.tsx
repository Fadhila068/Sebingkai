"use client";

import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { clampSlot, type Slot } from "@/lib/admin/slots";
import { FRAME_CANVAS } from "@/lib/frames/schema";
import { focusRing } from "./ui";

/**
 * Slot editor over the frame art, in base px (600 × 1800) shown at `width`.
 * Drag a slot to move it, its corner to resize; arrow keys move the focused slot
 * by 1 px (Shift: 10 px). The dashed line is the caption's baseline, also draggable.
 */
export function SlotCanvas({
  art,
  slots,
  selected,
  onSelect,
  onChange,
  captionY,
  onCaptionY,
  width = 240,
}: {
  art: string | null;
  slots: Slot[];
  selected: number;
  onSelect: (i: number) => void;
  onChange: (slots: Slot[]) => void;
  captionY: number | null;
  onCaptionY: (y: number) => void;
  width?: number;
}) {
  const scale = width / FRAME_CANVAS.width;
  const drag = useRef<{ kind: "move" | "resize" | "caption"; i: number; x: number; y: number; start: Slot | number } | null>(null);

  const update = (i: number, s: Slot) => onChange(slots.map((o, j) => (j === i ? clampSlot(s) : o)));

  function begin(e: PointerEvent, kind: "move" | "resize" | "caption", i = -1) {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (i >= 0) onSelect(i);
    drag.current = { kind, i, x: e.clientX, y: e.clientY, start: kind === "caption" ? (captionY ?? 0) : slots[i] };
  }

  function move(e: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.x) / scale;
    const dy = (e.clientY - d.y) / scale;
    if (d.kind === "caption") {
      onCaptionY(Math.round(Math.min(FRAME_CANVAS.height - 10, Math.max(10, (d.start as number) + dy))));
      return;
    }
    const s = d.start as Slot;
    update(d.i, d.kind === "move" ? { ...s, x: s.x + dx, y: s.y + dy } : { ...s, w: s.w + dx, h: s.h + dy });
  }

  function end() {
    drag.current = null;
  }

  function nudge(e: KeyboardEvent, i: number) {
    const step = e.shiftKey ? 10 : 1;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const d = delta[e.key];
    if (!d) return;
    e.preventDefault();
    update(i, { ...slots[i], x: slots[i].x + d[0], y: slots[i].y + d[1] });
  }

  const px = (v: number) => v * scale;

  return (
    <div
      className="relative touch-none overflow-hidden rounded-xs border border-line bg-paper-deep select-none"
      style={{ width, height: px(FRAME_CANVAS.height) }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      {/* Checkerboard = transparent: the photo windows of the art. */}
      <div
        aria-hidden
        className="absolute inset-0 opacity-60"
        style={{ backgroundImage: "repeating-conic-gradient(var(--color-line) 0 25%, transparent 0 50%)", backgroundSize: "12px 12px" }}
      />
      {art ? (
        // eslint-disable-next-line @next/next/no-img-element -- uploaded art (blob / storage URL)
        <img src={art} alt="" aria-hidden className="pointer-events-none absolute inset-0 size-full" />
      ) : (
        <p className="absolute inset-x-3 top-1/2 -translate-y-1/2 text-center font-mono text-[10px] tracking-[0.1em] text-muted">
          NO ART YET
          <br />
          UPLOAD A PNG →
        </p>
      )}
      {slots.map((s, i) => {
        const on = i === selected;
        return (
          <button
            key={i}
            type="button"
            aria-label={`Slot ${i + 1}: x ${s.x}, y ${s.y}, ${s.w} by ${s.h}`}
            aria-pressed={on}
            onPointerDown={(e) => begin(e, "move", i)}
            onFocus={() => onSelect(i)}
            onKeyDown={(e) => nudge(e, i)}
            className={`absolute cursor-move border-2 ${focusRing} ${on ? "border-curtain-red bg-curtain-red/15" : "border-step-blue bg-step-blue/15"}`}
            style={{ left: px(s.x), top: px(s.y), width: px(s.w), height: px(s.h) }}
          >
            <span
              className={`absolute top-1 left-1 grid size-5 place-items-center rounded-full font-mono text-[10px] font-bold text-cream ${on ? "bg-curtain-red" : "bg-step-blue"}`}
            >
              {i + 1}
            </span>
            <span
              aria-hidden
              onPointerDown={(e) => begin(e, "resize", i)}
              className={`absolute -right-1.5 -bottom-1.5 size-3.5 cursor-nwse-resize rounded-xs border-2 border-cream ${on ? "bg-curtain-red" : "bg-step-blue"}`}
            />
          </button>
        );
      })}
      {captionY !== null && (
        <div
          role="presentation"
          onPointerDown={(e) => begin(e, "caption")}
          className="absolute inset-x-0 flex h-4 -translate-y-1/2 cursor-ns-resize items-center"
          style={{ top: px(captionY) }}
          title="Caption line: drag to move"
        >
          <span className="h-0 w-full border-t-2 border-dashed border-step-mustard" />
          <span className="absolute right-1 rounded-xs bg-step-mustard px-1 font-mono text-[8px] font-bold text-ink">CAPTION</span>
        </div>
      )}
    </div>
  );
}
