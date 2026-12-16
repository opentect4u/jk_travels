import type { Metadata } from "next";
import { SalesReceiptList } from "@/components/admin/operations/receipt/SalesReceiptList";

export const metadata: Metadata = { title: "Sales receipts: unsettled" };

export default function Page() {
  return <SalesReceiptList stage="unsettled" />;
}
