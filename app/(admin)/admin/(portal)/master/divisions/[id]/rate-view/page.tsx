import type { Metadata } from "next";
import { RateViewPage } from "@/components/admin/divisions/RateViewPage";

export const metadata: Metadata = { title: "Division Car Rate Details" };

// The id tokens are read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <RateViewPage />;
}
