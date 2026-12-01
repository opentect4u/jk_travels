"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";
import type { SupplierSummary } from "./supplierAddresses";

/** One vehicle (GET /suppliers/:id/vehicles). */
export interface VehicleRow {
  id: number;
  vehicleTypeId: number;
  vehicleType: string;
  vehicleNo: string;
  active: boolean;
  /** Encrypted id for URLs (added in the browser, see lib/utils/idToken.ts). */
  ref: string;
}

export interface VehicleFormOptions {
  supplier: SupplierSummary;
  vehicleTypes: { id: number; name: string }[];
}

export const vehicleKeys = {
  all: ["admin", "suppliers"] as const,
  detail: (sid: number, id: number) => ["admin", "suppliers", "vehicle", sid, id] as const,
  options: (sid: number, vehicleId: number) => ["admin", "suppliers", "vehicle-options", sid, vehicleId] as const,
};

const fresh = { retry: false, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false } as const;

/** Vehicle types + the supplier summary (the current type stays selectable when editing a vehicle whose type was switched off). */
export const useVehicleFormOptions = (sid: number | null, vehicleId = 0) =>
  useQuery({ queryKey: vehicleKeys.options(sid ?? 0, vehicleId), queryFn: () => apiRequest<VehicleFormOptions>(`/suppliers/${sid}/vehicles/form-options?vehicleId=${vehicleId}`), enabled: sid !== null, ...fresh });

export const useVehicle = (sid: number | null, id: number | null) =>
  useQuery({ queryKey: vehicleKeys.detail(sid ?? 0, id ?? 0), queryFn: () => apiRequest<{ supplier: SupplierSummary; vehicle: Omit<VehicleRow, "ref"> }>(`/suppliers/${sid}/vehicles/${id}`), enabled: sid !== null && id !== null, ...fresh });

/** Create (no id) or update (id) a vehicle. */
export function useSaveVehicle(sid: number, id?: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: Record<string, string>) =>
      apiRequest<{ id: number }>(id ? `/suppliers/${sid}/vehicles/${id}` : `/suppliers/${sid}/vehicles`, { method: id ? "PUT" : "POST", body: JSON.stringify(body), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: vehicleKeys.all }),
  });
}
