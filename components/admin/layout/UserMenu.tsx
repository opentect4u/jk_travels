"use client";

import Link from "next/link";
import { Building2, Check, CircleAlert, Globe2, Loader2, LogOut, Repeat2, Settings } from "lucide-react";
import { useLogout, useSelectScope, useSession } from "@/lib/admin/auth";
import type { ScopeInput } from "@/lib/auth/api";
import type { MenuController } from "@/lib/admin/useMenuController";
import { cn } from "@/lib/utils/cn";
import { HoverMenu } from "./HoverMenu";

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/** Avatar at the right end: welcome, who/where you are, switch mode (Global / branch), settings, logout. */
export function UserMenu({ ctl }: { ctl: MenuController }) {
  const { data: session } = useSession();
  const select = useSelectScope();
  const logout = useLogout();
  if (!session) return <span className="size-10 animate-pulse rounded-full bg-slate-200" aria-hidden />;

  const { user, scope, scopeOptions: o } = session;
  const isGlobal = scope?.mode === "GLOBAL";
  const where = !scope ? "No branch selected" : isGlobal ? "Global · All branches" : (scope.branchName ?? "Branch");
  const WhereIcon = isGlobal ? Globe2 : Building2;
  const choices = o.branches.length + (o.canGlobal ? 1 : 0);

  const pick = (input: ScopeInput) => select.mutate(input, { onSuccess: ctl.hide });
  const row = "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors disabled:opacity-60";

  return (
    <HoverMenu
      id="user"
      ctl={ctl}
      label={`Account menu for ${user.name}`}
      triggerClassName={cn("grid size-10 place-items-center rounded-full bg-brand text-sm font-bold text-white ring-2 ring-offset-2 transition", ctl.openId === "user" ? "ring-brand/40" : "ring-transparent hover:ring-brand/30")}
      trigger={initials(user.name)}
      panelPosition="absolute right-0 top-full pt-2"
    >
      <div className="w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10">
        {/* who */}
        <div className="flex items-center gap-3 bg-slate-50 px-4 py-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-brand text-base font-bold text-white">{initials(user.name)}</span>
          <div className="min-w-0">
            <p className="text-xs text-slate-500">Welcome back,</p>
            <p className="truncate text-base font-bold text-slate-900">{user.name}</p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
              <span className="rounded-full bg-brand/10 px-2 py-0.5 font-semibold text-brand">{user.roleName ?? "No role"}</span>
              <span className="inline-flex min-w-0 items-center gap-1"><WhereIcon className="size-3.5 shrink-0" aria-hidden /> <span className="truncate">{where}</span></span>
            </p>
          </div>
        </div>

        {/* switch mode */}
        <div className="border-t border-slate-100 p-2">
          <p className="flex items-center gap-2 px-3 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400"><Repeat2 className="size-3.5" aria-hidden /> Switch mode</p>
          {choices <= 1 ? (
            <p className="px-3 pb-2 text-xs text-slate-500">Only one branch is assigned to you.</p>
          ) : (
            <ul role="listbox" aria-label="Working mode" className="max-h-52 overflow-y-auto">
              {o.canGlobal && (
                <Option icon={<Globe2 className="size-4" />} label="Global" hint="All branches" active={isGlobal} busy={select.isPending && select.variables?.mode === "GLOBAL"} disabled={select.isPending} onClick={() => pick({ mode: "GLOBAL" })} cls={row} />
              )}
              {o.branches.map((b) => (
                <Option
                  key={b.id}
                  icon={<Building2 className="size-4" />}
                  label={b.name}
                  hint={b.code}
                  active={scope?.mode === "BRANCH" && scope.branchId === b.id}
                  busy={select.isPending && select.variables?.mode === "BRANCH" && select.variables.branchId === b.id}
                  disabled={select.isPending}
                  onClick={() => pick({ mode: "BRANCH", branchId: b.id })}
                  cls={row}
                />
              ))}
            </ul>
          )}
          {select.isError && (
            <p role="alert" className="mx-1 mb-1 flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700"><CircleAlert className="mt-0.5 size-4 shrink-0" /> {select.error.message}</p>
          )}
        </div>

        {/* settings / logout */}
        <div className="border-t border-slate-100 p-2">
          <Link href="/admin/settings" prefetch={false} role="menuitem" onClick={ctl.hide} className={cn(row, "text-slate-700 hover:bg-slate-100")}>
            <Settings className="size-4 text-slate-500" aria-hidden /> Settings
          </Link>
          <button type="button" role="menuitem" onClick={() => logout.mutate()} disabled={logout.isPending} className={cn(row, "text-red-600 hover:bg-red-50")}>
            {logout.isPending ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" aria-hidden />} Logout
          </button>
        </div>
      </div>
    </HoverMenu>
  );
}

function Option({ icon, label, hint, active, busy, disabled, onClick, cls }: { icon: React.ReactNode; label: string; hint?: string; active: boolean; busy: boolean; disabled: boolean; onClick: () => void; cls: string }) {
  return (
    <li role="option" aria-selected={active}>
      <button type="button" disabled={disabled} onClick={onClick} className={cn(cls, active ? "bg-brand/10 font-semibold text-brand" : "text-slate-700 hover:bg-slate-100")}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : icon}
        <span className="min-w-0 flex-1 truncate">{label}{hint && <span className="ml-2 text-xs font-normal text-slate-400">{hint}</span>}</span>
        {active && <Check className="size-4" aria-hidden />}
      </button>
    </li>
  );
}
