"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { CalendarClock, CalendarRange, CircleAlert, FileText, Info, Layers, Loader2, Save } from "lucide-react";
import { FormField, FormSection, PreviewFileField, SearchableSelect, inputClass } from "@/components/admin/form/controls";
import { ApiError } from "@/lib/api/client";
import { fetchAgreementFile, useAgreementFormOptions, useSaveAgreement, type Agreement } from "@/lib/admin/divisionRates";
import { formatDate } from "@/lib/utils/format";
import { encodeId } from "@/lib/utils/idToken";

export const RATES_HREF = "/admin/master/division-rates";

type Errors = Partial<Record<"divisionId" | "fromDate" | "toDate" | "agreementCopy", string>>;
const addDay = (iso: string) => new Date(new Date(`${iso}T00:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);

/**
 * ONE form for both screens. Add: `agreement` is undefined. Edit: pass the saved agreement (its division is fixed: the rate sets belong to it).
 * The dates of one division's agreements may not overlap; the backend checks that again.
 */
export function AgreementForm({ agreement }: { agreement?: Agreement }) {
  const router = useRouter();
  const editing = Boolean(agreement);
  const save = useSaveAgreement(agreement?.id);
  const formRef = useRef<HTMLFormElement>(null);

  const [divisionId, setDivisionId] = useState(agreement ? String(agreement.divisionId) : "");
  const [fromDate, setFromDate] = useState(agreement?.fromDate ?? "");
  const [toDate, setToDate] = useState(agreement?.toDate ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [removed, setRemoved] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const options = useAgreementFormOptions(divisionId, agreement?.id ?? 0);
  const opts = options.data;
  const divisionOptions = useMemo(() => (opts?.divisions ?? []).map((d) => ({ value: String(d.id), label: `${d.customerName} · ${d.name}${opts?.showBranch && d.branchName ? ` · ${d.branchName}` : ""}` })), [opts]);
  const clear = (...keys: (keyof Errors)[]) => setErrors((e) => { const next = { ...e }; for (const k of keys) delete next[k]; return next; });

  const loadSaved = useMemo(() => (agreement?.hasCopy ? () => fetchAgreementFile(agreement.id) : null), [agreement]);
  const pickFile = (f: File | null) => {
    if (f && opts) {
      const ext = `.${f.name.split(".").pop()?.toLowerCase()}`;
      if (!opts.file.extensions.includes(ext)) return setErrors((e) => ({ ...e, agreementCopy: `Only ${opts.file.extensions.map((x) => x.slice(1).toUpperCase()).join(", ")} files are allowed.` }));
      if (f.size > opts.file.maxBytes) return setErrors((e) => ({ ...e, agreementCopy: `File is larger than ${Math.round((opts.file.maxBytes / 1048576) * 10) / 10} MB.` }));
    }
    clear("agreementCopy");
    setFile(f);
  };

  /** The day after the division's previous agreement ends is the natural start of the next one. */
  const chooseDivision = (v: string) => { setDivisionId(v); clear("divisionId"); };
  const suggested = !editing && opts?.lastEnd ? addDay(opts.lastEnd) : null;

  function validate(): Errors {
    const e: Errors = {};
    if (!editing && !divisionId) e.divisionId = "Select the division.";
    if (!fromDate) e.fromDate = "Enter the start date.";
    if (!toDate) e.toDate = "Enter the end date.";
    else if (fromDate && toDate < fromDate) e.toDate = "The end date cannot be before the start date.";
    if (errors.agreementCopy) e.agreementCopy = errors.agreementCopy;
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
    if (!editing) body.append("divisionId", divisionId);
    body.append("fromDate", fromDate); body.append("toDate", toDate);
    if (file) body.append("agreementCopy", file);
    else if (removed) body.append("removeAgreementCopy", "1");
    try {
      const saved = await save.mutateAsync(body);
      // a new agreement has no rates yet, so go straight to adding them
      router.push(editing ? `${RATES_HREF}?saved=updated` : `${RATES_HREF}/${await encodeId("agreement", saved.id)}/rates?saved=agreement`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(err.fields as Errors); focusFirst(err.fields as Errors); setFormError("Please correct the highlighted fields."); }
      else setFormError(err instanceof Error ? err.message : "Could not save. Please try again.");
    }
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5 pb-24">
      {formError && <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}</div>}
      {options.isError && <div role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-200">Could not load divisions. Reload the page to try again.</div>}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="space-y-5">
          <FormSection icon={<Layers className="size-5" />} title="Division" description="Whose rates this agreement holds.">
            <FormField label="Customer · Division" required error={errors.divisionId} className="sm:col-span-2" hint={editing ? "An agreement stays with the division it was added to." : "The agreement is saved in the division's branch."}>
              {(a) => editing
                ? <input {...a} name="divisionId" readOnly disabled value={`${agreement?.customerName} · ${agreement?.divisionName}`} className={`${inputClass()} bg-slate-50 text-slate-600`} />
                : <SearchableSelect {...a} name="divisionId" value={divisionId} onChange={chooseDivision} options={divisionOptions} placeholder={opts ? "Select customer · division" : "Loading…"} searchPlaceholder="Search customer or division…" disabled={!opts} error={errors.divisionId} />}
            </FormField>
          </FormSection>

          <FormSection icon={<CalendarRange className="size-5" />} title="Agreement period" description="The agreement applies from the first date to the last date, both included.">
            <FormField label="From" required error={errors.fromDate}>
              {(a) => <input {...a} name="fromDate" type="date" value={fromDate} onChange={(e) => { setFromDate(e.target.value); clear("fromDate"); if (!toDate || toDate < e.target.value) setToDate(""); }} className={inputClass(errors.fromDate)} />}
            </FormField>
            <FormField label="To" required error={errors.toDate}>
              {(a) => <input {...a} name="toDate" type="date" min={fromDate || undefined} value={toDate} onChange={(e) => { setToDate(e.target.value); clear("toDate"); }} className={inputClass(errors.toDate)} />}
            </FormField>
            {opts?.lastEnd && divisionId && (
              <p role="status" className="flex flex-wrap items-center gap-2 rounded-lg bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800 ring-1 ring-sky-200 sm:col-span-2">
                <Info className="size-4 shrink-0" aria-hidden /> This division&apos;s other agreements run until {formatDate(opts.lastEnd)}; dates cannot overlap.
                {suggested && !fromDate && <button type="button" onClick={() => setFromDate(suggested)} className="rounded-md bg-white px-2 py-0.5 text-sky-700 ring-1 ring-sky-300 hover:bg-sky-100">Start on {formatDate(suggested)}</button>}
              </p>
            )}
          </FormSection>
        </div>

        <FormSection icon={<FileText className="size-5" />} title="Signed agreement" description="Optional. A scan or photo of the agreement.">
          <div className="sm:col-span-2">
            <PreviewFileField
              label="Agreement copy" accept={(opts?.file.extensions ?? [".pdf", ".jpg", ".jpeg", ".png", ".webp"]).join(",")} shape="document" file={file} onFile={pickFile}
              loadExisting={loadSaved} cacheKey={`agreement:${agreement?.id ?? "new"}`} removed={removed} onRemoveExisting={setRemoved} error={errors.agreementCopy}
              hint={opts ? `${opts.file.extensions.map((x) => x.slice(1).toUpperCase()).join(", ")} · up to ${Math.round((opts.file.maxBytes / 1048576) * 10) / 10} MB` : undefined}
            />
          </div>
        </FormSection>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="hidden items-center gap-2 text-xs text-slate-500 sm:flex"><CalendarClock className="size-3.5" aria-hidden /><span><span className="text-red-500">*</span> Required fields</span></p>
          <div className="ml-auto flex items-center gap-3">
            <button type="button" onClick={() => router.push(RATES_HREF)} disabled={save.isPending} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={save.isPending || !opts} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {save.isPending ? "Saving…" : editing ? "Save changes" : "Add agreement"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
