import type { Metadata } from "next";
import { Suspense } from "react";
import { VehicleList } from "@/components/admin/vehicles/VehicleList";

export const metadata: Metadata = { title: "Vehicle Details" };

// Suspense: the table and the saved banner read their state from the URL on the client.
export default function VehiclesPage() {
  return (
    <Suspense>
      <VehicleList />
    </Suspense>
  );
}
