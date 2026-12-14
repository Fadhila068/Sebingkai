import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";

export const metadata: Metadata = {
  title: { template: "%s · Admin · photo/booth", default: "Admin · photo/booth" },
  robots: { index: false, follow: false },
};

/** Admin panel (phase 6, derived screens). Outside the site chrome: no nav, no ticker. */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return <AdminShell>{children}</AdminShell>;
}
