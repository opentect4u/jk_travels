"use client";

import { useRef, useState } from "react";
import { ExternalLink, Loader2, Mail, Paperclip, Trash2, TriangleAlert, Upload } from "lucide-react";
import { FormField, inputClass } from "@/components/admin/form/controls";
import { Modal } from "@/components/admin/ui/Modal";
import { btnDanger, btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { errorText, fieldErrors } from "@/components/admin/booking/upcoming/shared";
import {
  openInvoiceAttachment, useAddAttachment, useEmailDefaults, useInvoiceActivity, useInvoiceAttachments, useRemoveAttachment, useSendInvoiceEmail,
  type EmailDefaults, type InvoiceListRow,
} from "@/lib/admin/salesInvoices";
import { useCan } from "@/lib/admin/permissions";

const stamp = (at: string) => `${at.slice(8, 10)}-${at.slice(5, 7)}-${at.slice(0, 4)} ${at.slice(11)}`;
const Footer = ({ onClose, children }: { onClose: () => void; children?: React.ReactNode }) => (
  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">{children}<button type="button" className={btnOutline} onClick={onClose}>Close</button></div>
);
const Loading = () => <div className="h-28 animate-pulse rounded-xl bg-slate-100" aria-label="Loading" />;
const Problem = ({ error }: { error: unknown }) => <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{errorText(error)}</p>;

// ---- View Activity ------------------------------------------------------------------------------------------------------------------------
export function ActivityDialog({ row, onClose }: { row: InvoiceListRow; onClose: () => void }) {
  const q = useInvoiceActivity(row.id);
  return (
    <Modal open onClose={onClose} size="md" title={`Activity – ${row.invoiceNo}`}>
      <div className="p-5">
        {q.isPending && <Loading />}
        {q.isError && <Problem error={q.error} />}
        {q.data && (q.data.rows.length === 0 ? <p className="text-sm text-slate-500">Nothing recorded yet.</p> : (
          <ol className="space-y-2">
            {q.data.rows.map((a, i) => (
              <li key={i} className="flex items-start justify-between gap-3 rounded-xl px-4 py-2.5 ring-1 ring-slate-200">
                <span className="text-sm font-semibold text-slate-900">{a.activity}</span>
                <span className="shrink-0 text-right text-xs text-slate-500">{stamp(a.at)}{a.by ? <><br />{a.by}</> : null}</span>
              </li>
            ))}
          </ol>
        ))}
      </div>
      <Footer onClose={onClose} />
    </Modal>
  );
}

// ---- Email --------------------------------------------------------------------------------------------------------------------------------
export function EmailDialog({ row, onClose }: { row: InvoiceListRow; onClose: () => void }) {
  const q = useEmailDefaults(row.id);
  return (
    <Modal open onClose={onClose} size="lg" title={`Email invoice – ${row.invoiceNo}`}>
      {q.isPending && <div className="p-5"><Loading /></div>}
      {q.isError && <div className="p-5"><Problem error={q.error} /></div>}
      {q.data && <EmailBody row={row} d={q.data} onClose={onClose} />}
      {q.isError && <Footer onClose={onClose} />}
    </Modal>
  );
}

function EmailBody({ row, d, onClose }: { row: InvoiceListRow; d: EmailDefaults; onClose: () => void }) {
  const save = useSendInvoiceEmail();
  const [to, setTo] = useState(d.to.join(", "));
  const [subject, setSubject] = useState(d.subject);
  const [message, setMessage] = useState(d.message);
  const [result, setResult] = useState<{ sent: number; simulated: boolean } | null>(null);
  const errors = fieldErrors(save.error);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    save.mutate({ id: row.id, to: to.split(/[,;\s]+/).filter(Boolean), subject, message }, { onSuccess: setResult });
  };
  if (result) {
    return (
      <>
        <div className="space-y-3 p-5">
          <p className="rounded-xl bg-emerald-50 p-3.5 text-sm font-semibold text-emerald-800 ring-1 ring-emerald-200">Invoice {row.invoiceNo} was prepared for {result.sent} address(es) and recorded in the activity.</p>
          {result.simulated && <p className="flex items-start gap-3 rounded-xl bg-amber-50 p-3.5 text-sm text-amber-900 ring-1 ring-amber-200"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /><span>No email service is connected to the system yet, so <b>nothing was actually sent</b>. Until it is connected, download the PDF and send it yourself.</span></p>}
        </div>
        <Footer onClose={onClose} />
      </>
    );
  }
  return (
    <form onSubmit={submit} noValidate>
      <div className="space-y-4 p-5">
        <FormField label="To" required error={errors.to} hint={errors.to ? undefined : `Up to ${d.limits.maxRecipients} addresses, separated by commas.`}>
          {(a) => <input {...a} type="text" value={to} onChange={(e) => setTo(e.target.value)} placeholder="accounts@customer.com, other@customer.com" className={inputClass(errors.to)} autoFocus />}
        </FormField>
        <FormField label="Subject" required error={errors.subject}>
          {(a) => <input {...a} type="text" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={d.limits.maxSubject} className={inputClass(errors.subject)} />}
        </FormField>
        <FormField label="Message" error={errors.message} hint={`${message.length}/${d.limits.maxMessage}`}>
          {(a) => <textarea {...a} rows={6} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={d.limits.maxMessage} className={inputClass(errors.message)} />}
        </FormField>
        <p className="flex items-center gap-2 text-xs text-slate-500"><Paperclip className="size-3.5" aria-hidden /> {row.invoiceNo}.pdf is attached automatically.</p>
        {save.isError && !Object.keys(errors).length && <Problem error={save.error} />}
      </div>
      <Footer onClose={onClose}>
        <button type="submit" disabled={save.isPending} className={btnPrimary}>{save.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Mail className="size-4" aria-hidden />}Send email</button>
      </Footer>
    </form>
  );
}

