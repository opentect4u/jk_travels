"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowLeft, CalendarRange, FileSpreadsheet, Truck } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline } from "@/components/admin/ui/buttons";
import { NotFound, Skeleton } from "@/components/admin/suppliers/SupplierBits";
import { SearchableSelect } from "@/components/admin/form/controls";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { useRateViewAgreement, useRateViewAgreements, type AgreementPeriod, type ViewAgreement, type ViewSet } from "@/lib/admin/divisionRateView";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/format";
import { DivisionBar } from "./DivisionBar";
import { DIVISIONS_HREF } from "./DivisionForm";

const PERIOD: Record<AgreementPeriod, [string, string]> = {
  current: ["Running", "bg-emerald-100 text-emerald-700"],
  upcoming: ["Upcoming", "bg-sky-100 text-sky-700"],
  expired: ["Expired", "bg-slate-200 text-slate-600"],
};
const money = (n: number) => n.toLocaleString("en-IN");
const rupee = (n: number) => (n ? `₹ ${money(n)}` : "—");

/** The agreement shown first: the running one, else the newest. */
const defaultAgreement = (list: ViewAgreement[]) => (list.find((a) => a.period === "current") ?? list[0])?.id ?? null;

function Allowance({ label, value, hint }: { label: string; value: number; hint?: string | null }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-100">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={cn("mt-0.5 text-sm font-bold tabular-nums", value ? "text-slate-900" : "text-slate-300")}>{rupee(value)}{hint && value ? <span className="ml-1.5 text-xs font-medium text-slate-500">from {hint}</span> : null}</p>
    </div>
  );
}

