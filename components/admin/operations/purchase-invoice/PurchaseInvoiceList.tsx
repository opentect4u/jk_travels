"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Ban, Download, History, Loader2, Mail, Paperclip, Plus, Receipt, RotateCcw, Search, TriangleAlert, X } from "lucide-react";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { FormField, SearchableSelect, inputClass } from "@/components/admin/form/controls";
import { DateRangePicker } from "@/components/admin/form/DateRangePicker";
import { ActionMenu, type ActionItem } from "@/components/admin/ui/ActionMenu";
import { Modal } from "@/components/admin/ui/Modal";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnDanger, btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { errorText } from "@/components/admin/booking/upcoming/shared";
import { PurchaseActivityDialog, PurchaseEmailDialog } from "@/components/admin/operations/purchase-invoice/PurchaseInvoiceDialogs";
import { PurchaseInvoicePrint } from "@/components/admin/operations/purchase-invoice/PurchaseInvoiceView";
import { useCan } from "@/lib/admin/permissions";
import { downloadPurchaseInvoicePdf, openSupplierBill, useCancelPurchaseInvoice, usePurchaseOptions, useSupplierCities, type PurchaseListRow, type PurchaseListSums, type PurchaseOptions, type PurchaseStage } from "@/lib/admin/purchaseInvoices";
import { cn } from "@/lib/utils/cn";

const money = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const showDate = (s: string | null) => (s ? s.split("-").reverse().join("-") : "—");
const BASE = "/admin/operations/purchase-invoice";

const TEXT: Record<PurchaseStage, { title: string; description: string; empty: string }> = {
  unpaid: { title: "Purchase invoice: unpaid", description: "Supplier invoices that are not settled yet. Pay them from Purchase – Payment and Purchase – Settlement.", empty: "No unpaid invoice" },
  paid: { title: "Purchase invoice: paid", description: "Supplier invoices that have been settled. A settled invoice cannot be cancelled.", empty: "No paid invoice" },
  cancelled: { title: "Purchase invoice: cancelled", description: "Invoices that were cancelled, with who cancelled them and when. Their duties went back to Unbilled and can be invoiced again.", empty: "No cancelled invoice" },
  all: { title: "Purchase invoice: all", description: "Every purchase invoice: unpaid, paid and cancelled.", empty: "No invoice" },
};
const TABS: { value: PurchaseStage; label: string }[] = [{ value: "unpaid", label: "Unpaid Invoice" }, { value: "paid", label: "Paid Invoice" }, { value: "cancelled", label: "Cancelled Invoice" }, { value: "all", label: "All Invoices" }];

interface F { status: string; supplierId: string; cityId: string; invoiceNo: string; supplierInvoiceNo: string; from: string; to: string }
const blank: F = { status: "", supplierId: "", cityId: "", invoiceNo: "", supplierInvoiceNo: "", from: "", to: "" };
const MAX_FRAME_DAYS = 3660;
type DialogKind = "view" | "cancel" | "activity" | "email";

