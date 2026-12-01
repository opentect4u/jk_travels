import Image from "next/image";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { routes } from "@/config/routes";
import type { ServiceContent } from "@/types/website";

export function ServiceCards({ services }: { services: ServiceContent[] }) {
  return (
    <section className="bg-surface py-16 md:py-24">
      <Container>
        <SectionHeading eyebrow="our services" title={<>What we <b>offer</b></>} />
        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
          {services.map((s) => {
            const href = s.href ?? routes.service(s.slug);
            return (
              <article key={s.slug} className="bg-white p-8 text-center shadow-md transition hover:-translate-y-1 hover:shadow-xl">
                <div className="relative mx-auto mb-5 aspect-[3/2] w-full overflow-hidden rounded-md">
                  <Image src={s.cardImage} alt="" fill sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw" className="object-cover" />
                </div>
                <h3 className="text-xl font-bold text-ink">{s.cardTitle}</h3>
                <p className="mt-2 text-sm text-muted">{s.cardDescription}</p>
                <Button href={href} size="sm" className="mt-5">
                  Book Now
                </Button>
              </article>
            );
          })}
        </div>
      </Container>
    </section>
  );
}
