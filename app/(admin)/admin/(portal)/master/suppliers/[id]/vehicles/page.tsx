import type { Metadata } from "next";
import { VehiclesPage } from "@/components/admin/suppliers/VehiclePages";

export const metadata: Metadata = { title: "Supplier Vehicles" };

// The id tokens are read on the client (useParams): the page shell is static, the data comes from the API.
export default function Page() {
  return <VehiclesPage />;
}
