"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CalendarRange, Eye, MapPin, Pencil, Phone, Printer, Truck } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline, btnPrimary, btnSmall } from "@/components/admin/ui/buttons";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { RateCard } from "@/components/admin/reports/SupplierRateView";
import { useRateCard, useRateSetFilters, type RateSetListRow } from "@/lib/admin/supplierRateView";
import { openAgreementFile } from "@/lib/admin/supplierRates";
import { useSupplier } from "@/lib/admin/suppliers";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { cn } from "@/lib/utils/cn";
import { formatDate, formatMoney } from "@/lib/utils/format";
import { encodeId } from "@/lib/utils/idToken";
import { PERIOD_STYLE } from "./AgreementList";

const RATES_HREF = "/admin/master/supplier-rates";
// each row gets the encrypted ids used in its Edit link (the agreement and the rate set)
const addRefs = async (rows: RateSetListRow[]) => Promise.all(rows.map(async (r) => ({ ...r, ref: await encodeId("supplier-rate", r.id), agreementRef: await encodeId("supplier-agreement", r.agreementId) })));
const select = "h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700 outline-none transition focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20";

/** The full rate card of one row, with Print. */
function RateCardModal({ row, onClose }: { row: RateSetListRow | null; onClose: () => void }) {
  const card = useRateCard(row ? String(row.agreementId) : "", row ? String(row.cityId) : "", row ? String(row.vehicleTypeId) : "");
  const [copyError, setCopyError] = useState<string | null>(null);
  return (
    <Modal
      open={Boolean(row)} onClose={onClose} size="xl" title={row ? `${row.supplierName} · ${row.vehicleType} · ${row.city}` : "Rate card"}
      actions={<button type="button" onClick={() => window.print()} disabled={!card.data} className={cn(btnPrimary, "h-9")}><Printer className="size-4" /> Print</button>}
    >
      {card.isPending ? <div className="h-72 animate-pulse bg-slate-50" aria-busy aria-label="Loading rates" />
        : card.error || !card.data ? <p role="alert" className="px-6 py-12 text-center text-sm font-medium text-slate-600">{card.error?.message ?? "Could not load the rates."}</p>
        : <RateCard data={card.data} copyError={copyError} onOpenCopy={() => { setCopyError(null); openAgreementFile(card.data.agreement.id).catch((e: Error) => setCopyError(e.message)); }} />}
    </Modal>
  );
}

