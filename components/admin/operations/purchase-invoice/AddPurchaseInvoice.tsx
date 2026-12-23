"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowUp, CheckCircle2, FilePlus2, FileText, Loader2, Receipt, Save, Undo2 } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { ApiError } from "@/lib/api/client";
import { type PurchaseDraft, type PurchaseFilters as Filters, type PurchaseOptions, type SavedPurchaseInvoice, usePurchaseDraft, usePurchaseOptions, usePurchaseSearch, useSavePurchaseInvoice } from "@/lib/admin/purchaseInvoices";
import type { Extra } from "@/lib/admin/salesInvoices";
import { AddRowBar, InvoiceLines, newExtra } from "../invoice/InvoiceLines";
import { type Edits, type RowEdit, inr, showDate } from "../invoice/invoiceMath";
import { PurchaseBookings } from "./PurchaseBookings";
import { PurchaseFilters } from "./PurchaseFilters";
import { type PurchaseMeta, PurchaseParties } from "./PurchaseParties";
import { PurchaseTotals } from "./PurchaseTotals";
import { totalsOf } from "./purchaseInvoiceMath";

type Errors = Record<string, string>;
const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");
const BILLED = "/admin/operations/purchase-duties/billed";
const UNPAID = "/admin/operations/purchase-invoice/unpaid";

