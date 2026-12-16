import type { Metadata } from "next";
import { AddSalesSettlement } from "@/components/admin/operations/settlement/AddSalesSettlement";

export const metadata: Metadata = { title: "Create sales settlement" };

export default function Page() {
  return <AddSalesSettlement />;
}
