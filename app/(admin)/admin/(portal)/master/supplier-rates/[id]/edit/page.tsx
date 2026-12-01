import type { Metadata } from "next";
import { EditAgreementPage } from "@/components/admin/supplier-rates/AgreementPages";

export const metadata: Metadata = { title: "Edit Agreement" };

// The id tokens are read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <EditAgreementPage />;
}
