"use client";

import { Printer } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline } from "@/components/admin/ui/buttons";
import { useBookingDetail, type BookingDetail } from "@/lib/admin/upcomingBookings";
import { AlertBadge, LabelChips, StatusPill, dateSpan, errorText, printNow, showDate } from "./shared";

const Item = ({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) => (
  <div className={wide ? "sm:col-span-2" : undefined}>
    <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</dt>
    <dd className="mt-0.5 whitespace-pre-line break-words text-sm text-slate-900">{children || <span className="text-slate-300">—</span>}</dd>
  </div>
);
const Block = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="print-avoid-break border-t border-slate-100 px-5 py-4 first:border-t-0">
    <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-brand">{title}</h3>
    <dl className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">{children}</dl>
  </section>
);
const money = (v: string) => (v === "" || v === null ? "" : `₹ ${Number(v).toLocaleString("en-IN")}`);

/** The whole booking, read only (nothing here can be changed). Prints cleanly (header buttons are print:hidden). */
export function BookingView({ id, onClose }: { id: number | null; onClose: () => void }) {
  const q = useBookingDetail(id);
  const b = q.data;
  return (
    <Modal open={id !== null} onClose={onClose} size="xl" title={b ? `Booking ${b.bookingNo}` : "Booking"} actions={b && <button type="button" onClick={printNow} className={btnOutline + " h-9"}><Printer className="size-4" aria-hidden /> Print</button>}>
      {q.isPending ? <p className="p-10 text-center text-sm text-slate-500">Loading the booking…</p>
        : q.isError || !b ? <p role="alert" className="p-10 text-center text-sm font-medium text-red-600">{errorText(q.error)}</p>
        : <Body b={b} />}
    </Modal>
  );
}

function Body({ b }: { b: BookingDetail }) {
  return (
    <div className="max-h-[75vh] overflow-y-auto print:max-h-none print:overflow-visible">
      <header className="flex flex-wrap items-center gap-3 bg-slate-50 px-5 py-4">
        <span className="font-mono text-lg font-bold text-slate-900">{b.bookingNo}</span>
        <StatusPill status={b.status} />
        <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">{b.bookingType === "1" ? "Confirmed booking" : "Unconfirmed booking"}</span>
        <AlertBadge row={b} />
        <LabelChips labels={b.labels} max={8} />
      </header>
      <Block title="Customer">
        <Item label="Customer">{b.customer}</Item><Item label="Division">{b.division}</Item><Item label="Branch">{b.branch}</Item>
        <Item label="Booked by">{b.personName}</Item><Item label="Phone">{b.personPhone}</Item><Item label="Email">{b.personEmail}</Item>
        <Item label="Booking person ID">{b.personExternalId}</Item><Item label="Group">{b.groupName}</Item><Item label="Event">{b.eventName}</Item><Item label="Bill to">{b.billTo === "1" ? "Company / Customer" : "Personal"}</Item>
      </Block>
      <section className="print-avoid-break border-t border-slate-100 px-5 py-4">
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-brand">Guests ({b.guests.length})</h3>
        <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500"><tr><th className="px-3 py-2">Name</th><th className="px-3 py-2">Phone</th><th className="px-3 py-2">Email</th><th className="px-3 py-2">ID</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{b.guests.map((g) => <tr key={g.id}><td className="px-3 py-2 font-medium">{g.name}</td><td className="px-3 py-2">{g.phone || "—"}</td><td className="px-3 py-2 break-all">{g.email || "—"}</td><td className="px-3 py-2">{g.externalId || "—"}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
      <Block title="Trip">
        <Item label="Date">{dateSpan(b.startDate, b.endDate)}</Item><Item label="Reporting time">{b.reportingTime}</Item><Item label="Estimated drop time">{b.dropTime}</Item>
        <Item label="Start from garage before">{b.garageBefore}</Item><Item label="Leaves the garage at">{b.dispatchAt ? `${showDate(b.dispatchAt.slice(0, 10))} ${b.dispatchAt.slice(11)}` : ""}</Item><Item label="Dispatch city">{b.dispatchCity}</Item>
        <Item label="City">{b.city}</Item><Item label="Vehicle type">{b.vehicleType}</Item><Item label="Duty type">{b.duty}</Item>
        <Item label="Reporting address" wide>{b.reportingAddress}</Item><Item label="Short reporting address">{b.shortReportingAddress}</Item>
        <Item label="Drop address" wide>{b.dropAddress}</Item><Item label="Flight / train number">{b.flightTrainNumber}</Item>
      </Block>
      <Block title="Allotment">
        <Item label="Supplier">{b.supplier}</Item><Item label="Car number">{b.carNo}</Item><Item label="Driver">{[b.driverName, b.driverPhone].filter(Boolean).join(" · ")}</Item>
      </Block>
      <Block title="Rate (as booked)">
        <Item label="Minimum hours">{b.minHr}</Item><Item label="Minimum KM">{b.minKm}</Item><Item label="Basic rate">{money(b.basicRate)}</Item>
        <Item label="Extra hour">{money(b.extraHrRate)}</Item><Item label="Extra KM">{money(b.extraKmRate)}</Item>
      </Block>
      <Block title="Remarks">
        <Item label="Customer remarks" wide>{b.remarks}</Item><Item label="JK Travels remarks" wide>{b.operatorNotes}</Item>
        {b.cancellationReason && <Item label="Cancellation reason" wide>{b.cancellationReason}</Item>}
        <Item label="Documents">{b.documentCount ? `${b.documentCount} attached` : ""}</Item><Item label="Created">{b.createdAt ? `${showDate(b.createdAt.slice(0, 10))} ${b.createdAt.slice(11)}${b.createdBy ? ` by ${b.createdBy}` : ""}` : ""}</Item>
      </Block>
      <section className="border-t border-slate-100 px-5 py-4">
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-brand">History</h3>
        <ol className="space-y-1.5 text-sm">
          {b.activity.map((a, i) => <li key={i} className="flex flex-wrap gap-x-3 text-slate-700"><span className="w-36 shrink-0 tabular-nums text-slate-500">{showDate(a.at.slice(0, 10))} {a.at.slice(11)}</span><span className="min-w-0 flex-1 break-words">{a.text}</span><span className="text-slate-400">{a.by ?? ""}</span></li>)}
        </ol>
      </section>
    </div>
  );
}
