"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Eyebrow, primaryButton } from "@/components/ui/Button";
import { api, ApiClientError, type PublicShareResponse } from "@/lib/api";

export function ShareView({ slug }: { slug: string }) {
  const searchParams = useSearchParams();
  const token = searchParams.get("t") ?? undefined;

  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "ready"; data: PublicShareResponse }
    | { kind: "error"; message: string }
  >({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    api
      .getShare(slug, token)
      .then((data) => {
        if (!cancelled) setState({ kind: "ready", data });
      })
      .catch((err) => {
        if (cancelled) return;
        const message =
          err instanceof ApiClientError
            ? err.message
            : "This strip is no longer available.";
        setState({ kind: "error", message });
      });
    return () => {
      cancelled = true;
    };
  }, [slug, token]);

  if (state.kind === "loading") {
    return (
      <div className="mx-auto flex w-full max-w-[720px] flex-col items-center gap-4 py-16 text-center">
        <Eyebrow>SHARED STRIP</Eyebrow>
        <p className="font-display text-2xl italic text-muted">Developing shared strip…</p>
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div className="mx-auto flex w-full max-w-[540px] flex-col items-center gap-4 rounded-md border-[1.5px] border-(--color-dashed) bg-cream p-8 text-center shadow-[3px_3px_0_var(--color-ink)]">
        <Eyebrow>SHARE UNAVAILABLE</Eyebrow>
        <h1 className="font-display text-3xl italic">This strip has faded away.</h1>
        <p className="text-sm text-muted">{state.message}</p>
        <Link href="/booth" className={`${primaryButton} mt-2 px-6 py-3 text-xs tracking-[0.12em]`}>
          STEP INTO THE BOOTH →
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col items-center gap-6 text-center">
      <Eyebrow>SHARED STRIP</Eyebrow>
      {state.data.caption && (
        <h1 className="font-display text-[clamp(28px,4vw,44px)] leading-tight italic">
          “{state.data.caption}”
        </h1>
      )}
      <div className="rounded-md bg-ink p-6 shadow-[5px_5px_0_var(--color-ink)]">
        {/* eslint-disable-next-line @next/next/no-img-element -- dynamic signed storage URL */}
        <img
          src={state.data.imageUrl}
          alt={state.data.caption || "Shared photo strip"}
          className="max-h-[70vh] w-auto shadow-[0_14px_30px_rgb(0_0_0/0.5)]"
        />
      </div>
      <Link href="/booth" className={`${primaryButton} px-6 py-3 text-xs tracking-[0.12em]`}>
        MAKE YOUR OWN STRIP →
      </Link>
    </div>
  );
}
