import type { Metadata } from "next";
import { EditSalesInvoice } from "@/components/admin/operations/invoice/AddSalesInvoice";

export const metadata: Metadata = { title: "Edit sales invoice" };

export default function Page() {
  return <EditSalesInvoice />;
}
