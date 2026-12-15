import type { Metadata } from "next";
import { TogetherPick } from "@/components/together/TogetherPick";

export const metadata: Metadata = { title: "Together · photo/booth" };

/** Together · Step 01½: Free or Premium for the pair (Figma D2 43:437). */
export default function TogetherPickPage() {
  return <TogetherPick />;
}
