"use client";

import { useState } from "react";
import { Container } from "@/components/ui/Container";
import { ServiceIcon } from "@/components/ui/ServiceIcon";
import { cn } from "@/lib/utils/cn";
import type { ServiceContent } from "@/types/website";
import { EnquiryForm } from "../forms/EnquiryForm";

/**
 * Tabbed quick-booking widget under the hero. Tabs and their form fields come
 * straight from the services content, so it can never drift from the service
 * pages. Only the active tab's form is mounted.
 */
export function QuickBooking({ services }: { services: ServiceContent[] }) {
  const [active, setActive] = useState(services[0].slug);
  const current = services.find((s) => s.slug === active) ?? services[0];

  return (
    <section className="relative z-10 -mt-10 md:-mt-14">
      <Container>
        <div role="tablist" aria-label="Booking type" className="flex flex-wrap overflow-hidden rounded-t-lg bg-navy">
          {services.map((s) => (
            <button
              key={s.slug}
              role="tab"
              type="button"
              id={`qb-tab-${s.slug}`}
              aria-selected={s.slug === active}
              aria-controls="qb-panel"
              onClick={() => setActive(s.slug)}
              className={cn(
                "flex flex-1 items-center justify-center gap-2 px-4 py-4 text-sm font-semibold uppercase text-white transition-colors",
                s.slug === active ? "bg-accent" : "hover:bg-white/10",
              )}
            >
              <ServiceIcon name={s.icon} className="size-5" />
              <span>{s.tabLabel}</span>
            </button>
          ))}
        </div>
        <div id="qb-panel" role="tabpanel" aria-labelledby={`qb-tab-${active}`} className="rounded-b-lg bg-white p-6 shadow-xl">
          <h3 className="mb-4 text-lg font-bold uppercase text-navy">Book {current.tabLabel}</h3>
          <EnquiryForm
            key={current.slug}
            fields={current.formFields.filter((f) => f.type !== "textarea")}
            intent="enquiry"
            service={current.slug}
            submitLabel="Book Now"
            gridClassName="sm:grid-cols-2 lg:grid-cols-3"
          />
        </div>
      </Container>
    </section>
  );
}
