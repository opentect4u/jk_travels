"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Lock, SearchX } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline } from "@/components/admin/ui/buttons";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { ApiError } from "@/lib/api/client";
import { useEmployee } from "@/lib/admin/employees";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { EMPLOYEES_HREF, EmployeeForm } from "./EmployeeForm";

/** /admin/master/employees/new */
export function AddEmployeePage() {
  return (
    <>
      <PageHeader title="Add employee" description="Fill in the details of the new employee. They get the next free employee code automatically." />
      <EmployeeForm />
    </>
  );
}

function Notice({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
      <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400">{icon}</span>
      <h2 className="text-lg font-bold text-slate-900">{title}</h2>
      <p className="max-w-sm text-sm text-slate-500">{text}</p>
      <Link href={EMPLOYEES_HREF} className={btnOutline}>Back to employees</Link>
    </div>
  );
}

/** /admin/master/employees/[id]/edit  (the URL holds an encrypted token, not the id) */
export function EditEmployeePage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("employee", token);
  const { data: employee, error, isPending } = useEmployee(decoded.id);
  useBreadcrumbLabel(`${EMPLOYEES_HREF}/${token}`, employee?.name); // token -> "Rahul Sharma"

  if (decoded.status === "loading" || (decoded.status === "ready" && isPending)) return <FormSkeleton />;
  if (decoded.status === "invalid" || error || !employee) {
    const missing = decoded.status === "invalid" || (error instanceof ApiError && error.status === 404);
    return <Notice icon={<SearchX className="size-7" />} title={missing ? "Employee not found" : "Could not open this employee"} text={missing ? "It may not exist, or it is outside the branch you are working in." : (error?.message ?? "Please try again.")} />;
  }
  if (!employee.canEdit) return <Notice icon={<Lock className="size-7" />} title="You cannot edit this employee" text="Only a Superadmin can edit someone with the same or a higher role than yours." />;
  return (
    <>
      <PageHeader title="Edit employee" description={`${employee.name} · code ${employee.empCode}`} />
      <EmployeeForm employee={employee} />
    </>
  );
}

function FormSkeleton() {
  return (
    <div className="space-y-5" aria-busy aria-label="Loading employee">
      <div className="h-8 w-48 animate-pulse rounded bg-slate-200" />
      <div className="grid gap-5 xl:grid-cols-2">
        {[4, 3, 3, 5].map((n, i) => (
          <div key={i} className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <div className="mb-5 h-5 w-40 animate-pulse rounded bg-slate-200" />
            <div className="grid gap-4 sm:grid-cols-2">{Array.from({ length: n }, (_, j) => <div key={j} className="h-11 animate-pulse rounded-xl bg-slate-100" />)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
