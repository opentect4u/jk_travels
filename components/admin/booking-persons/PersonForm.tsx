"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { CalendarClock, CircleAlert, Layers, Loader2, Plus, Save, SlidersHorizontal, Trash2, UserRound, Users } from "lucide-react";
import { FormField, FormSection, SearchableSelect, ToggleField, inputClass } from "@/components/admin/form/controls";
import { ApiError } from "@/lib/api/client";
import { usePersonFormOptions, useSavePerson, type PersonDetail } from "@/lib/admin/bookingPersons";
import { cn } from "@/lib/utils/cn";

export const PERSONS_HREF = "/admin/master/booking-persons";

interface Row { key: number; name: string; mobile: string; email: string }
type Errors = Record<string, string>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^\d{8,12}$/;
let rowKey = 0;
const blankRow = (): Row => ({ key: ++rowKey, name: "", mobile: "", email: "" });

/**
 * ONE form for both screens. Add: pick the division, then list one or several people. Edit: one person; the division is fixed.
 * Unchanged legacy values (an old short phone number, say) are not re-checked. The backend validates again.
 */
export function PersonForm({ person }: { person?: PersonDetail }) {
  const router = useRouter();
  const editing = Boolean(person);
  const options = usePersonFormOptions();
  const save = useSavePerson(person?.id);
  const opts = options.data;
  const formRef = useRef<HTMLFormElement>(null);

  const [divisionId, setDivisionId] = useState(person ? String(person.divisionId) : "");
  const [rows, setRows] = useState<Row[]>(person ? [{ key: ++rowKey, name: person.name, mobile: person.mobile, email: person.email }] : [blankRow()]);
  const [active, setActive] = useState(person?.active ?? true);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const clear = (...keys: string[]) => setErrors((e) => { const n = { ...e }; for (const k of keys) delete n[k]; return n; });
  const setRow = (key: number, i: number, patch: Partial<Row>) => { setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x))); clear(...Object.keys(patch).map((f) => (editing ? f : `people.${i}.${f}`)), "people"); };
  const errKey = (i: number, f: string) => (editing ? f : `people.${i}.${f}`);

  const divisionOptions = useMemo(() => (opts?.divisions ?? []).map((d) => ({ value: String(d.id), label: `${d.customerName} · ${d.name}${opts?.showBranch && d.branchName ? ` · ${d.branchName}` : ""}` })), [opts]);

  function validate(): Errors {
    const e: Errors = {};
    if (!editing && !divisionId) e.divisionId = "Select the division.";
    rows.forEach((r, i) => {
      if (!r.name.trim()) e[errKey(i, "name")] = "Enter the name.";
      if (!r.mobile.trim()) e[errKey(i, "mobile")] = "Enter the contact number.";
      else if (!(person && person.mobile === r.mobile.trim()) && !PHONE.test(r.mobile.trim())) e[errKey(i, "mobile")] = "Enter 8-12 digits (numbers only).";
      if (r.email.trim() && !(person && person.email === r.email.trim()) && !EMAIL.test(r.email.trim())) e[errKey(i, "email")] = "Enter a valid email address.";
    });
    return e;
  }
  const focusFirst = (e: Errors) => {
    const first = Object.keys(e)[0];
    if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  };

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (save.isPending) return;
    setFormError(null);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return focusFirst(e);
    const people = rows.map((r) => ({ name: r.name.trim(), mobile: r.mobile.trim(), email: r.email.trim() }));
    try {
      await save.mutateAsync(editing ? { ...people[0], active: active ? "1" : "0" } : { divisionId, people });
      router.push(`${PERSONS_HREF}?saved=${editing ? "updated" : "created"}&n=${people.length}`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(err.fields); focusFirst(err.fields); setFormError("Please correct the highlighted fields."); }
      else setFormError(err instanceof Error ? err.message : "Could not save. Please try again.");
    }
  }

  const personFields = (r: Row, i: number) => (
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.3fr)_auto] sm:items-start">
      <FormField label="Name" required error={errors[errKey(i, "name")]}>
        {(a) => <input {...a} name={errKey(i, "name")} value={r.name} onChange={(e) => setRow(r.key, i, { name: e.target.value })} maxLength={100} placeholder="e.g. Mr. Avijit Hazra" className={inputClass(errors[errKey(i, "name")])} autoComplete="off" autoFocus={editing || i === 0 ? undefined : true} />}
      </FormField>
      <FormField label="Contact no." required error={errors[errKey(i, "mobile")]}>
        {(a) => <input {...a} name={errKey(i, "mobile")} type="tel" inputMode="numeric" value={r.mobile} onChange={(e) => setRow(r.key, i, { mobile: e.target.value.replace(/\D/g, "").slice(0, 12) })} maxLength={12} placeholder="9830012345" className={inputClass(errors[errKey(i, "mobile")])} autoComplete="off" />}
      </FormField>
      <FormField label="Email" error={errors[errKey(i, "email")]}>
        {(a) => <input {...a} name={errKey(i, "email")} type="email" value={r.email} onChange={(e) => setRow(r.key, i, { email: e.target.value })} maxLength={100} placeholder="Optional" className={inputClass(errors[errKey(i, "email")])} autoComplete="off" />}
      </FormField>
      {!editing && (
        <div className="flex sm:pt-7">
          <button type="button" onClick={() => { setRows((x) => x.filter((y) => y.key !== r.key)); clear("people"); }} disabled={rows.length === 1} className="inline-flex size-11 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-30" title="Remove this person" aria-label={`Remove person ${i + 1}`}><Trash2 className="size-4" /></button>
        </div>
      )}
    </div>
  );

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5 pb-24">
      {formError && <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}</div>}
      {options.isError && <div role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-200">Could not load divisions. Reload the page to try again.</div>}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <FormSection icon={<Layers className="size-5" />} title="Division" description="Whose booking person this is.">
            <FormField label="Customer · Division" required error={errors.divisionId} className="sm:col-span-2" hint={editing ? "A person stays with the division they were added to." : "The people are saved in the division's branch."}>
              {(a) => editing
                ? <input {...a} name="divisionId" readOnly disabled value={`${person?.customerName} · ${person?.divisionName}`} className={cn(inputClass(), "bg-slate-50 text-slate-600")} />
                : <SearchableSelect {...a} name="divisionId" value={divisionId} onChange={(v) => { setDivisionId(v); clear("divisionId"); }} options={divisionOptions} placeholder={opts ? "Select customer · division" : "Loading…"} searchPlaceholder="Search customer or division…" disabled={!opts} error={errors.divisionId} />}
            </FormField>
          </FormSection>

          {editing ? (
            <FormSection icon={<UserRound className="size-5" />} title="Person" description="Name and how to reach them.">
              <div className="sm:col-span-2">{personFields(rows[0], 0)}</div>
            </FormSection>
          ) : (
            <section className="rounded-2xl bg-white ring-1 ring-slate-200" aria-labelledby="people-heading">
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-brand/10 text-brand" aria-hidden><Users className="size-5" /></span>
                  <div><h2 id="people-heading" className="font-bold text-slate-900">People</h2><p className="text-xs text-slate-500">Add one or several people of this division at once.</p></div>
                </div>
                <button type="button" onClick={() => { setRows((r) => [...r, blankRow()]); clear("people"); }} disabled={rows.length >= (opts?.maxPeople ?? 20)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-brand ring-1 ring-brand/30 hover:bg-brand/10 disabled:opacity-50"><Plus className="size-4" /> Add another person</button>
              </header>
              <div className="space-y-4 p-5">
                {errors.people && <p role="alert" className="text-sm font-medium text-red-600">{errors.people}</p>}
                {rows.map((r, i) => <div key={r.key} className={cn(i > 0 && "border-t border-slate-100 pt-4")}>{personFields(r, i)}</div>)}
              </div>
            </section>
          )}
        </div>

        {editing && (
          <FormSection icon={<SlidersHorizontal className="size-5" />} title="Availability" description="Whether the person can be chosen on new bookings.">
            <div className="sm:col-span-2"><ToggleField name="active" label="Active" description="Inactive people stay saved but cannot be chosen for new bookings." checked={active} onChange={setActive} onLabel="Active" offLabel="Inactive" error={errors.active} /></div>
            <p className="text-xs text-slate-500 sm:col-span-2">Branch: <span className="font-semibold text-slate-700">{person?.branchName ?? "—"}</span> (set by the division)</p>
          </FormSection>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="hidden items-center gap-2 text-xs text-slate-500 sm:flex"><CalendarClock className="size-3.5" aria-hidden /><span><span className="text-red-500">*</span> Required fields</span></p>
          <div className="ml-auto flex items-center gap-3">
            <button type="button" onClick={() => router.push(PERSONS_HREF)} disabled={save.isPending} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={save.isPending || !opts} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {save.isPending ? "Saving…" : editing ? "Save changes" : rows.length > 1 ? `Add ${rows.length} people` : "Add person"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
