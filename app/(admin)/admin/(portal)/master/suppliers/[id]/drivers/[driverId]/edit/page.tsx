import type { Metadata } from "next";
import { EditSupplierDriverPage } from "@/components/admin/suppliers/SupplierDriverPages";

export const metadata: Metadata = { title: "Edit Supplier Driver" };

// The id tokens are read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <EditSupplierDriverPage />;
}
