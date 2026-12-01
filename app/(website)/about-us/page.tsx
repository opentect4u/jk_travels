import type { Metadata } from "next";
import Image from "next/image";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { LazyTestimonials } from "@/components/website/sections/lazy";
import { PageBanner } from "@/components/website/sections/PageBanner";
import { getTestimonials } from "@/lib/data/website";

export const metadata: Metadata = { title: "About Us" };

const statement = "To Give You Professionally Arranged Vacations that Ensures Satisfaction.";

export default async function AboutPage() {
  const testimonials = await getTestimonials();
  return (
    <>
      <PageBanner title="About JK Travel" crumb="About Us" image="/images/tour-detailbg.jpg" />

      <section className="py-16 md:py-24">
        <Container className="grid items-center gap-10 md:grid-cols-2">
          <div>
            <SectionHeading align="left" eyebrow="About Us" title={<>Know more about <b>ourselves</b></>} className="mb-4" />
            <h3 className="mb-3 text-xl font-bold text-navy">Welcome To JK Travel</h3>
            <p className="leading-relaxed text-muted">
              A reputed family-owned enterprise, JK Travels has been operating since 1993 and is currently under the
              ownership of the second generation of the family. Our car rental unit has been serving across India for more
              than 2 decades now with a successful track record. We have earned great reputation for our extremely
              courteous and punctual service. We are a trusted car rental company whom you can bank on always.
            </p>
          </div>
          <div className="relative aspect-[4/3] overflow-hidden rounded-lg">
            <Image src="/images/about-us-image.jpg" alt="JK Travels" fill sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" />
          </div>
        </Container>
      </section>

      <section className="bg-surface py-16 md:py-24">
        <Container className="grid items-center gap-10 md:grid-cols-2">
          <div>
            <Image src="/images/compass.png" alt="" width={64} height={64} className="mb-3" />
            <p className="text-sm font-semibold uppercase tracking-widest text-accent">More about JK Travel</p>
            <h2 className="mt-1 mb-6 text-3xl font-light uppercase text-ink">
              Tour &amp; <b className="font-extrabold">Travel Arrangement</b>
            </h2>
            <h3 className="font-bold text-navy">Our Mission</h3>
            <p className="mb-4 text-muted">{statement}</p>
            <h3 className="font-bold text-navy">Our Vision</h3>
            <p className="text-muted">{statement}</p>
          </div>
          <Image src="/images/tour-about.png" alt="" width={560} height={420} className="h-auto w-full" />
        </Container>
      </section>

      <LazyTestimonials items={testimonials} />
    </>
  );
}
