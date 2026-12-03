"use client";

import { useState } from "react";
import { Loader2, Printer } from "lucide-react";
import { FormField, inputClass } from "@/components/admin/form/controls";
import { Modal } from "@/components/admin/ui/Modal";
import { btnPrimary } from "@/components/admin/ui/buttons";
import { useBookingDetail, useRecordPrint, type BookingDetail, type UpcomingOptions, type UpcomingRow } from "@/lib/admin/upcomingBookings";
import { errorText, printNow, showDate } from "./shared";

interface Props { row: UpcomingRow; options: UpcomingOptions; onClose: () => void }

/** Records that the document was printed (the booking history), then opens the browser's print dialog. */
function usePrint(id: number, kind: "duty-slip" | "placard") {
  const record = useRecordPrint();
  return { busy: record.isPending, error: record.isError ? errorText(record.error) : null, print: () => record.mutate({ id, kind }, { onSuccess: () => setTimeout(printNow, 0) }) };
}
const PrintButton = ({ busy, onClick }: { busy: boolean; onClick: () => void }) => (
  <button type="button" onClick={onClick} disabled={busy} className={btnPrimary + " h-9"}>{busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Printer className="size-4" aria-hidden />} Print</button>
);
const Loading = ({ onClose, title, error }: { onClose: () => void; title: string; error?: string }) => (
  <Modal open onClose={onClose} size="md" title={title}>{error ? <p role="alert" className="p-10 text-center text-sm font-medium text-red-600">{error}</p> : <p className="p-10 text-center text-sm text-slate-500">Loading the booking…</p>}</Modal>
);

const Cell = ({ label, children, span = 1 }: { label: string; children?: React.ReactNode; span?: 1 | 2 | 3 | 4 }) => (
  <div className={`border border-slate-400 px-2 py-1.5 ${span === 2 ? "col-span-2" : span === 3 ? "col-span-3" : span === 4 ? "col-span-4" : ""}`}>
    <p className="text-[9px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
    <p className="min-h-5 whitespace-pre-line break-words text-[13px] font-semibold text-slate-900">{children}</p>
  </div>
);

/** The duty slip of a booking: the booking's facts filled in, and empty boxes for the driver to write the trip in. */
export function DutySlipDialog({ row, onClose }: Props) {
  const d = useBookingDetail(row.id);
  if (!d.data) return <Loading onClose={onClose} title="Duty slip" error={d.isError ? errorText(d.error) : undefined} />;
  return <DutySlip b={d.data} onClose={onClose} />;
}
function DutySlip({ b, onClose }: { b: BookingDetail; onClose: () => void }) {
  const p = usePrint(b.id, "duty-slip");
  const leaves = b.dispatchAt ? `${showDate(b.dispatchAt.slice(0, 10))} ${b.dispatchAt.slice(11)}` : "";
  return (
    <Modal open onClose={onClose} size="lg" title={`Duty slip · ${b.bookingNo}`} actions={<PrintButton busy={p.busy} onClick={p.print} />}>
      {p.error && <p role="alert" className="px-5 pt-3 text-sm font-medium text-red-600">{p.error}</p>}
      <div className="p-5 print:p-0">
        <div className="mb-2 flex items-end justify-between border-b-2 border-slate-900 pb-2"><h3 className="text-lg font-extrabold tracking-wide text-slate-900">JK TRAVELS · DUTY SLIP</h3><p className="font-mono text-sm font-bold">{b.bookingNo}</p></div>
        <div className="grid grid-cols-4">
          <Cell label="Customer" span={2}>{b.customer} · {b.division}</Cell><Cell label="Date">{showDate(b.startDate)}{b.endDate !== b.startDate && ` to ${showDate(b.endDate)}`}</Cell><Cell label="Reporting time">{b.reportingTime}</Cell>
          <Cell label="Guest" span={2}>{b.guests.map((g) => [g.name, g.phone].filter(Boolean).join(" ")).join("\n")}</Cell><Cell label="Booked by" span={2}>{b.personName} {b.personPhone}</Cell>
          <Cell label="Reporting address" span={4}>{b.reportingAddress}</Cell>
          <Cell label="Drop address" span={4}>{b.dropAddress}</Cell>
          <Cell label="Vehicle type">{b.vehicleType}</Cell><Cell label="Car number">{b.carNo}</Cell><Cell label="Driver" span={2}>{[b.driverName, b.driverPhone].filter(Boolean).join(" ")}</Cell>
          <Cell label="Duty type" span={2}>{b.duty}</Cell><Cell label="City">{b.city}</Cell><Cell label="Garage out">{leaves}</Cell>
          <Cell label="Flight / train">{b.flightTrainNumber}</Cell><Cell label="Min hr / km">{b.minHr} Hr / {b.minKm} KM</Cell><Cell label="Extra hr / km" span={2}>₹ {b.extraHrRate} / ₹ {b.extraKmRate}</Cell>
          <Cell label="Customer remarks" span={4}>{b.remarks}</Cell>
        </div>
        <p className="mb-1 mt-4 text-[11px] font-bold uppercase tracking-wide text-slate-500">To be filled in by the driver</p>
        <div className="grid grid-cols-4">
          {["Garage out (date / time)", "Garage out KM", "Reporting (date / time)", "Reporting KM", "Releasing (date / time)", "Releasing KM", "Toll tax", "Parking", "Releasing place", "Next requirement", "Total KM", "Total hours"].map((l) => <Cell key={l} label={l} span={l.includes("place") || l.includes("requirement") ? 2 : 1} />)}
          <Cell label="Remarks" span={4}><br /><br /></Cell>
        </div>
        <div className="mt-8 grid grid-cols-2 gap-10 text-xs font-semibold text-slate-600"><p className="border-t border-slate-500 pt-1">Driver signature</p><p className="border-t border-slate-500 pt-1 text-right">Guest signature</p></div>
      </div>
    </Modal>
  );
}

