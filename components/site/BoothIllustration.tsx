"use client";

import Image from "next/image";
import { DesignScale } from "@/components/motion/DesignScale";
import { useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { gsap, useGSAP } from "@/components/motion/gsap";
import type { WallItem } from "@/lib/api/types";
import { isSampleItem, wallLabel } from "@/lib/wall/source";
import { WallImage } from "./WallImage";

/** Design size of the booth illustration (Figma "Photobooth / Hero" 3:31). */
const W = 380;
const H = 870;
/** Pause between print cycles. One flash per cycle keeps us far under 3 flashes/s (WCAG 2.3.1). */
const CYCLE_GAP = 2.4;

// Neutral metal/lighting shades used only inside this illustration, copied from Figma 3:31.
const METAL_EDGE = "#6b6f73";
const PANEL_EDGE = "#7d8185";
const BEZEL = "#1b1613";
const BEZEL_EDGE = "#5f6367";
const PLATE = "#cfd2d4";
const PLATE_TEXT = "#4c4a48";

interface Props {
  /** Strip shown on the booth screen: the next one to be printed. */
  screenItem: WallItem | null;
  /** Called once a strip has printed and developed. Resolves when it has landed on the wall. */
  onPrinted(item: WallItem, strip: HTMLElement): Promise<void>;
}

/**
 * Homepage booth (PROMPT_BUILD_WEBSITE.md §4.2): countdown on the screen, a flash inside
 * the cabin only, a strip printed from the slot, developed, then handed to the wall.
 * Runs only while visible; a click on the booth or "LOOK HERE" runs a cycle by hand.
 */
export function BoothIllustration({ screenItem, onPrinted }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() ?? false;

  // Refs read from GSAP callbacks.
  const screenItemRef = useRef(screenItem);
  const onPrintedRef = useRef(onPrinted);
  useEffect(() => {
    screenItemRef.current = screenItem;
    onPrintedRef.current = onPrinted;
  });

  useGSAP(
    (_, contextSafe) => {
      const q = gsap.utils.selector(root);
      const [countdown] = q("[data-countdown]");
      const [flash] = q("[data-flash]");
      const [curtain] = q("[data-curtain]");
      const [strip] = q("[data-strip]");
      let busy = false;
      let visible = false;
      let tl: gsap.core.Timeline | null = null;
      let next: gsap.core.Tween | null = null;

      gsap.set(strip, { y: reduce ? 0 : -72, opacity: reduce ? 0 : 1 });

      const schedule = (delay: number) => {
        next?.kill();
        next = visible ? gsap.delayedCall(delay, cycle) : null;
      };

      // contextSafe: tweens made later (timers, clicks) are still cleaned up on unmount.
      const cycle = contextSafe!(() => {
        const item = screenItemRef.current;
        if (busy || !item) return;
        busy = true;
        next?.kill();

        tl = gsap.timeline({
          onComplete: () => {
            const landed = onPrintedRef.current(item, strip as HTMLElement);
            // The wall (or the flying copy) takes over from here.
            gsap.set(strip, { opacity: 0 });
            void landed.finally(() => {
              gsap.set(strip, { y: reduce ? 0 : -72, opacity: reduce ? 0 : 1, rotation: 0 });
              busy = false;
              schedule(CYCLE_GAP);
            });
          },
        });

        // 1. Countdown 3 → 2 → 1 on the booth screen.
        for (const n of ["3", "2", "1"]) {
          tl.call(() => void (countdown.textContent = n));
          tl.fromTo(countdown, { opacity: 0, scale: reduce ? 1 : 1.5 }, { opacity: 1, scale: 1, duration: 0.25, ease: "power3.out" });
          tl.to(countdown, { opacity: 0, duration: 0.2 }, "+=0.3");
        }

        if (!reduce) {
          // 2. One flash inside the cabin (~250 ms), the curtain sways a little.
          tl.to(flash, { opacity: 0.95, duration: 0.06, ease: "none" });
          tl.to(flash, { opacity: 0, duration: 0.2, ease: "power2.in" });
          tl.fromTo(
            curtain,
            { skewX: 0 },
            { skewX: 2.5, duration: 0.18, yoyo: true, repeat: 3, ease: "sine.inOut", transformOrigin: "50% 0%" },
            "<-0.1",
          );
          // 3. The strip slides out of the slot and settles with a small swing.
          tl.to(strip, { y: 0, duration: 1.6, ease: "power1.inOut" }, "+=0.15");
          tl.fromTo(strip, { rotation: -4 }, { rotation: 0, duration: 1.4, ease: "elastic.out(1, 0.3)" }, "-=0.25");
        } else {
          tl.to(strip, { opacity: 1, duration: 0.3 }, "+=0.2");
        }

        // 4. Develop: blank paper → photo (~1.5 s), like an instant print.
        tl.fromTo(
          q("[data-develop]"),
          { opacity: 0.15, filter: "sepia(1) contrast(0.5) brightness(1.6)" },
          { opacity: 1, filter: "sepia(0) contrast(1) brightness(1)", duration: 1.5, ease: "power1.out" },
          reduce ? "<" : "-=1.2",
        );
        tl.to({}, { duration: 0.5 });
      });

      const io = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) {
          tl?.resume();
          if (!busy && !next) schedule(1);
        } else {
          tl?.pause();
          next?.kill();
          next = null;
        }
      });
      io.observe(root.current!);

      // Manual trigger from a click or tap.
      root.current!.addEventListener("booth:shoot", cycle);
      return () => {
        io.disconnect();
        next?.kill();
      };
    },
    { scope: root, dependencies: [reduce], revertOnUpdate: true },
  );

  const shoot = () => root.current?.dispatchEvent(new Event("booth:shoot"));

  return (
    <DesignScale ref={root} w={W} h={H} className="mx-auto w-full">
        <BoothArt />

        {/* Flash: only inside the cabin, a radial burst from the camera (behind the screen). */}
        <div
          data-flash
          aria-hidden
          className="pointer-events-none absolute opacity-0"
          style={{
            left: 22,
            top: 116,
            width: 190,
            height: 684,
            background:
              "radial-gradient(120% 60% at 100% 14%, var(--color-flash) 0%, rgb(255 255 255 / 0.85) 40%, rgb(255 255 255 / 0.35) 75%, transparent 100%)",
          }}
        />

        {/* Booth screen: the next community strip, with the countdown on top. */}
        <div
          className="absolute overflow-hidden bg-gradient-to-b from-curtain-deep to-ink"
          style={{ left: 238, top: 136, width: 112, height: 160 }}
        >
          {screenItem && <MiniStrip item={screenItem} className="absolute top-2 left-3" />}
          <span
            data-countdown
            aria-hidden
            className="absolute inset-0 grid place-items-center bg-ink/55 font-display text-6xl text-on-dark opacity-0"
          />
        </div>

        {/* Big hit area: the whole booth, and the "LOOK HERE" plate as a real button. */}
        <button
          type="button"
          onClick={shoot}
          className="absolute rounded-sm font-mono text-[11px] font-bold tracking-[0.1em] text-step-mustard focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-step-mustard"
          style={{ left: 232, top: 318, width: 124, height: 40, background: BEZEL }}
        >
          LOOK HERE&nbsp;&nbsp;↑<span className="sr-only"> — take a photo with the booth</span>
        </button>
        <div aria-hidden className="absolute cursor-pointer" style={{ left: 0, top: 92, width: 220, height: 740 }} onClick={shoot} />

        {/* Printed strip: comes out of the photo slot. The slot (drawn above) hides its top. */}
        <div aria-hidden className="pointer-events-none absolute overflow-hidden" style={{ left: 246, top: 431, width: 100, height: 120 }}>
          <div data-strip className="absolute origin-top" style={{ left: 30, top: 0 }}>
            {screenItem && <PrintedStrip item={screenItem} />}
          </div>
        </div>
        <div aria-hidden className="absolute rounded-xs" style={{ left: 244, top: 424, width: 100, height: 14, background: BEZEL }} />
    </DesignScale>
  );
}

