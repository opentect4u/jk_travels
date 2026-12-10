"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { FileUp, Loader2, Plus, Search, TriangleAlert, Trash2 } from "lucide-react";
import { FormField, inputClass } from "@/components/admin/form/controls";
import { Modal } from "@/components/admin/ui/Modal";
import { btnDanger, btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { fetchPeople, type BookingFormOptions } from "@/lib/admin/bookings";
import { useAddGroupBookings, useCancelGroup, useGroupBookings, useRemoveGroupBookings, useUpdateGroup, type Group, type GroupBookingRow, type GroupOptions } from "@/lib/admin/groupBookings";
import { cn } from "@/lib/utils/cn";
import { encodeId } from "@/lib/utils/idToken";
import { useCan } from "@/lib/admin/permissions";
import { ContactFields, blankContact, type Contact } from "../ContactFields";
import { errorText, fieldErrors } from "../upcoming/shared";

const Footer = ({ children }: { children: React.ReactNode }) => <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">{children}</div>;
const Banner = ({ text }: { text: string | null }) => (text ? <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{text}</p> : null);
const showDate = (s: string) => (s ? s.split("-").reverse().join("-") : "");
const span = (a: string, b: string) => (a === b ? showDate(a) : `${showDate(a)} to ${showDate(b)}`);
const STATUS: Record<string, string> = { "2": "Booked", "3": "Allotted", "4": "Dispatched", "8": "Cancelled" };

// ---- Edit group info -----------------------------------------------------------------------------------------------------------------
/** Group name, remarks and the booking person. The customer and division of a group never change. */
export function EditGroupDialog({ group, opts, limits, onClose }: { group: Group; opts: BookingFormOptions; limits: GroupOptions["maxLength"]; onClose: () => void }) {
  const save = useUpdateGroup();
  const [f, setF] = useState({ groupName: group.groupName, remarks: group.remarks });
  const [person, setPerson] = useState<Contact>(() => ({ ...blankContact(), id: group.personId || null, name: group.personName, phone: group.personPhone, email: group.personEmail, externalId: group.personExternalId, confirmedPhone: group.personPhone, savedPhone: group.personPhone, savedEmail: group.personEmail }));
  const errors = fieldErrors(save.error);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (save.isPending) return;
    save.mutate({ id: group.id, body: { groupName: f.groupName.trim(), remarks: f.remarks.trim(), person: { id: person.id, name: person.name.trim(), phone: person.phone.trim(), email: person.email.trim(), externalId: person.externalId.trim() } } }, { onSuccess: onClose });
  };
  return (
    <Modal open onClose={onClose} size="lg" title="Edit group info">
      <form onSubmit={submit} noValidate>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-3 p-5 md:grid-cols-2">
          <FormField label="Customer">{(a) => <input {...a} value={group.customer} disabled className={inputClass()} />}</FormField>
          <FormField label="Division">{(a) => <input {...a} value={group.division} disabled className={inputClass()} />}</FormField>
          <FormField label="Group name" required error={errors.groupName}>
            {(a) => <input {...a} value={f.groupName} maxLength={limits.groupName} autoFocus onChange={(e) => setF({ ...f, groupName: e.target.value })} className={inputClass(errors.groupName)} autoComplete="off" />}
          </FormField>
          <FormField label="Remarks" error={errors.remarks} className="md:col-span-2" aside={<span className="text-slate-400">{f.remarks.length}/{limits.remarks}</span>}>
            {(a) => <textarea {...a} rows={2} value={f.remarks} maxLength={limits.remarks} onChange={(e) => setF({ ...f, remarks: e.target.value })} className={cn(inputClass(errors.remarks), "resize-y")} />}
          </FormField>
          <ContactFields className="md:col-span-2" prefix="person" contact={person} errors={errors} options={opts} noun="person" disabled={false}
            load={(q) => fetchPeople(String(group.divisionId), q)} onChange={(p) => setPerson((x) => ({ ...x, ...p }))} onPhoneBlur={() => undefined} />
        </div>
        <div className="px-5 pb-4"><Banner text={save.isError && !Object.keys(errors).length ? errorText(save.error) : null} /></div>
        <Footer>
          <button type="button" className={btnOutline} onClick={onClose}>Close</button>
          <button type="submit" disabled={save.isPending} className={btnPrimary}>{save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}Save changes</button>
        </Footer>
      </form>
    </Modal>
  );
}

