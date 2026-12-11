"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { CalendarClock, CircleAlert, Loader2, MapPin, Save, SearchX, Users, Wallet, Wrench } from "lucide-react";
import { FormField, FormSection, SearchableSelect, inputClass, matchHour } from "@/components/admin/form/controls";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { ApiError } from "@/lib/api/client";
import { fetchEditPrice, useEditableBooking, useSaveBookingEdit, type EditableBooking, type EditOptions } from "@/lib/admin/bookingEdit";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { cn } from "@/lib/utils/cn";

const UPCOMING_HREF = "/admin/booking/list/upcoming";
type Errors = Record<string, string>;
const RATES = [["minHr", "Min Hr", false], ["minKm", "Min KM", false], ["basicRate", "Basic rate", true], ["extraHrRate", "Extra Hr rate", true], ["extraKmRate", "Extra KM rate", true]] as const;
const ALLOWANCES = [["overTimePerHour", "Overtime per hour"], ["outstationAllowance", "Outstation allowance"], ["outstationOvernightAllowance", "Outstation overnight allowance"], ["sundayAllowance", "Sunday allowance"],
  ["earlyStartAllowance", "Early start allowance"], ["nightAllowance", "Night allowance"], ["extraDutyAllowance", "Extra duty allowance"], ["driverDailyAllowance", "Driver daily allowance"]] as const;
const opt = (l: { id: number; label: string }[]) => l.map((x) => ({ value: String(x.id), label: x.label }));
const showDate = (s: string) => s.split("-").reverse().join("-");

/** /admin/booking/[id]/edit (the URL holds an encrypted token, not the id) */
/** Where Back / Save return to: the screen that opened the page (?back=, only an admin Operations address), else Upcoming. */
function useBackHref() {
  const back = useSearchParams().get("back");
  return back && /^\/admin\/operations\/[a-z-]+\/[a-z]+$/.test(back) ? back : UPCOMING_HREF;
}

export function EditBookingPage() {
  const LIST_HREF = useBackHref();
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("booking", token);
  const { data, error, isPending } = useEditableBooking(decoded.id);
  useBreadcrumbLabel(`/admin/booking/${token}`, data?.booking.bookingNo);

  if (decoded.status === "loading" || (decoded.status === "ready" && isPending)) return <div className="space-y-4" aria-busy aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="h-44 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />)}</div>;
  if (decoded.status === "invalid" || error || !data) {
    const missing = decoded.status === "invalid" || (error instanceof ApiError && error.status === 404);
    const closed = error instanceof ApiError && error.status === 409;
    return (
      <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
        <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><SearchX className="size-7" /></span>
        <h2 className="text-lg font-bold text-slate-900">{missing ? "Booking not found" : closed ? "This booking cannot be edited" : "Could not open this booking"}</h2>
        <p className="max-w-sm text-sm text-slate-500">{missing ? "It may not exist, or it is outside the branch you are working in." : (error?.message ?? "Please try again.")}</p>
        <Link href={LIST_HREF} className={btnOutline}>Back to bookings</Link>
      </div>
    );
  }
  return (
    <>
      <PageHeader title={`Edit booking ${data.booking.bookingNo}`} description={`${data.booking.customer} · ${data.booking.division}`} />
      <EditForm booking={data.booking} options={data.options} />
    </>
  );
}