/** Samples are single photos repeated in three frames; a real strip is shown whole (phase 5). */
function MiniStrip({ item, className = "" }: { item: WallItem; className?: string }) {
  const sample = isSampleItem(item);
  return (
    <div className={`flex flex-col gap-1 bg-cream p-2 pb-1 shadow-[0_2px_6px_rgb(0_0_0/0.35)] ${className}`} style={{ width: 88, height: 146 }}>
      {sample ? (
        [0, 1, 2].map((i) => (
          <div key={i} className="relative shrink-0 overflow-hidden" style={{ width: 72, height: 38 }}>
            <Image src={item.imageUrl} alt="" fill sizes="72px" className="object-cover" />
          </div>
        ))
      ) : (
        <div className="relative shrink-0" style={{ width: 72, height: 122 }}>
          <WallImage item={item} sizes="72px" />
        </div>
      )}
      <p className="truncate text-center font-hand text-[13px] leading-none font-bold text-ink">{wallLabel(item)}</p>
    </div>
  );
}

function PrintedStrip({ item }: { item: WallItem }) {
  const sample = isSampleItem(item);
  return (
    <div className="flex flex-col gap-1 bg-cream p-1 shadow-[0_3px_6px_rgb(0_0_0/0.3)]" style={{ width: 40, height: 66 }}>
      {sample ? (
        [0, 1, 2].map((i) => (
          <div key={i} data-develop className="relative shrink-0 overflow-hidden" style={{ width: 32, height: 16 }}>
            <Image src={item.imageUrl} alt="" fill sizes="32px" className="object-cover" />
          </div>
        ))
      ) : (
        <div data-develop className="relative shrink-0" style={{ width: 32, height: 58 }}>
          <WallImage item={item} sizes="32px" />
        </div>
      )}
    </div>
  );
}

