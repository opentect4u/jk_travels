import type { Metadata } from "next";
import { Suspense } from "react";
import { BranchList } from "@/components/admin/branches/BranchList";

export const metadata: Metadata = { title: "Branch Master" };

// Suspense: the table reads page / sort / search from the URL on the client.
export default function BranchesPage() {
  return (
    <Suspense>
      <BranchList />
    </Suspense>
  );
}
