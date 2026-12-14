import { redirect } from "next/navigation";

/** The admin starts at the moderation queue: it's the screen that needs someone most often. */
export default function AdminHome() {
  redirect("/admin/wall");
}
