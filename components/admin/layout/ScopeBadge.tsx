"use client";

import { Building2, Globe2 } from "lucide-react";
import { useSession } from "@/lib/admin/auth";

/** Always-visible reminder of WHERE the user is working (everything on screen is filtered by it). Switching is in the avatar menu. */
export function ScopeBadge() {
  const { data } = useSession();
  if (!data?.scope) return null;
  const isGlobal = data.scope.mode === "GLOBAL";
  const Icon = isGlobal ? Globe2 : Building2;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200" title="Everything on screen is filtered to this">
      <Icon className="size-3.5 text-brand" aria-hidden />
      {isGlobal ? "Global · All branches" : (data.scope.branchName ?? "Branch")}
    </span>
  );
}
