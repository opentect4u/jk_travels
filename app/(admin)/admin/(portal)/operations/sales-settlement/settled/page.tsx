import type { Metadata } from "next";
import { SalesSettlementList } from "@/components/admin/operations/settlement/SalesSettlementList";

export const metadata: Metadata = { title: "Sales settlements: settled" };

export default function Page() {
  return <SalesSettlementList stage="settled" />;
}
