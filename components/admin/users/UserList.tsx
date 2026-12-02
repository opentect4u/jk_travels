"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Clock, KeyRound, Lock, LockOpen, MapPin, ShieldCheck, UserRound } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnSmall } from "@/components/admin/ui/buttons";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { Can } from "@/components/admin/auth/Can";
import { withRefs } from "@/lib/utils/idToken";
import { useUserOptions, type UserRow } from "@/lib/admin/users";
import { cn } from "@/lib/utils/cn";
import { UserActionDialog, type UserAction } from "./UserDialogs";

const addRefs = withRefs("user"); // each row gets `ref`, the encrypted id used in its Permissions link
const pill = "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : null);
const select = "h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700 outline-none transition focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20";

/** /admin/role/users : every user with their type, locations and lock state; lock / unlock and reset the password. Superadmin only. */
export function UserList() {
  const options = useUserOptions().data;
  const [userType, setUserType] = useState("");
  const [branchId, setBranchId] = useState("");
  const [status, setStatus] = useState("");
  const [action, setAction] = useState<UserAction | null>(null);
  const extra = useMemo(() => ({ userType, branchId, status }), [userType, branchId, status]);

  const columns: Column<UserRow>[] = [
    {
      key: "name", header: "User", sortable: true, width: "sm:w-[26%]",
      cell: (r) => (
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand" aria-hidden><UserRound className="size-5" /></span>
          <div className="min-w-0">
            <p className="truncate font-semibold text-slate-900">{r.name}</p>
            <p className="truncate text-xs text-slate-500">{r.username}{r.empCode ? ` · Code ${r.empCode}` : ""}</p>
            <p className="text-xs sm:hidden"><span className={r.locked ? "text-red-600" : "text-emerald-600"}>{r.locked ? "Locked" : "Unlocked"}</span></p>
          </div>
        </div>
      ),
    },
    {
      key: "role", header: "User type", sortable: true, hideBelow: "md", width: "w-36",
      cell: (r) => r.roleName ? <span className={cn(pill, r.role === "SUPERADMIN" || r.role === "ADMIN" ? "bg-brand/10 text-brand" : "bg-slate-100 text-slate-700")}>{r.roleName}</span> : <span className={cn(pill, "bg-amber-100 text-amber-800")}>No role</span>,
    },
    {
      key: "branches", header: "Location", hideBelow: "lg", width: "w-[20%]",
      cell: (r) => r.branches.length === 0 ? <span className="text-xs italic text-slate-400">None</span> : (
        <span className="inline-flex items-start gap-1.5 text-slate-700"><MapPin className="mt-0.5 size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="break-words">{r.branches.map((b) => b.name).join(", ")}</span></span>
      ),
    },
    {
      key: "status", header: "Status", sortable: true, hideBelow: "sm", width: "w-40",
      cell: (r) => (
        <div className="space-y-1">
          <span className={cn(pill, r.locked ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700")}>{r.locked ? <Lock className="mr-1 size-3" aria-hidden /> : <LockOpen className="mr-1 size-3" aria-hidden />}{r.locked ? "Locked" : "Unlocked"}</span>
          {(!r.loginAllowed || !r.employeeActive) && <p className="text-xs text-slate-500">{!r.employeeActive ? "Employee inactive" : "Sign-in blocked"}</p>}
          {r.locked && r.lockedAt && <p className="text-xs text-slate-500">since {when(r.lockedAt)}</p>}
        </div>
      ),
    },
    {
      key: "lastLogin", header: "Last sign-in", sortable: true, hideBelow: "xl", width: "w-44",
      cell: (r) => r.lastLoginAt ? <span className="inline-flex items-center gap-1.5 text-xs text-slate-600"><Clock className="size-3.5 text-slate-400" aria-hidden />{when(r.lastLoginAt)}</span> : <span className="text-xs italic text-slate-400">Never</span>,
    },
    {
      key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-48 sm:w-[26rem]",
      cell: (r) => (
        <div className="flex justify-end gap-1.5">
<Can page="users" op="lock">
          {r.locked
            ? <button type="button" onClick={() => setAction({ kind: "unlock", user: r })} className={btnSmall} aria-label={`Unlock ${r.name}`}><LockOpen className="size-3.5" /> <span className="hidden sm:inline">Unlock</span></button>
            : <button type="button" onClick={() => setAction({ kind: "lock", user: r })} className={cn(btnSmall, "text-red-600 ring-red-200 hover:bg-red-50")} aria-label={`Lock ${r.name}`}><Lock className="size-3.5" /> <span className="hidden sm:inline">Lock</span></button>}
          </Can>
          {/* only the Superadmin has the "permissions" permission, which is not in the catalog: nobody else can be given it */}
          <Can page="permissions" op="edit"><Link href={`/admin/role/users/${r.ref}/permissions`} prefetch={false} className={btnSmall} aria-label={`Permissions of ${r.name}`}><ShieldCheck className="size-3.5" /> <span className="hidden sm:inline">Permissions</span></Link></Can>
<Can page="users" op="reset"><button type="button" onClick={() => setAction({ kind: "reset", user: r })} className={btnSmall} aria-label={`Reset password of ${r.name}`}><KeyRound className="size-3.5" /> <span className="hidden sm:inline">Reset password</span></button></Can>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="User Management" description="Every user with their type, location and lock state. Lock or unlock an account, or reset a password." />
      <ServerDataTable<UserRow>
        queryKey="users"
        endpoint="/users"
        transformRows={addRefs}
        columns={columns}
        rowKey={(r) => r.id}
        defaultSort="name"
        extra={extra}
        searchPlaceholder="Search by name, mobile, code, email, type or location…"
        emptyTitle="No users found"
        emptyHint="Users are created from Employee List."
        toolbar={
          <>
            <select value={userType} onChange={(e) => setUserType(e.target.value)} aria-label="User type" className={select}>
              <option value="">All user types</option>
              {(options?.userTypes ?? []).map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)} aria-label="Location" className={select}>
              <option value="">All locations</option>
              {(options?.branches ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" className={select}>
              <option value="">Locked and unlocked</option>
              <option value="unlocked">Unlocked</option>
              <option value="locked">Locked</option>
            </select>
          </>
        }
      />
      <UserActionDialog action={action} options={options} onClose={() => setAction(null)} />
    </>
  );
}
