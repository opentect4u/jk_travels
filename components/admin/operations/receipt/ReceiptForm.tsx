"use client";

import { useMemo, useState } from "react";
import { Loader2, Paperclip, Save, Users, Wallet } from "lucide-react";
import { FileField, FormField, SearchableSelect, inputClass } from "@/components/admin/form/controls";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { ApiError } from "@/lib/api/client";
import { type ReceiptFields, type ReceiptOptions, type ReceiptRow, openReceiptFile, useSaveReceipt } from "@/lib/admin/salesReceipts";

const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");

const blankFields = (o: ReceiptOptions): ReceiptFields => ({ billingFrom: "", customerId: "", receiptDate: o.today, paymentTypeId: "", paymentModeId: "", amount: "", chqTxnNo: "", chqTxnDate: "", bankId: "", remarks: "" });
const fieldsOf = (r: ReceiptRow): ReceiptFields => ({ billingFrom: r.billingFrom, customerId: String(r.customerId), receiptDate: r.receiptDate, paymentTypeId: String(r.paymentTypeId), paymentModeId: String(r.paymentModeId), amount: String(r.amount), chqTxnNo: r.chqTxnNo, chqTxnDate: r.chqTxnDate ?? "", bankId: r.bankId ? String(r.bankId) : "", remarks: r.remarks });

const Card = ({ icon, title, hint, children }: { icon: React.ReactNode; title: string; hint?: string; children: React.ReactNode }) => (
  <section className="rounded-2xl bg-white ring-1 ring-slate-200">
    <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">{icon}</span>
      <div><h2 className="text-base font-bold text-slate-900">{title}</h2>{hint && <p className="text-xs text-slate-500">{hint}</p>}</div>
    </header>
    <div className="grid gap-x-5 gap-y-4 p-5 sm:grid-cols-2">{children}</div>
  </section>
);
const Line = ({ label, value }: { label: string; value?: string | null }) => (
  <div className="flex items-start justify-between gap-4 py-2 text-sm"><dt className="shrink-0 text-slate-500">{label}</dt><dd className="min-w-0 break-words text-right font-semibold text-slate-900">{value || <span className="font-normal text-slate-400">—</span>}</dd></div>
);

