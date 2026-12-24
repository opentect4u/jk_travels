"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { encodeId } from "@/lib/utils/idToken";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Ban, Download, FileSpreadsheet, History, Loader2, Mail, MapPin, Paperclip, Pencil, Plus, Receipt, RotateCcw, Search, Truck, TriangleAlert, X } from "lucide-react";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { FormField, SearchableSelect, inputClass } from "@/components/admin/form/controls";
import { DateRangePicker } from "@/components/admin/form/DateRangePicker";
import { ActionMenu, type ActionItem } from "@/components/admin/ui/ActionMenu";
import { Modal } from "@/components/admin/ui/Modal";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline, btnPrimary, btnDanger } from "@/components/admin/ui/buttons";
import { InvoiceView } from "@/components/admin/operations/invoice/InvoiceView";
import { DispatchDialog, TrackDialog } from "@/components/admin/operations/invoice/DispatchDialogs";
import { ActivityDialog, AttachmentDialog, EmailDialog } from "@/components/admin/operations/invoice/InvoiceActionDialogs";
import { errorText } from "@/components/admin/booking/upcoming/shared";
import { useCan } from "@/lib/admin/permissions";
import { cityChoices, downloadInvoicePdf, useCancelInvoice, useInvoiceOptions, type InvoiceListRow, type InvoiceListSums, type InvoiceOptions, type InvoiceStage } from "@/lib/admin/salesInvoices";
import { cn } from "@/lib/utils/cn";

const money = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const showDate = (s: string | null) => (s ? s.split("-").reverse().join("-") : "—");

const TEXT: Record<InvoiceStage, { title: string; description: string; empty: string }> = {
  unpaid: { title: "Sales invoice: unpaid", description: "Invoices that still have an amount to be received. Settle them with receipts on Sales – Settlement.", empty: "No unpaid invoice" },
  paid: { title: "Sales invoice: paid", description: "Invoices with nothing left to receive. An invoice that has had receipts applied cannot be edited or cancelled.", empty: "No paid invoice" },
  cancelled: { title: "Sales invoice: cancelled", description: "Invoices that were cancelled, with who cancelled them and when. Their bookings went back to Unbilled and can be billed again.", empty: "No cancelled invoice" },
  all: { title: "Sales invoice: all", description: "Every sales invoice: unpaid, paid and cancelled.", empty: "No invoice" },
};
const TABS: { value: InvoiceStage; label: string }[] = [{ value: "unpaid", label: "Unpaid Invoice" }, { value: "paid", label: "Paid Invoice" }, { value: "cancelled", label: "Cancelled Invoice" }, { value: "all", label: "All Invoices" }];

interface F { status: string; billingFrom: string; customerId: string; divisionId: string; cityId: string; invoiceNo: string; from: string; to: string }
const blank: F = { status: "", billingFrom: "", customerId: "", divisionId: "", cityId: "", invoiceNo: "", from: "", to: "" };
/** Downloads the filtered list (every page) as an Excel file: the screen's stage, filters, search and sort. */
function ExcelButton({ extra }: { extra: Record<string, string> }) {
  const params = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run() {
    setBusy(true); setError("");
    try {
      const qs = new URLSearchParams(extra);
      const search = params.get("q"); if (search) qs.set("search", search);
      const sort = params.get("sort"); if (sort) qs.set("sort", sort);
      const dir = params.get("dir"); if (dir) qs.set("dir", dir);
      const res = await fetch(`/api/sales-invoices/export?${qs.toString()}`, { credentials: "same-origin" });
      if (!res.ok) {
        const body = await res.json().catch(() => null) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? "Could not prepare the download. Please try again.");
      }
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "sales-invoices.xlsx";
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not prepare the download."); } finally { setBusy(false); }
  }
  return (
    <div className="relative">
      <button type="button" onClick={() => void run()} disabled={busy} className={btnPrimary.replace("bg-brand", "bg-emerald-600").replace("hover:bg-brand-dark", "hover:bg-emerald-700")}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <FileSpreadsheet className="size-4" aria-hidden />}{busy ? "Preparing…" : "Download Excel"}
      </button>
      {error && <p role="alert" className="absolute right-0 z-40 mt-2 w-72 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700 shadow ring-1 ring-red-200">{error}</p>}
    </div>
  );
}

