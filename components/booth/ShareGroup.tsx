"use client";

import Link from "next/link";
import { useId, useState } from "react";
import type { WallStatus } from "@/lib/api/types";
import { Switch } from "./Controls";
import type { ShareView } from "./useShare";

const NAME_MAX = 20;

/**
 * Keep · Memory Wall opt-in (Figma 27:905, Group / Share): the switch (off by
 * default), the optional name and the review status. The share link and Copy link
 * were removed at the owner's request (12 Dec 2026); the link still exists behind
 * the scenes because the wall request hangs off it, and admins open it to review.
 */
export function ShareGroup({
  view,
  onRetry,
  onWall,
  needs,
}: {
  view: ShareView;
  onRetry: () => void;
  onWall: (on: boolean, name: string) => void;
  /** Together host: the guest has to say yes too (N5). */
  needs?: { name: string; yes: boolean };
}) {
  const ids = useId();
  const share = view.phase === "ready" ? view.share : null;
  const busy = view.phase !== "ready" || view.saving;
  const [name, setName] = useState("");

  // The saved name comes back with the share (after a refresh too).
  const savedName = share?.displayName ?? "";
  const [seen, setSeen] = useState(savedName);
  if (seen !== savedName) {
    setSeen(savedName);
    setName(savedName);
  }

  const status = share?.wallStatus ?? "off";

  return (
    <div className="flex flex-col gap-3">
      <p className="font-mono text-xs font-bold tracking-[0.14em]">MEMORY WALL</p>
      {view.phase === "failed" && (
        <p className="text-xs text-curtain-red">
          {view.message}{" "}
          <button type="button" onClick={onRetry} className="font-medium whitespace-nowrap text-ink underline underline-offset-2 hover:text-curtain-red">
            Try again
          </button>
        </p>
      )}

      {/* Toggle Row / Memory Wall */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p id={`${ids}-wall`} className="text-sm font-medium">
            Add to the Memory Wall
          </p>
          <p id={`${ids}-wall-note`} className="text-xs leading-[18px] text-muted" role="status" aria-live="polite">
            {needs && !needs.yes && !share?.onWall ? (
              <>Goes up only if you both say yes — {needs.name} switches it on in their Keep.</>
            ) : (
              <WallNote status={status} />
            )}
          </p>
        </div>
        <Switch
          checked={share?.onWall ?? false}
          onChange={(on) => onWall(on, name)}
          disabled={busy || (!!needs && !needs.yes && !share?.onWall)}
          aria-labelledby={`${ids}-wall`}
          aria-describedby={`${ids}-wall-note`}
        />
      </div>

      {/* Name on the wall (derived): typed before switching on; locked while it is on. */}
      <div className="flex flex-col gap-1">
        <label htmlFor={`${ids}-name`} className="flex justify-between font-mono text-[10px] tracking-[0.12em] text-muted">
          <span>YOUR NAME ON THE WALL · OPTIONAL</span>
          <span aria-hidden>
            {name.length}/{NAME_MAX}
          </span>
        </label>
        <input
          id={`${ids}-name`}
          value={name}
          onChange={(e) => setName(e.target.value.slice(0, NAME_MAX))}
          maxLength={NAME_MAX}
          disabled={!share || share.onWall || busy}
          placeholder="e.g. raka & ayu"
          autoComplete="nickname"
          aria-describedby={`${ids}-name-hint`}
          className="min-h-10 rounded-md border-[1.5px] border-line bg-cream px-3 text-sm placeholder:text-muted/70 focus-visible:border-ink focus-visible:outline-none disabled:bg-paper-deep/50 disabled:text-muted"
        />
        <p id={`${ids}-name-hint`} className="text-[11px] leading-4 text-muted">
          {share?.onWall
            ? "Switch the wall off to change your name."
            : "Shown under your strip instead of the caption. Leave it empty to stay anonymous."}
        </p>
      </div>
      {view.phase === "ready" && view.error && <p className="text-xs text-curtain-red">{view.error}</p>}
    </div>
  );
}

function WallNote({ status }: { status: WallStatus }) {
  switch (status) {
    case "off":
      return <>Off by default. Only you decide who sees your strip.</>;
    case "pending":
      return (
        <>
          <span aria-hidden className="mr-1.5 inline-block size-2 animate-pulse rounded-full bg-step-mustard" />
          Waiting for approval. Our team checks every strip before it goes up.
        </>
      );
    case "approved":
      return (
        <>
          <span aria-hidden className="mr-1.5 inline-block size-2 rounded-full bg-step-sage" />
          On the Memory Wall.{" "}
          <Link href="/community" className="font-medium text-ink underline underline-offset-2 hover:text-curtain-red">
            See the wall
          </Link>
        </>
      );
    case "rejected":
      return (
        <>
          <span aria-hidden className="mr-1.5 inline-block size-2 rounded-full bg-curtain-red" />
          Not approved for the wall this time. Your link still works.
        </>
      );
  }
}