/** The receipt form: used by "Add sales receipt" (a page) and by "Edit" (a dialog). `receipt` = the receipt being edited (its company and customer stay fixed). */
export function ReceiptForm({ options, receipt, onSaved, onCancel, page = false }: { options: ReceiptOptions; receipt?: ReceiptRow; onSaved: (r: { id: number; receiptNo: string }) => void; onCancel: () => void;
  /** The Add page: three section cards and a summary / Save panel beside them. Without it (the Edit dialog) the fields are one compact grid. */
  page?: boolean }) {
  const [v, setV] = useState<ReceiptFields>(() => (receipt ? fieldsOf(receipt) : blankFields(options)));
  const [file, setFile] = useState<File | null>(null);
  const [removeFile, setRemoveFile] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const save = useSaveReceipt();
  const set = (p: Partial<ReceiptFields>) => { setV((x) => ({ ...x, ...p })); setErrors((e) => { const n = { ...e }; for (const k of Object.keys(p)) delete n[k]; return n; }); };

  const customer = options.customers.find((c) => String(c.id) === v.customerId);
  const banks = useMemo(() => options.banks.filter((b) => b.branchId === (customer?.branchId ?? receipt?.branchId)), [options.banks, customer, receipt]);
  const cash = Number(v.paymentModeId) === options.cashModeId;
  const hasMode = Boolean(v.paymentModeId);

  const submit = () => {
    setBanner(null);
    save.mutate({ id: receipt?.id, fields: v, file, removeAttachment: removeFile }, {
      onSuccess: onSaved,
      onError: (e) => {
        if (e instanceof ApiError && Object.keys(e.fields).length) { setErrors(e.fields); setBanner("Please correct the highlighted fields."); } else setBanner(errorText(e));
      },
    });
  };

  const dmy = (d: string) => (d ? d.split("-").reverse().join("-") : "—");
  const amountNumber = Number(v.amount) || 0;
  const typeLabel = options.paymentTypes.find((t) => String(t.value) === v.paymentTypeId)?.label;
  const modeLabel = options.paymentModes.find((m) => String(m.value) === v.paymentModeId)?.label;
  const company = options.billingFrom.find((b) => b.value === v.billingFrom)?.label;

  const party = (
    <>
      <FormField label="Receipt from" required error={errors.billingFrom}>
        {(a) => <SearchableSelect {...a} name="billingFrom" value={v.billingFrom} onChange={(x) => set({ billingFrom: x })} options={options.billingFrom.map((b) => ({ value: b.value, label: b.label }))} placeholder="Choose company" disabled={Boolean(receipt)} error={errors.billingFrom} />}
      </FormField>
      <FormField label="Customer" required error={errors.customerId}>
        {(a) => <SearchableSelect {...a} name="customerId" value={v.customerId} onChange={(x) => set({ customerId: x, bankId: "" })} options={options.customers.map((c) => ({ value: String(c.id), label: c.name }))} placeholder="Choose customer" disabled={Boolean(receipt)} error={errors.customerId} />}
      </FormField>
    </>
  );
  const payment = (
    <>
      <FormField label="Received date" required error={errors.receiptDate}>
        {(a) => <input {...a} type="date" name="receiptDate" value={v.receiptDate} max={options.today} onChange={(e) => set({ receiptDate: e.target.value })} className={inputClass(errors.receiptDate)} />}
      </FormField>
      <FormField label="Amount received" required error={errors.amount}>
        {(a) => (
          <div className="relative">
            <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3.5 grid place-items-center text-base font-semibold text-slate-500">₹</span>
            <input {...a} inputMode="decimal" name="amount" value={v.amount} onChange={(e) => set({ amount: e.target.value.replace(/[^0-9.]/g, "") })} placeholder="0.00" autoComplete="off" className={`${inputClass(errors.amount)} pl-9 text-right text-base font-semibold tabular-nums`} />
          </div>
        )}
      </FormField>
      <FormField label="Payment type" required error={errors.paymentTypeId}>
        {(a) => <SearchableSelect {...a} name="paymentTypeId" value={v.paymentTypeId} onChange={(x) => set({ paymentTypeId: x })} options={options.paymentTypes.map((t) => ({ value: String(t.value), label: t.label }))} placeholder="Choose payment type" error={errors.paymentTypeId} />}
      </FormField>
      <FormField label="Payment mode" required error={errors.paymentModeId}>
        {(a) => <SearchableSelect {...a} name="paymentModeId" value={v.paymentModeId} onChange={(x) => set({ paymentModeId: x, ...(Number(x) === options.cashModeId ? { chqTxnNo: "", chqTxnDate: "", bankId: "" } : {}) })} options={options.paymentModes.map((m) => ({ value: String(m.value), label: m.label }))} placeholder="Choose payment mode" error={errors.paymentModeId} />}
      </FormField>
      {hasMode && !cash && (
        <>
          <FormField label="Cheque / transaction no." required error={errors.chqTxnNo}>
            {(a) => <input {...a} name="chqTxnNo" value={v.chqTxnNo} maxLength={options.limits.maxLength.chqTxnNo} onChange={(e) => set({ chqTxnNo: e.target.value })} autoComplete="off" className={inputClass(errors.chqTxnNo)} />}
          </FormField>
          <FormField label="Cheque / transaction date" required error={errors.chqTxnDate}>
            {(a) => <input {...a} type="date" name="chqTxnDate" value={v.chqTxnDate} onChange={(e) => set({ chqTxnDate: e.target.value })} className={inputClass(errors.chqTxnDate)} />}
          </FormField>
          <FormField label="Received bank" required error={errors.bankId} className="sm:col-span-2" hint={customer || receipt ? (banks.length ? undefined : "This branch has no active bank account. Add one in Master → Bank accounts.") : "Choose the customer first."}>
            {(a) => <SearchableSelect {...a} name="bankId" value={v.bankId} onChange={(x) => set({ bankId: x })} options={banks.map((b) => ({ value: String(b.id), label: `${b.accountNo} (${b.holder} - ${b.bankName}${b.branchName ? `, ${b.branchName}` : ""})` }))} placeholder="Choose bank account" disabled={!customer && !receipt} error={errors.bankId} />}
          </FormField>
        </>
      )}
    </>
  );
  const extra = (
    <>
      <div className="sm:col-span-2">
        <FileField label="Transaction attachment (optional)" accept=".pdf,.jpg,.jpeg,.png,.webp" file={file} onFile={(f) => { setFile(f); if (f) setRemoveFile(false); setErrors((e) => ({ ...e, attachment: "" })); }}
          onViewExisting={receipt?.hasAttachment ? () => openReceiptFile(receipt.id) : null} removed={removeFile} onRemoveExisting={setRemoveFile} error={errors.attachment || undefined} hint="PDF or image, up to 1 MB." />
      </div>
      <FormField label="Remarks" error={errors.remarks} className="sm:col-span-2">
        {(a) => <textarea {...a} name="remarks" value={v.remarks} maxLength={options.limits.maxLength.remarks} rows={3} onChange={(e) => set({ remarks: e.target.value })} className={`${inputClass(errors.remarks)} resize-none`} />}
      </FormField>
    </>
  );
  const buttons = (
    <>
      <button type="button" onClick={onCancel} className={btnOutline}>Cancel</button>
      <button type="submit" disabled={save.isPending} className={btnPrimary}>{save.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}{receipt ? "Save changes" : "Save receipt"}</button>
    </>
  );
  const bannerEl = banner && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{banner}</p>;

  if (!page) {
    return (
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
        <div className="grid gap-x-5 gap-y-4 p-5 sm:grid-cols-2">{party}{payment}{extra}</div>
        {banner && <div className="mx-5 mb-4">{bannerEl}</div>}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-3.5">{buttons}</div>
      </form>
    );
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-5">
        <Card icon={<Users className="size-[18px]" />} title="Received from" hint="Which of our companies received the money, and who paid it.">{party}</Card>
        <Card icon={<Wallet className="size-[18px]" />} title="Payment" hint="Cash needs no bank details; every other mode needs the cheque / transaction number, its date and the bank.">{payment}</Card>
        <Card icon={<Paperclip className="size-[18px]" />} title="Attachment and remarks">{extra}</Card>
      </div>
      <aside className="space-y-4 rounded-2xl bg-white p-5 ring-1 ring-slate-200 xl:sticky xl:top-24">
        <div className="rounded-xl bg-brand/5 p-4 text-center ring-1 ring-brand/15">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Amount received</p>
          <p className="mt-1 text-3xl font-extrabold tabular-nums text-slate-900">₹ {amountNumber.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
        </div>
        <dl className="divide-y divide-slate-100">
          <Line label="Received by" value={company} />
          <Line label="Customer" value={customer?.name} />
          <Line label="Date" value={dmy(v.receiptDate)} />
          <Line label="Payment" value={[typeLabel, modeLabel].filter(Boolean).join(" · ")} />
          {hasMode && !cash && <Line label="Cheque / txn no." value={v.chqTxnNo} />}
          <Line label="Attachment" value={file?.name} />
        </dl>
        {bannerEl}
        <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-4">{buttons}</div>
      </aside>
    </form>
  );
}
