import type { Metadata } from "next";
import { AddPurchasePayment } from "@/components/admin/operations/payment/AddPurchasePayment";

export const metadata: Metadata = { title: "Add purchase payment" };

export default function Page() {
  return <AddPurchasePayment />;
}
