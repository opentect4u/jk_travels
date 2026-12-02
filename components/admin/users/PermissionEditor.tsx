"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, CircleAlert, Loader2, Save, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline } from "@/components/admin/ui/buttons";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { usePermissionEditor, useSavePermissions, type PermissionCatalogGroup, type PermissionEditorData } from "@/lib/admin/users";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { cn } from "@/lib/utils/cn";

const USERS_HREF = "/admin/role/users";
const keysOfPage = (p: { key: string; ops: string[] }) => p.ops.map((op) => `${p.key}.${op}`);

/** A checkbox that can show "some of them" (indeterminate). */
function Check({ checked, some, onChange, label, className }: { checked: boolean; some?: boolean; onChange: (v: boolean) => void; label: string; className?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = Boolean(some) && !checked; }, [some, checked]);
  return (
    <label className={cn("inline-flex cursor-pointer items-center gap-2 text-sm", className)}>
      <input ref={ref} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 rounded border-slate-300 text-brand focus:ring-brand/30" />
      <span>{label}</span>
    </label>
  );
}

/** /admin/role/users/[id]/permissions : the Superadmin decides, for ONE user, which menus / screens they see and what they may do on each. */
export function PermissionEditorPage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("user", token);
  const query = usePermissionEditor(decoded.id);
  useBreadcrumbLabel(`${USERS_HREF}/${token}`, query.data?.user.name);

  if (decoded.status === "loading" || (decoded.status === "ready" && query.isPending)) return <div className="h-64 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" aria-busy aria-label="Loading permissions" />;
  if (decoded.status === "invalid" || query.isError || !query.data) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl bg-white p-8 text-center ring-1 ring-slate-200">
        <p className="font-semibold text-slate-900">Could not open this user</p>
        <p className="mt-1 text-sm text-slate-500">{query.error?.message ?? "The link is not valid."}</p>
        <Link href={USERS_HREF} className={cn(btnOutline, "mt-4")}>Back to users</Link>
      </div>
    );
  }
  return <Editor data={query.data} />;
}

function Editor({ data }: { data: PermissionEditorData }) {
  const save = useSavePermissions(data.user.id);
  const [granted, setGranted] = useState<Set<string>>(() => new Set(data.granted));
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = useMemo(() => granted.size !== data.granted.length || data.granted.some((k) => !granted.has(k)), [granted, data.granted]);

  const edit = (fn: (next: Set<string>) => void) => { setGranted((cur) => { const next = new Set(cur); fn(next); return next; }); setSaved(false); };
  /** One operation of one page. Giving anything also gives "view"; taking "view" away takes the page's other operations too. */
  const toggleOp = (page: { key: string; ops: string[] }, op: string, on: boolean) =>
    edit((n) => {
      if (on) { n.add(`${page.key}.${op}`); n.add(`${page.key}.view`); }
      else if (op === "view") keysOfPage(page).forEach((k) => n.delete(k));
      else n.delete(`${page.key}.${op}`);
    });
  /** Everything (or nothing) of a set of pages. */
  const setAll = (pages: { key: string; ops: string[] }[], on: boolean) => edit((n) => pages.forEach((p) => keysOfPage(p).forEach((k) => (on ? n.add(k) : n.delete(k)))));

  async function onSave() {
    setError(null);
    try { await save.mutateAsync([...granted]); setSaved(true); } catch (err) { setError(err instanceof Error ? err.message : "Could not save. Please try again."); }
  }

  const header = (
    <PageHeader
      title={`Permissions of ${data.user.name}`}
      description={`${data.user.username}${data.user.roleName ? ` · ${data.user.roleName}` : " · No role yet"}`}
      actions={<Link href={USERS_HREF} className={btnOutline}><ArrowLeft className="size-4" /> Users</Link>}
    />
  );

  if (data.fullAccess) {
    return (
      <>
        {header}
        <p className="flex items-start gap-3 rounded-2xl bg-emerald-50 px-5 py-4 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200"><ShieldCheck className="mt-0.5 size-5 shrink-0" /> A Superadmin always has full access to everything. There is nothing to set.</p>
      </>
    );
  }

  return (
    <div className="pb-24">
      {header}
      <p className="mb-5 text-sm text-slate-600">Tick what this user may see and do. A menu or submenu is shown to them only when they may view at least one of its pages. The change applies at once.</p>
      {saved && !error && <div role="status" className="mb-5 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200"><CheckCircle2 className="size-5 shrink-0" /> Permissions saved.</div>}
      {error && <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {error}</div>}

      <div className="space-y-5">
        {data.catalog.map((g) => <GroupCard key={g.group} group={g} granted={granted} operations={data.operations} toggleOp={toggleOp} setAll={setAll} />)}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="text-xs text-slate-500">{granted.size} permission{granted.size === 1 ? "" : "s"} selected{changed ? " · unsaved changes" : ""}</p>
          <div className="flex items-center gap-3">
            <Link href={USERS_HREF} className={cn(btnOutline, "h-10")}>Back</Link>
            <button type="button" onClick={onSave} disabled={save.isPending || !changed} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} {save.isPending ? "Saving…" : "Save permissions"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function GroupCard({ group, granted, operations, toggleOp, setAll }: {
  group: PermissionCatalogGroup; granted: Set<string>; operations: Record<string, string>;
  toggleOp: (page: { key: string; ops: string[] }, op: string, on: boolean) => void; setAll: (pages: { key: string; ops: string[] }[], on: boolean) => void;
}) {
  const pages = group.sections.flatMap((s) => s.pages);
  const total = pages.flatMap(keysOfPage), have = total.filter((k) => granted.has(k)).length;
  return (
    <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-3">
        <h2 className="text-base font-bold text-slate-900">{group.group}</h2>
        <Check checked={have === total.length} some={have > 0} onChange={(v) => setAll(pages, v)} label={`Everything in ${group.group}`} className="font-semibold text-slate-700" />
      </header>
      <div className="divide-y divide-slate-100">
        {group.sections.map((s) => {
          const keys = s.pages.flatMap(keysOfPage), n = keys.filter((k) => granted.has(k)).length;
          return (
            <div key={s.section} className="px-5 py-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">{s.section}</h3>
                <Check checked={n === keys.length} some={n > 0} onChange={(v) => setAll(s.pages, v)} label="Select all" className="text-xs text-slate-600" />
              </div>
              <ul className="space-y-1">
                {s.pages.map((p) => (
                  <li key={p.key} className="grid items-center gap-x-6 gap-y-1 rounded-lg px-3 py-2 hover:bg-slate-50 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <span className={cn("text-sm font-medium", granted.has(`${p.key}.view`) ? "text-slate-900" : "text-slate-600")}>{p.label}</span>
                    <span className="flex flex-wrap gap-x-5 gap-y-1">
                      {p.ops.map((op) => <Check key={op} checked={granted.has(`${p.key}.${op}`)} onChange={(v) => toggleOp(p, op, v)} label={operations[op] ?? op} />)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
