"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Fragment, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Calculator, Check, CircleAlert, TriangleAlert, ChevronDown, ClipboardList, FileText, Loader2, Lock, MapPinned, Plus, ReceiptText, RotateCcw, SearchX, Trash2, TrendingDown, TrendingUp, X } from "lucide-react";
import { FormField, SearchableSelect, inputClass } from "@/components/admin/form/controls";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnDanger, btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { ApiError } from "@/lib/api/client";
import { type BillLine, type DutySide, openDutyFile, useClosePrice, useCloseDuty, useCloseForm, useCloseRates, type CloseFields, type CloseForm, type CloseMode, type PriceResult, type RateSet, type RateSource } from "@/lib/admin/salesDuties";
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

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
/** One line of the bill as the user corrects it: count x rate (the extra hour line has hours + minutes instead of a count). */
type LineState = { n: string; hr: string; min: string; rate: string };
const lineAmount = (key: string, l: LineState) => round2((key === "extraHr" ? Number(l.hr || 0) + Number(l.min || 0) / 60 : Number(l.n || 0)) * Number(l.rate || 0));
const whole = (t: string) => t.replace(/\D/g, "");
const seedLines = (lines: BillLine[]): Record<string, LineState> => Object.fromEntries(lines.map((l) => [l.key, { n: String(l.n ?? 0), hr: String(l.hr ?? 0), min: String(l.min ?? 0), rate: String(l.rate) }]));

interface Item { billingItemId: number; label: string; amount: string; file: File | null; keepId?: number; savedFile?: string }

/** /admin/operations/sales-duties/[token]/close : the trip as it really ran, the bill worked out from it ("Get Price"), then Submit. */
export function CloseSalesDutyPage({ mode = "close", side = "sales" }: { mode?: CloseMode; side?: DutySide }) {
  const { list: LIST_HREF, unbilled: UNBILLED_HREF } = hrefs(side);
  const { token } = useParams<{ token: string }>();
  const decoded = useDecodedId("booking", token);
  const { data, error, isPending } = useCloseForm(decoded.id, mode, side);
  const [round, setRound] = useState(0); // Reset = the form starts again from what was loaded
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
  return <Body key={round} id={decoded.id} data={data} mode={mode} side={side} onReset={() => setRound((r) => r + 1)} />;
}

