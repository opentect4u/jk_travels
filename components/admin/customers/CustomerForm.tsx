"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { CalendarClock, CircleAlert, Link2, Loader2, Phone, Save, SlidersHorizontal, UserRound } from "lucide-react";
import { FormField, FormSection, SearchableSelect, SegmentedField, ToggleField, inputClass } from "@/components/admin/form/controls";
import { ApiError } from "@/lib/api/client";
import { useCustomerFormOptions, useSaveCustomer, type CustomerDetail } from "@/lib/admin/customers";
import { cn } from "@/lib/utils/cn";

export const CUSTOMERS_HREF = "/admin/master/customers";

interface Values { name: string; mobile: string; email: string; address: string; isSupplier: string; supplierId: string; active: boolean; branchId: string }
type Errors = Partial<Record<keyof Values, string>>;

const BLANK: Values = { name: "", mobile: "", email: "", address: "", isSupplier: "0", supplierId: "", active: true, branchId: "" };
const fromCustomer = (c: CustomerDetail): Values => ({
  name: c.name, mobile: c.mobile, email: c.email, address: c.address, isSupplier: c.isSupplier ? "1" : "0", supplierId: c.supplierId ? String(c.supplierId) : "", active: c.active, branchId: String(c.branchId),
});
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * ONE form for both screens. Add: `customer` is undefined. Edit: pass the saved customer. The branch is chosen when a customer is added and
 * cannot change afterwards (its divisions, rates and bookings belong to it). The backend validates everything again.
 */
