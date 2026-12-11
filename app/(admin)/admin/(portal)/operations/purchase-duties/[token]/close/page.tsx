import type { Metadata } from "next";
import { CloseSalesDutyPage } from "@/components/admin/operations/CloseSalesDuty";

export const metadata: Metadata = { title: "Close Purchase Duty" };

export default function Page() {
  return <CloseSalesDutyPage side="purchase" />;
}
