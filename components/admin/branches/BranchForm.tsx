"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Building2, CircleAlert, FileCheck2, Loader2, MapPin, Phone, Save } from "lucide-react";
import { FileField, FormField, FormSection, SearchableSelect, inputClass } from "@/components/admin/form/controls";
import { ApiError } from "@/lib/api/client";
import { isCodeAvailable, openBranchAttachment, useBranchFormOptions, useSaveBranch, type BranchDetail, type BranchValues } from "@/lib/admin/branches";
import { cn } from "@/lib/utils/cn";

export const BRANCHES_HREF = "/admin/master/companies";
const TYPE_SUGGESTIONS = ["Head Office", "Branch Office", "Regional Office", "Franchise"];
const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp";
const FILE_OK = /\.(pdf|jpe?g|png|webp)$/i;

const BLANK: BranchValues = { type: "", name: "", code: "", stateId: "", cityId: "", mobile: "", email: "", registeredAddress: "", workingAddress: "", gstNo: "", panNo: "", msmeNo: "" };
const fromBranch = (b: BranchDetail): BranchValues => ({
  type: b.type, name: b.name, code: b.code, stateId: String(b.stateId), cityId: String(b.cityId), mobile: b.mobile, email: b.email,
  registeredAddress: b.registeredAddress, workingAddress: b.workingAddress, gstNo: b.gstNo, panNo: b.panNo, msmeNo: b.msmeNo ?? "",
});

type Errors = Partial<Record<keyof BranchValues | "gstAttach" | "panAttach" | "msmeAttach", string>>;

const GST = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^[0-9+\-()\s]{7,20}$/;

/**
 * ONE form for both screens. Add: `branch` is undefined and every field starts blank. Edit: pass the saved branch and every
 * field is pre-filled. The backend validates again (it is the authority); this just gives instant, friendly feedback.
 */
