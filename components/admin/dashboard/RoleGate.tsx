"use client";

import type { ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import { useSession } from "@/lib/admin/auth";

/** Shows the dashboard to everyone who has a role; an employee with no role yet sees this notice instead (the menus are disabled too). */
export function RoleGate({ children }: { children: ReactNode }) {
  const { data } = useSession();
  if (!data || data.user.role !== null) return <>{children}</>;
  return (
    <div role="status" className="mx-auto mt-6 grid max-w-xl place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
      <span className="grid size-14 place-items-center rounded-full bg-amber-50 text-amber-600"><ShieldAlert className="size-7" aria-hidden /></span>
      <h1 className="text-lg font-bold text-slate-900">No role has been provided</h1>
      <p className="max-w-sm text-sm text-slate-500">
        Hello {data.user.name}, your account is active but no role has been assigned to you yet, so the menus are disabled.
        Please contact your administrator. Once a role is assigned, reload this page to continue.
      </p>
    </div>
  );
}