const MAX_FRAME_DAYS = 3660;
type DialogKind = "view" | "cancel" | "activity" | "email" | "attachment" | "dispatch" | "track";

function StatusPill({ r }: { r: InvoiceListRow }) {
  const s = r.status === "0" ? { label: "Cancelled", tone: "bg-red-50 text-red-700 ring-red-200" } : r.balance > 0 && r.received <= 0 ? { label: "Unpaid", tone: "bg-amber-50 text-amber-800 ring-amber-200" } : r.balance > 0 ? { label: "Part paid", tone: "bg-sky-50 text-sky-800 ring-sky-200" } : { label: "Paid", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200" };
  return <div className="space-y-1"><span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ring-1", s.tone)}>{s.label}</span>{r.settlementNo && r.status === "1" && <p className="break-all font-mono text-[10px] text-slate-500" title="Settlement">{r.settlementNo}</p>}</div>;
}

/** Operations > Sales - Invoice > Unpaid / Paid / Cancelled / All: the invoices made on Add Sales Invoice. */
export function SalesInvoiceList({ stage }: { stage: InvoiceStage }) {
  const opts = useInvoiceOptions();
  if (opts.isPending) return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" aria-label="Loading" />;
  if (opts.isError || !opts.data) return <p role="alert" className="rounded-2xl bg-white p-8 text-center text-sm font-medium text-red-600 ring-1 ring-slate-200">Could not load the screen. Please refresh the page.</p>;
  return <Screen options={opts.data} stage={stage} />;
}

function Screen({ options, stage }: { options: InvoiceOptions; stage: InvoiceStage }) {
  const can = useCan();
  const router = useRouter();
  const [initial] = useState<F>(() => ({ ...blank, from: options.invoiceDate, to: options.invoiceDate })); // default frame: today
  const [draft, setDraft] = useState<F>(initial); // what is typed
  const [applied, setApplied] = useState<F>(initial); // what the list uses: follows what is typed after a short pause (Search applies it at once)
  useEffect(() => { const t = setTimeout(() => setApplied(draft), 350); return () => clearTimeout(t); }, [draft]);
  const [dialog, setDialog] = useState<{ kind: DialogKind; row: InvoiceListRow } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<number | null>(null);
  const edit = useCallback((r: InvoiceListRow) => { void encodeId("sales-invoice", r.id).then((t) => router.push(`/admin/operations/sales-invoice/${t}/edit`)); }, [router]);
  const download = useCallback((r: InvoiceListRow) => {
    setNotice(null); setDownloading(r.id);
    downloadInvoicePdf(r.id, r.invoiceNo).catch((e: Error) => setNotice(e.message)).finally(() => setDownloading(null));
  }, []);

  const customers = useMemo(() => {
    const seen = new Map<number, string>();
    for (const d of options.divisions) if (!seen.has(d.customerId)) seen.set(d.customerId, d.customerName);
    return [...seen].map(([id, label]) => ({ value: String(id), label }));
  }, [options.divisions]);
  const divisions = useMemo(() => options.divisions.filter((d) => String(d.customerId) === draft.customerId).map((d) => ({ value: String(d.id), label: d.name })), [options.divisions, draft.customerId]);
  const cities = useMemo(() => cityChoices(options, draft.customerId, draft.divisionId), [options, draft.customerId, draft.divisionId]);
  const set = (p: Partial<F>) => setDraft((d) => ({ ...d, ...p }));

  const extra = useMemo((): Record<string, string> => {
    const e: Record<string, string> = { stage };
    for (const [k, v] of Object.entries(applied)) if (v) e[k] = v;
    return e;
  }, [applied, stage]);

  const columns = useMemo((): Column<InvoiceListRow>[] => [
    { key: "status", header: "Status", width: "w-[8%]", cell: (r) => <StatusPill r={r} /> },
    ...(stage === "cancelled" ? [{ key: "cancelled", header: "Cancelled", width: "w-[10%]", cell: (r: InvoiceListRow) => <div className="text-xs leading-snug"><p className="whitespace-nowrap font-semibold text-slate-900">{r.cancelledAt ? `${showDate(r.cancelledAt.slice(0, 10))} ${r.cancelledAt.slice(11)}` : "—"}</p><p className="text-slate-500">{r.cancelledBy ?? ""}</p></div> }] : []),
    { key: "billing", header: "Invoice for", width: "w-[9%]", hideBelow: "lg", cell: (r) => <span title={r.billingLabel} className={cn("inline-block rounded-md px-2 py-0.5 text-xs font-bold", r.billingFrom === "1" ? "bg-sky-50 text-sky-800" : "bg-violet-50 text-violet-800")}>{r.billingFrom === "1" ? "JKT" : "JKE"}</span> },
    { key: "invoiceType", header: "Type", width: "w-[6%]", cell: (r) => <span className={cn("inline-block rounded-md px-2 py-0.5 text-xs font-bold", r.invoiceType === "B2C" ? "bg-violet-50 text-violet-700" : "bg-sky-50 text-sky-700")}>{r.invoiceType}</span> },
    { key: "customer", header: "Customer", sortable: true, width: "w-[12%]", cell: (r) => <span className="font-semibold text-slate-900">{r.customer}</span> },
    { key: "division", header: "Division", sortable: true, hideBelow: "md", width: "w-[11%]", cell: (r) => r.division || "—" },
    { key: "gstin", header: "GST no.", hideBelow: "xl", width: "w-[11%]", cell: (r) => <span className="break-all font-mono text-xs">{r.gstin || "—"}</span> },
    { key: "city", header: "City", hideBelow: "xl", width: "w-[7%]", cell: (r) => r.city || "—" },
    { key: "invoiceNo", header: "Invoice no.", sortable: true, width: "w-[12%]", cell: (r) => <div><p className="break-all font-mono text-xs font-semibold text-slate-900">{r.invoiceNo}</p><p className="text-[11px] text-slate-500">{r.bookings} booking(s)</p></div> },
    { key: "invoiceDate", header: "Invoice date", sortable: true, width: "w-[8%]", cell: (r) => <span className="whitespace-nowrap">{showDate(r.invoiceDate)}</span> },
    { key: "taxable", header: "Taxable amt.", sortable: true, align: "right", hideBelow: "md", width: "w-[8%]", cell: (r) => <span className="tabular-nums">{money(r.taxable)}</span> },
    { key: "tax", header: "GST", sortable: true, align: "right", hideBelow: "md", width: "w-[7%]", cell: (r) => <span className="tabular-nums">{money(r.tax)}</span> },
    { key: "total", header: "Inv. amount", sortable: true, align: "right", width: "w-[9%]", cell: (r) => <span className="font-semibold tabular-nums text-slate-900">{money(r.total)}</span> },
    ...(stage === "cancelled" ? [] : [
      { key: "received", header: "Received", align: "right", hideBelow: "lg", width: "w-[8%]", cell: (r: InvoiceListRow) => <span className="tabular-nums">{r.status === "1" ? money(r.received) : "—"}</span> },
      { key: "balance", header: "Balance", align: "right", hideBelow: "lg", width: "w-[8%]", cell: (r: InvoiceListRow) => <span className={cn("font-semibold tabular-nums", r.balance > 0 ? "text-amber-800" : "text-slate-500")}>{r.status === "1" ? money(r.balance) : "—"}</span> },
    ] as Column<InvoiceListRow>[]),
    {
      key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-28 sm:w-32",
      cell: (r) => {
        const live = r.status === "1", open = live && r.payable > 0 && !r.settled; // open = unpaid and live: it can still be edited / cancelled
        const at = (kind: DialogKind) => () => setDialog({ kind, row: r });
        const items: ActionItem[] = [
          { label: "View Activity", icon: <History className="size-4" />, onSelect: at("activity"), perm: { page: "sales-invoices", op: "view" } },
          { label: "Print & View", icon: <Receipt className="size-4" />, onSelect: at("view"), perm: { page: "sales-invoices", op: "view" } },
          { label: downloading === r.id ? "Preparing PDF…" : "Download", icon: <Download className="size-4" />, onSelect: () => download(r), disabled: downloading === r.id, perm: { page: "sales-invoices", op: "view" } },
        ];
        if (live) items.push({ label: "Email", icon: <Mail className="size-4" />, onSelect: at("email"), perm: { page: "sales-invoices", op: "email" } });
        if (live && r.balance > 0) {
          items.push({ label: "Dispatch", icon: <Truck className="size-4" />, onSelect: at("dispatch"), perm: { page: "sales-invoices", op: "dispatch" } });
          items.push({ label: "Track", icon: <MapPin className="size-4" />, onSelect: at("track"), perm: { page: "sales-invoices", op: "view" } });
        }
        if (open) items.push({ label: "Edit", icon: <Pencil className="size-4" />, onSelect: () => edit(r), perm: { page: "sales-invoices", op: "edit" } });
        if (open) items.push({ label: "Cancel", icon: <Ban className="size-4" />, onSelect: at("cancel"), perm: { page: "sales-invoices", op: "cancel" }, danger: true });
        items.push({ label: "Attachment", icon: <Paperclip className="size-4" />, onSelect: at("attachment"), perm: { page: "sales-invoices", op: "view" } });
        return <div className="flex justify-end"><ActionMenu items={items} label="Action" ariaLabel={`Actions for invoice ${r.invoiceNo}`} /></div>;
      },
    },
  ], [stage, downloading, download, edit]);

  // the closing row: the totals of the WHOLE filtered list (every page), cancelled invoices not counted
  const footer = useMemo(() => function Footer(data: { sums?: InvoiceListSums }) {
    const s = data.sums;
    if (!s) return null;
    const lead = columns.findIndex((c) => c.key === "taxable");
    const dead = stage === "cancelled"; // cancelled invoices are not counted: nothing to total
    if (dead) return null;
    return (
      <tr className="text-sm font-bold text-slate-900">
        <td colSpan={Math.max(lead, 1)} className="px-3 py-3 text-right">Total (all pages{stage === "all" ? ", cancelled not counted" : ""})</td>
        <td className="hidden px-3 py-3 text-right tabular-nums md:table-cell">{money(s.taxable)}</td>
        <td className="hidden px-3 py-3 text-right tabular-nums md:table-cell">{money(s.tax)}</td>
        <td className="px-3 py-3 text-right tabular-nums">{money(s.amount)}</td>
        <td className="hidden px-3 py-3 text-right tabular-nums lg:table-cell">{money(s.received)}</td>
        <td className="hidden px-3 py-3 text-right tabular-nums lg:table-cell">{money(s.balance)}</td>
        <td />
      </tr>
    );
  }, [columns, stage]);

  return (
    <>
      <PageHeader
        title={TEXT[stage].title} description={TEXT[stage].description}
        actions={<div className="flex flex-wrap items-center gap-2"><ExcelButton extra={extra} />{can("sales-invoices", "add") && <Link href="/admin/operations/sales-invoice/new" className={btnPrimary}><Plus className="size-4" /> Add sales invoice</Link>}</div>}
      />
      <nav aria-label="Invoice stage" className="mb-4 grid rounded-2xl bg-white p-1.5 ring-1 ring-slate-200" style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}>
        {TABS.map((t) => (
          <Link key={t.value} href={`/admin/operations/sales-invoice/${t.value}`} aria-current={stage === t.value ? "page" : undefined}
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
          <FormField label="Invoice from">
            {(a) => <SearchableSelect {...a} name="billingFrom" value={draft.billingFrom} onChange={(v) => set({ billingFrom: v })} options={[{ value: "", label: "All" }, ...options.billingFrom.map((b) => ({ value: b.value, label: b.label }))]} placeholder="All" />}
          </FormField>
          <FormField label="Company">
            {(a) => <SearchableSelect {...a} name="customerId" value={draft.customerId} onChange={(v) => set({ customerId: v, divisionId: "", cityId: "" })} options={[{ value: "", label: "All companies" }, ...customers]} placeholder="All companies" />}
          </FormField>
          <FormField label="Division">
            {(a) => <SearchableSelect {...a} name="divisionId" value={draft.divisionId} onChange={(v) => set({ divisionId: v, cityId: "" })} options={[{ value: "", label: "All divisions" }, ...divisions]} disabled={!draft.customerId} placeholder={draft.customerId ? "All divisions" : "Choose a company first"} />}
          </FormField>
          <FormField label="City">
            {(a) => <SearchableSelect {...a} name="cityId" value={draft.cityId} onChange={(v) => set({ cityId: v })} options={[{ value: "", label: "All cities" }, ...cities]} placeholder="All cities" />}
          </FormField>
          <FormField label="Invoice number">
            {(a) => <input {...a} name="invoiceNo" value={draft.invoiceNo} onChange={(e) => set({ invoiceNo: e.target.value })} maxLength={40} placeholder="e.g. JKT2627000012" className={inputClass()} />}
          </FormField>
          <div className="sm:col-span-2">
            <FormField label="Invoice date (from – to)" hint={draft.from ? undefined : "Not limited to any dates."}>
              {() => (
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1"><DateRangePicker from={draft.from} to={draft.to} today={options.invoiceDate} defaultRange={{ from: options.invoiceDate, to: options.invoiceDate }} maxDays={MAX_FRAME_DAYS} onChange={(from, to) => set({ from, to })} /></div>
                  {draft.from && <button type="button" onClick={() => set({ from: "", to: "" })} aria-label="Remove the date limit" title="Remove the date limit" className="grid size-10 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-100"><X className="size-5" aria-hidden /></button>}
                </div>
              )}
            </FormField>
          </div>
          <div className="flex items-end justify-end gap-2 sm:col-span-2 xl:col-span-1">
            <button type="button" onClick={() => { setDraft(initial); setApplied(initial); }} className={cn(btnDanger, "h-10")}><RotateCcw className="size-4" /> Reset</button>
            <button type="submit" className={cn(btnPrimary, "h-10")}><Search className="size-4" /> Search</button>
          </div>
        </div>
      </form>

      {notice && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">{notice}</p>}
      <ServerDataTable<InvoiceListRow>
        queryKey="sales-invoice-list" endpoint="/sales-invoices" columns={columns} rowKey={(r) => r.id} defaultSort="invoiceDate" defaultDir="desc"
        searchPlaceholder="Search invoice no., customer, division, GST no., P.O. no.…" extra={extra} dense
        emptyTitle={TEXT[stage].empty} emptyHint="No invoice matches these filters." rowClassName={(r) => (r.status === "0" ? "bg-slate-50/70 text-slate-400 [&_td]:line-through [&_td:last-child]:no-underline [&_td:first-child]:no-underline" : undefined)} footer={footer as never}
      />

      <InvoiceView invoiceId={dialog?.kind === "view" ? dialog.row.id : null} onClose={() => setDialog(null)} />
      {dialog?.kind === "cancel" && <CancelInvoiceDialog row={dialog.row} onClose={() => setDialog(null)} />}
      {dialog?.kind === "activity" && <ActivityDialog row={dialog.row} onClose={() => setDialog(null)} />}
      {dialog?.kind === "email" && <EmailDialog row={dialog.row} onClose={() => setDialog(null)} />}
      {dialog?.kind === "dispatch" && <DispatchDialog row={dialog.row} onClose={() => setDialog(null)} />}
      {dialog?.kind === "track" && <TrackDialog row={dialog.row} onClose={() => setDialog(null)} />}
      {dialog?.kind === "attachment" && <AttachmentDialog row={dialog.row} onClose={() => setDialog(null)} />}
    </>
  );
}

function CancelInvoiceDialog({ row, onClose }: { row: InvoiceListRow; onClose: () => void }) {
  const save = useCancelInvoice();
  return (
    <Modal open onClose={onClose} size="md" title="Cancel invoice">
      <div className="space-y-4 p-5">
        <p className="flex items-start gap-3 rounded-xl bg-amber-50 p-3.5 text-sm text-amber-900 ring-1 ring-amber-200">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>Invoice <b className="font-mono">{row.invoiceNo}</b> is cancelled and its {row.bookings} booking(s) go back to <b>Unbilled</b>, so they can be billed again. The invoice number is not reused.</span>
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
