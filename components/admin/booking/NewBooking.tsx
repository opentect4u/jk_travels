"use client";

import { useSearchParams } from "next/navigation";
import { BookingForm } from "./BookingForm";

/** `?group=<token>`: opened from a group's "Add new booking", the booking is saved into that group. (Read here, in the browser, so the page itself stays static.) */
export function NewBooking() {
  const group = useSearchParams().get("group") ?? undefined;
  return <BookingForm groupToken={group} header={{ title: "New booking", description: "Choose the customer, add who books and who travels, then the trip, and get the price." }} />;
}
