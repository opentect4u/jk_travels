"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { encodeId } from "@/lib/utils/idToken";
import { Ban, Plus, CircleCheck, CircleOff, Eraser, Repeat2, Send, Truck, Copy, Eye, FileText, Mail, MessageSquareShare, MessageSquareText, Printer, Tags, Undo2, UsersRound } from "lucide-react";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { ActionMenu, type ActionItem } from "@/components/admin/ui/ActionMenu";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnPrimary } from "@/components/admin/ui/buttons";
import { useUpcomingOptions, type UpcomingOptions, type UpcomingRow } from "@/lib/admin/upcomingBookings";
import { cn } from "@/lib/utils/cn";
import { AllotDialog, ClearAllotmentDialog, EditDriverDialog, SupplierPartsDialog } from "./AllotDialog";
import { BookingView } from "./BookingView";
import { SlipReceivedDialog, CancelDialog, ConfirmDialog, DispatchDialog, UndispatchDialog, CloneDialog, GuestsDialog, LabelsDialog, RemarksDialog } from "./Dialogs";
import { DownloadMenu } from "./DownloadMenu";
import { useKeptFilters } from "./FiltersKeeper";
import { blankFilters, filtersToExtra, frameProblem, type Filters } from "./FilterBar";
import { BookingFilters } from "./BookingFilters";
import { useCan } from "@/lib/admin/permissions";
import { ConfirmationDialog } from "./Confirmation";
import { GuestDetailsDialog } from "./Details";
import { DutySlipDialog, PlacardDialog } from "./Prints";
import { rowTint } from "./shared";
import { splitWide, BookingCell, CustomerCell, DateCell, DriverCell, GuestCell, LocationCell, RemarksCell, StatusCell, VehicleCell } from "./Cells";

type Action = "view" | "allot" | "reallot" | "editDriver" | "clearAllot" | "parts" | "dispatch" | "undispatch" | "slipReceived" | "sendConfirmation" | "sendDetails" | "sendVehicle" | "unconfirm" | "confirm" | "labels" | "remarks" | "guests" | "dutyslip" | "placard" | "clone" | "cancel" | "edit";

/** An own-vehicle booking sends its details to the driver only; a supplier booking to the supplier and the driver. */
const detailsLabel = (r: UpcomingRow) => (r.supplier ? "Send details to supplier & driver" : "Send details to driver");

