"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { encodeId } from "@/lib/utils/idToken";
import { ClipboardCheck, Eye, Loader2, TriangleAlert, Undo2 } from "lucide-react";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { ActionMenu, type ActionItem } from "@/components/admin/ui/ActionMenu";
import { Modal } from "@/components/admin/ui/Modal";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { BookingView } from "@/components/admin/booking/upcoming/BookingView";
import { BookingCell, CustomerCell, DateCell, DriverCell, GuestCell, LocationCell, RemarksCell, VehicleCell } from "@/components/admin/booking/upcoming/Cells";
import { FilterBar, blankFilters, filtersToExtra, frameProblem, type Filters } from "@/components/admin/booking/upcoming/FilterBar";
import { errorText } from "@/components/admin/booking/upcoming/shared";
import { useCancelReceived, useSalesDutyOptions } from "@/lib/admin/salesDuties";
import type { UpcomingOptions, UpcomingRow } from "@/lib/admin/upcomingBookings";

type Row = UpcomingRow & { usage: { days: number; hr: number; min: number; km: number; pv: number; sv: number; saved: boolean } };
const money = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** What the duty slip says: days, hours, km and the purchase / sales value (zeros until the duty slip is entered). */
function UsageCell({ r }: { r: Row }) {
  const u = r.usage;
  return (
    <div className="space-y-0.5 text-xs leading-snug text-slate-700">
      <p className="font-semibold text-slate-900">{u.saved ? `${u.days} day(s)` : "0 day(0)"}</p>
      <p>{u.saved ? `${u.hr} H ${u.min} M` : "00:00"}</p>
      <p>KM : {u.saved ? `${u.km} KM` : 0}</p>
      <p>PV : {money(u.pv)}</p>
      <p>SV : {money(u.sv)}</p>
    </div>
  );
}

type Action = "view" | "undo" | "close";

const menu = (r: UpcomingRow, open: (a: Action, r: UpcomingRow) => void): ActionItem[] => [
  { label: "Close duty", icon: <ClipboardCheck className="size-4" />, onSelect: () => open("close", r), perm: { page: "sales-duty-slips", op: "edit" } },
  { label: "View booking", icon: <Eye className="size-4" />, onSelect: () => open("view", r), perm: { page: "sales-duty-slips", op: "view" } },
  { label: "Cancel duty slip received", icon: <Undo2 className="size-4" />, onSelect: () => open("undo", r), perm: { page: "sales-duty-slips", op: "cancel" }, danger: true },
];

const columnsFor = (open: (a: Action, r: UpcomingRow) => void, showBranch: boolean): Column<Row>[] => [
  { key: "bookingNo", header: "Booking", sortable: true, width: "sm:w-[13%]", cell: (r) => <BookingCell r={r} /> },
  { key: "date", header: "Date & time", sortable: true, width: "sm:w-[13%]", cell: (r) => <DateCell r={r} /> },
  { key: "usage", header: "Usage", width: "sm:w-[10%]", cell: (r) => <UsageCell r={r} /> },
  { key: "customer", header: "Customer", sortable: true, hideBelow: "md", width: "w-[14%]", cell: (r) => <CustomerCell r={r} showBranch={showBranch} /> },
  { key: "guest", header: "Guest", hideBelow: "lg", width: "w-[12%]", cell: (r) => <GuestCell r={r} /> },
  { key: "vehicle", header: "Vehicle", hideBelow: "lg", width: "w-[12%]", cell: (r) => <VehicleCell r={r} /> },
  { key: "driver", header: "Driver", hideBelow: "xl", width: "w-[10%]", cell: (r) => <DriverCell r={r} /> },
  { key: "location", header: "Location", sortable: true, sortKey: "city", hideBelow: "xl", width: "w-[11%]", cell: (r) => <LocationCell r={r} /> },
  { key: "remarks", header: "Remarks", hideBelow: "xl", width: "w-[10%]", cell: (r) => <RemarksCell r={r} /> },
  { key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-28 sm:w-32", cell: (r) => <div className="flex justify-end"><ActionMenu items={menu(r, open)} label="Action" ariaLabel={`Actions for booking ${r.bookingNo}`} /></div> },
];

/** Operations > Sales - Duties > Duty Slip Received: the bookings whose signed duty slip is back and that are not billed yet. */
export function SalesDutiesReceived() {
  const opts = useSalesDutyOptions();
  if (opts.isPending) return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" aria-label="Loading" />;
  if (opts.isError || !opts.data) return <p role="alert" className="rounded-2xl bg-white p-8 text-center text-sm font-medium text-red-600 ring-1 ring-slate-200">Could not load the screen. Please refresh the page.</p>;
  return <Screen options={opts.data} />;
}

function Screen({ options }: { options: UpcomingOptions }) {
  const [kept, setFilters] = useState<Filters | null>(null);
  const filters = kept ?? blankFilters(options);
  const [dialog, setDialog] = useState<{ action: Action; row: UpcomingRow } | null>(null);
  const open = (action: Action, row: UpcomingRow) => setDialog({ action, row });
  const close = () => setDialog(null);
  const columns = useMemo(() => columnsFor(open, options.showBranch), [options.showBranch]);
  const problem = frameProblem(filters, options.maxRangeDays);
  const isDefault = JSON.stringify(filters) === JSON.stringify(blankFilters(options));
  const extra = useMemo((): Record<string, string> => (problem ? { from: "", to: "" } : filtersToExtra(filters)), [filters, problem]);

  return (
    <>
      <PageHeader title="Sales duties: duty slip received" description="Bookings whose signed duty slip is back and that are not billed yet. The trips of the last 30 days are shown to begin with." />
      <FilterBar value={filters} onChange={setFilters} options={options} onReset={() => setFilters(null)} isDefault={isDefault} />
      <ServerDataTable<Row>
        queryKey="sales-duties" endpoint="/sales-duties" columns={columns} rowKey={(r) => r.id} defaultSort="date" defaultDir="desc"
        searchPlaceholder="Search booking no., customer, guest, car, driver…" extra={extra} enabled={!problem} disabledMessage={problem ?? ""} dense
        emptyTitle="No duty slip received" emptyHint="No booking with a received duty slip matches these dates and filters. Try a wider date range."
      />
      <BookingView id={dialog?.action === "view" ? dialog.row.id : null} onClose={close} base="/sales-duties" />
      {dialog?.action === "undo" && <UndoDialog row={dialog.row} onClose={close} />}
      {dialog?.action === "close" && <CloseDutyDialog row={dialog.row} onClose={close} />}
    </>
  );
}

function CloseDutyDialog({ row, onClose }: { row: UpcomingRow; onClose: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // the list stays mounted behind the next page, so the dialog must be closed here or it is still open (and spinning) on Back
  const go = async () => { setBusy(true); const to = `/admin/operations/sales-duties/${await encodeId("booking", row.id)}/close`; onClose(); router.push(to); };
  return (
    <Modal open onClose={onClose} size="md" title="Close duty">
      <div className="p-5">
        <p className="text-sm text-slate-700">Do you want to close the duty of booking <b className="font-mono">{row.bookingNo}</b>? You will enter the real trip details and work out the bill on the next screen.</p>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
        <button type="button" className={btnOutline} onClick={onClose}>No</button>
        <button type="button" disabled={busy} onClick={go} className={btnPrimary}>{busy && <Loader2 className="size-4 animate-spin" aria-hidden />}Yes, close duty</button>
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
