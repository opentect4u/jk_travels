import type { Metadata } from "next";
import { RateSetsPage } from "@/components/admin/supplier-rates/RateSetsPage";

export const metadata: Metadata = { title: "Agreement Rates" };

// The id tokens are read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <RateSetsPage />;
}
