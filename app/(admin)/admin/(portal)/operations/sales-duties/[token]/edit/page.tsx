import type { Metadata } from "next";
import { CloseSalesDutyPage } from "@/components/admin/operations/CloseSalesDuty";

export const metadata: Metadata = { title: "Edit Duty Slip" };

export default function Page() {
  return <CloseSalesDutyPage mode="edit" />;
}
