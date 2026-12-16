"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, FileText, HandCoins, Handshake, Loader2, Plus, ReceiptText, RotateCcw, Save, Search } from "lucide-react";
import { FormField, SearchableSelect, inputClass } from "@/components/admin/form/controls";
import { DateRangePicker } from "@/components/admin/form/DateRangePicker";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { ApiError } from "@/lib/api/client";
import { type SettleFilters, type SettlementOptions, useCandidates, useSaveSettlement, useSettlementOptions } from "@/lib/admin/salesSettlements";
import { inr, showDate } from "@/components/admin/operations/invoice/invoiceMath";
import { cn } from "@/lib/utils/cn";

const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");
const cents = (s: string) => { const n = Number(s.trim() || "0"); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN; };
const MAX_FRAME_DAYS = 3660;
const blankOf = (today: string): SettleFilters => ({ billingFrom: "", customerId: "", divisionId: "", cityId: "", from: today, to: today });

/** /admin/operations/sales-settlement/new : tick a customer's unpaid invoices and unsettled receipts and close the difference with TDS and an adjustment. */
export function AddSalesSettlement() {
  const { data: options, error, isPending, refetch } = useSettlementOptions();
  if (isPending) return <div className="h-96 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" aria-busy aria-label="Loading" />;
  if (error || !options) return (
    <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
      <AlertTriangle className="size-8 text-amber-500" /><p className="text-sm text-slate-600">{errorText(error)}</p><button type="button" onClick={() => void refetch()} className={btnPrimary}>Try again</button>
    </div>
  );
  return <Screen options={options} />;
}

