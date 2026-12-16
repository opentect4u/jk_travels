"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { AlertTriangle, CalendarDays, Car, CheckCircle2, FilePlus2, FileX2, Loader2, MapPin, Receipt, RotateCcw, Save, Search, Truck } from "lucide-react";
import { FileField, FormField, SearchableSelect, inputClass } from "@/components/admin/form/controls";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { ApiError } from "@/lib/api/client";
import { type DutyRow, type PurchaseOptions, type SavedPurchaseInvoice, useSavePurchaseInvoice, usePurchaseOptions, usePurchaseSearch, useSupplierCities } from "@/lib/admin/purchaseInvoices";
import { cn } from "@/lib/utils/cn";
import { inr, showDate } from "../invoice/invoiceMath";
import { priceOf } from "./purchaseInvoiceMath";

type Errors = Record<string, string>;
const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");
const BILLED = "/admin/operations/purchase-duties/billed";

/** /admin/operations/purchase-invoice/new : choose the supplier and city, tick the supplier's closed duties, enter the supplier's bill details and save. */
export function AddPurchaseInvoice() {
  const { data: options, error, isPending, refetch } = usePurchaseOptions();
  if (isPending) return <div className="space-y-4" aria-busy aria-label="Loading">{[0, 1].map((i) => <div key={i} className="h-48 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />)}</div>;
  if (error || !options) return (
    <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
      <AlertTriangle className="size-8 text-amber-500" /><p className="text-sm text-slate-600">{errorText(error)}</p><button type="button" onClick={() => void refetch()} className={btnOutline}>Try again</button>
    </div>
  );
  return <Screen options={options} />;
}

function Screen({ options }: { options: PurchaseOptions }) {
  const [supplierId, setSupplierId] = useState("");
  const [cityId, setCityId] = useState("");
  const [filterErrors, setFilterErrors] = useState<Errors>({});
  const [submitted, setSubmitted] = useState<{ supplierId: string; cityId: string } | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [discount, setDiscount] = useState("");
  const [billNo, setBillNo] = useState("");
  const [billDate, setBillDate] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [banner, setBanner] = useState("");
  const [saved, setSaved] = useState<SavedPurchaseInvoice | null>(null);
  const topRef = useRef<HTMLDivElement>(null);

  const cities = useSupplierCities(supplierId ? Number(supplierId) : null);
  const search = usePurchaseSearch(submitted);
  const save = useSavePurchaseInvoice();
  const rows: DutyRow[] = useMemo(() => search.data?.rows ?? [], [search.data]);
  const address = search.data?.address ?? null;

  const gross = useMemo(() => rows.filter((r) => selected.has(r.id)).reduce((t, r) => t + r.total, 0), [rows, selected]);
  const typed = Number(discount || 0);
  const totals = useMemo(() => priceOf({ gross, discount: Number.isFinite(typed) ? typed : 0, gstApplicable: address?.gstApplicable ?? false, gstPer: address?.gstPer ?? 0, tdsApplicable: address?.tdsApplicable ?? false, tdsPer: address?.tdsPer ?? 0, stateCode: address?.stateCode ?? null, homeStateCode: options.homeStateCode }), [gross, typed, address, options.homeStateCode]);

  const clearWork = () => { setSelected(new Set()); setDiscount(""); setBillNo(""); setBillDate(""); setFile(null); setErrors({}); setBanner(""); };
  const doSearch = () => {
    const e: Errors = {};
    if (!supplierId) e.supplierId = "Choose the supplier.";
    if (!cityId) e.cityId = "Choose the city.";
    setFilterErrors(e);
    if (Object.keys(e).length) { (document.querySelector(`[name="${Object.keys(e)[0]}"]`) as HTMLElement | null)?.focus(); return; }
    if (selected.size && !window.confirm("Searching again clears the duties you ticked. Continue?")) return;
    clearWork(); setSubmitted({ supplierId, cityId });
  };
  const reset = () => { setSupplierId(""); setCityId(""); setFilterErrors({}); setSubmitted(null); clearWork(); };
  const toggle = (id: number) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allOn = rows.length > 0 && rows.every((r) => selected.has(r.id));

  const submit = async () => {
    if (!submitted) return;
    setBanner(""); setErrors({});
    if (!selected.size) { setErrors({ bookings: "Tick at least one duty." }); setBanner("Tick at least one duty."); return; }
    if (totals.error) { setErrors({ discount: totals.error }); return; }
    try {
      const r = await save.mutateAsync({ ...submitted, bookingIds: rows.filter((x) => selected.has(x.id)).map((x) => x.id), discount, supplierInvoiceNo: billNo, supplierInvoiceDate: billDate, file });
      setSaved(r);
      topRef.current?.scrollIntoView({ behavior: "smooth" });
    } catch (e) {
      const f = e instanceof ApiError ? e.fields : {};
      setErrors(f);
      setBanner(e instanceof ApiError && Object.keys(f).length ? (f.bookings ?? "Please correct the highlighted fields.") : errorText(e));
      const first = Object.keys(f).find((k) => k !== "bookings");
      setTimeout(() => (first ? (document.querySelector(`[name="${first}"]`) as HTMLElement | null) : null)?.focus() ?? topRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  };

  if (saved) {
    return (
      <div ref={topRef} className="mx-auto grid max-w-xl place-items-center gap-4 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
        <span className="grid size-16 place-items-center rounded-full bg-emerald-50 text-emerald-600"><CheckCircle2 className="size-9" /></span>
        <div>
          <h2 className="text-xl font-bold text-slate-900">Purchase invoice {saved.invoiceNo} saved</h2>
          <p className="mt-1 text-sm text-slate-500">{saved.bookings} duty(ies) are now billed. Invoice value ₹ {inr(saved.total)}{saved.tds > 0 ? ` · TDS ₹ ${inr(saved.tds)}` : ""} · payable ₹ {inr(saved.payable)}.</p>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => { setSaved(null); reset(); }} className={btnPrimary}><FilePlus2 className="size-4" /> Create another invoice</button>
          <Link href={BILLED} className={btnOutline}><Receipt className="size-4" /> View billed duties</Link>
        </div>
      </div>
    );
  }

  const supplierOptions = options.suppliers.map((s) => ({ value: String(s.id), label: `${s.name}${s.owner || s.phone ? ` (${[s.owner, s.phone].filter(Boolean).join(" - ")})` : ""}` }));
  const cityOptions = (cities.data?.cities ?? []).map((c) => ({ value: String(c.cityId), label: c.city }));

  return (
    <div ref={topRef} className="space-y-5 pb-10">
      <PageHeader title="Add Purchase Invoice" description="Choose the supplier and city, tick the supplier's closed duties, enter the supplier's bill details and save." />

      <form onSubmit={(e) => { e.preventDefault(); doSearch(); }} className="rounded-2xl bg-white ring-1 ring-slate-200" noValidate>
        <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><Truck className="size-[18px]" /></span>
          <div><h2 className="text-base font-bold text-slate-900">1. Supplier and city</h2><p className="text-xs text-slate-500">Only closed duties of this supplier that are not billed yet are listed.</p></div>
        </header>
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <FormField label="Supplier" required error={filterErrors.supplierId}>
            {(a) => <SearchableSelect {...a} name="supplierId" value={supplierId} onChange={(v) => { setSupplierId(v); setCityId(""); setSubmitted(null); clearWork(); }} options={supplierOptions} placeholder="Choose supplier" error={filterErrors.supplierId} />}
          </FormField>
          <FormField label="City" required error={filterErrors.cityId} hint={supplierId && !cities.isFetching && cityOptions.length === 0 ? "This supplier has no active address yet. Add one in Suppliers first." : undefined}>
            {(a) => <SearchableSelect {...a} name="cityId" value={cityId} onChange={(v) => { setCityId(v); setSubmitted(null); clearWork(); }} options={cityOptions} disabled={!supplierId} placeholder={supplierId ? "Choose city" : "Choose a supplier first"} error={filterErrors.cityId} />}
          </FormField>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 px-5 py-3.5">
          <button type="button" onClick={reset} className={btnOutline}><RotateCcw className="size-4" /> Reset</button>
          <button type="submit" disabled={search.isFetching} className={btnPrimary}><Search className="size-4" /> {search.isFetching ? "Searching…" : "Search duties"}</button>
        </div>
      </form>

      {submitted && (search.isFetching ? <div className="h-40 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" aria-busy />
        : search.error ? <div role="alert" className="rounded-2xl bg-red-50 px-5 py-4 text-sm font-medium text-red-700 ring-1 ring-red-200">{errorText(search.error)}</div>
        : address && (
          <>
            <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
              <div className="flex flex-wrap items-start gap-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><MapPin className="size-[18px]" /></span>
                <div className="min-w-60 flex-1">
                  <h2 className="text-base font-bold text-slate-900">Billing address</h2>
                  <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{address.address || "—"}</p>
                  <p className="mt-1 text-xs text-slate-500">{[address.city, address.state].filter(Boolean).join(", ")}{address.gstin ? ` · GSTIN ${address.gstin}` : ""}{address.pan ? ` · PAN ${address.pan}` : ""}</p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs font-semibold">
                  <span className={cn("rounded-full px-3 py-1", address.gstApplicable ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600")}>{address.gstApplicable ? `GST ${address.gstPer}%` : "No GST"}</span>
                  <span className={cn("rounded-full px-3 py-1", address.tdsApplicable ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600")}>{address.tdsApplicable ? `TDS ${address.tdsPer}%` : "No TDS"}</span>
                </div>
              </div>
            </section>

            <section className="rounded-2xl bg-white ring-1 ring-slate-200">
              <header className="border-b border-slate-100 px-5 py-4"><h2 className="text-base font-bold text-slate-900">2. Supplier&apos;s bill</h2><p className="text-xs text-slate-500">The number, date and copy of the bill the supplier sent (all optional).</p></header>
              <div className="grid gap-4 p-5 md:grid-cols-3">
                <FormField label="Supplier invoice date" error={errors.supplierInvoiceDate}>
                  {(a) => <input {...a} type="date" name="supplierInvoiceDate" value={billDate} max={options.today} onChange={(e) => setBillDate(e.target.value)} className={inputClass(errors.supplierInvoiceDate)} />}
                </FormField>
                <FormField label="Supplier invoice no." error={errors.supplierInvoiceNo}>
                  {(a) => <input {...a} name="supplierInvoiceNo" value={billNo} maxLength={options.limits.supplierInvoiceNo} onChange={(e) => setBillNo(e.target.value)} autoComplete="off" className={inputClass(errors.supplierInvoiceNo)} />}
                </FormField>
                <FileField label="Supplier invoice copy" accept=".pdf,.jpg,.jpeg,.png,.webp" file={file} onFile={(f) => { setFile(f); setErrors((e) => ({ ...e, attachment: "" })); }} onViewExisting={null} removed={false} onRemoveExisting={() => {}} error={errors.attachment || undefined} hint="PDF or image, up to 1 MB." />
              </div>
            </section>

            {!rows.length ? (
              <div className="grid place-items-center gap-2 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
                <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><FileX2 className="size-7" /></span>
                <h2 className="text-lg font-bold text-slate-900">No duties to bill</h2>
                <p className="max-w-md text-sm text-slate-500">This supplier has no closed, unbilled duty in this city. Close the duty first in Purchase – Duties, or choose another city.</p>
              </div>
            ) : (
              <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
                <header className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-4">
                  <div className="mr-auto"><h2 className="text-base font-bold text-slate-900">3. Choose the duties</h2><p className="text-xs text-slate-500">{rows.length} duties found{search.data?.capped ? ` (the first ${search.data.max}; the rest are listed once these are billed)` : ""}. Tick the ones on the supplier&apos;s bill.</p></div>
                  <span className="rounded-full bg-brand/10 px-3 py-1 text-xs font-semibold text-brand">{selected.size} selected · ₹ {inr(gross)}</span>
                </header>
                {errors.bookings && <p role="alert" className="border-b border-red-100 bg-red-50 px-5 py-2.5 text-sm font-medium text-red-700">{errors.bookings}</p>}
                <div className="max-h-[60vh] overflow-auto">
                  <table className="w-full min-w-[1000px] text-left text-sm">
                    <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="w-11 px-4 py-3"><input type="checkbox" aria-label="Select all" checked={allOn} onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} className="size-4 rounded border-slate-300 accent-brand" /></th>
                        <th className="px-3 py-3">Booking no.</th><th className="px-3 py-3">Start</th><th className="px-3 py-3">End</th><th className="px-3 py-3">Usage</th><th className="px-3 py-3">Customer</th>
                        <th className="px-3 py-3">Guest</th><th className="px-3 py-3">Used vehicle</th><th className="px-3 py-3">Billing vehicle</th><th className="px-3 py-3">Duty type</th><th className="px-4 py-3 text-right">Total PV (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((r) => {
                        const on = selected.has(r.id);
                        return (
                          <tr key={r.id} onClick={() => toggle(r.id)} className={cn("cursor-pointer align-top transition-colors hover:bg-slate-50", on && "bg-brand/5 hover:bg-brand/10")}>
                            <td className="px-4 py-3"><input type="checkbox" aria-label={`Select ${r.bookingNo}`} checked={on} onClick={(e) => e.stopPropagation()} onChange={() => toggle(r.id)} className="size-4 rounded border-slate-300 accent-brand" /></td>
                            <td className="px-3 py-3 font-semibold text-slate-900">{r.bookingNo}</td>
                            <td className="whitespace-nowrap px-3 py-3"><div className="flex items-center gap-1.5 text-slate-800"><CalendarDays className="size-3.5 text-slate-400" />{showDate(r.startDate)}</div><div className="text-xs text-slate-500">{r.startTime ?? ""}</div></td>
                            <td className="whitespace-nowrap px-3 py-3"><div className="text-slate-800">{showDate(r.endDate)}</div><div className="text-xs text-slate-500">{r.endTime ?? ""}</div></td>
                            <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600"><div className="font-semibold text-slate-800">{r.usageDay} day(s)</div><div>{r.usageHr}h {r.usageMin}m</div><div>{r.usageKm} km</div></td>
                            <td className="min-w-44 px-3 py-3"><div className="font-semibold text-slate-900">{r.customer}</div><div className="text-xs text-slate-600">{r.division}</div></td>
                            <td className="min-w-32 px-3 py-3 text-slate-800">{r.guest ?? <span className="text-slate-400">—</span>}</td>
                            <td className="whitespace-nowrap px-3 py-3"><div className="flex items-center gap-1.5 font-medium text-slate-800"><Car className="size-3.5 text-slate-400" />{r.vehicleNo ?? <span className="text-slate-400">Not recorded</span>}</div><div className="text-xs text-slate-500">{r.usedVehicleType ?? ""}</div></td>
                            <td className="px-3 py-3 text-slate-800">{r.billingVehicleType ?? <span className="text-slate-400">—</span>}</td>
                            <td className="min-w-32 px-3 py-3 text-slate-800">{r.dutyType ?? <span className="text-slate-400">—</span>}</td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{inr(r.total)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end border-t border-slate-100 p-5">
                  <dl className="w-full max-w-md space-y-2 text-sm">
                    <Line label="Gross invoice value" value={inr(totals.gross)} />
                    <div className="flex items-center justify-between gap-4">
                      <dt className="text-slate-600">Less / Discount</dt>
                      <dd className="w-40">
                        <input name="discount" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0.00" autoComplete="off" aria-label="Discount" aria-invalid={Boolean(errors.discount || totals.error)} className={`${inputClass(errors.discount || totals.error)} text-right tabular-nums`} />
                      </dd>
                    </div>
                    {(errors.discount || totals.error) && <p role="alert" className="text-right text-xs font-medium text-red-600">{errors.discount || totals.error}</p>}
                    <Line label="Taxable value" value={inr(totals.taxable)} bold />
                    {address.gstApplicable ? (
                      Number(address.stateCode) === options.homeStateCode
                        ? <><Line label={`CGST @ ${address.gstPer / 2}%`} value={inr(totals.cgst)} /><Line label={`SGST @ ${address.gstPer / 2}%`} value={inr(totals.sgst)} /></>
                        : <Line label={`IGST @ ${address.gstPer}%`} value={inr(totals.igst)} />
                    ) : <Line label="GST" value="Not applicable" muted />}
                    <Line label="Round off" value={inr(totals.roundOff)} muted />
                    <Line label="Total invoice value" value={inr(totals.invoiceTotal)} bold />
                    {address.tdsApplicable ? <Line label={`TDS @ ${address.tdsPer}%`} value={`− ${inr(totals.tds)}`} /> : <Line label="TDS" value="Not applicable" muted />}
                    <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-3 text-base font-bold text-slate-900"><dt>Total payable amount</dt><dd className="tabular-nums">₹ {inr(totals.payable)}</dd></div>
                  </dl>
                </div>
                {banner && !errors.bookings && <div role="alert" className="mx-5 mb-4 flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{banner}</div>}
                <div className="flex justify-end gap-3 border-t border-slate-100 px-5 py-3.5">
                  <button type="button" onClick={() => void submit()} disabled={save.isPending || !selected.size} className={btnPrimary}>{save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Create purchase invoice</button>
                </div>
              </section>
            )}
          </>
        ))}
    </div>
  );
}

const Line = ({ label, value, bold, muted }: { label: string; value: string; bold?: boolean; muted?: boolean }) => (
  <div className="flex items-center justify-between gap-4"><dt className={cn("text-slate-600", bold && "font-semibold text-slate-800")}>{label}</dt><dd className={cn("tabular-nums text-slate-900", bold && "font-semibold", muted && "text-slate-400")}>{value}</dd></div>
);
