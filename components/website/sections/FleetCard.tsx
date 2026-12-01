import Image from "next/image";
import { Button } from "@/components/ui/Button";
import { routes } from "@/config/routes";
import type { FleetVehicle } from "@/types/website";

export function FleetCard({ vehicle }: { vehicle: FleetVehicle }) {
  const rows: [string, string][] = [
    ["Car Model", vehicle.model],
    ["Seating Capacity", vehicle.seating],
    ["Per Hour Charge", vehicle.perHour],
    ["Per Km Charge", vehicle.perKm],
    ["Minimum Charge hrs/100kms", vehicle.minimum],
  ];
  return (
    <article className="overflow-hidden rounded-lg bg-white shadow-md">
      <div className="relative aspect-[3/2] bg-surface">
        <Image src={vehicle.image} alt={vehicle.model} fill sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="object-contain" />
      </div>
      <dl className="space-y-1 p-5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 border-b border-line py-1">
            <dt className="font-semibold text-ink">{k}:</dt>
            <dd className="text-muted">{v}</dd>
          </div>
        ))}
        <Button href={routes.carRental} size="sm" className="mt-4">
          Book Now
        </Button>
      </dl>
    </article>
  );
}
