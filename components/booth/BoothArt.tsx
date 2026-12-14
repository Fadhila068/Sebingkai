"use client";

import { useCallback, useEffect, useId, useRef, type PointerEvent, type ReactNode, type RefObject } from "react";
import type { BoothId } from "@/lib/booth/options";
import { FILTER_MATRICES, toSvgValues } from "@/lib/filters/matrix";

/**
 * Step 01 card art: a mini strip per booth (owner picked option A, 7 Dec 2026; not in Figma).
 * Free prints out of a slot, Premium rolls as film with a gold glint, Frame cycles themed
 * borders, Together joins two halves with a heart, Filter lifts B&W / Film / Sepia in turn.
 *
 * At rest each art shows its final pose. The motion is CSS (globals.css, `.booth-art`) and
 * runs only while the root has `data-play`; `useArtPlayback` sets it on a page-load wave,
 * on hover and while the card is picked, and always lets a cycle finish before stopping.
 */

/** One animation cycle per booth, in ms. Every keyframe in globals.css fits these. */
export const ART_CYCLE_MS: Record<BoothId, number> = {
  free: 4000,
  premium: 4000,
  frame: 6000,
  together: 4000,
  filter: 6000,
};

const SKY = ["var(--color-step-mauve)", "var(--color-step-blue)", "var(--color-step-mustard)", "var(--color-step-sage)"];

function Photo({ x, y, w, h, i }: { x: number; y: number; w: number; h: number; i: number }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill={SKY[i % 4]} />
      <circle cx={x + w / 2} cy={y + h * 0.48} r={h * 0.2} fill="var(--color-ink)" />
      <ellipse cx={x + w / 2} cy={y + h} rx={w * 0.28} ry={h * 0.3} fill="var(--color-ink)" />
    </g>
  );
}

function Strip({ x, y, w = 40, slot = 22, n = 4, start = 0 }: { x: number; y: number; w?: number; slot?: number; n?: number; start?: number }) {
  const pad = 4;
  return (
    <g>
      <rect x={x} y={y} width={w} height={pad + n * (slot + pad) + 8} rx={1.5} fill="var(--color-cream)" />
      {Array.from({ length: n }, (_, i) => (
        <Photo key={i} x={x + pad} y={y + pad + i * (slot + pad)} w={w - pad * 2} h={slot} i={i + start} />
      ))}
    </g>
  );
}

/** Four-point sparkle centred on (x, y). */
const sparkle = (x: number, y: number, r: number) =>
  `M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`;

function FreeArt({ uid }: { uid: string }) {
  return (
    <>
      <defs>
        <clipPath id={`${uid}-slot`}>
          <rect x="0" y="0" width="216" height="121" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${uid}-slot)`}>
        <g className="ba-free-strip">
          <Strip x={88} y={8} />
        </g>
      </g>
      <rect x="68" y="119" width="80" height="7" rx="3.5" fill="var(--color-ink)" />
      <rect className="ba-free-flash" x="0" y="0" width="216" height="140" fill="var(--color-flash)" opacity="0" />
    </>
  );
}

function PremiumArt({ uid }: { uid: string }) {
  return (
    <>
      <defs>
        <clipPath id={`${uid}-film`}>
          <rect x="76" y="0" width="64" height="140" />
        </clipPath>
        <linearGradient id={`${uid}-gold`} x1="0" x2="1">
          <stop offset="0" stopColor="var(--color-step-mustard)" stopOpacity="0" />
          <stop offset=".5" stopColor="var(--color-cream)" stopOpacity=".7" />
          <stop offset="1" stopColor="var(--color-step-mustard)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${uid}-film)`}>
        <rect x="76" y="0" width="64" height="140" fill="var(--color-ink)" />
        {/* The pattern repeats every 104 units, so the roll loops seamlessly. */}
        <g className="ba-prem-film">
          {Array.from({ length: 10 }, (_, k) => (
            <Photo key={k} x={88} y={-20 + k * 26} w={40} h={22} i={k} />
          ))}
          {Array.from({ length: 20 }, (_, k) => (
            <g key={k} fill="var(--color-cream)" opacity=".8">
              <rect x="78" y={-20 + k * 13} width="5" height="5" rx="1" />
              <rect x="133" y={-20 + k * 13} width="5" height="5" rx="1" />
            </g>
          ))}
        </g>
        <g className="ba-prem-glint">
          <rect x="30" y="-30" width="34" height="200" fill={`url(#${uid}-gold)`} transform="rotate(20 47 70)" />
        </g>
      </g>
      <rect x="76" y="0" width="64" height="140" fill="none" stroke="var(--color-step-mustard)" strokeWidth="2" />
      <path className="ba-spark ba-fb" d={sparkle(58, 36, 7)} fill="var(--color-step-mustard)" />
      <path className="ba-spark ba-fb" style={{ animationDelay: "-1.2s" }} d={sparkle(160, 98, 6)} fill="var(--color-step-mustard)" />
      <path className="ba-spark ba-fb" style={{ animationDelay: "-0.6s" }} d={sparkle(156, 30, 4)} fill="var(--color-cream)" />
    </>
  );
}

const star = (x: number, y: number, r: number) =>
  `M${x} ${y - r}L${x + r * 0.3} ${y - r * 0.3}L${x + r} ${y}L${x + r * 0.3} ${y + r * 0.3}L${x} ${y + r}L${x - r * 0.3} ${y + r * 0.3}L${x - r} ${y}L${x - r * 0.3} ${y - r * 0.3}Z`;

