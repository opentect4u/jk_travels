"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { getPublicKey } from "@/lib/auth/api";
import { encryptPayload } from "@/lib/auth/crypto";
import { useCsrfToken } from "./auth";

/** One row of the user table (GET /users). `role` is null while the user has no role yet. */
export interface UserRow {
  id: number;
  employeeId: number;
  name: string;
  empCode: string | null;
  username: string;
  email: string;
  roleId: number | null;
  role: "SUPERADMIN" | "ADMIN" | "EMPLOYEE" | "OTHER" | null;
  roleName: string | null;
  loginAllowed: boolean;
  employeeActive: boolean;
  locked: boolean;
  lockedAt: string | null;
  failedAttempts: number;
  lastLoginAt: string | null;
  passwordChangedAt: string | null;
  branches: { id: number; name: string }[];
  /** Encrypted id for URLs (added in the browser, see lib/utils/idToken.ts). */
  ref: string;
}

/** The choices of the three filters and the password rule (GET /users/form-options). */
export interface UserOptions {
  userTypes: { value: string; label: string }[];
  branches: { id: number; name: string }[];
  password: { minLength: number; maxLength: number };
  maxLockNoteLength: number;
}

export const userKeys = { all: ["admin", "users"] as const, options: ["admin", "users", "options"] as const };

export const useUserOptions = () =>
  useQuery({ queryKey: userKeys.options, queryFn: () => apiRequest<UserOptions>("/users/form-options"), staleTime: 60_000, retry: false, refetchOnWindowFocus: false });

/** Lock / unlock / reset: every action refreshes the user list (its cache key starts with ["admin", "users"]). */
function useUserAction<V>(path: (v: V) => string, body: (v: V) => Promise<unknown> | unknown) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (v: V) => apiRequest<unknown>(path(v), { method: "POST", body: JSON.stringify(await body(v)), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: userKeys.all }),
  });
}

export const useLockUser = () => useUserAction<{ id: number; note: string }>((v) => `/users/${v.id}/lock`, (v) => ({ note: v.note }));
export const useUnlockUser = () => useUserAction<{ id: number }>((v) => `/users/${v.id}/unlock`, () => ({}));
/** The new password travels RSA-encrypted, exactly like at sign-in. */
export const useResetPassword = () =>
  useUserAction<{ id: number; password: string }>((v) => `/users/${v.id}/reset-password`, async (v) => {
    const { publicKey } = await getPublicKey();
    return { encryptedPassword: await encryptPayload(publicKey, { p: v.password, t: Date.now() }) };
  });

// ---- the permission editor (Superadmin) ------------------------------------------------------------------------------------------
export interface PermissionPage { key: string; label: string; ops: string[] }
export interface PermissionCatalogGroup { group: string; sections: { section: string; pages: PermissionPage[] }[] }
export interface PermissionEditorData {
  user: { id: number; name: string; username: string; role: string | null; roleName: string | null };
  /** The Superadmin always has everything: nothing to edit. */
  fullAccess: boolean;
  catalog: PermissionCatalogGroup[];
  operations: Record<string, string>;
  granted: string[];
}

/** Always loaded fresh: the editor starts from what is stored now. */
export const usePermissionEditor = (userId: number | null) =>
  useQuery({ queryKey: ["admin", "users", "permissions", userId ?? 0], queryFn: () => apiRequest<PermissionEditorData>(`/users/${userId}/permissions`), enabled: userId !== null, retry: false, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });

export function useSavePermissions(userId: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (permissions: string[]) =>
      apiRequest<{ granted: string[]; added: number; removed: number }>(`/users/${userId}/permissions`, { method: "PUT", body: JSON.stringify({ permissions }), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: userKeys.all }),
  });
}
