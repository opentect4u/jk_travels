import type { Metadata } from "next";
import { AddVehiclePage } from "@/components/admin/suppliers/VehiclePages";

export const metadata: Metadata = { title: "Add Supplier Vehicle" };

// The id tokens are read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <AddVehiclePage />;
}
