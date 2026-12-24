"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Building2, CheckCircle2, ChevronDown, Loader2, Search, TriangleAlert, Truck } from "lucide-react";
import { FormField, SearchableMultiSelect, SearchableSelect, inputClass } from "@/components/admin/form/controls";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { useAllotOptions, useAllotOwn, useClearAllotment, useSetSupplierParts, useSupplierParts, useAllotSupplier, useSupplierDetails, type AllotDriver, type AllotOptions, type AllotVehicle, type SupplierAllotBody, type SupplierDetails, type SupplierParts, type UpcomingOptions, type UpcomingRow } from "@/lib/admin/upcomingBookings";
import { cn } from "@/lib/utils/cn";
import { StatusPill, errorText, fieldErrors, showDate } from "./shared";

interface Props { row: UpcomingRow; options: UpcomingOptions; onClose: () => void; /** Called after a successful allotment (instead of onClose), e.g. to offer sending the details. */ onDone?: () => void; /** Re-allotting an Allotted booking: the new allotment replaces the old one. */ re?: boolean }
type Tab = "own" | "supplier";
const NEW = "__new";

const Footer = ({ children }: { children: React.ReactNode }) => <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">{children}</div>;
const Banner = ({ text }: { text: string | null }) => (text ? <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{text}</p> : null);

/**
 * Allot a Booked booking: to one of the branch's own vehicles (with a driver) or to a supplier (optionally with the supplier's vehicle and driver).
 * Modelled on the old app's allot screen: "My Vehicles" and "My Suppliers" tabs, vehicles filtered by type, availability shown, supplier's vehicle / driver picked or added.
 */
export function AllotDialog({ row, options, onClose, onDone, re = false }: Props) {
  const q = useAllotOptions(row.id, re);
  const [tab, setTab] = useState<Tab>("own");
  return (
    <Modal open onClose={onClose} size="xl" title={`${re ? "Re-allot" : "Allot"} booking ${row.bookingNo}`}>
      <Summary row={row} />
      {re && <Current row={row} />}
      <div role="tablist" aria-label="Allot to" className="mx-5 mt-4 grid grid-cols-2 gap-1 rounded-xl border border-slate-300 bg-slate-50 p-1">
        {([["own", "My vehicles", Truck], ["supplier", "Supplier", Building2]] as const).map(([key, label, Icon]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={cn("inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-bold transition-colors", tab === key ? "bg-white text-brand shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:text-slate-900")}>
            <Icon className="size-4" aria-hidden />{label}
          </button>
        ))}
      </div>
      {q.isPending ? <p className="p-10 text-center text-sm text-slate-500">Loading vehicles and suppliers…</p>
        : q.isError || !q.data ? <><p role="alert" className="p-10 text-center text-sm font-medium text-red-600">{errorText(q.error)}</p><Footer><button type="button" className={btnOutline} onClick={onClose}>Close</button></Footer></>
        : tab === "own" ? <OwnTab row={row} data={q.data} onClose={onClose} onDone={onDone ?? onClose} re={re} /> : <SupplierTab row={row} data={q.data} options={options} onClose={onClose} onDone={onDone ?? onClose} re={re} />}
    </Modal>
  );
}

/**
 * The booking in short, as the old allot screen showed it, in an accordion: closed to begin with (only the title bar), a click shows every detail.
 */
