import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { routes } from "@/config/routes";
import type { Destination } from "@/types/website";

export function DestinationGrid({ destinations }: { destinations: Destination[] }) {
  return (
    <section className="py-16 md:py-24">
      <Container>
        <SectionHeading eyebrow="destinations" title={<>Checkout <b>best tour places</b></>} />
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {destinations.map((d) => (
            <Link key={d.id} href={routes.service("tour-booking")} className="group relative block aspect-[3/4] overflow-hidden rounded-lg">
              <Image src={d.image} alt={d.name} fill sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw" className="object-cover transition duration-500 group-hover:scale-110" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-5 text-white">
                <h3 className="text-xl font-bold">{d.name}</h3>
                <p className="mt-1 hidden text-sm opacity-90 group-hover:block">{d.description}</p>
              </div>
            </Link>
          ))}
        </div>
      </Container>
    </section>
  );
}
