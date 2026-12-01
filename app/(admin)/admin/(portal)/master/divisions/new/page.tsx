import type { Metadata } from "next";
import { AddDivisionPage } from "@/components/admin/divisions/DivisionPages";

export const metadata: Metadata = { title: "Add Division" };

export default function Page() {
  return <AddDivisionPage />;
}
