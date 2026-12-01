"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { SearchX } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline } from "@/components/admin/ui/buttons";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { ApiError } from "@/lib/api/client";
import { usePerson } from "@/lib/admin/bookingPersons";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { PERSONS_HREF, PersonForm } from "./PersonForm";

/** /admin/master/booking-persons/new */
export function AddPersonPage() {
  return (
    <>
      <PageHeader title="Add booking person" description="Choose the division, then list one or more people who make bookings for it." />
      <PersonForm />
    </>
  );
}

/** /admin/master/booking-persons/[id]/edit  (the URL holds an encrypted token, not the id) */
export function EditPersonPage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("booking-person", token);
  const { data: person, error, isPending } = usePerson(decoded.id);
  useBreadcrumbLabel(`${PERSONS_HREF}/${token}`, person?.name); // token -> "Mr. Avijit Hazra"

  if (decoded.status === "loading" || (decoded.status === "ready" && isPending)) return <FormSkeleton />;
  if (decoded.status === "invalid" || error || !person) {
    const missing = decoded.status === "invalid" || (error instanceof ApiError && error.status === 404);
    return (
      <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
        <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><SearchX className="size-7" /></span>
        <h2 className="text-lg font-bold text-slate-900">{missing ? "Booking person not found" : "Could not open this booking person"}</h2>
        <p className="max-w-sm text-sm text-slate-500">{missing ? "It may not exist, or it is outside the branch you are working in." : (error?.message ?? "Please try again.")}</p>
        <Link href={PERSONS_HREF} className={btnOutline}>Back to booking persons</Link>
      </div>
    );
  }
  return (
    <>
      <PageHeader title="Edit booking person" description={`${person.customerName} · ${person.divisionName}`} />
      <PersonForm person={person} />
    </>
  );
}

function FormSkeleton() {
  return (
    <div className="space-y-5" aria-busy aria-label="Loading booking person">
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
