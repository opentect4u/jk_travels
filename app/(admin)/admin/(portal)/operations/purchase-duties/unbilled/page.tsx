import type { Metadata } from "next";
import { SalesDutiesReceived } from "@/components/admin/operations/SalesDutiesReceived";

export const metadata: Metadata = { title: "Purchase duties: unbilled" };

export default function Page() {
  return <SalesDutiesReceived side="purchase" stage="unbilled" />;
}
