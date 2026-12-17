"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { SearchX } from "lucide-react";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline } from "@/components/admin/ui/buttons";
import { ApiError } from "@/lib/api/client";
import { useEditableBooking } from "@/lib/admin/bookingEdit";
import { BookingForm } from "./BookingForm";
import { useDecodedId } from "@/lib/admin/useDecodedId";

const UPCOMING_HREF = "/admin/booking/list/upcoming";

/** /admin/booking/[id]/edit (the URL holds an encrypted token, not the id) */
/** Where Back / Save return to: the screen that opened the page (?back=, only an admin Operations address), else Upcoming. */
function useBackHref() {
  const back = useSearchParams().get("back");
  return back && /^\/admin\/operations\/[a-z-]+\/[a-z]+$/.test(back) ? back : UPCOMING_HREF;
}

export function EditBookingPage() {
  const LIST_HREF = useBackHref();
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("booking", token);
  const { data, error, isPending } = useEditableBooking(decoded.id);
  useBreadcrumbLabel(`/admin/booking/${token}`, data?.booking.bookingNo);

  if (decoded.status === "loading" || (decoded.status === "ready" && isPending)) return <div className="space-y-4" aria-busy aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="h-44 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />)}</div>;
  if (decoded.status === "invalid" || error || !data) {
    const missing = decoded.status === "invalid" || (error instanceof ApiError && error.status === 404);
    const closed = error instanceof ApiError && error.status === 409;
    return (
      <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
        <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><SearchX className="size-7" /></span>
        <h2 className="text-lg font-bold text-slate-900">{missing ? "Booking not found" : closed ? "This booking cannot be edited" : "Could not open this booking"}</h2>
        <p className="max-w-sm text-sm text-slate-500">{missing ? "It may not exist, or it is outside the branch you are working in." : (error?.message ?? "Please try again.")}</p>
        <Link href={LIST_HREF} className={btnOutline}>Back to bookings</Link>
      </div>
    );
  }
  return (
    <>
      <PageHeader title={`Edit booking ${data.booking.bookingNo}`} description={`${data.booking.customer} · ${data.booking.division}`} />
      {/* the whole New Booking page, opened with the saved data (the customer, division and booking person stay fixed) */}
      <BookingForm edit={data.booking} backHref={LIST_HREF} />
    </>
  );
}