/** The ▾ menu of a row; each entry shows only for a user who has that operation (page "upcoming-bookings"). */
const menuItems = (r: UpcomingRow, open: (a: Action, r: UpcomingRow) => void): ActionItem[] => {
  const P = "upcoming-bookings";
  const view: ActionItem = { label: "View booking", icon: <Eye className="size-4" />, onSelect: () => open("view", r), perm: { page: P, op: "view" } };
  // a booking that is cancelled, dispatched or further along can only be viewed
  // a dispatched booking can only be viewed, or have its dispatch cancelled (back to Allotted)
  if (r.status === "4") return [view, { label: "Send details to customer & guest", icon: <Mail className="size-4" />, onSelect: () => open("sendVehicle", r), perm: { page: P, op: "notify" } }, { label: detailsLabel(r), icon: <MessageSquareShare className="size-4" />, onSelect: () => open("sendDetails", r), perm: { page: P, op: "notify" } }, { label: "Duty slip received", icon: <FileText className="size-4" />, onSelect: () => open("slipReceived", r), perm: { page: P, op: "dispatch" } }, { label: "Cancel dispatch", icon: <Undo2 className="size-4" />, onSelect: () => open("undispatch", r), perm: { page: P, op: "dispatch" }, danger: true }];
  if (r.status !== "2" && r.status !== "3") return [view];
  // an unconfirmed booking has nothing to send, allot or print yet: only view, confirm, edit and cancel
  if (r.bookingType === "2") return [
    view,
    { label: "Confirm booking", icon: <CircleCheck className="size-4" />, onSelect: () => open("confirm", r), perm: { page: P, op: "confirm" } },
    { label: "Edit booking", icon: <FileText className="size-4" />, onSelect: () => open("edit", r), perm: { page: P, op: "edit" } },
    { label: "Cancel booking", icon: <Ban className="size-4" />, onSelect: () => open("cancel", r), perm: { page: P, op: "cancel" }, danger: true },
  ];
  return [
    view,
    { label: "Edit booking", icon: <FileText className="size-4" />, onSelect: () => open("edit", r), perm: { page: P, op: "edit" } },
    { label: "Send booking confirmation", icon: <Mail className="size-4" />, onSelect: () => open("sendConfirmation", r), disabled: r.bookingType === "2", hint: r.bookingType === "2" ? "Confirm the booking first" : undefined, perm: { page: P, op: "notify" } },
    // an Allotted booking can be allotted again or have its allotment taken away
    ...(r.status === "3" ? [
      { label: detailsLabel(r), icon: <MessageSquareShare className="size-4" />, onSelect: () => open("sendDetails", r), perm: { page: P, op: "notify" } } as ActionItem,
      { label: "Send details to customer & guest", icon: <Mail className="size-4" />, onSelect: () => open("sendVehicle", r), disabled: !r.hasVehicle || !r.hasDriver, hint: !r.hasVehicle || !r.hasDriver ? "Add the vehicle and driver first" : undefined, perm: { page: P, op: "notify" } } as ActionItem,
      { label: "Dispatch", icon: <Send className="size-4" />, onSelect: () => open("dispatch", r), disabled: !r.hasVehicle || !r.hasDriver, hint: !r.hasVehicle || !r.hasDriver ? "Add the vehicle and driver first" : undefined, perm: { page: P, op: "dispatch" } } as ActionItem,
      // edit what was allotted: a supplier booking changes its vehicle / driver in place; an own-vehicle booking picks the vehicle and driver again
      ...(r.supplier ? [{ label: "Edit vehicle & driver", icon: <Truck className="size-4" />, onSelect: () => open("parts", r), perm: { page: P, op: "allot" } } as ActionItem]
        : [{ label: "Edit driver", icon: <UsersRound className="size-4" />, onSelect: () => open("editDriver", r), perm: { page: P, op: "allot" } } as ActionItem]),
      { label: r.supplier ? "Change supplier / own vehicle" : "Edit vehicle & driver / supplier", icon: r.supplier ? <Repeat2 className="size-4" /> : <Truck className="size-4" />, onSelect: () => open("reallot", r), perm: { page: P, op: "allot" } } as ActionItem,
      { label: "Clear allotment", icon: <Eraser className="size-4" />, onSelect: () => open("clearAllot", r), perm: { page: P, op: "allot" }, danger: true } as ActionItem,
    ] : []),
    { label: "Add / remove labels", icon: <Tags className="size-4" />, onSelect: () => open("labels", r), perm: { page: P, op: "labels" } },
    { label: "Edit remarks", icon: <MessageSquareText className="size-4" />, onSelect: () => open("remarks", r), perm: { page: P, op: "remarks" } },
    { label: "Add / remove guests", icon: <UsersRound className="size-4" />, onSelect: () => open("guests", r), perm: { page: P, op: "details" } },
    { label: "Print duty slip", icon: <Printer className="size-4" />, onSelect: () => open("dutyslip", r), perm: { page: P, op: "dutyslip" } },
    { label: "Create placard", icon: <FileText className="size-4" />, onSelect: () => open("placard", r), perm: { page: P, op: "placard" } },
    { label: "Clone duty details", icon: <Copy className="size-4" />, onSelect: () => open("clone", r), perm: { page: P, op: "clone" } },
    // only a Booked (not yet allotted) booking can be unconfirmed; an unconfirmed one can be confirmed again
    ...(r.bookingType === "2"
      ? [{ label: "Confirm booking", icon: <CircleCheck className="size-4" />, onSelect: () => open("confirm", r), perm: { page: P, op: "confirm" } } as ActionItem]
      : r.status === "2" ? [{ label: "Unconfirm booking", icon: <CircleOff className="size-4" />, onSelect: () => open("unconfirm", r), perm: { page: P, op: "confirm" } } as ActionItem] : []),
    { label: "Cancel booking", icon: <Ban className="size-4" />, onSelect: () => open("cancel", r), perm: { page: P, op: "cancel" }, danger: true },
  ];
};

