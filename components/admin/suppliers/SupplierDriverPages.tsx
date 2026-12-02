"use client";

import Link from "next/link";
import { Can } from "@/components/admin/auth/Can";
import { Suspense } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Pencil, Phone, Plus, UserRound } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { SavedBanner } from "@/components/admin/ui/SavedBanner";
import { btnOutline, btnPrimary, btnSmall } from "@/components/admin/ui/buttons";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { useDriverSupplier, useSupplierDriver, type DriverRow } from "@/lib/admin/supplierDrivers";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { cn } from "@/lib/utils/cn";
import { initialsOf } from "@/lib/utils/format";
import { withRefs } from "@/lib/utils/idToken";
import { NotFound, Skeleton, SupplierBar } from "./SupplierBits";
import { SupplierDriverForm } from "./DriverForm";
import { SUPPLIERS_HREF } from "./SupplierForm";

const addRefs = withRefs("supplier-driver"); // each row gets `ref`, the encrypted id used in its Edit link
const pill = "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";

/** /admin/master/suppliers/[id]/drivers : every driver of one supplier (server-side paging, sorting and search: a supplier can have over a hundred). */
export function SupplierDriversPage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("supplier", token);
  const summary = useDriverSupplier(decoded.id);
  useBreadcrumbLabel(`${SUPPLIERS_HREF}/${token}`, summary.data?.supplier.name);

  if (decoded.status === "loading" || (decoded.status === "ready" && summary.isPending)) return <Skeleton />;
  if (decoded.status === "invalid" || summary.error || !summary.data || decoded.id === null) return <NotFound what="Supplier" error={decoded.status === "invalid" ? null : summary.error} backHref={SUPPLIERS_HREF} />;

  const columns: Column<DriverRow>[] = [
    {
      key: "name", header: "Driver", sortable: true, width: "sm:w-[36%]",
      cell: (r) => (
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand/10 text-sm font-bold text-brand" aria-hidden>{initialsOf(r.name) || <UserRound className="size-5" />}</span>
          <div className="min-w-0">
            <p className="truncate font-semibold text-slate-900">{r.name}</p>
            <p className="flex items-center gap-1.5 text-xs text-slate-500 sm:hidden"><Phone className="size-3" aria-hidden />{r.mobile}</p>
          </div>
        </div>
      ),
    },
    {
      key: "mobile", header: "Contact", sortable: true, hideBelow: "sm",
      cell: (r) => (
        <div className="space-y-0.5">
          <p className="flex items-center gap-2 text-slate-800"><Phone className="size-3.5 shrink-0 text-slate-400" aria-hidden />{r.mobile}</p>
          {r.mobile2 && <p className="pl-5 text-xs text-slate-500">{r.mobile2}</p>}
        </div>
      ),
    },
    { key: "status", header: "Status", sortable: true, width: "w-28", cell: (r) => <span className={cn(pill, r.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{r.active ? "Active" : "Inactive"}</span> },
    {
      key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-20 sm:w-28",
      cell: (r) => <div className="flex justify-end"><Can page="supplier-drivers" op="edit"><Link href={`${SUPPLIERS_HREF}/${token}/drivers/${r.ref}/edit`} prefetch={false} className={btnSmall} aria-label={`Edit driver ${r.name}`}><Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span></Link></Can></div>,
    },
  ];

  return (
    <>
      <PageHeader
        title="Supplier drivers"
        description="The drivers this supplier provides"
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={SUPPLIERS_HREF} className={btnOutline}><ArrowLeft className="size-4" /> Suppliers</Link>
            <Can page="supplier-drivers" op="add"><Link href={`${SUPPLIERS_HREF}/${token}/drivers/new`} prefetch={false} className={btnPrimary}><Plus className="size-4" /> Add driver</Link></Can>
          </div>
        }
      />
      <Suspense><SavedBanner messages={{ created: "Driver added successfully.", updated: "Driver saved." }} /></Suspense>
      <SupplierBar s={summary.data.supplier} />
      <ServerDataTable<DriverRow>
        queryKey={`supplier-drivers-${decoded.id}`}
        endpoint={`/suppliers/${decoded.id}/drivers`}
        transformRows={addRefs}
        columns={columns}
        rowKey={(r) => r.id}
        defaultSort="name"
        searchPlaceholder="Search by driver name or contact number…"
        emptyTitle="No drivers yet"
        emptyHint="Drivers you add for this supplier will appear here."
      />
    </>
  );
}

/** /admin/master/suppliers/[id]/drivers/new */
export function AddSupplierDriverPage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("supplier", token);
  const summary = useDriverSupplier(decoded.id);
  useBreadcrumbLabel(`${SUPPLIERS_HREF}/${token}`, summary.data?.supplier.name);
  if (decoded.status === "loading" || (decoded.status === "ready" && summary.isPending)) return <Skeleton />;
  if (decoded.status === "invalid" || summary.error || !summary.data || decoded.id === null) return <NotFound what="Supplier" error={decoded.status === "invalid" ? null : summary.error} backHref={SUPPLIERS_HREF} />;
  return (
    <>
      <PageHeader title="Add driver" description="A driver this supplier provides." />
      <SupplierBar s={summary.data.supplier} />
      <SupplierDriverForm supplierId={decoded.id} supplierToken={token} />
    </>
  );
}

/** /admin/master/suppliers/[id]/drivers/[driverId]/edit */
export function EditSupplierDriverPage() {
  const { id: token, driverId: driverToken } = useParams<{ id: string; driverId: string }>();
  const supplier = useDecodedId("supplier", token);
  const driver = useDecodedId("supplier-driver", driverToken);
  const { data, error, isPending } = useSupplierDriver(supplier.id, driver.id);
  useBreadcrumbLabel(`${SUPPLIERS_HREF}/${token}`, data?.supplier.name);
  useBreadcrumbLabel(`${SUPPLIERS_HREF}/${token}/drivers/${driverToken}`, data?.driver.name);
  const back = `${SUPPLIERS_HREF}/${token}/drivers`;
  if (supplier.status === "loading" || driver.status === "loading" || (supplier.status === "ready" && driver.status === "ready" && isPending)) return <Skeleton />;
  if (supplier.status === "invalid" || driver.status === "invalid" || error || !data || supplier.id === null) return <NotFound what="Driver" error={supplier.status === "invalid" || driver.status === "invalid" ? null : error} backHref={back} />;
  return (
    <>
      <PageHeader title="Edit driver" description={`${data.driver.name} · ${data.driver.mobile}`} />
      <SupplierBar s={data.supplier} />
      <SupplierDriverForm supplierId={supplier.id} supplierToken={token} driver={data.driver} />
    </>
  );
}
