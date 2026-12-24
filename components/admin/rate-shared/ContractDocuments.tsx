"use client";

import { useRef, useState } from "react";
import { CircleAlert, FileImage, FileText, Loader2, Paperclip, Trash2, Upload } from "lucide-react";
import { Can } from "@/components/admin/auth/Can";
import { useContractDocuments, useRemoveContractDocument, useUploadContractDocument, openContractDocument, type RateApi } from "@/lib/admin/contractFiles";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/format";

/**
 * The documents (PDF / image) saved under ONE contract. The parent gives it `key={contractId}`, so choosing another contract date shows
 * that contract's files. Files are uploaded straight away, one request per file; the list is what the backend holds.
 */
export function ContractDocuments({ api, agreementId }: { api: RateApi; agreementId: number }) {
  const page = api; // the API prefix is also the permission page of the screen
  const docs = useContractDocuments(api, agreementId);
  const upload = useUploadContractDocument(api, agreementId);
  const remove = useRemoveContractDocument(api, agreementId);
  const input = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<number | null>(null);

  const data = docs.data;
  const full = data ? data.documents.length >= data.max : false;
  const sizeMb = data ? Math.round((data.maxBytes / 1048576) * 10) / 10 : 5;

  async function onPick(files: FileList | null) {
    if (!files?.length || !data) return;
    setErrors([]);
    setBusy(true);
    const problems: string[] = [];
    let room = data.max - data.documents.length;
    for (const file of Array.from(files)) {
      const ext = `.${file.name.split(".").pop()?.toLowerCase()}`;
      if (!data.extensions.includes(ext)) { problems.push(`${file.name}: only ${data.extensions.map((x) => x.slice(1).toUpperCase()).join(", ")} files are allowed.`); continue; }
      if (file.size > data.maxBytes) { problems.push(`${file.name}: larger than ${sizeMb} MB.`); continue; }
      if (room <= 0) { problems.push(`${file.name}: a contract can hold up to ${data.max} documents.`); continue; }
      try { await upload.mutateAsync(file); room -= 1; }
      catch (err) { problems.push(`${file.name}: ${err instanceof ApiError ? (err.fields.document ?? err.message) : "could not be uploaded."}`); }
    }
    setBusy(false);
    setErrors(problems);
    if (input.current) input.current.value = ""; // the same file can be chosen again
  }

  async function open(id: number) {
    setErrors([]);
    try { await openContractDocument(api, agreementId, id); } catch (err) { setErrors([err instanceof Error ? err.message : "The file could not be opened."]); }
  }
  async function onRemove(id: number) {
    setErrors([]);
    try { await remove.mutateAsync(id); } catch (err) { setErrors([err instanceof Error ? err.message : "Could not remove the document."]); }
    setConfirming(null);
  }

  return (
    <section className="mb-5 h-full rounded-2xl bg-white ring-1 ring-slate-200" aria-labelledby="contract-docs">
      <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand" aria-hidden><Paperclip className="size-[18px]" /></span>
          <div>
            <h2 id="contract-docs" className="text-base font-bold text-slate-900">Contract documents</h2>
            <p className="text-xs text-slate-500">PDF or image{data ? ` · up to ${sizeMb} MB each · up to ${data.max} files` : ""}. These belong to the contract dates selected above.</p>
          </div>
      </header>

      <div className="p-4 sm:p-5">
        <div className="mb-3 flex">
          <Can page={page} op="add">
            <input ref={input} type="file" multiple hidden accept={(data?.extensions ?? [".pdf", ".jpg", ".jpeg", ".png", ".webp"]).join(",")} onChange={(e) => void onPick(e.target.files)} aria-label="Choose documents to upload" />
            <button type="button" onClick={() => input.current?.click()} disabled={!data || busy || full} className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-brand ring-1 ring-brand/30 hover:bg-brand/10 disabled:cursor-not-allowed disabled:opacity-50">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}{busy ? "Uploading…" : "Upload documents"}
            </button>
          </Can>
        </div>
        {errors.length > 0 && (
          <div role="alert" className="mb-4 space-y-1 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">
            {errors.map((e, i) => <p key={i} className="flex items-start gap-2"><CircleAlert className="mt-0.5 size-4 shrink-0" />{e}</p>)}
          </div>
        )}
        {docs.isError ? <p role="alert" className="text-sm font-medium text-red-600">Could not load the documents. Reload the page to try again.</p>
          : !data ? <div className="h-14 animate-pulse rounded-xl bg-slate-100" aria-busy aria-label="Loading documents" />
          : data.documents.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-4 text-center text-sm text-slate-500">No documents uploaded for this contract yet.</p>
          : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {data.documents.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-3 px-3.5 py-3">
                  <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", d.isPdf ? "bg-red-50 text-red-600" : "bg-sky-50 text-sky-600")} aria-hidden>{d.isPdf ? <FileText className="size-5" /> : <FileImage className="size-5" />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-800" title={d.name}>{d.name}</p>
                    <p className="text-xs text-slate-500">{d.isPdf ? "PDF" : "Image"} · added {formatDate(d.addedOn)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => void open(d.id)} className="inline-flex h-8 items-center rounded-lg px-3 text-xs font-semibold text-brand ring-1 ring-brand/30 hover:bg-brand/10">View</button>
                    <Can page={page} op="edit">
                      {confirming === d.id ? (
                        <>
                          <button type="button" onClick={() => void onRemove(d.id)} disabled={remove.isPending} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60">{remove.isPending && <Loader2 className="size-3.5 animate-spin" />}Remove</button>
                          <button type="button" onClick={() => setConfirming(null)} className="inline-flex h-8 items-center rounded-lg px-3 text-xs font-semibold text-slate-600 ring-1 ring-slate-300 hover:bg-slate-50">Keep</button>
                        </>
                      ) : (
                        <button type="button" onClick={() => setConfirming(d.id)} className="inline-flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600" title="Remove this document" aria-label={`Remove ${d.name}`}><Trash2 className="size-4" /></button>
                      )}
                    </Can>
                  </div>
                </li>
              ))}
            </ul>
          )}
      </div>
    </section>
  );
}
