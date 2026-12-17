"use client";

import { useCallback, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Ban, FileUp, ListPlus, PencilLine, Plus, RefreshCw, Search, Trash2, Truck } from "lucide-react";
import { DateRangePicker, spanDays } from "@/components/admin/form/DateRangePicker";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { ActionMenu, type ActionItem } from "@/components/admin/ui/ActionMenu";
import { FormField, SearchableMultiSelect } from "@/components/admin/form/controls";
import { useCan } from "@/lib/admin/permissions";
import type { BookingFormOptions } from "@/lib/admin/bookings";
import { useGroupOptions, type Group, type GroupOptions } from "@/lib/admin/groupBookings";
import { cn } from "@/lib/utils/cn";
import { encodeId } from "@/lib/utils/idToken";
import { AssignBookingsDialog, CancelGroupDialog, EditGroupDialog, RemoveBookingsDialog, SupplierDialog } from "./GroupDialogs";

type Action = "edit" | "cancel" | "remove" | "assign" | "supplier" | "upload" | "newBooking";
const showDate = (s: string) => (s ? s.split("-").reverse().join("-") : "");

/** Open (some booking is not cancelled), Cancelled (every booking cancelled) or No bookings yet. */
const statusOf = (g: Group) => (g.groupStatus === "2" ? { label: "Cancelled", tone: "bg-red-100 text-red-700" } : g.liveCount > 0 ? { label: "Active", tone: "bg-emerald-100 text-emerald-700" } : g.bookingCount > 0 ? { label: "Cancelled", tone: "bg-red-100 text-red-700" } : { label: "No bookings", tone: "bg-slate-100 text-slate-600" });

/** The ▾ menu of a group: each operation has its own entry. A cancelled group has none (it is read-only). */
const menu = (g: Group, open: (a: Action, g: Group) => void): ActionItem[] => {
  const P = "group-bookings";
  if (g.groupStatus === "2") return [];
  return [
    { label: "Edit group info", icon: <PencilLine className="size-4" />, onSelect: () => open("edit", g), perm: { page: P, op: "edit" } },
    { label: "Upload from Excel", icon: <FileUp className="size-4" />, onSelect: () => open("upload", g), perm: { page: P, op: "add" } },
    { label: "Add new booking", icon: <Plus className="size-4" />, onSelect: () => open("newBooking", g), perm: { page: "bookings", op: "add" } },
    { label: "Remove booking", icon: <Trash2 className="size-4" />, onSelect: () => open("remove", g), disabled: g.bookingCount === 0, hint: g.bookingCount === 0 ? "This group has no booking" : undefined, perm: { page: P, op: "edit" } },
    { label: "Add existing bookings to group", icon: <ListPlus className="size-4" />, onSelect: () => open("assign", g), perm: { page: P, op: "edit" } },
    { label: "Send bookings to supplier", icon: <Truck className="size-4" />, onSelect: () => open("supplier", g), disabled: g.liveCount === 0, hint: g.liveCount === 0 ? "This group has no open booking" : undefined, perm: { page: P, op: "view" } },
    { label: "Cancel group", icon: <Ban className="size-4" />, onSelect: () => open("cancel", g), perm: { page: P, op: "cancel" }, danger: true },
  ];
};

const text = (v: string) => (v ? <span className="block max-w-[16rem] truncate" title={v}>{v}</span> : <span className="text-slate-300">—</span>);

/** The groups created in a date frame (last 90 days to begin with), with the row actions. Clicking a group name opens its Excel upload. */
export function GroupTable({ opts, onOpen }: { opts: BookingFormOptions; onOpen: (g: Group) => void }) {
  const o = useGroupOptions();
  if (o.isPending) return <div className="h-48 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" aria-label="Loading" />;
  if (o.isError || !o.data) return <p role="alert" className="rounded-2xl bg-white p-8 text-center text-sm font-medium text-red-600 ring-1 ring-slate-200">Could not load the groups. Please refresh the page.</p>;
  return <Screen opts={opts} limits={o.data} onOpen={onOpen} />;
}

