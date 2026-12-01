import type { Metadata } from "next";
import { AddVehiclePage } from "@/components/admin/vehicles/VehiclePages";

export const metadata: Metadata = { title: "Add Vehicle" };

export default function Page() {
  return <AddVehiclePage />;
}
