"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";
import type { SupplierSummary } from "./supplierAddresses";

/** One driver (GET /suppliers/:id/drivers). */
export interface DriverRow {
  id: number;
  name: string;
  mobile: string;
  mobile2: string;
  active: boolean;
  /** Encrypted id for URLs (added in the browser, see lib/utils/idToken.ts). */
  ref: string;
}

export const driverKeys = {
  all: ["admin", "suppliers"] as const,
  detail: (sid: number, id: number) => ["admin", "suppliers", "driver", sid, id] as const,
  summary: (sid: number) => ["admin", "suppliers", "driver-summary", sid] as const,
};

const fresh = { retry: false, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false } as const;

/** The supplier summary for the header of the driver screens. */
export const useDriverSupplier = (sid: number | null) =>
  useQuery({ queryKey: driverKeys.summary(sid ?? 0), queryFn: () => apiRequest<{ supplier: SupplierSummary }>(`/suppliers/${sid}/drivers/form-options`), enabled: sid !== null, ...fresh });

export const useSupplierDriver = (sid: number | null, id: number | null) =>
  useQuery({ queryKey: driverKeys.detail(sid ?? 0, id ?? 0), queryFn: () => apiRequest<{ supplier: SupplierSummary; driver: Omit<DriverRow, "ref"> }>(`/suppliers/${sid}/drivers/${id}`), enabled: sid !== null && id !== null, ...fresh });

/** Create (no id) or update (id) a driver. */
export function useSaveSupplierDriver(sid: number, id?: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: Record<string, string>) =>
      apiRequest<{ id: number }>(id ? `/suppliers/${sid}/drivers/${id}` : `/suppliers/${sid}/drivers`, { method: id ? "PUT" : "POST", body: JSON.stringify(body), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: driverKeys.all }),
  });
}
