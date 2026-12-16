import type { Metadata } from "next";
import { SalesReceiptList } from "@/components/admin/operations/receipt/SalesReceiptList";

export const metadata: Metadata = { title: "Sales receipts: cancelled" };

export default function Page() {
  return <SalesReceiptList stage="cancelled" />;
}
