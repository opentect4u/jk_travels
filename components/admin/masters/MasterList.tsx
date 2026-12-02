"use client";

import Link from "next/link";
import { Can } from "@/components/admin/auth/Can";
import { Globe2, Lock, Pencil, Plus } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { SavedBanner } from "@/components/admin/ui/SavedBanner";
import { btnPrimary, btnSmall } from "@/components/admin/ui/buttons";
import { ColorDot } from "@/components/admin/form/controls";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { MASTER_BASE, type MasterColumn, type MasterDef } from "@/config/masters";
import type { MasterRow } from "@/lib/admin/masters";
import { cn } from "@/lib/utils/cn";
import { withRefs } from "@/lib/utils/idToken";

const pill = "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";
const NotProvided = () => <span className="text-xs italic text-slate-400">Not provided</span>;
const text = (row: MasterRow, key: string) => (row[key] == null ? "" : String(row[key]));

/** The content of one cell, chosen by the column's `kind` (see config/masters.ts). */
function renderCell(def: MasterDef, col: MasterColumn, row: MasterRow): React.ReactNode {
  const Icon = def.icon;
  const value = text(row, col.key);
  switch (col.kind) {
    case "title": {
      const color = typeof row.color === "string" ? row.color : null; // labels: the tile takes the label's colour
      return (
        <div className="flex items-center gap-3">
          <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", color ? "text-white" : "bg-brand/10 text-brand")} style={color ? { background: color } : undefined} aria-hidden><Icon className="size-5" /></span>
          <div className="min-w-0">
            <p className="break-words font-semibold text-slate-900">{value}</p>
            {col.sub && text(row, col.sub) && <p className="break-words text-xs text-slate-500">{text(row, col.sub)}</p>}
            {col.phoneSub && <p className="truncate text-xs text-slate-500 sm:hidden">{col.phoneSub(row)}</p>}
          </div>
        </div>
      );
    }
    case "code":
      return value ? <span className="inline-block rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-bold tracking-widest text-slate-700">{value}</span> : <NotProvided />;
    case "count": {
      const n = Number(row[col.key] ?? 0);
      return (
        <div>
          <p className={cn("text-base font-bold tabular-nums", n === 0 ? "text-slate-300" : "text-slate-900")}>{n.toLocaleString("en-IN")}</p>
          {col.parts && <p className="truncate text-xs text-slate-500">{col.parts.map((p) => `${p.label} ${Number(row[p.key] ?? 0).toLocaleString("en-IN")}`).join(" · ")}</p>}
        </div>
      );
    }
    case "percent":
      return value ? <span className="font-semibold text-slate-800">{value} %</span> : <NotProvided />;
    case "color":
      return <span className="inline-flex items-center gap-2 text-slate-700">{typeof row.color === "string" && <ColorDot color={row.color} />}{value || <NotProvided />}</span>;
    default:
      return value || <NotProvided />;
  }
}

/** Builds the table columns from the master's definition, plus Status, Applies-to and Action columns where the table has them. */
function buildColumns(def: MasterDef): Column<MasterRow>[] {
  const cols: Column<MasterRow>[] = def.columns.map((c) => ({ key: c.key, header: c.header, sortable: c.sortable, sortKey: c.sortKey, width: c.width, hideBelow: c.hideBelow, cell: (row) => renderCell(def, c, row) }));
  if (def.hasBranch) {
    cols.push({
      key: "branchName", header: "Applies to", sortable: true, sortKey: "branch", width: "w-[20%]", hideBelow: "sm",
      cell: (r) => (r.branchId === 0 ? <span className={cn(pill, "bg-brand/10 text-brand")}><Globe2 className="mr-1 size-3.5" aria-hidden />All branches</span> : <span className={cn(pill, "bg-slate-100 text-slate-700")}>{r.branchName ?? "—"}</span>),
    });
  }
  if (def.hasStatus) {
    cols.push({ key: "status", header: "Status", sortable: true, width: "w-28", cell: (r) => <span className={cn(pill, r.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{r.active ? "Active" : "Inactive"}</span> });
  }
  cols.push({
    key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-20 sm:w-28",
    cell: (r) =>
      r.canEdit ? (
        <Can page={def.slug} op="edit"><Link href={`${MASTER_BASE}/${def.slug}/${r.ref}/edit`} prefetch={false} className={btnSmall} title="Edit" aria-label={`Edit ${text(r, "name")}`}><Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span></Link></Can>
      ) : (
        <span className="inline-flex h-8 cursor-not-allowed items-center rounded-lg px-3 text-xs font-semibold text-slate-400 ring-1 ring-slate-200" title="This is shared by all branches. Switch to Global mode to change it." aria-label="Editing not allowed"><Lock className="size-3.5" /></span>
      ),
  });
  return cols;
}

/** List screen of a simple master: title, Add button, saved banner and the global server-side table. */
export function MasterList({ def }: { def: MasterDef }) {
  const addRefs = withRefs(`master:${def.slug}`); // each row gets `ref`, the encrypted id used in its Edit link
  return (
    <>
      <PageHeader
        title={def.title}
        description={def.description}
        actions={<Can page={def.slug} op="add"><Link href={`${MASTER_BASE}/${def.slug}/new`} prefetch={false} className={btnPrimary}><Plus className="size-4" /> Add {def.singular}</Link></Can>}
      />
      <SavedBanner messages={{ created: `${def.singular[0].toUpperCase()}${def.singular.slice(1)} added successfully.`, updated: "Changes saved." }} />
      <ServerDataTable<MasterRow>
        queryKey={`masters:${def.slug}`}
        endpoint={`/masters/${def.slug}`}
        transformRows={addRefs}
        columns={buildColumns(def)}
        rowKey={(r) => r.id}
        defaultSort={def.defaultSort}
        searchPlaceholder={def.searchPlaceholder}
        emptyTitle={`No ${def.title.toLowerCase()} yet`}
        emptyHint={`${def.title} you add will appear here.`}
      />
    </>
  );
}
