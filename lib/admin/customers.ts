"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

/** One row of the customer table (GET /customers). */
export interface CustomerRow {
  id: number;
  name: string;
  mobile: string;
  email: string;
  address: string;
  isSupplier: boolean;
  supplierName: string | null;
  divisions: number;
  active: boolean;
  branchId: number;
  branchName: string | null;
  /** Encrypted id for URLs (added in the browser, see lib/utils/idToken.ts). */
  ref: string;
}

/** What the form needs (GET /customers/:id). */
export interface CustomerDetail {
  id: number;
  name: string;
  mobile: string;
  email: string;
  address: string;
  isSupplier: boolean;
  supplierId: number | null;
  active: boolean;
  branchId: number;
  branchName: string | null;
  divisions: number;
}

export interface SupplierOption { id: number; name: string; owner: string; active: boolean }

export interface CustomerFormOptions {
  branches: { id: number; name: string; code: string }[];
  /** Branch mode: the customer always belongs to the active branch. */
  branchLocked: boolean;
  activeBranchId: number | null;
  /** Suppliers of the chosen branch that are free (or already linked to this customer). */
  suppliers: SupplierOption[];
}

export const customerKeys = {
  all: ["admin", "customers"] as const,
  detail: (id: number) => ["admin", "customers", "detail", id] as const,
  options: (branchId: string, customerId: number) => ["admin", "customers", "form-options", branchId, customerId] as const,
};

/** Loaded fresh on every visit and never refetched under the user's hands (a half-edited form must not be overwritten). */
export const useCustomer = (id: number | null) =>
  useQuery({ queryKey: customerKeys.detail(id ?? 0), queryFn: () => apiRequest<CustomerDetail>(`/customers/${id}`), enabled: id !== null, retry: false, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });

/** Branches + the suppliers that can be linked in `branchId` (Global mode picks the branch in the form; branch mode ignores it). */
export const useCustomerFormOptions = (branchId: string, customerId = 0) =>
  useQuery({
    queryKey: customerKeys.options(branchId, customerId),
    queryFn: () => apiRequest<CustomerFormOptions>(`/customers/form-options?branchId=${encodeURIComponent(branchId)}&customerId=${customerId}`),
    gcTime: 0, staleTime: 0, refetchOnWindowFocus: false, placeholderData: (prev) => prev,
  });

/** Create (no id) or update (id). */
export function useSaveCustomer(id?: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: Record<string, string>) =>
      apiRequest<{ id: number }>(id ? `/customers/${id}` : "/customers", { method: id ? "PUT" : "POST", body: JSON.stringify(body), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: customerKeys.all }),
  });
}