function Screen({ options }: { options: SettlementOptions }) {
  const [filters, setFilters] = useState<SettleFilters>(() => blankOf(options.today));
  const [filterErrors, setFilterErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState<SettleFilters | null>(null);
  const found = useCandidates(submitted);
  const [invoices, setInvoices] = useState<Set<number>>(new Set());
  const [receipts, setReceipts] = useState<Set<number>>(new Set());
  const [tds, setTds] = useState("");
  const [adjustment, setAdjustment] = useState("");
  const [remarks, setRemarks] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [manual, setManual] = useState<{ key: string; values: Record<number, string> } | null>(null); // the amounts typed per invoice (valid while the ticks and the money are the same)
  const [banner, setBanner] = useState("");
  const [saved, setSaved] = useState<{ settlementNo: string; invoices: number; receipts: number; invoiceValue: number; applied: number; outstanding: number } | null>(null);
  const save = useSaveSettlement();

  const customers = useMemo(() => options.customers.map((c) => ({ value: String(c.id), label: c.name })), [options.customers]);
  const divisions = useMemo(() => options.divisions.filter((d) => String(d.customerId) === filters.customerId).map((d) => ({ value: String(d.id), label: d.name })), [options.divisions, filters.customerId]);
  const set = (p: Partial<SettleFilters>) => { setFilters((f) => ({ ...f, ...p })); setFilterErrors({}); };

  const data = found.data;
  const invoiceCents = (data?.invoices ?? []).filter((i) => invoices.has(i.id)).reduce((t, i) => t + Math.round(i.amount * 100), 0);
  const receiptCents = (data?.receipts ?? []).filter((r) => receipts.has(r.id)).reduce((t, r) => t + Math.round(r.amount * 100), 0);
  const tdsC = cents(tds), adjC = cents(adjustment);
  const bad = Number.isNaN(tdsC) || Number.isNaN(adjC);
  const appliedC = bad ? NaN : receiptCents + tdsC + adjC; // what is applied to the invoices
  const outstanding = bad ? NaN : invoiceCents - appliedC; // what stays on them after this settlement
  const over = !bad && appliedC > invoiceCents;
  // how the money is shared: oldest first, unless the user typed the amounts
  const ticked = (data?.invoices ?? []).filter((i) => invoices.has(i.id));
  const planKey = `${ticked.map((i) => i.id).join(",")}|${appliedC}`;
  const share = useMemo(() => {
    const m = new Map<number, number>();
    if (manual && manual.key === planKey) { for (const i of ticked) m.set(i.id, cents(manual.values[i.id] ?? "")); return m; }
    let left = Number.isNaN(appliedC) ? 0 : appliedC;
    for (const i of ticked) { const c = Math.min(left, Math.round(i.amount * 100)); m.set(i.id, c); left -= c; }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manual, planKey]);
  const sharedC = [...share.values()].reduce((t, v) => t + (Number.isNaN(v) ? 0 : v), 0);
  const shareBad = ticked.some((i) => { const v = share.get(i.id); return v === undefined || Number.isNaN(v) || v > Math.round(i.amount * 100); });
  const ready = invoices.size > 0 && !bad && appliedC > 0 && !over && !shareBad && sharedC === appliedC;
  const typeShare = (id: number, text: string) => setManual({ key: planKey, values: { ...Object.fromEntries(ticked.map((i) => [i.id, String((share.get(i.id) ?? 0) / 100)])), [id]: text.replace(/[^0-9.]/g, "") } });

  const search = () => {
    const e: Record<string, string> = {};
    if (!filters.billingFrom) e.billingFrom = "Choose the settlement company.";
    if (!filters.customerId) e.customerId = "Choose the customer.";
    if (filters.from && filters.to && filters.to < filters.from) e.to = "The to date is before the from date.";
    setFilterErrors(e);
    if (Object.keys(e).length) return;
    setInvoices(new Set()); setReceipts(new Set()); setTds(""); setAdjustment(""); setErrors({}); setBanner("");
    setSubmitted({ ...filters });
  };
  const toggle = (s: Set<number>, id: number, put: (n: Set<number>) => void) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); put(n); setErrors({}); };
  const toggleAll = (ids: number[], s: Set<number>, put: (n: Set<number>) => void) => { put(s.size === ids.length ? new Set() : new Set(ids)); setErrors({}); };

  const submit = () => {
    setBanner("");
    save.mutate({ billingFrom: submitted!.billingFrom, customerId: Number(submitted!.customerId), divisionId: Number(submitted!.divisionId) || 0, cityId: Number(submitted!.cityId) || 0, invoiceIds: [...invoices], receiptIds: [...receipts], tds: tds || "0", adjustment: adjustment || "0", remarks, applied: Object.fromEntries(ticked.map((i) => [i.id, String((share.get(i.id) ?? 0) / 100)])) }, {
      onSuccess: setSaved,
      onError: (e) => { if (e instanceof ApiError && Object.keys(e.fields).length) { setErrors(e.fields); setBanner("Please correct the highlighted fields."); } else setBanner(errorText(e)); },
    });
  };
  const again = () => { setSaved(null); setSubmitted(null); setFilters(blankOf(options.today)); setInvoices(new Set()); setReceipts(new Set()); setTds(""); setAdjustment(""); setRemarks(""); setErrors({}); setBanner(""); };

  if (saved) return (
    <div className="mx-auto grid max-w-xl place-items-center gap-4 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
      <span className="grid size-16 place-items-center rounded-full bg-emerald-50 text-emerald-600"><CheckCircle2 className="size-9" /></span>
      <div>
        <h2 className="text-xl font-bold text-slate-900">Settlement {saved.settlementNo} saved</h2>
        <p className="mt-1 text-sm text-slate-500">₹ {inr(saved.applied)} applied to {saved.invoices} invoice(s){saved.receipts ? `; ${saved.receipts} receipt(s) are Settled` : ""}. {saved.outstanding > 0 ? <>An outstanding balance of <b className="text-slate-800">₹ {inr(saved.outstanding)}</b> stays on the invoice(s): it is a part settlement.</> : "The invoice(s) are now Paid."}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" onClick={again} className={btnPrimary}><Plus className="size-4" /> Create another settlement</button>
        <Link href="/admin/operations/sales-settlement/all" className={btnOutline}><FileText className="size-4" /> View settlements</Link>
      </div>
    </div>
  );

  return (
    <div className="space-y-5 pb-4">
      <PageHeader title="Create sales settlement" description="Apply a customer's receipts, TDS and adjustment to their unpaid invoices. Whatever is left stays as the outstanding balance of the invoice." actions={<Link href="/admin/operations/sales-settlement/all" className={btnOutline}>All settlements</Link>} />

      <form onSubmit={(e) => { e.preventDefault(); search(); }} className="rounded-2xl bg-white ring-1 ring-slate-200" noValidate>
        <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><Handshake className="size-[18px]" /></span>
          <div><h2 className="text-base font-bold text-slate-900">1. Choose the customer</h2><p className="text-xs text-slate-500">Division, city and dates only narrow the invoices; all of the customer&apos;s unsettled receipts are always shown. Fields marked * are needed.</p></div>
        </header>
        <div className="grid items-start gap-x-4 gap-y-4 p-5 sm:grid-cols-2 xl:grid-cols-[repeat(4,minmax(0,1fr))_minmax(18rem,1.5fr)]">
          <FormField label="Settlement for" required error={filterErrors.billingFrom}>
            {(a) => <SearchableSelect {...a} name="billingFrom" value={filters.billingFrom} onChange={(v) => set({ billingFrom: v })} options={options.billingFrom.map((b) => ({ value: b.value, label: b.label }))} placeholder="Choose company" error={filterErrors.billingFrom} />}
          </FormField>
          <FormField label="Customer" required error={filterErrors.customerId}>
            {(a) => <SearchableSelect {...a} name="customerId" value={filters.customerId} onChange={(v) => set({ customerId: v, divisionId: "" })} options={customers} placeholder="Choose customer" error={filterErrors.customerId} />}
          </FormField>
          <FormField label="Division">
            {(a) => <SearchableSelect {...a} name="divisionId" value={filters.divisionId} onChange={(v) => set({ divisionId: v })} options={[{ value: "", label: "All divisions" }, ...divisions]} disabled={!filters.customerId} placeholder="All divisions" />}
          </FormField>
          <FormField label="City">
            {(a) => <SearchableSelect {...a} name="cityId" value={filters.cityId} onChange={(v) => set({ cityId: v })} options={[{ value: "", label: "All cities" }, ...options.cities.map((c) => ({ value: String(c.id), label: c.label }))]} placeholder="All cities" />}
          </FormField>
          <FormField label="Invoice date (from – to)" error={filterErrors.to}>
            {() => <DateRangePicker from={filters.from} to={filters.to} today={options.today} defaultRange={{ from: options.today, to: options.today }} maxDays={MAX_FRAME_DAYS} onChange={(from, to) => set({ from, to })} />}
          </FormField>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 px-5 py-3.5">
          <button type="button" onClick={() => { setFilters(blankOf(options.today)); setSubmitted(null); setFilterErrors({}); }} className={btnOutline}><RotateCcw className="size-4" /> Reset</button>
          <button type="submit" disabled={found.isFetching} className={btnPrimary}><Search className="size-4" /> {found.isFetching ? "Searching…" : "Search"}</button>
        </div>
      </form>

      {found.isError && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">{errorText(found.error)}</p>}

      {data && (
        <>
          {data.capped && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">Only the first {data.max} rows of each list are shown. Narrow the search with the division, city or dates.</p>}
          <div className="grid gap-5 xl:grid-cols-2">
            <Panel icon={<HandCoins className="size-[18px]" />} title="2. Unsettled receipts" hint="Money received that is not matched yet (optional)." error={errors.receiptIds}
              empty="No unsettled receipt for this customer." count={data.receipts.length} ticked={receipts.size} onAll={() => toggleAll(data.receipts.map((r) => r.id), receipts, setReceipts)} total={receiptCents}>
              {data.receipts.map((r) => (
                <Row key={r.id} checked={receipts.has(r.id)} onChange={() => toggle(receipts, r.id, setReceipts)} amount={r.amount}
                  title={r.receiptNo} meta={`${showDate(r.receiptDate)} · ${r.paymentType} · ${r.paymentMode}${r.chqTxnNo ? ` · ${r.chqTxnNo}` : ""}${r.bankName ? ` · ${r.bankName}` : ""}`} />
              ))}
            </Panel>
            <Panel icon={<ReceiptText className="size-[18px]" />} title="3. Unpaid invoices" hint="Amount = balance still to receive (invoice value less advances and earlier settlements)." error={errors.invoiceIds}
              empty="No unpaid invoice matches these filters." count={data.invoices.length} ticked={invoices.size} onAll={() => toggleAll(data.invoices.map((i) => i.id), invoices, setInvoices)} total={invoiceCents}>
              {data.invoices.map((i) => (
                <Row key={i.id} checked={invoices.has(i.id)} onChange={() => toggle(invoices, i.id, setInvoices)} amount={i.amount}
                  title={i.invoiceNo} meta={`${showDate(i.invoiceDate)}${i.division ? ` · ${i.division}` : ""}${i.city ? ` · ${i.city}` : ""}${i.advance ? ` · advance ₹ ${inr(i.advance)}` : ""}${i.received ? ` · received ₹ ${inr(i.received)} of ₹ ${inr(i.payable)}` : ""}`} />
              ))}
            </Panel>
          </div>

          <section className="rounded-2xl bg-white ring-1 ring-slate-200">
            <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><Handshake className="size-[18px]" /></span>
              <div><h2 className="text-base font-bold text-slate-900">4. Close the settlement</h2><p className="text-xs text-slate-500">Receipts + TDS + adjustment are applied to the ticked invoices, oldest first. Anything left stays as the invoice balance.</p></div>
            </header>
            <div className="grid gap-x-5 gap-y-4 p-5 sm:grid-cols-2 xl:grid-cols-5">
              <Figure label="Invoice balance" value={`₹ ${inr(invoiceCents / 100)}`} />
              <Figure label="Receipt value" value={`₹ ${inr(receiptCents / 100)}`} />
              <FormField label="TDS (₹)" error={errors.tds}>
                {(a) => <input {...a} inputMode="decimal" name="tds" value={tds} onChange={(e) => { setTds(e.target.value.replace(/[^0-9.]/g, "")); setErrors({}); }} placeholder="0.00" autoComplete="off" className={`${inputClass(errors.tds)} text-right tabular-nums`} />}
              </FormField>
              <FormField label="Adjustment (₹)" error={errors.adjustment} aside={!bad && outstanding > 0 ? <button type="button" onClick={() => setAdjustment(String((Number(adjC) + outstanding) / 100))} className="font-semibold text-brand hover:underline">Write off the balance</button> : undefined}>
                {(a) => <input {...a} inputMode="decimal" name="adjustment" value={adjustment} onChange={(e) => { setAdjustment(e.target.value.replace(/[^0-9.]/g, "")); setErrors({}); }} placeholder="0.00" autoComplete="off" className={`${inputClass(errors.adjustment)} text-right tabular-nums`} />}
              </FormField>
              <Figure label="Outstanding after this" value={bad ? "—" : `₹ ${inr(outstanding / 100)}`} tone={bad || invoices.size === 0 ? undefined : outstanding === 0 ? "ok" : outstanding < 0 ? "bad" : undefined} />
              {ticked.length > 0 && (
                <div className="sm:col-span-2 xl:col-span-5">
                  <div className="mb-1.5 flex flex-wrap items-center gap-3"><span className="text-sm font-semibold text-slate-800">Apply to invoices <span className="font-normal text-slate-500">(oldest first; change an amount if needed)</span></span>{manual?.key === planKey && <button type="button" onClick={() => setManual(null)} className="text-xs font-semibold text-brand hover:underline">Back to oldest first</button>}</div>
                  <div className="overflow-hidden rounded-xl ring-1 ring-slate-200">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-600"><tr><th className="px-3 py-2 text-left font-semibold">Invoice</th><th className="px-3 py-2 text-right font-semibold">Balance</th><th className="w-44 px-3 py-2 text-right font-semibold">Apply (₹)</th><th className="px-3 py-2 text-right font-semibold">Left after</th></tr></thead>
                      <tbody className="divide-y divide-slate-100">
                        {ticked.map((i) => {
                          const v = share.get(i.id) ?? 0, bal = Math.round(i.amount * 100), badRow = Number.isNaN(v) || v > bal;
                          return (
                            <tr key={i.id}>
                              <td className="px-3 py-2 font-mono text-xs font-semibold text-slate-900">{i.invoiceNo}</td>
                              <td className="px-3 py-2 text-right tabular-nums">{inr(i.amount)}</td>
                              <td className="px-3 py-1.5"><input inputMode="decimal" aria-label={`Amount applied to ${i.invoiceNo}`} value={manual?.key === planKey ? (manual.values[i.id] ?? "") : String(v / 100)} onChange={(e) => typeShare(i.id, e.target.value)} className={`${inputClass(errors[`applied_${i.id}`] || (badRow ? "x" : undefined))} text-right tabular-nums`} /></td>
                              <td className="px-3 py-2 text-right tabular-nums text-slate-600">{Number.isNaN(v) ? "—" : inr((bal - v) / 100)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {sharedC !== appliedC && !shareBad && !Number.isNaN(appliedC) && <p className="mt-1.5 text-xs text-amber-800">The amounts applied (₹ {inr(sharedC / 100)}) must add up to receipts + TDS + adjustment (₹ {inr(appliedC / 100)}).</p>}
                  {Object.entries(errors).filter(([k]) => k.startsWith("applied_")).map(([k, m]) => <p key={k} className="mt-1 text-xs text-red-700">{m}</p>)}
                </div>
              )}
              <FormField label="Remarks" error={errors.remarks} className="sm:col-span-2 xl:col-span-5">
                {(a) => <textarea {...a} name="remarks" value={remarks} maxLength={options.limits.maxLength.remarks} rows={2} onChange={(e) => setRemarks(e.target.value)} className={`${inputClass(errors.remarks)} resize-none`} />}
              </FormField>
            </div>
            {over && <p role="alert" className="mx-5 mb-4 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200">Receipts + TDS + adjustment are more than the balance of the ticked invoices. Tick more invoices or reduce the amounts.</p>}
            {!over && !bad && invoices.size > 0 && appliedC === 0 && <p className="mx-5 mb-4 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-600 ring-1 ring-slate-200">Tick receipts, or enter TDS or an adjustment, to settle something.</p>}
            {!over && !bad && outstanding > 0 && appliedC > 0 && <p className="mx-5 mb-4 rounded-xl bg-sky-50 px-3.5 py-2.5 text-sm text-sky-900 ring-1 ring-sky-200">Part settlement: ₹ {inr(outstanding / 100)} will stay outstanding on the invoice(s). The invoice amounts do not change; they show what was received and the balance.</p>}
            {banner && <p role="alert" className="mx-5 mb-4 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{banner}</p>}
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-3.5">
              <span className="mr-auto text-xs text-slate-500">{invoices.size} invoice(s) · {receipts.size} receipt(s) ticked</span>
              <button type="button" disabled={!ready || save.isPending} onClick={submit} className={btnPrimary}>{save.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}Create settlement</button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function Figure({ label, value, tone, warn }: { label: string; value: string; tone?: "ok" | "bad"; warn?: boolean }) {
  return (
    <div>
      <span className="mb-1.5 block text-sm font-semibold text-slate-800">{label}</span>
      <p className={cn("rounded-xl px-3.5 py-2.5 text-right text-sm font-bold tabular-nums ring-1", tone === "ok" ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : tone === "bad" || warn ? "bg-amber-50 text-amber-900 ring-amber-200" : "bg-slate-50 text-slate-900 ring-slate-200")}>{value}</p>
    </div>
  );
}

function Panel({ icon, title, hint, error, empty, count, ticked, total, onAll, children }: { icon: React.ReactNode; title: string; hint: string; error?: string; empty: string; count: number; ticked: number; total: number; onAll: () => void; children: React.ReactNode }) {
  return (
    <section className={cn("rounded-2xl bg-white ring-1", error ? "ring-red-300" : "ring-slate-200")}>
      <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">{icon}</span>
        <div className="mr-auto"><h2 className="text-base font-bold text-slate-900">{title}</h2><p className="text-xs text-slate-500">{hint}</p></div>
        {count > 0 && <button type="button" onClick={onAll} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-brand ring-1 ring-brand/30 hover:bg-brand/10">{ticked === count ? "Untick all" : "Tick all"}</button>}
      </header>
      {error && <p role="alert" className="border-b border-red-100 bg-red-50 px-5 py-2 text-xs font-medium text-red-700">{error}</p>}
      {count === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">{empty}</p> : <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">{children}</ul>}
      {count > 0 && <footer className="flex items-center justify-between border-t border-slate-100 bg-slate-50/60 px-5 py-3 text-sm"><span className="text-slate-600">{ticked} of {count} ticked</span><b className="tabular-nums">₹ {inr(total / 100)}</b></footer>}
    </section>
  );
}

function Row({ checked, onChange, title, meta, amount }: { checked: boolean; onChange: () => void; title: string; meta: string; amount: number }) {
  return (
    <li>
      <label className={cn("flex cursor-pointer items-center gap-3 px-5 py-3 hover:bg-slate-50", checked && "bg-brand/[0.04]")}>
        <input type="checkbox" checked={checked} onChange={onChange} className="size-[18px] shrink-0 accent-[var(--color-brand,#2563eb)]" />
        <span className="min-w-0 flex-1"><span className="block break-all font-mono text-xs font-semibold text-slate-900">{title}</span><span className="block text-xs text-slate-500">{meta}</span></span>
        <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">{inr(amount)}</span>
      </label>
    </li>
  );
}
