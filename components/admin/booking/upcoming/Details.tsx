"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, Send, UserRound } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { useBookingDetail, useDetailsOptions, useSendDetails, type DetailsOptions, type DetailsResult, type UpcomingRow } from "@/lib/admin/upcomingBookings";
import { CHANNEL, Chips, Footer, OthersEditor, SectionTitle, type Person } from "./Confirmation";
import { errorText, fieldErrors } from "./shared";

/** Send the guest details (pick-up facts) to the supplier, the driver and any other people. */
export function GuestDetailsDialog({ row, onClose }: { row: Pick<UpcomingRow, "id" | "bookingNo">; onClose: () => void }) {
  const q = useDetailsOptions(row.id);
  return (
    <Modal open onClose={onClose} size="lg" title={`Send details to supplier & driver · ${row.bookingNo}`}>
      {q.isPending ? <p className="p-10 text-center text-sm text-slate-500">Loading…</p>
        : q.isError || !q.data ? <><p role="alert" className="p-10 text-center text-sm font-medium text-red-600">{errorText(q.error)}</p><Footer><button type="button" className={btnOutline} onClick={onClose}>Close</button></Footer></>
        : <Form row={row} data={q.data} onClose={onClose} />}
    </Modal>
  );
}

function Form({ row, data, onClose }: { row: Pick<UpcomingRow, "id">; data: DetailsOptions; onClose: () => void }) {
  const save = useSendDetails();
  const errors = fieldErrors(save.error);
  const [supplier, setSupplier] = useState(Boolean(data.supplier));
  const [driver, setDriver] = useState(Boolean(data.driver));
  const [others, setOthers] = useState<Person[]>([]);
  const [done, setDone] = useState<DetailsResult | null>(null);
  const chosen = (supplier && data.supplier ? 1 : 0) + (driver && data.driver ? 1 : 0) + others.length;

  if (done) {
    return (
      <>
        <div className="space-y-4 p-5">
          <p className="flex items-start gap-3 rounded-xl bg-emerald-50 p-3.5 text-sm text-emerald-900 ring-1 ring-emerald-200"><CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden /><span><b>Guest details sent.</b> {done.simulated && "No SMS, WhatsApp or email service is connected yet, so nothing was actually delivered; this is a test run."}</span></p>
          <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
            {done.results.map((r, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm"><span className="font-semibold text-slate-900">{r.name}</span><span className="text-slate-600">{r.skipped ? <span className="text-amber-700">Nothing to send to (channel not allowed or no contact)</span> : r.sent.map((c) => CHANNEL[c as keyof typeof CHANNEL]?.label ?? c).join(", ")}</span></li>
            ))}
          </ul>
        </div>
        <Footer><button type="button" className={btnPrimary} onClick={onClose}>Done</button></Footer>
      </>
    );
  }

  const people = [
    { key: "supplier", label: "Supplier", person: data.supplier, checked: supplier, onChange: () => setSupplier(!supplier), none: "This booking has no supplier (own vehicle)." },
    { key: "driver", label: "Driver", person: data.driver, checked: driver, onChange: () => setDriver(!driver), none: "No driver is added to this booking yet." },
  ];
  return (
    <>
      <div className="max-h-[70vh] space-y-5 overflow-y-auto p-5">
        <section>
          <SectionTitle>Send to</SectionTitle>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl ring-1 ring-slate-200">
            {people.map((x) => (
              <li key={x.key}>
                {x.person ? (
                  <label className="flex cursor-pointer flex-wrap items-center gap-3 px-3.5 py-3 transition-colors hover:bg-slate-50 has-[:checked]:bg-brand/[0.03]">
                    <input type="checkbox" checked={x.checked} onChange={x.onChange} className="size-4 accent-brand" />
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand/10 text-brand"><UserRound className="size-4" aria-hidden /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900">{x.person.name} <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">{x.label}</span></span>
                      <span className="block truncate text-xs text-slate-500">{[x.person.phone, x.person.email].filter(Boolean).join(" · ") || "No contact details"}</span>
                    </span>
                    <Chips allowed={data.channels.other} person={x.person} />
                  </label>
                ) : <p className="px-3.5 py-3 text-sm text-slate-400"><b className="mr-2 text-slate-500">{x.label}</b>{x.none}</p>}
              </li>
            ))}
          </ul>
          {errors.recipients && <p role="alert" className="mt-2 text-sm font-medium text-red-600">{errors.recipients}</p>}
        </section>
        <OthersEditor others={others} setOthers={setOthers} errors={errors} allowed={data.channels.other} maxLength={data.maxLength} />
        <section>
          <SectionTitle>Message</SectionTitle>
          <div className="rounded-2xl rounded-tl-sm bg-brand/5 p-4 ring-1 ring-brand/15"><pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-slate-800">{data.message}</pre></div>
        </section>
        {save.isError && !Object.keys(errors).length && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{errorText(save.error)}</p>}
      </div>
      <Footer>
        <button type="button" className={btnOutline} onClick={onClose}>Close</button>
        <button type="button" className={btnPrimary} disabled={save.isPending || chosen === 0} onClick={() => save.mutate({ id: row.id, supplier, driver, others }, { onSuccess: setDone })}>{save.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}Send to {chosen} {chosen === 1 ? "person" : "people"}</button>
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
