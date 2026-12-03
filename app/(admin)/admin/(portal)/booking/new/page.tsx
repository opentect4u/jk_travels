import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { BookingForm } from "@/components/admin/booking/BookingForm";

export const metadata: Metadata = { title: "New Booking" };

export default function Page() {
  return (
    <>
      <PageHeader title="New booking" description="Choose the customer, add who books and who travels, then the trip, and get the price." />
      <BookingForm />
    </>
  );
}
