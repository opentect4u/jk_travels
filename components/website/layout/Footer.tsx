import { cacheLife } from "next/cache";
import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { siteConfig } from "@/config/site";
import { routes } from "@/config/routes";
import { getServices } from "@/lib/data/website";

async function Copyright() {
  "use cache";
  cacheLife("days"); // new Date() is only allowed inside a cached scope
  return (
    <p>
      &copy; {siteConfig.name} {new Date().getFullYear()}. All rights reserved.
    </p>
  );
}

export async function Footer() {
  const services = await getServices();
  const quickLinks = [
    { label: "Home", href: routes.home },
    { label: "About Us", href: routes.about },
    ...services.map((s) => ({ label: s.cardTitle, href: s.href ?? routes.service(s.slug) })),
    { label: "Contact Us", href: routes.contact },
    { label: "Payment", href: routes.payment },
  ];

  return (
    <footer className="bg-[#1d2333] text-gray-300">
      <Container className="grid gap-10 py-14 md:grid-cols-3">
        <div>
          <Image src="/images/logo.png" alt="JK Travels" width={150} height={40} className="mb-4 h-10 w-auto" />
          <p className="text-sm leading-relaxed">
            JK Travels is a touring agency that arranges hassle free vacations to some of the best Indian tourist
            hotspots. Browse through our thrilling packages and explore great itineraries that promise memorable
            vacations.
          </p>
        </div>
        <div>
          <h3 className="mb-4 text-lg font-bold uppercase text-white">Quick Links</h3>
          <ul className="grid grid-cols-2 gap-2 text-sm">
            {quickLinks.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="hover:text-accent">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="mb-4 text-lg font-bold uppercase text-white">Information</h3>
          <address className="space-y-2 text-sm not-italic">
            <p>{siteConfig.address}</p>
            <p>{siteConfig.phones.map((p) => p.display).join(" / ")}</p>
            <p>
              <a href={`mailto:${siteConfig.email}`} className="hover:text-accent">
                {siteConfig.email}
              </a>
            </p>
          </address>
        </div>
      </Container>
      <div className="border-t border-white/10 py-4 text-sm">
        <Container className="flex flex-col items-center justify-between gap-2 sm:flex-row">
          <Copyright />
          <p className="flex gap-4">
            <Link href={routes.terms} className="hover:text-accent">
              Terms &amp; Conditions
            </Link>
            <Link href={routes.privacy} className="hover:text-accent">
              Privacy Policy
            </Link>
          </p>
        </Container>
      </div>
    </footer>
  );
}
