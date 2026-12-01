"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { CarFront, CircleAlert, FileCheck2, Loader2, Save, SlidersHorizontal } from "lucide-react";
import { FormField, FormSection, PreviewFileField, SearchableSelect, ToggleField, inputClass } from "@/components/admin/form/controls";
import { VehicleDocuments } from "./VehicleDocuments";
import { ValidityPill } from "@/components/admin/ui/StatusPill";
import { ApiError } from "@/lib/api/client";
import { DOC_FIELD, fetchVehicleFile, useSaveVehicle, useVehicleFormOptions, type DocKey, type VehicleDetail, type VehicleFileKind } from "@/lib/admin/vehicles";
import { cn } from "@/lib/utils/cn";
import { validityOf } from "@/lib/utils/format";

export const VEHICLES_HREF = "/admin/master/vehicles";

const DOC_KEYS: DocKey[] = ["rc", "roadTax", "pollution", "cf", "insurance", "permit"];
const DOC_LABEL: Record<DocKey, string> = { rc: "RC", roadTax: "Road tax", pollution: "Pollution", cf: "CF", insurance: "Insurance", permit: "Road permit" };
const KINDS: VehicleFileKind[] = ["image", ...DOC_KEYS];
const DECIMAL = /^\d{1,3}(\.\d{1,2})?$/;
const today = () => new Date().toISOString().slice(0, 10);

type DocDates = Record<(typeof DOC_FIELD)[DocKey], string>;
interface Values extends DocDates {
  ownerName: string; carNo: string; chassisNo: string; engineNo: string; regDate: string; vehicleTypeId: string; fuelTypeId: string;
  kmplFrom: string; kmplTo: string; driverId: string; active: boolean; branchId: string;
}
type Errors = Partial<Record<keyof Values | VehicleFileKind, string>>;

const BLANK: Values = {
  ownerName: "", carNo: "", chassisNo: "", engineNo: "", regDate: "", vehicleTypeId: "", fuelTypeId: "", kmplFrom: "", kmplTo: "", driverId: "", active: true, branchId: "",
  rcUpto: "", roadTaxUpto: "", pollutionUpto: "", cfUpto: "", insuranceUpto: "", permitUpto: "",
};
const fromVehicle = (v: VehicleDetail): Values => ({
  ownerName: v.ownerName, carNo: v.carNo, chassisNo: v.chassisNo, engineNo: v.engineNo, regDate: v.regDate, vehicleTypeId: String(v.vehicleTypeId), fuelTypeId: String(v.fuelTypeId),
  kmplFrom: v.kmplFrom, kmplTo: v.kmplTo, driverId: v.driverId ? String(v.driverId) : "", active: v.active, branchId: String(v.branchId),
  rcUpto: v.rcUpto, roadTaxUpto: v.roadTaxUpto, pollutionUpto: v.pollutionUpto, cfUpto: v.cfUpto, insuranceUpto: v.insuranceUpto, permitUpto: v.permitUpto,
});

/**
 * ONE form for both screens. Add: `vehicle` is undefined and every field starts blank. Edit: pass the saved vehicle, every field is pre-filled and
 * saved files are previewed. The photo is required when adding (afterwards it can only be replaced). The backend validates again.
 */
