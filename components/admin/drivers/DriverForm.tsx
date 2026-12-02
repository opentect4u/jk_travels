"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { BadgeCheck, Banknote, CalendarClock, CircleAlert, FileCheck2, Loader2, MapPin, Phone, Save, ScrollText, SlidersHorizontal, TriangleAlert, UserRound } from "lucide-react";
import { FormField, FormSection, PreviewFileField, SearchableSelect, SegmentedField, ToggleField, inputClass } from "@/components/admin/form/controls";
import { ApiError } from "@/lib/api/client";
import { fetchDriverFile, useDriverFormOptions, useSaveDriver, type DriverDetail, type DriverFileKind } from "@/lib/admin/drivers";
import { cn } from "@/lib/utils/cn";
import { daysUntil, formatDate, normalizeTime } from "@/lib/utils/format";

export const DRIVERS_HREF = "/admin/master/drivers";

interface Values {
  name: string; gender: string; dob: string; mobile: string; mobile2: string; email: string; permanentAddress: string; presentAddress: string;
  dlNo: string; dlExpire: string; startTime: string; endTime: string; aadharNo: string; panNo: string; voterIdNo: string;
  salary: string; overtime: string; nightAllowance: string; overNightAllowance: string; kmAllowance: string; carWashingCharge: string; authLetterNo: string; authLetterValidUpto: string; active: boolean; branchId: string;
}
type Errors = Partial<Record<keyof Values | DriverFileKind, string>>;

const BLANK: Values = {
  name: "", gender: "", dob: "", mobile: "", mobile2: "", email: "", permanentAddress: "", presentAddress: "", dlNo: "", dlExpire: "", startTime: "", endTime: "",
  aadharNo: "", panNo: "", voterIdNo: "", salary: "", overtime: "", nightAllowance: "", overNightAllowance: "", kmAllowance: "", carWashingCharge: "", authLetterNo: "", authLetterValidUpto: "", active: true, branchId: "",
};
const fromDriver = (d: DriverDetail): Values => ({
  name: d.name, gender: d.gender, dob: d.dob ?? "", mobile: d.mobile, mobile2: d.mobile2, email: d.email, permanentAddress: d.permanentAddress, presentAddress: d.presentAddress,
  dlNo: d.dlNo, dlExpire: d.dlExpire, startTime: /^\d\d:\d\d$/.test(normalizeTime(d.startTime)) ? normalizeTime(d.startTime) : "", endTime: /^\d\d:\d\d$/.test(normalizeTime(d.endTime)) ? normalizeTime(d.endTime) : "",
  aadharNo: d.aadharNo, panNo: d.panNo, voterIdNo: d.voterIdNo, salary: d.salary, overtime: d.overtime, nightAllowance: d.nightAllowance, overNightAllowance: d.overNightAllowance,
  kmAllowance: d.kmAllowance, carWashingCharge: d.carWashingCharge === "0.00" ? "" : d.carWashingCharge, authLetterNo: d.authLetterNo, authLetterValidUpto: d.authLetterValidUpto ?? "", active: d.active, branchId: String(d.branchId),
});

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MONEY = /^\d{1,9}(\.\d{1,2})?$/;
const KINDS: DriverFileKind[] = ["image", "dl", "aadhar", "pan", "voterId", "authLetter"];
const REMOVE_FLAG: Partial<Record<DriverFileKind, string>> = { aadhar: "removeAadhar", pan: "removePan", voterId: "removeVoterId", authLetter: "removeAuthLetter" };
const today = () => new Date().toISOString().slice(0, 10);
const money = (v: string) => { const [a, b] = v.replace(/[^\d.]/g, "").split("."); return b === undefined ? a.slice(0, 9) : `${a.slice(0, 9)}.${b.slice(0, 2)}`; };

/** Prefixed input (the ₹ sign / "KM"). */
function Affix({ prefix, children }: { prefix: string; children: React.ReactNode }) {
  return <div className="relative">{children}<span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400" aria-hidden>{prefix}</span></div>;
}

/**
 * ONE form for both screens. Add: `driver` is undefined and every field starts blank. Edit: pass the saved driver, every field is pre-filled and
 * saved files are previewed. Photo and licence file are required when adding (they can later only be replaced). The backend validates again.
 */
