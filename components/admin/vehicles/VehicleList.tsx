"use client";

import Link from "next/link";
import { Can } from "@/components/admin/auth/Can";
import { useState } from "react";
import { CarFront, Eye, Pencil, Plus, TriangleAlert, UserRound } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { SavedBanner } from "@/components/admin/ui/SavedBanner";
import { btnPrimary, btnSmall } from "@/components/admin/ui/buttons";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import type { DocStatus, VehicleRow } from "@/lib/admin/vehicles";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/format";
import { withRefs } from "@/lib/utils/idToken";
import { VEHICLES_HREF } from "./VehicleForm";
import { VehicleViewModal } from "./VehicleViewModal";

const NotProvided = () => <span className="text-xs italic text-slate-400">Not provided</span>;
const addRefs = withRefs("vehicle"); // each row gets `ref`, the encrypted id used in its Edit link
const pill = "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";
const TONE: Record<DocStatus, string> = { valid: "text-slate-500", expiring: "font-semibold text-amber-700", expired: "font-semibold text-red-600" };

/** What the Documents column says: the document that ends first and when. */
function docLine(r: VehicleRow) {
  const when = formatDate(r.docDate);
  return r.docStatus === "expired" ? `${r.docLabel} expired ${when}` : r.docStatus === "expiring" ? `${r.docLabel} expires ${when}` : `All valid · next ${r.docLabel} ${when}`;
}

/** Photo thumbnail from the authenticated API; a car icon when there is no photo or it is missing on the server. */
function Thumb({ row }: { row: VehicleRow }) {
  const [failed, setFailed] = useState(false);
  const box = "h-10 w-14 shrink-0 rounded-lg";
  return row.hasImage && !failed ? (
    // eslint-disable-next-line @next/next/no-img-element -- same-origin API image with the session cookie
    <img src={`/api/vehicles/${row.id}/files/image?v=${row.imageV}`} alt="" loading="lazy" onError={() => setFailed(true)} className={cn(box, "object-cover ring-1 ring-slate-200")} />
  ) : (
    <span className={cn(box, "grid place-items-center bg-brand/10 text-brand")} aria-hidden><CarFront className="size-5" /></span>
  );
}

export function VehicleList() {
  const [viewing, setViewing] = useState<VehicleRow | null>(null);

  const columns: Column<VehicleRow>[] = [
    {
      key: "carNo", header: "Vehicle", sortable: true, width: "sm:w-[26%]",
      cell: (r) => (
        <div className="flex items-center gap-3">
          <Thumb row={r} />
          <div className="min-w-0">
            <p className="truncate font-mono text-sm font-bold tracking-wider text-slate-900">{r.carNo}</p>
            <p className="truncate text-xs text-slate-500">{[r.vehicleType?.trim(), r.fuelType].filter(Boolean).join(" · ") || "—"}</p>
            {/* phones hide the Documents column, so its status is shown here instead */}
            <p className={cn("flex items-center gap-1 text-xs sm:hidden", TONE[r.docStatus])}>{r.docStatus !== "valid" && <TriangleAlert className="size-3 shrink-0" aria-hidden />}<span className="truncate">{docLine(r)}</span></p>
          </div>
        </div>
      ),
    },
    { key: "ownerName", header: "Owner", sortable: true, sortKey: "owner", hideBelow: "lg", width: "w-[16%]", cell: (r) => <span className="block truncate text-slate-800">{r.ownerName || <NotProvided />}</span> },
    {
      key: "driverName", header: "Driver", sortable: true, sortKey: "driver", hideBelow: "md", width: "w-[16%]",
      cell: (r) => (r.driverName ? <span className="flex items-center gap-1.5 text-slate-800"><UserRound className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.driverName}</span></span> : <span className="text-xs italic text-slate-400">No driver</span>),
    },
    {
      key: "docs", header: "Documents", sortable: true, sortKey: "docs", hideBelow: "sm", width: "w-[24%]",
      cell: (r) => (
        <div className="space-y-1">
          <span className={cn(pill, r.docStatus === "valid" ? "bg-emerald-100 text-emerald-700" : r.docStatus === "expiring" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-700")}>
            {r.docStatus !== "valid" && <TriangleAlert className="mr-1 size-3" aria-hidden />}
            {r.docStatus === "valid" ? "Valid" : r.docStatus === "expiring" ? `${r.expiringDocs + r.expiredDocs} expiring` : `${r.expiredDocs} expired`}
          </span>
          <p className={cn("truncate text-xs", TONE[r.docStatus])}>{docLine(r)}</p>
        </div>
      ),
    },
    { key: "branchName", header: "Branch", sortable: true, sortKey: "branch", hideBelow: "xl", width: "w-[12%]", cell: (r) => <span className="block truncate text-slate-700">{r.branchName ?? "—"}</span> },
    { key: "status", header: "Status", sortable: true, hideBelow: "sm", width: "w-28", cell: (r) => <span className={cn(pill, r.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{r.active ? "Active" : "Inactive"}</span> },
    {
      key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-28 sm:w-44",
      cell: (r) => (
        <div className="flex justify-end gap-1.5">
          <button type="button" onClick={() => setViewing(r)} className={btnSmall} title="View" aria-label={`View ${r.carNo}`}><Eye className="size-3.5" /> <span className="hidden sm:inline">View</span></button>
          <Can page="vehicles" op="edit"><Link href={`${VEHICLES_HREF}/${r.ref}/edit`} prefetch={false} className={btnSmall} title="Edit" aria-label={`Edit ${r.carNo}`}><Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span></Link></Can>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Vehicle Details"
        description="Vehicles, their drivers and document validity"
        actions={<Can page="vehicles" op="add"><Link href={`${VEHICLES_HREF}/new`} prefetch={false} className={btnPrimary}><Plus className="size-4" /> Add vehicle</Link></Can>}
      />
      <SavedBanner messages={{ created: "Vehicle added successfully.", updated: "Vehicle details saved." }} />
      <ServerDataTable<VehicleRow>
        queryKey="vehicles"
        endpoint="/vehicles"
        transformRows={addRefs}
        columns={columns}
        rowKey={(r) => r.id}
        defaultSort="carNo"
        searchPlaceholder="Search by registration no., owner, driver, type, chassis…"
        emptyTitle="No vehicles yet"
        emptyHint="Vehicles you add will appear here."
      />
      <VehicleViewModal row={viewing} onClose={() => setViewing(null)} />
    </>
  );
}
