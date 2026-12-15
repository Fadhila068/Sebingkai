import type { Metadata } from "next";
import { Suspense } from "react";
import { CaptureStep } from "@/components/booth/CaptureStep";

export const metadata: Metadata = { title: "Capture · photo/booth" };

export default function CapturePage() {
  // CaptureView reads ?from=keep (retake from Keep), so it renders inside Suspense.
  return (
    <Suspense>
      <CaptureStep />
    </Suspense>
  );
}
