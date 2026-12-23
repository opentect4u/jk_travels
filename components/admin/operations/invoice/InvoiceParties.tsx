"use client";

import { useState } from "react";
import { Building2, Check, MapPin, Pencil, Phone } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline } from "@/components/admin/ui/buttons";
import { type Address, type BillGuest, type InvoiceDraft, type InvoiceType, UNREGISTERED } from "@/lib/admin/salesInvoices";
import { cn } from "@/lib/utils/cn";
import { inputClass } from "@/components/admin/form/controls";

export interface Meta { addressId: number; invoiceDate: string; dueDate: string; periodFrom: string; periodTo: string; poNumber: string }
type Errors = Record<string, string>;

const Fact = ({ label, value }: { label: string; value: string | null | undefined }) => (
  <div className="flex gap-2 text-sm"><dt className="w-16 shrink-0 font-semibold text-slate-700">{label}</dt><dd className="min-w-0 text-slate-800">{value || <span className="italic text-slate-400">Not provided</span>}</dd></div>
);

/** B2C: the guest being billed. Every field can be changed; an empty PAN / GSTIN reads "Un-Registered". */
function GuestCard({ guest, onGuest, errors }: { guest: BillGuest; onGuest: (patch: Partial<BillGuest>) => void; errors: Errors }) {
  const err = (k: string) => errors[`guest.${k}`];
  const field = (k: keyof BillGuest, label: string, opts: { required?: boolean; area?: boolean; reg?: boolean } = {}) => (
    <label className={cn("text-sm", (k === "name" || k === "address") && "sm:col-span-2")}><span className="mb-1 block font-semibold text-slate-700">{label}{opts.required && <span className="text-red-500"> *</span>}</span>
      {opts.area
        ? <textarea name={`guest.${k}`} rows={2} value={guest[k]} onChange={(e) => onGuest({ [k]: e.target.value })} className={inputClass(err(k))} />
        : <input name={`guest.${k}`} value={guest[k]} onChange={(e) => onGuest({ [k]: opts.reg ? e.target.value.toUpperCase() : e.target.value })} onFocus={(e) => { if (opts.reg && guest[k] === UNREGISTERED) e.target.select(); }}
            onBlur={() => { if (opts.reg && !guest[k].trim()) onGuest({ [k]: UNREGISTERED }); }} className={cn(inputClass(err(k)), opts.reg && guest[k] === UNREGISTERED && "italic text-slate-500")} />}
      {err(k) && <span role="alert" className="mt-1 block text-xs font-medium text-red-600">{err(k)}</span>}
    </label>
  );
  return (
    <section className="rounded-2xl bg-slate-100/70 p-5 ring-1 ring-slate-200">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Guest information (B2C)</p>
      <div className="mt-3 grid gap-x-4 gap-y-3 sm:grid-cols-2">
        {field("name", "Guest name", { required: true })}
        {field("address", "Reporting address", { area: true })}
        {field("phone", "Phone")}
        <span className="hidden sm:block" />
        {field("pan", "PAN", { reg: true })}
        {field("gstin", "GSTIN", { reg: true })}
      </div>
    </section>
  );
}

