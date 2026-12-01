"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

/** One row of the booking person table (GET /booking-persons). */
export interface PersonRow {
  id: number;
  name: string;
  mobile: string;
  email: string;
  customerName: string;
  divisionName: string;
  active: boolean;
  branchId: number;
  branchName: string | null;
  /** Encrypted id for URLs (added in the browser, see lib/utils/idToken.ts). */
  ref: string;
}

/** What the form needs (GET /booking-persons/:id). */
export interface PersonDetail {
  id: number;
  name: string;
  mobile: string;
  email: string;
  active: boolean;
  divisionId: number;
  divisionName: string;
  customerId: number;
  customerName: string;
  branchId: number;
  branchName: string | null;
}

export interface PersonFormOptions {
  divisions: { id: number; name: string; customerName: string; branchId: number; branchName: string | null }[];
  /** Global mode: show the branch next to each division, because the same customer name can exist in several branches. */
  showBranch: boolean;
  maxPeople: number;
}

export const personKeys = {
  all: ["admin", "booking-persons"] as const,
  detail: (id: number) => ["admin", "booking-persons", "detail", id] as const,
  options: ["admin", "booking-persons", "form-options"] as const,
};

/** Loaded fresh on every visit and never refetched under the user's hands (a half-edited form must not be overwritten). */
export const usePerson = (id: number | null) =>
  useQuery({ queryKey: personKeys.detail(id ?? 0), queryFn: () => apiRequest<PersonDetail>(`/booking-persons/${id}`), enabled: id !== null, retry: false, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });

export const usePersonFormOptions = () =>
  useQuery({ queryKey: personKeys.options, queryFn: () => apiRequest<PersonFormOptions>("/booking-persons/form-options"), gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

/** Create (no id: one or several people of a division) or update (id: one person). */
export function useSavePerson(id?: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: unknown) =>
      apiRequest<unknown>(id ? `/booking-persons/${id}` : "/booking-persons", { method: id ? "PUT" : "POST", body: JSON.stringify(body), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: personKeys.all }),
  });
}
