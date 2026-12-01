"use client";

import { useCallback } from "react";
import { CalendarDays, CarFront, FileCheck2, FileX2, Fuel, History, MapPin, ShieldCheck, UserRound } from "lucide-react";
import { BrandLogo } from "@/components/admin/ui/BrandLogo";
import { Block, Row } from "@/components/admin/ui/ProfileParts";
import { VehicleDocuments } from "./VehicleDocuments";
import { ValidityPill } from "@/components/admin/ui/StatusPill";
import { DOC_FIELD, fetchVehicleFile, openVehicleFile, type DocKey, type VehicleDetail } from "@/lib/admin/vehicles";
import { useBlobUrl } from "@/lib/admin/useBlobUrl";
import { cn } from "@/lib/utils/cn";
import { formatDate, validityOf } from "@/lib/utils/format";

const DOCS: { key: DocKey; label: string; has: (v: VehicleDetail) => boolean }[] = [
  { key: "rc", label: "RC", has: (v) => v.hasRc },
  { key: "roadTax", label: "Road tax", has: (v) => v.hasRoadTax },
  { key: "pollution", label: "Pollution", has: (v) => v.hasPollution },
  { key: "cf", label: "CF", has: (v) => v.hasCf },
  { key: "insurance", label: "Insurance", has: (v) => v.hasInsurance },
  { key: "permit", label: "Road permit", has: (v) => v.hasPermit },
];

function VehiclePhoto({ vehicle }: { vehicle: VehicleDetail }) {
  const load = useCallback(() => fetchVehicleFile(vehicle.id, "image"), [vehicle.id]);
  const img = useBlobUrl(vehicle.hasImage ? load : null, `vehicle:${vehicle.id}:image`);
  return img.status === "ready" && img.url && img.type.startsWith("image/") ? (
    // eslint-disable-next-line @next/next/no-img-element -- a temporary blob URL cannot go through next/image
    <img src={img.url} alt={vehicle.carNo} className="h-24 w-36 shrink-0 rounded-xl object-cover ring-1 ring-slate-200" />
  ) : (
    <span className="grid h-24 w-36 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand ring-1 ring-slate-200"><CarFront className="size-10" aria-hidden /></span>
  );
}

/** All details of one vehicle, laid out for the screen (dialog) and for paper (letterhead with the logo, one A4 page). */
export function VehicleProfile({ vehicle }: { vehicle: VehicleDetail }) {
  return (
    <article className="bg-slate-50 p-5 print:bg-white print:p-0">
      <div className="mb-4 hidden items-center justify-between border-b-2 border-slate-800 pb-3 print:flex">
        <BrandLogo />
        <div className="text-right"><p className="text-lg font-bold text-slate-900">Vehicle Details</p><p className="text-xs text-slate-500">Printed on {formatDate(new Date().toISOString().slice(0, 10))}</p></div>
      </div>

      <header className="print-avoid-break mb-4 flex flex-wrap items-center gap-5 rounded-xl border border-slate-200 bg-white p-4 print:border-slate-300">
        <VehiclePhoto vehicle={vehicle} />
        <div className="min-w-0 flex-1">
          <h3 className="font-mono text-2xl font-bold tracking-wider text-slate-900">{vehicle.carNo}</h3>
          <p className="mt-0.5 text-sm text-slate-600">{vehicle.vehicleType?.trim()} · {vehicle.fuelType} · {vehicle.branchName ?? "—"}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className={cn("rounded-full px-2.5 py-1", vehicle.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{vehicle.active ? "Active" : "Inactive"}</span>
            <ValidityPill status={vehicle.docStatus} />
            <span className="text-slate-500">{vehicle.docStatus === "valid" ? "All documents valid" : vehicle.docStatus === "expiring" ? "A document is expiring soon" : "A document has expired"}</span>
          </div>
        </div>
      </header>

      <div className="grid gap-4 md:grid-cols-2 print:grid-cols-2">
        <Block title="Vehicle" icon={<CarFront className="size-4" />}>
          <Row label="Owner">{vehicle.ownerName}</Row>
          <Row icon={<CalendarDays className="size-4" />} label="Registration date">{formatDate(vehicle.regDate)}</Row>
          <Row label="Chassis no."><span className="font-mono tracking-wide">{vehicle.chassisNo}</span></Row>
          <Row label="Engine no."><span className="font-mono tracking-wide">{vehicle.engineNo}</span></Row>
        </Block>

        <Block title="Usage" icon={<Fuel className="size-4" />}>
          <Row icon={<Fuel className="size-4" />} label="Fuel type">{vehicle.fuelType}</Row>
          <Row label="Mileage (KMPL)">{vehicle.kmplFrom && vehicle.kmplTo ? `${vehicle.kmplFrom} – ${vehicle.kmplTo} km per litre` : ""}</Row>
          <Row icon={<UserRound className="size-4" />} label="Driver">{vehicle.driverName ? `${vehicle.driverName}${vehicle.driverMobile ? ` · ${vehicle.driverMobile}` : ""}` : ""}</Row>
          <Row icon={<MapPin className="size-4" />} label="Branch">{vehicle.branchName}</Row>
        </Block>

        <Block title="Documents & validity" icon={<ShieldCheck className="size-4" />} className="md:col-span-2 print:col-span-2">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="text-[11px] font-bold uppercase tracking-wider text-slate-500"><th className="py-2 pr-4">Document</th><th className="py-2 pr-4">Valid up to</th><th className="py-2 pr-4">Status</th><th className="py-2">Copy</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {DOCS.map((d) => {
                  const date = vehicle[DOC_FIELD[d.key]];
                  const status = validityOf(date);
                  return (
                    <tr key={d.key} className="print-avoid-break">
                      <td className="py-2.5 pr-4 font-semibold text-slate-900">{d.label}</td>
                      <td className="py-2.5 pr-4 text-slate-800">{formatDate(date)}</td>
                      <td className="py-2.5 pr-4">{status && <ValidityPill status={status} />}</td>
                      <td className="py-2.5">
                        {d.has(vehicle) ? (
                          <>
                            <span className="hidden items-center gap-1 text-xs font-semibold text-emerald-700 print:inline-flex"><FileCheck2 className="size-3.5" />Attached</span>
                            <button type="button" onClick={() => openVehicleFile(vehicle.id, d.key).catch(() => undefined)} className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline print:hidden"><FileCheck2 className="size-3.5" />View copy</button>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-400"><FileX2 className="size-3.5" />No copy</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Block>

        <Block title="Document history" icon={<History className="size-4" />} className="md:col-span-2 print:hidden">
          <VehicleDocuments vehicleId={vehicle.id} canManage={false} />
        </Block>
      </div>
    </article>
  );
}
