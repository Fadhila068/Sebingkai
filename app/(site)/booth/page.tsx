import type { Metadata } from "next";
import { BoothChooser } from "@/components/booth/BoothChooser";

export const metadata: Metadata = { title: "Choose a booth · photo/booth" };

export default function BoothPage() {
  return <BoothChooser />;
}
