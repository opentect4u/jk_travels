"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { CalendarClock, CircleAlert, FileText, Landmark, Link2, Loader2, MapPin, Percent, Phone, Receipt, Save, SlidersHorizontal, Truck } from "lucide-react";
import { FormField, FormSection, PreviewFileField, SearchableSelect, SegmentedField, ToggleField, inputClass } from "@/components/admin/form/controls";
import { ApiError } from "@/lib/api/client";
import { fetchAddressFile } from "@/lib/admin/supplierAddresses";
import { useSaveSupplier, useSupplierFormOptions, type SupplierDetail } from "@/lib/admin/suppliers";
import { cn } from "@/lib/utils/cn";

export const SUPPLIERS_HREF = "/admin/master/suppliers";

interface Values {
  name: string; owner: string; billingPatternId: string; mobile: string; mobile2: string; email: string; isCustomer: string; customerId: string; active: boolean; branchId: string;
  bankName: string; bankBranch: string; branchCode: string; accountTypeId: string; holderName: string; accountNo: string; ifscCode: string; bankAddress: string;
  /** The supplier's one address (sent as `addr_*`). */
  addr_stateId: string; addr_cityId: string; addr_billingAddress: string; addr_gstApplicable: string; addr_gstNo: string; addr_gstPer: string; addr_panNo: string; addr_tds: string; addr_tdsPer: string;
}
type Errors = Partial<Record<keyof Values | "addr_gstAttach" | "addr_panAttach", string>>;

const BLANK: Values = { name: "", owner: "", billingPatternId: "", mobile: "", mobile2: "", email: "", isCustomer: "0", customerId: "", active: true, branchId: "", bankName: "", bankBranch: "", branchCode: "", accountTypeId: "", holderName: "", accountNo: "", ifscCode: "", bankAddress: "",
  addr_stateId: "", addr_cityId: "", addr_billingAddress: "", addr_gstApplicable: "1", addr_gstNo: "", addr_gstPer: "0", addr_panNo: "", addr_tds: "1", addr_tdsPer: "" };
const fromSupplier = (s: SupplierDetail): Values => ({
  name: s.name, owner: s.owner, billingPatternId: s.billingPatternId ? String(s.billingPatternId) : "", mobile: s.mobile, mobile2: s.mobile2, email: s.email, isCustomer: s.isCustomer ? "1" : "0", customerId: s.customerId ? String(s.customerId) : "", active: s.active, branchId: String(s.branchId),
  bankName: s.bankName, bankBranch: s.bankBranch, branchCode: s.branchCode, accountTypeId: s.accountTypeId ? String(s.accountTypeId) : "", holderName: s.holderName, accountNo: s.accountNo, ifscCode: s.ifscCode, bankAddress: s.bankAddress,
  addr_stateId: s.address ? String(s.address.stateId) : "", addr_cityId: s.address ? String(s.address.cityId) : "", addr_billingAddress: s.address?.billingAddress ?? "",
  addr_gstApplicable: s.address && !s.address.gstApplicable ? "2" : "1", addr_gstNo: s.address?.gstNo ?? "", addr_gstPer: String(s.address?.gstPer ?? 0), addr_panNo: s.address?.panNo ?? "",
  addr_tds: s.address && !s.address.tds ? "2" : "1", addr_tdsPer: s.address?.tds ? String(s.address.tdsPer) : "",
});
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const GST = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;
const YES_NO = [{ value: "1", label: "Yes" }, { value: "2", label: "No" }];

/**
 * ONE form for both screens. Add: `supplier` is undefined. Edit: pass the saved supplier. The branch is chosen when a supplier is added and
 * cannot change afterwards (its vehicles, drivers and agreements belong to it). Bank details are optional. A supplier has ONE address (billing address,
 * GST, PAN, TDS) which is saved together with the supplier. The backend validates again.
 */
