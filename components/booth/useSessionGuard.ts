"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { api } from "@/lib/api";
import { checkSession } from "@/lib/booth/remote";
import { endSession } from "@/lib/booth/store";

/**
 * Enter, Capture and Keep need the session saved from Customize. Without one,
 * go back to Customize; if it expired, start over at Step 01 with a note.
 */
export function useSessionGuard() {
  const router = useRouter();
  useEffect(() => {
    let cancelled = false;
    checkSession(api).then((result) => {
      if (cancelled) return;
      // No session yet, or a Premium one still waiting for its QRIS: back to Customize.
      if (result === "missing" || result === "unpaid") router.replace("/booth/customize");
      if (result === "gone") {
        endSession();
        router.replace("/booth?expired=1");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [router]);
}
