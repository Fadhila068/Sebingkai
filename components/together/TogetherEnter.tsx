"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FooterBar, GroupLabel, StepHeader, StepSlide } from "@/components/booth/BoothChrome";
import { BoothInterior } from "@/components/booth/BoothInterior";
import { CameraError } from "@/components/booth/CameraError";
import { FilterChips, GlowControl, IntensitySlider, Segmented, Toggle } from "@/components/booth/Controls";
import { PersonIcon, SmileIcon } from "@/components/booth/icons";
import { useFilterCss } from "@/components/booth/StripPreview";
import { useSessionGuard } from "@/components/booth/useSessionGuard";
import { useBoothLook } from "@/components/booth/useStripDesign";
import { api } from "@/lib/api";
import { COUNTDOWNS, filterOption } from "@/lib/booth/options";
import { saveLook } from "@/lib/booth/remote";
import { getBooth, updateSettings, useBooth } from "@/lib/booth/store";
import { classifyLight, LIGHT_COPY, lightBars } from "@/lib/camera/light";
import { cameraStream, useCamera } from "@/lib/camera/useCamera";
import { useLightCheck } from "@/lib/camera/useLightCheck";
import type { RoomEvent } from "@/lib/together/channel";
import type { MyState } from "@/lib/together/live";
import { clearTogether, getTogether, type TogetherLink } from "@/lib/together/link";
import { closeLive } from "@/lib/together/live";
import { cityOf, localTime, timeZone } from "@/lib/together/place";
import { RemoteVideo } from "./RemoteVideo";
import { useRoom } from "./useRoom";

/**
 * Together · Enter (Figma D6 73:5708 waiting, D7 73:4131 ready): both cameras side by side
 * (host left, guest right) with name, city + local time (N7) and status; the rail lists
 * both people's checks; the host picks the countdown and the look, the guest follows.
 * START TOGETHER unlocks once you're both green.
 *
 * Phase 7a: the partner's pane shows their status from the room line; their live video
 * and shooting together arrive in phase 7b (WebRTC).
 */
