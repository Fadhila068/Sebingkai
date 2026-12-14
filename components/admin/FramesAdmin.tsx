"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Switch } from "@/components/booth/Controls";
import { StripPreview } from "@/components/booth/StripPreview";
import { frameBody } from "@/lib/admin/frames";
import { api, errorMessage } from "@/lib/api";
import type { AdminFrame } from "@/lib/api/types";
import { frameBySlug } from "@/lib/frames/catalog";
import { premiumDesign } from "@/lib/frames/design";
import { AdminHeader, useAdmin } from "./AdminShell";
import { FrameEditor } from "./FrameEditor";
import { btnPrimary, btnQuiet, label, panel, when } from "./ui";

const TAG: Record<string, string> = { new: "NEW", "best-seller": "BEST SELLER" };

/**
 * Frames (PRD F21, K3; derived screen approved 11 Dec 2026): every Premium frame,
 * published or not. `?new=1` / `?edit=<id>` open the editor, so a refresh keeps it.
 */
export function FramesAdmin() {
  const router = useRouter();
  const params = useSearchParams();
  const { authError } = useAdmin();
  const [frames, setFrames] = useState<AdminFrame[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(
    () =>
      api.adminListFrames().then(
        ({ frames }) => {
          setFrames(frames);
          setError(null);
        },
        (e) => authError(e) || setError(errorMessage(e)),
      ),
    [authError],
  );

  useEffect(() => {
    const t = window.setTimeout(load, 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const editId = params.get("edit");
  const creating = params.get("new") === "1";
  const editing = editId ? (frames?.find((f) => f.id === editId) ?? null) : null;
  const close = useCallback(() => router.replace("/admin/frames", { scroll: false }), [router]);

  async function run(id: string, task: () => Promise<unknown>) {
    setBusy(id);
    setError(null);
    try {
      await task();
      await load();
    } catch (e) {
      if (!authError(e)) setError(errorMessage(e));
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  }

  const publish = (f: AdminFrame, on: boolean) => {
    if (on && !f.thumbnailUrl && !frameBySlug(f.id)) {
      setError(`"${f.name}" has no art yet. Open it and upload the art before publishing.`);
      return;
    }
    run(f.id, () => api.adminUpdateFrame(f.id, { ...frameBody(f), published: on }));
  };

  return (
    <>
      <AdminHeader
        eyebrow="FRAME LIBRARY"
        title="Frames"
        intro="Frames as the booth shows them: Premium in the Frame Collection, Free next to the six colors. Upload the art, place the photo slots, publish: no deploy needed."
        actions={
          <button type="button" onClick={() => router.replace("/admin/frames?new=1", { scroll: false })} className={btnPrimary}>
            + New frame
          </button>
        }
      />
      {error && (
        <p role="alert" className="mb-4 text-[13px] text-curtain-red">
          {error}
        </p>
      )}
      {frames === null ? (
        <p className="font-mono text-xs tracking-[0.12em] text-muted">LOADING…</p>
      ) : frames.length === 0 ? (
        <p className={`${panel} p-6 text-sm text-muted`}>No frames yet. Create the first one.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {frames.map((f) => {
            const drawn = !f.thumbnailUrl && !!frameBySlug(f.id);
            return (
              <li key={f.id} className={`${panel} flex flex-wrap items-center gap-4 p-3 md:flex-nowrap md:gap-5`}>
                <StripPreview design={premiumDesign(f)} caption="" date="11 · 12 · 2026" filterCss="none" className="shrink-0 shadow-none" style={{ width: 44 }} />
                <div className="flex min-w-[180px] flex-1 flex-col gap-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-xl leading-tight">{f.name}</span>
                    <span className={`rounded-xs px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-[0.1em] ${f.tag ? "bg-ink text-cream" : "bg-paper-deep"}`}>
                      {f.tag ? TAG[f.tag] : "PRO"}
                    </span>
                  </p>
                  <p className="font-mono text-[11px] text-muted">
                    {f.id} · {f.tier === "free" ? "FREE" : "premium"} · {f.category} · {f.slots.length} poses · {f.layout.replace("x", "×")}
                  </p>
                  <p className="text-xs text-muted">
                    {f.thumbnailUrl ? "Art uploaded" : drawn ? "Launch frame, drawn by code (no art yet)" : "No art yet"} · updated {when(f.updatedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className={label} id={`pub-${f.id}`}>
                    {f.published ? "PUBLISHED" : "DRAFT"}
                  </span>
                  <Switch checked={f.published} disabled={busy === f.id} onChange={(on) => publish(f, on)} aria-labelledby={`pub-${f.id}`} />
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => router.replace(`/admin/frames?edit=${encodeURIComponent(f.id)}`, { scroll: false })} className={btnQuiet}>
                    Edit
                  </button>
                  {confirm === f.id ? (
                    <span className="flex items-center gap-1 text-xs">
                      Delete for good?
                      <button type="button" disabled={busy === f.id} onClick={() => run(f.id, () => api.adminDeleteFrame(f.id))} className={`${btnQuiet} text-curtain-red`}>
                        Yes, delete
                      </button>
                      <button type="button" onClick={() => setConfirm(null)} className={btnQuiet}>
                        No
                      </button>
                    </span>
                  ) : (
                    <button type="button" onClick={() => setConfirm(f.id)} className={`${btnQuiet} text-curtain-red`}>
                      Delete
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 text-xs text-muted">
        Tip: unpublish instead of deleting a frame people may still be using. A deleted frame disappears from sessions that picked it.
      </p>

      {frames && (creating || editing) && (
        <FrameEditor
          key={editing?.id ?? "new"}
          frame={editing}
          takenIds={frames.map((f) => f.id)}
          onClose={close}
          onSaved={() => {
            close();
            load();
          }}
        />
      )}
    </>
  );
}
