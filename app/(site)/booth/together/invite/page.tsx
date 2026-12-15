import type { Metadata } from "next";
import { InviteView } from "@/components/together/InviteView";

export const metadata: Metadata = { title: "Invite · photo/booth" };

/** Together · Invite (Figma D4 73:5926). */
export default function InvitePage() {
  return <InviteView />;
}
