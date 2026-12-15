"use client";

import { useEffect, useRef, useState } from "react";

const TEXT = "SMILE  ·  FLASH  ·  DEVELOP  ·  KEEP  ·  ";

/** Ticker band (Figma 3:182/3:183). Loops forever, pauses on hover and while off screen. */
export function Ticker() {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const run = TEXT.repeat(6);
  return (
    <div
      ref={ref}
      className="ticker relative z-10 flex h-10 items-center overflow-hidden bg-ink"
      data-paused={!visible}
      // Decoration only: screen readers skip it (it would repeat the same four words).
      aria-hidden
    >
      <div className="animate-ticker flex shrink-0 whitespace-pre font-mono text-xs tracking-[0.2em] text-on-dark">
        <span>{run}</span>
        <span>{run}</span>
      </div>
    </div>
  );
}