// ---- Cancel all bookings -------------------------------------------------------------------------------------------------------------
export function CancelGroupDialog({ group, limits, onClose }: { group: Group; limits: GroupOptions["maxLength"]; onClose: () => void }) {
  const save = useCancelGroup();
  const [reason, setReason] = useState("");
  const [done, setDone] = useState<{ cancelled: number; skipped: number } | null>(null);
  const errors = fieldErrors(save.error);
  return (
    <Modal open onClose={onClose} size="md" title="Cancel all bookings of the group">
      {done ? (
        <>
          <p role="status" className="m-5 rounded-xl bg-emerald-50 p-3.5 text-sm text-emerald-900 ring-1 ring-emerald-200"><b>{done.cancelled} booking{done.cancelled === 1 ? "" : "s"} cancelled.</b>{done.skipped > 0 && <> {done.skipped} Dispatched booking{done.skipped === 1 ? " was" : "s were"} left as {done.skipped === 1 ? "it is" : "they are"}.</>}</p>
          <Footer><button type="button" className={btnPrimary} onClick={onClose}>Done</button></Footer>
        </>
      ) : (
        <>
          <div className="space-y-4 p-5">
            <p className="flex items-start gap-3 rounded-xl bg-amber-50 p-3.5 text-sm text-amber-900 ring-1 ring-amber-200"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /><span>Every Booked or Allotted booking of <b>{group.groupName}</b> ({group.liveCount} open) will be cancelled. Dispatched bookings are not cancelled. This cannot be undone.</span></p>
            <FormField label="Reason for cancelling" required error={errors.reason} aside={<span className="text-slate-400">{reason.length}/{limits.cancelReason}</span>}>
              {(a) => <textarea {...a} rows={3} maxLength={limits.cancelReason} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} className={cn(inputClass(errors.reason), "resize-y")} />}
            </FormField>
            <Banner text={save.isError && !errors.reason ? errorText(save.error) : null} />
          </div>
          <Footer>
            <button type="button" className={btnOutline} onClick={onClose}>Keep bookings</button>
            <button type="button" disabled={save.isPending || !reason.trim()} onClick={() => save.mutate({ id: group.id, reason: reason.trim() }, { onSuccess: setDone })} className={btnDanger}>{save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}Cancel all bookings</button>
          </Footer>
        </>
      )}
    </Modal>
  );
}

// ---- Add / remove bookings -----------------------------------------------------------------------------------------------------------
const BookingLine = ({ b, action }: { b: GroupBookingRow; action: React.ReactNode }) => (
  <li className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.4fr)_auto] items-center gap-3 px-3.5 py-2.5 text-sm">
    <span className="font-mono font-bold text-slate-900">{b.bookingNo}</span>
    <span className="text-slate-700">{span(b.startDate, b.endDate)}<span className="block text-xs text-slate-500">{b.city ?? "—"} · {b.cancel !== "0" ? "Cancelled" : STATUS[b.status] ?? b.status}</span></span>
    <span className="truncate text-slate-700" title={b.guests}>{b.guests || "—"}</span>
    {action}
  </li>
);