/** A placard (name board) for the airport / station pick-up: three lines of text, printed landscape. */
export function PlacardDialog({ row, options, onClose }: Props) {
  const d = useBookingDetail(row.id);
  if (!d.data) return <Loading onClose={onClose} title="Placard" error={d.isError ? errorText(d.error) : undefined} />;
  return <Placard b={d.data} options={options} onClose={onClose} />;
}
function Placard({ b, options, onClose }: { b: BookingDetail; options: UpcomingOptions; onClose: () => void }) {
  const max = options.maxLength.placard;
  const [t, setT] = useState({ title: b.guests[0]?.name ?? b.personName, title2: "", sub: b.customer });
  const p = usePrint(b.id, "placard");
  const field = (key: keyof typeof t, label: string) => (
    <FormField label={label}>{(a) => <input {...a} maxLength={max} value={t[key]} onChange={(e) => setT({ ...t, [key]: e.target.value })} className={inputClass()} />}</FormField>
  );
  return (
    <Modal open onClose={onClose} size="lg" title={`Placard · ${b.bookingNo}`} actions={<PrintButton busy={p.busy} onClick={p.print} />}>
      <style>{"@media print { @page { size: landscape; margin: 10mm; } }"}</style>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 border-b border-slate-100 p-5 sm:grid-cols-3 print:hidden">{field("title", "Title (big)")}{field("title2", "Second line")}{field("sub", "Small line")}</div>
      {p.error && <p role="alert" className="px-5 pt-3 text-sm font-medium text-red-600 print:hidden">{p.error}</p>}
      <div className="p-5 print:p-0">
        <div className="grid min-h-64 place-items-center rounded-2xl border-4 border-slate-900 px-6 py-10 text-center print:min-h-[170mm]">
          <div className="min-w-0">
            <p className="break-words text-5xl font-extrabold leading-tight text-slate-900 print:text-8xl">{t.title || " "}</p>
            {t.title2 && <p className="mt-4 break-words text-3xl font-bold text-slate-800 print:text-6xl">{t.title2}</p>}
            {t.sub && <p className="mt-6 break-words text-xl font-semibold text-slate-600 print:text-4xl">{t.sub}</p>}
          </div>
        </div>
      </div>
    </Modal>
  );
}
