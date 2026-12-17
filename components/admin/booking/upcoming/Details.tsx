"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { btnDanger, btnPrimary } from "@/components/admin/ui/buttons";
import { useDetailsOptions, useSendDetails, type CustomPerson, type DetailsOptions, type DetailsResult, type UpcomingRow } from "@/lib/admin/upcomingBookings";
import { CHANNEL, Footer, SectionTitle, customsToSend } from "./Confirmation";
import { CopyTextButton, SendTable, anyTick, blankCustom, presetTicks, type SendPerson } from "./SendTable";
import { errorText, fieldErrors } from "./shared";

/** Send the guest details (pick-up facts) to the supplier, the driver and any other people. */
export function GuestDetailsDialog({ row, onClose }: { row: Pick<UpcomingRow, "id" | "bookingNo">; onClose: () => void }) {
  const q = useDetailsOptions(row.id);
  return (
    <Modal open onClose={onClose} size="wide" title={`${q.data?.ownCar ? "Send details to driver" : "Send details to supplier & driver"} · ${row.bookingNo}`}>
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
  const sendable = customsToSend(data.ownCar ? [] : customs);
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
          {data.ownCar && <p className="mb-2 text-xs text-slate-500">This booking is on your own vehicle, so the details go to the driver only.</p>}
          {!data.driver && <p className="mb-2 text-xs text-slate-500">No driver is added to this booking yet.</p>}
          <SendTable people={people} ticks={ticks} setTicks={setTicks} customs={customs} setCustoms={setCustoms} errors={errors} maxLength={data.maxLength} allowCustom={!data.ownCar} />
          <p className="mt-2 text-xs text-slate-500">The boxes the customer master asks for are ticked already. Tick or untick any of them{data.ownCar ? "." : ", or type someone else in the Custom row."}</p>
          {errors.recipients && <p role="alert" className="mt-2 text-sm font-medium text-red-600">{errors.recipients}</p>}
        </section>
        <section>
          <SectionTitle>Message</SectionTitle>
          <div className="rounded-2xl rounded-tl-sm bg-brand/5 p-4 ring-1 ring-brand/15"><pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-slate-800">{data.message}</pre></div>
        </section>
        {save.isError && !Object.keys(errors).length && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{errorText(save.error)}</p>}
      </div>
      <Footer>
        <button type="button" className={btnDanger} onClick={onClose}>Close</button>
        <CopyTextButton text={data.message} />
        <button type="button" className={btnPrimary} disabled={save.isPending || chosen === 0}
          onClick={() => save.mutate({ id: row.id, supplier: anyTick(ticks.supplier), driver: anyTick(ticks.driver), via: ticks, others: sendable.list }, { onSuccess: setDone })}>
          {save.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}Send to {chosen} {chosen === 1 ? "person" : "people"}</button>
      </Footer>
    </>
  );
}
