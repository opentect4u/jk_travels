import type { Metadata } from "next";
import { AddAgreementPage } from "@/components/admin/division-rates/AgreementPages";

export const metadata: Metadata = { title: "Add Agreement" };

// The id tokens are read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <AddAgreementPage />;
}
