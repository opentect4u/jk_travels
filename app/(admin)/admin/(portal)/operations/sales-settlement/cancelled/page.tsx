import type { Metadata } from "next";
import { SalesSettlementList } from "@/components/admin/operations/settlement/SalesSettlementList";

export const metadata: Metadata = { title: "Sales settlements: cancelled" };

export default function Page() {
  return <SalesSettlementList stage="cancelled" />;
}