const columnsFor = (open: (a: Action, r: UpcomingRow) => void, showBranch: boolean): Column<UpcomingRow>[] => [
  { key: "bookingNo", header: "Booking", sortable: true, width: "sm:w-[12%]", cell: (r) => <BookingCell r={r} /> },
  { key: "date", header: "Date & time", sortable: true, width: "sm:w-[13%]", cell: (r) => <DateCell r={r} /> },
  { key: "customer", header: "Customer", sortable: true, hideBelow: "md", width: "w-[12%]", cell: (r) => <CustomerCell r={r} showBranch={showBranch} /> },
  { key: "guest", header: "Guest", hideBelow: "xl", width: "w-[10%]", cell: (r) => <GuestCell r={r} /> },
  { key: "vehicle", header: "Vehicle no. & type", hideBelow: "lg", width: "w-[11%]", cell: (r) => <VehicleCell r={r} /> },
  { key: "driver", header: "Driver & supplier", hideBelow: "lg", width: "w-[11%]", cell: (r) => <DriverCell r={r} /> },
  { key: "location", header: "Location", sortable: true, sortKey: "city", hideBelow: "lg", width: "w-[12%]", cell: (r) => <LocationCell r={r} /> },
  { key: "remarks", header: "Remarks", hideBelow: "xl", width: "w-[9%]", cell: (r) => <RemarksCell r={r} /> },
  { key: "status", header: "Status", sortable: true, hideBelow: "lg", width: "w-[10%]", cell: (r) => <StatusCell r={r} onAllot={(row) => open("allot", row)} onParts={(row) => open("parts", row)} onDispatch={(row) => open("dispatch", row)} onSlip={(row) => open("slipReceived", row)} /> },
  {
    key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-28 sm:w-32",
    cell: (r) => (
      <div className="flex justify-end">
        <ActionMenu items={menuItems(r, open)} label="Action" ariaLabel={`Actions for booking ${r.bookingNo}`} />
      </div>
    ),
  },
];

/** Booking > Bookings > Upcoming: booked / allotted bookings inside a date frame (today + tomorrow by default), newest date first, colour-coded by dispatch time. */
export function UpcomingBookings({ tab }: { tab: string }) {
  const opts = useUpcomingOptions();
  if (opts.isPending) return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" aria-label="Loading" />;
  if (opts.isError || !opts.data) return <p role="alert" className="rounded-2xl bg-white p-8 text-center text-sm font-medium text-red-600 ring-1 ring-slate-200">Could not load the filters. Please refresh the page.</p>;
  return <Screen options={opts.data} tab={tab} />;
}