/** The bookings now in the group (remove some) and the free bookings of its division (add some). New bookings can also come from an Excel sheet. */
export function GroupBookingsDialog({ group, onClose, onUpload }: { group: Group; onClose: () => void; onUpload: () => void }) {
  const router = useRouter();
  const can = useCan();
  const newBooking = () => void encodeId("group", group.id).then((t) => router.push(`/admin/booking/new?group=${t}`)); // the New Booking page, saving into this group
  const [search, setSearch] = useState("");
  const [sent, setSent] = useState("");
  const q = useGroupBookings(group.id, sent);
  const add = useAddGroupBookings();
  const remove = useRemoveGroupBookings();
  const [pickedAdd, setPickedAdd] = useState<Set<number>>(new Set());
  const [pickedRemove, setPickedRemove] = useState<Set<number>>(new Set());
  const inGroup = q.data?.bookings ?? [];
  const free = q.data?.candidates ?? [];
  const toggle = (set: Set<number>, put: (s: Set<number>) => void, id: number) => { const s = new Set(set); if (s.has(id)) s.delete(id); else s.add(id); put(s); };
  const message = useMemo(() => (add.isError ? errorText(add.error) : remove.isError ? errorText(remove.error) : null), [add.isError, add.error, remove.isError, remove.error]);
  const check = (checked: boolean, onChange: () => void, label: string) => <input type="checkbox" checked={checked} onChange={onChange} aria-label={label} className="size-4 accent-brand" />;

  return (
    <Modal open onClose={onClose} size="xl" title={`Bookings of ${group.groupName}`}>
      <div className="space-y-5 p-5">
        <section>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">In this group ({inGroup.length})</h3>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={onUpload} className={cn(btnOutline, "h-9")}><FileUp className="size-4" aria-hidden />Upload bookings from Excel</button>
              <button type="button" disabled={!pickedRemove.size || remove.isPending} onClick={() => remove.mutate({ id: group.id, ids: [...pickedRemove] }, { onSuccess: () => setPickedRemove(new Set()) })} className={cn(btnDanger, "h-9")}>{remove.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}Remove {pickedRemove.size || ""} from group</button>
            </div>
          </div>
          {q.isPending ? <p className="text-sm text-slate-500">Loading…</p> : inGroup.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-500 ring-1 ring-slate-200">No booking in this group yet.</p> : (
            <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl ring-1 ring-slate-200">
              {inGroup.map((b) => <BookingLine key={b.id} b={b} action={check(pickedRemove.has(b.id), () => toggle(pickedRemove, setPickedRemove, b.id), `Select ${b.bookingNo} to remove`)} />)}
            </ul>
          )}
        </section>

        <section>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Add existing bookings of {group.division}</h3>
            <div className="flex flex-wrap gap-2">
            {can("bookings", "add") && <button type="button" onClick={newBooking} className={cn(btnOutline, "h-9")}><Plus className="size-4" aria-hidden />Add new booking</button>}
            <button type="button" disabled={!pickedAdd.size || add.isPending} onClick={() => add.mutate({ id: group.id, ids: [...pickedAdd] }, { onSuccess: () => setPickedAdd(new Set()) })} className={cn(btnPrimary, "h-9")}>{add.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Plus className="size-4" aria-hidden />}Add {pickedAdd.size || ""} to group</button>
            </div>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); setSent(search.trim()); }} className="mb-2 flex gap-2">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by booking no. or guest name" aria-label="Search bookings to add" className={inputClass()} />
            <button type="submit" className={cn(btnOutline, "h-11 shrink-0")}><Search className="size-4" aria-hidden />Search</button>
          </form>
          {free.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-500 ring-1 ring-slate-200">{sent ? "No free booking found." : "No booking of this division without a group."}</p> : (
            <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl ring-1 ring-slate-200">
              {free.map((b) => <BookingLine key={b.id} b={b} action={check(pickedAdd.has(b.id), () => toggle(pickedAdd, setPickedAdd, b.id), `Select ${b.bookingNo} to add`)} />)}
            </ul>
          )}
        </section>
        <Banner text={message} />
      </div>
      <Footer><button type="button" className={btnOutline} onClick={onClose}>Close</button></Footer>
    </Modal>
  );
}
