"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { COUNTDOWNS, SHUTTER_MODES } from "@/lib/booth/options";
import { updateSettings, useBooth } from "@/lib/booth/store";
import { classifyLight, LIGHT_COPY, lightBars } from "@/lib/camera/light";
import { useCamera } from "@/lib/camera/useCamera";
import { useLightCheck } from "@/lib/camera/useLightCheck";
import { FooterBar, StageTop, StepHeader, StepSlide } from "./BoothChrome";
import { BoothInterior } from "./BoothInterior";
import { CameraError } from "./CameraError";
import { Segmented, Toggle } from "./Controls";
import { CameraIcon, FaceScanIcon, PersonIcon, SunIcon } from "./icons";
import { useFilterCss } from "./StripPreview";
import { useSessionGuard } from "./useSessionGuard";
import { useBoothLook } from "./useStripDesign";

type Check = { title: string; status: string; tone: "ok" | "warn" | "wait" | "guide"; Icon: typeof CameraIcon };

const TONE = {
  ok: { dot: "bg-step-sage text-cream", status: "text-muted" },
  warn: { dot: "bg-step-mustard text-ink", status: "text-curtain-red" },
  wait: { dot: "bg-paper-deep text-muted", status: "text-muted" },
  guide: { dot: "bg-paper-deep text-ink", status: "text-muted" },
};

