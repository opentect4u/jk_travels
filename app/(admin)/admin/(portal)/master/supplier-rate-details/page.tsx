import type { Metadata } from "next";
import { Suspense } from "react";
import { RateDetailsList } from "@/components/admin/supplier-rates/RateDetailsList";

export const metadata: Metadata = { title: "Supplier Rate Details" };

// Suspense: the table reads its state from the URL on the client.
export default function SupplierRateDetailsPage() {
  return (
    <Suspense>
      <RateDetailsList />
    </Suspense>
  );
}
