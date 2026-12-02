"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { CircleAlert, FileText, Loader2, MapPin, Percent, Receipt, Save, SlidersHorizontal } from "lucide-react";
import { FormField, FormSection, PreviewFileField, SearchableSelect, SegmentedField, ToggleField, inputClass } from "@/components/admin/form/controls";
import { ApiError } from "@/lib/api/client";
import { fetchDivisionAddressFile, useDivisionAddressFormOptions, useSaveDivisionAddress, type DivisionAddressRow } from "@/lib/admin/divisionAddresses";
import { cn } from "@/lib/utils/cn";
import { DIVISIONS_HREF } from "./DivisionForm";

interface Values { stateId: string; cityId: string; billingAddress: string; gstApplicable: string; gstNo: string; panNo: string; active: boolean }
type Errors = Partial<Record<keyof Values | "gstAttach" | "panAttach", string>>;

const BLANK: Values = { stateId: "", cityId: "", billingAddress: "", gstApplicable: "1", gstNo: "", panNo: "", active: true };
const fromAddress = (a: DivisionAddressRow): Values => ({ stateId: String(a.stateId), cityId: String(a.cityId), billingAddress: a.billingAddress, gstApplicable: a.gstApplicable ? "1" : "2", gstNo: a.gstNo, panNo: a.panNo, active: a.active });
const GST = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;
const YES_NO = [{ value: "1", label: "Yes" }, { value: "2", label: "No" }];

/**
 * ONE form for both screens. Add: `address` is undefined. Edit: pass the saved address (its state and city are fixed: they identify it).
 * The GST number and certificate count only while GST is Yes. The backend validates again.
 */
