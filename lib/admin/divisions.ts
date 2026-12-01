"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

/** The nine notification switches (who is told, by which channel). guest* = Contact person / Division head, booking* = Booking person, other* = Guest. */
export type NotifyKey = "guestSms" | "guestEmail" | "guestWhatsapp" | "bookingSms" | "bookingEmail" | "bookingWhatsapp" | "otherSms" | "otherEmail" | "otherWhatsapp";
type Notify = Record<NotifyKey, boolean>;

/** One row of the division table (GET /divisions). */
export interface DivisionRow extends Notify {
  id: number;
  name: string;
  customerName: string;
  contactPerson: string;
  mobile: string;
  email: string;
  addresses: number;
  guests: number;
  billingGuests: number;
  agreements: number;
  active: boolean;
  branchId: number;
  branchName: string | null;
  /** Encrypted id for URLs (added in the browser, see lib/utils/idToken.ts). */
  ref: string;
}

/** What the form needs (GET /divisions/:id). */
export interface DivisionDetail extends Notify {
  id: number;
  name: string;
  customerId: number;
  customerName: string;
  contactPerson: string;
  mobile: string;
  email: string;
  active: boolean;
  /** null for divisions saved before billing patterns existed. */
  billingPatternId: number | null;
  branchId: number;
  branchName: string | null;
  addresses: number;
}

export interface DivisionFormOptions {
  billingPatterns: { id: number; name: string }[];
  customers: { id: number; name: string; branchId: number; branchName: string | null; active: boolean }[];
  /** Global mode: show the branch next to each customer, because the same name can exist in several branches. */
  showBranch: boolean;
}

export const divisionKeys = {
  all: ["admin", "divisions"] as const,
  detail: (id: number) => ["admin", "divisions", "detail", id] as const,
  options: ["admin", "divisions", "form-options"] as const,
};

/** Loaded fresh on every visit and never refetched under the user's hands (a half-edited form must not be overwritten). */
export const useDivision = (id: number | null) =>
  useQuery({ queryKey: divisionKeys.detail(id ?? 0), queryFn: () => apiRequest<DivisionDetail>(`/divisions/${id}`), enabled: id !== null, retry: false, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });

export const useDivisionFormOptions = () =>
  useQuery({ queryKey: divisionKeys.options, queryFn: () => apiRequest<DivisionFormOptions>("/divisions/form-options"), gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

/** Create (no id) or update (id). */
export function useSaveDivision(id?: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: Record<string, string>) =>
      apiRequest<{ id: number }>(id ? `/divisions/${id}` : "/divisions", { method: id ? "PUT" : "POST", body: JSON.stringify(body), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: divisionKeys.all }),
  });
}
