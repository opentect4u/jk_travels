"use client";

import { AlertTriangle, ArrowRight, Check, CalendarClock, MapPin, MessageSquareText, Phone, Tags, Truck, UserRound, UsersRound } from "lucide-react";
import type { Column } from "@/components/admin/table/ServerDataTable";
import { useCan } from "@/lib/admin/permissions";
import { CardRow, CardTitle, HoverCard } from "@/components/admin/ui/HoverCard";
import type { UpcomingRow } from "@/lib/admin/upcomingBookings";
import { cn } from "@/lib/utils/cn";
import { AlertBadge, LabelChips, StatusPill, dateSpan, showDate } from "./shared";

/**
 * The cells of the upcoming list. Each shows the short form in the table (long text ends in "…") and a card on hover / focus with the whole story.
 * Only the booking number, the vehicle number and the date & time are always shown in full.
 */
const Dash = () => <span className="text-slate-300">—</span>;
const Muted = ({ children }: { children: React.ReactNode }) => <span className="text-xs italic text-slate-400">{children}</span>;
const BILL_TO: Record<string, string> = { "1": "Company / Customer", "2": "Personal" };

/** A phone number that opens the phone's dialer. */
export function PhoneLink({ phone, className }: { phone: string | null | undefined; className?: string }) {
  if (!phone) return null;
  return (
    <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} onClick={(e) => e.stopPropagation()} className={cn("inline-flex items-center gap-1.5 font-medium text-brand underline-offset-2 hover:underline", className)}>
      <Phone className="size-3 shrink-0" aria-hidden />{phone}
    </a>
  );
}

const Tag = ({ tone, children, title }: { tone: string; children: React.ReactNode; title?: string }) => (
  <span title={title} className={cn("inline-block max-w-full truncate rounded-md px-1.5 py-0.5 text-[11px] font-bold", tone)}>{children}</span>
);

/** One small round tick: a notification was sent (a title says which). `updated` adds an "Updated" tag (sent again after the vehicle, driver or rate changed). */
const TICK_TONE = { confirm: "bg-emerald-500", details: "bg-sky-500", supplier: "bg-violet-500" } as const;
function SentTick({ kind, title, updated, full }: { kind: keyof typeof TICK_TONE; title: string; updated?: boolean; full?: boolean }) {
  // in the table the tag is only a small amber dot on the tick (names need the room); the hover card (`full`) spells "Updated" out
  return (
    <span className="inline-flex shrink-0 items-center gap-1" title={updated ? `${title} (updated after a change)` : title}>
      <span role="img" aria-label={updated ? `${title}, updated` : title} className={cn("relative grid size-4 place-items-center rounded-full text-white", TICK_TONE[kind])}>
        <Check className="size-3" strokeWidth={3} aria-hidden />
        {updated && !full && <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-amber-400 ring-2 ring-white" aria-hidden />}
      </span>
      {updated && full && <span className="rounded bg-amber-100 px-1 text-[10px] font-bold uppercase leading-4 tracking-wide text-amber-800">Updated</span>}
    </span>
  );
}
/** The ticks of the customer (booked by) and the guests: green = booking confirmation, blue = vehicle and driver details. */
function CustomerTicks({ confirm, details, updated }: { confirm: boolean; details: boolean; updated: boolean }) {
  if (!confirm && !details) return null;
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      {confirm && <SentTick kind="confirm" title="Booking confirmation sent" />}
      {details && <SentTick kind="details" title="Vehicle and driver details sent" updated={updated} />}
    </span>
  );
}

/** A line of a hover card: the tick and what it means (or that nothing was sent yet). */
function SentLine({ kind, label, sent, updated }: { kind: keyof typeof TICK_TONE; label: string; sent: boolean; updated?: boolean }) {
  return (
    <p className="flex items-center gap-2 py-0.5 text-sm">
      {sent ? <SentTick kind={kind} title={label} updated={updated} full /> : <span className="size-4 shrink-0 rounded-full border border-dashed border-slate-300" aria-hidden />}
      <span className={sent ? "text-slate-800" : "text-slate-400"}>{label}{sent ? "" : " · not sent"}</span>
    </p>
  );
}
const Notified = ({ children }: { children: React.ReactNode }) => <div className="mt-2 border-t border-slate-100 pt-2"><p className="mb-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Notifications</p>{children}</div>;

