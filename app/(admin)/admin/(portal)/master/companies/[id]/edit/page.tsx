import type { Metadata } from "next";
import { EditBranchPage } from "@/components/admin/branches/BranchPages";

export const metadata: Metadata = { title: "Edit Branch" };

// The id is read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <EditBranchPage />;
}
