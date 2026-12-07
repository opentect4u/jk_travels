"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, Mail, MessageCircle, MessageSquare, Plus, Send, Trash2, UserRound } from "lucide-react";
import { FormField, inputClass } from "@/components/admin/form/controls";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { useConfirmationOptions, useSendConfirmation, type MessageKind, type Channels, type ConfirmationOptions, type ConfirmationResult, type UpcomingRow } from "@/lib/admin/upcomingBookings";
import { cn } from "@/lib/utils/cn";
import { errorText, fieldErrors } from "./shared";

export const Footer = ({ children }: { children: React.ReactNode }) => <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">{children}</div>;
export const CHANNEL = { sms: { label: "SMS", Icon: MessageSquare }, whatsapp: { label: "WhatsApp", Icon: MessageCircle }, email: { label: "Email", Icon: Mail } } as const;
export type Person = { name: string; phone: string; email: string };

/** Which channels a person will actually get: the customer allows it AND the person has a number / an address. */
export function Chips({ allowed, person }: { allowed: Channels; person: Person }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {(Object.keys(CHANNEL) as (keyof typeof CHANNEL)[]).map((c) => {
        const on = allowed[c] && Boolean(c === "email" ? person.email : person.phone);
        const { label, Icon } = CHANNEL[c];
        return <span key={c} title={on ? `Sent by ${label}` : !allowed[c] ? `${label} is not allowed for this customer` : `No ${c === "email" ? "email address" : "mobile number"}`} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", on ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" : "bg-slate-100 text-slate-400 line-through")}><Icon className="size-3" aria-hidden />{label}</span>;
      })}
    </span>
  );
}

/** The small grey caps title of a section of the send dialogs, with an optional count and a right-side action. */
export function SectionTitle({ children, count, action }: { children: React.ReactNode; count?: number; action?: React.ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-3">
      <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">{children}{count !== undefined && count > 0 && <span className="rounded-full bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-brand">{count}</span>}</h4>
      {action}
    </div>
  );
}

/** Which channels the customer allows for a kind of recipient (a legend, not a per-person result): allowed = green, not allowed = grey with "off". */
export function ChannelLegend({ allowed }: { allowed: Channels }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {(Object.keys(CHANNEL) as (keyof typeof CHANNEL)[]).map((c) => {
        const { label, Icon } = CHANNEL[c];
        return (
          <span key={c} title={allowed[c] ? `${label} is allowed` : `${label} is not allowed for this customer`}
            className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1", allowed[c] ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-slate-100 text-slate-400 ring-slate-200")}>
            <Icon className="size-3.5" aria-hidden />{label}{!allowed[c] && <span className="text-[10px] font-bold uppercase tracking-wide">off</span>}
          </span>
        );
      })}
    </span>
  );
}

/** Send the booking confirmation (SMS / WhatsApp / email) to the booked-by person, the guests and any other people. */
type Target = Pick<UpcomingRow, "id" | "bookingNo">;
/** `progress` ("2 of 5") and `onSkipAll` are for a run of several new bookings in a row. */
export function ConfirmationDialog({ row, onClose, progress, onSkipAll, kind = "confirmation" }: { row: Target; onClose: () => void; progress?: string; onSkipAll?: () => void; kind?: MessageKind }) {
  const q = useConfirmationOptions(row.id, kind);
  return (
    <Modal open onClose={onClose} size="lg" title={`${kind === "vehicle" ? "Send details to customer & guest" : "Send booking confirmation"} · ${row.bookingNo}${progress ? ` (${progress})` : ""}`}>
      {q.isPending ? <p className="p-10 text-center text-sm text-slate-500">Loading…</p>
        : q.isError || !q.data ? <><p role="alert" className="p-10 text-center text-sm font-medium text-red-600">{errorText(q.error)}</p><Footer><button type="button" className={btnOutline} onClick={onClose}>Close</button></Footer></>
        : <Form row={row} data={q.data} kind={kind} onClose={onClose} onSkipAll={onSkipAll} />}
    </Modal>
  );
}

