import type { Metadata } from "next";
import { EditDivisionAddressPage } from "@/components/admin/divisions/AddressPages";

export const metadata: Metadata = { title: "Edit Division Address" };

// The id tokens are read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <EditDivisionAddressPage />;
}
