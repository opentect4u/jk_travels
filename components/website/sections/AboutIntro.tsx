import Image from "next/image";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { routes } from "@/config/routes";
import { siteConfig } from "@/config/site";

/** "Welcome to JK Travels" block (home page). */
export function AboutIntro() {
  return (
    <section className="py-16 md:py-24">
      <Container className="grid items-center gap-10 md:grid-cols-2">
        <div className="relative aspect-[4/3] overflow-hidden rounded-lg">
          <Image src="/images/1.jpg" alt="JK Travels cars" fill sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" />
        </div>
        <div>
          <h2 className="text-3xl font-light uppercase text-ink">
            Welcome to <b className="font-extrabold">JK Travels</b>
          </h2>
          <div className="my-4 h-1 w-16 rounded bg-accent" />
          <p className="leading-relaxed text-muted">
            A reputed family-owned enterprise, JK Travels has been operating since {siteConfig.foundedYear} and is
            currently under the ownership of the second generation of the family. Our car rental unit has been serving
            across India for more than 2 decades now with a successful track record. We have earned great reputation for
            our extremely courteous and punctual service. We are a trusted car rental company whom you can bank on
            always.
          </p>
          <Button href={routes.about} className="mt-6">
            Learn More
          </Button>
        </div>
      </Container>
    </section>
  );
}