// ---- Attachment ---------------------------------------------------------------------------------------------------------------------------
export function AttachmentDialog({ row, onClose }: { row: InvoiceListRow; onClose: () => void }) {
  const can = useCan();
  const q = useInvoiceAttachments(row.id);
  const add = useAddAttachment();
  const remove = useRemoveAttachment();
  const input = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [asking, setAsking] = useState<number | null>(null);
  const errors = fieldErrors(add.error);
  const allowed = can("sales-invoices", "attach") && q.data?.status === "1";
  const upload = (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    add.mutate({ id: row.id, title: title.trim(), file }, { onSuccess: () => { setFile(null); setTitle(""); } });
  };
  return (
    <Modal open onClose={onClose} size="lg" title={`Attachments – ${row.invoiceNo}`}>
      <div className="space-y-5 p-5">
        {q.isPending && <Loading />}
        {q.isError && <Problem error={q.error} />}
        {q.data && (q.data.rows.length === 0 ? <p className="text-sm text-slate-500">No file is attached to this invoice.</p> : (
          <ul className="space-y-2">
            {q.data.rows.map((a) => (
              <li key={a.id} className="flex items-center gap-3 rounded-xl px-4 py-2.5 ring-1 ring-slate-200">
                <Paperclip className="size-4 shrink-0 text-slate-400" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">{a.title || a.fileName}</p>
                  <p className="truncate text-xs text-slate-500">{a.title ? `${a.fileName} · ` : ""}{stamp(a.at)}{a.by ? ` · ${a.by}` : ""}</p>
                </div>
                <button type="button" onClick={() => { setOpenError(null); openInvoiceAttachment(row.id, a.id).catch((e: Error) => setOpenError(e.message)); }} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand hover:bg-brand/10"><ExternalLink className="size-3.5" aria-hidden /> Open</button>
                {allowed && (asking === a.id ? (
                  <span className="flex items-center gap-1.5">
                    <button type="button" disabled={remove.isPending} onClick={() => remove.mutate({ id: row.id, attachmentId: a.id }, { onSettled: () => setAsking(null) })} className={`${btnDanger} h-8 px-3 text-xs`}>Remove</button>
                    <button type="button" onClick={() => setAsking(null)} className={`${btnOutline} h-8 px-3 text-xs`}>Keep</button>
                  </span>
                ) : <button type="button" onClick={() => setAsking(a.id)} aria-label={`Remove ${a.title || a.fileName}`} className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button>)}
              </li>
            ))}
          </ul>
        ))}
        {openError && <p role="alert" className="text-sm font-medium text-red-600">{openError}</p>}
        {remove.isError && <Problem error={remove.error} />}

        {allowed && (
          <form onSubmit={upload} noValidate className="space-y-3 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
            <p className="text-sm font-bold text-slate-900">Add a file</p>
            <FormField label="Title (optional)">{(a) => <input {...a} type="text" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Customer P.O." className={inputClass()} />}</FormField>
            <FormField label="File" error={errors.file} hint={errors.file ? undefined : "PDF or image, up to 2 MB."}>
              {({ id, ...aria }) => (
                <div className="flex items-center gap-3">
                  <input ref={input} id={id} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="sr-only" onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = ""; }} {...aria} />
                  <button type="button" onClick={() => input.current?.click()} className={btnOutline}><Paperclip className="size-4" aria-hidden /> Choose file</button>
                  <span className="min-w-0 truncate text-sm text-slate-600">{file ? file.name : "No file chosen"}</span>
                </div>
              )}
            </FormField>
            {add.isError && !errors.file && <Problem error={add.error} />}
            <div className="flex justify-end"><button type="submit" disabled={!file || add.isPending} className={btnPrimary}>{add.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Upload className="size-4" aria-hidden />}Upload</button></div>
          </form>
        )}
      </div>
      <Footer onClose={onClose} />
    </Modal>
  );
}