export function DriverForm({ driver }: { driver?: DriverDetail }) {
  const router = useRouter();
  const editing = Boolean(driver);
  const options = useDriverFormOptions();
  const save = useSaveDriver(driver?.id);
  const opts = options.data;
  const formRef = useRef<HTMLFormElement>(null);

  const [values, setValues] = useState<Values>(driver ? fromDriver(driver) : BLANK);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sameAddress, setSameAddress] = useState(Boolean(driver && driver.permanentAddress && driver.permanentAddress === driver.presentAddress));
  const [files, setFiles] = useState<Partial<Record<DriverFileKind, File | null>>>({});
  const [removed, setRemoved] = useState<Partial<Record<DriverFileKind, boolean>>>({});

  const set = (patch: Partial<Values>) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((e) => { const next = { ...e }; for (const k of Object.keys(patch)) delete next[k as keyof Errors]; return next; });
  };
  const presentAddress = sameAddress ? values.permanentAddress : values.presentAddress;

  const locked = Boolean(opts?.branchLocked);
  const shownBranch = locked ? String(opts?.activeBranchId ?? "") : values.branchId;
  const branchOptions = useMemo(() => (opts?.branches ?? []).map((b) => ({ value: String(b.id), label: `${b.name} (${b.code})` })), [opts]);

  const loaders = useMemo(() => {
    const has: Record<DriverFileKind, boolean> = { image: driver?.hasImage ?? false, dl: driver?.hasDl ?? false, aadhar: driver?.hasAadhar ?? false, pan: driver?.hasPan ?? false, voterId: driver?.hasVoterId ?? false, authLetter: driver?.hasAuthLetter ?? false };
    return Object.fromEntries(KINDS.map((k) => [k, driver && has[k] ? () => fetchDriverFile(driver.id, k) : null])) as Record<DriverFileKind, (() => Promise<Blob>) | null>;
  }, [driver]);

  const pickFile = (kind: DriverFileKind, file: File | null) => {
    const spec = opts?.files[kind];
    if (file && spec) {
      const ext = `.${file.name.split(".").pop()?.toLowerCase()}`;
      if (!spec.extensions.includes(ext)) return setErrors((e) => ({ ...e, [kind]: `Only ${spec.extensions.map((x) => x.slice(1).toUpperCase()).join(", ")} files are allowed.` }));
      if (file.size > spec.maxBytes) return setErrors((e) => ({ ...e, [kind]: `File is larger than ${Math.round((spec.maxBytes / 1048576) * 10) / 10} MB.` }));
    }
    setErrors((e) => { const n = { ...e }; delete n[kind]; return n; });
    setFiles((f) => ({ ...f, [kind]: file }));
  };
  const accept = (kind: DriverFileKind) => (opts?.files[kind].extensions ?? [".pdf", ".jpg", ".jpeg", ".png", ".webp"]).join(",");
  const sizeHint = (kind: DriverFileKind) => (opts ? `${opts.files[kind].extensions.map((x) => x.slice(1).toUpperCase()).join(", ")} · up to ${Math.round((opts.files[kind].maxBytes / 1048576) * 10) / 10} MB` : undefined);

  /** Unchanged legacy values are not re-checked (old records may hold values that would not pass today's rules). */
  const changed = (key: keyof DriverDetail, value: string) => !driver || String(driver[key] ?? "") !== value;

  function validate(): Errors {
    const e: Errors = {};
    const need = (k: keyof Values, msg: string, v = String(values[k])) => { if (!v.trim()) e[k] = msg; };
    need("name", "Enter the driver's name."); need("gender", "Select the gender."); need("dob", "Enter the date of birth."); need("mobile", "Enter the contact number.");
    need("permanentAddress", "Enter the permanent address."); need("presentAddress", "Enter the present address.", presentAddress);
    need("dlNo", "Enter the driving licence number."); need("dlExpire", "Enter the licence validity date.");
    need("startTime", "Enter the duty start time."); need("endTime", "Enter the duty end time.");
    need("salary", "Enter the salary."); need("overtime", "Enter the overtime rate."); need("nightAllowance", "Enter the night allowance."); need("overNightAllowance", "Enter the over night allowance."); need("kmAllowance", "Enter the KM allowance.");
    if (values.dob && changed("dob", values.dob) && (values.dob > today() || values.dob < "1920-01-01")) e.dob = "Enter a real date of birth.";
    if (values.mobile.trim() && changed("mobile", values.mobile.trim()) && !/^\d{10}$/.test(values.mobile.trim())) e.mobile = "Enter a 10-digit mobile number.";
    if (values.mobile2.trim() && changed("mobile2", values.mobile2.trim()) && !/^\d{10}$/.test(values.mobile2.trim())) e.mobile2 = "Enter a 10-digit mobile number.";
    if (values.mobile2.trim() && values.mobile2.trim() === values.mobile.trim()) e.mobile2 = "Contact number 2 must be different from number 1.";
    if (values.email.trim() && changed("email", values.email.trim()) && !EMAIL.test(values.email.trim())) e.email = "Enter a valid email address.";
    const aadhar = values.aadharNo.replace(/\s/g, "");
    if (aadhar && changed("aadharNo", aadhar) && !/^\d{12}$/.test(aadhar)) e.aadharNo = "Aadhar number must be 12 digits.";
    const pan = values.panNo.trim().toUpperCase();
    if (pan && changed("panNo", pan) && !/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) e.panNo = "Enter a valid 10-character PAN (e.g. ABCDE1234F).";
    const voter = values.voterIdNo.trim().toUpperCase();
    if (voter && changed("voterIdNo", voter) && !/^[A-Z0-9]{5,20}$/.test(voter)) e.voterIdNo = "Enter a valid voter ID number.";
    for (const [k, label] of [["salary", "Salary"], ["overtime", "Overtime"], ["nightAllowance", "Night allowance"], ["overNightAllowance", "Over night allowance"]] as const) {
      if (values[k] && changed(k, values[k]) && !MONEY.test(values[k])) e[k] = `${label} must be an amount (up to 2 decimals).`;
    }
    if (values.kmAllowance && changed("kmAllowance", values.kmAllowance) && !/^\d{1,9}$/.test(values.kmAllowance)) e.kmAllowance = "KM allowance must be a whole number.";
    if (values.carWashingCharge && changed("carWashingCharge", values.carWashingCharge) && !MONEY.test(values.carWashingCharge)) e.carWashingCharge = "Car washing charge must be an amount (up to 2 decimals).";
    // authorised letter: optional as a whole; once any part is given the number and the valid-up-to date are both needed
    const savedLetter = Boolean(driver?.hasAuthLetter) && !removed.authLetter;
    if (values.authLetterNo.trim() || values.authLetterValidUpto || files.authLetter || savedLetter) {
      if (!values.authLetterNo.trim()) e.authLetterNo = "Enter the authorised letter number.";
      if (!values.authLetterValidUpto) e.authLetterValidUpto = "Enter the date the letter is valid up to.";
    }
    if (!locked && !values.branchId) e.branchId = "Select the branch this driver belongs to.";
    if (!editing) {
      if (!files.image) e.image = "Upload the driver's photo.";
      if (!files.dl) e.dl = "Upload the driving licence.";
    }
    return { ...e, ...Object.fromEntries(KINDS.filter((k) => errors[k] && !e[k]).map((k) => [k, errors[k]])) };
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
    const text: Record<string, string> = {
      name: values.name.trim(), gender: values.gender, dob: values.dob, mobile: values.mobile.trim(), mobile2: values.mobile2.trim(), email: values.email.trim(),
      permanentAddress: values.permanentAddress.trim(), presentAddress: presentAddress.trim(), dlNo: values.dlNo.trim().toUpperCase(), dlExpire: values.dlExpire,
      startTime: values.startTime, endTime: values.endTime, aadharNo: values.aadharNo.replace(/\s/g, ""), panNo: values.panNo.trim().toUpperCase(), voterIdNo: values.voterIdNo.trim().toUpperCase(),
      salary: values.salary, overtime: values.overtime, nightAllowance: values.nightAllowance, overNightAllowance: values.overNightAllowance, kmAllowance: values.kmAllowance, carWashingCharge: values.carWashingCharge,
      authLetterNo: values.authLetterNo.trim(), authLetterValidUpto: values.authLetterValidUpto, active: values.active ? "1" : "0",
    };
    for (const [k, v] of Object.entries(text)) body.append(k, v);
    if (!locked) body.append("branchId", values.branchId);
    for (const kind of KINDS) {
      const f = files[kind];
      if (f) body.append(kind, f);
      else if (removed[kind] && REMOVE_FLAG[kind]) body.append(REMOVE_FLAG[kind]!, "1");
    }
    try {
      await save.mutateAsync(body);
      router.push(`${DRIVERS_HREF}?saved=${editing ? "updated" : "created"}`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(err.fields as Errors); focusFirst(err.fields as Errors); setFormError("Please correct the highlighted fields."); }
      else setFormError(err instanceof Error ? err.message : "Could not save. Please try again.");
    }
  }

  const fileField = (kind: DriverFileKind, label: string, shape: "photo" | "document", extra: { required?: boolean; canRemove?: boolean } = {}) => (
    <PreviewFileField
      label={label} required={extra.required} shape={shape} accept={accept(kind)} file={files[kind] ?? null} onFile={(f) => pickFile(kind, f)}
      loadExisting={loaders[kind]} cacheKey={`driver:${driver?.id ?? "new"}:${kind}`} removed={Boolean(removed[kind])} onRemoveExisting={(r) => setRemoved((x) => ({ ...x, [kind]: r }))}
      canRemove={extra.canRemove ?? true} error={errors[kind]} hint={sizeHint(kind)}
    />
  );

  // licence validity hint (a notice, not an error)
  const days = values.dlExpire ? daysUntil(values.dlExpire) : null;
  const licenceNote = days === null ? null : days < 0 ? { tone: "bad", text: `This licence expired on ${formatDate(values.dlExpire)}.` } : days <= (opts?.licenceWarnDays ?? 30) ? { tone: "warn", text: `This licence expires in ${days} day${days === 1 ? "" : "s"} (${formatDate(values.dlExpire)}).` } : null;

  const authDays = values.authLetterValidUpto ? daysUntil(values.authLetterValidUpto) : null;
  const authNote = authDays === null ? null : authDays < 0 ? { tone: "bad", text: `This authorised letter expired on ${formatDate(values.authLetterValidUpto)}.` } : authDays <= (opts?.licenceWarnDays ?? 30) ? { tone: "warn", text: `This authorised letter expires in ${authDays} day${authDays === 1 ? "" : "s"} (${formatDate(values.authLetterValidUpto)}).` } : null;

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5 pb-24">
      {formError && <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}</div>}
      {options.isError && <div role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-200">Could not load branches. Reload the page to try again.</div>}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="space-y-5">
          <FormSection icon={<UserRound className="size-5" />} title="Personal details" description="Who the driver is.">
            <FormField label="Full name" required error={errors.name} className="sm:col-span-2">
              {(a) => <input {...a} name="name" value={values.name} onChange={(e) => set({ name: e.target.value })} maxLength={100} placeholder="e.g. Ramesh Kumar" className={inputClass(errors.name)} autoComplete="off" autoFocus={!editing} />}
            </FormField>
            <FormField label="Gender" required error={errors.gender}>
              {(a) => <SegmentedField {...a} name="gender" value={values.gender} onChange={(v) => set({ gender: v })} options={[{ value: "M", label: "Male" }, { value: "F", label: "Female" }]} error={errors.gender} />}
            </FormField>
            <FormField label="Date of birth" required error={errors.dob}>
              {(a) => <input {...a} name="dob" type="date" max={today()} value={values.dob} onChange={(e) => set({ dob: e.target.value })} className={inputClass(errors.dob)} />}
            </FormField>
            <div className="sm:col-span-2">{fileField("image", "Photo", "photo", { required: true, canRemove: false })}</div>
          </FormSection>

          <FormSection icon={<Phone className="size-5" />} title="Contact" description="How to reach the driver.">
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

          <FormSection icon={<MapPin className="size-5" />} title="Addresses" description="Permanent and present address.">
            <FormField label="Permanent address" required error={errors.permanentAddress} className="sm:col-span-2">
              {(a) => <textarea {...a} name="permanentAddress" rows={3} value={values.permanentAddress} onChange={(e) => set({ permanentAddress: e.target.value })} maxLength={500} className={cn(inputClass(errors.permanentAddress), "resize-y")} />}
            </FormField>
            <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-700 sm:col-span-2">
              <input type="checkbox" checked={sameAddress} onChange={(e) => setSameAddress(e.target.checked)} className="size-4 rounded border-slate-300 accent-brand" />
              Present address is the same as the permanent address
            </label>
            <FormField label="Present address" required error={errors.presentAddress} className="sm:col-span-2">
              {(a) => <textarea {...a} name="presentAddress" rows={3} value={presentAddress} onChange={(e) => set({ presentAddress: e.target.value })} disabled={sameAddress} maxLength={500} className={cn(inputClass(errors.presentAddress), "resize-y")} />}
            </FormField>
          </FormSection>
        </div>

        <div className="space-y-5">
          <FormSection icon={<BadgeCheck className="size-5" />} title="Driving licence & duty" description="Licence details and the usual duty hours.">
            <FormField label="Licence no." required error={errors.dlNo}>
              {(a) => <input {...a} name="dlNo" value={values.dlNo} onChange={(e) => set({ dlNo: e.target.value.toUpperCase() })} maxLength={30} placeholder="e.g. WB0620250001234" className={cn(inputClass(errors.dlNo), "font-mono uppercase tracking-wide")} autoComplete="off" />}
            </FormField>
            <FormField label="Valid up to" required error={errors.dlExpire}>
              {(a) => <input {...a} name="dlExpire" type="date" value={values.dlExpire} onChange={(e) => set({ dlExpire: e.target.value })} className={inputClass(errors.dlExpire)} />}
            </FormField>
            {licenceNote && (
              <p role="status" className={cn("flex items-start gap-2 rounded-lg px-3 py-2 text-xs font-semibold sm:col-span-2", licenceNote.tone === "bad" ? "bg-red-50 text-red-700 ring-1 ring-red-200" : "bg-amber-50 text-amber-800 ring-1 ring-amber-200")}>
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {licenceNote.text}
              </p>
            )}
            <div className="sm:col-span-2">{fileField("dl", "Driving licence", "document", { required: true, canRemove: false })}</div>
            <FormField label="Duty start time" required error={errors.startTime}>
              {(a) => <input {...a} name="startTime" type="time" value={values.startTime} onChange={(e) => set({ startTime: e.target.value })} className={inputClass(errors.startTime)} />}
            </FormField>
            <FormField label="Duty end time" required error={errors.endTime} hint="An end time earlier than the start means a night duty.">
              {(a) => <input {...a} name="endTime" type="time" value={values.endTime} onChange={(e) => set({ endTime: e.target.value })} className={inputClass(errors.endTime)} />}
            </FormField>
          </FormSection>

          <FormSection icon={<ScrollText className="size-5" />} title="Driver authorised letter" description="Optional. If you fill any part, the number and the valid-up-to date are both needed.">
            <FormField label="Authorised no." error={errors.authLetterNo}>
              {(a) => <input {...a} name="authLetterNo" value={values.authLetterNo} onChange={(e) => set({ authLetterNo: e.target.value.toUpperCase() })} maxLength={50} placeholder="e.g. AUTH/2026/0123" className={cn(inputClass(errors.authLetterNo), "font-mono uppercase tracking-wide")} autoComplete="off" />}
            </FormField>
            <FormField label="Valid up to" error={errors.authLetterValidUpto}>
              {(a) => <input {...a} name="authLetterValidUpto" type="date" value={values.authLetterValidUpto} onChange={(e) => set({ authLetterValidUpto: e.target.value })} className={inputClass(errors.authLetterValidUpto)} />}
            </FormField>
            {authNote && (
              <p role="status" className={cn("flex items-start gap-2 rounded-lg px-3 py-2 text-xs font-semibold sm:col-span-2", authNote.tone === "bad" ? "bg-red-50 text-red-700 ring-1 ring-red-200" : "bg-amber-50 text-amber-800 ring-1 ring-amber-200")}>
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {authNote.text}
              </p>
            )}
            <div className="sm:col-span-2">{fileField("authLetter", "Authorised letter", "document")}</div>
          </FormSection>

          <FormSection icon={<Banknote className="size-5" />} title="Pay & allowances" description="Used when duties are costed.">
            <FormField label="Salary / month" required error={errors.salary}>
              {(a) => <Affix prefix="₹"><input {...a} name="salary" inputMode="decimal" value={values.salary} onChange={(e) => set({ salary: money(e.target.value) })} placeholder="0.00" className={cn(inputClass(errors.salary), "pl-8")} autoComplete="off" /></Affix>}
            </FormField>
            <FormField label="Overtime / hour" required error={errors.overtime}>
              {(a) => <Affix prefix="₹"><input {...a} name="overtime" inputMode="decimal" value={values.overtime} onChange={(e) => set({ overtime: money(e.target.value) })} placeholder="0.00" className={cn(inputClass(errors.overtime), "pl-8")} autoComplete="off" /></Affix>}
            </FormField>
            <FormField label="Night allowance" required error={errors.nightAllowance}>
              {(a) => <Affix prefix="₹"><input {...a} name="nightAllowance" inputMode="decimal" value={values.nightAllowance} onChange={(e) => set({ nightAllowance: money(e.target.value) })} placeholder="0.00" className={cn(inputClass(errors.nightAllowance), "pl-8")} autoComplete="off" /></Affix>}
            </FormField>
            <FormField label="Over night allowance" required error={errors.overNightAllowance}>
              {(a) => <Affix prefix="₹"><input {...a} name="overNightAllowance" inputMode="decimal" value={values.overNightAllowance} onChange={(e) => set({ overNightAllowance: money(e.target.value) })} placeholder="0.00" className={cn(inputClass(errors.overNightAllowance), "pl-8")} autoComplete="off" /></Affix>}
            </FormField>
            <FormField label="KM allowance" required error={errors.kmAllowance} hint="Whole number">
              {(a) => <input {...a} name="kmAllowance" inputMode="numeric" value={values.kmAllowance} onChange={(e) => set({ kmAllowance: e.target.value.replace(/\D/g, "").slice(0, 9) })} placeholder="0" className={inputClass(errors.kmAllowance)} autoComplete="off" />}
            </FormField>
            <FormField label="Car washing charge" error={errors.carWashingCharge} hint="Optional · 0 if none">
              {(a) => <Affix prefix="₹"><input {...a} name="carWashingCharge" inputMode="decimal" value={values.carWashingCharge} onChange={(e) => set({ carWashingCharge: money(e.target.value) })} placeholder="0.00" className={cn(inputClass(errors.carWashingCharge), "pl-8")} autoComplete="off" /></Affix>}
            </FormField>
          </FormSection>

          <FormSection icon={<SlidersHorizontal className="size-5" />} title="Availability" description="Branch and whether the driver can be allotted.">
            <div className="sm:col-span-2"><ToggleField name="active" label="Active" description="Inactive drivers cannot be allotted to new duties." checked={values.active} onChange={(v) => set({ active: v })} onLabel="Active" offLabel="Inactive" error={errors.active} /></div>
            <FormField label="Branch" required error={errors.branchId} className="sm:col-span-2" hint={locked ? "You are working inside one branch, so the driver belongs to it. Switch to Global to choose another branch." : "The branch the driver works from."}>
              {(a) => <SearchableSelect {...a} name="branchId" value={shownBranch} onChange={(v) => set({ branchId: v })} options={branchOptions} placeholder={opts ? "Select branch" : "Loading…"} searchPlaceholder="Search branch…" disabled={!opts || locked} error={errors.branchId} />}
            </FormField>
          </FormSection>

          <FormSection icon={<FileCheck2 className="size-5" />} title="Identity documents" description="Optional. Numbers are checked for the correct format and cannot repeat.">
            <FormField label="Aadhar no." error={errors.aadharNo} hint="12 digits">
              {(a) => <input {...a} name="aadharNo" inputMode="numeric" value={values.aadharNo} onChange={(e) => set({ aadharNo: e.target.value.replace(/[^\d ]/g, "").slice(0, 14) })} placeholder="1234 5678 9012" className={cn(inputClass(errors.aadharNo), "font-mono tracking-wide")} autoComplete="off" />}
            </FormField>
            {fileField("aadhar", "Aadhar card", "document")}
            <FormField label="PAN no." error={errors.panNo} hint="10 characters, e.g. ABCDE1234F">
              {(a) => <input {...a} name="panNo" value={values.panNo} onChange={(e) => set({ panNo: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) })} placeholder="ABCDE1234F" className={cn(inputClass(errors.panNo), "font-mono uppercase tracking-wide")} autoComplete="off" />}
            </FormField>
            {fileField("pan", "PAN card", "document")}
            <FormField label="Voter ID no." error={errors.voterIdNo}>
              {(a) => <input {...a} name="voterIdNo" value={values.voterIdNo} onChange={(e) => set({ voterIdNo: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20) })} className={cn(inputClass(errors.voterIdNo), "font-mono uppercase tracking-wide")} autoComplete="off" />}
            </FormField>
            {fileField("voterId", "Voter ID card", "document")}
          </FormSection>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="hidden items-center gap-2 text-xs text-slate-500 sm:flex"><CalendarClock className="size-3.5" aria-hidden /><span><span className="text-red-500">*</span> Required fields</span></p>
          <div className="ml-auto flex items-center gap-3">
            <button type="button" onClick={() => router.push(DRIVERS_HREF)} disabled={save.isPending} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={save.isPending || !opts} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {save.isPending ? "Saving…" : editing ? "Save changes" : "Add driver"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
