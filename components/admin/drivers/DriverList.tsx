"use client";

import Link from "next/link";
import { Can } from "@/components/admin/auth/Can";
import { useState } from "react";
import { Clock, Eye, Mail, MapPin, Pencil, Phone, Plus, TriangleAlert } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { SavedBanner } from "@/components/admin/ui/SavedBanner";
import { btnPrimary, btnSmall } from "@/components/admin/ui/buttons";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import type { DriverRow } from "@/lib/admin/drivers";
import { cn } from "@/lib/utils/cn";
import { formatDate, initialsOf, normalizeTime } from "@/lib/utils/format";
import { withRefs } from "@/lib/utils/idToken";
import { DRIVERS_HREF } from "./DriverForm";
import { DriverViewModal } from "./DriverViewModal";

const NotProvided = () => <span className="text-xs italic text-slate-400">Not provided</span>;
const addRefs = withRefs("driver"); // each row gets `ref`, the encrypted id used in its Edit link
const pill = "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";

/** Photo thumbnail from the authenticated API; initials when there is no photo or it is missing on the server. */
function Avatar({ row }: { row: DriverRow }) {
  const [failed, setFailed] = useState(false);
  const box = "size-10 shrink-0 rounded-xl";
  return row.hasImage && !failed ? (
    // eslint-disable-next-line @next/next/no-img-element -- same-origin API image with the session cookie
    <img src={`/api/drivers/${row.id}/files/image?v=${row.imageV}`} alt="" loading="lazy" onError={() => setFailed(true)} className={cn(box, "object-cover ring-1 ring-slate-200")} />
  ) : (
    <span className={cn(box, "grid place-items-center bg-brand/10 text-sm font-bold text-brand")} aria-hidden>{initialsOf(row.name)}</span>
  );
}

const LICENCE_TONE = { valid: "text-slate-500", expiring: "font-semibold text-amber-700", expired: "font-semibold text-red-600" } as const;

export function DriverList() {
  const [viewing, setViewing] = useState<DriverRow | null>(null);

  const columns: Column<DriverRow>[] = [
    {
      key: "name", header: "Driver", sortable: true, width: "sm:w-[24%]",
      cell: (r) => (
        <div className="flex items-center gap-3">
          <Avatar row={r} />
          <div className="min-w-0">
            <p className="truncate font-semibold text-slate-900">{r.name}</p>
            <p className="truncate text-xs text-slate-500">{r.gender === "M" ? "Male" : "Female"}</p>
            {/* phones hide the Licence column, so its status is shown here instead */}
            <p className={cn("flex items-center gap-1 text-xs sm:hidden", LICENCE_TONE[r.licenceStatus])}>{r.licenceStatus !== "valid" && <TriangleAlert className="size-3 shrink-0" aria-hidden />}{r.licenceStatus === "expired" ? "Licence expired" : r.licenceStatus === "expiring" ? "Licence expiring" : "Licence valid"}</p>
          </div>
        </div>
      ),
    },
    {
      key: "mobile", header: "Contact", sortable: true, hideBelow: "md", width: "w-[20%]",
      cell: (r) => (
        <div className="space-y-1">
          <p className="flex items-center gap-2 text-slate-800"><Phone className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.mobile}</span></p>
          {r.email ? <p className="flex items-center gap-2 text-xs text-slate-500"><Mail className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.email}</span></p> : r.mobile2 ? <p className="pl-5 text-xs text-slate-500">{r.mobile2}</p> : null}
        </div>
      ),
    },
    {
      key: "dlNo", header: "Licence", sortable: true, hideBelow: "sm", width: "sm:w-[22%]",
      cell: (r) => (
        <div className="space-y-0.5">
          <p className="truncate font-mono text-xs font-semibold tracking-wide text-slate-800">{r.dlNo || <NotProvided />}</p>
          <p className={cn("flex items-center gap-1 text-xs", LICENCE_TONE[r.licenceStatus])}>
            {r.licenceStatus !== "valid" && <TriangleAlert className="size-3 shrink-0" aria-hidden />}
            {r.licenceStatus === "expired" ? "Expired " : r.licenceStatus === "expiring" ? "Expires " : "Valid till "}{formatDate(r.dlExpire)}
          </p>
        </div>
      ),
    },
    {
      key: "dutyStart", header: "Duty hours", sortable: true, hideBelow: "lg", width: "w-[13%]",
      cell: (r) => (r.startTime && r.endTime ? <span className="inline-flex items-center gap-1.5 text-slate-700"><Clock className="size-3.5 text-slate-400" aria-hidden />{normalizeTime(r.startTime)} – {normalizeTime(r.endTime)}</span> : <NotProvided />),
    },
    { key: "branchName", header: "Branch", sortable: true, sortKey: "branch", hideBelow: "xl", width: "w-[14%]", cell: (r) => <span className="inline-flex items-center gap-1.5 text-slate-700"><MapPin className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.branchName ?? "—"}</span></span> },
    { key: "status", header: "Status", sortable: true, hideBelow: "sm", width: "w-28", cell: (r) => <span className={cn(pill, r.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{r.active ? "Active" : "Inactive"}</span> },
    {
      key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-28 sm:w-44",
      cell: (r) => (
        <div className="flex justify-end gap-1.5">
          <button type="button" onClick={() => setViewing(r)} className={btnSmall} title="View" aria-label={`View ${r.name}`}><Eye className="size-3.5" /> <span className="hidden sm:inline">View</span></button>
          <Can page="drivers" op="edit"><Link href={`${DRIVERS_HREF}/${r.ref}/edit`} prefetch={false} className={btnSmall} title="Edit" aria-label={`Edit ${r.name}`}><Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span></Link></Can>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Driver Details"
        description="Drivers, their licences and duty hours"
        actions={<Can page="drivers" op="add"><Link href={`${DRIVERS_HREF}/new`} prefetch={false} className={btnPrimary}><Plus className="size-4" /> Add driver</Link></Can>}
      />
      <SavedBanner messages={{ created: "Driver added successfully.", updated: "Driver details saved." }} />
      <ServerDataTable<DriverRow>
        queryKey="drivers"
        endpoint="/drivers"
        transformRows={addRefs}
        columns={columns}
        rowKey={(r) => r.id}
        defaultSort="name"
        searchPlaceholder="Search by name, mobile, licence, Aadhar, PAN, branch…"
        emptyTitle="No drivers yet"
        emptyHint="Drivers you add will appear here."
      />
      <DriverViewModal row={viewing} onClose={() => setViewing(null)} />
    </>
  );
}