function Body({ id, data, mode, side, onReset }: { id: number; data: CloseForm; mode: CloseMode; side: DutySide; onReset: () => void }) {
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
    startDate: b.startDate, endDate: b.endDate, startTimeId: String(b.garageStartTimeId ?? b.reportingTimeId), endTimeId: String(o.dropTimes.find((t) => hhmm(t.label) === "00:00")?.id ?? b.dropTimeId), garageOutKm: "", garageInKm: "", parkingAmount: "0", tollAmount: "0",
    vehicleTypeId: String(b.vehicleTypeId), dutyTypeId: String(b.dutyTypeId), lastDayWave: "0", releasingPlace: "", remarks: "",
  });
  const [parking, setParking] = useState<File | null>(null);
  const [toll, setToll] = useState<File | null>(null);
  const [slip, setSlip] = useState<File | null>(null);
  const [items, setItems] = useState<Item[]>(() => (sv?.items ?? []).map((i) => ({ billingItemId: i.billingItemId, label: i.label, amount: String(i.amount), file: null, keepId: i.id, savedFile: i.file })));
  const [add, setAdd] = useState({ billingItemId: "", amount: "0", file: null as File | null });
  const [addError, setAddError] = useState<string | null>(null);
  const edit = mode === "edit";
  // the pricing section: the rates the bill is worked out with. `baseline` = what was last loaded, so a change shows up; `source` says where the fixed ones come from
  const [fixed, setFixed] = useState({ minHr: data.rates.minHr, minKm: data.rates.minKm });
  const [rates, setRates] = useState<RateText>(() => toText(data.rates));
  const [baseline, setBaseline] = useState<RateText>(() => toText(data.rates));
  const [source, setSource] = useState<RateSource>(data.rateSource);
  const [ratesNote, setRatesNote] = useState<string | null>(null);
  const [rateInfo, setRateInfo] = useState<string | null>(data.rateNote ?? null); // no agreement rate: minimums came from the duty type master
  const pairs = data.applicable ?? [];
  const loadRates = useCloseRates(mode, side);
  const [addValue, setAddValue] = useState(String(sv?.addValue ?? 0)); // "add extra amount" and "less / discount" on the bill
  const [discount, setDiscount] = useState(String(sv?.discount ?? 0));
  useEffect(() => { document.querySelector<HTMLInputElement>('input[name="startDate"]')?.focus(); }, []); // the first field to fill
  const [tried, setTried] = useState(false); // Submit was pressed: every missing field is marked
  const [details, setDetails] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const priceErrors = fieldErrors(price.error);
  const errors: Errors = { ...(tried ? priceErrors : Object.fromEntries(Object.entries(priceErrors).filter(([k]) => k.startsWith("rates.")))), ...fieldErrors(save.error) };

  const set = (patch: Partial<typeof f>) => { setF((s) => ({ ...s, ...patch })); save.reset(); };
  const pickFile = (file: File | null, put: (f: File | null) => void) => {
    if (file && file.size > L.maxFileBytes) { setFileError(`${file.name} is larger than 1 MB.`); return; }
    setFileError(null); put(file);
  };

  /** Loads the rates of a source into the pricing section. "master" = what is saved under customer > division > rate details (the supplier's agreement on the purchase side). */
  const reload = (vehicleTypeId: string, dutyTypeId: string, src: RateSource) => {
    setRatesNote(null);
    loadRates.mutate({ id, vehicleTypeId, dutyTypeId, rateSource: src }, {
      onSuccess: (r) => { setFixed({ minHr: r.rates.minHr, minKm: r.rates.minKm }); setRates(toText(r.rates)); setBaseline(toText(r.rates)); setSource(r.source); setRateInfo(r.note ?? null); },
      onError: (e) => setRatesNote(fieldErrors(e).dutyTypeId ?? fieldErrors(e).vehicleTypeId ?? errorText(e)),
    });
  };
  // only the vehicle / duty types that have an applicable rate in the agreement are offered (the one already chosen stays visible); with no agreement nothing is filtered
  const vehicleOptions = pairs.length ? o.vehicleTypes.filter((v) => String(v.id) === f.vehicleTypeId || pairs.some((p) => p.vehicleTypeId === v.id)) : o.vehicleTypes;
  const dutyOptions = pairs.length ? o.dutyTypes.filter((d) => String(d.id) === f.dutyTypeId || pairs.some((p) => p.vehicleTypeId === Number(f.vehicleTypeId) && p.dutyTypeId === d.id)) : o.dutyTypes;
  const pickVehicle = (v: string) => {
    let d = f.dutyTypeId;
    if (pairs.length && !pairs.some((p) => p.vehicleTypeId === Number(v) && p.dutyTypeId === Number(d))) { const first = pairs.find((p) => p.vehicleTypeId === Number(v)); if (first) d = String(first.dutyTypeId); }
    set({ vehicleTypeId: v, dutyTypeId: d }); reload(v, d, edit ? "saved" : "booking");
  };
  const pickDuty = (v: string) => { set({ dutyTypeId: v }); reload(f.vehicleTypeId, v, edit ? "saved" : "booking"); };
  const changed = RATE_FIELDS.filter((x) => rates[x.key] !== baseline[x.key] || (x.time && rates[x.time] !== baseline[x.time]));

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

  // the last day wave only exists for an outstation duty (duty category 2); for any other duty type it is always "No"
  const isOutstation = o.dutyTypes.find((d) => String(d.id) === f.dutyTypeId)?.categoryId === 2;
  const lastDayWave = isOutstation ? f.lastDayWave : "0";
  // the price follows what is typed: every change is priced again (a moment after the last key)
  const priceFields = useMemo<CloseFields>(() => ({
    startDate: f.startDate, endDate: f.endDate, startTimeId: f.startTimeId, endTimeId: f.endTimeId, garageOutKm: f.garageOutKm, garageInKm: f.garageInKm, parkingAmount: f.parkingAmount, tollAmount: f.tollAmount,
    vehicleTypeId: f.vehicleTypeId, dutyTypeId: f.dutyTypeId, lastDayWave, releasingPlace: "", remarks: "",
    items: items.map((i) => ({ billingItemId: i.billingItemId, amount: i.amount })),
    rates: JSON.stringify(rates), rateSource: source,
  }), [f, items, rates, source, lastDayWave]);
  const priceKey = JSON.stringify(priceFields);
  const tripReady = f.garageOutKm !== "" && f.garageInKm !== "" && km > 0;
  const { mutate: runPrice } = price;
  const [result, setResult] = useState<{ data: PriceResult; key: string } | null>(null);
  useEffect(() => {
    if (!tripReady || loadRates.isPending) return;
    const t = setTimeout(() => runPrice({ id, fields: priceFields }, { onSuccess: (data) => setResult({ data, key: priceKey }), onError: () => setResult(null) }), 450);
    return () => clearTimeout(t);
  }, [priceKey, tripReady, loadRates.isPending, id, priceFields, runPrice]);
  const priced = tripReady ? (result?.data ?? null) : null;
  // the bill lines: the calculated ones, or what the user typed over them (kept only while the price is the one they were typed on; any new price starts again)
  const [lineEdit, setLineEdit] = useState<{ key: string; lines: Record<string, LineState> } | null>(null);
  const seed = useMemo(() => (priced ? seedLines(priced.lines) : {}), [priced]);
  const linesEdited = Boolean(result && lineEdit && lineEdit.key === result.key);
  const lines = linesEdited && lineEdit ? lineEdit.lines : seed;
  const setLine = (key: string, patch: Partial<LineState>) => { if (result) setLineEdit({ key: result.key, lines: { ...lines, [key]: { ...lines[key], ...patch } } }); };
  const updating = tripReady && (price.isPending || loadRates.isPending || (result?.key !== priceKey && !price.isError));
  const adjusted = Number(addValue || 0) !== 0 || Number(discount || 0) !== 0;

  const fields = (): CloseFields => ({
    ...f, lastDayWave, items: items.map((i) => ({ billingItemId: i.billingItemId, amount: i.amount, ...(i.keepId ? { keepId: i.keepId } : {}) })),
    rates: JSON.stringify(rates), rateSource: source,
    ...(priced && (adjusted || linesEdited) ? { override: JSON.stringify({ lines: Object.fromEntries(Object.entries(lines).map(([k, l]) => [k, { n: l.n, hr: l.hr, min: l.min, rate: l.rate }])), addValue, discount }) } : {}),
  });
  const submitError = save.isError && !Object.keys(fieldErrors(save.error)).length ? errorText(save.error) : null;
  const ready = priced !== null && !updating && f.releasingPlace.trim() !== "";
  const submit = () => {
    if (!priced || updating || !f.releasingPlace.trim()) { setTried(true); return; }
    save.mutate({ id, fields: fields(), files: { parking, toll, slip, items: items.map((i) => i.file) } }, { onSuccess: () => router.push(mode === "edit" ? UNBILLED_HREF : LIST_HREF) });
  };

  const addItem = () => {
    const found = o.billingItems.find((x) => String(x.id) === add.billingItemId);
    if (!found) return setAddError("Select the billing item.");
    if (!(Number(add.amount) > 0)) return setAddError("Enter an amount above 0.");
    if (items.length >= L.maxItems) return setAddError(`At most ${L.maxItems} billing items.`);
    setAddError(null); setItems([...items, { billingItemId: found.id, label: found.label, amount: add.amount, file: add.file }]); setAdd({ billingItemId: "", amount: "0", file: null });
    setTimeout(() => document.querySelector<HTMLElement>('[name="billingItem"]')?.focus(), 0); // the empty row for the next item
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

  return (
    <>
      <PageHeader title={`${mode === "edit" ? "Edit duty slip" : purchase ? "Close purchase duty" : "Close sales duty"} – ${b.bookingNo}`} description={purchase ? `Supplier: ${b.supplier ?? "—"} | Customer: ${b.customer} | Division: ${b.division}` : `Customer: ${b.customer} | Division: ${b.division}`} actions={<Link href={mode === "edit" ? UNBILLED_HREF : LIST_HREF} className={btnDanger}>Back</Link>} />
      <div className="space-y-5 pb-20">
        {purchase && !edit && data.sales && (data.sales.closed
          ? <div role="status" className="flex items-start gap-2.5 rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-900 ring-1 ring-sky-200"><CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p>The trip details (dates, times, km, parking, toll, billing items, releasing place) are filled in from the <strong>sales</strong> close duty. Check and change them as the supplier&apos;s car ran. Prices come from the supplier&apos;s rate agreement, and this purchase duty is saved separately: later changes here never touch the sales duty.</p></div>
          : <div role="alert" className="flex items-start gap-2.5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-300"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p><strong>The sales duty of this booking is not closed yet.</strong> You can still close the purchase duty now, but nothing is filled in from sales, so enter every trip detail yourself. Once this purchase duty is saved, sales details are not fetched into it later.</p></div>)}
        <section className="overflow-hidden rounded-2xl ring-1 ring-slate-200">
          <h2><button type="button" aria-expanded={details} onClick={() => setDetails(!details)} className="flex w-full items-center justify-between gap-3 bg-indigo-100 px-5 py-3 text-left text-base font-semibold text-indigo-700 hover:bg-indigo-200/70">
            <span className="min-w-0 flex-1">
              <span className="block">{purchase ? "Close purchase duty details" : "Close sales duty details"} – {b.bookingNo}</span>
              <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2 text-left lg:grid-cols-4">
                {([["Driver name", b.driverName], ["Vehicle number", b.vehicleNo], ["Customer", b.customer], ["Division", b.division], ["Guest name", dt.guestList.map((g) => g.name).filter(Boolean).join(", ")], ["Start time", dt.startTime], ["Vehicle type", b.vehicleType], ["City", dt.city]] as [string, string][]).map(([l, v]) => (
                  <span key={l} className="block min-w-0"><dt className="text-xs font-semibold uppercase tracking-wide text-indigo-500">{l}</dt><dd className="break-words text-sm font-semibold text-indigo-900">{v || "—"}</dd></span>
                ))}
              </dl>
            </span>
            <ChevronDown className={cn("size-5 shrink-0 self-start transition-transform", details && "rotate-180")} aria-hidden />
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


        <div className="grid items-start gap-5 xl:grid-cols-2">
          <div className="min-w-0 space-y-5">
            <Card icon={<MapPinned className="size-5" aria-hidden />} title="Trip as it ran" hint="Dates, times and kilometres of the duty">
<div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 2xl:grid-cols-3">
            <FormField label="Start date" required error={errors.startDate}>{(a) => <input {...a} name="startDate" type="date" value={f.startDate} onChange={(e) => set({ startDate: e.target.value })} className={inputClass(errors.startDate)} />}</FormField>
            <FormField label="End date" required error={errors.endDate}>{(a) => <input {...a} type="date" value={f.endDate} min={f.startDate} onChange={(e) => set({ endDate: e.target.value })} className={inputClass(errors.endDate)} />}</FormField>
            <FormField label="Usage day" required>{(a) => <div className="flex"><input {...a} readOnly tabIndex={-1} value={days} className={cn(inputClass(), ro, "rounded-r-none")} /><span className="grid place-items-center rounded-r-xl border border-l-0 border-slate-300 bg-slate-50 px-3 text-sm text-slate-600">Day(s)</span></div>}</FormField>
            <FormField label="Start time" required error={errors.startTimeId}>{(a) => <SearchableSelect {...a} name="startTimeId" value={f.startTimeId} onChange={(v) => set({ startTimeId: v })} options={opt(o.reportingTimes)} placeholder="Select start time" />}</FormField>
            <FormField label="End time" required error={errors.endTimeId}>{(a) => <SearchableSelect {...a} name="endTimeId" value={f.endTimeId} onChange={(v) => set({ endTimeId: v })} options={opt(o.dropTimes.filter((t) => hhmm(t.label) !== "23:59" || String(t.id) === f.endTimeId))} placeholder="Select end time" />}</FormField>
            <FormField label="Usage time" required>{(a) => <div className="flex"><input {...a} readOnly tabIndex={-1} value={Math.floor(totalMin / 60)} className={cn(inputClass(), ro, "rounded-r-none")} /><span className="grid place-items-center border-y border-slate-300 bg-slate-50 px-3 text-sm text-slate-600">Hour</span><input readOnly tabIndex={-1} aria-label="Minutes" value={totalMin % 60} className={cn(inputClass(), ro, "rounded-none border-l-0")} /><span className="grid place-items-center rounded-r-xl border border-l-0 border-slate-300 bg-slate-50 px-3 text-sm text-slate-600">Minute</span></div>}</FormField>
            <FormField label="Garage out KM" required error={errors.garageOutKm}>{(a) => <div className="flex"><input {...a} inputMode="decimal" value={f.garageOutKm} onChange={(e) => set({ garageOutKm: digits(e.target.value) })} className={cn(inputClass(errors.garageOutKm), "rounded-r-none")} /><span className="grid place-items-center rounded-r-xl border border-l-0 border-slate-300 bg-slate-50 px-3 text-sm text-slate-600">KM</span></div>}</FormField>
            <FormField label="Garage in KM" required error={errors.garageInKm}>{(a) => <div className="flex"><input {...a} inputMode="decimal" value={f.garageInKm} onChange={(e) => set({ garageInKm: digits(e.target.value) })} className={cn(inputClass(errors.garageInKm), "rounded-r-none")} /><span className="grid place-items-center rounded-r-xl border border-l-0 border-slate-300 bg-slate-50 px-3 text-sm text-slate-600">KM</span></div>}</FormField>
            <FormField label="Usage KM" required>{(a) => <div className="flex"><input {...a} readOnly tabIndex={-1} value={usageKm || ""} className={cn(inputClass(), ro, "rounded-r-none")} /><span className="grid place-items-center rounded-r-xl border border-l-0 border-slate-300 bg-slate-50 px-3 text-sm text-slate-600">KM</span></div>}</FormField>
          </div>
            </Card>

            <Card icon={<Calculator className="size-5" aria-hidden />} title="Pricing" hint={<>Rates for <b className="text-slate-700">{o.dutyTypes.find((d) => String(d.id) === f.dutyTypeId)?.label ?? b.dutyType}</b></>}
              aside={<div className="flex flex-wrap items-center gap-2"><SourceBadge source={source} purchase={purchase} />
                <button type="button" onClick={() => reload(f.vehicleTypeId, f.dutyTypeId, "master")} disabled={loadRates.isPending} title={purchase ? "Load the rates saved in the supplier's rate agreement" : "Load the rates saved under customer › division › rate details"} className={cn(btnPrimary, "h-9 px-3.5 text-sm")}>{loadRates.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RotateCcw className="size-4" aria-hidden />}Get price</button></div>}>
              <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 2xl:grid-cols-3">
                <FormField label="Vehicle type" required error={errors.vehicleTypeId}>{(a) => <SearchableSelect {...a} name="vehicleTypeId" value={f.vehicleTypeId} onChange={pickVehicle} options={opt(vehicleOptions)} />}</FormField>
                <FormField label="Duty type" required error={errors.dutyTypeId}>{(a) => <SearchableSelect {...a} name="dutyTypeId" value={f.dutyTypeId} onChange={pickDuty} options={opt(dutyOptions)} />}</FormField>
                {!purchase && isOutstation && (<FormField label="Last day wave" required>{(a) => <SearchableSelect {...a} name="lastDayWave" value={f.lastDayWave} onChange={(v) => set({ lastDayWave: v })} options={[{ value: "0", label: "No" }, { value: "1", label: "Yes" }]} />}</FormField>)}
              </div>
              {ratesNote && <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{ratesNote}</p>}

              {rateInfo && <p role="status" className="flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-900 ring-1 ring-amber-200"><CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{rateInfo}</p>}

              <div>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500"><Lock className="size-3.5" aria-hidden />Minimum (read only)</p>
                <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  {([["Min. hour", fixed.minHr, "hr"], ["Min. KM", fixed.minKm, "km"]] as [string, number, string][]).map(([label, v, unit]) => (
                    <div key={label}><span className="mb-1 block text-sm font-semibold text-slate-700">{label}</span>
                      <div className="flex h-10 items-center justify-between rounded-xl bg-slate-100 px-3.5 text-sm font-semibold tabular-nums text-slate-700 ring-1 ring-slate-200"><span>{v}</span><span className="text-xs font-medium text-slate-400">{unit} · locked</span></div></div>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Rates <span className="font-medium normal-case tracking-normal text-slate-400">· change them and the bill on the right follows</span></p>
                  {changed.length > 0 && <button type="button" onClick={() => setRates(baseline)} className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"><RotateCcw className="size-3.5" aria-hidden />{changed.length} changed · reset all</button>}
                </div>
                <div className="grid gap-x-4 gap-y-4 sm:grid-cols-3">
                  {RATE_FIELDS.map((x) => (
                    <RateInput key={x.key} spec={x} value={rates[x.key]} time={x.time ? rates[x.time] : undefined} was={baseline[x.key]} wasTime={x.time ? baseline[x.time] : undefined}
                      error={errors[`rates.${x.key}`] ?? (x.time ? errors[`rates.${x.time}`] : undefined)}
                      onChange={(v) => setRates({ ...rates, [x.key]: v })} onTime={x.time ? (v) => setRates({ ...rates, [x.time as RateKey]: v }) : undefined} onReset={() => setRates({ ...rates, [x.key]: baseline[x.key], ...(x.time ? { [x.time]: baseline[x.time] } : {}) })} />
                  ))}
                </div>
              </div>
            </Card>

            <Card icon={<ReceiptText className="size-5" aria-hidden />} title="Billing items" hint="Parking, toll tax and any other charge">
<div>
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
            </Card>

            <Card icon={<ClipboardList className="size-5" aria-hidden />} title="Release and documents" hint="Where the guest was released and the signed slip">
          <FormField label="Releasing place" required error={errors.releasingPlace} aside={<label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-600"><input type="checkbox" checked={f.releasingPlace !== "" && f.releasingPlace === b.reportingAddress} onChange={(e) => set({ releasingPlace: e.target.checked ? b.reportingAddress : "" })} className="size-4 accent-brand" />Same as reporting address</label>}>
            {(a) => <input {...a} value={f.releasingPlace} maxLength={L.maxLength.releasingPlace} onChange={(e) => set({ releasingPlace: e.target.value })} className={inputClass(errors.releasingPlace)} autoComplete="off" />}
          </FormField>
          <FormField label="Remarks" error={errors.remarks}>{(a) => <textarea {...a} rows={3} value={f.remarks} maxLength={L.maxLength.remarks} onChange={(e) => set({ remarks: e.target.value })} className={cn(inputClass(errors.remarks), "resize-y")} />}</FormField>
              <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 2xl:grid-cols-3">
            <FormField label="Scanned duty slip (max 1 MB)" error={errors.slip}>{(a) => fileInput(a.id, slip, setSlip, "Scanned duty slip", sv?.slipFile, "slip")}</FormField>
              </div>
            </Card>
          </div>

          <PricePanel purchase={purchase} result={priced} updating={updating} tripReady={tripReady} hints={tripReady && price.isError ? (Object.values(priceErrors).length ? Object.values(priceErrors) : [errorText(price.error)]) : []}
            changedKeys={changed.map((x) => x.key)} baseline={baseline} lines={lines} seed={seed} linesEdited={linesEdited} setLine={setLine} onResetLines={() => setLineEdit(null)} addValue={addValue} setAddValue={setAddValue} discount={discount} setDiscount={setDiscount} overrideErrors={errors}
            vehicle={{ from: b.supplier || "JK Travels", type: b.vehicleType, no: b.vehicleNo }} fixedRates={fixed} />
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-400">Dates shown as {showDate(b.startDate)}.</p>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1800px] flex-wrap items-center justify-end gap-3">
          <p role={submitError ? "alert" : "status"} className={cn("mr-auto text-sm", submitError ? "font-medium text-red-600" : "text-slate-500")}>
            {submitError ?? (ready || save.isPending ? "" : !priced ? "Waiting for a price" : updating ? "Waiting for the price to update" : "Enter the releasing place to submit")}
          </p>
          <button type="button" onClick={() => { if (window.confirm("Refresh the form back to the values it opened with?")) onReset(); }} disabled={save.isPending} title="Start again from the values the screen opened with" className="inline-flex h-10 items-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-red-700 disabled:opacity-60"><RotateCcw className="size-4" aria-hidden /> Refresh</button>
          <button type="button" onClick={submit} disabled={save.isPending} className={cn(btnPrimary, !ready && "opacity-60")}>{save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}{edit ? "Save changes" : "Submit"}</button>
        </div>
      </div>
    </>
  );
}

// ---- the pricing section -------------------------------------------------------------------------------------------------------------------
type RateKey = keyof RateSet;
type RateText = Record<RateKey, string>;
const toText = (r: RateSet): RateText => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v)])) as RateText;
interface RateSpec { key: RateKey; label: string; unit: string; decimals?: boolean; time?: RateKey; timeLabel?: string }
/** The rates the user may change (only the minimum hours and minimum km are locked). */
const RATE_FIELDS: RateSpec[] = [
  { key: "basicRate", label: "Basic rate", unit: "per day" },
  { key: "extraHrRate", label: "Extra hour rate", unit: "per hour" },
  { key: "extraKmRate", label: "Extra KM rate", unit: "per km", decimals: true },
];

function Card({ icon, title, hint, aside, children }: { icon: ReactNode; title: string; hint?: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white px-5 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">{icon}</span>
          <div className="min-w-0"><h2 className="text-base font-bold leading-tight text-slate-900">{title}</h2>{hint && <p className="truncate text-xs text-slate-500">{hint}</p>}</div>
        </div>
        {aside}
      </header>
      <div className="space-y-5 p-5">{children}</div>
    </section>
  );
}

function SourceBadge({ source, purchase }: { source: RateSource; purchase: boolean }) {
  const t = source === "master" ? [purchase ? "From the supplier's rate agreement" : "From master rate details", "bg-emerald-50 text-emerald-800 ring-emerald-200"]
    : source === "saved" ? ["From the saved duty slip", "bg-sky-50 text-sky-800 ring-sky-200"] : ["From the booking", "bg-slate-100 text-slate-700 ring-slate-200"];
  return <span className={cn("inline-flex h-9 items-center rounded-full px-3 text-xs font-bold ring-1", t[1])}>{t[0]}</span>;
}

/** One editable rate: the value, the time it applies from where there is one, and what it was when loaded (with a reset) as soon as it is changed. */
function RateInput({ spec, value, time, was, wasTime, error, onChange, onTime, onReset }: {
  spec: RateSpec; value: string; time?: string; was: string; wasTime?: string; error?: string; onChange: (v: string) => void; onTime?: (v: string) => void; onReset: () => void;
}) {
  const id = useId();
  const changed = value !== was || (time !== undefined && time !== wasTime);
  const clean = (s: string) => (spec.decimals ? s.replace(/[^0-9.]/g, "") : s.replace(/\D/g, ""));
  return (
    <div className={cn("rounded-xl p-3 ring-1 transition-colors", error ? "bg-red-50/50 ring-red-300" : changed ? "bg-amber-50/70 ring-amber-300" : "bg-slate-50/60 ring-slate-200")}>
      <label htmlFor={id} className="mb-1.5 flex items-center justify-between gap-2 text-sm font-semibold text-slate-800"><span>{spec.label}</span>
        {changed && <button type="button" onClick={onReset} title="Back to the loaded value" className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100"><RotateCcw className="size-3" aria-hidden />was {inr(Number(was))}{wasTime && wasTime !== "00:00" ? ` · ${wasTime}` : ""}</button>}
      </label>
      <div className="flex gap-2">
        <div className="flex h-10 min-w-0 flex-1 items-center rounded-xl bg-white ring-1 ring-slate-300 focus-within:ring-2 focus-within:ring-brand/40">
          <span className="pl-3 text-sm font-semibold text-slate-400">₹</span>
          <input id={id} inputMode="decimal" value={value} onChange={(e) => onChange(clean(e.target.value))} aria-invalid={Boolean(error)} className="h-full min-w-0 flex-1 bg-transparent px-2 text-right text-sm font-semibold tabular-nums text-slate-900 outline-none" />
          <span className="pr-3 text-[11px] font-medium text-slate-400">{spec.unit}</span>
        </div>
        {onTime && <input type="time" aria-label={`${spec.label}: ${spec.timeLabel}`} title={spec.timeLabel} value={time ?? ""} onChange={(e) => onTime(e.target.value)} className="h-10 w-28 shrink-0 rounded-xl bg-white px-2 text-sm tabular-nums text-slate-800 ring-1 ring-slate-300 outline-none focus:ring-2 focus:ring-brand/40" />}
      </div>
      {spec.timeLabel && <p className="mt-1 text-[11px] text-slate-500">{spec.timeLabel} the time on the right</p>}
      {error && <p role="alert" className="mt-1 text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}


const LINE_RATE_KEY: Record<string, RateKey> = { extraKm: "extraKmRate", extraHr: "extraHrRate" };
const LINE_LABEL: Record<string, string> = { basic: "Basic Rate", extraKm: "Extra KM", extraHr: "Extra Hour", overTime: "Over Time", outstation: "Outstation Allowance", overnight: "Outstation Overnight Allowance", sunday: "Sunday Allowance", early: "Early Start Allowance", night: "Night Allowance", extraDuty: "Extra Duty Allowance", driverDaily: "Driver Daily Allowance" };

/** The right side: the bill for what is typed on the left. Every line is a count x a rate and both can be corrected; the amounts, the total and the profit / loss follow at once. */
function PricePanel({ purchase, result, updating, tripReady, hints, changedKeys, baseline, lines, seed, linesEdited, setLine, onResetLines, addValue, setAddValue, discount, setDiscount, overrideErrors, vehicle, fixedRates }: {
  purchase: boolean; result: PriceResult | null; updating: boolean; tripReady: boolean; hints: string[]; changedKeys: RateKey[]; baseline: RateText;
  lines: Record<string, LineState>; seed: Record<string, LineState>; linesEdited: boolean; setLine: (key: string, patch: Partial<LineState>) => void; onResetLines: () => void;
  addValue: string; setAddValue: (v: string) => void; discount: string; setDiscount: (v: string) => void; overrideErrors: Errors; vehicle: { from: string; type: string; no: string };
  fixedRates: { minHr: number; minKm: number };
}) {
  const c = result?.calc;
  const fixed = result?.fixed;
  const word = purchase ? "Purchase" : "Sales", otherWord = purchase ? "Sales" : "Purchase";
  const amounts = result ? result.lines.map((l) => (lines[l.key] ? lineAmount(l.key, lines[l.key]) : 0)) : [];
  const subtotal = c && fixed ? round2(amounts.reduce((t, a) => t + a, 0) + fixed.parking + fixed.toll + fixed.others) : 0;
  const extra = Number(addValue || 0) - Number(discount || 0);
  const total = round2(subtotal + extra);
  // sales data flows into the purchase screen, never the other way: the comparison exists on the purchase side only, and only once a sales value is saved
  const other = c && purchase ? (c.salesValue ?? 0) : 0;
  const showCompare = purchase && other > 0;
  const profit = c ? round2(other - total) : 0;
  const hrs = result ? Math.floor(result.usageHours) : 0, mins = result ? Math.round((result.usageHours - hrs) * 60) : 0;
  const bad = (key: string) => overrideErrors[`override.${key}`];
  const box = "h-10 rounded-lg bg-white px-2 text-right text-sm font-semibold tabular-nums text-slate-900 ring-1 ring-slate-300 outline-none focus:ring-2 focus:ring-brand/40";
  const pill = "flex h-10 items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 text-sm text-slate-600 ring-1 ring-slate-200";
  const bare = "w-11 rounded bg-transparent text-right font-semibold tabular-nums text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-brand/30";
  const differs = (key: string, field: keyof LineState) => lines[key] !== undefined && seed[key] !== undefined && lines[key][field] !== seed[key][field];
  const mark = (key: string, amount: number) => (["basic", "extraKm", "extraHr"].includes(key) ? (amount > 0 ? <Check className="size-4 text-emerald-600" aria-hidden /> : <X className="size-4 text-red-500" aria-hidden />) : null);
  return (
    <aside aria-label="Price details" className="overflow-hidden rounded-2xl bg-white shadow-lg shadow-slate-900/5 ring-1 ring-slate-200 xl:sticky xl:top-24 xl:max-h-[calc(100dvh-7rem)] xl:overflow-y-auto">
      <div className="bg-gradient-to-br from-slate-900 to-slate-700 px-5 py-4 text-white">
        <div className="flex items-center justify-between gap-2"><p className="text-xs font-bold uppercase tracking-wider text-slate-300">Price details</p>
          {updating && <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold"><Loader2 className="size-3 animate-spin" aria-hidden />Updating…</span>}</div>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div><p className="text-xs text-slate-300">Total {word.toLowerCase()} value</p>
            <p className={cn("text-3xl font-extrabold tabular-nums tracking-tight transition-opacity", (updating || !c) && "opacity-60")}>{c ? `₹ ${inr(total)}` : "₹ —"}</p></div>
          {c && showCompare && <p className={cn("text-right text-xs font-semibold", profit >= 0 ? "text-emerald-300" : "text-red-300")}>{otherWord} ₹ {inr(other)}<br />Profit &amp; loss {profit > 0 ? "+" : ""}{inr(profit)}</p>}
        </div>
        {result && <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-semibold">{[`${result.usageDay} day(s)`, `${hrs}h ${String(mins).padStart(2, "0")}m`, `${inr(result.usageKm)} km`].map((t) => <span key={t} className="rounded-full bg-white/15 px-2.5 py-0.5">{t}</span>)}</div>}
      </div>

      {!c || !fixed ? (
        <div className="space-y-3 p-5 text-sm text-slate-600">
          <p className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3.5 ring-1 ring-slate-200"><Calculator className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden /><span>{!tripReady ? "Enter the garage out and garage in km on the left. The bill appears here; the count and the rate of every line can then be corrected." : updating ? "Working out the price…" : "The price could not be worked out yet."}</span></p>
          {hints.length > 0 && <ul className="space-y-1.5">{hints.slice(0, 5).map((h) => <li key={h} className="flex items-start gap-2 text-xs font-medium text-red-700"><CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />{h}</li>)}</ul>}
        </div>
      ) : (
        <div className={cn("transition-opacity", updating && "opacity-60")}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-5 py-2.5">
            <p className="text-xs text-slate-500">Change the <b className="text-slate-700">count</b> or the <b className="text-slate-700">rate</b> of any line. Changing the trip or the pricing works the bill out again.</p>
            {linesEdited && <button type="button" onClick={onResetLines} className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"><RotateCcw className="size-3.5" aria-hidden />Back to calculated</button>}
          </div>
          <ul className="divide-y divide-slate-100">
            {result.lines.map((l, n) => {
              const st = lines[l.key];
              if (!st) return null;
              const rk = LINE_RATE_KEY[l.key];
              const flag = (field: keyof LineState) => (differs(l.key, field) ? "ring-amber-400 bg-amber-50" : "");
              const rate = <label className="flex items-center gap-1.5"><span className="text-sm text-slate-500">₹</span><input aria-label={`${LINE_LABEL[l.key] ?? l.label} rate`} inputMode="decimal" value={st.rate} onChange={(e) => setLine(l.key, { rate: digits(e.target.value) })} className={cn(box, "w-24", flag("rate"))} /></label>;
              return (
                <li key={l.key} className="px-5 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-semibold text-slate-800">{LINE_LABEL[l.key] ?? l.label}
                      {rk && changedKeys.includes(rk) && <span title={`The rate was ${inr(Number(baseline[rk]))} when loaded`} className="ml-2 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800">rate changed</span>}</p>
                    <p className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold tabular-nums text-slate-900">{mark(l.key, amounts[n])}{inr(amounts[n])}</p>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {l.key === "extraHr" ? (
                      <span className={cn(pill, differs(l.key, "hr") || differs(l.key, "min") ? "ring-amber-400 bg-amber-50" : "")}><input aria-label="Extra hour: hours" inputMode="numeric" value={st.hr} onChange={(e) => setLine(l.key, { hr: whole(e.target.value) })} className={bare} />Hrs :<input aria-label="Extra hour: minutes" inputMode="numeric" value={st.min} onChange={(e) => setLine(l.key, { min: whole(e.target.value) })} className={bare} />Min <b className="text-slate-900">X</b></span>
                    ) : (
                      <span className={cn(pill, flag("n"))}><input aria-label={`${LINE_LABEL[l.key] ?? l.label} count`} inputMode="numeric" value={st.n} onChange={(e) => setLine(l.key, { n: whole(e.target.value) })} className={bare} />{l.unit} <b className="text-slate-900">X</b></span>
                    )}
                    {rate}
                  </div>
                  {bad(l.key) && <p role="alert" className="mt-1 text-xs text-red-600">{bad(l.key)}</p>}
                </li>
              );
            })}
            {([["Parking", fixed.parking], ["Toll tax", fixed.toll], ["Other billing items", fixed.others]] as [string, number][]).map(([label, amount]) => (
              <li key={label} className="flex items-center justify-between px-5 py-2.5 text-sm"><span className="text-slate-700">{label}</span><span className="font-semibold tabular-nums text-slate-900">{inr(amount)}</span></li>
            ))}
          </ul>
          <dl className="space-y-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5 text-sm">
            <div className="flex justify-between"><dt className="font-semibold text-slate-600">{word} value</dt><dd className="font-bold tabular-nums text-slate-900">{inr(subtotal)}</dd></div>
            <div className="flex items-center justify-between gap-3"><dt className="font-semibold text-slate-600">Add extra amount</dt><dd><input aria-label="Add extra amount" inputMode="decimal" value={addValue} onChange={(e) => setAddValue(digits(e.target.value))} className={cn(box, "w-32")} /></dd></div>
            {bad("addValue") && <p role="alert" className="text-right text-xs text-red-600">{bad("addValue")}</p>}
            <div className="flex items-center justify-between gap-3"><dt className="font-semibold text-slate-600">Less / discount</dt><dd><input aria-label="Less or discount" inputMode="decimal" value={discount} onChange={(e) => setDiscount(digits(e.target.value))} className={cn(box, "w-32")} /></dd></div>
            {bad("discount") && <p role="alert" className="text-right text-xs text-red-600">{bad("discount")}</p>}
            <div className="flex items-baseline justify-between border-t border-slate-200 pt-2.5"><dt className="font-bold text-slate-900">Total {word.toLowerCase()} value</dt><dd className="text-lg font-extrabold tabular-nums text-brand">₹ {inr(total)}</dd></div>
          </dl>
          {showCompare && <div className="grid grid-cols-2 gap-3 border-t border-slate-100 p-5 text-sm">
            <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200"><p className="text-xs font-semibold text-slate-500">Total {otherWord.toLowerCase()} value</p><p className="font-bold tabular-nums text-slate-900">₹ {inr(other)}</p></div>
            <div className={cn("rounded-xl p-3 ring-1", profit >= 0 ? "bg-emerald-50 ring-emerald-200" : "bg-red-50 ring-red-200")}>
              <p className={cn("flex items-center gap-1 text-xs font-semibold", profit >= 0 ? "text-emerald-700" : "text-red-600")}>{profit >= 0 ? <TrendingUp className="size-3.5" aria-hidden /> : <TrendingDown className="size-3.5" aria-hidden />}Total profit &amp; loss</p>
              <p className={cn("font-bold tabular-nums", profit >= 0 ? "text-emerald-700" : "text-red-600")}>{profit > 0 ? "+" : ""}{inr(profit)}</p></div>
          </div>}
          <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500"><FileText className="mr-1.5 inline size-3.5 align-text-bottom" aria-hidden />Vehicle from {vehicle.from} · {vehicle.type || "—"} · {vehicle.no || "—"} · Min. {fixedRates.minHr} hr / {fixedRates.minKm} km</p>
        </div>
      )}

    </aside>
  );
}