function Screen({ options, tab }: { options: UpcomingOptions; tab: string }) {
  const [kept, setFilters] = useKeptFilters(tab);
  const filters: Filters = kept ?? blankFilters(options, tab);
  const can = useCan();
  const [dialog, setDialog] = useState<{ action: Action; row: UpcomingRow } | null>(null);
  const router = useRouter();
  const open = (action: Action, row: UpcomingRow) => {
    if (action === "edit") { void encodeId("booking", row.id).then((t) => router.push(`/admin/booking/${t}/edit`)); return; } // a page, not a dialog
    setDialog({ action, row });
  };
  const close = () => setDialog(null);
  // a finished allotment just closes; sending the details is chosen from the row menu
  const allotted = () => close();
  const columns = useMemo(() => splitWide(columnsFor(open, options.showBranch), options.showBranch), [options.showBranch]);
  const problem = frameProblem(filters, options.maxRangeDays);
  const qc = useQueryClient();
  const [round, setRound] = useState(0); // Refresh also empties fields that were typed but never searched
  // while the date frame is invalid nothing is asked (the filter bar explains why)
  const extra = useMemo((): Record<string, string> => (problem ? { from: "", to: "", tab } : { ...filtersToExtra(filters), tab }), [filters, problem, tab]);

  return (
    <>
      <PageHeader title={tab === "all" ? "All bookings" : `${options.tabs.find((t) => t.value === tab)?.label ?? ""} bookings`} description="Bookings in the chosen dates, earliest garage-out time first. Each tab opens with its own dates; change them and press Search." actions={(can("bookings", "add") || (can("upcoming-bookings", "export") && !problem)) ? (
        <div className="flex flex-wrap items-center gap-3">
          {can("bookings", "add") && <Link href="/admin/booking/new" className={btnPrimary}><Plus className="size-4" aria-hidden />Add new Booking</Link>}
          {can("upcoming-bookings", "export") && !problem && <DownloadMenu extra={extra} />}
        </div>
      ) : undefined} />
      <StatusTabs tabs={options.tabs} value={tab} />
      <BookingFilters key={`${tab}:${round}`} applied={filters} options={options} tab={tab} onSearch={setFilters}
        onRefresh={() => { setFilters(null); setRound((r) => r + 1); void qc.invalidateQueries({ queryKey: ["admin", "upcoming-bookings"] }); }} />
      <Legend soon={options.soonMinutes} />
      <ServerDataTable<UpcomingRow>
        queryKey="upcoming-bookings" endpoint="/booking-list" columns={columns} rowKey={(r) => r.id} defaultSort="garage" defaultDir="asc"
        searchPlaceholder="Search booking no., customer, guest, car, driver…" extra={extra} enabled={!problem} disabledMessage={problem ?? ""}
        dense refetchSeconds={options.refreshSeconds} rowClassName={(r) => rowTint(r.alert)}
        emptyTitle={`No ${tab === "all" ? "" : `${options.tabs.find((t) => t.value === tab)?.label.toLowerCase()} `}bookings`} emptyHint="Nothing matches these dates and filters. Try a wider date range."
      />
      <BookingView id={dialog?.action === "view" ? dialog.row.id : null} onClose={close} />
      {dialog?.action === "allot" && <AllotDialog row={dialog.row} options={options} onClose={close} onDone={allotted} />}
      {dialog?.action === "editDriver" && <EditDriverDialog row={dialog.row} onClose={close} onDone={allotted} />}
      {dialog?.action === "reallot" && <AllotDialog row={dialog.row} options={options} onClose={close} onDone={allotted} re />}
      {dialog?.action === "sendVehicle" && <ConfirmationDialog kind="vehicle" row={dialog.row} onClose={close} />}
      {dialog?.action === "sendDetails" && <GuestDetailsDialog row={dialog.row} onClose={close} />}
      {dialog?.action === "sendConfirmation" && <ConfirmationDialog row={dialog.row} onClose={close} />}
      {dialog?.action === "slipReceived" && <SlipReceivedDialog row={dialog.row} onClose={close} />}
      {dialog?.action === "undispatch" && <UndispatchDialog row={dialog.row} onClose={close} />}
      {dialog?.action === "dispatch" && <DispatchDialog row={dialog.row} onClose={close} />}
      {dialog?.action === "parts" && <SupplierPartsDialog row={dialog.row} options={options} onClose={close} onDone={allotted} />}
      {dialog?.action === "clearAllot" && <ClearAllotmentDialog row={dialog.row} onClose={close} />}
      {dialog?.action === "labels" && <LabelsDialog row={dialog.row} options={options} onClose={close} />}
      {dialog?.action === "remarks" && <RemarksDialog row={dialog.row} options={options} onClose={close} />}
      {dialog?.action === "guests" && <GuestsDialog row={dialog.row} options={options} onClose={close} />}
      {dialog?.action === "dutyslip" && <DutySlipDialog row={dialog.row} options={options} onClose={close} />}
      {dialog?.action === "placard" && <PlacardDialog row={dialog.row} options={options} onClose={close} />}
      {dialog?.action === "clone" && <CloneDialog row={dialog.row} options={options} onClose={close} />}
      {(dialog?.action === "unconfirm" || dialog?.action === "confirm") && <ConfirmDialog row={dialog.row} confirm={dialog.action === "confirm"} onClose={close} />}
      {dialog?.action === "cancel" && <CancelDialog row={dialog.row} options={options} onClose={close} />}
    </>
  );
}

/** The tabs above the filters, across the full width. Each is a link to its own address, the same addresses as the Booking menu, so menu and tab always agree. */
function StatusTabs({ tabs, value }: { tabs: { value: string; label: string }[]; value: string }) {
  return (
    <nav aria-label="Booking status" className="mb-4 grid rounded-2xl bg-white p-1.5 ring-1 ring-slate-200" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
      {tabs.map((t) => (
        <Link key={t.value} href={`/admin/booking/list/${t.value}`} aria-current={value === t.value ? "page" : undefined}
          className={cn("truncate rounded-xl px-1 py-3 text-center text-sm font-bold transition-colors sm:px-3 sm:py-3.5 sm:text-lg lg:text-xl", value === t.value ? "bg-brand text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}>
          {t.label}
        </Link>
      ))}
    </nav>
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
