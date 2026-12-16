"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { Ban, Download, History, Loader2, Mail, Plus, ReceiptText, RotateCcw, Search, TriangleAlert, X } from "lucide-react";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { FormField, SearchableSelect, inputClass } from "@/components/admin/form/controls";
import { DateRangePicker } from "@/components/admin/form/DateRangePicker";
import { ActionMenu, type ActionItem } from "@/components/admin/ui/ActionMenu";
import { Modal } from "@/components/admin/ui/Modal";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnDanger, btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { errorText } from "@/components/admin/booking/upcoming/shared";
import { useCan } from "@/lib/admin/permissions";
import { SETTLEMENT_LIST_KEY, type SettlementOptions, type SettlementRow, type SettlementStage, downloadSettlementPdf, useCancelSettlement, useSettlementActivity, useSettlementOptions } from "@/lib/admin/salesSettlements";
import { cn } from "@/lib/utils/cn";
import { SettlementEmailDialog } from "./SettlementEmailDialog";
import { SettlementViewDialog } from "./SettlementView";

const money = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const showDate = (s: string | null) => (s ? s.split("-").reverse().join("-") : "—");

const TABS: { value: SettlementStage; label: string }[] = [{ value: "settled", label: "Settled" }, { value: "cancelled", label: "Cancelled" }, { value: "all", label: "All" }];
const TEXT: Record<SettlementStage, { title: string; description: string; empty: string }> = {
  settled: { title: "Sales settlements: settled", description: "Settlements in force. Cancelling one gives its applied amounts back to the invoices and makes its receipts Unsettled again.", empty: "No settled settlement" },
  cancelled: { title: "Sales settlements: cancelled", description: "Settlements that were cancelled. Nothing in them is counted.", empty: "No cancelled settlement" },
  all: { title: "Sales settlements: all", description: "Every settlement, settled and cancelled.", empty: "No settlement" },
};

interface F { status: string; billingFrom: string; customerId: string; settlementNo: string; from: string; to: string }
const NO_DATES = { from: "", to: "" };
const MAX_FRAME_DAYS = 3660;
const blankOf = (today: string): F => ({ status: "", billingFrom: "", customerId: "", settlementNo: "", from: today, to: today });
type Sums = { invoiceValue: number; receiptValue: number; tds: number; adjustment: number; outstanding: number };

/** Operations > Sales - Settlement > All Sales Settlements. */
export function SalesSettlementList({ stage }: { stage: SettlementStage }) {
  const opts = useSettlementOptions();
  if (opts.isPending) return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" aria-label="Loading" />;
  if (opts.isError || !opts.data) return <p role="alert" className="rounded-2xl bg-white p-8 text-center text-sm font-medium text-red-600 ring-1 ring-slate-200">Could not load the screen. Please refresh the page.</p>;
  return <Screen key={stage} stage={stage} options={opts.data} />;
}

