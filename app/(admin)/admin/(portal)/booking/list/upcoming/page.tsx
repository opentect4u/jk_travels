import type { Metadata } from "next";
import { UpcomingBookings } from "@/components/admin/booking/upcoming/UpcomingBookings";

export const metadata: Metadata = { title: "Upcoming Bookings" };

export default function Page() {
  return <UpcomingBookings />;
}
