"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { BadgeCheck, Building2, CircleAlert, Copy, Eye, EyeOff, FileCheck2, Loader2, MapPin, PenLine, Phone, Save, Sparkles, UserRound } from "lucide-react";
import { FormField, FormSection, PreviewFileField, SearchableMultiSelect, SearchableSelect, SegmentedField, ToggleField, inputClass } from "@/components/admin/form/controls";
import { ApiError } from "@/lib/api/client";
import { fetchEmployeeFile, useEmployeeFormOptions, useSaveEmployee, type EmployeeDetail, type EmployeeFileKind } from "@/lib/admin/employees";
import { getPublicKey } from "@/lib/auth/api";
import { encryptPayload } from "@/lib/auth/crypto";
import { cn } from "@/lib/utils/cn";

export const EMPLOYEES_HREF = "/admin/master/employees";

interface Values {
  name: string;
  gender: string;
  dob: string;
  mobile: string;
  mobile2: string;
  email: string;
  permanentAddress: string;
  presentAddress: string;
  aadharNo: string;
  panNo: string;
  voterIdNo: string;
  active: boolean;
  loginAllowed: boolean;
  roleId: string;
  branchIds: string[];
  empCode: string;
  password: string;
}
type Errors = Partial<Record<keyof Values | EmployeeFileKind, string>>;

const BLANK: Values = {
  name: "", gender: "", dob: "", mobile: "", mobile2: "", email: "", permanentAddress: "", presentAddress: "", aadharNo: "", panNo: "", voterIdNo: "",
  active: true, loginAllowed: true, roleId: "", branchIds: [], empCode: "", password: "",
};
const fromEmployee = (e: EmployeeDetail): Values => ({
  name: e.name, gender: e.gender, dob: e.dob ?? "", mobile: e.mobile, mobile2: e.mobile2, email: e.email, permanentAddress: e.permanentAddress, presentAddress: e.presentAddress,
  aadharNo: e.aadharNo, panNo: e.panNo, voterIdNo: e.voterIdNo, active: e.active, loginAllowed: e.loginAllowed, roleId: String(e.roleId), branchIds: e.branches.map((b) => String(b.id)),
  empCode: String(e.empCode), password: "",
});

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const KINDS: EmployeeFileKind[] = ["image", "signature", "aadhar", "pan", "voterId"];
const REMOVE_FLAG: Partial<Record<EmployeeFileKind, string>> = { image: "removeImage", aadhar: "removeAadhar", pan: "removePan", voterId: "removeVoterId" };
const today = () => new Date().toISOString().slice(0, 10);

