"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { SearchX } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline } from "@/components/admin/ui/buttons";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { ApiError } from "@/lib/api/client";
import { useSupplier } from "@/lib/admin/suppliers";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { SUPPLIERS_HREF, SupplierForm } from "./SupplierForm";

/** /admin/master/suppliers/new */
export function AddSupplierPage() {
  return (
    <>
      <PageHeader title="Add supplier" description="Fill in the supplier, its address and, if you have it, its bank details." />
      <SupplierForm />
    </>
  );
}

/** /admin/master/suppliers/[id]/edit  (the URL holds an encrypted token, not the id) */
export function EditSupplierPage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("supplier", token);
  const { data: supplier, error, isPending } = useSupplier(decoded.id);
  useBreadcrumbLabel(`${SUPPLIERS_HREF}/${token}`, supplier?.name); // token -> "Alochhaya Car Service"

  if (decoded.status === "loading" || (decoded.status === "ready" && isPending)) return <FormSkeleton />;
  if (decoded.status === "invalid" || error || !supplier) {
    const missing = decoded.status === "invalid" || (error instanceof ApiError && error.status === 404);
    return (
      <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
        <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><SearchX className="size-7" /></span>
        <h2 className="text-lg font-bold text-slate-900">{missing ? "Supplier not found" : "Could not open this supplier"}</h2>
        <p className="max-w-sm text-sm text-slate-500">{missing ? "It may not exist, or it is outside the branch you are working in." : (error?.message ?? "Please try again.")}</p>
        <Link href={SUPPLIERS_HREF} className={btnOutline}>Back to suppliers</Link>
      </div>
    );
  }
  return (
    <>
      <PageHeader title="Edit supplier" description={`${supplier.owner}${supplier.branchName ? ` · ${supplier.branchName}` : ""}`} />
      <SupplierForm supplier={supplier} />
    </>
  );
}

function FormSkeleton() {
  return (
    <div className="space-y-5" aria-busy aria-label="Loading supplier">
      <div className="h-8 w-48 animate-pulse rounded bg-slate-200" />
      <div className="grid gap-5 xl:grid-cols-2">
        {[3, 2, 2, 2].map((n, i) => (
          <div key={i} className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <div className="mb-5 h-5 w-40 animate-pulse rounded bg-slate-200" />
            <div className="grid gap-4 sm:grid-cols-2">{Array.from({ length: n }, (_, j) => <div key={j} className="h-11 animate-pulse rounded-xl bg-slate-100" />)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
