"use client";

import { useMemo } from "react";
import { Building2, RotateCcw, Search } from "lucide-react";
import { FormField, SearchableSelect } from "@/components/admin/form/controls";
import { DateRangePicker } from "@/components/admin/form/DateRangePicker";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { type Filters, type InvoiceOptions, cityChoices, useInvoiceDivision } from "@/lib/admin/salesInvoices";

type Errors = Record<string, string>;

/** Step 1: which closed, unbilled duties to bill. Nothing is listed until the four required filters are chosen and Search is pressed. */
export function InvoiceFilters({ options, value, onChange, errors, onSearch, onReset, busy, locked = false }: {
  options: InvoiceOptions; value: Filters; onChange: (f: Filters) => void; errors: Errors; onSearch: () => void; onReset: () => void; busy: boolean;
  /** Editing an invoice: its billing company, customer, division and city cannot change; only the dates, group and guest narrow the list. */
  locked?: boolean;
}) {
  const divisionId = value.divisionId ? Number(value.divisionId) : null;
  const lists = useInvoiceDivision(divisionId);

  const customers = useMemo(() => {
    const seen = new Map<number, string>();
    for (const d of options.divisions) if (!seen.has(d.customerId)) seen.set(d.customerId, d.customerName);
    return [...seen].map(([id, label]) => ({ value: String(id), label }));
  }, [options.divisions]);
  const divisions = useMemo(() => options.divisions.filter((d) => String(d.customerId) === value.customerId).map((d) => ({ value: String(d.id), label: d.name })), [options.divisions, value.customerId]);

  const cityList = useMemo(() => cityChoices(options, value.customerId, value.divisionId), [options, value.customerId, value.divisionId]);
  const set = (patch: Partial<Filters>) => onChange({ ...value, ...patch });
  const pickCustomer = (customerId: string) => {
    const mine = options.divisions.filter((d) => String(d.customerId) === customerId);
    set({ customerId, divisionId: mine.length === 1 ? String(mine[0].id) : "", cityId: "", groupId: "", guestId: "" });
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); onSearch(); }} className="rounded-2xl bg-white ring-1 ring-slate-200" noValidate>
      <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><Building2 className="size-[18px]" /></span>
        <div>
          <h2 className="text-base font-bold text-slate-900">{locked ? "Find more duties to add" : "1. Find the duties to bill"}</h2>
          <p className="text-xs text-slate-500">{locked ? "The customer, division and city of this invoice are fixed. Change the dates, group or guest to find other duties; the bookings already on the invoice always stay in the list." : "Only closed duties that are not billed yet are listed. Fields marked * are needed to search."}</p>
        </div>
      </header>
      <div className="grid gap-x-4 gap-y-4 p-5 sm:grid-cols-2 xl:grid-cols-4">
        <FormField label="Billing from" required error={errors.billingFrom}>
          {(a) => <SearchableSelect {...a} name="billingFrom" value={value.billingFrom} onChange={(v) => set({ billingFrom: v })} options={options.billingFrom.map((b) => ({ value: b.value, label: b.label }))} disabled={locked} placeholder="Choose billing company" error={errors.billingFrom} />}
        </FormField>
        <FormField label="Customer" required error={errors.customerId}>
          {(a) => <SearchableSelect {...a} name="customerId" value={value.customerId} onChange={pickCustomer} options={customers} disabled={locked} placeholder="Choose customer" error={errors.customerId} />}
        </FormField>
        <FormField label="Division" required error={errors.divisionId}>
          {(a) => <SearchableSelect {...a} name="divisionId" value={value.divisionId} onChange={(v) => set({ divisionId: v, cityId: "", groupId: "", guestId: "" })} options={divisions} disabled={locked || !value.customerId} placeholder={value.customerId ? "Choose division" : "Choose a customer first"} error={errors.divisionId} />}
        </FormField>
        <FormField label="City" required error={errors.cityId}>
          {(a) => <SearchableSelect {...a} name="cityId" value={value.cityId} onChange={(v) => set({ cityId: v })} options={cityList} disabled={locked || !value.divisionId} placeholder={value.divisionId ? (cityList.length ? "Choose city" : "No city on the division's addresses") : "Choose a division first"} error={errors.cityId} />}
        </FormField>
        <FormField label="Group">
          {(a) => <SearchableSelect {...a} name="groupId" value={value.groupId} onChange={(v) => set({ groupId: v })} options={[{ value: "", label: "All groups" }, ...(lists.data?.groups ?? []).map((g) => ({ value: String(g.id), label: g.label }))]} disabled={!value.divisionId} placeholder="All groups" />}
        </FormField>
        <FormField label="Guest">
          {(a) => <SearchableSelect {...a} name="guestId" value={value.guestId} onChange={(v) => set({ guestId: v })} options={[{ value: "", label: "All guests" }, ...(lists.data?.guests ?? []).map((g) => ({ value: String(g.id), label: g.phone ? `${g.name} (${g.phone})` : g.name }))]} disabled={!value.divisionId} placeholder="All guests" />}
        </FormField>
        <div className="sm:col-span-2">
          <span className="mb-1.5 block text-sm font-semibold text-slate-800">Trip dates (from – to)</span>
          <DateRangePicker from={value.from} to={value.to} onChange={(from, to) => set({ from, to })} today={options.invoiceDate} defaultRange={{ from: options.from, to: options.to }} maxDays={366} error={errors.to ?? errors.from} />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 px-5 py-3.5">
        <button type="button" onClick={onReset} className={btnOutline}><RotateCcw className="size-4" /> Reset</button>
        <button type="submit" disabled={busy} className={btnPrimary}><Search className="size-4" /> {busy ? "Searching…" : "Search duties"}</button>
      </div>
    </form>
  );
}
