"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { SearchX } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline } from "@/components/admin/ui/buttons";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { ApiError } from "@/lib/api/client";
import { useCustomer } from "@/lib/admin/customers";
import { useDivision } from "@/lib/admin/divisions";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { DIVISIONS_HREF, DivisionForm } from "./DivisionForm";

/** /admin/master/divisions/new[?customer=<encrypted customer id>] : opened from a customer's division list, the customer is already chosen. */
export function AddDivisionPage() {
  const token = useSearchParams().get("customer") ?? "";
  const decoded = useDecodedId("customer", token);
  const customer = useCustomer(decoded.id);
  if (token && (decoded.status === "loading" || (decoded.status === "ready" && customer.isPending))) return <FormSkeleton />;
  const name = customer.data?.name;
  const customerId = name && decoded.id !== null ? String(decoded.id) : ""; // a bad / out-of-scope token just leaves the field empty
  return (
    <>
      <PageHeader title={name ? `Add division for ${name}` : "Add division"} description={name ? "Add a unit of this customer. The division name is required." : "Add a unit of a customer. The customer and the division name are required."} />
      <DivisionForm initialCustomerId={customerId} />
    </>
  );
}

/** /admin/master/divisions/[id]/edit  (the URL holds an encrypted token, not the id) */
export function EditDivisionPage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("division", token);
  const { data: division, error, isPending } = useDivision(decoded.id);
  useBreadcrumbLabel(`${DIVISIONS_HREF}/${token}`, division?.name); // token -> "Kolkata Plant"

  if (decoded.status === "loading" || (decoded.status === "ready" && isPending)) return <FormSkeleton />;
  if (decoded.status === "invalid" || error || !division) {
    const missing = decoded.status === "invalid" || (error instanceof ApiError && error.status === 404);
    return (
      <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
        <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><SearchX className="size-7" /></span>
        <h2 className="text-lg font-bold text-slate-900">{missing ? "Division not found" : "Could not open this division"}</h2>
        <p className="max-w-sm text-sm text-slate-500">{missing ? "It may not exist, or it is outside the branch you are working in." : (error?.message ?? "Please try again.")}</p>
        <Link href={DIVISIONS_HREF} className={btnOutline}>Back to divisions</Link>
      </div>
    );
  }
  return (
    <>
      <PageHeader title="Edit division" description={division.customerName} />
      <DivisionForm division={division} />
    </>
  );
}

function FormSkeleton() {
  return (
    <div className="space-y-5" aria-busy aria-label="Loading division">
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