function StatusPill({ r }: { r: PurchaseListRow }) {
  const s = r.status === "0" ? { label: "Cancelled", tone: "bg-red-50 text-red-700 ring-red-200" } : r.settled ? { label: "Paid", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200" } : r.paid > 0 ? { label: "Part paid", tone: "bg-sky-50 text-sky-800 ring-sky-200" } : { label: "Unpaid", tone: "bg-amber-50 text-amber-800 ring-amber-200" };
  return <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ring-1", s.tone)}>{s.label}</span>;
}

/** Operations > Purchase - Invoice > Unpaid / Paid / Cancelled / All: the invoices made on Add Purchase Invoice. */
export function PurchaseInvoiceList({ stage }: { stage: PurchaseStage }) {
  const opts = usePurchaseOptions();
  if (opts.isPending) return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" aria-label="Loading" />;
  if (opts.isError || !opts.data) return <p role="alert" className="rounded-2xl bg-white p-8 text-center text-sm font-medium text-red-600 ring-1 ring-slate-200">Could not load the screen. Please refresh the page.</p>;
  return <Screen options={opts.data} stage={stage} />;
}

function Screen({ options, stage }: { options: PurchaseOptions; stage: PurchaseStage }) {
  const can = useCan();
  const [initial] = useState<F>(() => ({ ...blank, from: options.today, to: options.today })); // default frame: today
  const [draft, setDraft] = useState<F>(initial); // what is typed
  const [applied, setApplied] = useState<F>(initial); // what the list uses (after Search)
  const [dialog, setDialog] = useState<{ kind: DialogKind; row: PurchaseListRow } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<number | null>(null);
  const cityQuery = useSupplierCities(draft.supplierId ? Number(draft.supplierId) : null);
  const cities = useMemo(() => (cityQuery.data?.cities ?? []).map((c) => ({ value: String(c.cityId), label: c.city })), [cityQuery.data]);
  const set = (p: Partial<F>) => setDraft((d) => ({ ...d, ...p }));

  const extra = useMemo((): Record<string, string> => {
    const e: Record<string, string> = { stage };
    for (const [k, v] of Object.entries(applied)) if (v) e[k] = v;
    return e;
  }, [applied, stage]);

  const columns = useMemo((): Column<PurchaseListRow>[] => [
    { key: "status", header: "Status", width: "w-[7%]", cell: (r) => <StatusPill r={r} /> },
    ...(stage === "cancelled" ? [{ key: "cancelled", header: "Cancelled", width: "w-[10%]", cell: (r: PurchaseListRow) => <div className="text-xs leading-snug"><p className="whitespace-nowrap font-semibold text-slate-900">{r.cancelledAt ? `${showDate(r.cancelledAt.slice(0, 10))} ${r.cancelledAt.slice(11)}` : "—"}</p><p className="text-slate-500">{r.cancelledBy || ""}</p></div> }] as Column<PurchaseListRow>[] : []),
    { key: "supplier", header: "Supplier", sortable: true, width: "w-[16%]", cell: (r) => <div><p className="font-semibold text-slate-900">{r.supplier}</p>{r.gstin && <p className="break-all font-mono text-[11px] text-slate-500">{r.gstin}</p>}</div> },
    { key: "invoiceNo", header: "Invoice no.", sortable: true, width: "w-[13%]", cell: (r) => <div><p className="break-all font-mono text-xs font-semibold text-slate-900">{r.invoiceNo}</p><p className="text-[11px] text-slate-500">{r.bookings} duty(ies)</p></div> },
    { key: "invoiceDate", header: "Invoice date", sortable: true, width: "w-[8%]", cell: (r) => <span className="whitespace-nowrap">{showDate(r.invoiceDate)}</span> },
    { key: "bill", header: "Sup. inv. date", width: "w-[9%]", cell: (r) => (r.supplierInvoiceDate || r.supplierInvoiceNo ? <div className="text-xs"><p className="whitespace-nowrap font-semibold text-slate-800">{r.supplierInvoiceDate ? showDate(r.supplierInvoiceDate) : "—"}</p>{r.supplierInvoiceNo && <p className="break-all text-slate-500">{r.supplierInvoiceNo}</p>}</div> : <span className="text-slate-400">—</span>) },
    { key: "taxable", header: "Taxable amt.", sortable: true, align: "right", width: "w-[8%]", cell: (r) => <span className="tabular-nums">{money(r.taxable)}</span> },
    { key: "gst", header: "GST", sortable: true, align: "right", width: "w-[7%]", cell: (r) => <span className="tabular-nums">{money(r.gst)}</span> },
    { key: "total", header: "Inv. amount", sortable: true, align: "right", width: "w-[8%]", cell: (r) => <span className="font-semibold tabular-nums text-slate-900">{money(r.total)}</span> },
    { key: "tds", header: "TDS", align: "right", width: "w-[6%]", cell: (r) => <span className="tabular-nums">{money(r.tds)}</span> },
    { key: "payable", header: "Payable", sortable: true, align: "right", width: "w-[8%]", cell: (r) => <span className="font-semibold tabular-nums text-slate-900">{money(r.payable)}</span> },
    {
      key: "actions", header: "Action", align: "center", width: "w-20",
      cell: (r) => {
        const open = r.status === "1" && r.paid === 0; // live and nothing settled against it: it can still be cancelled
        const at = (kind: DialogKind) => () => setDialog({ kind, row: r });
        const items: ActionItem[] = [
          { label: "View Activity", icon: <History className="size-4" />, onSelect: at("activity"), perm: { page: "purchase-invoices", op: "view" } },
          { label: "Print & View", icon: <Receipt className="size-4" />, onSelect: at("view"), perm: { page: "purchase-invoices", op: "view" } },
          { label: downloading === r.id ? "Preparing PDF…" : "Download", icon: <Download className="size-4" />, disabled: downloading === r.id, perm: { page: "purchase-invoices", op: "view" },
            onSelect: () => { setNotice(null); setDownloading(r.id); downloadPurchaseInvoicePdf(r.id, r.invoiceNo).catch((e: Error) => setNotice(e.message)).finally(() => setDownloading(null)); } },
        ];
        if (r.status === "1") items.push({ label: "Email", icon: <Mail className="size-4" />, onSelect: at("email"), perm: { page: "purchase-invoices", op: "email" } });
        if (r.hasFile) items.push({ label: "Supplier bill", icon: <Paperclip className="size-4" />, onSelect: () => { setNotice(null); openSupplierBill(r.id).catch((e: Error) => setNotice(e.message)); }, perm: { page: "purchase-invoices", op: "view" } });
        if (open) items.push({ label: "Cancel", icon: <Ban className="size-4" />, onSelect: at("cancel"), perm: { page: "purchase-invoices", op: "cancel" }, danger: true });
        return <div className="flex justify-center"><ActionMenu items={items} label="Action" ariaLabel={`Actions for invoice ${r.invoiceNo}`} /></div>;
      },
    },
  ], [stage, downloading]);

  // the closing row: the totals of the WHOLE filtered list (every page), cancelled invoices not counted
  const footer = useMemo(() => function Footer(data: { sums?: PurchaseListSums }) {
    const s = data.sums;
    if (!s || stage === "cancelled") return null;
    const lead = columns.findIndex((c) => c.key === "taxable");
    return (
      <tr className="text-sm font-bold text-slate-900">
        <td colSpan={Math.max(lead, 1)} className="px-3 py-3 text-right">Total (all pages{stage === "all" ? ", cancelled not counted" : ""})</td>
        <td className="px-3 py-3 text-right tabular-nums">{money(s.taxable)}</td>
        <td className="px-3 py-3 text-right tabular-nums">{money(s.gst)}</td>
        <td className="px-3 py-3 text-right tabular-nums">{money(s.amount)}</td>
        <td className="px-3 py-3 text-right tabular-nums">{money(s.tds)}</td>
        <td className="px-3 py-3 text-right tabular-nums">{money(s.payable)}</td>
        <td />
      </tr>
    );
  }, [columns, stage]);

  return (
    <>
      <PageHeader
        title={TEXT[stage].title} description={TEXT[stage].description}
        actions={can("purchase-invoices", "add") ? <Link href={`${BASE}/new`} className={btnPrimary}><Plus className="size-4" /> Add purchase invoice</Link> : undefined}
      />
      <nav aria-label="Invoice stage" className="mb-4 grid rounded-2xl bg-white p-1.5 ring-1 ring-slate-200" style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}>
        {TABS.map((t) => (
          <Link key={t.value} href={`${BASE}/${t.value}`} aria-current={stage === t.value ? "page" : undefined}
            className={cn("truncate rounded-xl px-1 py-3 text-center text-sm font-bold transition-colors sm:px-3 sm:py-3.5 sm:text-lg lg:text-xl", stage === t.value ? "bg-brand text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}>
            {t.label}
          </Link>
        ))}
      </nav>

      <form onSubmit={(e) => { e.preventDefault(); setApplied(draft); }} className="mb-4 rounded-2xl bg-white ring-1 ring-slate-200" noValidate>
        <div className="grid gap-x-4 gap-y-4 p-5 sm:grid-cols-2 xl:grid-cols-4">
          {stage === "all" && (
            <FormField label="Status">
              {(a) => <SearchableSelect {...a} name="status" value={draft.status} onChange={(v) => set({ status: v })} options={[{ value: "", label: "All statuses" }, { value: "unpaid", label: "Unpaid" }, { value: "paid", label: "Paid" }, { value: "cancelled", label: "Cancelled" }]} placeholder="All statuses" />}
            </FormField>
          )}
          <FormField label="Supplier">
            {(a) => <SearchableSelect {...a} name="supplierId" value={draft.supplierId} onChange={(v) => set({ supplierId: v, cityId: "" })} options={[{ value: "", label: "All suppliers" }, ...options.suppliers.map((s) => ({ value: String(s.id), label: s.name }))]} placeholder="All suppliers" />}
          </FormField>
          <FormField label="City">
            {(a) => <SearchableSelect {...a} name="cityId" value={draft.cityId} onChange={(v) => set({ cityId: v })} options={[{ value: "", label: "All cities" }, ...cities]} disabled={!draft.supplierId} placeholder={draft.supplierId ? "All cities" : "Choose a supplier first"} />}
          </FormField>
          <FormField label="Invoice number">
            {(a) => <input {...a} name="invoiceNo" value={draft.invoiceNo} onChange={(e) => set({ invoiceNo: e.target.value })} maxLength={40} placeholder="e.g. PJKT2627000012" className={inputClass()} />}
          </FormField>
          <FormField label="Supplier bill number">
            {(a) => <input {...a} name="supplierInvoiceNo" value={draft.supplierInvoiceNo} onChange={(e) => set({ supplierInvoiceNo: e.target.value })} maxLength={options.limits.supplierInvoiceNo} className={inputClass()} />}
          </FormField>
          <div className="sm:col-span-2">
            <FormField label="Invoice date (from – to)" hint={draft.from ? undefined : "Not limited to any dates."}>
              {() => (
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1"><DateRangePicker from={draft.from} to={draft.to} today={options.today} defaultRange={{ from: options.today, to: options.today }} maxDays={MAX_FRAME_DAYS} onChange={(from, to) => set({ from, to })} /></div>
                  {draft.from && <button type="button" onClick={() => set({ from: "", to: "" })} aria-label="Remove the date limit" title="Remove the date limit" className="grid size-10 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-100"><X className="size-5" aria-hidden /></button>}
                </div>
              )}
            </FormField>
          </div>
          <div className="flex items-end justify-end gap-2 sm:col-span-2">
            <button type="button" onClick={() => { setDraft(initial); setApplied(initial); }} className={`${btnDanger} h-10`}><RotateCcw className="size-4" /> Reset</button>
            <button type="submit" className={`${btnPrimary} h-10`}><Search className="size-4" /> Search</button>
          </div>
        </div>
      </form>

      {notice && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">{notice}</p>}
      <ServerDataTable<PurchaseListRow>
        queryKey="purchase-invoice-list" endpoint="/purchase-invoices" columns={columns} rowKey={(r) => r.id} defaultSort="invoiceDate" defaultDir="desc"
        searchPlaceholder="Search invoice no., supplier, GST no., supplier bill no.…" extra={extra} dense
        emptyTitle={TEXT[stage].empty} emptyHint="No invoice matches these filters." rowClassName={(r) => (r.status === "0" ? "bg-slate-50/70 text-slate-400 [&_td]:line-through [&_td:last-child]:no-underline [&_td:first-child]:no-underline" : undefined)} footer={footer as never}
      />

      <PurchaseInvoicePrint invoiceId={dialog?.kind === "view" ? dialog.row.id : null} onClose={() => setDialog(null)} />
      {dialog?.kind === "activity" && <PurchaseActivityDialog row={dialog.row} onClose={() => setDialog(null)} />}
      {dialog?.kind === "email" && <PurchaseEmailDialog row={dialog.row} onClose={() => setDialog(null)} />}
      {dialog?.kind === "cancel" && <CancelDialog row={dialog.row} onClose={() => setDialog(null)} />}
    </>
  );
}

function CancelDialog({ row, onClose }: { row: PurchaseListRow; onClose: () => void }) {
  const save = useCancelPurchaseInvoice();
  return (
    <Modal open onClose={onClose} size="md" title="Cancel purchase invoice">
      <div className="space-y-4 p-5">
        <p className="flex items-start gap-3 rounded-xl bg-amber-50 p-3.5 text-sm text-amber-900 ring-1 ring-amber-200">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>Invoice <b className="font-mono">{row.invoiceNo}</b> is cancelled and its {row.bookings} duty(ies) go back to <b>Unbilled</b>, so they can be invoiced again. The invoice number is not reused.</span>
        </p>
        {save.isError && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{errorText(save.error)}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
        <button type="button" className={btnOutline} onClick={onClose}>No, keep it</button>
        <button type="button" disabled={save.isPending} onClick={() => save.mutate({ id: row.id }, { onSuccess: onClose })} className={btnDanger}>{save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}Yes, cancel invoice</button>
      </div>
    </Modal>
  );
}
