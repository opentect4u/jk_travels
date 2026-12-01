import type { Metadata } from "next";
import { Suspense } from "react";
import { SupplierList } from "@/components/admin/suppliers/SupplierList";

export const metadata: Metadata = { title: "Suppliers Details" };

// Suspense: the table and the saved banner read their state from the URL on the client.
export default function SuppliersPage() {
  return (
    <Suspense>
      <SupplierList />
    </Suspense>
  );
}
