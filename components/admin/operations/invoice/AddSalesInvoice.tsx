"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowUp, CheckCircle2, FilePlus2, FileText, Loader2, Save, SearchX, Undo2 } from "lucide-react";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { ApiError } from "@/lib/api/client";
import { type BookingRow, type EditData, type Extra, type Filters, type BillGuest, type InvoiceDraft, type InvoiceType, type SavedInvoice, showGuest, useEditData, useEditPreview, useInvoiceDraft, useInvoiceOptions, useInvoiceSearch, useSaveInvoice, useUpdateInvoice } from "@/lib/admin/salesInvoices";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { InvoiceBookings } from "./InvoiceBookings";
import { InvoiceFilters } from "./InvoiceFilters";
import { AddRowBar, InvoiceLines, newExtra } from "./InvoiceLines";
import { BillToDialog, type BillTo } from "./BillToDialog";
import { InvoiceParties, type Meta } from "./InvoiceParties";
import { InvoiceTotals } from "./InvoiceTotals";
import { type Edits, type RowEdit, gstPlan, inr, showDate, totalsOf, withTaxes } from "./invoiceMath";

type Errors = Record<string, string>;
const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");
const BILLED = "/admin/operations/sales-duties/billed";
const UNPAID = "/admin/operations/sales-invoice/unpaid";

