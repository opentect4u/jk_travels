import Image from "next/image";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import type { Feature } from "@/types/website";

export function WhyChooseUs({ features }: { features: Feature[] }) {
  return (
    <section className="py-16 md:py-24">
      <Container>
        <SectionHeading title={<>Why <b>JK Travels?</b></>} />
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.id} className="flex gap-4">
              <Image src={f.icon} alt="" width={56} height={56} className="size-14 shrink-0" />
              <div>
                <h3 className="font-bold text-ink">{f.title}</h3>
                <p className="mt-1 text-sm text-muted">{f.description}</p>
              </div>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}