export function DivisionAddressForm({ divisionId, divisionToken, address }: { divisionId: number; divisionToken: string; address?: DivisionAddressRow }) {
  const router = useRouter();
  const editing = Boolean(address);
  const options = useDivisionAddressFormOptions(divisionId);
  const save = useSaveDivisionAddress(divisionId, address?.id);
  const opts = options.data;
  const formRef = useRef<HTMLFormElement>(null);
  const backHref = `${DIVISIONS_HREF}/${divisionToken}/addresses`;

  const [values, setValues] = useState<Values>(address ? fromAddress(address) : BLANK);
  const [file, setFile] = useState<File | null>(null);
  const [removed, setRemoved] = useState(false);
  const [panFile, setPanFile] = useState<File | null>(null);
  const [panRemoved, setPanRemoved] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const set = (patch: Partial<Values>) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((e) => { const next = { ...e }; for (const k of Object.keys(patch)) delete next[k as keyof Errors]; return next; });
  };

  const stateOptions = useMemo(() => (opts?.states ?? []).map((s) => ({ value: String(s.id), label: s.name })), [opts]);
  const cityOptions = useMemo(() => (opts?.cities ?? []).filter((c) => String(c.stateId) === values.stateId).map((c) => ({ value: String(c.id), label: c.name })), [opts, values.stateId]);
  const stateName = opts?.states.find((s) => String(s.id) === values.stateId)?.name ?? address?.state ?? "";
  const cityName = opts?.cities.find((c) => String(c.id) === values.cityId)?.name ?? address?.city ?? "";
  const gstOn = values.gstApplicable === "1";

  const loadSaved = useMemo(() => (address?.hasGstAttach ? () => fetchDivisionAddressFile(divisionId, address.id) : null), [address, divisionId]);
  const loadSavedPan = useMemo(() => (address?.hasPanAttach ? () => fetchDivisionAddressFile(divisionId, address.id, "pan") : null), [address, divisionId]);
  const picker = (field: "gstAttach" | "panAttach", rule: "file" | "panFile", setter: (f: File | null) => void) => (f: File | null) => {
    const r = opts?.[rule];
    if (f && r) {
      const ext = `.${f.name.split(".").pop()?.toLowerCase()}`;
      if (!r.extensions.includes(ext)) return setErrors((e) => ({ ...e, [field]: `Only ${r.extensions.map((x) => x.slice(1).toUpperCase()).join(", ")} files are allowed.` }));
      if (f.size > r.maxBytes) return setErrors((e) => ({ ...e, [field]: `File is larger than ${Math.round((r.maxBytes / 1048576) * 10) / 10} MB.` }));
    }
    setErrors((e) => { const n = { ...e }; delete n[field]; return n; });
    setter(f);
  };
  const pickFile = picker("gstAttach", "file", setFile);
  const pickPanFile = picker("panAttach", "panFile", setPanFile);

  /** Unchanged legacy values are not re-checked (old records may hold values that would not pass today's rules). */
  const changed = (key: "gstNo" | "panNo", value: string) => !address || String(address[key] ?? "").toUpperCase() !== value;

  function validate(): Errors {
    const e: Errors = {};
    if (!editing && !values.stateId) e.stateId = "Select the state.";
    if (!editing && !values.cityId) e.cityId = "Select the city.";
    if (!values.billingAddress.trim()) e.billingAddress = "Enter the billing address.";
    const gst = values.gstNo.trim().toUpperCase();
    if (gstOn) {
      if (!gst) e.gstNo = "Enter the GST number.";
      else if (changed("gstNo", gst) && !GST.test(gst)) e.gstNo = "Enter a valid 15-character GST number.";
    }
    const pan = values.panNo.trim().toUpperCase();
    if (pan && changed("panNo", pan) && !PAN.test(pan)) e.panNo = "Enter a valid 10-character PAN (e.g. ABCDE1234F).";
    if (errors.gstAttach) e.gstAttach = errors.gstAttach;
    if (errors.panAttach) e.panAttach = errors.panAttach;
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
    const body = new FormData();
    const text: Record<string, string> = { billingAddress: values.billingAddress.trim(), gstApplicable: values.gstApplicable, gstNo: gstOn ? values.gstNo.trim().toUpperCase() : "", panNo: values.panNo.trim().toUpperCase(), active: values.active ? "1" : "0" };
    if (!editing) { text.stateId = values.stateId; text.cityId = values.cityId; }
    for (const [k, v] of Object.entries(text)) body.append(k, v);
    if (gstOn) { if (file) body.append("gstAttach", file); else if (removed) body.append("removeGstAttach", "1"); }
    if (panFile) body.append("panAttach", panFile); else if (panRemoved) body.append("removePanAttach", "1");
    try {
      await save.mutateAsync(body);
      router.push(`${backHref}?saved=${editing ? "updated" : "created"}`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(err.fields as Errors); focusFirst(err.fields as Errors); setFormError("Please correct the highlighted fields."); }
      else setFormError(err instanceof Error ? err.message : "Could not save. Please try again.");
    }
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5 pb-24">
      {formError && <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}</div>}
      {options.isError && <div role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-200">Could not load states and cities. Reload the page to try again.</div>}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="space-y-5">
          <FormSection icon={<MapPin className="size-5" />} title="Place & billing address" description="One address per city for this division.">
            <FormField label="State" required error={errors.stateId} hint={editing ? "Fixed once the address is created." : undefined}>
              {(a) => editing
                ? <input {...a} name="stateId" readOnly disabled value={stateName} className={cn(inputClass(), "bg-slate-50 text-slate-600")} />
                : <SearchableSelect {...a} name="stateId" value={values.stateId} onChange={(v) => set({ stateId: v, cityId: "" })} options={stateOptions} placeholder={opts ? "Select state" : "Loading…"} searchPlaceholder="Search state…" disabled={!opts} error={errors.stateId} />}
            </FormField>
            <FormField label="City" required error={errors.cityId} hint={editing ? "Fixed once the address is created." : undefined}>
              {(a) => editing
                ? <input {...a} name="cityId" readOnly disabled value={cityName} className={cn(inputClass(), "bg-slate-50 text-slate-600")} />
                : <SearchableSelect {...a} name="cityId" value={values.cityId} onChange={(v) => set({ cityId: v })} options={cityOptions} placeholder={!values.stateId ? "Select the state first" : "Select city"} searchPlaceholder="Search city…" disabled={!opts || !values.stateId} error={errors.cityId} />}
            </FormField>
            <FormField label="Billing address" required error={errors.billingAddress} className="sm:col-span-2">
              {(a) => <textarea {...a} name="billingAddress" rows={3} value={values.billingAddress} onChange={(e) => set({ billingAddress: e.target.value })} maxLength={500} className={cn(inputClass(errors.billingAddress), "resize-y")} />}
            </FormField>
          </FormSection>

          <FormSection icon={<Receipt className="size-5" />} title="PAN" description="Permanent account number used on invoices to this division.">
            <FormField label="PAN no." error={errors.panNo} hint="10 characters, e.g. ABCDE1234F" className="sm:col-span-2">
              {(a) => <input {...a} name="panNo" value={values.panNo} onChange={(e) => set({ panNo: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) })} placeholder="Optional" className={cn(inputClass(errors.panNo), "font-mono uppercase tracking-wide")} autoComplete="off" />}
            </FormField>
            <div className="sm:col-span-2">
              <PreviewFileField
                label="PAN card" accept={(opts?.panFile.extensions ?? [".pdf", ".jpg", ".jpeg", ".png", ".webp"]).join(",")} shape="document" file={panFile} onFile={pickPanFile}
                loadExisting={loadSavedPan} cacheKey={`division-address-pan:${address?.id ?? "new"}`} removed={panRemoved} onRemoveExisting={setPanRemoved} error={errors.panAttach}
                hint={opts ? `Optional · ${opts.panFile.extensions.map((x) => x.slice(1).toUpperCase()).join(", ")} · up to ${Math.round((opts.panFile.maxBytes / 1048576) * 10) / 10} MB` : undefined}
              />
            </div>
          </FormSection>
        </div>

        <div className="space-y-5">
          <FormSection icon={<Percent className="size-5" />} title="GST" description="Choose No for a division that is not charged GST.">
            <div className="sm:col-span-2">
              <FormField label="GST applicable" required error={errors.gstApplicable}>
                {(a) => <SegmentedField {...a} name="gstApplicable" value={values.gstApplicable} onChange={(v) => set({ gstApplicable: v })} options={YES_NO} error={errors.gstApplicable} />}
              </FormField>
            </div>
            {gstOn && (
              <>
                <FormField label="GST no." required error={errors.gstNo} hint="15 characters" className="sm:col-span-2">
                  {(a) => <input {...a} name="gstNo" value={values.gstNo} onChange={(e) => set({ gstNo: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 15) })} placeholder="e.g. 19ABCDE1234F1Z5" className={cn(inputClass(errors.gstNo), "font-mono uppercase tracking-wide")} autoComplete="off" />}
                </FormField>
                <div className="sm:col-span-2">
                  <PreviewFileField
                    label="GST certificate" accept={(opts?.file.extensions ?? [".pdf", ".jpg", ".jpeg", ".png", ".webp"]).join(",")} shape="document" file={file} onFile={pickFile}
                    loadExisting={loadSaved} cacheKey={`division-address:${address?.id ?? "new"}`} removed={removed} onRemoveExisting={setRemoved} error={errors.gstAttach}
                    hint={opts ? `Optional · ${opts.file.extensions.map((x) => x.slice(1).toUpperCase()).join(", ")} · up to ${Math.round((opts.file.maxBytes / 1048576) * 10) / 10} MB` : undefined}
                  />
                </div>
              </>
            )}
            {!gstOn && editing && address?.gstNo && <p className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200 sm:col-span-2"><FileText className="mt-0.5 size-4 shrink-0" aria-hidden />The saved GST number ({address.gstNo}) is kept and shows again if you switch GST back to Yes.</p>}
          </FormSection>

          <FormSection icon={<SlidersHorizontal className="size-5" />} title="Availability" description="Whether this address can be used on new invoices.">
            <div className="sm:col-span-2"><ToggleField name="active" label="Active" description="Inactive addresses stay saved but cannot be chosen." checked={values.active} onChange={(v) => set({ active: v })} onLabel="Active" offLabel="Inactive" error={errors.active} /></div>
          </FormSection>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="hidden text-xs text-slate-500 sm:block"><span className="text-red-500">*</span> Required fields</p>
          <div className="ml-auto flex items-center gap-3">
            <button type="button" onClick={() => router.push(backHref)} disabled={save.isPending} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={save.isPending || !opts} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {save.isPending ? "Saving…" : editing ? "Save changes" : "Add address"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