export function VehicleForm({ vehicle }: { vehicle?: VehicleDetail }) {
  const router = useRouter();
  const editing = Boolean(vehicle);
  const options = useVehicleFormOptions();
  const save = useSaveVehicle(vehicle?.id);
  const opts = options.data;
  const formRef = useRef<HTMLFormElement>(null);

  const [values, setValues] = useState<Values>(vehicle ? fromVehicle(vehicle) : BLANK);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [files, setFiles] = useState<Partial<Record<VehicleFileKind, File | null>>>({});
  const [removed, setRemoved] = useState<Partial<Record<VehicleFileKind, boolean>>>({});

  const set = (patch: Partial<Values>) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((e) => { const next = { ...e }; for (const k of Object.keys(patch)) delete next[k as keyof Errors]; return next; });
  };

  const locked = Boolean(opts?.branchLocked);
  const branch = locked ? String(opts?.activeBranchId ?? "") : values.branchId;
  const branchOptions = useMemo(() => (opts?.branches ?? []).map((b) => ({ value: String(b.id), label: `${b.name} (${b.code})` })), [opts]);

  // types and drivers narrowed to the chosen branch (a global type, branchId 0, fits everywhere); the saved choice is always kept visible
  const typeOptions = useMemo(() => {
    const list = (opts?.vehicleTypes ?? []).filter((t) => t.branchId === 0 || String(t.branchId) === branch).map((t) => ({ value: String(t.id), label: t.name.trim() }));
    if (vehicle && values.vehicleTypeId === String(vehicle.vehicleTypeId) && !list.some((o) => o.value === values.vehicleTypeId)) list.unshift({ value: values.vehicleTypeId, label: vehicle.vehicleType?.trim() ?? "Current type" });
    return list;
  }, [opts, branch, vehicle, values.vehicleTypeId]);
  const driverOptions = useMemo(() => {
    const list = (opts?.drivers ?? []).filter((d) => String(d.branchId) === branch).map((d) => ({ value: String(d.id), label: `${d.name} · ${d.mobile}` }));
    if (vehicle?.driverId && values.driverId === String(vehicle.driverId) && !list.some((o) => o.value === values.driverId)) list.unshift({ value: values.driverId, label: vehicle.driverName ?? "Current driver" });
    return [{ value: "", label: "— No driver —" }, ...list];
  }, [opts, branch, vehicle, values.driverId]);
  const fuelOptions = useMemo(() => (opts?.fuelTypes ?? []).map((f) => ({ value: String(f.id), label: f.name })), [opts]);

  const loaders = useMemo(() => {
    const has: Record<VehicleFileKind, boolean> = { image: vehicle?.hasImage ?? false, rc: vehicle?.hasRc ?? false, roadTax: vehicle?.hasRoadTax ?? false, pollution: vehicle?.hasPollution ?? false, cf: vehicle?.hasCf ?? false, insurance: vehicle?.hasInsurance ?? false, permit: vehicle?.hasPermit ?? false };
    return Object.fromEntries(KINDS.map((k) => [k, vehicle && has[k] ? () => fetchVehicleFile(vehicle.id, k) : null])) as Record<VehicleFileKind, (() => Promise<Blob>) | null>;
  }, [vehicle]);

  const pickFile = (kind: VehicleFileKind, file: File | null) => {
    const spec = opts?.files[kind];
    if (file && spec) {
      const ext = `.${file.name.split(".").pop()?.toLowerCase()}`;
      if (!spec.extensions.includes(ext)) return setErrors((e) => ({ ...e, [kind]: `Only ${spec.extensions.map((x) => x.slice(1).toUpperCase()).join(", ")} files are allowed.` }));
      if (file.size > spec.maxBytes) return setErrors((e) => ({ ...e, [kind]: `File is larger than ${Math.round((spec.maxBytes / 1048576) * 10) / 10} MB.` }));
    }
    setErrors((e) => { const n = { ...e }; delete n[kind]; return n; });
    setFiles((f) => ({ ...f, [kind]: file }));
  };
  const accept = (kind: VehicleFileKind) => (opts?.files[kind].extensions ?? [".pdf", ".jpg", ".jpeg", ".png", ".webp"]).join(",");
  const sizeHint = (kind: VehicleFileKind) => (opts ? `${opts.files[kind].extensions.map((x) => x.slice(1).toUpperCase()).join(", ")} · up to ${Math.round((opts.files[kind].maxBytes / 1048576) * 10) / 10} MB` : undefined);

  /** Unchanged legacy values are not re-checked (old records may hold values that would not pass today's rules). */
  const changed = (key: keyof VehicleDetail, value: string) => !vehicle || String(vehicle[key] ?? "") !== value;

  function validate(): Errors {
    const e: Errors = {};
    const need = (k: keyof Values, msg: string) => { if (!String(values[k]).trim()) e[k] = msg; };
    need("ownerName", "Enter the owner's name."); need("carNo", "Enter the registration number."); need("chassisNo", "Enter the chassis number."); need("engineNo", "Enter the engine number.");
    need("regDate", "Enter the registration date."); need("vehicleTypeId", "Select the vehicle type."); need("fuelTypeId", "Select the fuel type."); need("kmplFrom", "Enter KMPL from."); need("kmplTo", "Enter KMPL to.");
    if (!editing) for (const k of DOC_KEYS) need(DOC_FIELD[k], `Enter the ${DOC_LABEL[k].toLowerCase()} valid-up-to date.`);
    const car = values.carNo.replace(/\s/g, "").toUpperCase();
    if (car && changed("carNo", car) && !/^[A-Z0-9]{4,15}$/.test(car)) e.carNo = "Use letters and digits only (4-15 characters), e.g. WB06AB1234.";
    if (values.regDate && changed("regDate", values.regDate) && values.regDate > today()) e.regDate = "Registration date cannot be in the future.";
    for (const [k, label] of [["kmplFrom", "KMPL from"], ["kmplTo", "KMPL to"]] as const) if (values[k] && changed(k, values[k]) && !DECIMAL.test(values[k])) e[k] = `${label} must be a number (up to 2 decimals).`;
    if (!e.kmplFrom && !e.kmplTo && values.kmplFrom && values.kmplTo && Number(values.kmplFrom) > Number(values.kmplTo)) e.kmplTo = "KMPL to must not be smaller than KMPL from.";
    if (!locked && !values.branchId) e.branchId = "Select the branch this vehicle belongs to.";
    if (!editing && !files.image) e.image = "Upload the vehicle's photo.";
    return { ...e, ...Object.fromEntries(KINDS.filter((k) => errors[k] && !e[k]).map((k) => [k, errors[k]])) };
  }

  const focusFirst = (e: Errors) => {
    const first = Object.keys(e)[0];
    if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  };

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (save.isPending) return;
    setFormError(null);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return focusFirst(e);

    const body = new FormData();
    const text: Record<string, string> = {
      ownerName: values.ownerName.trim(), carNo: values.carNo.replace(/\s/g, "").toUpperCase(), chassisNo: values.chassisNo.trim().toUpperCase(), engineNo: values.engineNo.trim().toUpperCase(),
      regDate: values.regDate, vehicleTypeId: values.vehicleTypeId, fuelTypeId: values.fuelTypeId, kmplFrom: values.kmplFrom, kmplTo: values.kmplTo, driverId: values.driverId,
      active: values.active ? "1" : "0", ...(editing ? {} : Object.fromEntries(DOC_KEYS.map((k) => [DOC_FIELD[k], values[DOC_FIELD[k]]]))),
    };
    for (const [k, v] of Object.entries(text)) body.append(k, v);
    if (!locked) body.append("branchId", values.branchId);
    for (const kind of editing ? (["image"] as VehicleFileKind[]) : KINDS) { // when editing, documents are managed in the document history, not here
      const f = files[kind];
      if (f) body.append(kind, f);
    }
    try {
      await save.mutateAsync(body);
      router.push(`${VEHICLES_HREF}?saved=${editing ? "updated" : "created"}`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(err.fields as Errors); focusFirst(err.fields as Errors); setFormError("Please correct the highlighted fields."); }
      else setFormError(err instanceof Error ? err.message : "Could not save. Please try again.");
    }
  }

  const fileField = (kind: VehicleFileKind, label: string, shape: "photo" | "document", extra: { required?: boolean; canRemove?: boolean } = {}) => (
    <PreviewFileField
      label={label} required={extra.required} shape={shape} accept={accept(kind)} file={files[kind] ?? null} onFile={(f) => pickFile(kind, f)}
      loadExisting={loaders[kind]} cacheKey={`vehicle:${vehicle?.id ?? "new"}:${kind}`} removed={Boolean(removed[kind])} onRemoveExisting={(r) => setRemoved((x) => ({ ...x, [kind]: r }))}
      canRemove={extra.canRemove ?? true} error={errors[kind]} hint={sizeHint(kind)}
    />
  );

  const branchChosen = Boolean(branch);

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5 pb-24">
      {formError && <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}</div>}
      {options.isError && <div role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-200">Could not load the vehicle types, drivers and branches. Reload the page to try again.</div>}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="space-y-5">
          <FormSection icon={<CarFront className="size-5" />} title="Vehicle details" description="What the vehicle is and who owns it.">
            <FormField label="Registration no." required error={errors.carNo} hint="Letters and digits, e.g. WB06AB1234. Must be unique.">
              {(a) => <input {...a} name="carNo" value={values.carNo} onChange={(e) => set({ carNo: e.target.value.toUpperCase().replace(/[^A-Z0-9 ]/g, "").slice(0, 15) })} maxLength={15} placeholder="WB06AB1234" className={cn(inputClass(errors.carNo), "font-mono uppercase tracking-wide")} autoComplete="off" autoFocus={!editing} />}
            </FormField>
            <FormField label="Registration date" required error={errors.regDate}>
              {(a) => <input {...a} name="regDate" type="date" max={today()} value={values.regDate} onChange={(e) => set({ regDate: e.target.value })} className={inputClass(errors.regDate)} />}
            </FormField>
            <FormField label="Owner name" required error={errors.ownerName} className="sm:col-span-2">
              {(a) => <input {...a} name="ownerName" value={values.ownerName} onChange={(e) => set({ ownerName: e.target.value })} maxLength={100} placeholder="e.g. JK Travels" className={inputClass(errors.ownerName)} autoComplete="off" />}
            </FormField>
            <FormField label="Chassis no." required error={errors.chassisNo}>
              {(a) => <input {...a} name="chassisNo" value={values.chassisNo} onChange={(e) => set({ chassisNo: e.target.value.toUpperCase() })} maxLength={30} className={cn(inputClass(errors.chassisNo), "font-mono uppercase tracking-wide")} autoComplete="off" />}
            </FormField>
            <FormField label="Engine no." required error={errors.engineNo}>
              {(a) => <input {...a} name="engineNo" value={values.engineNo} onChange={(e) => set({ engineNo: e.target.value.toUpperCase() })} maxLength={30} className={cn(inputClass(errors.engineNo), "font-mono uppercase tracking-wide")} autoComplete="off" />}
            </FormField>
            <FormField label="Vehicle type" required error={errors.vehicleTypeId} hint={!branchChosen ? "Select the branch first." : undefined}>
              {(a) => <SearchableSelect {...a} name="vehicleTypeId" value={values.vehicleTypeId} onChange={(v) => set({ vehicleTypeId: v })} options={typeOptions} placeholder={opts ? "Select vehicle type" : "Loading…"} searchPlaceholder="Search vehicle type…" emptyText="No vehicle types for this branch" disabled={!opts || !branchChosen} error={errors.vehicleTypeId} />}
            </FormField>
            <FormField label="Fuel type" required error={errors.fuelTypeId}>
              {(a) => <SearchableSelect {...a} name="fuelTypeId" value={values.fuelTypeId} onChange={(v) => set({ fuelTypeId: v })} options={fuelOptions} placeholder={opts ? "Select fuel type" : "Loading…"} searchPlaceholder="Search fuel type…" disabled={!opts} error={errors.fuelTypeId} />}
            </FormField>
            <FormField label="KMPL from" required error={errors.kmplFrom} hint="Lowest mileage (km per litre)">
              {(a) => <input {...a} name="kmplFrom" inputMode="decimal" value={values.kmplFrom} onChange={(e) => set({ kmplFrom: e.target.value.replace(/[^\d.]/g, "").slice(0, 6) })} placeholder="e.g. 12" className={inputClass(errors.kmplFrom)} autoComplete="off" />}
            </FormField>
            <FormField label="KMPL to" required error={errors.kmplTo} hint="Highest mileage">
              {(a) => <input {...a} name="kmplTo" inputMode="decimal" value={values.kmplTo} onChange={(e) => set({ kmplTo: e.target.value.replace(/[^\d.]/g, "").slice(0, 6) })} placeholder="e.g. 15.5" className={inputClass(errors.kmplTo)} autoComplete="off" />}
            </FormField>
            <FormField label="Driver" error={errors.driverId} className="sm:col-span-2" hint={!branchChosen ? "Select the branch first." : "Optional. Only drivers of this vehicle's branch are listed."}>
              {(a) => <SearchableSelect {...a} name="driverId" value={values.driverId} onChange={(v) => set({ driverId: v })} options={driverOptions} placeholder="— No driver —" searchPlaceholder="Search driver…" emptyText="No drivers in this branch" disabled={!opts || !branchChosen} error={errors.driverId} />}
            </FormField>
            <div className="sm:col-span-2">{fileField("image", "Vehicle photo", "photo", { required: true, canRemove: false })}</div>
          </FormSection>

          <FormSection icon={<SlidersHorizontal className="size-5" />} title="Availability" description="Branch and whether the vehicle can be allotted.">
            <div className="sm:col-span-2"><ToggleField name="active" label="Active" description="Inactive vehicles cannot be allotted to new bookings." checked={values.active} onChange={(v) => set({ active: v })} onLabel="Active" offLabel="Inactive" error={errors.active} /></div>
            <FormField label="Branch" required error={errors.branchId} className="sm:col-span-2" hint={locked ? "You are working inside one branch, so the vehicle belongs to it. Switch to Global to choose another branch." : "The branch the vehicle belongs to."}>
              {(a) => (
                <SearchableSelect
                  {...a} name="branchId" value={branch}
                  onChange={(v) => set({ branchId: v, vehicleTypeId: "", driverId: "" })} // a type / driver of another branch no longer fits
                  options={branchOptions} placeholder={opts ? "Select branch" : "Loading…"} searchPlaceholder="Search branch…" disabled={!opts || locked} error={errors.branchId}
                />
              )}
            </FormField>
          </FormSection>
        </div>

        {vehicle ? (
          <FormSection icon={<FileCheck2 className="size-5" />} title="Documents & validity" description="The current document of each type, with older ones kept in the history. Changes here are saved straight away.">
            <div className="sm:col-span-2"><VehicleDocuments vehicleId={vehicle.id} files={opts?.files} /></div>
          </FormSection>
        ) : (
        <FormSection icon={<FileCheck2 className="size-5" />} title="Documents & validity" description="Each document has a valid-up-to date; a copy is optional. Later renewals are added from the vehicle's Edit page.">
          {DOC_KEYS.map((k) => {
            const field = DOC_FIELD[k];
            const status = validityOf(values[field], opts?.expiryWarnDays ?? 30);
            return (
              <div key={k} className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 sm:col-span-2">
                <div className="mb-3 flex items-center justify-between gap-2"><h3 className="text-sm font-bold text-slate-900">{DOC_LABEL[k]}</h3>{status && <ValidityPill status={status} />}</div>
                <div className="grid gap-4 sm:grid-cols-[minmax(0,13rem)_1fr]">
                  <FormField label="Valid up to" required error={errors[field]}>
                    {(a) => <input {...a} name={field} type="date" value={values[field]} onChange={(e) => set({ [field]: e.target.value } as Partial<Values>)} className={inputClass(errors[field])} />}
                  </FormField>
                  {fileField(k, `${DOC_LABEL[k]} copy`, "document")}
                </div>
              </div>
            );
          })}
        </FormSection>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="hidden text-xs text-slate-500 sm:block"><span className="text-red-500">*</span> Required fields</p>
          <div className="ml-auto flex items-center gap-3">
            <button type="button" onClick={() => router.push(VEHICLES_HREF)} disabled={save.isPending} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={save.isPending || !opts} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {save.isPending ? "Saving…" : editing ? "Save changes" : "Add vehicle"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
