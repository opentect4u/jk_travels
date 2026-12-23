import type { Metadata } from "next";
import { PurchaseInvoiceList } from "@/components/admin/operations/purchase-invoice/PurchaseInvoiceList";

export const metadata: Metadata = { title: "Purchase invoices: unpaid" };

export default function Page() {
  return <PurchaseInvoiceList stage="unpaid" />;
}
