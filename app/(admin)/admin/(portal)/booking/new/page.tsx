import type { Metadata } from "next";
import { Suspense } from "react";
import { NewBooking } from "@/components/admin/booking/NewBooking";

export const metadata: Metadata = { title: "New Booking" };

export default function Page() {
  return (
    <>
      <Suspense fallback={<div className="space-y-5" aria-busy aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="h-48 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />)}</div>}>
        <NewBooking />
      </Suspense>
    </>
  );
}