function FrameArt() {
  const border = (fill: string) => <rect x="80" y="11" width="56" height="124" rx="3" fill={fill} />;
  return (
    <g className="ba-frame-strip ba-fb">
      {/* Birthday: confetti */}
      <g className="ba-theme-1">
        {border("var(--color-step-mauve)")}
        {(
          [
            [84, 16, "var(--color-step-mustard)"],
            [132, 30, "var(--color-cream)"],
            [83, 70, "var(--color-step-blue)"],
            [133, 96, "var(--color-step-mustard)"],
            [86, 130, "var(--color-cream)"],
            [130, 131, "var(--color-step-blue)"],
          ] as const
        ).map(([x, y, c]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="2.2" fill={c} />
        ))}
      </g>
      {/* Lebaran: crescent and stars */}
      <g className="ba-theme-2">
        {border("var(--color-step-mustard)")}
        <path d="M90 21a6 6 0 1 0 6 8 5 5 0 1 1-6-8z" fill="var(--color-cream)" />
        {[
          [130, 22],
          [86, 126],
          [131, 116],
        ].map(([x, y]) => (
          <path key={`${x}-${y}`} d={star(x, y, 3)} fill="var(--color-cream)" />
        ))}
      </g>
      {/* Prom: silver stars on ink */}
      <g className="ba-theme-3">
        {border("var(--color-ink)")}
        {[
          [86, 18],
          [131, 40],
          [85, 90],
          [130, 128],
          [108, 131],
        ].map(([x, y]) => (
          <path key={`${x}-${y}`} d={star(x, y, 3.5)} fill="var(--color-chrome-light)" />
        ))}
      </g>
      <Strip x={86} y={17} w={44} slot={21} />
    </g>
  );
}

function TogetherArt() {
  return (
    <>
      <g className="ba-tog-left">
        <Strip x={64} y={22} w={44} slot={34} n={2} />
      </g>
      <g className="ba-tog-right">
        <Strip x={108} y={22} w={44} slot={34} n={2} start={2} />
      </g>
      <path
        className="ba-tog-heart ba-fb"
        d="M108 124s-11-6.8-11-14.7a6.3 6.3 0 0 1 11-3.8 6.3 6.3 0 0 1 11 3.8c0 7.9-11 14.7-11 14.7z"
        fill="var(--color-curtain-red)"
        stroke="var(--color-cream)"
        strokeWidth="2.5"
      />
    </>
  );
}

const LOOKS = [
  { id: "bw", label: "B&W" },
  { id: "film", label: "FILM" },
  { id: "sepia", label: "SEPIA" },
] as const;

function FilterArt({ uid }: { uid: string }) {
  return (
    <>
      <defs>
        {/* The booth's own filter matrices, so each mini strip matches the real look. */}
        {LOOKS.map((l) => (
          <filter key={l.id} id={`${uid}-${l.id}`} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={toSvgValues(FILTER_MATRICES[l.id])} />
          </filter>
        ))}
      </defs>
      {LOOKS.map((l, i) => (
        <g key={l.id} className={`ba-look ba-look-${i + 1} ba-fb`}>
          <g filter={`url(#${uid}-${l.id})`}>
            <Strip x={44 + i * 46} y={10} w={36} slot={20} />
          </g>
          <text x={62 + i * 46} y="129" textAnchor="middle" className="font-mono" fontSize="9" letterSpacing="1" fill="var(--color-cream)">
            {l.label}
          </text>
        </g>
      ))}
    </>
  );
}

export function BoothArt({ id, artRef, className = "" }: { id: BoothId; artRef?: RefObject<SVGSVGElement | null>; className?: string }) {
  const uid = useId().replace(/:/g, "");
  const art: Record<BoothId, ReactNode> = {
    free: <FreeArt uid={uid} />,
    premium: <PremiumArt uid={uid} />,
    frame: <FrameArt />,
    together: <TogetherArt />,
    filter: <FilterArt uid={uid} />,
  };
  return (
    <svg ref={artRef} viewBox="40 0 136 140" className={`booth-art overflow-hidden ${className}`} aria-hidden>
      {art[id]}
    </svg>
  );
}

/**
 * Drives `data-play` on the art without re-rendering. The art plays once in a page-load
 * wave (`waveDelay`), loops while hovered or `selected`, and when neither holds it stops at
 * the end of the current cycle, so it always comes to rest on its final pose.
 */
export function useArtPlayback(artRef: RefObject<SVGSVGElement | null>, cycleMs: number, selected: boolean, waveDelay: number) {
  const hovered = useRef(false);
  const keep = useRef(selected);
  const startedAt = useRef(0);
  const stopTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const start = useCallback(() => {
    const el = artRef.current;
    if (!el || reduced()) return;
    clearTimeout(stopTimer.current);
    if (el.dataset.play === undefined) {
      el.dataset.play = "";
      startedAt.current = performance.now();
    }
  }, [artRef]);

  const requestStop = useCallback(() => {
    const el = artRef.current;
    if (!el || el.dataset.play === undefined) return;
    clearTimeout(stopTimer.current);
    const left = cycleMs - ((performance.now() - startedAt.current) % cycleMs);
    stopTimer.current = setTimeout(() => {
      if (!hovered.current && !keep.current) delete el.dataset.play;
    }, left);
  }, [artRef, cycleMs]);

  useEffect(() => {
    keep.current = selected;
    if (selected) start();
    else if (!hovered.current) requestStop();
  }, [selected, start, requestStop]);

  useEffect(() => {
    const t = setTimeout(() => {
      start();
      requestStop();
    }, waveDelay);
    return () => {
      clearTimeout(t);
      clearTimeout(stopTimer.current);
    };
  }, [waveDelay, start, requestStop]);

  return {
    onPointerEnter: (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      hovered.current = true;
      start();
    },
    onPointerLeave: () => {
      hovered.current = false;
      if (!keep.current) requestStop();
    },
  };
}
