import { Bus, Car, Hotel, MapPin, Plane, TrainFront, type LucideProps } from "lucide-react";
import type { ServiceContent } from "@/types/website";

const icons = {
  car: Car,
  plane: Plane,
  train: TrainFront,
  hotel: Hotel,
  bus: Bus,
  "map-pin": MapPin,
} as const;

export function ServiceIcon({ name, ...props }: { name: ServiceContent["icon"] } & LucideProps) {
  const Icon = icons[name];
  return <Icon {...props} />;
}