/** What the table is searched with. Lists = any of the values; every filter given must match. */
interface GroupFilters { from: string; to: string; customerIds: string[]; divisionIds: string[]; groupIds: string[] }

/** Customer, Division, Group and the created-between dates. Nothing is searched while the fields are being filled: Search applies them, Refresh clears all and reloads. */
function Filters({ applied, opts, limits, onSearch, onRefresh }: { applied: GroupFilters; opts: BookingFormOptions; limits: GroupOptions; onSearch: (f: GroupFilters) => void; onRefresh: () => void }) {
  const [d, setD] = useState(applied);
  const [tried, setTried] = useState(false);
  const set = (p: Partial<GroupFilters>) => setD((x) => ({ ...x, ...p }));
  const customers = useMemo(() => {
    const seen = new Map<number, string>();
    for (const x of opts.divisions) if (!seen.has(x.customerId)) seen.set(x.customerId, opts.showBranch && x.branchName ? `${x.customerName} (${x.branchName})` : x.customerName);
    return [...seen].map(([id, label]) => ({ value: String(id), label }));
  }, [opts]);
  const divisions = useMemo(() => opts.divisions.map((x) => ({ value: String(x.id), label: `${x.name} · ${x.customerName}` })), [opts]);
  const groups = useMemo(() => limits.groups.map((x) => ({ value: String(x.id), label: x.label })), [limits]);
  const problem = !d.from || !d.to ? "Choose the dates." : d.to < d.from ? "The to date cannot be before the from date." : spanDays(d.from, d.to) > limits.maxRangeDays ? `Choose at most ${limits.maxRangeDays} days.` : null;
  const search = (e: React.FormEvent) => { e.preventDefault(); setTried(true); if (!problem) onSearch(d); };
  return (
    <form onSubmit={search} aria-label="Filters" className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-4">
        <FormField label="Customer">{(a) => <SearchableMultiSelect {...a} name="customerIds" values={d.customerIds} onChange={(v) => set({ customerIds: v })} options={customers} placeholder="All customers" searchPlaceholder="Search customer…" />}</FormField>
        <FormField label="Division">{(a) => <SearchableMultiSelect {...a} name="divisionIds" values={d.divisionIds} onChange={(v) => set({ divisionIds: v })} options={divisions} placeholder="All divisions" searchPlaceholder="Search division…" />}</FormField>
        <FormField label="Group">{(a) => <SearchableMultiSelect {...a} name="groupIds" values={d.groupIds} onChange={(v) => set({ groupIds: v })} options={groups} placeholder="All groups" searchPlaceholder="Search group…" />}</FormField>
        <div>
          <p className="mb-1.5 text-sm font-semibold text-slate-800">From - to date <span className="text-xs font-medium text-slate-500">(group created)</span></p>
          <DateRangePicker from={d.from} to={d.to} today={limits.today} defaultRange={{ from: limits.from, to: limits.to }} maxDays={limits.maxRangeDays} error={tried ? problem ?? undefined : undefined} onChange={(from, to) => { set({ from, to }); setTried(false); }} />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
        <button type="button" onClick={onRefresh} title="Clear every field, back to the default dates, and reload the list" className="inline-flex h-10 items-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-red-700"><RefreshCw className="size-4" aria-hidden /> Refresh</button>
        <button type="submit" className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark"><Search className="size-4" aria-hidden /> Search</button>
      </div>
    </form>
  );
}

