import type { Metadata } from "next";
import { AddSupplierPage } from "@/components/admin/suppliers/SupplierPages";

export const metadata: Metadata = { title: "Add Supplier" };

export default function Page() {
  return <AddSupplierPage />;
}
