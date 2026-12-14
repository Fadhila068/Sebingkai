"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import type { AdminWallItem, ModerationStatus } from "@/lib/api/types";
import { AdminHeader, useAdmin } from "./AdminShell";
import { ago, btnPrimary, btnQuiet, btnSecondary, focusRing, panel, when } from "./ui";

const TABS: { id: ModerationStatus; label: string; empty: string }[] = [
  { id: "pending", label: "Waiting", empty: "Nothing waiting. New strips appear here when someone switches the wall on in Keep." },
  { id: "approved", label: "On the wall", empty: "No approved strips yet. The wall shows our samples until you approve one." },
  { id: "rejected", label: "Rejected", empty: "No rejected strips." },
];

/** How often the queue refreshes while open. */
const REFRESH_MS = 15_000;

/**
 * Memory Wall moderation (K14, PRD F23; derived screen approved 11 Dec 2026).
 * Only approved strips reach `GET /wall`. Approving shows it on the Homepage and
 * Community; "Take down" moves an approved strip to rejected.
 */
export function WallAdmin() {
  const { authError, refreshPending } = useAdmin();
  const [tab, setTab] = useState<ModerationStatus>("pending");
  const [items, setItems] = useState<AdminWallItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(
    (status: ModerationStatus) =>
      api.adminListWall(status).then(
        ({ items }) => {
          setItems(items);
          setError(null);
        },
        (e) => authError(e) || setError(errorMessage(e)),
      ),
    [authError],
  );

  useEffect(() => {
    let live = true;
    const run = () => live && load(tab);
    const first = window.setTimeout(run, 0);
    const t = window.setInterval(run, REFRESH_MS);
    return () => {
      live = false;
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, [tab, load]);

  async function decide(item: AdminWallItem, status: "approved" | "rejected") {
    setBusy(item.id);
    try {
      await api.adminSetWallStatus(item.id, status);
      // It leaves this tab; the counts follow.
      setItems((list) => list?.filter((i) => i.id !== item.id) ?? null);
      refreshPending();
    } catch (e) {
      if (!authError(e)) setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const current = TABS.find((t) => t.id === tab)!;

  return (
    <>
      <AdminHeader
        eyebrow="MEMORY WALL"
        title="Moderation"
        intro="Strips appear on the Homepage and Community only after you approve them. Check that everyone in the strip would be happy to be seen."
        actions={
          <button type="button" onClick={() => load(tab)} className={btnSecondary}>
            Refresh
          </button>
        }
      />
      <div role="tablist" aria-label="Wall status" className="mb-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={t.id === tab}
            onClick={() => {
              setItems(null);
              setTab(t.id);
            }}
            className={`rounded-full border-[1.5px] px-3.5 py-2 text-[13px] font-semibold transition-colors ${focusRing} ${
              t.id === tab ? "border-ink bg-ink text-cream" : "border-(--color-dashed) bg-cream hover:bg-paper"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mb-4 text-[13px] text-curtain-red">
          {error}
        </p>
      )}
      <section role="tabpanel" aria-label={current.label} aria-busy={items === null}>
        {items === null ? (
          <p className="font-mono text-xs tracking-[0.12em] text-muted">LOADING…</p>
        ) : items.length === 0 ? (
          <p className={`${panel} p-6 text-sm text-muted`}>{current.empty}</p>
        ) : (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <AnimatePresence initial={false}>
              {items.map((item) => (
                <motion.li
                  key={item.id}
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.2 }}
                  className={`${panel} flex flex-col gap-3 p-3`}
                >
                  <a
                    href={item.imageUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={`flex h-[320px] items-center justify-center overflow-hidden rounded-sm bg-ink p-3 ${focusRing}`}
                    aria-label="Open the strip full size"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- storage / blob URL at its own aspect */}
                    <img src={item.imageUrl} alt="" className="h-full w-auto max-w-full object-contain" />
                  </a>
                  <div className="flex flex-col gap-0.5">
                    <p className="font-hand text-2xl leading-none font-bold">{item.displayName || <span className="text-muted">no name</span>}</p>
                    <p className="font-display text-sm text-muted italic">{item.caption ? `“${item.caption}”` : "no caption"}</p>
                    <p className="mt-1 font-mono text-[10px] tracking-[0.08em] text-muted">
                      {item.status === "pending" ? `SENT ${ago(item.requestedAt).toUpperCase()}` : `DECIDED ${when(item.decidedAt ?? item.requestedAt).toUpperCase()}`}
                      {" · "}
                      <a href={`/s/${item.slug}`} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink">
                        /s/{item.slug}
                      </a>
                    </p>
                  </div>
                  <div className="mt-auto flex gap-2">
                    {item.status !== "approved" && (
                      <button type="button" disabled={busy === item.id} onClick={() => decide(item, "approved")} className={`${btnPrimary} flex-1`}>
                        {item.status === "rejected" ? "Approve anyway" : "Approve"}
                      </button>
                    )}
                    {item.status === "pending" && (
                      <button type="button" disabled={busy === item.id} onClick={() => decide(item, "rejected")} className={`${btnSecondary} flex-1`}>
                        Reject
                      </button>
                    )}
                    {item.status === "approved" && (
                      <button type="button" disabled={busy === item.id} onClick={() => decide(item, "rejected")} className={`${btnQuiet} flex-1 border-2 border-line`}>
                        Take down
                      </button>
                    )}
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </section>
    </>
  );
}
