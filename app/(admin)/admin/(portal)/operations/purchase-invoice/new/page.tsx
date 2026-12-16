import type { Metadata } from "next";
import { AddPurchaseInvoice } from "@/components/admin/operations/purchase-invoice/AddPurchaseInvoice";

export const metadata: Metadata = { title: "Add purchase invoice" };

export default function Page() {
  return <AddPurchaseInvoice />;
}
