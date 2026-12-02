"use client";

import Link from "next/link";
import { Can } from "@/components/admin/auth/Can";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { RateCardPage } from "./RateCardPage";
import { CalendarRange, FileText, IndianRupee, MapPin, Pencil, Plus } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { SavedBanner } from "@/components/admin/ui/SavedBanner";
import { btnPrimary, btnSmall } from "@/components/admin/ui/buttons";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { openAgreementFile, type AgreementRow, type Period } from "@/lib/admin/divisionRates";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/format";
import { withRefs } from "@/lib/utils/idToken";
import { RATES_HREF } from "./AgreementForm";

const addRefs = withRefs("agreement"); // each row gets `ref`, the encrypted id used in its links
const pill = "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";
export const PERIOD_STYLE: Record<Period, { label: string; cls: string }> = {
  current: { label: "Running", cls: "bg-emerald-100 text-emerald-700" },
  upcoming: { label: "Starts later", cls: "bg-sky-100 text-sky-700" },
  expired: { label: "Ended", cls: "bg-slate-200 text-slate-600" },
};

/** /admin/master/division-rates : the plain agreement list. With ?division=<encrypted division id> (the Rate button of Division Details) the rate card screen opens instead. */
export function AgreementList() {
  const divisionToken = useSearchParams().get("division");
  return divisionToken ? <RateCardPage divisionToken={divisionToken} /> : <AllAgreements />;
}

function AllAgreements() {
  const [fileError, setFileError] = useState<string | null>(null);

  const columns: Column<AgreementRow>[] = [
    {
      key: "customer", header: "Customer · Division", sortable: true, width: "sm:w-[28%]",
      cell: (r) => (
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand" aria-hidden><IndianRupee className="size-5" /></span>
          <div className="min-w-0">
            <p className="truncate font-semibold text-slate-900">{r.customerName}</p>
            <p className="truncate text-xs text-slate-500">{r.divisionName}</p>
            <p className="text-xs text-slate-500 sm:hidden">{formatDate(r.fromDate)} – {formatDate(r.toDate)}</p>
          </div>
        </div>
      ),
    },
    {
      key: "from", header: "Period", sortable: true, hideBelow: "sm", width: "w-[22%]",
      cell: (r) => (
        <div className="space-y-1">
          <p className="flex items-center gap-2 text-slate-800"><CalendarRange className="size-3.5 shrink-0 text-slate-400" aria-hidden />{formatDate(r.fromDate)} – {formatDate(r.toDate)}</p>
          <span className={cn(pill, PERIOD_STYLE[r.period].cls)}>{PERIOD_STYLE[r.period].label}</span>
        </div>
      ),
    },
    {
      key: "rates", header: "Rate sets", sortable: true, hideBelow: "md", width: "w-36",
      cell: (r) => (
        <div>
          <p className={cn("text-base font-bold tabular-nums", r.rateSets === 0 ? "text-slate-300" : "text-slate-900")}>{r.rateSets.toLocaleString("en-IN")}</p>
          <p className="text-xs text-slate-500">{r.cities} {r.cities === 1 ? "city" : "cities"}</p>
        </div>
      ),
    },
    {
      key: "copy", header: "Copy", hideBelow: "lg", width: "w-24",
      cell: (r) => r.hasCopy
        ? <button type="button" onClick={() => { setFileError(null); openAgreementFile(r.id).catch((e: Error) => setFileError(e.message)); }} className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline" title="Open the signed copy"><FileText className="size-4" aria-hidden />Open</button>
        : <span className="text-xs italic text-slate-400">None</span>,
    },
    { key: "branchName", header: "Branch", sortable: true, sortKey: "branch", hideBelow: "xl", width: "w-[14%]", cell: (r) => <span className="inline-flex items-center gap-1.5 text-slate-700"><MapPin className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.branchName ?? "—"}</span></span> },
    {
      key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-36 sm:w-56",
      cell: (r) => (
        <div className="flex justify-end gap-1.5">
          <Link href={`${RATES_HREF}/${r.ref}/rates`} prefetch={false} className={btnSmall} title="Rates" aria-label={`Rates of ${r.customerName} ${r.divisionName}`}><IndianRupee className="size-3.5" /> Rates</Link>
          <Can page="division-rates" op="edit"><Link href={`${RATES_HREF}/${r.ref}/edit`} prefetch={false} className={btnSmall} title="Edit" aria-label={`Edit agreement of ${r.customerName} ${r.divisionName}`}><Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span></Link></Can>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Division Car Rate Agreement"
        description="Rate agreements of each division, with their rates by city and vehicle"
        actions={<Can page="division-rates" op="add"><Link href={`${RATES_HREF}/new`} prefetch={false} className={btnPrimary}><Plus className="size-4" /> Add agreement</Link></Can>}
      />
      <SavedBanner messages={{ updated: "Agreement saved." }} />
      {fileError && <div role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">{fileError}</div>}
      <ServerDataTable<AgreementRow>
        queryKey="division-rates"
        endpoint="/division-rates"
        transformRows={addRefs}
        columns={columns}
        rowKey={(r) => r.id}
        defaultSort="period"
        searchPlaceholder="Search by customer, division or branch…"
        emptyTitle="No agreements yet"
        emptyHint="Agreements you add will appear here."
      />
    </>
  );
}
