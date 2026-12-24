"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { encodeId } from "@/lib/utils/idToken";
import { Ban, ClipboardCheck, Eye, FileSearch, ListX, MessageSquareText, Printer, UsersRound, FileText, Paperclip, Pencil, Loader2, TriangleAlert, Undo2, Receipt } from "lucide-react";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { ActionMenu, type ActionItem } from "@/components/admin/ui/ActionMenu";
import { Modal } from "@/components/admin/ui/Modal";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { CancelDialog, GuestsDialog, RemarksDialog } from "@/components/admin/booking/upcoming/Dialogs";
import { DutySlipDialog, FilledDutySlipDialog } from "@/components/admin/booking/upcoming/Prints";
import { BookingView } from "@/components/admin/booking/upcoming/BookingView";
import { splitWide, BookingCell, CustomerCell, DateCell, DriverCell, GuestCell, LocationCell, PhoneLink, RemarksCell, VehicleCell } from "@/components/admin/booking/upcoming/Cells";
import { LabelChips, showDate } from "@/components/admin/booking/upcoming/shared";
import { blankFilters, filtersToExtra, frameProblem } from "@/components/admin/booking/upcoming/FilterBar";
import { BookingFilters } from "@/components/admin/booking/upcoming/BookingFilters";
import { useKeptFilters } from "@/components/admin/booking/upcoming/FiltersKeeper";
import { InvoiceView } from "@/components/admin/operations/invoice/InvoiceView";
import { cn } from "@/lib/utils/cn";
import { errorText } from "@/components/admin/booking/upcoming/shared";
import { useCan } from "@/lib/admin/permissions";
import { dutyBase, openDutyFile, useCancelReceived, useDutyFiles, useRemoveUnbilled, useSalesDutyOptions, type DutySide } from "@/lib/admin/salesDuties";
import type { UpcomingOptions, UpcomingRow } from "@/lib/admin/upcomingBookings";

type Row = UpcomingRow & { usage: { startAt?: string | null; endAt?: string | null; days: number; hr: number; min: number; km: number; pv?: number; sv: number; saved: boolean; billType: string; hasSlip: boolean; hasFiles: boolean; invoiceNo?: string | null; invoiceId?: number | null } };
const money = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** What the duty slip says: days, hours, km and the purchase / sales value (zeros until the duty slip is entered). */
function UsageCell({ r, side }: { r: Row; side: DutySide }) {
  const u = r.usage;
  return (
    <div className="space-y-0.5 text-xs leading-snug text-slate-700">
      <p className="font-semibold text-slate-900">{u.saved ? `${u.days} day(s)` : "0 day(0)"}</p>
      <p>{u.saved ? `${u.hr} H ${u.min} M` : "00:00"}</p>
      <p>KM : {u.saved ? `${u.km} KM` : 0}</p>
      {side === "purchase" && <p>PV : {money(u.pv ?? 0)}</p>}
      <p>SV : {money(u.sv)}</p>
    </div>
  );
}

