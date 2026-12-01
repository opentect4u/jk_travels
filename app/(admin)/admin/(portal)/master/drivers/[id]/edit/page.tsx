import type { Metadata } from "next";
import { EditDriverPage } from "@/components/admin/drivers/DriverPages";

export const metadata: Metadata = { title: "Edit Driver" };

// The id token is read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <EditDriverPage />;
}
