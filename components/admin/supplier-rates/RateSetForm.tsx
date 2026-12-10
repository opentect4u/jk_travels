"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { CalendarClock, CircleAlert, Clock, IndianRupee, ListChecks, Loader2, MapPin, Plus, Save, Trash2 } from "lucide-react";
import { FormField, FormSection, SearchableSelect, SegmentedField, inputClass } from "@/components/admin/form/controls";
import { ApiError } from "@/lib/api/client";
import { useRateFormOptions, useSaveRateSet, type DutyRow, type RateSet } from "@/lib/admin/supplierRates";
import { cn } from "@/lib/utils/cn";
import { RATES_HREF } from "./AgreementForm";

interface Duty { key: number; id: number; dutyTypeId: string; minHr: string; minKm: string; basicRate: string; extraKmRate: string; extraHrRate: string; nextMoveKm: string; nextMoveHr: string; nextMove: string }
interface Values {
  cityId: string; vehicleTypeId: string; billingPatternId: string;
  overTime: string; outstation: string; outstationOvernight: string; sunday: string; earlyStart: string; earlyStartTime: string; night: string; nightTime: string; extraDuty: string; driverDaily: string;
}
type Errors = Record<string, string>;

const BLANK: Values = { cityId: "", vehicleTypeId: "", billingPatternId: "", overTime: "", outstation: "", outstationOvernight: "", sunday: "", earlyStart: "", earlyStartTime: "06:00", night: "", nightTime: "22:00", extraDuty: "", driverDaily: "" };
let rowKey = 0;
const blankDuty = (): Duty => ({ key: ++rowKey, id: 0, dutyTypeId: "", minHr: "", minKm: "", basicRate: "", extraKmRate: "", extraHrRate: "", nextMoveKm: "0", nextMoveHr: "0", nextMove: "0" });
const fromDuty = (d: DutyRow): Duty => ({ key: ++rowKey, id: d.id, dutyTypeId: String(d.dutyTypeId), minHr: String(d.minHr ?? ""), minKm: String(d.minKm ?? ""), basicRate: String(d.basicRate ?? ""), extraKmRate: d.extraKmRate ?? "", extraHrRate: String(d.extraHrRate ?? ""), nextMoveKm: String(d.nextMoveKm), nextMoveHr: String(d.nextMoveHr), nextMove: String(d.nextMove) });
const fromSet = (s: RateSet): Values => ({
  cityId: String(s.cityId), vehicleTypeId: String(s.vehicleTypeId), billingPatternId: String(s.billingPatternId), overTime: String(s.overTime), outstation: String(s.outstation), outstationOvernight: String(s.outstationOvernight),
  sunday: String(s.sunday), earlyStart: String(s.earlyStart), earlyStartTime: s.earlyStartTime, night: String(s.night), nightTime: s.nightTime, extraDuty: String(s.extraDuty), driverDaily: String(s.driverDaily),
});

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 9);
const decimal = (v: string) => { const [a, b] = v.replace(/[^\d.]/g, "").split("."); return b === undefined ? a.slice(0, 5) : `${a.slice(0, 5)}.${b.slice(0, 2)}`; };

function Affix({ children }: { children: React.ReactNode }) {
  return <div className="relative">{children}<span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400" aria-hidden>₹</span></div>;
}

const DUTY_FIELDS: { key: keyof Duty; label: string; kind: "whole" | "decimal" }[] = [
  { key: "minHr", label: "Min. hours", kind: "whole" }, { key: "minKm", label: "Min. KM", kind: "whole" }, { key: "basicRate", label: "Basic rate ₹", kind: "whole" },
  { key: "extraKmRate", label: "Extra / KM ₹", kind: "decimal" }, { key: "extraHrRate", label: "Extra / hour ₹", kind: "whole" }, { key: "nextMoveKm", label: "Next move KM", kind: "whole" }, { key: "nextMoveHr", label: "Next move hrs", kind: "whole" },
];

