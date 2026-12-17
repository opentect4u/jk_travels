"use client";

import { useId, useMemo, useRef, useState } from "react";
import { RotateCcw, Search, X } from "lucide-react";
import { DateRangePicker, spanDays } from "@/components/admin/form/DateRangePicker";
import type { UpcomingOptions } from "@/lib/admin/upcomingBookings";
import { cn } from "@/lib/utils/cn";

/** Every filter but the dates and the status holds a list: a booking matches when it has ANY of a filter's values, and ALL the filters match. */
export interface Filters {
  from: string; to: string;
  customerIds: string[]; divisionIds: string[]; supplierIds: string[]; groupIds: string[]; cityIds: string[]; vehicleTypeIds: string[];
  guestNames: string[]; guestPhones: string[];
}

/** `tab` = a booking list tab: it opens with its own dates (Upcoming: today to 3 months ahead; the others: 4 months back to next month). */
export const blankFilters = (o: UpcomingOptions, tab?: string): Filters => ({
  from: (tab && o.frames[tab]?.from) || o.from, to: (tab && o.frames[tab]?.to) || o.to, customerIds: [], divisionIds: [], supplierIds: [], groupIds: [], cityIds: [], vehicleTypeIds: [], guestNames: [], guestPhones: [],
});

/** The request parameters of the filters (lists as "1,2,3"; typed guest names one per line). */
export const filtersToExtra = (f: Filters): Record<string, string> => ({
  from: f.from, to: f.to,
  customerIds: f.customerIds.join(","), divisionIds: f.divisionIds.join(","), supplierIds: f.supplierIds.join(","), groupIds: f.groupIds.join(","),
  cityIds: f.cityIds.join(","), vehicleTypeIds: f.vehicleTypeIds.join(","), guestNames: f.guestNames.join("\n"), guestPhones: f.guestPhones.join(","),
});

/** Why the date frame cannot be searched (null = it can). */
export const frameProblem = (f: Filters, max: number): string | null => {
  if (!f.from || !f.to) return "Choose both dates.";
  if (f.to < f.from) return "The to date cannot be before the from date.";
  if (spanDays(f.from, f.to) > max) return `Choose at most ${max} days.`;
  return null;
};

// ---- the search box: type, pick from the suggestions, every pick becomes a chip ----------------------------------------------------------------------
type Kind = "customer" | "division" | "supplier" | "group" | "city" | "vehicle" | "guestName" | "guestPhone";
interface Item { kind: Kind; value: string; label: string; hint?: string }

