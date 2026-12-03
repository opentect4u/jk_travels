"use client";

import { useMemo, useState } from "react";
import { Ban, CalendarClock, CircleCheck, Copy, Eye, FileText, Mail, MessageSquareText, Phone, Printer, Tags, UserRound, UsersRound } from "lucide-react";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { ActionMenu, type ActionItem } from "@/components/admin/ui/ActionMenu";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnSmall } from "@/components/admin/ui/buttons";
import { useUpcomingOptions, type UpcomingOptions, type UpcomingRow } from "@/lib/admin/upcomingBookings";
import { cn } from "@/lib/utils/cn";
import { BookingView } from "./BookingView";
import { CancelDialog, CloneDialog, GuestsDialog, LabelsDialog, RemarksDialog } from "./Dialogs";
import { FilterBar, frameProblem, type Filters } from "./FilterBar";
import { DutySlipDialog, PlacardDialog } from "./Prints";
import { AlertBadge, LabelChips, StatusPill, dateSpan, rowTint } from "./shared";

type Action = "view" | "labels" | "remarks" | "guests" | "dutyslip" | "placard" | "clone" | "cancel";
const Muted = ({ children }: { children: React.ReactNode }) => <span className="text-xs italic text-slate-400">{children}</span>;

/** The ▾ menu of a row; each entry shows only for a user who has that operation (page "upcoming-bookings"). */
const menuItems = (r: UpcomingRow, open: (a: Action, r: UpcomingRow) => void): ActionItem[] => {
  const P = "upcoming-bookings";
  return [
    { label: "Send booking confirmation", icon: <Mail className="size-4" />, disabled: true, hint: "Not available yet", perm: { page: P, op: "view" } },
    { label: "Add / remove labels", icon: <Tags className="size-4" />, onSelect: () => open("labels", r), perm: { page: P, op: "labels" } },
    { label: "Edit remarks", icon: <MessageSquareText className="size-4" />, onSelect: () => open("remarks", r), perm: { page: P, op: "remarks" } },
    { label: "Add / remove guests", icon: <UsersRound className="size-4" />, onSelect: () => open("guests", r), perm: { page: P, op: "details" } },
    { label: "Print duty slip", icon: <Printer className="size-4" />, onSelect: () => open("dutyslip", r), perm: { page: P, op: "dutyslip" } },
    { label: "Create placard", icon: <FileText className="size-4" />, onSelect: () => open("placard", r), perm: { page: P, op: "placard" } },
    { label: "Clone duty details", icon: <Copy className="size-4" />, onSelect: () => open("clone", r), perm: { page: P, op: "clone" } },
    { label: "Cancel booking", icon: <Ban className="size-4" />, onSelect: () => open("cancel", r), perm: { page: P, op: "cancel" }, danger: true },
  ];
};

const columnsFor = (open: (a: Action, r: UpcomingRow) => void, showBranch: boolean): Column<UpcomingRow>[] => [
  {
    key: "bookingNo", header: "Booking", sortable: true, width: "sm:w-[16%]",
    cell: (r) => (
      <div className="min-w-0 space-y-1">
        <p className="truncate font-mono text-[13px] font-bold text-slate-900">{r.bookingNo}</p>
        <p className="text-xs text-slate-500">{r.bookingType === "1" ? "Confirmed" : "Unconfirmed"}</p>
        <LabelChips labels={r.labels} />
      </div>
    ),
  },
  {
    key: "date", header: "Date & time", sortable: true, width: "sm:w-[19%]",
    cell: (r) => (
      <div className="space-y-1">
        <p className="flex items-center gap-1.5 font-semibold text-slate-900"><CalendarClock className="size-3.5 shrink-0 text-slate-400" aria-hidden />{dateSpan(r.startDate, r.endDate)}</p>
        <p className="text-xs text-slate-500">Reports {r.reportingTime ?? "—"}{r.dropTime ? ` · drop ${r.dropTime}` : ""}</p>
        <AlertBadge row={r} />
      </div>
    ),
  },
  {
    key: "customer", header: "Customer", sortable: true, hideBelow: "md", width: "w-[15%]",
    cell: (r) => (
      <div className="min-w-0">
        <p className="truncate font-semibold text-slate-900" title={r.customer}>{r.customer}</p>
        <p className="truncate text-xs text-slate-500" title={r.division}>{r.division}{showBranch && r.branch ? ` · ${r.branch}` : ""}</p>
        {r.groupName && <p className="truncate text-xs font-medium text-brand">Group: {r.groupName}</p>}
      </div>
    ),
  },
  {
    key: "guest", header: "Guest", hideBelow: "lg", width: "w-[14%]",
    cell: (r) => (
      <div className="min-w-0 space-y-0.5">
        <p className="flex items-center gap-1.5 truncate font-medium text-slate-900"><UserRound className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.guestName ?? "—"}</span>{r.guestCount > 1 && <span className="shrink-0 rounded-full bg-slate-100 px-1.5 text-[11px] font-bold text-slate-600">+{r.guestCount - 1}</span>}</p>
        <p className="truncate text-xs text-slate-500" title={`Booked by ${r.personName}`}>By {r.personName}</p>
        {r.personPhone && <p className="flex items-center gap-1.5 text-xs text-slate-500"><Phone className="size-3 shrink-0 text-slate-400" aria-hidden />{r.personPhone}</p>}
      </div>
    ),
  },
  {
    key: "trip", header: "City · Vehicle", sortable: true, sortKey: "city", hideBelow: "xl", width: "w-[14%]",
    cell: (r) => (
      <div className="min-w-0">
        <p className="truncate font-medium text-slate-900">{r.city ?? "—"} · {r.vehicleType ?? "—"}</p>
        <p className="truncate text-xs text-slate-500" title={r.duty ?? ""}>{r.duty ?? ""}</p>
      </div>
    ),
  },
  {
    key: "allot", header: "Supplier / Car", hideBelow: "xl", width: "w-[14%]",
    cell: (r) => r.status === "3" || r.supplier || r.carNo ? (
      <div className="min-w-0">
        <p className="truncate font-medium text-slate-900">{r.supplier ?? "Own car"}</p>
        <p className="truncate text-xs text-slate-500">{[r.carNo, r.driverName].filter(Boolean).join(" · ") || "No car details"}</p>
      </div>
    ) : <Muted>Not allotted</Muted>,
  },
  { key: "status", header: "Status", sortable: true, hideBelow: "sm", width: "w-28", cell: (r) => <StatusPill status={r.status} /> },
  {
    key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-24 sm:w-44",
    cell: (r) => (
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => open("view", r)} className={btnSmall} title="View booking" aria-label={`View booking ${r.bookingNo}`}><Eye className="size-3.5" /> <span className="hidden sm:inline">View</span></button>
        <ActionMenu items={menuItems(r, open)} label="More" ariaLabel={`More actions for booking ${r.bookingNo}`} />
      </div>
    ),
  },
];