const STATUS: Record<string, { label: string; tone: string }> = {
  "1": { label: "Duty slip received", tone: "bg-amber-50 text-amber-800 ring-amber-200" },
  "2": { label: "Unbilled", tone: "bg-sky-50 text-sky-800 ring-sky-200" },
  "3": { label: "Billed", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
};
/** Where the duty is now: slip received, closed and unbilled, or billed (with the invoice number on the sales side). */
function StatusCell({ r, side, onClose }: { r: Row; side: DutySide; onClose: () => void }) {
  const can = useCan();
  const s = STATUS[r.usage.billType] ?? { label: "—", tone: "bg-slate-100 text-slate-600 ring-slate-200" };
  // the duty is not closed yet: the status is also the way to close it (same as Action > Close duty)
  const closable = r.usage.billType === "1" && can(`${side}-duty-slips`, "edit");
  return (
    <div className="space-y-1">
      {closable
        ? (
          // the status shows as it is; on hover (or keyboard focus) the same pill turns into "Close Duty" (same as Action > Close duty)
          <button type="button" onClick={onClose} title="Close this duty" aria-label={`${s.label} - close this duty`} className="group inline-grid rounded-full text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
            <span className={cn("col-start-1 row-start-1 rounded-full px-2.5 py-0.5 ring-1 transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0", s.tone)}>{s.label}</span>
            <span aria-hidden className="col-start-1 row-start-1 rounded-full bg-brand px-2.5 py-0.5 text-center text-white opacity-0 shadow-sm ring-1 ring-brand transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">Close Duty</span>
          </button>)
        : <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ring-1", s.tone)}>{s.label}</span>}
      {r.usage.invoiceNo && <p className="break-all font-mono text-[11px] text-slate-600">{r.usage.invoiceNo}</p>}
    </div>
  );
}

export type Stage = "received" | "unbilled" | "billed" | "all";
const textFor = (side: DutySide): Record<Stage, { title: string; description: string; emptyTitle: string; emptyWith: string }> => { const Side = side === "sales" ? "Sales" : "Purchase"; return {
  received: { title: `${Side} duties: duty slip received`, description: "Bookings whose signed duty slip is back and that are not billed yet. The trips of the last 30 days are shown to begin with.", emptyTitle: "No duty slip received", emptyWith: "with a received duty slip" },
  unbilled: { title: `${Side} duties: unbilled`, description: "Duties that are closed (duty slip entered and priced) and not invoiced yet. The trips of the last 30 days are shown to begin with.", emptyTitle: "No unbilled duty", emptyWith: "with a closed, unbilled duty" },
  all: { title: `${Side} duties: all`, description: "Every booking whose duty slip is received, closed or billed. The trips of the last 30 days are shown to begin with.", emptyTitle: "No duty", emptyWith: "with a duty slip" },
  billed: { title: `${Side} duties: billed`, description: "Duties that are invoiced. The trips of the last 30 days are shown to begin with.", emptyTitle: "No billed duty", emptyWith: "with a billed duty" },
}; };
type Action = "files" | "view" | "undo" | "close" | "edit" | "guests" | "remarks" | "dutyslip" | "editBooking" | "cancelBooking" | "viewSlip" | "removeUnbilled" | "invoice";

const menu = (r: Row, open: (a: Action, r: Row) => void, stage: Stage, side: DutySide): ActionItem[] => {
  const items = baseMenu(r, open, stage, side);
  if (!r.usage.hasFiles) return items;
  const file: ActionItem = { label: "View attachments", icon: <Paperclip className="size-4" />, onSelect: () => open("files", r), perm: { page: `${side}-duty-slips`, op: "view" } };
  return items.at(-1)?.danger ? [...items.slice(0, -1), file, items.at(-1)!] : [...items, file];
};
const baseMenu = (r: Row, open: (a: Action, r: Row) => void, stage: Stage, side: DutySide): ActionItem[] => stage === "all" ? baseMenu(r, open, ({ "1": "received", "2": "unbilled", "3": "billed" } as Record<string, Stage>)[r.usage.billType] ?? "billed", side) : stage === "billed" ? [
  { label: "View booking details", icon: <Eye className="size-4" />, onSelect: () => open("view", r), perm: { page: `${side}-duty-slips`, op: "view" } },
  { label: "View duty slip", icon: <FileSearch className="size-4" />, onSelect: () => open("viewSlip", r), perm: { page: `${side}-duty-slips`, op: "view" } },
  ...(side === "sales" && r.usage.invoiceId ? [{ label: "Sales invoice view & print", icon: <Receipt className="size-4" />, onSelect: () => open("invoice", r), perm: { page: "sales-invoices", op: "view" } } as ActionItem] : []),
] : stage === "unbilled" ? [
  { label: "View booking details", icon: <Eye className="size-4" />, onSelect: () => open("view", r), perm: { page: `${side}-duty-slips`, op: "view" } },
  { label: "Add / remove guests", icon: <UsersRound className="size-4" />, onSelect: () => open("guests", r), perm: { page: "upcoming-bookings", op: "details" } },
  { label: "Edit duty slip", icon: <Pencil className="size-4" />, onSelect: () => open("edit", r), perm: { page: `${side}-duty-slips`, op: "edit" } },
  { label: "Print duty slip", icon: <FileSearch className="size-4" />, onSelect: () => open("viewSlip", r), perm: { page: `${side}-duty-slips`, op: "view" } },
  { label: "Remove from unbilled", icon: <ListX className="size-4" />, onSelect: () => open("removeUnbilled", r), perm: { page: `${side}-duty-slips`, op: "edit" }, danger: true },
] : [
  { label: "Close duty", icon: <ClipboardCheck className="size-4" />, onSelect: () => open("close", r), perm: { page: `${side}-duty-slips`, op: "edit" } },
  { label: "View booking details", icon: <Eye className="size-4" />, onSelect: () => open("view", r), perm: { page: `${side}-duty-slips`, op: "view" } },
  { label: "Add / remove guests", icon: <UsersRound className="size-4" />, onSelect: () => open("guests", r), perm: { page: "upcoming-bookings", op: "details" } },
  { label: "Edit remarks", icon: <MessageSquareText className="size-4" />, onSelect: () => open("remarks", r), perm: { page: "upcoming-bookings", op: "remarks" } },
  { label: "Print duty slip", icon: <Printer className="size-4" />, onSelect: () => open("dutyslip", r), perm: { page: "upcoming-bookings", op: "dutyslip" } },
  { label: "Edit booking", icon: <Pencil className="size-4" />, onSelect: () => open("editBooking", r), perm: { page: "upcoming-bookings", op: "edit" } },
  { label: "Cancel booking", icon: <Ban className="size-4" />, onSelect: () => open("cancelBooking", r), perm: { page: "upcoming-bookings", op: "cancel" }, danger: true },
  ...(side === "sales" ? [{ label: "Cancel duty slip received", icon: <Undo2 className="size-4" />, onSelect: () => open("undo", r), perm: { page: "sales-duty-slips", op: "cancel" }, danger: true } as ActionItem] : []),
];

/** "2026-12-24 09:30" -> date over time. `fallback` = the booking's own date and time, shown muted until the duty slip says otherwise. */
function When({ at, date, time }: { at?: string | null; date: string; time: string | null }) {
  const d = at ? at.slice(0, 10) : date, t = at ? at.slice(11) : time;
  return <div className={cn("space-y-0.5 text-xs leading-snug", at ? "text-slate-900" : "text-slate-500")}><p className="font-semibold">{showDate(d)}</p><p>{t || "—"}</p></div>;
}
const Txt = ({ children }: { children: React.ReactNode }) => (children ? <span className="block break-words text-xs leading-snug text-slate-800">{children}</span> : <span className="text-slate-300">—</span>);
const Lines = ({ rows }: { rows: (React.ReactNode | null | undefined | false)[] }) => <div className="space-y-0.5 text-xs leading-snug">{rows.filter(Boolean).map((x, i) => <p key={i} className={i === 0 ? "break-words font-semibold text-slate-900" : "break-words text-slate-700"}>{x}</p>)}</div>;

/** Purchase duties on a wide screen (2xl and more): one column for each fact the client asked for, in the client's order. */
const purchaseWide = (showBranch: boolean): Column<Row>[] => [
  { key: "w-date", header: "Start date time", sortable: true, sortKey: "date", showFrom: "2xl", width: "w-[5.5%]", cell: (r) => <When at={r.usage.startAt} date={r.startDate} time={r.reportingTime} /> },
  { key: "w-end", header: "End date time", showFrom: "2xl", width: "w-[5.5%]", cell: (r) => <When at={r.usage.endAt} date={r.endDate} time={r.dropTime} /> },
  { key: "w-usage", header: "Usage", showFrom: "2xl", width: "w-[5%]", cell: (r) => <UsageCell r={r} side="purchase" /> },
  { key: "w-customer", header: "Customer", sortable: true, sortKey: "customer", showFrom: "2xl", width: "w-[6.5%]", cell: (r) => <Lines rows={[r.customer, r.division, showBranch && r.branch, r.personName && `Booked by ${r.personName}`]} /> },
  { key: "w-guest", header: "Guest details", showFrom: "2xl", width: "w-[6%]", cell: (r) => (r.guests[0] ? <Lines rows={[r.guests[0].name + (r.guestCount > 1 ? ` +${r.guestCount - 1}` : ""), r.guests[0].phone && <PhoneLink key="p" phone={r.guests[0].phone} className="text-xs" />]} /> : <Txt>{null}</Txt>) },
  { key: "w-billing", header: "Billing guest details", showFrom: "2xl", width: "w-[6%]", cell: (r) => (r.billTo === "2" && r.guests[0] ? <Lines rows={["Personal: " + r.guests[0].name, r.guests[0].phone]} /> : <Txt>{r.billTo === "2" ? "Personal" : "Company / Customer"}</Txt>) },
  { key: "w-vehicleType", header: "Vehicle type", showFrom: "2xl", width: "w-[4.5%]", cell: (r) => <Lines rows={[r.vehicleType, r.carNo && r.allotVehicleType && r.allotVehicleType !== r.vehicleType ? `Allotted ${r.allotVehicleType}` : null]} /> },
  { key: "w-carNo", header: "Vehicle no.", showFrom: "2xl", width: "w-[5%]", cell: (r) => (r.carNo ? <span className="break-all font-mono text-xs font-bold text-slate-900">{r.carNo}</span> : <span className="text-xs italic text-slate-400">Not allotted</span>) },
  { key: "w-driver", header: "Driver details", showFrom: "2xl", width: "w-[5.5%]", cell: (r) => (r.driverName || r.driverPhone ? <Lines rows={[r.driverName, r.driverPhone]} /> : <span className="text-xs italic text-slate-400">Not allotted</span>) },
  { key: "w-supplier", header: "Supplier details", showFrom: "2xl", width: "w-[6%]", cell: (r) => (r.supplier ? <Lines rows={[r.supplier, r.supplierOwner && `Owner ${r.supplierOwner}`, r.supplierPhone]} /> : r.carNo ? <span className="text-xs italic text-slate-400">Own car</span> : <Txt>{null}</Txt>) },
  { key: "w-duty", header: "Duty type", showFrom: "2xl", width: "w-[4.5%]", cell: (r) => <Txt>{r.duty}</Txt> },
  { key: "w-city", header: "City", sortable: true, sortKey: "city", showFrom: "2xl", width: "w-[4%]", cell: (r) => <Txt>{r.city}</Txt> },
  { key: "w-pickup", header: "Rep. address", showFrom: "2xl", width: "w-[6%]", cell: (r) => <Txt>{r.reportingAddress}</Txt> },
  { key: "w-drop", header: "Drop address", showFrom: "2xl", width: "w-[6%]", cell: (r) => <Txt>{r.dropAddress}</Txt> },
  { key: "w-labels", header: "Labels", showFrom: "2xl", width: "w-[4.5%]", cell: (r) => (r.labels.length ? <LabelChips labels={r.labels} /> : <Txt>{null}</Txt>) },
  { key: "w-remarks", header: "Customer remarks", showFrom: "2xl", width: "w-[5.5%]", cell: (r) => <Txt>{r.remarks}</Txt> },
  { key: "w-jk", header: "JK Travels remarks", showFrom: "2xl", width: "w-[5.5%]", cell: (r) => <Txt>{r.operatorNotes}</Txt> },
  { key: "w-bookingNo", header: "Booking no.", sortable: true, sortKey: "bookingNo", showFrom: "2xl", width: "w-[6%]", cell: (r) => <span className="break-all font-mono text-xs font-bold text-slate-900">{r.bookingNo}</span> },
];

const columnsFor = (open: (a: Action, r: UpcomingRow) => void, showBranch: boolean, stage: Stage, side: DutySide): Column<Row>[] => [
  { key: "bookingNo", header: "Booking", sortable: true, width: "sm:w-[13%]", cell: (r) => <BookingCell r={r} /> },
  { key: "date", header: "Date & time", sortable: true, width: "sm:w-[13%]", cell: (r) => <DateCell r={r} /> },
  { key: "usage", header: "Usage", width: "sm:w-[10%]", cell: (r) => <UsageCell r={r} side={side} /> },
  { key: "customer", header: "Customer", sortable: true, hideBelow: "md", width: "w-[14%]", cell: (r) => <CustomerCell r={r} showBranch={showBranch} /> },
  { key: "guest", header: "Guest", hideBelow: "lg", width: "w-[12%]", cell: (r) => <GuestCell r={r} /> },
  { key: "vehicle", header: "Vehicle", hideBelow: "lg", width: "w-[12%]", cell: (r) => <VehicleCell r={r} /> },
  { key: "driver", header: "Driver", hideBelow: "xl", width: "w-[10%]", cell: (r) => <DriverCell r={r} /> },
  { key: "location", header: "Location", sortable: true, sortKey: "city", hideBelow: "xl", width: "w-[11%]", cell: (r) => <LocationCell r={r} /> },
  { key: "remarks", header: "Remarks", hideBelow: "xl", width: "w-[10%]", cell: (r) => <RemarksCell r={r} /> },
  { key: "status", header: "Status", width: "w-[9%]", cell: (r) => <StatusCell r={r} side={side} onClose={() => open("close", r)} /> },
  { key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-28 sm:w-32", cell: (r) => <div className="flex justify-end"><ActionMenu items={menu(r, open, stage, side)} label="Action" ariaLabel={`Actions for booking ${r.bookingNo}`} /></div> },
];

/** Operations > Sales - Duties > Duty Slip Received: the bookings whose signed duty slip is back and that are not billed yet. */
export function SalesDutiesReceived({ stage = "received", side = "sales" }: { stage?: Stage; side?: DutySide }) {
  const opts = useSalesDutyOptions(side);
  if (opts.isPending) return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" aria-label="Loading" />;
  if (opts.isError || !opts.data) return <p role="alert" className="rounded-2xl bg-white p-8 text-center text-sm font-medium text-red-600 ring-1 ring-slate-200">Could not load the screen. Please refresh the page.</p>;
  return <Screen options={opts.data} stage={stage} side={side} />;
}

function Screen({ options, stage, side }: { options: UpcomingOptions; stage: Stage; side: DutySide }) {
  const TEXT = textFor(side);
  const [kept, setFilters] = useKeptFilters();
  const filters = kept ?? blankFilters(options);
  const [round, setRound] = useState(0);
  const [dialog, setDialog] = useState<{ action: Action; row: UpcomingRow } | null>(null);
  const router = useRouter();
  const open = useCallback((action: Action, row: UpcomingRow) => {
    if (action === "editBooking") { void encodeId("booking", row.id).then((t) => router.push(`/admin/booking/${t}/edit?back=${encodeURIComponent(`/admin/operations/${side}-duties/${stage}`)}`)); return; } // a page, not a dialog
    setDialog({ action, row });
  }, [router, side, stage]);
  const close = () => setDialog(null);
  const columns = useMemo(() => {
    const merged = columnsFor(open, options.showBranch, stage, side);
    if (side !== "purchase") return splitWide(merged, options.showBranch);
    // purchase: the merged columns (with their hover cards) up to 2xl, the client's own column per fact from 2xl; Status and Edit stay for both
    const tail = merged.filter((c) => c.key === "status" || c.key === "actions").map((c) => (c.key === "status" ? { ...c, width: "w-[6.5%]" } : c));
    return [...merged.filter((c) => c.key !== "status" && c.key !== "actions").map((c) => ({ ...c, hideFrom: "2xl" as const })), ...purchaseWide(options.showBranch), ...tail.map((c) => (c.key === "actions" ? { ...c, header: <span className="sr-only sm:not-sr-only">Edit</span> } : c))];
  }, [open, options.showBranch, stage, side]);
  const problem = frameProblem(filters, options.maxRangeDays);
  const extra = useMemo((): Record<string, string> => (problem ? { from: "", to: "" } : { ...filtersToExtra(filters), ...(stage !== "received" ? { billing: stage } : {}) }), [filters, problem, stage]);

  return (
    <>
      <PageHeader title={TEXT[stage].title} description={TEXT[stage].description} />
      <StageTabs side={side} value={stage} />
      <BookingFilters key={`${side}:${stage}:${round}`} applied={filters} options={options} tab={stage} onSearch={setFilters} guestNamesBase={dutyBase(side)} onRefresh={() => { setFilters(null); setRound((r) => r + 1); }} />
      <ServerDataTable<Row>
        queryKey={`${side}-duties`} endpoint={dutyBase(side)} columns={columns} rowKey={(r) => r.id} defaultSort="date" defaultDir="desc"
        searchPlaceholder="Search booking no., customer, guest, car, driver…" extra={extra} enabled={!problem} disabledMessage={problem ?? ""} dense
        emptyTitle={TEXT[stage].emptyTitle} emptyHint={`No booking ${TEXT[stage].emptyWith} matches these dates and filters. Try a wider date range.`}
      />
      <BookingView id={dialog?.action === "view" ? dialog.row.id : null} onClose={close} base={dutyBase(side)} />
      {dialog?.action === "guests" && <GuestsDialog row={dialog.row} options={options} onClose={close} />}
      {dialog?.action === "remarks" && <RemarksDialog row={dialog.row} options={options} onClose={close} />}
      {dialog?.action === "dutyslip" && <DutySlipDialog row={dialog.row} options={options} onClose={close} />}
      {dialog?.action === "cancelBooking" && <CancelDialog row={dialog.row} options={options} onClose={close} />}
      <InvoiceView invoiceId={dialog?.action === "invoice" ? ((dialog.row as Row).usage.invoiceId ?? null) : null} onClose={close} />
      {dialog?.action === "viewSlip" && <FilledDutySlipDialog row={dialog.row} side={side} onClose={close} />}
      {dialog?.action === "removeUnbilled" && <RemoveUnbilledDialog row={dialog.row} side={side} onClose={close} />}
      {dialog?.action === "files" && <FilesDialog row={dialog.row} onClose={close} side={side} />}
      {dialog?.action === "undo" && <UndoDialog row={dialog.row} onClose={close} />}
      {dialog?.action === "close" && <CloseDutyDialog row={dialog.row} onClose={close} side={side} />}
      {dialog?.action === "edit" && <CloseDutyDialog row={dialog.row} onClose={close} side={side} edit />}
    </>
  );
}

function FilesDialog({ row, onClose, side }: { row: UpcomingRow; onClose: () => void; side: DutySide }) {
  const files = useDutyFiles(row.id, side);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal open onClose={onClose} size="md" title={`Attachments – ${row.bookingNo}`}>
      <div className="space-y-2 p-5">
        {files.isPending && <div className="h-24 animate-pulse rounded-xl bg-slate-100" aria-label="Loading" />}
        {files.isError && <p role="alert" className="text-sm font-medium text-red-600">Could not load the attachments.</p>}
        {files.data?.length === 0 && <p className="text-sm text-slate-500">This duty slip has no attachments.</p>}
        {files.data?.map((f) => (
          <button key={f.kind} type="button" onClick={() => { setError(null); openDutyFile(row.id, f.kind, side).catch((e: Error) => setError(e.message)); }}
            className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left ring-1 ring-slate-200 hover:bg-slate-50">
            <span className="flex items-center gap-2.5 text-sm font-semibold text-slate-900"><FileText className="size-4 text-slate-400" aria-hidden />{f.label}</span>
            <span className="flex items-center gap-3 text-sm text-slate-500">{f.amount !== undefined && <span className="tabular-nums">Rs. {money(f.amount)}</span>}<span className="font-semibold text-brand">Open</span></span>
          </button>
        ))}
        {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}
      </div>
      <div className="flex justify-end border-t border-slate-100 bg-slate-50 px-5 py-3"><button type="button" className={btnOutline} onClick={onClose}>Close</button></div>
    </Modal>
  );
}

function CloseDutyDialog({ row, onClose, side, edit = false }: { row: UpcomingRow; onClose: () => void; side: DutySide; edit?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // the list stays mounted behind the next page, so the dialog must be closed here or it is still open (and spinning) on Back
  const go = async () => { setBusy(true); const to = `/admin/operations/${side}-duties/${await encodeId("booking", row.id)}/${edit ? "edit" : "close"}`; onClose(); router.push(to); };
  return (
    <Modal open onClose={onClose} size="md" title={edit ? "Edit duty slip" : "Close duty"}>
      <div className="p-5">
        <p className="text-sm text-slate-700">{edit ? <>Do you want to edit the duty slip of booking <b className="font-mono">{row.bookingNo}</b>? The saved details open on the next screen; the bill is worked out again when you save.</> : <>Do you want to close the duty of booking <b className="font-mono">{row.bookingNo}</b>? You will enter the real trip details and work out the bill on the next screen.</>}</p>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
        <button type="button" className={btnOutline} onClick={onClose}>No</button>
        <button type="button" disabled={busy} onClick={go} className={btnPrimary}>{busy && <Loader2 className="size-4 animate-spin" aria-hidden />}{edit ? "Yes, edit" : "Yes, close duty"}</button>
      </div>
    </Modal>
  );
}

function RemoveUnbilledDialog({ row, side, onClose }: { row: UpcomingRow; side: DutySide; onClose: () => void }) {
  const save = useRemoveUnbilled(side);
  return (
    <Modal open onClose={onClose} size="md" title="Remove from unbilled">
      <div className="space-y-4 p-5">
        <p className="flex items-start gap-3 rounded-xl bg-amber-50 p-3.5 text-sm text-amber-900 ring-1 ring-amber-200"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /><span>The closed duty of booking <b className="font-mono">{row.bookingNo}</b> is deleted (trip details, bill and attachments) and the booking goes back to <b>Duty Slip Received</b>, where the duty can be closed again.</span></p>
        {save.isError && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{errorText(save.error)}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
        <button type="button" className={btnOutline} onClick={onClose}>No, keep it</button>
        <button type="button" disabled={save.isPending} onClick={() => save.mutate({ id: row.id }, { onSuccess: onClose })} className={btnPrimary}>{save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}Yes, remove from unbilled</button>
      </div>
    </Modal>
  );
}

function UndoDialog({ row, onClose }: { row: UpcomingRow; onClose: () => void }) {
  const save = useCancelReceived();
  return (
    <Modal open onClose={onClose} size="md" title="Cancel duty slip received">
      <div className="space-y-4 p-5">
        <p className="flex items-start gap-3 rounded-xl bg-amber-50 p-3.5 text-sm text-amber-900 ring-1 ring-amber-200"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /><span>Booking <b className="font-mono">{row.bookingNo}</b> goes back to Dispatched and leaves this list.</span></p>
        {save.isError && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{errorText(save.error)}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
        <button type="button" className={btnOutline} onClick={onClose}>Keep it received</button>
        <button type="button" disabled={save.isPending} onClick={() => save.mutate({ id: row.id }, { onSuccess: onClose })} className={btnPrimary}>{save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}Send back to Dispatched</button>
      </div>
    </Modal>
  );
}

const STAGE_TABS: { value: Stage; label: string }[] = [{ value: "received", label: "Duty Slip Received" }, { value: "unbilled", label: "Unbilled" }, { value: "billed", label: "Billed" }, { value: "all", label: "All" }];

/** Tabs above the filters. Each is a link to the same address as its menu entry, so menu and tab always agree (the menu highlights by address). */
function StageTabs({ side, value }: { side: DutySide; value: Stage }) {
  return (
    <nav aria-label="Duty stage" className="mb-4 grid rounded-2xl bg-white p-1.5 ring-1 ring-slate-200" style={{ gridTemplateColumns: `repeat(${STAGE_TABS.length}, minmax(0, 1fr))` }}>
      {STAGE_TABS.map((t) => (
        <Link key={t.value} href={`/admin/operations/${side}-duties/${t.value}`} aria-current={value === t.value ? "page" : undefined}
          className={cn("truncate rounded-xl px-1 py-3 text-center text-sm font-bold transition-colors sm:px-3 sm:py-3.5 sm:text-lg lg:text-xl", value === t.value ? "bg-brand text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
