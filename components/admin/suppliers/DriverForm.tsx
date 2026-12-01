"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { CalendarClock, CircleAlert, Loader2, Phone, Save, SlidersHorizontal, UserRound } from "lucide-react";
import { FormField, FormSection, ToggleField, inputClass } from "@/components/admin/form/controls";
import { ApiError } from "@/lib/api/client";
import { useSaveSupplierDriver, type DriverRow } from "@/lib/admin/supplierDrivers";
import { SUPPLIERS_HREF } from "./SupplierForm";

type Errors = Partial<Record<"name" | "mobile" | "mobile2" | "active", string>>;

/** ONE form for both screens. Add: `driver` is undefined. Edit: pass the saved driver. Unchanged legacy numbers are not re-checked. The backend validates again. */
export function SupplierDriverForm({ supplierId, supplierToken, driver }: { supplierId: number; supplierToken: string; driver?: Omit<DriverRow, "ref"> }) {
  const router = useRouter();
  const editing = Boolean(driver);
  const save = useSaveSupplierDriver(supplierId, driver?.id);
  const formRef = useRef<HTMLFormElement>(null);
  const backHref = `${SUPPLIERS_HREF}/${supplierToken}/drivers`;

  const [name, setName] = useState(driver?.name ?? "");
  const [mobile, setMobile] = useState(driver?.mobile ?? "");
  const [mobile2, setMobile2] = useState(driver?.mobile2 ?? "");
  const [active, setActive] = useState(driver?.active ?? true);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const clear = (...keys: (keyof Errors)[]) => setErrors((e) => { const n = { ...e }; for (const k of keys) delete n[k]; return n; });

  function validate(): Errors {
    const e: Errors = {};
    if (!name.trim()) e.name = "Enter the driver's name.";
    if (!mobile.trim()) e.mobile = "Enter the contact number.";
    else if (!(driver && driver.mobile === mobile.trim()) && !/^\d{10}$/.test(mobile.trim())) e.mobile = "Enter a 10-digit mobile number.";
    if (mobile2.trim() && !(driver && driver.mobile2 === mobile2.trim()) && !/^\d{10}$/.test(mobile2.trim())) e.mobile2 = "Enter a 10-digit mobile number.";
    if (mobile2.trim() && mobile2.trim() === mobile.trim()) e.mobile2 = "Contact number 2 must be different from number 1.";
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
    try {
      await save.mutateAsync({ name: name.trim(), mobile: mobile.trim(), mobile2: mobile2.trim(), active: active ? "1" : "0" });
      router.push(`${backHref}?saved=${editing ? "updated" : "created"}`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(err.fields as Errors); focusFirst(err.fields as Errors); setFormError("Please correct the highlighted fields."); }
      else setFormError(err instanceof Error ? err.message : "Could not save. Please try again.");
    }
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5 pb-24">
      {formError && <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}</div>}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="space-y-5">
          <FormSection icon={<UserRound className="size-5" />} title="Driver" description="The driver this supplier provides.">
            <FormField label="Driver name" required error={errors.name} className="sm:col-span-2">
              {(a) => <input {...a} name="name" value={name} onChange={(e) => { setName(e.target.value); clear("name"); }} maxLength={100} placeholder="e.g. Ramesh Kumar" className={inputClass(errors.name)} autoComplete="off" autoFocus={!editing} />}
            </FormField>
          </FormSection>
          <FormSection icon={<Phone className="size-5" />} title="Contact" description="How to reach the driver.">
            <FormField label="Contact no. 1" required error={errors.mobile} hint="10 digits. A supplier cannot list two drivers with the same number.">
              {(a) => <input {...a} name="mobile" type="tel" inputMode="numeric" value={mobile} onChange={(e) => { setMobile(e.target.value.replace(/\D/g, "").slice(0, 10)); clear("mobile", "mobile2"); }} maxLength={10} placeholder="9830012345" className={inputClass(errors.mobile)} autoComplete="off" />}
            </FormField>
            <FormField label="Contact no. 2" error={errors.mobile2}>
              {(a) => <input {...a} name="mobile2" type="tel" inputMode="numeric" value={mobile2} onChange={(e) => { setMobile2(e.target.value.replace(/\D/g, "").slice(0, 10)); clear("mobile2"); }} maxLength={10} placeholder="Optional" className={inputClass(errors.mobile2)} autoComplete="off" />}
            </FormField>
          </FormSection>
        </div>
        <FormSection icon={<SlidersHorizontal className="size-5" />} title="Availability" description="Whether the driver can be allotted to new duties.">
          <div className="sm:col-span-2"><ToggleField name="active" label="Active" description="Inactive drivers stay saved but cannot be allotted." checked={active} onChange={(v) => { setActive(v); clear("active"); }} onLabel="Active" offLabel="Inactive" error={errors.active} /></div>
        </FormSection>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="hidden items-center gap-2 text-xs text-slate-500 sm:flex"><CalendarClock className="size-3.5" aria-hidden /><span><span className="text-red-500">*</span> Required fields</span></p>
          <div className="ml-auto flex items-center gap-3">
            <button type="button" onClick={() => router.push(backHref)} disabled={save.isPending} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={save.isPending} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {save.isPending ? "Saving…" : editing ? "Save changes" : "Add driver"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