export function BranchForm({ branch }: { branch?: BranchDetail }) {
  const router = useRouter();
  const editing = Boolean(branch);
  const options = useBranchFormOptions();
  const save = useSaveBranch(branch?.id);

  const [values, setValues] = useState<BranchValues>(branch ? fromBranch(branch) : BLANK);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sameAddress, setSameAddress] = useState(Boolean(branch && branch.registeredAddress && branch.registeredAddress === branch.workingAddress));
  const [gstFile, setGstFile] = useState<File | null>(null);
  const [panFile, setPanFile] = useState<File | null>(null);
  const [msmeFile, setMsmeFile] = useState<File | null>(null);
  const [removeGst, setRemoveGst] = useState(false);
  const [removePan, setRemovePan] = useState(false);
  const [removeMsme, setRemoveMsme] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const opts = options.data;
  const cities = opts ? opts.cities.filter((c) => String(c.stateId) === values.stateId) : [];
  const maxBytes = opts?.maxFileBytes ?? 2 * 1024 * 1024;
  const codeMax = opts?.codeLength.max ?? 3;
  const codeMin = opts?.codeLength.min ?? 2;

  const set = (patch: Partial<BranchValues>) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((e) => { const next = { ...e }; for (const k of Object.keys(patch)) delete next[k as keyof Errors]; return next; });
  };
  // while "same as registered" is ticked, the working address IS the registered one
  const workingAddress = sameAddress ? values.registeredAddress : values.workingAddress;

  const pickFile = (kind: "gst" | "pan" | "msme", file: File | null) => {
    const key = kind === "gst" ? "gstAttach" : kind === "pan" ? "panAttach" : "msmeAttach";
    if (file && !FILE_OK.test(file.name)) return setErrors((e) => ({ ...e, [key]: "Only PDF, JPG, PNG or WEBP files are allowed." }));
    if (file && file.size > maxBytes) return setErrors((e) => ({ ...e, [key]: `File is larger than ${Math.round(maxBytes / 1048576)} MB.` }));
    setErrors((e) => { const n = { ...e }; delete n[key]; return n; });
    (kind === "gst" ? setGstFile : kind === "pan" ? setPanFile : setMsmeFile)(file);
  };

  function validate(): Errors {
    const e: Errors = {};
    const need = (k: keyof BranchValues, msg: string) => { if (!values[k].trim()) e[k] = msg; };
    need("type", "Enter the branch type."); need("name", "Enter the branch name."); need("code", "Enter the branch code.");
    need("stateId", "Select a state."); need("cityId", "Select a city."); need("mobile", "Enter the mobile number."); need("email", "Enter the email address.");
    need("registeredAddress", "Enter the registered address.");
    if (!workingAddress.trim()) e.workingAddress = "Enter the working address.";
    need("gstNo", "Enter the GST number."); need("panNo", "Enter the PAN number.");
    const code = values.code.trim();
    if (code && (code.length < codeMin || code.length > codeMax || !/^[A-Za-z0-9]+$/.test(code))) e.code = `Use ${codeMin}-${codeMax} letters or digits.`;
    if (values.mobile.trim() && !PHONE.test(values.mobile.trim())) e.mobile = "Enter a valid phone number.";
    if (values.email.trim() && !EMAIL.test(values.email.trim())) e.email = "Enter a valid email address.";
    if (values.gstNo.trim() && !GST.test(values.gstNo.trim().toUpperCase())) e.gstNo = "Enter a valid 15-character GST number.";
    if (values.panNo.trim() && !PAN.test(values.panNo.trim().toUpperCase())) e.panNo = "Enter a valid 10-character PAN (e.g. ABCDE1234F).";
    return e;
  }

  const focusFirst = (e: Errors) => {
    const first = Object.keys(e)[0];
    if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  };

  async function checkCode(typed: string) {
    const code = typed.trim();
    if (code.length < codeMin || errors.code) return;
    try {
      if (!(await isCodeAvailable(code, branch?.id))) setErrors((e) => ({ ...e, code: "This branch code is already used by another branch." }));
    } catch { /* the Save call checks again */ }
  }

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (save.isPending) return;
    setFormError(null);
    const e = { ...validate(), ...(errors.gstAttach && { gstAttach: errors.gstAttach }), ...(errors.panAttach && { panAttach: errors.panAttach }), ...(errors.msmeAttach && { msmeAttach: errors.msmeAttach }) };
    setErrors(e);
    if (Object.keys(e).length) return focusFirst(e);

    try {
      await save.mutateAsync({
        values: { ...values, workingAddress, code: values.code.trim().toUpperCase(), gstNo: values.gstNo.trim().toUpperCase(), panNo: values.panNo.trim().toUpperCase(), msmeNo: values.msmeNo.trim().toUpperCase().replace(/\s/g, "") },
        gstFile, panFile, msmeFile, removeGst, removePan, removeMsme,
      });
      router.push(`${BRANCHES_HREF}?saved=${editing ? "updated" : "created"}`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(err.fields as Errors); focusFirst(err.fields as Errors); setFormError("Please correct the highlighted fields."); }
      else setFormError(err instanceof Error ? err.message : "Could not save. Please try again.");
    }
  }

  const viewer = (kind: "gst" | "pan" | "msme") => (branch && (kind === "gst" ? branch.hasGstAttach : kind === "pan" ? branch.hasPanAttach : branch.hasMsmeAttach) ? () => openBranchAttachment(branch.id, kind) : null);

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5 pb-24">
      {formError && (
        <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">
          <CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}
        </div>
      )}
      {options.isError && <div role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-200">Could not load the state and city lists. Reload the page to try again.</div>}

      {/* full width: two columns of cards on wide screens, one column on smaller ones */}
      <div className="grid items-start gap-5 xl:grid-cols-2">
      <div className="space-y-5">
      <FormSection icon={<Building2 className="size-5" />} title="Branch details" description="How this branch is named and identified everywhere in the system.">
        <FormField label="Branch name" required error={errors.name} className="sm:col-span-2">
          {(a) => <input {...a} name="name" value={values.name} onChange={(e) => set({ name: e.target.value })} maxLength={100} placeholder="e.g. Kolkata Branch" className={inputClass(errors.name)} autoComplete="off" autoFocus={!editing} />}
        </FormField>
        <FormField label="Branch code" required error={errors.code} hint={`${codeMin}-${codeMax} letters or digits, unique. Used in numbering.`}>
          {(a) => <input {...a} name="code" value={values.code} onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} onBlur={(e) => checkCode(e.currentTarget.value)} maxLength={codeMax} placeholder="KHO" className={cn(inputClass(errors.code), "font-mono uppercase tracking-widest")} autoComplete="off" />}
        </FormField>
        <FormField label="Branch type" required error={errors.type} hint="Pick a suggestion or type your own.">
          {(a) => (
            <>
              <input {...a} name="type" value={values.type} onChange={(e) => set({ type: e.target.value })} list="branch-types" maxLength={50} placeholder="e.g. Head Office" className={inputClass(errors.type)} autoComplete="off" />
              <datalist id="branch-types">{TYPE_SUGGESTIONS.map((t) => <option key={t} value={t} />)}</datalist>
            </>
          )}
        </FormField>
      </FormSection>

      <FormSection icon={<MapPin className="size-5" />} title="Location & contact" description="Where the branch is and how to reach it.">
        <FormField label="State" required error={errors.stateId}>
          {(a) => (
            <SearchableSelect
              {...a}
              name="stateId"
              value={values.stateId}
              onChange={(v) => set({ stateId: v, cityId: "" })}
              options={(opts?.states ?? []).map((s) => ({ value: String(s.id), label: s.name }))}
              placeholder={opts ? "Select state" : "Loading…"}
              searchPlaceholder="Search state…"
              disabled={!opts}
              error={errors.stateId}
            />
          )}
        </FormField>
        <FormField label="City" required error={errors.cityId} hint={!values.stateId ? "Select a state first." : undefined}>
          {(a) => (
            <SearchableSelect
              {...a}
              name="cityId"
              value={values.cityId}
              onChange={(v) => set({ cityId: v })}
              options={cities.map((c) => ({ value: String(c.id), label: c.name }))}
              placeholder={values.stateId ? (cities.length ? "Select city" : "No cities for this state") : "Select city"}
              searchPlaceholder="Search city…"
              emptyText="No city matches"
              disabled={!values.stateId || cities.length === 0}
              error={errors.cityId}
            />
          )}
        </FormField>
        <FormField label="Mobile number" required error={errors.mobile}>
          {(a) => <input {...a} name="mobile" type="tel" inputMode="tel" value={values.mobile} onChange={(e) => set({ mobile: e.target.value })} maxLength={20} placeholder="e.g. 9830012345" className={inputClass(errors.mobile)} autoComplete="off" />}
        </FormField>
        <FormField label="Email" required error={errors.email}>
          {(a) => <input {...a} name="email" type="email" value={values.email} onChange={(e) => set({ email: e.target.value })} maxLength={100} placeholder="name@company.com" className={inputClass(errors.email)} autoComplete="off" />}
        </FormField>
      </FormSection>

      </div>
      <div className="space-y-5">
      <FormSection icon={<Phone className="size-5" />} title="Addresses" description="Registered address is the legal one; the working address is where the branch operates.">
        <FormField label="Registered address" required error={errors.registeredAddress}>
          {(a) => <textarea {...a} name="registeredAddress" rows={4} value={values.registeredAddress} onChange={(e) => set({ registeredAddress: e.target.value })} maxLength={500} className={cn(inputClass(errors.registeredAddress), "resize-y")} />}
        </FormField>
        <FormField label="Working address" required error={errors.workingAddress}>
          {(a) => <textarea {...a} name="workingAddress" rows={4} value={workingAddress} onChange={(e) => set({ workingAddress: e.target.value })} disabled={sameAddress} maxLength={500} className={cn(inputClass(errors.workingAddress), "resize-y")} />}
        </FormField>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-700 sm:col-span-2 sm:-mt-1 sm:justify-self-end">
          <input type="checkbox" checked={sameAddress} onChange={(e) => setSameAddress(e.target.checked)} className="size-4 rounded border-slate-300 accent-brand" />
          Working address is the same as the registered address
        </label>
      </FormSection>

      <FormSection icon={<FileCheck2 className="size-5" />} title="Tax details & documents" description={`PDF, JPG, PNG or WEBP, up to ${Math.round(maxBytes / 1048576)} MB each. Documents are optional.`}>
        <FormField label="GST number" required error={errors.gstNo} hint="15 characters, e.g. 29ABCDE1234F1Z5">
          {(a) => <input {...a} name="gstNo" value={values.gstNo} onChange={(e) => set({ gstNo: e.target.value.toUpperCase().replace(/\s/g, "") })} maxLength={15} placeholder="29ABCDE1234F1Z5" className={cn(inputClass(errors.gstNo), "font-mono uppercase tracking-wide")} autoComplete="off" />}
        </FormField>
        <FileField label="GST certificate" accept={ACCEPT} file={gstFile} onFile={(f) => pickFile("gst", f)} onViewExisting={viewer("gst")} removed={removeGst} onRemoveExisting={setRemoveGst} error={errors.gstAttach} />
        <FormField label="PAN number" required error={errors.panNo} hint="10 characters, e.g. ABCDE1234F">
          {(a) => <input {...a} name="panNo" value={values.panNo} onChange={(e) => set({ panNo: e.target.value.toUpperCase().replace(/\s/g, "") })} maxLength={10} placeholder="ABCDE1234F" className={cn(inputClass(errors.panNo), "font-mono uppercase tracking-wide")} autoComplete="off" />}
        </FormField>
        <FileField label="PAN card" accept={ACCEPT} file={panFile} onFile={(f) => pickFile("pan", f)} onViewExisting={viewer("pan")} removed={removePan} onRemoveExisting={setRemovePan} error={errors.panAttach} />
        <FormField label="MSME (Udyam) number" error={errors.msmeNo} hint="e.g. UDYAM-WB-00-0000000">
          {(a) => <input {...a} name="msmeNo" value={values.msmeNo} onChange={(e) => set({ msmeNo: e.target.value.toUpperCase().replace(/\s/g, "") })} maxLength={30} placeholder="UDYAM-WB-00-0000000" className={cn(inputClass(errors.msmeNo), "font-mono uppercase tracking-wide")} autoComplete="off" />}
        </FormField>
        <FileField label="MSME certificate" accept={ACCEPT} file={msmeFile} onFile={(f) => pickFile("msme", f)} onViewExisting={viewer("msme")} removed={removeMsme} onRemoveExisting={setRemoveMsme} error={errors.msmeAttach} />
      </FormSection>

      </div>
      </div>

      {/* action bar: always reachable, however long the form is */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="hidden text-xs text-slate-500 sm:block"><span className="text-red-500">*</span> Required fields</p>
          <div className="ml-auto flex items-center gap-3">
            <button type="button" onClick={() => router.push(BRANCHES_HREF)} disabled={save.isPending} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={save.isPending || !opts} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {save.isPending ? "Saving…" : editing ? "Save changes" : "Add branch"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
