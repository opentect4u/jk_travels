"use client";

import { useState } from "react";
import { Loader2, Plus, Trash2, TriangleAlert, UserRound } from "lucide-react";
import { FormField, SearchableMultiSelect, inputClass } from "@/components/admin/form/controls";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { fetchGuestSuggestions, useAddGuest, useBookingDetail, useCancelBooking, useCloneBooking, useDispatchBooking, useUndispatchBooking, useSlipReceived, useRemoveGuest, useSetConfirmed, useSetLabels, useSetRemarks, type UpcomingOptions, type UpcomingRow } from "@/lib/admin/upcomingBookings";
import { NameSuggest } from "@/components/admin/booking/NameSuggest";
import { cn } from "@/lib/utils/cn";
import { useCan } from "@/lib/admin/permissions";
import { dateSpan, errorText, fieldErrors, showDate } from "./shared";

interface Props { row: UpcomingRow; options: UpcomingOptions; onClose: () => void }
const Footer = ({ children }: { children: React.ReactNode }) => <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">{children}</div>;
const Banner = ({ text }: { text: string | null }) => (text ? <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{text}</p> : null);
const Title = ({ row }: { row: UpcomingRow }) => <>{row.bookingNo}</>;
const Saving = ({ busy, label }: { busy: boolean; label: string }) => <>{busy && <Loader2 className="size-4 animate-spin" aria-hidden />}{label}</>;

/** Add / remove labels of a booking: the chosen set replaces the old one. */
export function LabelsDialog({ row, options, onClose }: Props) {
  const [ids, setIds] = useState<string[]>(row.labels.map((l) => String(l.id)));
  const save = useSetLabels();
  const submit = () => save.mutate({ id: row.id, labelIds: ids.map(Number) }, { onSuccess: onClose });
  return (
    <Modal open onClose={onClose} size="md" title="Labels">
      <div className="min-h-[24rem] space-y-4 p-5">
        <p className="text-sm text-slate-600">Booking <b className="font-mono"><Title row={row} /></b>. Tick the labels this booking should carry; untick to remove.</p>
        <FormField label="Labels">{(a) => <SearchableMultiSelect {...a} name="labelIds" values={ids} onChange={setIds} options={options.labels.map((l) => ({ value: String(l.id), label: l.label, color: l.color }))} placeholder="Choose labels" searchPlaceholder="Search labels…" />}</FormField>
        <Banner text={save.isError ? errorText(save.error) : null} />
      </div>
      <Footer><button type="button" className={btnOutline} onClick={onClose}>Close</button><button type="button" className={btnPrimary} disabled={save.isPending} onClick={submit}><Saving busy={save.isPending} label="Save labels" /></button></Footer>
    </Modal>
  );
}

/** Edit the customer remarks and the JK Travels (operator) remarks. */
export function RemarksDialog({ row, options, onClose }: Props) {
  const d = useBookingDetail(row.id);
  if (d.isPending) return <Modal open onClose={onClose} size="md" title="Remarks"><p className="p-10 text-center text-sm text-slate-500">Loading…</p></Modal>;
  if (d.isError || !d.data) return <Modal open onClose={onClose} size="md" title="Remarks"><p role="alert" className="p-10 text-center text-sm font-medium text-red-600">{errorText(d.error)}</p></Modal>;
  return <RemarksForm row={row} options={options} onClose={onClose} start={{ remarks: d.data.remarks ?? "", operatorNotes: d.data.operatorNotes ?? "" }} />;
}
function RemarksForm({ row, options, onClose, start }: Props & { start: { remarks: string; operatorNotes: string } }) {
  const [v, setV] = useState(start);
  const save = useSetRemarks();
  const max = options.maxLength.remarks;
  const errors = fieldErrors(save.error);
  const submit = () => save.mutate({ id: row.id, ...v }, { onSuccess: onClose });
  const area = (key: "remarks" | "operatorNotes", label: string) => (
    <FormField label={label} error={errors[key]} aside={<span className="text-slate-400">{v[key].length}/{max}</span>}>
      {(a) => <textarea {...a} rows={4} maxLength={max} value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} className={cn(inputClass(errors[key]), "resize-y")} />}
    </FormField>
  );
  return (
    <Modal open onClose={onClose} size="md" title="Edit remarks">
      <div className="space-y-4 p-5">
        <p className="text-sm text-slate-600">Booking <b className="font-mono"><Title row={row} /></b></p>
        {area("remarks", "Customer remarks")}{area("operatorNotes", "JK Travels remarks")}
        <Banner text={save.isError && !Object.keys(errors).length ? errorText(save.error) : null} />
      </div>
      <Footer><button type="button" className={btnOutline} onClick={onClose}>Close</button><button type="button" className={btnPrimary} disabled={save.isPending} onClick={submit}><Saving busy={save.isPending} label="Save remarks" /></button></Footer>
    </Modal>
  );
}