function EditForm({ booking: b, options }: { booking: EditableBooking; options: EditOptions }) {
  const LIST_HREF = useBackHref();
  const router = useRouter();
  const save = useSaveBookingEdit(b.id);
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState("");
  const [priceNote, setPriceNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [fetching, setFetching] = useState(false);
  const [f, setF] = useState({
    startDate: b.startDate, endDate: b.endDate, reportingTimeId: String(b.reportingTimeId), dropTimeId: String(b.dropTimeId), garageBeforeId: String(b.garageBeforeId),
    cityId: String(b.cityId), vehicleTypeId: String(b.vehicleTypeId), dutyTypeId: String(b.dutyTypeId), billTo: b.billTo,
    reportingAddress: b.reportingAddress ?? "", dropAddress: b.dropAddress ?? "", flightTrainNumber: b.flightTrainNumber ?? "", remarks: b.remarks ?? "", operatorNotes: b.operatorNotes ?? "",
  });
  const [rates, setRates] = useState<Record<string, string>>(Object.fromEntries(RATES.map(([k]) => [k, String(b[k])])));
  const [allow, setAllow] = useState<Record<string, string>>({
    ...Object.fromEntries(ALLOWANCES.map(([k]) => [k, String(b[k])])), earlyStartTime: b.earlyStartTime ?? "06:00", nightAllowanceTime: b.nightAllowanceTime ?? "22:00",
  });
  const set = (p: Partial<typeof f>) => { setF((x) => ({ ...x, ...p })); setErrors((e) => { const n = { ...e }; for (const k of Object.keys(p)) delete n[k]; return n; }); };
  const noRate = Number(rates.basicRate) === 0;

  async function getPrice() {
    setFetching(true); setPriceNote(null);
    try {
      const p = await fetchEditPrice(b.id, { date: f.startDate, cityId: f.cityId, vehicleTypeId: f.vehicleTypeId, dutyTypeId: f.dutyTypeId });
      if (p.found) { setRates({ minHr: String(p.minHr), minKm: String(p.minKm), basicRate: String(p.basicRate), extraHrRate: String(p.extraHrRate), extraKmRate: String(p.extraKmRate) }); setPriceNote({ ok: true, text: "Rate taken from the division's rate agreement. You can still change it." }); }
      else setPriceNote({ ok: false, text: "The division has no rate for this city, vehicle type and duty type on the start date. Type the rates yourself." });
    } catch (err) { setPriceNote({ ok: false, text: err instanceof ApiError ? err.message : "Could not get the price." }); }
    finally { setFetching(false); }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError("");
    try {
      await save.mutateAsync({ ...f, rates, allowances: allow });
      router.push(`${LIST_HREF}?saved=updated`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) {
        setErrors(err.fields as Errors); setFormError("Please correct the highlighted fields.");
        const first = Object.keys(err.fields)[0];
        (formRef.current?.querySelector(`[name="${first}"]`) as HTMLElement | null)?.focus();
      } else setFormError(err instanceof ApiError ? err.message : "Could not save the booking.");
    }
  }

  const ctl = (name: string) => ({ name, error: errors[name] });
  const num = "tabular-nums";
  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5 pb-24">
      {formError && <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}</div>}
      {noRate && <div role="status" className="flex items-start gap-3 rounded-xl bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-800 ring-1 ring-amber-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> This booking has no rate yet. Enter the rates below (or use Get rate); a booking needs its rate before it can be allotted.</div>}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="space-y-5">
          <FormSection icon={<Users className="size-4" />} title="Booked by and guests" description="These keep their own actions on the bookings list.">
            <ReadOnly label="Customer" value={b.customer} /><ReadOnly label="Division" value={b.division} />
            <ReadOnly label="Booked by" value={[b.personName, b.personPhone].filter(Boolean).join(" · ")} />
            <ReadOnly label="Guests" value={b.guests.join(", ")} />
          </FormSection>

          <FormSection icon={<CalendarClock className="size-4" />} title="Trip" description="Dates, times and what is booked.">
            <FormField label="Start date" required error={errors.startDate}>{(a) => <input {...a} {...ctl("startDate")} type="date" value={f.startDate} onChange={(e) => set({ startDate: e.target.value })} className={inputClass(errors.startDate)} />}</FormField>
            <FormField label="End date" required error={errors.endDate}>{(a) => <input {...a} {...ctl("endDate")} type="date" value={f.endDate} min={f.startDate} onChange={(e) => set({ endDate: e.target.value })} className={inputClass(errors.endDate)} />}</FormField>
            <FormField label="Reporting time" required error={errors.reportingTimeId}>{(a) => <SearchableSelect {...a} {...ctl("reportingTimeId")} value={f.reportingTimeId} onChange={(v) => set({ reportingTimeId: v })} options={opt(options.reportingTimes)} matches={matchHour} />}</FormField>
            <FormField label="Estimated drop time" required error={errors.dropTimeId}>{(a) => <SearchableSelect {...a} {...ctl("dropTimeId")} value={f.dropTimeId} onChange={(v) => set({ dropTimeId: v })} options={opt(options.dropTimes)} matches={matchHour} />}</FormField>
            <FormField label="Start from garage before" required error={errors.garageBeforeId}>{(a) => <SearchableSelect {...a} {...ctl("garageBeforeId")} value={f.garageBeforeId} onChange={(v) => set({ garageBeforeId: v })} options={opt(options.garageTimes)} />}</FormField>
            <FormField label="Bill to" required error={errors.billTo}>{(a) => <SearchableSelect {...a} {...ctl("billTo")} value={f.billTo} onChange={(v) => set({ billTo: v })} options={options.billTo.map((x) => ({ value: x.value, label: x.label }))} />}</FormField>
            <FormField label="City" required error={errors.cityId}>{(a) => <SearchableSelect {...a} {...ctl("cityId")} value={f.cityId} onChange={(v) => set({ cityId: v })} options={opt(options.cities)} />}</FormField>
            <FormField label="Vehicle type" required error={errors.vehicleTypeId}>{(a) => <SearchableSelect {...a} {...ctl("vehicleTypeId")} value={f.vehicleTypeId} onChange={(v) => set({ vehicleTypeId: v })} options={opt(options.vehicleTypes)} />}</FormField>
            <FormField label="Duty type" required error={errors.dutyTypeId} className="sm:col-span-2">{(a) => <SearchableSelect {...a} {...ctl("dutyTypeId")} value={f.dutyTypeId} onChange={(v) => { set({ dutyTypeId: v }); const d = options.dutyTypes.find((x) => String(x.id) === v); if (d) setRates((r) => ({ ...r, minHr: String(d.minHr), minKm: String(d.minKm) })); }} options={opt(options.dutyTypes)} />}</FormField>
          </FormSection>
        </div>

        <div className="space-y-5">
          <FormSection icon={<Wallet className="size-4" />} title="Rates" description="Saved on this booking only; the rate agreement is not changed.">
            <div className="grid gap-3 sm:col-span-2 sm:grid-cols-3 xl:grid-cols-5">
              {RATES.map(([k, label, money]) => (
                <FormField key={k} label={label} required error={errors[`rates.${k}`]}>
                  {(a) => (
                    <div className="relative">
                      {money && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">₹</span>}
                      <input {...a} name={`rates.${k}`} inputMode="decimal" autoComplete="off" value={rates[k]} readOnly={k === "minHr" || k === "minKm"} onChange={(e) => { setRates((r) => ({ ...r, [k]: e.target.value })); setErrors((x) => { const n = { ...x }; delete n[`rates.${k}`]; return n; }); }}
                        className={cn(inputClass(errors[`rates.${k}`]), num, money && "pl-7", (k === "minHr" || k === "minKm") && "bg-slate-50 text-slate-600")} />
                    </div>
                  )}
                </FormField>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
              <button type="button" onClick={getPrice} disabled={fetching || !f.startDate || !f.cityId || !f.vehicleTypeId || !f.dutyTypeId} className={btnOutline}>{fetching && <Loader2 className="size-4 animate-spin" aria-hidden />}Get rate from agreement</button>
              {priceNote && <p role="status" className={cn("text-xs font-medium", priceNote.ok ? "text-emerald-700" : "text-amber-700")}>{priceNote.text}</p>}
            </div>
          </FormSection>

          <FormSection icon={<Wrench className="size-4" />} title="Allowances" description="Whole rupees; 0 when none applies.">
            {ALLOWANCES.map(([k, label]) => (
              <FormField key={k} label={label} error={errors[`allowances.${k}`]}>
                {(a) => <input {...a} name={`allowances.${k}`} inputMode="numeric" autoComplete="off" value={allow[k]} onChange={(e) => setAllow((r) => ({ ...r, [k]: e.target.value }))} className={cn(inputClass(errors[`allowances.${k}`]), num)} />}
              </FormField>
            ))}
            <FormField label="Early start time" error={errors["allowances.earlyStartTime"]}>{(a) => <input {...a} name="allowances.earlyStartTime" type="time" value={allow.earlyStartTime} onChange={(e) => setAllow((r) => ({ ...r, earlyStartTime: e.target.value }))} className={inputClass(errors["allowances.earlyStartTime"])} />}</FormField>
            <FormField label="Night allowance from" error={errors["allowances.nightAllowanceTime"]}>{(a) => <input {...a} name="allowances.nightAllowanceTime" type="time" value={allow.nightAllowanceTime} onChange={(e) => setAllow((r) => ({ ...r, nightAllowanceTime: e.target.value }))} className={inputClass(errors["allowances.nightAllowanceTime"])} />}</FormField>
          </FormSection>

          <FormSection icon={<MapPin className="size-4" />} title="Addresses and remarks">
            <FormField label="Reporting address" error={errors.reportingAddress} className="sm:col-span-2">{(a) => <textarea {...a} {...ctl("reportingAddress")} rows={2} maxLength={options.maxLength.address} value={f.reportingAddress} onChange={(e) => set({ reportingAddress: e.target.value })} className={inputClass(errors.reportingAddress)} />}</FormField>
            <FormField label="Drop address" error={errors.dropAddress} className="sm:col-span-2">{(a) => <textarea {...a} {...ctl("dropAddress")} rows={2} maxLength={options.maxLength.address} value={f.dropAddress} onChange={(e) => set({ dropAddress: e.target.value })} className={inputClass(errors.dropAddress)} />}</FormField>
            <FormField label="Flight / train number" error={errors.flightTrainNumber} className="sm:col-span-2">{(a) => <input {...a} {...ctl("flightTrainNumber")} maxLength={options.maxLength.flightTrain} value={f.flightTrainNumber} onChange={(e) => set({ flightTrainNumber: e.target.value })} className={inputClass(errors.flightTrainNumber)} />}</FormField>
            <FormField label="Customer remarks" error={errors.remarks}>{(a) => <textarea {...a} {...ctl("remarks")} rows={2} maxLength={options.maxLength.remarks} value={f.remarks} onChange={(e) => set({ remarks: e.target.value })} className={inputClass(errors.remarks)} />}</FormField>
            <FormField label="JK Travels remarks" error={errors.operatorNotes}>{(a) => <textarea {...a} {...ctl("operatorNotes")} rows={2} maxLength={options.maxLength.remarks} value={f.operatorNotes} onChange={(e) => set({ operatorNotes: e.target.value })} className={inputClass(errors.operatorNotes)} />}</FormField>
          </FormSection>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:left-[var(--sidebar-width,0px)]">
        <p className="hidden text-xs text-slate-500 sm:block"><span className="text-red-500">*</span> Required fields · Booked {showDate(b.startDate)}</p>
        <div className="ml-auto flex gap-3">
          <Link href={LIST_HREF} className={btnOutline}>Cancel</Link>
          <button type="submit" disabled={save.isPending} className={btnPrimary}>{save.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}Save booking</button>
        </div>
      </div>
    </form>
  );
}

function ReadOnly({ label, value }: { label: string; value: string }) {
  return <div><p className="mb-1.5 text-sm font-semibold text-slate-800">{label}</p><p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700 ring-1 ring-slate-200">{value || "—"}</p></div>;
}
