import type { Metadata } from "next";
import { PeopleListPage } from "@/components/admin/divisions/GuestPages";

export const metadata: Metadata = { title: "Division Billing Guests" };

// The id tokens are read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <PeopleListPage kind="billing-guests" />;
}
