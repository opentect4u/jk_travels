import type { Metadata } from "next";
import { AddSalesInvoice } from "@/components/admin/operations/invoice/AddSalesInvoice";

export const metadata: Metadata = { title: "Add sales invoice" };

export default function Page() {
  return <AddSalesInvoice />;
}
