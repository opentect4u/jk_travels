import type { Metadata } from "next";
import { Suspense } from "react";
import { AuditTrailList } from "@/components/admin/audit/AuditTrailList";

export const metadata: Metadata = { title: "Audit Trail" };

// Suspense: the table reads its state (page, sort, search) from the URL on the client.
export default function AuditTrailPage() {
  return (
    <Suspense>
      <AuditTrailList />
    </Suspense>
  );
}
