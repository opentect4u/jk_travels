import type { Metadata } from "next";
import { EditPersonPage } from "@/components/admin/divisions/GuestPages";

export const metadata: Metadata = { title: "Edit Division Billing Guest" };

// The id tokens are read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <EditPersonPage kind="billing-guests" />;
}
