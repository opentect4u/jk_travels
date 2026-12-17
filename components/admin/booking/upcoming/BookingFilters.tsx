"use client";

import { useMemo, useState, type FormEvent } from "react";
import { RefreshCw, Search } from "lucide-react";
import { DateRangePicker } from "@/components/admin/form/DateRangePicker";
import { FormField, SearchableMultiSelect, inputClass } from "@/components/admin/form/controls";
import type { UpcomingOptions } from "@/lib/admin/upcomingBookings";
import { frameProblem, type Filters } from "./FilterBar";

const asOptions = (list: { id: number; label: string }[]) => list.map((x) => ({ value: String(x.id), label: x.label }));

/**
 * The filter fields of the booking lists (Upcoming / Booked / Allotted / Dispatched / Cancelled / All): Customer, Division, Group, Guest name, Supplier, City,
 * Vehicle type and the from - to dates. Nothing is searched while the fields are being filled: the Search button (or Enter in the guest name) applies them,
 * Refresh clears every field, goes back to the tab's default dates and reloads the list.
 * The parent gives this component a new `key` whenever the applied filters change, so the fields always start from what is applied.
 */
export function BookingFilters({ applied, options, tab, onSearch, onRefresh }: { applied: Filters; options: UpcomingOptions; tab: string; onSearch: (f: Filters) => void; onRefresh: () => void }) {
  const [d, setD] = useState<Filters>(applied);
  const [tried, setTried] = useState(false);
  const set = (patch: Partial<Filters>) => setD((x) => ({ ...x, ...patch }));

  const customers = useMemo(() => {
    const seen = new Map<number, string>();
    for (const x of options.divisions) if (!seen.has(x.customerId)) seen.set(x.customerId, options.showBranch && x.branchName ? `${x.customerName} (${x.branchName})` : x.customerName);
    return [...seen].map(([id, label]) => ({ value: String(id), label }));
  }, [options]);
  const divisions = useMemo(() => options.divisions.map((x) => ({ value: String(x.id), label: `${x.name} · ${x.customerName}` })), [options]);
  const groups = useMemo(() => asOptions(options.groups), [options]);
  const suppliers = useMemo(() => asOptions(options.suppliers), [options]);
  const cities = useMemo(() => asOptions(options.cities), [options]);
  const vehicles = useMemo(() => asOptions(options.vehicleTypes), [options]);

  const problem = frameProblem(d, options.maxRangeDays);
  function search(e?: FormEvent) {
    e?.preventDefault();
    setTried(true);
    if (problem) return;
    onSearch({ ...d, guestNames: d.guestNames.map((x) => x.trim()).filter(Boolean) });
  }
  const unchanged = JSON.stringify(d) === JSON.stringify(applied);
  const guestName = d.guestNames[0] ?? "";

  return (
    <form onSubmit={search} aria-label="Filters" className="mb-4 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-4">
        <FormField label="Customer">{(a) => <SearchableMultiSelect {...a} name="customerIds" values={d.customerIds} onChange={(v) => set({ customerIds: v })} options={customers} placeholder="All customers" searchPlaceholder="Search customer…" />}</FormField>
        <FormField label="Division">{(a) => <SearchableMultiSelect {...a} name="divisionIds" values={d.divisionIds} onChange={(v) => set({ divisionIds: v })} options={divisions} placeholder="All divisions" searchPlaceholder="Search division…" />}</FormField>
        <FormField label="Group">{(a) => <SearchableMultiSelect {...a} name="groupIds" values={d.groupIds} onChange={(v) => set({ groupIds: v })} options={groups} placeholder="All groups" searchPlaceholder="Search group…" />}</FormField>
        <FormField label="Guest name">{(a) => <input {...a} name="guestName" value={guestName} onChange={(e) => set({ guestNames: e.target.value ? [e.target.value] : [] })} maxLength={100} autoComplete="off" placeholder="Name contains…" className={inputClass()} />}</FormField>
        <FormField label="Supplier">{(a) => <SearchableMultiSelect {...a} name="supplierIds" values={d.supplierIds} onChange={(v) => set({ supplierIds: v })} options={suppliers} placeholder="All suppliers" searchPlaceholder="Search supplier…" />}</FormField>
        <FormField label="City">{(a) => <SearchableMultiSelect {...a} name="cityIds" values={d.cityIds} onChange={(v) => set({ cityIds: v })} options={cities} placeholder="All cities" searchPlaceholder="Search city…" />}</FormField>
        <FormField label="Vehicle type">{(a) => <SearchableMultiSelect {...a} name="vehicleTypeIds" values={d.vehicleTypeIds} onChange={(v) => set({ vehicleTypeIds: v })} options={vehicles} placeholder="All vehicle types" searchPlaceholder="Search vehicle type…" />}</FormField>
        <div>
          <p className="mb-1.5 text-sm font-semibold text-slate-800">From - to date</p>
          <DateRangePicker from={d.from} to={d.to} today={options.startDate.today} defaultRange={options.frames[tab] ?? { from: options.from, to: options.to }} maxDays={options.maxRangeDays} error={tried ? problem ?? undefined : undefined}
            onChange={(from, to) => { set({ from, to }); setTried(false); }} />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
        {tried && problem && <p role="alert" className="mr-auto text-sm font-medium text-red-600">{problem}</p>}
        <button type="button" onClick={onRefresh} title="Clear every field, back to the default dates, and reload the list" className="inline-flex h-10 items-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-red-700"><RefreshCw className="size-4" aria-hidden /> Refresh</button>
        <button type="submit" title={unchanged ? "Search again with these filters" : undefined} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark"><Search className="size-4" aria-hidden /> Search</button>
      </div>
    </form>
  );
}
