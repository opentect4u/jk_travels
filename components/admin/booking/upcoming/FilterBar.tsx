"use client";

import { useMemo } from "react";
import { RotateCcw } from "lucide-react";
import { FormField, SearchableSelect, SegmentedField, inputClass, type SelectOption } from "@/components/admin/form/controls";
import type { UpcomingOptions } from "@/lib/admin/upcomingBookings";
import { cn } from "@/lib/utils/cn";

export interface Filters { from: string; to: string; customerId: string; divisionId: string; supplierId: string; groupId: string; cityId: string; vehicleTypeId: string; status: string }

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Why the date frame cannot be searched (null = it can). */
export const frameProblem = (f: Filters, max: number): string | null => {
  if (!f.from || !f.to) return "Choose both dates.";
  if (f.to < f.from) return "The to date cannot be before the from date.";
  if (daysBetween(f.from, f.to) + 1 > max) return `Choose at most ${max} days.`;
  return null;
};

const all = (label: string): SelectOption => ({ value: "", label });

/**
 * The filters of the upcoming list: date frame (from / to) and customer, division, supplier, group, city, vehicle type, status.
 * Division follows the customer, group follows the division. Picking a customer clears a division that belongs to another one.
 */
export function FilterBar({ value, onChange, options, onReset, isDefault }: { value: Filters; onChange: (v: Filters) => void; options: UpcomingOptions; onReset: () => void; isDefault: boolean }) {
  const customers = useMemo<SelectOption[]>(() => {
    const seen = new Map<number, string>();
    for (const d of options.divisions) if (!seen.has(d.customerId)) seen.set(d.customerId, options.showBranch && d.branchName ? `${d.customerName} (${d.branchName})` : d.customerName);
    return [all("All customers"), ...[...seen].map(([id, label]) => ({ value: String(id), label }))];
  }, [options]);
  const divisions = useMemo<SelectOption[]>(() => [all("All divisions"), ...options.divisions.filter((d) => !value.customerId || String(d.customerId) === value.customerId).map((d) => ({ value: String(d.id), label: value.customerId ? d.name : `${d.customerName} · ${d.name}` }))], [options, value.customerId]);
  const groups = useMemo<SelectOption[]>(() => [all("All groups"), ...options.groups.filter((g) => !value.divisionId || String(g.divisionId) === value.divisionId).map((g) => ({ value: String(g.id), label: g.label }))], [options, value.divisionId]);
  const set = (patch: Partial<Filters>) => onChange({ ...value, ...patch });
  const problem = frameProblem(value, options.maxRangeDays);
  const pick = (label: string, list: { id: number; label: string }[]): SelectOption[] => [all(label), ...list.map((x) => ({ value: String(x.id), label: x.label }))];

  return (
    <section aria-label="Filters" className="mb-4 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
      <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:gap-x-4 sm:grid-cols-2 xl:grid-cols-4 [&>*:nth-child(n+3)]:col-span-2 sm:[&>*:nth-child(n+3)]:col-span-1">
        <FormField label="From date" error={problem && !value.from ? problem : undefined}>
          {(a) => <input {...a} type="date" value={value.from} onChange={(e) => set({ from: e.target.value, to: value.to && e.target.value && value.to < e.target.value ? e.target.value : value.to })} className={inputClass()} />}
        </FormField>
        <FormField label="To date" error={problem ?? undefined}>
          {(a) => <input {...a} type="date" value={value.to} min={value.from || undefined} onChange={(e) => set({ to: e.target.value })} className={inputClass(problem ?? undefined)} />}
        </FormField>
        <FormField label="Customer">
          {(a) => <SearchableSelect {...a} value={value.customerId} options={customers} onChange={(v) => set({ customerId: v, divisionId: "", groupId: "" })} searchPlaceholder="Search customer…" />}
        </FormField>
        <FormField label="Division">
          {(a) => <SearchableSelect {...a} value={value.divisionId} options={divisions} onChange={(v) => set({ divisionId: v, groupId: "" })} searchPlaceholder="Search division…" />}
        </FormField>
        <FormField label="Supplier">
          {(a) => <SearchableSelect {...a} value={value.supplierId} options={pick("All suppliers", options.suppliers)} onChange={(v) => set({ supplierId: v })} searchPlaceholder="Search supplier…" />}
        </FormField>
        <FormField label="Group">
          {(a) => <SearchableSelect {...a} value={value.groupId} options={groups} onChange={(v) => set({ groupId: v })} searchPlaceholder="Search group…" />}
        </FormField>
        <FormField label="City">
          {(a) => <SearchableSelect {...a} value={value.cityId} options={pick("All cities", options.cities)} onChange={(v) => set({ cityId: v })} searchPlaceholder="Search city…" />}
        </FormField>
        <FormField label="Vehicle type">
          {(a) => <SearchableSelect {...a} value={value.vehicleTypeId} options={pick("All vehicle types", options.vehicleTypes)} onChange={(v) => set({ vehicleTypeId: v })} searchPlaceholder="Search vehicle type…" />}
        </FormField>
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <FormField label="Booking status" className="min-w-0">
          {(a) => <SegmentedField {...a} name="status" value={value.status} onChange={(v) => set({ status: v })} options={[{ value: "", label: "Both" }, ...options.statuses]} />}
        </FormField>
        <button type="button" onClick={onReset} disabled={isDefault} className={cn("inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold ring-1 ring-slate-300 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50")}>
          <RotateCcw className="size-4" aria-hidden /> Reset filters
        </button>
      </div>
    </section>
  );
}
