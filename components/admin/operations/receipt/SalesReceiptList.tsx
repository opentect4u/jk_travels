"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { Ban, Download, History, Loader2, Mail, Pencil, Plus, Receipt, RotateCcw, Search, TriangleAlert, X } from "lucide-react";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { FormField, SearchableSelect, inputClass } from "@/components/admin/form/controls";
import { DateRangePicker } from "@/components/admin/form/DateRangePicker";
import { ActionMenu, type ActionItem } from "@/components/admin/ui/ActionMenu";
import { Modal } from "@/components/admin/ui/Modal";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnDanger, btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { errorText } from "@/components/admin/booking/upcoming/shared";
import { useCan } from "@/lib/admin/permissions";
import { RECEIPT_LIST_KEY, type ReceiptOptions, type ReceiptRow, type ReceiptStage, downloadReceiptPdf, useCancelReceipt, useReceiptActivity, useReceiptOptions } from "@/lib/admin/salesReceipts";
import { cn } from "@/lib/utils/cn";
import { ReceiptEmailDialog } from "./ReceiptEmailDialog";
import { ReceiptForm } from "./ReceiptForm";
import { ReceiptViewDialog } from "./ReceiptView";

const money = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const showDate = (s: string | null) => (s ? s.split("-").reverse().join("-") : "—");

const TEXT: Record<ReceiptStage, { title: string; description: string; empty: string }> = {
  unsettled: { title: "Sales receipts: unsettled", description: "Money received that is not matched with invoices yet. These can still be edited or cancelled.", empty: "No unsettled receipt" },
  settled: { title: "Sales receipts: settled", description: "Receipts that were matched with invoices by a sales settlement (Sales – Settlement). They can no longer be changed.", empty: "No settled receipt" },
  cancelled: { title: "Sales receipts: cancelled", description: "Receipts that were cancelled.", empty: "No cancelled receipt" },
  all: { title: "Sales receipts: all", description: "Every sales receipt: unsettled, settled and cancelled.", empty: "No receipt" },
};
const TABS: { value: ReceiptStage; label: string }[] = [{ value: "unsettled", label: "Unsettled Receipts" }, { value: "settled", label: "Settled Receipts" }, { value: "cancelled", label: "Cancelled Receipts" }, { value: "all", label: "All Receipts" }];

interface F { status: string; billingFrom: string; customerId: string; receiptNo: string; from: string; to: string }
const NO_DATES = { from: "", to: "" };
const MAX_FRAME_DAYS = 3660;
const blank: F = { status: "", billingFrom: "", customerId: "", receiptNo: "", from: "", to: "" };

