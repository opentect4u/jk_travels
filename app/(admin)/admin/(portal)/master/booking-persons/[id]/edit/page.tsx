import type { Metadata } from "next";
import { EditPersonPage } from "@/components/admin/booking-persons/PersonPages";

export const metadata: Metadata = { title: "Edit Booking Person" };

export default function Page() {
  return <EditPersonPage />;
}
