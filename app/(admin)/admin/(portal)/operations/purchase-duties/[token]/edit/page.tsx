import type { Metadata } from "next";
import { CloseSalesDutyPage } from "@/components/admin/operations/CloseSalesDuty";

export const metadata: Metadata = { title: "Edit Purchase Duty Slip" };

export default function Page() {
  return <CloseSalesDutyPage mode="edit" side="purchase" />;
}
