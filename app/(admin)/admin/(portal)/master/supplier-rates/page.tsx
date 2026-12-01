import type { Metadata } from "next";
import { Suspense } from "react";
import { AgreementList } from "@/components/admin/supplier-rates/AgreementList";

export const metadata: Metadata = { title: "Supplier Rate Agreement" };

// Suspense: the table and the saved banner read their state from the URL on the client.
export default function DivisionRatesPage() {
  return (
    <Suspense>
      <AgreementList />
    </Suspense>
  );
}
