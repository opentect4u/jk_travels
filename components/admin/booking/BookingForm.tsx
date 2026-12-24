"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, CalendarClock, CircleAlert, FileUp, Loader2, MapPin, Plus, Save, Trash2, Users, Building2, Search, Lock, Wrench, RefreshCw } from "lucide-react";
import { FormField, SearchableMultiSelect, SearchableSelect, matchHour, inputClass } from "@/components/admin/form/controls";
import { Modal } from "@/components/admin/ui/Modal";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { ApiError } from "@/lib/api/client";
import { fetchGuests, fetchPeople, fetchPrice, checkPhone, useCheckDuplicate, type DuplicateBooking, useBookingFormOptions, useCreateBooking, useGuestAddresses, useRateOptions, useUploadBookingDocument, type BookingFormOptions, type CreatedBookings, type PriceResult } from "@/lib/admin/bookings";
import { cn } from "@/lib/utils/cn";
import { ContactFields, blankContact, type Contact } from "./ContactFields";
import { DocumentPicker } from "./DocumentPicker";
import { AddressSuggest } from "./AddressSuggest";
import { BookingDone, type UploadRow } from "./BookingDone";
import { ConfirmationDialog } from "./upcoming/Confirmation";
import { useCan } from "@/lib/admin/permissions";
import { decodeId } from "@/lib/utils/idToken";
import { fetchGroup, type Group } from "@/lib/admin/groupBookings";
import { useSaveBookingEdit, type EditableBooking } from "@/lib/admin/bookingEdit";

type Errors = Record<string, string>;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

interface FormState {
  customerId: string; divisionId: string;
  startDate: string; endDate: string; reportingTimeId: string; dropTimeId: string; garageBeforeId: string;
  cityId: string; vehicleTypeId: string; dutyTypeId: string; billTo: string; bookingType: string;
  reportingAddress: string; dropAddress: string; sameAddress: boolean; flightTrainNumber: string;
  labelIds: string[]; remarks: string; operatorNotes: string;
}
const BLANK: FormState = {
  customerId: "", divisionId: "", startDate: "", endDate: "", reportingTimeId: "", dropTimeId: "", garageBeforeId: "", cityId: "", vehicleTypeId: "", dutyTypeId: "", billTo: "", bookingType: "",
  reportingAddress: "", dropAddress: "", sameAddress: false, flightTrainNumber: "", labelIds: [], remarks: "", operatorNotes: "",
};

/** Somebody already uses a phone number the user typed: ask whether to keep it. */
interface Clash { kind: "person" | "guest"; key: number; phone: string; names: string[] }

const dayCount = (a: string, b: string) => (DATE.test(a) && DATE.test(b) ? Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000) + 1 : 0);
const RATE_KEYS = ["minHr", "minKm", "basicRate", "extraHrRate", "extraKmRate"] as const;
type RateKey = (typeof RATE_KEYS)[number];
const RATE_LABEL: Record<RateKey, string> = { minHr: "Min Hr", minKm: "Min KM", basicRate: "Basic rate", extraHrRate: "Extra Hr", extraKmRate: "Extra KM" };
const ZERO_RATES: Record<RateKey, string> = { minHr: "0", minKm: "0", basicRate: "0", extraHrRate: "0", extraKmRate: "0" };
const RATE = /^\d+(\.\d{1,2})?$/;
const addDays = (s: string, n: number) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const showDate = (s: string) => s.split("-").reverse().join("-");
const ALLOWANCES = [["overTimePerHour", "Overtime per hour"], ["outstationAllowance", "Outstation allowance"], ["outstationOvernightAllowance", "Outstation overnight allowance"], ["sundayAllowance", "Sunday allowance"],
  ["earlyStartAllowance", "Early start allowance"], ["nightAllowance", "Night allowance"], ["extraDutyAllowance", "Extra duty allowance"], ["driverDailyAllowance", "Driver daily allowance"]] as const;
const asOptions = (list: { id: number; label: string }[] | undefined) => (list ?? []).map((x) => ({ value: String(x.id), label: x.label }));

