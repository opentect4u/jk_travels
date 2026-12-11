"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Check, ChevronDown, X, Loader2, Plus, SearchX, Trash2 } from "lucide-react";
import { FormField, SearchableSelect, inputClass } from "@/components/admin/form/controls";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnDanger, btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { ApiError } from "@/lib/api/client";
import { type BillLine, type DutySide, openDutyFile, useClosePrice, useCloseDuty, useCloseForm, type CloseFields, type CloseForm, type CloseMode, type PriceResult } from "@/lib/admin/salesDuties";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { cn } from "@/lib/utils/cn";

const hrefs = (side: DutySide) => ({ list: `/admin/operations/${side}-duties/received`, unbilled: `/admin/operations/${side}-duties/unbilled` });
type Errors = Record<string, string>;
const opt = (l: { id: number; label: string }[]) => l.map((x) => ({ value: String(x.id), label: x.label }));
const showDate = (s: string) => s.split("-").reverse().join("-");
const hhmm = (s: string) => s.slice(0, 5);
const inr = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const errorText = (e: unknown) => (e instanceof ApiError ? e.message : e instanceof Error ? e.message : "Something went wrong. Please try again.");
const fieldErrors = (e: unknown): Errors => (e instanceof ApiError ? e.fields : {});
const digits = (s: string) => s.replace(/[^0-9.]/g, "");

type LineState = { n: string; hr: string; min: string; rate: string };
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const lineAmount = (key: string, l: LineState) => round2((key === "extraHr" ? Number(l.hr || 0) + Number(l.min || 0) / 60 : Number(l.n || 0)) * Number(l.rate || 0));
const whole = (s: string) => s.replace(/\D/g, "");

interface Item { billingItemId: number; label: string; amount: string; file: File | null; keepId?: number; savedFile?: string }

/** /admin/operations/sales-duties/[token]/close : the trip as it really ran, the bill worked out from it ("Get Price"), then Submit. */
export function CloseSalesDutyPage({ mode = "close", side = "sales" }: { mode?: CloseMode; side?: DutySide }) {
  const { list: LIST_HREF, unbilled: UNBILLED_HREF } = hrefs(side);
  const { token } = useParams<{ token: string }>();
  const decoded = useDecodedId("booking", token);
  const { data, error, isPending } = useCloseForm(decoded.id, mode, side);
  useBreadcrumbLabel(`/admin/operations/${side}-duties/${token}`, data?.booking.bookingNo);

  if (decoded.status === "loading" || (decoded.status === "ready" && isPending)) return <div className="space-y-4" aria-busy aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="h-44 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />)}</div>;
  if (decoded.status === "invalid" || error || !data || decoded.id === null) {
    const missing = decoded.status === "invalid" || (error instanceof ApiError && error.status === 404);
    return (
      <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
        <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><SearchX className="size-7" /></span>
        <h2 className="text-lg font-bold text-slate-900">{missing ? "Booking not found" : (mode === "edit" ? "This duty slip cannot be edited" : "This duty cannot be closed")}</h2>
        <p className="max-w-sm text-sm text-slate-500">{missing ? "It may not exist, or it is outside the branch you are working in." : (error?.message ?? "Please try again.")}</p>
        <Link href={mode === "edit" ? UNBILLED_HREF : LIST_HREF} className={btnOutline}>Back to the list</Link>
      </div>
    );
  }
  return <Body id={decoded.id} data={data} mode={mode} side={side} />;
}

