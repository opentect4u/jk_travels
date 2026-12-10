import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { NewBooking } from "@/components/admin/booking/NewBooking";

export const metadata: Metadata = { title: "New Booking" };

export default function Page() {
  return (
    <>
      <PageHeader title="New booking" description="Choose the customer, add who books and who travels, then the trip, and get the price." />
      <Suspense fallback={<div className="space-y-5" aria-busy aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="h-48 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />)}</div>}>
        <NewBooking />
      </Suspense>
    </>
  );
}
