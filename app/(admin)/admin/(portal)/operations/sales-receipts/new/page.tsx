import type { Metadata } from "next";
import { AddSalesReceipt } from "@/components/admin/operations/receipt/AddSalesReceipt";

export const metadata: Metadata = { title: "Add sales receipt" };

export default function Page() {
  return <AddSalesReceipt />;
}
