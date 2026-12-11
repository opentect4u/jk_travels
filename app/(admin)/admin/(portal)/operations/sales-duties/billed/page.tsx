import type { Metadata } from "next";
import { SalesDutiesReceived } from "@/components/admin/operations/SalesDutiesReceived";

export const metadata: Metadata = { title: "Sales duties: billed" };

export default function Page() {
  return <SalesDutiesReceived stage="billed" />;
}
