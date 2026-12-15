"use client";

import { motion } from "motion/react";
import { PersonIcon, SmileIcon } from "@/components/booth/icons";

/**
 * The lobby stage (Figma 73:6194 host view, 73:6307 guest view): two seats with a heart
 * between them. The host's seat is taken; the other is saved until the guest joins.
 */
export function Lobby({
  view,
  hostName,
  guestName,
  hostHere,
  guestHere,
  code,
  footnote,
}: {
  view: "host" | "guest";
  hostName: string;
  /** The guest's name once known (invited or joined). */
  guestName?: string;
  hostHere: boolean;
  guestHere: boolean;
  code?: string;
  footnote?: string;
}) {
  const seatLabel = guestHere ? "FULL · YOU'RE BOTH IN" : view === "guest" ? "1 SEAT LEFT · IT'S YOURS" : "1 SEAT LEFT";
  return (
    <section
      aria-label={`${hostName}'s lobby`}
      className="flex min-h-[420px] flex-col justify-between gap-6 rounded-md bg-ink p-5 text-on-dark shadow-[5px_5px_0_var(--color-ink)] md:p-6 lg:min-h-[580px]"
    >
      <div className="flex items-center justify-between gap-3 font-mono text-[11px] tracking-[0.12em]">
        <span className="flex items-center gap-2 font-bold">
          <span aria-hidden className={`size-2 rounded-full ${hostHere ? "bg-step-sage" : "bg-silver-deep"}`} />
          {hostName.toUpperCase()}&apos;S LOBBY
        </span>
        <span className="text-on-dark/70" aria-live="polite">
          {code ? `ROOM ${code} · ` : ""}
          {seatLabel}
        </span>
      </div>

      <div className="flex items-center justify-center gap-3 sm:gap-6">
        <Seat
          taken
          here={hostHere}
          name={view === "host" ? `${hostName} · you` : hostName}
          status={hostHere ? "IN THE LOBBY" : "AWAY"}
          icon={<SmileIcon className="size-10 text-cream" />}
        />
        <motion.span
          aria-hidden
          className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-on-dark/60 text-lg text-curtain-red"
          animate={guestHere ? { scale: [1, 1.25, 1] } : { scale: 1 }}
          transition={{ duration: 0.6 }}
        >
          ♥
        </motion.span>
        {/* Keyed: the guest's seat re-enters (fade + rise) when they take it. */}
        {guestHere ? (
            <Seat
              key="in"
              taken
              here
              name={view === "guest" ? `${guestName ?? "You"} · you` : (guestName ?? "Your person")}
              status="IN THE LOBBY"
              icon={<SmileIcon className="size-10 text-cream" />}
            />
          ) : (
            <Seat
              key="saved"
              taken={false}
              here={false}
              name={view === "guest" ? "You" : (guestName ?? "Your person")}
              status={view === "guest" ? "SEAT SAVED" : "NOT JOINED YET"}
              note={view === "guest" ? "this spot\nis yours" : `this spot is\nsaved for ${guestName ?? "them"}`}
              icon={<PersonIcon className="size-9 text-step-mustard" />}
            />
          )}
      </div>

      <p className="text-center text-xs text-on-dark/60">{footnote}</p>
    </section>
  );
}

function Seat({
  taken,
  here,
  name,
  status,
  note,
  icon,
}: {
  taken: boolean;
  here: boolean;
  name: string;
  status: string;
  note?: string;
  icon: React.ReactNode;
}) {
  return (
    <motion.div
      className="flex w-[min(42%,220px)] flex-col items-center gap-3"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
    >
      <div
        className={`grid aspect-[3/4] w-full place-items-center rounded-sm ${
          taken ? "border-2 border-step-sage bg-on-dark/5" : "border-2 border-dashed border-step-mustard bg-transparent"
        }`}
      >
        <div className="flex flex-col items-center gap-2 text-center">
          {icon}
          {note && <p className="font-display text-[15px] leading-5 whitespace-pre-line text-step-mustard italic">{note}</p>}
        </div>
      </div>
      <p className="max-w-full truncate font-display text-lg italic">{name}</p>
      <span
        className={`rounded-xs px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.1em] ${
          taken ? (here ? "bg-step-sage text-ink" : "bg-silver-deep text-ink") : "border border-step-mustard text-step-mustard"
        }`}
      >
        {status}
      </span>
    </motion.div>
  );
}
