import type { Metadata } from "next";
import { Suspense } from "react";
import { DivisionList } from "@/components/admin/divisions/DivisionList";

export const metadata: Metadata = { title: "Division Details" };

// Suspense: the table and the saved banner read their state from the URL on the client.
export default function DivisionsPage() {
  return (
    <Suspense>
      <DivisionList />
    </Suspense>
  );
}
