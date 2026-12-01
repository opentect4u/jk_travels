"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { SearchX } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline } from "@/components/admin/ui/buttons";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { ApiError } from "@/lib/api/client";
import { useCustomer } from "@/lib/admin/customers";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { CUSTOMERS_HREF, CustomerForm } from "./CustomerForm";

/** /admin/master/customers/new */
export function AddCustomerPage() {
  return (
    <>
      <PageHeader title="Add customer" description="Fill in the details of the new customer. Only the name is required." />
      <CustomerForm />
    </>
  );
}

/** /admin/master/customers/[id]/edit  (the URL holds an encrypted token, not the id) */
export function EditCustomerPage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("customer", token);
  const { data: customer, error, isPending } = useCustomer(decoded.id);
  useBreadcrumbLabel(`${CUSTOMERS_HREF}/${token}`, customer?.name); // token -> "Alembic Pharmaceuticals"

  if (decoded.status === "loading" || (decoded.status === "ready" && isPending)) return <FormSkeleton />;
  if (decoded.status === "invalid" || error || !customer) {
    const missing = decoded.status === "invalid" || (error instanceof ApiError && error.status === 404);
    return (
      <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
        <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><SearchX className="size-7" /></span>
        <h2 className="text-lg font-bold text-slate-900">{missing ? "Customer not found" : "Could not open this customer"}</h2>
        <p className="max-w-sm text-sm text-slate-500">{missing ? "It may not exist, or it is outside the branch you are working in." : (error?.message ?? "Please try again.")}</p>
        <Link href={CUSTOMERS_HREF} className={btnOutline}>Back to customers</Link>
      </div>
    );
  }
  return (
    <>
      <PageHeader title="Edit customer" description={customer.address || (customer.isSupplier ? "Customer with Supplier" : "Customer only")} />
      <CustomerForm customer={customer} />
    </>
  );
}

function FormSkeleton() {
  return (
    <div className="space-y-5" aria-busy aria-label="Loading customer">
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
