import type { Metadata } from "next";
import { ServicePage } from "@/components/website/sections/ServicePage";

export const metadata: Metadata = { title: "Car Rental" };

export default function CarRentalPage() {
  return <ServicePage slug="car-rental" />;
}