/** Static parts of the booth, drawn from the Figma layers (3:32–3:105). */
function BoothArt() {
  const bulbs = Array.from({ length: 16 }, (_, i) => 34 + i * 20.4);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="absolute inset-0 overflow-visible" aria-hidden>
      <defs>
        <linearGradient id="booth-metal" x1="0" x2="1">
          <stop offset="0" stopColor="var(--color-silver-deep)" />
          <stop offset="0.25" stopColor="var(--color-chrome-light)" />
          <stop offset="0.6" stopColor="var(--color-silver)" />
          <stop offset="1" stopColor="var(--color-silver-deep)" />
        </linearGradient>
        <linearGradient id="booth-panel" x1="0" x2="1">
          <stop offset="0" stopColor="var(--color-chrome-light)" />
          <stop offset="1" stopColor="var(--color-silver)" />
        </linearGradient>
        <linearGradient id="booth-cavity" x1="0" x2="1">
          <stop offset="0" stopColor={BEZEL} />
          <stop offset="1" stopColor="var(--color-ink)" />
        </linearGradient>
        <linearGradient id="booth-curtain" x1="0" x2="1">
          <stop offset="0" stopColor="var(--color-curtain-deep)" />
          <stop offset="0.12" stopColor="var(--color-curtain-red)" />
          <stop offset="0.25" stopColor="var(--color-curtain-deep)" />
          <stop offset="0.4" stopColor="var(--color-curtain-red)" />
          <stop offset="0.55" stopColor="var(--color-curtain-deep)" />
          <stop offset="0.7" stopColor="var(--color-curtain-red)" />
          <stop offset="0.85" stopColor="var(--color-curtain-deep)" />
          <stop offset="1" stopColor="var(--color-curtain-red)" />
        </linearGradient>
        <linearGradient id="booth-chrome" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--color-chrome-light)" />
          <stop offset="1" stopColor="var(--color-silver-deep)" />
        </linearGradient>
        <linearGradient id="booth-kick" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--color-silver-deep)" />
          <stop offset="1" stopColor={METAL_EDGE} />
        </linearGradient>
        <filter id="booth-blur" x="-20%" y="-200%" width="140%" height="500%">
          <feGaussianBlur stdDeviation="10" />
        </filter>
        <filter id="booth-glow" x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>

      <ellipse cx="190" cy="848" rx="210" ry="18" fill="var(--color-ink)" opacity="0.22" filter="url(#booth-blur)" />
      <rect x="1" y="93" width="378" height="738" rx="4" fill="url(#booth-metal)" stroke={METAL_EDGE} strokeWidth="2" />

      {/* Marquee */}
      <rect x="21.5" y="1.5" width="337" height="89" rx="4" fill="var(--color-ink)" stroke="var(--color-paper)" strokeOpacity="0.9" strokeWidth="3" />
      {bulbs.map((x, i) => (
        <circle key={x} cx={x + 3} cy="13" r="3" fill={i % 2 ? "var(--color-paper)" : "var(--color-road-dash)"} />
      ))}
      <text x="190" y="58" textAnchor="middle" className="font-display" fontSize="36" fontWeight="600" letterSpacing="2.9" fill="var(--color-on-dark)">
        PHOTOBOOTH
      </text>
      <text x="190" y="80" textAnchor="middle" fontFamily="var(--font-space-mono)" fontWeight="700" fontSize="10" letterSpacing="1.8" fill="var(--color-step-mustard)" xmlSpace="preserve">
        4 POSES  ·  1 STRIP
      </text>

      {/* Cabin */}
      <rect x="22" y="116" width="190" height="684" rx="2" fill="url(#booth-cavity)" />
      <rect x="106" y="130" width="100" height="640" fill="var(--color-paper)" opacity="0.06" />
      <rect x="150" y="718" width="8" height="82" fill="url(#booth-chrome)" />
      <ellipse cx="154" cy="706" rx="36" ry="10" fill="#4a3a33" />
      <ellipse cx="150" cy="702" rx="20" ry="3" fill="#8c766b" opacity="0.8" />
      <g data-curtain>
        <rect x="22" y="116" width="86" height="684" rx="2" fill="url(#booth-curtain)" />
        <rect x="22" y="790" width="86" height="10" rx="1" fill="#3e0f0c" />
      </g>
      <rect x="18" y="112" width="200" height="6" rx="3" fill="url(#booth-chrome)" />

      {/* Control panel */}
      <rect x="222.75" y="116.75" width="142.5" height="682.5" rx="2" fill="url(#booth-panel)" stroke={PANEL_EDGE} strokeWidth="1.5" />
      <rect x="233" y="131" width="122" height="170" rx="4" fill={BEZEL} stroke={BEZEL_EDGE} strokeWidth="2" />
      {[
        ["#e04b3c", 258],
        ["var(--color-road-dash)", 290],
        ["#6fcb7a", 322],
      ].map(([color, cx]) => (
        <g key={cx}>
          <circle cx={cx} cy="386" r="9" fill={color as string} opacity="0.6" filter="url(#booth-glow)" />
          <circle cx={cx} cy="386" r="7" fill={color as string} stroke={BEZEL_EDGE} strokeWidth="2" />
        </g>
      ))}
      <rect x="232" y="520" width="124" height="150" rx="2" fill={PLATE} />
      <text fontFamily="var(--font-space-mono)" fontSize="9" letterSpacing="0.36" fill={PLATE_TEXT} xmlSpace="preserve">
        {["HOW TO", "1  PICK A FRAME", "2  STRIKE A POSE", "3  WAIT FOR FLASH", "4  KEEP THE STRIP"].map((line, i) => (
          <tspan key={line} x="240" y={545 + i * 17}>
            {line}
          </tspan>
        ))}
      </text>
      {[
        [238, 122],
        [350, 122],
        [238, 792],
        [350, 792],
      ].map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="3" fill={METAL_EDGE} />
      ))}
      <rect x="0" y="800" width="380" height="32" fill="url(#booth-kick)" />
    </svg>
  );
}
