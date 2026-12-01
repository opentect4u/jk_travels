import type { Metadata } from "next";
import { EditVehiclePage } from "@/components/admin/vehicles/VehiclePages";

export const metadata: Metadata = { title: "Edit Vehicle" };

// The id token is read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <EditVehiclePage />;
}
