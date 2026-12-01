import { Clock, Mail, MapPin, Phone } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { SocialIcon } from "@/components/ui/SocialIcon";
import { siteConfig } from "@/config/site";
import type { FormFieldConfig } from "@/types/website";
import { EnquiryForm } from "../forms/EnquiryForm";

const fields: FormFieldConfig[] = [
  { name: "name", placeholder: "Name", type: "text", required: true },
  { name: "email", placeholder: "Email", type: "email", required: true },
  { name: "mobile", placeholder: "Phone", type: "tel" },
  { name: "subject", placeholder: "Subject", type: "text" },
  { name: "message", placeholder: "Message", type: "textarea", required: true },
];

export function ContactSection() {
  const { phones, email, address, social } = siteConfig;
  return (
    <>
      <section className="py-16">
        <Container className="grid gap-10 lg:grid-cols-2">
          <div>
            <h2 className="mb-6 text-2xl font-bold uppercase text-navy">Get in Touch</h2>
            <EnquiryForm fields={fields} intent="contact" submitLabel="Send Message" />
          </div>
          <div>
            <h2 className="mb-6 text-2xl font-bold uppercase text-navy">Contact info</h2>
            <ul className="space-y-6">
              <li className="flex gap-4">
                <Phone className="mt-1 size-6 shrink-0 text-accent" />
                <div>
                  <p className="font-bold text-ink">{phones.map((p) => p.display).join(" / ")}</p>
                  <p className="text-sm text-muted">24/7 We are available</p>
                </div>
              </li>
              <li className="flex gap-4">
                <Mail className="mt-1 size-6 shrink-0 text-accent" />
                <div>
                  <a href={`mailto:${email}`} className="font-bold text-ink hover:text-brand">
                    {email}
                  </a>
                  <p className="text-sm text-muted">We reply within 24 hours</p>
                </div>
              </li>
              <li className="flex gap-4">
                <MapPin className="mt-1 size-6 shrink-0 text-accent" />
                <p className="font-bold text-ink">{address}</p>
              </li>
              <li className="flex gap-4">
                <Clock className="mt-1 size-6 shrink-0 text-accent" />
                <div>
                  <h3 className="mb-2 font-bold text-ink">Follow Us Social</h3>
                  <ul className="flex gap-3">
                    {(Object.keys(social) as (keyof typeof social)[]).map((n) => (
                      <li key={n}>
                        <a href={social[n]} aria-label={n} target="_blank" rel="noreferrer" className="grid size-9 place-items-center rounded-full bg-brand text-white hover:bg-brand-dark">
                          <SocialIcon name={n} />
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            </ul>
          </div>
        </Container>
      </section>
      <iframe
        title="JK Travels on Google Maps"
        src={siteConfig.mapEmbedUrl}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        allowFullScreen
        className="block h-96 w-full border-0"
      />
    </>
  );
}
