"use client";

import Link from "next/link";
import { MapPin, SearchX, Truck } from "lucide-react";
import { btnOutline } from "@/components/admin/ui/buttons";
import { ApiError } from "@/lib/api/client";
import type { SupplierSummary } from "@/lib/admin/supplierAddresses";
import { cn } from "@/lib/utils/cn";

export function NotFound({ what, error, backHref }: { what: string; error?: Error | null; backHref: string }) {
  const missing = !error || (error instanceof ApiError && error.status === 404);
  return (
    <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
      <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><SearchX className="size-7" /></span>
      <h2 className="text-lg font-bold text-slate-900">{missing ? `${what} not found` : `Could not open this ${what.toLowerCase()}`}</h2>
      <p className="max-w-sm text-sm text-slate-500">{missing ? "It may not exist, or it is outside the branch you are working in." : (error?.message ?? "Please try again.")}</p>
      <Link href={backHref} className={btnOutline}>Back</Link>
    </div>
  );
}
export const Skeleton = () => <div className="space-y-5" aria-busy aria-label="Loading"><div className="h-8 w-56 animate-pulse rounded bg-slate-200" /><div className="h-64 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" /></div>;

/** The supplier a screen belongs to. */
export function SupplierBar({ s }: { s: SupplierSummary }) {
  return (
    <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl bg-white px-4 py-3 text-sm ring-1 ring-slate-200">
      <span className="inline-flex items-center gap-2 font-semibold text-slate-900"><Truck className="size-4 text-brand" aria-hidden />{s.name}</span>
      {s.owner && <span className="text-slate-600">{s.owner}</span>}
      <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold", s.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{s.active ? "Active" : "Inactive"}</span>
      {s.branchName && <span className="inline-flex items-center gap-2 text-slate-500"><MapPin className="size-4 text-slate-400" aria-hidden />{s.branchName}</span>}
    </div>
  );
}
