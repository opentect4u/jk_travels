import type { Metadata } from "next";
import { AddPersonPage } from "@/components/admin/booking-persons/PersonPages";

export const metadata: Metadata = { title: "Add Booking Person" };

export default function Page() {
  return <AddPersonPage />;
}
