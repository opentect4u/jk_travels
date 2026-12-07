import type { Metadata } from "next";
import { EditBookingPage } from "@/components/admin/booking/EditBooking";

export const metadata: Metadata = { title: "Edit Booking" };

export default function Page() {
  return <EditBookingPage />;
}
