"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Loader2, ServerCrash } from "lucide-react";
import { authRoutes } from "@/config/auth";
import { useSession } from "@/lib/admin/auth";
import { AuthApiError } from "@/lib/auth/api";

/**
 * `requireScope={false}` is for the branch chooser page itself.
 * Wraps the signed-in part of the admin portal. The session is verified by the backend (not just "a cookie exists");
 * if it is missing, expired, revoked or the account is disabled, the user goes back to the login page with the reason.
 */
export function AuthGuard({ children, requireScope = true }: { children: ReactNode; requireScope?: boolean }) {
  const router = useRouter();
  const { data, error, isPending, refetch } = useSession();

  const rejected = error instanceof AuthApiError && (error.status === 401 || error.status === 423);
  useEffect(() => {
    if (!rejected) return;
    const reason = (error.extra.reason as string | undefined) ?? (error.code === "UNAUTHENTICATED" ? "" : error.code);
    router.replace(reason ? `${authRoutes.login}?reason=${encodeURIComponent(reason)}` : authRoutes.login);
  }, [rejected, error, router]);

  // Signed in but has not chosen Global / a branch yet -> the chooser (the backend refuses data requests until then).
  const needsScope = Boolean(data && requireScope && !data.scope);
  useEffect(() => {
    if (needsScope) router.replace(authRoutes.selectScope);
  }, [needsScope, router]);

  // Children are always rendered on the server (hidden until the session is verified) so Next can still prerender
  // the pages inside; they hold no private data - every API call is authenticated by the backend anyway.
  if (data && !needsScope) return <>{children}</>;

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