/** "2026-12-05 07:30" -> "07:30" on the trip's first day, otherwise "05-12-2026 07:30". */
const garageStart = (r: UpcomingRow) => (!r.dispatchAt ? null : r.dispatchAt.slice(0, 10) === r.startDate ? r.dispatchAt.slice(11) : `${showDate(r.dispatchAt.slice(0, 10))} ${r.dispatchAt.slice(11)}`);

// ---- status (a button when there is something to do) ---------------------------------------------------------------------------------
/** The pill that turns into the next action on hover / focus: Booked -> "Allot"; Allotted to a supplier without vehicle and / or driver -> "Add vehicle" (first) / "Add driver"; Allotted with both -> "Dispatch". Every other status is a plain pill. */
export function StatusCell({ r, onAllot, onParts, onDispatch, onSlip }: { r: UpcomingRow; onAllot: (r: UpcomingRow) => void; onParts: (r: UpcomingRow) => void; onDispatch: (r: UpcomingRow) => void; onSlip: (r: UpcomingRow) => void }) {
  const can = useCan();
  // a Dispatched booking: the status turns into the "Duty slip received" button on hover
  if (r.status === "4" && can("upcoming-bookings", "dispatch")) {
    return (
      <button type="button" onClick={() => onSlip(r)} aria-label={`Duty slip received: booking ${r.bookingNo}`} title="The duty slip is back: move this booking to Sales - Duties > Duty Slip Received"
        className="group inline-grid h-7 min-w-[5.5rem] place-items-center whitespace-nowrap rounded-full bg-violet-100 px-3 text-xs font-semibold text-violet-700 outline-none transition-colors hover:bg-brand hover:text-white focus-visible:bg-brand focus-visible:text-white focus-visible:ring-2 focus-visible:ring-brand/40">
        <span className="col-start-1 row-start-1 transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0">Dispatched</span>
        <span className="col-start-1 row-start-1 inline-flex items-center gap-1 whitespace-nowrap opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">Duty slip received <ArrowRight className="size-3" aria-hidden /></span>
      </button>
    );
  }
  const allowed = can("upcoming-bookings", "allot");
  const ready = r.status === "3" && r.hasVehicle && r.hasDriver && can("upcoming-bookings", "dispatch");
  const missing = r.status === "3" && Boolean(r.supplier) && (!r.hasVehicle || !r.hasDriver) && allowed;
  const booked = r.status === "2" && r.bookingType === "1" && allowed; // a booking without a rate can still be allotted: the rate is added on Edit Booking whenever it is known
  if (!ready && !missing && !booked) return <StatusPill status={r.status} unconfirmed={r.bookingType === "2"} />;
  // one thing at a time, short enough for the column: the vehicle first, then (when it is there) the driver; all there -> Dispatch
  const action = booked ? "Allot" : ready ? "Dispatch" : !r.hasVehicle ? "Add vehicle" : "Add driver";
  const title = booked ? (r.hasRate ? "Allot this booking" : "Allot this booking (it has no rate yet: add it on the Edit Booking page)") : ready ? "Vehicle and driver are added. Click to dispatch." : !r.hasVehicle && !r.hasDriver ? "Vehicle and driver are still missing. Click to add them." : !r.hasVehicle ? "The vehicle is still missing. Click to add it." : "The driver is still missing. Click to add it.";
  return (
    <button type="button" onClick={() => (booked ? onAllot(r) : ready ? onDispatch(r) : onParts(r))} aria-label={`${action}: booking ${r.bookingNo}`} title={title}
      className={cn("group inline-grid h-7 min-w-[5.5rem] place-items-center whitespace-nowrap rounded-full px-3 text-xs font-semibold outline-none transition-colors hover:bg-brand hover:text-white focus-visible:bg-brand focus-visible:text-white focus-visible:ring-2 focus-visible:ring-brand/40",
        booked ? "bg-sky-100 text-sky-700" : ready ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800")}>
      <span className="col-start-1 row-start-1 inline-flex items-center gap-1 transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0">{missing && <AlertTriangle className="size-3" aria-hidden />}{booked ? "Booked" : "Allotted"}</span>
      <span className="col-start-1 row-start-1 inline-flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">{action} <ArrowRight className="size-3" aria-hidden /></span>
    </button>
  );
}

// ---- 1. booking --------------------------------------------------------------------------------------------------------------------
export function BookingCell({ r }: { r: UpcomingRow }) {
  return (
    <HoverCard label={`Booking ${r.bookingNo}`} className="space-y-1.5" card={
      <>
        <CardTitle icon={<Tags className="size-3.5" />}>Booking</CardTitle>
        <dl>
          <CardRow label="Booking no." mono>{r.bookingNo}</CardRow>
          <CardRow label="Branch" always>{r.branch}</CardRow>
          <CardRow label="Group">{r.groupName}</CardRow>
          <CardRow label="Group dates">{r.groupName && r.eventFrom ? dateSpan(r.eventFrom, r.eventTo ?? r.eventFrom) : null}</CardRow>
          <CardRow label="Group booked by">{[r.groupPerson, r.groupPersonPhone].filter(Boolean).join(" · ") || null}</CardRow>
          <CardRow label="Status"><StatusPill status={r.status} unconfirmed={r.bookingType === "2"} /></CardRow>
          <CardRow label="Booking type">{r.bookingType === "1" ? "Confirmed" : "Unconfirmed"}</CardRow>
          <CardRow label="Bill to">{BILL_TO[r.billTo] ?? r.billTo}</CardRow>
        </dl>
      </>}>
      <p className="break-all font-mono text-[13px] font-bold leading-tight text-slate-900">{r.bookingNo}</p>
      <div className="flex flex-wrap gap-1 empty:hidden">
        {r.billTo === "2" && <Tag tone="bg-rose-100 text-rose-700">Personal</Tag>}
        {r.groupName && <Tag tone="bg-violet-100 text-violet-700" title={r.groupName}>{r.groupName}</Tag>}
      </div>
      <LabelChips labels={r.labels} />
    </HoverCard>
  );
}

// ---- 2. date & time ----------------------------------------------------------------------------------------------------------------
export function DateCell({ r }: { r: UpcomingRow }) {
  const same = r.startDate === r.endDate;
  const garage = garageStart(r);
  return (
    <HoverCard label="Date and time" className="space-y-1" card={
      <>
        <CardTitle icon={<CalendarClock className="size-3.5" />}>Date &amp; time</CardTitle>
        <dl>
          <CardRow label="Start date" always>{showDate(r.startDate)}</CardRow>
          <CardRow label="End date" always>{showDate(r.endDate)}</CardRow>
          <CardRow label="Garage start" always>{garage ? `${garage}${r.garageBefore ? ` (${r.garageBefore} min before reporting)` : ""}` : null}</CardRow>
          <CardRow label="Reporting time" always>{r.reportingTime}</CardRow>
        </dl>
      </>}>
      <p className="flex items-center gap-1.5 font-semibold leading-tight text-slate-900"><CalendarClock className="size-3.5 shrink-0 text-slate-400" aria-hidden />{same ? showDate(r.startDate) : `${showDate(r.startDate)} to ${showDate(r.endDate)}`}</p>
      <p className="text-xs text-slate-600">Garage <b className="font-semibold text-slate-900">{garage ?? "—"}</b> · Reports <b className="font-semibold text-slate-900">{r.reportingTime ?? "—"}</b></p>
      <AlertBadge row={r} />
    </HoverCard>
  );
}

// ---- 3. customer -------------------------------------------------------------------------------------------------------------------
export function CustomerCell({ r, showBranch }: { r: UpcomingRow; showBranch: boolean }) {
  return (
    <HoverCard label={`Customer ${r.customer}`} className="space-y-0.5" card={
      <>
        <CardTitle icon={<UserRound className="size-3.5" />}>Customer</CardTitle>
        <dl>
          <CardRow label="Customer" always>{r.customer}</CardRow>
          <CardRow label="Division" always>{r.division}</CardRow>
          {showBranch && <CardRow label="Branch">{r.branch}</CardRow>}
          <CardRow label="Booked by" always>{r.personName}</CardRow>
          <CardRow label="Phone">{r.personPhone ? <PhoneLink phone={r.personPhone} /> : null}</CardRow>
          <CardRow label="ID">{r.personExternalId}</CardRow>
        </dl>
        <Notified>
          <SentLine kind="confirm" label="Booking confirmation" sent={r.sentConfirmBookedBy} />
          <SentLine kind="details" label="Vehicle & driver details" sent={r.sentDetailsBookedBy} updated={r.detailsUpdatedBookedBy} />
        </Notified>
      </>}>
      <p className="truncate font-semibold text-slate-900">{r.customer}</p>
      <p className="truncate text-xs text-slate-600">{r.division}{showBranch && r.branch ? ` · ${r.branch}` : ""}</p>
      <p className="flex items-center gap-1.5 text-xs text-slate-500"><CustomerTicks confirm={r.sentConfirmBookedBy} details={r.sentDetailsBookedBy} updated={r.detailsUpdatedBookedBy} /><span className="min-w-0 truncate">Booked by <span className="font-medium text-slate-700">{r.personName}</span></span></p>
    </HoverCard>
  );
}

// ---- 4. guest ----------------------------------------------------------------------------------------------------------------------
export function GuestCell({ r }: { r: UpcomingRow }) {
  const first = r.guests[0];
  return (
    <HoverCard label="Guests" className="space-y-0.5" card={
      <>
        <CardTitle icon={<UsersRound className="size-3.5" />}>{r.guests.length > 1 ? `Guests (${r.guests.length})` : "Guest"}</CardTitle>
        <div className="max-h-72 space-y-2 overflow-y-auto">
          {r.guests.length === 0 && <p className="text-sm text-slate-400">No guest on this booking.</p>}
          {r.guests.map((g) => (
            <dl key={g.id} className="rounded-xl bg-slate-50 px-3 py-1.5">
              <CardRow label="Guest name" always>{g.name}</CardRow>
              <CardRow label="Phone">{g.phone ? <PhoneLink phone={g.phone} /> : null}</CardRow>
              <CardRow label="ID">{g.externalId}</CardRow>
            </dl>
          ))}
        </div>
        <Notified>
          <SentLine kind="confirm" label="Booking confirmation" sent={r.sentConfirmGuest} />
          <SentLine kind="details" label="Vehicle & driver details" sent={r.sentDetailsGuest} updated={r.detailsUpdatedGuest} />
        </Notified>
      </>}>
      {first ? (
        <>
          <p className="flex items-center gap-1.5 font-medium text-slate-900"><CustomerTicks confirm={r.sentConfirmGuest} details={r.sentDetailsGuest} updated={r.detailsUpdatedGuest} /><span className="truncate">{first.name}</span>{r.guestCount > 1 && <span className="shrink-0 rounded-full bg-slate-100 px-1.5 text-[11px] font-bold text-slate-600">+{r.guestCount - 1}</span>}</p>
          <p className="truncate text-xs">{first.phone ? <PhoneLink phone={first.phone} /> : <Dash />}</p>
        </>
      ) : <Dash />}
    </HoverCard>
  );
}

// ---- 5. vehicle --------------------------------------------------------------------------------------------------------------------
export function VehicleCell({ r }: { r: UpcomingRow }) {
  return (
    <HoverCard label="Vehicle" className="space-y-0.5" card={
      <>
        <CardTitle icon={<Truck className="size-3.5" />}>Vehicle</CardTitle>
        <dl>
          <CardRow label="Vehicle number" mono always>{r.carNo}</CardRow>
          <CardRow label="Vehicle type" always>{r.vehicleType}</CardRow>
          <CardRow label="Duty type" always>{r.duty}</CardRow>
          <CardRow label="Supplier">{r.carNo ? (r.supplier ?? "Own car") : r.supplier}</CardRow>
        </dl>
        {r.supplier && <Notified><SentLine kind="supplier" label="Guest details to supplier" sent={r.sentSupplier} /></Notified>}
      </>}>
      <div className="flex items-center gap-1.5">
        {r.sentSupplier && <SentTick kind="supplier" title="Guest details sent to the supplier" />}
        {r.carNo ? <p className="break-all font-mono text-[13px] font-bold leading-tight text-slate-900">{r.carNo}</p> : <Muted>Not allotted</Muted>}
      </div>
      <p className="truncate text-xs font-medium text-slate-700">{r.vehicleType ?? "—"}</p>
      <p className="truncate text-xs text-slate-500">{r.duty ?? "—"}</p>
    </HoverCard>
  );
}

// ---- 6. driver ---------------------------------------------------------------------------------------------------------------------
export function DriverCell({ r }: { r: UpcomingRow }) {
  if (!r.driverName && !r.driverPhone) return <Muted>Not allotted</Muted>;
  return (
    <HoverCard label="Driver" className="space-y-0.5" card={
      <>
        <CardTitle icon={<UserRound className="size-3.5" />}>Driver</CardTitle>
        <dl>
          <CardRow label="Driver name" always>{r.driverName}</CardRow>
          <CardRow label="Contact number" always>{r.driverPhone ? <PhoneLink phone={r.driverPhone} /> : null}</CardRow>
          <CardRow label="Vehicle number" mono>{r.carNo}</CardRow>
          <CardRow label="Supplier">{r.supplier ?? "Own car"}</CardRow>
        </dl>
        <Notified><SentLine kind="supplier" label="Guest details to driver" sent={r.sentDriver} /></Notified>
      </>}>
      <p className="flex items-center gap-1.5 font-medium text-slate-900">{r.sentDriver && <SentTick kind="supplier" title="Guest details sent to the driver" />}<span className="min-w-0 truncate">{r.driverName ?? "—"}</span></p>
      <p className="truncate text-xs">{r.driverPhone ? <PhoneLink phone={r.driverPhone} /> : <Dash />}</p>
    </HoverCard>
  );
}

// ---- 7. location -------------------------------------------------------------------------------------------------------------------
export function LocationCell({ r }: { r: UpcomingRow }) {
  return (
    <HoverCard label="Location" className="space-y-0.5" card={
      <>
        <CardTitle icon={<MapPin className="size-3.5" />}>Location</CardTitle>
        <dl>
          <CardRow label="City" always>{r.city}</CardRow>
          <CardRow label="Reporting address" always>{r.reportingAddress}</CardRow>
          <CardRow label="Drop address" always>{r.dropAddress}</CardRow>
          <CardRow label="Flight / train">{r.flightTrainNumber}</CardRow>
        </dl>
      </>}>
      <p className="line-clamp-2 break-words font-medium leading-snug text-slate-900">{r.reportingAddress || <span className="text-slate-400">{r.city ?? "—"}</span>}</p>
      {r.dropAddress && <p className="truncate text-xs text-slate-500">Drop: {r.dropAddress}</p>}
    </HoverCard>
  );
}

// ---- 8. remarks --------------------------------------------------------------------------------------------------------------------
export function RemarksCell({ r }: { r: UpcomingRow }) {
  return (
    <HoverCard label="Remarks" className="space-y-0.5" card={
      <>
        <CardTitle icon={<MessageSquareText className="size-3.5" />}>Remarks</CardTitle>
        <dl>
          <CardRow label="Customer remarks" always>{r.remarks}</CardRow>
          <CardRow label="JK remarks" always>{r.operatorNotes}</CardRow>
          <CardRow label="Bill to" always>{BILL_TO[r.billTo] ?? r.billTo}</CardRow>
          <CardRow label="Labels" always>{r.labels.length ? <LabelChips labels={r.labels} max={20} /> : null}</CardRow>
        </dl>
      </>}>
      {r.remarks ? <p className="line-clamp-2 break-words text-slate-800">{r.remarks}</p> : <Dash />}
    </HoverCard>
  );
}

// ---- wide screens: every fact in its own column ------------------------------------------------------------------------------------
const W = "text-xs leading-snug text-slate-800";
const clamp = (text: string | null | undefined, lines = "line-clamp-3") => (text ? <p className={cn(W, "break-words", lines)} title={text}>{text}</p> : <Dash />);
const phone = (p: string | null | undefined) => (p ? <PhoneLink phone={p} className="text-xs" /> : <Dash />);

/**
 * On a wide screen (2xl, about 1536px and more) the merged cells of a booking list give way to one column per fact. `wide` lists, per merged column key,
 * the columns that replace it; `splitWide` puts them right after it and hides the merged one from that width on. Shared by Upcoming and the Duties lists.
 */
function wide<T extends UpcomingRow>(showBranch: boolean): Record<string, Column<T>[]> {
  const col = (key: string, header: string, cell: (r: T) => React.ReactNode, extra: Partial<Column<T>> = {}): Column<T> => ({ key: `w-${key}`, header, cell, showFrom: "2xl", ...extra });
  return {
    bookingNo: [
      col("booking", "Booking no.", (r) => (
        <div className="space-y-1">
          <p className="break-all font-mono text-[12px] font-bold leading-tight text-slate-900">{r.bookingNo}</p>
          <div className="flex flex-wrap gap-1 empty:hidden">{r.billTo === "2" && <Tag tone="bg-rose-100 text-rose-700">Personal</Tag>}{r.groupName && <Tag tone="bg-violet-100 text-violet-700" title={r.groupName}>{r.groupName}</Tag>}</div>
          <LabelChips labels={r.labels} />
        </div>), { sortable: true, sortKey: "bookingNo", width: "w-[7%]" }),
      ...(showBranch ? [col("branch", "Branch", (r) => clamp(r.branch, "line-clamp-2"), { width: "w-[4.5%]" })] : []),
    ],
    date: [
      col("start", "Start date", (r) => <p className={cn(W, "font-semibold")}>{showDate(r.startDate)}</p>, { sortable: true, sortKey: "date", width: "w-[4.5%]" }),
      col("end", "End date", (r) => <p className={W}>{showDate(r.endDate)}</p>, { width: "w-[4.5%]" }),
      col("garage", "Garage out", (r) => <div className="space-y-1"><p className={cn(W, "font-semibold")}>{garageStart(r) ?? "—"}</p><AlertBadge row={r} /></div>, { width: "w-[5.5%]" }),
      col("report", "Reporting", (r) => <p className={W}>{r.reportingTime ?? "—"}</p>, { width: "w-[3.5%]" }),
    ],
    customer: [
      col("customer", "Customer", (r) => <p className={cn(W, "line-clamp-3 break-words font-semibold")} title={r.customer}>{r.customer}</p>, { sortable: true, sortKey: "customer", width: "w-[6.5%]" }),
      col("division", "Division", (r) => clamp(r.division, "line-clamp-2"), { width: "w-[5%]" }),
      col("by", "Booked by", (r) => (
        <div className="space-y-0.5">
          <p className="flex items-center gap-1.5"><CustomerTicks confirm={r.sentConfirmBookedBy} details={r.sentDetailsBookedBy} updated={r.detailsUpdatedBookedBy} /><span className={cn(W, "line-clamp-2 break-words")} title={r.personName ?? ""}>{r.personName}</span></p>
          {phone(r.personPhone)}
        </div>), { width: "w-[6%]" }),
    ],
    guest: [
      col("guest", "Guest", (r) => r.guests[0] ? (
        <p className="flex items-center gap-1.5"><CustomerTicks confirm={r.sentConfirmGuest} details={r.sentDetailsGuest} updated={r.detailsUpdatedGuest} /><span className={cn(W, "line-clamp-2 break-words font-medium")} title={r.guests.map((g) => g.name).join(", ")}>{r.guests[0].name}{r.guestCount > 1 ? ` +${r.guestCount - 1}` : ""}</span></p>) : <Dash />, { width: "w-[5.5%]" }),
      col("guestPhone", "Guest phone", (r) => phone(r.guests[0]?.phone), { width: "w-[5%]" }),
    ],
    vehicle: [
      col("carNo", "Vehicle no.", (r) => (
        <div className="flex items-center gap-1.5">{r.sentSupplier && <SentTick kind="supplier" title="Guest details sent to the supplier" />}{r.carNo ? <p className="break-all font-mono text-[12px] font-bold leading-tight text-slate-900">{r.carNo}</p> : <Muted>Not allotted</Muted>}</div>), { width: "w-[5%]" }),
      col("vehicleType", "Vehicle type", (r) => clamp(r.vehicleType, "line-clamp-2"), { width: "w-[4.5%]" }),
      col("duty", "Duty type", (r) => clamp(r.duty, "line-clamp-2"), { width: "w-[5%]" }),
      col("supplier", "Supplier", (r) => (r.carNo || r.supplier ? clamp(r.supplier ?? "Own car", "line-clamp-2") : <Dash />), { width: "w-[4.5%]" }),
    ],
    driver: [
      col("driver", "Driver", (r) => (r.driverName ? <p className="flex items-center gap-1.5">{r.sentDriver && <SentTick kind="supplier" title="Guest details sent to the driver" />}<span className={cn(W, "line-clamp-2 break-words font-medium")}>{r.driverName}</span></p> : <Muted>Not allotted</Muted>), { width: "w-[5%]" }),
      col("driverPhone", "Driver phone", (r) => phone(r.driverPhone), { width: "w-[5%]" }),
    ],
    location: [
      col("city", "City", (r) => clamp(r.city, "line-clamp-2"), { sortable: true, sortKey: "city", width: "w-[4.5%]" }),
      col("pickup", "Reporting address", (r) => clamp(r.reportingAddress), { width: "w-[7%]" }),
      col("drop", "Drop address", (r) => clamp(r.dropAddress), { width: "w-[6%]" }),
    ],
  };
}

/** `columns` with each merged booking column followed by its split columns (shown from 2xl up, where the merged one is hidden). */
export function splitWide<T extends UpcomingRow>(columns: Column<T>[], showBranch: boolean): Column<T>[] {
  const extra = wide<T>(showBranch);
  return columns.flatMap((c) => (extra[c.key] ? [{ ...c, hideFrom: "2xl" as const }, ...extra[c.key]] : [c]));
}
