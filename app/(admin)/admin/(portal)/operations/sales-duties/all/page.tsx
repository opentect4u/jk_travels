import type { Metadata } from "next";
import { SalesDutiesReceived } from "@/components/admin/operations/SalesDutiesReceived";

export const metadata: Metadata = { title: "Sales duties: all" };

export default function Page() {
  return <SalesDutiesReceived stage="all" />;
}
