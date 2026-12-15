"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { FooterBar, StepHeader, StepSlide } from "@/components/booth/BoothChrome";
import { primaryButton } from "@/components/ui/Button";
import { api, ApiError, ERROR_CODES, errorMessage } from "@/lib/api";
import type { RoomInfo } from "@/lib/api/types";
import { filterOption, frameColorOption } from "@/lib/booth/options";
import { TOGETHER_NAME_MAX } from "@/lib/booth/session";
import { getBooth, updateSettings } from "@/lib/booth/store";
import { getTogether, setTogether } from "@/lib/together/link";
import { Lobby } from "./Lobby";

type View = { phase: "loading" } | { phase: "ready"; room: RoomInfo } | { phase: "gone"; message: string };

const ago = (iso?: string) => {
  if (!iso) return "";
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 1 ? "JUST NOW" : m < 60 ? `${m} MIN AGO` : `${Math.floor(m / 60)} H AGO`;
};

/**
 * Together · Join, the guest's screen (Figma D5 73:6060): the host's lobby with a seat
 * saved, the host's note, "Join as" (≤ 20, no email — K15), JOIN … IN THE BOOTH.
 * Joining copies the host's picks into this tab and opens Enter.
 */
export function JoinView({ code }: { code: string }) {
  const router = useRouter();
  const [view, setView] = useState<View>({ phase: "loading" });
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    // This tab already took the seat (refresh): straight back in.
    const mine = getTogether();
    if (mine?.role === "guest" && mine.code === code.toUpperCase()) {
      router.replace("/booth/enter");
      return;
    }
    api.getRoom(code).then(
      ({ room }) => {
        if (!live) return;
        if (room.status === "expired") setView({ phase: "gone", message: "This room has closed. Rooms stay open for 30 minutes — ask for a new link." });
        else if (room.status === "full") setView({ phase: "gone", message: `Someone already took the seat next to ${room.hostName}. The booth fits two.` });
        else {
          setView({ phase: "ready", room });
          setName(room.partnerName ?? "");
        }
      },
      (e) => live && setView({ phase: "gone", message: errorMessage(e) }),
    );
    return () => {
      live = false;
    };
  }, [code, router]);

  async function join(e?: FormEvent) {
    e?.preventDefault();
    if (view.phase !== "ready" || busy) return;
    if (!name.trim()) {
      setError("Add your name — it goes under your half of every photo.");
      nameRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { guestToken, room } = await api.joinRoom(code, name.trim());
      setTogether({ role: "guest", code: room.code, name: name.trim(), partnerName: room.hostName, guestToken });
      // The guest shoots with the host's picks.
      const s = room.settings;
      updateSettings({
        booth: "together",
        together: { ...getBooth().settings.together, tier: room.tier, hostName: room.hostName, partnerName: name.trim(), message: room.message ?? "" },
        filter: s.filter,
        filterIntensity: s.filterIntensity,
        glow: s.glow ?? 0,
        layout: (s.layout as "1x4" | "2x2" | "1x3") ?? "1x4",
        frameColor: s.frameColor ?? getBooth().settings.frameColor,
        frameId: s.frameId ?? null,
        caption: s.caption ?? "",
        countdown: s.countdown,
        shutterSound: s.shutterSound,
      });
      router.push("/booth/enter");
    } catch (err) {
      if (err instanceof ApiError && (err.code === ERROR_CODES.roomFull || err.code === ERROR_CODES.roomExpired))
        setView({ phase: "gone", message: err.message });
      else setError(errorMessage(err));
      setBusy(false);
    }
  }

  const room = view.phase === "ready" ? view.room : null;
  const host = room?.hostName ?? "Your friend";
  const lookName = room ? (room.tier === "premium" ? (room.frameName ?? "Premium") : frameColorOption(room.settings.frameColor ?? "curtain-red").label) : "";
  const filter = room ? filterOption(room.settings.filter).label : "";

  if (view.phase === "gone") {
    return (
      <StepSlide step={3}>
        <section className="mx-auto flex max-w-[560px] flex-col items-center gap-4 py-16 text-center">
          <p className="font-mono text-xs font-bold tracking-[0.14em] text-curtain-red">YOU&apos;RE INVITED · TOGETHER BOOTH</p>
          <h1 className="font-display text-[clamp(34px,4vw,52px)] leading-[1.05]">
            This seat is <em className="text-curtain-red">gone.</em>
          </h1>
          <p className="text-base leading-[26px] text-muted">{view.message}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-3">
            <Link href="/join" className="rounded-md border-2 border-ink bg-cream px-6 py-3.5 text-[15px] font-medium hover:bg-paper">
              Type another code
            </Link>
            <Link href="/booth" className={`${primaryButton} px-6 py-3.5 text-sm tracking-[0.12em]`}>
              OPEN MY OWN BOOTH →
            </Link>
          </div>
        </section>
      </StepSlide>
    );
  }

  return (
    <StepSlide step={3}>
      <StepHeader
        eyebrow="YOU'RE INVITED · TOGETHER BOOTH"
        title={`${host} Wants a`}
        accent="Strip With You."
        intro="Pull the curtain, take a seat, and let your camera warm up. We'll check the light and your frame before the countdown starts."
        hint={
          <>
            no sign-up,
            <br />
            just say cheese&nbsp;&nbsp;↓
          </>
        }
      />
      <div className="mt-6 grid gap-5 lg:mt-[38px] lg:grid-cols-[680fr_592fr] lg:gap-6">
        <Lobby
          view="guest"
          hostName={host}
          hostHere={!!room}
          guestHere={false}
          footnote={room ? `Booth Together · ${lookName} · ${filter} — picked by ${host}` : "Opening the lobby…"}
        />
        <form
          onSubmit={join}
          aria-label="Join"
          className="flex flex-col gap-4 rounded-md border-[1.5px] border-(--color-dashed) bg-cream px-5 py-6 shadow-[3px_3px_0_var(--color-ink)] md:px-7"
        >
          <p className="flex items-center gap-2 self-start rounded-full bg-step-sage/20 px-3 py-1 text-xs">
            <span aria-hidden className="size-1.5 rounded-full bg-step-sage" />
            Opened from {host}&apos;s link · room {code.toUpperCase()}
          </p>
          {room?.message && (
            <figure className="flex gap-3 rounded-md bg-paper-deep/60 p-3.5">
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-step-sage font-display text-[17px] text-cream">
                {host.charAt(0).toUpperCase()}
              </span>
              <div>
                <blockquote className="font-display text-lg leading-6 italic">“{room.message}”</blockquote>
                <figcaption className="mt-1 font-mono text-[10px] tracking-[0.1em] text-muted">
                  {host.toUpperCase()} · SENT {ago(room.messageAt)}
                </figcaption>
              </div>
            </figure>
          )}
          <label className="flex flex-col gap-1.5">
            <span className="flex items-baseline justify-between">
              <span className="font-mono text-xs font-bold tracking-[0.14em]">JOIN AS</span>
              <span className="font-display text-sm text-muted italic">shows under your photos</span>
            </span>
            <span className="flex h-[52px] items-center gap-2 rounded-md border-[1.5px] border-ink bg-cream px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink">
              <input
                ref={nameRef}
                value={name}
                maxLength={TOGETHER_NAME_MAX}
                autoComplete="given-name"
                placeholder="Your name"
                aria-invalid={!!error}
                onChange={(e) => setName(e.target.value.slice(0, TOGETHER_NAME_MAX))}
                className="min-w-0 flex-1 bg-transparent font-display text-[17px] italic outline-none placeholder:text-muted/60"
              />
              <span className="font-mono text-[11px] text-muted" aria-hidden>
                {name.length} / {TOGETHER_NAME_MAX}
              </span>
            </span>
          </label>
          <ul className="flex flex-col gap-2 text-[13px] leading-5 text-muted">
            <li className="flex gap-2">
              <span aria-hidden className="text-step-sage">✓</span>
              Your camera turns on in the next step. Nothing is recorded until the countdown.
            </li>
            <li className="flex gap-2">
              <span aria-hidden className="text-step-sage">✓</span>
              No email needed — you&apos;ll download your copy at the end.
            </li>
          </ul>
          {error && (
            <p role="alert" className="text-[13px] text-curtain-red">
              {error}
            </p>
          )}
          <button type="submit" disabled={!room || busy} className={`${primaryButton} min-h-[56px] font-mono text-[15px] tracking-[0.06em] disabled:opacity-60`}>
            {busy ? "JOINING…" : `JOIN ${host.toUpperCase()} IN THE BOOTH  →`}
          </button>
          <Link href="/booth" className="self-center text-[13px] underline underline-offset-2 hover:text-curtain-red">
            Not now — open my own booth instead
          </Link>
        </form>
      </div>
      <FooterBar
        step={3}
        summaryLabel="INVITED BY"
        summary={room ? `${host} · Together booth · ${filter}` : "…"}
        back={{ label: "Not now", href: "/booth" }}
        next={{
          label: (
            <>
              JOIN THE BOOTH <span aria-hidden className="text-lg">→</span>
            </>
          ),
          onClick: () => join(),
          disabled: !room || busy,
        }}
      />
    </StepSlide>
  );
}

