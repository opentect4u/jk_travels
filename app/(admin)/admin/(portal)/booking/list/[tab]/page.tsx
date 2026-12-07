import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { UpcomingBookings } from "@/components/admin/booking/upcoming/UpcomingBookings";

/** One screen for every booking list of the Booking menu; the address picks the tab (and the menu link that is highlighted). */
const BOOKING_TABS = ["upcoming", "booked", "allotted", "dispatched", "cancelled", "all"];

export const metadata: Metadata = { title: "Bookings" };

export const generateStaticParams = () => BOOKING_TABS.map((tab) => ({ tab }));

/** The page itself never reads `params` (that would tie its shared shell to one URL): the child below reads it inside <Suspense>. */
export default function Page({ params }: { params: Promise<{ tab: string }> }) {
  return (
    <Suspense fallback={<div className="h-72 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" aria-busy aria-label="Loading" />}>
      <Body params={params} />
    </Suspense>
  );
}

async function Body({ params }: { params: Promise<{ tab: string }> }) {
  const { tab } = await params;
  if (!BOOKING_TABS.includes(tab)) notFound();
  return <UpcomingBookings tab={tab} />;
}
