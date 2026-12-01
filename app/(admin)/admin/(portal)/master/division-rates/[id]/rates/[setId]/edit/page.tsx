import type { Metadata } from "next";
import { EditRateSetPage } from "@/components/admin/division-rates/RateSetsPage";

export const metadata: Metadata = { title: "Edit Rates" };

// The id tokens are read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <EditRateSetPage />;
}
