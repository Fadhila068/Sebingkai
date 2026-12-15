"use client";

import { AnimatePresence } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { primaryButton, primaryDisabled } from "@/components/ui/Button";
import { filterOption } from "@/lib/booth/options";
import { stripFileName } from "@/lib/booth/files";
import { getLink } from "@/lib/booth/link";
import { isComplete, isTogether } from "@/lib/booth/session";
import type { RoomEvent } from "@/lib/together/channel";
import { getTogether, type TogetherLink } from "@/lib/together/link";
import type { MyState } from "@/lib/together/live";
import { timeZone } from "@/lib/together/place";
import { useRoom } from "@/components/together/useRoom";
import { WallConsent } from "@/components/together/WallConsent";
import { endSession, retakePose, useBooth } from "@/lib/booth/store";
import { composeGif, composePdf, composeStrip, downloadBlob, type StripInput, toBlob } from "@/lib/compose/draw";
import { FooterBar, StageTop, StepHeader, StepSlide } from "./BoothChrome";
import { useToday } from "./Controls";
import { DownloadIcon } from "./icons";
import { EmailStatus } from "./EmailStatus";
import { RetakePicker } from "./RetakePicker";
import { ShareGroup } from "./ShareGroup";
import { useFilterCss } from "./StripPreview";
import { useSessionGuard } from "./useSessionGuard";
import { useShare } from "./useShare";
import { useStripDelivery } from "./useStripDelivery";
import { useBoothLook, useFullArt } from "./useStripDesign";

type Format = "png" | "gif" | "pdf";

