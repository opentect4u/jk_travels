"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { btnDanger, btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { useBookingDetail, useDetailsOptions, useSendDetails, type CustomPerson, type DetailsOptions, type DetailsResult, type UpcomingRow } from "@/lib/admin/upcomingBookings";
import { CHANNEL, Footer, SectionTitle, customsToSend } from "./Confirmation";
import { CopyTextButton, SendTable, anyTick, blankCustom, presetTicks, type SendPerson } from "./SendTable";
import { errorText, fieldErrors } from "./shared";

/** Send the guest details (pick-up facts) to the supplier, the driver and any other people. */
export function GuestDetailsDialog({ row, onClose }: { row: Pick<UpcomingRow, "id" | "bookingNo">; onClose: () => void }) {
  const q = useDetailsOptions(row.id);
  return (
    <Modal open onClose={onClose} size="wide" title={`Send details to supplier & driver · ${row.bookingNo}`}>
      {q.isPending ? <p className="p-10 text-center text-sm text-slate-500">Loading…</p>
        : q.isError || !q.data ? <><p role="alert" className="p-10 text-center text-sm font-medium text-red-600">{errorText(q.error)}</p><Footer><button type="button" className={btnDanger} onClick={onClose}>Close</button></Footer></>
        : <Form row={row} data={q.data} onClose={onClose} />}
    </Modal>
  );
}

function Form({ row, data, onClose }: { row: Pick<UpcomingRow, "id">; data: DetailsOptions; onClose: () => void }) {
  const save = useSendDetails();
  const people = useMemo<SendPerson[]>(() => [
    ...(data.supplier ? [{ ref: "supplier", name: data.supplier.name, role: "Supplier", phone: data.supplier.phone, email: data.supplier.email, preset: data.channels.other }] : []),
    ...(data.driver ? [{ ref: "driver", name: data.driver.name, role: "Driver", phone: data.driver.phone, email: data.driver.email, preset: data.channels.other }] : []),
  ], [data]);
  const [ticks, setTicks] = useState(() => presetTicks(people)); // what the customer master asks for; every box can still be changed
  const [customs, setCustoms] = useState<CustomPerson[]>(() => [blankCustom()]);
  const [done, setDone] = useState<DetailsResult | null>(null);
  const sendable = customsToSend(customs);
  const errors = sendable.remap(fieldErrors(save.error));
  const chosen = people.filter((p) => anyTick(ticks[p.ref])).length + sendable.list.length;

  if (done) {
    return (
      <>
        <div className="space-y-4 p-5">
          <p className="flex items-start gap-3 rounded-xl bg-emerald-50 p-3.5 text-sm text-emerald-900 ring-1 ring-emerald-200"><CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden /><span><b>Guest details sent.</b> {done.simulated && "No SMS, WhatsApp or email service is connected yet, so nothing was actually delivered; this is a test run."}</span></p>
          <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
            {done.results.map((r, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm"><span className="font-semibold text-slate-900">{r.name}</span><span className="text-slate-600">{r.skipped ? <span className="text-amber-700">Nothing to send to (no channel ticked or no contact)</span> : r.sent.map((c) => CHANNEL[c as keyof typeof CHANNEL]?.label ?? c).join(", ")}</span></li>
            ))}
          </ul>
        </div>
        <Footer><button type="button" className={btnPrimary} onClick={onClose}>Done</button></Footer>
      </>
    );
  }

  return (
    <>
      <div className="max-h-[calc(100dvh-14rem)] space-y-5 overflow-y-auto p-5">
        <section>
          <SectionTitle count={chosen}>Send to</SectionTitle>
          {!data.supplier && <p className="mb-2 text-xs text-slate-500">This booking has no supplier (own vehicle).</p>}
          {!data.driver && <p className="mb-2 text-xs text-slate-500">No driver is added to this booking yet.</p>}
          <SendTable people={people} ticks={ticks} setTicks={setTicks} customs={customs} setCustoms={setCustoms} errors={errors} maxLength={data.maxLength} />
          <p className="mt-2 text-xs text-slate-500">The boxes the customer master asks for are ticked already. Tick or untick any of them, or type someone else in the Custom row.</p>
          {errors.recipients && <p role="alert" className="mt-2 text-sm font-medium text-red-600">{errors.recipients}</p>}
        </section>
        <section>
          <SectionTitle action={<CopyTextButton text={data.message} />}>Message</SectionTitle>
          <div className="rounded-2xl rounded-tl-sm bg-brand/5 p-4 ring-1 ring-brand/15"><pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-slate-800">{data.message}</pre></div>
        </section>
        {save.isError && !Object.keys(errors).length && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{errorText(save.error)}</p>}
      </div>
      <Footer>
        <button type="button" className={btnDanger} onClick={onClose}>Close</button>
        <button type="button" className={btnPrimary} disabled={save.isPending || chosen === 0}
          onClick={() => save.mutate({ id: row.id, supplier: anyTick(ticks.supplier), driver: anyTick(ticks.driver), via: ticks, others: sendable.list }, { onSuccess: setDone })}>
          {save.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}Send to {chosen} {chosen === 1 ? "person" : "people"}</button>
      </Footer>
    </>
  );
}

