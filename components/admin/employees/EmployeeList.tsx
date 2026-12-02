"use client";

import Link from "next/link";
import { Can } from "@/components/admin/auth/Can";
import { useState } from "react";
import { Eye, Lock, LockKeyhole, Mail, Pencil, Phone, Plus } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { SavedBanner } from "@/components/admin/ui/SavedBanner";
import { btnPrimary, btnSmall } from "@/components/admin/ui/buttons";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import type { EmployeeRow } from "@/lib/admin/employees";
import { cn } from "@/lib/utils/cn";
import { withRefs } from "@/lib/utils/idToken";
import { EMPLOYEES_HREF } from "./EmployeeForm";
import { EmployeeViewModal } from "./EmployeeViewModal";
import { formatDate, initialsOf } from "./EmployeeProfile";

const NotProvided = () => <span className="text-xs italic text-slate-400">Not provided</span>;
const addRefs = withRefs("employee"); // each row gets `ref`, the encrypted id used in its Edit link

/** Photo thumbnail from the authenticated API; initials when there is no photo or it is missing on the server. */
function Avatar({ row }: { row: EmployeeRow }) {
  const [failed, setFailed] = useState(false);
  const box = "size-10 shrink-0 rounded-xl";
  return row.hasImage && !failed ? (
    // eslint-disable-next-line @next/next/no-img-element -- same-origin API image with the session cookie
    <img src={`/api/employees/${row.id}/files/image?v=${row.imageV}`} alt="" loading="lazy" onError={() => setFailed(true)} className={cn(box, "object-cover ring-1 ring-slate-200")} />
  ) : (
    <span className={cn(box, "grid place-items-center bg-brand/10 text-sm font-bold text-brand")} aria-hidden>{initialsOf(row.name)}</span>
  );
}

const pill = "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";

export function EmployeeList() {
  const [viewing, setViewing] = useState<EmployeeRow | null>(null);

  const columns: Column<EmployeeRow>[] = [
    {
      key: "name", header: "Employee", sortable: true, width: "sm:w-[24%]",
      cell: (r) => (
        <div className="flex items-center gap-3">
          <Avatar row={r} />
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 truncate font-semibold text-slate-900">{r.name}{r.isSelf && <span className="rounded bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-brand">You</span>}</p>
            <p className="truncate text-xs text-slate-500">{r.gender === "M" ? "Male" : "Female"} · {formatDate(r.dob)}</p>
          </div>
        </div>
      ),
    },
    { key: "empCode", header: "Code", sortable: true, width: "w-24", cell: (r) => <span className="inline-block rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-bold tracking-widest text-slate-700">{r.empCode}</span> },
    {
      key: "mobile", header: "Contact", sortable: true, hideBelow: "md", width: "w-[20%]",
      cell: (r) => (
        <div className="space-y-1">
          <p className="flex items-center gap-2 text-slate-800"><Phone className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.mobile}</span></p>
          {r.email ? <p className="flex items-center gap-2 text-xs text-slate-500"><Mail className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.email}</span></p> : r.mobile2 ? <p className="pl-5 text-xs text-slate-500">{r.mobile2}</p> : null}
        </div>
      ),
    },
    { key: "role", header: "Role", sortable: true, hideBelow: "lg", width: "w-[11%]", cell: (r) => <span className={cn(pill, r.role === "SUPERADMIN" || r.role === "ADMIN" ? "bg-brand/10 text-brand" : "bg-slate-100 text-slate-700")}>{r.roleName ?? "No role"}</span> },
    {
      key: "branches", header: "Branches", hideBelow: "xl", width: "w-[17%]",
      cell: (r) =>
        r.branches.length ? (
          <div className="flex flex-wrap gap-1">
            {r.branches.slice(0, 2).map((b) => <span key={b.id} className="max-w-32 truncate rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700" title={b.name}>{b.name}</span>)}
            {r.branches.length > 2 && <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-500" title={r.branches.slice(2).map((b) => b.name).join(", ")}>+{r.branches.length - 2}</span>}
          </div>
        ) : <NotProvided />,
    },
    {
      key: "status", header: "Status", sortable: true, hideBelow: "sm", width: "w-32",
      cell: (r) => (
        <div className="space-y-1">
          <span className={cn(pill, r.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{r.active ? "Active" : "Inactive"}</span>
          <p className={cn("flex items-center gap-1 text-xs", r.loginAllowed ? "text-slate-500" : "text-red-600")}>{r.loginAllowed ? <><LockKeyhole className="size-3" aria-hidden />Can sign in</> : <><Lock className="size-3" aria-hidden />Sign-in blocked</>}</p>
        </div>
      ),
    },
    {
      key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-24 sm:w-44",
      cell: (r) => (
        <div className="flex justify-end gap-1.5">
          <button type="button" onClick={() => setViewing(r)} className={btnSmall} title="View" aria-label={`View ${r.name}`}><Eye className="size-3.5" /> <span className="hidden sm:inline">View</span></button>
          {r.canEdit ? (
            <Can page="employees" op="edit"><Link href={`${EMPLOYEES_HREF}/${r.ref}/edit`} prefetch={false} className={btnSmall} title="Edit" aria-label={`Edit ${r.name}`}><Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span></Link></Can>
          ) : (
            <span className="inline-flex h-8 cursor-not-allowed items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-slate-400 ring-1 ring-slate-200" title="You cannot edit someone with the same or a higher role" aria-label="Editing not allowed"><Lock className="size-3.5" /></span>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Employee Details"
        description="Staff of JK Travels, their roles and branch access"
        actions={<Can page="employees" op="add"><Link href={`${EMPLOYEES_HREF}/new`} prefetch={false} className={btnPrimary}><Plus className="size-4" /> Add employee</Link></Can>}
      />
      <SavedBanner messages={{ created: (p) => `Employee added.${p.get("code") ? ` Employee code: ${p.get("code")}.` : ""}`, updated: "Employee details saved." }} />
      <ServerDataTable<EmployeeRow>
        queryKey="employees"
        endpoint="/employees"
        transformRows={addRefs}
        columns={columns}
        rowKey={(r) => r.id}
        defaultSort="empCode"
        searchPlaceholder="Search by name, code, mobile, email, role, branch…"
        emptyTitle="No employees yet"
        emptyHint="Employees you add will appear here."
      />
      <EmployeeViewModal row={viewing} onClose={() => setViewing(null)} />
    </>
  );
}
