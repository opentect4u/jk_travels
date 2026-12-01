"use client";

import Image from "next/image";
import { Carousel } from "@/components/ui/Carousel";
import { Container } from "@/components/ui/Container";
import type { Testimonial } from "@/types/website";

/** Client section (carousel) - consumed through the lazy wrapper in ./lazy.tsx. */
export default function Testimonials({ items }: { items: Testimonial[] }) {
  return (
    <section className="relative isolate py-16 md:py-24">
      <Image src="/images/testimonial-bg.jpg" alt="" fill sizes="100vw" className="-z-20 object-cover" />
      <div className="absolute inset-0 -z-10 bg-navy/80" />
      <Container className="max-w-3xl text-center text-white">
        <h2 className="mb-8 text-3xl font-light uppercase">
          What our <b className="font-extrabold">clients say</b>
        </h2>
        <Carousel label="Testimonials" autoplayMs={6000}>
          {items.map((t) => (
            <figure key={t.id} className="px-4">
              <Image src={t.avatar} alt={t.name} width={96} height={96} className="mx-auto size-24 rounded-full border-4 border-white/70 object-cover" />
              <blockquote className="mt-5 text-lg leading-relaxed">{t.quote}</blockquote>
              <figcaption className="mt-4 font-bold uppercase tracking-wide text-accent">{t.name}</figcaption>
            </figure>
          ))}
        </Carousel>
      </Container>
    </section>
  );
}
