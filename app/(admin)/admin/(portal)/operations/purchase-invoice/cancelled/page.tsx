import type { Metadata } from "next";
import { PurchaseInvoiceList } from "@/components/admin/operations/purchase-invoice/PurchaseInvoiceList";

export const metadata: Metadata = { title: "Purchase invoices: cancelled" };

export default function Page() {
  return <PurchaseInvoiceList stage="cancelled" />;
}
