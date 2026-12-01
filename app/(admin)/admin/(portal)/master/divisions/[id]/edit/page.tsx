import type { Metadata } from "next";
import { EditDivisionPage } from "@/components/admin/divisions/DivisionPages";

export const metadata: Metadata = { title: "Edit Division" };

export default function Page() {
  return <EditDivisionPage />;
}