export function CustomerForm({ customer }: { customer?: CustomerDetail }) {
  const router = useRouter();
  const editing = Boolean(customer);
  const save = useSaveCustomer(customer?.id);
  const formRef = useRef<HTMLFormElement>(null);

  const [values, setValues] = useState<Values>(customer ? fromCustomer(customer) : BLANK);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const set = (patch: Partial<Values>) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((e) => { const next = { ...e }; for (const k of Object.keys(patch)) delete next[k as keyof Errors]; return next; });
  };

  const options = useCustomerFormOptions(values.branchId, customer?.id ?? 0);
  const opts = options.data;
  const locked = Boolean(opts?.branchLocked) || editing;
  const shownBranch = editing ? values.branchId : opts?.branchLocked ? String(opts.activeBranchId ?? "") : values.branchId;
  const branchOptions = useMemo(() => (opts?.branches ?? []).map((b) => ({ value: String(b.id), label: `${b.name} (${b.code})` })), [opts]);
  const supplierOptions = useMemo(() => (opts?.suppliers ?? []).map((s) => ({ value: String(s.id), label: s.owner ? `${s.name} (${s.owner})` : s.name })), [opts]);
  const isSupplier = values.isSupplier === "1";

  /** Unchanged legacy values are not re-checked (old records may hold values that would not pass today's rules). */
  const changed = (key: "mobile" | "email", value: string) => !customer || String(customer[key] ?? "") !== value;

  function validate(): Errors {
    const e: Errors = {};
    if (!values.name.trim()) e.name = "Enter the customer name.";
    if (values.mobile.trim() && changed("mobile", values.mobile.trim()) && !/^\d{10}$/.test(values.mobile.trim())) e.mobile = "Enter a 10-digit mobile number.";
    if (values.email.trim() && changed("email", values.email.trim()) && !EMAIL.test(values.email.trim())) e.email = "Enter a valid email address.";
    if (isSupplier && !values.supplierId) e.supplierId = "Select the supplier.";
    if (!locked && !values.branchId) e.branchId = "Select the branch this customer belongs to.";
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
      name: values.name.trim(), mobile: values.mobile.trim(), email: values.email.trim(), address: values.address.trim(),
      isSupplier: values.isSupplier, supplierId: isSupplier ? values.supplierId : "", active: values.active ? "1" : "0",
    };
    if (!locked) body.branchId = values.branchId;
    try {
      await save.mutateAsync(body);
      router.push(`${CUSTOMERS_HREF}?saved=${editing ? "updated" : "created"}`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(err.fields as Errors); focusFirst(err.fields as Errors); setFormError("Please correct the highlighted fields."); }
      else setFormError(err instanceof Error ? err.message : "Could not save. Please try again.");
    }
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5 pb-24">
      {formError && <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}</div>}
      {options.isError && <div role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-200">Could not load branches and suppliers. Reload the page to try again.</div>}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="space-y-5">
          <FormSection icon={<UserRound className="size-5" />} title="Customer" description="The company or person you bill.">
            <FormField label="Customer name" required error={errors.name} className="sm:col-span-2">
              {(a) => <input {...a} name="name" value={values.name} onChange={(e) => set({ name: e.target.value })} maxLength={100} placeholder="e.g. Alembic Pharmaceuticals Limited" className={inputClass(errors.name)} autoComplete="off" autoFocus={!editing} />}
            </FormField>
            <FormField label="Address" error={errors.address} className="sm:col-span-2">
              {(a) => <textarea {...a} name="address" rows={3} value={values.address} onChange={(e) => set({ address: e.target.value })} maxLength={500} placeholder="Optional" className={cn(inputClass(errors.address), "resize-y")} />}
            </FormField>
          </FormSection>

          <FormSection icon={<Phone className="size-5" />} title="Contact" description="Optional. Used on invoices and notifications.">
            <FormField label="Contact no." error={errors.mobile} hint="10 digits">
              {(a) => <input {...a} name="mobile" type="tel" inputMode="numeric" value={values.mobile} onChange={(e) => set({ mobile: e.target.value.replace(/\D/g, "").slice(0, 10) })} maxLength={10} placeholder="9830012345" className={inputClass(errors.mobile)} autoComplete="off" />}
            </FormField>
            <FormField label="Email" error={errors.email}>
              {(a) => <input {...a} name="email" type="email" value={values.email} onChange={(e) => set({ email: e.target.value })} maxLength={100} placeholder="accounts@company.com" className={inputClass(errors.email)} autoComplete="off" />}
            </FormField>
          </FormSection>
        </div>

        <div className="space-y-5">
          <FormSection icon={<Link2 className="size-5" />} title="Customer type" description="A customer can also be one of your suppliers.">
            <div className="sm:col-span-2">
              <FormField label="Type" required error={errors.isSupplier}>
                {(a) => <SegmentedField {...a} name="isSupplier" value={values.isSupplier} onChange={(v) => set({ isSupplier: v, supplierId: v === "1" ? values.supplierId : "" })} options={[{ value: "0", label: "Customer only" }, { value: "1", label: "Customer with Supplier" }]} error={errors.isSupplier} />}
              </FormField>
            </div>
            {isSupplier && (
              <FormField label="Supplier" required error={errors.supplierId} className="sm:col-span-2" hint={supplierOptions.length === 0 && opts ? "No free supplier in this branch. Suppliers already linked to another customer are not listed." : "Only suppliers of this branch that are not linked to another customer are listed."}>
                {(a) => <SearchableSelect {...a} name="supplierId" value={values.supplierId} onChange={(v) => set({ supplierId: v })} options={supplierOptions} placeholder={!shownBranch ? "Select the branch first" : opts ? "Select supplier" : "Loading…"} searchPlaceholder="Search supplier…" disabled={!shownBranch || !opts} error={errors.supplierId} />}
              </FormField>
            )}
          </FormSection>

          <FormSection icon={<SlidersHorizontal className="size-5" />} title="Availability" description="Branch and whether the customer can be booked.">
            <div className="sm:col-span-2"><ToggleField name="active" label="Active" description="Inactive customers stay saved but cannot be chosen for new bookings." checked={values.active} onChange={(v) => set({ active: v })} onLabel="Active" offLabel="Inactive" error={errors.active} /></div>
            <FormField label="Branch" required error={errors.branchId} className="sm:col-span-2"
              hint={editing ? "A customer stays in the branch it was added to." : locked ? "You are working inside one branch, so the customer belongs to it. Switch to Global to choose another branch." : "The branch this customer belongs to."}>
              {(a) => <SearchableSelect {...a} name="branchId" value={shownBranch} onChange={(v) => set({ branchId: v, supplierId: "" })} options={branchOptions} placeholder={opts ? "Select branch" : "Loading…"} searchPlaceholder="Search branch…" disabled={!opts || locked} error={errors.branchId} />}
            </FormField>
          </FormSection>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="hidden items-center gap-2 text-xs text-slate-500 sm:flex"><CalendarClock className="size-3.5" aria-hidden /><span><span className="text-red-500">*</span> Required fields</span></p>
          <div className="ml-auto flex items-center gap-3">
            <button type="button" onClick={() => router.push(CUSTOMERS_HREF)} disabled={save.isPending} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={save.isPending || !opts} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {save.isPending ? "Saving…" : editing ? "Save changes" : "Add customer"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
