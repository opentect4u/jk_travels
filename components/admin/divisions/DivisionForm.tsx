"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { BellRing, CalendarClock, CircleAlert, Layers, Loader2, Mail, MessageCircle, Phone, Save, Smartphone, SlidersHorizontal, UserRound } from "lucide-react";
import { FormField, FormSection, SearchableSelect, SegmentedField, ToggleField, inputClass } from "@/components/admin/form/controls";
import { ApiError } from "@/lib/api/client";
import { useDivisionFormOptions, useSaveDivision, type DivisionDetail, type NotifyKey } from "@/lib/admin/divisions";
import { cn } from "@/lib/utils/cn";

export const DIVISIONS_HREF = "/admin/master/divisions";

interface Values { customerId: string; name: string; billingPatternId: string; contactPerson: string; mobile: string; email: string; active: boolean; notify: Record<NotifyKey, boolean> }
type Errors = Partial<Record<"customerId" | "name" | "billingPatternId" | "contactPerson" | "mobile" | "email" | "active", string>>;

const NO_NOTIFY: Values["notify"] = { guestSms: false, guestEmail: false, guestWhatsapp: false, bookingSms: false, bookingEmail: false, bookingWhatsapp: false, otherSms: false, otherEmail: false, otherWhatsapp: false };
const BLANK: Values = { customerId: "", name: "", billingPatternId: "", contactPerson: "", mobile: "", email: "", active: true, notify: NO_NOTIFY };
const fromDivision = (d: DivisionDetail): Values => ({
  customerId: String(d.customerId), name: d.name, billingPatternId: d.billingPatternId ? String(d.billingPatternId) : "", contactPerson: d.contactPerson, mobile: d.mobile, email: d.email, active: d.active,
  notify: {
    guestSms: d.guestSms, guestEmail: d.guestEmail, guestWhatsapp: d.guestWhatsapp, bookingSms: d.bookingSms, bookingEmail: d.bookingEmail, bookingWhatsapp: d.bookingWhatsapp,
    otherSms: d.otherSms, otherEmail: d.otherEmail, otherWhatsapp: d.otherWhatsapp,
  },
});
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// The key prefixes (guest* / booking* / other*) are the legacy column names; the screen labels follow the business roles.
const WHO: { label: string; hint: string; sms: NotifyKey; email: NotifyKey; whatsapp: NotifyKey }[] = [
  { label: "Contact person / Division head", hint: "The contact person of this division", sms: "guestSms", email: "guestEmail", whatsapp: "guestWhatsapp" },
  { label: "Booking person", hint: "The person who made the booking", sms: "bookingSms", email: "bookingEmail", whatsapp: "bookingWhatsapp" },
  { label: "Guest", hint: "The person who travels", sms: "otherSms", email: "otherEmail", whatsapp: "otherWhatsapp" },
];

/** One channel switch (SMS / Email) shown as a pill that lights up when on. */
function Channel({ on, label, icon, onChange }: { on: boolean; label: string; icon: React.ReactNode; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={cn("inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ring-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
        on ? "bg-brand/10 text-brand ring-brand/30" : "bg-white text-slate-500 ring-slate-300 hover:bg-slate-50")}>
      {icon}{label}<span className={cn("ml-1 size-2 rounded-full", on ? "bg-emerald-500" : "bg-slate-300")} aria-hidden />
    </button>
  );
}

/**
 * ONE form for both screens. Add: `division` is undefined. Edit: pass the saved division. The customer is chosen when a division is added
 * and cannot change afterwards (the division takes the customer's branch; addresses and rates belong to it). The backend validates again.
 */
