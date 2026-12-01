import type { Metadata } from "next";
import { AddCustomerPage } from "@/components/admin/customers/CustomerPages";

export const metadata: Metadata = { title: "Add Customer" };

export default function Page() {
  return <AddCustomerPage />;
}
