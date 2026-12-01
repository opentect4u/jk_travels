import type { Metadata } from "next";
import { AddDriverPage } from "@/components/admin/drivers/DriverPages";

export const metadata: Metadata = { title: "Add Driver" };

export default function Page() {
  return <AddDriverPage />;
}
