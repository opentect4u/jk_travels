"use client";

import Link from "next/link";
import { Can } from "@/components/admin/auth/Can";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { CircleCheck, Mail, MapPin, Paperclip, Pencil, Phone, Plus, X } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnPrimary, btnSmall } from "@/components/admin/ui/buttons";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { useSession } from "@/lib/admin/auth";
import type { BranchRow } from "@/lib/admin/branches";
import { cn } from "@/lib/utils/cn";
import { withRefs } from "@/lib/utils/idToken";
import { BRANCHES_HREF } from "./BranchForm";

const SAVED_MESSAGES: Record<string, string> = { created: "Branch added successfully.", updated: "Branch details saved." };

const NotProvided = () => <span className="text-xs italic text-slate-400">Not provided</span>;

const addRefs = withRefs("branch"); // each row gets `ref`, the encrypted id used in its Edit link

const columns: Column<BranchRow>[] = [
  {
    key: "name", header: "Branch", sortable: true, width: "sm:w-[28%]",
    cell: (b) => (
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-sm font-bold text-brand" aria-hidden>{b.name.trim().charAt(0).toUpperCase()}</span>
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{b.name}</p>
          <p className="truncate text-xs text-slate-500">{b.type}</p>
        </div>
      </div>
    ),
  },
  { key: "code", header: "Code", sortable: true, width: "w-24 sm:w-28", cell: (b) => <span className="inline-block rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-bold tracking-widest text-slate-700">{b.code}</span> },
  {
    key: "mobile", header: "Contact", sortable: true, hideBelow: "sm", width: "w-[22%]",
    cell: (b) =>
      b.mobile || b.email ? (
        <div className="space-y-1">
          {b.mobile && <p className="flex items-center gap-2 text-slate-800"><Phone className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{b.mobile}</span></p>}
          {b.email && <p className="flex items-center gap-2 text-xs text-slate-500"><Mail className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{b.email}</span></p>}
        </div>
      ) : (
        <NotProvided />
      ),
  },
  {
    key: "city", header: "Location", sortable: true, hideBelow: "md", width: "w-[18%]",
    cell: (b) =>
      b.city || b.state ? (
        <div className="flex items-start gap-2"><MapPin className="mt-0.5 size-3.5 shrink-0 text-slate-400" aria-hidden /><div className="min-w-0"><p className="truncate text-slate-800">{b.city ?? "—"}</p><p className="truncate text-xs text-slate-500">{b.state}</p></div></div>
      ) : (
        <NotProvided />
      ),
  },
  { key: "gstNo", header: "GST No", sortable: true, hideBelow: "lg", width: "w-[16%]", cell: (b) => <Doc value={b.gstNo} attached={b.hasGstAttach} /> },
  { key: "panNo", header: "PAN No", sortable: true, hideBelow: "xl", width: "w-[13%]", cell: (b) => <Doc value={b.panNo} attached={b.hasPanAttach} /> },
  {
    key: "actions", header: <><span className="sr-only sm:not-sr-only">Action</span></>, align: "right", width: "w-20 sm:w-28",
    cell: (b) => <Can page="companies" op="edit"><Link href={`${BRANCHES_HREF}/${b.ref}/edit`} prefetch={false} className={btnSmall} title="Edit" aria-label={`Edit ${b.name}`}><Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span></Link></Can>,
  },
];

function Doc({ value, attached }: { value: string; attached: boolean }) {
  if (!value) return <NotProvided />;
  return (
    <span className="flex items-center gap-1.5 font-mono text-xs text-slate-700">
      <span className="truncate">{value}</span>
      {attached && <Paperclip className="size-3.5 shrink-0 text-emerald-600" aria-label="Document attached" />}
    </span>
  );
}

/** "Saved" banner shown after returning from the add / edit form (?saved=created|updated); fades out by itself. */
function SavedBanner() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const saved = params.get("saved");
  const message = saved ? SAVED_MESSAGES[saved] : undefined;

  const dismiss = () => {
    const next = new URLSearchParams(params.toString());
    next.delete("saved");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(dismiss, 6000);
    return () => clearTimeout(t);
  });

  if (!message) return null;
  return (
    <div role="status" className="menu-in mb-4 flex items-center gap-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 ring-1 ring-emerald-200">
      <CircleCheck className="size-5 shrink-0" /> <span className="flex-1">{message}</span>
      <button type="button" onClick={dismiss} aria-label="Dismiss" className="grid size-7 place-items-center rounded-lg hover:bg-emerald-100"><X className="size-4" /></button>
    </div>
  );
}

export function BranchList() {
  const { data: session } = useSession();
  const canAdd = session?.scope?.mode === "GLOBAL"; // a new branch can only be created while working Globally
  const inBranch = session?.scope?.mode === "BRANCH";

  return (
    <>
      <PageHeader
        title="Branch Master"
        description={inBranch ? `Showing only ${session?.scope?.branchName ?? "your branch"} because you are working in a single branch.` : "All branches (companies) of JK Travels"}
        actions={
          canAdd ? (
            <Can page="companies" op="add"><Link href={`${BRANCHES_HREF}/new`} prefetch={false} className={btnPrimary}><Plus className="size-4" /> Add branch</Link></Can>
          ) : (
            <button type="button" disabled title="Switch to Global mode (avatar menu) to add a branch" className={cn(btnPrimary, "cursor-not-allowed")}><Plus className="size-4" /> Add branch</button>
          )
        }
      />
      <SavedBanner />
      <ServerDataTable<BranchRow>
        queryKey="branches"
        transformRows={addRefs}
        endpoint="/branches"
        columns={columns}
        rowKey={(b) => b.id}
        defaultSort="name"
        searchPlaceholder="Search by name, code, city, GST, PAN…"
        emptyTitle="No branches yet"
        emptyHint="Branches you add will appear here."
      />
    </>
  );
}
