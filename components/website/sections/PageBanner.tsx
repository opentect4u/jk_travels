import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { routes } from "@/config/routes";

interface PageBannerProps {
  title: string;
  /** Last breadcrumb label (defaults to the title). */
  crumb?: string;
  image: string;
}

/** Inner-page hero: background image, page title and a Home > Page breadcrumb. */
export function PageBanner({ title, crumb = title, image }: PageBannerProps) {
  return (
    <section className="relative h-56 md:h-72">
      <Image src={image} alt="" fill priority sizes="100vw" className="object-cover" />
      <div className="absolute inset-0 bg-black/30" />
      <div className="absolute inset-x-0 bottom-0 bg-white/40">
        <Container className="py-4">
          <h1 className="text-2xl font-bold text-white drop-shadow md:text-3xl">{title}</h1>
          <ol className="mt-1 flex gap-2 text-sm text-white">
            <li>
              <Link href={routes.home} className="hover:underline">
                Home
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li aria-current="page">{crumb}</li>
          </ol>
        </Container>
      </div>
    </section>
  );
}
