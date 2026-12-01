import type { Metadata } from "next";
import { EditEmployeePage } from "@/components/admin/employees/EmployeePages";

export const metadata: Metadata = { title: "Edit Employee" };

// The id token is read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <EditEmployeePage />;
}