/** Cancel a booking: a reason is required and the action cannot be undone from this screen. */
export function CancelDialog({ row, options, onClose }: Props) {
  const [reason, setReason] = useState("");
  const save = useCancelBooking();
  const max = options.maxLength.cancelReason;
  const errors = fieldErrors(save.error);
  const submit = () => save.mutate({ id: row.id, reason }, { onSuccess: onClose });
  return (
    <Modal open onClose={onClose} size="md" title="Cancel booking">
      <div className="space-y-4 p-5">
        <p className="flex items-start gap-3 rounded-xl bg-amber-50 p-3.5 text-sm text-amber-900 ring-1 ring-amber-200"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /><span>Booking <b className="font-mono">{row.bookingNo}</b> ({dateSpan(row.startDate, row.endDate)}, {row.customer}) will be cancelled and leave this list.</span></p>
        <FormField label="Reason for cancelling" required error={errors.reason} aside={<span className="text-slate-400">{reason.length}/{max}</span>}>
          {(a) => <textarea {...a} rows={3} maxLength={max} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} className={cn(inputClass(errors.reason), "resize-y")} />}
        </FormField>
        <Banner text={save.isError && !errors.reason ? errorText(save.error) : null} />
      </div>
      <Footer><button type="button" className={btnOutline} onClick={onClose}>Keep booking</button><button type="button" disabled={save.isPending || !reason.trim()} onClick={submit} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"><Saving busy={save.isPending} label="Cancel booking" /></button></Footer>
    </Modal>
  );
}

