import type { Metadata } from "next";
import { Container } from "@/components/ui/Container";
import { EnquiryForm } from "@/components/website/forms/EnquiryForm";
import { LazyTestimonials } from "@/components/website/sections/lazy";
import { PageBanner } from "@/components/website/sections/PageBanner";
import { getServices, getTestimonials } from "@/lib/data/website";
import type { FormFieldConfig } from "@/types/website";

export const metadata: Metadata = { title: "Payment" };

export default async function PaymentPage() {
  const [services, testimonials] = await Promise.all([getServices(), getTestimonials()]);

  const fields: FormFieldConfig[] = [
    { name: "name", placeholder: "Name *", type: "text", required: true },
    { name: "email", placeholder: "Email *", type: "email", required: true },
    { name: "mobile", placeholder: "Phone Number *", type: "tel", required: true },
    { name: "country", placeholder: "Country *", type: "text", required: true },
    { name: "amount", placeholder: "Amount *", type: "number", required: true },
    { name: "paymentFor", placeholder: "Select Service", type: "select", options: services.map((s) => s.cardTitle) },
  ];

  return (
    <>
      <PageBanner title="Payment" image="/images/payment.jpg" />
      <section className="py-16">
        <Container className="max-w-3xl">
          <h2 className="mb-6 text-center text-2xl font-bold uppercase text-navy">Payment For Car Rental</h2>
          <div className="rounded-lg bg-white p-6 shadow-md">
            {/* TODO(backend): hook up the payment gateway; for now this submits a payment request. */}
            <EnquiryForm fields={fields} intent="payment" submitLabel="Pay Now" />
          </div>
        </Container>
      </section>
      <LazyTestimonials items={testimonials} />
    </>
  );
}
