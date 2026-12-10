"use client";

import { useMemo, useState } from "react";
import { Ban, CalendarRange, ListChecks, PencilLine, Plus } from "lucide-react";
import { DateRangePicker, spanDays } from "@/components/admin/form/DateRangePicker";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { ActionMenu, type ActionItem } from "@/components/admin/ui/ActionMenu";
import { btnPrimary } from "@/components/admin/ui/buttons";
import { useCan } from "@/lib/admin/permissions";
import type { BookingFormOptions } from "@/lib/admin/bookings";
import { useGroupOptions, type Group, type GroupOptions } from "@/lib/admin/groupBookings";
import { cn } from "@/lib/utils/cn";
import { CancelGroupDialog, EditGroupDialog, GroupBookingsDialog } from "./GroupDialogs";

type Action = "edit" | "cancel" | "bookings";
const showDate = (s: string) => (s ? s.split("-").reverse().join("-") : "");

/** Open (some booking is not cancelled), Cancelled (every booking cancelled) or No bookings yet. */
const statusOf = (g: Group) => (g.liveCount > 0 ? { label: "Active", tone: "bg-emerald-100 text-emerald-700" } : g.bookingCount > 0 ? { label: "Cancelled", tone: "bg-red-100 text-red-700" } : { label: "No bookings", tone: "bg-slate-100 text-slate-600" });

const menu = (g: Group, open: (a: Action, g: Group) => void): ActionItem[] => {
  const P = "group-bookings";
  return [
    { label: "Edit group info", icon: <PencilLine className="size-4" />, onSelect: () => open("edit", g), perm: { page: P, op: "edit" } },
    { label: "Add / remove group booking", icon: <ListChecks className="size-4" />, onSelect: () => open("bookings", g), perm: { page: P, op: "edit" } },
    { label: "Cancel all booking", icon: <Ban className="size-4" />, onSelect: () => open("cancel", g), disabled: g.liveCount === 0, hint: g.liveCount === 0 ? "This group has no open booking" : undefined, perm: { page: P, op: "cancel" }, danger: true },
  ];
};

const text = (v: string) => (v ? <span className="block max-w-[16rem] truncate" title={v}>{v}</span> : <span className="text-slate-300">—</span>);

/** The groups created in a date frame (last 90 days to begin with), with the row actions. Clicking a group name opens its Excel upload. */
export function GroupTable({ opts, onCreate, onOpen }: { opts: BookingFormOptions; onCreate: () => void; onOpen: (g: Group) => void }) {
  const o = useGroupOptions();
  if (o.isPending) return <div className="h-48 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" aria-label="Loading" />;
  if (o.isError || !o.data) return <p role="alert" className="rounded-2xl bg-white p-8 text-center text-sm font-medium text-red-600 ring-1 ring-slate-200">Could not load the groups. Please refresh the page.</p>;
  return <Screen opts={opts} limits={o.data} onCreate={onCreate} onOpen={onOpen} />;
}

function Screen({ opts, limits, onCreate, onOpen }: { opts: BookingFormOptions; limits: GroupOptions; onCreate: () => void; onOpen: (g: Group) => void }) {
  const can = useCan();
  const [range, setRange] = useState({ from: limits.from, to: limits.to });
  const [dialog, setDialog] = useState<{ action: Action; group: Group } | null>(null);
  const open = (action: Action, group: Group) => setDialog({ action, group });
  const close = () => setDialog(null);
  const problem = !range.from || !range.to ? "Choose the dates." : range.to < range.from ? "The to date cannot be before the from date." : spanDays(range.from, range.to) > limits.maxRangeDays ? `Choose at most ${limits.maxRangeDays} days.` : null;
  const isDefault = range.from === limits.from && range.to === limits.to;
  const extra = useMemo((): Record<string, string> => ({ from: problem ? "" : range.from, to: problem ? "" : range.to }), [range, problem]);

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
  ], [can, onOpen]);

  return (
    <>
      <section className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
        <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,24rem)_auto]">
          <div>
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500"><CalendarRange className="size-3.5" aria-hidden />Group created between</p>
            <DateRangePicker from={range.from} to={range.to} today={limits.today} defaultRange={{ from: limits.from, to: limits.to }} maxDays={limits.maxRangeDays} error={problem ?? undefined} onChange={(from, to) => setRange({ from, to })} />
          </div>
          <button type="button" disabled={isDefault} onClick={() => setRange({ from: limits.from, to: limits.to })} className="inline-flex h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold uppercase tracking-wide ring-1 ring-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">Clear filters</button>
        </div>
      </section>
      <ServerDataTable<Group>
        queryKey="group-bookings" endpoint="/group-bookings" columns={columns} rowKey={(g) => g.id} defaultSort="createdOn" defaultDir="desc"
        searchPlaceholder="Search group, event, company, division or remarks…" extra={extra} enabled={!problem} disabledMessage={problem ?? ""}
        toolbar={can("group-bookings", "add") ? <button type="button" onClick={onCreate} className={btnPrimary}><Plus className="size-4" aria-hidden />Create new group</button> : undefined}
        emptyTitle="No group found" emptyHint="No group was created in these dates. Try a wider date range, or create a new group."
      />
      {dialog?.action === "edit" && <EditGroupDialog group={dialog.group} opts={opts} limits={limits.maxLength} onClose={close} />}
      {dialog?.action === "cancel" && <CancelGroupDialog group={dialog.group} limits={limits.maxLength} onClose={close} />}
      {dialog?.action === "bookings" && <GroupBookingsDialog group={dialog.group} onClose={close} onUpload={() => { const g = dialog.group; close(); onOpen(g); }} />}
    </>
  );
}

