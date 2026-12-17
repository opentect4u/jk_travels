"use client";

import type { ReactNode } from "react";
import { FormField, inputClass } from "@/components/admin/form/controls";
import { cn } from "@/lib/utils/cn";
import { NameSuggest } from "./NameSuggest";
import type { BookingFormOptions, PersonSuggestion } from "@/lib/admin/bookings";

/** A booking person or one guest on the form. `id` = the saved master row it was picked from (null = typed, a NEW entry). */
export interface Contact {
  key: number;
  id: number | null;
  name: string;
  phone: string;
  email: string;
  /** The user's own ID for this person on this booking (employee no., ticket no. ...). Not part of the master. */
  externalId: string;
  /** The phone number that was already checked against the database (and accepted), so it is not asked again. */
  confirmedPhone: string;
  /** What the master holds for the picked person: an unchanged value is not format-checked again (old data is dirty) and does not update the master. */
  savedPhone: string;
  savedEmail: string;
  /** Edit Booking only: the guest line of the saved booking this contact came from (absent = a guest added now). */
  rowId?: number;
}

let nextKey = 0;
export const blankContact = (): Contact => ({ key: ++nextKey, id: null, name: "", phone: "", email: "", externalId: "", confirmedPhone: "", savedPhone: "", savedEmail: "" });
export const isBlank = (c: Contact) => !c.name.trim() && !c.phone.trim() && !c.email.trim() && !c.externalId.trim();

/**
 * Name picked from the suggestions -> its saved phone and email are filled in (and are what "unchanged" means to the server).
 * Name typed instead (or edited after picking) -> a NEW entry: the id and the phone / email copied from the master are dropped.
 */
export const pickContact = (row: PersonSuggestion): Partial<Contact> => ({ id: row.id, name: row.name, phone: row.phone, email: row.email, confirmedPhone: row.phone, savedPhone: row.phone, savedEmail: row.email });
export const typeName = (c: Contact, text: string): Partial<Contact> =>
  c.id === null ? { name: text } : { name: text, id: null, phone: "", email: "", confirmedPhone: "", savedPhone: "", savedEmail: "" };

/** One row of four: name (with suggestions), phone, email, ID. Used for the booking person and for every guest. */
export function ContactFields({ prefix, contact, errors, options, noun, disabled, load, onChange, onPhoneBlur, trailing, className }: {
  /** Error / input name prefix: "person" or "guests.0". */
  prefix: string;
  contact: Contact;
  errors: Record<string, string>;
  options: BookingFormOptions | undefined;
  noun: "person" | "guest";
  disabled: boolean;
  /** Extra cell after the four fields (the Delete button of a guest). */
  trailing?: ReactNode;
  className?: string;
  load: (query: string) => Promise<PersonSuggestion[]>;
  onChange: (patch: Partial<Contact>) => void;
  onPhoneBlur: () => void;
}) {
  const e = (f: string) => errors[`${prefix}.${f}`];
  const L = options?.maxLength;
  const label = noun === "person" ? "Booking person's name" : "Guest name";
  const chip = disabled ? null : contact.id !== null ? <span className="text-emerald-600">Saved</span> : contact.name.trim() ? <span className="text-amber-600">New entry</span> : null;
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-3 md:grid-cols-2", trailing ? "xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]" : "xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]", className)}>
      <FormField label={label} required error={e("name")} aside={chip}>
        {(a) => <NameSuggest {...a} name={`${prefix}.name`} value={contact.name} onText={(t) => onChange(typeName(contact, t))} onPick={(r) => onChange(pickContact(r))} load={load}
          disabled={disabled} error={e("name")} maxLength={noun === "person" ? L?.personName : L?.guestName} placeholder={disabled ? "Select the division first" : "Type or choose"} />}
      </FormField>
      <FormField label="Phone" required={noun === "person"} error={e("phone")}>
        {(a) => <input {...a} name={`${prefix}.phone`} type="tel" inputMode="numeric" value={contact.phone} disabled={disabled} maxLength={options?.phoneDigits.max ?? 12} placeholder="9830012345" autoComplete="off"
          onChange={(ev) => onChange({ phone: ev.target.value.replace(/\D/g, "").slice(0, options?.phoneDigits.max ?? 12) })} onBlur={onPhoneBlur} className={inputClass(e("phone"))} />}
      </FormField>
      <FormField label="Email" error={e("email")}>
        {(a) => <input {...a} name={`${prefix}.email`} type="email" value={contact.email} disabled={disabled} maxLength={L?.email} placeholder="Optional" autoComplete="off" onChange={(ev) => onChange({ email: ev.target.value })} className={inputClass(e("email"))} />}
      </FormField>
      <FormField label="ID" error={e("externalId")}>
        {(a) => <input {...a} name={`${prefix}.externalId`} type="text" value={contact.externalId} disabled={disabled} maxLength={L?.externalId} placeholder="Optional" autoComplete="off" onChange={(ev) => onChange({ externalId: ev.target.value })} className={inputClass(e("externalId"))} />}
      </FormField>
      {trailing && <div className="xl:pt-7">{trailing}</div>}
    </div>
  );
}
