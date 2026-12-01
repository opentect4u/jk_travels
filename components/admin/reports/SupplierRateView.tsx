"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarRange, Clock, FileText, IndianRupee, MapPin, Pencil, Phone, Printer, Search, Truck } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { FormField, SearchableSelect } from "@/components/admin/form/controls";
import { ApiError } from "@/lib/api/client";
import { useRateCard, useRateLookup, type RateCardData } from "@/lib/admin/supplierRateView";
import { openAgreementFile } from "@/lib/admin/supplierRates";
import { cn } from "@/lib/utils/cn";
import { formatDate, formatMoney } from "@/lib/utils/format";
import { encodeId } from "@/lib/utils/idToken";
import { PERIOD_STYLE } from "@/components/admin/supplier-rates/AgreementList";

const RATES_HREF = "/admin/master/supplier-rates";
const rupee = (n: number) => formatMoney(n);

/** One allowance tile. */
function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200">
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">{value}</p>
      {sub && <p className="text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

/** The rate card of one supplier / city / vehicle type: who, the allowances, the duty chart and the fuel rates. Used on the page and in the print dialog. */
export function RateCard({ data, onOpenCopy, copyError }: { data: RateCardData; onOpenCopy?: () => void; copyError?: string | null }) {
  const { agreement: a, supplier: s, set } = data;
  const period = PERIOD_STYLE[a.period];
  return (
    <article className="space-y-5 p-5 print:p-0">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Truck className="size-5 text-brand" aria-hidden />{s?.name ?? a.supplierName}</h2>
          <p className="text-sm text-slate-600">{s?.owner || a.owner}{s?.mobile && <span className="ml-3 inline-flex items-center gap-1.5"><Phone className="size-3.5 text-slate-400" aria-hidden />{s.mobile}{s.mobile2 ? ` / ${s.mobile2}` : ""}</span>}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="inline-flex items-center gap-2 text-slate-700"><CalendarRange className="size-4 text-slate-400" aria-hidden />{formatDate(a.fromDate)} – {formatDate(a.toDate)}</span>
          <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold", period.cls)}>{period.label}</span>
          {a.hasCopy && onOpenCopy && <button type="button" onClick={onOpenCopy} className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline print:hidden"><FileText className="size-4" aria-hidden />Agreement copy</button>}
        </div>
      </header>
      {copyError && <p role="alert" className="text-xs font-medium text-red-600">{copyError}</p>}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl bg-brand/5 px-4 py-3 text-sm ring-1 ring-brand/15">
        <span className="inline-flex items-center gap-2 font-semibold text-slate-900"><MapPin className="size-4 text-brand" aria-hidden />{set.city}{set.state ? `, ${set.state}` : ""}</span>
        <span className="inline-flex items-center gap-2 font-semibold text-slate-900"><Truck className="size-4 text-brand" aria-hidden />{set.vehicleType}</span>
        {set.billingPattern && <span className="text-slate-600">Billing: <span className="font-semibold text-slate-800">{set.billingPattern}</span></span>}
      </div>

      <section aria-labelledby="allowances">
        <h3 id="allowances" className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900"><IndianRupee className="size-4 text-brand" aria-hidden />Allowances</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="Overtime / hour" value={rupee(set.overTime)} />
          <Tile label="Driver daily allowance" value={rupee(set.driverDaily)} />
          <Tile label="Outstation allowance" value={rupee(set.outstation)} />
          <Tile label="Outstation overnight" value={rupee(set.outstationOvernight)} />
          <Tile label="Sunday allowance" value={rupee(set.sunday)} />
          <Tile label="Extra duty allowance" value={rupee(set.extraDuty)} />
          <Tile label="Early start allowance" value={rupee(set.earlyStart)} sub={`Before ${set.earlyStartTime}`} />
          <Tile label="Night allowance" value={rupee(set.night)} sub={`After ${set.nightTime}`} />
        </div>
      </section>

      <section aria-labelledby="chart" className="print-avoid-break">
        <h3 id="chart" className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900"><Clock className="size-4 text-brand" aria-hidden />Duty chart</h3>
        <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr><th className="px-3 py-2.5">Duty type</th><th className="px-3 py-2.5 text-right">Min. hrs</th><th className="px-3 py-2.5 text-right">Min. KM</th><th className="px-3 py-2.5 text-right">Basic rate</th><th className="px-3 py-2.5 text-right">Extra / KM</th><th className="px-3 py-2.5 text-right">Extra / hr</th><th className="px-3 py-2.5 text-right">Next move KM</th><th className="px-3 py-2.5 text-right">Next move hrs</th><th className="px-3 py-2.5">Next move</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {set.duties.map((d) => (
                <tr key={d.dutyType}>
                  <td className="px-3 py-2.5 font-semibold text-slate-900">{d.dutyType}</td>
                  <td className="px-3 py-2.5 text-right">{d.minHr}</td><td className="px-3 py-2.5 text-right">{d.minKm}</td>
                  <td className="px-3 py-2.5 text-right font-semibold">{rupee(d.basicRate)}</td><td className="px-3 py-2.5 text-right">{d.extraKmRate}</td><td className="px-3 py-2.5 text-right">{d.extraHrRate}</td>
                  <td className="px-3 py-2.5 text-right">{d.nextMoveKm}</td><td className="px-3 py-2.5 text-right">{d.nextMoveHr}</td><td className="px-3 py-2.5 font-sans text-slate-700">{d.nextMove || "N/A"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="fuel" className="print-avoid-break">
        <h3 id="fuel" className="mb-2 text-sm font-bold text-slate-900">Fuel rates</h3>
        <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2.5" /> {set.fuel.map((f) => <th key={f.fuelType} className="px-3 py-2.5 text-right">{f.fuelType}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              <tr><td className="px-3 py-2.5 font-semibold text-slate-700">Fuel rate</td>{set.fuel.map((f) => <td key={f.fuelType} className="px-3 py-2.5 text-right">{f.fuelRate}</td>)}</tr>
              <tr><td className="px-3 py-2.5 font-semibold text-slate-700">Vehicle average</td>{set.fuel.map((f) => <td key={f.fuelType} className="px-3 py-2.5 text-right">{f.average}</td>)}</tr>
            </tbody>
          </table>
        </div>
      </section>
    </article>
  );
}

/** /admin/report/vendor-rates : look up what a supplier charges (supplier -> agreement -> city -> vehicle type -> rate card). Read-only. */
export function SupplierRateView() {
  const [supplierId, setSupplierId] = useState("");
  const [agreementId, setAgreementId] = useState("");
  const [cityId, setCityId] = useState("");
  const [vehicleTypeId, setVehicleTypeId] = useState("");
  const [printing, setPrinting] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const lookup = useRateLookup(supplierId, agreementId, cityId);
  const card = useRateCard(agreementId, cityId, vehicleTypeId);
  const l = lookup.data;

  const supplierOptions = useMemo(() => (l?.suppliers ?? []).map((s) => ({ value: String(s.id), label: `${s.name}${s.owner ? ` (${s.owner})` : ""}` })), [l]);
  const agreementOptions = useMemo(() => (l?.agreements ?? []).map((a) => ({ value: String(a.id), label: `${formatDate(a.fromDate)} – ${formatDate(a.toDate)} · ${PERIOD_STYLE[a.period].label}` })), [l]);
  const cityOptions = useMemo(() => (l?.cities ?? []).map((c) => ({ value: String(c.id), label: c.state ? `${c.name}, ${c.state}` : c.name })), [l]);
  const vehicleOptions = useMemo(() => (l?.vehicleTypes ?? []).map((v) => ({ value: String(v.id), label: v.name })), [l]);

  /** Editing links carry encrypted ids, made in the browser. */
  const editHref = useQuery({
    queryKey: ["id-refs", "supplier-rate-view", card.data?.agreement.id, card.data?.set.id],
    queryFn: async () => `${RATES_HREF}/${await encodeId("supplier-agreement", card.data!.agreement.id)}/rates/${await encodeId("supplier-rate", card.data!.set.id)}/edit`,
    enabled: Boolean(card.data), staleTime: Infinity, gcTime: 60_000,
  }).data;

  // choosing a parent clears everything below it
  const pickSupplier = (v: string) => { setSupplierId(v); setAgreementId(""); setCityId(""); setVehicleTypeId(""); };
  const pickAgreement = (v: string) => { setAgreementId(v); setCityId(""); setVehicleTypeId(""); };
  const pickCity = (v: string) => { setCityId(v); setVehicleTypeId(""); };
  const openCopy = () => { setCopyError(null); if (card.data) openAgreementFile(card.data.agreement.id).catch((e: Error) => setCopyError(e.message)); };

  const notFound = card.error instanceof ApiError && card.error.status === 404;

  return (
    <>
      <PageHeader title="Suppliers / Vendor Rate Details" description="Look up what a supplier charges: choose the supplier, the agreement period, the city and the vehicle type" />

      <section aria-label="Choose the rates to show" className="mb-5 rounded-2xl bg-white p-4 ring-1 ring-slate-200 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <FormField label="Supplier" required>
            {(a) => <SearchableSelect {...a} name="supplierId" value={supplierId} onChange={pickSupplier} options={supplierOptions} placeholder={l ? "Select supplier" : "Loading…"} searchPlaceholder="Search supplier…" disabled={!l} />}
          </FormField>
          <FormField label="Contract dates" required>
            {(a) => <SearchableSelect {...a} name="agreementId" value={agreementId} onChange={pickAgreement} options={agreementOptions} placeholder={supplierId ? "Select contract dates" : "Choose a supplier first"} disabled={!supplierId} />}
          </FormField>
          <FormField label="City" required>
            {(a) => <SearchableSelect {...a} name="cityId" value={cityId} onChange={pickCity} options={cityOptions} placeholder={agreementId ? "Select city" : "Choose the contract first"} searchPlaceholder="Search city…" disabled={!agreementId} />}
          </FormField>
          <FormField label="Vehicle type" required>
            {(a) => <SearchableSelect {...a} name="vehicleTypeId" value={vehicleTypeId} onChange={setVehicleTypeId} options={vehicleOptions} placeholder={cityId ? "Select vehicle type" : "Choose the city first"} searchPlaceholder="Search vehicle type…" disabled={!cityId} />}
          </FormField>
        </div>
        {lookup.isError && <p role="alert" className="mt-3 text-sm font-medium text-red-600">Could not load the lists. Reload the page to try again.</p>}
      </section>

      {card.isPending && card.fetchStatus === "idle" ? (
        <div className="grid place-items-center gap-2 rounded-2xl bg-white px-6 py-16 text-center ring-1 ring-slate-200">
          <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><Search className="size-7" /></span>
          <h2 className="font-bold text-slate-900">Choose the rates to show</h2>
          <p className="max-w-md text-sm text-slate-500">Pick a supplier, then its contract dates, a city and a vehicle type. The rate card appears here.</p>
        </div>
      ) : card.isPending ? (
        <div className="h-72 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" aria-busy aria-label="Loading rates" />
      ) : card.error || !card.data ? (
        <div role="alert" className="rounded-2xl bg-white px-6 py-12 text-center text-sm font-medium text-slate-600 ring-1 ring-slate-200">{notFound ? "There are no rates for this city and vehicle type in this agreement." : (card.error?.message ?? "Could not load the rates.")}</div>
      ) : (
        <div className="rounded-2xl bg-white ring-1 ring-slate-200">
          <div className="flex flex-wrap items-center justify-end gap-2 border-b border-slate-100 px-5 py-3">
            {editHref && <Link href={editHref} prefetch={false} className={cn(btnOutline, "h-9")}><Pencil className="size-4" /> Edit these rates</Link>}
            <button type="button" onClick={() => setPrinting(true)} className={cn(btnPrimary, "h-9")}><Printer className="size-4" /> Print</button>
          </div>
          <RateCard data={card.data} onOpenCopy={openCopy} copyError={copyError} />
        </div>
      )}

      <Modal open={printing && Boolean(card.data)} onClose={() => setPrinting(false)} title="Supplier rate card" size="xl"
        actions={<button type="button" onClick={() => window.print()} className={cn(btnPrimary, "h-9")}><Printer className="size-4" /> Print</button>}>
        {card.data && <RateCard data={card.data} />}
      </Modal>
    </>
  );
}
