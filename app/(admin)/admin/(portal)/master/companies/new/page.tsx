import type { Metadata } from "next";
import { AddBranchPage } from "@/components/admin/branches/BranchPages";

export const metadata: Metadata = { title: "Add Branch" };

export default function Page() {
  return <AddBranchPage />;
}
