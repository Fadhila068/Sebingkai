import type { Metadata } from "next";
import { TransactionsAdmin } from "@/components/admin/TransactionsAdmin";

export const metadata: Metadata = { title: "Transactions" };

export default function AdminTransactionsPage() {
  return <TransactionsAdmin />;
}
