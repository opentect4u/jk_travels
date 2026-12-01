"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { authRoutes } from "@/config/auth";
import { fetchSession, logout, selectScope, type ScopeInput, type SessionData } from "@/lib/auth/api";

export const authKeys = { session: ["auth", "session"] as const };

/** Who is signed in. Re-checked when the tab regains focus, so a revoked/expired session is noticed quickly. */
export function useSession() {
  return useQuery({
    queryKey: authKeys.session,
    queryFn: fetchSession,
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
}

/** Sign out: the backend ends the user's sessions on EVERY device, then we clear the cache and go to the login page. */
export function useLogout() {
  const qc = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: async () => {
      const csrf = qc.getQueryData<SessionData>(authKeys.session)?.csrfToken ?? (await fetchSession()).csrfToken;
      await logout(csrf);
    },
    onSettled: () => {
      qc.clear();
      router.replace(`${authRoutes.login}?reason=LOGOUT`);
    },
  });
}

/**
 * Choose or switch the working scope (Global / one branch). The backend stores it on the session and filters every
 * list, report and master by it, so after a switch all cached admin data is dropped and re-fetched for the new scope.
 */
export function useSelectScope() {
  const qc = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: async (input: ScopeInput) => {
      const csrf = qc.getQueryData<SessionData>(authKeys.session)?.csrfToken ?? (await fetchSession()).csrfToken;
      return selectScope(csrf, input);
    },
    onSuccess: ({ scope }) => {
      qc.setQueryData<SessionData>(authKeys.session, (old) => (old ? { ...old, scope } : old));
      void qc.resetQueries({ predicate: (q) => q.queryKey[0] === "admin" });
      router.refresh();
    },
  });
}

/** The session's CSRF token (fetched if the cache is empty). Every state-changing call to the backend must send it as X-CSRF-Token. */
export function useCsrfToken() {
  const qc = useQueryClient();
  return useCallback(async () => qc.getQueryData<SessionData>(authKeys.session)?.csrfToken ?? (await fetchSession()).csrfToken, [qc]);
}
