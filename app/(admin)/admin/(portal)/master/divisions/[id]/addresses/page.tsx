import type { Metadata } from "next";
import { DivisionAddressesPage } from "@/components/admin/divisions/AddressPages";

export const metadata: Metadata = { title: "Division Addresses" };

// The id tokens are read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <DivisionAddressesPage />;
}
