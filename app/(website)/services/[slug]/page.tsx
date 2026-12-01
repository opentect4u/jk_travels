import type { Metadata } from "next";
import { Suspense } from "react";
import { ServicePage } from "@/components/website/sections/ServicePage";
import { getServiceBySlug, getServices } from "@/lib/data/website";

/** Pre-render every service page at build time (car-rental has its own route). */
export async function generateStaticParams() {
  const services = await getServices();
  return services.filter((s) => !s.href).map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: PageProps<"/services/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const service = await getServiceBySlug(slug);
  return { title: service?.navLabel ?? "Services", description: service?.lead };
}

/** The page itself never reads `params` (that would tie its shared shell to one URL): the child below reads it inside <Suspense>. */
export default function ServiceRoute({ params }: PageProps<"/services/[slug]">) {
  return (
    <Suspense>
      <ServiceBody params={params} />
    </Suspense>
  );
}

async function ServiceBody({ params }: Pick<PageProps<"/services/[slug]">, "params">) {
  const { slug } = await params;
  return <ServicePage slug={slug} />;
}
