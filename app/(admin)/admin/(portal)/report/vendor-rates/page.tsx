import type { Metadata } from "next";
import { SupplierRateView } from "@/components/admin/reports/SupplierRateView";

export const metadata: Metadata = { title: "Suppliers / Vendor Rate Details" };

export default function Page() {
  return <SupplierRateView />;
}
