"use client";

import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useId, useRef, useState } from "react";
import { REDUCED_MOTION, gsap, useGSAP } from "@/components/motion/gsap";
import { DesignScale } from "@/components/motion/DesignScale";
import { Sparkle, primaryButton } from "@/components/ui/Button";
import { CameraCharacter, type CameraPose } from "./CameraCharacter";
import { DESKTOP_JOURNEY, JOURNEY_STEPS, MOBILE_JOURNEY, type JourneyLayout, type Point } from "./journeyLayout";

/** Scroll distance while pinned, in viewport heights (PROMPT_BUILD_WEBSITE.md §4.3). */
const SCROLL_SCREENS = 5;
const MAX_TILT = 20;

/**
 * Journey (Figma 4:3, PROMPT_BUILD_WEBSITE.md §4.3): the section is pinned and the
 * character follows the road as you scroll (scroll up = it reverses). The view follows
 * the character, and each stop reveals its step card. Reduced motion: no pin, every
 * card visible, a static character at every stop.
 */
export function JourneyStage() {
  return (
    <>
      <JourneyWorld layout={DESKTOP_JOURNEY} media="(min-width: 768px)" className="hidden md:block" />
      <JourneyWorld layout={MOBILE_JOURNEY} media="(max-width: 767px)" className="md:hidden" />
    </>
  );
}

