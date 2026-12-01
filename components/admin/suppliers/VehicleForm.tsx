"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { CalendarClock, CircleAlert, Car, Loader2, Save, SlidersHorizontal } from "lucide-react";
import { FormField, FormSection, SearchableSelect, ToggleField, inputClass } from "@/components/admin/form/controls";
import { ApiError } from "@/lib/api/client";
import { useSaveVehicle, useVehicleFormOptions, type VehicleRow } from "@/lib/admin/supplierVehicles";
import { cn } from "@/lib/utils/cn";
import { SUPPLIERS_HREF } from "./SupplierForm";

type Errors = Partial<Record<"vehicleTypeId" | "vehicleNo" | "active", string>>;

/** ONE form for both screens. Add: `vehicle` is undefined. Edit: pass the saved vehicle (its type and number can both be corrected). The backend validates again. */
export function VehicleForm({ supplierId, supplierToken, vehicle }: { supplierId: number; supplierToken: string; vehicle?: Omit<VehicleRow, "ref"> }) {
  const router = useRouter();
  const editing = Boolean(vehicle);
  const options = useVehicleFormOptions(supplierId, vehicle?.id ?? 0);
  const save = useSaveVehicle(supplierId, vehicle?.id);
  const opts = options.data;
  const formRef = useRef<HTMLFormElement>(null);
  const backHref = `${SUPPLIERS_HREF}/${supplierToken}/vehicles`;

  const [vehicleTypeId, setVehicleTypeId] = useState(vehicle ? String(vehicle.vehicleTypeId) : "");
  const [vehicleNo, setVehicleNo] = useState(vehicle?.vehicleNo ?? "");
  const [active, setActive] = useState(vehicle?.active ?? true);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const clear = (...keys: (keyof Errors)[]) => setErrors((e) => { const n = { ...e }; for (const k of keys) delete n[k]; return n; });

  const typeOptions = useMemo(() => (opts?.vehicleTypes ?? []).map((t) => ({ value: String(t.id), label: t.name })), [opts]);

  function validate(): Errors {
    const e: Errors = {};
    if (!vehicleTypeId) e.vehicleTypeId = "Select the vehicle type.";
    if (!vehicleNo.trim()) e.vehicleNo = "Enter the vehicle number.";
    else if (!(vehicle && vehicle.vehicleNo === vehicleNo) && (vehicleNo.length < 4 || vehicleNo.length > 12)) e.vehicleNo = "Vehicle number must be 4-12 characters.";
    return e;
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
    try {
      await save.mutateAsync({ vehicleTypeId, vehicleNo, active: active ? "1" : "0" });
      router.push(`${backHref}?saved=${editing ? "updated" : "created"}`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(err.fields as Errors); focusFirst(err.fields as Errors); setFormError("Please correct the highlighted fields."); }
      else setFormError(err instanceof Error ? err.message : "Could not save. Please try again.");
    }
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5 pb-24">
      {formError && <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}</div>}
      {options.isError && <div role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-200">Could not load vehicle types. Reload the page to try again.</div>}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <FormSection icon={<Car className="size-5" />} title="Vehicle" description="The car this supplier provides.">
          <FormField label="Vehicle type" required error={errors.vehicleTypeId} className="sm:col-span-2">
            {(a) => <SearchableSelect {...a} name="vehicleTypeId" value={vehicleTypeId} onChange={(v) => { setVehicleTypeId(v); clear("vehicleTypeId", "vehicleNo"); }} options={typeOptions} placeholder={opts ? "Select vehicle type" : "Loading…"} searchPlaceholder="Search vehicle type…" disabled={!opts} error={errors.vehicleTypeId} />}
          </FormField>
          <FormField label="Vehicle number" required error={errors.vehicleNo} className="sm:col-span-2" hint="The full registration number, e.g. WB04G1234 (4 to 12 characters). The last 4 digits alone are accepted too.">
            {(a) => <input {...a} name="vehicleNo" value={vehicleNo} onChange={(e) => { setVehicleNo(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 12)); clear("vehicleNo"); }} maxLength={12} placeholder="e.g. WB04G1234" className={cn(inputClass(errors.vehicleNo), "font-mono uppercase tracking-wider")} autoComplete="off" autoFocus={!editing} />}
          </FormField>
        </FormSection>

        <FormSection icon={<SlidersHorizontal className="size-5" />} title="Availability" description="Whether the vehicle can be allotted to new duties.">
          <div className="sm:col-span-2"><ToggleField name="active" label="Active" description="Inactive vehicles stay saved but cannot be allotted." checked={active} onChange={(v) => { setActive(v); clear("active"); }} onLabel="Active" offLabel="Inactive" error={errors.active} /></div>
        </FormSection>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="hidden items-center gap-2 text-xs text-slate-500 sm:flex"><CalendarClock className="size-3.5" aria-hidden /><span><span className="text-red-500">*</span> Required fields</span></p>
          <div className="ml-auto flex items-center gap-3">
            <button type="button" onClick={() => router.push(backHref)} disabled={save.isPending} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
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
