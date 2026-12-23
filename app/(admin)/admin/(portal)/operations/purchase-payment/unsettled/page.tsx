import type { Metadata } from "next";
import { PurchasePaymentList } from "@/components/admin/operations/payment/PurchasePaymentList";

export const metadata: Metadata = { title: "Purchase payments: unsettled" };

export default function Page() {
  return <PurchasePaymentList stage="unsettled" />;
}