/**
 * ONE form for adding and editing a rate set (the rates of one city + vehicle type inside an agreement), with its duty chart.
 * Add: `set` is undefined. Edit: the city and vehicle type are fixed (they identify the set). Rows removed from the chart are deleted on save.
 */
export function RateSetForm({ agreementId, agreementToken, set }: { agreementId: number; agreementToken: string; set?: RateSet }) {
  const router = useRouter();
  const editing = Boolean(set);
  const options = useRateFormOptions(agreementId);
  const opts = options.data;
  const save = useSaveRateSet(agreementId, set?.id);
  const formRef = useRef<HTMLFormElement>(null);

  const [values, setValues] = useState<Values>(set ? fromSet(set) : BLANK);
  const [duties, setDuties] = useState<Duty[]>(set ? set.duties.map(fromDuty) : [blankDuty()]);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const clear = (...keys: string[]) => setErrors((e) => { const n = { ...e }; for (const k of keys) delete n[k]; return n; });
  const set1 = (patch: Partial<Values>) => { setValues((v) => ({ ...v, ...patch })); clear(...Object.keys(patch)); };
  const setDuty = (key: number, i: number, patch: Partial<Duty>) => { setDuties((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r))); clear("duties", ...Object.keys(patch).map((f) => `duties.${i}.${f}`)); };

  const cityOptions = useMemo(() => (opts?.cities ?? []).map((c) => ({ value: String(c.id), label: c.state ? `${c.name}, ${c.state}` : c.name })), [opts]);
  const vehicleOptions = useMemo(() => (opts?.vehicleTypes ?? []).map((v) => ({ value: String(v.id), label: v.name })), [opts]);
  const pattern = values.billingPatternId || String(opts?.defaultBillingPatternId ?? ""); // Pan India Type until another is chosen
  const patternOptions = useMemo(() => (opts?.billingPatterns ?? []).map((b) => ({ value: String(b.id), label: b.name })), [opts]);
  const dutyOptions = (current: string) => {
    const taken = new Set(duties.map((d) => d.dutyTypeId).filter((v) => v && v !== current));
    return (opts?.dutyTypes ?? []).filter((d) => !taken.has(String(d.id))).map((d) => ({ value: String(d.id), label: d.name }));
  };
  const nextOptions = useMemo(() => [{ value: "0", label: "N/A" }, ...(opts?.dutyTypes ?? []).map((d) => ({ value: String(d.id), label: d.name }))], [opts]);

  function validate(): Errors {
    const e: Errors = {};
    if (!editing && !values.cityId) e.cityId = "Select the city.";
    if (!editing && !values.vehicleTypeId) e.vehicleTypeId = "Select the vehicle type.";
    if (!pattern) e.billingPatternId = "Select the billing pattern.";
    for (const k of ["overTime", "outstation", "outstationOvernight", "sunday", "earlyStart", "night", "extraDuty", "driverDaily"] as const) if (values[k] === "") e[k] = "Enter an amount (0 if none).";
    if (!values.earlyStartTime) e.earlyStartTime = "Enter the time.";
    if (!values.nightTime) e.nightTime = "Enter the time.";
    if (duties.length === 0) e.duties = "Add at least one duty type.";
    duties.forEach((d, i) => {
      if (!d.dutyTypeId) e[`duties.${i}.dutyTypeId`] = "Select the duty type.";
      for (const f of DUTY_FIELDS) if (d[f.key] === "") e[`duties.${i}.${f.key}`] = "Required.";
    });
    return e;
  }
  const focusFirst = (e: Errors) => {
    const first = Object.keys(e)[0];
    if (!first) return;
    (formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`) ?? formRef.current?.querySelector<HTMLElement>(`[data-field="${first}"]`))?.focus();
  };

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (save.isPending) return;
    setFormError(null);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return focusFirst(e);
    const body = {
      ...values, billingPatternId: pattern,
      ...(editing ? { cityId: undefined, vehicleTypeId: undefined } : {}),
      duties: duties.map(({ key: _k, ...d }) => d), // eslint-disable-line @typescript-eslint/no-unused-vars
    };
    try {
      await save.mutateAsync(body);
      router.push(`${RATES_HREF}/${agreementToken}/rates?saved=${editing ? "updated" : "created"}`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(err.fields); focusFirst(err.fields); setFormError("Please correct the highlighted fields."); }
      else setFormError(err instanceof Error ? err.message : "Could not save. Please try again.");
    }
  }

  const money = (key: keyof Values, label: string) => (
    <FormField label={label} required error={errors[key]}>
      {(a) => <Affix><input {...a} name={key} inputMode="numeric" value={values[key]} onChange={(e) => set1({ [key]: digits(e.target.value) })} placeholder="0" className={cn(inputClass(errors[key]), "pl-8")} autoComplete="off" /></Affix>}
    </FormField>
  );
  const timeField = (key: "earlyStartTime" | "nightTime", label: string) => (
    <FormField label={label} required error={errors[key]}>
      {(a) => <input {...a} name={key} type="time" value={values[key]} onChange={(e) => set1({ [key]: e.target.value })} className={inputClass(errors[key])} />}
    </FormField>
  );

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5 pb-24">
      {formError && <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}</div>}
      {options.isError && <div role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-200">Could not load the lists. Reload the page to try again.</div>}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="space-y-5">
          <FormSection icon={<MapPin className="size-5" />} title="City & vehicle" description="One set of rates per city and vehicle type in this agreement.">
            <FormField label="City" required error={errors.cityId} hint={editing ? "Fixed once the rates are created." : undefined}>
              {(a) => editing
                ? <input {...a} name="cityId" readOnly disabled value={set?.city ?? ""} className={cn(inputClass(), "bg-slate-50 text-slate-600")} />
                : <SearchableSelect {...a} name="cityId" value={values.cityId} onChange={(v) => set1({ cityId: v })} options={cityOptions} placeholder={opts ? "Select city" : "Loading…"} searchPlaceholder="Search city…" disabled={!opts} error={errors.cityId} />}
            </FormField>
            <FormField label="Vehicle type" required error={errors.vehicleTypeId} hint={editing ? "Fixed once the rates are created." : undefined}>
              {(a) => editing
                ? <input {...a} name="vehicleTypeId" readOnly disabled value={set?.vehicleType ?? ""} className={cn(inputClass(), "bg-slate-50 text-slate-600")} />
                : <SearchableSelect {...a} name="vehicleTypeId" value={values.vehicleTypeId} onChange={(v) => set1({ vehicleTypeId: v })} options={vehicleOptions} placeholder={opts ? "Select vehicle type" : "Loading…"} searchPlaceholder="Search vehicle type…" disabled={!opts} error={errors.vehicleTypeId} />}
            </FormField>
            <FormField label="Billing pattern" required error={errors.billingPatternId} className="sm:col-span-2">
              {(a) => <SegmentedField {...a} name="billingPatternId" value={pattern} onChange={(v) => set1({ billingPatternId: v })} options={patternOptions} error={errors.billingPatternId} />}
            </FormField>
          </FormSection>

          <FormSection icon={<IndianRupee className="size-5" />} title="Allowances" description="Charged on top of the duty chart. Enter 0 where an allowance does not apply.">
            {money("overTime", "Overtime / hour")}
            {money("driverDaily", "Driver daily allowance")}
            {money("outstation", "Outstation allowance")}
            {money("outstationOvernight", "Outstation overnight allowance")}
            {money("sunday", "Sunday allowance")}
            {money("extraDuty", "Extra duty allowance")}
          </FormSection>
        </div>

        <FormSection icon={<Clock className="size-5" />} title="Early start & night" description="The allowance applies when the duty starts before / runs past the time.">
          {money("earlyStart", "Early start allowance")}
          {timeField("earlyStartTime", "Early start before")}
          {money("night", "Night allowance")}
          {timeField("nightTime", "Night allowance after")}
        </FormSection>
      </div>

      <section className="rounded-2xl bg-white ring-1 ring-slate-200" aria-labelledby="duty-chart">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-brand/10 text-brand" aria-hidden><ListChecks className="size-5" /></span>
            <div><h2 id="duty-chart" className="font-bold text-slate-900">Duty chart</h2><p className="text-xs text-slate-500">Package rate per duty type. A duty type can be used once.</p></div>
          </div>
          <button type="button" onClick={() => { setDuties((r) => [...r, blankDuty()]); clear("duties"); }} disabled={!opts || duties.length >= (opts?.dutyTypes.length ?? 0)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-brand ring-1 ring-brand/30 hover:bg-brand/10 disabled:opacity-50"><Plus className="size-4" /> Add duty type</button>
        </header>
        <div className="space-y-3 p-4 sm:p-5">
          {errors.duties && <p role="alert" className="text-sm font-medium text-red-600">{errors.duties}</p>}
          {duties.map((d, i) => (
            <fieldset key={d.key} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
              <legend className="sr-only">Duty {i + 1}</legend>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.6fr)_repeat(7,minmax(0,1fr))_minmax(0,1.3fr)_auto] xl:items-start">
                <div className="min-w-0">
                  <p className="mb-1 text-xs font-semibold text-slate-500 xl:text-[11px]">Duty type <span className="text-red-500">*</span></p>
                  <SearchableSelect name={`duties.${i}.dutyTypeId`} value={d.dutyTypeId} onChange={(v) => setDuty(d.key, i, { dutyTypeId: v })} options={dutyOptions(d.dutyTypeId)} placeholder="Select" searchPlaceholder="Search duty type…" error={errors[`duties.${i}.dutyTypeId`]} />
                  {errors[`duties.${i}.dutyTypeId`] && <p role="alert" className="mt-1 text-xs font-medium text-red-600">{errors[`duties.${i}.dutyTypeId`]}</p>}
                </div>
                {DUTY_FIELDS.map((f) => {
                  const err = errors[`duties.${i}.${f.key}`];
                  return (
                    <div key={f.key} className="min-w-0">
                      <label className="mb-1 block text-xs font-semibold text-slate-500 xl:text-[11px]" htmlFor={`d${d.key}${f.key}`}>{f.label} <span className="text-red-500">*</span></label>
                      <input id={`d${d.key}${f.key}`} name={`duties.${i}.${f.key}`} inputMode={f.kind === "decimal" ? "decimal" : "numeric"} value={d[f.key] as string} onChange={(e) => setDuty(d.key, i, { [f.key]: f.kind === "decimal" ? decimal(e.target.value) : digits(e.target.value) })} placeholder="0" className={cn(inputClass(err), "h-10 px-2.5")} autoComplete="off" aria-invalid={Boolean(err)} />
                      {err && <p role="alert" className="mt-1 text-xs font-medium text-red-600">{err}</p>}
                    </div>
                  );
                })}
                <div className="min-w-0">
                  <p className="mb-1 text-xs font-semibold text-slate-500 xl:text-[11px]">Next move</p>
                  <SearchableSelect name={`duties.${i}.nextMove`} value={d.nextMove} onChange={(v) => setDuty(d.key, i, { nextMove: v })} options={nextOptions} placeholder="N/A" searchPlaceholder="Search duty type…" error={errors[`duties.${i}.nextMove`]} />
                </div>
                <div className="flex items-end justify-end xl:pt-5">
                  <button type="button" onClick={() => { setDuties((r) => r.filter((x) => x.key !== d.key)); clear("duties"); }} disabled={duties.length === 1} className="inline-flex size-10 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-30" title="Remove this duty type" aria-label={`Remove duty ${i + 1}`}><Trash2 className="size-4" /></button>
                </div>
              </div>
            </fieldset>
          ))}
        </div>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="hidden items-center gap-2 text-xs text-slate-500 sm:flex"><CalendarClock className="size-3.5" aria-hidden /><span><span className="text-red-500">*</span> Required fields</span></p>
          <div className="ml-auto flex items-center gap-3">
            <button type="button" onClick={() => router.push(`${RATES_HREF}/${agreementToken}/rates`)} disabled={save.isPending} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={save.isPending || !opts} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {save.isPending ? "Saving…" : editing ? "Save changes" : "Add rates"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
