"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FooterBar, StageTop, StepHeader, StepSlide } from "@/components/booth/BoothChrome";
import { BoothInterior } from "@/components/booth/BoothInterior";
import { CameraError } from "@/components/booth/CameraError";
import { useToday } from "@/components/booth/Controls";
import { RetakePicker } from "@/components/booth/RetakePicker";
import { StripPreview, useFilterCss } from "@/components/booth/StripPreview";
import { useBoothLook } from "@/components/booth/useStripDesign";
import { primaryButton, primaryDisabled } from "@/components/ui/Button";
import { filterOption, posePrompt } from "@/lib/booth/options";
import { canRetake } from "@/lib/booth/session";
import { playShutter } from "@/lib/booth/shutter";
import { retakePose, setPartnerClip, setPartnerShot, setShot, setShotClip, useBooth } from "@/lib/booth/store";
import { createClipRecorder } from "@/lib/camera/clip";
import { cameraStream, grabFrame, useCamera } from "@/lib/camera/useCamera";
import type { RoomEvent } from "@/lib/together/channel";
import { getTogether, type TogetherLink } from "@/lib/together/link";
import type { MyState } from "@/lib/together/live";
import { cityOf, timeZone } from "@/lib/together/place";
import { RemoteVideo } from "./RemoteVideo";
import { useRoom } from "./useRoom";

/** Lead time so the countdown message reaches the other screen before it starts. */
const LEAD_MS = 700;
const AUTO_BREATH_MS = 1600;
/** Photos sent over the line: a little smaller than single-booth shots to travel fast. */
const SEND_WIDTH = 1024;

type Phase = { kind: "waiting" } | { kind: "counting"; pose: number; take: number; at: number } | { kind: "captured" };

/** "STRONG · 42 ms" under the partner's name (Figma 73:4519). */
const strength = (ms: number | null | undefined) => (ms == null ? "…" : `${ms < 150 ? "STRONG" : ms < 400 ? "OK" : "WEAK"} · ${ms} ms`);

/**
 * Together · Capture (Figma D8 73:4386): both cameras side by side, the same countdown
 * on both screens (the host starts each pose at a host-clock time, T5), each side shoots
 * its own camera and sends the photo to the other over the video line, so both strips
 * fill up together ("OUR STRIP"). Only the host retakes (N6); the guest follows.
 */