/** Step 03 · Enter Booth (Figma 21:378): live camera, light check, countdown and shutter sound. */
export function EnterView() {
  const router = useRouter();
  useSessionGuard();
  const { settings } = useBooth();
  const videoRef = useRef<HTMLVideoElement>(null);
  const camera = useCamera(videoRef);
  const ready = camera.status === "ready";
  const luma = useLightCheck(videoRef, ready);
  const light = luma === null ? null : classifyLight(luma);
  const { css, defs } = useFilterCss(settings.filter, settings.filterIntensity, settings.glow);
  const { poses } = useBoothLook(settings);

  const checks: Check[] = [
    {
      title: "Camera access",
      status: ready ? "READY" : camera.status === "error" ? "BLOCKED" : "WAITING…",
      tone: ready ? "ok" : camera.status === "error" ? "warn" : "wait",
      Icon: CameraIcon,
    },
    {
      title: "Light check",
      status: light ? LIGHT_COPY[light].status : "CHECKING…",
      tone: light ? (LIGHT_COPY[light].ok ? "ok" : "warn") : "wait",
      Icon: SunIcon,
    },
    // Face detection comes in phase 8 (T4); until then this is a guide only.
    { title: "Fit in the frame", status: "USE THE OVAL", tone: "guide", Icon: FaceScanIcon },
  ];
  const readyCount = checks.filter((c) => c.tone === "ok").length;

  return (
    <StepSlide step={3}>
      {defs}
      <StepHeader
        eyebrow="STEP 03 OF 05"
        title="Enter The"
        accent="Photobooth."
        hint={
          <>
            breathe, fix your hair,
            <br />
            then hit start&nbsp;&nbsp;↘
          </>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_200px] lg:gap-6">
        <BoothInterior
          videoRef={videoRef}
          videoFilter={css}
          showVideo={ready}
          className="aspect-[3/4] sm:aspect-[4/3] lg:aspect-auto lg:h-[580px]"
          top={<StageTop left={ready ? "CAMERA ON" : "CAMERA OFF"} dot={ready ? "bg-step-sage" : "bg-silver-deep"} right={camera.resolution ? `FRONT CAMERA · ${camera.resolution}` : "FRONT CAMERA"} />}
          bottom={
            light && (
              <div className="flex items-center justify-center gap-3 font-mono text-[10px] tracking-[0.16em] text-on-dark" aria-live="polite">
                LIGHT
                <span className="flex items-end gap-0.5" aria-hidden>
                  {[1, 2, 3, 4, 5].map((b) => (
                    <span
                      key={b}
                      className={`w-1.5 rounded-[1px] ${b <= lightBars(luma!) ? "bg-step-mustard" : "bg-on-dark/25"}`}
                      style={{ height: 6 + b * 2 }}
                    />
                  ))}
                </span>
                <span className="font-sans text-xs font-medium tracking-normal">{LIGHT_COPY[light].label}</span>
              </div>
            )
          }
        >
          {camera.status === "error" && camera.error ? (
            <CameraError kind={camera.error} onRetry={camera.retry} />
          ) : (
            <>
              <div className="grid aspect-[3/4] w-[34%] max-w-[156px] min-w-[110px] place-items-center rounded-[50%] border-2 border-dashed border-step-mustard">
                {!ready && <PersonIcon className="size-10 text-cream" />}
              </div>
              <p className="mt-4 font-display text-[15px] text-cream italic [text-shadow:0_1px_6px_rgb(0_0_0/0.6)]">
                {ready ? "Center your face inside the oval" : "Waking up the camera…"}
              </p>
            </>
          )}
        </BoothInterior>

        {/* Prep rail (23:859) */}
        <aside className="flex flex-col gap-4 rounded-md border-[1.5px] border-(--color-dashed) bg-cream px-4 py-[18px] shadow-[3px_3px_0_var(--color-ink)]">
          <div>
            <p className="font-mono text-xs font-bold tracking-[0.14em]">BEFORE THE FLASH</p>
            <p className="font-display text-[15px] text-muted italic">
              {readyCount} of 2 ready
            </p>
          </div>
          <ul className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-1">
            {checks.map(({ title, status, tone, Icon }) => (
              <li key={title} className="flex items-center gap-3 rounded-md bg-paper-deep/60 p-2.5">
                <span className={`grid size-8 shrink-0 place-items-center rounded-full ${TONE[tone].dot}`}>
                  <Icon className="size-4" />
                </span>
                <span className="flex flex-col">
                  <span className="text-[13px] font-medium">{title}</span>
                  <span className={`font-mono text-[10px] font-bold tracking-[0.12em] ${TONE[tone].status}`}>{status}</span>
                </span>
              </li>
            ))}
          </ul>
          <hr className="border-line" />
          <div className="flex flex-col gap-2.5">
            <p id="countdown-label" className="font-mono text-xs font-bold tracking-[0.14em]">
              COUNTDOWN
            </p>
            <Segmented
              label="Countdown"
              value={settings.countdown}
              onChange={(countdown) => updateSettings({ countdown })}
              options={COUNTDOWNS.map((c) => ({ value: c, label: `${c}s` }))}
            />
          </div>
          <div className="flex flex-col gap-2.5">
            <p className="font-mono text-xs font-bold tracking-[0.14em]">SHOOTING</p>
            <Segmented
              label="Shooting"
              value={settings.shutterMode}
              onChange={(shutterMode) => updateSettings({ shutterMode })}
              options={SHUTTER_MODES.map((m) => ({ value: m.id, label: m.label }))}
            />
            <p className="text-xs leading-[18px] text-muted">
              {settings.shutterMode === "manual"
                ? "You tap TAKE PHOTO before every pose."
                : "Poses run one after another, no taps needed."}
            </p>
          </div>
          <hr className="border-line" />
          <Toggle label="Shutter sound" checked={settings.shutterSound} onChange={(shutterSound) => updateSettings({ shutterSound })} />
        </aside>
      </div>
      <FooterBar
        step={3}
        summaryLabel="YOUR SESSION"
        summary={`${poses} poses · ${settings.countdown}-second countdown`}
        back={{ label: "←  Back", href: "/booth/customize" }}
        next={{
          label: (
            <>
              START SHOOTING <span aria-hidden className="text-lg">→</span>
            </>
          ),
          onClick: () => router.push("/booth/capture"),
          disabled: !ready,
        }}
      />
    </StepSlide>
  );
}
