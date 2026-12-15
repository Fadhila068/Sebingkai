import type { Metadata } from "next";
import { JoinByCode } from "@/components/together/JoinView";

export const metadata: Metadata = { title: "Join a booth · photo/booth" };

/** Type a room code (K20; derived screen). */
export default function JoinPage() {
  return <JoinByCode />;
}
