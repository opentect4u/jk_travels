"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Lock, SearchX } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline } from "@/components/admin/ui/buttons";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { ApiError } from "@/lib/api/client";
import { MASTER_BASE, getMasterDef, type MasterDef } from "@/config/masters";
import { useMasterItem } from "@/lib/admin/masters";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { MasterForm } from "./MasterForm";
import { MasterList } from "./MasterList";
import { notFound } from "next/navigation";

function useDef(): MasterDef {
  const { master } = useParams<{ master: string }>();
  const def = getMasterDef(master);
  if (!def) notFound();
  return def;
}

/** /admin/master/<slug> */
export function MasterListPage({ slug }: { slug: string }) {
  const def = getMasterDef(slug);
  if (!def) notFound();
  return <MasterList def={def} />;
}

/** /admin/master/<slug>/new */
export function MasterAddPage() {
  const def = useDef();
  return (
    <>
      <PageHeader title={`Add ${def.singular}`} description={def.description} />
      <MasterForm def={def} />
    </>
  );
}

function Notice({ def, icon, title, text }: { def: MasterDef; icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
      <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400">{icon}</span>
      <h2 className="text-lg font-bold text-slate-900">{title}</h2>
      <p className="max-w-sm text-sm text-slate-500">{text}</p>
      <Link href={`${MASTER_BASE}/${def.slug}`} className={btnOutline}>Back to {def.title.toLowerCase()}</Link>
    </div>
  );
}

/** /admin/master/<slug>/[id]/edit  (the URL holds an encrypted token, not the id) */
export function MasterEditPage() {
  const def = useDef();
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId(`master:${def.slug}`, token);
  const { data: item, error, isPending } = useMasterItem(def.slug, decoded.id);
  const name = item ? String(item.name ?? "") : undefined;
  useBreadcrumbLabel(`${MASTER_BASE}/${def.slug}/${token}`, name);

  if (decoded.status === "loading" || (decoded.status === "ready" && isPending)) return <div className="space-y-4" aria-busy aria-label="Loading"><div className="h-8 w-48 animate-pulse rounded bg-slate-200" /><div className="h-64 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" /></div>;
  if (decoded.status === "invalid" || error || !item) {
    const missing = decoded.status === "invalid" || (error instanceof ApiError && error.status === 404);
    return <Notice def={def} icon={<SearchX className="size-7" />} title={missing ? `${def.singular[0].toUpperCase()}${def.singular.slice(1)} not found` : "Could not open this record"} text={missing ? "It may not exist, or it is outside the branch you are working in." : (error?.message ?? "Please try again.")} />;
  }
  if (!item.canEdit) return <Notice def={def} icon={<Lock className="size-7" />} title="You cannot edit this record" text="It is shared by all branches. Switch to Global mode (avatar menu) to change it." />;
  return (
    <>
      <PageHeader title={`Edit ${def.singular}`} description={name} />
      <MasterForm def={def} item={item} />
    </>
  );
}