export function TogetherEnter() {
  const router = useRouter();
  useSessionGuard();
  const { settings } = useBooth();
  const [link, setLink] = useState<TogetherLink | null>(null);
  const [go, setGo] = useState(false);
  // Read the clock in the browser only.
  const [clock, setClock] = useState<Date | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const camera = useCamera(videoRef);
  const ready = camera.status === "ready";
  const luma = useLightCheck(videoRef, ready);
  const light = luma === null ? null : classifyLight(luma);
  const lightOk = !!light && LIGHT_COPY[light].ok;
  const { css, defs } = useFilterCss(settings.filter, settings.filterIntensity, settings.glow);
  const { frame } = useBoothLook(settings);
  const filter = filterOption(settings.filter);

  useEffect(() => {
    const l = getTogether();
    // Not in a room on this tab: the host goes back to the invite, a guest to /join.
    if (!l) {
      router.replace(getBooth().settings.booth === "together" ? "/booth/together/invite" : "/join");
      return;
    }
    const t = window.setTimeout(() => {
      setLink(l);
      setClock(new Date());
    }, 0);
    const tick = window.setInterval(() => setClock(new Date()), 30_000);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(tick);
    };
  }, [router]);

  const host = link?.role !== "guest";
  const me: MyState | null = useMemo(
    () =>
      link
        ? { role: link.role, name: link.name, stage: "enter", checks: { camera: ready, light: lightOk, face: ready }, timeZone: timeZone() }
        : null,
    [link, ready, lightOk],
  );

  const onEvent = useCallback(
    (e: RoomEvent) => {
      // The guest follows the host's picks.
      if (e.type === "settings" && !host) updateSettings({ countdown: e.countdown, filter: e.filter, filterIntensity: e.filterIntensity, glow: e.glow });
      // START TOGETHER: both screens move to Capture.
      if (e.type === "go") {
        setGo(true);
        router.push("/booth/capture");
      }
    },
    [host, router],
  );
  const { live, partner, send, remoteStream, video } = useRoom(link?.code ?? null, link?.role ?? null, me, onEvent);
  // Our camera goes to the partner as soon as it is on (phase 7b).
  useEffect(() => {
    if (ready) live?.setLocalStream(cameraStream());
  }, [ready, live]);
  const seeThem = !!remoteStream && video === "connected";
  const partnerHere = !!partner?.here;

  // Host: share the picks whenever they change or the guest (re)arrives.
  useEffect(() => {
    if (!host || !partnerHere) return;
    send({
      type: "settings",
      from: "host",
      countdown: settings.countdown,
      shutterSound: settings.shutterSound,
      filter: settings.filter,
      filterIntensity: settings.filterIntensity,
      glow: settings.glow,
    });
  }, [host, partnerHere, send, settings.countdown, settings.shutterSound, settings.filter, settings.filterIntensity, settings.glow]);

  const meReady = ready && lightOk;
  const partnerReady = partnerHere && !!partner?.state.checks.camera && !!partner?.state.checks.light;
  const bothReady = meReady && partnerReady;
  const partnerName = partner?.state.name || link?.partnerName || (host ? "your person" : "the host");
  const myName = link?.name ?? "You";
  const readyCount = [ready, lightOk, partnerHere && partner?.state.checks.camera, partnerHere && partner?.state.checks.light].filter(Boolean).length;

  function start() {
    if (!bothReady || !link) return;
    send({ type: "go", from: "host", startAt: Date.now() + 1500 });
    setGo(true);
    void saveLook(api, getBooth().settings, frame);
    router.push("/booth/capture");
  }

  function leave() {
    send({ type: "leave", from: link?.role ?? "guest" });
    clearTogether();
    closeLive();
    router.push(host ? "/booth/together/invite" : "/booth");
  }

  const myPane = (
    <CamPane
      key="me"
      name={`${myName} · you`}
      badge={host ? "HOST" : undefined}
      place={clock ? `${cityOf(timeZone())} · ${localTime(timeZone(), clock)}` : "—"}
      status={meReady ? "READY" : !ready ? "CAMERA OFF" : light ? LIGHT_COPY[light].status : "CHECKING…"}
      ok={meReady}
    >
      <video
        ref={videoRef}
        muted
        playsInline
        autoPlay
        aria-hidden
        className={`absolute inset-0 size-full -scale-x-100 object-cover transition-opacity duration-500 ${ready ? "opacity-100" : "opacity-0"}`}
        style={{ filter: css }}
      />
      {camera.status === "error" && camera.error ? (
        <div className="relative z-10 w-full">
          <CameraError kind={camera.error} onRetry={camera.retry} />
        </div>
      ) : (
        <div className="relative grid aspect-[3/4] w-[46%] max-w-[120px] place-items-center rounded-[50%] border-2 border-dashed border-step-mustard">
          {!ready && <SmileIcon className="size-8 text-cream" />}
        </div>
      )}
    </CamPane>
  );
  const theirPane = (
    <CamPane
      key="them"
      name={partnerName}
      badge={host ? undefined : "HOST"}
      latency={partnerHere ? partner?.latency : null}
      place={partner && clock ? `${cityOf(partner.state.timeZone)} · ${localTime(partner.state.timeZone, clock)}` : "—"}
      status={!partnerHere ? (partner ? "LEFT" : "NOT HERE YET") : partnerReady ? "READY" : "GETTING READY"}
      ok={partnerReady}
      warn={!!partner && !partnerHere}
    >
      <RemoteVideo stream={partnerHere ? remoteStream : null} filterCss={css} />
      <div className={`relative flex flex-col items-center gap-2 text-center ${seeThem && partnerHere ? "hidden" : ""}`}>
        <span className={`grid size-14 place-items-center rounded-full border-2 border-dashed ${partnerReady ? "border-step-sage" : "border-step-mustard"}`}>
          {partnerHere ? <SmileIcon className="size-7 text-cream" /> : <PersonIcon className="size-7 text-step-mustard" />}
        </span>
        <p className="max-w-[200px] font-display text-[15px] leading-5 text-cream italic">
          {!partnerHere
            ? partner
              ? `${partnerName} left the booth. They can open the link again.`
              : `Waiting for ${partnerName} to step in…`
            : partnerReady
              ? `${partnerName}'s camera is on and the light is good.`
              : `${partnerName} is warming up the camera…`}
        </p>
        {partnerHere && <p className="font-mono text-[9px] tracking-[0.12em] text-on-dark/55">{video === "failed" ? "VIDEO COULDN'T CONNECT · RETRYING" : "CONNECTING VIDEO…"}</p>}
      </div>
    </CamPane>
  );

  return (
    <StepSlide step={3}>
      {defs}
      <StepHeader
        eyebrow="STEP 03 OF 05 · TOGETHER"
        title="Enter The"
        accent="Booth, Together."
        intro="Pull the curtain, take a seat, and let your camera warm up. We'll check the light and your frame before the countdown starts."
        hint={
          bothReady ? (
            <>
              you&apos;re both green —
              <br />
              hit start together&nbsp;&nbsp;↘
            </>
          ) : (
            <>
              start unlocks once
              <br />
              you&apos;re both green&nbsp;&nbsp;↘
            </>
          )
        }
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_200px] lg:gap-6">
        <div className="flex min-w-0 flex-col gap-5">
          <BoothInterior
            showVideo={false}
            className="min-h-[520px] lg:h-[580px]"
            top={
              <div className="flex items-center justify-between font-mono text-[11px] tracking-[0.12em] text-on-dark">
                <span className="flex items-center gap-2 font-bold">
                  <span aria-hidden className={`size-2 rounded-full ${ready ? "bg-step-sage" : "bg-silver-deep"}`} />
                  {ready ? "CAMERA ON" : "CAMERA OFF"}
                </span>
                <span className="text-on-dark/70">{camera.resolution ? `FRONT CAMERA · ${camera.resolution}` : "FRONT CAMERA"}</span>
              </div>
            }
            bottom={
              light && (
                <div className="flex items-center justify-center gap-3 font-mono text-[10px] tracking-[0.16em] text-on-dark" aria-live="polite">
                  LIGHT
                  <span className="flex items-end gap-0.5" aria-hidden>
                    {[1, 2, 3, 4, 5].map((b) => (
                      <span key={b} className={`w-1.5 rounded-[1px] ${b <= lightBars(luma!) ? "bg-step-mustard" : "bg-on-dark/25"}`} style={{ height: 6 + b * 2 }} />
                    ))}
                  </span>
                  <span className="font-sans text-xs font-medium tracking-normal">{LIGHT_COPY[light].label}</span>
                </div>
              )
            }
          >
            <div className="flex h-full w-full flex-col items-stretch gap-3 sm:flex-row sm:items-center">
              {host ? myPane : theirPane}
              <span aria-hidden className="grid size-9 shrink-0 place-items-center self-center rounded-full border-2 border-on-dark/60 text-curtain-red">
                ♥
              </span>
              {host ? theirPane : myPane}
            </div>
          </BoothInterior>

          {/* The look is one per strip: the host picks it (derived from Enter's look panel). */}
          <section
            aria-label="Filter and glow"
            className="grid gap-5 rounded-md border-[1.5px] border-(--color-dashed) bg-cream px-4 py-5 shadow-[3px_3px_0_var(--color-ink)] md:grid-cols-[minmax(0,1fr)_240px] md:gap-7 md:px-6"
          >
            {host ? (
              <>
                <div className="flex flex-col gap-3">
                  <GroupLabel label="FILTER · HOST" value={filter.label} />
                  <FilterChips value={settings.filter} onChange={(f) => updateSettings({ filter: f })} />
                  <IntensitySlider value={settings.filterIntensity} onChange={(filterIntensity) => updateSettings({ filterIntensity })} disabled={settings.filter === "original"} />
                </div>
                <div className="flex flex-col gap-3 border-t border-line pt-4 md:border-t-0 md:border-l md:pt-0 md:pl-6">
                  <GroupLabel label="EFFECT" value={settings.glow > 0 ? `glow ${settings.glow}%` : "off"} />
                  <GlowControl value={settings.glow} onChange={(glow) => updateSettings({ glow })} />
                </div>
              </>
            ) : (
              <p className="text-sm text-muted md:col-span-2">
                <span className="font-mono text-xs font-bold tracking-[0.14em] text-ink">THE LOOK · PICKED BY {partnerName.toUpperCase()}</span>
                <br />
                {filter.label}
                {settings.filter !== "original" ? ` · ${settings.filterIntensity}%` : ""}
                {settings.glow > 0 ? ` · Glow ${settings.glow}%` : ""} — your camera shows it live.
              </p>
            )}
          </section>
        </div>

        {/* Prep rail, both of you (73:4256) */}
        <aside className="flex flex-col gap-4 rounded-md border-[1.5px] border-(--color-dashed) bg-cream px-4 py-[18px] shadow-[3px_3px_0_var(--color-ink)]">
          <div>
            <p className="font-mono text-xs font-bold tracking-[0.14em]">BOTH OF YOU</p>
            <p className="font-display text-[15px] text-muted italic" aria-live="polite">
              {readyCount} of 4 ready{bothReady ? " · go!" : ""}
            </p>
          </div>
          {(host
            ? [
                { name: `${myName} · you`, checks: { camera: ready, light: lightOk }, here: true },
                { name: partnerName, checks: { camera: !!partner?.state.checks.camera, light: !!partner?.state.checks.light }, here: partnerHere },
              ]
            : [
                { name: partnerName, checks: { camera: !!partner?.state.checks.camera, light: !!partner?.state.checks.light }, here: partnerHere },
                { name: `${myName} · you`, checks: { camera: ready, light: lightOk }, here: true },
              ]
          ).map((p) => {
            const ok = p.here && p.checks.camera && p.checks.light;
            return (
              <div key={p.name} className="flex flex-col gap-1.5 rounded-md bg-paper-deep/60 p-2.5">
                <p className="flex items-center justify-between gap-2 text-[13px] font-medium">
                  <span className="truncate">{p.name}</span>
                  <span className={`rounded-xs px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-[0.1em] ${ok ? "bg-step-sage text-ink" : "bg-paper-deep text-muted"}`}>
                    {ok ? "READY" : p.here ? "WAIT" : "AWAY"}
                  </span>
                </p>
                {[
                  ["Camera on", p.here && p.checks.camera],
                  ["Light looks good", p.here && p.checks.light],
                  ["Face in the oval", null],
                ].map(([label, v]) => (
                  <p key={label as string} className="flex items-center gap-2 text-xs">
                    <span aria-hidden className={`grid size-3.5 place-items-center rounded-full text-[9px] ${v ? "bg-step-sage text-cream" : v === null ? "border border-line" : "bg-paper text-muted"}`}>
                      {v ? "✓" : ""}
                    </span>
                    {label as string}
                    {v === null && <span className="ml-auto font-mono text-[9px] text-muted">GUIDE</span>}
                  </p>
                ))}
              </div>
            );
          })}
          <hr className="border-line" />
          <div className="flex flex-col gap-2.5">
            <p className="font-mono text-xs font-bold tracking-[0.14em]">COUNTDOWN · HOST</p>
            {host ? (
              <Segmented label="Countdown" value={settings.countdown} onChange={(countdown) => updateSettings({ countdown })} options={COUNTDOWNS.map((c) => ({ value: c, label: `${c}s` }))} />
            ) : (
              <p className="text-sm">
                {settings.countdown} seconds <span className="text-xs text-muted">· {partnerName} picks</span>
              </p>
            )}
          </div>
          <hr className="border-line" />
          <Toggle label="Shutter sound" checked={settings.shutterSound} onChange={(shutterSound) => updateSettings({ shutterSound })} />
        </aside>
      </div>
      <FooterBar
        step={3}
        summaryLabel="YOUR SESSION"
        summary={`${host ? myName : partnerName} + ${host ? partnerName : myName} · ${settings.countdown}-second countdown`}
        back={{ label: host ? "←  Back" : "Leave the booth", onClick: leave }}
        next={
          host
            ? {
                label: bothReady ? (
                  <>
                    START TOGETHER <span aria-hidden className="text-lg">→</span>
                  </>
                ) : (
                  `WAITING FOR ${partnerName.toUpperCase()}…`
                ),
                onClick: start,
                disabled: !bothReady || go,
              }
            : { label: bothReady ? `WAITING FOR ${partnerName.toUpperCase()} TO START…` : "GETTING READY…", onClick: () => undefined, disabled: true }
        }
        note={go && <span role="status">Opening the booth for both of you…</span>}
      />
    </StepSlide>
  );
}

