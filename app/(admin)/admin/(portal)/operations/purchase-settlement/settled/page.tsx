import type { Metadata } from "next";
import { PurchaseSettlementList } from "@/components/admin/operations/settlement/PurchaseSettlementList";

export const metadata: Metadata = { title: "Purchase settlements: settled" };

export default function Page() {
  return <PurchaseSettlementList stage="settled" />;
}
