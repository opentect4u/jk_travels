import type { Metadata } from "next";
import { SalesInvoiceList } from "@/components/admin/operations/invoice/SalesInvoiceList";

export const metadata: Metadata = { title: "Sales invoices: unpaid" };

export default function Page() {
  return <SalesInvoiceList stage="unpaid" />;
}
