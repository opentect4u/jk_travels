import type { Metadata } from "next";
import { MasterEditPage } from "@/components/admin/masters/MasterPages";

export const metadata: Metadata = { title: "Edit" };

// The master slug and the id token are read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <MasterEditPage />;
}
