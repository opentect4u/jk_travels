import type { Metadata } from "next";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { FleetCard } from "@/components/website/sections/FleetCard";
import { LazyTestimonials } from "@/components/website/sections/lazy";
import { PageBanner } from "@/components/website/sections/PageBanner";
import { getFleet, getTestimonials } from "@/lib/data/website";

export const metadata: Metadata = { title: "Fleet & Rates" };

export default async function FleetPage() {
  const [fleet, testimonials] = await Promise.all([getFleet(), getTestimonials()]);
  return (
    <>
      <PageBanner title="Fleet & Rates" image="/images/car-fleet-detailbg.jpg" />
      <section className="py-16">
        <Container>
          <SectionHeading eyebrow="our fleet" title={<>Cars &amp; <b>rates</b></>} />
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {fleet.map((v) => (
              <FleetCard key={v.id} vehicle={v} />
            ))}
          </div>
        </Container>
      </section>
      <LazyTestimonials items={testimonials} />
    </>
  );
}