/** Dispatch an Allotted booking: the car is on its way. Shows what goes out, so a wrong vehicle or driver is caught before. */
export function DispatchDialog({ row, onClose, onNext }: { row: UpcomingRow; onClose: () => void; onNext: (steps: { details: boolean; vehicle: boolean; print: boolean }) => void }) {
  const save = useDispatchBooking();
  const can = useCan();
  const canPrint = can("upcoming-bookings", "dutyslip"), canSend = can("upcoming-bookings", "notify");
  const [print, setPrint] = useState(true);
  const [details, setDetails] = useState(true);
  const [vehicle, setVehicle] = useState(true);
  const steps = { print: canPrint && print, details: canSend && details, vehicle: canSend && vehicle };
  const line = (label: string, value: string | null) => <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3 py-1"><dt className="text-xs font-semibold text-slate-500">{label}</dt><dd className="font-medium text-slate-900">{value || "—"}</dd></div>;
  return (
    <Modal open onClose={onClose} size="md" title="Dispatch booking">
      {!row.dispatchOpen ? (
        <>
          <div className="space-y-3 p-5">
            <p role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 p-3.5 text-sm font-medium text-red-800 ring-1 ring-red-200"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /><span>Not allowed. Booking <b className="font-mono">{row.bookingNo}</b> can be dispatched only 1 hour before its garage-out time{row.dispatchAt ? <> ({showDate(row.dispatchAt.slice(0, 10))} {row.dispatchAt.slice(11)})</> : null}. You can dispatch it from <b>{row.dispatchOpensAt}</b>.</span></p>
          </div>
          <Footer><button type="button" className={btnOutline} onClick={onClose}>Close</button></Footer>
        </>
      ) : (<>
      <div className="space-y-4 p-5">
        <p className="text-sm text-slate-600">Booking <b className="font-mono">{row.bookingNo}</b> ({dateSpan(row.startDate, row.endDate)}, {row.customer}) will be marked <b>Dispatched</b>.</p>
        <dl className="rounded-xl bg-slate-50 px-4 py-2 ring-1 ring-slate-200">
          {line("Supplier", row.supplier ?? "Own vehicle")}{line("Vehicle", row.carNo)}{line("Driver", [row.driverName, row.driverPhone].filter(Boolean).join(" · "))}
        </dl>
        {canSend && <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-800"><input type="checkbox" checked={details} onChange={(e) => setDetails(e.target.checked)} className="size-4 accent-brand" />Send the guest details to the supplier &amp; driver after dispatching</label>}
        {canSend && <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-800"><input type="checkbox" checked={vehicle} onChange={(e) => setVehicle(e.target.checked)} className="size-4 accent-brand" />Send the vehicle &amp; driver details to the customer &amp; guest after dispatching</label>}
        {canPrint && <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-800"><input type="checkbox" checked={print} onChange={(e) => setPrint(e.target.checked)} className="size-4 accent-brand" />Print the duty slip after dispatching</label>}
        <Banner text={save.isError ? errorText(save.error) : null} />
      </div>
      <Footer><button type="button" className={btnOutline} onClick={onClose}>Close</button><button type="button" disabled={save.isPending} onClick={() => save.mutate({ id: row.id }, { onSuccess: steps.details || steps.vehicle || steps.print ? () => onNext(steps) : onClose })} className={btnPrimary}><Saving busy={save.isPending} label={steps.details || steps.vehicle || steps.print ? "Dispatch & continue" : "Dispatch"} /></button></Footer>
      </>)}
    </Modal>
  );
}

/** Cancel a dispatch: the booking goes back to Allotted (its vehicle and driver stay). */
export function UndispatchDialog({ row, onClose }: { row: UpcomingRow; onClose: () => void }) {
  const save = useUndispatchBooking();
  return (
    <Modal open onClose={onClose} size="md" title="Cancel dispatch">
      <div className="space-y-4 p-5">
        <p className="flex items-start gap-3 rounded-xl bg-amber-50 p-3.5 text-sm text-amber-900 ring-1 ring-amber-200"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /><span>The dispatch of booking <b className="font-mono">{row.bookingNo}</b> ({dateSpan(row.startDate, row.endDate)}, {row.customer}) will be cancelled and the booking goes back to <b>Allotted</b>. Its vehicle and driver stay on it.</span></p>
        <Banner text={save.isError ? errorText(save.error) : null} />
      </div>
      <Footer><button type="button" className={btnOutline} onClick={onClose}>Keep dispatched</button><button type="button" disabled={save.isPending} onClick={() => save.mutate({ id: row.id }, { onSuccess: onClose })} className={btnPrimary}><Saving busy={save.isPending} label="Cancel dispatch" /></button></Footer>
    </Modal>
  );
}

/** The signed duty slip is back: the booking moves on to Sales - Duties > Duty Slip Received. */
export function SlipReceivedDialog({ row, onClose }: { row: UpcomingRow; onClose: () => void }) {
  const save = useSlipReceived();
  return (
    <Modal open onClose={onClose} size="md" title="Duty slip received">
      <div className="space-y-4 p-5">
        <p className="flex items-start gap-3 rounded-xl bg-amber-50 p-3.5 text-sm text-amber-900 ring-1 ring-amber-200"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /><span>Mark the duty slip of booking <b className="font-mono">{row.bookingNo}</b> as received? The booking then leaves this list and appears in Sales &ndash; Duties &rarr; Duty Slip Received.</span></p>
        <Banner text={save.isError ? errorText(save.error) : null} />
      </div>
      <Footer><button type="button" className={btnOutline} onClick={onClose}>Not yet</button><button type="button" disabled={save.isPending} onClick={() => save.mutate({ id: row.id }, { onSuccess: onClose })} className={btnPrimary}>{save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}Duty slip received</button></Footer>
    </Modal>
  );
}

/** Unconfirm a booking (not yet allotted) or confirm it again. */
export function ConfirmDialog({ row, confirm, onClose }: { row: UpcomingRow; confirm: boolean; onClose: () => void }) {
  const save = useSetConfirmed();
  const word = confirm ? "Confirm" : "Unconfirm";
  return (
    <Modal open onClose={onClose} size="md" title={`${word} booking`}>
      <div className="space-y-4 p-5">
        <p className="flex items-start gap-3 rounded-xl bg-amber-50 p-3.5 text-sm text-amber-900 ring-1 ring-amber-200"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /><span>Booking <b className="font-mono">{row.bookingNo}</b> ({dateSpan(row.startDate, row.endDate)}, {row.customer}) will be {confirm ? "confirmed again" : "marked Unconfirmed. You can confirm it again from this menu"}.</span></p>
        <Banner text={save.isError ? errorText(save.error) : null} />
      </div>
      <Footer><button type="button" className={btnOutline} onClick={onClose}>Close</button><button type="button" disabled={save.isPending} onClick={() => save.mutate({ id: row.id, confirmed: confirm }, { onSuccess: onClose })} className={btnPrimary}><Saving busy={save.isPending} label={`${word} booking`} /></button></Footer>
    </Modal>
  );
}

/** Add or remove the guests of a booking (a booking always keeps at least one guest). */
export function GuestsDialog({ row, options, onClose }: Props) {
  const d = useBookingDetail(row.id);
  const add = useAddGuest(), remove = useRemoveGuest();
  const blank = { masterId: null as number | null, name: "", phone: "", email: "", externalId: "" };
  const [g, setG] = useState(blank);
  const errors = fieldErrors(add.error);
  const guests = d.data?.guests ?? [];
  const submit = () => add.mutate({ id: row.id, ...g }, { onSuccess: () => { setG(blank); void d.refetch(); } });
  const del = (guestId: number) => remove.mutate({ id: row.id, guestId }, { onSuccess: () => void d.refetch() });
  const field = (key: "phone" | "email" | "externalId", label: string, extra?: { type?: string; max?: number }) => (
    <FormField label={label} error={errors[key]}>{(a) => <input {...a} type={extra?.type ?? "text"} maxLength={extra?.max} value={g[key]} onChange={(e) => setG({ ...g, [key]: key === "phone" ? e.target.value.replace(/\D/g, "") : e.target.value })} className={inputClass(errors[key])} />}</FormField>
  );
  return (
    <Modal open onClose={onClose} size="lg" title="Add / remove guests">
      <div className="space-y-5 p-5">
        <p className="text-sm text-slate-600">Booking <b className="font-mono"><Title row={row} /></b>. Guests are saved at once.</p>
        {d.isPending ? <p className="text-sm text-slate-500">Loading guests…</p> : (
          <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
            {guests.map((x) => (
              <li key={x.id} className="flex items-center gap-3 px-3.5 py-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand/10 text-brand"><UserRound className="size-4" aria-hidden /></span>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-900">{x.name}</p><p className="truncate text-xs text-slate-500">{[x.phone, x.email, x.externalId && `ID ${x.externalId}`].filter(Boolean).join(" · ") || "No contact details"}</p></div>
                <button type="button" onClick={() => del(x.id)} disabled={remove.isPending || guests.length <= 1} title={guests.length <= 1 ? "A booking needs at least one guest" : `Remove ${x.name}`} aria-label={`Remove ${x.name}`} className="grid size-9 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 className="size-4" /></button>
              </li>
            ))}
          </ul>
        )}
        <Banner text={remove.isError ? errorText(remove.error) : null} />
        <fieldset className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200" disabled={guests.length >= options.maxGuests}>
          <legend className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500">Add a guest {guests.length >= options.maxGuests && `(limit of ${options.maxGuests} reached)`}</legend>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2"><FormField label="Guest name" required error={errors.name} aside={g.masterId !== null ? <span className="text-emerald-600">Saved · phone / email are updated</span> : g.name.trim() ? <span className="text-amber-600">New entry</span> : null}>
            {(a) => <NameSuggest {...a} name="guest.name" value={g.name} maxLength={options.maxLength.guestName} placeholder="Type or choose" error={errors.name} load={(q) => fetchGuestSuggestions(row.id, q)}
              onText={(t) => setG(g.masterId === null ? { ...g, name: t } : { ...g, name: t, masterId: null, phone: "", email: "" })} onPick={(r) => setG({ ...g, masterId: r.id, name: r.name, phone: r.phone, email: r.email })} />}
          </FormField>{field("phone", "Phone", { type: "tel", max: options.phoneDigits.max })}{field("email", "Email", { type: "email", max: options.maxLength.email })}{field("externalId", "ID", { max: options.maxLength.externalId })}</div>
          <div className="mt-3 flex justify-end"><button type="button" className={btnPrimary} disabled={add.isPending || !g.name.trim()} onClick={submit}>{add.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Plus className="size-4" aria-hidden />} Add guest</button></div>
        </fieldset>
      </div>
      <Footer><button type="button" className={btnOutline} onClick={onClose}>Done</button></Footer>
    </Modal>
  );
}

const addDays = (s: string, n: number) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const span = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Copy the booking's duty details to a new booking for other dates (priced from the rates of the new date, like any new booking). */
export function CloneDialog({ row, onClose }: Props) {
  const [start, setStart] = useState(addDays(row.startDate, 1));
  const [end, setEnd] = useState(addDays(row.endDate, 1));
  const clone = useCloneBooking();
  const errors = fieldErrors(clone.error);
  const made = clone.data?.bookings;
  const submit = () => clone.mutate({ id: row.id, startDate: start, endDate: end });
  return (
    <Modal open onClose={onClose} size="md" title="Clone duty details">
      <div className="space-y-4 p-5">
        <p className="text-sm text-slate-600">Copies booking <b className="font-mono">{row.bookingNo}</b> ({row.customer} · {row.division}, {row.vehicleType}, {row.duty}) with its guests, labels, addresses and remarks. The new booking gets its own number and the rate of its date.</p>
        {made ? (
          <div role="status" className="rounded-xl bg-emerald-50 p-4 ring-1 ring-emerald-200">
            <p className="text-sm font-bold text-emerald-800">{made.length > 1 ? `${made.length} bookings created` : "Booking created"}</p>
            <ul className="mt-2 space-y-1 text-sm text-emerald-900">{made.map((b) => <li key={b.id}><span className="font-mono font-bold">{b.bookingNo}</span> · {dateSpan(b.startDate, b.endDate)}</li>)}</ul>
          </div>
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
            <FormField label="Start date" required error={errors.startDate}>{(a) => <input {...a} type="date" value={start} onChange={(e) => { const was = span(start, end); setStart(e.target.value); if (e.target.value) setEnd(addDays(e.target.value, Math.max(was, 0))); }} className={inputClass(errors.startDate)} />}</FormField>
            <FormField label="End date" required error={errors.endDate}>{(a) => <input {...a} type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} className={inputClass(errors.endDate)} />}</FormField>
            <p className="text-xs text-slate-500 sm:col-span-2">Original: {dateSpan(row.startDate, row.endDate)}. A Local duty over several days becomes one booking per day.</p>
          </div>
        )}
        <Banner text={clone.isError && !errors.startDate && !errors.endDate ? errorText(clone.error) : null} />
      </div>
      <Footer>
        <button type="button" className={btnOutline} onClick={onClose}>{made ? "Close" : "Cancel"}</button>
        {!made && <button type="button" className={btnPrimary} disabled={clone.isPending || !start || !end} onClick={submit}><Saving busy={clone.isPending} label={`Create copy for ${showDate(start)}`} /></button>}
      </Footer>
    </Modal>
  );
}
