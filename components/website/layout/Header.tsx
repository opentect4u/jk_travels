import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { getServices } from "@/lib/data/website";
import { routes } from "@/config/routes";
import { MainNav, type NavItem } from "./MainNav";

export async function Header() {
  const services = await getServices();
  const bookable = services.filter((s) => s.slug !== "car-rental");

  const items: NavItem[] = [
    { label: "Home", href: routes.home },
    { label: "About Us", href: routes.about },
    {
      label: "Services",
      children: bookable.map((s) => ({ label: s.navLabel, href: routes.service(s.slug) })),
    },
    { label: "Car Rental", href: routes.carRental },
    { label: "Fleet & Rates", href: routes.fleet },
    { label: "Payment", href: routes.payment },
    { label: "Contact", href: routes.contact },
  ];

  return (
    <header className="relative z-30 bg-white shadow-sm">
      <Container className="flex items-center justify-between py-3">
        <Link href={routes.home} aria-label="JK Travels home">
          <Image src="/images/logo.png" alt="JK Travels" width={150} height={40} priority className="h-10 w-auto" />
        </Link>
        <MainNav items={items} />
      </Container>
    </header>
  );
}
