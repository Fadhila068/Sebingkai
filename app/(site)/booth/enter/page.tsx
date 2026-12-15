import type { Metadata } from "next";
import { EnterStep } from "@/components/booth/EnterStep";

export const metadata: Metadata = { title: "Enter the booth · photo/booth" };

export default function EnterPage() {
  return <EnterStep />;
}
