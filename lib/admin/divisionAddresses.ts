"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

/** The division a sub-screen belongs to (shown in its header bar). */
export interface DivisionSummary { id: number; name: string; customerName: string; active: boolean; branchName: string | null }

/** One address (GET /divisions/:id/addresses). */
export interface DivisionAddressRow {
  id: number;
  stateId: number;
  state: string;
  cityId: number;
  city: string;
  billingAddress: string;
  gstApplicable: boolean;
  gstNo: string;
  hasGstAttach: boolean;
  hasPanAttach: boolean;
  panNo: string;
  active: boolean;
}
export type DivisionAddressRowWithRef = DivisionAddressRow & { ref: string };

export interface DivisionAddressFormOptions {
  division: DivisionSummary;
  states: { id: number; name: string }[];
  cities: { id: number; stateId: number; name: string }[];
  file: { label: string; maxBytes: number; extensions: string[] };
  panFile: { label: string; maxBytes: number; extensions: string[] };
}

export const divisionAddressKeys = {
  all: ["admin", "divisions"] as const,
  detail: (did: number, id: number) => ["admin", "divisions", "address", did, id] as const,
  options: (did: number) => ["admin", "divisions", "address-options", did] as const,
};

const fresh = { retry: false, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false } as const;

export const useDivisionAddressFormOptions = (did: number | null) =>
  useQuery({ queryKey: divisionAddressKeys.options(did ?? 0), queryFn: () => apiRequest<DivisionAddressFormOptions>(`/divisions/${did}/addresses/form-options`), enabled: did !== null, ...fresh });

export const useDivisionAddress = (did: number | null, id: number | null) =>
  useQuery({ queryKey: divisionAddressKeys.detail(did ?? 0, id ?? 0), queryFn: () => apiRequest<{ division: DivisionSummary; address: DivisionAddressRow }>(`/divisions/${did}/addresses/${id}`), enabled: did !== null && id !== null, ...fresh });

/** A saved GST certificate as a Blob (fetched with the session cookie). */
export async function fetchDivisionAddressFile(did: number, id: number, kind: "gst" | "pan" = "gst"): Promise<Blob> {
  const res = await fetch(`/api/divisions/${did}/addresses/${id}/${kind === "pan" ? "pan-file" : "file"}`);
  if (!res.ok) throw new Error("The file could not be opened.");
  return res.blob();
}

/** Open the certificate in a new tab WITHOUT putting ids in a visible address. */
export async function openDivisionAddressFile(did: number, id: number, kind: "gst" | "pan" = "gst") {
  const tab = window.open("", "_blank"); // opened inside the click so the browser does not treat it as a pop-up
  try {
    const url = URL.createObjectURL(await fetchDivisionAddressFile(did, id, kind));
    if (tab) tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}

/** Create (no id) or update (id) an address. `body` is multipart FormData built by the form. */
export function useSaveDivisionAddress(did: number, id?: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: FormData) => apiRequest<{ id: number }>(id ? `/divisions/${did}/addresses/${id}` : `/divisions/${did}/addresses`, { method: id ? "PUT" : "POST", body, headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => Promise.all([
      qc.invalidateQueries({ queryKey: divisionAddressKeys.all }),
      qc.invalidateQueries({ predicate: (q) => String(q.queryKey[1]).startsWith("division-addresses-") }), // the paged list table
    ]),
  });
}
