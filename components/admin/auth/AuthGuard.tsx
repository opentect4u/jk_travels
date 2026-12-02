"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Loader2, ServerCrash, ShieldX } from "lucide-react";
import Link from "next/link";
import { authRoutes } from "@/config/auth";
import { HOME_HREF } from "@/config/admin-menu";
import { canOpen } from "@/config/permissions";
import { useSession } from "@/lib/admin/auth";
import { AuthApiError } from "@/lib/auth/api";

/**
 * `requireScope={false}` is for the branch chooser page itself.
 * Wraps the signed-in part of the admin portal. The session is verified by the backend (not just "a cookie exists");
 * if it is missing, expired, revoked or the account is disabled, the user goes back to the login page with the reason.
 */
export function AuthGuard({ children, requireScope = true }: { children: ReactNode; requireScope?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const { data, error, isPending, refetch } = useSession();
  // An employee with no role yet gets the dashboard (with a "no role assigned" message) and their account settings, nothing else.
  const noRole = Boolean(data && data.user.role === null);
  const allowedWithoutRole = pathname === HOME_HREF || pathname.startsWith("/admin/settings");

  const rejected = error instanceof AuthApiError && (error.status === 401 || error.status === 423);
  useEffect(() => {
    if (!rejected) return;
    const reason = (error.extra.reason as string | undefined) ?? (error.code === "UNAUTHENTICATED" ? "" : error.code);
    router.replace(reason ? `${authRoutes.login}?reason=${encodeURIComponent(reason)}` : authRoutes.login);
  }, [rejected, error, router]);

  // Signed in but has not chosen Global / a branch yet -> the chooser (the backend refuses data requests until then).
  const needsScope = Boolean(data && requireScope && !noRole && !data.scope);
  useEffect(() => {
    if (needsScope) router.replace(authRoutes.selectScope);
  }, [needsScope, router]);

  useEffect(() => {
    if (noRole && !allowedWithoutRole) router.replace(HOME_HREF);
  }, [noRole, allowedWithoutRole, router]);

  // A signed-in user without the permission for this screen sees a notice instead of it (the backend refuses the data requests anyway).
  const denied = Boolean(data && !noRole && !needsScope && !canOpen(pathname, data.permissions));

  // Children are always rendered on the server (hidden until the session is verified) so Next can still prerender
  // the pages inside; they hold no private data - every API call is authenticated by the backend anyway.
  if (denied) {
    return (
      <div className="mx-auto grid max-w-lg place-items-center gap-3 px-6 py-24 text-center" role="alert">
        <span className="grid size-14 place-items-center rounded-full bg-red-50 text-red-500"><ShieldX className="size-7" aria-hidden /></span>
        <h1 className="text-lg font-bold text-slate-900">You do not have access to this page</h1>
        <p className="max-w-sm text-sm text-slate-500">Ask the Superadmin to give you the permission if you need it.</p>
        <Link href={HOME_HREF} className="rounded-lg bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-dark">Go to the dashboard</Link>
      </div>
    );
  }
  if (data && !needsScope && !(noRole && !allowedWithoutRole)) return <>{children}</>;

  if (error && !rejected) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center">
        <div className="max-w-sm space-y-4">
          <ServerCrash className="mx-auto size-10 text-gray-400" />
          <p className="font-semibold text-gray-800">{error.message}</p>
          <button type="button" onClick={() => refetch()} className="rounded-lg bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="grid min-h-screen place-items-center" aria-busy={isPending}>
        <Loader2 className="size-8 animate-spin text-brand" aria-label="Checking your session" />
      </div>
      <div hidden>{children}</div>
    </>
  );
}