const blank = (o: UpcomingOptions): Filters => ({ from: o.from, to: o.to, customerId: "", divisionId: "", supplierId: "", groupId: "", cityId: "", vehicleTypeId: "", status: "" });

/** Booking > Bookings > Upcoming: booked / allotted bookings inside a date frame (today + tomorrow by default), newest date first, colour-coded by dispatch time. */
export function UpcomingBookings() {
  const opts = useUpcomingOptions();
  if (opts.isPending) return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" aria-label="Loading" />;
  if (opts.isError || !opts.data) return <p role="alert" className="rounded-2xl bg-white p-8 text-center text-sm font-medium text-red-600 ring-1 ring-slate-200">Could not load the filters. Please refresh the page.</p>;
  return <Screen options={opts.data} />;
}

function Screen({ options }: { options: UpcomingOptions }) {
  const [filters, setFilters] = useState<Filters>(() => blank(options));
  const [dialog, setDialog] = useState<{ action: Action; row: UpcomingRow } | null>(null);
  const open = (action: Action, row: UpcomingRow) => setDialog({ action, row });
  const close = () => setDialog(null);
  const columns = useMemo(() => columnsFor(open, options.showBranch), [options.showBranch]);
  const problem = frameProblem(filters, options.maxRangeDays);
  const isDefault = JSON.stringify(filters) === JSON.stringify(blank(options));
  // while the date frame is invalid nothing is asked (the filter bar explains why)
  const extra = useMemo(() => (problem ? { from: "", to: "" } : { ...filters }), [filters, problem]);

  return (
    <>
      <PageHeader title="Upcoming bookings" description="Booked and allotted bookings in the chosen dates, newest date first. Today and tomorrow are shown to begin with." />
      <FilterBar value={filters} onChange={setFilters} options={options} onReset={() => setFilters(blank(options))} isDefault={isDefault} />
      <Legend soon={options.soonMinutes} />
      <ServerDataTable<UpcomingRow>
        queryKey="upcoming-bookings" endpoint="/booking-list" columns={columns} rowKey={(r) => r.id} defaultSort="date" defaultDir="desc"
        searchPlaceholder="Search booking no., customer, guest, car, driver…" extra={extra} enabled={!problem} disabledMessage={problem ?? ""}
        refetchSeconds={options.refreshSeconds} rowClassName={(r) => rowTint(r.alert)}
        emptyTitle="No upcoming bookings" emptyHint="Nothing is booked or allotted in these dates for these filters. Try a wider date range."
      />
      <BookingView id={dialog?.action === "view" ? dialog.row.id : null} onClose={close} />
      {dialog?.action === "labels" && <LabelsDialog row={dialog.row} options={options} onClose={close} />}
      {dialog?.action === "remarks" && <RemarksDialog row={dialog.row} options={options} onClose={close} />}
      {dialog?.action === "guests" && <GuestsDialog row={dialog.row} options={options} onClose={close} />}
      {dialog?.action === "dutyslip" && <DutySlipDialog row={dialog.row} options={options} onClose={close} />}
      {dialog?.action === "placard" && <PlacardDialog row={dialog.row} options={options} onClose={close} />}
      {dialog?.action === "clone" && <CloneDialog row={dialog.row} options={options} onClose={close} />}
      {dialog?.action === "cancel" && <CancelDialog row={dialog.row} options={options} onClose={close} />}
    </>
  );
}

/** What the row colours mean. */
function Legend({ soon }: { soon: number }) {
  const hours = soon % 60 === 0 ? `${soon / 60} hour${soon === 60 ? "" : "s"}` : `${soon} minutes`;
  const chip = (cls: string, text: string) => <span className="inline-flex items-center gap-2"><span className={cn("size-3 rounded-sm ring-1", cls)} aria-hidden />{text}</span>;
  return (
    <p className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 px-1 text-xs text-slate-600">
      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700"><CircleCheck className="size-3.5" aria-hidden /> Colour code</span>
      {chip("bg-white ring-slate-300", "On time")}
      {chip("bg-amber-300 ring-amber-400", `Not dispatched, leaves within ${hours}`)}
      {chip("bg-red-500 ring-red-600", "Dispatch time passed, still not dispatched")}
    </p>
  );
}