function Form({ row, data, kind, onClose, onSkipAll }: { row: Target; data: ConfirmationOptions; kind: MessageKind; onClose: () => void; onSkipAll?: () => void }) {
  const save = useSendConfirmation(kind);
  const errors = fieldErrors(save.error);
  const [bookedBy, setBookedBy] = useState(true);
  const [guestIds, setGuestIds] = useState<number[]>(() => data.guests.map((g) => g.id));
  const [others, setOthers] = useState<Person[]>([]);
  const [done, setDone] = useState<ConfirmationResult | null>(null);
  const toggle = (id: number) => setGuestIds((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const chosen = (bookedBy ? 1 : 0) + guestIds.length + others.length;
  const chosenKnown = (bookedBy ? 1 : 0) + guestIds.length;
  const unconfirmed = data.bookingType === "2";

  if (done) {
    return (
      <>
        <div className="space-y-4 p-5">
          <p className="flex items-start gap-3 rounded-xl bg-emerald-50 p-3.5 text-sm text-emerald-900 ring-1 ring-emerald-200"><CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden /><span><b>{kind === "vehicle" ? "Vehicle and driver details sent." : "Booking confirmation sent."}</b> {done.simulated && "No SMS, WhatsApp or email service is connected yet, so nothing was actually delivered; this is a test run."}</span></p>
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

  const submit = () => save.mutate({ id: row.id, bookedBy, guestIds, others }, { onSuccess: setDone });
  return (
    <>
      <div className="max-h-[70vh] space-y-5 overflow-y-auto p-5">
        {unconfirmed && <p role="alert" className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-900 ring-1 ring-amber-200">This booking is Unconfirmed. Confirm it before sending the booking confirmation.</p>}
        <section>
          <SectionTitle count={chosenKnown}>Send to</SectionTitle>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl ring-1 ring-slate-200">
            {[{ key: "b", label: "Booked by", person: data.bookedBy, checked: bookedBy, onChange: () => setBookedBy(!bookedBy), allowed: data.channels.bookedBy },
              ...data.guests.map((g) => ({ key: `g${g.id}`, label: "Guest", person: g, checked: guestIds.includes(g.id), onChange: () => toggle(g.id), allowed: data.channels.guest }))].map((x) => (
              <li key={x.key}>
                <label className="flex cursor-pointer flex-wrap items-center gap-3 px-3.5 py-3 transition-colors hover:bg-slate-50 has-[:checked]:bg-brand/[0.03]">
                  <input type="checkbox" checked={x.checked} onChange={x.onChange} className="size-4 accent-brand" />
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand/10 text-brand"><UserRound className="size-4" aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-slate-900">{x.person.name} <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">{x.label}</span></span>
                    <span className="block truncate text-xs text-slate-500">{[x.person.phone, x.person.email].filter(Boolean).join(" · ") || "No contact details"}</span>
                  </span>
                  <Chips allowed={x.allowed} person={x.person} />
                </label>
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
        {onSkipAll && <button type="button" className={btnOutline} onClick={onSkipAll}>Skip the rest</button>}
        <button type="button" className={btnOutline} onClick={onClose}>{onSkipAll ? "Skip this one" : "Close"}</button>
        <button type="button" className={btnPrimary} disabled={save.isPending || unconfirmed || chosen === 0} onClick={submit}>{save.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}Send to {chosen} {chosen === 1 ? "person" : "people"}</button>
      </Footer>
    </>
  );
}

/** "Other people": anyone else who should get the message, each with a name and a mobile number and / or an email address. */
export function OthersEditor({ others, setOthers, errors, allowed, maxLength }: { others: Person[]; setOthers: React.Dispatch<React.SetStateAction<Person[]>>; errors: Record<string, string>; allowed: Channels; maxLength: { guestName: number; email: number } }) {
  const setOther = (i: number, key: keyof Person, v: string) => setOthers((s) => s.map((o, k) => (k === i ? { ...o, [key]: key === "phone" ? v.replace(/\D/g, "").slice(0, 12) : v } : o)));
  const add = () => setOthers((s) => [...s, { name: "", phone: "", email: "" }]);
  const full = others.length >= 10;
  return (
    <section>
      <SectionTitle count={others.length} action={others.length > 0 && (
        <button type="button" onClick={add} disabled={full} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-brand ring-1 ring-brand/30 transition-colors hover:bg-brand/10 disabled:opacity-40"><Plus className="size-3.5" aria-hidden />Add person</button>
      )}>Other people</SectionTitle>
      {others.length === 0 ? (
        <div className="flex flex-col gap-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-slate-400 ring-1 ring-slate-200"><UserRound className="size-5" aria-hidden /></span>
            <div className="min-w-0 space-y-2">
              <div>
                <p className="text-sm font-semibold text-slate-800">Send to someone else too</p>
                <p className="text-xs text-slate-500">Add a name with a mobile number and / or an email address.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2"><span className="text-xs font-medium text-slate-500">Allowed for other people:</span><ChannelLegend allowed={allowed} /></div>
            </div>
          </div>
          <button type="button" onClick={add} className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white px-4 text-sm font-semibold text-brand shadow-sm ring-1 ring-brand/30 transition-colors hover:bg-brand/5"><Plus className="size-4" aria-hidden />Add person</button>
        </div>
      ) : (
        <div className="space-y-3">
          {others.map((o, i) => (
            <div key={i} className="rounded-2xl bg-slate-50 p-3.5 ring-1 ring-slate-200">
              <div className="mb-2.5 flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-xs font-bold text-slate-500"><span className="grid size-6 place-items-center rounded-full bg-brand/10 text-[11px] text-brand">{i + 1}</span>Person {i + 1}</span>
                <span className="flex items-center gap-2"><Chips allowed={allowed} person={o} />
                  <button type="button" onClick={() => setOthers((s) => s.filter((_, k) => k !== i))} aria-label={`Remove person ${i + 1}`} className="grid size-8 place-items-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button></span>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-3">
                <FormField label="Name" required error={errors[`others.${i}.name`]}>{(a) => <input {...a} value={o.name} maxLength={maxLength.guestName} onChange={(e) => setOther(i, "name", e.target.value)} className={inputClass(errors[`others.${i}.name`])} />}</FormField>
                <FormField label="Mobile" error={errors[`others.${i}.phone`]}>{(a) => <input {...a} type="tel" inputMode="numeric" value={o.phone} onChange={(e) => setOther(i, "phone", e.target.value)} className={inputClass(errors[`others.${i}.phone`])} />}</FormField>
                <FormField label="Email" error={errors[`others.${i}.email`]}>{(a) => <input {...a} type="email" value={o.email} maxLength={maxLength.email} onChange={(e) => setOther(i, "email", e.target.value)} className={inputClass(errors[`others.${i}.email`])} />}</FormField>
              </div>
            </div>
          ))}
          {full && <p className="text-xs text-slate-500">At most 10 other people.</p>}
        </div>
      )}
    </section>
  );
}
