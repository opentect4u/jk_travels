"use client";

import Image from "next/image";
import { Container } from "@/components/ui/Container";
import { Carousel } from "@/components/ui/Carousel";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { routes } from "@/config/routes";
import type { Car } from "@/types/website";
import Link from "next/link";

/** Client section (carousel) - consumed through the lazy wrapper in ./lazy.tsx. */
export default function CarShowcase({ cars }: { cars: Car[] }) {
  return (
    <section className="bg-surface py-16 md:py-24">
      <Container>
        <SectionHeading
          eyebrow="All cars list"
          title={<>Checkout our <b>popular cars</b> for your rent</>}
        />
        <Carousel label="Popular cars" itemClassName="basis-full md:basis-[calc(50%-12px)] lg:basis-[calc(33.333%-16px)]">
          {cars.map((c) => (
            <article key={c.id} className="overflow-hidden rounded-lg bg-white shadow-md">
              <div className="relative aspect-[3/2]">
                <Image src={c.image} alt={c.name} fill sizes="(min-width: 1024px) 33vw, 100vw" className="object-cover" />
                <span className="absolute left-3 top-3 rounded bg-accent px-3 py-1 text-xs font-semibold uppercase text-white">
                  {c.level}
                </span>
              </div>
              <div className="p-5">
                <h3 className="text-lg font-bold text-ink">{c.name}</h3>
                <p className="mt-1 text-sm text-muted">{c.description}</p>
                <Link href={routes.carRental} className="mt-4 inline-block text-sm font-semibold uppercase text-brand hover:underline">
                  Book this car &rarr;
                </Link>
              </div>
            </article>
          ))}
        </Carousel>
      </Container>
    </section>
  );
}
