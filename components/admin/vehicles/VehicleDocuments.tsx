"use client";

import { useState, type FormEvent } from "react";
import { ChevronDown, FileCheck2, FilePlus2, FileX2, History, Loader2, Trash2 } from "lucide-react";
import { FileField, FormField, inputClass } from "@/components/admin/form/controls";
import { Modal } from "@/components/admin/ui/Modal";
import { ValidityPill } from "@/components/admin/ui/StatusPill";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { ApiError } from "@/lib/api/client";
import { openVehicleDocumentFile, useAddVehicleDocument, useRemoveVehicleDocument, useVehicleDocuments, type DocKey, type VehicleDocEntry, type VehicleFormOptions } from "@/lib/admin/vehicles";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/format";

const DOC_ORDER: { key: DocKey; label: string }[] = [
  { key: "rc", label: "RC" }, { key: "roadTax", label: "Road tax" }, { key: "pollution", label: "Pollution" },
  { key: "cf", label: "CF" }, { key: "insurance", label: "Insurance" }, { key: "permit", label: "Road permit" },
];

function CopyLink({ vehicleId, entry }: { vehicleId: number; entry: VehicleDocEntry }) {
  const [error, setError] = useState(false);
  if (!entry.hasFile) return <span className="inline-flex items-center gap-1 text-xs text-slate-400"><FileX2 className="size-3.5" />No copy</span>;
  return (
    <button type="button" onClick={() => { setError(false); openVehicleDocumentFile(vehicleId, entry.id).catch(() => setError(true)); }} className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline">
      <FileCheck2 className="size-3.5" />{error ? "File missing" : "View copy"}
    </button>
  );
}

/** Dialog: add a new document / renewal for one type (valid-up-to date + optional scanned copy). */
function AddDocumentDialog({ vehicleId, docKey, label, files, onClose }: { vehicleId: number; docKey: DocKey; label: string; files: VehicleFormOptions["files"] | undefined; onClose: () => void }) {
  const add = useAddVehicleDocument(vehicleId);
  const [validUpto, setValidUpto] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const spec = files?.[docKey];
  const accept = (spec?.extensions ?? [".pdf", ".jpg", ".jpeg", ".png", ".webp"]).join(",");

  const pick = (f: File | null) => {
    if (f && spec) {
      const ext = `.${f.name.split(".").pop()?.toLowerCase()}`;
      if (!spec.extensions.includes(ext)) return setErrors((e) => ({ ...e, file: `Only ${spec.extensions.map((x) => x.slice(1).toUpperCase()).join(", ")} files are allowed.` }));
      if (f.size > spec.maxBytes) return setErrors((e) => ({ ...e, file: `File is larger than ${Math.round((spec.maxBytes / 1048576) * 10) / 10} MB.` }));
    }
    setErrors((e) => { const n = { ...e }; delete n.file; return n; });
    setFile(f);
  };

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    ev.stopPropagation(); // the dialog sits inside the vehicle form in the React tree: do not submit that form
    if (add.isPending) return;
    if (!validUpto) return setErrors({ validUpto: "Enter the valid-up-to date." });
    const body = new FormData();
    body.append("docType", docKey);
    body.append("validUpto", validUpto);
    if (file) body.append(docKey, file);
    try {
      await add.mutateAsync(body);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors({ ...err.fields, ...(err.fields[docKey] ? { file: err.fields[docKey] } : {}) });
      else setErrors({ form: err instanceof Error ? err.message : "Could not save. Please try again." });
    }
  }

  return (
    <Modal open onClose={onClose} title={`Add ${label} document`} size="md">
      <form onSubmit={submit} noValidate className="space-y-4 p-5">
        <p className="text-sm text-slate-600">Use this for a renewal or a new certificate. The latest valid-up-to date becomes the current document; the earlier ones stay in the history.</p>
        {errors.form && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700 ring-1 ring-red-200">{errors.form}</p>}
        <FormField label="Valid up to" required error={errors.validUpto}>
          {(a) => <input {...a} name="validUpto" type="date" autoFocus value={validUpto} onChange={(e) => { setValidUpto(e.target.value); setErrors((x) => { const n = { ...x }; delete n.validUpto; return n; }); }} className={inputClass(errors.validUpto)} />}
        </FormField>
        <FileField
          label={`${label} copy (optional)`} accept={accept} file={file} onFile={pick} error={errors.file}
          hint={spec ? `${spec.extensions.map((x) => x.slice(1).toUpperCase()).join(", ")} · up to ${Math.round((spec.maxBytes / 1048576) * 10) / 10} MB` : undefined}
        />
        <div className="flex justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} disabled={add.isPending} className={btnOutline}>Cancel</button>
          <button type="submit" disabled={add.isPending} className={btnPrimary}>{add.isPending ? <Loader2 className="size-4 animate-spin" /> : <FilePlus2 className="size-4" />}{add.isPending ? "Saving…" : "Save document"}</button>
        </div>
      </form>
    </Modal>
  );
}

