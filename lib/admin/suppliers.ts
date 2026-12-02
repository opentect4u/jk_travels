"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";
import type { AddressRow } from "./supplierAddresses";

/** One row of the supplier table (GET /suppliers). */
export interface SupplierRow {
  id: number;
  name: string;
  owner: string;
  mobile: string;
  mobile2: string;
  email: string;
  isCustomer: boolean;
  customerName: string | null;
  addresses: number;
  vehicles: number;
  drivers: number;
  agreements: number;
  active: boolean;
  branchId: number;
  branchName: string | null;
  /** Encrypted id for URLs (added in the browser, see lib/utils/idToken.ts). */
  ref: string;
}

/** What the form needs (GET /suppliers/:id). */
export interface SupplierDetail {
  id: number;
  name: string;
  owner: string;
  mobile: string;
  mobile2: string;
  email: string;
  isCustomer: boolean;
  customerId: number | null;
  active: boolean;
  branchId: number;
  branchName: string | null;
  bankName: string;
  bankBranch: string;
  branchCode: string;
  accountTypeId: number | null;
  holderName: string;
  accountNo: string;
  ifscCode: string;
  bankAddress: string;
  billingPatternId: number | null;
  addresses: number;
  vehicles: number;
  drivers: number;
  agreements: number;
  /** The supplier's one address (billing address, GST, PAN, TDS), or null. */
  address: AddressRow | null;
}

export interface SupplierFormOptions {
  branches: { id: number; name: string; code: string }[];
  /** Branch mode: the supplier always belongs to the active branch. */
  branchLocked: boolean;
  activeBranchId: number | null;
  /** Customers of the chosen branch that are free (or already linked to this supplier). */
  customers: { id: number; name: string; active: boolean }[];
  accountTypes: { id: number; name: string }[];
  billingPatterns: { id: number; name: string }[];
  /** For the address block. */
  states: { id: number; name: string }[];
  cities: { id: number; stateId: number; name: string }[];
  maxPercent: number;
  file: { label: string; maxBytes: number; extensions: string[] };
  panFile: { label: string; maxBytes: number; extensions: string[] };
}

export const supplierKeys = {
  all: ["admin", "suppliers"] as const,
  detail: (id: number) => ["admin", "suppliers", "detail", id] as const,
  options: (branchId: string, supplierId: number) => ["admin", "suppliers", "form-options", branchId, supplierId] as const,
};

/** Loaded fresh on every visit and never refetched under the user's hands (a half-edited form must not be overwritten). */
export const useSupplier = (id: number | null) =>
  useQuery({ queryKey: supplierKeys.detail(id ?? 0), queryFn: () => apiRequest<SupplierDetail>(`/suppliers/${id}`), enabled: id !== null, retry: false, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });

/** Branches, bank account types and the customers that can be linked in `branchId`. */
export const useSupplierFormOptions = (branchId: string, supplierId = 0) =>
  useQuery({
    queryKey: supplierKeys.options(branchId, supplierId),
    queryFn: () => apiRequest<SupplierFormOptions>(`/suppliers/form-options?branchId=${encodeURIComponent(branchId)}&supplierId=${supplierId}`),
    gcTime: 0, staleTime: 0, refetchOnWindowFocus: false, placeholderData: (prev) => prev,
  });

/** Create (no id) or update (id). */
export function useSaveSupplier(id?: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: FormData) => // multipart: the supplier fields, the address (`addr_*`) and the GST certificate
      apiRequest<{ id: number }>(id ? `/suppliers/${id}` : "/suppliers", { method: id ? "PUT" : "POST", body, headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: supplierKeys.all }),
  });
}
