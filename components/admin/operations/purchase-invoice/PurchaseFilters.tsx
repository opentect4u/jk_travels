"use client";

import { RotateCcw, Search, Truck } from "lucide-react";
import { FormField, SearchableSelect } from "@/components/admin/form/controls";
import { DateRangePicker } from "@/components/admin/form/DateRangePicker";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { type PurchaseFilters as Filters, type PurchaseOptions, useSupplierCities } from "@/lib/admin/purchaseInvoices";

/** Step 1: which of the supplier's closed, unbilled duties to bill. Nothing is listed until the supplier and city are chosen and Search is pressed. */
export function PurchaseFilters({ options, value, onChange, errors, onSearch, onReset, busy }: {
  options: PurchaseOptions; value: Filters; onChange: (f: Filters) => void; errors: Record<string, string>; onSearch: () => void; onReset: () => void; busy: boolean;
}) {
  const cities = useSupplierCities(value.supplierId ? Number(value.supplierId) : null);
  const cityOptions = (cities.data?.cities ?? []).map((c) => ({ value: String(c.cityId), label: c.city }));
  const supplierOptions = options.suppliers.map((s) => ({ value: String(s.id), label: `${s.name}${s.owner || s.phone ? ` (${[s.owner, s.phone].filter(Boolean).join(" - ")})` : ""}` }));
  const set = (patch: Partial<Filters>) => onChange({ ...value, ...patch });
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSearch(); }} className="rounded-2xl bg-white ring-1 ring-slate-200" noValidate>
      <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><Truck className="size-[18px]" /></span>
        <div><h2 className="text-base font-bold text-slate-900">1. Find the duties to bill</h2><p className="text-xs text-slate-500">Only closed duties of this supplier that are not billed yet are listed. Fields marked * are needed to search.</p></div>
      </header>
      <div className="grid gap-x-4 gap-y-4 p-5 sm:grid-cols-2 xl:grid-cols-4">
        <FormField label="Supplier" required error={errors.supplierId}>
          {(a) => <SearchableSelect {...a} name="supplierId" value={value.supplierId} onChange={(v) => set({ supplierId: v, cityId: "" })} options={supplierOptions} placeholder="Choose supplier" error={errors.supplierId} />}
        </FormField>
        <FormField label="City" required error={errors.cityId} hint={value.supplierId && !cities.isFetching && cityOptions.length === 0 ? "This supplier has no active address yet. Add one in Suppliers first." : undefined}>
          {(a) => <SearchableSelect {...a} name="cityId" value={value.cityId} onChange={(v) => set({ cityId: v })} options={cityOptions} disabled={!value.supplierId} placeholder={value.supplierId ? "Choose city" : "Choose a supplier first"} error={errors.cityId} />}
        </FormField>
        <div className="sm:col-span-2">
          <span className="mb-1.5 block text-sm font-semibold text-slate-800">Trip dates (from – to)</span>
          <DateRangePicker from={value.from} to={value.to} onChange={(from, to) => set({ from, to })} today={options.today} defaultRange={{ from: options.from, to: options.to }} maxDays={366} error={errors.to ?? errors.from} />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 px-5 py-3.5">
        <button type="button" onClick={onReset} className={btnOutline}><RotateCcw className="size-4" /> Reset</button>
        <button type="submit" disabled={busy} className={btnPrimary}><Search className="size-4" /> {busy ? "Searching…" : "Search duties"}</button>
      </div>
    </form>
  );
}