/** Step 3: who is billed (left, from the filters + the chosen address) and the invoice's own details (right). */
export function InvoiceParties({ header, meta, onMeta, errors, maxPo, saved = false, billing, onChangeBillTo, invoiceType = "B2B", guest, onGuest }: {
  /** B2C: the left block is the guest's own details, all editable. */
  invoiceType?: InvoiceType; guest?: BillGuest | null; onGuest?: (patch: Partial<BillGuest>) => void; header: InvoiceDraft["header"]; meta: Meta; onMeta: (patch: Partial<Meta>) => void; errors: Errors; maxPo: number; saved?: boolean;
  /** Editing: the billing company can be changed here (the number then comes from the other company's series). */
  /** Editing: opens the chooser of the bill-to company, division and address. */
  onChangeBillTo?: () => void;
  billing?: { value: string; original: string; options: { value: string; label: string }[]; onChange: (v: string) => void } }) {
  const [picking, setPicking] = useState(false);
  const address: Address | undefined = header.addresses.find((a) => a.id === meta.addressId);
  const plusDays = (n: number) => { const d = new Date(`${meta.invoiceDate}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {invoiceType === "B2C" && guest && onGuest ? <GuestCard guest={guest} onGuest={onGuest} errors={errors} /> : (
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
        {onChangeBillTo && <button type="button" onClick={onChangeBillTo} className="mr-5 mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"><Building2 className="size-3.5" /> Change bill to (company)</button>}
        {header.addresses.length > 0 && (
          <button type="button" onClick={() => setPicking(true)} className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"><Pencil className="size-3.5" /> Change address</button>
        )}
      </section>
      )}

      <section className="rounded-2xl bg-slate-100/70 p-5 ring-1 ring-slate-200">
        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          {billing && (
            <label className="text-sm sm:col-span-2"><span className="mb-1 block font-semibold text-slate-700">Invoice from (company details printed on the invoice)</span>
              <select name="billingFrom" value={billing.value} onChange={(e) => billing.onChange(e.target.value)} className={inputClass(errors.billingFrom)}>
                {billing.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              {billing.value !== billing.original && <span role="status" className="mt-1.5 block rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 ring-1 ring-amber-200">The invoice moves to this company: its letterhead, GST / bank details and a <b>new invoice number</b> of its series are given when you save. The bookings stay as they are, and the old number is not reused.</span>}
              {errors.billingFrom && <span role="alert" className="mt-1 block text-xs font-medium text-red-600">{errors.billingFrom}</span>}
            </label>
          )}
          <div className="flex flex-wrap items-baseline gap-x-2 text-sm sm:col-span-2">
            <span className="font-semibold text-slate-700">Invoice number:</span><span className={cn("font-bold tabular-nums text-slate-900", billing && billing.value !== billing.original && "line-through opacity-50")}>{header.invoiceNo}</span>
            <span className="text-xs text-slate-500">{saved ? "(the number of a saved invoice never changes)" : "(automatic; the final number is given when you save)"}</span>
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

      <Modal open={picking} onClose={() => setPicking(false)} title="Choose the billing address" size="lg">
        <div className="max-h-[65vh] space-y-3 overflow-y-auto p-5">
          <p className="text-sm text-slate-500">These are the addresses saved for this division (Master › Customer › Division › Address).</p>
          <ul className="space-y-2.5" role="radiogroup" aria-label="Billing address">
            {header.addresses.map((a) => {
              const on = a.id === meta.addressId;
              return (
                <li key={a.id}>
                  <button type="button" role="radio" aria-checked={on} onClick={() => { onMeta({ addressId: a.id }); setPicking(false); }} className={cn("flex w-full items-start gap-3.5 rounded-xl px-4 py-3.5 text-left ring-1 transition-colors", on ? "bg-brand/5 ring-2 ring-brand" : "bg-white ring-slate-200 hover:bg-slate-50 hover:ring-slate-300")}>
                    <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ring-1", on ? "bg-brand text-white ring-brand" : "ring-slate-300")}>{on && <Check className="size-3.5" />}</span>
                    <span className="min-w-0 space-y-1 text-sm">
                      <span className="block whitespace-pre-line font-semibold leading-snug text-slate-900">{a.address || "—"}</span>
                      {(a.city || a.state) && <span className="block text-xs text-slate-500">{[a.city, a.state].filter(Boolean).join(", ")}</span>}
                      <span className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-600"><span>GSTIN: <b className="font-mono font-semibold text-slate-800">{a.gstin ?? "—"}</b></span><span>PAN: <b className="font-mono font-semibold text-slate-800">{a.pan ?? "—"}</b></span></span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="flex justify-end border-t border-slate-100 bg-slate-50 px-5 py-3"><button type="button" onClick={() => setPicking(false)} className={btnOutline}>Close</button></div>
      </Modal>
    </div>
  );
}
