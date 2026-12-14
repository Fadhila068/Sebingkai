import type { Metadata } from "next";
import { CustomizeStep } from "@/components/booth/CustomizeStep";

export const metadata: Metadata = { title: "Customize · photo/booth" };

export default function CustomizePage() {
  return <CustomizeStep />;
}
