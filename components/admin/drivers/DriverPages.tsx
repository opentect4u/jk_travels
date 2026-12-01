"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { SearchX } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline } from "@/components/admin/ui/buttons";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { ApiError } from "@/lib/api/client";
import { useDriver } from "@/lib/admin/drivers";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { DRIVERS_HREF, DriverForm } from "./DriverForm";

/** /admin/master/drivers/new */
export function AddDriverPage() {
  return (
    <>
      <PageHeader title="Add driver" description="Fill in the details of the new driver. Photo and driving licence are required." />
      <DriverForm />
    </>
  );
}

/** /admin/master/drivers/[id]/edit  (the URL holds an encrypted token, not the id) */
export function EditDriverPage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("driver", token);
  const { data: driver, error, isPending } = useDriver(decoded.id);
  useBreadcrumbLabel(`${DRIVERS_HREF}/${token}`, driver?.name); // token -> "Ramesh Kumar"

  if (decoded.status === "loading" || (decoded.status === "ready" && isPending)) return <FormSkeleton />;
  if (decoded.status === "invalid" || error || !driver) {
    const missing = decoded.status === "invalid" || (error instanceof ApiError && error.status === 404);
    return (
      <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
        <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><SearchX className="size-7" /></span>
        <h2 className="text-lg font-bold text-slate-900">{missing ? "Driver not found" : "Could not open this driver"}</h2>
        <p className="max-w-sm text-sm text-slate-500">{missing ? "It may not exist, or it is outside the branch you are working in." : (error?.message ?? "Please try again.")}</p>
        <Link href={DRIVERS_HREF} className={btnOutline}>Back to drivers</Link>
      </div>
    );
  }
  return (
    <>
      <PageHeader title="Edit driver" description={`${driver.name} · ${driver.dlNo}`} />
      <DriverForm driver={driver} />
    </>
  );
}

function FormSkeleton() {
  return (
    <div className="space-y-5" aria-busy aria-label="Loading driver">
      <div className="h-8 w-48 animate-pulse rounded bg-slate-200" />
      <div className="grid gap-5 xl:grid-cols-2">
        {[4, 3, 3, 5].map((n, i) => (
          <div key={i} className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <div className="mb-5 h-5 w-40 animate-pulse rounded bg-slate-200" />
            <div className="grid gap-4 sm:grid-cols-2">{Array.from({ length: n }, (_, j) => <div key={j} className="h-11 animate-pulse rounded-xl bg-slate-100" />)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