/** Right after an allotment: offer to send the details now (only what makes sense for what the booking has). */
export function AfterAllotDialog({ row, onClose, onNext }: { row: Pick<UpcomingRow, "id" | "bookingNo">; onClose: () => void; onNext: (steps: { details: boolean; vehicle: boolean }) => void }) {
  const d = useBookingDetail(row.id);
  const [details, setDetails] = useState(true);
  const [vehicle, setVehicle] = useState(true);
  const b = d.data;
  const canDetails = Boolean(b && (b.supplier || b.hasDriver));
  const canVehicle = Boolean(b?.hasVehicle && b.hasDriver && b.bookingType === "1");
  const steps = { details: canDetails && details, vehicle: canVehicle && vehicle };
  const box = (checked: boolean, set: (v: boolean) => void, enabled: boolean, label: string, why: string) => (
    <label className={`flex items-start gap-2.5 text-sm font-medium ${enabled ? "cursor-pointer text-slate-800" : "text-slate-400"}`}>
      <input type="checkbox" disabled={!enabled} checked={enabled && checked} onChange={(e) => set(e.target.checked)} className="mt-0.5 size-4 accent-brand" />
      <span>{label}{!enabled && <span className="block text-xs font-normal">{why}</span>}</span>
    </label>
  );
  return (
    <Modal open onClose={onClose} size="md" title="Booking allotted">
      <div className="space-y-4 p-5">
        <p className="flex items-start gap-3 rounded-xl bg-emerald-50 p-3.5 text-sm text-emerald-900 ring-1 ring-emerald-200"><CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden /><span>Booking <b className="font-mono">{row.bookingNo}</b> is allotted. Send the details now?</span></p>
        {d.isPending ? <p className="text-sm text-slate-500">Loading…</p> : d.isError ? <p role="alert" className="text-sm font-medium text-red-600">{errorText(d.error)}</p> : (
          <div className="space-y-3">
            {box(details, setDetails, canDetails, "Send the guest details to the supplier & driver", "Add the supplier or the driver first.")}
            {box(vehicle, setVehicle, canVehicle, "Send the vehicle & driver details to the customer & guest", b?.bookingType === "2" ? "The booking is Unconfirmed." : "Add the vehicle and the driver first.")}
          </div>
        )}
      </div>
      <Footer>
        <button type="button" className={btnOutline} onClick={onClose}>Skip</button>
        <button type="button" className={btnPrimary} disabled={d.isPending || (!steps.details && !steps.vehicle)} onClick={() => onNext(steps)}><Send className="size-4" aria-hidden />Continue</button>
      </Footer>
    </Modal>
  );
}
