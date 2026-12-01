import type { Metadata } from "next";
import { AddEmployeePage } from "@/components/admin/employees/EmployeePages";

export const metadata: Metadata = { title: "Add Employee" };

export default function Page() {
  return <AddEmployeePage />;
}
