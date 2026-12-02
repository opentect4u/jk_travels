"use client";

import Link from "next/link";
import { Can } from "@/components/admin/auth/Can";
import { Pencil, Printer, TriangleAlert } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { useEmployee, type EmployeeRow } from "@/lib/admin/employees";
import { EMPLOYEES_HREF } from "./EmployeeForm";
import { EmployeeProfile } from "./EmployeeProfile";

/** "View" dialog of the employee list: every detail of one employee, with Print and (when allowed) Edit. */
export function EmployeeViewModal({ row, onClose }: { row: EmployeeRow | null; onClose: () => void }) {
  const { data, isPending, error } = useEmployee(row?.id ?? null);

  return (
    <Modal
      open={row !== null}
      onClose={onClose}
      size="xl"
      title={row ? `${row.name} · ${row.empCode}` : "Employee"}
      actions={
        <>
          {data?.canEdit && row && <Can page="employees" op="edit"><Link href={`${EMPLOYEES_HREF}/${row.ref}/edit`} prefetch={false} className={`${btnOutline} h-9`}><Pencil className="size-4" /> Edit</Link></Can>}
          <button type="button" onClick={() => window.print()} disabled={!data} className={`${btnPrimary} h-9`}><Printer className="size-4" /> Print</button>
        </>
      }
    >
      {isPending ? (
        <div className="space-y-3 p-5" aria-busy aria-label="Loading employee">
          <div className="h-28 animate-pulse rounded-xl bg-slate-100" />
          <div className="grid gap-3 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-32 animate-pulse rounded-xl bg-slate-100" />)}</div>
        </div>
      ) : error || !data ? (
        <div className="grid place-items-center gap-2 px-6 py-16 text-center">
          <TriangleAlert className="size-8 text-amber-500" />
          <p className="font-semibold text-slate-800">{error?.message ?? "Could not load this employee."}</p>
        </div>
      ) : (
        <EmployeeProfile employee={data} />
      )}
    </Modal>
  );
}
