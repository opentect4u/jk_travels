"use client";

import Link from "next/link";
import { Can } from "@/components/admin/auth/Can";
import { Building2, Layers, Link2, Mail, MapPin, Pencil, Phone, Plus } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { SavedBanner } from "@/components/admin/ui/SavedBanner";
import { btnPrimary, btnSmall } from "@/components/admin/ui/buttons";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import type { CustomerRow } from "@/lib/admin/customers";
import { cn } from "@/lib/utils/cn";
import { withRefs } from "@/lib/utils/idToken";
import { CUSTOMERS_HREF } from "./CustomerForm";

const NotProvided = () => <span className="text-xs italic text-slate-400">Not provided</span>;
const addRefs = withRefs("customer"); // each row gets `ref`, the encrypted id used in its Edit link
const pill = "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";

const columns: Column<CustomerRow>[] = [
  {
    key: "name", header: "Customer", sortable: true, width: "sm:w-[30%]",
    cell: (r) => (
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand" aria-hidden><Building2 className="size-5" /></span>
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{r.name}</p>
          {r.address ? <p className="line-clamp-1 text-xs text-slate-500">{r.address}</p> : null}
          {/* phones hide the Type and Status columns */}
          <p className="flex flex-wrap items-center gap-x-2 text-xs sm:hidden"><span className={r.active ? "text-emerald-600" : "text-slate-500"}>{r.active ? "Active" : "Inactive"}</span>{r.isSupplier && <span className="text-brand">· Also a supplier</span>}</p>
        </div>
      </div>
    ),
  },
  {
    key: "contact", header: "Contact", sortable: true, hideBelow: "md", width: "w-[20%]",
    cell: (r) =>
      r.mobile || r.email ? (
        <div className="space-y-1">
          {r.mobile && <p className="flex items-center gap-2 text-slate-800"><Phone className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.mobile}</span></p>}
          {r.email && <p className="flex items-center gap-2 text-xs text-slate-500"><Mail className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.email}</span></p>}
        </div>
      ) : <NotProvided />,
  },
  {
    key: "type", header: "Type", sortable: true, hideBelow: "sm", width: "w-[20%]",
    cell: (r) =>
      r.isSupplier ? (
        <div className="min-w-0 space-y-1">
          <span className={cn(pill, "bg-brand/10 text-brand")}><Link2 className="mr-1 size-3.5" aria-hidden />With Supplier</span>
          {r.supplierName && <p className="truncate text-xs text-slate-500">{r.supplierName}</p>}
        </div>
      ) : <span className={cn(pill, "bg-slate-100 text-slate-700")}>Customer only</span>,
  },
  {
    key: "divisions", header: "Divisions", sortable: true, hideBelow: "lg", width: "w-28",
    cell: (r) => {
      const inner = <><Layers className="size-3.5 text-slate-400" aria-hidden />{r.divisions.toLocaleString("en-IN")}</>;
      const tone = r.divisions === 0 ? "text-slate-300" : "text-slate-900";
      // opens the division list searched for this customer
      return r.divisions === 0
        ? <span className={cn("inline-flex items-center gap-1.5 font-bold tabular-nums", tone)}>{inner}</span>
        : <Can page="divisions"><Link href={`/admin/master/divisions?customer=${r.ref}`} prefetch={false} title={`Divisions of ${r.name}`} className={cn("inline-flex items-center gap-1.5 font-bold tabular-nums hover:text-brand hover:underline", tone)}>{inner}</Link></Can>;
    },
  },
  { key: "branchName", header: "Branch", sortable: true, sortKey: "branch", hideBelow: "xl", width: "w-[14%]", cell: (r) => <span className="inline-flex items-center gap-1.5 text-slate-700"><MapPin className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.branchName ?? "—"}</span></span> },
  { key: "status", header: "Status", sortable: true, hideBelow: "sm", width: "w-28", cell: (r) => <span className={cn(pill, r.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{r.active ? "Active" : "Inactive"}</span> },
  {
    key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-28 sm:w-52",
    cell: (r) => <div className="flex justify-end gap-1.5"><Can page="divisions"><Link href={`/admin/master/divisions?customer=${r.ref}`} prefetch={false} className={btnSmall} title={`Divisions of ${r.name}`} aria-label={`Divisions of ${r.name}`}><Layers className="size-3.5" /> <span className="hidden sm:inline">Division</span></Link></Can><Can page="customers" op="edit"><Link href={`${CUSTOMERS_HREF}/${r.ref}/edit`} prefetch={false} className={btnSmall} title="Edit" aria-label={`Edit ${r.name}`}><Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span></Link></Can></div>,
  },
];

export function CustomerList() {
  return (
    <>
      <PageHeader
        title="Customer Details"
        description="Companies you bill, and the ones that are also your suppliers"
        actions={<Can page="customers" op="add"><Link href={`${CUSTOMERS_HREF}/new`} prefetch={false} className={btnPrimary}><Plus className="size-4" /> Add customer</Link></Can>}
      />
      <SavedBanner messages={{ created: "Customer added successfully.", updated: "Customer details saved." }} />
      <ServerDataTable<CustomerRow>
        queryKey="customers"
        endpoint="/customers"
        transformRows={addRefs}
        columns={columns}
        rowKey={(r) => r.id}
        defaultSort="name"
        searchPlaceholder="Search by customer, contact, address, supplier, branch…"
        emptyTitle="No customers yet"
        emptyHint="Customers you add will appear here."
      />
    </>
  );
}
