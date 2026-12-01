import type { Metadata } from "next";
import { MasterAddPage } from "@/components/admin/masters/MasterPages";

export const metadata: Metadata = { title: "Add" };

export default function Page() {
  return <MasterAddPage />;
}
