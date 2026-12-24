"use client";

import { useMemo, useState, type FormEvent } from "react";
import { RefreshCw, Search } from "lucide-react";
import { DateRangePicker } from "@/components/admin/form/DateRangePicker";
import { FormField, SearchableSelect } from "@/components/admin/form/controls";
import { useGuestNames, type UpcomingOptions } from "@/lib/admin/upcomingBookings";
import { frameProblem, type Filters } from "./FilterBar";

const asOptions = (list: { id: number; label: string }[]) => list.map((x) => ({ value: String(x.id), label: x.label }));

/**
 * The filter fields of the booking lists (Upcoming / Booked / Allotted / Dispatched / Cancelled / All): Customer, Division, Group, Guest name, Supplier, City,
 * Vehicle type and the from - to dates. Every field takes one value. The list is filtered as soon as a field changes (the Search button applies the same fields
 * again); Division, Group and Guest name list only what belongs to the chosen customer. Refresh clears every field, goes back to the tab's default dates and reloads.
 * The parent keeps this component mounted while the tab stays the same, so a dropdown never loses its place when the list reloads.
 */
export function BookingFilters({ applied, options, tab, onSearch, onRefresh, guestNamesBase }: { applied: Filters; options: UpcomingOptions; tab: string; onSearch: (f: Filters) => void; onRefresh: () => void; /** the API that lists a customer's guests (default: the booking list's) */ guestNamesBase?: string }) {
  const [d, setD] = useState<Filters>(applied);
  const [tried, setTried] = useState(false);
  const customerId = d.customerIds[0] ?? "", divisionId = d.divisionIds[0] ?? "";
  const guestList = useGuestNames(customerId, guestNamesBase);

  /** Applies at once when the dates are fine. */
  const change = (patch: Partial<Filters>) => {
    const next = { ...d, ...patch };
    setD(next);
    setTried(false);
    if (!frameProblem(next, options.maxRangeDays)) onSearch({ ...next, guestNames: next.guestNames.map((x) => x.trim()).filter(Boolean) });
  };
  const one = (v: string) => (v ? [v] : []);
  const all = (label: string) => ({ value: "", label });

  const customers = useMemo(() => {
    const seen = new Map<number, string>();
    for (const x of options.divisions) if (!seen.has(x.customerId)) seen.set(x.customerId, options.showBranch && x.branchName ? `${x.customerName} (${x.branchName})` : x.customerName);
    return [...seen].map(([id, label]) => ({ value: String(id), label }));
  }, [options]);
  // what belongs to the chosen customer (nothing is offered before one is chosen)
  const mine = useMemo(() => options.divisions.filter((x) => String(x.customerId) === customerId), [options, customerId]);
  const divisions = useMemo(() => mine.map((x) => ({ value: String(x.id), label: x.name })), [mine]);
  const groups = useMemo(() => options.groups.filter((g) => (divisionId ? String(g.divisionId) === divisionId : mine.some((x) => x.id === g.divisionId))).map((g) => ({ value: String(g.id), label: g.label })), [options, mine, divisionId]);
  const guests = useMemo(() => (guestList.data ?? []).map((n) => ({ value: n, label: n })), [guestList.data]);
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
  const first = "Choose the customer first";

  return (
    <form onSubmit={search} aria-label="Filters" className="mb-4 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-4">
        <FormField label="Customer">{(a) => <SearchableSelect {...a} name="customerIds" value={customerId} onChange={(v) => change({ customerIds: one(v), divisionIds: [], groupIds: [], guestNames: [] })} options={[all("All customers"), ...customers]} placeholder="All customers" searchPlaceholder="Search customer…" />}</FormField>
        <FormField label="Division">{(a) => <SearchableSelect {...a} name="divisionIds" value={divisionId} onChange={(v) => change({ divisionIds: one(v), groupIds: [] })} options={[all("All divisions"), ...divisions]} disabled={!customerId} placeholder={customerId ? "All divisions" : first} searchPlaceholder="Search division…" />}</FormField>
        <FormField label="Group">{(a) => <SearchableSelect {...a} name="groupIds" value={d.groupIds[0] ?? ""} onChange={(v) => change({ groupIds: one(v) })} options={[all("All groups"), ...groups]} disabled={!customerId} placeholder={customerId ? "All groups" : first} searchPlaceholder="Search group…" />}</FormField>
        <FormField label="Guest name">{(a) => <SearchableSelect {...a} name="guestName" value={d.guestNames[0] ?? ""} onChange={(v) => change({ guestNames: one(v) })} options={[all("All guests"), ...guests]} disabled={!customerId} placeholder={!customerId ? first : guestList.isFetching ? "Loading…" : "All guests"} searchPlaceholder="Search guest…" />}</FormField>
        <FormField label="Supplier">{(a) => <SearchableSelect {...a} name="supplierIds" value={d.supplierIds[0] ?? ""} onChange={(v) => change({ supplierIds: one(v) })} options={[all("All suppliers"), ...suppliers]} placeholder="All suppliers" searchPlaceholder="Search supplier…" />}</FormField>
        <FormField label="City">{(a) => <SearchableSelect {...a} name="cityIds" value={d.cityIds[0] ?? ""} onChange={(v) => change({ cityIds: one(v) })} options={[all("All cities"), ...cities]} placeholder="All cities" searchPlaceholder="Search city…" />}</FormField>
        <FormField label="Vehicle type">{(a) => <SearchableSelect {...a} name="vehicleTypeIds" value={d.vehicleTypeIds[0] ?? ""} onChange={(v) => change({ vehicleTypeIds: one(v) })} options={[all("All vehicle types"), ...vehicles]} placeholder="All vehicle types" searchPlaceholder="Search vehicle type…" />}</FormField>
        <div>
          <p className="mb-1.5 text-sm font-semibold text-slate-800">From - to date</p>
          <DateRangePicker from={d.from} to={d.to} today={options.startDate.today} defaultRange={options.frames[tab] ?? { from: options.from, to: options.to }} maxDays={options.maxRangeDays} error={tried ? problem ?? undefined : undefined}
            onChange={(from, to) => change({ from, to })} />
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