function CamPane({
  name,
  badge,
  latency,
  place,
  status,
  ok,
  warn,
  children,
}: {
  name: string;
  badge?: string;
  latency?: number | null;
  place: string;
  status: string;
  ok: boolean;
  warn?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`relative flex min-h-[220px] flex-1 flex-col overflow-hidden rounded-sm border-2 bg-ink/40 sm:h-full ${ok ? "border-step-sage" : warn ? "border-curtain-red" : "border-step-mustard/70"}`}
    >
      <div className="relative z-10 flex items-center justify-between gap-2 p-2.5">
        <span className="flex items-center gap-1.5 rounded-full bg-ink/75 px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.1em] text-cream">
          <span aria-hidden className={`size-1.5 rounded-full ${ok ? "bg-step-sage" : "bg-step-mustard"}`} />
          {name.toUpperCase()}
        </span>
        {badge && <span className="rounded-xs bg-curtain-red px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-[0.1em] text-cream">{badge}</span>}
        {latency != null && <span className="rounded-full bg-ink/75 px-2 py-0.5 font-mono text-[10px] text-on-dark">{latency} ms</span>}
      </div>
      <div className="relative flex flex-1 items-center justify-center p-3">{children}</div>
      <div className="relative z-10 flex items-center justify-between gap-2 bg-ink/60 px-2.5 py-1.5 backdrop-blur-sm">
        <span className="truncate font-display text-[15px] text-cream italic">{place}</span>
        <span className={`font-mono text-[10px] font-bold tracking-[0.1em] ${ok ? "text-step-sage" : warn ? "text-curtain-red" : "text-step-mustard"}`}>{status}</span>
      </div>
    </div>
  );
}