/** /admin/operations/purchase-invoice/new : same three steps as the sales invoice: find the duties, tick them, then check / edit the invoice (rates, extra rows, GST, TDS) and save. */
export function AddPurchaseInvoice() {
  const { data: options, error, isPending, refetch } = usePurchaseOptions();
  if (isPending) return <div className="space-y-4" aria-busy aria-label="Loading">{[0, 1].map((i) => <div key={i} className="h-48 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />)}</div>;
  if (error || !options) return (
    <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
      <AlertTriangle className="size-8 text-amber-500" /><p className="text-sm text-slate-600">{errorText(error)}</p><button type="button" onClick={() => void refetch()} className={btnOutline}>Try again</button>
    </div>
  );
  return <Screen options={options} />;
}

function Screen({ options }: { options: PurchaseOptions }) {
  const blank = useMemo<Filters>(() => ({ supplierId: "", cityId: "", from: options.from, to: options.to }), [options.from, options.to]);
  const blankMeta = useMemo<PurchaseMeta>(() => ({ invoiceDate: options.today, supplierInvoiceNo: "", supplierInvoiceDate: "", file: null }), [options.today]);
  const [filters, setFilters] = useState<Filters>(blank);
  const [filterErrors, setFilterErrors] = useState<Errors>({});
  const [submitted, setSubmitted] = useState<Filters | null>(null);
  const search = usePurchaseSearch(submitted);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [showPicker, setShowPicker] = useState(true);

  const [draft, setDraft] = useState<PurchaseDraft | null>(null);
  const [meta, setMeta] = useState<PurchaseMeta>(blankMeta);
  const [edits, setEdits] = useState<Edits>({});
  const [guestNames, setGuestNames] = useState<Record<number, string>>({});
  const [extras, setExtras] = useState<Extra[]>([]);
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [banner, setBanner] = useState("");
  const [saved, setSaved] = useState<SavedPurchaseInvoice | null>(null);

  const make = usePurchaseDraft();
  const save = useSavePurchaseInvoice();
  const editorRef = useRef<HTMLDivElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  const rows = search.data?.rows ?? [];
  const dirty = draft !== null && (Object.keys(edits).length > 0 || notes !== "" || meta.supplierInvoiceNo !== "" || meta.file !== null);
  const { totals, amounts } = useMemo(() => totalsOf(draft?.blocks ?? [], edits, extras), [draft, edits, extras]);

  const clearWork = () => { setDraft(null); setEdits({}); setGuestNames({}); setExtras([]); setNotes(""); setErrors({}); setBanner(""); setSelected(new Set()); setMeta(blankMeta); };

  // ---- step 1 ----
  const doSearch = () => {
    const e: Errors = {};
    if (!filters.supplierId) e.supplierId = "Choose the supplier.";
    if (!filters.cityId) e.cityId = "Choose the city.";
    if (filters.from && filters.to && filters.to < filters.from) e.to = "The to date is before the from date.";
    setFilterErrors(e);
    if (Object.keys(e).length) { (document.querySelector(`[name="${Object.keys(e)[0]}"]`) as HTMLElement | null)?.focus(); return; }
    if (draft && dirty && !window.confirm("Searching again clears the invoice you are working on. Continue?")) return;
    clearWork(); setShowPicker(true); setSubmitted({ ...filters });
  };
  const reset = () => {
    if (draft && dirty && !window.confirm("This clears the invoice you are working on. Continue?")) return;
    setFilters(blank); setFilterErrors({}); setSubmitted(null); clearWork();
  };

  // ---- step 2 -> 3 ----
  const toggle = (id: number) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = (all: boolean) => setSelected((s) => { const n = new Set(s); for (const r of rows) { if (all) n.add(r.id); else n.delete(r.id); } return n; });
  const buildDraft = async () => {
    if (!submitted || !selected.size) return;
    setBanner("");
    try {
      const ids = [...rows.filter((r) => selected.has(r.id)).map((r) => r.id), ...[...selected].filter((id) => !rows.some((r) => r.id === id))];
      const d = await make.mutateAsync({ supplierId: submitted.supplierId, cityId: submitted.cityId, bookingIds: ids });
      // the GST / TDS rows of the supplier's address are proposed once; after that the user's own rows stay as they are
      if (draft === null) { setExtras(d.header.defaultExtras.map((x) => newExtra(x.kind, { description: x.description, percent: String(x.percent) }))); setMeta((m) => ({ ...m, invoiceDate: d.header.invoiceDate })); }
      setDraft(d);
      setShowPicker(false);
      setTimeout(() => editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    } catch (e) { setBanner(errorText(e)); }
  };
  const addBooking = () => { setShowPicker(true); setTimeout(() => pickerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60); };
  const removeBooking = (id: number) => {
    setDraft((d) => (d ? { ...d, blocks: d.blocks.filter((b) => b.id !== id) } : d));
    setSelected((s) => { const n = new Set(s); n.delete(id); return n; });
  };

  // ---- editing ----
  const editRow = (id: number, key: string, patch: RowEdit) => setEdits((e) => ({ ...e, [id]: { ...e[id], [key]: { ...e[id]?.[key], ...patch } } }));
  const addExtras = (x: Extra[]) => {
    if (extras.length + x.length > options.limits.maxExtraRows) { setBanner(`At most ${options.limits.maxExtraRows} extra rows are allowed on one invoice.`); return; }
    if (x.some((e) => e.kind === "tds") && extras.some((e) => e.kind === "tds")) { setBanner("Only one TDS row is allowed."); return; }
    setExtras((e) => [...e, ...x]);
  };

  // ---- save ----
  const submit = async () => {
    if (!draft || !submitted) return;
    setBanner(""); setErrors({});
    if (totals.error) { setBanner(totals.error); return; }
    try {
      const r = await save.mutateAsync({
        supplierId: submitted.supplierId, cityId: submitted.cityId, invoiceDate: meta.invoiceDate, supplierInvoiceNo: meta.supplierInvoiceNo, supplierInvoiceDate: meta.supplierInvoiceDate, notes, file: meta.file,
        bookings: draft.blocks.map((b) => ({ id: b.id, guestName: guestNames[b.id] || undefined, rows: edits[b.id] ?? {} })),
        extras: extras.map(({ uid, ...x }) => { void uid; return x; }),
      });
      setSaved(r);
      topRef.current?.scrollIntoView({ behavior: "smooth" });
    } catch (e) {
      const f = e instanceof ApiError ? e.fields : {};
      setErrors(f);
      setBanner(e instanceof ApiError && Object.keys(f).length ? (f.extras ?? f.bookings ?? "Please correct the highlighted fields.") : errorText(e));
      const first = Object.keys(f)[0];
      setTimeout(() => (first ? (document.querySelector(`[name="${first}"]`) as HTMLElement | null) : null)?.focus() ?? topRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  };

  const startAgain = () => { setSaved(null); setFilters(blank); setFilterErrors({}); setSubmitted(null); clearWork(); setShowPicker(true); };

  if (saved) {
    return (
      <div ref={topRef} className="mx-auto grid max-w-xl place-items-center gap-4 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
        <span className="grid size-16 place-items-center rounded-full bg-emerald-50 text-emerald-600"><CheckCircle2 className="size-9" /></span>
        <div>
          <h2 className="text-xl font-bold text-slate-900">Purchase invoice {saved.invoiceNo} saved</h2>
          <p className="mt-1 text-sm text-slate-500">{saved.bookings} duty(ies) are now billed. Invoice value ₹ {inr(saved.total)}{saved.tds > 0 ? ` · TDS ₹ ${inr(saved.tds)}` : ""} · payable ₹ {inr(saved.payable)}.</p>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <button type="button" onClick={startAgain} className={btnPrimary}><FilePlus2 className="size-4" /> Create another invoice</button>
          <Link href={UNPAID} className={btnOutline}><FileText className="size-4" /> Unpaid invoices</Link>
          <Link href={BILLED} className={btnOutline}><Receipt className="size-4" /> View billed duties</Link>
        </div>
      </div>
    );
  }

  return (
    <div ref={topRef} className="space-y-5 pb-24">
      <PageHeader title="Add Purchase Invoice" description="Pick the supplier's closed duties, check the amounts, change the GST / TDS or add discounts if needed, enter the supplier's bill details and save." />

      <PurchaseFilters options={options} value={filters} onChange={setFilters} errors={filterErrors} onSearch={doSearch} onReset={reset} busy={search.isFetching} />

      {submitted && (
        <div ref={pickerRef} className="scroll-mt-24">
          {search.isFetching ? <div className="h-40 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" aria-busy />
            : search.error ? <div role="alert" className="rounded-2xl bg-red-50 px-5 py-4 text-sm font-medium text-red-700 ring-1 ring-red-200">{errorText(search.error)}</div>
            : showPicker || !draft ? <PurchaseBookings rows={rows} capped={search.data?.capped ?? false} max={search.data?.max ?? 0} selected={selected} onToggle={toggle} onToggleAll={toggleAll} onContinue={() => void buildDraft()} continuing={make.isPending} hasDraft={draft !== null} />
            : (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-5 py-3.5 ring-1 ring-slate-200">
                <CheckCircle2 className="size-5 text-emerald-600" /><p className="mr-auto text-sm text-slate-700"><b>{draft.blocks.length}</b> duty(ies) are on this invoice.</p>
                <button type="button" onClick={addBooking} className={btnOutline}><Undo2 className="size-4" /> Change selection</button>
              </div>
            )}
        </div>
      )}
      {banner && !draft && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">{banner}</p>}

      {draft && (
        <div ref={editorRef} className="scroll-mt-24 space-y-5">
          <div className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><FileText className="size-[18px]" /></span>
            <div><h2 className="text-base font-bold text-slate-900">3. Invoice</h2><p className="text-xs text-slate-500">{draft.header.supplier.name} · {draft.header.address.city}</p></div>
          </div>
          {banner && <div role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{banner}</div>}
          <PurchaseParties header={draft.header} meta={meta} onMeta={(p) => setMeta((m) => ({ ...m, ...p }))} errors={errors} today={options.today} maxBillNo={options.limits.maxLength.supplierInvoiceNo} />

          <section className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200 sm:p-5">
            <AddRowBar purchase onAdd={addExtras} onAddBooking={addBooking} presets={options.gstPresets} />
            <InvoiceLines guestNames={guestNames} onGuest={(id, v) => setGuestNames((g) => ({ ...g, [id]: v }))} blocks={draft.blocks} edits={edits} onEdit={editRow} onRemoveBooking={removeBooking}
              extras={extras} amounts={amounts} onExtra={(uid, p) => setExtras((xs) => xs.map((x) => (x.uid === uid ? { ...x, ...p } : x)))} onDeleteExtra={(uid) => setExtras((xs) => xs.filter((x) => x.uid !== uid))} errors={errors} maxDesc={options.limits.maxLength.description} />
            {extras.length > 4 && <AddRowBar purchase onAdd={addExtras} onAddBooking={addBooking} presets={options.gstPresets} />}
            {errors.extras && <p role="alert" className="text-sm font-medium text-red-600">{errors.extras}</p>}
            <div className="grid gap-5 pt-2 lg:grid-cols-2">
              <label className="text-sm"><span className="mb-1.5 block font-semibold text-slate-800">Notes <span className="font-normal text-slate-500">(optional)</span></span>
                <textarea name="notes" value={notes} maxLength={options.limits.maxLength.notes} onChange={(e) => setNotes(e.target.value)} rows={4} placeholder="Anything to mention on the invoice, e.g. bank details or a remark" className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20" />
                {errors.notes && <span role="alert" className="mt-1 block text-xs font-medium text-red-600">{errors.notes}</span>}
              </label>
              <PurchaseTotals totals={totals} extras={extras} amounts={amounts} />
            </div>
            {totals.error && <p role="alert" className="text-right text-sm font-medium text-red-600">{totals.error}</p>}
          </section>

          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
            <div className="mx-auto flex max-w-[1800px] flex-wrap items-center gap-3">
              <p className="mr-auto text-sm text-slate-600"><b className="text-slate-900">{draft.blocks.length}</b> duty(ies) · invoice value <b className="text-slate-900">₹ {inr(totals.invoiceTotal)}</b>{totals.tds > 0 && <> · payable <b className="text-slate-900">₹ {inr(totals.payable)}</b></>} · dated {showDate(meta.invoiceDate)}</p>
              <button type="button" onClick={() => topRef.current?.scrollIntoView({ behavior: "smooth" })} className={btnOutline}><ArrowUp className="size-4" /> Top</button>
              <button type="button" onClick={() => void submit()} disabled={save.isPending || Boolean(totals.error)} className={btnPrimary}>{save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save invoice</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
