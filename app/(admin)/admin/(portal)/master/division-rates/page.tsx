import type { Metadata } from "next";
import { Suspense } from "react";
import { AgreementList } from "@/components/admin/division-rates/AgreementList";

export const metadata: Metadata = { title: "Division Car Rate Agreement" };

// Suspense: the table and the saved banner read their state from the URL on the client.
export default function DivisionRatesPage() {
  return (
    <Suspense>
      <AgreementList />
    </Suspense>
  );
}
