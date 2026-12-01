"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Globe2, Loader2, SearchX } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { useSelectScope, useSession } from "@/lib/admin/auth";
import { ApiError } from "@/lib/api/client";
import { useBranch } from "@/lib/admin/branches";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { BRANCHES_HREF, BranchForm } from "./BranchForm";

/** /admin/master/companies/new */
export function AddBranchPage() {
  const { data: session } = useSession();
  const select = useSelectScope();
  if (session && session.scope?.mode !== "GLOBAL") {
    return (
      <>
        <PageHeader title="Add branch" />
        <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
          <span className="grid size-14 place-items-center rounded-full bg-brand/10 text-brand"><Globe2 className="size-7" /></span>
          <h2 className="text-lg font-bold text-slate-900">Switch to Global mode to add a branch</h2>
          <p className="max-w-sm text-sm text-slate-500">You are working inside {session.scope?.branchName ?? "a single branch"}. A new branch belongs to the whole company, so it can only be added from the Global view.</p>
          <div className="mt-2 flex gap-3">
            <Link href={BRANCHES_HREF} className={btnOutline}>Back to branches</Link>
            {session.scopeOptions.canGlobal && (
              <button type="button" disabled={select.isPending} onClick={() => select.mutate({ mode: "GLOBAL" })} className={btnPrimary}>
                {select.isPending ? <Loader2 className="size-4 animate-spin" /> : <Globe2 className="size-4" />} Switch to Global
              </button>
            )}
          </div>
        </div>
      </>
    );
  }
  return (
    <>
      <PageHeader title="Add branch" description="Fill in the details of the new branch." />
      <BranchForm />
    </>
  );
}

/** /admin/master/companies/[id]/edit */
export function EditBranchPage() {
  const { id: token } = useParams<{ id: string }>(); // the URL holds an encrypted token, not the id
  const decoded = useDecodedId("branch", token);
  const { data: branch, error, isPending } = useBranch(decoded.id);
  useBreadcrumbLabel(`${BRANCHES_HREF}/${token}`, branch?.name); // token -> "Kolkata Branch"

  if (decoded.status === "loading" || (decoded.status === "ready" && isPending)) return <FormSkeleton />;
  if (decoded.status === "invalid" || error || !branch) {
    const missing = decoded.status === "invalid" || (error instanceof ApiError && error.status === 404);
    return (
      <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
        <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><SearchX className="size-7" /></span>
        <h2 className="text-lg font-bold text-slate-900">{missing ? "Branch not found" : "Could not open this branch"}</h2>
        <p className="max-w-sm text-sm text-slate-500">{missing ? "It may not exist, or it is outside the branch you are working in." : (error?.message ?? "Please try again.")}</p>
        <Link href={BRANCHES_HREF} className={btnOutline}>Back to branches</Link>
      </div>
    );
  }
  return (
    <>
      <PageHeader title="Edit branch" description={`${branch.name} · ${branch.code}`} />
      <BranchForm branch={branch} />
    </>
  );
}

function FormSkeleton() {
  return (
    <div className="space-y-5" aria-busy aria-label="Loading branch">
      <div className="h-8 w-48 animate-pulse rounded bg-slate-200" />
      {[3, 4, 2, 4].map((n, i) => (
        <div key={i} className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <div className="mb-5 h-5 w-40 animate-pulse rounded bg-slate-200" />
          <div className="grid gap-4 sm:grid-cols-2">{Array.from({ length: n }, (_, j) => <div key={j} className="h-11 animate-pulse rounded-xl bg-slate-100" />)}</div>
        </div>
      ))}
    </div>
  );
}