/** The whole screen: fill it in, save, then see the booking number(s) while the documents upload. */
export function BookingForm({ groupToken, edit, backHref, header }: { groupToken?: string; /** Edit Booking: the saved booking; the page opens filled in, saves with PUT and keeps the customer, division and booked by fixed. */ edit?: EditableBooking; backHref?: string; /** The page title + text shown on the left of the Upcoming / Refresh buttons. */ header?: { title: string; description?: string } }) {
  const options = useBookingFormOptions();
  const opts = options.data;
  const [round, setRound] = useState(0); // "Add another booking" starts over with a fresh form
  // opened from a group ("Add new booking"): the group is fetched first, the form then starts with its customer, division and booking person
  const [group, setGroup] = useState<Group | null | "bad">(null);
  useEffect(() => {
    if (!groupToken) return;
    let live = true;
    void decodeId("group", groupToken).then((id) => (id ? fetchGroup(id) : Promise.reject(new Error("bad")))).then((g) => live && setGroup(g), () => live && setGroup("bad"));
    return () => { live = false; };
  }, [groupToken]);
  const waiting = Boolean(groupToken) && group === null;
  const head = header ? <PageHeader title={header.title} description={header.description} /> : null;
  if (group === "bad") return <>{head}<div role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-200">This group could not be opened. Go back to the groups and try again.</div></>;
  return opts && !waiting ? <BookingFormBody key={round} opts={opts} group={group} header={header} edit={edit ?? null} backHref={backHref ?? "/admin/booking/list/upcoming"} onAnother={() => setRound((r) => r + 1)} /> : (
    <>{head}{options.isError
      ? <div role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-200">Could not load the booking form. Reload the page to try again.</div>
      : <div className="space-y-5" aria-busy aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="h-48 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />)}</div>}</>
  );
}

function BookingFormBody({ opts, group, header, edit, backHref, onAnother }: { opts: BookingFormOptions; group: Group | null; header?: { title: string; description?: string }; edit: EditableBooking | null; backHref: string; onAnother: () => void }) {
  const router = useRouter();
  const create = useCreateBooking();
  const saveEdit = useSaveBookingEdit(edit?.id ?? 0);
  const upload = useUploadBookingDocument();
  const formRef = useRef<HTMLFormElement>(null);
  const byKeyboard = useRef(false);
  /** Tabbing to a field brings it to the middle of the screen, so a dropdown that opens below it always has room (a mouse click never moves the page). */
  const centreFocused = (e: React.FocusEvent) => {
    const el = e.target as HTMLElement;
    if (!byKeyboard.current || !(el instanceof HTMLElement) || (el instanceof HTMLInputElement && el.type === "hidden")) return;
    if (el instanceof HTMLInputElement && el.type === "date") {
      // a date field opens its calendar as soon as Tab reaches it; the page is moved first, without animation, so the calendar opens where the field ends up
      el.scrollIntoView({ block: "center" });
      if (el.value && el.name !== "endDate") return; // a filled start date (edit) lets Tab move on; the end date always opens, even though it follows the start date
      try { el.showPicker(); } catch { /* the browser has no picker or refused: the field still works by typing */ }
      return;
    }
    el.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  const [f, setF] = useState<FormState>(() => edit ? ({
    customerId: String(edit.customerId), divisionId: String(edit.divisionId), startDate: edit.startDate, endDate: edit.endDate, reportingTimeId: String(edit.reportingTimeId), dropTimeId: String(edit.dropTimeId), garageBeforeId: String(edit.garageBeforeId),
    cityId: String(edit.cityId), vehicleTypeId: String(edit.vehicleTypeId), dutyTypeId: String(edit.dutyTypeId), billTo: edit.billTo, bookingType: edit.bookingType,
    reportingAddress: edit.reportingAddress ?? "", dropAddress: edit.dropAddress ?? "", sameAddress: false, flightTrainNumber: edit.flightTrainNumber ?? "", labelIds: edit.labelIds.map(String), remarks: edit.remarks ?? "", operatorNotes: edit.operatorNotes ?? "",
  }) : ({ ...BLANK, ...(group ? { customerId: String(group.customerId), divisionId: String(group.divisionId) } : {}), billTo: opts.billTo[0]?.value ?? "", bookingType: opts.bookingTypes[0]?.value ?? "" })); // defaults: Company / Customer, Confirmed booking
  const [person, setPerson] = useState<Contact>(() => (edit ? { ...blankContact(), name: edit.person.name, phone: edit.person.phone, email: edit.person.email, externalId: edit.person.externalId } : group ? { ...blankContact(), id: group.personId || null, name: group.personName, phone: group.personPhone, email: group.personEmail, externalId: group.personExternalId, confirmedPhone: group.personPhone, savedPhone: group.personPhone, savedEmail: group.personEmail } : blankContact()));
  const [guests, setGuests] = useState<Contact[]>(() => (edit && edit.guestRows.length
    ? edit.guestRows.map((g) => ({ ...blankContact(), rowId: g.rowId, id: g.id || null, name: g.name, phone: g.phone, email: g.email, externalId: g.externalId, confirmedPhone: g.phone, savedPhone: g.phone, savedEmail: g.email }))
    : [blankContact()]));
  const [allow, setAllow] = useState<Record<string, string>>(() => (edit
    ? { ...Object.fromEntries(ALLOWANCES.map(([k]) => [k, String(edit[k])])), earlyStartTime: edit.earlyStartTime ?? "06:00", nightAllowanceTime: edit.nightAllowanceTime ?? "22:00" }
    : {}));
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  // Edit Booking starts with the saved rates as the "fetched" price, so they can be changed at once; changing city, vehicle type or duty type asks for Get Price again
  const [price, setPrice] = useState<{ key: string; data: PriceResult } | null>(() => (edit
    ? { key: [String(edit.divisionId), "", String(edit.cityId), String(edit.vehicleTypeId), String(edit.dutyTypeId)].join("|"), data: { found: edit.basicRate > 0, minHr: edit.minHr, minKm: edit.minKm, basicRate: edit.basicRate, extraHrRate: edit.extraHrRate, extraKmRate: edit.extraKmRate } }
    : null));
  const [rateText, setRateText] = useState<Record<RateKey, string>>(() => (edit ? { minHr: String(edit.minHr), minKm: String(edit.minKm), basicRate: String(edit.basicRate), extraHrRate: String(edit.extraHrRate), extraKmRate: String(edit.extraKmRate) } : ZERO_RATES)); // what the rate boxes show (the user may type over the fetched values)
  const [priceBusy, setPriceBusy] = useState(false);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [clash, setClash] = useState<Clash | null>(null);
  const [dup, setDup] = useState<DuplicateBooking[] | null>(null); // earlier bookings that look the same: waiting for the user's answer
  const dupConfirmed = useRef(false); // the user said "continue" to the duplicate question: the next save goes through without asking again
  const checkDuplicate = useCheckDuplicate();
  const can = useCan();
  // after saving: offer the booking confirmation for each new booking, then land on the Upcoming list (once the documents are uploaded)
  const [queue, setQueue] = useState<{ id: number; bookingNo: string }[]>([]);
  const [phase, setPhase] = useState<"stay" | "popup" | "land">("stay");
  const [done, setDone] = useState<{ result: CreatedBookings; uploads: UploadRow[]; busy: boolean } | null>(null);

  const clear = (...keys: string[]) => setErrors((e) => { const n = { ...e }; for (const k of keys) delete n[k]; return n; });
  const set = (patch: Partial<FormState>, ...clearKeys: string[]) => { setF((s) => ({ ...s, ...patch })); clear(...Object.keys(patch), ...clearKeys); };

  // ---- customer -> division -> (start date) -> city -> vehicle type -> duty type ----------------------------------------------------
  const customers = useMemo(() => {
    const seen = new Map<number, { value: string; label: string }>();
    for (const d of opts.divisions) if (!seen.has(d.customerId)) seen.set(d.customerId, { value: String(d.customerId), label: `${d.customerName}${opts.showBranch && d.branchName ? ` · ${d.branchName}` : ""}` });
    if (edit && !seen.has(edit.customerId)) seen.set(edit.customerId, { value: String(edit.customerId), label: edit.customer });
    return [...seen.values()];
  }, [opts, edit]);
  const divisionOptions = useMemo(() => {
    const list = opts.divisions.filter((d) => String(d.customerId) === f.customerId).map((d) => ({ value: String(d.id), label: d.name }));
    return edit && !list.some((d) => d.value === String(edit.divisionId)) ? [...list, { value: String(edit.divisionId), label: edit.division }] : list;
  }, [opts, f.customerId, edit]);
  // a booking's own division is always usable on its edit page, even when it is no longer in the list of divisions to book for
  const division = opts.divisions.find((d) => String(d.id) === f.divisionId) ?? (edit ? { id: edit.divisionId, name: edit.division, customerId: edit.customerId, customerName: edit.customer, branchId: 0, branchName: null } : null);
  const peopleReady = Boolean(division);
  const addresses = useGuestAddresses(f.divisionId, guests.flatMap((g) => (g.id !== null ? [g.id] : []))); // previous addresses of the picked (saved) guests

  // an old booking can start outside the window for NEW bookings: its date window includes its own saved date
  const dateMin = edit && edit.startDate < opts.startDate.min ? edit.startDate : opts.startDate.min, dateMax = edit && edit.startDate > opts.startDate.max ? edit.startDate : opts.startDate.max;
  const startOk = DATE.test(f.startDate) && f.startDate >= dateMin && f.startDate <= dateMax;
  const rates = useRateOptions(f.divisionId, startOk ? f.startDate : "");
  const tree = rates.data;
  // city, vehicle type and duty type are every active master value: they do not depend on the customer, division or date
  const cityId = opts.cities.some((c) => String(c.id) === f.cityId) ? f.cityId : "", vehicleTypeId = opts.vehicleTypes.some((v) => String(v.id) === f.vehicleTypeId) ? f.vehicleTypeId : "";
  // duty types: only those marked Applicable in the division's rate agreement for the chosen city + vehicle type (on the start date)
  const dutyOptions = useMemo(() => {
    const duties = tree?.cities.find((c) => String(c.id) === cityId)?.vehicles.find((v) => String(v.id) === vehicleTypeId)?.duties ?? [];
    const list = duties.map((d) => ({ value: String(d.id), label: d.name }));
    // the saved duty type stays on offer while the city and vehicle type are the saved ones, even when the agreement has no applicable rate for it
    const own = edit && cityId === String(edit.cityId) && vehicleTypeId === String(edit.vehicleTypeId) ? opts.dutyTypes.find((d) => d.id === edit.dutyTypeId) : undefined;
    return own && !list.some((d) => d.value === String(own.id)) ? [...list, { value: String(own.id), label: own.label }] : list;
  }, [tree, cityId, vehicleTypeId, edit, opts.dutyTypes]);
  // everything the rate lookup needs is chosen and loaded, yet the agreement has no applicable duty type for this vehicle group + city
  const noDuty = Boolean(f.divisionId && startOk && cityId && vehicleTypeId && tree && !rates.isFetching && dutyOptions.length === 0);
  const dutyTypeId = dutyOptions.some((d) => d.value === f.dutyTypeId) ? f.dutyTypeId : "";
  const dutyNode = opts.dutyTypes.find((d) => String(d.id) === dutyTypeId); // the master record: its Min Hr / Min KM are the ones used
  const dropTimeId = f.dropTimeId || (opts.defaultDropTimeId ? String(opts.defaultDropTimeId) : "");
  const maxEnd = DATE.test(f.startDate) ? addDays(f.startDate, opts.maxDays - 1) : ""; // the end date is at most start date + 60 days
  const dispatchCityId = cityId; // the dispatch centre is the booking city (there is no separate field any more)
  const dropAddress = f.sameAddress ? f.reportingAddress : f.dropAddress;

  const priceKey = [f.divisionId, edit ? "" : f.startDate, cityId, vehicleTypeId, dutyTypeId].join("|"); // editing: moving the dates keeps the booking's rates
  const priceShown = price && price.key === priceKey ? price.data : null;
  const isMin = (k: RateKey) => k === "minHr" || k === "minKm";
  const rateEditable = (k: RateKey) => Boolean(priceShown) && !isMin(k); // Min Hr / Min KM are always read-only: they come from the duty type master
  const rateValue = (k: RateKey) => (isMin(k) ? String(dutyNode?.[k as "minHr" | "minKm"] ?? 0) : rateText[k]);
  const canPrice = Boolean(f.divisionId && startOk && cityId && vehicleTypeId && dutyTypeId);
  const span = dayCount(f.startDate, f.endDate);
  const splitting = !edit && Boolean(dutyNode && opts.onePerDayCategoryIds.includes(dutyNode.categoryId) && span > 1);

  function changeDivision(divisionId: string) {
    set({ divisionId }, "customerId", "price");
    setPerson(blankContact()); setGuests([blankContact()]); // saved people belong to one division
  }
  function changeCustomer(customerId: string) {
    const only = opts.divisions.filter((d) => String(d.customerId) === customerId);
    if (only.length === 1) { set({ customerId }); changeDivision(String(only[0].id)); return; }
    set({ customerId, divisionId: "" }, "divisionId");
    setPerson(blankContact()); setGuests([blankContact()]);
  }
  function changeStart(startDate: string) {
    const tooLate = DATE.test(startDate) && DATE.test(f.endDate) && f.endDate > addDays(startDate, opts.maxDays - 1);
    set({ startDate, ...(!f.endDate || f.endDate < startDate || tooLate ? { endDate: startDate } : {}) }, "endDate", "price");
  }

  async function getPrice() {
    if (!canPrice || priceBusy) return;
    setPriceBusy(true); setPriceError(null); clear("price");
    try {
      const data = await fetchPrice({ divisionId: f.divisionId, date: f.startDate, cityId, vehicleTypeId, dutyTypeId });
      setPrice({ key: priceKey, data });
      // Get Price always replaces whatever was typed with the fetched values (all 0 when there is no rate)
      setRateText({ minHr: String(data.minHr), minKm: String(data.minKm), basicRate: String(data.basicRate), extraHrRate: String(data.extraHrRate), extraKmRate: String(data.extraKmRate) });
    } catch (err) {
      setPrice(null);
      setPriceError(err instanceof Error ? err.message : "Could not fetch the price.");
    } finally { setPriceBusy(false); }
  }

  // ---- booking person / guests: phone numbers are checked against the database --------------------------------------------------------
  /** Adds an empty guest and puts the cursor in its name box. */
  function addGuest() {
    const index = guests.length;
    setGuests((g) => [...g, blankContact()]); clear("guests");
    setTimeout(() => formRef.current?.querySelector<HTMLElement>(`[name="guests.${index}.name"]`)?.focus(), 0); // after the new row is on the screen
  }
  const patchGuest = (key: number, patch: Partial<Contact>) => setGuests((g) => g.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const patchContact = (kind: "person" | "guest", key: number, patch: Partial<Contact>) => {
    if (kind === "person") setPerson((p) => ({ ...p, ...patch })); else patchGuest(key, patch);
    clear(...(kind === "person" ? ["person"] : [`guests.${guests.findIndex((g) => g.key === key)}`]).flatMap((p) => ["name", "phone", "email", "externalId"].map((x) => `${p}.${x}`)));
  };

  /** true = fine to go on; false = a clash is waiting for the user's answer. The server stays the authority. */
  async function phoneIsFine(kind: "person" | "guest", c: Contact): Promise<boolean> {
    const phone = c.phone.trim();
    if (!phone || phone === c.confirmedPhone || phone.length < opts.phoneDigits.min || !division) return true;
    const names: string[] = [];
    if (kind === "guest") for (const g of guests) if (g.key !== c.key && g.phone.trim() === phone) names.push(g.name.trim() || "another guest of this booking");
    try {
      const r = await checkPhone(kind, String(division.id), phone, c.id ?? 0);
      names.push(...r.matches.map((m) => m.name));
    } catch { return true; }
    if (names.length) { setClash({ kind, key: c.key, phone, names: [...new Set(names)] }); return false; }
    markConfirmed(kind, c.key, phone);
    return true;
  }
  const markConfirmed = (kind: "person" | "guest", key: number, phone: string) => {
    if (kind === "person") setPerson((p) => (p.phone.trim() === phone ? { ...p, confirmedPhone: phone } : p));
    else setGuests((g) => g.map((x) => (x.key === key && x.phone.trim() === phone ? { ...x, confirmedPhone: phone } : x)));
  };
  function answerClash(keep: boolean) {
    const c = clash; if (!c) return;
    setClash(null);
    if (keep) { markConfirmed(c.kind, c.key, c.phone); return; }
    const empty = (x: Contact) => (x.key === c.key && x.phone.trim() === c.phone ? { ...x, phone: "", confirmedPhone: "" } : x);
    if (c.kind === "person") setPerson(empty); else setGuests((g) => g.map(empty));
    const input = `${c.kind === "person" ? "person" : `guests.${guests.findIndex((g) => g.key === c.key)}`}.phone`;
    setTimeout(() => formRef.current?.querySelector<HTMLElement>(`[name="${input}"]`)?.focus(), 0);
  }

  // ---- validation (the server checks again) ---------------------------------------------------------------------------------------------
  function validate(): Errors {
    const e: Errors = {};
    const phoneRe = new RegExp(`^\\d{${opts.phoneDigits.min},${opts.phoneDigits.max}}$`);
    const contact = (c: Contact, key: string, phoneRequired: boolean) => {
      if (!c.name.trim()) e[`${key}.name`] = "Enter the name.";
      if (!c.phone.trim()) { if (phoneRequired) e[`${key}.phone`] = "Enter the phone number."; }
      else if (!(c.id !== null && c.phone.trim() === c.savedPhone) && !phoneRe.test(c.phone.trim())) e[`${key}.phone`] = `Enter ${opts.phoneDigits.min}-${opts.phoneDigits.max} digits (numbers only).`;
      if (c.email.trim() && !(c.id !== null && c.email.trim() === c.savedEmail) && !EMAIL.test(c.email.trim())) e[`${key}.email`] = "Enter a valid email address.";
    };
    if (!edit) {
      if (!f.customerId) e.customerId = "Select the customer.";
      if (!f.divisionId) e.divisionId = "Select the division.";
      contact(person, "person", true);
    }
    guests.forEach((g, i) => contact(g, `guests.${i}`, false));
    if (!startOk) e.startDate = DATE.test(f.startDate) ? `The start date must be between ${showDate(dateMin)} and ${showDate(dateMax)}.` : "Choose the start date.";
    if (!DATE.test(f.endDate)) e.endDate = "Choose the end date.";
    else if (DATE.test(f.startDate) && f.endDate < f.startDate) e.endDate = "The end date cannot be before the start date.";
    else if (span > opts.maxDays) e.endDate = `The end date can be at most ${opts.maxDays - 1} days after the start date.`;
    if (!f.reportingTimeId) e.reportingTimeId = "Select the reporting time.";
    if (!dropTimeId) e.dropTimeId = "Select the estimated drop time.";
    if (!f.garageBeforeId) e.garageBeforeId = "Select when to start from the garage.";
    if (!cityId) e.cityId = "Select the city.";
    if (!vehicleTypeId) e.vehicleTypeId = "Select the vehicle type.";
    if (!dutyTypeId) e.dutyTypeId = "Select the duty type.";
    if (!f.billTo) e.billTo = "Select who to bill.";
    if (!f.bookingType) e.bookingType = "Select the booking type.";
    if (!e.cityId && !e.vehicleTypeId && !e.dutyTypeId && !e.startDate && !priceShown) e.price = "Click Get Price to fetch the rates for this choice.";
    else if (priceShown) {
      const bad = RATE_KEYS.find((k) => !isMin(k) && !RATE.test(rateText[k].trim()) || Number(rateText[k]) > opts.rateInput.max);
      if (bad) e.price = `Enter ${RATE_LABEL[bad]} as a number from 0 to ${opts.rateInput.max} (at most ${opts.rateInput.decimals} decimals).`;
    }
    return e;
  }
  const focusFirst = (e: Errors) => {
    const first = Object.keys(e)[0];
    if (!first) return;
    formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    if (first === "price") document.getElementById("price-card")?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  // ---- save, then upload the documents -----------------------------------------------------------------------------------------------------
  async function runUploads(result: CreatedBookings, rows: UploadRow[]) {
    const ids = result.bookings.map((b) => b.id);
    setDone({ result, uploads: rows, busy: true });
    for (const row of rows) {
      if (row.status === "done") continue;
      const file = files.find((x) => x.name === row.name && x.size === row.size);
      let next: Partial<UploadRow>;
      if (!file) next = { status: "failed", message: "The file is no longer available." };
      else {
        try { await upload(ids[0], file, ids.slice(1)); next = { status: "done", message: undefined }; }
        catch (err) { next = { status: "failed", message: err instanceof ApiError ? (err.fields.document ?? err.message) : "Upload failed." }; }
      }
      setDone((d) => (d ? { ...d, uploads: d.uploads.map((u) => (u.name === row.name && u.size === row.size ? { ...u, ...next } : u)) } : d));
    }
    setDone((d) => (d ? { ...d, busy: false } : d));
  }

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (create.isPending || saveEdit.isPending) return;
    setFormError(null);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return focusFirst(e);
    if (!edit && !(await phoneIsFine("person", person))) return;
    for (const g of guests) if (!(await phoneIsFine("guest", g))) return;
    // the same customer, division, guest (name + phone), dates and city as an earlier booking: ask before saving it again
    const confirmed = dupConfirmed.current; dupConfirmed.current = false;
    if (!confirmed && !edit) {
      try {
        const same = await checkDuplicate({ divisionId: f.divisionId, startDate: f.startDate, endDate: f.endDate, cityId, dutyTypeId, guests: guests.map((g) => ({ name: g.name.trim(), phone: g.phone.trim() })) });
        if (same.length) { setDup(same); return; }
      } catch { /* the check is only a help: a failed one does not stop the save */ }
    }
    const contactBody = (c: Contact) => ({ id: c.id, name: c.name.trim(), phone: c.phone.trim(), email: c.email.trim(), externalId: c.externalId.trim() });
    if (edit) {
      try {
        await saveEdit.mutateAsync({
          startDate: f.startDate, endDate: f.endDate, reportingTimeId: f.reportingTimeId, dropTimeId, garageBeforeId: f.garageBeforeId, cityId, vehicleTypeId, dutyTypeId, billTo: f.billTo, bookingType: f.bookingType,
          reportingAddress: f.reportingAddress.trim(), dropAddress: dropAddress.trim(), flightTrainNumber: f.flightTrainNumber.trim(), remarks: f.remarks.trim(), operatorNotes: f.operatorNotes.trim(), labelIds: f.labelIds,
          guests: guests.map((g) => ({ ...contactBody(g), rowId: g.rowId ?? 0 })), rates: Object.fromEntries(RATE_KEYS.map((k) => [k, Number(rateValue(k))])), allowances: allow,
        });
        router.push(`${backHref}?saved=updated`);
      } catch (err) {
        if (err instanceof ApiError && Object.keys(err.fields).length) {
          const fields: Errors = {};
          for (const [k, v] of Object.entries(err.fields)) { if (k.startsWith("rates.")) fields.price = v as string; else fields[k] = v as string; }
          setErrors(fields); focusFirst(fields); setFormError("Please correct the highlighted fields.");
        } else setFormError(err instanceof Error ? err.message : "Could not save the booking. Please try again.");
      }
      return;
    }
    try {
      const result = await create.mutateAsync({
        ...(group ? { groupId: group.id } : {}), divisionId: f.divisionId, customerId: f.customerId, person: contactBody(person), guests: guests.map(contactBody),
        startDate: f.startDate, endDate: f.endDate, reportingTimeId: f.reportingTimeId, dropTimeId, garageBeforeId: f.garageBeforeId,
        cityId, vehicleTypeId, dutyTypeId, reportingAddress: f.reportingAddress.trim(), dropAddress: dropAddress.trim(),
        flightTrainNumber: f.flightTrainNumber.trim(), dispatchCityId, rates: Object.fromEntries(RATE_KEYS.map((k) => [k, Number(rateValue(k))])), billTo: f.billTo, bookingType: f.bookingType, labelIds: f.labelIds, remarks: f.remarks.trim(), operatorNotes: f.operatorNotes.trim(),
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
      // a confirmed booking gets the confirmation popup first (when the user may send it); after it is sent or skipped, or when there is nothing to send, the Upcoming list opens
      const send = f.bookingType === "1" && can("upcoming-bookings", "notify");
      setQueue(send ? result.bookings.map((b) => ({ id: b.id, bookingNo: b.bookingNo })) : []);
      setPhase(send ? "popup" : "land");
      await runUploads(result, files.map((x) => ({ name: x.name, size: x.size, status: "waiting" as const })));
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(err.fields); focusFirst(err.fields); setFormError("Please correct the highlighted fields."); }
      else setFormError(err instanceof Error ? err.message : "Could not save the booking. Please try again.");
    }
  }

  /** Yes: save as it is. No: start over with an empty form. */
  function answerDuplicate(keep: boolean) {
    setDup(null);
    if (keep) { dupConfirmed.current = true; formRef.current?.requestSubmit(); } else onAnother();
  }

  const busy = create.isPending || saveEdit.isPending;
  const nextPerson = () => { setQueue(queue.slice(1)); if (queue.length <= 1) setPhase("land"); };
  const skipAll = () => { setQueue([]); setPhase("land"); };
  const uploadsFailed = Boolean(done?.uploads.some((u) => u.status === "failed"));
  // the popup(s) are finished: go to the Upcoming list as soon as the documents are uploaded (a failed upload keeps this page so it can be retried)
  useEffect(() => {
    if (done && phase === "land" && !done.busy && !uploadsFailed) router.replace("/admin/booking/list/upcoming");
  }, [done, phase, uploadsFailed, router]);

  if (done) {
    return (
      <>
      {header && <PageHeader title={header.title} description={header.description} />}
      {phase === "popup" && queue[0] && <ConfirmationDialog key={queue[0].id} row={queue[0]} onClose={nextPerson} progress={done.result.bookings.length > 1 ? `${done.result.bookings.length - queue.length + 1} of ${done.result.bookings.length}` : undefined} onSkipAll={done.result.bookings.length > 1 ? skipAll : undefined} />}
      <BookingDone result={done.result} uploads={done.uploads} busy={done.busy} onAnother={onAnother} onHome={() => router.push(group ? "/admin/booking/group" : "/admin/dashboard")}
        onRetry={() => runUploads(done.result, done.uploads.map((u) => (u.status === "failed" ? { ...u, status: "waiting" as const } : u)))} />
      </>
    );
  }

  const ctl = (name: string) => ({ name, error: errors[name] });
  const rateBox = (k: RateKey, money: boolean) => (
    <div className={cn("rounded-xl px-3 py-1.5 ring-1", isMin(k) ? (dutyNode ? "bg-brand/5 ring-brand/20" : "bg-slate-50 ring-slate-200") : priceShown ? "bg-white ring-brand/30" : "bg-slate-50 ring-slate-200")}>
      <label htmlFor={`rate-${k}`} className="block text-[11px] font-medium text-slate-500">{RATE_LABEL[k]}</label>
      <div className="flex items-center gap-1">
        {money && <span className="text-sm font-bold text-slate-400">₹</span>}
        <input id={`rate-${k}`} name={`rate-${k}`} inputMode="decimal" autoComplete="off" disabled={!isMin(k) && !priceShown} readOnly={isMin(k) || !rateEditable(k)}
          value={isMin(k) ? (dutyNode ? rateValue(k) : "") : priceShown ? rateText[k] : ""} placeholder="—" onChange={(e) => { setRateText((r) => ({ ...r, [k]: e.target.value })); clear("price"); }}
          className="w-full min-w-0 bg-transparent text-sm font-bold tabular-nums text-slate-900 outline-none placeholder:text-slate-300 read-only:text-slate-700 disabled:cursor-not-allowed" />
      </div>
    </div>
  );

  return (
    <form ref={formRef} onSubmit={onSubmit} onKeyDownCapture={(e) => { if (e.key === "Tab") byKeyboard.current = true; }} onMouseDownCapture={() => { byKeyboard.current = false; }} onFocus={centreFocused} noValidate className="space-y-3 pb-20">
      {header && (
        <PageHeader title={header.title} description={group ? `Group: ${group.groupName} · ${group.customer} · ${group.division}` : header.description} actions={!edit && (
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={() => router.push("/admin/booking/list/upcoming")} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60"><CalendarClock className="size-4" aria-hidden /> Upcoming</button>
            <button type="button" onClick={onAnother} disabled={busy} title="Clear the form and start again" className="inline-flex h-9 items-center gap-2 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-red-700 disabled:opacity-60"><RefreshCw className="size-4" aria-hidden /> Refresh</button>
          </div>
        )} />
      )}
      {formError && <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}</div>}

      {/* One column, top to bottom, in the order the data is entered: Tab always moves to the next field. */}
      {group && <p role="status" className="flex items-start gap-2.5 rounded-xl bg-indigo-50 px-4 py-3 text-sm text-indigo-900 ring-1 ring-indigo-200"><Users className="mt-0.5 size-4 shrink-0" aria-hidden /><span>This booking will be added to the group <b>{group.groupName}</b>. The customer, division and booked-by details are the group&rsquo;s and cannot be changed here.</span></p>}
      {edit && <p role="status" className="flex items-start gap-2.5 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700 ring-1 ring-slate-200"><Lock className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden /><span>Editing booking <b>{edit.bookingNo}</b>. The customer, division and booking person are fixed and cannot be changed here.</span></p>}
      <Card icon={edit ? <Lock className="size-4" /> : <Building2 className="size-4" />} title={group ? "Customer, division and booking person (from the group)" : "Customer and booking person"}>
        <FormField label="Customer" required error={errors.customerId} className="md:col-span-1 xl:col-span-6">
          {(a) => <SearchableSelect {...a} {...ctl("customerId")} autoFocus={!edit} value={f.customerId} onChange={changeCustomer} options={customers} disabled={Boolean(group) || Boolean(edit)} placeholder="Select customer" searchPlaceholder="Search customer…" />}
        </FormField>
        <FormField label="Division" required error={errors.divisionId} className="md:col-span-1 xl:col-span-6">
          {(a) => <SearchableSelect {...a} {...ctl("divisionId")} value={f.divisionId} onChange={changeDivision} options={divisionOptions} disabled={!f.customerId || Boolean(group) || Boolean(edit)} placeholder={f.customerId ? "Select division" : "Select the customer first"} searchPlaceholder="Search division…" />}
        </FormField>
        <ContactFields className="md:col-span-2 xl:col-span-12" prefix="person" contact={person} errors={errors} options={opts} noun="person" disabled={!peopleReady || Boolean(edit) || Boolean(group)}
          load={(q) => fetchPeople(f.divisionId, q)} onChange={(p) => patchContact("person", person.key, p)} onPhoneBlur={() => void phoneIsFine("person", person)} />
      </Card>

      <Card icon={<Users className="size-4" />} title="Guest details" body="space-y-3">
        {errors.guests && <p role="alert" className="text-sm font-medium text-red-600">{errors.guests}</p>}
        {guests.map((g, i) => (
          <ContactFields key={g.key} prefix={`guests.${i}`} contact={g} errors={errors} options={opts} noun="guest" disabled={!peopleReady}
            load={(q) => fetchGuests(f.divisionId, q)} onChange={(p) => patchContact("guest", g.key, p)} onPhoneBlur={() => void phoneIsFine("guest", g)}
            trailing={<button type="button" tabIndex={-1} onClick={() => { setGuests((x) => x.filter((y) => y.key !== g.key)); clear("guests"); }} disabled={guests.length === 1}
              className="inline-flex size-10 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-30" aria-label={`Delete guest ${i + 1}`} title="Delete this guest"><Trash2 className="size-4" /></button>} />
        ))}
        <button type="button" onClick={addGuest} disabled={!peopleReady || guests.length >= opts.maxGuests}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-brand ring-1 ring-brand/30 hover:bg-brand/10 disabled:opacity-50"><Plus className="size-4" /> Add guest</button>
      </Card>

      <Card icon={<CalendarClock className="size-4" />} title="Trip and rates">
        {/* the five date / time fields share one line on wide screens */}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-3 md:col-span-2 md:grid-cols-2 xl:col-span-12 xl:grid-cols-5">
          <FormField label="Start date" required error={errors.startDate}>
            {(a) => <input {...a} name="startDate" type="date" value={f.startDate} min={dateMin} max={dateMax} onChange={(e) => changeStart(e.target.value)} className={inputClass(errors.startDate)} />}
          </FormField>
          <FormField label="End date" required error={errors.endDate} aside={splitting ? <span className="text-amber-600">{span} bookings, one per day</span> : null}>
            {(a) => <input {...a} name="endDate" type="date" value={f.endDate} min={f.startDate || dateMin} max={maxEnd || undefined} onChange={(e) => set({ endDate: e.target.value })} className={inputClass(errors.endDate)} />}
          </FormField>
          <FormField label="Reporting time" required error={errors.reportingTimeId}>
            {(a) => <SearchableSelect {...a} {...ctl("reportingTimeId")} value={f.reportingTimeId} onChange={(v) => set({ reportingTimeId: v })} options={asOptions(opts.reportingTimes)} placeholder="Select time" matches={matchHour} searchPlaceholder="Search hour (e.g. 14)…" />}
          </FormField>
          <FormField label="Estimated drop time" error={errors.dropTimeId}>
            {(a) => <SearchableSelect {...a} {...ctl("dropTimeId")} value={dropTimeId} onChange={(v) => set({ dropTimeId: v })} options={asOptions(opts.dropTimes)} placeholder="Select time" matches={matchHour} searchPlaceholder="Search hour (e.g. 14)…" />}
          </FormField>
          <FormField label="Start from garage before" required error={errors.garageBeforeId}>
            {(a) => <SearchableSelect {...a} {...ctl("garageBeforeId")} value={f.garageBeforeId} onChange={(v) => set({ garageBeforeId: v })} options={asOptions(opts.garageTimes)} placeholder="Select" searchPlaceholder="Search…" />}
          </FormField>
        </div>
        <RateNote className="md:col-span-2 xl:col-span-12 -mt-1" divisionChosen={Boolean(f.divisionId)} startOk={startOk} loading={rates.isFetching} failed={rates.isError} agreement={tree?.agreement ?? null} loaded={Boolean(tree)} />

        <div className="grid grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-3 md:col-span-2 md:grid-cols-2 xl:col-span-12 xl:grid-cols-5">
          <FormField label="City" required error={errors.cityId}>
            {(a) => <SearchableSelect {...a} {...ctl("cityId")} value={cityId} onChange={(v) => set({ cityId: v }, "price")} options={asOptions(opts.cities)} placeholder="Select city" searchPlaceholder="Search city…" />}
          </FormField>
          <FormField label="Vehicle type" required error={errors.vehicleTypeId}>
            {(a) => <SearchableSelect {...a} {...ctl("vehicleTypeId")} value={vehicleTypeId} onChange={(v) => set({ vehicleTypeId: v }, "price")} options={asOptions(opts.vehicleTypes)} placeholder="Select vehicle type" searchPlaceholder="Search vehicle type…" />}
          </FormField>
          <FormField label="Duty type" required error={errors.dutyTypeId} aside={noDuty ? <span role="alert" className="text-amber-600">No applicable data found for the selected vehicle group and city</span> : null}>
            {(a) => <SearchableSelect {...a} {...ctl("dutyTypeId")} value={dutyTypeId} onChange={(v) => set({ dutyTypeId: v }, "price")} options={dutyOptions} disabled={dutyOptions.length === 0}
              placeholder={!cityId || !vehicleTypeId || !startOk || !f.divisionId ? "Choose division, date, city and vehicle first" : rates.isFetching ? "Loading…" : "No applicable duty type for this choice"} searchPlaceholder="Search duty type…" />}
          </FormField>
          <FormField label="Bill to" required error={errors.billTo}>
            {(a) => <SearchableSelect {...a} {...ctl("billTo")} value={f.billTo} onChange={(v) => set({ billTo: v })} options={opts.billTo} placeholder="Select who to bill" searchPlaceholder="Search…" />}
          </FormField>
          <FormField label="Booking type" required error={errors.bookingType}>
            {(a) => <SearchableSelect {...a} {...ctl("bookingType")} value={f.bookingType} onChange={(v) => set({ bookingType: v })} options={opts.bookingTypes} placeholder="Select booking type" searchPlaceholder="Search…" />}
          </FormField>
        </div>

        <div id="price-card" className="md:col-span-2 xl:col-span-12">
          <div className="flex flex-wrap items-stretch gap-3 rounded-xl bg-slate-50/70 p-3 ring-1 ring-slate-200">
            <button type="button" name="price" onClick={getPrice} disabled={!canPrice || priceBusy}
              className="inline-flex h-auto min-h-10 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50">
              {priceBusy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Get Price
            </button>
            <dl className="grid min-w-0 flex-1 grid-cols-2 gap-2 sm:grid-cols-5">
              {rateBox("minHr", false)}{rateBox("minKm", false)}{rateBox("basicRate", true)}{rateBox("extraHrRate", true)}{rateBox("extraKmRate", true)}
            </dl>
          </div>
          {errors.price && <p role="alert" className="mt-1.5 text-sm font-medium text-red-600">{errors.price}</p>}
          {priceError && <p role="alert" className="mt-1.5 flex items-start gap-2 text-sm font-medium text-amber-700"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> {priceError}</p>}
          {price && !priceShown && <p className="mt-1.5 text-xs text-amber-700">The choices changed since the last price. Click Get Price again.</p>}
          {priceShown && !priceShown.found && <p className="mt-1.5 flex items-start gap-2 text-xs font-medium text-amber-700"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> No rate is set for this choice on the start date. All values are 0: type the rates for this booking.</p>}
          {priceShown?.found && <p className="mt-1.5 text-xs text-slate-500">Basic rate, Extra Hr and Extra KM can be changed for this booking only (the rate agreement is not changed). Get Price again to bring back the agreement rates.</p>}
          {!price && !errors.price && !priceError && !canPrice && <p className="mt-1.5 text-xs text-slate-500">Choose the division, start date, city, vehicle type and duty type, then click Get Price.</p>}
        </div>
      </Card>

      {edit && (
        <Card icon={<Wrench className="size-4" />} title="Allowances">
          {ALLOWANCES.map(([k, label]) => (
            <FormField key={k} label={label} error={errors[`allowances.${k}`]} className="xl:col-span-3">
              {(a) => <input {...a} name={`allowances.${k}`} inputMode="numeric" autoComplete="off" value={allow[k]} onChange={(ev) => { setAllow((r) => ({ ...r, [k]: ev.target.value })); clear(`allowances.${k}`); }} className={cn(inputClass(errors[`allowances.${k}`]), "tabular-nums")} />}
            </FormField>
          ))}
          <FormField label="Early start time" error={errors["allowances.earlyStartTime"]} className="xl:col-span-3">
            {(a) => <input {...a} name="allowances.earlyStartTime" type="time" value={allow.earlyStartTime} onChange={(ev) => setAllow((r) => ({ ...r, earlyStartTime: ev.target.value }))} className={inputClass(errors["allowances.earlyStartTime"])} />}
          </FormField>
          <FormField label="Night allowance from" error={errors["allowances.nightAllowanceTime"]} className="xl:col-span-3">
            {(a) => <input {...a} name="allowances.nightAllowanceTime" type="time" value={allow.nightAllowanceTime} onChange={(ev) => setAllow((r) => ({ ...r, nightAllowanceTime: ev.target.value }))} className={inputClass(errors["allowances.nightAllowanceTime"])} />}
          </FormField>
        </Card>
      )}

      <Card icon={<MapPin className="size-4" />} title="Addresses and notes">
        <FormField label="Reporting address" error={errors.reportingAddress} className="xl:col-span-6">
          {(a) => <AddressSuggest {...a} name="reportingAddress" value={f.reportingAddress} suggestions={addresses.data?.reporting ?? []} maxLength={opts.maxLength.address} onChange={(t) => set({ reportingAddress: t })} error={errors.reportingAddress} />}
        </FormField>
        <FormField label="Drop address" error={errors.dropAddress} className="xl:col-span-6"
          aside={<label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-600"><input type="checkbox" name="sameAddress" checked={f.sameAddress} onChange={(e) => set(e.target.checked ? { sameAddress: true } : { sameAddress: false, dropAddress: f.reportingAddress })} className="size-3.5 rounded border-slate-300 accent-brand" /> Same as reporting address</label>}>
          {(a) => <AddressSuggest {...a} name="dropAddress" value={dropAddress} readOnly={f.sameAddress} suggestions={addresses.data?.drop ?? []} maxLength={opts.maxLength.address} onChange={(t) => set({ dropAddress: t })} error={errors.dropAddress} />}
        </FormField>
        <FormField label="Flight / train number" error={errors.flightTrainNumber} className="xl:col-span-6">
          {(a) => <input {...a} name="flightTrainNumber" value={f.flightTrainNumber} maxLength={opts.maxLength.flightTrain} onChange={(e) => set({ flightTrainNumber: e.target.value })} autoComplete="off" placeholder="Optional" className={inputClass(errors.flightTrainNumber)} />}
        </FormField>
        <FormField label="Labels" error={errors.labelIds} className="xl:col-span-6">
          {(a) => <SearchableMultiSelect {...a} name="labelIds" values={f.labelIds} onChange={(v) => set({ labelIds: v })} options={asOptions(opts.labels)} placeholder="No labels" searchPlaceholder="Search labels…" error={errors.labelIds} />}
        </FormField>
        <FormField label="Customer remarks" error={errors.remarks} className="xl:col-span-6">
          {(a) => <textarea {...a} name="remarks" rows={2} value={f.remarks} maxLength={opts.maxLength.remarks} onChange={(e) => set({ remarks: e.target.value })} className={cn(inputClass(errors.remarks), "resize-none")} />}
        </FormField>
        <FormField label="JK Travels remarks" error={errors.operatorNotes} className="xl:col-span-6">
          {(a) => <textarea {...a} name="operatorNotes" rows={2} value={f.operatorNotes} maxLength={opts.maxLength.remarks} onChange={(e) => set({ operatorNotes: e.target.value })} className={cn(inputClass(errors.operatorNotes), "resize-none")} />}
        </FormField>
      </Card>

      {!edit && (
        <Card icon={<FileUp className="size-4" />} title="Documents" body="p-4">
          <DocumentPicker files={files} onChange={setFiles} max={opts.documents.max} extensions={opts.documents.extensions} maxBytes={opts.documents.maxBytes} disabled={create.isPending} />
        </Card>
      )}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="hidden text-xs text-slate-500 sm:block"><span className="text-red-500">*</span> Required fields</p>
          <div className="ml-auto flex items-center gap-3">
            <button type="button" onClick={() => router.push(edit ? backHref : group ? "/admin/booking/group" : "/admin/dashboard")} disabled={busy} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={busy} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {busy ? "Saving…" : edit ? "Save changes" : splitting ? `Create ${span} bookings` : "Create booking"}
            </button>
          </div>
        </div>
      </div>

      <Modal open={Boolean(dup)} onClose={() => setDup(null)} title="This booking may already exist" size="md">
        {dup && (
          <div className="space-y-4 p-5">
            <p className="text-sm text-slate-700">
              A booking for the same customer, division, guest, dates and city is already saved:
            </p>
            <ul className="space-y-1 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
              {dup.map((d) => <li key={d.id}><span className="font-semibold tabular-nums">{d.bookingNo}</span> · {d.guestName} ({d.guestPhone}) · {showDate(d.startDate)}{d.endDate !== d.startDate && ` to ${showDate(d.endDate)}`}</li>)}
            </ul>
            <p className="text-sm font-semibold text-slate-900">Do you want to continue?</p>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => answerDuplicate(false)} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">No, reset the form</button>
              <button type="button" autoFocus onClick={() => answerDuplicate(true)} className="h-10 rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark">Yes, continue</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(clash)} onClose={() => answerClash(false)} title="This phone number is already saved" size="md">
        {clash && (
          <div className="space-y-4 p-5">
            <p className="text-sm text-slate-700">
              <span className="font-semibold tabular-nums">{clash.phone}</span> already belongs to {clash.names.length === 1 ? <strong>{clash.names[0]}</strong> : <>{clash.names.map((n, i) => <strong key={n}>{i > 0 && ", "}{n}</strong>)}</>}
              {clash.kind === "person" ? " in this division's booking persons" : clash.names.length ? " among this customer's guests" : ""}.
            </p>
            <p className="text-sm font-semibold text-slate-900">Do you want to continue with this number?</p>
            <div className="flex justify-end gap-3">
              <button type="button" autoFocus onClick={() => answerClash(false)} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">No, clear the number</button>
              <button type="button" onClick={() => answerClash(true)} className="h-10 rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark">Continue</button>
            </div>
          </div>
        )}
      </Modal>
    </form>
  );
}

/** A compact titled card; `body` replaces the default 12-column field grid. */
function Card({ icon, title, body, children }: { icon: React.ReactNode; title: string; body?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white ring-1 ring-slate-200">
      <header className="flex items-center gap-2.5 border-b border-slate-100 px-4 py-2">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand">{icon}</span>
        <h2 className="text-sm font-bold text-slate-900">{title}</h2>
      </header>
      <div className={body ?? "grid grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-3 p-4 md:grid-cols-2 xl:grid-cols-12"}>{body && !body.includes("p-") ? <div className="p-4 space-y-3">{children}</div> : children}</div>
    </section>
  );
}

/** One line under the dates: which rate agreement the start date falls in (or that there is none). */
function RateNote({ className, divisionChosen, startOk, loading, failed, loaded, agreement }: { className?: string; divisionChosen: boolean; startOk: boolean; loading: boolean; failed: boolean; loaded: boolean; agreement: { fromDate: string; toDate: string } | null }) {
  if (!divisionChosen || !startOk) return <p className={cn("text-xs text-slate-500", className)}>Choose the division and a start date to see the rates available.</p>;
  if (failed) return <p role="alert" className={cn("text-xs font-medium text-red-600", className)}>Could not load the rates. Check your connection and change the date to retry.</p>;
  if (loading && !loaded) return <p className={cn("flex items-center gap-2 text-xs text-slate-500", className)}><Loader2 className="size-3.5 animate-spin" /> Checking the rate agreement…</p>;
  if (!agreement) return <p role="alert" className={cn("flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 ring-1 ring-amber-200", className)}><AlertTriangle className="mt-0.5 size-4 shrink-0" /> No rate agreement is running for this division on that date, so the rates will be 0 and can be typed in for this booking.</p>;
  return <p className={cn("text-xs text-slate-500", className)}>Rate agreement running on this date: <span className="font-semibold text-slate-700">{showDate(agreement.fromDate)} to {showDate(agreement.toDate)}</span></p>;
}
