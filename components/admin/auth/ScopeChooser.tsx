"use client";

import { useRouter } from "next/navigation";
import { Building2, CircleAlert, Globe2, Loader2, LogOut } from "lucide-react";
import { authRoutes } from "@/config/auth";
import { useLogout, useSelectScope, useSession } from "@/lib/admin/auth";
import type { ScopeInput } from "@/lib/auth/api";
import { cn } from "@/lib/utils/cn";

/** Same server rule as the backend: key identifying a choice, to highlight "current" and show its spinner. */
const keyOf = (input: ScopeInput) => (input.mode === "GLOBAL" ? "GLOBAL" : `BRANCH:${input.branchId}`);

/** Shown right after login for Superadmin / multi-branch users: work globally or inside one branch. */
export function ScopeChooser() {
  const router = useRouter();
  const { data: session } = useSession();
  const select = useSelectScope();
  const logout = useLogout();
  if (!session) return null;

  const { scopeOptions: options, scope, user } = session;
  const current = scope ? keyOf(scope.mode === "GLOBAL" ? { mode: "GLOBAL" } : { mode: "BRANCH", branchId: scope.branchId! }) : null;
  const pending = select.isPending ? keyOf(select.variables) : null;

  function choose(input: ScopeInput) {
    if (select.isPending) return;
    select.mutate(input, { onSuccess: () => router.replace(authRoutes.home) });
  }

  const empty = !options.canGlobal && options.branches.length === 0;

  return (
    <div className="space-y-5">
      <div className="auth-rise text-white">
        <h1 className="text-3xl font-extrabold tracking-tight drop-shadow">Hello, {user.name.split(" ")[0]}</h1>
        <p className="mt-2 text-white/80">
          {empty ? "No branch is assigned to your account." : options.canGlobal ? "Choose how you want to work. You can switch any time from the top bar." : "Choose the branch you want to work in."}
        </p>
      </div>

      <div className="auth-rise rounded-3xl border border-white/25 bg-white/10 p-4 shadow-2xl shadow-black/30 ring-1 ring-white/10 backdrop-blur-xl sm:p-6" style={{ animationDelay: "0.08s" }}>
        {empty ? (
          <p className="flex items-start gap-3 rounded-xl bg-amber-400/20 px-4 py-3 text-sm font-medium text-amber-50 ring-1 ring-amber-300/50">
            <CircleAlert className="mt-0.5 size-5 shrink-0" /> Please ask your administrator to assign you to a branch, then sign in again.
          </p>
        ) : (
          <ul className="grid gap-3">
            {options.canGlobal && (
              <Option
                icon={<Globe2 className="size-6" />}
                title="Global"
                subtitle="Superadmin · all branches together"
                active={current === "GLOBAL"}
                loading={pending === "GLOBAL"}
                disabled={select.isPending}
                onClick={() => choose({ mode: "GLOBAL" })}
              />
            )}
            {options.branches.map((b) => {
              const k = keyOf({ mode: "BRANCH", branchId: b.id });
              return (
                <Option
                  key={b.id}
                  icon={<Building2 className="size-6" />}
                  title={b.name}
                  subtitle={[b.type, b.code].filter(Boolean).join(" · ")}
                  active={current === k}
                  loading={pending === k}
                  disabled={select.isPending}
                  onClick={() => choose({ mode: "BRANCH", branchId: b.id })}
                />
              );
            })}
          </ul>
        )}

        {select.isError && (
          <p role="alert" className="mt-4 flex items-start gap-3 rounded-xl bg-red-500/25 px-4 py-3 text-sm font-medium text-red-50 ring-1 ring-red-300/50">
            <CircleAlert className="mt-0.5 size-5 shrink-0" /> {select.error.message}
          </p>
        )}
      </div>

      <button type="button" onClick={() => logout.mutate()} disabled={logout.isPending} className="auth-rise mx-auto flex items-center gap-2 text-sm text-white/80 hover:text-white disabled:opacity-60" style={{ animationDelay: "0.14s" }}>
        <LogOut className="size-4" /> Sign out
      </button>
    </div>
  );
}

function Option({ icon, title, subtitle, active, loading, disabled, onClick }: { icon: React.ReactNode; title: string; subtitle: string; active: boolean; loading: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-current={active || undefined}
        className={cn(
          "flex w-full items-center gap-4 rounded-2xl px-4 py-4 text-left text-white ring-1 transition hover:-translate-y-0.5 hover:bg-white/20 disabled:cursor-wait disabled:hover:translate-y-0",
          active ? "bg-white/25 ring-white/70" : "bg-white/10 ring-white/25",
        )}
      >
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-white/15 ring-1 ring-white/30">{loading ? <Loader2 className="size-6 animate-spin" /> : icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-bold">{title}</span>
          {subtitle && <span className="block truncate text-xs text-white/75">{subtitle}</span>}
        </span>
        {active && <span className="rounded-full bg-white/25 px-2.5 py-0.5 text-xs font-semibold">Current</span>}
      </button>
    </li>
  );
}