/** /admin/operations/sales-invoice/new : search the closed duties, tick the bookings, check the invoice (rates, extra rows, taxes) and save. */
export function AddSalesInvoice() {
  const { data: options, error, isPending, refetch } = useInvoiceOptions();
  if (isPending) return <div className="space-y-4" aria-busy aria-label="Loading">{[0, 1].map((i) => <div key={i} className="h-48 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />)}</div>;
  if (error || !options) return (
    <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
      <AlertTriangle className="size-8 text-amber-500" /><p className="text-sm text-slate-600">{errorText(error)}</p><button type="button" onClick={() => void refetch()} className={btnOutline}>Try again</button>
    </div>
  );
  return <Screen options={options} />;
}

/** /admin/operations/sales-invoice/[token]/edit : the Add screen opened on a saved invoice: its data, rows and extra rows as saved; bookings can be added or taken off. */
export function EditSalesInvoice() {
  const { token } = useParams<{ token: string }>();
  const decoded = useDecodedId("sales-invoice", token);
  const opts = useInvoiceOptions();
  const q = useEditData(decoded.id);
  useBreadcrumbLabel(`/admin/operations/sales-invoice/${token}`, q.data?.invoiceNo);
  if (decoded.status === "loading" || opts.isPending || (decoded.status === "ready" && q.isPending)) return <div className="space-y-4" aria-busy aria-label="Loading">{[0, 1].map((i) => <div key={i} className="h-48 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />)}</div>;
  if (decoded.status === "invalid" || q.isError || opts.isError || !q.data || !opts.data || decoded.id === null) {
    return (
      <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
        <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><SearchX className="size-7" /></span>
        <h2 className="text-lg font-bold text-slate-900">This invoice cannot be edited</h2>
        <p className="max-w-sm text-sm text-slate-500">{decoded.status === "invalid" ? "The address is not valid." : errorText(q.error ?? opts.error)}</p>
        <Link href={UNPAID} className={btnOutline}>Back to the invoices</Link>
      </div>
    );
  }
  return <Screen options={opts.data} edit={{ id: decoded.id, data: q.data }} />;
}

type Editing = { id: number; data: EditData };

function Screen({ options, edit }: { options: NonNullable<ReturnType<typeof useInvoiceOptions>["data"]>; edit?: Editing }) {
  const E = edit?.data;
  const blank = useMemo<Filters>(() => (E ? E.filters : { billingFrom: "", customerId: "", divisionId: "", cityId: "", groupId: "", guestId: "", from: "", to: "" }), [E]);
  const [filters, setFilters] = useState<Filters>(blank);
  const [filterErrors, setFilterErrors] = useState<Errors>({});
  const [submitted, setSubmitted] = useState<Filters | null>(E ? E.filters : null);
  const search = useInvoiceSearch(submitted, edit?.id);
  const [selected, setSelected] = useState<Set<number>>(new Set(E?.bookingIds ?? []));
  const [showPicker, setShowPicker] = useState(!E);

  const [draft, setDraft] = useState<InvoiceDraft | null>(E ? E.draft : null);
  const [meta, setMeta] = useState<Meta>(E ? E.meta : { addressId: 0, invoiceDate: options.invoiceDate, dueDate: "", periodFrom: "", periodTo: "", poNumber: "" });
  const [edits, setEdits] = useState<Edits>(E?.edits ?? {});
  const [guestNames, setGuestNames] = useState<Record<number, string>>(E?.guestNames ?? {});
  const [extras, setExtras] = useState<Extra[]>(() => (E ? E.extras.map((x) => newExtra(x.kind, x)) : []));
  const [notes, setNotes] = useState(E?.notes ?? "");
  // editing: who is billed. Starts as saved; "Change bill to" may pick another company / division / address (the bookings keep their own customer)
  const [bill, setBill] = useState<BillTo | null>(E ? { customerId: E.billTo.customerId, divisionId: E.billTo.divisionId, customer: E.draft.header.customer, addresses: E.draft.header.addresses } : null);
  const [billDialog, setBillDialog] = useState(false);
  const [invoiceType, setInvoiceType] = useState<InvoiceType>(E?.invoiceType ?? "B2B");
  const [guest, setGuest] = useState<BillGuest | null>(E?.draft.header.guest ? showGuest(E.draft.header.guest) : null);
  const [billingFrom, setBillingFrom] = useState(E?.filters.billingFrom ?? ""); // editing: the company the invoice is issued by
  const [errors, setErrors] = useState<Errors>({});
  const [banner, setBanner] = useState("");
  const [saved, setSaved] = useState<SavedInvoice | null>(null);

  const makeNew = useInvoiceDraft();
  const makeEdit = useEditPreview(edit?.id ?? 0);
  const make = edit ? makeEdit : makeNew;
  const saveNew = useSaveInvoice();
  const saveEdit = useUpdateInvoice(edit?.id ?? 0);
  const save = edit ? saveEdit : saveNew;
  const editorRef = useRef<HTMLDivElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  const rows: BookingRow[] = search.data?.rows ?? [];
  const dirty = draft !== null && (Object.keys(edits).length > 0 || extras.length > 0 || meta.poNumber !== "" || meta.dueDate !== "" || notes !== "");

  // the taxes follow the bill-to address (CGST + SGST in West Bengal, IGST elsewhere, none when GST is not applicable to it) and cannot be added or removed by hand
  const addressList = edit && bill ? bill.addresses : draft?.header.addresses ?? [];
  const taxAddress = addressList.find((a) => a.id === meta.addressId) ?? addressList[0] ?? null;
  const gst = useMemo(() => gstPlan(taxAddress, options), [taxAddress, options]);
  const shownExtras = useMemo(() => withTaxes(extras, gst.taxes), [extras, gst]);
  const { totals, amounts } = useMemo(() => totalsOf(draft?.blocks ?? [], () => gst.applicable, edits, shownExtras), [draft, edits, shownExtras, gst]);

  // ---- step 1 ----
  const doSearch = () => {
    const e: Errors = {};
    if (!filters.billingFrom) e.billingFrom = "Choose the billing company.";
    if (!filters.customerId) e.customerId = "Choose the customer.";
    if (!filters.divisionId) e.divisionId = "Choose the division.";
    if (!filters.cityId) e.cityId = "Choose the city.";
    if (filters.from && filters.to && filters.to < filters.from) e.to = "The to date is before the from date.";
    setFilterErrors(e);
    if (Object.keys(e).length) { (document.querySelector(`[name="${Object.keys(e)[0]}"]`) as HTMLElement | null)?.focus(); return; }
    if (edit) { setShowPicker(true); setSubmitted({ ...filters }); return; } // editing: the invoice stays as it is, only the list of duties changes
    if (draft && dirty && !window.confirm("Searching again clears the invoice you are working on. Continue?")) return;
    setDraft(null); setEdits({}); setGuestNames({}); setExtras([]); setNotes(""); setErrors({}); setBanner("");
    setSelected(new Set()); setShowPicker(true); setSubmitted({ ...filters }); setGuest(null);
  };
  // adding: the list loads by itself whenever the four required filters are chosen and again on every change; clearing a required one hides it
  useEffect(() => {
    if (edit) return;
    const ok = Boolean(filters.billingFrom && filters.customerId && filters.divisionId && filters.cityId) && !(filters.from && filters.to && filters.to < filters.from);
    const same = submitted !== null && (Object.keys(filters) as (keyof Filters)[]).every((k) => submitted[k] === filters[k]);
    if ((ok && same) || (!ok && !submitted)) return;
    const timer = setTimeout(() => {
      const core: (keyof Filters)[] = ["billingFrom", "customerId", "divisionId", "cityId"];
      const identityChanged = !ok || !submitted || core.some((k) => submitted[k] !== filters[k]);
      if (identityChanged && submitted && draft) {
        if (dirty && !window.confirm("Changing the billing company, customer, division or city clears the invoice you are working on. Continue?")) { setFilters(submitted); return; }
        setDraft(null); setEdits({}); setGuestNames({}); setExtras([]); setNotes(""); setErrors({}); setBanner(""); setGuest(null);
      }
      if (identityChanged) setSelected(new Set());
      setFilterErrors({});
      setSubmitted(ok ? { ...filters } : null);
      if (ok && (identityChanged || !draft)) setShowPicker(true);
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);
  const reset = () => {
    if (edit) { setFilters(blank); setFilterErrors({}); setSubmitted({ ...blank }); setShowPicker(true); return; }
    if (draft && dirty && !window.confirm("This clears the invoice you are working on. Continue?")) return;
    setFilters(blank); setFilterErrors({}); setSubmitted(null); setSelected(new Set()); setDraft(null); setGuest(null); setEdits({}); setGuestNames({}); setExtras([]); setNotes(""); setErrors({}); setBanner("");
  };

  // ---- step 2 -> 3 ----
  const toggle = (id: number) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const free = (r: BookingRow) => !r.onInvoice || r.own; // a booking billed on another invoice cannot be ticked
  const toggleAll = (all: boolean) => setSelected((s) => { const n = new Set(s); for (const r of rows.filter(free)) { if (all) n.add(r.id); else n.delete(r.id); } return n; });
  const buildDraft = async () => {
    if (!submitted || !selected.size) return;
    setBanner("");
    try {
      // the ticked bookings in list order, then any ticked in an earlier search that this list no longer shows
      const ids = [...rows.filter((r) => selected.has(r.id)).map((r) => r.id), ...[...selected].filter((id) => !rows.some((r) => r.id === id))];
      const d = edit ? await makeEdit.mutateAsync({ bookingIds: ids }) : await makeNew.mutateAsync({ filters: submitted, bookingIds: ids });
      const first = draft === null;
      setDraft(d);
      if (d.header.guest && (first || !guest)) setGuest(showGuest(d.header.guest));
      if (first) setMeta({ addressId: d.header.addressId, invoiceDate: options.invoiceDate, dueDate: "", periodFrom: d.header.periodFrom, periodTo: d.header.periodTo, poNumber: "" });
      else if (!edit) setMeta((m) => ({ ...m, addressId: d.header.addresses.some((a) => a.id === m.addressId) ? m.addressId : d.header.addressId }));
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
    setExtras((e) => [...e, ...x]);
  };

  // ---- save ----
  const submit = async () => {
    if (!draft || !submitted) return;
    setBanner(""); setErrors({});
    if (totals.error) { setBanner(totals.error); return; }
    try {
      const payload = {
        ...submitted, invoiceType, ...(invoiceType === "B2C" && guest ? { guest } : {}), ...(edit && bill ? { billingFrom, billCustomerId: bill.customerId, billDivisionId: bill.divisionId } : {}), addressId: meta.addressId, invoiceDate: meta.invoiceDate, dueDate: meta.dueDate, periodFrom: meta.periodFrom, periodTo: meta.periodTo, poNumber: meta.poNumber, notes,
        bookings: draft.blocks.map((b) => ({ id: b.id, taxable: true, guestName: guestNames[b.id] || undefined, rows: edits[b.id] ?? {} })),
        extras: extras.map(({ uid, ...x }) => { void uid; return x; }),
      };
      const r = edit ? await saveEdit.mutateAsync(payload) : await saveNew.mutateAsync(payload);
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

  const startAgain = () => {
    setSaved(null); setFilters(blank); setSubmitted(null); setSelected(new Set()); setDraft(null); setEdits({}); setGuestNames({}); setExtras([]); setNotes(""); setErrors({}); setBanner(""); setShowPicker(true);
    setMeta({ addressId: 0, invoiceDate: options.invoiceDate, dueDate: "", periodFrom: "", periodTo: "", poNumber: "" });
    setGuest(null);
  };

  if (saved) {
    return (
      <div ref={topRef} className="mx-auto grid max-w-xl place-items-center gap-4 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
        <span className="grid size-16 place-items-center rounded-full bg-emerald-50 text-emerald-600"><CheckCircle2 className="size-9" /></span>
        <div>
          <h2 className="text-xl font-bold text-slate-900">Invoice {saved.invoiceNo} {edit ? "updated" : "saved"}</h2>
          <p className="mt-1 text-sm text-slate-500">{saved.bookings} booking(s) {edit ? "are on the invoice" : "are now billed"}. Invoice value ₹ {inr(saved.total)}{saved.payable !== saved.total ? ` · payable ₹ ${inr(saved.payable)}` : ""}.</p>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          {edit ? <Link href={UNPAID} className={btnPrimary}><FileText className="size-4" /> Back to the invoices</Link> : <button type="button" onClick={startAgain} className={btnPrimary}><FilePlus2 className="size-4" /> Create another invoice</button>}
          <Link href={BILLED} className={btnOutline}><FileText className="size-4" /> View billed duties</Link>
        </div>
      </div>
    );
  }

  return (
    <div ref={topRef} className="space-y-5 pb-24">
      <PageHeader title={edit ? `Edit Sales Invoice ${E?.invoiceNo ?? ""}` : "Add Sales Invoice"} description={edit ? "Everything saved on this invoice is here: change any row, rate, tax or detail, add duties or take bookings off, and save. The invoice number stays the same." : "Pick the closed duties of one customer division, check the amounts, add taxes or discounts if needed, and save."} />

      <InvoiceFilters options={options} value={filters} onChange={setFilters} errors={filterErrors} onSearch={doSearch} onReset={reset} busy={search.isFetching} locked={Boolean(edit)} invoiceType={invoiceType} onInvoiceType={setInvoiceType} auto={!edit} />

      {submitted && (
        <div ref={pickerRef} className="scroll-mt-24">
          {search.isFetching ? <div className="h-40 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" aria-busy />
            : search.error ? <div role="alert" className="rounded-2xl bg-red-50 px-5 py-4 text-sm font-medium text-red-700 ring-1 ring-red-200">{errorText(search.error)}</div>
            : showPicker || !draft ? <InvoiceBookings rows={rows} capped={search.data?.capped ?? false} max={search.data?.max ?? 0} selected={selected} onToggle={toggle} onToggleAll={toggleAll} onContinue={() => void buildDraft()} continuing={make.isPending} hasDraft={draft !== null} editing={Boolean(edit)} />
            : (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-5 py-3.5 ring-1 ring-slate-200">
                <CheckCircle2 className="size-5 text-emerald-600" /><p className="mr-auto text-sm text-slate-700"><b>{draft.blocks.length}</b> booking(s) are on this invoice.</p>
                <button type="button" onClick={addBooking} className={btnOutline}><Undo2 className="size-4" /> {edit ? "Add / remove bookings" : "Change selection"}</button>
              </div>
            )}
        </div>
      )}
      {banner && !draft && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">{banner}</p>}

      {draft && (
        <div ref={editorRef} className="scroll-mt-24 space-y-5">
          <div className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><FileText className="size-[18px]" /></span>
            <div><h2 className="text-base font-bold text-slate-900">{edit ? "Invoice" : "3. Invoice"}</h2><p className="text-xs text-slate-500">{(edit ? options.billingFrom.find((b) => b.value === billingFrom)?.label : null) ?? draft.header.billing.label}</p></div>
          </div>
          {banner && <div role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{banner}</div>}
          <InvoiceParties invoiceType={invoiceType} guest={guest} onGuest={(p) => setGuest((g) => (g ? { ...g, ...p } : g))} header={edit && bill ? { ...draft.header, customer: bill.customer, addresses: bill.addresses } : draft.header} meta={meta} onMeta={(p) => setMeta((m) => ({ ...m, ...p }))} errors={errors} maxPo={options.limits.maxLength.poNumber} saved={Boolean(edit)} onChangeBillTo={edit ? () => setBillDialog(true) : undefined}
            billing={edit ? { value: billingFrom, original: edit.data.filters.billingFrom, options: options.billingFrom.map((b) => ({ value: b.value, label: b.label })), onChange: setBillingFrom } : undefined} />

          <section className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200 sm:p-5">
            <AddRowBar onAdd={addExtras} onAddBooking={addBooking} presets={options.gstPresets} noTax />
            {!gst.applicable && <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 ring-1 ring-amber-200">GST is not applicable to this bill-to address: no tax is added and nothing is taxable. The invoice will say it is under reverse charge (RCM).</p>}
            <InvoiceLines guestNames={guestNames} onGuest={(id, v) => setGuestNames((g) => ({ ...g, [id]: v }))} blocks={draft.blocks} edits={edits} onEdit={editRow} onRemoveBooking={removeBooking}
              extras={shownExtras} amounts={amounts} onExtra={(uid, p) => setExtras((xs) => xs.map((x) => (x.uid === uid ? { ...x, ...p } : x)))} onDeleteExtra={(uid) => setExtras((xs) => xs.filter((x) => x.uid !== uid))} errors={errors} maxDesc={options.limits.maxLength.description} />
            {extras.length > 4 && <AddRowBar onAdd={addExtras} onAddBooking={addBooking} presets={options.gstPresets} noTax />}
            {errors.extras && <p role="alert" className="text-sm font-medium text-red-600">{errors.extras}</p>}
            <div className="grid gap-5 pt-2 lg:grid-cols-2">
              <label className="text-sm"><span className="mb-1.5 block font-semibold text-slate-800">Notes <span className="font-normal text-slate-500">(optional)</span></span>
                <textarea name="notes" value={notes} maxLength={options.limits.maxLength.notes} onChange={(e) => setNotes(e.target.value)} rows={4} placeholder="Anything to mention on the invoice, e.g. bank details or a remark" className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20" />
              </label>
              <InvoiceTotals totals={totals} extras={shownExtras} amounts={amounts} />
            </div>
            {totals.error && <p role="alert" className="text-right text-sm font-medium text-red-600">{totals.error}</p>}
          </section>

          {edit && bill && billDialog && <BillToDialog options={options} current={{ customerId: bill.customerId, divisionId: bill.divisionId, addressId: meta.addressId }} onClose={() => setBillDialog(false)}
            onApply={(b, addressId) => { setBill(b); setMeta((m) => ({ ...m, addressId })); setBillDialog(false); }} />}

          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
            <div className="mx-auto flex max-w-[1800px] flex-wrap items-center gap-3">
              <p className="mr-auto text-sm text-slate-600"><b className="text-slate-900">{draft.blocks.length}</b> booking(s) · invoice value <b className="text-slate-900">₹ {inr(totals.invoiceTotal)}</b>{totals.advance > 0 && <> · payable <b className="text-slate-900">₹ {inr(totals.payable)}</b></>} · dated {showDate(meta.invoiceDate)}</p>
              <button type="button" onClick={() => topRef.current?.scrollIntoView({ behavior: "smooth" })} className={btnOutline}><ArrowUp className="size-4" /> Top</button>
              <button type="button" onClick={() => void submit()} disabled={save.isPending || Boolean(totals.error)} className={btnPrimary}>{save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} {edit ? "Save changes" : "Save invoice"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
