import type { Metadata } from "next";
import { Suspense } from "react";
import { CustomerList } from "@/components/admin/customers/CustomerList";

export const metadata: Metadata = { title: "Customer Details" };

// Suspense: the table and the saved banner read their state from the URL on the client.
export default function CustomersPage() {
  return (
    <Suspense>
      <CustomerList />
    </Suspense>
  );
}
