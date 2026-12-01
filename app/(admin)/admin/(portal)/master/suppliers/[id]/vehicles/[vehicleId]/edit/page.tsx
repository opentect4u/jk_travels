import type { Metadata } from "next";
import { EditVehiclePage } from "@/components/admin/suppliers/VehiclePages";

export const metadata: Metadata = { title: "Edit Supplier Vehicle" };

// The id tokens are read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <EditVehiclePage />;
}