function JourneyWorld({ layout, media, className }: { layout: JourneyLayout; media: string; className: string }) {
  const stage = useRef<HTMLDivElement>(null);
  const camera = useRef<HTMLDivElement>(null);
  const [reached, setReached] = useState(0);
  const [done, setDone] = useState(false);
  const [still, setStill] = useState(false);
  const [peek, setPeek] = useState<number | null>(null);
  const id = useId();

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add({ active: media, reduce: REDUCED_MOTION }, (ctx) => {
        const { active, reduce } = ctx.conditions as { active: boolean; reduce: boolean };
        if (!active) return;
        if (reduce) {
          setStill(true);
          return () => setStill(false);
        }

        const q = gsap.utils.selector(stage);
        const route = stage.current!.querySelector<SVGPathElement>("[data-route]")!;
        const traveller = q("[data-traveller]")[0] as HTMLElement;
        const pupil = q("[data-traveller] [data-pupil]");
        const glow = q("[data-traveller] [data-flash-glow]");
        const total = route.getTotalLength();
        const stops = layout.markers.map((m) => nearestLength(route, m));
        const size = layout.character;

        let facing = 1;
        let lastLen = 0;
        let lastReached = -1;
        let lookingAt = -1;
        let idle: ReturnType<typeof setTimeout> | undefined;

        const render = (progress: number) => {
          const len = progress * total;
          const p = route.getPointAtLength(len);
          const a = route.getPointAtLength(Math.max(0, len - 1));
          const b = route.getPointAtLength(Math.min(total, len + 1));
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          if (Math.abs(dx) > 0.35) facing = dx > 0 ? 1 : -1;

          // Tilt along the road, limited so the camera never flips over.
          const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
          const tilt = facing > 0 ? clamp(angle, -MAX_TILT, MAX_TILT) : -clamp(normalize(180 - angle), -MAX_TILT, MAX_TILT);
          gsap.set(traveller, { x: p.x - size / 2, y: p.y - size * 0.86, rotation: tilt, scaleX: facing });

          // The road and its dashes stay put: only the camera moves (owner request, 7 Dec 2026).
          const moved = len - lastLen;
          if (moved !== 0) {
            traveller.dataset.moving = "true";
            clearTimeout(idle);
            idle = setTimeout(() => delete traveller.dataset.moving, 160);
          }
          lastLen = len;

          // Camera follows the character.
          const scale = stage.current!.clientWidth / layout.w;
          const view = stage.current!.clientHeight;
          const y = clamp(view * 0.55 - p.y * scale, view - layout.h * scale, 0);
          gsap.set(camera.current, { y });

          // Stops: reveal cards, change pose, look at the card, flash once at 04.
          const now = stops.filter((s) => len >= s - 6).length;
          if (now !== lastReached) {
            if (now === 4 && lastReached === 3 && glow.length) {
              gsap.fromTo(glow, { opacity: 0 }, { opacity: 0.9, duration: 0.08, yoyo: true, repeat: 1, ease: "none" });
            }
            lastReached = now;
            setReached(now);
          }
          const near = stops.findIndex((s) => Math.abs(len - s) < 48);
          if (near !== lookingAt && pupil.length) {
            lookingAt = near;
            gsap.to(pupil, { x: near >= 0 ? layout.look[near] * 4 * facing : 0, duration: 0.3, ease: "power2.out" });
          }
          setDone(progress > 0.985);
        };

        const state = { progress: 0 };
        render(0);
        gsap.set(traveller, { opacity: 1 });
        gsap.to(state, {
          progress: 1,
          ease: "none",
          onUpdate: () => render(state.progress),
          scrollTrigger: {
            trigger: stage.current,
            start: "top top",
            end: () => `+=${window.innerHeight * SCROLL_SCREENS}`,
            pin: true,
            scrub: 0.5,
            invalidateOnRefresh: true,
          },
        });
        return () => clearTimeout(idle);
      });
      return () => mm.revert();
    },
    { scope: stage, dependencies: [layout, media] },
  );

  const visible = (i: number) => still || reached > i || peek === i;
  const pose = Math.min(reached, 5) as CameraPose;

  return (
    <div className={className}>
      <div
        ref={stage}
        className={`relative mx-auto max-w-[1440px] overflow-hidden ${still ? "" : "h-svh"}`}
        style={still ? { aspectRatio: `${layout.w} / ${layout.h}` } : undefined}
      >
        <DesignScale ref={camera} w={layout.w} h={layout.h} className="absolute inset-x-0 top-0">
            <Road layout={layout} />

            <p
              className="absolute font-hand text-2xl font-bold text-curtain-red"
              style={{ left: layout.startNote.x, top: layout.startNote.y }}
            >
              start here ↓
            </p>

            {layout.polaroids?.map((p) => (
              <figure key={p.caption} className="absolute" style={{ left: p.x, top: p.y, rotate: `${p.rotate}deg` }}>
                <div className="bg-cream p-[7px] shadow-[0_6px_14px_rgb(43_33_28/0.22)]" style={{ width: p.w, height: p.h }}>
                  <div className="relative overflow-hidden" style={{ height: Math.round(p.h * 0.68) }}>
                    <Image src={p.image} alt="" fill sizes={`${p.w}px`} loading="eager" className="object-cover" />
                  </div>
                  <figcaption className="pt-1 text-center font-hand font-bold" style={{ fontSize: p.captionSize }}>
                    {p.caption}
                  </figcaption>
                </div>
                <span aria-hidden className="absolute h-4 w-11 bg-step-mustard/70" style={{ left: p.tape.x - p.x, top: p.tape.y - p.y }} />
              </figure>
            ))}
            {layout.sparkle && (
              <span className="absolute" style={{ left: layout.sparkle.x, top: layout.sparkle.y }}>
                <Sparkle className="block size-[22px] text-step-mauve" />
              </span>
            )}

            {layout.connectors?.map((c, i) => (
              <motion.div
                key={i}
                aria-hidden
                className="absolute h-0.5 bg-ink"
                style={{ left: c.x1, top: c.y - 1, width: c.x2 - c.x1, originX: c.x1 < layout.markers[i].x ? 1 : 0 }}
                initial={false}
                animate={{ opacity: visible(i) ? 1 : 0, scaleX: visible(i) ? 1 : 0 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              >
                <span className={`absolute -top-[3px] size-2 rounded-full bg-ink ${c.x1 < layout.markers[i].x ? "-left-1" : "-right-1"}`} />
              </motion.div>
            ))}

            {JOURNEY_STEPS.map((step, i) => {
              const card = layout.cards[i];
              const m = layout.markers[i];
              const on = still || reached > i;
              return (
                <div key={step.title}>
                  <motion.article
                    id={`${id}-step-${i}`}
                    className="absolute flex flex-col gap-2.5 rounded border-2 border-ink bg-cream px-[22px] py-5 shadow-[5px_5px_0_var(--color-ink)]"
                    style={{ left: card.x, top: card.y, width: card.w }}
                    initial={false}
                    animate={visible(i) ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    aria-hidden={!visible(i)}
                  >
                    <span className="w-fit rounded-xs px-2 py-[3px] font-mono text-[11px] font-bold tracking-[0.12em]" style={{ background: `var(--color-${step.color})` }}>
                      STEP 0{i + 1}
                    </span>
                    <h2 className="font-display text-[26px] leading-[30px] font-semibold tracking-[-0.01em]">{step.title}</h2>
                    <p className="text-sm leading-[21px] text-muted">{step.text}</p>
                  </motion.article>

                  <button
                    type="button"
                    aria-label={`Step 0${i + 1}: ${step.title}`}
                    aria-describedby={`${id}-step-${i}`}
                    aria-expanded={visible(i)}
                    onMouseEnter={() => setPeek(i)}
                    onMouseLeave={() => setPeek(null)}
                    onFocus={() => setPeek(i)}
                    onBlur={() => setPeek(null)}
                    onClick={() => setPeek((v) => (v === i ? null : i))}
                    className="absolute grid place-items-center rounded-full"
                    style={{ left: m.x - layout.marker / 2 - 8, top: m.y - layout.marker / 2 - 8, width: layout.marker + 16, height: layout.marker + 16 }}
                  >
                    <span aria-hidden className="absolute inset-0 rounded-full border-2" style={{ borderColor: `var(--color-${step.color})` }} />
                    <motion.span
                      aria-hidden
                      className="grid place-items-center rounded-full border-4 border-cream font-mono text-xl font-bold shadow-[0_3px_6px_rgb(43_33_28/0.35)]"
                      style={{ width: layout.marker, height: layout.marker }}
                      initial={false}
                      animate={{
                        scale: on ? 1.12 : 1,
                        backgroundColor: on ? `var(--color-${step.color})` : "var(--color-paper-deep)",
                        color: on ? "var(--color-ink)" : "var(--color-muted)",
                      }}
                      transition={{ type: "spring", stiffness: 400, damping: 18 }}
                    >
                      0{i + 1}
                    </motion.span>
                  </button>

                  {still && (
                    <Traveller
                      pose={(i + 1) as CameraPose}
                      size={layout.character * 0.7}
                      style={{ left: m.x + (layout.look[i] > 0 ? -layout.character * 1.1 : layout.marker * 0.6), top: m.y - layout.character * 0.95 }}
                    />
                  )}
                </div>
              );
            })}

            <AnimatePresence>
              {(still || done) && (
                <motion.div
                  key="finish"
                  className="absolute rounded-[3px] bg-ink px-[18px] py-2.5 font-mono text-xs font-bold tracking-[0.12em] text-on-dark"
                  style={{ left: layout.finish.x, top: layout.finish.y }}
                  initial={{ opacity: 0, y: -24 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -24 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                >
                  YOUR STRIP IS READY
                </motion.div>
              )}
              {(still || done) && (
                <motion.aside
                  key="cta"
                  aria-label="Start your strip"
                  className="absolute flex flex-col gap-3.5 rounded-md border-[1.5px] border-(--color-dashed) bg-cream p-[22px] shadow-[4px_4px_0_var(--color-ink)]"
                  style={{ left: layout.cta.x, top: layout.cta.y, width: layout.cta.w }}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 16 }}
                  transition={{ duration: 0.3, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
                >
                  <p className="font-mono text-[11px] font-bold tracking-[1.6px] text-curtain-red">READY WHEN YOU ARE</p>
                  <p className="font-display text-2xl leading-[29px] italic">Your strip is five stops away.</p>
                  <Link href="/booth" className={`${primaryButton} py-[15px] text-[15px] tracking-[2px] [--shadow-offset:4px]`}>
                    START MY STRIP <span aria-hidden className="text-lg">→</span>
                  </Link>
                  <Link href="/" className="py-1.5 text-center text-sm font-medium hover:underline">
                    ←&nbsp;&nbsp;Back to home
                  </Link>
                </motion.aside>
              )}
            </AnimatePresence>

            {!still && <Traveller data-traveller pose={pose} size={layout.character} style={{ opacity: 0 }} />}
        </DesignScale>
      </div>
    </div>
  );
}

function Road({ layout }: { layout: JourneyLayout }) {
  const { path, road } = layout;
  return (
    <svg viewBox={`0 0 ${layout.w} ${layout.h}`} width={layout.w} height={layout.h} className="absolute inset-0" aria-hidden>
      <path data-route d={path} fill="none" stroke="var(--color-ink)" strokeWidth={road.outline} strokeLinecap="round" />
      <path d={path} fill="none" stroke="var(--color-road-edge)" strokeWidth={road.edge} strokeLinecap="round" />
      <path d={path} fill="none" stroke="var(--color-road-asphalt)" strokeWidth={road.asphalt} strokeLinecap="round" />
      <path d={path} fill="none" stroke="var(--color-road-dash)" strokeWidth={road.dash} strokeDasharray="14 12" />
    </svg>
  );
}

function Traveller({
  pose,
  size,
  style,
  ...rest
}: {
  pose: CameraPose;
  size: number;
  style?: React.CSSProperties;
  "data-traveller"?: boolean;
}) {
  return (
    <div
      {...rest}
      aria-hidden
      className="journey-traveller pointer-events-none absolute top-0 left-0 origin-[50%_86%]"
      style={{ width: size, height: size * (110 / 120), ...style }}
    >
      <CameraCharacter pose={pose} className="size-full" />
    </div>
  );
}

/** Length along the path closest to a point: coarse pass, then a fine pass around the best hit
 *  (getPointAtLength is slow, so a 2 px scan of the whole road cost seconds on phones). */
function nearestLength(path: SVGPathElement, target: Point) {
  const total = path.getTotalLength();
  const scan = (from: number, to: number, step: number, start: number) => {
    let best = start;
    let bestDist = Infinity;
    for (let len = Math.max(0, from); len <= Math.min(total, to); len += step) {
      const p = path.getPointAtLength(len);
      const d = (p.x - target.x) ** 2 + (p.y - target.y) ** 2;
      if (d < bestDist) [best, bestDist] = [len, d];
    }
    return best;
  };
  const rough = scan(0, total, 24, 0);
  return scan(rough - 24, rough + 24, 2, rough);
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const normalize = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