/** A random 12-character password with upper, lower, digit and symbol (no look-alike characters). */
function generatePassword(): string {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnpqrstuvwxyz", "23456789", "@#$%&*!?"];
  const all = sets.join("");
  const pick = (chars: string) => chars[crypto.getRandomValues(new Uint32Array(1))[0] % chars.length];
  const out = [...sets.map(pick), ...Array.from({ length: 8 }, () => pick(all))];
  for (let i = out.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join("");
}

/**
 * ONE form for both screens. Add: `employee` is undefined and every field starts blank. Edit: pass the saved employee, every field is pre-filled
 * and saved files are previewed. The backend validates again and is the authority; this gives instant feedback.
 * The (legacy) salary field is intentionally not here.
 */
export function EmployeeForm({ employee }: { employee?: EmployeeDetail }) {
  const router = useRouter();
  const editing = Boolean(employee);
  const options = useEmployeeFormOptions();
  const save = useSaveEmployee(employee?.id);
  const opts = options.data;

  const [values, setValues] = useState<Values>(employee ? fromEmployee(employee) : BLANK);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sameAddress, setSameAddress] = useState(Boolean(employee && employee.permanentAddress && employee.permanentAddress === employee.presentAddress));
  const [showPassword, setShowPassword] = useState(false);
  const [copied, setCopied] = useState(false);
  const [files, setFiles] = useState<Partial<Record<EmployeeFileKind, File | null>>>({});
  const [removed, setRemoved] = useState<Partial<Record<EmployeeFileKind, boolean>>>({});
  const formRef = useRef<HTMLFormElement>(null);

  const set = (patch: Partial<Values>) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((e) => { const next = { ...e }; for (const k of Object.keys(patch)) delete next[k as keyof Errors]; return next; });
  };
  const presentAddress = sameAddress ? values.permanentAddress : values.presentAddress;
  const isSelf = Boolean(employee?.isSelf);

  // roles the user may hand out; the employee's current role is always listed so an existing value is never blank
  const roleOptions = useMemo(() => {
    const list = (opts?.roles ?? []).map((r) => ({ value: String(r.roleId), label: r.name }));
    if (employee && !list.some((r) => r.value === String(employee.roleId))) list.unshift({ value: String(employee.roleId), label: employee.roleName });
    return list;
  }, [opts, employee]);

  const branchOptions = useMemo(() => {
    const list = (opts?.branches ?? []).map((b) => ({ value: String(b.id), label: `${b.name} (${b.code})` }));
    for (const b of employee?.branches ?? []) if (!list.some((x) => x.value === String(b.id))) list.push({ value: String(b.id), label: `${b.name} (${b.code})` });
    return list;
  }, [opts, employee]);
  const locked = Boolean(opts?.branchesLocked);
  const shownBranchIds = locked ? (employee ? employee.branches.map((b) => String(b.id)) : (opts?.branches ?? []).map((b) => String(b.id))) : values.branchIds;

  const loaders = useMemo(() => {
    const has: Record<EmployeeFileKind, boolean> = { image: employee?.hasImage ?? false, signature: employee?.hasSignature ?? false, aadhar: employee?.hasAadhar ?? false, pan: employee?.hasPan ?? false, voterId: employee?.hasVoterId ?? false };
    return Object.fromEntries(KINDS.map((k) => [k, employee && has[k] ? () => fetchEmployeeFile(employee.id, k) : null])) as Record<EmployeeFileKind, (() => Promise<Blob>) | null>;
  }, [employee]);

  const pickFile = (kind: EmployeeFileKind, file: File | null) => {
    const spec = opts?.files[kind];
    if (file && spec) {
      const ext = `.${file.name.split(".").pop()?.toLowerCase()}`;
      if (!spec.extensions.includes(ext)) return setErrors((e) => ({ ...e, [kind]: `Only ${spec.extensions.map((x) => x.slice(1).toUpperCase()).join(", ")} files are allowed.` }));
      if (file.size > spec.maxBytes) return setErrors((e) => ({ ...e, [kind]: `File is larger than ${Math.round((spec.maxBytes / 1048576) * 10) / 10} MB.` }));
    }
    setErrors((e) => { const n = { ...e }; delete n[kind]; return n; });
    setFiles((f) => ({ ...f, [kind]: file }));
  };
  const accept = (kind: EmployeeFileKind) => (opts?.files[kind].extensions ?? [".pdf", ".jpg", ".jpeg", ".png", ".webp"]).join(",");
  const sizeHint = (kind: EmployeeFileKind) => (opts ? `${opts.files[kind].extensions.map((x) => x.slice(1).toUpperCase()).join(", ")} · up to ${Math.round((opts.files[kind].maxBytes / 1048576) * 10) / 10} MB` : undefined);

  /** Unchanged legacy values are not re-checked (old records may hold values that would not pass today's rules). */
  const changed = (key: keyof EmployeeDetail, value: string) => !employee || String(employee[key] ?? "") !== value;

  function validate(): Errors {
    const e: Errors = {};
    const need = (k: keyof Values, msg: string, v = String(values[k])) => { if (!v.trim()) e[k] = msg; };
    need("name", "Enter the employee's name."); need("gender", "Select the gender."); need("dob", "Enter the date of birth."); need("mobile", "Enter the contact number.");
    need("permanentAddress", "Enter the permanent address."); need("presentAddress", "Enter the present address.", presentAddress); need("roleId", "Select a role.");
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
    if (!locked && values.branchIds.length === 0) e.branchIds = "Select at least one branch.";
    if (editing && opts?.canEditCode && values.empCode.trim() !== String(employee?.empCode) && !/^\d{3}$/.test(values.empCode.trim())) e.empCode = `Enter a 3-digit code (${opts.codeRange.min}-${opts.codeRange.max}).`;
    if (!editing) {
      if (!values.password) e.password = "Set a password for the employee.";
      if (!files.signature) e.signature = "Upload the employee's signature.";
    }
    if (values.password && opts && values.password.length < opts.passwordMinLength) e.password = `Use at least ${opts.passwordMinLength} characters.`;
    return { ...e, ...Object.fromEntries(KINDS.filter((k) => errors[k]).map((k) => [k, errors[k]])) };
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
      const body = new FormData();
      const text: Record<string, string> = {
        name: values.name.trim(), gender: values.gender, dob: values.dob, mobile: values.mobile.trim(), mobile2: values.mobile2.trim(), email: values.email.trim(),
        permanentAddress: values.permanentAddress.trim(), presentAddress: presentAddress.trim(), aadharNo: values.aadharNo.replace(/\s/g, ""), panNo: values.panNo.trim().toUpperCase(),
        voterIdNo: values.voterIdNo.trim().toUpperCase(), active: values.active ? "1" : "0", loginAllowed: values.loginAllowed ? "1" : "0", roleId: values.roleId,
      };
      for (const [k, v] of Object.entries(text)) body.append(k, v);
      if (!locked) { body.append("branchIdsSent", "1"); for (const id of values.branchIds) body.append("branchIds", id); }
      if (editing && opts?.canEditCode) body.append("empCode", values.empCode.trim());
      if (values.password) {
        const { publicKey } = await getPublicKey(); // the password travels RSA-encrypted, exactly like at sign-in
        body.append("encryptedPassword", await encryptPayload(publicKey, { p: values.password, t: Date.now() }));
      }
      for (const kind of KINDS) {
        const f = files[kind];
        if (f) body.append(kind, f);
        else if (removed[kind] && REMOVE_FLAG[kind]) body.append(REMOVE_FLAG[kind]!, "1");
      }
      const saved = await save.mutateAsync(body);
      router.push(`${EMPLOYEES_HREF}?saved=${editing ? "updated" : "created"}${saved.empCode ? `&code=${saved.empCode}` : ""}`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(err.fields as Errors); focusFirst(err.fields as Errors); setFormError("Please correct the highlighted fields."); }
      else setFormError(err instanceof Error ? err.message : "Could not save. Please try again.");
    }
  }

  const fileField = (kind: EmployeeFileKind, label: string, shape: "photo" | "signature" | "document", extra: { required?: boolean; canRemove?: boolean; hint?: string } = {}) => (
    <PreviewFileField
      label={label} required={extra.required} shape={shape} accept={accept(kind)} file={files[kind] ?? null} onFile={(f) => pickFile(kind, f)}
      loadExisting={loaders[kind]} cacheKey={`employee:${employee?.id ?? "new"}:${kind}`} removed={Boolean(removed[kind])} onRemoveExisting={(r) => setRemoved((x) => ({ ...x, [kind]: r }))}
      canRemove={extra.canRemove ?? true} error={errors[kind]} hint={extra.hint ?? sizeHint(kind)}
    />
  );

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5 pb-24">
      {formError && (
        <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">
          <CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}
        </div>
      )}
      {options.isError && <div role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-200">Could not load roles and branches. Reload the page to try again.</div>}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="space-y-5">
          <FormSection icon={<UserRound className="size-5" />} title="Personal details" description="Who the employee is.">
            <FormField label="Full name" required error={errors.name} className="sm:col-span-2">
              {(a) => <input {...a} name="name" value={values.name} onChange={(e) => set({ name: e.target.value })} maxLength={100} placeholder="e.g. Rahul Sharma" className={inputClass(errors.name)} autoComplete="off" autoFocus={!editing} />}
            </FormField>
            <FormField label="Gender" required error={errors.gender}>
              {(a) => <SegmentedField {...a} name="gender" value={values.gender} onChange={(v) => set({ gender: v })} options={[{ value: "M", label: "Male" }, { value: "F", label: "Female" }]} error={errors.gender} />}
            </FormField>
            <FormField label="Date of birth" required error={errors.dob}>
              {(a) => <input {...a} name="dob" type="date" max={today()} value={values.dob} onChange={(e) => set({ dob: e.target.value })} className={inputClass(errors.dob)} />}
            </FormField>
            <div className="sm:col-span-2">{fileField("image", "Photo", "photo")}</div>
          </FormSection>

          <FormSection icon={<Phone className="size-5" />} title="Contact" description="The first mobile number is also the employee's sign-in name.">
            <FormField label="Contact no. 1" required error={errors.mobile} hint="10 digits. Used to sign in.">
              {(a) => <input {...a} name="mobile" type="tel" inputMode="numeric" value={values.mobile} onChange={(e) => set({ mobile: e.target.value.replace(/\D/g, "").slice(0, 10) })} maxLength={10} placeholder="9830012345" className={inputClass(errors.mobile)} autoComplete="off" />}
            </FormField>
            <FormField label="Contact no. 2" error={errors.mobile2}>
              {(a) => <input {...a} name="mobile2" type="tel" inputMode="numeric" value={values.mobile2} onChange={(e) => set({ mobile2: e.target.value.replace(/\D/g, "").slice(0, 10) })} maxLength={10} placeholder="Optional" className={inputClass(errors.mobile2)} autoComplete="off" />}
            </FormField>
            <FormField label="Email" error={errors.email} className="sm:col-span-2">
              {(a) => <input {...a} name="email" type="email" value={values.email} onChange={(e) => set({ email: e.target.value })} maxLength={100} placeholder="name@company.com" className={inputClass(errors.email)} autoComplete="off" />}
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
          <FormSection icon={<Building2 className="size-5" />} title="Work & access" description="Role, branches and sign-in.">
            <FormField label="Employee code" error={errors.empCode} hint={editing ? (opts?.canEditCode ? `3 digits, unique. Only a Superadmin can change it.` : "Only a Superadmin can change the code.") : `Given automatically (next free code).`}>
              {(a) => (
                <div className="relative">
                  <input {...a} name="empCode" inputMode="numeric" maxLength={3} value={editing ? values.empCode : opts ? String(opts.nextEmpCode) : ""} onChange={(e) => set({ empCode: e.target.value.replace(/\D/g, "").slice(0, 3) })} disabled={!editing || !opts?.canEditCode} className={cn(inputClass(errors.empCode), "pl-10 font-mono font-bold tracking-widest")} />
                  <BadgeCheck className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
                </div>
              )}
            </FormField>
            <FormField label="Role" required error={errors.roleId} hint={isSelf ? "You cannot change your own role." : undefined}>
              {(a) => <SearchableSelect {...a} name="roleId" value={values.roleId} onChange={(v) => set({ roleId: v })} options={roleOptions} placeholder={opts ? "Select role" : "Loading…"} searchPlaceholder="Search role…" disabled={!opts || isSelf} error={errors.roleId} />}
            </FormField>
            <FormField label="Branches" required error={errors.branchIds} className="sm:col-span-2" hint={locked ? "You are working inside one branch, so employees are attached to it. Switch to Global to attach several branches." : "The employee can work in every branch you select."}>
              {(a) => <SearchableMultiSelect {...a} name="branchIds" values={shownBranchIds} onChange={(v) => set({ branchIds: v })} options={branchOptions} placeholder={opts ? "Select one or more branches" : "Loading…"} searchPlaceholder="Search branch…" disabled={!opts || locked} error={errors.branchIds} />}
            </FormField>
            <ToggleField name="active" label="Active" description="Inactive employees cannot be chosen anywhere." checked={values.active} onChange={(v) => set({ active: v })} disabled={isSelf} onLabel="Active" offLabel="Inactive" error={errors.active} />
            <ToggleField name="loginAllowed" label="Can sign in" description="Allow signing in to this portal." checked={values.loginAllowed} onChange={(v) => set({ loginAllowed: v })} disabled={isSelf} onLabel="Allowed" offLabel="Blocked" error={errors.loginAllowed} />
            {isSelf && <p className="text-xs text-slate-500 sm:col-span-2">You cannot deactivate or block your own account, or change your own role.</p>}
            <FormField label={editing ? "Reset password" : "Password"} required={!editing} error={errors.password} className="sm:col-span-2"
              hint={editing ? "Leave empty to keep the current password. A new one signs the employee out of every device." : `At least ${opts?.passwordMinLength ?? 8} characters. The employee signs in with the mobile number and this password.`}>
              {(a) => (
                <div className="flex gap-2">
                  <div className="relative min-w-0 flex-1">
                    <input {...a} name="password" type={showPassword ? "text" : "password"} value={values.password} onChange={(e) => set({ password: e.target.value })} maxLength={100} autoComplete="new-password" placeholder={editing ? "New password (optional)" : "Create a password"} className={cn(inputClass(errors.password), "pr-10")} />
                    <button type="button" onClick={() => setShowPassword((s) => !s)} aria-label={showPassword ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-slate-500 hover:bg-slate-100">{showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
                  </div>
                  <button type="button" onClick={() => { set({ password: generatePassword() }); setShowPassword(true); setCopied(false); }} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand ring-1 ring-brand/30 hover:bg-brand/10"><Sparkles className="size-4" /> Generate</button>
                  <button type="button" disabled={!values.password} onClick={async () => { await navigator.clipboard?.writeText(values.password); setCopied(true); }} aria-label="Copy password" className="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-slate-600 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-40"><Copy className="size-4" /> {copied ? "Copied" : "Copy"}</button>
                </div>
              )}
            </FormField>
          </FormSection>

          <FormSection icon={<FileCheck2 className="size-5" />} title="Identity documents" description="Optional. Numbers are checked for the correct format.">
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

          <FormSection icon={<PenLine className="size-5" />} title="Signature" description={editing ? "The signature can be replaced but not removed." : "Required. Used on documents the employee signs."}>
            <div className="sm:col-span-2">{fileField("signature", "Signature", "signature", { required: !editing, canRemove: false })}</div>
          </FormSection>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="hidden text-xs text-slate-500 sm:block"><span className="text-red-500">*</span> Required fields</p>
          <div className="ml-auto flex items-center gap-3">
            <button type="button" onClick={() => router.push(EMPLOYEES_HREF)} disabled={save.isPending} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={save.isPending || !opts} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {save.isPending ? "Saving…" : editing ? "Save changes" : "Add employee"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
