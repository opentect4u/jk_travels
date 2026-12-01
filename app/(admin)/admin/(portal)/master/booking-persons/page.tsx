import type { Metadata } from "next";
import { Suspense } from "react";
import { PersonList } from "@/components/admin/booking-persons/PersonList";

export const metadata: Metadata = { title: "Booking Person Details" };

// Suspense: the table and the saved banner read their state from the URL on the client.
export default function PersonsPage() {
  return (
    <Suspense>
      <PersonList />
    </Suspense>
  );
}