/** /admin/master/supplier-rate-details : every rate set of every supplier agreement in one filterable, paged table. */
export function RateDetailsList() {
  const [vehicleTypeId, setVehicleTypeId] = useState("");
  const [period, setPeriod] = useState("");
  const [viewing, setViewing] = useState<RateSetListRow | null>(null);
  const filters = useRateSetFilters().data;
  // opened from a supplier's action menu: ?supplier=<encrypted supplier id> shows only that supplier's rates
  const supplierToken = useSearchParams().get("supplier");
  const decoded = useDecodedId("supplier", supplierToken ?? "");
  const supplierId = supplierToken ? decoded.id : null;
  const supplier = useSupplier(supplierId);
  const extra = useMemo(() => ({ vehicleTypeId, period, supplierId: supplierId ? String(supplierId) : "" }), [vehicleTypeId, period, supplierId]);

  const columns: Column<RateSetListRow>[] = [
    {
      key: "supplier", header: "Supplier", sortable: true, width: "sm:w-[22%]",
      cell: (r) => (
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand" aria-hidden><Truck className="size-5" /></span>
          <div className="min-w-0">
            <p className="truncate font-semibold text-slate-900">{r.supplierName}</p>
            <p className="truncate text-xs text-slate-500">{r.owner}</p>
            <p className="truncate text-xs text-slate-500 md:hidden">{r.vehicleType} · {r.city}</p>
          </div>
        </div>
      ),
    },
    {
      key: "contact", header: "Contact", hideBelow: "xl", width: "w-[13%]",
      cell: (r) => (
        <div className="space-y-0.5 text-xs">
          <p className="flex items-center gap-1.5 text-slate-800"><Phone className="size-3.5 text-slate-400" aria-hidden />{r.mobile}</p>
          {r.mobile2 && <p className="pl-5 text-slate-500">{r.mobile2}</p>}
        </div>
      ),
    },
    {
      key: "vehicle", header: "Vehicle · City", sortable: true, hideBelow: "md", width: "w-[18%]",
      cell: (r) => (
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{r.vehicleType}</p>
          <p className="flex items-center gap-1.5 truncate text-xs text-slate-500"><MapPin className="size-3.5 shrink-0 text-slate-400" aria-hidden />{r.city}{r.state ? `, ${r.state}` : ""}</p>
        </div>
      ),
    },
    {
      key: "from", header: "Contract", sortable: true, hideBelow: "sm", width: "w-[17%]",
      cell: (r) => (
        <div className="space-y-1">
          <p className="flex items-center gap-1.5 text-xs text-slate-800"><CalendarRange className="size-3.5 shrink-0 text-slate-400" aria-hidden />{formatDate(r.fromDate)} – {formatDate(r.toDate)}</p>
          <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold", PERIOD_STYLE[r.period].cls)}>{PERIOD_STYLE[r.period].label}</span>
        </div>
      ),
    },
    {
      key: "minRate", header: "Duty chart", sortable: true, hideBelow: "lg", width: "w-[11%]",
      cell: (r) => (
        <div>
          <p className="font-bold tabular-nums text-slate-900">{r.duties} <span className="text-xs font-medium text-slate-500">{r.duties === 1 ? "duty" : "duties"}</span></p>
          <p className="text-xs text-slate-500">{r.minRate === null ? "—" : `from ${formatMoney(r.minRate)}`}</p>
        </div>
      ),
    },
    {
      key: "overTime", header: "Allowances", sortable: true, hideBelow: "xl", width: "w-[14%]",
      cell: (r) => (
        <dl className="space-y-0.5 text-xs text-slate-600 tabular-nums">
          <div className="flex justify-between gap-3"><dt>Overtime / hr</dt><dd className="font-semibold text-slate-800">{formatMoney(r.overTime)}</dd></div>
          <div className="flex justify-between gap-3"><dt>Night</dt><dd className="font-semibold text-slate-800">{formatMoney(r.night)}</dd></div>
          <div className="flex justify-between gap-3"><dt>Overnight</dt><dd className="font-semibold text-slate-800">{formatMoney(r.outstationOvernight)}</dd></div>
        </dl>
      ),
    },
    {
      key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-24 sm:w-44",
      cell: (r) => (
        <div className="flex justify-end gap-1.5">
          <button type="button" onClick={() => setViewing(r)} className={btnSmall} title="View the rate card" aria-label={`View rates of ${r.supplierName} ${r.vehicleType} ${r.city}`}><Eye className="size-3.5" /> <span className="hidden sm:inline">View</span></button>
          <Link href={`${RATES_HREF}/${r.agreementRef}/rates/${r.ref}/edit`} prefetch={false} className={btnSmall} title="Edit" aria-label={`Edit rates of ${r.supplierName} ${r.vehicleType} ${r.city}`}><Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span></Link>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={supplierToken ? `Rate Details of ${supplier.data?.name ?? "supplier"}` : "Supplier Rate Details"}
        description={supplierToken ? "Rate sets of this supplier's agreements: vehicle, city, contract and allowances" : "Every rate set of every supplier agreement: vehicle, city, contract and allowances"}
        actions={supplierToken ? <Link href="/admin/master/suppliers" className={btnOutline}>Back to suppliers</Link> : <Link href={RATES_HREF} className={btnOutline}>Supplier agreements</Link>}
      />
      <ServerDataTable<RateSetListRow>
        queryKey="supplier-rate-sets"
        endpoint="/supplier-rate-view/sets"
        transformRows={addRefs}
        extra={extra}
        enabled={!supplierToken || decoded.id !== null}
        columns={columns}
        rowKey={(r) => r.id}
        defaultSort="from"
        defaultDir="desc"
        searchPlaceholder="Search by supplier, owner, contact, city, vehicle…"
        emptyTitle="No rates found"
        emptyHint="Rates are added inside a supplier agreement. Try clearing the filters."
        toolbar={
          <>
            <select value={vehicleTypeId} onChange={(e) => setVehicleTypeId(e.target.value)} aria-label="Filter by vehicle type" className={select}>
              <option value="">All vehicle types</option>
              {(filters?.vehicleTypes ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
            <select value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Filter by contract" className={select}>
              <option value="">All contracts</option>
              <option value="current">Running</option>
              <option value="upcoming">Starts later</option>
              <option value="expired">Ended</option>
            </select>
          </>
        }
      />
      <RateCardModal row={viewing} onClose={() => setViewing(null)} />
    </>
  );
}