export function TogetherCapture() {
  const router = useRouter();
  const reduced = useReducedMotion();
  const { settings, shots, partners, retakes } = useBooth();
  const date = useToday();
  const [link, setLink] = useState<TogetherLink | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const camera = useCamera(videoRef);
  const { css, defs } = useFilterCss(settings.filter, settings.filterIntensity, settings.glow);
  const look = useBoothLook(settings);
  const { poses } = look;
  const [phase, setPhase] = useState<Phase>({ kind: "waiting" });
  const [left, setLeft] = useState<number | null>(null);
  const [flashes, setFlashes] = useState(0);
  const [picker, setPicker] = useState(false);
  const recorder = useRef<ReturnType<typeof createClipRecorder> | null>(null);

  useEffect(() => {
    const l = getTogether();
    if (!l) {
      router.replace("/booth");
      return;
    }
    const t = window.setTimeout(() => setLink(l), 0);
    return () => window.clearTimeout(t);
  }, [router]);

  useEffect(() => {
    const t = window.setTimeout(() => stageRef.current?.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" }), 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  const host = link?.role !== "guest";
  const ready = camera.status === "ready";
  const me: MyState | null = useMemo(
    () => (link ? { role: link.role, name: link.name, stage: "capture", checks: { camera: ready, light: ready, face: ready }, timeZone: timeZone() } : null),
    [link, ready],
  );

  // A pose is done when both halves are in.
  const pose = useMemo(() => {
    for (let i = 0; i < poses; i++) if (!shots[i] || !partners[i]) return i;
    return -1;
  }, [shots, partners, poses]);
  const done = pose === -1;

  const begin = useCallback((p: number, take: number, at: number) => {
    setPhase({ kind: "counting", pose: p, take, at });
    if (videoRef.current) {
      recorder.current ??= createClipRecorder(videoRef.current);
      recorder.current.start();
    }
  }, []);

  const onEvent = useCallback(
    (e: RoomEvent) => {
      if (e.type === "countdown" && e.from === "host") begin(e.pose, e.take, e.at);
      else if (e.type === "retake" && e.from === "host") {
        retakePose(e.pose);
        setPhase({ kind: "waiting" });
      } else if (e.type === "done") router.push("/booth/keep");
    },
    [begin, router],
  );
  const { live, partner, remoteStream, video, dataOpen, send } = useRoom(link?.code ?? null, link?.role ?? null, me, onEvent);
  const partnerHere = !!partner?.here;
  const partnerName = partner?.state.name || link?.partnerName || "your person";
  const myName = link?.name ?? "You";
  const names = { host: host ? myName : partnerName, guest: host ? partnerName : myName };

  useEffect(() => {
    if (ready) live?.setLocalStream(cameraStream());
  }, [ready, live]);

  // Their photos arrive over the data channel.
  useEffect(
    () =>
      live?.onData((m) => {
        if (m.t === "shot") void setPartnerShot(m.pose, m.url, m.take);
        else setPartnerClip(m.pose, m.frames, m.take);
      }),
    [live],
  );

  const canGo = ready && partnerHere && dataOpen && !done && phase.kind === "waiting" && !picker;

  const start = useCallback(() => {
    if (!host || !canGo || !live) return;
    const take = retakes[pose] ?? 0;
    const at = live.hostNow() + LEAD_MS + settings.countdown * 1000;
    send({ type: "countdown", from: "host", pose, take, at, seconds: settings.countdown });
    begin(pose, take, at);
  }, [host, canGo, live, retakes, pose, settings.countdown, send, begin]);

  // Auto mode: the host starts the next pose by itself.
  useEffect(() => {
    if (!host || settings.shutterMode !== "auto" || !canGo) return;
    const t = window.setTimeout(start, AUTO_BREATH_MS);
    return () => window.clearTimeout(t);
  }, [host, settings.shutterMode, canGo, start]);

  // The countdown both screens share: tick to the host-clock time, then shoot.
  useEffect(() => {
    if (phase.kind !== "counting" || !live) return;
    const tick = () => {
      const ms = live.untilHostTime(phase.at);
      if (ms > 0) {
        setLeft(Math.min(settings.countdown, Math.ceil(ms / 1000)));
        return;
      }
      window.clearInterval(t);
      setLeft(null);
      const v = videoRef.current;
      if (!v) return;
      const canvas = grabFrame(v);
      const url = canvas.toDataURL("image/jpeg", 0.9);
      setShot(phase.pose, { canvas, url });
      // The partner gets a smaller copy of this same frame (not a second grab, which
      // would be a few frames later).
      live.sendData({ t: "shot", pose: phase.pose, take: phase.take, url: shrink(canvas, SEND_WIDTH).toDataURL("image/jpeg", 0.85) });
      const { pose: p, take } = phase;
      recorder.current?.finish().then((clip) => {
        if (!clip.length) return;
        setShotClip(p, clip, url);
        live.sendData({ t: "clip", pose: p, take, frames: clip });
      });
      if (settings.shutterSound) playShutter();
      if (!reduced) setFlashes((f) => f + 1);
      setPhase({ kind: "captured" });
    };
    const t = window.setInterval(tick, 80);
    tick();
    return () => window.clearInterval(t);
  }, [phase, live, settings.countdown, settings.shutterSound, reduced]);

  useEffect(() => {
    if (phase.kind !== "captured") return;
    const t = window.setTimeout(() => setPhase({ kind: "waiting" }), 1100);
    return () => window.clearTimeout(t);
  }, [phase]);

  useEffect(() => () => recorder.current?.stop(), []);

  function retake(i: number) {
    if (!host || !canRetake(retakes, i) || phase.kind === "counting") return;
    setPicker(false);
    send({ type: "retake", from: "host", pose: i });
    retakePose(i);
    setPhase({ kind: "waiting" });
  }

  function finish() {
    send({ type: "done", from: link?.role ?? "host" });
    router.push("/booth/keep");
  }

  const counting = phase.kind === "counting";
  const prompt = pose >= 0 ? posePrompt(pose) : null;
  const filter = filterOption(settings.filter);
  const filled = Array.from({ length: poses }, (_, i) => !!shots[i] && !!partners[i]).filter(Boolean).length;
  const pairShots = Array.from({ length: poses }, (_, i): [string | null, string | null] => {
    const mine = shots[i]?.url ?? null;
    const theirs = partners[i]?.url ?? null;
    return host ? [mine, theirs] : [theirs, mine];
  });
  const status = !ready
    ? { title: camera.status === "error" ? "Camera unavailable" : "Waking up the camera…", sub: "" }
    : !partnerHere
      ? { title: `Waiting for ${partnerName} to come back…`, sub: "THE BOOTH PAUSES UNTIL YOU'RE BOTH HERE" }
      : !dataOpen
        ? { title: "Connecting your two booths…", sub: "ONE MOMENT" }
        : done
          ? { title: "That's a wrap, together!", sub: "YOUR STRIP IS READY TO DEVELOP" }
          : counting
            ? { title: `Now: ${prompt?.prompt.toLowerCase()}`, sub: "BOTH HOLD STILL WHEN IT HITS 1" }
            : phase.kind === "captured"
              ? { title: "Got you both!", sub: "NICE ONE" }
              : host
                ? {
                    title: `Pose ${pose + 1} of ${poses}: ${prompt?.prompt.toLowerCase()}`,
                    sub: settings.shutterMode === "manual" ? "TAP TAKE PHOTO WHEN YOU'RE BOTH READY" : "AUTO · STARTING IN A MOMENT",
                  }
                : { title: `Pose ${pose + 1} of ${poses}: ${prompt?.prompt.toLowerCase()}`, sub: `${partnerName.toUpperCase()} STARTS THE COUNT` };

  // Keyed: when the role is read after the first render the halves swap places, and the
  // camera's <video> must move with them (a re-created one would have no stream).
  const half = (mine: boolean) => (
    <div
      key={mine ? "me" : "them"}
      className={`relative flex min-h-[200px] flex-1 flex-col overflow-hidden rounded-sm border-2 bg-ink/40 sm:h-full ${counting ? "border-curtain-red" : "border-step-sage/70"}`}
    >
      {mine ? (
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          aria-hidden
          className={`absolute inset-0 size-full -scale-x-100 object-cover transition-opacity duration-500 ${ready ? "opacity-100" : "opacity-0"}`}
          style={{ filter: css }}
        />
      ) : (
        <RemoteVideo stream={partnerHere && video === "connected" ? remoteStream : null} filterCss={css} />
      )}
      <div className="relative z-10 flex items-center justify-between gap-2 p-2.5">
        <span className="rounded-full bg-ink/75 px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.1em] text-cream">
          {mine ? `${myName} · you`.toUpperCase() : partnerName.toUpperCase()}
        </span>
        {!mine && <span className="rounded-full bg-ink/75 px-2 py-0.5 font-mono text-[10px] text-on-dark">{partnerHere ? strength(partner?.latency) : "AWAY"}</span>}
      </div>
      <div className="relative flex flex-1 items-center justify-center">
        {mine && camera.status === "error" && camera.error ? (
          <div className="w-full p-3">
            <CameraError kind={camera.error} onRetry={camera.retry} />
          </div>
        ) : (
          <AnimatePresence mode="popLayout" initial={false}>
            {counting && left !== null && (
              <motion.span
                key={`n${left}`}
                aria-hidden
                initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.35 }}
                animate={{ opacity: 0.65, scale: 1 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.7 }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                className="pointer-events-none font-display leading-none text-cream italic [text-shadow:0_2px_16px_rgb(0_0_0/0.45)]"
                style={{ fontSize: "clamp(72px,14vw,124px)" }}
              >
                {left}
              </motion.span>
            )}
          </AnimatePresence>
        )}
      </div>
      <p className="relative z-10 bg-ink/60 px-2.5 py-1.5 font-display text-[15px] text-cream italic backdrop-blur-sm">
        {mine ? cityOf(timeZone()) : partner ? cityOf(partner.state.timeZone) : "—"}
      </p>
    </div>
  );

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
        eyebrow="STEP 04 OF 05 · TOGETHER"
        title="Capture Your"
        accent="Memories, Together."
        intro={`${poses} poses, ${poses} flashes. Watch the countdown, hold still on one — the strip fills up on the right as you go.`}
        hint={
          <>
            same count, two
            <br />
            cities — smile!&nbsp;&nbsp;↘
          </>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_200px] lg:gap-6">
        <div ref={stageRef} className="min-w-0 scroll-mt-4">
          <BoothInterior
            showVideo={false}
            className="min-h-[540px] lg:h-[580px]"
            top={
              <StageTop
                left={done ? `DONE · ${poses} / ${poses}` : `${counting ? "REC" : host ? "HOST" : "GUEST"} · POSE ${Math.max(pose, 0) + 1} / ${poses}`}
                dot={counting ? "animate-pulse bg-curtain-red" : done ? "bg-step-sage" : "bg-curtain-red"}
                right={`${filter.label.toUpperCase()} · ${look.lookLabel.toUpperCase()} · ${look.grid.replace(/ /g, "")}`}
              />
            }
            bottom={
              <div className="flex flex-col gap-3 rounded-sm bg-ink/70 px-3 py-2.5 backdrop-blur-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-4" aria-live="polite">
                <div className="min-w-0">
                  <p className="font-display text-lg leading-tight text-cream italic md:text-[22px]">{status.title}</p>
                  {status.sub && <p className="mt-0.5 font-mono text-[10px] tracking-[0.14em] text-on-dark/75">{status.sub}</p>}
                </div>
                {host && settings.shutterMode === "manual" && !done && (
                  <button type="button" onClick={start} disabled={!canGo} className={`${primaryButton} ${primaryDisabled} min-h-11 shrink-0 px-5 text-sm tracking-[0.12em]`}>
                    {counting ? `${left ?? ""}…` : "TAKE PHOTO"}
                  </button>
                )}
              </div>
            }
          >
            <div className="flex h-full w-full flex-col items-stretch gap-3 sm:flex-row sm:items-center">
              {half(host)}
              <div className="flex shrink-0 flex-col items-center gap-1 self-center text-center">
                <span className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.1em] ${partnerHere && dataOpen ? "bg-step-sage text-ink" : "bg-on-dark/20 text-on-dark"}`}>
                  {partnerHere && dataOpen ? "IN SYNC" : "SYNCING…"}
                </span>
                <span className="hidden max-w-[80px] text-[11px] leading-4 text-on-dark/70 sm:block">same count on both screens</span>
              </div>
              {half(!host)}
            </div>
          </BoothInterior>
        </div>

        <aside className="flex flex-col items-center gap-4 rounded-md border-[1.5px] border-(--color-dashed) bg-cream px-4 py-[18px] shadow-[3px_3px_0_var(--color-ink)]">
          <div className="flex w-full items-baseline justify-between">
            <p className="font-mono text-xs font-bold tracking-[0.14em]">OUR STRIP</p>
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
              activeIndex={done ? -1 : pose}
              pair={names}
              pairShots={pairShots}
              className={!look.premium && settings.layout === "2x2" ? "w-[150px] lg:w-full" : "w-[110px] lg:w-[140px]"}
            />
          )}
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
        summary={done ? `All ${poses} poses · ${names.host} + ${names.guest}` : `Pose ${Math.max(pose, 0) + 1} of ${poses} · ${names.host} + ${names.guest}`}
        back={host ? { label: "↺  Retake a pose", onClick: () => setPicker(true), disabled: counting || filled === 0 } : undefined}
        next={{
          label: (
            <>
              SEE OUR STRIP <span aria-hidden className="text-lg">→</span>
            </>
          ),
          onClick: finish,
          disabled: !done,
        }}
        note={!host && !done ? <span>Only {partnerName} can retake a pose — tell them if you want one again.</span> : undefined}
      />
      <AnimatePresence>
        {picker && host && <RetakePicker poses={poses} retakes={retakes} filterCss={css} onClose={() => setPicker(false)} onPick={retake} />}
      </AnimatePresence>
    </StepSlide>
  );
}

/** A copy of a photo no wider than `maxWidth` (already mirrored, so drawn as is). */
function shrink(src: HTMLCanvasElement, maxWidth: number): HTMLCanvasElement {
  const scale = Math.min(1, maxWidth / src.width);
  if (scale === 1) return src;
  const c = document.createElement("canvas");
  c.width = Math.round(src.width * scale);
  c.height = Math.round(src.height * scale);
  c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
