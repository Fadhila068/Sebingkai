"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FooterBar, StepHeader, StepSlide } from "@/components/booth/BoothChrome";
import { useSessionGuard } from "@/components/booth/useSessionGuard";
import { useBoothLook } from "@/components/booth/useStripDesign";
import { secondaryButton } from "@/components/ui/Button";
import { api, errorMessage } from "@/lib/api";
import type { RoomCreated } from "@/lib/api/types";
import { getLink } from "@/lib/booth/link";
import { filterOption, frameColorOption } from "@/lib/booth/options";
import { getBooth, useBooth } from "@/lib/booth/store";
import { downloadBlob } from "@/lib/compose/draw";
import { setTogether } from "@/lib/together/link";
import { timeZone } from "@/lib/together/place";
import { Lobby } from "./Lobby";
import { pairNames } from "./TogetherFields";
import { useRoom } from "./useRoom";

/**
 * Together · Invite (Figma D4 73:5926): the host's lobby on the left; on the right the
 * link (copy + WhatsApp / Telegram / Email / More), the QR (+ Save QR) and the code for
 * /join. Opening the room = `POST /sessions/{id}/room` (idempotent). The page knows the
 * guest is in from the room line (presence), then the host steps into Enter.
 */
export function InviteView() {
  const router = useRouter();
  useSessionGuard();
  const { settings } = useBooth();
  const look = useBoothLook(settings);
  const names = pairNames(settings.together);
  const [room, setRoom] = useState<RoomCreated | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Read the clock in the browser only (the page is prerendered).
  const [now, setNow] = useState(0);
  const [attempt, setAttempt] = useState(0);

  // Open (or reopen) the room for this session.
  useEffect(() => {
    const link = getLink();
    if (!link) return;
    let live = true;
    const t = getBooth().settings.together;
    api
      .createRoom(link.id, link.token, { hostName: t.hostName.trim(), partnerName: t.partnerName.trim() || undefined, message: t.message.trim() || undefined })
      .then(
        (r) => {
          if (!live) return;
          setRoom(r);
          setError(null);
          setTogether({ role: "host", code: r.code, name: t.hostName.trim(), partnerName: t.partnerName.trim() || undefined });
        },
        (e) => live && setError(errorMessage(e)),
      );
    return () => {
      live = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (!room) return;
    let live = true;
    import("qrcode")
      .then((QR) => QR.toDataURL(room.joinUrl, { width: 480, margin: 1, errorCorrectionLevel: "M", color: { dark: "#2b211c", light: "#fff9ee" } }))
      .then((url) => live && setQr(url))
      .catch(() => live && setQr(null));
    const first = window.setTimeout(() => setNow(Date.now()), 0);
    const tick = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => {
      live = false;
      window.clearTimeout(first);
      window.clearInterval(tick);
    };
  }, [room]);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(t);
  }, [copied]);

  const me = useMemo(
    () => (room ? { role: "host" as const, name: names.host, stage: "lobby" as const, checks: { camera: false, light: false, face: false }, timeZone: timeZone() } : null),
    [room, names.host],
  );
  const { partner } = useRoom(room?.code ?? null, "host", me);
  const guestHere = !!partner?.here;
  const guestName = partner?.state.name || settings.together.partnerName.trim() || undefined;
  const expired = !!room && now > 0 && now >= Date.parse(room.expiresAt) && !guestHere;

  const shown = room?.joinUrl.replace(/^https?:\/\//, "");
  const invite = room ? `${names.host} wants a strip with you on photo/booth. Join here: ${room.joinUrl} (code ${room.code})` : "";
  const copy = useCallback(async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.joinUrl);
      setCopied(true);
    } catch {
      window.getSelection()?.selectAllChildren(document.getElementById("invite-link")!);
    }
  }, [room]);

  const filter = filterOption(settings.filter);
  const lookName = look.premium || look.frame ? look.lookLabel : frameColorOption(settings.frameColor).label;
  const footnote = `Together · ${lookName} · ${filter.label} · ${look.poses} poses — picked by ${names.host}`;
  const waitingFor = guestName ?? "them";

  return (
    <StepSlide step={2}>
      <StepHeader
        eyebrow="STEP 02 OF 05 · TOGETHER · INVITE"
        title="Invite Your"
        accent="Person."
        intro="Send the link (or let them scan the QR). When they open it they take the second seat, and you step into the booth together."
        hint={
          <>
            they don&apos;t need
            <br />
            an account&nbsp;&nbsp;↓
          </>
        }
      />
      <div className="mt-6 grid gap-5 lg:mt-[38px] lg:grid-cols-[680fr_592fr] lg:gap-6">
        <Lobby view="host" hostName={names.host} guestName={guestName} hostHere guestHere={guestHere} code={room?.code} footnote={footnote} />

        <section
          aria-label="Invite"
          className="flex flex-col gap-4 rounded-md border-[1.5px] border-(--color-dashed) bg-cream px-5 py-6 shadow-[3px_3px_0_var(--color-ink)] md:px-7"
        >
          <div>
            <p className="font-mono text-xs font-bold tracking-[0.14em]">SEND THIS TO YOUR PERSON</p>
            <h2 className="mt-1 font-display text-[26px] leading-tight italic md:text-[28px]">Share the link, or let them scan.</h2>
          </div>

          {error ? (
            <p role="alert" className="text-sm text-curtain-red">
              {error}{" "}
              <button type="button" onClick={() => setAttempt((a) => a + 1)} className="font-medium text-ink underline underline-offset-2">
                Try again
              </button>
            </p>
          ) : (
            <>
              <div className="flex flex-col gap-2">
                <p className="font-mono text-[11px] tracking-[0.12em] text-muted">01 · SHARE THE LINK</p>
                <div className="flex gap-2">
                  <p
                    id="invite-link"
                    className="flex min-h-12 min-w-0 flex-1 items-center truncate rounded-md border-[1.5px] border-ink bg-paper-deep/40 px-3.5 text-[15px]"
                  >
                    {shown ?? "Opening your room…"}
                  </p>
                  <button
                    type="button"
                    onClick={copy}
                    disabled={!room}
                    className="min-h-12 shrink-0 rounded-md bg-ink px-4 font-mono text-[13px] font-bold tracking-[0.08em] text-cream disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    {copied ? "COPIED ✓" : "COPY"}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <ShareLink href={`https://wa.me/?text=${encodeURIComponent(invite)}`} disabled={!room}>
                    WhatsApp
                  </ShareLink>
                  <ShareLink href={`https://t.me/share/url?url=${encodeURIComponent(room?.joinUrl ?? "")}&text=${encodeURIComponent(`${names.host} wants a strip with you`)}`} disabled={!room}>
                    Telegram
                  </ShareLink>
                  <ShareLink href={`mailto:?subject=${encodeURIComponent("A photo strip, together?")}&body=${encodeURIComponent(invite)}`} disabled={!room}>
                    Email
                  </ShareLink>
                  <MoreShare text={invite} url={room?.joinUrl} title="A photo strip, together?" />
                </div>
              </div>

              <div className="flex items-center gap-3 font-mono text-[11px] text-muted">
                <span className="h-px flex-1 bg-line" />
                OR
                <span className="h-px flex-1 bg-line" />
              </div>

              <div className="flex flex-col gap-4 rounded-md border-[1.5px] border-line bg-paper/60 p-4 sm:flex-row sm:items-center">
                <div className="grid size-[132px] shrink-0 place-items-center self-center rounded-xs border-[1.5px] border-ink bg-cream p-1.5">
                  {qr ? (
                    // eslint-disable-next-line @next/next/no-img-element -- generated data URL
                    <img src={qr} alt={`QR code for room ${room?.code}`} className="size-full" />
                  ) : (
                    <span className="size-full animate-pulse bg-paper-deep" aria-hidden />
                  )}
                </div>
                <div className="flex min-w-0 flex-col gap-1.5">
                  <p className="font-mono text-[11px] tracking-[0.12em] text-muted">02 · SCAN THE QR</p>
                  <p className="font-display text-[19px] leading-6 italic">Point their phone camera here.</p>
                  <p className="text-[13px] leading-5 text-muted">
                    Opens the booth right in their browser — no app, no account. Or type code{" "}
                    <b className="font-mono text-ink">{room?.code ?? "····"}</b> at {room ? new URL(room.joinUrl).host : "this site"}/join.
                  </p>
                  <button
                    type="button"
                    disabled={!qr}
                    onClick={async () => qr && downloadBlob(await (await fetch(qr)).blob(), `photobooth-room-${room?.code}.png`)}
                    className={`${secondaryButton} mt-1 min-h-10 self-start px-4 py-2 text-[13px]`}
                  >
                    Save QR
                  </button>
                </div>
              </div>

              <p className="flex items-center justify-between gap-3 rounded-md bg-paper-deep/60 px-3.5 py-2.5 text-sm" role="status" aria-live="polite">
                <span className="flex items-center gap-2.5">
                  <span aria-hidden className={`size-2 rounded-full ${guestHere ? "bg-step-sage" : expired ? "bg-curtain-red" : "animate-pulse bg-step-mustard"}`} />
                  {guestHere
                    ? `${guestName ?? "Your person"} is in the lobby. Step in together!`
                    : expired
                      ? "This room closed after 30 minutes."
                      : `Waiting for ${waitingFor} to open the link…`}
                </span>
                {expired ? (
                  <button type="button" onClick={() => setAttempt((a) => a + 1)} className="font-medium whitespace-nowrap underline underline-offset-2">
                    Open a new room
                  </button>
                ) : (
                  <span className="font-mono text-[10px] tracking-[0.1em] whitespace-nowrap text-muted">ROOM STAYS OPEN</span>
                )}
              </p>
            </>
          )}
        </section>
      </div>
      <FooterBar
        step={2}
        summaryLabel="YOUR ROOM"
        summary={`${look.premium ? "Premium" : "Free"} · Together · ${lookName}`}
        back={{ label: "←  Back", href: "/booth/customize" }}
        next={{
          label: guestHere ? (
            <>
              ENTER TOGETHER <span aria-hidden className="text-lg">→</span>
            </>
          ) : (
            `WAITING FOR ${waitingFor.toUpperCase()} TO JOIN…`
          ),
          onClick: () => router.push("/booth/enter"),
          disabled: !guestHere,
        }}
      />
    </StepSlide>
  );
}

function ShareLink({ href, disabled, children }: { href: string; disabled: boolean; children: React.ReactNode }) {
  return (
    <a
      href={disabled ? undefined : href}
      target="_blank"
      rel="noreferrer"
      aria-disabled={disabled}
      className="rounded-full border-[1.5px] border-line bg-cream px-3.5 py-1.5 text-[13px] font-medium hover:border-ink aria-disabled:pointer-events-none aria-disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      {children}
    </a>
  );
}

/** "More": the phone's own share sheet, where the browser has one. */
function MoreShare({ text, url, title }: { text: string; url?: string; title: string }) {
  const [can, setCan] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setCan(typeof navigator.share === "function"), 0);
    return () => window.clearTimeout(t);
  }, []);
  if (!can) return null;
  return (
    <button
      type="button"
      disabled={!url}
      onClick={() => navigator.share({ title, text, url }).catch(() => undefined)}
      className="rounded-full border-[1.5px] border-line bg-cream px-3.5 py-1.5 text-[13px] font-medium hover:border-ink disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      More
    </button>
  );
}
