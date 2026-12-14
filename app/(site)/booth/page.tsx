import type { Metadata } from "next";
import { Suspense } from "react";
import { BoothChooser } from "@/components/booth/BoothChooser";

export const metadata: Metadata = { title: "Choose a booth · photo/booth" };

export default function BoothPage() {
  // BoothChooser reads ?expired=1 (session expired), so it renders inside Suspense.
  return (
    <Suspense>
      <BoothChooser />
    </Suspense>
  );
}
