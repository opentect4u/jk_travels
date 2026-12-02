"use client";

import Link from "next/link";
import { Can } from "@/components/admin/auth/Can";
import { Suspense } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Car, Pencil, Plus } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { SavedBanner } from "@/components/admin/ui/SavedBanner";
import { btnOutline, btnPrimary, btnSmall } from "@/components/admin/ui/buttons";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { useVehicle, useVehicleFormOptions, type VehicleRow } from "@/lib/admin/supplierVehicles";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { cn } from "@/lib/utils/cn";
import { withRefs } from "@/lib/utils/idToken";
import { NotFound, Skeleton, SupplierBar } from "./SupplierBits";
import { SUPPLIERS_HREF } from "./SupplierForm";
import { VehicleForm } from "./VehicleForm";

const addRefs = withRefs("supplier-vehicle"); // each row gets `ref`, the encrypted id used in its Edit link
const pill = "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";

/** /admin/master/suppliers/[id]/vehicles : every vehicle of one supplier (server-side paging, sorting and search: a supplier can have over a hundred). */
export function VehiclesPage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("supplier", token);
  const options = useVehicleFormOptions(decoded.id);
  useBreadcrumbLabel(`${SUPPLIERS_HREF}/${token}`, options.data?.supplier.name);

  if (decoded.status === "loading" || (decoded.status === "ready" && options.isPending)) return <Skeleton />;
  if (decoded.status === "invalid" || options.error || !options.data || decoded.id === null) return <NotFound what="Supplier" error={decoded.status === "invalid" ? null : options.error} backHref={SUPPLIERS_HREF} />;

  const columns: Column<VehicleRow>[] = [
    {
      key: "vehicleNo", header: "Vehicle number", sortable: true, width: "sm:w-[34%]",
      cell: (r) => (
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand" aria-hidden><Car className="size-5" /></span>
          <div className="min-w-0">
            <p className="truncate font-mono text-sm font-bold tracking-wider text-slate-900">{r.vehicleNo}</p>
            <p className="truncate text-xs text-slate-500 sm:hidden">{r.vehicleType}</p>
          </div>
        </div>
      ),
    },
    { key: "vehicleType", header: "Vehicle type", sortable: true, hideBelow: "sm", cell: (r) => <span className="text-slate-800">{r.vehicleType}</span> },
    { key: "status", header: "Status", sortable: true, width: "w-28", cell: (r) => <span className={cn(pill, r.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{r.active ? "Active" : "Inactive"}</span> },
    {
      key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-20 sm:w-28",
      cell: (r) => <div className="flex justify-end"><Can page="supplier-vehicles" op="edit"><Link href={`${SUPPLIERS_HREF}/${token}/vehicles/${r.ref}/edit`} prefetch={false} className={btnSmall} aria-label={`Edit vehicle ${r.vehicleNo}`}><Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span></Link></Can></div>,
    },
  ];

  return (
    <>
      <PageHeader
        title="Supplier vehicles"
        description="The cars this supplier provides, by vehicle type and registration number"
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={SUPPLIERS_HREF} className={btnOutline}><ArrowLeft className="size-4" /> Suppliers</Link>
            <Can page="supplier-vehicles" op="add"><Link href={`${SUPPLIERS_HREF}/${token}/vehicles/new`} prefetch={false} className={btnPrimary}><Plus className="size-4" /> Add vehicle</Link></Can>
          </div>
        }
      />
      <Suspense><SavedBanner messages={{ created: "Vehicle added successfully.", updated: "Vehicle saved." }} /></Suspense>
      <SupplierBar s={options.data.supplier} />
      <ServerDataTable<VehicleRow>
        queryKey={`supplier-vehicles-${decoded.id}`}
        endpoint={`/suppliers/${decoded.id}/vehicles`}
        transformRows={addRefs}
        columns={columns}
        rowKey={(r) => r.id}
        defaultSort="vehicleNo"
        searchPlaceholder="Search by vehicle number or type…"
        emptyTitle="No vehicles yet"
        emptyHint="Vehicles you add for this supplier will appear here."
      />
    </>
  );
}

/** /admin/master/suppliers/[id]/vehicles/new */
export function AddVehiclePage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("supplier", token);
  const options = useVehicleFormOptions(decoded.id);
  useBreadcrumbLabel(`${SUPPLIERS_HREF}/${token}`, options.data?.supplier.name);
  if (decoded.status === "loading" || (decoded.status === "ready" && options.isPending)) return <Skeleton />;
  if (decoded.status === "invalid" || options.error || !options.data || decoded.id === null) return <NotFound what="Supplier" error={decoded.status === "invalid" ? null : options.error} backHref={SUPPLIERS_HREF} />;
  return (
    <>
      <PageHeader title="Add vehicle" description="A car this supplier provides." />
      <SupplierBar s={options.data.supplier} />
      <VehicleForm supplierId={decoded.id} supplierToken={token} />
    </>
  );
}

/** /admin/master/suppliers/[id]/vehicles/[vehicleId]/edit */
export function EditVehiclePage() {
  const { id: token, vehicleId: vehicleToken } = useParams<{ id: string; vehicleId: string }>();
  const supplier = useDecodedId("supplier", token);
  const vehicle = useDecodedId("supplier-vehicle", vehicleToken);
  const { data, error, isPending } = useVehicle(supplier.id, vehicle.id);
  useBreadcrumbLabel(`${SUPPLIERS_HREF}/${token}`, data?.supplier.name);
  useBreadcrumbLabel(`${SUPPLIERS_HREF}/${token}/vehicles/${vehicleToken}`, data?.vehicle.vehicleNo);
  const back = `${SUPPLIERS_HREF}/${token}/vehicles`;
  if (supplier.status === "loading" || vehicle.status === "loading" || (supplier.status === "ready" && vehicle.status === "ready" && isPending)) return <Skeleton />;
  if (supplier.status === "invalid" || vehicle.status === "invalid" || error || !data || supplier.id === null) return <NotFound what="Vehicle" error={supplier.status === "invalid" || vehicle.status === "invalid" ? null : error} backHref={back} />;
  return (
    <>
      <PageHeader title="Edit vehicle" description={`${data.vehicle.vehicleNo} · ${data.vehicle.vehicleType}`} />
      <SupplierBar s={data.supplier} />
      <VehicleForm supplierId={supplier.id} supplierToken={token} vehicle={data.vehicle} />
    </>
  );
}
