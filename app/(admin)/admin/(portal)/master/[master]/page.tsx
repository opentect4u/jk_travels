import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MasterListPage } from "@/components/admin/masters/MasterPages";
import { ModuleList } from "@/components/admin/ui/ModulePage";
import { findPage } from "@/config/admin-menu";
import { getMasterDef, masterDefs } from "@/config/masters";

/**
 * /admin/master/<slug>: a built master (config/masters.ts) gets its generated list screen; any other Master menu link keeps the
 * "being rebuilt" placeholder until its master is built. (Branches and employees have their own route folders.)
 */
export function generateStaticParams() {
  return [...masterDefs.map((d) => d.slug), "vehicles", "drivers"].map((master) => ({ master }));
}

export async function generateMetadata({ params }: PageProps<"/admin/master/[master]">): Promise<Metadata> {
  const { master } = await params;
  return { title: getMasterDef(master)?.title ?? findPage(`/admin/master/${master}`)?.title ?? "Master" };
}

/** The page itself never reads `params` (that would tie its shared shell to one URL): the child below reads it inside <Suspense>. */
export default function MasterPage({ params }: PageProps<"/admin/master/[master]">) {
  return (
    <Suspense fallback={<div className="h-72 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" aria-busy aria-label="Loading" />}>
      <MasterBody params={params} />
    </Suspense>
  );
}

async function MasterBody({ params }: Pick<PageProps<"/admin/master/[master]">, "params">) {
  const { master } = await params;
  if (getMasterDef(master)) {
    return (
      // second Suspense: the table and the saved banner read their state from the URL on the client
      <Suspense>
        <MasterListPage slug={master} />
      </Suspense>
    );
  }
  const page = findPage(`/admin/master/${master}`);
  if (!page) notFound();
  return <ModuleList title={page.title} description={page.description} module={page.module} />;
}