/** /join: type the 4-character code from the host's invite (derived screen). */
export function JoinByCode() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function go(e: FormEvent) {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (c.length !== 4) {
      setError("Room codes have 4 characters, like 7KQ2.");
      return;
    }
    setBusy(true);
    try {
      await api.getRoom(c);
      router.push(`/t/${c}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <StepSlide step={3}>
      <StepHeader
        eyebrow="TOGETHER BOOTH · JOIN"
        title="Got a"
        accent="Room Code?"
        intro="Type the four characters from your invite and take the seat next to your person."
        hint={
          <>
            four characters,
            <br />
            one seat&nbsp;&nbsp;↓
          </>
        }
      />
      <form onSubmit={go} className="mx-auto mt-10 flex max-w-[420px] flex-col gap-4 rounded-md border-[1.5px] border-(--color-dashed) bg-cream p-6 shadow-[3px_3px_0_var(--color-ink)]">
        <label className="flex flex-col gap-2">
          <span className="font-mono text-xs font-bold tracking-[0.14em]">ROOM CODE</span>
          <input
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/[^a-z0-9]/gi, "").slice(0, 4).toUpperCase());
              setError(null);
            }}
            autoComplete="off"
            autoCapitalize="characters"
            inputMode="text"
            placeholder="7KQ2"
            aria-invalid={!!error}
            className="h-16 rounded-md border-[1.5px] border-ink bg-cream text-center font-mono text-[32px] tracking-[0.4em] outline-none placeholder:text-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          />
        </label>
        {error && (
          <p role="alert" className="text-[13px] text-curtain-red">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className={`${primaryButton} min-h-[56px] text-sm tracking-[0.12em]`}>
          {busy ? "LOOKING…" : "FIND THE ROOM →"}
        </button>
        <Link href="/booth" className="self-center text-[13px] underline underline-offset-2 hover:text-curtain-red">
          No code? Open your own booth
        </Link>
      </form>
    </StepSlide>
  );
}
