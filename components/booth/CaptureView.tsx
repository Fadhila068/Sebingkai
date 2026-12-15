"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { primaryButton, primaryDisabled } from "@/components/ui/Button";
import { filterOption, posePrompt } from "@/lib/booth/options";
import { canRetake, nextPose, retakesLeft } from "@/lib/booth/session";
import { playShutter } from "@/lib/booth/shutter";
import { retakePose, setShot, setShotClip, useBooth } from "@/lib/booth/store";
import { createClipRecorder } from "@/lib/camera/clip";
import { grabFrame, useCamera } from "@/lib/camera/useCamera";
import { FooterBar, StageTop, StepHeader, StepSlide } from "./BoothChrome";
import { BoothInterior } from "./BoothInterior";
import { CameraError } from "./CameraError";
import { useToday } from "./Controls";
import { PhotoViewer } from "./PhotoViewer";
import { RetakePicker } from "./RetakePicker";
import { StripPreview, useFilterCss } from "./StripPreview";
import { useSessionGuard } from "./useSessionGuard";
import { useBoothLook } from "./useStripDesign";

/** waiting = before a pose (manual: until TAKE PHOTO; auto: a short breath). */
type Phase = "waiting" | "counting" | "captured" | "done";
const AUTO_BREATH_MS = 1400;

/**
 * Step 04 · Capture (Figma 21:644), changed on the owner's request (7 Dec 2026):
 * - Manual (default): each pose starts with TAKE PHOTO (or Space); Auto runs pose after pose.
 * - The middle of the camera stays clear: no ring; the countdown is a large translucent
 *   number, prompt and buttons live in a bar at the bottom of the camera.
 * - Any taken photo can be retaken, 3 times per pose (K9): from the picker, or tap it in the
 *   strip to see it up close and press RETAKE THIS PHOTO (owner request, 12 Dec 2026).
 * - Every shot records a short "live" clip around the flash for the GIF.
 */
