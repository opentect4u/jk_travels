import type { Metadata } from "next";
import { SalesReceiptList } from "@/components/admin/operations/receipt/SalesReceiptList";

export const metadata: Metadata = { title: "Sales receipts: settled" };

export default function Page() {
  return <SalesReceiptList stage="settled" />;
}
