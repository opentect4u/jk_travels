import type { Metadata } from "next";
import { EditCustomerPage } from "@/components/admin/customers/CustomerPages";

export const metadata: Metadata = { title: "Edit Customer" };

export default function Page() {
  return <EditCustomerPage />;
}
