"use client";

import { useState } from "react";
import { Loader2, Send, Truck } from "lucide-react";
import { FormField, inputClass } from "@/components/admin/form/controls";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { errorText, fieldErrors } from "@/components/admin/booking/upcoming/shared";
import { useCan } from "@/lib/admin/permissions";
import { useDispatchInvoice, useInvoiceTrack, useTrackUpdate, type DispatchEvent, type DispatchStatus, type InvoiceListRow, type TrackData } from "@/lib/admin/salesInvoices";
import { cn } from "@/lib/utils/cn";

const todayLocal = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`; };
const dmy = (s: string) => s.split("-").reverse().join("-");
const LABEL: Record<DispatchStatus, string> = { NOT_DISPATCHED: "Not dispatched", DISPATCHED: "Dispatched", IN_TRANSIT: "In transit", DELIVERED: "Delivered", RETURNED: "Returned" };
const TONE: Record<DispatchStatus, string> = {
  NOT_DISPATCHED: "bg-slate-100 text-slate-700 ring-slate-200", DISPATCHED: "bg-sky-50 text-sky-800 ring-sky-200", IN_TRANSIT: "bg-amber-50 text-amber-800 ring-amber-200",
  DELIVERED: "bg-emerald-50 text-emerald-800 ring-emerald-200", RETURNED: "bg-red-50 text-red-700 ring-red-200",
};
const Footer = ({ onClose, children }: { onClose: () => void; children?: React.ReactNode }) => (
  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">{children}<button type="button" className={btnOutline} onClick={onClose}>Close</button></div>
);
const Problem = ({ error }: { error: unknown }) => <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{errorText(error)}</p>;
const Loading = () => <div className="h-28 animate-pulse rounded-xl bg-slate-100" aria-label="Loading" />;
export const StatusBadge = ({ s }: { s: DispatchStatus }) => <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ring-1", TONE[s])}>{LABEL[s]}</span>;

// ---- Dispatch ------------------------------------------------------------------------------------------------------------------------------
export function DispatchDialog({ row, onClose }: { row: InvoiceListRow; onClose: () => void }) {
  const q = useInvoiceTrack(row.id);
  return (
    <Modal open onClose={onClose} size="lg" title={`Dispatch invoice – ${row.invoiceNo}`}>
      {q.isPending && <div className="p-5"><Loading /></div>}
      {q.isError && <div className="p-5"><Problem error={q.error} /></div>}
      {q.data && !q.data.next.includes("DISPATCH") && (
        <div className="p-5"><p className="rounded-xl bg-amber-50 p-3.5 text-sm text-amber-900 ring-1 ring-amber-200">This invoice is already <b>{LABEL[q.data.status].toLowerCase()}</b>. Open <b>Track</b> to see or update it.</p></div>
      )}
      {q.data?.next.includes("DISPATCH") && <DispatchForm row={row} d={q.data} onClose={onClose} />}
      {!q.data?.next.includes("DISPATCH") && <Footer onClose={onClose} />}
    </Modal>
  );
}

function DispatchForm({ row, d, onClose }: { row: InvoiceListRow; d: TrackData; onClose: () => void }) {
  const save = useDispatchInvoice();
  const [v, setV] = useState({ date: todayLocal(), mode: "", courier: "", trackingNo: "", person: "", remarks: "" });
  const errors = fieldErrors(save.error);
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const shipped = v.mode === "Courier" || v.mode === "Speed post";
  const submit = (e: React.FormEvent) => { e.preventDefault(); save.mutate({ id: row.id, ...v }, { onSuccess: onClose }); };
  return (
    <form onSubmit={submit} noValidate>
      <div className="grid gap-4 p-5 sm:grid-cols-2">
        <FormField label="Dispatch date" required error={errors.date}>
          {(a) => <input {...a} type="date" value={v.date} min={d.invoiceDate} max={todayLocal()} onChange={(e) => set({ date: e.target.value })} className={inputClass(errors.date)} autoFocus />}
        </FormField>
        <FormField label="Sent by" required error={errors.mode}>
          {(a) => (
            <select {...a} value={v.mode} onChange={(e) => set({ mode: e.target.value })} className={inputClass(errors.mode)}>
              <option value="">Select</option>
              {d.modes.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          )}
        </FormField>
        {shipped && (
          <>
            <FormField label={v.mode === "Courier" ? "Courier name" : "Courier name (optional)"} required={v.mode === "Courier"} error={errors.courier}>
              {(a) => <input {...a} type="text" value={v.courier} maxLength={100} onChange={(e) => set({ courier: e.target.value })} placeholder="e.g. DTDC" className={inputClass(errors.courier)} autoComplete="off" />}
            </FormField>
            <FormField label="Tracking / docket no." required error={errors.trackingNo}>
              {(a) => <input {...a} type="text" value={v.trackingNo} maxLength={60} onChange={(e) => set({ trackingNo: e.target.value })} className={inputClass(errors.trackingNo)} autoComplete="off" />}
            </FormField>
          </>
        )}
        {v.mode === "By hand" && (
          <FormField label="Carried by (optional)" error={errors.person} className="sm:col-span-2">
            {(a) => <input {...a} type="text" value={v.person} maxLength={100} onChange={(e) => set({ person: e.target.value })} className={inputClass(errors.person)} autoComplete="off" />}
          </FormField>
        )}
        <FormField label="Remarks (optional)" error={errors.remarks} className="sm:col-span-2">
          {(a) => <textarea {...a} rows={3} value={v.remarks} maxLength={300} onChange={(e) => set({ remarks: e.target.value })} className={inputClass(errors.remarks)} />}
        </FormField>
        {save.isError && !Object.keys(errors).length && <div className="sm:col-span-2"><Problem error={save.error} /></div>}
      </div>
      <Footer onClose={onClose}>
        <button type="submit" disabled={save.isPending} className={btnPrimary}>{save.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Truck className="size-4" aria-hidden />}Dispatch</button>
      </Footer>
    </form>
  );
}

// ---- Track ---------------------------------------------------------------------------------------------------------------------------------
const detail = (e: DispatchEvent) => [e.mode, e.courier, e.trackingNo && `No. ${e.trackingNo}`, e.person && (e.type === "DELIVERED" ? `received by ${e.person}` : `by ${e.person}`)].filter(Boolean).join(" · ");

export function TrackDialog({ row, onClose }: { row: InvoiceListRow; onClose: () => void }) {
  const can = useCan();
  const q = useInvoiceTrack(row.id);
  return (
    <Modal open onClose={onClose} size="lg" title={`Track invoice – ${row.invoiceNo}`}>
      <div className="space-y-5 p-5">
        {q.isPending && <Loading />}
        {q.isError && <Problem error={q.error} />}
        {q.data && (
          <>
            <div className="flex items-center gap-3"><span className="text-sm font-semibold text-slate-600">Current status</span><StatusBadge s={q.data.status} /></div>
            {q.data.events.length === 0 ? <p className="text-sm text-slate-500">This invoice has not been dispatched yet.</p> : (
              <ol className="space-y-2">
                {[...q.data.events].reverse().map((e) => (
                  <li key={e.id} className="rounded-xl px-4 py-2.5 ring-1 ring-slate-200">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0"><StatusBadge s={e.type} />{detail(e) && <span className="ml-2 text-sm text-slate-700">{detail(e)}</span>}</div>
                      <span className="shrink-0 text-right text-xs text-slate-500">{dmy(e.date)}{e.by ? <><br />{e.by}</> : null}</span>
                    </div>
                    {e.remarks && <p className="mt-1 text-xs text-slate-500">{e.remarks}</p>}
                  </li>
                ))}
              </ol>
            )}
            {can("sales-invoices", "dispatch") && q.data.next.some((n) => n !== "DISPATCH") && <UpdateForm key={q.data.events.length} row={row} d={q.data} />}
            {q.data.next.includes("DISPATCH") && q.data.events.length > 0 && <p className="text-sm text-slate-600">It came back. Use <b>Dispatch</b> to send it again.</p>}
          </>
        )}
      </div>
      <Footer onClose={onClose} />
    </Modal>
  );
}

function UpdateForm({ row, d }: { row: InvoiceListRow; d: TrackData }) {
  const save = useTrackUpdate();
  const choices = d.next.filter((n): n is "IN_TRANSIT" | "DELIVERED" | "RETURNED" => n !== "DISPATCH");
  const [v, setV] = useState<{ status: string; date: string; person: string; remarks: string }>({ status: choices[0] ?? "", date: todayLocal(), person: "", remarks: "" });
  const errors = fieldErrors(save.error);
  const last = d.events[d.events.length - 1]?.date;
  const submit = (e: React.FormEvent) => { e.preventDefault(); save.mutate({ id: row.id, ...v }, { onSuccess: () => undefined }); };
  return (
    <form onSubmit={submit} noValidate className="grid gap-3 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200 sm:grid-cols-2">
      <p className="text-sm font-bold text-slate-900 sm:col-span-2">Update the status</p>
      <FormField label="New status" required error={errors.status}>
        {(a) => (
          <select {...a} value={v.status} onChange={(e) => setV({ ...v, status: e.target.value })} className={inputClass(errors.status)}>
            {choices.map((c) => <option key={c} value={c}>{LABEL[c]}</option>)}
          </select>
        )}
      </FormField>
      <FormField label="Date" required error={errors.date}>
        {(a) => <input {...a} type="date" value={v.date} min={last} max={todayLocal()} onChange={(e) => setV({ ...v, date: e.target.value })} className={inputClass(errors.date)} />}
      </FormField>
      {v.status === "DELIVERED" && (
        <FormField label="Received by" required error={errors.person} className="sm:col-span-2">
          {(a) => <input {...a} type="text" value={v.person} maxLength={100} onChange={(e) => setV({ ...v, person: e.target.value })} className={inputClass(errors.person)} autoComplete="off" />}
        </FormField>
      )}
      <FormField label="Remarks (optional)" error={errors.remarks} className="sm:col-span-2">
        {(a) => <input {...a} type="text" value={v.remarks} maxLength={300} onChange={(e) => setV({ ...v, remarks: e.target.value })} className={inputClass(errors.remarks)} />}
      </FormField>
      {save.isError && !Object.keys(errors).length && <div className="sm:col-span-2"><Problem error={save.error} /></div>}
      <div className="flex justify-end sm:col-span-2"><button type="submit" disabled={save.isPending || !v.status} className={btnPrimary}>{save.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}Save update</button></div>
    </form>
  );
}
