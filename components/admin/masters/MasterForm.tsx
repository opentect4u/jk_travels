"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { CircleAlert, Globe2, Info, Loader2, Save, SlidersHorizontal } from "lucide-react";
import { FormField, FormSection, SearchableSelect, ToggleField, inputClass } from "@/components/admin/form/controls";
import { MASTER_BASE, type MasterDef, type MasterField } from "@/config/masters";
import { ApiError } from "@/lib/api/client";
import { useMasterOptions, useSaveMaster, type MasterDetail } from "@/lib/admin/masters";
import { cn } from "@/lib/utils/cn";

type Values = Record<string, string>;

const HEX = /^#[0-9a-fA-F]{6}$/;
/** "#F00" -> "#FF0000" (older colours were saved in the short form; the picker needs the long one). */
const fullHex = (h: string) => (/^#[0-9a-fA-F]{3}$/.test(h) ? `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}`.toUpperCase() : h.toUpperCase());
const SWATCHES = ["#FF0000", "#FFA500", "#DBC209", "#61BD4F", "#0058FF", "#87CEEB", "#A020F0", "#F710E9", "#000000"];

const initialValues = (def: MasterDef, item?: MasterDetail): Values => {
  const v: Values = {};
  for (const f of def.fields) v[f.key] = item && item[f.key] != null ? (f.type === "color" ? fullHex(String(item[f.key])) : String(item[f.key])) : "";
  return v;
};

function validateField(f: MasterField, raw: string): string | null {
  const v = raw.trim();
  if (!v) return f.required ? (f.type === "select" ? `Select ${f.label.toLowerCase()}.` : `${f.label} is required.`) : null;
  if (f.type === "color" && !HEX.test(v)) return `${f.label} must be a colour code like #FF8800.`;
  if (f.type === "digits" && !new RegExp(`^\\d{${f.min ?? f.length},${f.length}}$`).test(v)) return f.min && f.min !== f.length ? `${f.label} must be ${f.min}-${f.length} digits.` : `${f.label} must be exactly ${f.length} digits.`;
  if (f.type === "percent" && (!/^\d{1,3}(\.\d{1,2})?$/.test(v) || Number(v) > 100)) return `${f.label} must be a number from 0 to 100 (up to 2 decimals).`;
  if (f.type === "text" && f.max && v.length > f.max) return `${f.label} must be at most ${f.max} characters.`;
  if (f.pattern && !f.pattern.test(f.upper ? v.toUpperCase() : v)) return f.patternMessage ?? `${f.label} is not valid.`;
  return null;
}

/**
 * ONE form for both screens of any simple master. Add: `item` is undefined and the fields start blank. Edit: the saved record is passed in and
 * every field is pre-filled. The fields come from the master's definition (config/masters.ts); the backend validates again.
 */
export function MasterForm({ def, item }: { def: MasterDef; item?: MasterDetail }) {
  const router = useRouter();
  const editing = Boolean(item);
  const options = useMasterOptions(def.slug);
  const save = useSaveMaster(def.slug, item?.id);
  const opts = options.data;
  const formRef = useRef<HTMLFormElement>(null);

  const [values, setValues] = useState<Values>(() => initialValues(def, item));
  const [active, setActive] = useState(item?.active ?? true);
  const [branchId, setBranchId] = useState<string | null>(item?.branchId != null ? String(item.branchId) : null); // null = untouched
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const clear = (...keys: string[]) => setErrors((e) => { const n = { ...e }; for (const k of keys) delete n[k]; return n; });

  const lookupOptions = (f: MasterField) => (opts?.lookups[f.key] ?? []).map((o) => ({ value: String(o.value), label: o.inactive ? `${o.label} (inactive)` : o.label, color: o.color }));

  // "Applies to": branch mode = locked to the active branch; Global mode = pick Global or one branch (default Global)
  const branchChoices = useMemo(() => [{ value: String(opts?.globalBranchId ?? 0), label: "Global (all branches)" }, ...(opts?.branches ?? []).map((b) => ({ value: String(b.id), label: b.name }))], [opts]);
  const shownBranch = opts?.branchLocked ? String(opts.activeBranchId) : (branchId ?? String(opts?.globalBranchId ?? 0));

  function validate() {
    const e: Record<string, string> = {};
    for (const f of def.fields) { const m = validateField(f, values[f.key]); if (m) e[f.key] = m; }
    return e;
  }
  const focusFirst = (e: Record<string, string>) => { const k = Object.keys(e)[0]; if (k) formRef.current?.querySelector<HTMLElement>(`[name="${k}"]`)?.focus(); };

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (save.isPending) return;
    setFormError(null);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return focusFirst(e);
    const body: Values = {};
    for (const f of def.fields) body[f.key] = f.upper ? values[f.key].trim().toUpperCase() : values[f.key].trim();
    if (def.hasStatus) body.active = active ? "1" : "0";
    if (def.hasBranch && !opts?.branchLocked) body.branchId = shownBranch;
    try {
      await save.mutateAsync(body);
      router.push(`${MASTER_BASE}/${def.slug}?saved=${editing ? "updated" : "created"}`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(err.fields); focusFirst(err.fields); setFormError("Please correct the highlighted fields."); }
      else setFormError(err instanceof Error ? err.message : "Could not save. Please try again.");
    }
  }

  const Icon = def.icon;
  const hasSide = def.hasStatus || def.hasBranch;

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5 pb-24">
      {formError && <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}</div>}
      {options.isError && <div role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-200">Could not load the form data. Reload the page to try again.</div>}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <FormSection icon={<Icon className="size-5" />} title={`${def.singular[0].toUpperCase()}${def.singular.slice(1)} details`} description={def.description}>
          {def.fields.map((f, i) => (
            <FormField key={f.key} label={f.label} required={f.required} error={errors[f.key]} hint={f.hint} className={cn(def.fields.length === 1 || (f.type === "text" && !f.upper && def.fields.length % 2 === 1 && i === 0) ? "sm:col-span-2" : f.type === "text" && f.max && f.max >= 100 ? "sm:col-span-2" : undefined)}>
              {(a) =>
                f.type === "color" ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-3">
                      <input type="color" aria-label={`${f.label} picker`} value={HEX.test(values[f.key]) ? values[f.key].toLowerCase() : "#000000"} onChange={(e) => { setValues((x) => ({ ...x, [f.key]: e.target.value.toUpperCase() })); clear(f.key); }} className="h-11 w-14 cursor-pointer rounded-lg border border-slate-300 bg-white p-1" />
                      <input {...a} name={f.key} value={values[f.key]} maxLength={7} autoComplete="off" placeholder="#FF8800" onChange={(e) => { const t = e.target.value.trim().toUpperCase(); setValues((x) => ({ ...x, [f.key]: t && !t.startsWith("#") ? `#${t}` : t })); clear(f.key); }} className={cn(inputClass(errors[f.key]), "w-36 font-mono tracking-wide")} />
                    </div>
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Common colours">
                      {SWATCHES.map((c) => <button key={c} type="button" title={c} aria-label={c} onClick={() => { setValues((x) => ({ ...x, [f.key]: c })); clear(f.key); }} className={cn("size-7 rounded-full ring-1 ring-black/15 transition hover:scale-110", values[f.key].toUpperCase() === c && "ring-2 ring-brand ring-offset-2")} style={{ background: c }} />)}
                    </div>
                  </div>
                ) : f.type === "select" ? (
                  <SearchableSelect {...a} name={f.key} value={values[f.key]} onChange={(v) => { setValues((x) => ({ ...x, [f.key]: v })); clear(f.key); }} options={lookupOptions(f)} placeholder={opts ? `Select ${f.label.toLowerCase()}` : "Loading…"} searchPlaceholder={f.searchPlaceholder} disabled={!opts} error={errors[f.key]} />
                ) : (
                  <input
                    {...a} name={f.key} value={values[f.key]} autoComplete="off" autoFocus={!editing && i === 0}
                    inputMode={f.type === "digits" || f.type === "percent" ? "decimal" : undefined} maxLength={f.type === "digits" ? f.length : f.max} placeholder={f.placeholder}
                    onChange={(e) => {
                      let v = e.target.value;
                      if (f.type === "digits") v = v.replace(/\D/g, "").slice(0, f.length);
                      if (f.type === "percent") v = v.replace(/[^\d.]/g, "");
                      if (f.upper) v = v.toUpperCase();
                      setValues((x) => ({ ...x, [f.key]: v })); clear(f.key);
                    }}
                    className={cn(inputClass(errors[f.key]), (f.upper || f.type === "digits") && "font-mono tracking-wide")}
                  />
                )
              }
            </FormField>
          ))}
        </FormSection>

        {hasSide ? (
          <FormSection icon={<SlidersHorizontal className="size-5" />} title="Availability" description="Where and whether it can be used.">
            {def.hasStatus && (
              <div className="sm:col-span-2">
                <ToggleField name="active" label="Active" description="Inactive records stay saved but cannot be chosen in new entries." checked={active} onChange={setActive} onLabel="Active" offLabel="Inactive" error={errors.active} />
              </div>
            )}
            {def.hasBranch && (
              <FormField label="Applies to" required error={errors.branchId} className="sm:col-span-2" hint={opts?.branchLocked ? "You are working inside one branch, so this belongs to it. Switch to Global to make it available to every branch." : "Choose Global to share it with every branch, or pick one branch."}>
                {(a) => <SearchableSelect {...a} name="branchId" value={shownBranch} onChange={(v) => { setBranchId(v); clear("branchId"); }} options={branchChoices} placeholder="Select where it applies" searchPlaceholder="Search branch…" disabled={!opts || opts.branchLocked} error={errors.branchId} />}
              </FormField>
            )}
          </FormSection>
        ) : (
          <div className="flex items-start gap-3 rounded-2xl bg-brand/5 p-5 text-sm text-slate-700 ring-1 ring-brand/15">
            <Globe2 className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
            <p><b className="text-slate-900">Shared by every branch.</b> This list is common to the whole company, so a change here shows up everywhere it is used.</p>
          </div>
        )}
      </div>
      {!hasSide && <p className="flex items-center gap-2 text-xs text-slate-500"><Info className="size-3.5" aria-hidden /> Only a Superadmin can add or change this.</p>}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="hidden text-xs text-slate-500 sm:block"><span className="text-red-500">*</span> Required fields</p>
          <div className="ml-auto flex items-center gap-3">
            <button type="button" onClick={() => router.push(`${MASTER_BASE}/${def.slug}`)} disabled={save.isPending} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={save.isPending || !opts} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {save.isPending ? "Saving…" : editing ? "Save changes" : `Add ${def.singular}`}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