/** Step 05 · Keep (Figma 27:905), with the share link + Memory Wall switch (phase 5). */
export function KeepView() {
  const router = useRouter();
  useSessionGuard();
  const { settings, shots, partners, retakes, version, restored } = useBooth();
  // Together (phase 7b, Figma D9a 73:4524 host / D9b 73:4738 guest): one strip for two.
  const together = isTogether(settings);
  const [tlink, setTlink] = useState<TogetherLink | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setTlink(getTogether()), 0);
    return () => window.clearTimeout(t);
  }, []);
  const guest = together && tlink?.role === "guest";
  const [guestYes, setGuestYes] = useState(false);
  const [hostYes, setHostYes] = useState(false);
  const me: MyState | null = useMemo(
    () => (tlink ? { role: tlink.role, name: tlink.name, stage: "keep", checks: { camera: true, light: true, face: true }, timeZone: timeZone() } : null),
    [tlink],
  );
  const onRoomEvent = useCallback(
    (e: RoomEvent) => {
      // The host retakes: both screens go back to Capture (N6).
      if (e.type === "retake" && e.from === "host") {
        retakePose(e.pose);
        router.push("/booth/capture");
      }
      if (e.type === "consent") (e.from === "guest" ? setGuestYes : setHostYes)(e.onWall);
    },
    [router],
  );
  const room = useRoom(together ? (tlink?.code ?? null) : null, tlink?.role ?? null, me, onRoomEvent);
  const partnerName = room.partner?.state.name || tlink?.partnerName || (guest ? "the host" : "your person");
  const names = tlink ? { host: guest ? partnerName : tlink.name, guest: guest ? tlink.name : partnerName } : { host: "You", guest: "Them" };
  const date = useToday();
  const look = useBoothLook(settings);
  const { poses } = look;
  // Frames with overlay art print with the full-resolution art (null while it loads).
  const g = useFullArt(look.design, look.frame);
  const complete = isComplete(shots, poses) && (!together || isComplete(partners, poses));
  // Premium is printed in HD: 1200×3600 (K6).
  const scale = look.premium ? 2 : 1;
  const filter = filterOption(settings.filter);
  const { css, defs } = useFilterCss(settings.filter, settings.filterIntensity, settings.glow);

  const [strip, setStrip] = useState<{ canvas: HTMLCanvasElement; url: string; version: number } | null>(null);
  const [gif, setGif] = useState<{ blob: Blob; url: string } | null>(null);
  const [format, setFormat] = useState<Format>("png");
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(false);
  const closePicker = useCallback(() => setPicker(false), []);
  const { delivery, retry, resend } = useStripDelivery(
    // Only the strip composed from the current photos (a retake bumps the version).
    // A Together guest has no session: only the host's strip is saved and emailed (K15).
    complete && !guest && strip?.version === version ? strip.canvas : null,
    version,
  );
  // The share link is made once the strip is saved on the backend.
  const saved = ["sending", "sent", "send-failed", "stale"].includes(delivery.phase);
  const { view: share, retry: retryShare, setWall } = useShare(saved);

  useEffect(() => {
    // Together: wait until we know which side we are, or the halves come out swapped.
    if (!complete || !date || !g || (together && !tlink)) return;
    let cancelled = false;
    let gifUrl: string | null = null;
    // Together: host on the left, guest on the right, whoever's screen this is.
    const mine = shots.slice(0, poses).map((s) => s!.canvas);
    const theirs = together ? partners.slice(0, poses).map((s) => s?.canvas) : [];
    const left = together && guest ? (theirs as HTMLCanvasElement[]) : mine;
    const input: StripInput = {
      shots: left,
      pair: together ? { right: guest ? mine : theirs, names } : undefined,
      design: g,
      filter: settings.filter,
      filterIntensity: settings.filterIntensity,
      glow: settings.glow,
      caption: settings.caption,
      date,
    };
    composeStrip(input, scale).then((canvas) => {
      if (!cancelled) setStrip({ canvas, url: canvas.toDataURL("image/png"), version });
    });
    const myClips = shots.slice(0, poses).map((s) => s?.clip);
    const theirClips = partners.slice(0, poses).map((s) => s?.clip);
    composeGif({ ...input, clips: guest ? theirClips : myClips, pairClips: together ? (guest ? myClips : theirClips) : undefined }).then((blob) => {
      if (cancelled) return;
      gifUrl = URL.createObjectURL(blob);
      setGif({ blob, url: gifUrl });
    });
    return () => {
      cancelled = true;
      if (gifUrl) URL.revokeObjectURL(gifUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- names is derived from tlink + partnerName
  }, [complete, date, shots, partners, poses, settings, version, g, scale, together, tlink, guest, names.host, names.guest]);

  async function download() {
    if (!strip) return;
    setBusy(true);
    try {
      // Named after the session number (owner request, 12 Dec 2026).
      const n = getLink()?.number;
      if (format === "png") downloadBlob(await toBlob(strip.canvas), stripFileName("strip", n));
      if (format === "gif" && gif) downloadBlob(gif.blob, stripFileName("live", n));
      if (format === "pdf") downloadBlob(await composePdf(strip.canvas, g!.inches), stripFileName("print", n));
    } finally {
      setBusy(false);
    }
  }

  function startOver() {
    // The next strip is a new session (and a new email); a Together room closes too.
    endSession();
    router.push("/booth");
  }

  // Together Memory Wall (N5): the host's request goes out only with the guest's yes.
  const shareOn = share.phase === "ready" && share.share.onWall;
  useEffect(() => {
    if (!together || guest || !shareOn || guestYes) return;
    // The guest changed their mind: take the request back.
    const t = window.setTimeout(() => setWall(false, ""), 0);
    return () => window.clearTimeout(t);
  }, [together, guest, shareOn, guestYes, setWall]);
  const hostWall = useCallback(
    (on: boolean, name: string) => {
      room.send({ type: "consent", from: "host", onWall: on });
      void setWall(on, name);
    },
    [room, setWall],
  );

  const formats: { id: Format; title: string; sub: string }[] = [
    { id: "png", title: "Strip", sub: `PNG${look.premium ? " HD" : ""} · ${g?.inches.w ?? 2}×${g?.inches.h ?? 6} in` },
    { id: "gif", title: "Live strip", sub: "GIF · live" },
    { id: "pdf", title: "Print-ready", sub: `PDF · ${look.premium ? "600" : "300"} dpi` },
  ];
  const buttonLabel = { png: "DOWNLOAD STRIP", gif: "DOWNLOAD GIF", pdf: "DOWNLOAD PDF" }[format];

  return (
    <StepSlide step={5}>
      {defs}
      <StepHeader
        eyebrow={together ? "STEP 05 OF 05 · TOGETHER" : "STEP 05 OF 05"}
        title="Keep Your"
        accent={together ? "Memories, Together." : "Memories."}
        hint={
          together ? (
            <>
              two cities,
              <br />
              one strip!&nbsp;&nbsp;↙
            </>
          ) : (
            <>
              fresh from
              <br />
              the booth!&nbsp;&nbsp;↙
            </>
          )
        }
      />
      <div className="grid gap-5 lg:grid-cols-[760fr_512fr] lg:gap-6">
        {/* Result stage (27:1021) */}
        <section
          aria-label="Your strip"
          className="flex min-h-[460px] flex-col gap-4 rounded-md bg-ink p-4 shadow-[5px_5px_0_var(--color-ink)] md:p-5 lg:h-[580px]"
        >
          <StageTop
            left={complete ? "DEVELOPED" : "NOT DEVELOPED"}
            dot={complete ? "bg-step-sage" : "bg-silver-deep"}
            right={`${poses} SHOTS · ${g?.inches.w ?? 2}×${g?.inches.h ?? 6} IN · ${look.premium ? "600" : "300"} DPI`}
          />
          {complete ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-8 sm:flex-row sm:gap-12">
              <div className={`${!look.premium && settings.layout === "2x2" ? "w-[min(260px,62vw)]" : "w-[min(150px,40vw)]"} -rotate-3`}>
                {strip ? (
                  // eslint-disable-next-line @next/next/no-img-element -- local data URL from canvas
                  <img
                    src={strip.url}
                    alt={`Your ${poses}-pose strip, ${look.lookLabel}${settings.caption ? `: ${settings.caption}` : ""}`}
                    className="animate-develop w-full shadow-[0_14px_30px_rgb(0_0_0/0.5)]"
                  />
                ) : (
                  <div className="aspect-[1/3] w-full animate-pulse bg-on-dark/10" style={{ aspectRatio: g ? `${g.width}/${g.height}` : "1/3" }} />
                )}
              </div>
              {/* Live strip GIF: same frame as the strip, every photo moves (owner request, 7 Dec 2026). */}
              <figure className="flex flex-col items-center gap-3">
                <div className={`${!look.premium && settings.layout === "2x2" ? "w-[min(260px,62vw)]" : "w-[min(150px,40vw)]"} relative rotate-3`}>
                  {gif ? (
                    // eslint-disable-next-line @next/next/no-img-element -- local blob URL
                    <img src={gif.url} alt={`Your ${poses} poses as a live strip`} className="w-full shadow-[0_14px_30px_rgb(0_0_0/0.5)]" />
                  ) : (
                    <div className="w-full animate-pulse bg-on-dark/10" style={{ aspectRatio: g ? `${g.width}/${g.height}` : "1/3" }} />
                  )}
                  <span className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-ink/75 px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.12em] text-cream">
                    <span aria-hidden className="grid size-2.5 place-items-center rounded-full border border-cream">
                      <span className="size-1 rounded-full bg-cream" />
                    </span>
                    LIVE
                  </span>
                </div>
                <figcaption className="text-center font-display text-[15px] leading-5 text-step-mustard italic">
                  bonus: your strip,
                  <br />
                  but alive ↑
                </figcaption>
              </figure>
            </div>
          ) : !restored ? (
            <div className="flex flex-1 items-center justify-center" aria-busy="true">
              <div className="aspect-[1/3] w-[min(150px,40vw)] animate-pulse bg-on-dark/10" />
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center text-on-dark">
              <p className="font-display text-2xl italic md:text-[28px]">No strip in the dryer yet.</p>
              <p className="max-w-[340px] text-sm text-on-dark/70">
                We couldn&apos;t find the photos for this strip on this device. Step back into the booth to shoot again.
              </p>
              <Link href="/booth/enter" className={`${primaryButton} mt-2 px-6 py-3 text-sm tracking-[0.12em]`}>
                ENTER THE BOOTH →
              </Link>
            </div>
          )}
        </section>

        {/* Keep panel (27:1063) */}
        <section
          aria-label="Download"
          className="flex flex-col gap-5 rounded-md border-[1.5px] border-(--color-dashed) bg-cream px-5 py-6 shadow-[3px_3px_0_var(--color-ink)] md:px-7"
        >
          <div>
            <p className="font-mono text-[11px] tracking-[0.16em] text-muted">
              YOUR STRIP IS READY{together ? (guest ? " · GUEST" : " · HOST") : ""}
            </p>
            <h2 className="mt-1 font-display text-[32px] leading-tight italic md:text-[36px]">
              {together ? "Developed & dried, for two." : <>Developed &amp; dried.</>}
            </h2>
          </div>
          <ul className="flex flex-wrap gap-2 text-xs font-medium">
            <li className="rounded-full bg-paper-deep px-3 py-1.5">{look.premium ? "Premium booth · HD" : "Free booth"}</li>
            <li className="flex items-center gap-1.5 rounded-full bg-paper-deep px-3 py-1.5">
              <span aria-hidden className="size-2.5 rounded-full ring-1 ring-line" style={{ background: g?.fill }} />
              {look.lookLabel}
            </li>
            <li className="flex items-center gap-1.5 rounded-full bg-paper-deep px-3 py-1.5">
              <span aria-hidden className="size-2.5 rounded-full" style={{ background: filter.dot }} />
              {filter.label}
            </li>
            <li className="rounded-full bg-paper-deep px-3 py-1.5">{look.grid} strip</li>
          </ul>
          {complete && !guest && <EmailStatus email={settings.email} delivery={delivery} onRetry={retry} onResend={resend} />}
          {complete && guest && (
            // Keep guest (73:4738): no email on this side (K15).
            <div className="flex flex-col gap-1 rounded-md border-[1.5px] border-line bg-paper-deep/50 px-3.5 py-3">
              <p className="text-sm font-medium">No email on your side, {tlink?.name}</p>
              <p className="text-xs leading-[18px] text-muted">
                {partnerName}&apos;s copy went by email — yours lives right here. Download it before you close this tab.
              </p>
            </div>
          )}
          <div className="flex flex-col gap-3">
            <p className="font-mono text-xs font-bold tracking-[0.14em]">DOWNLOAD AS</p>
            <div role="radiogroup" aria-label="Download format" className="grid grid-cols-3 gap-2">
              {formats.map((f) => {
                const on = f.id === format;
                return (
                  <button
                    key={f.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setFormat(f.id)}
                    className={`flex flex-col items-start rounded-md border-[1.5px] px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                      on ? "border-ink bg-ink text-cream" : "border-line bg-paper-deep/50 hover:border-ink"
                    }`}
                  >
                    <span className="text-sm font-medium">{f.title}</span>
                    <span className={`font-mono text-[10px] ${on ? "text-cream/70" : "text-muted"}`}>{f.sub}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={download}
              disabled={!strip || busy || (format === "gif" && !gif)}
              className={`${primaryButton} ${primaryDisabled} min-h-[56px] w-full text-[15px] tracking-[0.12em]`}
            >
              <DownloadIcon className="size-5" />
              {busy ? "PREPARING…" : buttonLabel}
            </button>
          </div>
          {complete && (
            <>
              <hr className="border-line" />
              {guest ? (
                <WallConsent
                  yes={guestYes}
                  hostYes={hostYes}
                  hostName={partnerName}
                  onChange={(v) => {
                    setGuestYes(v);
                    room.send({ type: "consent", from: "guest", onWall: v });
                  }}
                />
              ) : (
                <ShareGroup
                  view={share}
                  onRetry={retryShare}
                  onWall={together ? hostWall : setWall}
                  needs={together ? { name: partnerName, yes: guestYes } : undefined}
                />
              )}
            </>
          )}
        </section>
      </div>
      <FooterBar
        step={5}
        summaryLabel={together ? "OUR STRIP" : "YOUR STRIP"}
        summary={together ? `${names.host} + ${names.guest} · ${look.lookLabel} · ${filter.label}` : `${poses} poses · ${look.lookLabel} · ${filter.label}`}
        // Only the host retakes in Together (N6).
        back={guest ? undefined : { label: "↺  Retake a pose", onClick: () => setPicker(true), disabled: !complete }}
        next={{
          label: (
            <>
              {guest ? "MAKE MY OWN STRIP" : "START A NEW STRIP"} <span aria-hidden className="text-lg">→</span>
            </>
          ),
          onClick: startOver,
        }}
      />
      <AnimatePresence>
        {picker && (
          <RetakePicker
            poses={poses}
            filterCss={css}
            onClose={closePicker}
            onPick={(i) => {
              if (together) room.send({ type: "retake", from: "host", pose: i });
              retakePose(i);
              router.push(together ? "/booth/capture" : "/booth/capture?from=keep");
            }}
            retakes={retakes}
          />
        )}
      </AnimatePresence>
    </StepSlide>
  );
}
