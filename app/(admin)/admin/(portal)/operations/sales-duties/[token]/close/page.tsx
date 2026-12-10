import type { Metadata } from "next";
import { CloseSalesDutyPage } from "@/components/admin/operations/CloseSalesDuty";

export const metadata: Metadata = { title: "Close Sales Duty" };

export default function Page() {
  return <CloseSalesDutyPage />;
}
