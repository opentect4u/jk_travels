import { notFound } from "next/navigation";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { getServiceBySlug, getTestimonials } from "@/lib/data/website";
import { EnquiryForm } from "../forms/EnquiryForm";
import { LazyGallery, LazyTestimonials } from "./lazy";
import { PageBanner } from "./PageBanner";

/**
 * One template for every service page (car rental, flight, train, hotel, bus,
 * tour). Content and form fields come from the service config.
 */
export async function ServicePage({ slug }: { slug: string }) {
  const [service, testimonials] = await Promise.all([getServiceBySlug(slug), getTestimonials()]);
  if (!service) notFound();

  return (
    <>
      <PageBanner title={service.title} crumb={service.navLabel} image={service.bannerImage} />

      <section className="py-16">
        <Container>
          <SectionHeading eyebrow="our services" title={service.title} description={service.lead} />
          <LazyGallery images={service.galleryImages} title={service.title} />
          <div className="mx-auto mt-10 max-w-3xl space-y-4 text-center text-muted">
            {service.body.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        </Container>
      </section>

      <section className="bg-surface py-16">
        <Container className="max-w-3xl">
          <h3 className="mb-6 text-center text-2xl font-bold uppercase text-navy">{service.formTitle}</h3>
          <div className="rounded-lg bg-white p-6 shadow-md">
            <EnquiryForm fields={service.formFields} intent="enquiry" service={service.slug} />
          </div>
        </Container>
      </section>

      <LazyTestimonials items={testimonials} />
    </>
  );
}
