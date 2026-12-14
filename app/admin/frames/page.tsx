import type { Metadata } from "next";
import { Suspense } from "react";
import { FramesAdmin } from "@/components/admin/FramesAdmin";

export const metadata: Metadata = { title: "Frames" };

export default function AdminFramesPage() {
  // Reads ?new / ?edit, so it streams in after the shell.
  return (
    <Suspense fallback={<p className="font-mono text-xs tracking-[0.12em] text-muted">LOADING…</p>}>
      <FramesAdmin />
    </Suspense>
  );
}
