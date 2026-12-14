import type { Metadata } from "next";
import { WallAdmin } from "@/components/admin/WallAdmin";

export const metadata: Metadata = { title: "Wall" };

export default function AdminWallPage() {
  return <WallAdmin />;
}