export function SupplierForm({ supplier }: { supplier?: SupplierDetail }) {
  const router = useRouter();
  const editing = Boolean(supplier);
  const save = useSaveSupplier(supplier?.id);
  const formRef = useRef<HTMLFormElement>(null);

  const [values, setValues] = useState<Values>(supplier ? fromSupplier(supplier) : BLANK);
  const [file, setFile] = useState<File | null>(null); // a new GST certificate
  const [removed, setRemoved] = useState(false);
  const [panFile, setPanFile] = useState<File | null>(null); // a new PAN card
  const [panRemoved, setPanRemoved] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const set = (patch: Partial<Values>) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((e) => { const next = { ...e }; for (const k of Object.keys(patch)) delete next[k as keyof Errors]; return next; });
  };

  const options = useSupplierFormOptions(values.branchId, supplier?.id ?? 0);
  const opts = options.data;
  const locked = Boolean(opts?.branchLocked) || editing;
  const shownBranch = editing ? values.branchId : opts?.branchLocked ? String(opts.activeBranchId ?? "") : values.branchId;
  const branchOptions = useMemo(() => (opts?.branches ?? []).map((b) => ({ value: String(b.id), label: `${b.name} (${b.code})` })), [opts]);
  const customerOptions = useMemo(() => (opts?.customers ?? []).map((c) => ({ value: String(c.id), label: c.name })), [opts]);
  const patternOptions = useMemo(() => (opts?.billingPatterns ?? []).map((b) => ({ value: String(b.id), label: b.name })), [opts]);
  const typeOptions = useMemo(() => (opts?.accountTypes ?? []).map((t) => ({ value: String(t.id), label: t.name })), [opts]);
  const isCustomer = values.isCustomer === "1";
  const address = supplier?.address ?? null;
  const stateOptions = useMemo(() => (opts?.states ?? []).map((x) => ({ value: String(x.id), label: x.name })), [opts]);
  const cityOptions = useMemo(() => (opts?.cities ?? []).filter((c) => String(c.stateId) === values.addr_stateId).map((c) => ({ value: String(c.id), label: c.name })), [opts, values.addr_stateId]);
  const gstOn = values.addr_gstApplicable === "1", tdsOn = values.addr_tds === "1";
  const loadSaved = useMemo(() => (supplier && address?.hasGstAttach ? () => fetchAddressFile(supplier.id) : null), [supplier, address]);
  const loadSavedPan = useMemo(() => (supplier && address?.hasPanAttach ? () => fetchAddressFile(supplier.id, "pan") : null), [supplier, address]);
  const picker = (field: "addr_gstAttach" | "addr_panAttach", rule: "file" | "panFile", setter: (f: File | null) => void) => (f: File | null) => {
    const r = opts?.[rule];
    if (f && r) {
      const ext = `.${f.name.split(".").pop()?.toLowerCase()}`;
      if (!r.extensions.includes(ext)) return setErrors((e) => ({ ...e, [field]: `Only ${r.extensions.map((x) => x.slice(1).toUpperCase()).join(", ")} files are allowed.` }));
      if (f.size > r.maxBytes) return setErrors((e) => ({ ...e, [field]: `File is larger than ${Math.round((r.maxBytes / 1048576) * 10) / 10} MB.` }));
    }
    setErrors((e) => { const n = { ...e }; delete n[field]; return n; });
    setter(f);
  };
  const pickFile = picker("addr_gstAttach", "file", setFile);
  const pickPanFile = picker("addr_panAttach", "panFile", setPanFile);

  /** Unchanged legacy values are not re-checked (old records may hold values that would not pass today's rules). */
  const changed = (key: keyof SupplierDetail & keyof Values, value: string) => !supplier || String(supplier[key] ?? "") !== value;

  function validate(): Errors {
    const e: Errors = {};
    if (!values.name.trim()) e.name = "Enter the supplier name.";
    if (!values.owner.trim()) e.owner = "Enter the owner's name.";
    if (!values.billingPatternId) e.billingPatternId = "Select the billing pattern.";
    if (!values.mobile.trim()) e.mobile = "Enter the contact number.";
    else if (changed("mobile", values.mobile.trim()) && !/^\d{10}$/.test(values.mobile.trim())) e.mobile = "Enter a 10-digit mobile number.";
    if (values.mobile2.trim() && changed("mobile2", values.mobile2.trim()) && !/^\d{10}$/.test(values.mobile2.trim())) e.mobile2 = "Enter a 10-digit mobile number.";
    if (values.mobile2.trim() && values.mobile2.trim() === values.mobile.trim()) e.mobile2 = "Contact number 2 must be different from number 1.";
    if (values.email.trim() && changed("email", values.email.trim()) && !EMAIL.test(values.email.trim())) e.email = "Enter a valid email address.";
    if (isCustomer && !values.customerId) e.customerId = "Select the customer.";
    if (!locked && !values.branchId) e.branchId = "Select the branch this supplier belongs to.";
    const acc = values.accountNo.replace(/\s/g, "");
    if (acc && changed("accountNo", acc) && !/^\d{9,18}$/.test(acc)) e.accountNo = "Account number must be 9-18 digits.";
    const ifsc = values.ifscCode.trim().toUpperCase();
    if (ifsc && changed("ifscCode", ifsc) && !IFSC.test(ifsc)) e.ifscCode = "IFSC must be 11 characters: 4 letters, a 0, then 6 letters or digits (e.g. HDFC0002675).";
    // the supplier's address: unchanged legacy GST / PAN values are not re-checked
    const savedAddr = (k: "gstNo" | "panNo", v: string) => !address || String(address[k] ?? "") !== v;
    if (!values.addr_stateId) e.addr_stateId = "Select the state.";
    if (!values.addr_cityId) e.addr_cityId = "Select the city.";
    if (!values.addr_billingAddress.trim()) e.addr_billingAddress = "Enter the billing address.";
    const gst = values.addr_gstNo.trim().toUpperCase();
    if (gstOn) {
      if (!gst) e.addr_gstNo = "Enter the GST number.";
      else if (savedAddr("gstNo", gst) && !GST.test(gst)) e.addr_gstNo = "Enter a valid 15-character GST number.";
      if (values.addr_gstPer === "") e.addr_gstPer = "Enter the GST % (0 if none).";
    }
    const pan = values.addr_panNo.trim().toUpperCase();
    if (pan && savedAddr("panNo", pan) && !PAN.test(pan)) e.addr_panNo = "Enter a valid 10-character PAN (e.g. ABCDE1234F).";
    if (tdsOn && (values.addr_tdsPer === "" || (Number(values.addr_tdsPer) === 0 && !(address && address.tdsPer === 0)))) e.addr_tdsPer = "Enter the TDS % (1 to 99).";
    if (errors.addr_gstAttach) e.addr_gstAttach = errors.addr_gstAttach;
    if (errors.addr_panAttach) e.addr_panAttach = errors.addr_panAttach;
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
    const text: Record<string, string> = {
      name: values.name.trim(), owner: values.owner.trim(), billingPatternId: values.billingPatternId, mobile: values.mobile.trim(), mobile2: values.mobile2.trim(), email: values.email.trim(),
      isCustomer: values.isCustomer, customerId: isCustomer ? values.customerId : "", active: values.active ? "1" : "0",
      bankName: values.bankName.trim(), bankBranch: values.bankBranch.trim(), branchCode: values.branchCode.trim().toUpperCase(), accountTypeId: values.accountTypeId,
      holderName: values.holderName.trim(), accountNo: values.accountNo.replace(/\s/g, ""), ifscCode: values.ifscCode.trim().toUpperCase(), bankAddress: values.bankAddress.trim(),
    };
    if (!locked) text.branchId = values.branchId;
    Object.assign(text, {
      addr_stateId: values.addr_stateId, addr_cityId: values.addr_cityId, addr_billingAddress: values.addr_billingAddress.trim(), addr_gstApplicable: values.addr_gstApplicable,
      addr_gstNo: gstOn ? values.addr_gstNo.trim().toUpperCase() : "", addr_gstPer: gstOn ? values.addr_gstPer : "0", addr_panNo: values.addr_panNo.trim().toUpperCase(),
      addr_tds: values.addr_tds, addr_tdsPer: tdsOn ? values.addr_tdsPer : "0",
    });
    const body = new FormData();
    for (const [k, v] of Object.entries(text)) body.append(k, v);
    if (gstOn) { if (file) body.append("gstAttach", file); else if (removed) body.append("addr_removeGstAttach", "1"); }
    if (panFile) body.append("panAttach", panFile); else if (panRemoved) body.append("addr_removePanAttach", "1");
    try {
      await save.mutateAsync(body);
      router.push(`${SUPPLIERS_HREF}?saved=${editing ? "updated" : "created"}`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(err.fields as Errors); focusFirst(err.fields as Errors); setFormError("Please correct the highlighted fields."); }
      else setFormError(err instanceof Error ? err.message : "Could not save. Please try again.");
    }
  }

  const text = (key: keyof Values, label: string, extra: { required?: boolean; max?: number; placeholder?: string; className?: string; mono?: boolean; upper?: boolean; hint?: string } = {}) => (
    <FormField label={label} required={extra.required} error={errors[key]} className={extra.className} hint={extra.hint}>
      {(a) => <input {...a} name={key} value={values[key] as string} onChange={(e) => set({ [key]: extra.upper ? e.target.value.toUpperCase() : e.target.value })} maxLength={extra.max} placeholder={extra.placeholder} className={cn(inputClass(errors[key]), extra.mono && "font-mono tracking-wide")} autoComplete="off" />}
    </FormField>
  );

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5 pb-24">
      {formError && <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}</div>}
      {options.isError && <div role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-200">Could not load branches and customers. Reload the page to try again.</div>}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="space-y-5">
          <FormSection icon={<Truck className="size-5" />} title="Supplier" description="The company or person that supplies vehicles and drivers.">
            {text("name", "Supplier name", { required: true, max: 100, placeholder: "e.g. Alochhaya Car Service", className: "sm:col-span-2" })}
            {text("owner", "Owner name", { required: true, max: 100, placeholder: "e.g. Mr. Sanjeev Sah", className: "sm:col-span-2" })}
            <FormField label="Billing pattern" required error={errors.billingPatternId} className="sm:col-span-2" hint="How this supplier's bills are prepared.">
              {(a) => <SegmentedField {...a} name="billingPatternId" value={values.billingPatternId} onChange={(v) => set({ billingPatternId: v })} options={patternOptions} error={errors.billingPatternId} />}
            </FormField>
          </FormSection>

          <FormSection icon={<Phone className="size-5" />} title="Contact" description="How to reach the supplier.">
            <FormField label="Contact no. 1" required error={errors.mobile} hint="10 digits">
              {(a) => <input {...a} name="mobile" type="tel" inputMode="numeric" value={values.mobile} onChange={(e) => set({ mobile: e.target.value.replace(/\D/g, "").slice(0, 10) })} maxLength={10} placeholder="9830012345" className={inputClass(errors.mobile)} autoComplete="off" />}
            </FormField>
            <FormField label="Contact no. 2" error={errors.mobile2}>
              {(a) => <input {...a} name="mobile2" type="tel" inputMode="numeric" value={values.mobile2} onChange={(e) => set({ mobile2: e.target.value.replace(/\D/g, "").slice(0, 10) })} maxLength={10} placeholder="Optional" className={inputClass(errors.mobile2)} autoComplete="off" />}
            </FormField>
            <FormField label="Email" error={errors.email} className="sm:col-span-2">
              {(a) => <input {...a} name="email" type="email" value={values.email} onChange={(e) => set({ email: e.target.value })} maxLength={100} placeholder="Optional" className={inputClass(errors.email)} autoComplete="off" />}
            </FormField>
          </FormSection>

          <FormSection icon={<Landmark className="size-5" />} title="Bank details" description="Optional. Used when paying the supplier.">
            {text("bankName", "Bank name", { max: 100, placeholder: "e.g. HDFC Bank" })}
            {text("bankBranch", "Branch name", { max: 100 })}
            {text("branchCode", "Branch code", { max: 20, upper: true, mono: true })}
            <FormField label="Account type" error={errors.accountTypeId}>
              {(a) => <SearchableSelect {...a} name="accountTypeId" value={values.accountTypeId} onChange={(v) => set({ accountTypeId: v })} options={typeOptions} placeholder={opts ? "Select account type" : "Loading…"} searchPlaceholder="Search account type…" disabled={!opts} error={errors.accountTypeId} />}
            </FormField>
            {text("holderName", "Account holder name", { max: 100, className: "sm:col-span-2" })}
            <FormField label="Account no." error={errors.accountNo} hint="9 to 18 digits">
              {(a) => <input {...a} name="accountNo" inputMode="numeric" value={values.accountNo} onChange={(e) => set({ accountNo: e.target.value.replace(/\D/g, "").slice(0, 18) })} maxLength={18} className={cn(inputClass(errors.accountNo), "font-mono tracking-wide")} autoComplete="off" />}
            </FormField>
            {text("ifscCode", "IFSC code", { max: 11, upper: true, mono: true, placeholder: "e.g. HDFC0002675" })}
            {text("bankAddress", "Bank address", { max: 300, className: "sm:col-span-2" })}
          </FormSection>
        </div>

        <div className="space-y-5">
          <FormSection icon={<Link2 className="size-5" />} title="Supplier type" description="A supplier can also be one of your customers.">
            <div className="sm:col-span-2">
              <FormField label="Type" required error={errors.isCustomer}>
                {(a) => <SegmentedField {...a} name="isCustomer" value={values.isCustomer} onChange={(v) => set({ isCustomer: v, customerId: v === "1" ? values.customerId : "" })} options={[{ value: "0", label: "Supplier only" }, { value: "1", label: "Supplier with Customer" }]} error={errors.isCustomer} />}
              </FormField>
            </div>
            {isCustomer && (
              <FormField label="Customer" required error={errors.customerId} className="sm:col-span-2" hint={customerOptions.length === 0 && opts ? "No free customer in this branch. Customers already linked to another supplier are not listed." : "Only customers of this branch that are not linked to another supplier are listed."}>
                {(a) => <SearchableSelect {...a} name="customerId" value={values.customerId} onChange={(v) => set({ customerId: v })} options={customerOptions} placeholder={!shownBranch ? "Select the branch first" : opts ? "Select customer" : "Loading…"} searchPlaceholder="Search customer…" disabled={!shownBranch || !opts} error={errors.customerId} />}
              </FormField>
            )}
          </FormSection>

          <FormSection icon={<MapPin className="size-5" />} title="Address" description="The supplier's billing address. A supplier has one address.">
            <FormField label="State" required error={errors.addr_stateId}>
              {(a) => <SearchableSelect {...a} name="addr_stateId" value={values.addr_stateId} onChange={(v) => set({ addr_stateId: v, addr_cityId: "" })} options={stateOptions} placeholder={opts ? "Select state" : "Loading…"} searchPlaceholder="Search state…" disabled={!opts} error={errors.addr_stateId} />}
            </FormField>
            <FormField label="City" required error={errors.addr_cityId}>
              {(a) => <SearchableSelect {...a} name="addr_cityId" value={values.addr_cityId} onChange={(v) => set({ addr_cityId: v })} options={cityOptions} placeholder={!values.addr_stateId ? "Select the state first" : "Select city"} searchPlaceholder="Search city…" disabled={!opts || !values.addr_stateId} error={errors.addr_cityId} />}
            </FormField>
            <FormField label="Billing address" required error={errors.addr_billingAddress} className="sm:col-span-2">
              {(a) => <textarea {...a} name="addr_billingAddress" rows={3} value={values.addr_billingAddress} onChange={(e) => set({ addr_billingAddress: e.target.value })} maxLength={500} className={cn(inputClass(errors.addr_billingAddress), "resize-y")} />}
            </FormField>
          </FormSection>

          <FormSection icon={<Percent className="size-5" />} title="GST" description="Choose No for a supplier that does not charge GST.">
            <div className="sm:col-span-2">
              <FormField label="GST applicable" required error={errors.addr_gstApplicable}>
                {(a) => <SegmentedField {...a} name="addr_gstApplicable" value={values.addr_gstApplicable} onChange={(v) => set({ addr_gstApplicable: v })} options={YES_NO} error={errors.addr_gstApplicable} />}
              </FormField>
            </div>
            {gstOn && (
              <>
                <FormField label="GST no." required error={errors.addr_gstNo} hint="15 characters">
                  {(a) => <input {...a} name="addr_gstNo" value={values.addr_gstNo} onChange={(e) => set({ addr_gstNo: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 15) })} placeholder="e.g. 19ABCDE1234F1Z5" className={cn(inputClass(errors.addr_gstNo), "font-mono uppercase tracking-wide")} autoComplete="off" />}
                </FormField>
                <FormField label="GST %" required error={errors.addr_gstPer} hint="0 to 99">
                  {(a) => <Pct><input {...a} name="addr_gstPer" inputMode="numeric" value={values.addr_gstPer} onChange={(e) => set({ addr_gstPer: e.target.value.replace(/\D/g, "").slice(0, 2) })} placeholder="0" className={cn(inputClass(errors.addr_gstPer), "pr-9")} autoComplete="off" /></Pct>}
                </FormField>
                <div className="sm:col-span-2">
                  <PreviewFileField
                    label="GST certificate" accept={(opts?.file.extensions ?? [".pdf", ".jpg", ".jpeg", ".png", ".webp"]).join(",")} shape="document" file={file} onFile={pickFile}
                    loadExisting={loadSaved} cacheKey={`supplier-address:${supplier?.id ?? "new"}`} removed={removed} onRemoveExisting={setRemoved} error={errors.addr_gstAttach}
                    hint={opts ? `Optional · ${opts.file.extensions.map((x) => x.slice(1).toUpperCase()).join(", ")} · up to ${Math.round((opts.file.maxBytes / 1048576) * 10) / 10} MB` : undefined}
                  />
                </div>
              </>
            )}
            {!gstOn && address?.gstNo && <p className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200 sm:col-span-2"><FileText className="mt-0.5 size-4 shrink-0" aria-hidden />The saved GST number ({address.gstNo}) is kept and shows again if you switch GST back to Yes.</p>}
          </FormSection>

          <FormSection icon={<Receipt className="size-5" />} title="PAN & TDS" description="Tax deducted at source on payments to this supplier.">
            <FormField label="PAN no." error={errors.addr_panNo} hint="10 characters, e.g. ABCDE1234F" className="sm:col-span-2">
              {(a) => <input {...a} name="addr_panNo" value={values.addr_panNo} onChange={(e) => set({ addr_panNo: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) })} placeholder="Optional" className={cn(inputClass(errors.addr_panNo), "font-mono uppercase tracking-wide")} autoComplete="off" />}
            </FormField>
            <div className="sm:col-span-2">
              <PreviewFileField
                label="PAN card" accept={(opts?.panFile.extensions ?? [".pdf", ".jpg", ".jpeg", ".png", ".webp"]).join(",")} shape="document" file={panFile} onFile={pickPanFile}
                loadExisting={loadSavedPan} cacheKey={`supplier-address-pan:${supplier?.id ?? "new"}`} removed={panRemoved} onRemoveExisting={setPanRemoved} error={errors.addr_panAttach}
                hint={opts ? `Optional · ${opts.panFile.extensions.map((x) => x.slice(1).toUpperCase()).join(", ")} · up to ${Math.round((opts.panFile.maxBytes / 1048576) * 10) / 10} MB` : undefined}
              />
            </div>
            <FormField label="TDS applicable" required error={errors.addr_tds}>
              {(a) => <SegmentedField {...a} name="addr_tds" value={values.addr_tds} onChange={(v) => set({ addr_tds: v })} options={YES_NO} error={errors.addr_tds} />}
            </FormField>
            {tdsOn && (
              <FormField label="TDS %" required error={errors.addr_tdsPer} hint="1 to 99">
                {(a) => <Pct><input {...a} name="addr_tdsPer" inputMode="numeric" value={values.addr_tdsPer} onChange={(e) => set({ addr_tdsPer: e.target.value.replace(/\D/g, "").slice(0, 2) })} placeholder="e.g. 1" className={cn(inputClass(errors.addr_tdsPer), "pr-9")} autoComplete="off" /></Pct>}
              </FormField>
            )}
          </FormSection>

          <FormSection icon={<SlidersHorizontal className="size-5" />} title="Availability" description="Branch and whether the supplier can be used.">
            <div className="sm:col-span-2"><ToggleField name="active" label="Active" description="Inactive suppliers stay saved but cannot be chosen for new allotments." checked={values.active} onChange={(v) => set({ active: v })} onLabel="Active" offLabel="Inactive" error={errors.active} /></div>
            <FormField label="Branch" required error={errors.branchId} className="sm:col-span-2"
              hint={editing ? "A supplier stays in the branch it was added to." : locked ? "You are working inside one branch, so the supplier belongs to it. Switch to Global to choose another branch." : "The branch this supplier belongs to."}>
              {(a) => <SearchableSelect {...a} name="branchId" value={shownBranch} onChange={(v) => set({ branchId: v, customerId: "" })} options={branchOptions} placeholder={opts ? "Select branch" : "Loading…"} searchPlaceholder="Search branch…" disabled={!opts || locked} error={errors.branchId} />}
            </FormField>
          </FormSection>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="hidden items-center gap-2 text-xs text-slate-500 sm:flex"><CalendarClock className="size-3.5" aria-hidden /><span><span className="text-red-500">*</span> Required fields</span></p>
          <div className="ml-auto flex items-center gap-3">
            <button type="button" onClick={() => router.push(SUPPLIERS_HREF)} disabled={save.isPending} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={save.isPending || !opts} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {save.isPending ? "Saving…" : editing ? "Save changes" : "Add supplier"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

/** Input with a % sign on the right. */
function Pct({ children }: { children: React.ReactNode }) {
  return <div className="relative">{children}<span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400" aria-hidden>%</span></div>;
}
