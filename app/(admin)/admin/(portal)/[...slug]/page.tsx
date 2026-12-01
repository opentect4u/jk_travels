import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ModuleList } from "@/components/admin/ui/ModulePage";
import { allMenuPaths, findPage } from "@/config/admin-menu";

/**
 * Generic page for every path in config/admin-menu.ts that has no screen of its own yet.
 * To build a real screen, add a route file at that path (e.g. app/(admin)/admin/(portal)/booking/new/page.tsx) -
 * it wins over this catch-all, and the header + breadcrumbs keep working with no extra code.
 */
export function generateStaticParams() {
  return allMenuPaths().map((href) => ({ slug: href.split("/").slice(2) }));
}

const toPath = (slug: string[]) => `/admin/${slug.join("/")}`;

export async function generateMetadata({ params }: PageProps<"/admin/[...slug]">): Promise<Metadata> {
  const { slug } = await params;
  return { title: findPage(toPath(slug))?.title ?? "Admin" };
}

/** The page itself never reads `params` (that would tie its shared shell to one URL): the child below reads it inside <Suspense>. */
export default function MenuPage({ params }: PageProps<"/admin/[...slug]">) {
  return (
    <Suspense fallback={<div className="h-72 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" aria-busy aria-label="Loading" />}>
      <MenuBody params={params} />
    </Suspense>
  );
}

async function MenuBody({ params }: Pick<PageProps<"/admin/[...slug]">, "params">) {
  const { slug } = await params;
  const page = findPage(toPath(slug));
  if (!page) notFound();
  return <ModuleList title={page.title} description={page.description} module={page.module} />;
}
