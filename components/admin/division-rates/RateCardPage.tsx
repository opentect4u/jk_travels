"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, MapPin, CalendarPlus, CalendarRange, CheckCircle2, CircleAlert, Clock, IndianRupee, ListChecks, Loader2, Lock, Pencil, Receipt, Save } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline, btnPrimary, btnSmall } from "@/components/admin/ui/buttons";
import { FormField, FormSection, SearchableSelect, SegmentedField, inputClass } from "@/components/admin/form/controls";
import { ApiError } from "@/lib/api/client";
import type { CopyResult } from "@/lib/admin/contractFiles";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import {
  useDivisionContracts, useRateCard, useRateFormOptions, useSaveAgreement, useSaveRateCard,
  type Contract, type DivisionContracts, type Period, type RateCard,
} from "@/lib/admin/divisionRates";
import { cn } from "@/lib/utils/cn";
import { ContractDocuments } from "@/components/admin/rate-shared/ContractDocuments";
import { CopyRatesButton } from "@/components/admin/rate-shared/CopyRates";
import { RatePrintSection } from "@/components/admin/rate-shared/RatePrint";
import { formatDate } from "@/lib/utils/format";

const PERIOD_LABEL: Record<Period, string> = { current: "Running", upcoming: "Starts later", expired: "Ended" };
const addDay = (iso: string) => new Date(new Date(`${iso}T00:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);
const digits = (v: string) => v.replace(/\D/g, "").slice(0, 9);
const decimal = (v: string) => { const [a, b] = v.replace(/[^\d.]/g, "").split("."); return b === undefined ? a.slice(0, 5) : `${a.slice(0, 5)}.${b.slice(0, 2)}`; };
const contractLabel = (c: Contract) => `${formatDate(c.fromDate)} – ${formatDate(c.toDate)} · ${PERIOD_LABEL[c.period]}`;

const BACK = "/admin/master/divisions";

/**
 * /admin/master/division-rates?division=<encrypted division id> : the one rate screen of a division.
 * Contract dates (first save, edit, add the next) -> contract dropdown -> vehicle group + city -> duty chart, allowances, early start & night.
 */
export function RateCardPage({ divisionToken }: { divisionToken: string }) {
  const decoded = useDecodedId("division", divisionToken);
  const data = useDivisionContracts(decoded.id);

  if (decoded.status === "loading" || (decoded.status === "ready" && data.isPending)) return null;
  if (decoded.status === "invalid" || data.error || !data.data) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center ring-1 ring-slate-200">
        <p className="font-semibold text-slate-900">Division not found</p>
        <p className="mt-1 text-sm text-slate-500">Open Division Details and use the Rate button of a division.</p>
        <Link href={BACK} className={cn(btnOutline, "mt-4")}>Back to divisions</Link>
      </div>
    );
  }
  return <Loaded data={data.data} />;
}

type Panel = "none" | "edit" | "add";

function Loaded({ data }: { data: DivisionContracts }) {
  const { division, contracts, lastEnd } = data;
  const [picked, setPicked] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>("none");
  const [vehicle, setVehicle] = useState<string | null>(null);
  const [city, setCity] = useState("0"); // 0 = all cities
  const [slot, setSlot] = useState<HTMLElement | null>(null); // where the billing pattern card is drawn (beside vehicle group + city)
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState<(CopyResult & { contractId: number }) | null>(null); // where the last copy came from (shown until another contract is chosen)

  const contract = contracts.find((c) => String(c.id) === picked) ?? contracts.find((c) => c.period === "current") ?? contracts[0] ?? null;
  const options = useRateFormOptions(contract?.id ?? null);
  const opts = options.data;
  const vehicleId = vehicle ?? (opts?.vehicleTypes[0] ? String(opts.vehicleTypes[0].id) : "");
  const card = useRateCard(contract?.id ?? null, city, vehicleId);

  const contractOptions = useMemo(() => contracts.map((c) => ({ value: String(c.id), label: contractLabel(c) })), [contracts]);
  const vehicleOptions = useMemo(() => (opts?.vehicleTypes ?? []).map((v) => ({ value: String(v.id), label: v.name })), [opts]);
  const cityOptions = useMemo(() => [{ value: "0", label: "All cities" }, ...(opts?.cities ?? []).map((c) => ({ value: String(c.id), label: c.state ? `${c.name}, ${c.state}` : c.name }))], [opts]);

  const header = (
    <PageHeader
      title={`Rates of ${division.customerName} · ${division.name}`}
      description="Contract dates, then the rates of each vehicle group and city."
      actions={<Link href={BACK} className={btnOutline}><ArrowLeft className="size-4" /> Divisions</Link>}
    />
  );

  // 1. No contract yet: the dates come first.
  if (!contract) {
    return (
      <>
        {header}
        <DatesPanel key="create" mode="create" divisionId={division.id} onDone={(id) => { setPicked(String(id)); setNotice("Contract dates saved. Now enter the rates."); }} />
      </>
    );
  }

  return (
    <>
      {header}
      {notice && notice !== "Rates saved." && <div role="status" className="mb-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200"><CheckCircle2 className="size-5 shrink-0" /> {notice}</div>}

      {copied && copied.contractId === contract.id && (
        <div role="status" className="mb-4 flex items-start gap-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-emerald-200">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
          <div className="min-w-0 space-y-1">
            <p className="font-semibold">Rates copied from {copied.source.title} · {copied.source.subtitle} ({formatDate(copied.source.fromDate)} – {formatDate(copied.source.toDate)}).</p>
            <p>Copied into this contract ({formatDate(contract.fromDate)} – {formatDate(contract.toDate)}): {copied.sets} {copied.sets === 1 ? "rate set" : "rate sets"} ({copied.added} added, {copied.replaced} replaced).</p>
            <p><span className="font-semibold">Vehicle groups:</span> {copied.vehicleGroups.join(", ")}. <span className="font-semibold">Cities:</span> {copied.cities.join(", ")}.</p>
          </div>
          <button type="button" onClick={() => setCopied(null)} className="ml-auto shrink-0 text-xs font-semibold text-emerald-800 hover:underline">Dismiss</button>
        </div>
      )}

      <section className="mb-5 rounded-2xl bg-white p-4 ring-1 ring-slate-200 sm:p-5" aria-label="Contract dates">
        <div className="flex flex-wrap items-end gap-3">
          <FormField label="Contract dates" className="min-w-[16rem] flex-1">
            {(a) => <SearchableSelect {...a} name="contract" value={String(contract.id)} onChange={(v) => { setPicked(v); setPanel("none"); setNotice(null); setCopied(null); }} options={contractOptions} placeholder="Select contract" searchPlaceholder="Search dates…" />}
          </FormField>
          <button type="button" onClick={() => setPanel(panel === "edit" ? "none" : "edit")} className={cn(btnSmall, "h-11")}><Pencil className="size-3.5" /> Edit dates</button>
          <button type="button" onClick={() => setPanel(panel === "add" ? "none" : "add")} disabled={!lastEnd} className={cn(btnSmall, "h-11")}><CalendarPlus className="size-3.5" /> Add new date</button>
          <CopyRatesButton api="division-rates" contract={contract} onCopied={(res) => { setCopied({ ...res, contractId: contract.id }); setNotice(null); }} />
        </div>
        {panel === "edit" && <div className="mt-4 border-t border-slate-100 pt-4"><DatesPanel key={`edit-${contract.id}`} mode="edit" divisionId={division.id} contract={contract} onCancel={() => setPanel("none")} onDone={() => { setPanel("none"); setNotice("Contract dates saved."); }} /></div>}
        {panel === "add" && lastEnd && <div className="mt-4 border-t border-slate-100 pt-4"><DatesPanel key="add" mode="add" divisionId={division.id} lastEnd={lastEnd} onCancel={() => setPanel("none")} onDone={(id) => { setPicked(String(id)); setPanel("none"); setNotice("New contract dates saved. Enter its rates below."); }} /></div>}
      </section>

      <div className="mb-5 grid items-stretch gap-4 lg:grid-cols-2 [&>section]:mb-0">
        <ContractDocuments key={`docs-${contract.id}`} api="division-rates" agreementId={contract.id} />
        <RatePrintSection key={`print-${contract.id}`} api="division-rates" agreementId={contract.id} />
      </div>

      <div className="mb-5 grid items-stretch gap-4 lg:grid-cols-2">
      <FormSection fill icon={<MapPin className="size-5" />} title="Vehicle group & city" description="Choose whose rates you are entering.">
        <FormField label="Vehicle group" required>
          {(a) => <SearchableSelect {...a} name="vehicleGroup" value={vehicleId} onChange={(v) => { setVehicle(v); setNotice(null); }} options={vehicleOptions} placeholder={opts ? "Select vehicle group" : "Loading…"} searchPlaceholder="Search vehicle group…" disabled={!opts} />}
        </FormField>
        <FormField label="City" required hint="All cities = one rate for every city.">
          {(a) => <SearchableSelect {...a} name="city" value={city} onChange={(v) => { setCity(v); setNotice(null); }} options={cityOptions} placeholder="Select city" searchPlaceholder="Search city…" disabled={!opts} />}
        </FormField>
      </FormSection>
      {/* the billing pattern of the chosen vehicle group + city is drawn here by the rates form below, so both sit on one line */}
      <div ref={setSlot} className="[&>section]:h-full">
        {!(card.data && vehicleId) && <p className="rounded-2xl bg-white p-5 text-sm text-slate-500 ring-1 ring-slate-200">Choose the vehicle group and city to set the billing pattern.</p>}
      </div>
      </div>

      {card.isError && <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">Could not load the rates. Reload the page to try again.</div>}
      {card.data && vehicleId && (
        <CardForm
          key={`${contract.id}-${city}-${vehicleId}-${card.dataUpdatedAt}`}
          agreementId={contract.id} cityId={city} vehicleTypeId={vehicleId} card={card.data} billingSlot={slot}
          saved={notice === "Rates saved."} onSaved={() => setNotice("Rates saved.")}
        />
      )}
    </>
  );
}

// ---- contract dates ------------------------------------------------------------------------------------------------------------
function DatesPanel({ mode, divisionId, contract, lastEnd, onDone, onCancel }: {
  mode: "create" | "edit" | "add"; divisionId: number; contract?: Contract; lastEnd?: string; onDone: (id: number) => void; onCancel?: () => void;
}) {
  const save = useSaveAgreement(mode === "edit" ? contract?.id : undefined);
  const lockedFrom = mode === "add" && lastEnd ? addDay(lastEnd) : null; // the next contract starts the day after the previous one ends
  const [fromDate, setFromDate] = useState(contract?.fromDate ?? lockedFrom ?? "");
  const [toDate, setToDate] = useState(contract?.toDate ?? "");
  const [errors, setErrors] = useState<Partial<Record<"fromDate" | "toDate", string>>>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (save.isPending) return;
    setFormError(null);
    const e: typeof errors = {};
    if (!fromDate) e.fromDate = "Enter the start date.";
    if (!toDate) e.toDate = "Enter the end date.";
    else if (fromDate && toDate < fromDate) e.toDate = "The end date cannot be before the start date.";
    if (!e.fromDate && fromDate && lockedFrom && fromDate < lockedFrom) e.fromDate = "The start date must be on or after the day after the previous contract ends.";
    setErrors(e);
    if (Object.keys(e).length) return;
    const body = new FormData();
    if (mode !== "edit") body.set("divisionId", String(divisionId));
    body.set("fromDate", fromDate);
    body.set("toDate", toDate);
    try {
      const r = await save.mutateAsync(body);
      onDone(r.id);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields as typeof errors);
      else setFormError(err instanceof Error ? err.message : "Could not save. Please try again.");
    }
  }

  const form = (
    <form onSubmit={onSubmit} noValidate className="space-y-3">
      {formError && <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}</div>}
      <div className="flex flex-wrap items-start gap-3">
        <FormField label="From date" required error={errors.fromDate} hint={lockedFrom ? "Earliest: the day after the previous contract ends." : undefined} className="w-full sm:w-52">
          {(a) => <input {...a} name="fromDate" type="date" value={fromDate} onChange={(e) => { setFromDate(e.target.value); setErrors((x) => ({ ...x, fromDate: undefined })); }} min={lockedFrom ?? undefined} className={inputClass(errors.fromDate)} />}
        </FormField>
        <FormField label="End date" required error={errors.toDate} className="w-full sm:w-52">
          {(a) => <input {...a} name="toDate" type="date" value={toDate} min={fromDate || undefined} onChange={(e) => { setToDate(e.target.value); setErrors((x) => ({ ...x, toDate: undefined })); }} className={inputClass(errors.toDate)} />}
        </FormField>
        <div className="flex items-center gap-2 sm:mt-7">
          <button type="submit" disabled={save.isPending} className={cn(btnPrimary, "h-11 disabled:opacity-60")}>{save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} {save.isPending ? "Saving…" : "Save"}</button>
          {onCancel && <button type="button" onClick={onCancel} disabled={save.isPending} className={cn(btnOutline, "h-11")}>Cancel</button>}
        </div>
      </div>
    </form>
  );
  if (mode !== "create") return form;
  return (
    <FormSection icon={<CalendarRange className="size-5" />} title="Contract dates" description="This division has no contract yet. Choose when the contract starts and ends, then save to enter its rates.">
      <div className="sm:col-span-2">{form}</div>
    </FormSection>
  );
}

// ---- the rates of one vehicle group + city -----------------------------------------------------------------------------------------
interface DutyState { dutyTypeId: number; name: string; minHr: string; minKm: string; basicRate: string; extraKmRate: string; extraHrRate: string; applicable: boolean }
// Column order of the duty chart: Duty type, Min. hours, Min. KM, Basic rate, Extra hour, Extra KM, Status.
const DUTY_FIELDS = [
  { key: "minHr", label: "Min. hours", kind: "whole" }, { key: "minKm", label: "Min. KM", kind: "whole" }, { key: "basicRate", label: "Basic rate ₹", kind: "whole" },
  { key: "extraHrRate", label: "Extra / hour ₹", kind: "whole" }, { key: "extraKmRate", label: "Extra / KM ₹", kind: "decimal" },
] as const;
const MONEY = [["overTime", "Overtime / hour"], ["driverDaily", "Driver daily allowance"], ["outstation", "Outstation allowance"], ["outstationOvernight", "Outstation overnight allowance"], ["sunday", "Sunday allowance"], ["extraDuty", "Extra duty allowance"]] as const;
type MoneyKey = (typeof MONEY)[number][0] | "earlyStart" | "night";
interface Values { overTime: string; outstation: string; outstationOvernight: string; sunday: string; earlyStart: string; earlyStartTime: string; night: string; nightTime: string; extraDuty: string; driverDaily: string }

function initial(card: RateCard) {
  const s = card.set;
  const values: Values = s
    ? { overTime: String(s.overTime), outstation: String(s.outstation), outstationOvernight: String(s.outstationOvernight), sunday: String(s.sunday), earlyStart: String(s.earlyStart), earlyStartTime: s.earlyStartTime, night: String(s.night), nightTime: s.nightTime, extraDuty: String(s.extraDuty), driverDaily: String(s.driverDaily) }
    : { overTime: "0", outstation: "0", outstationOvernight: "0", sunday: "0", earlyStart: "0", earlyStartTime: "06:00", night: "0", nightTime: "22:00", extraDuty: "0", driverDaily: "0" }; // nothing is mandatory: 0 until the client has the figures
  const duties: DutyState[] = card.dutyTypes.map((t) => {
    const row = s?.duties.find((d) => d.dutyTypeId === t.id);
    return { dutyTypeId: t.id, name: t.name, minHr: String(t.minHr ?? ""), minKm: String(t.minKm ?? ""), basicRate: String(row?.basicRate ?? ""), extraKmRate: row?.extraKmRate ?? "", extraHrRate: String(row?.extraHrRate ?? ""), applicable: row?.applicable ?? true }; // a duty type is "Applicable" until it is switched off
  });
  return { values, duties };
}

function CardForm({ agreementId, cityId, vehicleTypeId, card, saved, onSaved, billingSlot }: {
  billingSlot: HTMLElement | null; agreementId: number; cityId: string; vehicleTypeId: string; card: RateCard; saved: boolean; onSaved: () => void;
}) {
  const save = useSaveRateCard(agreementId);
  const formRef = useRef<HTMLFormElement>(null);
  const start = useMemo(() => initial(card), [card]);
  const [values, setValues] = useState<Values>(start.values);
  const [duties, setDuties] = useState<DutyState[]>(start.duties);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [billingPatternId, setBillingPatternId] = useState(card.set ? String(card.set.billingPatternId) : String(card.defaultBillingPatternId)) // new rates start as Pan India Type;
  const patternOptions = useMemo(() => card.billingPatterns.map((b) => ({ value: String(b.id), label: b.name })), [card.billingPatterns]);

  const clear = (...keys: string[]) => setErrors((e) => { const n = { ...e }; for (const k of keys) delete n[k]; return n; });
  const set1 = (patch: Partial<Values>) => { setValues((v) => ({ ...v, ...patch })); clear(...Object.keys(patch)); };
  const setDuty = (i: number, patch: Partial<DutyState>) => {
    setDuties((rows) => rows.map((r, n) => {
      if (n !== i) return r;
      const next = { ...r, ...patch };
      const hadFigures = [r.minHr, r.minKm, r.basicRate, r.extraKmRate, r.extraHrRate].some(Boolean);
      if (!("applicable" in patch) && !r.applicable && !hadFigures) next.applicable = true; // typing a figure into an empty row makes it applicable
      return next;
    }));
    clear(...Object.keys(patch).map((f) => `duties.${i}.${f}`));
  };

  /** Allowances, early start and night are optional: a blank amount is saved as 0 and a blank time as 06:00 / 22:00 (the server does the same). */
  function validate() {
    const e: Record<string, string> = {};
    if (!billingPatternId) e.billingPatternId = "Select the billing pattern.";
    return e;
  }
  const focusFirst = (e: Record<string, string>) => {
    const first = Object.keys(e)[0];
    if (first) (formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`) ?? billingSlot?.querySelector<HTMLElement>(`[name="${first}"]`))?.focus();
  };

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (save.isPending) return;
    setFormError(null);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return focusFirst(e);
    try {
      await save.mutateAsync({ cityId, vehicleTypeId, billingPatternId, ...values, duties: duties.map(({ name: _n, ...d }) => d) }); // eslint-disable-line @typescript-eslint/no-unused-vars
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(err.fields); focusFirst(err.fields); setFormError(err.fields.billingPatternId ?? "Please correct the highlighted fields."); }
      else setFormError(err instanceof Error ? err.message : "Could not save. Please try again.");
    }
  }

  const money = (key: MoneyKey, label: string) => (
    <FormField key={key} label={label} error={errors[key]}>
      {(a) => (
        <div className="relative">
          <input {...a} name={key} inputMode="numeric" value={values[key]} onChange={(e) => set1({ [key]: digits(e.target.value) })} placeholder="0" className={cn(inputClass(errors[key]), "pl-8")} autoComplete="off" />
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400" aria-hidden>₹</span>
        </div>
      )}
    </FormField>
  );
  const timeField = (key: "earlyStartTime" | "nightTime", label: string) => (
    <FormField label={label} error={errors[key]}>
      {(a) => <input {...a} name={key} type="time" value={values[key]} onChange={(e) => set1({ [key]: e.target.value })} className={inputClass(errors[key])} />}
    </FormField>
  );

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5 pb-24">
      {saved && !formError && <div role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200"><CheckCircle2 className="size-5 shrink-0" /> Rates saved.</div>}
      {formError && <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}</div>}
      {!card.set && <p className="rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-800 ring-1 ring-sky-200">No rates are saved for this vehicle group and city in this contract yet. Fill them in below.</p>}

      {billingSlot && createPortal(
        <FormSection fill icon={<Receipt className="size-5" />} title="Billing pattern" description="How the bills for this vehicle group and city are prepared.">
          <FormField label="Billing pattern" required error={errors.billingPatternId} className="sm:col-span-2">
            {(a) => <SegmentedField {...a} name="billingPatternId" value={billingPatternId} onChange={(v) => { setBillingPatternId(v); clear("billingPatternId"); }} options={patternOptions} error={errors.billingPatternId} />}
          </FormField>
        </FormSection>, billingSlot)}

      <section className="rounded-2xl bg-white ring-1 ring-slate-200" aria-labelledby="duty-chart">
        <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <span className="grid size-10 place-items-center rounded-xl bg-brand/10 text-brand" aria-hidden><ListChecks className="size-5" /></span>
          <div><h2 id="duty-chart" className="font-bold text-slate-900">Duty chart</h2><p className="text-xs text-slate-500">Min. hours and Min. KM come from the duty type master and cannot be changed here. Leave other figures blank if they do not apply.</p></div>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[56rem] text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr><th className="px-4 py-3">Duty type</th>{DUTY_FIELDS.map((f) => <th key={f.key} className="px-2 py-3">{f.label}</th>)}<th className="px-4 py-3">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {duties.map((d, i) => (
                <tr key={d.dutyTypeId} className={cn(!d.applicable && "bg-slate-50/60")}>
                  <th scope="row" className="px-4 py-3 font-semibold text-slate-800">{d.name}</th>
                  {DUTY_FIELDS.map((f) => {
                    const fromMaster = f.key === "minHr" || f.key === "minKm"; // set in Master > Duty Types, never edited here
                    if (fromMaster) {
                      return (
                        <td key={f.key} className="px-2 py-2 align-top">
                          <span className="flex h-10 w-24 items-center gap-1.5 rounded-xl bg-slate-100 px-2.5 text-sm font-semibold tabular-nums text-slate-700 ring-1 ring-slate-200" title="Set in Master > Duty Types" aria-label={`${d.name} ${f.label} (read only)`}>
                            <Lock className="size-3 shrink-0 text-slate-400" aria-hidden />{d[f.key] === "" ? "—" : d[f.key]}
                          </span>
                        </td>
                      );
                    }
                    const err = errors[`duties.${i}.${f.key}`];
                    return (
                      <td key={f.key} className="px-2 py-2 align-top">
                        <input name={`duties.${i}.${f.key}`} aria-label={`${d.name} ${f.label}`} inputMode={f.kind === "decimal" ? "decimal" : "numeric"} value={d[f.key]} onChange={(e) => setDuty(i, { [f.key]: f.kind === "decimal" ? decimal(e.target.value) : digits(e.target.value) })} className={cn(inputClass(err), "h-10 w-24 px-2.5")} autoComplete="off" aria-invalid={Boolean(err)} />
                        {err && <p role="alert" className="mt-1 max-w-24 text-xs font-medium text-red-600">{err}</p>}
                      </td>
                    );
                  })}
                  <td className="px-4 py-2 align-top">
                    <select name={`duties.${i}.applicable`} aria-label={`${d.name} status`} value={d.applicable ? "1" : "0"} onChange={(e) => setDuty(i, { applicable: e.target.value === "1" })} className={cn(inputClass(), "h-10 w-40 px-2.5", d.applicable ? "text-emerald-700" : "text-slate-500")}>
                      <option value="1">Applicable</option>
                      <option value="0">Not applicable</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <FormSection icon={<IndianRupee className="size-5" />} title="Allowances" description="Charged on top of the duty chart. Optional: 0 until you have the figure, and you can change it any time.">
          {MONEY.map(([k, label]) => money(k, label))}
        </FormSection>
        <FormSection icon={<Clock className="size-5" />} title="Early start & night" description="The allowance applies when the duty starts before / runs past the time.">
          {money("earlyStart", "Early start allowance")}
          {timeField("earlyStartTime", "Early start before")}
          {money("night", "Night allowance")}
          {timeField("nightTime", "Night allowance after")}
        </FormSection>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="hidden text-xs text-slate-500 sm:block">Allowances are optional · you can change them later</p>
          <button type="submit" disabled={save.isPending} className="ml-auto inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">
            {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            {save.isPending ? "Saving…" : "Save rates"}
          </button>
        </div>
      </div>
    </form>
  );
}