/** One rate set: allowances and the duty chart of a city + vehicle type. */
function SetCard({ s }: { s: ViewSet }) {
  return (
    <section className="rounded-2xl bg-white ring-1 ring-slate-200">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-100 px-4 py-3.5">
        <span className="grid size-9 place-items-center rounded-xl bg-brand/10 text-brand" aria-hidden><Truck className="size-4.5" /></span>
        <div className="min-w-0">
          <h3 className="font-bold text-slate-900">{s.vehicleType}</h3>
          <p className="text-xs text-slate-500">{s.city}{s.state ? `, ${s.state}` : ""}</p>
        </div>
        {s.billingPattern && <span className="ml-auto rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{s.billingPattern}</span>}
      </header>

      <div className="grid gap-2.5 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Allowance label="Over time / hour" value={s.overTime} />
        <Allowance label="Outstation" value={s.outstation} />
        <Allowance label="Outstation overnight" value={s.outstationOvernight} />
        <Allowance label="Sunday" value={s.sunday} />
        <Allowance label="Early start" value={s.earlyStart} hint={s.earlyStartTime} />
        <Allowance label="Night" value={s.night} hint={s.nightTime} />
        <Allowance label="Extra duty" value={s.extraDuty} />
        <Allowance label="Driver daily" value={s.driverDaily} />
      </div>

      <div className="overflow-x-auto border-t border-slate-100">
        {s.duties.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-slate-500">No duty chart saved for this rate set.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Duty type</th><th className="px-3 py-2.5 text-right">Min hr</th><th className="px-3 py-2.5 text-right">Min km</th><th className="px-3 py-2.5 text-right">Basic rate</th>
                <th className="px-3 py-2.5 text-right">Extra / km</th><th className="px-3 py-2.5 text-right">Extra / hr</th><th className="hidden px-4 py-2.5 md:table-cell">Next move</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {s.duties.map((d) => (
                <tr key={d.dutyType} className="hover:bg-slate-50/60">
                  <td className="px-4 py-2.5 font-semibold text-slate-900">{d.dutyType}</td>
                  <td className="px-3 py-2.5 text-right text-slate-700">{d.minHr}</td>
                  <td className="px-3 py-2.5 text-right text-slate-700">{d.minKm}</td>
                  <td className="px-3 py-2.5 text-right font-bold text-slate-900">₹ {money(d.basicRate)}</td>
                  <td className="px-3 py-2.5 text-right text-slate-700">₹ {d.extraKmRate}</td>
                  <td className="px-3 py-2.5 text-right text-slate-700">₹ {money(d.extraHrRate)}</td>
                  <td className="hidden px-4 py-2.5 text-xs text-slate-600 md:table-cell">{d.nextMove ? `${d.nextMove} after ${d.nextMoveKm} km / ${d.nextMoveHr} hr` : <span className="text-slate-300">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

/** /admin/master/divisions/[id]/rate-view : Car Rate Details View Agreement Wise (read-only). */
export function RateViewPage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("division", token);
  const list = useRateViewAgreements(decoded.id);
  const [picked, setPicked] = useState<number | null>(null);
  const [city, setCity] = useState("");
  const [vehicle, setVehicle] = useState("");
  useBreadcrumbLabel(`${DIVISIONS_HREF}/${token}`, list.data?.division.name);

  const agreements = list.data?.agreements;
  const agreementId = picked ?? (agreements ? defaultAgreement(agreements) : null);
  const one = useRateViewAgreement(decoded.id, agreementId);

  const cityOptions = useMemo(() => [{ value: "", label: "All cities" }, ...[...new Map((one.data?.sets ?? []).map((s) => [s.cityId, s.city])).entries()].map(([v, l]) => ({ value: String(v), label: l }))], [one.data]);
  const vehicleOptions = useMemo(() => [{ value: "", label: "All vehicle types" }, ...[...new Map((one.data?.sets ?? []).filter((s) => !city || String(s.cityId) === city).map((s) => [s.vehicleTypeId, s.vehicleType])).entries()].map(([v, l]) => ({ value: String(v), label: l }))], [one.data, city]);
  const shown = useMemo(() => (one.data?.sets ?? []).filter((s) => (!city || String(s.cityId) === city) && (!vehicle || String(s.vehicleTypeId) === vehicle)), [one.data, city, vehicle]);

  if (decoded.status === "loading" || (decoded.status === "ready" && list.isPending)) return <Skeleton />;
  if (decoded.status === "invalid" || list.error || !list.data) return <NotFound what="Division" error={decoded.status === "invalid" ? null : list.error} backHref={DIVISIONS_HREF} />;

  return (
    <>
      <PageHeader
        title="Car rate details"
        description="Rates agreed with this division, agreement by agreement"
        actions={<div className="flex flex-wrap gap-2"><Link href="/admin/master/division-rates" className={btnOutline}><FileSpreadsheet className="size-4" /> Rate agreements</Link><Link href={DIVISIONS_HREF} className={btnOutline}><ArrowLeft className="size-4" /> Divisions</Link></div>}
      />
      <DivisionBar d={list.data.division} />

      {agreements!.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
          <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><CalendarRange className="size-7" /></span>
          <h2 className="font-bold text-slate-900">No rate agreements yet</h2>
          <p className="max-w-sm text-sm text-slate-500">Add an agreement for this division in Division Car Rate Agreement, then its rates show here.</p>
        </div>
      ) : (
        <>
          <div className="mb-5 grid gap-4 rounded-2xl bg-white p-4 ring-1 ring-slate-200 lg:grid-cols-[2fr_1fr_1fr]">
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Agreement (contract dates)</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Agreement">
                {agreements!.map((a) => {
                  const on = a.id === agreementId;
                  const [label, tone] = PERIOD[a.period];
                  return (
                    <button key={a.id} type="button" role="radio" aria-checked={on} onClick={() => { setPicked(a.id); setCity(""); setVehicle(""); }}
                      className={cn("rounded-xl px-3.5 py-2 text-left text-sm ring-1 transition", on ? "bg-brand/5 ring-2 ring-brand" : "ring-slate-300 hover:bg-slate-50")}>
                      <span className="block font-semibold text-slate-900">{formatDate(a.fromDate)} – {formatDate(a.toDate)}</span>
                      <span className="mt-0.5 flex items-center gap-2 text-xs text-slate-500"><span className={cn("rounded-full px-2 py-0.5 font-semibold", tone)}>{label}</span>{a.rateSets} rate {a.rateSets === 1 ? "set" : "sets"}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">City</p>
              <SearchableSelect name="city" value={city} onChange={(v) => { setCity(v); setVehicle(""); }} options={cityOptions} placeholder="All cities" searchPlaceholder="Search city…" disabled={!one.data} />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Vehicle type</p>
              <SearchableSelect name="vehicle" value={vehicle} onChange={setVehicle} options={vehicleOptions} placeholder="All vehicle types" searchPlaceholder="Search vehicle type…" disabled={!one.data} />
            </div>
          </div>

          {one.isPending ? (
            <div className="space-y-4" aria-busy>{[0, 1].map((i) => <div key={i} className="h-56 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />)}</div>
          ) : one.error || !one.data ? (
            <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">Could not load this agreement. Please try again.</p>
          ) : one.data.sets.length === 0 ? (
            <p className="rounded-2xl bg-white px-6 py-12 text-center text-sm text-slate-500 ring-1 ring-slate-200">This agreement has no rate sets yet.</p>
          ) : shown.length === 0 ? (
            <p className="rounded-2xl bg-white px-6 py-12 text-center text-sm text-slate-500 ring-1 ring-slate-200">No rate set matches the chosen city and vehicle type.</p>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-slate-500">{shown.length} of {one.data.sets.length} rate sets · rates in ₹</p>
              {shown.map((s) => <SetCard key={s.id} s={s} />)}
            </div>
          )}
        </>
      )}
    </>
  );
}
