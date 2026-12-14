"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { primaryButton, secondaryButton } from "@/components/ui/Button";
import { Eyebrow } from "@/components/ui/Button";
import { DownloadIcon } from "@/components/booth/icons";
import { api, ApiError, ERROR_CODES, errorMessage } from "@/lib/api";
import type { SharedStrip } from "@/lib/api/types";
import { downloadBlob } from "@/lib/compose/draw";

type View =
  | { phase: "loading" }
  | { phase: "ready"; share: SharedStrip }
  | { phase: "gone"; expired: boolean }
  | { phase: "error"; message: string };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/**
 * Public page of a shared strip (derived from Keep 27:905: dark result stage on the
 * left, cream panel on the right). Anyone with the link sees the strip, can save
 * it, and is invited to make their own.
 */
export function SharedStripView({ slug }: { slug: string | null }) {
  const searchParams = useSearchParams();
  const shareToken = searchParams.get("t") ?? undefined;
  const [view, setView] = useState<View>({ phase: "loading" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!slug) return;
    let stopped = false;
    api.getShare(slug, shareToken).then(
      ({ share }) => !stopped && setView({ phase: "ready", share }),
      (e: unknown) => {
        if (stopped) return;
        if (e instanceof ApiError && (e.status === 404 || e.status === 410))
          setView({ phase: "gone", expired: e.code === ERROR_CODES.shareExpired || e.status === 410 });
        else setView({ phase: "error", message: errorMessage(e) });
      },
    );
    return () => {
      stopped = true;
    };
  }, [slug, shareToken]);

  async function save(share: SharedStrip) {
    setBusy(true);
    try {
      downloadBlob(await (await fetch(share.imageUrl)).blob(), `photobooth-strip-${share.slug}.png`);
    } finally {
      setBusy(false);
    }
  }

  const share = view.phase === "ready" ? view.share : null;

  if (view.phase === "gone" || view.phase === "error") {
    return (
      <section className="mx-auto flex max-w-[560px] flex-col items-center gap-4 py-16 text-center">
        <Eyebrow>SHARED STRIP</Eyebrow>
        <h1 className="font-display text-[clamp(34px,4vw,52px)] leading-[1.05] tracking-[-0.02em]">
          {view.phase === "error" ? (
            <>
              Couldn&apos;t <em className="text-curtain-red">develop</em> this one.
            </>
          ) : view.expired ? (
            <>
              This strip has <em className="text-curtain-red">faded.</em>
            </>
          ) : (
            <>
              No strip <em className="text-curtain-red">here.</em>
            </>
          )}
        </h1>
        <p className="text-base leading-[26px] text-muted">
          {view.phase === "error"
            ? view.message
            : view.expired
              ? "Strips are deleted 30 days after they are made, and their links stop working with them."
              : "This link doesn't lead to a strip. It may be mistyped, or its owner never shared it."}
        </p>
        <Link href="/booth" className={`${primaryButton} mt-2 px-7 py-4 text-sm tracking-[0.12em]`}>
          MAKE MY OWN STRIP <span aria-hidden>→</span>
        </Link>
      </section>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[760fr_512fr] lg:gap-6">
      <section
        aria-label="The shared strip"
        className="flex min-h-[460px] items-center justify-center rounded-md bg-ink p-6 shadow-[5px_5px_0_var(--color-ink)] lg:h-[620px]"
      >
        {share ? (
          // eslint-disable-next-line @next/next/no-img-element -- storage / blob URL at its own aspect
          <img
            src={share.imageUrl}
            alt={share.caption ? `Photo strip: ${share.caption}` : "Photo strip"}
            className="animate-develop max-h-[min(560px,70vh)] w-auto max-w-full -rotate-2 shadow-[0_14px_30px_rgb(0_0_0/0.5)]"
          />
        ) : (
          <div className="aspect-[1/3] h-[min(560px,60vh)] animate-pulse bg-on-dark/10" aria-busy="true" />
        )}
      </section>

      <section className="flex flex-col gap-5 rounded-md border-[1.5px] border-(--color-dashed) bg-cream px-5 py-6 shadow-[3px_3px_0_var(--color-ink)] md:px-7 lg:justify-center">
        <Eyebrow>SHARED STRIP</Eyebrow>
        <h1 className="font-display text-[clamp(34px,3.4vw,46px)] leading-[1.05] tracking-[-0.02em]">
          Fresh from <em className="text-curtain-red">the booth.</em>
        </h1>
        {share?.caption && <p className="font-display text-2xl leading-tight italic">“{share.caption}”</p>}
        <p className="font-mono text-[11px] tracking-[0.12em] text-muted">
          {share ? `DEVELOPED ${day(share.createdAt).toUpperCase()}` : "DEVELOPING…"}
        </p>
        <div className="flex flex-col gap-3">
          <button
            type="button"
            disabled={!share || busy}
            onClick={() => share && save(share)}
            className={`${primaryButton} min-h-[56px] w-full text-[15px] tracking-[0.12em] disabled:cursor-wait disabled:opacity-60`}
          >
            <DownloadIcon className="size-5" />
            {busy ? "PREPARING…" : "SAVE THIS STRIP"}
          </button>
          <Link href="/booth" className={`${secondaryButton} w-full tracking-[0.06em]`}>
            Make my own strip <span aria-hidden>→</span>
          </Link>
        </div>
        {share && (
          <p className="text-xs leading-[18px] text-muted">
            This link works until {day(share.expiresAt)}. Strips are deleted after 30 days.
          </p>
        )}
      </section>
    </div>
  );
}
