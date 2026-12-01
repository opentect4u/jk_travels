"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

/** A row of any simple master's table (GET /masters/:slug). Field values sit under the keys of the master's definition. */
export interface MasterRow {
  id: number;
  active?: boolean;
  branchId?: number;
  branchName?: string | null;
  canEdit: boolean;
  /** Encrypted id for URLs (added in the browser, see lib/utils/idToken.ts). */
  ref: string;
  [field: string]: unknown;
}

/** One record for the edit form / detail (GET /masters/:slug/:id). */
export interface MasterDetail {
  id: number;
  active?: boolean;
  branchId?: number;
  branchName?: string | null;
  canEdit: boolean;
  [field: string]: unknown;
}

export interface LookupOption {
  value: number;
  label: string;
  inactive?: boolean;
  color?: string;
}

export interface MasterOptions {
  lookups: Record<string, LookupOption[]>;
  hasBranch: boolean;
  /** Branch mode: the record always belongs to the active branch. */
  branchLocked: boolean;
  branches: { id: number; name: string; code: string }[];
  activeBranchId: number | null;
  globalBranchId: number;
}

export const masterKeys = {
  // same second element as the list table's key (queryKey="masters:<slug>"), so one invalidate refreshes list + detail + options
  all: (slug: string) => ["admin", `masters:${slug}`] as const,
  detail: (slug: string, id: number) => ["admin", `masters:${slug}`, "detail", id] as const,
  options: (slug: string) => ["admin", `masters:${slug}`, "form-options"] as const,
};

/** Loaded fresh on every visit and never refetched under the user's hands (a half-edited form must not be overwritten). */
export const useMasterItem = (slug: string, id: number | null) =>
  useQuery({ queryKey: masterKeys.detail(slug, id ?? 0), queryFn: () => apiRequest<MasterDetail>(`/masters/${slug}/${id}`), enabled: id !== null, retry: false, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });

export const useMasterOptions = (slug: string) =>
  useQuery({ queryKey: masterKeys.options(slug), queryFn: () => apiRequest<MasterOptions>(`/masters/${slug}/form-options`), gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

/** Create (no id) or update (id). `values` are plain strings exactly as typed (the backend validates and converts). */
export function useSaveMaster(slug: string, id?: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (values: Record<string, string>) =>
      apiRequest<{ id: number }>(id ? `/masters/${slug}/${id}` : `/masters/${slug}`, { method: id ? "PUT" : "POST", body: JSON.stringify(values), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: masterKeys.all(slug) }),
  });
}
