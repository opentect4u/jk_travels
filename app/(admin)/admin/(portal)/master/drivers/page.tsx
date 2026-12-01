import type { Metadata } from "next";
import { Suspense } from "react";
import { DriverList } from "@/components/admin/drivers/DriverList";

export const metadata: Metadata = { title: "Driver Details" };

// Suspense: the table and the saved banner read their state from the URL on the client.
export default function DriversPage() {
  return (
    <Suspense>
      <DriverList />
    </Suspense>
  );
}