export function CaptureView() {
  const router = useRouter();
  const fromKeep = useSearchParams().get("from") === "keep";
  const reduced = useReducedMotion();
  useSessionGuard();
  const { settings, shots, retakes, restored } = useBooth();
  const date = useToday();
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  // Bring the camera into view on arrival, so nobody has to scroll to line up
  // (owner request, 12 Dec 2026). Centered when it fits, top-aligned otherwise.
  useEffect(() => {
    const t = window.setTimeout(() => {
      const el = stageRef.current;
      if (!el) return;
      const fits = el.getBoundingClientRect().height <= window.innerHeight - 32;
      el.scrollIntoView({ block: fits ? "center" : "start", behavior: reduced ? "auto" : "smooth" });
    }, 350); // after the step slide-in
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);
  const camera = useCamera(videoRef);
  // Wait for shots saved before a refresh, so the sequence resumes at the right pose.
  const ready = camera.status === "ready" && restored;
  const { css, defs } = useFilterCss(settings.filter, settings.filterIntensity, settings.glow);
  const manual = settings.shutterMode === "manual";

  const look = useBoothLook(settings);
  const { poses } = look;
  const pose = nextPose(shots, poses);
  const [phase, setPhase] = useState<Phase>("waiting");
  const [count, setCount] = useState<number>(settings.countdown);
  const [flashes, setFlashes] = useState(0);
  const [picker, setPicker] = useState(false);
  /** Pose open in the photo viewer. */
  const [viewing, setViewing] = useState<number | null>(null);
  const recorder = useRef<ReturnType<typeof createClipRecorder> | null>(null);

  const start = useCallback(() => {
    if (!ready || pose === -1) return;
    setCount(settings.countdown);
    setPhase("counting");
    if (videoRef.current) {
      recorder.current ??= createClipRecorder(videoRef.current);
      recorder.current.start();
    }
  }, [ready, pose, settings.countdown]);

  // The sequence: (wait) → count down → flash + capture → next pose.
  useEffect(() => {
    if (!ready) return;
    let t: number | undefined;
    if (phase === "waiting") {
      if (pose === -1) t = window.setTimeout(() => setPhase("done"), 0);
      // Auto waits while a photo or the retake picker is open.
      else if (!manual && viewing === null && !picker) t = window.setTimeout(start, AUTO_BREATH_MS);
    } else if (phase === "counting") {
      t = window.setTimeout(() => {
        if (count > 1) {
          setCount(count - 1);
          return;
        }
        const video = videoRef.current;
        if (!video || pose === -1) return;
        const canvas = grabFrame(video);
        const url = canvas.toDataURL("image/jpeg", 0.9);
        const shotPose = pose;
        setShot(shotPose, { canvas, url });
        recorder.current?.finish().then((clip) => clip.length && setShotClip(shotPose, clip, url));
        if (settings.shutterSound) playShutter();
        if (!reduced) setFlashes((f) => f + 1);
        setPhase("captured");
      }, 1000);
    } else if (phase === "captured") {
      t = window.setTimeout(() => setPhase("waiting"), 1100);
    } else if (phase === "done") {
      // Next.js keeps this page mounted while hidden: coming back for a retake finds "done" with an empty pose.
      if (pose !== -1) t = window.setTimeout(() => setPhase("waiting"), 0);
      else if (fromKeep) t = window.setTimeout(() => router.push("/booth/keep"), 900);
    }
    return () => window.clearTimeout(t);
  }, [ready, phase, count, pose, manual, start, settings.shutterSound, reduced, fromKeep, router, viewing, picker]);

  useEffect(() => () => recorder.current?.stop(), []);

  // Space = TAKE PHOTO in manual mode.
  const canStart = ready && manual && phase === "waiting" && pose !== -1 && !picker && viewing === null;
  useEffect(() => {
    if (!canStart) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.code !== "Space" || el?.closest("button, input, textarea, select, a")) return;
      e.preventDefault();
      start();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canStart, start]);

  const done = phase === "done" && pose === -1;
  const busy = phase === "counting" || phase === "captured";
  const anyRetake = shots.some((s, i) => s && i < poses && canRetake(retakes, i));

  function retake(i: number) {
    if (busy || !shots[i] || !canRetake(retakes, i)) return;
    setPicker(false);
    setViewing(null);
    retakePose(i);
    setPhase("waiting");
  }
  const closePicker = useCallback(() => setPicker(false), []);
  const closeViewer = useCallback(() => setViewing(null), []);
  // Stable list, so the viewer renders each photo's look once per opening.
  const taken = useMemo(() => shots.slice(0, poses).flatMap((s, i) => (s ? [{ pose: i, canvas: s.canvas }] : [])), [shots, poses]);

  const filter = filterOption(settings.filter);
  const prompt = pose >= 0 ? posePrompt(pose) : null;
  const filled = shots.slice(0, poses).filter(Boolean).length;

  const status = !ready
    ? { title: camera.status === "error" ? "Camera unavailable" : "Waking up the camera…", sub: "" }
    : done
      ? { title: "That's a wrap!", sub: fromKeep ? "TAKING YOU BACK TO YOUR STRIP" : "YOUR STRIP IS READY TO DEVELOP" }
      : phase === "captured"
        ? { title: "Got it!", sub: "NICE ONE" }
        : phase === "counting"
          ? { title: `Now: ${prompt?.prompt.toLowerCase()}`, sub: "HOLD STILL WHEN IT HITS 1" }
          : {
              title: `Pose ${pose + 1} of ${poses}: ${prompt?.prompt.toLowerCase()}`,
              sub: manual ? "TAP TAKE PHOTO WHEN YOU'RE READY · OR PRESS SPACE" : "AUTO · STARTING IN A MOMENT",
            };

  return (
    <StepSlide step={4}>
      {defs}
      <AnimatePresence>
        {flashes > 0 && (
          <motion.div
            key={flashes}
            aria-hidden
            className="pointer-events-none fixed inset-0 z-[60] bg-flash"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0.92, 0] }}
            transition={{ duration: 0.26, times: [0, 0.25, 1], ease: "easeOut" }}
          />
        )}
      </AnimatePresence>
      <StepHeader
        eyebrow="STEP 04 OF 05"
        title="Capture Your"
        accent="Memories."
        hint={
          <>
            don&apos;t blink
            <br />
            on the flash!&nbsp;&nbsp;↘
          </>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_200px] lg:gap-6">
        <div ref={stageRef} className="min-w-0 scroll-mt-4">
        <BoothInterior
          videoRef={videoRef}
          videoFilter={css}
          showVideo={camera.status === "ready"}
          className="aspect-[3/4] sm:aspect-[4/3] lg:aspect-auto lg:h-[580px]"
          top={
            <StageTop
              left={done ? `DONE · ${poses} / ${poses}` : `${manual ? "MANUAL" : "AUTO"} · POSE ${Math.max(pose, 0) + 1} / ${poses}`}
              dot={done ? "bg-step-sage" : phase === "counting" ? "animate-pulse bg-curtain-red" : "bg-curtain-red"}
              right={`${filter.label.toUpperCase()} · ${look.lookLabel.toUpperCase()} · ${look.grid.replace(/ /g, "")}`}
            />
          }
          bottom={
            camera.status === "error" ? undefined : (
              <div
                className="flex flex-col gap-3 rounded-sm bg-ink/70 px-3 py-2.5 backdrop-blur-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-4"
                aria-live="polite"
              >
                <div className="min-w-0">
                  <p className="font-display text-lg leading-tight text-cream italic md:text-[22px]">{status.title}</p>
                  {status.sub && <p className="mt-0.5 font-mono text-[10px] tracking-[0.14em] text-on-dark/75">{status.sub}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <ol className="hidden gap-1.5 md:flex" aria-label="Shots">
                    {Array.from({ length: poses }, (_, i) => {
                      const has = !!shots[i];
                      const now = i === pose && !done;
                      return (
                        <li
                          key={i}
                          className={`grid size-5 place-items-center rounded-full font-mono text-[9px] font-bold ${
                            has
                              ? "bg-step-mustard text-ink"
                              : now
                                ? "border-2 border-step-terracotta bg-step-terracotta/30 text-cream"
                                : "border border-on-dark/60 text-on-dark/80"
                          }`}
                          aria-label={`Pose ${i + 1}${has ? " taken" : now ? " now" : ""}`}
                        >
                          {has ? "✓" : i + 1}
                        </li>
                      );
                    })}
                  </ol>
                  {manual && !done && (
                    <button
                      type="button"
                      onClick={start}
                      disabled={!canStart}
                      className={`${primaryButton} ${primaryDisabled} min-h-11 flex-1 px-5 text-sm tracking-[0.12em] sm:flex-none`}
                    >
                      {phase === "counting" ? `${count}…` : "TAKE PHOTO"}
                    </button>
                  )}
                </div>
              </div>
            )
          }
        >
          {camera.status === "error" && camera.error ? (
            <CameraError kind={camera.error} onRetry={camera.retry} />
          ) : (
            // Only the countdown sits over the camera: big, translucent, no ring.
            <AnimatePresence mode="popLayout" initial={false}>
              {phase === "counting" && ready && (
                <motion.span
                  key={`n${count}`}
                  aria-hidden
                  initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.35 }}
                  animate={{ opacity: 0.6, scale: 1 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.7 }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  className="pointer-events-none font-display leading-none text-cream italic [text-shadow:0_2px_16px_rgb(0_0_0/0.45)]"
                  style={{ fontSize: "clamp(96px,26vw,180px)" }}
                >
                  {count}
                </motion.span>
              )}
            </AnimatePresence>
          )}
        </BoothInterior>
        </div>

        {/* Strip rail (23:855) */}
        <aside className="flex flex-col items-center gap-4 rounded-md border-[1.5px] border-(--color-dashed) bg-cream px-4 py-[18px] shadow-[3px_3px_0_var(--color-ink)] lg:gap-[18px]">
          <div className="flex w-full items-baseline justify-between">
            <p className="font-mono text-xs font-bold tracking-[0.14em]">YOUR STRIP</p>
            <p className="font-display text-[15px] text-muted italic">
              {filled} / {poses}
            </p>
          </div>
          {look.design && (
            <StripPreview
              variant="rail"
              design={look.design}
              caption={settings.caption}
              date={date}
              filterCss={css}
              shots={shots.map((s) => s?.url ?? null)}
              activeIndex={done ? -1 : pose}
              onSlotClick={busy ? undefined : setViewing}
              className={!look.premium && settings.layout === "2x2" ? "w-[150px] lg:w-full" : "w-[110px] lg:w-[128px]"}
            />
          )}
          {filled > 0 && !busy && <p className="text-center text-xs text-muted">Tap a photo to see it up close or retake it.</p>}
          {!done && pose >= 0 && (
            <div className="w-full">
              {pose + 1 < poses && (
                <p className="text-sm font-medium">
                  Next: {pose + 2} · {posePrompt(pose + 1).prompt}
                </p>
              )}
              {pose + 2 < poses && (
                <p className="text-[13px] text-muted">
                  Then: {pose + 3} · {posePrompt(pose + 2).prompt}
                </p>
              )}
            </div>
          )}
        </aside>
      </div>
      <FooterBar
        step={4}
        summaryLabel="NOW SHOOTING"
        summary={done ? `All ${poses} poses · ready to develop` : `Pose ${Math.max(pose, 0) + 1} of ${poses} · ${prompt?.short ?? ""}`}
        back={{
          label: anyRetake || !filled ? "↺  Retake a pose" : "No retakes left",
          onClick: () => setPicker(true),
          disabled: busy || !anyRetake,
        }}
        next={{
          label: (
            <>
              SEE MY STRIP <span aria-hidden className="text-lg">→</span>
            </>
          ),
          onClick: () => router.push("/booth/keep"),
          disabled: !done,
        }}
      />
      <AnimatePresence>
        {viewing !== null && shots[viewing] && !busy && (
          <PhotoViewer
            shots={taken}
            start={viewing}
            filter={settings.filter}
            intensity={settings.filterIntensity}
            glow={settings.glow}
            onClose={closeViewer}
            retakesLeft={(i) => retakesLeft(retakes, i)}
            onRetake={retake}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {picker && <RetakePicker poses={poses} retakes={retakes} filterCss={css} onClose={closePicker} onPick={retake} />}
      </AnimatePresence>
    </StepSlide>
  );
}
