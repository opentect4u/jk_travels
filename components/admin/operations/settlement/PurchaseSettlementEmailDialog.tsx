"use client";

import { useState } from "react";
import { Loader2, Mail, Paperclip, TriangleAlert } from "lucide-react";
import { FormField, inputClass } from "@/components/admin/form/controls";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { errorText, fieldErrors } from "@/components/admin/booking/upcoming/shared";
import { type SettlementEmailDefaults, type SettlementRow, useSettlementEmailDefaults, useSendSettlementEmail } from "@/lib/admin/purchaseSettlements";

const Footer = ({ onClose, children }: { onClose: () => void; children?: React.ReactNode }) => (
  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">{children}<button type="button" className={btnOutline} onClick={onClose}>Close</button></div>
);

/** "Email" of a settlement statement: recipients, subject and message; the statement PDF is attached. Sending is simulated until an email service is connected. */
export function PurchaseSettlementEmailDialog({ row, onClose }: { row: SettlementRow; onClose: () => void }) {
  const q = useSettlementEmailDefaults(row.id);
  return (
    <Modal open onClose={onClose} size="lg" title={`Email settlement statement – ${row.settlementNo}`}>
      {q.isPending && <div className="p-5"><div className="h-28 animate-pulse rounded-xl bg-slate-100" aria-label="Loading" /></div>}
      {q.isError && <><div className="p-5"><p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{errorText(q.error)}</p></div><Footer onClose={onClose} /></>}
      {q.data && <Body row={row} d={q.data} onClose={onClose} />}
    </Modal>
  );
}

function Body({ row, d, onClose }: { row: SettlementRow; d: SettlementEmailDefaults; onClose: () => void }) {
  const save = useSendSettlementEmail();
  const [to, setTo] = useState(d.to.join(", "));
  const [subject, setSubject] = useState(d.subject);
  const [message, setMessage] = useState(d.message);
  const [result, setResult] = useState<{ sent: number; simulated: boolean } | null>(null);
  const errors = fieldErrors(save.error);
  if (result) {
    return (
      <>
        <div className="space-y-3 p-5">
          <p className="rounded-xl bg-emerald-50 p-3.5 text-sm font-semibold text-emerald-800 ring-1 ring-emerald-200">Statement {row.settlementNo} was prepared for {result.sent} address(es) and recorded in the activity.</p>
          {result.simulated && <p className="flex items-start gap-3 rounded-xl bg-amber-50 p-3.5 text-sm text-amber-900 ring-1 ring-amber-200"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /><span>No email service is connected to the system yet, so <b>nothing was actually sent</b>. Until it is connected, download the PDF and send it yourself.</span></p>}
        </div>
        <Footer onClose={onClose} />
      </>
    );
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate({ id: row.id, to: to.split(/[,;\s]+/).filter(Boolean), subject, message }, { onSuccess: setResult }); }} noValidate>
      <div className="space-y-4 p-5">
        <FormField label="To" required error={errors.to} hint={errors.to ? undefined : `Up to ${d.limits.maxRecipients} addresses, separated by commas.`}>
          {(a) => <input {...a} type="text" value={to} onChange={(e) => setTo(e.target.value)} placeholder="accounts@supplier.com" className={inputClass(errors.to)} autoFocus />}
        </FormField>
        <FormField label="Subject" required error={errors.subject}>{(a) => <input {...a} type="text" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={d.limits.maxSubject} className={inputClass(errors.subject)} />}</FormField>
        <FormField label="Message" error={errors.message} hint={`${message.length}/${d.limits.maxMessage}`}>{(a) => <textarea {...a} rows={6} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={d.limits.maxMessage} className={inputClass(errors.message)} />}</FormField>
        <p className="flex items-center gap-2 text-xs text-slate-500"><Paperclip className="size-3.5" aria-hidden /> {row.settlementNo}.pdf is attached automatically.</p>
        {save.isError && !Object.keys(errors).length && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{errorText(save.error)}</p>}
      </div>
      <Footer onClose={onClose}><button type="submit" disabled={save.isPending} className={btnPrimary}>{save.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Mail className="size-4" aria-hidden />}Send email</button></Footer>
    </form>
  );
}