function Summary({ row }: { row: UpcomingRow }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const garage = row.dispatchAt?.slice(11) ?? null;
  const guestNames = row.guests.map((g) => g.name).filter(Boolean).join(", ");
  const guests = row.guests.map((g) => [g.name, g.phone && `(${g.phone})`].filter(Boolean).join(" ")).join(", ");
  const startTime = [row.startDate && showDate(row.startDate), row.reportingTime].filter(Boolean).join(" ");
  const head: [string, string][] = [
    ["Customer", row.customer], ["Division", row.division], ["Guest name", guestNames],
    ["Start time", startTime], ["Vehicle type", row.vehicleType ?? ""], ["City", row.city ?? ""],
  ];
  const rows: [string, React.ReactNode, string, React.ReactNode][] = [
    ["Booking No", <b key="n" className="font-mono">{row.bookingNo}</b>, "Status", <StatusPill key="s" status={row.status} unconfirmed={row.bookingType === "2"} />],
    ["Start Date", showDate(row.startDate), "End Date", showDate(row.endDate)],
    ["Time", <>{row.reportingTime ?? "—"} (RT) / {garage ?? "—"} (GT)</>, "City", row.city],
    ["Duty Type", row.duty, "Vehicle Group", row.vehicleType],
    ["Customer Name", row.customer, "Division", row.division],
    ["Booked By", [row.personName, row.personPhone && `(${row.personPhone})`].filter(Boolean).join(" "), "Guest(s) Details", guests],
  ];
  const cell = "border border-slate-200 px-4 py-2.5 align-top";
  const th = `${cell} w-[15%] bg-slate-50 font-bold text-slate-700`;
  const tr = ([l1, v1, l2, v2]: [string, React.ReactNode, string, React.ReactNode], i: number) => (
    <tr key={i}><th scope="row" className={th}>{l1}</th><td className={cn(cell, "w-[35%] break-words")}>{v1 || <span className="text-slate-300">—</span>}</td><th scope="row" className={th}>{l2}</th><td className={cn(cell, "w-[35%] break-words")}>{v2 || <span className="text-slate-300">—</span>}</td></tr>
  );
  const wide = (label: string, value: string) => <tr key={label}><th scope="row" className={th}>{label}</th><td colSpan={3} className={cn(cell, "break-words")}>{value || <span className="text-slate-300">—</span>}</td></tr>;
  return (
    <section className="m-5 mb-0 overflow-hidden rounded-xl ring-1 ring-slate-200">
      <h3>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex w-full items-start justify-between gap-3 bg-indigo-100 px-5 py-3 text-left text-indigo-700 hover:bg-indigo-200/70">
          <dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-6 gap-y-2 lg:grid-cols-3">
            {head.map(([l, v]) => (
              <div key={l} className="min-w-0"><dt className="text-xs font-semibold uppercase tracking-wide text-indigo-500">{l}</dt><dd className="break-words text-sm font-semibold text-indigo-900">{v || "—"}</dd></div>
            ))}
          </dl>
          <span className="inline-flex shrink-0 items-center gap-2 pt-1 text-xs font-semibold">{open ? "Hide details" : "Show booking details"}<ChevronDown className={cn("size-5 transition-transform", open && "rotate-180")} aria-hidden /></span>
        </button>
      </h3>
      <div id={id} hidden={!open} className="p-4">
        <table className="w-full table-fixed border-collapse text-sm text-slate-700">
          <tbody>
            {rows.map(tr)}{wide("Reporting Address", row.reportingAddress)}{wide("Drop Address", row.dropAddress)}{row.flightTrainNumber ? wide("Flight / Train", row.flightTrainNumber) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** What the booking is allotted to now (re-allot only), so the person knows what will be replaced. */
function Current({ row }: { row: UpcomingRow }) {
  const car = [row.carNo, row.driverName && `${row.driverName}${row.driverPhone ? ` (${row.driverPhone})` : ""}`].filter(Boolean).join(" · ");
  return (
    <p className="mx-5 mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>Now allotted to <b>{row.supplier ?? "your own vehicle"}</b>{car ? `: ${car}` : " (no vehicle or driver yet)"}. The new allotment replaces it.</span></p>
  );
}

/** When `key` changes, brings the element carrying the returned ref into view and focuses it, so the user sees that this is the next thing to fill in. */
function useReveal(key: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    el.focus({ preventScroll: true });
  }, [key]);
  return ref;
}

// ---- own vehicles --------------------------------------------------------------------------------------------------------------------
const BADGE = { available: "bg-emerald-100 text-emerald-700", assigned: "bg-sky-100 text-sky-800", busy: "bg-red-100 text-red-700", selected: "bg-brand text-white" } as const;
/** A status pill of fixed width: the status on the first line, the booking it relates to (when any) on the second, so rows stay aligned. */
function StatusBadge({ tone, note, title }: { tone: keyof typeof BADGE; note?: string; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex w-full flex-col items-center rounded-xl px-2 py-1 text-center text-xs font-bold leading-tight", BADGE[tone])}>
      {tone[0].toUpperCase() + tone.slice(1)}
      {note && <span className="text-[10px] font-semibold opacity-80">{note}</span>}
    </span>
  );
}

/** The branch's drivers as a table with a status each: Selected (chosen now), Assigned (allotted to another booking in these dates), Busy (dispatched on one) or Available. */
function DriverTable({ drivers, vehicle, selectedId, onSelect, error }: { drivers: AllotDriver[]; vehicle: AllotVehicle; selectedId: string; onSelect: (id: string) => void; error?: string }) {
  const [q, setQ] = useState("");
  const list = drivers.filter((d) => !q.trim() || `${d.name} ${d.phone} ${d.vehicles ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-slate-800">Driver <span className="text-red-600">*</span></p>
        <div className="relative w-56"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search drivers" aria-label="Search drivers" className={cn(inputClass(), "h-9 pl-9")} /></div>
      </div>
      <div className="max-h-56 overflow-y-auto rounded-xl bg-white ring-1 ring-slate-200">
        <div className="sticky top-0 z-10 grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.2fr)_7.5rem] gap-3 border-b border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-500"><span>Driver</span><span>Contact number</span><span>Assigned vehicle</span><span>Status</span></div>
        {list.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">No driver matches.</p> : (
          <ul role="listbox" aria-label="Drivers" className="divide-y divide-slate-100">
            {list.map((d) => {
              const sel = String(d.id) === selectedId, current = d.id === vehicle.driverId;
              return (
                <li key={d.id}>
                  <button type="button" role="option" aria-selected={sel} onClick={() => onSelect(String(d.id))}
                    className={cn("grid w-full grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.2fr)_7.5rem] items-center gap-3 px-3.5 py-2.5 text-left text-sm transition-colors", sel ? "bg-brand/10" : "hover:bg-slate-50")}>
                    <span className="truncate font-medium text-slate-900">{d.name}</span>
                    <span className="text-slate-600">{d.phone}</span>
                    <span className="min-w-0 truncate">{d.vehicles ? <span className="font-mono text-[13px] text-slate-700" title={current ? "Regular driver of this vehicle" : undefined}>{d.vehicles}{current ? " (this)" : ""}</span> : <span className="text-slate-400">—</span>}</span>
                    <span className="flex">
                      {sel ? <StatusBadge tone="selected" /> : d.busyWith ? <StatusBadge tone={d.busyStatus === "4" ? "busy" : "assigned"} note={d.busyWith.slice(-6)} title={`${d.busyStatus === "4" ? "Dispatched" : "Allotted"} on booking ${d.busyWith} on overlapping dates`} /> : d.onThis ? <StatusBadge tone="assigned" note="this booking" title="Allotted to this booking now" /> : <StatusBadge tone="available" />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {error && <p className="text-xs font-medium text-red-600" role="alert">{error}</p>}
    </div>
  );
}

function OwnTab({ row, data, onClose, onDone, re }: { row: UpcomingRow; data: AllotOptions; onClose: () => void; onDone: () => void; re: boolean }) {
  const types = useMemo(() => {
    const seen = new Map<number, string>();
    for (const v of data.vehicles) if (!seen.has(v.typeId)) seen.set(v.typeId, v.type ?? `Type ${v.typeId}`);
    return [...seen].map(([value, label]) => ({ value: String(value), label }));
  }, [data.vehicles]);
  const [typeIds, setTypeIds] = useState<string[]>(() => (types.some((t) => t.value === String(data.vehicleTypeId)) ? [String(data.vehicleTypeId)] : []));
  const [search, setSearch] = useState("");
  const [pickedId, setPickedId] = useState<number | null>(null);
  const [driverId, setDriverId] = useState("");
  const save = useAllotOwn();
  const errors = fieldErrors(save.error);

  const shown = data.vehicles.filter((v) => (!typeIds.length || typeIds.includes(String(v.typeId))) && (!search.trim() || `${v.carNo} ${v.driverName ?? ""}`.toLowerCase().includes(search.trim().toLowerCase())));
  const picked = data.vehicles.find((v) => v.id === pickedId) ?? null;
  const next = useReveal(pickedId);
  // a click only selects the vehicle; nothing is saved until the Allot button is pressed. The vehicle's own driver (from the vehicle master) goes with it;
  // the driver of an allotted booking is changed later with "Edit driver".
  const pick = (v: AllotVehicle) => { if (save.isPending) return; setPickedId(v.id); setDriverId(v.driverId ? String(v.driverId) : ""); };
  const submit = () => picked && save.mutate({ id: row.id, vehicleId: picked.id, driverId: Number(driverId), reallot: re || undefined }, { onSuccess: onDone });
  const needsDriver = Boolean(picked && !picked.driverId);

  return (
    <>
      <div className="space-y-4 p-5">
        <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <FormField label="Vehicle type">{(a) => <SearchableMultiSelect {...a} name="typeIds" values={typeIds} onChange={setTypeIds} options={types} placeholder="All vehicle types" searchPlaceholder="Search types…" />}</FormField>
          <FormField label="Search">
            {(a) => <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden /><input {...a} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Vehicle number or driver" className={cn(inputClass(), "pl-9")} /></div>}
          </FormField>
        </div>

        <div className="max-h-[19rem] overflow-y-auto rounded-xl ring-1 ring-slate-200">
          {shown.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">No vehicle matches. Clear the vehicle type filter to see every vehicle.</p> : (
            <ul role="listbox" aria-label="Vehicles" className="divide-y divide-slate-100">
              {shown.map((v) => (
                <li key={v.id}>
                  <button type="button" role="option" aria-selected={v.id === pickedId} onClick={() => pick(v)}
                    className={cn("grid w-full grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.2fr)_7.5rem] items-center gap-3 px-3.5 py-2.5 text-left text-sm transition-colors", v.id === pickedId ? "bg-brand/10" : "hover:bg-slate-50")}>
                    <span className="font-mono text-[13px] font-bold text-slate-900">{v.carNo}</span>
                    <span className="truncate text-slate-600">{v.type ?? "—"}</span>
                    <span className="min-w-0">{v.driverName ? <><span className="block truncate font-medium text-slate-800">{v.driverName}</span><span className="block truncate text-xs text-slate-500">{v.driverPhone}</span></> : <span className="text-xs font-semibold text-red-600">Driver needed</span>}</span>
                    <StatusBadge {...(v.busyWith ? { tone: v.busyStatus === "4" ? "busy" : "assigned", note: v.busyWith.slice(-6), title: `${v.busyStatus === "4" ? "Dispatched" : "Allotted"} on booking ${v.busyWith} on overlapping dates` } : v.onThis ? { tone: "assigned", note: "this booking", title: "Allotted to this booking now" } : { tone: "available" })} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {picked && (
          <div ref={next} tabIndex={-1} aria-label={needsDriver ? "Next step: choose the driver" : "Confirm the allotment"} className="space-y-3 rounded-xl bg-slate-50 p-4 outline-none ring-2 ring-brand/50">
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand">{needsDriver ? "Next step" : "Selected"}</p>
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-900"><CheckCircle2 className="size-4 text-brand" aria-hidden />Allot <span className="font-mono">{picked.carNo}</span> ({picked.type ?? "—"})</p>
            {needsDriver ? <DriverTable drivers={data.drivers} vehicle={picked} selectedId={driverId} onSelect={setDriverId} error={errors.driverId} />
              : <p className="text-sm text-slate-700">Driver: <b>{picked.driverName}</b>{picked.driverPhone ? ` (${picked.driverPhone})` : ""}</p>}
            <p className="text-xs text-slate-500">{!picked.driverId ? "This vehicle has no regular driver yet; the driver you choose becomes its driver." : driverId && String(picked.driverId) !== driverId ? "The driver you choose replaces the current regular driver of this vehicle in the vehicle master." : "To change the driver, choose another one from the list."}</p>
            {picked.busyWith && <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /><span>This vehicle is already {picked.busyStatus === "4" ? "dispatched on" : "allotted to"} booking <b className="font-mono">{picked.busyWith}</b> on overlapping dates. You can still allot it.</span></p>}
          </div>
        )}
        <Banner text={save.isError && (!needsDriver || (!errors.driverId && !errors.vehicleId)) ? errorText(save.error) : null} />
      </div>
      <Footer>
        <button type="button" className={btnOutline} onClick={onClose}>Close</button>
        <button type="button" className={btnPrimary} disabled={!picked || !driverId || save.isPending} onClick={submit}>{save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}{re ? "Re-allot vehicle" : "Allot vehicle"}</button>
      </Footer>
    </>
  );
}

/**
 * Own-vehicle allotment: change the driver of the vehicle the booking is already allotted to. The drivers are listed with their status for the booking's dates
 * (Selected / Assigned / Busy / Available); the one chosen also becomes the vehicle's regular driver in the vehicle master.
 */
export function EditDriverDialog({ row, onClose, onDone }: { row: UpcomingRow; onClose: () => void; onDone: () => void }) {
  const q = useAllotOptions(row.id, true);
  return (
    <Modal open onClose={onClose} size="xl" title={`Edit driver · booking ${row.bookingNo}`}>
      {q.isPending ? <p className="p-10 text-center text-sm text-slate-500">Loading drivers…</p>
        : q.isError || !q.data ? <><p role="alert" className="p-10 text-center text-sm font-medium text-red-600">{errorText(q.error)}</p><Footer><button type="button" className={btnOutline} onClick={onClose}>Close</button></Footer></>
        : <EditDriverBody row={row} data={q.data} onClose={onClose} onDone={onDone} />}
    </Modal>
  );
}

function EditDriverBody({ row, data, onClose, onDone }: { row: UpcomingRow; data: AllotOptions; onClose: () => void; onDone: () => void }) {
  const vehicle = data.vehicles.find((v) => v.carNo === row.carNo) ?? null;
  const current = data.drivers.find((d) => d.phone === row.driverPhone && d.name === row.driverName) ?? data.drivers.find((d) => d.id === vehicle?.driverId) ?? null;
  const [driverId, setDriverId] = useState(current ? String(current.id) : "");
  const save = useAllotOwn();
  const errors = fieldErrors(save.error);
  const changed = Boolean(driverId) && driverId !== String(current?.id ?? "");
  if (!vehicle) return <><p role="alert" className="p-10 text-center text-sm font-medium text-red-600">The vehicle of this booking ({row.carNo ?? "none"}) is not one of your active vehicles, so its driver cannot be changed here. Use Re-allot instead.</p><Footer><button type="button" className={btnOutline} onClick={onClose}>Close</button></Footer></>;
  const submit = () => save.mutate({ id: row.id, vehicleId: vehicle.id, driverId: Number(driverId), reallot: true, driverOnly: true }, { onSuccess: onDone });
  return (
    <>
      <div className="space-y-4 p-5">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-slate-50 px-4 py-3 text-sm ring-1 ring-slate-200">
          <Truck className="size-4 text-brand" aria-hidden /><span className="font-mono font-bold text-slate-900">{vehicle.carNo}</span><span className="text-slate-600">{vehicle.type ?? ""}</span>
          <span className="text-slate-500">Driver now: <b className="text-slate-800">{current ? `${current.name} (${current.phone})` : "none"}</b></span>
        </p>
        <DriverTable drivers={data.drivers} vehicle={vehicle} selectedId={driverId} onSelect={setDriverId} error={errors.driverId} />
        <p className="text-xs text-slate-500">The driver you choose is also saved as the regular driver of {vehicle.carNo} in the vehicle master.</p>
        <Banner text={save.isError && !errors.driverId ? errorText(save.error) : null} />
      </div>
      <Footer>
        <button type="button" className={btnOutline} onClick={onClose}>Close</button>
        <button type="button" className={btnPrimary} disabled={!changed || save.isPending} onClick={submit}>{save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}Save driver</button>
      </Footer>
    </>
  );
}

/** The state of the vehicle and driver pickers: an existing one of the supplier, "+ New", or empty (add later). */
function usePartsState(vehicleTypeId: number, vehicle0 = "", driver0 = "") {
  const [vehicle, setVehicle] = useState(vehicle0);
  const [driver, setDriver] = useState(driver0);
  const [nv, setNv] = useState({ typeId: String(vehicleTypeId || ""), vehicleNo: "" });
  const [nd, setNd] = useState({ name: "", mobile: "" });
  const reset = () => { setVehicle(""); setDriver(""); };
  /** The request parts (nothing for an empty picker). */
  const body = (): Pick<SupplierAllotBody, "vehicle" | "driver"> => ({
    vehicle: vehicle === NEW ? { typeId: Number(nv.typeId), vehicleNo: nv.vehicleNo } : vehicle ? { id: Number(vehicle) } : undefined,
    driver: driver === NEW ? { ...nd } : driver ? { id: Number(driver) } : undefined,
  });
  return { vehicle, setVehicle, driver, setDriver, nv, setNv, nd, setNd, reset, body };
}
type PartsState = ReturnType<typeof usePartsState>;

/** The supplier's vehicle and driver: pick one the supplier has, add a new one, or leave it for later. */
function PartsFields({ data, options, errors, st, required = false }: { data: SupplierDetails; options: UpcomingOptions; errors: Record<string, string>; st: PartsState; required?: boolean }) {
  const mark = required ? <span className="text-red-600">*</span> : <span className="font-normal text-slate-400">(optional)</span>;
  const later = required ? [] : [{ value: "", label: "Add later" }];
  const field = (key: string, label: string, el: (a: Record<string, unknown>) => React.ReactNode, required = false) => <FormField label={label} required={required} error={errors[key]}>{el}</FormField>;
  return (
    <>
    <fieldset className="space-y-3 rounded-xl p-4 ring-1 ring-slate-200">
      <legend className="px-1 text-sm font-bold text-slate-800">Vehicle {mark}</legend>
      <FormField label="Supplier&rsquo;s vehicle" required={required} error={errors["vehicle.id"]}>
        {(a) => <SearchableSelect {...a} name="vehicle" value={st.vehicle} onChange={st.setVehicle} placeholder={required ? "Select the vehicle" : "Add later"} searchPlaceholder="Search vehicles…" error={errors["vehicle.id"]}
          options={[...later, ...data.vehicles.map((v) => ({ value: String(v.id), label: `${v.vehicleNo} · ${v.type ?? ""}` })), { value: NEW, label: "+ New vehicle" }]} />}
      </FormField>
      {st.vehicle === NEW && (
        <>
          {field("vehicle.typeId", "Vehicle type", (a) => <SearchableSelect {...a} name="vtype" value={st.nv.typeId} onChange={(v) => st.setNv({ ...st.nv, typeId: v })} options={options.vehicleTypes.map((t) => ({ value: String(t.id), label: t.label }))} placeholder="Select type" error={errors["vehicle.typeId"]} />, true)}
          {field("vehicle.vehicleNo", "Vehicle number", (a) => <input {...a} value={st.nv.vehicleNo} onChange={(e) => st.setNv({ ...st.nv, vehicleNo: e.target.value.toUpperCase() })} maxLength={14} placeholder="e.g. WB01AB1234" className={cn(inputClass(errors["vehicle.vehicleNo"]), "font-mono uppercase")} />, true)}
        </>
      )}
    </fieldset>
    <fieldset className="space-y-3 rounded-xl p-4 ring-1 ring-slate-200">
      <legend className="px-1 text-sm font-bold text-slate-800">Driver {mark}</legend>
      <FormField label="Supplier&rsquo;s driver" required={required} error={errors["driver.id"]}>
        {(a) => <SearchableSelect {...a} name="driver" value={st.driver} onChange={st.setDriver} placeholder={required ? "Select the driver" : "Add later"} searchPlaceholder="Search drivers…" error={errors["driver.id"]}
          options={[...later, ...data.drivers.map((d) => ({ value: String(d.id), label: `${d.name} · ${d.phone}` })), { value: NEW, label: "+ New driver" }]} />}
      </FormField>
      {st.driver === NEW && (
        <>
          {field("driver.name", "Driver name", (a) => <input {...a} value={st.nd.name} onChange={(e) => st.setNd({ ...st.nd, name: e.target.value })} maxLength={100} className={inputClass(errors["driver.name"])} />, true)}
          {field("driver.mobile", "Contact number 1", (a) => <input {...a} type="tel" inputMode="numeric" value={st.nd.mobile} onChange={(e) => st.setNd({ ...st.nd, mobile: e.target.value.replace(/\D/g, "").slice(0, 10) })} className={inputClass(errors["driver.mobile"])} />, true)}
        </>
      )}
    </fieldset>
    {(st.vehicle === NEW || st.driver === NEW) && <p className="text-xs text-slate-500 lg:col-span-2">A new vehicle or driver is also saved to the supplier&rsquo;s own lists, so it can be picked next time.</p>}
    </>
  );
}

// ---- supplier ------------------------------------------------------------------------------------------------------------------------
function SupplierTab({ row, data, options, onClose, onDone, re }: { row: UpcomingRow; data: AllotOptions; options: UpcomingOptions; onClose: () => void; onDone: () => void; re: boolean }) {
  const [supplierId, setSupplierId] = useState("");
  // the booking's city is chosen to begin with; any number of cities can be picked, none = every supplier
  const [cityIds, setCityIds] = useState<string[]>(() => (data.cityId ? [String(data.cityId)] : []));
  const parts = usePartsState(data.vehicleTypeId);
  const details = useSupplierDetails(row.id, supplierId ? Number(supplierId) : null, re);
  const save = useAllotSupplier();
  const errors = fieldErrors(save.error);
  const [search, setSearch] = useState("");
  const suppliers = useMemo(() => (cityIds.length ? data.suppliers.filter((s) => s.cityIds.some((c) => cityIds.includes(String(c)))) : data.suppliers), [data.suppliers, cityIds]);
  const shown = suppliers.filter((s) => !search.trim() || `${s.name} ${s.owner} ${s.phone}`.toLowerCase().includes(search.trim().toLowerCase()));

  const chooseSupplier = (v: string) => { setSupplierId(v); parts.reset(); };
  // a chosen supplier that the new city choice hides is dropped
  const chooseCities = (next: string[]) => {
    setCityIds(next);
    if (supplierId && next.length && !data.suppliers.find((s) => String(s.id) === supplierId)?.cityIds.some((c) => next.includes(String(c)))) chooseSupplier("");
  };
  const body = (): SupplierAllotBody => ({ supplierId: Number(supplierId), ...parts.body() });
  const supplierOnly = !parts.vehicle && !parts.driver;
  const next = useReveal(`${supplierId}:${details.isSuccess}`);
  const submit = () => save.mutate({ id: row.id, ...body(), reallot: re || undefined }, { onSuccess: onDone });
  return (
    <>
      <div className="min-h-[24rem] space-y-4 p-5">
        <div className="grid items-end gap-3 sm:grid-cols-2">
          <FormField label="City" aside={<span className="text-slate-400">{suppliers.length} supplier{suppliers.length === 1 ? "" : "s"}</span>}>
            {(a) => <SearchableMultiSelect {...a} name="cityIds" values={cityIds} onChange={chooseCities} options={options.cities.map((c) => ({ value: String(c.id), label: c.label }))} placeholder="All cities" searchPlaceholder="Search cities…" />}
          </FormField>
          <FormField label="Search">
            {(a) => <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden /><input {...a} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Supplier name or contact number" className={cn(inputClass(), "pl-9")} /></div>}
          </FormField>
        </div>
        <div className={cn("rounded-xl ring-1", errors.supplierId ? "ring-red-400" : "ring-slate-200")}>
          <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.3fr)_2rem] gap-3 border-b border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-500"><span>Supplier</span><span>Contact number</span><span>City</span><span className="sr-only">Selected</span></div>
          <div className="max-h-[15rem] overflow-y-auto">
            {shown.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">No supplier found for these cities. Change or clear the city filter.</p> : (
              <ul role="listbox" aria-label="Suppliers" className="divide-y divide-slate-100">
                {shown.map((s) => (
                  <li key={s.id}>
                    <button type="button" role="option" aria-selected={String(s.id) === supplierId} onClick={() => chooseSupplier(String(s.id))}
                      className={cn("grid w-full grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.3fr)_2rem] items-center gap-3 px-3.5 py-2.5 text-left text-sm transition-colors", String(s.id) === supplierId ? "bg-brand/10" : "hover:bg-slate-50")}>
                      <span className="min-w-0"><span className="block truncate font-semibold text-slate-900">{s.name}</span>{s.owner && <span className="block truncate text-xs text-slate-500">{s.owner}</span>}</span>
                      <span className="truncate text-slate-700">{s.phone || <span className="text-slate-300">—</span>}</span>
                      <span className="line-clamp-2 break-words text-slate-600" title={s.cities ?? ""}>{s.cities || <span className="text-slate-300">—</span>}</span>
                      <span className="grid place-items-center">{String(s.id) === supplierId && <CheckCircle2 className="size-5 text-brand" aria-label="Selected" />}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        {errors.supplierId && <p role="alert" className="-mt-2 text-sm font-medium text-red-600">{errors.supplierId}</p>}

        {supplierId && (details.isPending ? <p ref={next} tabIndex={-1} className="text-sm text-slate-500 outline-none">Loading the supplier&rsquo;s vehicles and drivers…</p> : details.isError || !details.data ? <Banner text={errorText(details.error)} /> : (
          <div ref={next} tabIndex={-1} aria-label="Next step: vehicle and driver" className="grid gap-4 rounded-xl p-1 outline-none lg:grid-cols-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand lg:col-span-2">Next step · vehicle and driver for {data.suppliers.find((x) => String(x.id) === supplierId)?.name}</p>
            <PartsFields data={details.data} options={options} errors={errors} st={parts} />
            {supplierOnly && <p className="flex items-start gap-2 rounded-lg bg-sky-50 p-3 text-sm text-sky-900 ring-1 ring-sky-200 lg:col-span-2"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />With no vehicle or driver, only the supplier is allotted; the vehicle and driver details are still needed.</p>}
          </div>
        ))}
        <Banner text={save.isError && !Object.keys(errors).length ? errorText(save.error) : null} />
      </div>
      <Footer>
        <button type="button" className={btnOutline} onClick={onClose}>Close</button>
        <button type="button" className={btnPrimary} disabled={!supplierId || save.isPending || details.isPending} onClick={submit}>{save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}{supplierOnly ? `${re ? "Re-allot" : "Allot"} supplier only` : `${re ? "Re-allot" : "Allot"} supplier`}</button>
      </Footer>
    </>
  );
}

/** Take the allotment away: the booking goes back to Booked and its vehicle / supplier and driver are removed from it. */
export function ClearAllotmentDialog({ row, onClose }: { row: UpcomingRow; onClose: () => void }) {
  const save = useClearAllotment();
  return (
    <Modal open onClose={onClose} size="md" title="Clear allotment">
      <div className="space-y-4 p-5">
        <p className="flex items-start gap-3 rounded-xl bg-amber-50 p-3.5 text-sm text-amber-900 ring-1 ring-amber-200"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>The allotment of booking <b className="font-mono">{row.bookingNo}</b> ({row.supplier ?? "own vehicle"}{row.carNo ? `, ${row.carNo}` : ""}{row.driverName ? `, ${row.driverName}` : ""}) will be removed and the booking goes back to Booked.</span></p>
        <Banner text={save.isError ? errorText(save.error) : null} />
      </div>
      <Footer>
        <button type="button" className={btnOutline} onClick={onClose}>Keep allotment</button>
        <button type="button" disabled={save.isPending} onClick={() => save.mutate({ id: row.id }, { onSuccess: onClose })} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50">{save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}Clear allotment</button>
      </Footer>
    </Modal>
  );
}

/** Add (or change) the vehicle and driver of a booking that is allotted to a supplier. */
export function SupplierPartsDialog({ row, options, onClose, onDone }: { row: UpcomingRow; options: UpcomingOptions; onClose: () => void; onDone?: () => void }) {
  const q = useSupplierParts(row.id);
  return (
    <Modal open onClose={onClose} size="lg" title="Edit vehicle & driver">
      {q.isPending ? <p className="p-10 text-center text-sm text-slate-500">Loading the supplier&rsquo;s vehicles and drivers…</p>
        : q.isError || !q.data ? <><p role="alert" className="p-10 text-center text-sm font-medium text-red-600">{errorText(q.error)}</p><Footer><button type="button" className={btnOutline} onClick={onClose}>Close</button></Footer></>
        : <PartsForm row={row} options={options} data={q.data} onClose={onClose} onDone={onDone ?? onClose} />}
    </Modal>
  );
}
function PartsForm({ row, options, data, onClose, onDone }: { row: UpcomingRow; options: UpcomingOptions; data: SupplierParts; onClose: () => void; onDone: () => void }) {
  const st = usePartsState(data.vehicleTypeId, data.currentVehicleId ? String(data.currentVehicleId) : "", data.currentDriverId ? String(data.currentDriverId) : "");
  const save = useSetSupplierParts();
  const errors = fieldErrors(save.error);
  return (
    <>
      <div className="min-h-[22rem] space-y-4 p-5">
        <p className="text-sm text-slate-600">Booking <b className="font-mono">{row.bookingNo}</b> is allotted to <b className="text-slate-900">{data.supplier.name}</b>. Choose its vehicle and driver; both are required before the booking can be dispatched.</p>
        <div className="grid gap-4 lg:grid-cols-2"><PartsFields data={data} options={options} errors={errors} st={st} required /></div>
        <Banner text={save.isError && !Object.keys(errors).length ? errorText(save.error) : null} />
      </div>
      <Footer>
        <button type="button" className={btnOutline} onClick={onClose}>Close</button>
        <button type="button" className={btnPrimary} disabled={save.isPending || !st.vehicle || !st.driver} onClick={() => save.mutate({ id: row.id, ...st.body() }, { onSuccess: onDone })}>{save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}Save vehicle &amp; driver</button>
      </Footer>
    </>
  );
}
