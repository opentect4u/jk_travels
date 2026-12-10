"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Loader2, Mail, MessageCircle, MessageSquare, Send } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { btnDanger, btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { useConfirmationOptions, useSendConfirmation, type MessageKind, type ConfirmationOptions, type ConfirmationResult, type CustomPerson, type UpcomingRow } from "@/lib/admin/upcomingBookings";
import { errorText, fieldErrors } from "./shared";
import { CopyTextButton, SendTable, anyTick, blankCustom, customFilled, presetTicks, type SendPerson } from "./SendTable";

export const Footer = ({ children }: { children: React.ReactNode }) => <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">{children}</div>;
export const CHANNEL = { sms: { label: "SMS", Icon: MessageSquare }, whatsapp: { label: "WhatsApp", Icon: MessageCircle }, email: { label: "Email", Icon: Mail } } as const;

/** The small grey caps title of a section of the send dialogs, with an optional count and a right-side action. */
export function SectionTitle({ children, count, action }: { children: React.ReactNode; count?: number; action?: React.ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-3">
      <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">{children}{count !== undefined && count > 0 && <span className="rounded-full bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-brand">{count}</span>}</h4>
      {action}
    </div>
  );
}

/** Send the booking confirmation (SMS / WhatsApp / email) to the booked-by person, the guests and any other people. */
type Target = Pick<UpcomingRow, "id" | "bookingNo">;
/** `progress` ("2 of 5") and `onSkipAll` are for a run of several new bookings in a row. */
export function ConfirmationDialog({ row, onClose, progress, onSkipAll, kind = "confirmation" }: { row: Target; onClose: () => void; progress?: string; onSkipAll?: () => void; kind?: MessageKind }) {
  const q = useConfirmationOptions(row.id, kind);
  return (
    <Modal open onClose={onClose} size="wide" title={`${kind === "vehicle" ? "Send details to customer & guest" : "Send booking confirmation"} · ${row.bookingNo}${progress ? ` (${progress})` : ""}`}>
      {q.isPending ? <p className="p-10 text-center text-sm text-slate-500">Loading…</p>
        : q.isError || !q.data ? <><p role="alert" className="p-10 text-center text-sm font-medium text-red-600">{errorText(q.error)}</p><Footer><button type="button" className={btnDanger} onClick={onClose}>Close</button></Footer></>
        : <Form row={row} data={q.data} kind={kind} onClose={onClose} onSkipAll={onSkipAll} />}
    </Modal>
  );
}

/** The custom rows that were filled in, and a way to point the server's `others.<i>.…` errors back at the row the user sees. */
export function customsToSend(customs: CustomPerson[]) {
  const index: number[] = [];
  const list = customs.flatMap((c, i) => (customFilled(c) || c.name.trim() ? (index.push(i), [{ ...c, name: c.name.trim(), sms: c.sms.trim(), whatsapp: c.whatsapp.trim(), email: c.email.trim() }]) : []));
  const remap = (errors: Record<string, string>) => Object.fromEntries(Object.entries(errors).map(([k, v]) => [k.replace(/^others\.(\d+)\./, (_, n) => `others.${index[Number(n)] ?? n}.`), v]));
  return { list, remap };
}

function Form({ row, data, kind, onClose, onSkipAll }: { row: Target; data: ConfirmationOptions; kind: MessageKind; onClose: () => void; onSkipAll?: () => void }) {
  const save = useSendConfirmation(kind);
  const people = useMemo<SendPerson[]>(() => [
    { ref: "bookedBy", name: data.bookedBy.name, role: "Booked by", phone: data.bookedBy.phone, email: data.bookedBy.email, preset: data.channels.bookedBy },
    ...data.guests.map((g) => ({ ref: `guest:${g.id}`, name: g.name, role: "Guest", phone: g.phone, email: g.email, preset: data.channels.guest })),
  ], [data]);
  const [ticks, setTicks] = useState(() => presetTicks(people)); // what the customer master asks for; every box can still be changed
  const [customs, setCustoms] = useState<CustomPerson[]>(() => [blankCustom()]);
  const [done, setDone] = useState<ConfirmationResult | null>(null);
  const sendable = customsToSend(customs);
  const errors = sendable.remap(fieldErrors(save.error));
  const chosen = people.filter((p) => anyTick(ticks[p.ref])).length + sendable.list.length;
  const unconfirmed = data.bookingType === "2";

  if (done) {
    return (
      <>
        <div className="space-y-4 p-5">
          <p className="flex items-start gap-3 rounded-xl bg-emerald-50 p-3.5 text-sm text-emerald-900 ring-1 ring-emerald-200"><CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden /><span><b>{kind === "vehicle" ? "Vehicle and driver details sent." : "Booking confirmation sent."}</b> {done.simulated && "No SMS, WhatsApp or email service is connected yet, so nothing was actually delivered; this is a test run."}</span></p>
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

  const submit = () => save.mutate({
    id: row.id, bookedBy: anyTick(ticks.bookedBy), guestIds: data.guests.filter((g) => anyTick(ticks[`guest:${g.id}`])).map((g) => g.id), via: ticks, others: sendable.list,
  }, { onSuccess: setDone });
  return (
    <>
      <div className="max-h-[calc(100dvh-14rem)] space-y-5 overflow-y-auto p-5">
        {unconfirmed && <p role="alert" className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-900 ring-1 ring-amber-200">This booking is Unconfirmed. Confirm it before sending the booking confirmation.</p>}
        <section>
          <SectionTitle count={chosen}>Send to</SectionTitle>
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
        {onSkipAll && <button type="button" className={btnOutline} onClick={onSkipAll}>Skip the rest</button>}
        <button type="button" className={btnDanger} onClick={onClose}>{onSkipAll ? "Skip this one" : "Close"}</button>
        <button type="button" className={btnPrimary} disabled={save.isPending || unconfirmed || chosen === 0} onClick={submit}>{save.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}Send to {chosen} {chosen === 1 ? "person" : "people"}</button>
      </Footer>
    </>
  );
}
