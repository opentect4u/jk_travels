"use client";

import Link from "next/link";
import { Can } from "@/components/admin/auth/Can";
import { Car, IndianRupee, Link2, Mail, UserRound, MapPin, Pencil, Phone, Plus, Truck } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { SavedBanner } from "@/components/admin/ui/SavedBanner";
import { btnPrimary, btnSmall } from "@/components/admin/ui/buttons";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { ActionMenu, type ActionItem } from "@/components/admin/ui/ActionMenu";
import type { SupplierRow } from "@/lib/admin/suppliers";
import { cn } from "@/lib/utils/cn";
import { withRefs } from "@/lib/utils/idToken";
import { SUPPLIERS_HREF } from "./SupplierForm";

const addRefs = withRefs("supplier"); // each row gets `ref`, the encrypted id used in its Edit link
const pill = "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";
const n = (v: number) => v.toLocaleString("en-IN");

/** The "Manage" menu of a supplier row: its drivers and vehicles. */
const manageItems = (r: SupplierRow): ActionItem[] => [
  { label: "Drivers List", href: `${SUPPLIERS_HREF}/${r.ref}/drivers`, icon: <UserRound className="size-4" />, count: r.drivers, perm: { page: "supplier-drivers" } },
  { label: "Vehicles", href: `${SUPPLIERS_HREF}/${r.ref}/vehicles`, icon: <Car className="size-4" />, count: r.vehicles, perm: { page: "supplier-vehicles" } },
];

const columns: Column<SupplierRow>[] = [
  {
    key: "name", header: "Supplier", sortable: true, width: "sm:w-[26%]",
    cell: (r) => (
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand" aria-hidden><Truck className="size-5" /></span>
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{r.name}</p>
          <p className="truncate text-xs text-slate-500">{r.owner}</p>
          <p className="flex flex-wrap items-center gap-x-2 text-xs sm:hidden"><span className={r.active ? "text-emerald-600" : "text-slate-500"}>{r.active ? "Active" : "Inactive"}</span>{r.isCustomer && <span className="text-brand">· Also a customer</span>}</p>
        </div>
      </div>
    ),
  },
  {
    key: "contact", header: "Contact", sortable: true, hideBelow: "md", width: "w-[19%]",
    cell: (r) => (
      <div className="space-y-1">
        <p className="flex items-center gap-2 text-slate-800"><Phone className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.mobile}</span></p>
        {r.email ? <p className="flex items-center gap-2 text-xs text-slate-500"><Mail className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.email}</span></p> : r.mobile2 ? <p className="pl-5 text-xs text-slate-500">{r.mobile2}</p> : null}
      </div>
    ),
  },
  {
    key: "type", header: "Type", sortable: true, hideBelow: "sm", width: "w-[18%]",
    cell: (r) => r.isCustomer ? (
      <div className="min-w-0 space-y-1"><span className={cn(pill, "bg-brand/10 text-brand")}><Link2 className="mr-1 size-3.5" aria-hidden />With Customer</span>{r.customerName && <p className="truncate text-xs text-slate-500">{r.customerName}</p>}</div>
    ) : <span className={cn(pill, "bg-slate-100 text-slate-700")}>Supplier only</span>,
  },
  {
    key: "vehicles", header: "Fleet", sortable: true, hideBelow: "lg", width: "w-36",
    cell: (r) => (
      <div>
        <p className={cn("text-base font-bold tabular-nums", r.vehicles === 0 ? "text-slate-300" : "text-slate-900")}>{n(r.vehicles)} <span className="text-xs font-medium text-slate-500">vehicles</span></p>
        <p className="text-xs text-slate-500">{n(r.drivers)} drivers · {n(r.agreements)} agreements</p>
      </div>
    ),
  },
  { key: "branchName", header: "Branch", sortable: true, sortKey: "branch", hideBelow: "xl", width: "w-[12%]", cell: (r) => <span className="inline-flex items-center gap-1.5 text-slate-700"><MapPin className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.branchName ?? "—"}</span></span> },
  { key: "status", header: "Status", sortable: true, hideBelow: "sm", width: "w-28", cell: (r) => <span className={cn(pill, r.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{r.active ? "Active" : "Inactive"}</span> },
  {
    key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-40 sm:w-64",
    cell: (r) => (
      <div className="flex justify-end gap-1.5">
        <Can page="suppliers" op="edit"><Link href={`${SUPPLIERS_HREF}/${r.ref}/edit`} prefetch={false} className={btnSmall} title="Edit" aria-label={`Edit ${r.name}`}><Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span></Link></Can>
        <Can page="supplier-rates"><Link href={`/admin/master/supplier-rates?supplier=${r.ref}`} prefetch={false} className={btnSmall} title={`Rates of ${r.name}`} aria-label={`Rates of ${r.name}`}><IndianRupee className="size-3.5" /> <span className="hidden sm:inline">Rate</span></Link></Can>
        <ActionMenu items={manageItems(r)} ariaLabel={`Drivers and vehicles of ${r.name}`} />
      </div>
    ),
  },
];

export function SupplierList() {
  return (
    <>
      <PageHeader
        title="Suppliers Details"
        description="Vehicle and driver suppliers, and the ones that are also your customers"
        actions={<Can page="suppliers" op="add"><Link href={`${SUPPLIERS_HREF}/new`} prefetch={false} className={btnPrimary}><Plus className="size-4" /> Add supplier</Link></Can>}
      />
      <SavedBanner messages={{ created: "Supplier added successfully.", updated: "Supplier details saved." }} />
      <ServerDataTable<SupplierRow>
        queryKey="suppliers"
        endpoint="/suppliers"
        transformRows={addRefs}
        columns={columns}
        rowKey={(r) => r.id}
        defaultSort="name"
        searchPlaceholder="Search by supplier, owner, contact, customer, bank, branch…"
        emptyTitle="No suppliers yet"
        emptyHint="Suppliers you add will appear here."
      />
    </>
  );
}
