"use client";

import { useState } from "react";
import { Check, MapPin, Pencil, Phone } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import type { Address, InvoiceDraft } from "@/lib/admin/salesInvoices";
import { cn } from "@/lib/utils/cn";
import { inputClass } from "@/components/admin/form/controls";

export interface Meta { addressId: number; invoiceDate: string; dueDate: string; periodFrom: string; periodTo: string; poNumber: string }
type Errors = Record<string, string>;

const Fact = ({ label, value }: { label: string; value: string | null | undefined }) => (
  <div className="flex gap-2 text-sm"><dt className="w-16 shrink-0 font-semibold text-slate-700">{label}</dt><dd className="min-w-0 text-slate-800">{value || <span className="italic text-slate-400">Not provided</span>}</dd></div>
);

/** Step 3: who is billed (left, from the filters + the chosen address) and the invoice's own details (right). */
export function InvoiceParties({ header, meta, onMeta, errors, maxPo }: { header: InvoiceDraft["header"]; meta: Meta; onMeta: (patch: Partial<Meta>) => void; errors: Errors; maxPo: number }) {
  const [picking, setPicking] = useState(false);
  const address: Address | undefined = header.addresses.find((a) => a.id === meta.addressId);
  const plusDays = (n: number) => { const d = new Date(`${meta.invoiceDate}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-2xl bg-slate-100/70 p-5 ring-1 ring-slate-200">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bill to</p>
        <h3 className="mt-1 text-lg font-bold text-slate-900">{header.customer.name}</h3>
        <p className="text-sm font-medium text-slate-600">{header.customer.division}</p>
        <div className="mt-3 flex items-start gap-2 text-sm text-slate-800">
          <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" />
          {address ? <span className="whitespace-pre-line">{address.address}{address.state ? `\n${address.city ? `${address.city}, ` : ""}${address.state}` : ""}</span> : <span className="italic text-slate-400">This division has no saved address.</span>}
        </div>
        {errors.addressId && <p role="alert" className="mt-1 text-xs font-medium text-red-600">{errors.addressId}</p>}
        <dl className="mt-3 space-y-1">
          <div className="flex items-center gap-2 text-sm"><Phone className="size-4 text-slate-400" /><span>{header.customer.phone || <span className="italic text-slate-400">No phone</span>}</span></div>
          <Fact label="PAN" value={address?.pan} />
          <Fact label="GSTIN" value={address?.gstin} />
        </dl>
        {header.addresses.length > 0 && (
          <button type="button" onClick={() => setPicking(true)} className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"><Pencil className="size-3.5" /> Change address</button>
        )}
      </section>

      <section className="rounded-2xl bg-slate-100/70 p-5 ring-1 ring-slate-200">
        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          <div className="flex flex-wrap items-baseline gap-x-2 text-sm sm:col-span-2">
            <span className="font-semibold text-slate-700">Invoice number:</span><span className="font-bold tabular-nums text-slate-900">{header.invoiceNo}</span>
            <span className="text-xs text-slate-500">(automatic; the final number is given when you save)</span>
          </div>
          <label className="text-sm"><span className="mb-1 block font-semibold text-slate-700">Invoice date <span className="text-red-500">*</span></span>
            <input type="date" name="invoiceDate" value={meta.invoiceDate} onChange={(e) => onMeta({ invoiceDate: e.target.value })} className={inputClass(errors.invoiceDate)} />
            {errors.invoiceDate && <span role="alert" className="mt-1 block text-xs font-medium text-red-600">{errors.invoiceDate}</span>}
          </label>
          <label className="text-sm"><span className="mb-1 block font-semibold text-slate-700">Due date</span>
            <input type="date" name="dueDate" value={meta.dueDate} min={meta.invoiceDate} onChange={(e) => onMeta({ dueDate: e.target.value })} className={inputClass(errors.dueDate)} />
            <span className="mt-1 flex gap-1.5">{[15, 30, 45].map((n) => <button key={n} type="button" onClick={() => onMeta({ dueDate: plusDays(n) })} className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 hover:text-brand">+{n} days</button>)}</span>
            {errors.dueDate && <span role="alert" className="mt-1 block text-xs font-medium text-red-600">{errors.dueDate}</span>}
          </label>
          <div className="sm:col-span-2">
            <span className="mb-1 block text-sm font-semibold text-slate-700">Invoice period</span>
            <div className="grid grid-cols-2 gap-3">
              <input type="date" aria-label="Period from" name="periodFrom" value={meta.periodFrom} onChange={(e) => onMeta({ periodFrom: e.target.value })} className={inputClass(errors.period)} />
              <input type="date" aria-label="Period to" name="periodTo" value={meta.periodTo} min={meta.periodFrom} onChange={(e) => onMeta({ periodTo: e.target.value })} className={inputClass(errors.period)} />
            </div>
            {errors.period && <span role="alert" className="mt-1 block text-xs font-medium text-red-600">{errors.period}</span>}
          </div>
          <label className="text-sm sm:col-span-2"><span className="mb-1 block font-semibold text-slate-700">P.O. number</span>
            <input name="poNumber" value={meta.poNumber} maxLength={maxPo} onChange={(e) => onMeta({ poNumber: e.target.value })} placeholder="Customer's purchase order number (optional)" className={inputClass(errors.poNumber)} />
            {errors.poNumber && <span role="alert" className="mt-1 block text-xs font-medium text-red-600">{errors.poNumber}</span>}
          </label>
        </div>
      </section>

      <Modal open={picking} onClose={() => setPicking(false)} title="Choose the billing address" size="lg" actions={<button type="button" onClick={() => setPicking(false)} className={btnOutline}>Close</button>}>
        <p className="mb-3 text-sm text-slate-500">These are the addresses saved for this division (Master › Customer › Division › Address).</p>
        <ul className="space-y-2">
          {header.addresses.map((a) => {
            const on = a.id === meta.addressId;
            return (
              <li key={a.id}>
                <button type="button" onClick={() => { onMeta({ addressId: a.id }); setPicking(false); }} className={cn("flex w-full items-start gap-3 rounded-xl p-4 text-left ring-1 transition-colors", on ? "bg-brand/5 ring-brand" : "bg-white ring-slate-200 hover:bg-slate-50")}>
                  <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ring-1", on ? "bg-brand text-white ring-brand" : "ring-slate-300")}>{on && <Check className="size-3.5" />}</span>
                  <span className="min-w-0 text-sm">
                    <span className="block whitespace-pre-line font-medium text-slate-900">{a.address || "—"}</span>
                    <span className="mt-0.5 block text-xs text-slate-500">{[a.city, a.state].filter(Boolean).join(", ")}</span>
                    <span className="mt-1 block text-xs text-slate-600">GSTIN: {a.gstin ?? "—"} · PAN: {a.pan ?? "—"}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mt-4 flex justify-end"><button type="button" onClick={() => setPicking(false)} className={btnPrimary}>Done</button></div>
      </Modal>
    </div>
  );
}