function HistoryRow({ vehicleId, entry, canRemove, canManage, current = false }: { vehicleId: number; entry: VehicleDocEntry; canRemove: boolean; canManage: boolean; current?: boolean }) {
  const remove = useRemoveVehicleDocument(vehicleId);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
      <span className="text-slate-500">{current ? "Valid up to" : ""}</span>
      <span className="w-28 font-semibold text-slate-800">{formatDate(entry.validUpto)}</span>
      {!current && <ValidityPill status={entry.status} />}
      <span className="text-xs text-slate-500">Added {formatDate(entry.addedOn)}</span>
      <span className="ml-auto flex items-center gap-3">
        <CopyLink vehicleId={vehicleId} entry={entry} />
        {canManage && (confirm ? (
          <span className="flex items-center gap-2 text-xs">
            <span className="text-slate-600">Remove this entry?</span>
            <button type="button" disabled={remove.isPending} onClick={() => remove.mutate(entry.id, { onError: (e) => { setError(e.message); setConfirm(false); } })} className="font-semibold text-red-600 hover:underline">{remove.isPending ? "Removing…" : "Yes"}</button>
            <button type="button" onClick={() => setConfirm(false)} className="font-semibold text-slate-500 hover:underline">No</button>
          </span>
        ) : canRemove ? (
          <button type="button" onClick={() => { setError(null); setConfirm(true); }} aria-label={`Remove entry valid up to ${formatDate(entry.validUpto)}`} className="grid size-7 place-items-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="size-3.5" /></button>
        ) : null)}
      </span>
      {error && <p className="basis-full text-xs text-red-600">{error}</p>}
    </li>
  );
}

/**
 * The documents of one vehicle: the CURRENT one of each type (latest valid-up-to) with its status and copy, an "Add / renew" button, and the
 * history of earlier ones, folded away by default. `canManage` = false gives a read-only list (the view dialog).
 */
export function VehicleDocuments({ vehicleId, files, canManage = true }: { vehicleId: number; files?: VehicleFormOptions["files"]; canManage?: boolean }) {
  const { data, isPending, isError, refetch } = useVehicleDocuments(vehicleId);
  const [adding, setAdding] = useState<DocKey | null>(null);
  const [open, setOpen] = useState<Partial<Record<DocKey, boolean>>>({});

  if (isPending) return <div className="space-y-3" aria-busy>{DOC_ORDER.map((d) => <div key={d.key} className="h-20 animate-pulse rounded-xl bg-slate-100" />)}</div>;
  if (isError || !data) return <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-200">Could not load the documents. <button type="button" onClick={() => refetch()} className="font-semibold underline">Try again</button></p>;

  return (
    <div className="space-y-3">
      {DOC_ORDER.map(({ key, label }) => {
        const entries = data.filter((e) => e.docType === key); // newest first
        const current = entries.find((e) => e.isCurrent);
        const older = entries.filter((e) => !e.isCurrent);
        return (
          <div key={key} className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h3 className="text-sm font-bold text-slate-900">{label}</h3>
              {current && <ValidityPill status={current.status} />}
              <div className="ml-auto flex items-center gap-2">
                {canManage && <button type="button" onClick={() => setAdding(key)} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-brand ring-1 ring-brand/30 hover:bg-brand/10"><FilePlus2 className="size-3.5" />Add / renew</button>}
              </div>
            </div>
            {current ? (
              <ul className="mt-1"><HistoryRow vehicleId={vehicleId} entry={current} canManage={canManage} canRemove={entries.length > 1} current /></ul>
            ) : <p className="mt-2 text-sm italic text-slate-400">No document saved</p>}
            {older.length > 0 && (
              <>
                <button type="button" onClick={() => setOpen((o) => ({ ...o, [key]: !o[key] }))} aria-expanded={Boolean(open[key])} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-brand">
                  <History className="size-3.5" />Earlier documents ({older.length})<ChevronDown className={cn("size-3.5 transition-transform", open[key] && "rotate-180")} />
                </button>
                {open[key] && <ul className="mt-1 divide-y divide-slate-200 border-t border-slate-200">{older.map((e) => <HistoryRow key={e.id} vehicleId={vehicleId} entry={e} canManage={canManage} canRemove={entries.length > 1} />)}</ul>}
              </>
            )}
          </div>
        );
      })}
      {adding && <AddDocumentDialog vehicleId={vehicleId} docKey={adding} label={DOC_ORDER.find((d) => d.key === adding)?.label ?? ""} files={files} onClose={() => setAdding(null)} />}
    </div>
  );
}
