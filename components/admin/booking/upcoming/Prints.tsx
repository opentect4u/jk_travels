"use client";

import { useState } from "react";
import { Loader2, Printer } from "lucide-react";
import { FormField, inputClass } from "@/components/admin/form/controls";
import { Modal } from "@/components/admin/ui/Modal";
import { btnPrimary } from "@/components/admin/ui/buttons";
import { dutyBase, useDutySlip, type DutySide, type DutySlipData } from "@/lib/admin/salesDuties";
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

/** The duty slip of a booking, as the client's paper form: the booking's facts filled in, empty boxes for the driver and the guest to write the trip in. */
export function DutySlipDialog({ row, onClose }: Props) {
  const d = useBookingDetail(row.id);
  if (!d.data) return <Loading onClose={onClose} title="Duty slip" error={d.isError ? errorText(d.error) : undefined} />;
  return <DutySlip b={d.data} onClose={onClose} />;
}
/** "View duty slip" of a closed duty (Operations > Duties): the same paper form with the trip as it was entered filled in. Printing it is not recorded in the booking history. */
export function FilledDutySlipDialog({ row, side, onClose }: { row: UpcomingRow; side: DutySide; onClose: () => void }) {
  const d = useBookingDetail(row.id, dutyBase(side));
  const slip = useDutySlip(row.id, side);
  if (!d.data || !slip.data) return <Loading onClose={onClose} title="Duty slip" error={d.isError ? errorText(d.error) : slip.isError ? errorText(slip.error) : undefined} />;
  return <DutySlip b={d.data} onClose={onClose} filled={{ side, slip: slip.data }} />;
}
const INK = "text-[#14308f]";
const LINE = "border-[#14308f]";
const Fact = ({ label, children, className = "" }: { label: string; children?: React.ReactNode; className?: string }) => (
  <p className={`break-words text-[13px] leading-snug ${className}`}><b className="font-bold">{label}:</b> {children}</p>
);
const Blank = ({ className = "" }: { className?: string }) => <td className={`h-9 border ${LINE} ${className}`} />;
const money = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function DutySlip({ b, onClose, filled }: { b: BookingDetail; onClose: () => void; filled?: { side: DutySide; slip: DutySlipData } }) {
  const recorded = usePrint(b.id, "duty-slip");
  const p = filled ? { busy: false, error: null, print: printNow } : recorded;
  const t = filled?.slip;
  const cell = `border ${LINE} px-2 py-2 text-center text-sm`;
  const guest = b.guests[0];
  const vehicleNo = b.carNo ? `${b.carNo}${b.vehicleType ? ` (${b.vehicleType})` : ""}` : "";
  const outTime = t ? t.startTime : b.dispatchAt ? b.dispatchAt.slice(11) : "";
  const th = `border ${LINE} px-2 py-2.5 text-center text-sm font-bold`;
  const rowHead = `border ${LINE} px-2 py-2 text-center text-sm font-bold`;
  return (
    <Modal open onClose={onClose} size="xl" title={`Duty slip · ${b.bookingNo}`} actions={<PrintButton busy={p.busy} onClick={p.print} />}>
      <style>{`@media print {
        @page { size: A4 portrait; margin: 6mm 8mm; }
        .duty-slip { height: 140mm; overflow: hidden; font-size: 10px; line-height: 1.25; }
        .duty-slip > * + * { margin-top: 1.6mm !important; }
        .duty-slip img { height: 11mm !important; }
        .duty-slip h3 { font-size: 17px !important; }
        .duty-slip p, .duty-slip span, .duty-slip th, .duty-slip td, .duty-slip b { font-size: 10px !important; line-height: 1.25 !important; }
        .duty-slip .gap-y-3 { row-gap: 1.2mm !important; }
        .duty-slip .space-y-1\\.5 > * + *, .duty-slip .space-y-2\\.5 > * + * { margin-top: 1mm !important; }
        .duty-slip table th, .duty-slip table td { padding: 1px 3px !important; height: 6.5mm !important; }
        .duty-slip [class*="p-2.5"] { padding: 1.5mm 2mm !important; }
        .duty-slip [class*="pt-10"] { padding-top: 5mm !important; }
        .duty-slip .size-6 { width: 4mm !important; height: 4mm !important; }
      }`}</style>
      {p.error && <p role="alert" className="px-5 pt-3 text-sm font-medium text-red-600 print:hidden">{p.error}</p>}
      <div className={`duty-slip space-y-3 bg-white p-5 print:p-0 ${INK}`}>
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/logo.png" alt="JK Travels" className="h-14 w-auto" />
          <h3 className="text-center text-3xl font-extrabold tracking-wide">CAR DUTY SLIP</h3>
          <p className="text-sm font-bold">Ph: 9230623062 / 9831445511 / 9831445577</p>
        </div>
        <p className="text-[13px]">Dear Customer, Our company prides itself on its honesty in order to ensure fair billing. The user is requested to fill in a all the columns.</p>

        <div className={`grid grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)] border-2 ${LINE}`}>
          <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] content-start gap-x-4 gap-y-3 p-2.5">
            <Fact label="Company Name">{b.customer}</Fact><Fact label="Division">{b.division}</Fact>
            <Fact label="Guest Name">{guest?.name}</Fact><Fact label="Ph.">{guest?.phone}</Fact>
            <Fact label="Reporting Address" className="col-span-2">{b.reportingAddress}</Fact>
            <Fact label="Booked By">{b.personName}</Fact><Fact label="Apr. ID">{b.personExternalId}</Fact>
          </div>
          <div className={`space-y-1.5 border-l-2 ${LINE} p-2.5`}>
            <Fact label="Booking ID">{b.bookingNo}</Fact>
            <Fact label="Start Date">{showDate(b.startDate)}</Fact>
            <Fact label="Vehicle Type">{b.vehicleType}</Fact>
            <Fact label="Vehicle No">{vehicleNo}</Fact>
            <Fact label="Driver">{b.driverName}</Fact>
            <Fact label="Phone No.">{b.driverPhone}</Fact>
          </div>
        </div>

        <table className="w-full table-fixed border-collapse">
          <thead>
            <tr><th rowSpan={2} className={th + " w-[10%]"}>#</th><th rowSpan={2} className={th + " w-[23%]"}>Garage Out</th><th colSpan={2} className={th}>For User Only</th><th rowSpan={2} className={th + " w-[20%]"}>Garage In</th><th rowSpan={2} className={th + " w-[12%]"}>Total</th></tr>
            <tr><th className={th + " w-[20%]"}>Reporting</th><th className={th + " w-[20%]"}>Releasing</th></tr>
          </thead>
          <tbody>
            <tr><th className={rowHead}>Date</th><td className={cell}>{showDate(t?.startDate ?? b.startDate)}</td><Blank /><Blank />{t ? <td className={cell}>{showDate(t.endDate)}</td> : <Blank />}{t ? <td className={cell}>{t.usageDay} day(s)</td> : <Blank />}</tr>
            <tr><th className={rowHead}>Time</th><td className={cell}>{outTime}</td><Blank /><Blank />{t ? <td className={cell}>{t.endTime}</td> : <Blank />}{t ? <td className={cell}>{t.usageHr} Hrs. : {t.usageMin} Min.</td> : <Blank />}</tr>
            <tr><th className={rowHead}>KM.</th>{t ? <td className={cell}>{t.garageOutKm} KM</td> : <Blank />}<Blank /><Blank />{t ? <td className={cell}>{t.garageInKm} KM</td> : <Blank />}{t ? <td className={cell}>{t.usageKm} KM</td> : <Blank />}</tr>
          </tbody>
        </table>

        <div className={`grid grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)] border-2 ${LINE}`}>
          <div className="space-y-2.5 p-2.5 text-[13px]">
            <p className="text-center text-lg font-medium">TO BE FILLED BY USER</p>
            <p className="font-bold">Releasing Place: {t && <span className="font-normal">{t.releasingPlace}</span>}</p>
            <p className="font-bold">Next Requirement:</p>
            <p className="font-bold">Suggestion:</p>
            <div className="flex items-center gap-10 font-bold">
              <span>How was the service?</span>
              {["Excellent", "Good", "Poor"].map((l) => <span key={l} className="flex items-center gap-2"><span className={`inline-block size-6 border-2 ${LINE}`} />{l}</span>)}
            </div>
            <div className={`border-t-2 ${LINE} pt-2 text-xs font-bold`}>
              <p>Goods left in the car at owner&rsquo;s risk.</p>
              <p>The customer is required to place fill up the closing time, K.M. &amp; parking at the drop location.</p>
            </div>
          </div>
          <div className={`flex flex-col border-l-2 ${LINE} p-2.5 text-[13px]`}>
            {(t ? [["Toll Tax (₹):", t.toll], ["Parking (₹):", t.parking], ["Checkpost Tax (₹):", 0], ["Other Charges (₹):", t.others]] as [string, number][] : [["Toll Tax (₹):"], ["Parking (₹):"], ["Checkpost Tax (₹):"], ["Other Charges (₹):"]] as [string, number?][]).map(([label, amount], n) => (
              <p key={label} className={`flex justify-between font-bold ${n ? "mt-1.5" : ""}`}><span>{label}</span>{amount !== undefined && <span className="font-normal tabular-nums">{money(amount)}</span>}</p>
            ))}
            <div className="mt-auto pt-10 text-center"><p className="text-xl font-medium">Signature of User</p><p className="text-sm">(For Parking Fees &amp; Release of Car)</p></div>
          </div>
        </div>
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
