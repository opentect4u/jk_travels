"use client";

import { MapPin, Phone } from "lucide-react";
import { FileField, FormField, inputClass } from "@/components/admin/form/controls";
import type { PurchaseDraft } from "@/lib/admin/purchaseInvoices";

export interface PurchaseMeta { invoiceDate: string; supplierInvoiceNo: string; supplierInvoiceDate: string; file: File | null }

const Fact = ({ label, value }: { label: string; value: string | null | undefined }) => (
  <div className="flex gap-2 text-sm"><dt className="w-16 shrink-0 font-semibold text-slate-700">{label}</dt><dd className="min-w-0 text-slate-800">{value || <span className="italic text-slate-400">Not provided</span>}</dd></div>
);

/** Step 3: who bills (left: the supplier and its address for the city) and the invoice's own details (right: number, date, the supplier's bill). */
export function PurchaseParties({ header, meta, onMeta, errors, today, maxBillNo }: { header: PurchaseDraft["header"]; meta: PurchaseMeta; onMeta: (patch: Partial<PurchaseMeta>) => void; errors: Record<string, string>; today: string; maxBillNo: number }) {
  const a = header.address;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-2xl bg-slate-100/70 p-5 ring-1 ring-slate-200">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bill from (supplier)</p>
        <h3 className="mt-1 text-lg font-bold text-slate-900">{header.supplier.name}</h3>
        {header.supplier.owner && <p className="text-sm font-medium text-slate-600">{header.supplier.owner}</p>}
        <div className="mt-3 flex items-start gap-2 text-sm text-slate-800">
          <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" />
          <span className="whitespace-pre-line">{a.address}{a.state ? `\n${a.city ? `${a.city}, ` : ""}${a.state}` : ""}</span>
        </div>
        <dl className="mt-3 space-y-1">
          <div className="flex items-center gap-2 text-sm"><Phone className="size-4 text-slate-400" /><span>{header.supplier.phone || <span className="italic text-slate-400">No phone</span>}</span></div>
          <Fact label="PAN" value={a.pan} /><Fact label="GSTIN" value={a.gstin} />
          <Fact label="GST" value={a.gstApplicable ? `${a.gstPer}%` : "Not applicable"} /><Fact label="TDS" value={a.tdsApplicable ? `${a.tdsPer}%` : "Not applicable"} />
        </dl>
        <p className="mt-3 text-xs text-slate-500">The GST and TDS rows below come from this address; change or delete them if this bill differs.</p>
      </section>

      <section className="rounded-2xl bg-slate-100/70 p-5 ring-1 ring-slate-200">
        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          <div className="flex flex-wrap items-baseline gap-x-2 text-sm sm:col-span-2">
            <span className="font-semibold text-slate-700">Invoice number:</span><span className="font-bold tabular-nums text-slate-900">{header.invoiceNo}</span>
            <span className="text-xs text-slate-500">(automatic; the final number is given when you save)</span>
          </div>
          <FormField label="Invoice date" required error={errors.invoiceDate}>
            {(f) => <input {...f} type="date" name="invoiceDate" value={meta.invoiceDate} max={today} onChange={(e) => onMeta({ invoiceDate: e.target.value })} className={inputClass(errors.invoiceDate)} />}
          </FormField>
          <FormField label="Supplier invoice date" error={errors.supplierInvoiceDate}>
            {(f) => <input {...f} type="date" name="supplierInvoiceDate" value={meta.supplierInvoiceDate} max={today} onChange={(e) => onMeta({ supplierInvoiceDate: e.target.value })} className={inputClass(errors.supplierInvoiceDate)} />}
          </FormField>
          <div className="sm:col-span-2">
            <FormField label="Supplier invoice no." error={errors.supplierInvoiceNo}>
              {(f) => <input {...f} name="supplierInvoiceNo" value={meta.supplierInvoiceNo} maxLength={maxBillNo} onChange={(e) => onMeta({ supplierInvoiceNo: e.target.value })} autoComplete="off" placeholder="The number on the supplier's own bill (optional)" className={inputClass(errors.supplierInvoiceNo)} />}
            </FormField>
          </div>
          <div className="sm:col-span-2">
            <FileField label="Supplier invoice copy" accept=".pdf,.jpg,.jpeg,.png,.webp" file={meta.file} onFile={(file) => onMeta({ file })} onViewExisting={null} removed={false} onRemoveExisting={() => {}} error={errors.attachment || undefined} hint="PDF or image, up to 1 MB." />
          </div>
        </div>
      </section>
    </div>
  );
}
