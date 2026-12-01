import type { Metadata } from "next";
import { EditSupplierPage } from "@/components/admin/suppliers/SupplierPages";

export const metadata: Metadata = { title: "Edit Supplier" };

export default function Page() {
  return <EditSupplierPage />;
}
