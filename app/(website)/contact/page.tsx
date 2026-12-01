import type { Metadata } from "next";
import { ContactSection } from "@/components/website/sections/ContactSection";
import { LazyTestimonials } from "@/components/website/sections/lazy";
import { PageBanner } from "@/components/website/sections/PageBanner";
import { getTestimonials } from "@/lib/data/website";

export const metadata: Metadata = { title: "Contact" };

export default async function ContactPage() {
  const testimonials = await getTestimonials();
  return (
    <>
      <PageBanner title="Contact Us" crumb="Contact" image="/images/contact-detailbg.jpg" />
      <ContactSection />
      <LazyTestimonials items={testimonials} />
    </>
  );
}
