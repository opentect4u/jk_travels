import type { Metadata } from "next";
import { AddDivisionAddressPage } from "@/components/admin/divisions/AddressPages";

export const metadata: Metadata = { title: "Add Division Address" };

// The id tokens are read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <AddDivisionAddressPage />;
}