export function DivisionForm({ division, initialCustomerId = "" }: { division?: DivisionDetail; initialCustomerId?: string }) {
  const router = useRouter();
  const editing = Boolean(division);
  const options = useDivisionFormOptions();
  const save = useSaveDivision(division?.id);
  const opts = options.data;
  const formRef = useRef<HTMLFormElement>(null);

  const [values, setValues] = useState<Values>(division ? fromDivision(division) : { ...BLANK, customerId: initialCustomerId });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const set = (patch: Partial<Omit<Values, "notify">>) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((e) => { const next = { ...e }; for (const k of Object.keys(patch)) delete next[k as keyof Errors]; return next; });
  };
  const setNotify = (key: NotifyKey, on: boolean) => setValues((v) => ({ ...v, notify: { ...v.notify, [key]: on } }));

  const customerOptions = useMemo(() => (opts?.customers ?? []).map((c) => ({ value: String(c.id), label: opts?.showBranch && c.branchName ? `${c.name} · ${c.branchName}` : c.name })), [opts]);
  const patternOptions = useMemo(() => (opts?.billingPatterns ?? []).map((b) => ({ value: String(b.id), label: b.name })), [opts]);
  const changed = (key: "mobile" | "email", value: string) => !division || String(division[key] ?? "") !== value;

  function validate(): Errors {
    const e: Errors = {};
    if (!editing && !values.customerId) e.customerId = "Select the customer.";
    if (!values.name.trim()) e.name = "Enter the division name.";
    if (!values.billingPatternId) e.billingPatternId = "Select the billing pattern.";
    if (values.mobile.trim() && changed("mobile", values.mobile.trim()) && !/^\d{10}$/.test(values.mobile.trim())) e.mobile = "Enter a 10-digit mobile number.";
    if (values.email.trim() && changed("email", values.email.trim()) && !EMAIL.test(values.email.trim())) e.email = "Enter a valid email address.";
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
    const body: Record<string, string> = {
      name: values.name.trim(), contactPerson: values.contactPerson.trim(), mobile: values.mobile.trim(), email: values.email.trim(), active: values.active ? "1" : "0", billingPatternId: values.billingPatternId,
      ...Object.fromEntries(Object.entries(values.notify).map(([k, on]) => [k, on ? "1" : "0"])),
    };
    if (!editing) body.customerId = values.customerId;
    try {
      await save.mutateAsync(body);
      router.push(`${DIVISIONS_HREF}?saved=${editing ? "updated" : "created"}`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(err.fields as Errors); focusFirst(err.fields as Errors); setFormError("Please correct the highlighted fields."); }
      else setFormError(err instanceof Error ? err.message : "Could not save. Please try again.");
    }
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5 pb-24">
      {formError && <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}</div>}
      {options.isError && <div role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-200">Could not load customers. Reload the page to try again.</div>}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="space-y-5">
          <FormSection icon={<Layers className="size-5" />} title="Division" description="A unit of a customer, e.g. a plant, department or brand.">
            <FormField label="Customer" required error={errors.customerId} className="sm:col-span-2"
              hint={editing ? "A division stays with the customer it was added to." : "The division is saved in the customer's branch."}>
              {(a) => editing
                ? <input {...a} name="customerId" value={division?.customerName ?? ""} readOnly disabled className={cn(inputClass(), "bg-slate-50 text-slate-600")} />
                : <SearchableSelect {...a} name="customerId" value={values.customerId} onChange={(v) => set({ customerId: v })} options={customerOptions} placeholder={opts ? "Select customer" : "Loading…"} searchPlaceholder="Search customer…" disabled={!opts} error={errors.customerId} />}
            </FormField>
            <FormField label="Division name" required error={errors.name} className="sm:col-span-2">
              {(a) => <input {...a} name="name" value={values.name} onChange={(e) => set({ name: e.target.value })} maxLength={100} placeholder="e.g. Kolkata Plant" className={inputClass(errors.name)} autoComplete="off" autoFocus={editing} />}
            </FormField>
            <FormField label="Billing pattern" required error={errors.billingPatternId} className="sm:col-span-2" hint="How this division's bills are prepared.">
              {(a) => <SegmentedField {...a} name="billingPatternId" value={values.billingPatternId} onChange={(v) => set({ billingPatternId: v })} options={patternOptions} error={errors.billingPatternId} />}
            </FormField>
          </FormSection>

          <FormSection icon={<UserRound className="size-5" />} title="Contact person" description="Optional. Who to reach at this division.">
            <FormField label="Name" error={errors.contactPerson} className="sm:col-span-2">
              {(a) => <input {...a} name="contactPerson" value={values.contactPerson} onChange={(e) => set({ contactPerson: e.target.value })} maxLength={100} placeholder="e.g. Asha Sharma" className={inputClass(errors.contactPerson)} autoComplete="off" />}
            </FormField>
            <FormField label="Contact no." error={errors.mobile} hint="10 digits">
              {(a) => <input {...a} name="mobile" type="tel" inputMode="numeric" value={values.mobile} onChange={(e) => set({ mobile: e.target.value.replace(/\D/g, "").slice(0, 10) })} maxLength={10} placeholder="9830012345" className={inputClass(errors.mobile)} autoComplete="off" />}
            </FormField>
            <FormField label="Email" error={errors.email}>
              {(a) => <input {...a} name="email" type="email" value={values.email} onChange={(e) => set({ email: e.target.value })} maxLength={100} placeholder="name@company.com" className={inputClass(errors.email)} autoComplete="off" />}
            </FormField>
          </FormSection>
        </div>

        <div className="space-y-5">
          <FormSection icon={<BellRing className="size-5" />} title="Booking notifications" description="Who is told about a booking of this division, and how.">
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 sm:col-span-2">
              {WHO.map((w) => (
                <div key={w.label} className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3">
                  <div className="min-w-0"><p className="text-sm font-semibold text-slate-800">{w.label}</p><p className="text-xs text-slate-500">{w.hint}</p></div>
                  <div className="flex gap-2">
                    <Channel on={values.notify[w.sms]} label="SMS" icon={<Smartphone className="size-3.5" aria-hidden />} onChange={(v) => setNotify(w.sms, v)} />
                    <Channel on={values.notify[w.email]} label="Email" icon={<Mail className="size-3.5" aria-hidden />} onChange={(v) => setNotify(w.email, v)} />
                    <Channel on={values.notify[w.whatsapp]} label="WhatsApp" icon={<MessageCircle className="size-3.5" aria-hidden />} onChange={(v) => setNotify(w.whatsapp, v)} />
                  </div>
                </div>
              ))}
            </div>
          </FormSection>

          <FormSection icon={<SlidersHorizontal className="size-5" />} title="Availability" description="Whether the division can be booked.">
            <div className="sm:col-span-2"><ToggleField name="active" label="Active" description="Inactive divisions stay saved but cannot be chosen for new bookings." checked={values.active} onChange={(v) => set({ active: v })} onLabel="Active" offLabel="Inactive" error={errors.active} /></div>
            {editing && <p className="flex items-center gap-2 text-xs text-slate-500 sm:col-span-2"><Phone className="size-3.5 shrink-0" aria-hidden />Branch: <span className="font-semibold text-slate-700">{division?.branchName ?? "—"}</span> (set by the customer)</p>}
          </FormSection>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="hidden items-center gap-2 text-xs text-slate-500 sm:flex"><CalendarClock className="size-3.5" aria-hidden /><span><span className="text-red-500">*</span> Required fields</span></p>
          <div className="ml-auto flex items-center gap-3">
            <button type="button" onClick={() => router.push(DIVISIONS_HREF)} disabled={save.isPending} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={save.isPending || !opts} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {save.isPending ? "Saving…" : editing ? "Save changes" : "Add division"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