function Screen({ opts, limits, onOpen }: { opts: BookingFormOptions; limits: GroupOptions; onOpen: (g: Group) => void }) {
  const can = useCan();
  const blank = useMemo((): GroupFilters => ({ from: limits.from, to: limits.to, customerIds: [], divisionIds: [], groupIds: [] }), [limits]);
  const [applied, setApplied] = useState<GroupFilters>(blank);
  const [round, setRound] = useState(0); // Refresh also empties fields that were typed but never searched
  const qc = useQueryClient();
  const [dialog, setDialog] = useState<{ action: Action; group: Group } | null>(null);
  const router = useRouter();
  const open = useCallback((action: Action, group: Group) => {
    if (action === "upload") { onOpen(group); return; } // the Excel upload screen of this group
    if (action === "newBooking") { void encodeId("group", group.id).then((t) => router.push(`/admin/booking/new?group=${t}`)); return; } // the New Booking page, saving into this group
    setDialog({ action, group });
  }, [onOpen, router]);
  const close = () => setDialog(null);
  const extra = useMemo((): Record<string, string> => ({ from: applied.from, to: applied.to, customerIds: applied.customerIds.join(","), divisionIds: applied.divisionIds.join(","), groupIds: applied.groupIds.join(",") }), [applied]);

  const columns = useMemo((): Column<Group>[] => [
    { key: "customer", header: "Company name", sortable: true, width: "w-[17%]", cell: (g) => text(g.customer) },
    { key: "division", header: "Division", sortable: true, width: "w-[13%]", cell: (g) => text(g.division) },
    {
      key: "groupName", header: "Group name", sortable: true, width: "w-[17%]",
      cell: (g) => can("group-bookings", "add")
        ? <button type="button" onClick={() => onOpen(g)} title="Upload bookings from an Excel sheet" className="max-w-[16rem] truncate text-left font-semibold text-brand hover:underline">{g.groupName}</button>
        : <span className="font-semibold text-slate-900">{g.groupName}</span>,
    },
    { key: "bookingCount", header: "No. of bookings", sortable: true, align: "center", width: "w-[9%]", cell: (g) => <span className="font-semibold text-slate-900">{g.bookingCount}</span> },
    { key: "createdOn", header: "Created at", sortable: true, width: "w-[10%]", cell: (g) => <span className="whitespace-nowrap text-slate-700">{showDate(g.createdOn)}</span> },
    { key: "remarks", header: "Remarks", hideBelow: "lg", width: "w-[14%]", cell: (g) => text(g.remarks) },
    { key: "status", header: "Status", width: "w-[9%]", cell: (g) => { const s = statusOf(g); return <span className={cn("inline-flex rounded-full px-2.5 py-1 text-xs font-semibold", s.tone)}>{s.label}</span>; } },
    { key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-28 sm:w-32", cell: (g) => <div className="flex justify-end"><ActionMenu items={menu(g, open)} label="Action" ariaLabel={`Actions for group ${g.groupName}`} /></div> },
  ], [can, onOpen, open]);

  return (
    <>
      <Filters key={`${round}:${JSON.stringify(applied)}`} applied={applied} opts={opts} limits={limits} onSearch={setApplied}
        onRefresh={() => { setApplied(blank); setRound((r) => r + 1); void qc.invalidateQueries({ queryKey: ["admin", "group-bookings"] }); }} />
      <ServerDataTable<Group>
        queryKey="group-bookings" endpoint="/group-bookings" columns={columns} rowKey={(g) => g.id} defaultSort="createdOn" defaultDir="desc"
        searchPlaceholder="Search group, event, company, division or remarks…" extra={extra}
        emptyTitle="No group found" emptyHint="No group was created in these dates. Try a wider date range, or create a new group."
      />
      {dialog?.action === "edit" && <EditGroupDialog group={dialog.group} opts={opts} limits={limits.maxLength} onClose={close} />}
      {dialog?.action === "cancel" && <CancelGroupDialog group={dialog.group} limits={limits.maxLength} onClose={close} />}
      {dialog?.action === "remove" && <RemoveBookingsDialog group={dialog.group} onClose={close} />}
      {dialog?.action === "assign" && <AssignBookingsDialog group={dialog.group} onClose={close} />}
      {dialog?.action === "supplier" && <SupplierDialog group={dialog.group} onClose={close} />}
    </>
  );
}

