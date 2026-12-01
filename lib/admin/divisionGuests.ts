"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";
import type { DivisionSummary } from "./divisionAddresses";

/** The two people lists of a division. `path` is the URL segment, `entity` the id-token kind. */
export type PersonKind = "guests" | "billing-guests";
export const PERSON_KINDS: Record<PersonKind, { path: PersonKind; entity: string; title: string; singular: string; description: string; hasAddresses: boolean }> = {
  guests: { path: "guests", entity: "division-guest", title: "Guest details", singular: "guest", description: "People this division has booked cars for, with their last reporting and drop address", hasAddresses: true },
  "billing-guests": { path: "billing-guests", entity: "division-billing-guest", title: "Billing guest details", singular: "billing guest", description: "People this division has been billed through", hasAddresses: false },
};

export interface PersonRow {
  id: number;
  name: string;
  contact: string;
  contact2: string;
  email: string;
  active: boolean;
  reportingAddress?: string;
  dropAddress?: string;
  ref: string;
}

export const personKeys = {
  all: ["admin", "divisions"] as const,
  detail: (kind: PersonKind, did: number, id: number) => ["admin", "divisions", "person", kind, did, id] as const,
};

/** One person (GET /divisions/:id/<kind>/:personId): loaded fresh and never refetched under a half-edited form. */
export const useDivisionPerson = (kind: PersonKind, did: number | null, id: number | null) =>
  useQuery({
    queryKey: personKeys.detail(kind, did ?? 0, id ?? 0),
    queryFn: () => apiRequest<{ division: DivisionSummary; person: Omit<PersonRow, "ref"> }>(`/divisions/${did}/${kind}/${id}`),
    enabled: did !== null && id !== null, retry: false, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false,
  });

export function useSaveDivisionPerson(kind: PersonKind, did: number, id: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: Record<string, string>) => apiRequest<{ id: number }>(`/divisions/${did}/${kind}/${id}`, { method: "PUT", body: JSON.stringify(body), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: personKeys.all }),
  });
}
