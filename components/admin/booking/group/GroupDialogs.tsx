"use client";

import { useState } from "react";
import { FileSpreadsheet, Loader2, Plus, Search, Trash2, Truck } from "lucide-react";
import { FormField, inputClass } from "@/components/admin/form/controls";
import { Modal } from "@/components/admin/ui/Modal";
import { btnDanger, btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { fetchPeople, type BookingFormOptions } from "@/lib/admin/bookings";
import { supplierExcelUrl, useAddGroupBookings, useAllotGroupToSupplier, useCancelGroup, useGroupBookings, useRemoveGroupBookings, useSupplierBookings, useUpdateGroup, type Group, type GroupBookingRow, type GroupOptions } from "@/lib/admin/groupBookings";
import { cn } from "@/lib/utils/cn";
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
          <ContactFields className="md:col-span-2" prefix="person" contact={person} errors={errors} options={opts} noun="person" disabled={false}
            load={(q) => fetchPeople(String(group.divisionId), q)} onChange={(p) => setPerson((x) => ({ ...x, ...p }))} onPhoneBlur={() => undefined} />
          <FormField label="Group name" required error={errors.groupName}>
            {(a) => <input {...a} value={f.groupName} maxLength={limits.groupName} autoFocus onChange={(e) => setF({ ...f, groupName: e.target.value })} className={inputClass(errors.groupName)} autoComplete="off" />}
          </FormField>
          <FormField label="Remarks" error={errors.remarks} aside={<span className="text-slate-400">{f.remarks.length}/{limits.remarks}</span>}>
            {(a) => <input {...a} value={f.remarks} maxLength={limits.remarks} onChange={(e) => setF({ ...f, remarks: e.target.value })} className={inputClass(errors.remarks)} autoComplete="off" />}
          </FormField>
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

// ---- Cancel the group ----------------------------------------------------------------------------------------------------------------
/** Two ways to cancel: the group AND all its bookings, or only the group (its bookings stay and become individual bookings). */
export function CancelGroupDialog({ group, limits, onClose }: { group: Group; limits: GroupOptions["maxLength"]; onClose: () => void }) {
  const save = useCancelGroup();
  const [mode, setMode] = useState<"all" | "group">("all");
  const [reason, setReason] = useState("");
  const [done, setDone] = useState<{ mode: string; cancelled: number; skipped: number; detached: number } | null>(null);
  const errors = fieldErrors(save.error);
  const choice = (value: "all" | "group", title: string, text: string) => (
    <label className={cn("flex cursor-pointer items-start gap-3 rounded-xl p-3.5 ring-1 transition-colors", mode === value ? "bg-red-50 ring-red-300" : "bg-white ring-slate-200 hover:bg-slate-50")}>
      <input type="radio" name="cancelMode" checked={mode === value} onChange={() => setMode(value)} className="mt-1 size-4 accent-red-600" />
      <span><span className="block text-sm font-bold text-slate-900">{title}</span><span className="block text-sm text-slate-600">{text}</span></span>
    </label>
  );
  return (
    <Modal open onClose={onClose} size="md" title={`Cancel group ${group.groupName}`}>
      {done ? (
        <>
          <p role="status" className="m-5 rounded-xl bg-emerald-50 p-3.5 text-sm text-emerald-900 ring-1 ring-emerald-200">
            {done.mode === "group"
              ? <><b>The group is cancelled.</b> {done.detached} booking{done.detached === 1 ? " is" : "s are"} now individual booking{done.detached === 1 ? "" : "s"}.</>
              : <><b>The group and {done.cancelled} booking{done.cancelled === 1 ? "" : "s"} are cancelled.</b>{done.skipped > 0 && <> {done.skipped} Dispatched booking{done.skipped === 1 ? " was" : "s were"} left as {done.skipped === 1 ? "it is" : "they are"}.</>}</>}
          </p>
          <Footer><button type="button" className={btnPrimary} onClick={onClose}>Done</button></Footer>
        </>
      ) : (
        <>
          <div className="space-y-3 p-5">
            <p className="text-sm text-slate-700">The group has <b>{group.liveCount}</b> open booking{group.liveCount === 1 ? "" : "s"}. What do you want to cancel?</p>
            {choice("all", "Cancel all bookings and the group", "Every Booked and Allotted booking of the group is cancelled, then the group is cancelled. Dispatched bookings are left as they are.")}
            {choice("group", "Cancel only the group", "The group is cancelled. Its bookings are not cancelled: they stay as they are and become individual bookings.")}
            <FormField label="Reason" required={mode === "all"} error={errors.reason} aside={<span className="text-slate-400">{reason.length}/{limits.cancelReason}</span>}>
              {(a) => <textarea {...a} rows={2} value={reason} maxLength={limits.cancelReason} onChange={(e) => setReason(e.target.value)} className={cn(inputClass(errors.reason), "resize-y")} placeholder={mode === "all" ? "Why is the group cancelled?" : "Optional"} />}
            </FormField>
            <Banner text={save.isError && !errors.reason ? errorText(save.error) : null} />
          </div>
          <Footer>
            <button type="button" className={btnOutline} onClick={onClose}>Keep the group</button>
            <button type="button" disabled={save.isPending || (mode === "all" && !reason.trim())} onClick={() => save.mutate({ id: group.id, reason: reason.trim(), mode }, { onSuccess: setDone })} className={btnDanger}>
              {save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}{mode === "all" ? "Cancel group and bookings" : "Cancel group only"}
            </button>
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

/** Remove bookings from the group: they stay as individual bookings. */
export function RemoveBookingsDialog({ group, onClose }: { group: Group; onClose: () => void }) {
  const q = useGroupBookings(group.id, null);
  const remove = useRemoveGroupBookings();
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const inGroup = q.data?.bookings ?? [];
  const toggle = (id: number) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const all = inGroup.length > 0 && picked.size === inGroup.length;
  return (
    <Modal open onClose={onClose} size="xl" title={`Remove bookings from ${group.groupName}`}>
      <div className="space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-slate-700">Tick the bookings to take out of the group. They are not cancelled: they stay as individual bookings.</p>
          {inGroup.length > 0 && <button type="button" onClick={() => setPicked(all ? new Set() : new Set(inGroup.map((b) => b.id)))} className="text-sm font-semibold text-brand hover:underline">{all ? "Clear selection" : "Select all"}</button>}
        </div>
        {q.isPending ? <p className="text-sm text-slate-500">Loading…</p> : inGroup.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-500 ring-1 ring-slate-200">No booking in this group.</p> : (
          <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-xl ring-1 ring-slate-200">
            {inGroup.map((b) => <BookingLine key={b.id} b={b} action={<input type="checkbox" checked={picked.has(b.id)} onChange={() => toggle(b.id)} aria-label={`Select ${b.bookingNo} to remove`} className="size-4 accent-brand" />} />)}
          </ul>
        )}
        <Banner text={remove.isError ? errorText(remove.error) : null} />
      </div>
      <Footer>
        <button type="button" className={btnOutline} onClick={onClose}>Close</button>
        <button type="button" disabled={!picked.size || remove.isPending} onClick={() => remove.mutate({ id: group.id, ids: [...picked] }, { onSuccess: () => setPicked(new Set()) })} className={btnDanger}>
          {remove.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}Remove {picked.size || ""} from group
        </button>
      </Footer>
    </Modal>
  );
}

/** Add existing individual bookings of the group's division to the group. */
export function AssignBookingsDialog({ group, onClose }: { group: Group; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const [sent, setSent] = useState("");
  const q = useGroupBookings(group.id, sent);
  const add = useAddGroupBookings();
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const free = q.data?.candidates ?? [];
  const toggle = (id: number) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <Modal open onClose={onClose} size="xl" title={`Add existing bookings to ${group.groupName}`}>
      <div className="space-y-3 p-5">
        <p className="text-sm text-slate-700">Individual bookings of <b>{group.division}</b> that belong to no group. Tick the ones that should join this group.</p>
        <form onSubmit={(e) => { e.preventDefault(); setSent(search.trim()); }} className="flex gap-2">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by booking no. or guest name" aria-label="Search bookings to add" className={inputClass()} autoFocus />
          <button type="submit" className={cn(btnOutline, "h-11 shrink-0")}><Search className="size-4" aria-hidden />Search</button>
        </form>
        {q.isPending ? <p className="text-sm text-slate-500">Loading…</p> : free.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-500 ring-1 ring-slate-200">{sent ? "No free booking found." : "No booking of this division without a group."}</p> : (
          <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-xl ring-1 ring-slate-200">
            {free.map((b) => <BookingLine key={b.id} b={b} action={<input type="checkbox" checked={picked.has(b.id)} onChange={() => toggle(b.id)} aria-label={`Select ${b.bookingNo} to add`} className="size-4 accent-brand" />} />)}
          </ul>
        )}
        <Banner text={add.isError ? errorText(add.error) : null} />
      </div>
      <Footer>
        <button type="button" className={btnOutline} onClick={onClose}>Close</button>
        <button type="button" disabled={!picked.size || add.isPending} onClick={() => add.mutate({ id: group.id, ids: [...picked] }, { onSuccess: () => setPicked(new Set()) })} className={btnPrimary}>
          {add.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Plus className="size-4" aria-hidden />}Add {picked.size || ""} to group
        </button>
      </Footer>
    </Modal>
  );
}

// ---- Send the bookings to a supplier -------------------------------------------------------------------------------------------------
/** The group's sendable bookings in a table, with Download as Excel and Allot to supplier (pick the supplier, Assign: every booking goes to it). */
export function SupplierDialog({ group, onClose }: { group: Group; onClose: () => void }) {
  const q = useSupplierBookings(group.id);
  const allot = useAllotGroupToSupplier();
  const [step, setStep] = useState<"table" | "pick">("table");
  const [supplierId, setSupplierId] = useState(0);
  const [find, setFind] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [done, setDone] = useState<{ allotted: number; supplier: string } | null>(null);
  const rows = q.data?.bookings ?? [];
  const suppliers = (q.data?.suppliers ?? []).filter((s) => !find.trim() || `${s.name} ${s.owner ?? ""} ${s.cities ?? ""}`.toLowerCase().includes(find.trim().toLowerCase()));
  const can = useCan();

  async function download() {
    setBusy(true); setNote("");
    try {
      const res = await fetch(supplierExcelUrl(group.id), { credentials: "same-origin" });
      if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? "Could not prepare the Excel sheet.");
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "supplier_bookings.xlsx";
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) { setNote(err instanceof Error ? err.message : "Could not prepare the Excel sheet."); } finally { setBusy(false); }
  }

  return (
    <Modal open onClose={onClose} size="xl" title={`Send bookings of ${group.groupName} to a supplier`}>
      {done ? (
        <>
          <p role="status" className="m-5 rounded-xl bg-emerald-50 p-3.5 text-sm text-emerald-900 ring-1 ring-emerald-200"><b>{done.allotted} booking{done.allotted === 1 ? "" : "s"} assigned to {done.supplier}.</b> Add the vehicle and driver from the booking list when they are known.</p>
          <Footer><button type="button" className={btnPrimary} onClick={onClose}>Done</button></Footer>
        </>
      ) : step === "pick" ? (
        <>
          <div className="space-y-3 p-5">
            <p className="text-sm text-slate-700">Choose the supplier for the <b>{rows.length}</b> booking{rows.length === 1 ? "" : "s"}.</p>
            <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search supplier" aria-label="Search supplier" className={inputClass()} autoFocus />
            {suppliers.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-500 ring-1 ring-slate-200">No supplier found.</p> : (
              <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl ring-1 ring-slate-200">
                {suppliers.map((s) => (
                  <li key={s.id}>
                    <label className={cn("flex cursor-pointer items-center gap-3 px-3.5 py-2.5 text-sm", supplierId === s.id ? "bg-brand/10" : "hover:bg-slate-50")}>
                      <input type="radio" name="supplier" checked={supplierId === s.id} onChange={() => setSupplierId(s.id)} className="size-4 accent-brand" />
                      <span className="min-w-0"><span className="block truncate font-semibold text-slate-900">{s.name}</span><span className="block truncate text-xs text-slate-500">{[s.owner, s.phone, s.cities].filter(Boolean).join(" · ") || "—"}</span></span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <Banner text={allot.isError ? errorText(allot.error) : null} />
          </div>
          <Footer>
            <button type="button" className={btnOutline} onClick={() => setStep("table")}>Back</button>
            <button type="button" disabled={!supplierId || allot.isPending} onClick={() => allot.mutate({ id: group.id, supplierId }, { onSuccess: setDone })} className={btnPrimary}>
              {allot.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}Assign
            </button>
          </Footer>
        </>
      ) : (
        <>
          <div className="space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-slate-700">{q.isPending ? "Loading…" : <><b>{rows.length}</b> booking{rows.length === 1 ? "" : "s"} can be sent to a supplier.</>}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={!rows.length || busy} onClick={() => void download()} className={cn(btnOutline, "h-9")}>{busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <FileSpreadsheet className="size-4" aria-hidden />}Download as Excel</button>
                {can("upcoming-bookings", "allot") && <button type="button" disabled={!rows.length} onClick={() => setStep("pick")} className={cn(btnPrimary, "h-9")}><Truck className="size-4" aria-hidden />Allot to supplier</button>}
              </div>
            </div>
            {q.isError ? <Banner text={errorText(q.error)} /> : rows.length === 0 && !q.isPending ? <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-500 ring-1 ring-slate-200">No Booked, confirmed booking in this group.</p> : (
              <div className="max-h-80 overflow-auto rounded-xl ring-1 ring-slate-200">
                <table className="w-full min-w-[40rem] text-left text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500"><tr>{["Booking number", "Start date", "Guest name", "Type of vehicle", "City"].map((h) => <th key={h} className="px-3.5 py-2">{h}</th>)}</tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((b) => (
                      <tr key={b.id}>
                        <td className="whitespace-nowrap px-3.5 py-2 font-mono font-bold text-slate-900">{b.bookingNo}</td>
                        <td className="whitespace-nowrap px-3.5 py-2 text-slate-700">{showDate(b.startDate)}</td>
                        <td className="px-3.5 py-2 text-slate-700">{b.guests || "—"}</td>
                        <td className="px-3.5 py-2 text-slate-700">{b.vehicleType ?? "—"}</td>
                        <td className="px-3.5 py-2 text-slate-700">{b.city ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {(q.data?.others ?? 0) > 0 && <p className="text-xs text-slate-500">{q.data?.others} other open booking{q.data?.others === 1 ? "" : "s"} of the group {q.data?.others === 1 ? "is" : "are"} not listed: already allotted, dispatched or unconfirmed.</p>}
            <Banner text={note || null} />
          </div>
          <Footer><button type="button" className={btnOutline} onClick={onClose}>Close</button></Footer>
        </>
      )}
    </Modal>
  );
}
