"use client";

import { motion } from "motion/react";
import { useEffect, useRef } from "react";
import { posePrompt } from "@/lib/booth/options";
import { canRetake, retakesLeft } from "@/lib/booth/session";
import { getBooth } from "@/lib/booth/store";

/** Pick which photo to shoot again (Keep, and Capture since 7 Dec 2026). Max 3 retakes per pose (K9). */
export function RetakePicker({
  poses,
  retakes,
  filterCss,
  onPick,
  onClose,
}: {
  poses: number;
  retakes: number[];
  filterCss: string;
  onPick: (pose: number) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const shots = getBooth().shots;

  useEffect(() => {
    panel.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/55 p-3 sm:items-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="retake-title"
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 40, opacity: 0 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[560px] rounded-md border-[1.5px] border-ink bg-cream p-5 shadow-[5px_5px_0_var(--color-ink)] md:p-6"
      >
        <h2 id="retake-title" className="font-display text-[26px] italic">
          Retake a pose
        </h2>
        <p className="mt-1 text-sm text-muted">Pick the one you&apos;d like to shoot again. Each pose can be retaken 3 times.</p>
        <ul className={`mt-4 grid gap-3 ${poses === 3 ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4"}`}>
          {Array.from({ length: poses }, (_, i) => {
            const left = retakesLeft(retakes, i);
            const shot = shots[i];
            return (
              <li key={i}>
                <button
                  type="button"
                  disabled={!shot || !canRetake(retakes, i)}
                  onClick={() => onPick(i)}
                  className="group flex w-full flex-col gap-1.5 rounded-md p-1 text-left focus-visible:outline-2 focus-visible:outline-ink disabled:opacity-45"
                >
                  {shot && (
                    // eslint-disable-next-line @next/next/no-img-element -- local data URL
                    <img
                      src={shot.url}
                      alt=""
                      className="aspect-[4/3] w-full rounded-xs object-cover transition-transform duration-150 group-enabled:group-hover:-translate-y-0.5"
                      style={{ filter: filterCss }}
                    />
                  )}
                  <span className="text-[13px] font-medium">
                    {i + 1} · {posePrompt(i).prompt}
                  </span>
                  <span className={`font-mono text-[10px] ${left ? "text-muted" : "text-curtain-red"}`}>
                    {left ? `${left} RETAKE${left > 1 ? "S" : ""} LEFT` : "NO RETAKES LEFT"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <button type="button" onClick={onClose} className="mt-4 text-sm font-medium underline underline-offset-4">
          Keep it as it is
        </button>
      </motion.div>
    </motion.div>
  );
}