const KINDS: { kind: Kind; title: string; field: keyof Filters; chip: string }[] = [
  { kind: "customer", title: "Customer", field: "customerIds", chip: "bg-sky-50 text-sky-800 ring-sky-200" },
  { kind: "division", title: "Division", field: "divisionIds", chip: "bg-indigo-50 text-indigo-800 ring-indigo-200" },
  { kind: "supplier", title: "Supplier", field: "supplierIds", chip: "bg-amber-50 text-amber-800 ring-amber-200" },
  { kind: "group", title: "Group", field: "groupIds", chip: "bg-violet-50 text-violet-800 ring-violet-200" },
  { kind: "city", title: "City", field: "cityIds", chip: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  { kind: "vehicle", title: "Vehicle type", field: "vehicleTypeIds", chip: "bg-rose-50 text-rose-800 ring-rose-200" },
  { kind: "guestName", title: "Guest name", field: "guestNames", chip: "bg-teal-50 text-teal-800 ring-teal-200" },
  { kind: "guestPhone", title: "Guest number", field: "guestPhones", chip: "bg-slate-100 text-slate-800 ring-slate-300" },
];
const meta = (k: Kind) => KINDS.find((x) => x.kind === k)!;
const PER_GROUP_IDLE = 6, PER_GROUP_TYPING = 8;

function FilterSearch({ value, onChange, options }: { value: Filters; onChange: (v: Filters) => void; options: UpcomingOptions }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  // everything that can be picked (the guest entries are made from what is typed)
  const catalogue = useMemo<Item[]>(() => {
    const customers = new Map<number, string>();
    for (const d of options.divisions) if (!customers.has(d.customerId)) customers.set(d.customerId, options.showBranch && d.branchName ? `${d.customerName} (${d.branchName})` : d.customerName);
    return [
      ...[...customers].map(([id, label]) => ({ kind: "customer" as const, value: String(id), label })),
      ...options.divisions.map((d) => ({ kind: "division" as const, value: String(d.id), label: d.name, hint: d.customerName })),
      ...options.suppliers.map((x) => ({ kind: "supplier" as const, value: String(x.id), label: x.label })),
      ...options.groups.map((x) => ({ kind: "group" as const, value: String(x.id), label: x.label })),
      ...options.cities.map((x) => ({ kind: "city" as const, value: String(x.id), label: x.label })),
      ...options.vehicleTypes.map((x) => ({ kind: "vehicle" as const, value: String(x.id), label: x.label })),
    ];
  }, [options]);

  const chips = useMemo<Item[]>(() => KINDS.flatMap(({ kind, field }) => (value[field] as string[]).map((v) => {
    const found = catalogue.find((c) => c.kind === kind && c.value === v);
    return { kind, value: v, label: found?.label ?? v, hint: found?.hint };
  })), [value, catalogue]);
  const isChosen = (i: Item) => (value[meta(i.kind).field] as string[]).includes(i.value);

  const q = query.trim(), lq = q.toLowerCase();
  const groups = useMemo(() => {
    const limit = q ? PER_GROUP_TYPING : PER_GROUP_IDLE;
    const out: { title: string; kind: Kind; items: Item[]; more: number }[] = [];
    for (const { kind, title } of KINDS) {
      let items: Item[];
      if (kind === "guestName") items = q && !(value.guestNames).includes(q) ? [{ kind, value: q, label: `Guest name contains “${q}”` }] : [];
      else if (kind === "guestPhone") { const digits = q.replace(/\D/g, ""); items = q && digits.length >= 3 && digits === q.replace(/[\s+-]/g, "") && !value.guestPhones.includes(digits) ? [{ kind, value: digits, label: `Guest number contains ${digits}` }] : []; }
      else items = catalogue.filter((c) => c.kind === kind && !isChosen(c) && (!lq || c.label.toLowerCase().includes(lq) || (c.hint ?? "").toLowerCase().includes(lq)));
      if (items.length) out.push({ kind, title, items: items.slice(0, limit), more: Math.max(items.length - limit, 0) });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogue, q, lq, value]);
  const flat = groups.flatMap((g) => g.items);
  const firstIndex = groups.map((_, gi) => groups.slice(0, gi).reduce((n, g) => n + g.items.length, 0)); // position of each group's first item in `flat`
  const current = Math.min(active, Math.max(flat.length - 1, 0));

  const add = (i: Item) => {
    const field = meta(i.kind).field;
    onChange({ ...value, [field]: [...(value[field] as string[]), i.value] });
    setQuery(""); setActive(0); setOpen(true); // the buttons never take the focus, so the cursor stays in the box
  };
  const remove = (i: Item) => { const field = meta(i.kind).field; onChange({ ...value, [field]: (value[field] as string[]).filter((x) => x !== i.value) }); };

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      if (flat.length) setActive(e.key === "ArrowDown" ? (current + 1) % flat.length : (current - 1 + flat.length) % flat.length);
    } else if (e.key === "Enter") {
      if (open && flat[current]) { e.preventDefault(); add(flat[current]); } else e.preventDefault();
    } else if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); }
    else if (e.key === "Backspace" && !query && chips.length) remove(chips[chips.length - 1]);
    else if (e.key === "Tab") setOpen(false);
  }

  return (
    <div ref={box} className="relative min-w-0" onBlur={(e) => { if (!box.current?.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <div onClick={() => input.current?.focus()} className="flex min-h-11 cursor-text flex-wrap items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 ring-1 ring-slate-300 transition-shadow focus-within:ring-2 focus-within:ring-brand/40">
        <Search className="size-4 shrink-0 text-slate-400" aria-hidden />
        {chips.map((c) => (
          <span key={`${c.kind}:${c.value}`} className={cn("inline-flex max-w-full items-center gap-1 rounded-lg py-0.5 pl-2 pr-1 text-xs font-semibold ring-1", meta(c.kind).chip)} title={`${meta(c.kind).title}: ${c.label}`}>
            <span className="font-normal opacity-70">{meta(c.kind).title}:</span><span className="truncate">{c.label}</span>
            <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.stopPropagation(); remove(c); }} aria-label={`Remove ${meta(c.kind).title} ${c.label}`} className="grid size-4 place-items-center rounded hover:bg-black/10"><X className="size-3" /></button>
          </span>
        ))}
        <input ref={input} name="filterSearch" value={query} role="combobox" aria-expanded={open} aria-controls={open ? listId : undefined} aria-autocomplete="list" autoComplete="off"
          aria-activedescendant={open && flat[current] ? `${listId}-${current}` : undefined}
          placeholder={chips.length ? "Add more…" : "Filter by customer, division, supplier, group, city, vehicle type, guest name or number…"}
          onFocus={() => setOpen(true)} onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }} onKeyDown={onKeyDown}
          className="h-8 min-w-[12rem] flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400" />
      </div>
      {open && (
        <div id={listId} role="listbox" aria-multiselectable className="menu-in absolute left-0 right-0 z-40 mt-1.5 max-h-[22rem] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl shadow-slate-900/10">
          {groups.length === 0 ? <p className="px-3 py-4 text-sm text-slate-500">{q ? "Nothing matches. Keep typing to filter by guest name or number." : "Everything is already chosen."}</p> : groups.map((g, gi) => (
            <div key={g.kind} role="group" aria-label={g.title}>
              <p className="px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">{g.title}</p>
              {g.items.map((it, ii) => {
                const mine = firstIndex[gi] + ii;
                return (
                  <button key={`${it.kind}:${it.value}`} id={`${listId}-${mine}`} type="button" role="option" aria-selected={mine === current} tabIndex={-1}
                    onMouseDown={(e) => e.preventDefault()} onClick={() => add(it)} onMouseEnter={() => setActive(mine)}
                    className={cn("flex w-full items-baseline justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm", mine === current ? "bg-brand/10" : "hover:bg-slate-50")}>
                    <span className="min-w-0 truncate text-slate-900">{it.label}</span>
                    {it.hint && <span className="shrink-0 truncate text-xs text-slate-500">{it.hint}</span>}
                  </button>
                );
              })}
              {g.more > 0 && <p className="px-3 pb-1 text-xs text-slate-400">+{g.more} more: keep typing to narrow it down</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The filters of the upcoming list: one search box (type, pick from the suggestions, several of each kind) and the date frame (calendar with quick choices),
 * Every pick shows as a chip; Backspace removes the last one.
 */
export function FilterBar({ value, onChange, options, onReset, isDefault }: { value: Filters; onChange: (v: Filters) => void; options: UpcomingOptions; onReset: () => void; isDefault: boolean }) {
  const problem = frameProblem(value, options.maxRangeDays);
  return (
    <section aria-label="Filters" className="mb-4 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto]">
        <FilterSearch value={value} onChange={onChange} options={options} />
        <div className="w-full lg:w-[23rem]">
          <DateRangePicker from={value.from} to={value.to} today={options.startDate.today} defaultRange={{ from: options.from, to: options.to }} maxDays={options.maxRangeDays} error={problem ?? undefined}
            onChange={(from, to) => onChange({ ...value, from, to })} />
        </div>
        <button type="button" onClick={onReset} disabled={isDefault} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold uppercase tracking-wide ring-1 ring-slate-300 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
          <RotateCcw className="size-4" aria-hidden /> Clear filters
        </button>
      </div>
      {problem && <p role="alert" className="mt-2 text-sm font-medium text-red-600">{problem}</p>}
    </section>
  );
}
