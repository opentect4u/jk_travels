import type { Metadata } from "next";
import { Suspense } from "react";
import { EmployeeList } from "@/components/admin/employees/EmployeeList";

export const metadata: Metadata = { title: "Employee Details" };

// Suspense: the table and the saved banner read their state from the URL on the client.
export default function EmployeesPage() {
  return (
    <Suspense>
      <EmployeeList />
    </Suspense>
  );
}