function StatusPill({ status, settlementNo }: { status: ReceiptRow["status"]; settlementNo: string | null }) {
  const s = status === "3" ? { label: "Cancelled", tone: "bg-red-50 text-red-700 ring-red-200" } : status === "2" ? { label: "Settled", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200" } : { label: "Unsettled", tone: "bg-amber-50 text-amber-800 ring-amber-200" };
  return <div className="space-y-1"><span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ring-1", s.tone)}>{s.label}</span>{settlementNo && status === "2" && <p className="break-all font-mono text-[10px] text-slate-500" title="Settlement">{settlementNo}</p>}</div>;
}

/** Operations > Sales - Receipts > Unsettled / Settled / Cancelled / All. */
export function SalesReceiptList({ stage }: { stage: ReceiptStage }) {
  const opts = useReceiptOptions();
  if (opts.isPending) return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" aria-label="Loading" />;
  if (opts.isError || !opts.data) return <p role="alert" className="rounded-2xl bg-white p-8 text-center text-sm font-medium text-red-600 ring-1 ring-slate-200">Could not load the screen. Please refresh the page.</p>;
  return <Screen options={opts.data} stage={stage} />;
}

function Screen({ options, stage }: { options: ReceiptOptions; stage: ReceiptStage }) {
  const can = useCan();
  const [draft, setDraft] = useState<F>(blank);
  const [applied, setApplied] = useState<F>(blank);
  const [dialog, setDialog] = useState<{ kind: "view" | "edit" | "cancel" | "activity" | "email"; row: ReceiptRow } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<number | null>(null);
  const download = useCallback((r: ReceiptRow) => {
    setNotice(null); setDownloading(r.id);
    downloadReceiptPdf(r.id, r.receiptNo).catch((e: Error) => setNotice(e.message)).finally(() => setDownloading(null));
  }, []);
  const bad = applied.from && applied.to && applied.to < applied.from ? "The to date is before the from date." : null;
  const set = (p: Partial<F>) => setDraft((d) => ({ ...d, ...p }));

  const extra = useMemo((): Record<string, string> => {
    const e: Record<string, string> = { stage: stage === "all" && applied.status ? applied.status : stage };
    if (stage === "all" && applied.status) e.stage = applied.status;
    for (const [k, v] of Object.entries(applied)) if (v && k !== "status") e[k] = v;
    return e;
  }, [applied, stage]);

  const columns = useMemo((): Column<ReceiptRow>[] => [
    { key: "receiptNo", header: "Receipt no.", sortable: true, width: "w-[11%]", cell: (r) => <span className="break-all font-mono text-xs font-semibold text-slate-900">{r.receiptNo}</span> },
    { key: "receiptDate", header: "Date", sortable: true, width: "w-[7%]", cell: (r) => <span className="whitespace-nowrap">{showDate(r.receiptDate)}</span> },
    { key: "billing", header: "Receipt for", width: "w-[6%]", hideBelow: "lg", cell: (r) => <span title={r.billingLabel} className={cn("inline-block rounded-md px-2 py-0.5 text-xs font-bold", r.billingFrom === "1" ? "bg-sky-50 text-sky-800" : "bg-violet-50 text-violet-800")}>{r.billingFrom === "1" ? "JKT" : "JKE"}</span> },
    { key: "customer", header: "Customer", sortable: true, width: "w-[13%]", cell: (r) => <span className="font-semibold text-slate-900">{r.customer}</span> },
    { key: "paymentType", header: "Payment type", width: "w-[7%]", hideBelow: "md", cell: (r) => r.paymentType || <span className="text-slate-300">—</span> },
    { key: "paymentMode", header: "Payment mode", width: "w-[7%]", hideBelow: "md", cell: (r) => r.paymentMode || <span className="text-slate-300">—</span> },
    { key: "chqNo", header: "Chq. / txn. no.", width: "w-[9%]", hideBelow: "xl", cell: (r) => r.chqTxnNo ? <span className="break-all font-mono text-xs">{r.chqTxnNo}</span> : <span className="text-slate-300">—</span> },
    { key: "chqDate", header: "Chq. / txn. date", width: "w-[7%]", hideBelow: "xl", cell: (r) => r.chqTxnDate ? <span className="whitespace-nowrap">{showDate(r.chqTxnDate)}</span> : <span className="text-slate-300">—</span> },
    { key: "bank", header: "To bank", width: "w-[10%]", hideBelow: "xl", cell: (r) => r.bankName ? <div className="text-xs leading-snug"><p className="font-semibold text-slate-800">{r.bankName}</p><p className="font-mono text-slate-500">{r.bankAccountNo}</p></div> : <span className="text-slate-300">—</span> },
    { key: "amount", header: "Amount", sortable: true, align: "right", width: "w-[8%]", cell: (r) => <span className="font-semibold tabular-nums text-slate-900">{money(r.amount)}</span> },
    { key: "remarks", header: "Remarks", width: "w-[9%]", hideBelow: "lg", cell: (r) => r.remarks ? <span title={r.remarks} className="line-clamp-2 break-words text-xs text-slate-600">{r.remarks}</span> : <span className="text-slate-300">—</span> },
    { key: "status", header: "Status", width: "w-[8%]", cell: (r) => <StatusPill status={r.status} settlementNo={r.settlementNo} /> },
    {
      key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-28 sm:w-32",
      cell: (r) => {
        const items: ActionItem[] = [
          { label: "View activity", icon: <History className="size-4" />, onSelect: () => setDialog({ kind: "activity", row: r }), perm: { page: "sales-receipts", op: "view" } },
          { label: "View & print", icon: <Receipt className="size-4" />, onSelect: () => setDialog({ kind: "view", row: r }), perm: { page: "sales-receipts", op: "view" } },
          { label: downloading === r.id ? "Preparing PDF…" : "Download", icon: <Download className="size-4" />, onSelect: () => download(r), disabled: downloading === r.id, perm: { page: "sales-receipts", op: "view" } },
        ];
        if (r.status !== "3") items.push({ label: "Email", icon: <Mail className="size-4" />, onSelect: () => setDialog({ kind: "email", row: r }), perm: { page: "sales-receipts", op: "email" } });
        if (r.status === "1") {
          items.push({ label: "Edit", icon: <Pencil className="size-4" />, onSelect: () => setDialog({ kind: "edit", row: r }), perm: { page: "sales-receipts", op: "edit" } });
          items.push({ label: "Cancel", icon: <Ban className="size-4" />, onSelect: () => setDialog({ kind: "cancel", row: r }), perm: { page: "sales-receipts", op: "cancel" }, danger: true });
        }
        return <div className="flex justify-end"><ActionMenu items={items} label="Action" ariaLabel={`Actions for receipt ${r.receiptNo}`} /></div>;
      },
    },
  ], [downloading, download]);

  const footer = useMemo(() => function Footer(data: { sums?: { amount: number } }) {
    if (!data.sums || stage === "cancelled") return null;
    return (
      <tr className="text-sm font-bold text-slate-900">
        <td colSpan={Math.max(columns.findIndex((c) => c.key === "amount"), 1)} className="px-3 py-3 text-right">Total (all pages{stage === "all" ? ", cancelled not counted" : ""})</td>
        <td className="px-3 py-3 text-right tabular-nums">{money(data.sums.amount)}</td>
        <td colSpan={3} />
      </tr>
    );
  }, [columns, stage]);

  return (
    <>
      <PageHeader
        title={TEXT[stage].title} description={TEXT[stage].description}
        actions={can("sales-receipts", "add") ? <Link href="/admin/operations/sales-receipts/new" className={btnPrimary}><Plus className="size-4" /> Add sales receipt</Link> : undefined}
      />
      <nav aria-label="Receipt stage" className="mb-4 grid rounded-2xl bg-white p-1.5 ring-1 ring-slate-200" style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}>
        {TABS.map((t) => (
          <Link key={t.value} href={`/admin/operations/sales-receipts/${t.value}`} aria-current={stage === t.value ? "page" : undefined}
            className={cn("truncate rounded-xl px-1 py-3 text-center text-sm font-bold transition-colors sm:px-3 sm:py-3.5 sm:text-lg lg:text-xl", stage === t.value ? "bg-brand text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}>
            {t.label}
          </Link>
        ))}
      </nav>

      <form onSubmit={(e) => { e.preventDefault(); setApplied(draft); }} className="mb-4 rounded-2xl bg-white ring-1 ring-slate-200" noValidate>
        <div className="flex flex-wrap items-start gap-x-4 gap-y-4 p-5 xl:flex-nowrap">
          {stage === "all" && (
            <div className="min-w-[10rem] flex-1"><FormField label="Status">
              {(a) => <SearchableSelect {...a} name="status" value={draft.status} onChange={(v) => set({ status: v })} options={[{ value: "", label: "All statuses" }, { value: "unsettled", label: "Unsettled" }, { value: "settled", label: "Settled" }, { value: "cancelled", label: "Cancelled" }]} placeholder="All statuses" />}
            </FormField></div>
          )}
          <div className="min-w-[10rem] flex-1"><FormField label="Receipt for">
            {(a) => <SearchableSelect {...a} name="billingFrom" value={draft.billingFrom} onChange={(v) => set({ billingFrom: v })} options={[{ value: "", label: "All" }, ...options.billingFrom.map((b) => ({ value: b.value, label: b.label }))]} placeholder="All" />}
          </FormField></div>
          <div className="min-w-[12rem] flex-[1.4]"><FormField label="Customer">
            {(a) => <SearchableSelect {...a} name="customerId" value={draft.customerId} onChange={(v) => set({ customerId: v })} options={[{ value: "", label: "All customers" }, ...options.customers.map((c) => ({ value: String(c.id), label: c.name }))]} placeholder="All customers" />}
          </FormField></div>
          <div className="min-w-[10rem] flex-1"><FormField label="Receipt no.">
            {(a) => <input {...a} name="receiptNo" value={draft.receiptNo} onChange={(e) => set({ receiptNo: e.target.value })} maxLength={40} placeholder="e.g. MJKT262700000301" className={inputClass()} />}
          </FormField></div>
          <div className="min-w-[16rem] flex-[1.6]">
            <FormField label="Receipt date (from – to)" error={bad ?? undefined}>
              {() => (
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1"><DateRangePicker from={draft.from} to={draft.to} today={options.today} defaultRange={NO_DATES} maxDays={MAX_FRAME_DAYS} onChange={(from, to) => set({ from, to })} /></div>
                  {draft.from && <button type="button" onClick={() => set({ from: "", to: "" })} aria-label="Remove the date limit" title="Remove the date limit" className="grid size-10 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-100"><X className="size-5" aria-hidden /></button>}
                </div>
              )}
            </FormField>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 px-5 py-3.5">
          <button type="button" onClick={() => { setDraft(blank); setApplied(blank); }} className={btnOutline}><RotateCcw className="size-4" /> Reset</button>
          <button type="submit" className={btnPrimary}><Search className="size-4" /> Search</button>
        </div>
      </form>

      {notice && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">{notice}</p>}
      <ServerDataTable<ReceiptRow>
        queryKey={RECEIPT_LIST_KEY} endpoint="/sales-receipts" columns={columns} rowKey={(r) => r.id} defaultSort="receiptDate" defaultDir="desc"
        searchPlaceholder="Search receipt no., customer, cheque / txn. no., remarks…" extra={extra} enabled={!bad} disabledMessage={bad ?? ""} dense
        emptyTitle={TEXT[stage].empty} emptyHint="No receipt matches these filters." footer={footer as never}
        rowClassName={(r) => (r.status === "3" ? "bg-slate-50/70 text-slate-400 [&_td]:line-through [&_td:first-child]:no-underline [&_td:last-child]:no-underline" : undefined)}
      />

      {dialog?.kind === "email" && <ReceiptEmailDialog row={dialog.row} onClose={() => setDialog(null)} />}
      <ReceiptViewDialog receiptId={dialog?.kind === "view" ? dialog.row.id : null} onClose={() => setDialog(null)} />
      {dialog?.kind === "edit" && (
        <Modal open onClose={() => setDialog(null)} size="lg" title={`Edit receipt ${dialog.row.receiptNo}`}>
          <ReceiptForm options={options} receipt={dialog.row} onSaved={() => setDialog(null)} onCancel={() => setDialog(null)} />
        </Modal>
      )}
      {dialog?.kind === "cancel" && <CancelDialog row={dialog.row} onClose={() => setDialog(null)} />}
      {dialog?.kind === "activity" && <ActivityDialog row={dialog.row} onClose={() => setDialog(null)} />}
    </>
  );
}

function CancelDialog({ row, onClose }: { row: ReceiptRow; onClose: () => void }) {
  const save = useCancelReceipt();
  return (
    <Modal open onClose={onClose} size="md" title="Cancel receipt">
      <div className="space-y-4 p-5">
        <p className="flex items-start gap-3 rounded-xl bg-amber-50 p-3.5 text-sm text-amber-900 ring-1 ring-amber-200"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /><span>Receipt <b className="font-mono">{row.receiptNo}</b> of ₹ {money(row.amount)} from <b>{row.customer}</b> is cancelled. This cannot be undone; the receipt number is not reused.</span></p>
        {save.isError && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{errorText(save.error)}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
        <button type="button" className={btnOutline} onClick={onClose}>No, keep it</button>
        <button type="button" disabled={save.isPending} onClick={() => save.mutate({ id: row.id }, { onSuccess: onClose })} className={btnDanger}>{save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}Yes, cancel receipt</button>
      </div>
    </Modal>
  );
}

function ActivityDialog({ row, onClose }: { row: ReceiptRow; onClose: () => void }) {
  const q = useReceiptActivity(row.id);
  return (
    <Modal open onClose={onClose} size="md" title={`Activity – ${row.receiptNo}`}>
      <div className="p-5">
        {q.isPending && <div className="h-24 animate-pulse rounded-xl bg-slate-100" aria-label="Loading" />}
        {q.isError && <p role="alert" className="text-sm font-medium text-red-600">Could not load the activity.</p>}
        {q.data && (q.data.rows.length === 0 ? <p className="text-sm text-slate-500">Nothing recorded yet.</p> : (
          <ol className="space-y-2">
            {q.data.rows.map((a, i) => (
              <li key={i} className="flex items-start justify-between gap-3 rounded-xl px-4 py-2.5 ring-1 ring-slate-200">
                <span className="text-sm font-semibold text-slate-900">{a.activity}</span>
                <span className="text-right text-xs text-slate-500">{a.at.slice(8, 10)}-{a.at.slice(5, 7)}-{a.at.slice(0, 4)} {a.at.slice(11)}{a.by ? <><br />{a.by}</> : null}</span>
              </li>
            ))}
          </ol>
        ))}
      </div>
      <div className="flex justify-end border-t border-slate-100 bg-slate-50 px-5 py-3"><button type="button" className={btnOutline} onClick={onClose}>Close</button></div>
    </Modal>
  );
}