function Screen({ options, stage }: { options: SettlementOptions; stage: SettlementStage }) {
  const can = useCan();
  const [draft, setDraft] = useState<F>(() => blankOf(options.today));
  const [applied, setApplied] = useState<F>(() => blankOf(options.today));
  const [dialog, setDialog] = useState<{ kind: "view" | "cancel" | "activity" | "email"; row: SettlementRow } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<number | null>(null);
  const download = useCallback((r: SettlementRow) => {
    setNotice(null); setDownloading(r.id);
    downloadSettlementPdf(r.id, r.settlementNo).catch((e: Error) => setNotice(e.message)).finally(() => setDownloading(null));
  }, []);
  const bad = applied.from && applied.to && applied.to < applied.from ? "The to date is before the from date." : null;
  const set = (p: Partial<F>) => setDraft((d) => ({ ...d, ...p }));

  const extra = useMemo((): Record<string, string> => {
    const e: Record<string, string> = { stage: stage === "all" ? applied.status || "all" : stage };
    for (const [k, v] of Object.entries(applied)) if (v && k !== "status") e[k] = v;
    return e;
  }, [applied, stage]);

  const columns = useMemo((): Column<SettlementRow>[] => [
    { key: "status", header: "Status", width: "w-[9%]", cell: (r) => <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ring-1", r.status === "2" ? "bg-red-50 text-red-700 ring-red-200" : "bg-emerald-50 text-emerald-800 ring-emerald-200")}>{r.status === "2" ? "Cancelled" : "Settled"}</span> },
    { key: "billing", header: "For", width: "w-[6%]", hideBelow: "lg", cell: (r) => <span title={r.billingLabel} className={cn("inline-block rounded-md px-2 py-0.5 text-xs font-bold", r.billingFrom === "1" ? "bg-sky-50 text-sky-800" : "bg-violet-50 text-violet-800")}>{r.billingFrom === "1" ? "JKT" : "JKE"}</span> },
    { key: "customer", header: "Customer", sortable: true, width: "w-[17%]", cell: (r) => <span className="font-semibold text-slate-900">{r.customer}</span> },
    { key: "settlementNo", header: "Settlement no.", sortable: true, width: "w-[13%]", cell: (r) => <div><p className="break-all font-mono text-xs font-semibold text-slate-900">{r.settlementNo}</p><p className="text-[11px] text-slate-500">{r.invoiceCount} invoice(s) · {r.receiptCount} receipt(s)</p></div> },
    { key: "settlementDate", header: "Date", sortable: true, width: "w-[9%]", cell: (r) => <span className="whitespace-nowrap">{showDate(r.settlementDate)}</span> },
    { key: "invoiceValue", header: "Invoice bal.", sortable: true, align: "right", width: "w-[10%]", cell: (r) => <span className="tabular-nums">{money(r.invoiceValue)}</span> },
    { key: "tds", header: "TDS", align: "right", hideBelow: "md", width: "w-[8%]", cell: (r) => <span className="tabular-nums">{money(r.tds)}</span> },
    { key: "adjustment", header: "Adjustment", align: "right", hideBelow: "md", width: "w-[9%]", cell: (r) => <span className="tabular-nums">{money(r.adjustment)}</span> },
    { key: "receiptValue", header: "Received amt.", sortable: true, align: "right", width: "w-[10%]", cell: (r) => <span className="font-semibold tabular-nums text-slate-900">{money(r.receiptValue)}</span> },
    { key: "outstanding", header: "Outstanding", align: "right", width: "w-[9%]", cell: (r) => <span className={`tabular-nums ${r.outstanding > 0 ? "font-semibold text-amber-800" : "text-slate-500"}`}>{r.status === "2" ? "—" : money(r.outstanding)}</span> },
    { key: "remarks", header: "Remarks", hideBelow: "xl", width: "w-[9%]", cell: (r) => <span className="line-clamp-2 break-words text-xs text-slate-600">{r.remarks || "—"}</span> },
    {
      key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-28 sm:w-32",
      cell: (r) => {
        const items: ActionItem[] = [
          { label: "View activity", icon: <History className="size-4" />, onSelect: () => setDialog({ kind: "activity", row: r }), perm: { page: "sales-settlements", op: "view" } },
          { label: "View & print", icon: <ReceiptText className="size-4" />, onSelect: () => setDialog({ kind: "view", row: r }), perm: { page: "sales-settlements", op: "view" } },
          { label: downloading === r.id ? "Preparing PDF…" : "Download", icon: <Download className="size-4" />, onSelect: () => download(r), disabled: downloading === r.id, perm: { page: "sales-settlements", op: "view" } },
        ];
        if (r.status === "1") items.push({ label: "Email", icon: <Mail className="size-4" />, onSelect: () => setDialog({ kind: "email", row: r }), perm: { page: "sales-settlements", op: "email" } });
        if (r.status === "1") items.push({ label: "Cancel", icon: <Ban className="size-4" />, onSelect: () => setDialog({ kind: "cancel", row: r }), perm: { page: "sales-settlements", op: "cancel" }, danger: true });
        return <div className="flex justify-end"><ActionMenu items={items} label="Action" ariaLabel={`Actions for settlement ${r.settlementNo}`} /></div>;
      },
    },
  ], [downloading, download]);

  const footer = useMemo(() => function Footer(data: { sums?: Sums }) {
    const s = data.sums;
    if (!s || stage === "cancelled") return null;
    const lead = columns.findIndex((c) => c.key === "invoiceValue");
    return (
      <tr className="text-sm font-bold text-slate-900">
        <td colSpan={Math.max(lead, 1)} className="px-3 py-3 text-right">Total (all pages{stage === "all" ? ", cancelled not counted" : ""})</td>
        <td className="px-3 py-3 text-right tabular-nums">{money(s.invoiceValue)}</td>
        <td className="hidden px-3 py-3 text-right tabular-nums md:table-cell">{money(s.tds)}</td>
        <td className="hidden px-3 py-3 text-right tabular-nums md:table-cell">{money(s.adjustment)}</td>
        <td className="px-3 py-3 text-right tabular-nums">{money(s.receiptValue)}</td>
        <td className="px-3 py-3 text-right tabular-nums">{money(s.outstanding)}</td>
        <td className="hidden xl:table-cell" /><td />
      </tr>
    );
  }, [columns, stage]);

  return (
    <>
      <PageHeader title={TEXT[stage].title} description={TEXT[stage].description}
        actions={can("sales-settlements", "add") ? <Link href="/admin/operations/sales-settlement/new" className={btnPrimary}><Plus className="size-4" /> Create sales settlement</Link> : undefined} />
      <nav aria-label="Settlement stage" className="mb-4 grid rounded-2xl bg-white p-1.5 ring-1 ring-slate-200" style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}>
        {TABS.map((t) => (
          <Link key={t.value} href={`/admin/operations/sales-settlement/${t.value}`} aria-current={stage === t.value ? "page" : undefined}
            className={cn("truncate rounded-xl px-1 py-3 text-center text-sm font-bold transition-colors sm:px-3 sm:py-3.5 sm:text-lg lg:text-xl", stage === t.value ? "bg-brand text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}>
            {t.label}
          </Link>
        ))}
      </nav>

      <form onSubmit={(e) => { e.preventDefault(); setApplied(draft); }} className="mb-4 rounded-2xl bg-white ring-1 ring-slate-200" noValidate>
        <div className="flex flex-wrap items-start gap-x-4 gap-y-4 p-5 xl:flex-nowrap">
          {stage === "all" && <div className="min-w-[10rem] flex-1"><FormField label="Status">
            {(a) => <SearchableSelect {...a} name="status" value={draft.status} onChange={(v) => set({ status: v })} options={[{ value: "", label: "All statuses" }, { value: "settled", label: "Settled" }, { value: "cancelled", label: "Cancelled" }]} placeholder="All statuses" />}
          </FormField></div>}
          <div className="min-w-[10rem] flex-1"><FormField label="Settlement for">
            {(a) => <SearchableSelect {...a} name="billingFrom" value={draft.billingFrom} onChange={(v) => set({ billingFrom: v })} options={[{ value: "", label: "All" }, ...options.billingFrom.map((b) => ({ value: b.value, label: b.label }))]} placeholder="All" />}
          </FormField></div>
          <div className="min-w-[12rem] flex-[1.4]"><FormField label="Customer">
            {(a) => <SearchableSelect {...a} name="customerId" value={draft.customerId} onChange={(v) => set({ customerId: v })} options={[{ value: "", label: "All customers" }, ...options.customers.map((c) => ({ value: String(c.id), label: c.name }))]} placeholder="All customers" />}
          </FormField></div>
          <div className="min-w-[10rem] flex-1"><FormField label="Settlement no.">
            {(a) => <input {...a} name="settlementNo" value={draft.settlementNo} onChange={(e) => set({ settlementNo: e.target.value })} maxLength={40} placeholder="e.g. SJKT262700000201" className={inputClass()} />}
          </FormField></div>
          <div className="min-w-[16rem] flex-[1.6]">
            <FormField label="Settlement date (from – to)" error={bad ?? undefined}>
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
          <button type="button" onClick={() => { const b = blankOf(options.today); setDraft(b); setApplied(b); }} className={btnOutline}><RotateCcw className="size-4" /> Reset</button>
          <button type="submit" className={btnPrimary}><Search className="size-4" /> Search</button>
        </div>
      </form>

      {notice && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">{notice}</p>}
      <ServerDataTable<SettlementRow>
        queryKey={SETTLEMENT_LIST_KEY} endpoint="/sales-settlements" columns={columns} rowKey={(r) => r.id} defaultSort="settlementDate" defaultDir="desc"
        searchPlaceholder="Search settlement no., customer, remarks…" extra={extra} enabled={!bad} disabledMessage={bad ?? ""} dense
        emptyTitle={TEXT[stage].empty} emptyHint="No settlement matches these filters." footer={footer as never}
        rowClassName={(r) => (r.status === "2" ? "bg-slate-50/70 text-slate-400 [&_td]:line-through [&_td:first-child]:no-underline [&_td:last-child]:no-underline" : undefined)}
      />

      <SettlementViewDialog settlementId={dialog?.kind === "view" ? dialog.row.id : null} onClose={() => setDialog(null)} />
      {dialog?.kind === "email" && <SettlementEmailDialog row={dialog.row} onClose={() => setDialog(null)} />}
      {dialog?.kind === "cancel" && <CancelDialog row={dialog.row} onClose={() => setDialog(null)} />}
      {dialog?.kind === "activity" && <ActivityDialog row={dialog.row} onClose={() => setDialog(null)} />}
    </>
  );
}

function CancelDialog({ row, onClose }: { row: SettlementRow; onClose: () => void }) {
  const save = useCancelSettlement();
  return (
    <Modal open onClose={onClose} size="md" title="Cancel settlement">
      <div className="space-y-4 p-5">
        <p className="flex items-start gap-3 rounded-xl bg-amber-50 p-3.5 text-sm text-amber-900 ring-1 ring-amber-200"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /><span>Settlement <b className="font-mono">{row.settlementNo}</b> of ₹ {money(row.invoiceValue)} is cancelled. Its {row.invoiceCount} invoice(s) become <b>Unpaid</b> and its {row.receiptCount} receipt(s) <b>Unsettled</b> again. The settlement number is not reused.</span></p>
        {save.isError && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{errorText(save.error)}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
        <button type="button" className={btnOutline} onClick={onClose}>No, keep it</button>
        <button type="button" disabled={save.isPending} onClick={() => save.mutate({ id: row.id }, { onSuccess: onClose })} className={btnDanger}>{save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}Yes, cancel settlement</button>
      </div>
    </Modal>
  );
}

function ActivityDialog({ row, onClose }: { row: SettlementRow; onClose: () => void }) {
  const q = useSettlementActivity(row.id);
  return (
    <Modal open onClose={onClose} size="md" title={`Activity – ${row.settlementNo}`}>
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