function Body({ id, data, mode, side }: { id: number; data: CloseForm; mode: CloseMode; side: DutySide }) {
  const { list: LIST_HREF, unbilled: UNBILLED_HREF } = hrefs(side);
  const purchase = side === "purchase";
  const router = useRouter();
  const b = data.booking, o = data.options, L = data.limits, dt = b.detail, al = dt.allowances;
  const price = useClosePrice(mode, side);
  const save = useCloseDuty(mode, side);
  const sv = data.saved;
  const [f, setF] = useState(sv ? {
    startDate: sv.startDate, endDate: sv.endDate, startTimeId: String(sv.startTimeId), endTimeId: String(sv.endTimeId), garageOutKm: String(sv.garageOutKm), garageInKm: String(sv.garageInKm), parkingAmount: String(sv.parking), tollAmount: String(sv.toll),
    vehicleTypeId: String(sv.vehicleTypeId), dutyTypeId: String(sv.dutyTypeId), lastDayWave: sv.lastDayWave, releasingPlace: sv.releasingPlace, remarks: sv.remarks,
  } : {
    startDate: b.startDate, endDate: b.endDate, startTimeId: String(b.reportingTimeId), endTimeId: String(b.dropTimeId), garageOutKm: "", garageInKm: "", parkingAmount: "0", tollAmount: "0",
    vehicleTypeId: String(b.vehicleTypeId), dutyTypeId: String(b.dutyTypeId), lastDayWave: "0", releasingPlace: "", remarks: "",
  });
  const [parking, setParking] = useState<File | null>(null);
  const [toll, setToll] = useState<File | null>(null);
  const [slip, setSlip] = useState<File | null>(null);
  const [items, setItems] = useState<Item[]>(() => (sv?.items ?? []).map((i) => ({ billingItemId: i.billingItemId, label: i.label, amount: String(i.amount), file: null, keepId: i.id, savedFile: i.file })));
  const [add, setAdd] = useState({ billingItemId: "", amount: "0", file: null as File | null });
  const [addError, setAddError] = useState<string | null>(null);
  const [result, setResult] = useState<PriceResult | null>(null); // the bill of exactly what is typed now; any change clears it
  const [open, setOpen] = useState(false);
  const edit = mode === "edit";
  // edit only: the lines of the bill as the user corrects them (set by "Get Price Edit"), plus "add extra amount" and "less / discount"
  const [lines, setLines] = useState<Record<string, LineState>>({});
  const [addValue, setAddValue] = useState("0");
  const [discount, setDiscount] = useState("0");
  const [details, setDetails] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const errors: Errors = { ...fieldErrors(price.error), ...fieldErrors(save.error) };

  const set = (patch: Partial<typeof f>) => { setF((s) => ({ ...s, ...patch })); setResult(null); price.reset(); save.reset(); };
  const pickFile = (file: File | null, put: (f: File | null) => void) => {
    if (file && file.size > L.maxFileBytes) { setFileError(`${file.name} is larger than 1 MB.`); return; }
    setFileError(null); put(file); setResult(null);
  };

  // what the screen can work out by itself (the server works it out again)
  const days = f.startDate && f.endDate && f.endDate >= f.startDate ? Math.round((Date.parse(f.endDate) - Date.parse(f.startDate)) / 86_400_000) + 1 : 0;
  const hours = useMemo(() => {
    const s = o.reportingTimes.find((t) => String(t.id) === f.startTimeId), e = o.dropTimes.find((t) => String(t.id) === f.endTimeId);
    if (!s || !e || !f.startDate || !f.endDate) return 0;
    const h = (Date.parse(`${f.endDate}T${hhmm(e.label)}:00Z`) - Date.parse(`${f.startDate}T${hhmm(s.label)}:00Z`)) / 3_600_000;
    return h > 0 ? h : 0;
  }, [f.startDate, f.endDate, f.startTimeId, f.endTimeId, o]);
  const km = Number(f.garageInKm) - Number(f.garageOutKm);
  const usageKm = f.garageInKm !== "" && f.garageOutKm !== "" && km > 0 ? km : 0;
  const totalMin = Math.round(hours * 60);

  const fields = (): CloseFields => ({
    ...f, items: items.map((i) => ({ billingItemId: i.billingItemId, amount: i.amount, ...(i.keepId ? { keepId: i.keepId } : {}) })),
    ...(edit && result ? { override: JSON.stringify({ lines: Object.fromEntries(Object.entries(lines).map(([k, l]) => [k, { n: l.n, hr: l.hr, min: l.min, rate: l.rate }])), addValue, discount }) } : {}),
  });
  const getPrice = () => price.mutate({ id, fields: { ...fields(), override: undefined } }, { onSuccess: (r) => {
    setResult(r); setOpen(true);
    setLines(Object.fromEntries(r.lines.map((l: BillLine) => [l.key, { n: String(l.n ?? 0), hr: String(l.hr ?? 0), min: String(l.min ?? 0), rate: String(l.rate) }])));
    setAddValue(String(sv?.addValue ?? 0)); setDiscount(String(sv?.discount ?? 0));
  } });
  const submit = () => save.mutate({ id, fields: fields(), files: { parking, toll, slip, items: items.map((i) => i.file) } }, { onSuccess: () => router.push(UNBILLED_HREF) });

  const addItem = () => {
    const found = o.billingItems.find((x) => String(x.id) === add.billingItemId);
    if (!found) return setAddError("Select the billing item.");
    if (!(Number(add.amount) > 0)) return setAddError("Enter an amount above 0.");
    if (items.length >= L.maxItems) return setAddError(`At most ${L.maxItems} billing items.`);
    setAddError(null); setItems([...items, { billingItemId: found.id, label: found.label, amount: add.amount, file: add.file }]); setAdd({ billingItemId: "", amount: "0", file: null }); setResult(null);
  };

  const viewLink = (kind: string, text = "View saved file") => (
    <button type="button" onClick={() => { setFileError(null); openDutyFile(b.id, kind, side).catch((e: Error) => setFileError(e.message)); }} className="font-semibold text-brand hover:underline">{text}</button>
  );
  const fileInput = (id: string, file: File | null, put: (f: File | null) => void, label: string, saved = "", kind = "") => (
    <div className="min-w-0"><input id={id} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" aria-label={label} onChange={(e) => pickFile(e.target.files?.[0] ?? null, put)}
      className="block w-full min-w-0 rounded-xl text-sm text-slate-600 ring-1 ring-slate-300 file:mr-3 file:h-10 file:cursor-pointer file:border-0 file:bg-slate-100 file:px-4 file:text-sm file:font-semibold file:text-slate-700 hover:file:bg-slate-200"
      {...(file ? {} : { value: "" })} />
    {saved && !file && <p className="mt-1 text-xs text-slate-500">{viewLink(kind)} · choose a new file only to replace it.</p>}</div>
  );
  const ro = "pointer-events-none bg-slate-50 text-slate-700";
  const c = result?.calc;

  return (
    <>
      <PageHeader title={`${mode === "edit" ? "Edit duty slip" : purchase ? "Close purchase duty" : "Close sales duty"} – ${b.bookingNo}`} description={purchase ? `Supplier: ${b.supplier ?? "—"} | Customer: ${b.customer} | Division: ${b.division}` : `Customer: ${b.customer} | Division: ${b.division}`} actions={<Link href={mode === "edit" ? UNBILLED_HREF : LIST_HREF} className={btnDanger}>Back</Link>} />
      <div className="space-y-5">
        <section className="overflow-hidden rounded-2xl ring-1 ring-slate-200">
          <h2><button type="button" aria-expanded={details} onClick={() => setDetails(!details)} className="flex w-full items-center justify-between gap-3 bg-indigo-100 px-5 py-3 text-left text-base font-semibold text-indigo-700 hover:bg-indigo-200/70">
            <span>{purchase ? "Close purchase duty details" : "Close sales duty details"} – {b.bookingNo}</span><ChevronDown className={cn("size-5 transition-transform", details && "rotate-180")} aria-hidden />
          </button></h2>
          <div hidden={!details} className="space-y-4 bg-white p-4 text-sm">
            <table className="w-full table-fixed border border-slate-200">
              <tbody>
                {([
                  [["Booking no", b.bookingNo], ["Status", <span key="s" className="font-semibold text-blue-600">Duty slip received</span>]],
                  [["Start date", showDate(b.startDate)], ["End date", showDate(b.endDate)]],
                  [["Start time", dt.startTime], ["End time", dt.endTime]],
                  [["City", dt.city], ["Duty type", b.dutyType]],
                  [["Vehicle type", b.vehicleType], ["Allotted vehicle", [b.vehicleType, b.vehicleNo && `(${b.vehicleNo})`].filter(Boolean).join(" ")]],
                  [["Customer name", b.customer], ["Division", b.division]],
                  [["Booked by", dt.bookedBy], ["Guest(s) details", dt.guestList.map((g) => (g.mobile ? `${g.name} (${g.mobile})` : g.name)).join(", ")]],
                ] as [string, ReactNode][][]).map((pair, n) => (
                  <tr key={n} className="border-b border-slate-200">
                    {pair.map(([k, v]) => <Fragment key={k}><th scope="row" className="w-[14%] bg-slate-50 px-3 py-2.5 text-left font-bold text-slate-800">{k}</th><td className="break-words px-3 py-2.5 text-slate-700">{v || "—"}</td></Fragment>)}
                  </tr>
                ))}
                <tr className="border-b border-slate-200"><th scope="row" className="bg-slate-50 px-3 py-2.5 text-left font-bold text-slate-800">Reporting address</th><td colSpan={3} className="break-words px-3 py-2.5 text-slate-700">{b.reportingAddress || "—"}</td></tr>
                <tr><th scope="row" className="bg-slate-50 px-3 py-2.5 text-left font-bold text-slate-800">Drop address</th><td colSpan={3} className="break-words px-3 py-2.5 text-slate-700">{b.dropAddress || "—"}</td></tr>
              </tbody>
            </table>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-center">
                <thead className="bg-slate-100 text-xs font-bold text-slate-700"><tr>{["Duty type", "Min. hour", "Min. KM", "Basic rate", "Extra / KM", "Extra / hour", "Next move KM", "Next move hour", "Next move"].map((h) => <th key={h} className="px-3 py-2.5">{h}</th>)}</tr></thead>
                <tbody><tr className="border-b border-slate-200 text-slate-700"><td className="px-3 py-3 font-bold text-slate-900">{b.dutyType}</td>{[dt.rates.minHr, dt.rates.minKm, dt.rates.basicRate, dt.rates.extraKmRate, dt.rates.extraHrRate, dt.rates.nextMoveKm, dt.rates.nextMoveHr].map((v, i) => <td key={i} className="px-3 py-3">{v}</td>)}<td className="px-3 py-3">{dt.rates.nextMove || "N/A"}</td></tr></tbody>
              </table>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-center">
                <thead className="bg-slate-100 text-xs font-bold text-slate-700"><tr>{["Over time / hour", "Outstation allowance", "Outstation overnight allowance", "Sunday allowance", "Early start allowance", "Night allowance", "Extra duty allowance", "Driver daily allowance"].map((h) => <th key={h} className="px-3 py-2.5">{h}</th>)}</tr></thead>
                <tbody><tr className="border-b border-slate-200 text-slate-700">
                  <td className="px-3 py-3">{inr(al.overTimePerHour)}</td><td className="px-3 py-3">{inr(al.outstation)}</td><td className="px-3 py-3">{inr(al.overnight)}</td><td className="px-3 py-3">{inr(al.sunday)}</td>
                  <td className="px-3 py-3">{inr(al.earlyStart)}{al.earlyStartTime && <div className="text-xs text-slate-500">{al.earlyStartTime}</div>}</td>
                  <td className="px-3 py-3">{inr(al.night)}{al.nightTime && <div className="text-xs text-slate-500">{al.nightTime}</div>}</td>
                  <td className="px-3 py-3">{inr(al.extraDuty)}</td><td className="px-3 py-3">{inr(al.driverDaily)}</td>
                </tr></tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="space-y-5 rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <div className="grid gap-x-6 gap-y-4 md:grid-cols-3">
            <FormField label="Start date" required error={errors.startDate}>{(a) => <input {...a} type="date" value={f.startDate} onChange={(e) => set({ startDate: e.target.value })} className={inputClass(errors.startDate)} />}</FormField>
            <FormField label="End date" required error={errors.endDate}>{(a) => <input {...a} type="date" value={f.endDate} min={f.startDate} onChange={(e) => set({ endDate: e.target.value })} className={inputClass(errors.endDate)} />}</FormField>
            <FormField label="Usage day" required>{(a) => <div className="flex"><input {...a} readOnly value={days} className={cn(inputClass(), ro, "rounded-r-none")} /><span className="grid place-items-center rounded-r-xl border border-l-0 border-slate-300 bg-slate-50 px-3 text-sm text-slate-600">Day(s)</span></div>}</FormField>
            <FormField label="Start time" required error={errors.startTimeId}>{(a) => <SearchableSelect {...a} name="startTimeId" value={f.startTimeId} onChange={(v) => set({ startTimeId: v })} options={opt(o.reportingTimes)} placeholder="Select start time" />}</FormField>
            <FormField label="End time" required error={errors.endTimeId}>{(a) => <SearchableSelect {...a} name="endTimeId" value={f.endTimeId} onChange={(v) => set({ endTimeId: v })} options={opt(o.dropTimes)} placeholder="Select end time" />}</FormField>
            <FormField label="Usage time" required>{(a) => <div className="flex"><input {...a} readOnly value={Math.floor(totalMin / 60)} className={cn(inputClass(), ro, "rounded-r-none")} /><span className="grid place-items-center border-y border-slate-300 bg-slate-50 px-3 text-sm text-slate-600">Hour</span><input readOnly aria-label="Minutes" value={totalMin % 60} className={cn(inputClass(), ro, "rounded-none border-l-0")} /><span className="grid place-items-center rounded-r-xl border border-l-0 border-slate-300 bg-slate-50 px-3 text-sm text-slate-600">Minute</span></div>}</FormField>
            <FormField label="Garage out KM" required error={errors.garageOutKm}>{(a) => <div className="flex"><input {...a} inputMode="decimal" value={f.garageOutKm} onChange={(e) => set({ garageOutKm: digits(e.target.value) })} className={cn(inputClass(errors.garageOutKm), "rounded-r-none")} /><span className="grid place-items-center rounded-r-xl border border-l-0 border-slate-300 bg-slate-50 px-3 text-sm text-slate-600">KM</span></div>}</FormField>
            <FormField label="Garage in KM" required error={errors.garageInKm}>{(a) => <div className="flex"><input {...a} inputMode="decimal" value={f.garageInKm} onChange={(e) => set({ garageInKm: digits(e.target.value) })} className={cn(inputClass(errors.garageInKm), "rounded-r-none")} /><span className="grid place-items-center rounded-r-xl border border-l-0 border-slate-300 bg-slate-50 px-3 text-sm text-slate-600">KM</span></div>}</FormField>
            <FormField label="Usage KM" required>{(a) => <div className="flex"><input {...a} readOnly value={usageKm || ""} className={cn(inputClass(), ro, "rounded-r-none")} /><span className="grid place-items-center rounded-r-xl border border-l-0 border-slate-300 bg-slate-50 px-3 text-sm text-slate-600">KM</span></div>}</FormField>
          </div>

          <div>
            <h3 className="mb-2 text-base font-bold text-slate-900">Billing items</h3>
            <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
              <table className="w-full min-w-[44rem] text-left text-sm">
                <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2.5">Billing item</th><th className="px-4 py-2.5">Amount</th><th className="px-4 py-2.5">Attachment (max 1 MB)</th><th className="w-24 px-4 py-2.5 text-center">Add</th></tr></thead>
                <tbody className="divide-y divide-slate-100 align-top">
                  {([["Parking", "parkingAmount", parking, setParking], ["Toll Tax", "tollAmount", toll, setToll]] as const).map(([label, key, file, put]) => (
                    <tr key={key}>
                      <td className="px-4 py-3 font-semibold text-slate-900">{label}</td>
                      <td className="px-4 py-3"><input aria-label={`${label} amount`} inputMode="decimal" value={f[key]} onChange={(e) => set({ [key]: digits(e.target.value) })} className={cn(inputClass(errors[key]), "text-right")} />{errors[key] && <p className="mt-1 text-xs text-red-600">{errors[key]}</p>}</td>
                      <td className="px-4 py-3">{fileInput(`file-${key}`, file, put, `${label} attachment`, key === "parkingAmount" ? sv?.parkingFile : sv?.tollFile, key === "parkingAmount" ? "parking" : "toll")}</td>
                      <td className="px-4 py-3 text-center text-slate-400">N/A</td>
                    </tr>
                  ))}
                  {items.map((it, n) => (
                    <tr key={n}>
                      <td className="px-4 py-3 font-semibold text-slate-900">{it.label}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{inr(Number(it.amount))}{errors[`items.${n}`] && <p className="mt-1 text-left text-xs text-red-600">{errors[`items.${n}`]}</p>}</td>
                      <td className="px-4 py-3 text-slate-600">{it.file?.name ?? (it.savedFile && it.keepId ? viewLink(`item-${it.keepId}`) : "—")}</td>
                      <td className="px-4 py-3 text-center"><button type="button" onClick={() => { setItems(items.filter((_, i) => i !== n)); setResult(null); }} aria-label={`Remove ${it.label}`} className="inline-grid size-8 place-items-center rounded-lg text-red-600 hover:bg-red-50"><Trash2 className="size-4" aria-hidden /></button></td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50/60">
                    <td className="px-4 py-3"><SearchableSelect name="billingItem" value={add.billingItemId} onChange={(v) => setAdd({ ...add, billingItemId: v })} options={opt(o.billingItems)} placeholder="Select billing item" /></td>
                    <td className="px-4 py-3"><input aria-label="Billing item amount" inputMode="decimal" value={add.amount} onChange={(e) => setAdd({ ...add, amount: digits(e.target.value) })} className={cn(inputClass(), "text-right")} /></td>
                    <td className="px-4 py-3"><input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" aria-label="Billing item attachment" key={items.length} onChange={(e) => { const x = e.target.files?.[0] ?? null; if (x && x.size > L.maxFileBytes) { setFileError(`${x.name} is larger than 1 MB.`); e.target.value = ""; return; } setFileError(null); setAdd({ ...add, file: x }); }} className="block w-full min-w-0 rounded-xl text-sm text-slate-600 ring-1 ring-slate-300 file:mr-3 file:h-10 file:cursor-pointer file:border-0 file:bg-slate-100 file:px-4 file:text-sm file:font-semibold file:text-slate-700 hover:file:bg-slate-200" /></td>
                    <td className="px-4 py-3 text-center"><button type="button" onClick={addItem} aria-label="Add billing item" className="inline-grid size-10 place-items-center rounded-xl bg-emerald-500 text-white hover:bg-emerald-600"><Plus className="size-5" aria-hidden /></button></td>
                  </tr>
                </tbody>
              </table>
            </div>
            {(addError || fileError || errors.items) && <p role="alert" className="mt-2 text-sm font-medium text-red-600">{addError ?? fileError ?? errors.items}</p>}
          </div>

          <FormField label="Releasing place" required error={errors.releasingPlace} aside={<label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-600"><input type="checkbox" checked={f.releasingPlace !== "" && f.releasingPlace === b.reportingAddress} onChange={(e) => set({ releasingPlace: e.target.checked ? b.reportingAddress : "" })} className="size-4 accent-brand" />Same as reporting address</label>}>
            {(a) => <input {...a} value={f.releasingPlace} maxLength={L.maxLength.releasingPlace} onChange={(e) => set({ releasingPlace: e.target.value })} className={inputClass(errors.releasingPlace)} autoComplete="off" />}
          </FormField>
          <FormField label="Remarks" error={errors.remarks}>{(a) => <textarea {...a} rows={3} value={f.remarks} maxLength={L.maxLength.remarks} onChange={(e) => set({ remarks: e.target.value })} className={cn(inputClass(errors.remarks), "resize-y")} />}</FormField>

          <div className="grid gap-x-6 gap-y-4 md:grid-cols-3">
            <FormField label="Scanned duty slip (max 1 MB)" error={errors.slip}>{(a) => fileInput(a.id, slip, setSlip, "Scanned duty slip", sv?.slipFile, "slip")}</FormField>
            <FormField label="Vehicle type" required error={errors.vehicleTypeId}>{(a) => <SearchableSelect {...a} name="vehicleTypeId" value={f.vehicleTypeId} onChange={(v) => set({ vehicleTypeId: v })} options={opt(o.vehicleTypes)} />}</FormField>
            <FormField label="Duty type" required error={errors.dutyTypeId}>{(a) => <SearchableSelect {...a} name="dutyTypeId" value={f.dutyTypeId} onChange={(v) => set({ dutyTypeId: v })} options={opt(o.dutyTypes)} />}</FormField>
            {!purchase && (<FormField label="Last day wave" required className="md:col-span-1">{(a) => <SearchableSelect {...a} name="lastDayWave" value={f.lastDayWave} onChange={(v) => set({ lastDayWave: v })} options={[{ value: "0", label: "No" }, { value: "1", label: "Yes" }]} />}</FormField>)}
          </div>

          <div className="flex flex-col items-center gap-2">
            <button type="button" onClick={getPrice} disabled={price.isPending} className={btnPrimary}>{price.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}{edit ? "Get Price Edit" : "Get Price"}</button>
            {price.isError && !Object.keys(errors).length && <p role="alert" className="text-sm font-medium text-red-600">{errorText(price.error)}</p>}
            {Object.keys(errors).length > 0 && <p role="alert" className="text-sm font-medium text-red-600">Please correct the highlighted fields.</p>}
          </div>

          {c && edit && result && <EditableBill purchase={purchase} vehicle={{ from: b.supplier || "JK Travels", type: b.vehicleType, no: b.vehicleNo }} result={result} lines={lines} setLines={setLines} addValue={addValue} setAddValue={setAddValue} discount={discount} setDiscount={setDiscount} errors={errors} />}
          {c && !edit && (
            <section className="overflow-hidden rounded-xl ring-1 ring-slate-200">
              <h3><button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between gap-3 bg-indigo-100 px-5 py-3 text-left text-sm font-bold text-indigo-700 hover:bg-indigo-200/70">
                <span>{purchase ? "Purchase" : "Sales"} Value : Rs. {inr(c.total)} ({c.carAmount} + {Math.round(c.extrasAmount * 100) / 100}) <span className="font-semibold text-slate-600">| {purchase ? "Sales" : "Purchase"} Value : Rs. {inr(purchase ? (c.salesValue ?? 0) : c.purchaseValue)} | Profit &amp; Loss : </span><span className={c.profit > 0 ? "text-emerald-700" : "text-red-600"}>{c.profit > 0 ? "+" : ""}{inr(c.profit)}</span></span>
                <ChevronDown className={cn("size-5 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
              </button></h3>
              <div hidden={!open} className="overflow-x-auto bg-white p-4">
                <table className="w-full min-w-[32rem] text-sm">
                  <thead className="text-left text-xs font-bold uppercase tracking-wide text-slate-500"><tr><th className="py-2">Billing description</th><th className="py-2 text-right">Amount</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {([
                      [`${c.usageDay} day(s) × Rs. ${c.basicRate}`, c.basic],
                      [`${c.extraKm} km × Rs. ${c.extraKmRate}`, c.extraKmAmount],
                      [`${c.extraHr.hr} Hrs : ${String(c.extraHr.min).padStart(2, "0")} Min × Rs. ${c.extraHrRate}`, c.extraHrAmount],
                      [`Outstation allowance: ${c.outstationDays} day(s) × Rs. ${c.outstationRate}`, c.outstationAmount],
                      [`Outstation overnight allowance: ${c.overnightDays} night(s) × Rs. ${c.overnightRate}`, c.overnightAmount],
                      [`Sunday allowance: ${c.sundays} × Rs. ${c.sundayRate}`, c.sundayAmount],
                      [`Early start allowance: ${c.earlyCount} × Rs. ${c.earlyRate}`, c.earlyAmount],
                      [`Night allowance: ${c.nightCount} night(s) × Rs. ${c.nightRate}`, c.nightAmount],
                      [`Driver daily allowance: ${c.driverDailyDays} day(s) × Rs. ${c.driverDailyRate}`, c.driverDailyAmount],
                      ["Parking", c.parking], ["Toll tax", c.toll], ["Other billing items", c.others],
                    ] as [string, number][]).map(([label, amount]) => <tr key={label}><td className="py-2 text-slate-700">{label}</td><td className="py-2 text-right tabular-nums">{inr(amount)}</td></tr>)}
                    <tr className="font-bold text-slate-900"><td className="py-2.5">{purchase ? "Total purchase value" : "Total sales value"}</td><td className="py-2.5 text-right tabular-nums">{inr(c.total)}</td></tr>
                    <tr><td className="py-2 text-slate-600">{purchase ? "Sales value" : "Purchase value"}</td><td className="py-2 text-right tabular-nums">{inr(purchase ? (c.salesValue ?? 0) : c.purchaseValue)}</td></tr>
                    <tr className="font-bold"><td className="py-2">Profit &amp; Loss</td><td className={cn("py-2 text-right tabular-nums", c.profit > 0 ? "text-emerald-700" : "text-red-600")}>{c.profit > 0 ? "+" : ""}{inr(c.profit)}</td></tr>
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <div className="flex flex-col items-center gap-2">
            <button type="button" onClick={submit} disabled={!result || save.isPending || !f.releasingPlace.trim()} title={!result ? "Get the price first" : !f.releasingPlace.trim() ? "Enter the releasing place" : undefined} className={btnPrimary}>{save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}Submit</button>
            {!result && <p className="text-xs text-slate-500">Press {edit ? "Get Price Edit" : "Get Price"} to see the bill. Submit is available once the price matches what is typed.</p>}
            {save.isError && !Object.keys(errors).length && <p role="alert" className="text-sm font-medium text-red-600">{errorText(save.error)}</p>}
          </div>
        </section>
      </div>
      <p className="mt-3 text-xs text-slate-400">Dates shown as {showDate(b.startDate)}.</p>
    </>
  );
}

/** "Get Price Edit": every line of the bill is count x rate and can be corrected; the amounts, the total and the profit / loss follow at once. Laid out as the client's old bill panel. */
function EditableBill({ purchase, vehicle, result, lines, setLines, addValue, setAddValue, discount, setDiscount, errors }: {
  purchase: boolean; vehicle: { from: string; type: string; no: string }; result: PriceResult; lines: Record<string, LineState>; setLines: (l: Record<string, LineState>) => void;
  addValue: string; setAddValue: (v: string) => void; discount: string; setDiscount: (v: string) => void; errors: Errors;
}) {
  const [open, setOpen] = useState(true);
  const c = result.calc;
  const fixed = result.fixed;
  const put = (key: string, patch: Partial<LineState>) => setLines({ ...lines, [key]: { ...lines[key], ...patch } });
  const amounts = result.lines.map((l) => (lines[l.key] ? lineAmount(l.key, lines[l.key]) : 0));
  const subtotal = round2(amounts.reduce((t, a) => t + a, 0) + fixed.parking + fixed.toll + fixed.others);
  const extra = Number(addValue || 0) - Number(discount || 0);
  const total = round2(subtotal + extra);
  const other = purchase ? (c.salesValue ?? 0) : c.purchaseValue;
  const profit = round2(purchase ? other - total : total - other);
  const word = purchase ? "Purchase" : "Sales", otherWord = purchase ? "Sales" : "Purchase";
  const bad = (key: string) => errors[`override.${key}`];
  const cell = "border border-slate-300";
  const input = "h-10 rounded-md border border-slate-300 bg-white px-2 text-right text-sm tabular-nums text-slate-800 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20";
  // the grey pill of the client's panel: "<count> unit X Rs." with the count typed inside it
  const pill = "flex h-10 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-100 px-2.5 text-sm text-slate-600";
  const bare = "w-12 bg-transparent text-right tabular-nums text-slate-800 outline-none focus:rounded focus:bg-white focus:ring-2 focus:ring-brand/30";
  const mark = (key: string, amount: number) => (["basic", "extraKm", "extraHr"].includes(key) ? (amount > 0 ? <Check className="size-4 text-emerald-600" aria-hidden /> : <X className="size-4 text-red-500" aria-hidden />) : null);
  const foot = (label: ReactNode, value: ReactNode, tone = "") => <tr className="bg-slate-100"><td colSpan={2} className={cn(cell, "px-5 py-3 text-right font-bold", tone || "text-slate-700")}>{label}</td><td className={cn(cell, "px-5 py-3 text-right font-bold tabular-nums", tone || "text-slate-700")}>{value}</td></tr>;
  return (
    <section className="overflow-hidden rounded-xl ring-1 ring-slate-200">
      <h3><button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between gap-3 bg-indigo-100 px-5 py-3.5 text-left text-sm font-semibold text-slate-700 hover:bg-indigo-200/70">
        <span><b className="text-indigo-700">{word} Value : Rs. {inr(total)} ({inr(subtotal)} {extra < 0 ? "−" : "+"} {inr(Math.abs(extra))})</b> | {otherWord} Value : Rs. {inr(other)} | Profit &amp; Loss : <b className={profit >= 0 ? "text-emerald-700" : "text-red-600"}>{profit > 0 ? "+" : ""}{inr(profit)}</b></span>
        <ChevronDown className={cn("size-5 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
      </button></h3>
      <div hidden={!open} className="overflow-x-auto bg-white p-3 sm:p-4">
        <table className="w-full min-w-[46rem] border-collapse border border-slate-300 text-sm">
          <thead className="bg-slate-100 text-slate-800"><tr><th className={cn(cell, "w-[34%] px-4 py-3.5 text-center font-bold")}>Billing Description</th><th className={cn(cell, "px-4 py-3.5 text-center font-bold")}>Amount Description</th><th className={cn(cell, "w-[22%] px-4 py-3.5 text-center font-bold")}>Amount</th></tr></thead>
          <tbody>
            {result.lines.map((l, n) => {
              const st = lines[l.key];
              if (!st) return null;
              const rate = <input aria-label={`${l.label} rate`} inputMode="decimal" value={st.rate} onChange={(e) => put(l.key, { rate: digits(e.target.value) })} className={cn(input, "w-28")} />;
              return (
                <tr key={l.key}>
                  <td className={cn(cell, "px-4 py-4 align-top text-slate-700")}>{l.label}{bad(l.key) && <p role="alert" className="mt-1 text-xs text-red-600">{bad(l.key)}</p>}</td>
                  <td className={cn(cell, "px-4 py-3")}>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {l.key === "basic" ? (
                        <><input aria-label={`${l.label} count`} inputMode="numeric" value={st.n} onChange={(e) => put(l.key, { n: whole(e.target.value) })} className={cn(input, "w-20")} /><span className={pill}>{l.unit} <b className="text-slate-900">X</b> Rs.</span>{rate}</>
                      ) : l.key === "extraHr" ? (
                        <><span className={pill}><input aria-label={`${l.label} hours`} inputMode="numeric" value={st.hr} onChange={(e) => put(l.key, { hr: whole(e.target.value) })} className={cn(bare, "w-9")} />Hrs. :<input aria-label={`${l.label} minutes`} inputMode="numeric" value={st.min} onChange={(e) => put(l.key, { min: whole(e.target.value) })} className={cn(bare, "w-9")} />Min. <b className="text-slate-900">X</b> Rs.</span>{rate}</>
                      ) : (
                        <><span className={pill}><input aria-label={`${l.label} count`} inputMode="numeric" value={st.n} onChange={(e) => put(l.key, { n: whole(e.target.value) })} className={bare} />{l.unit} <b className="text-slate-900">X</b> Rs.</span>{rate}</>
                      )}
                    </div>
                  </td>
                  <td className={cn(cell, "px-5 py-4 align-top text-right tabular-nums text-slate-700")}><span className="inline-flex items-center justify-end gap-2.5">{mark(l.key, amounts[n])}{inr(amounts[n])}</span></td>
                </tr>
              );
            })}
            {([["Parking", fixed.parking], ["Toll Tax", fixed.toll], ["Others Billing Item", fixed.others]] as [string, number][]).map(([label, amount]) => (
              <tr key={label}><td className={cn(cell, "px-4 py-3 text-slate-700")}>{label}</td><td className={cell} /><td className={cn(cell, "px-5 py-3 text-right tabular-nums text-slate-700")}>{inr(amount)}</td></tr>
            ))}
          </tbody>
          <tfoot>
            {foot(`${word} Value`, inr(subtotal))}
            <tr className="bg-slate-100"><td colSpan={2} className={cn(cell, "px-5 py-2.5 text-right font-bold text-slate-700")}>Add Extra Amount</td><td className={cn(cell, "px-5 py-2.5 text-right")}><input aria-label="Add extra amount" inputMode="decimal" value={addValue} onChange={(e) => setAddValue(digits(e.target.value))} className={cn(input, "w-32 border-slate-800 bg-white")} />{bad("addValue") && <p role="alert" className="mt-1 text-xs text-red-600">{bad("addValue")}</p>}</td></tr>
            <tr className="bg-slate-100"><td colSpan={2} className={cn(cell, "px-5 py-2.5 text-right font-bold text-slate-700")}>Less / Discount</td><td className={cn(cell, "px-5 py-2.5 text-right")}><input aria-label="Less or discount" inputMode="decimal" value={discount} onChange={(e) => setDiscount(digits(e.target.value))} className={cn(input, "w-32 border-slate-800 bg-white")} />{bad("discount") && <p role="alert" className="mt-1 text-xs text-red-600">{bad("discount")}</p>}</td></tr>
            {foot(`Total ${purchase ? "Purchase" : "Sale"} Value`, inr(total), "text-indigo-600")}
            {foot(`Total ${otherWord} Value`, inr(other))}
            {foot("Total Profit & Loss", `${profit > 0 ? "+" : ""}${inr(profit)}`, profit >= 0 ? "text-emerald-700" : "text-red-600")}
            <tr><td colSpan={3} className={cn(cell, "px-4 py-3.5 font-bold text-slate-800")}>Vehicle From : {vehicle.from} | Vehicle Type : {vehicle.type || "—"} | Vehicle No : {vehicle.no || "—"}</td></tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
