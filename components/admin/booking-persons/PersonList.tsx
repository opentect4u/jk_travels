"use client";

import Link from "next/link";
import { Can } from "@/components/admin/auth/Can";
import { Mail, MapPin, Pencil, Phone, Plus, UserRound } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { SavedBanner } from "@/components/admin/ui/SavedBanner";
import { btnPrimary, btnSmall } from "@/components/admin/ui/buttons";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import type { PersonRow } from "@/lib/admin/bookingPersons";
import { cn } from "@/lib/utils/cn";
import { initialsOf } from "@/lib/utils/format";
import { withRefs } from "@/lib/utils/idToken";
import { PERSONS_HREF } from "./PersonForm";

const addRefs = withRefs("booking-person"); // each row gets `ref`, the encrypted id used in its Edit link
const pill = "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";

const columns: Column<PersonRow>[] = [
  {
    key: "name", header: "Person", sortable: true, width: "sm:w-[26%]",
    cell: (r) => (
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand/10 text-sm font-bold text-brand" aria-hidden>{initialsOf(r.name) || <UserRound className="size-5" />}</span>
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{r.name}</p>
          <p className="truncate text-xs text-slate-500 lg:hidden">{r.customerName} · {r.divisionName}</p>
          <p className="flex items-center gap-1.5 text-xs text-slate-500 md:hidden"><Phone className="size-3" aria-hidden />{r.mobile}</p>
        </div>
      </div>
    ),
  },
  {
    key: "contact", header: "Contact", sortable: true, hideBelow: "md", width: "w-[22%]",
    cell: (r) => (
      <div className="space-y-1">
        <p className="flex items-center gap-2 text-slate-800"><Phone className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.mobile}</span></p>
        {r.email && <p className="flex items-center gap-2 text-xs text-slate-500"><Mail className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.email}</span></p>}
      </div>
    ),
  },
  { key: "customerName", header: "Customer", sortable: true, sortKey: "customer", hideBelow: "lg", width: "w-[22%]", cell: (r) => <span className="line-clamp-2 text-slate-700">{r.customerName}</span> },
  { key: "divisionName", header: "Division", sortable: true, sortKey: "division", hideBelow: "lg", width: "w-[16%]", cell: (r) => <span className="line-clamp-2 text-slate-700">{r.divisionName}</span> },
  { key: "branchName", header: "Branch", sortable: true, sortKey: "branch", hideBelow: "xl", width: "w-[12%]", cell: (r) => <span className="inline-flex items-center gap-1.5 text-slate-700"><MapPin className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.branchName ?? "—"}</span></span> },
  { key: "status", header: "Status", sortable: true, hideBelow: "sm", width: "w-28", cell: (r) => <span className={cn(pill, r.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{r.active ? "Active" : "Inactive"}</span> },
  {
    key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-20 sm:w-28",
    cell: (r) => <div className="flex justify-end"><Can page="booking-persons" op="edit"><Link href={`${PERSONS_HREF}/${r.ref}/edit`} prefetch={false} className={btnSmall} title="Edit" aria-label={`Edit ${r.name}`}><Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span></Link></Can></div>,
  },
];

export function PersonList() {
  return (
    <>
      <PageHeader
        title="Booking Person Details"
        description="The people of each customer division who make bookings"
        actions={<Can page="booking-persons" op="add"><Link href={`${PERSONS_HREF}/new`} prefetch={false} className={btnPrimary}><Plus className="size-4" /> Add booking person</Link></Can>}
      />
      <SavedBanner messages={{ created: (p) => (Number(p.get("n")) > 1 ? `${p.get("n")} booking persons added successfully.` : "Booking person added successfully."), updated: "Booking person details saved." }} />
      <ServerDataTable<PersonRow>
        queryKey="booking-persons"
        endpoint="/booking-persons"
        transformRows={addRefs}
        columns={columns}
        rowKey={(r) => r.id}
        defaultSort="customer"
        searchPlaceholder="Search by name, contact, customer, division, branch…"
        emptyTitle="No booking persons yet"
        emptyHint="People you add will appear here."
      />
    </>
  );
}
