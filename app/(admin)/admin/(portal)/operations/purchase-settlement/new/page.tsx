import type { Metadata } from "next";
import { AddPurchaseSettlement } from "@/components/admin/operations/settlement/AddPurchaseSettlement";

export const metadata: Metadata = { title: "Create purchase settlement" };

export default function Page() {
  return <AddPurchaseSettlement />;
}
